// v3.3: every programme is taught in a run, six runs a year (30 days at first, 21 days since v3.25).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-runs-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {all, get, run} = await import('../lib/db.js');
const {adminPath, setSetting} = await import('../lib/core.js');
const R = await import('../lib/runs.js'), {closeEndedRuns, hasAccess} = await import('../lib/domain.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
setSetting('require_tests', '0');
setSetting('require_rules', '0'); setSetting('require_video', '0'); setSetting('require_pastor', '0'); // the Student Rules and the video review have their own tests (tests/growth.test.mjs)
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.8.' + (ipn >> 8) + '.' + (ipn++ & 255);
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
const iso = d => d.toISOString().slice(0, 10), plus = n => { const d = new Date(R.todayISO() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const md = s => s.slice(5);
// one run that began 3 days ago and ends in 26 days, so the tests do not depend on the calendar date
const aroundToday = () => setSetting('runs', JSON.stringify([[md(plus(-3)), md(plus(26))]]));

test('the school opens six 21-day runs a year on the dates the director gave', () => {
  setSetting('runs_on', '1'); setSetting('runs', '');
  const list = R.upcomingRuns('2027-01-01', 6);
  assert.deepEqual(list.map(r => [r.start, r.end]), [['2027-02-01', '2027-02-21'], ['2027-04-01', '2027-04-21'], ['2027-06-01', '2027-06-21'], ['2027-08-01', '2027-08-21'], ['2027-10-01', '2027-10-21'], ['2027-12-01', '2027-12-21']]);
  for (const r of list) assert.equal((Date.parse(r.end) - Date.parse(r.start)) / 864e5 + 1, 21, r.start + ' is 21 days long');
  assert.equal(R.upcomingRuns('2027-02-05', 1)[0].start, '2027-02-01', 'a run can still be joined a few days after it starts');
  assert.equal(R.upcomingRuns('2027-02-20', 1)[0].start, '2027-04-01', 'but not once the joining days are over');
  assert.equal(R.findRun('2027-04-01', '2027-01-01').end, '2027-04-21'); assert.equal(R.findRun('2027-04-02', '2027-01-01'), null, 'only real run dates can be chosen');
  assert.deepEqual(R.runState({run_start: '2027-04-01', run_end: '2027-04-30'}, '2027-03-25'), {state: 'before', days_to_start: 7});
  assert.equal(R.runState({run_start: '2027-04-01', run_end: '2027-04-30'}, '2027-04-30').state, 'open');
  assert.equal(R.runState({run_start: '2027-04-01', run_end: '2027-04-30'}, '2027-05-01').state, 'ended');
  assert.equal(R.runState({}).state, 'none');
});

test('a student must choose a run, and the dates follow them into the dashboard', async () => {
  aroundToday(); const cfg = (await client()('GET', 'config')).j; assert.equal(cfg.runs_on, true); assert.equal(cfg.runs[0].start, plus(-3));
  assert.equal((await client()('GET', 'runs')).j.runs[0].open, true, 'the public list shows the run that is open now');
  const s = client(); await s('POST', 'register', {name: 'Run Student', email: 'run@t.org', password: 'password123', consent: true});
  const form = {program_id: 1, role_text: 'Usher', testimony: 'To serve my church better', church: 'Gracedale', phone: '0800', pastor_name: 'Pastor K', confirm: true};
  assert.equal((await s('POST', 'applications', form)).s, 400, 'no run chosen');
  assert.equal((await s('POST', 'applications', {...form, run: '1999-01-01'})).s, 400, 'a date that is not a run');
  const ok = await s('POST', 'applications', {...form, run: plus(-3)}); assert.equal(ok.s, 200, JSON.stringify(ok.j));
  const e = get("SELECT * FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='run@t.org')");
  assert.equal(e.run_start, plus(-3)); assert.equal(e.run_end, plus(26));
  run("UPDATE enrollments SET status='active' WHERE id=?", e.id);
  const d = (await s('GET', 'learn/dashboard')).j.programmes[0]; assert.equal(d.run.state, 'open'); assert.ok(d.run_label);
});

test('classes, assignments and exams are open only inside the run', async () => {
  const s = client(); await s('POST', 'login', {email: 'run@t.org', password: 'password123'});
  const e = get("SELECT * FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='run@t.org')"), uid = e.user_id, mid = get('SELECT id FROM modules WHERE program_id=1 ORDER BY pos').id;
  assert.ok(hasAccess(uid, 1), 'inside the run'); assert.ok(Array.isArray((await s('GET', 'learn/courses')).j[0].modules), 'lessons are sent');
  // not started yet
  run('UPDATE enrollments SET run_start=?,run_end=? WHERE id=?', plus(10), plus(39), e.id);
  assert.equal(hasAccess(uid, 1), false); const c = (await s('GET', 'learn/courses')).j[0]; assert.equal(c.locked, 'before'); assert.equal(c.modules, undefined, 'no lesson text before the run starts');
  const sub = await s('POST', 'learn/submit', {module_id: mid, body: 'my work'}); assert.equal(sub.s, 403); assert.match(sub.j.error, /not started/);
  // finished
  run('UPDATE enrollments SET run_start=?,run_end=? WHERE id=?', plus(-40), plus(-10), e.id);
  assert.equal(hasAccess(uid, 1), false); assert.equal((await s('GET', 'learn/courses')).j[0].locked, 'ended');
  assert.match((await s('POST', 'learn/submit', {module_id: mid, body: 'late'})).j.error, /has ended/);
  // a graduate keeps their materials after the run
  run("UPDATE enrollments SET status='completed' WHERE id=?", e.id); assert.ok(hasAccess(uid, 1), 'a graduate still has access');
  run("UPDATE enrollments SET status='active' WHERE id=?", e.id);
});

test('when a run ends, an unfinished student moves to repeat, and an administrator can move them to a later run', async () => {
  const e = get("SELECT * FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='run@t.org')");
  assert.ok(closeEndedRuns() >= 1); assert.equal(get('SELECT status FROM enrollments WHERE id=?', e.id).status, 'repeat'); assert.equal(closeEndedRuns(), 0, 'the job runs once per student');
  assert.equal((await admin('POST', `admin/enrollments/${e.id}/run`, {run_start: '1999-01-01'})).s, 400, 'only a run that has not finished');
  const mv = await admin('POST', `admin/enrollments/${e.id}/run`, {run_start: plus(-3)}); assert.equal(mv.s, 200, JSON.stringify(mv.j));
  const back = get('SELECT * FROM enrollments WHERE id=?', e.id); assert.equal(back.status, 'active'); assert.equal(back.run_start, plus(-3));
  assert.ok(hasAccess(e.user_id, 1), 'they can study again, with their progress kept');
  assert.equal((await client()('POST', 'admin/enrollments/1/run', {run_start: plus(-3)})).s, 401, 'only an administrator can move a student');
});

test('the administrator edits the run dates, and bad dates are refused', async () => {
  assert.equal((await admin('PUT', 'admin/runs', {runs: [['13-01', '02-01']]})).s, 400); assert.equal((await admin('PUT', 'admin/runs', {runs: [['02-30', '03-02']]})).s, 400); assert.equal((await admin('PUT', 'admin/runs', {runs: []})).s, 400);
  const before = (await admin('GET', 'admin/settings')).j, ok = await admin('PUT', 'admin/runs', {runs: [['02-01', '03-02'], ['04-01', '04-30'], ['06-01', '06-30'], ['08-01', '08-30'], ['10-01', '10-30'], ['12-01', '12-30']], runs_on: '1', run_join_days: 3});
  assert.equal(ok.s, 200, JSON.stringify(ok.j)); const st = (await admin('GET', 'admin/settings')).j; assert.equal(st.runs.length, 6); assert.equal(st.run_join_days, '3');
  assert.equal(st.intake_open, before.intake_open); assert.equal(st.repeat_percent, before.repeat_percent); assert.equal(st.whatsapp, before.whatsapp, 'saving the run dates leaves every other setting alone');
  aroundToday(); setSetting('run_join_days', '7');
  const roster = (await admin('GET', 'admin/runs')).j; assert.equal(roster.runs[0].start, plus(-3)); assert.ok(roster.runs[0].active >= 1, 'the roster counts who is studying in the run');
});

test('the free course and a school with runs switched off are not affected', async () => {
  const s = client(); await s('POST', 'register', {name: 'Free Student', email: 'free@t.org', password: 'password123', consent: true});
  const free = get('SELECT id FROM programs WHERE fee=0 AND active=1'); if (free) { assert.equal((await s('POST', 'free/start', {program_id: free.id})).s, 200); assert.equal(get("SELECT run_start FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='free@t.org')").run_start, null); }
  setSetting('runs_on', '0');
  const t = client(); await t('POST', 'register', {name: 'Self Paced', email: 'self@t.org', password: 'password123', consent: true});
  const ok = await t('POST', 'applications', {program_id: 1, role_text: 'Usher', testimony: 'To serve my church better', church: 'G', phone: '0800', pastor_name: 'Pastor K', confirm: true}); assert.equal(ok.s, 200, 'no run needed when runs are off: ' + JSON.stringify(ok.j));
  assert.equal(get("SELECT run_start FROM enrollments WHERE user_id=(SELECT id FROM users WHERE email='self@t.org')").run_start, null);
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
