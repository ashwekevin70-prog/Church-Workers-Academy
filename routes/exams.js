// Exams. The system writes each exam from the course handout. Only the admin and the director can read, edit or rebuild one.
import {get, all, run} from '../lib/db.js';
import {bad, intOr, audit, setting, setSetting, v} from '../lib/core.js';
import {cleanExam, generateExam, aiOn} from '../lib/exams.js';
import {logEvent} from '../lib/activity.js';
import {tracksOf, ownShare} from '../lib/checks.js';

const OWNERS = ['admin', 'director'];
// one track of a course taught in tracks (CWS 128), with its own question bank
const trackOf = c => {
  const t = get('SELECT t.*,m.title AS mtitle,m.quiz_draw,p.title AS program,p.grading FROM module_tracks t JOIN modules m ON m.id=t.module_id JOIN programs p ON p.id=m.program_id WHERE t.module_id=? AND t.code=?', Number(c.p[0]), String(c.p[1])); if (!t) bad('Not found', 404);
  t.groups = all('SELECT title FROM handouts WHERE module_id=? AND track=? ORDER BY pos,id', t.module_id, t.code).map((h, i) => ({g: `Handout ${t.code}${i + 1}`, title: h.title})); return t;
};
export default function (r) {
  r('GET', 'exams', OWNERS, () => ({
    ai: aiOn(), ai_key: !!process.env.ANTHROPIC_API_KEY,
    modules: all("SELECT m.id,m.pos,m.title,m.exam_src,m.exam_ok,m.exam_note,m.handout_file<>'' AS has_handout,length(m.handout_text) AS text_chars,CASE WHEN m.quiz='' THEN 0 ELSE json_array_length(m.quiz) END AS questions,p.id AS program_id,p.title AS program,p.grading FROM modules m JOIN programs p ON p.id=m.program_id ORDER BY p.pos,p.id,m.pos").map(m => ({...m, has_handout: !!m.has_handout}))
  }));
  r('GET', 'exams/:id', OWNERS, c => {
    const m = get('SELECT m.*,p.title AS program,p.grading,p.pass_mark FROM modules m JOIN programs p ON p.id=m.program_id WHERE m.id=?', Number(c.p[0])); if (!m) bad('Not found', 404);
    let questions = []; try { questions = m.quiz ? JSON.parse(m.quiz) : []; } catch {}
    return {id: m.id, title: m.title, program: m.program, grading: m.grading, exam_src: m.exam_src, exam_ok: !!m.exam_ok, exam_note: m.exam_note, has_handout: !!m.handout_file, text_chars: (m.handout_text || '').length, text_preview: (m.handout_text || '').slice(0, 1500), questions,
      tracks: tracksOf(m.id).map(t => ({code: t.code, title: t.title, questions: get('SELECT json_array_length(quiz) AS n FROM module_tracks WHERE module_id=? AND code=?', m.id, t.code).n}))};
  });
  r('GET', 'exams/:id/tracks/:s', OWNERS, c => {
    const t = trackOf(c); let questions = []; try { questions = JSON.parse(t.quiz || '[]'); } catch {}
    return {id: t.module_id, track: t.code, title: `Track ${t.code}: ${t.title}`, course: t.mtitle, program: t.program, grading: t.grading, exam_src: 'manual', exam_ok: true, groups: t.groups, questions};
  });
  // a sitting takes the same number of questions from each handout of the track, so every handout must keep enough of them
  r('PUT', 'exams/:id/tracks/:s', OWNERS, c => {
    const t = trackOf(c); let clean; try { clean = cleanExam(c.b.questions); } catch (e) { bad(e.message); }
    const names = t.groups.map(x => x.g), least = Math.max(1, Math.ceil(ownShare(t.quiz_draw) / (names.length || 1)));
    clean.forEach((q, i) => { if (!names.includes(q.g)) bad(`Choose the handout that question ${i + 1} comes from`); });
    for (const g of names) { const qs = clean.filter(q => q.g === g); if (qs.length < least) bad(`${g} needs at least ${least} questions`); if (!qs.some(q => q.s)) bad(`${g} needs at least one scenario question`); }
    run('UPDATE module_tracks SET quiz=? WHERE module_id=? AND code=?', JSON.stringify(clean), t.module_id, t.code);
    audit(c.u.id, 'exam-edit', `mod:${t.module_id}:${t.code}`, clean.length + ' questions'); logEvent(c.u, 'exam_edit', `${t.mtitle}, Track ${t.code}`, {ref: 'module:' + t.module_id, ip: c.ip});
    return {ok: true, questions: clean.length};
  });
  r('PUT', 'exams/:id', OWNERS, c => {
    const m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); if (!m) bad('Not found', 404);
    let clean; try { clean = cleanExam(c.b.questions); } catch (e) { bad(e.message); }
    run("UPDATE modules SET quiz=?,exam_src='manual',exam_note='' WHERE id=?", JSON.stringify(clean), m.id);
    audit(c.u.id, 'exam-edit', 'mod:' + m.id, clean.length + ' questions'); logEvent(c.u, 'exam_edit', m.title, {ref: 'module:' + m.id, ip: c.ip});
    return {ok: true, questions: clean.length};
  });
  r('POST', 'exams/:id/regenerate', OWNERS, async c => {
    const m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); if (!m) bad('Not found', 404);
    const text = c.b.text != null && String(c.b.text).trim() ? String(c.b.text).slice(0, 200000) : undefined;
    const out = await generateExam(m.id, {text, count: intOr(c.b.count, 20, 5, 50), force: true});
    audit(c.u.id, 'exam-generate', 'mod:' + m.id, out.ok ? `${out.count} questions (${out.source})` : out.note);
    if (!out.ok) bad(out.note || 'The exam could not be made', 422);
    return out;
  });
  // a machine-written exam stays hidden from students until the admin or the director has checked it and approves it here
  r('POST', 'exams/:id/approve', OWNERS, c => {
    const m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); if (!m || !m.quiz) bad('There is no exam to approve', 404);
    const on = c.b.approve !== false; run('UPDATE modules SET exam_ok=? WHERE id=?', +on, m.id);
    audit(c.u.id, on ? 'exam-approve' : 'exam-unapprove', 'mod:' + m.id); logEvent(c.u, on ? 'exam_approve' : 'exam_unapprove', m.title, {ref: 'module:' + m.id, ip: c.ip});
    return {ok: true, approved: on};
  });
  // the exam writer can be switched off (then only the built-in method is used)
  r('PUT', 'exams-settings', OWNERS, c => { setSetting('ai_exams', c.b.ai_exams ? '1' : '0'); audit(c.u.id, 'exam-settings', ''); return {ok: true, ai: aiOn()}; });
}
