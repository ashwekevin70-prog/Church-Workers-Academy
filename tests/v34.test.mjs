// v3.4: pace measured against the 30-day intake, the dashboard's next action and study plan, intake-ending reminders, and the church overview with consent.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-v34-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {all, get, run} = await import('../lib/db.js');
const {adminPath, setSetting} = await import('../lib/core.js');
const R = await import('../lib/runs.js'), G = await import('../routes/growth.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
setSetting('require_tests', '0');
setSetting('require_rules', '0'); setSetting('require_video', '0'); setSetting('require_pastor', '0'); // the Student Rules and the video review have their own tests (tests/growth.test.mjs)
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.9.' + (ipn >> 8) + '.' + (ipn++ & 255);
  return async (method, p, body) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    const ct = r.headers.get('content-type') || '';
    return {s: r.status, j: ct.includes('json') ? await r.json() : await r.text()};
  };
}
const admin = client();
assert.equal((await admin('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 200);
const plus = n => { const d = new Date(R.todayISO() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const enr = (day, status = 'active') => ({status, run_start: plus(-(day - 1)), run_end: plus(30 - day), activated: '2026-01-01 00:00:00'}); // today is day `day` of a 30-day intake

test('pace is measured against the 30-day intake, with the courses spread evenly across it', () => {
  const e = enr(10); // day 10 of 30, six courses: two should be done
  assert.deepEqual(G.paceOf(e, 6, 0) && [G.paceOf(e, 6, 0).expected, G.paceOf(e, 6, 0).state], [2, 'behind']);
  assert.equal(G.paceOf(e, 6, 2).state, 'on_track'); assert.equal(G.paceOf(e, 6, 4).state, 'ahead'); assert.equal(G.paceOf(e, 6, 6).state, 'done');
  assert.equal(G.paceOf(enr(10), 3, 0).state, 'on_track', 'three courses: only one should be done by day 10, and none yet is one behind at most');
  assert.equal(G.paceOf(enr(22), 3, 1).state, 'behind', 'one behind in the last ten days counts as behind');
  assert.equal(G.paceOf(enr(28), 3, 2).state, 'behind', 'unfinished work in the last three days counts as behind');
  assert.equal(G.paceOf(enr(28), 3, 3).state, 'done');
  assert.equal(G.paceOf({...enr(1), run_start: plus(5), run_end: plus(34)}, 6, 0), null, 'nothing to measure before the intake starts');
  assert.equal(G.paceOf({...enr(1), run_start: plus(-40), run_end: plus(-10)}, 6, 0), null, 'or after it ends');
  assert.equal(G.paceOf({status: 'active', activated: new Date(Date.now() - 20 * 864e5).toISOString()}, 6, 0).state, 'behind', 'a place with no intake keeps the old rule');
  const plan = G.planOf(enr(1), 6); assert.equal(plan.length, 6); assert.equal(plan[5], plus(29), 'the last course is due on the last day'); assert.deepEqual(plan, [...plan].sort(), 'dates rise');
  assert.equal(G.planOf(enr(1), 3)[0], plus(9), 'three courses: the first is due on day 10');
});

test('the dashboard tells the student their next action and the date to finish each course', async () => {
  const s = client(); await s('POST', 'register', {name: 'Plan Student', email: 'plan@t.org', password: 'password123', consent: true});
  assert.equal((await admin('POST', 'admin/enroll', {email: 'plan@t.org', program_id: 1})).s, 200);
  const e = get("SELECT * FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='plan@t.org')");
  assert.equal((await s('GET', 'learn/dashboard')).j.programmes[0].next_action.href, '#pay/' + e.id, 'unpaid: pay first');
  run("UPDATE enrollments SET status='active',run_start=?,run_end=? WHERE id=?", plus(-3), plus(26), e.id);
  let p = (await s('GET', 'learn/dashboard')).j.programmes[0];
  assert.match(p.next_action.text, /^\S/); assert.match(p.next_action.href, new RegExp(`^#(course/${e.id}/\\d+|handout/\\d+)$`)); assert.ok(p.next_action.button, 'with a button label'); assert.ok(p.next_action.by, 'with the date to aim for');
  assert.ok(p.courses.every(c => c.target), 'every course has a finish-by date'); assert.equal(p.courses[p.courses.length - 1].target, plus(26));
  run('UPDATE enrollments SET run_start=?,run_end=? WHERE id=?', plus(5), plus(34), e.id);
  p = (await s('GET', 'learn/dashboard')).j.programmes[0]; assert.match(p.next_action.text, /lessons open on/); assert.equal(p.next_action.href, null);
  run('UPDATE enrollments SET run_start=?,run_end=? WHERE id=?', plus(-40), plus(-10), e.id);
  p = (await s('GET', 'learn/dashboard')).j.programmes[0]; assert.match(p.next_action.text, /intake has ended/);
});

test('a reminder goes out 7, 3 and 1 day before an intake ends, once each, and only to students who have not finished', async () => {
  const uid = get("SELECT id FROM users WHERE email='plan@t.org'").id, e = get('SELECT * FROM enrollments WHERE user_id=?', uid);
  run('UPDATE enrollments SET status=?,run_start=?,run_end=?,remind_at=99 WHERE id=?', 'active', plus(-22), plus(8), e.id);
  assert.equal(G.intakeReminders(), 0, '8 days left: too early');
  run('UPDATE enrollments SET run_end=? WHERE id=?', plus(7), e.id); assert.equal(G.intakeReminders(), 1); assert.equal(get('SELECT remind_at FROM enrollments WHERE id=?', e.id).remind_at, 7);
  assert.equal(G.intakeReminders(), 0, 'not twice');
  run('UPDATE enrollments SET run_end=? WHERE id=?', plus(3), e.id); assert.equal(G.intakeReminders(), 1); assert.equal(get('SELECT remind_at FROM enrollments WHERE id=?', e.id).remind_at, 3);
  run('UPDATE enrollments SET run_end=? WHERE id=?', plus(1), e.id); assert.equal(G.intakeReminders(), 1); assert.equal(G.intakeReminders(), 0);
  run('UPDATE enrollments SET run_end=?,remind_at=99 WHERE id=?', plus(2), e.id);
  const mods = all('SELECT id FROM modules WHERE program_id=?', e.program_id); for (const m of mods) run("INSERT INTO progress(enrollment_id,module_id,done_at) VALUES(?,?,datetime('now'))", e.id, m.id);
  assert.equal(G.intakeReminders(), 0, 'a student who has finished everything is left alone');
});

test('a church sees how its workers are doing only if each worker agreed', async () => {
  const sp = client(); await sp('POST', 'register', {name: 'Pastor Sponsor', email: 'sponsor@t.org', password: 'password123', consent: true}); const spId = get("SELECT id FROM users WHERE email='sponsor@t.org'").id;
  const worker = async (n, share) => {
    const w = client(); await w('POST', 'register', {name: 'Worker ' + n, email: `w${n}@t.org`, password: 'password123', consent: true});
    await admin('POST', 'admin/enroll', {email: `w${n}@t.org`, program_id: 1});
    const eid = get("SELECT id FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email=?)", `w${n}@t.org`).id;
    run("INSERT INTO vouchers(code,program_id,sponsor_id,label,percent,status) VALUES(?,1,?,'Church',100,'unused')", 'SP-TEST000' + n, spId);
    const r = await w('POST', 'pay/redeem', {enrollment_id: eid, code: 'SP-TEST000' + n, share}); assert.equal(r.s, 200, JSON.stringify(r.j)); return eid;
  };
  const a = await worker(1, true), b = await worker(2, false); run("INSERT INTO vouchers(code,program_id,sponsor_id,label,percent,status) VALUES('SP-TEST0009',1,?,'Church',100,'unused')", spId);
  run('UPDATE enrollments SET run_start=?,run_end=? WHERE id IN (?,?)', plus(-9), plus(20), a, b);
  const list = (await sp('GET', 'sponsor/mine')).j, one = list.find(x => x.enrollment_id === a), two = list.find(x => x.enrollment_id === b);
  assert.equal(one.total > 0, true, 'a worker who agreed is shown with progress'); assert.equal(one.done, 0);
  assert.equal(two.progress_hidden, true); assert.equal(two.total, undefined, 'a worker who did not agree has no progress shown'); assert.equal(two.done, undefined);
  const sm = (await sp('GET', 'sponsor/summary')).j;
  assert.deepEqual([sm.places, sm.unused, sm.used, sm.studying, sm.not_shared], [3, 1, 2, 1, 1]); assert.ok(sm.behind <= sm.studying);
  assert.equal((await client()('GET', 'sponsor/summary')).s, 401, 'only a signed-in sponsor');
  const other = client(); await other('POST', 'register', {name: 'Other', email: 'other@t.org', password: 'password123', consent: true}); assert.equal((await other('GET', 'sponsor/summary')).j.places, 0, 'nobody sees another church');
});

test('a course is ready only when it has material, an approved exam and three signed-off reviews; applications can be held until then', async () => {
  const stu = client(); await stu('POST', 'register', {name: 'Gate Student', email: 'gate@t.org', password: 'password123', consent: true});
  assert.equal((await stu('POST', 'admin/signoff', {module_id: 1, kind: 'academic', on: true})).s, 403, 'a student cannot sign off');
  let r = (await admin('GET', 'admin/readiness')).j; const p1 = () => r.programmes.find(p => p.id === 1); assert.equal(p1().ready, false);
  const mods = all('SELECT id FROM modules WHERE program_id=1 ORDER BY pos').map(m => m.id); assert.ok(mods.length >= 2);
  assert.equal((await admin('POST', 'admin/signoff', {module_id: mods[0], kind: 'nonsense', on: true})).s, 400);
  setSetting('runs_on', '0'); assert.equal((await admin('POST', 'admin/readiness/rule', {on: true})).s, 200);
  const form = {program_id: 1, role_text: 'Usher', testimony: 'To serve my church better', church: 'G', phone: '0800', pastor_name: 'Pastor K', confirm: true};
  const blocked = await stu('POST', 'applications', form); assert.equal(blocked.s, 403); assert.match(blocked.j.error, /finalised/);
  for (const id of mods) { run("UPDATE modules SET notes='Teaching notes',quiz=?,exam_src='manual' WHERE id=?", JSON.stringify([{q: 'x'}]), id); for (const kind of ['academic', 'biblical', 'practical']) assert.equal((await admin('POST', 'admin/signoff', {module_id: id, kind, on: true, note: 'Reviewed'})).s, 200); }
  r = (await admin('GET', 'admin/readiness')).j; assert.equal(p1().ready, true); assert.equal(p1().courses[0].signoffs.biblical.by, 'Admin', 'the reviewer is recorded by name');
  assert.equal((await stu('POST', 'applications', form)).s, 200, 'once every course is ready, applications open');
  assert.equal((await admin('POST', 'admin/signoff', {module_id: mods[0], kind: 'biblical', on: false})).s, 200); assert.equal((await admin('GET', 'admin/readiness')).j.programmes.find(p => p.id === 1).ready, false, 'undoing one review makes the course not ready');
  assert.equal((await admin('POST', 'admin/readiness/rule', {on: false})).s, 200);
});

test('exam questions can be tagged by what they test, and the readiness page shows the mix', async () => {
  const mid = get('SELECT id FROM modules WHERE program_id=1 ORDER BY pos').id;
  const qs = [{q: 'Who is the Chief Shepherd?', options: ['Jesus', 'Peter'], answer: 'Jesus', kind: 'knowledge'}, {q: 'Why does a shepherd know his sheep by name?', options: ['Care', 'Habit'], answer: 'Care', kind: 'understanding'}, {q: 'A member misses church for a month. What do you do first?', options: ['Visit', 'Remove'], answer: 'Visit', kind: 'application'}, {q: 'Which book has Psalm 23?', options: ['Psalms', 'Proverbs'], answer: 'Psalms', kind: 'nonsense'}];
  assert.equal((await admin('PUT', 'exams/' + mid, {questions: qs})).s, 200);
  const got = (await admin('GET', 'exams/' + mid)).j.questions; assert.deepEqual(got.map(x => x.kind), ['knowledge', 'understanding', 'application', undefined], 'valid kinds are kept, an unknown one is dropped');
  const row = (await admin('GET', 'admin/readiness')).j.programmes.find(p => p.id === 1).courses.find(c => c.id === mid);
  assert.deepEqual(row.mix, {knowledge: 1, understanding: 1, application: 1, untagged: 1});
});


test('the free course: the next step is the first handout, and there is no tuition line', async () => {
  const fp = get("SELECT * FROM programs WHERE fee=0 AND lc=1 ORDER BY id LIMIT 1"); if (!fp) return;
  if (!get('SELECT h.id FROM handouts h JOIN modules m ON m.id=h.module_id WHERE m.program_id=?', fp.id)) return;
  const s = client(); await s('POST', 'register', {name: 'Free Path', email: 'freepath@t.org', password: 'password123', consent: true});
  assert.equal((await admin('POST', 'admin/enroll', {email: 'freepath@t.org', program_id: fp.id})).s, 200);
  const e = get("SELECT * FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='freepath@t.org')");
  run("UPDATE enrollments SET status='active',activated=? WHERE id=?", new Date().toISOString(), e.id);
  const p = (await s('GET', 'learn/dashboard')).j.programmes.find(x => x.enrollment_id === e.id);
  assert.match(p.next_action.href, /^#handout\/\d+$/, 'starts with the first handout'); assert.match(p.next_action.text, /^Read "/);
  assert.doesNotMatch(p.next_action.text, /exam/i, 'not the exam while handouts are unread');
  assert.ok(!p.graduation.requirements.some(r => r.key === 'tuition'), 'no tuition line on a free course');
  const c = (await s('GET', 'learn/courses')).j.find(x => x.id === e.id);
  assert.ok(c.modules[0].block, 'the first course says what is still needed'); assert.ok(c.graduation, 'the course page carries the graduation list');
});
test('long handout paragraphs are broken for phones without changing a word', async () => {
  const vm = await import('node:vm'), W = {}; vm.runInNewContext(fs.readFileSync(new URL('../public/airy.js', import.meta.url), 'utf8'), {window: W});
  const airy = W.CWA.airy, norm = x => x.replace(/\s+/g, ' ').trim(), dir = new URL('../lib/free/', import.meta.url);
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.md'))) {
    const t = fs.readFileSync(new URL(f, dir), 'utf8'), a = airy(t);
    assert.equal(norm(a), norm(t), f + ': same words in the same order');
    for (const p of a.split(/\n{2,}/)) if (!/^(#|>|- |\d+\. |\||@)/.test(p)) assert.ok((p.match(/\S+/g) || []).length <= 90, f + ': no paragraph over 90 words');
  }
  assert.equal(airy('Short one. Two.'), 'Short one. Two.');
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
