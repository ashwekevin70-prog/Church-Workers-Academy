// CWS 128: the shared handouts and one track for each student, the quiz drawn from two banks, files with the assignment,
// marking out of 100, and the 5 extra days of the Diploma.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-trk-'));
process.env.TRUST_PROXY = '1';
delete process.env.SEED_SAMPLE; // the real programmes, not the sample ones
const {start} = await import('../server.js');
const {all, get, run, dipAddCourses} = await import('../lib/db.js');
const {adminPath, setSetting} = await import('../lib/core.js');
const {DIP_TRACKS, DIP_TITLE} = await import('../lib/dip-course.js');
const {cleanExam} = await import('../lib/exams.js');
const L = await import('../lib/checks.js'), R = await import('../lib/runs.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
setSetting('admissions_auto', '1'); setSetting('lc_days', '0,1,2,3,4,5,6');
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.61.0.' + ipn++;
  return async (method, p, body, raw) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr, 'x-filename': 'my%20form.pdf'}; if (cookie) h.cookie = cookie; let b;
    if (raw) b = raw; else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    return {s: r.status, j: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text()};
  };
}
const admin = client(), PID = get('SELECT id FROM programs WHERE title=?', DIP_TITLE).id, M = get("SELECT * FROM modules WHERE program_id=? AND title LIKE 'CWS 128 %'", PID);
assert.equal((await admin('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 200);
const plus = n => R.addDays(R.todayISO(), n);
async function student(tag) {
  const s = client(), email = `trk-${tag}@t.org`;
  await s('POST', 'register', {name: 'Track ' + tag, email, password: 'password123', consent: true});
  assert.equal((await admin('POST', 'admin/enroll', {email, program_id: PID, waive: true})).s, 200);
  const e = get('SELECT * FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email=?)', email);
  run("UPDATE enrollments SET status='active',run_start=?,run_end=? WHERE id=?", plus(-2), plus(18), e.id);
  return {s, id: e.id, row: () => get('SELECT * FROM enrollments WHERE id=?', e.id)};
}
// everything of these handouts done, without reading them one by one
const finish = (id, hs) => { for (const h of hs) { run("INSERT OR IGNORE INTO handout_state(enrollment_id,handout_id,opened_at,opened_day,finished_at) VALUES(?,?,?,?,?)", id, h.id, plus(-1), plus(-1), plus(-1)); run("INSERT INTO daily_responses(enrollment_id,handout_id,body,words,status,created) VALUES(?,?,'x',80,'done',?)", id, h.id, plus(-1)); } };
const listOf = (t = '') => L.handoutsOfProgram(PID, t), in128 = (t = '') => listOf(t).filter(h => h.module_id === M.id);
const A = await student('a'), B = await student('b');
// a second, small track, so that the tests can tell two tracks apart
run("INSERT INTO module_tracks(module_id,code,title,task,quiz) VALUES(?,'Z','Test Track','',?)", M.id, JSON.stringify([{q: 'Only for the test track?', options: ['True', 'False'], answer: 'True', g: 'Z1'}, {q: 'Another for the test track?', options: ['True', 'False'], answer: 'True', g: 'Z2'}]));
run("INSERT INTO handouts(module_id,pos,title,body,reflect_q,track) VALUES(?,11,'Test track handout','## One','','Z')", M.id);

test('every track has its handouts in place, and its bank of 15 questions for each handout passes the exam editor', () => {
  assert.ok(DIP_TRACKS.length >= 1);
  for (const t of DIP_TRACKS) {
    assert.equal(t.quiz.length, 15 * t.handouts.length, t.code); assert.equal(t.quiz.filter(q => q.s).length, 5 * t.handouts.length, t.code);
    assert.deepEqual(cleanExam(t.quiz), t.quiz); assert.ok(t.task.length > 40);
    for (const h of t.handouts) { assert.equal(h.checkpoints.length, 3, h.title); assert.ok(h.reflect_q.length > 20, h.title); assert.ok(!/Day 2[2-9]\b|the link the Academy/.test(h.body), h.title); }
    const mine = in128(t.code); assert.equal(mine.length, 6 + t.handouts.length);
    assert.deepEqual(mine.map(h => h.track), ['', '', '', ...t.handouts.map(() => t.code), '', '', '']);
    assert.deepEqual([mine[0], mine[3], mine[mine.length - 1], listOf(t.code).at(-1)].map(h => L.handoutNo(h, listOf(t.code))), ['22', t.code + '1', '27', '32']);
    assert.deepEqual(mine.slice(3, -3).map(h => h.title), t.handouts.map(h => h.title));
  }
  const n = get('SELECT COUNT(*) n FROM handouts').n; dipAddCourses(); assert.equal(get('SELECT COUNT(*) n FROM handouts').n, n, 'a restart adds nothing twice');
});
test('each sitting has 12 shared questions, 2 from each handout, and 18 from the student\u2019s own track', () => {
  const shuffle = a => [...a].sort(() => Math.random() - 0.5);
  for (const t of DIP_TRACKS) for (let i = 0; i < 10; i++) {
    const x = L.drawForStudent({track: t.code}, M, shuffle), sh = x.filter(q => /^Handout \d/.test(q.g)), own = x.filter(q => q.g.startsWith('Handout ' + t.code));
    assert.deepEqual([x.length, sh.length, own.length], [30, 12, 18]);
    for (const g of new Set(sh.map(q => q.g))) assert.equal(sh.filter(q => q.g === g).length, 2);
    const each = t.handouts.map((h, k) => own.filter(q => q.g === `Handout ${t.code}${k + 1}`).length); assert.ok(each.every(k => k >= 2 && k <= 3), each.join());
    assert.ok(sh.filter(q => q.s).length >= 4 && own.filter(q => q.s).length >= 6);
  }
});
test('CWS 128 waits for the track; the student chooses it, sees only that track, and cannot change it once it is started', async () => {
  finish(A.id, listOf().slice(0, 21));
  const h22 = in128()[0]; let r = await A.s('GET', 'lc/handout/' + h22.id); assert.equal(r.s, 403); assert.match(r.j.error, /track/);
  assert.equal((await B.s('POST', 'lc/track/' + A.id, {code: 'A'})).s, 404, 'not another student\u2019s');
  assert.equal((await A.s('POST', 'lc/track/' + A.id, {code: 'Q'})).s, 400);
  assert.equal((await A.s('POST', 'lc/track/' + A.id, {code: 'Z'})).s, 200);
  assert.equal((await A.s('POST', 'lc/track/' + A.id, {code: 'A'})).s, 200, 'free to change before the track is started');
  assert.equal((await A.s('GET', 'lc/handout/' + h22.id)).s, 200);
  finish(A.id, in128('A').slice(1, 3)); run("INSERT INTO daily_responses(enrollment_id,handout_id,body,words,status,created) VALUES(?,?,'x',80,'done','2026-12-29')", A.id, h22.id); run("UPDATE handout_state SET opened_day=? WHERE enrollment_id=?", plus(-1), A.id);
  const z = get("SELECT id FROM handouts WHERE track='Z'").id, a1 = in128('A')[3].id;
  assert.equal((await A.s('GET', 'lc/handout/' + z)).s, 403, 'another track stays closed');
  assert.equal((await A.s('GET', 'lc/handout/' + a1)).s, 200);
  assert.equal((await A.s('POST', 'lc/track/' + A.id, {code: 'Z'})).s, 409, 'fixed once started');
  assert.equal((await A.s('POST', `admin/enrollments/${A.id}/track`, {code: 'Z'})).s, 403, 'only the admin route changes it now');
  assert.equal((await admin('POST', `admin/enrollments/${A.id}/track`, {code: 'Z'})).s, 200);
  assert.equal((await admin('POST', `admin/enrollments/${A.id}/track`, {code: 'A'})).s, 200);
});
test('the quiz opens when the shared handouts and the track are done, and is drawn from both banks', async () => {
  assert.equal((await A.s('POST', `lc/quiz/${M.id}/start`, {})).s, 403);
  finish(A.id, in128('A').slice(3)); run("INSERT OR IGNORE INTO handout_state(enrollment_id,handout_id) VALUES(?,0)", A.id);
  run('UPDATE handout_state SET finished_at=? WHERE enrollment_id=?', plus(-1), A.id);
  const r = await A.s('POST', `lc/quiz/${M.id}/start`, {}); assert.equal(r.s, 200, JSON.stringify(r.j).slice(0, 200)); assert.equal(r.j.questions.length, 30);
  const W = JSON.parse(get('SELECT quiz_written w FROM modules WHERE id=?', M.id).w); assert.equal(W.items.length, 6);
  for (const t of DIP_TRACKS) { assert.equal(W.tracks[t.code].length, t.handouts.length, t.code); assert.ok(W.tracks[t.code].every(x => x.from.startsWith('Handout ' + t.code) && x.q && x.guide.length >= 4)); }
  assert.equal(r.j.written.length, 2); assert.ok(W.items.some(x => x.q === r.j.written[0].q), 'one shared question'); assert.ok(W.tracks.A.some(x => x.q === r.j.written[1].q), "one from the student's own track");
  const own = new Set(DIP_TRACKS.find(t => t.code === 'A').quiz.map(q => q.q)); assert.ok(r.j.questions.filter(q => own.has(q.q)).length >= 18);
  assert.ok(!JSON.stringify(r.j).includes('"answer"'));
});
test('the assignment needs its files, keeps them private, and a mark out of 100 becomes the course marks', async () => {
  const pdf = Buffer.from('%PDF-1.4 a signed form'), send = () => A.s('POST', 'learn/submit', {module_id: M.id, body: 'My five items are attached.'});
  assert.equal((await send()).s, 400, 'no files yet');
  assert.equal((await A.s('PUT', 'lc/workfile/' + M.id, undefined, Buffer.from('<html>no'))).s, 400);
  const f = await A.s('PUT', 'lc/workfile/' + M.id, undefined, pdf), g = await A.s('PUT', 'lc/workfile/' + M.id, undefined, pdf); assert.equal(f.s, 200); assert.equal(f.j.orig, 'my form.pdf');
  assert.equal((await B.s('GET', 'lc/workfile/' + f.j.id)).s, 404); assert.equal((await client()('GET', 'lc/workfile/' + f.j.id)).s, 401);
  assert.equal((await B.s('DELETE', 'lc/workfile/' + g.j.id)).s, 404); assert.equal((await A.s('DELETE', 'lc/workfile/' + g.j.id)).s, 200);
  assert.equal((await send()).s, 200); assert.equal((await A.s('DELETE', 'lc/workfile/' + f.j.id)).s, 409, 'sent work stays');
  const s = (await admin('GET', 'staff/submissions?status=pending')).j.find(x => x.module_id === M.id);
  assert.deepEqual([s.marks, s.out_of, s.track, s.files.length], [40, 100, 'Ushering', 1]);
  assert.equal((await admin('GET', 'lc/workfile/' + f.j.id)).s, 200);
  assert.equal((await admin('POST', 'staff/grade', {id: s.id, score: 101})).s, 400); assert.equal((await admin('POST', 'staff/grade', {id: s.id, score: 87})).s, 200);
  assert.equal(get('SELECT score FROM submissions WHERE id=?', s.id).score, 34.8);
});
test('any Diploma student can add 5 days once, near the end; the school can give them after the intake has ended', async () => {
  assert.equal((await A.s('POST', 'learn/extra-days/' + A.id, {})).s, 409, 'too early');
  run('UPDATE enrollments SET run_end=? WHERE id=?', plus(3), A.id);
  assert.equal((await B.s('POST', 'learn/extra-days/' + A.id, {})).s, 404);
  const r = await A.s('POST', 'learn/extra-days/' + A.id, {}); assert.equal(r.s, 200); assert.equal(A.row().run_end, plus(8));
  assert.equal((await A.s('POST', 'learn/extra-days/' + A.id, {})).s, 409, 'once only'); assert.equal((await admin('POST', `admin/enrollments/${A.id}/extra-days`, {})).s, 409);
  run("UPDATE enrollments SET run_end=?,status='repeat' WHERE id=?", plus(-6), B.id);
  assert.equal((await B.s('POST', 'learn/extra-days/' + B.id, {})).s, 409);
  assert.equal((await admin('POST', `admin/enrollments/${B.id}/extra-days`, {})).s, 200); assert.deepEqual([B.row().run_end, B.row().status], [plus(5), 'active']);
});
test('the admin can edit the bank of one track; the other banks and past results stay as they are', async () => {
  const url = `exams/${M.id}/tracks/L`, g = await admin('GET', url); assert.equal(g.s, 200); assert.equal(g.j.questions.length, 120); assert.equal(g.j.groups.length, 8);
  assert.equal((await admin('GET', 'exams/' + M.id)).j.tracks.find(t => t.code === 'L').questions, 120);
  assert.equal((await A.s('GET', url)).s, 403); assert.equal((await A.s('PUT', url, {questions: g.j.questions})).s, 403); assert.equal((await admin('GET', `exams/${M.id}/tracks/QQ`)).s, 404);
  const rest = () => JSON.stringify([get('SELECT quiz FROM modules WHERE id=?', M.id), all("SELECT code,quiz FROM module_tracks WHERE module_id=? AND code<>'L' ORDER BY code", M.id), all('SELECT * FROM quiz_attempts')]), was = rest(), q = g.j.questions;
  const put = qs => admin('PUT', url, {questions: qs});
  assert.match((await put([...q, {q: 'A new question?', options: ['Yes', 'No'], answer: 'Yes'}])).j.error, /Choose the handout that question 121/);
  assert.match((await put(q.filter(x => x.g !== 'Handout L2'))).j.error, /Handout L2 needs at least 3/);
  assert.match((await put(q.filter(x => x.g !== 'Handout L2' || !x.s))).j.error, /Handout L2 needs at least one scenario/);
  const next = [...q.slice(1), {q: 'A new question?', options: ['Yes', 'No'], answer: 'Yes', g: 'Handout L1'}]; assert.equal((await put(next)).s, 200);
  assert.deepEqual((await admin('GET', url)).j.questions, next); assert.equal(rest(), was);
  dipAddCourses(); assert.deepEqual((await admin('GET', url)).j.questions, next, 'a restart keeps the edit');
  for (let i = 0; i < 20; i++) assert.equal(L.drawForStudent({track: 'L'}, M, a => [...a].sort(() => Math.random() - 0.5)).length, 30);
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(), 200).unref(); });
