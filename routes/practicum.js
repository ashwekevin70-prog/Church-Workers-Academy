// The practicum (CWS 137, Advanced Diploma): the project brief and the supervisor's answer to it, the practicum log, and the
// recorded presentation, all kept on the portal. The supervisor is the student's Pastor or a leader the Pastor names; they answer
// on a private link and need no account.
import fs from 'node:fs';
import path from 'node:path';
import {get, all, run, ROOT} from '../lib/db.js';
import {bad, v, BASE, Raw, audit, saveStream, rid, intOr, setting} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {canProg, assignmentsOf} from '../lib/domain.js';
import {isProject} from '../lib/checks.js';
import {todayISO, addDays} from '../lib/runs.js';

const STAFF = ['admin', 'lecturer'], ADMIN = ['admin'], DIR = path.join(ROOT, 'storage', 'practicum');
const CHUNK = 8 * 1024 * 1024, MAX = 400 * 1024 * 1024;
fs.mkdirSync(DIR, {recursive: true});
const pj = (s, d) => { try { const x = JSON.parse(s); return x == null ? d : x; } catch { return d; } };
const admins = () => all("SELECT id,name,email FROM users WHERE role='admin' AND active=1");
// the lines of Form 1, in order: [key, the line, must be filled before it is sent]
export const BRIEF = [['department', 'Your department', 1], ['title', 'Title of the project', 1], ['need', '1. The need: what is happening, and to whom', 1], ['facts', '2. The starting facts, with their source', 1],
  ['done', '3. The done sentence: "By Day 18..."', 1], ['people', '4. The people: each piece of work, and its one owner (by number)', 1], ['days', '5. The days: what happens on which day', 1],
  ['sundays', '6. My Sundays and other trial days before Day 19', 0], ['cost', '7. The cost: money asked for, and what we do if it is not approved', 0], ['agree', '8. Who must agree, and who must be told', 0],
  ['risks', '9. Two things that may go wrong, and what I shall do', 0], ['keeper', '10. Who will keep this after Day 21', 0], ['prayer', '11. What I am asking God for', 0], ['next', 'The next step: what, who and when', 0]];
const ANSWERS = {approved: 'Approved', changes: 'Approved with these changes', no: 'Not this one'};
// the project course of a programme (all 100 marks on its assignments), or nothing
const projectOf = pid => all('SELECT * FROM modules WHERE program_id=? ORDER BY pos,id', pid).find(isProject);
const rowOf = id => get('SELECT * FROM practicum WHERE enrollment_id=?', id) || {enrollment_id: id, brief: '', log: '[]', sup_name: '', sup_role: '', sup_email: '', sup_key: '', answer: '', answer_note: '', answer_hold: '', answer_name: '', video_file: '', video_size: 0};
const ensure = id => { run('INSERT OR IGNORE INTO practicum(enrollment_id) VALUES(?)', id); return rowOf(id); };
const dayNo = e => e.run_start ? Math.floor((Date.parse(todayISO()) - Date.parse(String(e.run_start).slice(0, 10))) / 864e5) + 1 : 0;
const cleanBrief = b => {
  const o = {}; for (const [k] of BRIEF) o[k] = v(b && b[k], 3000);
  o.measures = (Array.isArray(b && b.measures) ? b.measures : []).slice(0, 3).map(m => ({m: v(m && m.m, 300), before: v(m && m.before, 200), target: v(m && m.target, 200)}));
  while (o.measures.length < 3) o.measures.push({m: '', before: '', target: ''});
  return o;
};
const out = (e, x, staff) => ({enrollment_id: e.id, title: e.title, course: (projectOf(e.program_id) || {}).title || '', status: e.status, day: dayNo(e), lines: BRIEF, brief: cleanBrief(pj(x.brief, {})),
  supervisor: {name: x.sup_name, role: x.sup_role, email: x.sup_email}, sent_at: x.sent_at || '', link: x.sup_key ? `${BASE}/#brief/${x.sup_key}` : '',
  answer: x.answer, answer_word: ANSWERS[x.answer] || '', answer_note: x.answer_note, answer_hold: x.answer_hold, answer_name: x.answer_name, answer_at: x.answer_at || '',
  // the brief may be changed until it is sent, and again if the supervisor asks for changes or says no
  can_edit: !x.sent_at || x.answer === 'changes' || x.answer === 'no', approved: x.answer === 'approved' || x.answer === 'changes',
  log: pj(x.log, []), video: x.video_file ? {size: x.video_size, at: x.video_at, url: staff ? `/api/staff/practicum/${e.id}/video` : `/api/practicum/${e.id}/video`} : null, max_mb: MAX / 1048576, chunk: CHUNK});

// a video plays and seeks only when it is sent in parts (range requests)
function stream(c, x) {
  const f = path.join(DIR, path.basename(x.video_file || '')); if (!x.video_file || !fs.existsSync(f)) bad('This video is no longer on the server', 404);
  const size = fs.statSync(f).size, m = /^bytes=(\d*)-(\d*)$/.exec(c.req.headers.range || ''), h = {'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store'}, type = x.video_mime || 'video/mp4';
  if (!m) return new Raw({type, stream: fs.createReadStream(f), headers: {...h, 'Content-Length': String(size)}});
  const start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]), end = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) return new Raw({status: 416, type, headers: {...h, 'Content-Range': `bytes */${size}`}, body: ''});
  return new Raw({status: 206, type, stream: fs.createReadStream(f, {start, end}), headers: {...h, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1)}});
}
function videoType(f) {
  const b = Buffer.alloc(12), fd = fs.openSync(f, 'r'); fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd);
  if (b.slice(4, 8).toString() === 'ftyp') return b.slice(8, 10).toString() === 'qt' ? ['mov', 'video/quicktime'] : ['mp4', 'video/mp4'];
  if (b.slice(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return ['webm', 'video/webm'];
  return null;
}
// The presentation is kept for marking only: once the diploma is issued the video is deleted from the server. For a student who
// does not receive the diploma it goes 44 days after the intake closes (30 days to appeal and 14 for the answer); moving to a later
// intake moves that day too. A video still waiting to be marked, or a finished programme waiting for its diploma, is kept.
export function sweepPracticumVideos() {
  let n = 0;
  for (const x of all("SELECT p.enrollment_id,p.video_file FROM practicum p JOIN certificates c ON c.enrollment_id=p.enrollment_id WHERE p.video_file<>'' AND c.status='valid' UNION SELECT p.enrollment_id,p.video_file FROM practicum p JOIN enrollments e ON e.id=p.enrollment_id WHERE p.video_file<>'' AND e.status<>'completed' AND e.run_end<>'' AND e.run_end<? AND NOT EXISTS(SELECT 1 FROM submissions s WHERE s.enrollment_id=e.id AND s.score IS NULL)", addDays(todayISO(), -44))) {
    fs.unlink(path.join(DIR, path.basename(x.video_file)), () => {}); run("UPDATE practicum SET video_file='',video_mime='' WHERE enrollment_id=?", x.enrollment_id); n++;
  }
  return n;
}
// One-time settings on the practicum course: its four guides open on Days 1, 5, 12 and 17 (after handouts 1, 8, 21 and 30 of the
// other courses), and the presentation is uploaded on the portal instead of being sent as a link.
export function practicumSetup() {
  let n = 0;
  for (const m of all("SELECT * FROM modules WHERE title LIKE 'CWS 137 %'")) {
    const hs = all('SELECT id,rel FROM handouts WHERE module_id=? ORDER BY pos,id', m.id);
    if (hs.length === 4) [1, 8, 21, 30].forEach((rel, i) => { if (hs[i].rel !== rel) { run('UPDATE handouts SET rel=? WHERE id=?', rel, hs[i].id); n++; } });
    const a = 'and send a private link to it here by Day 20', b = 'and upload it on your Practicum page (the button on this course) by Day 20';
    if (String(m.assignments || '').includes(a)) { run('UPDATE modules SET assignments=replace(assignments,?,?) WHERE id=?', a, b, m.id); n++; }
  }
  return n;
}

export default function practicumRoutes(r) {
  const own = c => {
    const e = get('SELECT e.*,p.title FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.id=? AND e.user_id=?', Number(c.p[0]), c.u.id);
    if (!e || !projectOf(e.program_id)) bad('Not found', 404); return e;
  };
  const active = e => { if (e.status !== 'active') bad(e.status === 'completed' ? 'You have already completed this programme' : 'Your programme is not active'); };
  r('GET', 'practicum/:id', 'any', c => { const e = own(c); return out(e, rowOf(e.id)); });
  // save the brief as it is being written
  r('PUT', 'practicum/:id', 'any', c => {
    const e = own(c); active(e); const x = ensure(e.id);
    if (x.sent_at && x.answer !== 'changes' && x.answer !== 'no') bad(x.answer === 'approved' ? 'Your brief is approved. If the project must become smaller or different, use a Change Note (Form 4).' : 'Your brief is with your supervisor. You can change it once they have answered.');
    run('UPDATE practicum SET brief=?,saved_at=? WHERE enrollment_id=?', JSON.stringify(cleanBrief(c.b.brief)), new Date().toISOString(), e.id);
    return out(e, rowOf(e.id));
  });
  // send the brief to the supervisor: by email if an address is given, and always as a private link the student may pass on
  r('POST', 'practicum/:id/send', 'any', c => {
    const e = own(c); active(e); const x = ensure(e.id), b = cleanBrief(pj(x.brief, {}));
    if (x.answer === 'approved') bad('Your brief is already approved');
    const miss = BRIEF.filter(([k, , must]) => must && b[k].length < 3).map(([, label]) => label);
    if (miss.length) bad('Fill these lines of the brief first: ' + miss.join('; '));
    if (!b.measures[0].m) bad('Write at least one measure, with how things stand before and your target');
    const name = v(c.b.name, 120), role = v(c.b.role, 160), email = v(c.b.email, 160).toLowerCase();
    if (name.length < 3) bad("Write your supervisor's name");
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) bad('Check the email address');
    if (email && email === String(c.u.email || '').toLowerCase()) bad("Give your supervisor's own email address, not yours. Nobody approves for another person.");
    const key = x.sup_key || rid(16);
    run("UPDATE practicum SET sup_name=?,sup_role=?,sup_email=?,sup_key=?,sent_at=?,answer='',answer_note='',answer_hold='',answer_name='',answer_at=NULL WHERE enrollment_id=?", name, role, email, key, new Date().toISOString(), e.id);
    if (email) notify({email, name}, `Please read ${c.u.name}'s practicum project brief`, `${c.u.name} is studying ${e.title} at Church Workers Academy and has named you as the supervisor of their practicum: one real project in their own department, led over about three weeks.\n\nThe project is "${b.title}". Please read the one-page brief and give your answer: approved, approved with changes, or not this one. It takes a few minutes, and you do not need an account.`, {text: 'Read the brief', url: `${BASE}/#brief/${key}`});
    audit(c.u.id, 'practicum-send', 'enr:' + e.id, email ? 'email' : 'link'); return out(e, rowOf(e.id));
  });
  // the supervisor's page, by private link
  const byKey = c => {
    const k = String(c.p[0] || ''), x = /^[0-9a-f]{32}$/.test(k) && get('SELECT * FROM practicum WHERE sup_key=?', k);
    const e = x && get('SELECT e.*,p.title,u.name,u.church,u.email AS u_email FROM enrollments e JOIN programs p ON p.id=e.program_id JOIN users u ON u.id=e.user_id WHERE e.id=?', x.enrollment_id);
    if (!e) bad('This link is not valid. Ask the student to send it again.', 404); return [e, x];
  };
  r('GET', 'practicum-brief/:s', null, c => {
    const [e, x] = byKey(c);
    return {student: e.name, church: e.church || '', title: e.title, lines: BRIEF, brief: cleanBrief(pj(x.brief, {})), supervisor: x.sup_name, answer: x.answer, answer_word: ANSWERS[x.answer] || '', answer_at: x.answer_at || ''};
  });
  r('POST', 'practicum-brief/:s', null, c => {
    const [e, x] = byKey(c), answer = ANSWERS[c.b.answer] ? c.b.answer : bad('Choose your answer'), name = v(c.b.name, 160), note = v(c.b.note, 2000), hold = v(c.b.hold, 1000);
    if (c.u && c.u.id === e.user_id) bad('This page is for your supervisor. Send them the link. Nobody approves for another person.', 403);
    if (x.answer === 'approved') bad('This brief has already been approved');
    if (name.length < 3) bad('Please write your name and role');
    if (answer !== 'approved' && note.length < 5) bad(answer === 'changes' ? 'Please write the changes you ask for' : 'Please write the reason in a line or two');
    run('UPDATE practicum SET answer=?,answer_note=?,answer_hold=?,answer_name=?,answer_at=? WHERE enrollment_id=?', answer, note, hold, name, new Date().toISOString(), e.id);
    audit(0, 'practicum-answer', 'enr:' + e.id, `${answer} by ${name}`);
    notify({id: e.user_id, name: e.name, email: e.u_email}, answer === 'no' ? 'Your supervisor asks for a different project' : 'Your project brief is approved',
      `${name} has answered your practicum project brief: ${ANSWERS[answer]}.${note ? `\n\n${answer === 'no' ? 'The reason' : 'They wrote'}:\n${note}` : ''}${hold ? `\n\nThey ask you not to touch:\n${hold}` : ''}\n\n${answer === 'no' ? 'Sit with your supervisor, choose again, and send the new brief.' : 'Your Practicum Log is now open. Write it on the same day as the work.'}`, {text: 'Open my practicum', url: `${BASE}/#practicum/${e.id}`});
    return {ok: true, answer};
  });
  // the log: written on the day, one line at a time. A line about an earlier day is marked as written later.
  r('POST', 'practicum/:id/log', 'any', c => {
    const e = own(c); active(e); const x = ensure(e.id);
    if (x.answer !== 'approved' && x.answer !== 'changes') bad('Your Practicum Log opens when your supervisor has approved your brief');
    const today = dayNo(e), day = intOr(c.b.day, today, 1, 26), done = v(c.b.done, 1500), who = v(c.b.who, 200), learned = v(c.b.learned, 1500);
    if (today && day > today) bad('You cannot write the log of a day that has not come');
    if (done.length < 3) bad('Write what was done');
    const log = pj(x.log, []); if (log.length >= 300) bad('Your log is full. Write to the school on the Contact page.');
    log.push({day, done, who, learned, at: new Date().toISOString(), late: !!today && day < today});
    run('UPDATE practicum SET log=? WHERE enrollment_id=?', JSON.stringify(log), e.id); return out(e, rowOf(e.id));
  });
  // the recorded presentation, sent in parts so that a weak connection can carry it
  r('PUT', 'practicum/:id/video', 'any', async c => {
    const e = own(c); active(e); ensure(e.id);
    const part = intOr(c.q.part, 0, 0, 1000), parts = intOr(c.q.parts, 1, 1, 1000), size = intOr(c.q.size, 0, 0, MAX * 2);
    if (size > MAX) bad(`That video is larger than ${MAX / 1048576} MB. Record at a lower quality (480p or 720p) and send it again.`);
    const tmp = path.join(DIR, `up-${e.id}.tmp`), piece = path.join(DIR, `up-${e.id}-${Date.now()}.piece`);
    const have = fs.existsSync(tmp) ? fs.statSync(tmp).size : 0;
    if (part === 0 && have) fs.unlinkSync(tmp); else if (part > 0 && have !== part * CHUNK) bad('The upload lost its place. Please start it again.', 409);
    await saveStream(c.req, piece, CHUNK + 1024); fs.appendFileSync(tmp, fs.readFileSync(piece)); fs.unlinkSync(piece);
    const now = fs.statSync(tmp).size; if (now > MAX) { fs.unlinkSync(tmp); bad('That video is too large'); }
    if (part < parts - 1) return {ok: true, received: now};
    const t = videoType(tmp); if (!t) { fs.unlinkSync(tmp); bad('That file is not a video we can play. Upload an MP4 or MOV video from your phone.'); }
    if (now < 200 * 1024) { fs.unlinkSync(tmp); bad('That video is too short. The presentation is 10 to 12 minutes.'); }
    const x = rowOf(e.id), name = `presentation-${e.id}-${Date.now()}.${t[0]}`; fs.renameSync(tmp, path.join(DIR, name));
    if (x.video_file) fs.unlink(path.join(DIR, path.basename(x.video_file)), () => {});
    run('UPDATE practicum SET video_file=?,video_mime=?,video_size=?,video_at=? WHERE enrollment_id=?', name, t[1], now, new Date().toISOString(), e.id);
    // hand it in as the "Recorded presentation" assignment, so that it is marked like the other work
    const m = projectOf(e.program_id), a = assignmentsOf(m, get('SELECT * FROM programs WHERE id=?', e.program_id)).find(z => /presentation/i.test(z.title));
    if (a) {
      const cap = intOr(setting('assignment_attempts', '2'), 2, 1, 20), sent = get('SELECT COUNT(*) n,SUM(score IS NULL) pend FROM submissions WHERE enrollment_id=? AND module_id=? AND assignment_no=?', e.id, m.id, a.no);
      if (!sent.pend && sent.n < cap) run('INSERT INTO submissions(enrollment_id,module_id,body,assignment_no) VALUES(?,?,?,?)', e.id, m.id, 'My recorded presentation is uploaded on the portal. Watch it under Learning checks, Practicum.', a.no);
    }
    for (const ad of admins()) notify(ad, 'A practicum presentation is waiting', `${c.u.name} has uploaded the recorded presentation for ${e.title}. A panel of two watches and marks it.`, {text: 'Open the practicum list', url: BASE + '/#lcadmin'});
    audit(c.u.id, 'practicum-video', 'enr:' + e.id, String(now)); return {ok: true, done: true, practicum: out(e, rowOf(e.id))};
  }, {raw: true});
  r('GET', 'practicum/:id/video', 'any', c => stream(c, rowOf(own(c).id)));

  // ---- staff: every practicum, with the brief, the supervisor's answer, the log and the video ----
  const staffEnr = c => { const e = get('SELECT e.*,p.title,u.name,u.student_no FROM enrollments e JOIN programs p ON p.id=e.program_id JOIN users u ON u.id=e.user_id WHERE e.id=?', Number(c.p[0])); if (!e || !canProg(c.u, e.program_id)) bad('Not found', 404); return e; };
  r('GET', 'staff/practicum', STAFF, c => {
    const pids = all('SELECT id FROM programs').map(p => p.id).filter(id => canProg(c.u, id) && projectOf(id));
    const items = pids.flatMap(pid => all("SELECT e.*,p.title,u.name,u.student_no FROM enrollments e JOIN programs p ON p.id=e.program_id JOIN users u ON u.id=e.user_id WHERE e.program_id=? AND e.status IN ('active','completed') ORDER BY e.id DESC LIMIT 300", pid))
      .map(e => ({...out(e, rowOf(e.id), true), name: e.name, student_no: e.student_no, run_start: e.run_start}));
    return {items};
  });
  r('GET', 'staff/practicum/:id/video', STAFF, c => stream(c, rowOf(staffEnr(c).id)));
  // the supervisor answered by phone or on paper: the admin records it
  r('POST', 'staff/practicum/:id/approve', ADMIN, c => {
    const e = staffEnr(c), x = ensure(e.id), name = v(c.b.name, 160), note = v(c.b.note, 500);
    if (!pj(x.brief, null)) bad('The student has not written a brief yet');
    if (name.length < 3 || note.length < 3) bad("Write the supervisor's name, and how they approved it, for example \"By phone on 3 March\"");
    run("UPDATE practicum SET answer='approved',answer_name=?,answer_note=?,answer_at=?,sent_at=COALESCE(sent_at,?) WHERE enrollment_id=?", name, 'Recorded by the Academy: ' + note, new Date().toISOString(), new Date().toISOString(), e.id);
    audit(c.u.id, 'practicum-approve', 'enr:' + e.id, note); return {ok: true};
  });
}
