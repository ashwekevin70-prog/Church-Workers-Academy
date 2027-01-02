// The practicum (CWS 137, Advanced Diploma): the project brief and the supervisor's answer to it, the practicum log, and the
// recorded presentation, all kept on the portal. The supervisor is the student's Pastor or a leader the Pastor names; they answer
// on a private link and need no account.
// The same page serves the capstone (CHL 235, Advanced Diploma in Organizational Leadership), with its own forms: the proposal, the
// design page and the halfway page are each decided by the Pastor; the log opens on Day 1; the recording may be sound only; and the
// student books the live questions.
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
// Form 1 of the capstone (the Proposal), Form 2 (the Design Page), Form 4 (the Halfway Page), the One Table, and Form 8 (the booking)
const PROPOSAL = [['me', 'My place in this Church, branch or directorate', 1], ['house', 'The house: what kind, how many people, in which country', 1], ['problem', '1. The problem, in one sentence, with a number in it', 1], ['known', '2. How I know it: counted, seen, said', 1],
  ['unknown', '3. What I do not know yet', 0], ['lives', '4. Where it lives: the one to three courses in which I expect help', 0], ['goal', '5. The goal by Day 19: what will then be true', 1], ['only', '6. What I shall only design, and not do', 0],
  ['agree', '7. Who has to agree, who counts with me, and who walks with me', 1], ['wrong', '8. What could go wrong, and for whom', 0], ['out', '9. What stays out of it', 0], ['ask', '10. What I ask of God', 0]];
const PAPERS = {
  design: {title: 'Design Page', form: 'Form 2', due: 8, lines: [['new', '1. What we know now that we did not know on Day 2', 0], ['cause', '2. The cause, and the answer: "We believe that ... happens, because ... is missing. So we shall ..."', 1], ['aside', '3. The roads that we laid aside, and why', 1], ['courses', '4. The courses that carry it (up to three)', 0],
    ['part', '5. The part that we do by Day 19', 1], ['after', '6. What comes afterwards', 0], ['first', '7. The first step: who, what, when', 1], ['who', '8. Who gets something, who gives something up, and who hears it first, from whom', 0], ['cost', '9. What it costs: people, evenings, money. What stops for it', 0], ['back', '10. If it goes badly: how we take it back', 0], ['word', "11. God's Word in it, and what we pray", 0]]},
  halfway: {title: 'Halfway Page', form: 'Form 4', due: 14, measures: 1, lines: [['did', '1. What we said we would do by now, and what we did', 1], ['else', '3. What else has become better or worse, which we did not plan', 0], ['said', '4. What those whom it touches said: one who was to be helped, one who gave something up, one who was silent or against it', 0],
    ['door', '5. Through which door? Not done / does not reach the cause / too early / somebody is paying for it', 0], ['keep', '6. What we keep', 1], ['change', '7. What we change, and why (one to three things)', 1], ['goal', '8. Does the goal stay? If not: the old goal, and the new one beside it', 1], ['over', '9. Who takes this over from me, and from which day', 0]]}
};
const TABLE = [['c231', '231: Gap, overlap, bottleneck or breakdown? Who decides?'], ['c232', '232: What have we taught here without saying it? At which joint does it fall?'], ['c233', '233: What happens if this one person is not there?'], ['c234', '234: Who is carrying it, and who has never been asked?'], ['c236', '236: Where is it talked about, and does anything come of it?'],
  ['c237', '237: How does it look from the house that is furthest away?'], ['c238', '238: What if it goes wrong on the worst possible day?'], ['c239', '239: Which one page will hold it?'], ['c240', '240: Which tool or list carries it, and who has the key?']];
const BOOKING = [['times', 'Three times which would suit me on Day 20 or Day 21 (with the extension: Day 25 or Day 26)', 1], ['zone', 'My time zone', 1], ['way', 'I would like: picture and sound, sound only, or an ordinary telephone call', 1], ['phone', 'The number at which you can reach me if the line breaks, and a second one', 1],
  ['power', 'When is the power or the network usually there?', 0], ['help', 'Is there anything which would help me to hear, to see, to speak or to understand?', 0], ['beside', 'Somebody will sit beside me to help with the language or the telephone (their task, and not their name)', 0]];
const KINDS = {
  practicum: {lines: BRIEF, title: 'title', name: 'practicum', brief: 'project brief', signer: 'supervisor', minutes: '10 to 12 minutes', log: 'Practicum Log', logWait: 1},
  capstone: {lines: PROPOSAL, title: 'problem', name: 'capstone', brief: 'proposal', signer: 'Pastor', minutes: '12 to 15 minutes', log: 'Implementation Log', sound: 1}
};
const ANSWERS = {approved: 'Approved', changes: 'Approved with these changes', no: 'Not this one'};
// the project course of a programme (all 100 marks on its assignments), or nothing
const projectOf = pid => all('SELECT * FROM modules WHERE program_id=? ORDER BY pos,id', pid).find(isProject);
const kindOf = pid => /^CHL 235 /.test((projectOf(pid) || {}).title || '') ? 'capstone' : 'practicum';
const rowOf = id => get('SELECT * FROM practicum WHERE enrollment_id=?', id) || {enrollment_id: id, brief: '', log: '[]', sup_name: '', sup_role: '', sup_email: '', sup_key: '', answer: '', answer_note: '', answer_hold: '', answer_name: '', video_file: '', video_size: 0, papers: '{}'};
const ensure = id => { run('INSERT OR IGNORE INTO practicum(enrollment_id) VALUES(?)', id); return rowOf(id); };
const dayNo = e => e.run_start ? Math.floor((Date.parse(todayISO()) - Date.parse(String(e.run_start).slice(0, 10))) / 864e5) + 1 : 0;
const fill = (lines, b) => { const o = {}; for (const [k] of lines) o[k] = v(b && b[k], 3000); return o; };
const measures = (b, extra) => { const a = (Array.isArray(b && b.measures) ? b.measures : []).slice(0, 3).map(m => ({m: v(m && m.m, 300), before: v(m && m.before, 200), target: v(m && m.target, 200), ...(extra ? {[extra]: v(m && m[extra], 300)} : {})})); while (a.length < 3) a.push({m: '', before: '', target: '', ...(extra ? {[extra]: ''} : {})}); return a; };
const cleanBrief = (b, kind = 'practicum') => ({...fill(KINDS[kind].lines, b), measures: measures(b, kind === 'capstone' ? 'how' : '')});
const missing = (lines, b) => lines.filter(([k, , must]) => must && b[k].length < 3).map(([, label]) => label);
// the capstone's further papers: {design: [pages], halfway: [pages], table: {...}, booking: {...}}. The last page of a kind is the
// one in hand; once the Pastor has decided it, a new one may be begun and the old one stays as it was.
const papersOf = x => { const p = pj(x.papers, {}) || {}; return {design: [], halfway: [], table: {}, booking: {}, ...p}; };
const open = g => !g.sent_at || g.answer === 'changes' || g.answer === 'no';
const putPapers = (id, p) => run('UPDATE practicum SET papers=? WHERE enrollment_id=?', JSON.stringify(p), id);
const paperOut = (k, p) => ({...PAPERS[k], pages: p[k].map(g => ({...g, can_edit: open(g), answer_word: ANSWERS[g.answer] || ''}))});
const capstoneOut = x => { const p = papersOf(x); return {papers: {design: paperOut('design', p), halfway: paperOut('halfway', p)}, table: {lines: TABLE, v: fill(TABLE, p.table)}, booking: {lines: BOOKING, v: fill(BOOKING, p.booking.v), sent: p.booking.sent || 0, at: p.booking.at || '', set: p.booking.set || ''}}; };
const out = (e, x, staff, kind = kindOf(e.program_id)) => ({kind, ...(kind === 'capstone' ? capstoneOut(x) : {}), enrollment_id: e.id, title: e.title, course: (projectOf(e.program_id) || {}).title || '', status: e.status, day: dayNo(e), lines: KINDS[kind].lines, brief: cleanBrief(pj(x.brief, {}), kind),
  supervisor: {name: x.sup_name, role: x.sup_role, email: x.sup_email}, sent_at: x.sent_at || '', link: x.sup_key ? `${BASE}/#brief/${x.sup_key}` : '',
  answer: x.answer, answer_word: ANSWERS[x.answer] || '', answer_note: x.answer_note, answer_hold: x.answer_hold, answer_name: x.answer_name, answer_at: x.answer_at || '',
  // the brief may be changed until it is sent, and again if the supervisor asks for changes or says no
  can_edit: !x.sent_at || x.answer === 'changes' || x.answer === 'no', approved: x.answer === 'approved' || x.answer === 'changes',
  log: pj(x.log, []), video: x.video_file ? {sound: /^audio/.test(x.video_mime || ''), size: x.video_size, at: x.video_at, url: staff ? `/api/staff/practicum/${e.id}/video` : `/api/practicum/${e.id}/video`} : null, max_mb: MAX / 1048576, chunk: CHUNK});

// a video plays and seeks only when it is sent in parts (range requests)
function stream(c, x) {
  const f = path.join(DIR, path.basename(x.video_file || '')); if (!x.video_file || !fs.existsSync(f)) bad('This video is no longer on the server', 404);
  const size = fs.statSync(f).size, m = /^bytes=(\d*)-(\d*)$/.exec(c.req.headers.range || ''), h = {'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store'}, type = x.video_mime || 'video/mp4';
  if (!m) return new Raw({type, stream: fs.createReadStream(f), headers: {...h, 'Content-Length': String(size)}});
  const start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]), end = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) return new Raw({status: 416, type, headers: {...h, 'Content-Range': `bytes */${size}`}, body: ''});
  return new Raw({status: 206, type, stream: fs.createReadStream(f, {start, end}), headers: {...h, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1)}});
}
function videoType(f, sound) {
  const b = Buffer.alloc(12), fd = fs.openSync(f, 'r'); fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd);
  if (sound) { // a capstone recording may be the voice alone
    if (b.slice(4, 11).toString() === 'ftypM4A') return ['m4a', 'audio/mp4'];
    if (b.slice(0, 3).toString() === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 6))) return ['mp3', 'audio/mpeg'];
    if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return ['aac', 'audio/aac'];
    if (b.slice(0, 4).toString() === 'OggS') return ['ogg', 'audio/ogg'];
    if (b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WAVE') return ['wav', 'audio/wav'];
  }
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
  // the telephone numbers a student gave for the live questions go once the intake has closed or the diploma is issued
  for (const x of all("SELECT p.enrollment_id,p.papers FROM practicum p JOIN enrollments e ON e.id=p.enrollment_id WHERE p.papers LIKE '%\"phone\":\"_%' AND ((e.run_end<>'' AND e.run_end<?) OR EXISTS(SELECT 1 FROM certificates c WHERE c.enrollment_id=e.id AND c.status='valid'))", todayISO())) {
    const p = papersOf(x); if (p.booking.v && p.booking.v.phone) { p.booking.v.phone = ''; putPapers(x.enrollment_id, p); }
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
  // the capstone guides open on Days 1, 7, 13 and 18: before handout 1, and after handouts 17, 34 and 53
  for (const m of all("SELECT id FROM modules WHERE title LIKE 'CHL 235 %'")) {
    const hs = all('SELECT id,rel FROM handouts WHERE module_id=? ORDER BY pos,id', m.id);
    if (hs.length === 4) [-1, 17, 34, 53].forEach((rel, i) => { if (hs[i].rel !== rel) { run('UPDATE handouts SET rel=? WHERE id=?', rel, hs[i].id); n++; } });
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
    const e = own(c); active(e); const x = ensure(e.id), kind = kindOf(e.program_id);
    if (x.sent_at && x.answer !== 'changes' && x.answer !== 'no') bad(kind === 'capstone' ? (x.answer === 'approved' ? 'Your proposal is approved. If the goal has to change, write it on a Halfway Page (Form 4).' : 'Your proposal is with your Pastor. You can change it once they have answered.') : x.answer === 'approved' ? 'Your brief is approved. If the project must become smaller or different, use a Change Note (Form 4).' : 'Your brief is with your supervisor. You can change it once they have answered.');
    run('UPDATE practicum SET brief=?,saved_at=? WHERE enrollment_id=?', JSON.stringify(cleanBrief(c.b.brief, kind)), new Date().toISOString(), e.id);
    return out(e, rowOf(e.id));
  });
  // send the brief to the supervisor: by email if an address is given, and always as a private link the student may pass on
  r('POST', 'practicum/:id/send', 'any', c => {
    const e = own(c); active(e); const x = ensure(e.id), kind = kindOf(e.program_id), K = KINDS[kind], cap = kind === 'capstone', b = cleanBrief(pj(x.brief, {}), kind);
    if (x.answer === 'approved') bad(`Your ${cap ? 'proposal' : 'brief'} is already approved`);
    const miss = missing(K.lines, b);
    if (miss.length) bad(`Fill these lines of the ${cap ? 'proposal' : 'brief'} first: ` + miss.join('; '));
    if (!b.measures[0].m) bad('Write at least one measure, with how things stand before and your target');
    const name = v(c.b.name, 120), role = v(c.b.role, 160), email = v(c.b.email, 160).toLowerCase();
    if (name.length < 3) bad(`Write your ${K.signer}'s name`);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) bad('Check the email address');
    if (email && email === String(c.u.email || '').toLowerCase()) bad("Give your supervisor's own email address, not yours. Nobody approves for another person.".replace('supervisor', K.signer));
    const key = x.sup_key || rid(16);
    run("UPDATE practicum SET sup_name=?,sup_role=?,sup_email=?,sup_key=?,sent_at=?,answer='',answer_note='',answer_hold='',answer_name='',answer_at=NULL WHERE enrollment_id=?", name, role, email, key, new Date().toISOString(), e.id);
    if (email && cap) notify({email, name}, `Please read ${c.u.name}'s capstone proposal`, `${c.u.name} is studying ${e.title} at Church Workers Academy. Through the 21 days the student works on one real problem in your Church, and nothing is begun without your word.\n\nThe problem is: "${b.problem}". Please read the one-page proposal and give your answer: approved, approved with changes, or not this one. It takes a few minutes, and you do not need an account. The same link will later show you the Design Page (about Day 8) and the Halfway Page (about Day 14).`, {text: 'Read the proposal', url: `${BASE}/#brief/${key}`});
    else if (email) notify({email, name}, `Please read ${c.u.name}'s practicum project brief`, `${c.u.name} is studying ${e.title} at Church Workers Academy and has named you as the supervisor of their practicum: one real project in their own department, led over about three weeks.\n\nThe project is "${b.title}". Please read the one-page brief and give your answer: approved, approved with changes, or not this one. It takes a few minutes, and you do not need an account.`, {text: 'Read the brief', url: `${BASE}/#brief/${key}`});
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
    const kind = kindOf(e.program_id), p = papersOf(x);
    return {kind, ...(kind === 'capstone' ? {papers: ['design', 'halfway'].map(k => ({key: k, ...paperOut(k, {...p, [k]: p[k].filter(g => g.sent_at)})}))} : {}), student: e.name, church: e.church || '', title: e.title, lines: KINDS[kind].lines, brief: cleanBrief(pj(x.brief, {}), kind), supervisor: x.sup_name, answer: x.answer, answer_word: ANSWERS[x.answer] || '', answer_at: x.answer_at || ''};
  });
  r('POST', 'practicum-brief/:s', null, c => {
    const [e, x] = byKey(c), kind = kindOf(e.program_id), cap = kind === 'capstone', answer = ANSWERS[c.b.answer] ? c.b.answer : bad('Choose your answer'), name = v(c.b.name, 160), note = v(c.b.note, 2000), hold = v(c.b.hold, 1000);
    if (c.u && c.u.id === e.user_id) bad(`This page is for your ${KINDS[kind].signer}. Send them the link. Nobody approves for another person.`, 403);
    const paper = cap && PAPERS[c.b.paper] ? c.b.paper : '';
    if (!paper && x.answer === 'approved') bad(`This ${cap ? 'proposal' : 'brief'} has already been approved`);
    if (name.length < 3) bad('Please write your name and role');
    if (answer !== 'approved' && note.length < 5) bad(answer === 'changes' ? 'Please write the changes you ask for' : 'Please write the reason in a line or two');
    if (paper) {
      const p = papersOf(x), g = p[paper][p[paper].length - 1], t = PAPERS[paper].title;
      if (!g || !g.sent_at) bad('The student has not sent this page'); if (g.answer === 'approved') bad('This page has already been decided');
      Object.assign(g, {answer, note, hold, name, at: new Date().toISOString()}); putPapers(e.id, p); audit(0, 'capstone-answer', 'enr:' + e.id, `${paper} ${answer} by ${name}`);
      notify({id: e.user_id, name: e.name, email: e.u_email}, `Your ${t} is answered`, `${name} has answered your ${t}: ${ANSWERS[answer]}.${note ? `\n\nThey wrote:\n${note}` : ''}${hold ? `\n\nWhat has to wait for their yes:\n${hold}` : ''}`, {text: 'Open my capstone', url: `${BASE}/#practicum/${e.id}`});
      return {ok: true, answer, paper};
    }
    run('UPDATE practicum SET answer=?,answer_note=?,answer_hold=?,answer_name=?,answer_at=? WHERE enrollment_id=?', answer, note, hold, name, new Date().toISOString(), e.id);
    audit(0, 'practicum-answer', 'enr:' + e.id, `${answer} by ${name}`);
    if (cap) notify({id: e.user_id, name: e.name, email: e.u_email}, answer === 'no' ? 'Your Pastor asks for a different problem' : 'Your capstone proposal is approved',
      `${name} has answered your capstone proposal: ${ANSWERS[answer]}.${note ? `\n\nThey wrote:\n${note}` : ''}${hold ? `\n\nThey ask you to leave alone:\n${hold}` : ''}\n\n${answer === 'no' ? 'Sit with your Pastor, choose again, and send the new proposal.' : 'Until Day 7 you look and count. Nothing is changed yet. The Design Page comes next.'}`, {text: 'Open my capstone', url: `${BASE}/#practicum/${e.id}`});
    else notify({id: e.user_id, name: e.name, email: e.u_email}, answer === 'no' ? 'Your supervisor asks for a different project' : 'Your project brief is approved',
      `${name} has answered your practicum project brief: ${ANSWERS[answer]}.${note ? `\n\n${answer === 'no' ? 'The reason' : 'They wrote'}:\n${note}` : ''}${hold ? `\n\nThey ask you not to touch:\n${hold}` : ''}\n\n${answer === 'no' ? 'Sit with your supervisor, choose again, and send the new brief.' : 'Your Practicum Log is now open. Write it on the same day as the work.'}`, {text: 'Open my practicum', url: `${BASE}/#practicum/${e.id}`});
    return {ok: true, answer};
  });
  // the log: written on the day, one line at a time. A line about an earlier day is marked as written later.
  r('POST', 'practicum/:id/log', 'any', c => {
    const e = own(c); active(e); const x = ensure(e.id), K = KINDS[kindOf(e.program_id)];
    if (K.logWait && x.answer !== 'approved' && x.answer !== 'changes') bad('Your Practicum Log opens when your supervisor has approved your brief');
    const today = dayNo(e), day = intOr(c.b.day, today, 1, 26), done = v(c.b.done, 1500), who = v(c.b.who, K.logWait ? 200 : 1500), learned = v(c.b.learned, 1500);
    if (today && day > today) bad('You cannot write the log of a day that has not come');
    if (done.length < 3) bad('Write what was done');
    const log = pj(x.log, []); if (log.length >= 300) bad('Your log is full. Write to the school on the Contact page.');
    log.push({day, done, who, learned, at: new Date().toISOString(), late: !!today && day < today});
    run('UPDATE practicum SET log=? WHERE enrollment_id=?', JSON.stringify(log), e.id); return out(e, rowOf(e.id));
  });
  // the recorded presentation, sent in parts so that a weak connection can carry it
  r('PUT', 'practicum/:id/video', 'any', async c => {
    const e = own(c); active(e); ensure(e.id); const K = KINDS[kindOf(e.program_id)];
    const part = intOr(c.q.part, 0, 0, 1000), parts = intOr(c.q.parts, 1, 1, 1000), size = intOr(c.q.size, 0, 0, MAX * 2);
    if (size > MAX) bad(`That video is larger than ${MAX / 1048576} MB. Record at a lower quality (480p or 720p) and send it again.`);
    const tmp = path.join(DIR, `up-${e.id}.tmp`), piece = path.join(DIR, `up-${e.id}-${Date.now()}.piece`);
    const have = fs.existsSync(tmp) ? fs.statSync(tmp).size : 0;
    if (part === 0 && have) fs.unlinkSync(tmp); else if (part > 0 && have !== part * CHUNK) bad('The upload lost its place. Please start it again.', 409);
    await saveStream(c.req, piece, CHUNK + 1024); fs.appendFileSync(tmp, fs.readFileSync(piece)); fs.unlinkSync(piece);
    const now = fs.statSync(tmp).size; if (now > MAX) { fs.unlinkSync(tmp); bad('That video is too large'); }
    if (part < parts - 1) return {ok: true, received: now};
    const t = videoType(tmp, K.sound); if (!t) { fs.unlinkSync(tmp); bad(K.sound ? 'That file is not a recording we can play. Upload an MP4 or MOV video, or a sound recording in M4A, MP3, OGG or WAV.' : 'That file is not a video we can play. Upload an MP4 or MOV video from your phone.'); }
    if (now < 200 * 1024) { fs.unlinkSync(tmp); bad(`That ${K.sound ? 'recording' : 'video'} is too short. ${K.sound ? 'It should be' : 'The presentation is'} ${K.minutes}.`); }
    const x = rowOf(e.id), name = `presentation-${e.id}-${Date.now()}.${t[0]}`; fs.renameSync(tmp, path.join(DIR, name));
    if (x.video_file) fs.unlink(path.join(DIR, path.basename(x.video_file)), () => {});
    run('UPDATE practicum SET video_file=?,video_mime=?,video_size=?,video_at=? WHERE enrollment_id=?', name, t[1], now, new Date().toISOString(), e.id);
    // hand it in as the "Recorded presentation" assignment, so that it is marked like the other work
    const m = projectOf(e.program_id), a = assignmentsOf(m, get('SELECT * FROM programs WHERE id=?', e.program_id)).find(z => /presentation|recording/i.test(z.title));
    if (a) {
      const cap = intOr(setting('assignment_attempts', '2'), 2, 1, 20), sent = get('SELECT COUNT(*) n,SUM(score IS NULL) pend FROM submissions WHERE enrollment_id=? AND module_id=? AND assignment_no=?', e.id, m.id, a.no);
      if (!sent.pend && sent.n < cap) run('INSERT INTO submissions(enrollment_id,module_id,body,assignment_no) VALUES(?,?,?,?)', e.id, m.id, `My ${K.sound ? 'recording' : 'recorded presentation'} is uploaded on the portal. ${K.sound ? 'Hear' : 'Watch'} it under Learning checks, ${K.sound ? 'Projects. The mark is given once the live questions have been answered' : 'Projects'}.`, a.no);
    }
    for (const ad of admins()) notify(ad, `A ${K.name} ${K.sound ? 'recording' : 'presentation'} is waiting`, `${c.u.name} has uploaded the recorded presentation for ${e.title}. A panel of two watches and marks it.`, {text: `Open the ${K.name} list`, url: BASE + '/#lcadmin'});
    audit(c.u.id, 'practicum-video', 'enr:' + e.id, String(now)); return {ok: true, done: true, practicum: out(e, rowOf(e.id))};
  }, {raw: true});
  r('GET', 'practicum/:id/video', 'any', c => stream(c, rowOf(own(c).id)));

  // ---- the capstone's further papers ----
  const capOwn = c => { const e = own(c); if (kindOf(e.program_id) !== 'capstone') bad('Not found', 404); active(e); return [e, ensure(e.id)]; };
  r('PUT', 'practicum/:id/paper/:s', 'any', c => {
    const [e, x] = capOwn(c), k = String(c.p[1] || ''), p = papersOf(x);
    if (k === 'table') p.table = fill(TABLE, c.b.v);
    else if (PAPERS[k]) {
      const g = {v: fill(PAPERS[k].lines, c.b.v), ...(PAPERS[k].measures ? {measures: measures(c.b, 'now')} : {})}, last = p[k][p[k].length - 1];
      if (last && !(c.b.fresh && last.answer)) { if (!open(last)) bad(last.answer ? 'This page is decided. Begin a new page for a further change.' : 'Your page is with your Pastor. You can change it once they have answered.'); Object.assign(last, g); }
      else { if (p[k].length >= 8) bad('You have used all your pages. Write to the school on the Contact page.'); p[k].push({...g, sent_at: '', answer: '', note: '', hold: '', name: '', at: ''}); }
    } else bad('Not found', 404);
    putPapers(e.id, p); return out(e, rowOf(e.id));
  });
  r('POST', 'practicum/:id/paper/:s', 'any', c => {
    const [e, x] = capOwn(c), k = String(c.p[1] || ''), p = papersOf(x);
    if (k === 'booking') {
      const b = fill(BOOKING, c.b.v), miss = missing(BOOKING, b); if (miss.length) bad('Fill these lines first: ' + miss.join('; '));
      if ((p.booking.sent || 0) >= 2) bad('You have already changed your booking once. Write to the school on the Contact page.');
      p.booking = {v: b, sent: (p.booking.sent || 0) + 1, at: new Date().toISOString(), set: p.booking.set || ''}; putPapers(e.id, p);
      for (const ad of admins()) notify(ad, 'A capstone defence to arrange', `${c.u.name} has ${p.booking.sent > 1 ? 'changed the booking' : 'asked for a time'} for the live questions in ${e.title}. Choose a time and the panel of two.`, {text: 'Open the capstone list', url: BASE + '/#lcadmin'});
      return out(e, rowOf(e.id));
    }
    const P = PAPERS[k] || bad('Not found', 404), g = p[k][p[k].length - 1];
    if (x.answer !== 'approved' && x.answer !== 'changes') bad('Your Pastor approves your proposal first');
    if (!g) bad('Write the page first'); if (!open(g)) bad(g.answer ? 'This page is decided' : 'This page is already with your Pastor');
    const miss = missing(P.lines, g.v); if (miss.length) bad('Fill these lines first: ' + miss.join('; '));
    if (P.measures && !g.measures[0].m) bad('Write at least one measure: before, now and target');
    const key = x.sup_key || rid(16); if (!x.sup_key) run('UPDATE practicum SET sup_key=? WHERE enrollment_id=?', key, e.id);
    Object.assign(g, {sent_at: new Date().toISOString(), answer: '', note: '', hold: '', name: '', at: ''}); putPapers(e.id, p);
    if (x.sup_email) notify({email: x.sup_email, name: x.sup_name}, `Please read ${c.u.name}'s ${P.title}`, `${c.u.name} has written the ${P.title} of their capstone at Church Workers Academy. ${k === 'design' ? 'It says what the student would like to try in your Church, and how it can be taken back.' : 'It says what has come so far, what has not, and what the student would like to change.'} Nothing goes further without your word.`, {text: `Read the ${P.title}`, url: `${BASE}/#brief/${key}`});
    audit(c.u.id, 'capstone-send', 'enr:' + e.id, k); return out(e, rowOf(e.id));
  });

  // ---- staff: every practicum, with the brief, the supervisor's answer, the log and the video ----
  const staffEnr = c => { const e = get('SELECT e.*,p.title,u.name,u.student_no FROM enrollments e JOIN programs p ON p.id=e.program_id JOIN users u ON u.id=e.user_id WHERE e.id=?', Number(c.p[0])); if (!e || !canProg(c.u, e.program_id)) bad('Not found', 404); return e; };
  r('GET', 'staff/practicum', STAFF, c => {
    const pids = all('SELECT id FROM programs').map(p => p.id).filter(id => canProg(c.u, id) && projectOf(id));
    const items = pids.flatMap(pid => all("SELECT e.*,p.title,u.name,u.student_no FROM enrollments e JOIN programs p ON p.id=e.program_id JOIN users u ON u.id=e.user_id WHERE e.program_id=? AND e.status IN ('active','completed') ORDER BY e.id DESC LIMIT 300", pid))
      .map(e => ({...out(e, rowOf(e.id), true), name: e.name, student_no: e.student_no, run_start: e.run_start}));
    return {items};
  });
  // the time agreed for the live questions of a capstone: the student is told
  r('POST', 'staff/practicum/:id/defence', STAFF, c => {
    const e = staffEnr(c), when = v(c.b.when, 300), p = papersOf(ensure(e.id)), u = get('SELECT id,name,email FROM users WHERE id=?', e.user_id);
    if (kindOf(e.program_id) !== 'capstone') bad('Not found', 404); if (when.length < 5) bad('Write the day, the time and how you will meet');
    p.booking.set = when; putPapers(e.id, p); audit(c.u.id, 'capstone-defence', 'enr:' + e.id, when);
    notify(u, 'The time of your capstone defence', `Two people from the Academy will put five questions to you about your capstone. It takes about fifteen minutes.\n\n${when}\n\nNumber 5 (what did not come) and number 8 (the day after) are always among the questions. If the line breaks, wait ten minutes beside the telephone: we ring you back.`, {text: 'Open my capstone', url: `${BASE}/#practicum/${e.id}`});
    return {ok: true};
  });
  r('GET', 'staff/practicum/:id/video', STAFF, c => stream(c, rowOf(staffEnr(c).id)));
  // the supervisor answered by phone or on paper: the admin records it
  r('POST', 'staff/practicum/:id/approve', ADMIN, c => {
    const e = staffEnr(c), x = ensure(e.id), name = v(c.b.name, 160), note = v(c.b.note, 500);
    const paper = kindOf(e.program_id) === 'capstone' && PAPERS[c.b.paper] ? c.b.paper : '', p = papersOf(x), g = paper && p[paper][p[paper].length - 1];
    if (paper ? !g : !pj(x.brief, null)) bad(`The student has not written ${paper ? 'this page' : 'a brief'} yet`);
    if (name.length < 3 || note.length < 3) bad("Write the supervisor's name, and how they approved it, for example \"By phone on 3 March\"");
    if (paper) { const t = new Date().toISOString(); Object.assign(g, {answer: 'approved', name, note: 'Recorded by the Academy: ' + note, hold: '', at: t, sent_at: g.sent_at || t}); putPapers(e.id, p); audit(c.u.id, 'capstone-approve', 'enr:' + e.id, paper + ': ' + note); return {ok: true}; }
    run("UPDATE practicum SET answer='approved',answer_name=?,answer_note=?,answer_at=?,sent_at=COALESCE(sent_at,?) WHERE enrollment_id=?", name, 'Recorded by the Academy: ' + note, new Date().toISOString(), new Date().toISOString(), e.id);
    audit(c.u.id, 'practicum-approve', 'enr:' + e.id, note); return {ok: true};
  });
}
