// Learning checks: sectioned handouts with checkpoints, the daily response and the daily release, the drawn and timed quiz,
// the voice or written reflection, the completion rule, the tutor review and the Pastor's read-only view.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-checks-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {get, run} = await import('../lib/db.js');
const {adminPath, setSetting, hashPw} = await import('../lib/core.js');
const R = await import('../lib/runs.js'), L = await import('../lib/checks.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
setSetting('admissions_auto', '1'); setSetting('require_tests', '0'); setSetting('require_rules', '0'); setSetting('require_video', '0'); setSetting('require_pastor', '0');
setSetting('lc_days', '0,1,2,3,4,5,6'); // so the tests do not depend on the day of the week they run
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.41.' + (ipn >> 8) + '.' + (ipn++ & 255);
  return async (method, p, body, raw) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (raw) b = raw; else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    return {s: r.status, j: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text()};
  };
}
const admin = client();
assert.equal((await admin('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 200);
const plus = n => { const d = new Date(R.todayISO() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const PID = 1, mods = () => (get('SELECT id FROM modules WHERE program_id=? ORDER BY pos,id LIMIT 1', PID));
async function student(tag) {
  const s = client(), email = `lc-${tag}-${Date.now()}@t.org`;
  await s('POST', 'register', {name: 'Checks ' + tag, email, password: 'password123', consent: true});
  assert.equal((await admin('POST', 'admin/enroll', {email, program_id: PID, waive: true})).s, 200);
  const e = get('SELECT * FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email=?)', email);
  run("UPDATE enrollments SET status='active',run_start=?,run_end=? WHERE id=?", plus(-2), plus(18), e.id);
  return {s, e, email};
}
const BODY = '## One\nThe first part.\n\n## Two\nThe second part.\n\n## Three\nThe last part.';
const essay = n => Array.from({length: n}, (_, i) => 'word' + i).join(' ');
let M, H1, H2, CP1, CP2;

test('a handout is split into sections at lines that start with ##', () => {
  assert.equal(L.sectionsOf(BODY).length, 3);
  assert.equal(L.sectionsOf('Intro line\n## A\nx').length, 1, 'text before the first heading joins the first section');
  assert.equal(L.sectionsOf('No headings at all').length, 1);
  assert.equal(L.sectionTitle(L.sectionsOf(BODY)[1], 1), 'Two');
});

test('the admin switches learning checks on and builds a course: handouts, checkpoints and quiz settings', async () => {
  M = mods().id;
  assert.equal((await admin('PUT', `admin/programs/${PID}/lc`, {on: true})).s, 200);
  H1 = (await admin('POST', `staff/lc/modules/${M}/handouts`, {title: 'Handout one', body: BODY, reflect_q: 'What will you change this week?'})).j.id;
  H2 = (await admin('POST', `staff/lc/modules/${M}/handouts`, {title: 'Handout two', body: '## Only\nShort handout.'})).j.id;
  CP1 = (await admin('POST', `staff/lc/handouts/${H1}/checkpoints`, {after: 1, kind: 'choice', q: 'What does the first part say?', options: 'Nothing\nThe first part\nThe last part', answer: 1})).j.id;
  CP2 = (await admin('POST', `staff/lc/handouts/${H1}/checkpoints`, {after: 3, kind: 'short', q: 'Say in your own words what you learnt.'})).j.id;
  assert.equal((await admin('POST', `staff/lc/handouts/${H1}/checkpoints`, {after: 1, kind: 'choice', q: 'Only one answer here?', options: 'Just one'})).s, 400, 'a choice needs two answers');
  const bank = Array.from({length: 6}, (_, i) => ({q: `Scenario ${i + 1}: what would you do?`, options: ['Pray and act', 'Ignore it', 'Complain'], answer: 'Pray and act'}));
  run("UPDATE modules SET quiz=?,exam_src='manual' WHERE id=?", JSON.stringify(bank), M);
  assert.equal((await admin('PUT', `staff/lc/modules/${M}`, {quiz_draw: 3, quiz_minutes: 30, reflect_prompt: ''})).s, 200);
  const m = (await admin('GET', `staff/lc/modules/${M}`)).j;
  assert.equal(m.handouts.length, 2); assert.deepEqual(m.handouts[0].sections, ['One', 'Two', 'Three']); assert.equal(m.handouts[0].checkpoints.length, 2); assert.equal(m.bank, 6);
});

test('a student reads section by section: a checkpoint holds the next section until it is answered correctly', async () => {
  const {s, e} = await student('read');
  let h = (await s('GET', 'lc/handout/' + H1)).j;
  assert.equal(h.sections.length, 1, 'only the first section is sent'); assert.equal(h.waiting[0].id, CP1); assert.equal(h.waiting[0].options.length, 3);
  assert.equal(h.waiting[0].answer, undefined, 'the right answer is never sent to the student');
  let r = (await s('POST', 'lc/checkpoint/' + CP1, {answer: 0})).j; assert.equal(r.correct, false); assert.equal(r.handout.sections.length, 1, 'still locked after a wrong answer');
  r = (await s('POST', 'lc/checkpoint/' + CP1, {answer: 1})).j; assert.equal(r.correct, true); assert.equal(r.handout.sections.length, 3, 'sections two and three open (no checkpoint after two)');
  assert.equal(r.handout.done_reading, false); assert.equal(r.handout.waiting[0].id, CP2);
  assert.equal((await s('POST', 'lc/response/' + H1, {body: essay(100)})).s, 409, 'no daily response before the last checkpoint');
  assert.equal((await s('POST', 'lc/checkpoint/' + CP2, {answer: 'ok'})).s, 400, 'a short answer needs a sentence');
  r = (await s('POST', 'lc/checkpoint/' + CP2, {answer: 'Order in the house of God matters'})).j; assert.equal(r.handout.done_reading, true);
  const a = get('SELECT * FROM cp_answers WHERE enrollment_id=? AND checkpoint_id=?', e.id, CP1); assert.equal(a.tries, 2); assert.ok(a.at, 'each answer is stored with the date and time');
  assert.ok(get('SELECT finished_at FROM handout_state WHERE enrollment_id=? AND handout_id=?', e.id, H1).finished_at);
});

test('the daily response has a minimum length, and the next handout opens the next school day after it is in', async () => {
  const {s, e} = await student('daily');
  run('UPDATE enrollments SET run_start=?,run_end=? WHERE id=? AND run_start IS NOT NULL', R.todayISO(), plus(20), e.id); // Day 1 of the intake, so nothing is owed
  assert.equal((await s('GET', 'lc/handout/' + H2)).s, 403, 'handout two waits for handout one');
  await s('GET', 'lc/handout/' + H1); await s('POST', 'lc/checkpoint/' + CP1, {answer: 1}); await s('POST', 'lc/checkpoint/' + CP2, {answer: 'I learnt to serve with order'});
  const short = await s('POST', 'lc/response/' + H1, {body: essay(20)}); assert.equal(short.s, 400); assert.match(short.j.error, /at least 80/);
  assert.equal((await s('POST', 'lc/response/' + H1, {body: essay(90)})).s, 200);
  assert.equal((await s('POST', 'lc/response/' + H1, {body: essay(90)})).s, 409, 'sent once');
  let h2 = await s('GET', 'lc/handout/' + H2); assert.equal(h2.s, 403); assert.match(h2.j.error, /tomorrow/, 'one handout a day');
  run('UPDATE handout_state SET opened_day=? WHERE enrollment_id=? AND handout_id=?', plus(-1), e.id, H1); // as if handout one was opened yesterday
  setSetting('lc_days', ''); setSetting('lc_days', String([0, 1, 2, 3, 4, 5, 6].filter(d => d !== new Date(R.todayISO() + 'T00:00:00Z').getUTCDay())));
  h2 = await s('GET', 'lc/handout/' + H2); assert.equal(h2.s, 403); assert.match(h2.j.error, /do not open on/, 'no new handout on a day off');
  setSetting('lc_days', '0,1,2,3,4,5,6');
  h2 = await s('GET', 'lc/handout/' + H2); assert.equal(h2.s, 200); assert.equal(h2.j.title, 'Handout two');
});

test('a student who is behind in an intake may catch up, at no more than four handouts a day', async () => {
  const {e} = await student('catchup'), C = await import('../lib/checks.js'), per = C.LC({id: e.program_id}).per_day, t = R.todayISO();
  const list = Array.from({length: 40}, (_, i) => ({id: 9000 + i, title: 'H' + i, module_id: M})), enr = () => get('SELECT * FROM enrollments WHERE id=?', e.id);
  const open = (i, day) => { run('INSERT INTO handout_state(enrollment_id,handout_id,opened_at,opened_day) VALUES(?,?,?,?)', e.id, 9000 + i, day, day); run("INSERT INTO daily_responses(enrollment_id,handout_id,body,words,status,created) VALUES(?,?,'x',80,'done',?)", e.id, 9000 + i, day); };
  const today = n => { let k = get('SELECT COUNT(*) n FROM handout_state WHERE enrollment_id=?', e.id).n, c = 0; while (C.canOpen(enr(), list[k], list, t).ok && c < 9) { open(k++, t); c++; } assert.equal(c, n); return C.canOpen(enr(), list[k], list, t); };
  setSetting('lc_days', '0,1,2,3,4,5,6'); run('UPDATE enrollments SET run_start=NULL,run_end=NULL WHERE id=?', e.id);
  assert.match(today(per).why, per === 1 ? /tomorrow/ : /most allowed\. /, 'no intake dates: the plain daily number');
  run('DELETE FROM handout_state WHERE enrollment_id=?', e.id); run('DELETE FROM daily_responses WHERE enrollment_id=?', e.id);
  run('UPDATE enrollments SET run_start=?,run_end=? WHERE id=?', plus(-2), plus(18), e.id); // today is Day 3
  for (let i = 0; i < per * 2; i++) open(i, plus(-1)); // everything due by yesterday is open
  assert.doesNotMatch(today(per).why, /catch up/, 'on time: the plain daily number');
  run('DELETE FROM handout_state WHERE enrollment_id=?', e.id); run('DELETE FROM daily_responses WHERE enrollment_id=?', e.id);
  for (let i = 0; i < per * 2 - 1; i++) open(i, plus(-1)); // one handout owed
  assert.match(today(Math.min(Math.max(4, per), per + 1)).why, per >= 4 ? /most allowed/ : /while you catch up/);
  run('DELETE FROM handout_state WHERE enrollment_id=?', e.id); run('DELETE FROM daily_responses WHERE enrollment_id=?', e.id);
  run('UPDATE enrollments SET run_start=? WHERE id=?', plus(-9), e.id); // Day 10, and nothing opened yet
  assert.match(today(Math.max(4, per)).why, per >= 4 ? /most allowed/ : /while you catch up/, 'far behind: four a day and no more');
});

// take the drawn quiz and answer every question correctly
async function passQuiz(s) {
  const q = (await s('POST', `lc/quiz/${M}/start`, {})).j;
  assert.equal((await s('POST', 'learn/quiz', {module_id: M, session_id: q.session_id, answers: q.questions.map(() => 'Pray and act')})).j.pct, 100);
}
// read every handout of the course and send each response, moving the dates back so each opens on its own day
async function finishHandouts(s, e) {
  for (const id of [H1, H2]) {
    run('UPDATE handout_state SET opened_day=? WHERE enrollment_id=?', plus(-5), e.id);
    let h = (await s('GET', 'lc/handout/' + id)).j;
    while (h.waiting.length) { const w = h.waiting[0]; h = (await s('POST', 'lc/checkpoint/' + w.id, w.kind === 'choice' ? {answer: 1} : {answer: 'I will serve with a clean heart'})).j.handout; }
    assert.equal((await s('POST', 'lc/response/' + id, {body: essay(85)})).s, 200);
  }
}

test('the quiz opens only after every handout and response; each student gets a random draw with a time limit', async () => {
  const {s, e} = await student('quiz');
  let c = (await s('GET', 'learn/courses')).j.find(x => x.id === e.id), m = c.modules.find(x => x.id === M);
  assert.equal(c.lc, true); assert.ok(m.quiz_locked); assert.equal(m.timed, true); assert.deepEqual(m.quiz, [], 'the bank is not sent with the course');
  assert.equal((await s('POST', `lc/quiz/${M}/start`, {})).s, 403);
  assert.equal((await s('POST', 'learn/quiz', {module_id: M, answers: []})).s, 403);
  await finishHandouts(s, e);
  m = (await s('GET', 'learn/courses')).j.find(x => x.id === e.id).modules.find(x => x.id === M); assert.equal(m.quiz_locked, '');
  const q = (await s('POST', `lc/quiz/${M}/start`, {})).j;
  assert.equal(q.questions.length, 3, 'three drawn from a bank of six'); assert.ok(q.deadline > Date.now() + 29 * 6e4); assert.equal(q.questions[0].answer, undefined);
  assert.equal((await s('POST', `lc/quiz/${M}/start`, {})).j.session_id, q.session_id, 'starting again picks up the same quiz');
  const r = (await s('POST', 'learn/quiz', {module_id: M, session_id: q.session_id, answers: q.questions.map(() => 'Pray and act')})).j;
  assert.equal(r.pct, 100);
  assert.equal((await s('POST', 'learn/quiz', {module_id: M, session_id: q.session_id, answers: []})).s, 409, 'a finished quiz cannot be sent twice');
  // the time runs out: the answers no longer count
  const q2 = (await s('POST', `lc/quiz/${M}/start`, {})).j; run('UPDATE quiz_sessions SET deadline=? WHERE id=?', Date.now() - 5 * 6e4, q2.session_id);
  const late = (await s('POST', 'learn/quiz', {module_id: M, session_id: q2.session_id, answers: q2.questions.map(() => 'Pray and act')})).j;
  assert.equal(late.pct, 0); assert.equal(late.late, true);
});

test('the course stays incomplete until the reflection is in and marked Done; tutors review it', async () => {
  const {s, e} = await student('reflect');
  assert.equal((await s('POST', `lc/reflection/${M}/written`, {body: essay(300)})).s, 409, 'not before the handouts are done');
  await finishHandouts(s, e);
  let p = await s('POST', 'learn/progress', {module_id: M}); assert.equal(p.s, 400); assert.match(p.j.error, /reflection/);
  assert.equal((await s('POST', `lc/reflection/${M}/written`, {body: essay(100)})).s, 400, 'a written reflection needs 120 words');
  assert.equal((await s('POST', `lc/reflection/${M}/written`, {body: essay(260)})).s, 200);
  p = await s('POST', 'learn/progress', {module_id: M}); assert.equal(p.s, 400); assert.match(p.j.error, /waiting for your tutor/);
  const list = (await admin('GET', 'staff/lc/reflections?status=pending')).j, x = list.items.find(i => i.enrollment_id === e.id); assert.ok(x);
  assert.equal((await admin('POST', 'staff/lc/reflections/' + x.id, {status: 'not_done', note: ''})).s, 400, 'Not done needs a note for the student');
  assert.equal((await admin('POST', 'staff/lc/reflections/' + x.id, {status: 'not_done', note: 'Please say what you are changing in your service.'})).s, 200);
  p = await s('POST', 'learn/progress', {module_id: M}); assert.match(p.j.error, /redo/);
  assert.equal((await s('POST', `lc/reflection/${M}/written`, {body: essay(270)})).s, 200, 'the student sends it again');
  assert.equal((await admin('POST', 'staff/lc/reflections/' + x.id, {status: 'done'})).s, 200);
  p = await s('POST', 'learn/progress', {module_id: M}); assert.match(p.j.error, /exam/, 'the quiz must be passed too');
  await passQuiz(s);
  p = await s('POST', 'learn/progress', {module_id: M}); assert.equal(p.s, 200); assert.equal(p.j.done, true);
  assert.equal((await s('POST', `lc/reflection/${M}/written`, {body: essay(270)})).s, 409, 'a reflection marked Done is kept');
});

test('a voice note must be a real recording of at least the minimum length, and only its owner and staff can play it', async () => {
  const {s, e} = await student('voice'); await finishHandouts(s, e);
  const webm = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(120000, 1)]);
  assert.equal((await s('PUT', `lc/reflection/${M}?seconds=30`, undefined, webm)).s, 400, 'too short');
  assert.equal((await s('PUT', `lc/reflection/${M}?seconds=120`, undefined, Buffer.alloc(120000, 7))).s, 400, 'not audio');
  assert.equal((await s('PUT', `lc/reflection/${M}?seconds=120`, undefined, Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(500, 1)]))).s, 400, 'too small to be 90 seconds');
  assert.equal((await s('PUT', `lc/reflection/${M}?seconds=125`, undefined, webm)).s, 200);
  const ref = get('SELECT * FROM reflections WHERE enrollment_id=? AND module_id=?', e.id, M); assert.equal(ref.kind, 'voice'); assert.equal(ref.seconds, 125);
  assert.equal((await s('GET', `lc/reflection/${ref.id}/audio`)).s, 200);
  assert.equal((await admin('GET', `lc/reflection/${ref.id}/audio`)).s, 200);
  const other = await student('voice2');
  assert.equal((await other.s('GET', `lc/reflection/${ref.id}/audio`)).s, 404, 'another student cannot play it');
});

test('sampling: responses not picked for review are marked Done at once', async () => {
  setSetting('lc_sample', '0');
  try {
    const {s, e} = await student('sample'); await finishHandouts(s, e);
    assert.equal(get('SELECT COUNT(*) n FROM daily_responses WHERE enrollment_id=? AND status=? AND sampled=0', e.id, 'done').n, 2);
  } finally { setSetting('lc_sample', '100'); }
});

test('the Pastor sees a read-only record by private link; written responses only if the student allows it', async () => {
  const {s, e} = await student('pastor'); await finishHandouts(s, e);
  const anon = client();
  const l = (await s('POST', 'lc/pastor/' + e.id, {show_reflections: false})).j.link; assert.match(l.url, /#pastor\/[a-f0-9]{32}$/);
  const tok = l.url.split('/').pop();
  let v = (await anon('GET', 'lc/view/' + tok)).j; assert.equal(v.summary.responses, 2); assert.equal(v.summary.finished, 2);
  assert.equal(v.courses[0].handouts[0].response.body, undefined, 'the text stays private');
  await s('POST', 'lc/pastor/' + e.id, {show_reflections: true});
  v = (await anon('GET', 'lc/view/' + tok)).j; assert.ok(v.courses[0].handouts[0].response.body.length > 10);
  assert.equal(v.courses[0].handouts[0].answers, undefined, 'checkpoint answers are for staff only');
  assert.equal((await anon('GET', 'lc/view/' + 'a'.repeat(32))).s, 404);
  const other = await student('pastor2'); assert.equal((await other.s('POST', 'lc/pastor/' + e.id, {})).s, 404, 'only the student makes the link');
  const renewed = (await s('POST', 'lc/pastor/' + e.id, {renew: true})).j.link.url.split('/').pop(); assert.notEqual(renewed, tok);
  assert.equal((await anon('GET', 'lc/view/' + tok)).s, 404, 'the old link stops working');
  await s('DELETE', 'lc/pastor/' + e.id); assert.equal((await anon('GET', 'lc/view/' + renewed)).s, 404);
});

test('staff see the full record and the flags; a lecturer from another programme sees nothing', async () => {
  const {s, e} = await student('record'); await finishHandouts(s, e);
  const rec = (await admin('GET', 'staff/lc/record/' + e.id)).j;
  assert.equal(rec.summary.answered, 2); assert.ok(rec.courses[0].handouts[0].answers.length, 'staff see checkpoint answers');
  assert.equal(rec.courses[0].handouts[0].fast, true, 'read in under five minutes, so flagged');
  assert.ok((await admin('GET', 'staff/lc/flags')).j.items.some(x => x.enrollment_id === e.id));
  const lect = client(), email = `lect${Date.now()}@t.org`;
  assert.equal((await admin('POST', 'admin/lecturers', {name: 'Other Lecturer', email, password: 'password123', programs: [2]})).s, 200);
  run('UPDATE users SET pass=? WHERE email=?', await hashPw('password123'), email);
  assert.equal((await lect('POST', 'lecturer-login', {email, password: 'password123'})).s, 200);
  assert.equal((await lect('GET', 'staff/lc/record/' + e.id)).s, 404);
  assert.ok(!(await lect('GET', 'staff/lc/responses?status=pending')).j.items.some(x => x.enrollment_id === e.id));
  const r = get('SELECT id FROM daily_responses WHERE enrollment_id=? LIMIT 1', e.id);
  assert.equal((await lect('POST', 'staff/lc/responses/' + r.id, {status: 'done'})).s, 404);
  assert.equal((await lect('GET', `staff/lc/modules/${M}`)).s, 403);
});

test('a lecturer or admin replies to a checkpoint answer, a daily response and a reflection; the student sees who replied', async () => {
  const {s, e} = await student('reply'); await finishHandouts(s, e);
  const open = (await admin('GET', 'staff/lc/answers?status=open&limit=200')).j;
  const mine = open.items.find(x => x.enrollment_id === e.id && x.checkpoint_id === CP2); assert.ok(mine, 'the written checkpoint answer is waiting for a reply');
  assert.ok(!open.items.some(x => x.enrollment_id === e.id && x.checkpoint_id === CP1), 'multiple-choice answers are marked by the site, so they are not listed');
  assert.equal((await admin('POST', 'staff/lc/reply', {kind: 'checkpoint', enrollment_id: e.id, ref_id: CP2, body: '', as: 'admin'})).s, 400, 'a reply needs words');
  assert.equal((await admin('POST', 'staff/lc/reply', {kind: 'checkpoint', enrollment_id: e.id, ref_id: CP2, body: 'Well said. Now try it on Sunday.', as: 'admin'})).s, 200);
  const r = get('SELECT id FROM daily_responses WHERE enrollment_id=? LIMIT 1', e.id);
  assert.equal((await admin('POST', 'staff/lc/reply', {kind: 'response', ref_id: r.id, body: 'Thank you for this honest response.', as: 'lecturer'})).s, 200);
  assert.ok((await admin('GET', 'staff/lc/answers?status=replied&limit=200')).j.items.some(x => x.enrollment_id === e.id && x.checkpoint_id === CP2), 'it moves to Replied');
  const h = (await s('GET', 'lc/handout/' + H1)).j;
  assert.equal(h.replies.length, 1); assert.equal(h.replies[0].replies[0].as, 'admin'); assert.equal(h.replies[0].replies[0].name, '', 'a reply as the admin does not show a name');
  assert.equal(h.response.replies[0].as, 'lecturer'); assert.ok(h.response.replies[0].name, 'a reply as a lecturer shows the name');
  const rec = (await s('GET', 'lc/mine/' + e.id)).j; assert.ok(rec.courses[0].handouts[0].answers.some(a => a.replies && a.replies.length), 'the student sees replies in the learning record');
  // a lecturer of another programme can neither see nor reply; a lecturer always signs as a lecturer
  const lect = client(), email = `lectr${Date.now()}@t.org`;
  assert.equal((await admin('POST', 'admin/lecturers', {name: 'Reply Lecturer', email, password: 'password123', programs: [2]})).s, 200);
  run('UPDATE users SET pass=? WHERE email=?', await hashPw('password123'), email);
  assert.equal((await lect('POST', 'lecturer-login', {email, password: 'password123'})).s, 200);
  assert.ok(!(await lect('GET', 'staff/lc/answers?status=replied&limit=200')).j.items.some(x => x.enrollment_id === e.id));
  assert.equal((await lect('POST', 'staff/lc/reply', {kind: 'checkpoint', enrollment_id: e.id, ref_id: CP2, body: 'Hello'})).s, 404);
  const lid = get('SELECT id FROM users WHERE email=?', email).id; run('INSERT INTO staff_programs(user_id,program_id) VALUES(?,?)', lid, PID);
  assert.equal((await lect('POST', 'staff/lc/reply', {kind: 'checkpoint', enrollment_id: e.id, ref_id: CP2, body: 'Good work.', as: 'admin'})).s, 200);
  const last = get("SELECT * FROM lc_replies WHERE author_id=? ORDER BY id DESC", lid); assert.equal(last.as_role, 'lecturer', 'a lecturer cannot sign as the admin');
  assert.equal((await lect('DELETE', 'staff/lc/reply/' + get("SELECT id FROM lc_replies WHERE as_role='admin' AND enrollment_id=?", e.id).id)).s, 404, 'a lecturer cannot remove the admin\'s reply');
  assert.equal((await lect('DELETE', 'staff/lc/reply/' + last.id)).s, 200);
});
test('staff open any course: every handout whole with its checkpoints and answers, and edit the course page; students and other lecturers cannot', async () => {
  const list = (await admin('GET', 'staff/lc/courses')).j, p = list.find(x => x.id === PID);
  assert.ok(p && p.modules.find(m => m.id === M).handouts.some(h => h.id === H1 && h.checkpoints === 2));
  const v = (await admin('GET', `staff/lc/handouts/${H1}/view`)).j;
  assert.deepEqual(v.sections.map(x => x.title), ['One', 'Two', 'Three'], 'every section is open');
  assert.equal(v.checkpoints.find(x => x.id === CP1).answer, 1, 'the right answer is shown to staff');
  assert.equal(v.next.id, H2); assert.equal(v.reflect_q, 'What will you change this week?');
  const old = get('SELECT notes FROM modules WHERE id=?', M).notes;
  assert.equal((await admin('PUT', `staff/lc/modules/${M}/notes`, {notes: '## Guide\nRead this first.'})).s, 200);
  assert.equal((await admin('GET', `staff/lc/modules/${M}`)).j.notes, '## Guide\nRead this first.');
  run('UPDATE modules SET notes=? WHERE id=?', old, M);
  const {s} = await student('peek');
  assert.notEqual((await s('GET', `staff/lc/handouts/${H1}/view`)).s, 200, 'a student cannot see the checkpoint answers');
  assert.notEqual((await s('GET', 'staff/lc/courses')).s, 200);
  assert.notEqual((await s('PUT', `staff/lc/modules/${M}/notes`, {notes: 'x'})).s, 200);
  const lect = client(), email = `lectv${Date.now()}@t.org`;
  assert.equal((await admin('POST', 'admin/lecturers', {name: 'View Lecturer', email, password: 'password123', programs: [2]})).s, 200);
  run('UPDATE users SET pass=? WHERE email=?', await hashPw('password123'), email);
  assert.equal((await lect('POST', 'lecturer-login', {email, password: 'password123'})).s, 200);
  assert.equal((await lect('GET', `staff/lc/handouts/${H1}/view`)).s, 403);
  assert.ok(!(await lect('GET', 'staff/lc/courses')).j.some(x => x.id === PID), 'a lecturer sees only the programmes they teach');
});

test('a quiz with written answers waits for the tutor: the marks count only once the two answers are marked', async () => {
  const W = {take: 2, marks: 5, words: [80, 150], how: 'Mark the understanding.', items: [1, 2, 3].map(n => ({n, from: 'Handout ' + n, q: 'Written question ' + n, guide: ['Point one (3 marks)', 'Point two (2 marks)']}))};
  run('UPDATE modules SET quiz_written=? WHERE id=?', JSON.stringify(W), M);
  const {s, e} = await student('written'); await finishHandouts(s, e);
  let m = (await s('GET', 'learn/courses')).j.find(x => x.id === e.id).modules.find(x => x.id === M); assert.equal(m.quiz_written, 2); assert.equal(m.quiz_pending, 0);
  const q = (await s('POST', `lc/quiz/${M}/start`, {})).j;
  assert.equal(q.written.length, 2); assert.ok(q.written.every(x => /^Written question/.test(x.q) && !('guide' in x)), 'the marking guide is never sent to the student');
  assert.deepEqual((await s('POST', `lc/quiz/${M}/start`, {})).j.written, q.written, 'the same two questions on coming back');
  const r = (await s('POST', 'learn/quiz', {module_id: M, session_id: q.session_id, answers: q.questions.map(() => 'Pray and act'), written: ['My first answer in my own words.', 'My second answer.']})).j;
  assert.equal(r.pct, 23, '3 of 13 marks until the tutor marks'); assert.equal(r.passed, false); assert.deepEqual(r.written, {pending: true, objective: 3, objective_n: 3, max: 10});
  m = (await s('GET', 'learn/courses')).j.find(x => x.id === e.id).modules.find(x => x.id === M); assert.equal(m.quiz_pending, 1);
  assert.notEqual((await s('GET', 'staff/lc/written')).s, 200, 'a student cannot open the marking page');
  const list = (await admin('GET', 'staff/lc/written')).j, it = list.items.find(x => x.enrollment_id === e.id);
  assert.equal(list.counts.pending, 1); assert.equal(it.written[0].answer, 'My first answer in my own words.'); assert.equal(it.written[0].guide.length, 2); assert.equal(it.obj, 3); assert.equal(it.how, 'Mark the understanding.');
  assert.equal((await admin('POST', 'staff/lc/written/' + it.id, {marks: [5]})).s, 400); assert.equal((await admin('POST', 'staff/lc/written/' + it.id, {marks: [6, 1]})).s, 400);
  assert.notEqual((await s('POST', 'staff/lc/written/' + it.id, {marks: [5, 5]})).s, 200);
  const done = await admin('POST', 'staff/lc/written/' + it.id, {marks: [5, 4], note: 'Good work.'}); assert.equal(done.s, 200); assert.equal(done.j.pct, 92);
  const a = get('SELECT pct,w_status,w_note FROM quiz_attempts WHERE id=?', it.id); assert.equal(a.pct, 92); assert.equal(a.w_status, 'marked'); assert.equal(a.w_note, 'Good work.');
  assert.equal((await admin('GET', 'staff/lc/written?status=marked')).j.items[0].written[1].got, 4);
  m = (await s('GET', 'learn/courses')).j.find(x => x.id === e.id).modules.find(x => x.id === M); assert.equal(m.quiz_pending, 0); assert.equal(m.quiz_best, 92);
  // no written answer at all: nothing to mark, the written marks stay 0
  const {s: s2, e: e2} = await student('written2'); await finishHandouts(s2, e2);
  const q2 = (await s2('POST', `lc/quiz/${M}/start`, {})).j, r2 = (await s2('POST', 'learn/quiz', {module_id: M, session_id: q2.session_id, answers: q2.questions.map(() => 'Pray and act')})).j;
  assert.equal(r2.written.pending, false); assert.equal(r2.pct, 23);
  run("UPDATE modules SET quiz_written='' WHERE id=?", M);
});

test('a programme with learning checks off works as before', async () => {
  assert.equal((await admin('PUT', `admin/programs/${PID}/lc`, {on: false})).s, 200);
  const {s, e} = await student('off');
  assert.equal((await s('GET', 'lc/handout/' + H1)).s, 404);
  const m = (await s('GET', 'learn/courses')).j.find(x => x.id === e.id).modules.find(x => x.id === M);
  assert.equal(m.lc, null); assert.equal(m.quiz_locked, '');
  await passQuiz(s);
  assert.equal((await s('POST', 'learn/progress', {module_id: M})).s, 200);
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
