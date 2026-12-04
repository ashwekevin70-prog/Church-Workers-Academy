// v3.5: intake scholarships. The admin gives a scholarship to a whole intake, to the first N students, or to chosen students.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-awards-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {get, all, run} = await import('../lib/db.js');
const {adminPath, setSetting} = await import('../lib/core.js');
const R = await import('../lib/runs.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.9.' + (ipn >> 8) + '.' + (ipn++ & 255);
  return async (method, p, body) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    return {s: r.status, j: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text()};
  };
}
const admin = client();
assert.equal((await admin('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 200);
const plus = n => { const d = new Date(R.todayISO() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
setSetting('runs_on', '1'); setSetting('runs', JSON.stringify([[plus(-2).slice(5), plus(27).slice(5)], [plus(60).slice(5), plus(89).slice(5)]]));
const RUN = plus(-2), LATER = plus(60), FEE = get('SELECT fee FROM programs WHERE id=1').fee;
let n = 0;
async function student(run_ = RUN, prog = 1) {
  const s = client(), email = `aw${++n}@t.org`;
  await s('POST', 'register', {name: 'Award Student ' + n, email, password: 'password123', consent: true});
  const a = await s('POST', 'applications', {program_id: prog, role_text: 'Usher', testimony: 'To serve my church better', church: 'Gracedale', phone: '0800', pastor_name: 'Pastor K', confirm: true, run: run_});
  assert.equal(a.s, 200, JSON.stringify(a.j)); return {s, email, enr: a.j.enrollment_id, apply: a.j};
}
const enr = id => get('SELECT * FROM enrollments WHERE id=?', id);

test('a whole intake: students already waiting and students who join later all get it, and a full award opens classes', async () => {
  const before = await student(); assert.equal(enr(before.enr).status, 'pending_payment');
  const r = await admin('POST', 'admin/awards', {run_start: RUN, percent: 100, mode: 'all', label: 'Easter scholarship'}); assert.equal(r.s, 200, JSON.stringify(r.j));
  assert.equal(r.j.given, 1); assert.equal(enr(before.enr).status, 'active', 'the student who was waiting to pay now studies');
  assert.ok(all("SELECT subject FROM mail_outbox WHERE to_email=?", before.email).some(m => m.subject === 'You have a scholarship'));
  const after = await student(); assert.equal(after.apply.active, true, 'a student who joins later gets it at once'); assert.equal(after.apply.scholarship.percent, 100);
  const pub = (await client()('GET', 'config')).j.runs.find(x => x.start === RUN); assert.equal(pub.scholarship.percent, 100, 'the home page can say the intake has a scholarship');
  const other = await student(LATER); assert.equal(enr(other.enr).status, 'pending_payment', 'another intake is not affected');
  const id = r.j.id; assert.equal((await admin('POST', `admin/awards/${id}/stop`)).s, 200);
  const late = await student(); assert.equal(enr(late.enr).status, 'pending_payment', 'after it is stopped, new students pay');
  assert.equal(enr(after.enr).status, 'active', 'students who had it keep it');
});

test('a number of students: only the first N get it, at the percentage chosen', async () => {
  const r = await admin('POST', 'admin/awards', {run_start: LATER, percent: 50, mode: 'first', places: 2}); assert.equal(r.s, 200, JSON.stringify(r.j));
  assert.equal(r.j.given, 1, 'the student already waiting in that intake gets the first place');
  const a = await student(LATER), b = await student(LATER);
  assert.equal(a.apply.scholarship.percent, 50); assert.equal(enr(a.enr).amount_due, FEE - Math.ceil(FEE / 2)); assert.equal(enr(a.enr).status, 'pending_payment', 'half is still to pay');
  assert.equal(b.apply.scholarship, null, 'the places are used up');
  const list = (await admin('GET', 'admin/awards')).j.find(x => x.id === r.j.id); assert.equal(list.used, 2); assert.equal(list.given.length, 2);
  const code = get("SELECT code FROM vouchers WHERE status='unused' LIMIT 1") || (await admin('POST', 'admin/vouchers', {program_id: 1, count: 1, percent: 10}), get("SELECT code FROM vouchers WHERE status='unused' LIMIT 1"));
  assert.equal((await a.s('POST', 'pay/redeem', {enrollment_id: a.enr, code: code.code})).s, 400, 'one discount per place: no code on top of an intake scholarship');
});

test('chosen students: only the ticked students get it, and nobody who joins later', async () => {
  run("UPDATE intake_awards SET status='stopped'");
  const x = await student(LATER), y = await student(LATER);
  const people = (await admin('GET', `admin/runs/${LATER}/students`)).j; assert.ok(people.some(p => p.id === x.enr) && people.some(p => p.id === y.enr));
  assert.equal((await admin('POST', 'admin/awards', {run_start: LATER, percent: 100, mode: 'pick', enrollment_ids: []})).s, 400, 'nobody ticked');
  const r = await admin('POST', 'admin/awards', {run_start: LATER, percent: 100, mode: 'pick', enrollment_ids: [x.enr]}); assert.equal(r.s, 200, JSON.stringify(r.j));
  assert.equal(r.j.given, 1); assert.equal(enr(x.enr).status, 'active'); assert.equal(enr(y.enr).status, 'pending_payment');
  const z = await student(LATER); assert.equal(z.apply.scholarship, null, 'a chosen-student scholarship never goes to someone new');
});

test('only the admin can give scholarships, and the intake must not be over', async () => {
  const s = client(); await s('POST', 'register', {name: 'Nosy', email: 'nosy-aw@t.org', password: 'password123', consent: true});
  assert.equal((await s('POST', 'admin/awards', {run_start: RUN, percent: 100, mode: 'all'})).s, 403);
  assert.equal((await admin('POST', 'admin/awards', {run_start: '2001-01-01', percent: 100, mode: 'all'})).s, 400);
  assert.equal((await admin('POST', 'admin/awards', {run_start: RUN, percent: 0, mode: 'all'})).s, 400);
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
