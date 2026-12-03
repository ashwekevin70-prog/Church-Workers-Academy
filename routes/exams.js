// Exams. The system writes each exam from the course handout. Only the admin and the director can read, edit or rebuild one.
import {get, all, run} from '../lib/db.js';
import {bad, intOr, audit, setting, setSetting, v} from '../lib/core.js';
import {cleanExam, generateExam, aiOn} from '../lib/exams.js';
import {logEvent} from '../lib/activity.js';

const OWNERS = ['admin', 'director'];
export default function (r) {
  r('GET', 'exams', OWNERS, () => ({
    ai: aiOn(), ai_key: !!process.env.ANTHROPIC_API_KEY,
    modules: all("SELECT m.id,m.pos,m.title,m.exam_src,m.exam_ok,m.exam_note,m.handout_file<>'' AS has_handout,length(m.handout_text) AS text_chars,CASE WHEN m.quiz='' THEN 0 ELSE json_array_length(m.quiz) END AS questions,p.id AS program_id,p.title AS program,p.grading FROM modules m JOIN programs p ON p.id=m.program_id ORDER BY p.pos,p.id,m.pos").map(m => ({...m, has_handout: !!m.has_handout}))
  }));
  r('GET', 'exams/:id', OWNERS, c => {
    const m = get('SELECT m.*,p.title AS program,p.grading,p.pass_mark FROM modules m JOIN programs p ON p.id=m.program_id WHERE m.id=?', Number(c.p[0])); if (!m) bad('Not found', 404);
    let questions = []; try { questions = m.quiz ? JSON.parse(m.quiz) : []; } catch {}
    return {id: m.id, title: m.title, program: m.program, grading: m.grading, exam_src: m.exam_src, exam_ok: !!m.exam_ok, exam_note: m.exam_note, has_handout: !!m.handout_file, text_chars: (m.handout_text || '').length, text_preview: (m.handout_text || '').slice(0, 1500), questions};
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
