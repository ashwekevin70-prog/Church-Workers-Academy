// Learning checks: sectioned handouts with checkpoint questions, the daily response, the timed scenario quiz,
// the voice or written reflection at the end of each course, the tutor review lists, the progress record,
// and the read-only view a student can share with their Pastor. The rules live in lib/checks.js.
import fs from 'node:fs';
import path from 'node:path';
import {get, all, run, tx, ROOT} from '../lib/db.js';
import {bad, v, setting, setSetting, saveStream, sniff, rid, now, Raw, intOr, audit, throttle, BASE} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {activeEnr, canProg, examLive, hasAccess, assignmentsOf, writtenOf, drawWritten} from '../lib/domain.js';
import {handoutText} from '../lib/exams.js';
import {LC, words, lcOn, sectionsOf, sectionTitle, handoutsOfModule, handoutsOfProgram, handoutNo, releaseOrder, checkpointsOf, opts, readState, stateRow, responseOf, reflectionOf, canOpen, courseChecks, quizGate, windowEnd, drawForStudent, tracksOf, trackModule, trackLocked} from '../lib/checks.js';
import {todayISO} from '../lib/runs.js';
import {logEvent} from '../lib/activity.js';

const STAFF = ['lecturer', 'admin'], ADMIN = ['admin'], DIR = path.join(ROOT, 'storage', 'reflections'), WORK = path.join(ROOT, 'storage', 'work');
for (const d of [DIR, WORK]) fs.mkdirSync(d, {recursive: true});
const MAX_AUDIO = 15 * 1024 * 1024;
const pj = (s, d) => { try { return JSON.parse(s); } catch { return d; } };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sampled = pct => Math.random() * 100 < pct ? 1 : 0;
const minutesBetween = (a, b) => a && b ? Math.round((new Date(b) - new Date(a)) / 6e4 * 10) / 10 : null;

// audio a phone or browser records: WebM/Opus, Ogg, MP4/M4A/AAC, MP3, WAV, AMR
function audioType(f) {
  const b = Buffer.alloc(12), fd = fs.openSync(f, 'r'); fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd);
  if (b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return ['webm', 'audio/webm'];
  if (b.subarray(0, 4).toString() === 'OggS') return ['ogg', 'audio/ogg'];
  if (b.subarray(4, 8).toString() === 'ftyp') return ['m4a', 'audio/mp4'];
  if (b.subarray(0, 3).toString() === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)) return ['mp3', 'audio/mpeg'];
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WAVE') return ['wav', 'audio/wav'];
  if (b.subarray(0, 6).toString() === '#!AMR\n') return ['amr', 'audio/amr'];
  return null;
}
function streamFile(c, file, mime) {
  const f = path.join(DIR, path.basename(file || '')); if (!file || !fs.existsSync(f)) bad('This voice note is no longer on the server', 404);
  const size = fs.statSync(f).size, m = /^bytes=(\d*)-(\d*)$/.exec(c.req.headers.range || ''), h = {'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff'};
  if (!m) return new Raw({type: mime, stream: fs.createReadStream(f), headers: {...h, 'Content-Length': String(size)}});
  const start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]), end = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) return new Raw({status: 416, type: mime, headers: {...h, 'Content-Range': `bytes */${size}`}, body: ''});
  return new Raw({status: 206, type: mime, stream: fs.createReadStream(f, {start, end}), headers: {...h, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1)}});
}

// ---------- replies: a lecturer or admin writes back to a student's checkpoint answer, daily response or reflection ----------
// kind 'checkpoint' points at cp_answers by (enrollment_id, checkpoint_id); 'response' and 'reflection' at their own row ids.
// A reply sent as the admin shows as "Admin"; one sent as a lecturer shows the lecturer's name.
export const REPLY_KINDS = {checkpoint: 'checkpoint answer', response: 'daily response', reflection: 'end-of-course reflection'};
export const repliesOf = (enrId, kind, ref) => all('SELECT r.id,r.body,r.as_role,r.author_id,r.created,u.name FROM lc_replies r LEFT JOIN users u ON u.id=r.author_id WHERE r.enrollment_id=? AND r.kind=? AND r.ref_id=? ORDER BY r.id', enrId, kind, ref)
  .map(x => ({id: x.id, body: x.body, as: x.as_role === 'admin' ? 'admin' : 'lecturer', name: x.as_role === 'admin' ? '' : (x.name || ''), author_id: x.author_id, created: x.created}));

// ---------- the progress record: staff, the student and (if invited) the Pastor see the same facts ----------
export function recordOf(enrId, {texts = false, answers = false, replies = false} = {}) {
  const e = get('SELECT e.*,p.title AS ptitle,p.lc,p.pass_mark,u.name,u.student_no FROM enrollments e JOIN programs p ON p.id=e.program_id JOIN users u ON u.id=e.user_id WHERE e.id=?', enrId); if (!e) return null;
  const s = LC({id: e.program_id}), short = Math.ceil(s.min_words * 1.25);
  const mods = all('SELECT m.*,(SELECT done_at FROM progress x WHERE x.enrollment_id=? AND x.module_id=m.id) AS done_at FROM modules m WHERE m.program_id=? ORDER BY m.pos,m.id', enrId, e.program_id).map(m => {
    const handouts = handoutsOfModule(m.id, e.track || '').map(h => {
      const st = stateRow(enrId, h.id), r = responseOf(enrId, h.id), cps = checkpointsOf(h.id);
      const ans = all('SELECT a.*,c.q,c.kind,c.options,c.answer AS right FROM cp_answers a JOIN checkpoints c ON c.id=a.checkpoint_id WHERE a.enrollment_id=? AND c.handout_id=? ORDER BY c.after,c.pos,c.id', enrId, h.id);
      const mins = st ? minutesBetween(st.opened_at, st.finished_at) : null;
      return {id: h.id, title: h.title, opened_at: st ? st.opened_at : null, finished_at: st ? st.finished_at : null, minutes: mins,
        fast: mins != null && s.fast_minutes > 0 && mins < s.fast_minutes, checkpoints: cps.length, answered: ans.length, first_try: ans.filter(a => a.tries === 1 && (a.kind === 'short' || a.right < 0 || a.correct === 1)).length,
        answers: answers ? ans.map(a => ({id: a.checkpoint_id, replies: replies ? repliesOf(enrId, 'checkpoint', a.checkpoint_id) : undefined, q: a.q, kind: a.kind, answer: a.kind === 'choice' ? (opts(a)[Number(a.answer)] ?? a.answer) : a.answer, correct: a.kind === 'choice' && a.right >= 0 ? !!a.correct : null, tries: a.tries, at: a.at})) : undefined,
        response: r ? {id: r.id, created: r.created, words: r.words, status: r.status, note: r.note, short: r.words < short, body: texts ? r.body : undefined, replies: replies ? repliesOf(enrId, 'response', r.id) : undefined} : null};
    });
    const quiz = all('SELECT pct,created FROM quiz_attempts WHERE enrollment_id=? AND module_id=? ORDER BY id', enrId, m.id);
    const ref = reflectionOf(enrId, m.id);
    return {id: m.id, title: m.title, done_at: m.done_at, handouts, quiz, quiz_best: quiz.length ? Math.max(...quiz.map(q => q.pct)) : null,
      reflection: ref ? {id: ref.id, kind: ref.kind, created: ref.created, status: ref.status, note: ref.note, seconds: ref.seconds, words: ref.words, has_audio: !!ref.file, body: texts && ref.kind === 'written' ? ref.body : undefined, replies: replies ? repliesOf(enrId, 'reflection', ref.id) : undefined} : null};
  });
  const hs = mods.flatMap(m => m.handouts);
  return {enrollment_id: e.id, name: e.name, student_no: e.student_no, programme: e.ptitle, status: e.status, run_start: e.run_start, run_end: e.run_end, lc: !!e.lc, pass_mark: e.pass_mark,
    summary: {handouts: hs.length, opened: hs.filter(h => h.opened_at).length, finished: hs.filter(h => h.finished_at).length,
      checkpoints: hs.reduce((t, h) => t + h.checkpoints, 0), answered: hs.reduce((t, h) => t + h.answered, 0), responses: hs.filter(h => h.response).length,
      quizzes: mods.filter(m => m.quiz.length).length, reflections: mods.filter(m => m.reflection).length, courses: mods.length, courses_done: mods.filter(m => m.done_at).length,
      fast: hs.filter(h => h.fast).length, short: hs.filter(h => h.response && h.response.short).length}, fast_minutes: s.fast_minutes, short_words: short, courses: mods};
}

export default function (r) {
  // ---------- the student: reading a handout ----------
  const ownHandout = (c, write) => {
    const h = get('SELECT h.*,m.program_id,m.title AS module_title FROM handouts h JOIN modules m ON m.id=h.module_id WHERE h.id=?', Number(c.p[0])); if (!h) bad('Not found', 404);
    const prog = get('SELECT * FROM programs WHERE id=?', h.program_id); if (!lcOn(prog)) bad('Not found', 404);
    if (c.u.role !== 'student') bad('Only students read handouts here. Staff can open them under Academics > Courses.', 403);
    // a handout of a track is only for the students of that track (or one who opened it before the school changed their track)
    const ownTrack = e => { if (h.track && h.track !== e.track && !stateRow(e.id, h.id)) bad('This handout belongs to another track', 403); return e; };
    if (!write) { const done = get("SELECT * FROM enrollments WHERE user_id=? AND program_id=? AND status='completed' ORDER BY id DESC", c.u.id, h.program_id); if (done && hasAccess(c.u.id, h.program_id)) return {h, prog, e: ownTrack(done), review: true}; }
    const e = ownTrack(activeEnr(c.u.id, h.program_id)), w = windowEnd(e);
    if (write && w && todayISO() > w) bad(`Your ${LC(prog).window} days ended on ${w}. The handouts are closed.`, 403);
    return {h, prog, e, review: false};
  };
  const handoutView = (e, h, review) => {
    const s = LC({id: e.program_id}), rs = readState(e.id, h), st = stateRow(e.id, h.id), resp = responseOf(e.id, h.id);
    if (!review && rs.done_reading && st && !st.finished_at) run('UPDATE handout_state SET finished_at=? WHERE enrollment_id=? AND handout_id=?', now(), e.id, h.id);
    const upto = review ? rs.sections.length : rs.reached, list = handoutsOfProgram(e.program_id, e.track || ''), order = releaseOrder(list), next = order[order.findIndex(x => x.id === h.id) + 1];
    const answered = Object.values(rs.ans);
    // what the blue band at the top of the handout shows: programme, course, session in the course, handout number
    const inMod = list.filter(x => x.module_id === h.module_id), pg = get('SELECT title FROM programs WHERE id=?', e.program_id);
    return {id: h.id, title: h.title, module_id: h.module_id, module_title: h.module_title, enrollment_id: e.id, review,
      programme: pg ? pg.title : '', session: inMod.findIndex(x => x.id === h.id) + 1, sessions: inMod.length, number: handoutNo(h, list),
      sections: rs.sections.slice(0, upto).map((b, k) => ({title: sectionTitle(b, k), body: b})), total_sections: rs.sections.length,
      waiting: review ? [] : rs.waiting.map(x => ({id: x.id, kind: x.kind, q: x.q, options: x.kind === 'choice' ? opts(x) : undefined, tried: rs.ans[x.id] ? rs.ans[x.id].tries : 0})),
      checkpoints: rs.cps.length, answered: answered.length,
      done_reading: review || rs.done_reading, reflect_q: h.reflect_q || s.reflect_q, min_words: s.min_words,
      response: resp ? {body: resp.body, words: resp.words, status: resp.status, note: resp.note, created: resp.created, replies: repliesOf(e.id, 'response', resp.id)} : null,
      replies: all('SELECT a.checkpoint_id,a.answer,c.q,c.kind,c.options FROM cp_answers a JOIN checkpoints c ON c.id=a.checkpoint_id WHERE a.enrollment_id=? AND c.handout_id=? AND EXISTS(SELECT 1 FROM lc_replies r WHERE r.enrollment_id=a.enrollment_id AND r.kind=\'checkpoint\' AND r.ref_id=a.checkpoint_id) ORDER BY c.after,c.pos,c.id', e.id, h.id)
        .map(a => ({q: a.q, answer: a.kind === 'choice' ? (opts(a)[Number(a.answer)] ?? a.answer) : a.answer, replies: repliesOf(e.id, 'checkpoint', a.checkpoint_id)})),
      next: next ? {id: next.id, title: next.title, ...(review ? {ok: true} : canOpen(e, next, list))} : null};
  };
  r('GET', 'lc/handout/:id', 'any', c => {
    const {h, e, review} = ownHandout(c, false);
    if (!review && !stateRow(e.id, h.id)) {
      const o = canOpen(e, h); if (!o.ok) bad(o.why, 403);
      run('INSERT OR IGNORE INTO handout_state(enrollment_id,handout_id,opened_at,opened_day) VALUES(?,?,?,?)', e.id, h.id, now(), todayISO());
      logEvent(c.u, 'handout_open', h.title, {ref: 'handout:' + h.id, ip: c.ip});
    }
    return handoutView(e, h, review);
  });
  r('POST', 'lc/checkpoint/:id', 'any', c => {
    throttle('lcc:' + c.u.id, 120, 600e3);
    const cp = get('SELECT * FROM checkpoints WHERE id=?', Number(c.p[0])); if (!cp) bad('Not found', 404);
    c.p[0] = String(cp.handout_id); const {h, e} = ownHandout(c, true);
    if (!stateRow(e.id, h.id)) bad('Open the handout first', 409);
    const rs = readState(e.id, h); if (!rs.waiting.some(x => x.id === cp.id)) { if (rs.ans[cp.id]) return {correct: true, handout: handoutView(e, h, false)}; bad('Read the sections before this question first', 409); }
    let answer, correct = null;
    if (cp.kind === 'choice') {
      const o = opts(cp), k = Number(c.b.answer); if (!Number.isInteger(k) || k < 0 || k >= o.length) bad('Choose one answer');
      answer = String(k); correct = cp.answer < 0 ? 1 : (k === cp.answer ? 1 : 0);
    } else { answer = v(c.b.answer, 8000); if (words(answer) < 3) bad('Write your answer in a sentence or two'); }
    run(`INSERT INTO cp_answers(enrollment_id,checkpoint_id,answer,correct,tries,at) VALUES(?,?,?,?,1,?)
      ON CONFLICT(enrollment_id,checkpoint_id) DO UPDATE SET answer=excluded.answer,correct=excluded.correct,tries=cp_answers.tries+1,at=excluded.at`, e.id, cp.id, answer, correct, now());
    return {correct: correct !== 0, handout: handoutView(e, h, false)};
  });
  r('POST', 'lc/response/:id', 'any', c => {
    throttle('lcr:' + c.u.id, 30, 3600e3);
    const {h, e, prog} = ownHandout(c, true), s = LC(prog);
    if (!stateRow(e.id, h.id) || !readState(e.id, h).done_reading) bad('Read the whole handout and answer its checkpoints first', 409);
    const body = v(c.b.body, 8000), n = words(body); if (n < s.min_words) bad(`Your response has ${n} words. Please write at least ${s.min_words}.`);
    const old = responseOf(e.id, h.id); if (old && old.status !== 'not_done') bad('You have already sent your response for this handout', 409);
    const smp = sampled(s.sample);
    run(`INSERT INTO daily_responses(enrollment_id,handout_id,body,words,status,sampled,created) VALUES(?,?,?,?,?,?,?)
      ON CONFLICT(enrollment_id,handout_id) DO UPDATE SET body=excluded.body,words=excluded.words,status=excluded.status,sampled=excluded.sampled,note='',reviewed_by=NULL,reviewed_at=NULL,created=excluded.created`, e.id, h.id, body, n, smp ? 'pending' : 'done', smp, now());
    logEvent(c.u, 'daily_response', h.title, {ref: 'handout:' + h.id, ip: c.ip});
    return {ok: true, handout: handoutView(e, h, false)};
  });

  // ---------- the student: the timed scenario quiz, drawn from the course's question bank ----------
  r('POST', 'lc/quiz/:id/start', 'any', c => {
    throttle('lcq:' + c.u.id, 20, 600e3);
    const m = get('SELECT m.*,p.lc FROM modules m JOIN programs p ON p.id=m.program_id WHERE m.id=?', Number(c.p[0])); if (!m || !examLive(m)) bad('There is no quiz here yet', 404);
    const e = activeEnr(c.u.id, m.program_id);
    // a quiz whose time ran out counts as an attempt with no answers, dated at its deadline (a retake wait counts from then)
    tx(() => { for (const s of all('SELECT * FROM quiz_sessions WHERE enrollment_id=? AND module_id=? AND finished=0', e.id, m.id)) if (s.deadline && Date.now() > s.deadline + 90e3) {
      run('UPDATE quiz_sessions SET finished=1 WHERE id=?', s.id); run('INSERT INTO quiz_attempts(enrollment_id,module_id,pct,created) VALUES(?,?,0,?)', e.id, m.id, new Date(s.deadline).toISOString().slice(0, 19).replace('T', ' ')); } });
    const gate = quizGate(e, m, m); if (gate) bad(gate, 403);
    const max = intOr(setting('quiz_attempts', '3'), 3, 1, 20);
    return tx(() => {
      // an unfinished quiz still inside its time is picked up again
      for (const s of all('SELECT * FROM quiz_sessions WHERE enrollment_id=? AND module_id=? AND finished=0', e.id, m.id)) {
        return {session_id: s.id, deadline: s.deadline, minutes: m.quiz_minutes, questions: pj(s.items, []).map((q, i) => ({i, q: q.q, options: q.options})), written: pj(s.written, []).map(x => ({q: x.q, words: x.words})), resumed: true};
      }
      const n = get('SELECT COUNT(*) n FROM quiz_attempts WHERE enrollment_id=? AND module_id=?', e.id, m.id).n;
      if (n >= max) bad(`You have used all ${max} attempts for this quiz. Ask your lecturer for another chance.`);
      const pick = drawForStudent(e, m, shuffle);
      const items = pick.map(q => ({q: String(q.q || ''), options: Array.isArray(q.options) ? shuffle(q.options.map(String)) : undefined, answer: q.answer}));
      const deadline = m.quiz_minutes > 0 ? Date.now() + m.quiz_minutes * 6e4 : 0;
      const W = writtenOf(m), written = W ? drawWritten(e, W, shuffle).map(x => ({n: x.n, from: x.from, q: x.q, guide: x.guide, marks: W.marks || 5, words: W.words})) : [];
      const id = Number(run('INSERT INTO quiz_sessions(enrollment_id,module_id,items,started,deadline,written) VALUES(?,?,?,?,?,?)', e.id, m.id, JSON.stringify(items), now(), deadline, written.length ? JSON.stringify(written) : '').lastInsertRowid);
      return {session_id: id, deadline, minutes: m.quiz_minutes, questions: items.map((q, i) => ({i, q: q.q, options: q.options})), written: written.map(x => ({q: x.q, words: x.words}))};
    });
  });

  // ---------- the student's track, in a course taught in tracks (CWS 128) ----------
  const setTrack = (e, code) => {
    const m = trackModule(e.program_id), t = m && tracksOf(m.id).find(x => x.code === String(code || '')); if (!t) bad('Choose one of the tracks in the list');
    run('UPDATE enrollments SET track=? WHERE id=?', t.code, e.id); return t;
  };
  r('POST', 'lc/track/:id', 'any', c => {
    const e0 = get('SELECT * FROM enrollments WHERE id=? AND user_id=?', Number(c.p[0]), c.u.id); if (!e0) bad('Not found', 404);
    const e = activeEnr(c.u.id, e0.program_id); if (e.id !== e0.id) bad('Not found', 404);
    if (e.track && trackLocked(e)) bad('You have started your track. Ask the school if you need to change it.', 409);
    const t = setTrack(e, c.b.code); logEvent(c.u, 'track', t.title, {ref: 'enr:' + e.id, ip: c.ip}); return {code: t.code, title: t.title};
  });
  r('POST', 'admin/enrollments/:id/track', ADMIN, c => {
    const e = get('SELECT * FROM enrollments WHERE id=?', Number(c.p[0])); if (!e) bad('Not found', 404);
    if (e.status === 'completed') bad('This student has graduated', 409);
    const t = setTrack(e, c.b.code); audit(c.u.id, 'track', 'enr:' + e.id, t.title);
    notify(get('SELECT id,name,email FROM users WHERE id=?', e.user_id), 'Your department track', `Your track is now ${t.title}. The answers and results you already have are kept.`, {text: 'Open my course', url: BASE + '/#dashboard'});
    return {ok: true};
  });

  // ---------- files sent with an assignment that asks for them: private to the student and the staff of the programme ----------
  r('PUT', 'lc/workfile/:id', 'any', async c => {
    throttle('wf:' + c.u.id, 40, 3600e3);
    const m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); if (!m || c.u.role !== 'student') bad('Not found', 404);
    const e = activeEnr(c.u.id, m.program_id), no = intOr(c.q.no, 1, 1, 6), a = assignmentsOf(m, get('SELECT * FROM programs WHERE id=?', m.program_id)).find(x => x.no === no);
    if (!a || !a.files) bad('This assignment does not take files');
    const waiting = () => get('SELECT COUNT(*) n FROM work_files WHERE enrollment_id=? AND module_id=? AND assignment_no=? AND submission_id IS NULL', e.id, m.id, no).n;
    if (waiting() >= 12) bad('You can send up to 12 files with an assignment');
    const file = `${e.id}-${rid(8)}`, dest = path.join(WORK, file);
    await saveStream(c.req, dest, 10 * 1024 * 1024);
    const t = sniff(dest); if (!t || waiting() >= 12) { fs.unlinkSync(dest); bad(t ? 'You can send up to 12 files with an assignment' : 'Please upload a PDF, JPG or PNG file'); }
    let orig = 'file'; try { orig = decodeURIComponent(c.req.headers['x-filename'] || 'file'); } catch {}
    orig = v(orig, 120) || 'file';
    const id = Number(run('INSERT INTO work_files(enrollment_id,module_id,assignment_no,file,orig,mime,size,created) VALUES(?,?,?,?,?,?,?,?)', e.id, m.id, no, file, orig, t, fs.statSync(dest).size, now()).lastInsertRowid);
    return {id, orig};
  }, {raw: true});
  const workFile = c => get('SELECT f.*,e.user_id,e.program_id FROM work_files f JOIN enrollments e ON e.id=f.enrollment_id WHERE f.id=?', Number(c.p[0])) || bad('Not found', 404);
  r('GET', 'lc/workfile/:id', 'any', c => {
    const x = workFile(c); if (!(x.user_id === c.u.id || (c.u.role !== 'student' && canProg(c.u, x.program_id)))) bad('Not found', 404);
    const f = path.join(WORK, path.basename(x.file)); if (!fs.existsSync(f)) bad('File missing', 404);
    return new Raw({type: {pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png'}[x.mime] || 'application/octet-stream', stream: fs.createReadStream(f), headers: {'Content-Disposition': `inline; filename="${x.orig.replace(/[^\w.\- ]/g, '')}"`, 'Cache-Control': 'private, no-store'}});
  });
  r('DELETE', 'lc/workfile/:id', 'any', c => {
    const x = workFile(c); if (x.user_id !== c.u.id) bad('Not found', 404); if (x.submission_id) bad('This file was already sent with your assignment', 409);
    run('DELETE FROM work_files WHERE id=?', x.id); fs.unlink(path.join(WORK, path.basename(x.file)), () => {}); return {ok: true};
  });

  // ---------- the student: the reflection at the end of each course (a voice note, or written) ----------
  const ownModule = c => {
    const m = get('SELECT m.*,p.lc FROM modules m JOIN programs p ON p.id=m.program_id WHERE m.id=?', Number(c.p[0])); if (!m || !m.lc) bad('Not found', 404);
    if (c.u.role !== 'student') bad('Only students send reflections', 403);
    if (!LC(m.program_id ? {id: m.program_id} : null).reflect) bad('This programme has no end-of-course reflection', 404);
    const e = activeEnr(c.u.id, m.program_id), ch = courseChecks(e, m);
    if (!ch.all_in) bad('Read every handout of this course and send each daily response before your reflection', 409);
    const old = reflectionOf(e.id, m.id); if (old && old.status === 'done') bad('Your reflection for this course is already marked Done', 409);
    return {m, e, old};
  };
  const saveReflection = (e, m, old, f) => {
    const smp = sampled(LC().voice_sample);
    run(`INSERT INTO reflections(enrollment_id,module_id,kind,file,mime,size,seconds,body,words,status,sampled,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
      ON CONFLICT(enrollment_id,module_id) DO UPDATE SET kind=excluded.kind,file=excluded.file,mime=excluded.mime,size=excluded.size,seconds=excluded.seconds,body=excluded.body,words=excluded.words,status=excluded.status,sampled=excluded.sampled,note='',reviewed_by=NULL,reviewed_at=NULL,created=excluded.created`,
    e.id, m.id, f.kind, f.file || '', f.mime || '', f.size || 0, f.seconds || 0, f.body || '', f.words || 0, smp ? 'pending' : 'done', smp, now());
    if (old && old.file && old.file !== f.file) fs.unlink(path.join(DIR, path.basename(old.file)), () => {});
  };
  r('PUT', 'lc/reflection/:id', 'any', async c => {
    throttle('lcv:' + c.u.id, 10, 3600e3);
    const {m, e, old} = ownModule(c), s = LC(), secs = intOr(c.q.seconds, 0, 0, 3600);
    if (secs < s.voice_min) bad(`Your voice note must be at least ${s.voice_min} seconds long. Please record it again.`);
    const tmp = path.join(DIR, `up-${e.id}-${m.id}-${Date.now()}.tmp`); await saveStream(c.req, tmp, MAX_AUDIO);
    const t = audioType(tmp); if (!t) { fs.unlinkSync(tmp); bad('That file is not a voice recording we can play. Record it here, or upload an MP3, M4A or OGG file.'); }
    const size = fs.statSync(tmp).size; if (size < s.voice_min * 1000) { fs.unlinkSync(tmp); bad(`That recording looks shorter than ${s.voice_min} seconds. Please record it again.`); }
    const name = `ref-${e.id}-${m.id}-${rid(4)}.${t[0]}`; fs.renameSync(tmp, path.join(DIR, name));
    saveReflection(e, m, old, {kind: 'voice', file: name, mime: t[1], size, seconds: secs});
    logEvent(c.u, 'reflection', m.title + ' (voice note)', {ref: 'module:' + m.id, ip: c.ip});
    return {ok: true};
  }, {raw: true});
  r('POST', 'lc/reflection/:id/written', 'any', c => {
    throttle('lcv:' + c.u.id, 10, 3600e3);
    const {m, e, old} = ownModule(c), s = LC(), body = v(c.b.body, 20000), n = words(body);
    if (n < s.written_words) bad(`Your reflection has ${n} words. Please write at least ${s.written_words}.`);
    saveReflection(e, m, old, {kind: 'written', body, words: n});
    logEvent(c.u, 'reflection', m.title + ' (written)', {ref: 'module:' + m.id, ip: c.ip});
    return {ok: true};
  });
  r('GET', 'lc/reflection/:id/audio', 'any', c => {
    const x = get('SELECT r.*,e.user_id,e.program_id FROM reflections r JOIN enrollments e ON e.id=r.enrollment_id WHERE r.id=?', Number(c.p[0])); if (!x) bad('Not found', 404);
    if (!(x.user_id === c.u.id || (c.u.role !== 'student' && canProg(c.u, x.program_id)))) bad('Not found', 404);
    return streamFile(c, x.file, x.mime);
  });
  r('GET', 'lc/mine/:id', 'any', c => {
    const e = get('SELECT id FROM enrollments WHERE id=? AND user_id=?', Number(c.p[0]), c.u.id); if (!e) bad('Not found', 404);
    return recordOf(e.id, {texts: true, answers: true, replies: true});
  });

  // ---------- the Pastor's view: a private read-only link the student shares ----------
  const ownEnr = c => { const e = get('SELECT e.*,p.lc FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.id=? AND e.user_id=?', Number(c.p[0]), c.u.id); if (!e) bad('Not found', 404); return e; };
  const linkOut = l => l ? {url: `${BASE}/#pastor/${l.token}`, show_reflections: !!l.show_reflections, created: l.created} : null;
  r('GET', 'lc/pastor/:id', 'any', c => { const e = ownEnr(c); return {link: linkOut(get('SELECT * FROM pastor_links WHERE enrollment_id=?', e.id))}; });
  r('POST', 'lc/pastor/:id', 'any', c => {
    const e = ownEnr(c), show = c.b.show_reflections ? 1 : 0, old = get('SELECT * FROM pastor_links WHERE enrollment_id=?', e.id);
    if (old && !c.b.renew) run('UPDATE pastor_links SET show_reflections=? WHERE enrollment_id=?', show, e.id);
    else run('INSERT INTO pastor_links(enrollment_id,token,show_reflections,created) VALUES(?,?,?,?) ON CONFLICT(enrollment_id) DO UPDATE SET token=excluded.token,show_reflections=excluded.show_reflections,created=excluded.created', e.id, rid(16), show, now());
    audit(c.u.id, 'pastor-link', 'enr:' + e.id, show ? 'with reflections' : 'progress only');
    return {link: linkOut(get('SELECT * FROM pastor_links WHERE enrollment_id=?', e.id))};
  });
  r('DELETE', 'lc/pastor/:id', 'any', c => { const e = ownEnr(c); run('DELETE FROM pastor_links WHERE enrollment_id=?', e.id); audit(c.u.id, 'pastor-link-off', 'enr:' + e.id); return {ok: true}; });
  const byToken = c => { const t = String(c.p[0] || ''); if (!/^[a-f0-9]{32}$/.test(t)) bad('This link is not valid', 404); const l = get('SELECT * FROM pastor_links WHERE token=?', t); if (!l) bad('This link is no longer active. Ask the student for a new one.', 404); return l; };
  r('GET', 'lc/view/:s', null, c => {
    throttle('lcpv:' + c.ip, 120, 600e3);
    const l = byToken(c), rec = recordOf(l.enrollment_id, {texts: !!l.show_reflections}); if (!rec) bad('Not found', 404);
    return {...rec, show_reflections: !!l.show_reflections};
  });
  r('GET', 'lc/view/:s/audio/:id', null, c => {
    const l = byToken(c); if (!l.show_reflections) bad('Not found', 404);
    const x = get('SELECT * FROM reflections WHERE id=? AND enrollment_id=?', Number(c.p[1]), l.enrollment_id); if (!x) bad('Not found', 404);
    return streamFile(c, x.file, x.mime);
  });

  // ---------- staff: handouts, checkpoints and quiz settings for a course ----------
  const modOr404 = c => { const m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); if (!m) bad('Not found', 404); if (!canProg(c.u, m.program_id)) bad('This is not open to your account. If you think it should be, please contact the school.', 403); return m; };
  const handoutOr404 = c => { const h = get('SELECT h.*,m.program_id FROM handouts h JOIN modules m ON m.id=h.module_id WHERE h.id=?', Number(c.p[0])); if (!h) bad('Not found', 404); if (!canProg(c.u, h.program_id)) bad('This is not open to your account.', 403); return h; };
  const cpOr404 = c => { const x = get('SELECT c.*,m.program_id,h.module_id FROM checkpoints c JOIN handouts h ON h.id=c.handout_id JOIN modules m ON m.id=h.module_id WHERE c.id=?', Number(c.p[0])); if (!x) bad('Not found', 404); if (!canProg(c.u, x.program_id)) bad('This is not open to your account.', 403); return x; };
  r('GET', 'staff/lc/modules/:id', STAFF, c => {
    const m = modOr404(c), p = get('SELECT id,title,lc FROM programs WHERE id=?', m.program_id), s = LC();
    const bank = pj(m.quiz || '[]', []);
    return {id: m.id, title: m.title, notes: m.notes || '', program: p, quiz_draw: m.quiz_draw, quiz_minutes: m.quiz_minutes, reflect_prompt: m.reflect_prompt, default_prompt: s.reflect_prompt, default_q: s.reflect_q, bank: Array.isArray(bank) ? bank.length : 0, has_pdf: !!m.handout_file,
      handouts: handoutsOfModule(m.id).map(h => ({id: h.id, pos: h.pos, title: h.title, body: h.body, reflect_q: h.reflect_q, sections: sectionsOf(h.body).map(sectionTitle), opened: get('SELECT COUNT(*) n FROM handout_state WHERE handout_id=?', h.id).n,
        checkpoints: checkpointsOf(h.id).map(x => ({id: x.id, after: x.after, pos: x.pos, kind: x.kind, q: x.q, options: opts(x), answer: x.answer}))}))};
  });
  // every course a staff member may teach or manage, with its handouts, for the Courses page
  r('GET', 'staff/lc/courses', STAFF, c => all('SELECT id,title,lc,active FROM programs ORDER BY pos,id').filter(p => canProg(c.u, p.id)).map(p => ({...p,
    modules: all('SELECT id,pos,title,quiz FROM modules WHERE program_id=? ORDER BY pos,id', p.id).map(m => {
      const hs = handoutsOfModule(m.id), bank = pj(m.quiz || '[]', []);
      return {id: m.id, pos: m.pos, title: m.title, bank: Array.isArray(bank) ? bank.length : 0, handouts: hs.map(h => ({id: h.id, title: h.title, checkpoints: checkpointsOf(h.id).length}))};
    })})));
  // a handout as the student reads it, but whole: every section open and each checkpoint where it falls, with its answer
  r('GET', 'staff/lc/handouts/:id/view', STAFF, c => {
    const h = handoutOr404(c), m = get('SELECT id,title,program_id,notes FROM modules WHERE id=?', h.module_id), p = get('SELECT id,title FROM programs WHERE id=?', m.program_id);
    const list = handoutsOfProgram(m.program_id, h.track || undefined), i = list.findIndex(x => x.id === h.id), inMod = list.filter(x => x.module_id === h.module_id), s = LC({id: m.program_id});
    const near = x => x ? {id: x.id, title: x.title} : null;
    return {id: h.id, title: h.title, body: h.body, reflect_q: h.reflect_q, module_id: m.id, module_title: m.title, programme: p.title, program_id: p.id,
      session: inMod.findIndex(x => x.id === h.id) + 1, sessions: inMod.length, number: handoutNo(h, list), default_q: s.reflect_q,
      sections: sectionsOf(h.body).map((b, k) => ({title: sectionTitle(b, k), body: b})),
      checkpoints: checkpointsOf(h.id).map(x => ({id: x.id, after: x.after, kind: x.kind, q: x.q, options: opts(x), answer: x.answer})),
      prev: near(list[i - 1]), next: near(list[i + 1])};
  });
  const hFields = b => { const title = v(b.title, 160); if (title.length < 2) bad('Give the handout a title'); return {title, body: v(b.body, 200000), reflect_q: v(b.reflect_q, 600)}; };
  r('PUT', 'staff/lc/modules/:id', STAFF, c => {
    const m = modOr404(c), draw = intOr(c.b.quiz_draw, 0, 0, 200), mins = intOr(c.b.quiz_minutes, 0, 0, 300);
    run('UPDATE modules SET quiz_draw=?,quiz_minutes=?,reflect_prompt=? WHERE id=?', draw, mins, v(c.b.reflect_prompt, 600), m.id); audit(c.u.id, 'lc-module', 'mod:' + m.id, `draw ${draw}, ${mins} min`); return {ok: true};
  });
  r('PUT', 'staff/lc/modules/:id/notes', STAFF, c => { const m = modOr404(c); run('UPDATE modules SET notes=? WHERE id=?', v(c.b.notes, 200000), m.id); audit(c.u.id, 'lc-course-page', 'mod:' + m.id); return {ok: true}; });
  r('POST', 'staff/lc/modules/:id/handouts', STAFF, c => {
    const m = modOr404(c); let f;
    if (c.b.from_pdf) { const text = handoutText(m); if (!text.trim()) bad('No text could be read from this course\u2019s PDF. Paste the handout text instead.'); f = {title: v(c.b.title, 160) || m.title, body: text.slice(0, 200000), reflect_q: ''}; }
    else f = hFields(c.b);
    const id = Number(run('INSERT INTO handouts(module_id,pos,title,body,reflect_q) VALUES(?,(SELECT COALESCE(MAX(pos),0)+1 FROM handouts WHERE module_id=?),?,?,?)', m.id, m.id, f.title, f.body, f.reflect_q).lastInsertRowid);
    audit(c.u.id, 'lc-handout-add', 'handout:' + id, f.title); return {id};
  });
  r('PUT', 'staff/lc/handouts/:id', STAFF, c => { const h = handoutOr404(c), f = hFields(c.b); run('UPDATE handouts SET title=?,body=?,reflect_q=? WHERE id=?', f.title, f.body, f.reflect_q, h.id); audit(c.u.id, 'lc-handout-edit', 'handout:' + h.id); return {ok: true, sections: sectionsOf(f.body).length}; });
  r('DELETE', 'staff/lc/handouts/:id', STAFF, c => {
    const h = handoutOr404(c); if (get('SELECT 1 ok FROM handout_state WHERE handout_id=? LIMIT 1', h.id)) bad('Students have already opened this handout, so it cannot be deleted. You can still edit it.');
    tx(() => { run('DELETE FROM checkpoints WHERE handout_id=?', h.id); run('DELETE FROM handouts WHERE id=?', h.id); }); audit(c.u.id, 'lc-handout-delete', 'handout:' + h.id, h.title); return {ok: true};
  });
  // move a handout or checkpoint up or down by swapping places with its neighbour
  const move = (rows, id, dir, table) => {
    const i = rows.findIndex(x => x.id === id), j = i + (dir === 'up' ? -1 : 1); if (i < 0 || j < 0 || j >= rows.length) return;
    const o = rows.map(x => x.id); [o[i], o[j]] = [o[j], o[i]];
    const st = table === 'handouts' ? 'UPDATE handouts SET pos=? WHERE id=?' : 'UPDATE checkpoints SET pos=? WHERE id=?';
    tx(() => o.forEach((x, k) => run(st, k + 1, x)));
  };
  r('POST', 'staff/lc/handouts/:id/move', STAFF, c => { const h = handoutOr404(c); move(handoutsOfModule(h.module_id), h.id, c.b.dir, 'handouts'); return {ok: true}; });
  const cpFields = (b, h) => {
    const kind = b.kind === 'short' ? 'short' : 'choice', q = v(b.q, 1000); if (q.length < 5) bad('Write the checkpoint question');
    const n = sectionsOf(h.body).length, after = intOr(b.after, 1, 1, Math.max(1, n));
    let options = [], answer = -1;
    if (kind === 'choice') {
      options = (Array.isArray(b.options) ? b.options : String(b.options || '').split('\n')).map(x => v(x, 300)).filter(Boolean).slice(0, 6);
      if (options.length < 2) bad('A multiple-choice checkpoint needs at least two answers');
      answer = b.answer === '' || b.answer == null ? -1 : intOr(b.answer, -1, -1, options.length - 1);
    }
    return {kind, q, after, options: JSON.stringify(options), answer};
  };
  r('POST', 'staff/lc/handouts/:id/checkpoints', STAFF, c => {
    const h = handoutOr404(c), f = cpFields(c.b, h);
    const id = Number(run('INSERT INTO checkpoints(handout_id,after,pos,kind,q,options,answer) VALUES(?,?,(SELECT COALESCE(MAX(pos),0)+1 FROM checkpoints WHERE handout_id=?),?,?,?,?)', h.id, f.after, h.id, f.kind, f.q, f.options, f.answer).lastInsertRowid);
    audit(c.u.id, 'lc-checkpoint-add', 'checkpoint:' + id); return {id};
  });
  r('PUT', 'staff/lc/checkpoints/:id', STAFF, c => {
    const x = cpOr404(c), h = get('SELECT * FROM handouts WHERE id=?', x.handout_id), f = cpFields(c.b, h);
    run('UPDATE checkpoints SET after=?,kind=?,q=?,options=?,answer=? WHERE id=?', f.after, f.kind, f.q, f.options, f.answer, x.id); audit(c.u.id, 'lc-checkpoint-edit', 'checkpoint:' + x.id); return {ok: true};
  });
  r('DELETE', 'staff/lc/checkpoints/:id', STAFF, c => { const x = cpOr404(c); tx(() => { run('DELETE FROM cp_answers WHERE checkpoint_id=?', x.id); run('DELETE FROM checkpoints WHERE id=?', x.id); }); audit(c.u.id, 'lc-checkpoint-delete', 'checkpoint:' + x.id); return {ok: true}; });
  r('POST', 'staff/lc/checkpoints/:id/move', STAFF, c => { const x = cpOr404(c); move(checkpointsOf(x.handout_id), x.id, c.b.dir, 'checkpoints'); return {ok: true}; });

  // ---------- staff: review lists. A lecturer sees only their own programmes. ----------
  const ALL = u => u.role === 'admin' || u.role === 'director' ? 1 : 0;
  const STATUS = ['pending', 'done', 'not_done'];
  const stOf = q => STATUS.includes(q.status) ? q.status : 'pending';
  const page = q => { const l = intOr(q.limit, 40, 1, 200); return [l, intOr(q.page, 0, 0, 1e6) * l]; };
  r('GET', 'staff/lc/responses', STAFF, c => {
    const st = stOf(c.q), [l, o] = page(c.q), short = Math.ceil(LC().min_words * 1.25);
    const counts = Object.fromEntries(all('SELECT r.status,COUNT(*) n FROM daily_responses r JOIN enrollments e ON e.id=r.enrollment_id WHERE r.sampled=1 AND (?=1 OR e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?)) GROUP BY r.status', ALL(c.u), c.u.id).map(x => [x.status, x.n]));
    const items = all(`SELECT r.id,r.body,r.words,r.status,r.note,r.created,r.reviewed_at,e.id AS enrollment_id,u.name,u.student_no,h.title AS handout,m.title AS course,p.title AS programme,hs.opened_at,hs.finished_at
      FROM daily_responses r JOIN enrollments e ON e.id=r.enrollment_id JOIN users u ON u.id=e.user_id JOIN handouts h ON h.id=r.handout_id JOIN modules m ON m.id=h.module_id JOIN programs p ON p.id=e.program_id
      LEFT JOIN handout_state hs ON hs.enrollment_id=r.enrollment_id AND hs.handout_id=r.handout_id
      WHERE r.sampled=1 AND r.status=? AND (?=1 OR e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?)) ORDER BY CASE WHEN ?='pending' THEN julianday(r.created) ELSE -julianday(r.created) END LIMIT ? OFFSET ?`, st, ALL(c.u), c.u.id, st, l, o)
      .map(x => ({...x, short: x.words < short, minutes: minutesBetween(x.opened_at, x.finished_at), replies: repliesOf(x.enrollment_id, 'response', x.id)}));
    return {counts, items, fast_minutes: LC().fast_minutes};
  });
  const decide = (table, label) => c => {
    const x = get(table === 'daily_responses'
      ? 'SELECT r.*,e.user_id,e.program_id,h.title FROM daily_responses r JOIN enrollments e ON e.id=r.enrollment_id JOIN handouts h ON h.id=r.handout_id WHERE r.id=?'
      : 'SELECT r.*,e.user_id,e.program_id,m.title FROM reflections r JOIN enrollments e ON e.id=r.enrollment_id JOIN modules m ON m.id=r.module_id WHERE r.id=?', Number(c.p[0]));
    if (!x || !canProg(c.u, x.program_id)) bad('Not found', 404);
    const st = c.b.status === 'not_done' ? 'not_done' : c.b.status === 'done' ? 'done' : bad('Choose Done or Not done'), note = v(c.b.note, 1000);
    if (st === 'not_done' && note.length < 5) bad('Tell the student in a sentence what to do again');
    run(table === 'daily_responses' ? 'UPDATE daily_responses SET status=?,note=?,reviewed_by=?,reviewed_at=? WHERE id=?' : 'UPDATE reflections SET status=?,note=?,reviewed_by=?,reviewed_at=? WHERE id=?', st, note, c.u.id, now(), x.id);
    const u = get('SELECT id,name,email FROM users WHERE id=?', x.user_id);
    if (st === 'not_done' && u) notify(u, `Please redo your ${label}`, `Your tutor looked at your ${label} for "${x.title}" and asked you to do it again:\n\n${note}`, {text: 'Open my learning', url: BASE + '/#learn'});
    audit(c.u.id, `lc-${table === 'daily_responses' ? 'response' : 'reflection'}-${st}`, `${table}:${x.id}`); return {ok: true};
  };
  r('POST', 'staff/lc/responses/:id', STAFF, decide('daily_responses', 'daily response'));
  r('GET', 'staff/lc/reflections', STAFF, c => {
    const st = stOf(c.q), [l, o] = page(c.q);
    const counts = Object.fromEntries(all('SELECT r.status,COUNT(*) n FROM reflections r JOIN enrollments e ON e.id=r.enrollment_id WHERE r.sampled=1 AND (?=1 OR e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?)) GROUP BY r.status', ALL(c.u), c.u.id).map(x => [x.status, x.n]));
    const items = all(`SELECT r.id,r.kind,r.seconds,r.words,r.body,r.status,r.note,r.created,(r.file<>'') AS has_audio,e.id AS enrollment_id,u.name,u.student_no,m.title AS course,p.title AS programme
      FROM reflections r JOIN enrollments e ON e.id=r.enrollment_id JOIN users u ON u.id=e.user_id JOIN modules m ON m.id=r.module_id JOIN programs p ON p.id=e.program_id
      WHERE r.sampled=1 AND r.status=? AND (?=1 OR e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?)) ORDER BY CASE WHEN ?='pending' THEN julianday(r.created) ELSE -julianday(r.created) END LIMIT ? OFFSET ?`, st, ALL(c.u), c.u.id, st, l, o)
      .map(x => ({...x, replies: repliesOf(x.enrollment_id, 'reflection', x.id)}));
    return {counts, items};
  });
  r('POST', 'staff/lc/reflections/:id', STAFF, decide('reflections', 'end-of-course reflection'));
  // the two written answers of a course quiz: a tutor reads each against its marking guide and gives 0 to 5
  r('GET', 'staff/lc/written', STAFF, c => {
    const st = c.q.status === 'marked' ? 'marked' : 'pending', [l, o] = page(c.q);
    const counts = Object.fromEntries(all("SELECT a.w_status s,COUNT(*) n FROM quiz_attempts a JOIN enrollments e ON e.id=a.enrollment_id WHERE a.w_status IN ('pending','marked') AND (?=1 OR e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?)) GROUP BY a.w_status", ALL(c.u), c.u.id).map(x => [x.s, x.n]));
    const items = all(`SELECT a.id,a.pct,a.obj,a.obj_n,a.written,a.w_status,a.w_note,a.created,a.marked_at,e.id AS enrollment_id,u.name,u.student_no,m.title AS course,m.quiz_written,p.title AS programme,p.pass_mark
      FROM quiz_attempts a JOIN enrollments e ON e.id=a.enrollment_id JOIN users u ON u.id=e.user_id JOIN modules m ON m.id=a.module_id JOIN programs p ON p.id=e.program_id
      WHERE a.w_status=? AND (?=1 OR e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?)) ORDER BY CASE WHEN ?='pending' THEN julianday(a.created) ELSE -julianday(a.marked_at) END LIMIT ? OFFSET ?`, st, ALL(c.u), c.u.id, st, l, o)
      .map(x => ({...x, written: pj(x.written, []), how: (writtenOf(x) || {}).how || '', quiz_written: undefined}));
    return {counts, items};
  });
  r('POST', 'staff/lc/written/:id', STAFF, c => {
    const a = get("SELECT a.*,e.user_id,e.program_id,m.title,p.pass_mark FROM quiz_attempts a JOIN enrollments e ON e.id=a.enrollment_id JOIN modules m ON m.id=a.module_id JOIN programs p ON p.id=e.program_id WHERE a.id=? AND a.w_status IN ('pending','marked')", Number(c.p[0]));
    if (!a || !canProg(c.u, a.program_id)) bad('Not found', 404);
    const w = pj(a.written, []), marks = Array.isArray(c.b.marks) ? c.b.marks : [], note = v(c.b.note, 1500);
    w.forEach((x, i) => { const k = Number(marks[i]); if (!Number.isInteger(k) || k < 0 || k > x.marks) bad(`Give each answer a mark from 0 to ${x.marks}`); x.got = k; });
    const got = w.reduce((t, x) => t + x.got, 0), max = w.reduce((t, x) => t + x.marks, 0), pct = Math.round(((a.obj || 0) + got) / ((a.obj_n || 0) + max) * 100);
    run("UPDATE quiz_attempts SET written=?,w_status='marked',w_note=?,marked_by=?,marked_at=?,pct=? WHERE id=?", JSON.stringify(w), note, c.u.id, now(), pct, a.id);
    const u = get('SELECT id,name,email FROM users WHERE id=?', a.user_id);
    if (u) notify(u, 'Your written answers are marked', `Your tutor has marked the written answers of your quiz for "${a.title}": ${got} out of ${max} marks. With your ${a.obj} out of ${a.obj_n} on the other questions, your result for this attempt is ${pct}%. ${pct >= a.pass_mark ? 'You have passed this quiz.' : `You need ${a.pass_mark}% to pass, so please sit the quiz again.`}${note ? '\n\nYour tutor wrote:\n' + note : ''}`, {text: 'Open my course', url: BASE + '/#dashboard'});
    audit(c.u.id, 'lc-written-marked', 'attempt:' + a.id); return {ok: true, pct};
  });
  // written checkpoint answers, for a lecturer or admin to read and reply to: 'open' has no reply yet, 'replied' has one
  r('GET', 'staff/lc/answers', STAFF, c => {
    const st = c.q.status === 'replied' ? 'replied' : 'open', [l, o] = page(c.q);
    const has = "EXISTS(SELECT 1 FROM lc_replies r WHERE r.enrollment_id=a.enrollment_id AND r.kind='checkpoint' AND r.ref_id=a.checkpoint_id)";
    const notHas = 'NOT ' + has; // fixed text only: nothing a person sends goes into the query except through ? placeholders
    const from = `FROM cp_answers a JOIN checkpoints c ON c.id=a.checkpoint_id JOIN handouts h ON h.id=c.handout_id JOIN modules m ON m.id=h.module_id
      JOIN enrollments e ON e.id=a.enrollment_id JOIN users u ON u.id=e.user_id JOIN programs p ON p.id=e.program_id
      WHERE c.kind='short' AND (?=1 OR e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?))`;
    const counts = get(`SELECT SUM(CASE WHEN ${has} THEN 0 ELSE 1 END) AS open, SUM(CASE WHEN ${has} THEN 1 ELSE 0 END) AS replied ${from}`, ALL(c.u), c.u.id);
    const items = all(`SELECT a.enrollment_id,a.checkpoint_id,a.answer,a.at,c.q,u.name,u.student_no,h.title AS handout,m.title AS course,p.title AS programme ${from} AND ${st === 'replied' ? has : notHas}
      ORDER BY CASE WHEN ?='open' THEN julianday(a.at) ELSE -julianday(a.at) END LIMIT ? OFFSET ?`, ALL(c.u), c.u.id, st, l, o)
      .map(x => ({...x, replies: repliesOf(x.enrollment_id, 'checkpoint', x.checkpoint_id)}));
    return {counts: {open: counts.open || 0, replied: counts.replied || 0}, items};
  });
  // send a reply. An admin chooses to sign it as the admin or as a lecturer; a lecturer always signs as a lecturer.
  r('POST', 'staff/lc/reply', STAFF, c => {
    throttle('lcrp:' + c.u.id, 200, 3600e3);
    const kind = Object.hasOwn(REPLY_KINDS, c.b.kind) ? c.b.kind : bad('Choose what you are replying to');
    const ref = Number(c.b.ref_id), body = v(c.b.body, 2000); if (body.length < 2) bad('Write your reply');
    let x;
    if (kind === 'checkpoint') x = get('SELECT a.enrollment_id,e.user_id,e.program_id,h.id AS handout_id,h.title FROM cp_answers a JOIN checkpoints c ON c.id=a.checkpoint_id JOIN handouts h ON h.id=c.handout_id JOIN enrollments e ON e.id=a.enrollment_id WHERE a.enrollment_id=? AND a.checkpoint_id=?', Number(c.b.enrollment_id), ref);
    else if (kind === 'response') x = get('SELECT r.enrollment_id,e.user_id,e.program_id,h.id AS handout_id,h.title FROM daily_responses r JOIN enrollments e ON e.id=r.enrollment_id JOIN handouts h ON h.id=r.handout_id WHERE r.id=?', ref);
    else x = get('SELECT r.enrollment_id,e.user_id,e.program_id,NULL AS handout_id,m.title FROM reflections r JOIN enrollments e ON e.id=r.enrollment_id JOIN modules m ON m.id=r.module_id WHERE r.id=?', ref);
    if (!x || !canProg(c.u, x.program_id)) bad('Not found', 404);
    const as = c.u.role === 'admin' && c.b.as === 'admin' ? 'admin' : 'lecturer';
    const id = Number(run('INSERT INTO lc_replies(enrollment_id,kind,ref_id,author_id,as_role,body,created) VALUES(?,?,?,?,?,?,?)', x.enrollment_id, kind, ref, c.u.id, as, body, now()).lastInsertRowid);
    const u = get('SELECT id,name,email FROM users WHERE id=?', x.user_id), who = as === 'admin' ? 'The Academy admin' : `Your lecturer, ${c.u.name}`;
    if (u) notify(u, `${as === 'admin' ? 'The admin' : 'Your lecturer'} replied to your ${REPLY_KINDS[kind]}`, `${who} replied to your ${REPLY_KINDS[kind]} for "${x.title}":\n\n${body}`,
      {text: x.handout_id ? 'Open the handout' : 'Open my learning', url: BASE + (x.handout_id ? '/#handout/' + x.handout_id : '/#learn')});
    audit(c.u.id, 'lc-reply', `${kind}:${x.enrollment_id}:${ref}`); return {ok: true, id};
  });
  // the writer of a reply, or an admin, can take it back
  r('DELETE', 'staff/lc/reply/:id', STAFF, c => {
    const x = get('SELECT r.*,e.program_id FROM lc_replies r JOIN enrollments e ON e.id=r.enrollment_id WHERE r.id=?', Number(c.p[0]));
    if (!x || !canProg(c.u, x.program_id) || (x.author_id !== c.u.id && c.u.role !== 'admin')) bad('Not found', 404);
    run('DELETE FROM lc_replies WHERE id=?', x.id); audit(c.u.id, 'lc-reply-delete', 'reply:' + x.id); return {ok: true};
  });
  r('GET', 'staff/lc/record/:id', STAFF, c => {
    const e = get('SELECT id,program_id FROM enrollments WHERE id=?', Number(c.p[0])); if (!e || !canProg(c.u, e.program_id)) bad('Not found', 404);
    return recordOf(e.id, {texts: true, answers: true, replies: true});
  });
  // students whose work came in too fast or too short, across the programmes this person teaches
  r('GET', 'staff/lc/flags', STAFF, c => {
    const s = LC(), short = Math.ceil(s.min_words * 1.25);
    const rows = all(`SELECT e.id AS enrollment_id,u.name,u.student_no,p.title AS programme,
        SUM(CASE WHEN hs.finished_at IS NOT NULL AND (julianday(hs.finished_at)-julianday(hs.opened_at))*1440 < ? THEN 1 ELSE 0 END) AS fast,
        (SELECT COUNT(*) FROM daily_responses r WHERE r.enrollment_id=e.id AND r.words < ?) AS short
      FROM enrollments e JOIN users u ON u.id=e.user_id JOIN programs p ON p.id=e.program_id LEFT JOIN handout_state hs ON hs.enrollment_id=e.id
      WHERE p.lc=1 AND e.status IN ('active','completed') AND (?=1 OR e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?))
      GROUP BY e.id HAVING fast>0 OR short>0 ORDER BY fast+short DESC LIMIT 200`, s.fast_minutes, short, ALL(c.u), c.u.id);
    return {fast_minutes: s.fast_minutes, short_words: short, items: rows};
  });

  // ---------- admin: settings and the switch for each programme ----------
  r('GET', 'admin/lc/settings', ADMIN, () => ({...LC(), days: LC().days.join(','), programmes: all('SELECT id,title,lc FROM programs ORDER BY pos,id')}));
  r('PUT', 'admin/lc/settings', ADMIN, c => {
    const b = c.b, days = String(b.days || '').split(',').map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6);
    if (!days.length) bad('Choose at least one day on which handouts open');
    setSetting('lc_per_day', intOr(b.per_day, 1, 1, 20)); setSetting('lc_days', [...new Set(days)].sort().join(','));
    setSetting('lc_min_words', intOr(b.min_words, 80, 10, 1000)); setSetting('lc_fast_minutes', intOr(b.fast_minutes, 5, 0, 240));
    setSetting('lc_voice_min', intOr(b.voice_min, 90, 10, 600)); setSetting('lc_written_words', intOr(b.written_words, 120, 50, 3000));
    setSetting('lc_sample', intOr(b.sample, 100, 0, 100)); setSetting('lc_voice_sample', intOr(b.voice_sample, 100, 0, 100));
    if (v(b.reflect_q, 600).length >= 10) setSetting('lc_reflect_q', v(b.reflect_q, 600));
    if (v(b.reflect_prompt, 600).length >= 10) setSetting('lc_reflect_prompt', v(b.reflect_prompt, 600));
    audit(c.u.id, 'lc-settings', ''); return {ok: true};
  });
  r('PUT', 'admin/programs/:id/lc', ADMIN, c => {
    const p = get('SELECT id,title FROM programs WHERE id=?', Number(c.p[0])); if (!p) bad('Not found', 404);
    run('UPDATE programs SET lc=? WHERE id=?', c.b.on ? 1 : 0, p.id); audit(c.u.id, c.b.on ? 'lc-on' : 'lc-off', 'prog:' + p.id, p.title); return {ok: true};
  });
}
