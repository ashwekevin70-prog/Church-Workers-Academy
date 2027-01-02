// The capstone (CHL 235, Advanced Diploma in Organizational Leadership): its guides open on Days 1, 7, 13 and 18; the proposal, design
// page and halfway page are decided by the Pastor on one private link; the log, the recording and the defence booking are on the portal.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-cap-'));
process.env.TRUST_PROXY = '1';
delete process.env.SEED_SAMPLE; // the real programmes
const {start} = await import('../server.js');
const {all, get, run} = await import('../lib/db.js');
const {adminPath} = await import('../lib/core.js');
const {ADO_TITLE} = await import('../lib/ado-course.js');
const L = await import('../lib/checks.js'), R = await import('../lib/runs.js');
const {practicumSetup, sweepPracticumVideos} = await import('../routes/practicum.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.48.0.' + ipn++;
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
const PROG = get('SELECT * FROM programs WHERE title=?', ADO_TITLE), plus = n => new Date(Date.parse(R.todayISO()) + n * 864e5).toISOString().slice(0, 10);
async function student(tag, day = 1) {
  const s = client(), email = `prac-${tag}-${Date.now()}@t.org`;
  assert.equal((await s('POST', 'register', {name: 'Prac ' + tag, email, password: 'password123', consent: true})).s, 200);
  const u = get('SELECT id FROM users WHERE email=?', email);
  const id = Number(run("INSERT INTO enrollments(user_id,program_id,status,run_start,run_end) VALUES(?,?,'active',?,?)", u.id, PROG.id, plus(1 - day), plus(21 - day)).lastInsertRowid);
  return {s, e: get('SELECT * FROM enrollments WHERE id=?', id), email};
}

test('the four capstone guides open before handout 1 and after handouts 17, 34 and 53', () => {
  const list = L.handoutsOfProgram(PROG.id, ''), order = L.releaseOrder(list), g = list.slice(53);
  assert.equal(list.length, 57); assert.deepEqual(g.map(h => h.rel), [-1, 17, 34, 53]); assert.deepEqual([0, 18, 36, 56].map(i => order[i].id), g.map(h => h.id));
  assert.equal(order[1].id, list[0].id); assert.equal(new Set(order.map(h => h.id)).size, 57); assert.equal(practicumSetup(), 0, 'set once');
  assert.equal(L.handoutNo(g[0], list), ''); assert.equal(L.handoutNo(list[52], list), '53'); assert.match(g[1].title, /^Capstone Guide 2: /);
  const m = get("SELECT * FROM modules WHERE program_id=? AND title LIKE 'CHL 235 %'", PROG.id); assert.ok(L.isProject(m)); assert.equal(m.quiz, ''); assert.match(m.notes, /Open my capstone/);
});
const prop = {me: 'I lead the ushers.', house: 'One Church, 74 people.', problem: '41 of 74 have never been asked for anything.', known: 'Counted on Sunday.', goal: 'By Day 19, 20 of the 41 have one task.', agree: 'My Pastor.', measures: [{m: 'People with a task', before: '33', target: '53', how: 'The list, counted by two'}]};
test('the proposal, the design page and the halfway page are each decided by the Pastor on one private link', async () => {
  const {s, e} = await student('papers', 3), sup = client(), put = (k, b) => s('PUT', `practicum/${e.id}/paper/${k}`, b), send = (k, b = {}) => s('POST', `practicum/${e.id}/paper/${k}`, b);
  let r = (await s('GET', 'practicum/' + e.id)).j; assert.equal(r.kind, 'capstone'); assert.equal(r.lines.length, 12); assert.equal(r.table.lines.length, 9);
  assert.equal((await s('POST', `practicum/${e.id}/log`, {day: 1, done: 'Counted', who: 'x'.repeat(400), learned: 'Ask'})).j.log[0].who.length, 400, 'the log opens on Day 1, before the approval');
  await put('design', {v: {cause: 'We believe'}}); assert.match((await send('design')).j.error, /proposal first/);
  await s('PUT', 'practicum/' + e.id, {brief: {me: 'x'}}); assert.match((await s('POST', `practicum/${e.id}/send`, {name: 'Pastor Ade'})).j.error, /Fill these lines of the proposal/);
  await s('PUT', 'practicum/' + e.id, {brief: prop}); r = (await s('POST', `practicum/${e.id}/send`, {name: 'Pastor Ade', role: 'Pastor', email: 'pastor.ade@example.org'})).j;
  const key = r.link.split('/').pop(), ans = b => sup('POST', 'practicum-brief/' + key, {name: 'Pastor Ade, Pastor', ...b});
  let g = (await sup('GET', 'practicum-brief/' + key)).j; assert.equal(g.kind, 'capstone'); assert.equal(g.brief.measures[0].how, 'The list, counted by two'); assert.equal(g.papers[0].pages.length, 0, 'a page not yet sent is not shown');
  assert.equal((await s('POST', 'practicum-brief/' + key, {answer: 'approved', name: 'Me'})).s, 403); assert.equal((await ans({answer: 'approved', paper: 'design'})).s, 400, 'not sent yet');
  assert.equal((await ans({answer: 'approved', hold: 'The choir'})).s, 200);
  // Form 2
  assert.match((await send('design')).j.error, /Fill these lines/);
  await put('design', {v: {cause: 'We believe nobody asks.', aside: 'A notice; a meeting.', part: 'Two people ask ten.', first: 'The usher, Sunday.'}}); assert.equal((await send('design')).s, 200); assert.equal((await put('design', {v: {}})).s, 400, 'it is with the Pastor');
  g = (await sup('GET', 'practicum-brief/' + key)).j; assert.equal(g.papers[0].pages.length, 1);
  assert.equal((await ans({answer: 'changes', paper: 'design'})).s, 400); assert.equal((await ans({answer: 'changes', paper: 'design', note: 'Begin with five.'})).j.paper, 'design');
  r = (await s('GET', 'practicum/' + e.id)).j; assert.equal(r.papers.design.pages[0].note, 'Begin with five.'); assert.equal(r.answer, 'approved', 'the proposal stays as it was'); assert.equal(r.papers.design.pages[0].can_edit, true);
  // Form 4, and a second page beside the first
  const half = {v: {did: 'Asked five.', keep: 'The list.', change: 'Ask in pairs.', goal: 'It stays.'}, measures: [{m: 'People with a task', before: '33', now: '38', target: '53'}]};
  await put('halfway', half); assert.equal((await send('halfway')).s, 200); assert.equal((await ans({answer: 'approved', paper: 'halfway'})).s, 200); assert.equal((await ans({answer: 'no', paper: 'halfway', note: 'Changed my mind'})).s, 400);
  assert.equal((await put('halfway', half)).s, 400); r = (await put('halfway', {...half, fresh: true})).j; assert.equal(r.papers.halfway.pages.length, 2); assert.equal(r.papers.halfway.pages[0].measures[0].now, '38'); assert.equal(r.papers.halfway.pages[1].sent_at, '');
  assert.equal((await admin('POST', `staff/practicum/${e.id}/approve`, {name: 'Pastor Ade', note: 'By phone', paper: 'halfway'})).s, 200);
  r = (await put('table', {v: {c231: 'carries'}})).j; assert.equal(r.table.v.c231, 'carries'); assert.equal(r.papers.halfway.pages[1].answer, 'approved'); assert.equal((await put('nothing', {v: {}})).s, 404);
  const {s: o} = await student('peek'); assert.equal((await o('PUT', `practicum/${e.id}/paper/table`, {v: {}})).s, 404);
  const it = (await admin('GET', 'staff/practicum')).j.items.find(x => x.enrollment_id === e.id); assert.equal(it.papers.design.pages.length, 1); assert.equal(it.brief.problem, prop.problem);
});
test('the defence is booked, changed once, given a time, and the telephone number goes when the intake has closed', async () => {
  const {s, e} = await student('book', 18), b = {times: 'Day 21, 7 PM', zone: 'Lagos', way: 'A telephone call', phone: '0800 111 222'}, send = v => s('POST', `practicum/${e.id}/paper/booking`, {v});
  assert.equal((await send({times: 'Day 21'})).s, 400); assert.equal((await send(b)).s, 200); assert.equal((await send({...b, times: 'Day 20, 7 AM'})).s, 200); assert.equal((await send(b)).s, 400, 'changed once');
  assert.equal((await admin('POST', `staff/practicum/${e.id}/defence`, {when: 'Day 21, 7 PM Lagos time, by telephone'})).s, 200); assert.notEqual((await s('POST', `staff/practicum/${e.id}/defence`, {when: 'Day 30 please'})).s, 200);
  let r = (await s('GET', 'practicum/' + e.id)).j; assert.match(r.booking.set, /7 PM/); sweepPracticumVideos(); assert.equal((await s('GET', 'practicum/' + e.id)).j.booking.v.phone, b.phone);
  run('UPDATE enrollments SET run_end=? WHERE id=?', plus(-1), e.id); sweepPracticumVideos(); r = (await s('GET', 'practicum/' + e.id)).j; assert.equal(r.booking.v.phone, ''); assert.equal(r.booking.v.zone, 'Lagos');
});
test('the recording may be sound only, and is handed in as the defence', async () => {
  const {s, e} = await student('sound', 19), send = (head, n = 300 * 1024) => { const f = Buffer.concat([Buffer.from(head, 'latin1'), Buffer.alloc(n, 7)]); return s('PUT', `practicum/${e.id}/video?part=0&parts=1&size=${f.length}`, undefined, f); };
  assert.match((await send('not a recording')).j.error, /M4A, MP3/); assert.match((await send('ID3', 1000)).j.error, /12 to 15 minutes/);
  for (const h of ['ID3', 'OggS', '\xff\xfb\x90', '\0\0\0\x1cftypM4A ']) { const r = await send(h); assert.equal(r.s, 200, h); assert.equal(r.j.practicum.video.sound, true); }
  const v = await send('\0\0\0\x18ftypmp42'); assert.equal(v.j.practicum.video.sound, false);
  const sub = all('SELECT * FROM submissions WHERE enrollment_id=?', e.id); assert.equal(sub.length, 1); assert.equal(sub[0].assignment_no, 2);
});
test('the orientation sheet is there, and the extension may be asked for in the first week', async () => {
  const {s, e} = await student('early', 2); const o = (await s('GET', 'learn/orientation/' + e.id)).j; assert.match(o.body, /The nine quizzes/); assert.doesNotMatch(o.body, /forum|can be downloaded/i);
  assert.equal((await s('POST', 'learn/extra-days/' + e.id, {})).s, 200); assert.equal((await s('POST', 'learn/extra-days/' + e.id, {})).s, 409);
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
