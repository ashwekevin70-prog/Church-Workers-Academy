// The practicum (CWS 137): its guides open on Days 1, 5, 12 and 17 beside the other courses; the project brief is written on the
// portal and answered by the supervisor on a private link; the log opens once the brief is approved; the presentation is uploaded in parts.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-prac-'));
process.env.TRUST_PROXY = '1';
delete process.env.SEED_SAMPLE; // the real programmes
const {start} = await import('../server.js');
const {all, get, run} = await import('../lib/db.js');
const {adminPath} = await import('../lib/core.js');
const {ADV_TITLE} = await import('../lib/adv-course.js');
const L = await import('../lib/checks.js'), R = await import('../lib/runs.js');
const {practicumSetup, sweepPracticumVideos} = await import('../routes/practicum.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.47.0.' + ipn++;
  return async (method, p, body, raw) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (raw) b = raw; else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    return {s: r.status, j: (r.headers.get('content-type') || '').includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer())};
  };
}
const admin = client();
assert.equal((await admin('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 200);
const PROG = get('SELECT * FROM programs WHERE title=?', ADV_TITLE), plus = n => new Date(Date.parse(R.todayISO()) + n * 864e5).toISOString().slice(0, 10);
async function student(tag, day = 1) {
  const s = client(), email = `prac-${tag}-${Date.now()}@t.org`;
  assert.equal((await s('POST', 'register', {name: 'Prac ' + tag, email, password: 'password123', consent: true})).s, 200);
  const u = get('SELECT id FROM users WHERE email=?', email);
  const id = Number(run("INSERT INTO enrollments(user_id,program_id,status,run_start,run_end) VALUES(?,?,'active',?,?)", u.id, PROG.id, plus(1 - day), plus(21 - day)).lastInsertRowid);
  return {s, e: get('SELECT * FROM enrollments WHERE id=?', id), email};
}

test('the four practicum guides open after handouts 1, 8, 21 and 30 of the other courses', () => {
  const list = L.handoutsOfProgram(PROG.id, ''), order = L.releaseOrder(list), prac = list.slice(30);
  assert.equal(list.length, 34); assert.deepEqual(prac.map(h => h.rel), [1, 8, 21, 30]);
  assert.deepEqual([1, 9, 23, 33].map(i => order[i].id), prac.map(h => h.id), 'Day 1: 1 and 31. Day 5: 8 and 32. Day 12: 21 and 33. Day 17: 30 and 34');
  assert.equal(order[2].id, list[1].id); assert.equal(order.length, 34); assert.equal(new Set(order.map(h => h.id)).size, 34);
  assert.equal(practicumSetup(), 0, 'set once');
  assert.deepEqual(L.releaseOrder([{id: 1}, {id: 2}]).map(h => h.id), [1, 2], 'a programme with none is in course order');
});
test('on Day 1 a student opens Handout 1 and then Handout 31', async () => {
  const {e} = await student('open'), list = L.handoutsOfProgram(PROG.id, ''), h1 = list[0], h2 = list[1], h31 = list[30];
  assert.equal(L.canOpen(e, h1, list).ok, true); assert.match(L.canOpen(e, h31, list).why, /Finish/);
  const done = h => { run('INSERT INTO handout_state(enrollment_id,handout_id,opened_at,opened_day,finished_at) VALUES(?,?,?,?,?)', e.id, h.id, new Date().toISOString(), R.todayISO(), new Date().toISOString()); run("INSERT INTO daily_responses(enrollment_id,handout_id,body,words,status) VALUES(?,?,'x',90,'done')", e.id, h.id); };
  done(h1); assert.equal(L.canOpen(e, h31, list).ok, true, 'Handout 31 is next, on Day 1'); assert.match(L.canOpen(e, h2, list).why, /Finish/);
  done(h31); assert.match(L.canOpen(e, h2, list).why, /tomorrow/, 'two handouts a day');
});
test('the brief is written on the portal, sent to the supervisor and answered on a private link; then the log opens', async () => {
  const {s, e} = await student('brief', 3), other = (await student('other')).s;
  let r = (await s('GET', 'practicum/' + e.id)).j; assert.equal(r.day, 3); assert.equal(r.can_edit, true); assert.equal(r.approved, false); assert.equal(r.lines.length, 14); assert.match(r.course, /CWS 137/);
  assert.equal((await other('GET', 'practicum/' + e.id)).s, 404, 'only the student');
  assert.equal((await s('POST', `practicum/${e.id}/log`, {day: 3, done: 'Met the team'})).s, 400, 'the log waits for the approval');
  const brief = {department: 'Ushering', title: 'Seats ready before service', need: 'Seats are set late.', facts: 'Late on 3 of 4 Sundays (my count).', done: 'By Day 18 seats are set 30 minutes before service.', people: 'Worker 1 sets, Worker 2 checks.', days: 'Day 5 meet. Day 7 first trial.', measures: [{m: 'Minutes before service', before: '5', target: '30'}]};
  assert.equal((await s('PUT', 'practicum/' + e.id, {brief: {title: 'Only a title'}})).s, 200);
  assert.match((await s('POST', `practicum/${e.id}/send`, {name: 'Pastor Ade'})).j.error, /Fill these lines/);
  assert.equal((await s('PUT', 'practicum/' + e.id, {brief})).s, 200);
  assert.match((await s('POST', `practicum/${e.id}/send`, {name: 'Pastor Ade', email: (await s('GET', 'me')).j.email})).j.error, /own email/);
  r = (await s('POST', `practicum/${e.id}/send`, {name: 'Pastor Ade', role: 'Senior Pastor', email: 'pastor.ade@example.org'})).j;
  assert.match(r.link, /#brief\/[0-9a-f]{32}$/); assert.equal(r.can_edit, false); assert.equal(r.brief.measures.length, 3);
  assert.equal((await s('PUT', 'practicum/' + e.id, {brief})).s, 400, 'it cannot change while the supervisor reads it');
  const key = r.link.split('/').pop(), sup = client();
  const page = (await sup('GET', 'practicum-brief/' + key)).j; assert.equal(page.brief.title, brief.title); assert.equal(page.supervisor, 'Pastor Ade'); assert.equal(page.answer, '');
  assert.equal((await sup('GET', 'practicum-brief/' + 'a'.repeat(32))).s, 404);
  assert.equal((await s('POST', 'practicum-brief/' + key, {answer: 'approved', name: 'Pastor Ade'})).s, 403, 'nobody approves for another person');
  assert.equal((await sup('POST', 'practicum-brief/' + key, {answer: 'changes', name: 'Pastor Ade'})).s, 400, 'changes need a line');
  assert.equal((await sup('POST', 'practicum-brief/' + key, {answer: 'no', name: 'Pastor Ade, Senior Pastor', note: 'Too large for three weeks.'})).s, 200);
  r = (await s('GET', 'practicum/' + e.id)).j; assert.equal(r.answer, 'no'); assert.equal(r.can_edit, true); assert.equal(r.approved, false);
  assert.equal((await s('POST', `practicum/${e.id}/send`, {name: 'Pastor Ade', email: 'pastor.ade@example.org'})).s, 200);
  assert.equal((await sup('POST', 'practicum-brief/' + key, {answer: 'approved', name: 'Pastor Ade, Senior Pastor', hold: 'The seating plan of the choir'})).s, 200);
  assert.equal((await sup('POST', 'practicum-brief/' + key, {answer: 'no', name: 'Pastor Ade', note: 'Changed my mind'})).s, 400, 'an approved brief stays approved');
  r = (await s('GET', 'practicum/' + e.id)).j; assert.equal(r.approved, true); assert.equal(r.answer_hold, 'The seating plan of the choir'); assert.equal(r.can_edit, false);
  // the log
  assert.equal((await s('POST', `practicum/${e.id}/log`, {day: 4, done: 'Tomorrow'})).s, 400, 'not a day that has not come');
  assert.equal((await s('POST', `practicum/${e.id}/log`, {day: 3, done: 'Met the team and shared the work', who: 'Worker 1, Worker 2', learned: 'They wanted clear times.'})).s, 200);
  r = (await s('POST', `practicum/${e.id}/log`, {day: 2, done: 'Counted the seats'})).j;
  assert.equal(r.log.length, 2); assert.equal(r.log[0].late, false); assert.equal(r.log[1].late, true, 'a line about an earlier day says so');
  // staff see it all; a student does not
  assert.notEqual((await s('GET', 'staff/practicum')).s, 200);
  const it = (await admin('GET', 'staff/practicum')).j.items.find(x => x.enrollment_id === e.id);
  assert.equal(it.brief.title, brief.title); assert.equal(it.log.length, 2); assert.equal(it.answer_word, 'Approved'); assert.equal(it.supervisor.email, 'pastor.ade@example.org');
});
test('the admin can record an approval given by phone', async () => {
  const {s, e} = await student('phone', 3);
  assert.equal((await admin('POST', `staff/practicum/${e.id}/approve`, {name: 'Pastor Bo', note: 'By phone on 3 March'})).s, 400, 'there must be a brief');
  await s('PUT', 'practicum/' + e.id, {brief: {title: 'A project'}});
  assert.equal((await admin('POST', `staff/practicum/${e.id}/approve`, {name: 'Pastor Bo', note: 'By phone on 3 March'})).s, 200);
  assert.equal((await s('GET', 'practicum/' + e.id)).j.approved, true);
  assert.notEqual((await s('POST', `staff/practicum/${e.id}/approve`, {name: 'Me', note: 'myself'})).s, 200);
});
test('the presentation is uploaded in parts, handed in as the assignment, played back, and deleted once the diploma is issued', async () => {
  const {s, e} = await student('video', 20), CH = 8 * 1024 * 1024;
  const file = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(CH + 300 * 1024, 7)]), q = i => `practicum/${e.id}/video?part=${i}&parts=2&size=${file.length}`;
  assert.equal((await s('PUT', `practicum/${e.id}/video?part=0&parts=1&size=${500 * 1024 * 1024}`, undefined, Buffer.alloc(10))).s, 400, 'too large');
  assert.equal((await s('PUT', q(1), undefined, file.subarray(CH))).s, 409, 'the parts come in order');
  assert.equal((await s('PUT', q(0), undefined, file.subarray(0, CH))).j.received, CH);
  const fin = (await s('PUT', q(1), undefined, file.subarray(CH))).j; assert.equal(fin.done, true); assert.equal(fin.practicum.video.size, file.length);
  const m = all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', PROG.id)[6], sub = all('SELECT * FROM submissions WHERE enrollment_id=? AND module_id=?', e.id, m.id);
  assert.equal(sub.length, 1); assert.equal(sub[0].assignment_no, 2); assert.match(JSON.parse(m.assignments)[1].brief, /upload it on your Practicum page/);
  const back = await s('GET', `practicum/${e.id}/video`); assert.equal(back.s, 200); assert.equal(back.j.length, file.length);
  assert.equal((await admin('GET', `staff/practicum/${e.id}/video`)).s, 200); assert.equal((await (await student('peek')).s('GET', `practicum/${e.id}/video`)).s, 404);
  assert.equal((await s('PUT', `practicum/${e.id}/video?part=0&parts=1&size=300000`, undefined, Buffer.alloc(300000, 1))).s, 400, 'not a video');
  assert.equal(all('SELECT * FROM submissions WHERE enrollment_id=?', e.id).length, 1, 'a new upload before marking does not hand in twice');
  assert.equal(sweepPracticumVideos(), 0);
  // a student with no diploma: the video goes 44 days after the intake closes, never while work still waits to be marked
  const keep = get('SELECT run_end FROM enrollments WHERE id=?', e.id).run_end, px = get('SELECT * FROM practicum WHERE enrollment_id=?', e.id), day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  run('UPDATE submissions SET score=NULL WHERE enrollment_id=?', e.id); run("UPDATE enrollments SET run_end=?,status='active' WHERE id=?", day(-60), e.id); assert.equal(sweepPracticumVideos(), 0, 'still waiting to be marked');
  run('UPDATE submissions SET score=10 WHERE enrollment_id=?', e.id); run('UPDATE enrollments SET run_end=? WHERE id=?', day(-40), e.id); assert.equal(sweepPracticumVideos(), 0, 'an appeal may still come');
  run('UPDATE practicum SET video_file=? WHERE enrollment_id=?', 'gone.mp4', e.id); run('UPDATE enrollments SET run_end=? WHERE id=?', day(-60), e.id); assert.equal(sweepPracticumVideos(), 1); assert.equal(get('SELECT video_file v FROM practicum WHERE enrollment_id=?', e.id).v, '');
  run('UPDATE practicum SET video_file=?,video_mime=? WHERE enrollment_id=?', px.video_file, px.video_mime, e.id); run('UPDATE enrollments SET run_end=? WHERE id=?', keep, e.id);
  run("INSERT INTO certificates(enrollment_id,user_id,program_id,serial,issued,status) VALUES(?,?,?,?,?,'valid')", e.id, e.user_id, PROG.id, 'T-' + e.id, new Date().toISOString());
  assert.equal(sweepPracticumVideos(), 1); assert.equal((await admin('GET', `staff/practicum/${e.id}/video`)).s, 404);
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
