// See it as a student: a lecturer or admin moves into their own practice student account and back again,
// and that account stays out of the student list, the figures and the mail.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-preview-'));
process.env.TRUST_PROXY = '1';
delete process.env.SEED_SAMPLE; // the real catalogue, so the CMO is there
const {start} = await import('../server.js');
const {get} = await import('../lib/db.js');
const {adminPath} = await import('../lib/core.js');
const {notify} = await import('../lib/mail.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
let ipn = 1;
function client() {
  const jar = {}, addr = '10.52.0.' + ipn++;
  const f = async (method, p, body) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}, ck = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    if (ck) h.cookie = ck; if (body !== undefined) h['content-type'] = 'application/json';
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: body === undefined ? undefined : JSON.stringify(body)});
    for (const sc of r.headers.getSetCookie()) { const [kv, ...rest] = sc.split(';'), i = kv.indexOf('='), k = kv.slice(0, i), v = kv.slice(i + 1); if (!v || /max-age=0/i.test(rest.join(';'))) delete jar[k]; else jar[k] = v; }
    return {s: r.status, j: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text()};
  };
  f.jar = jar; return f;
}
const admin = client();
assert.equal((await admin('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 200);
const aid = (await admin('GET', 'me')).j.id;
const cmo = get("SELECT id FROM programs WHERE title='Certificate in Ministry Operations'");

test('an admin opens a programme as a student, sees its courses, and comes back', async () => {
  const r = await admin('POST', 'preview/start', {program_id: cmo.id}); assert.equal(r.s, 200, JSON.stringify(r.j));
  assert.ok(admin.jar.cwa_staff, 'the staff sign-in is kept');
  const me = (await admin('GET', 'me')).j; assert.equal(me.role, 'student'); assert.equal(me.preview_of, aid); assert.match(me.name, /student view/);
  const courses = (await admin('GET', 'learn/courses')).j; assert.ok(JSON.stringify(courses).includes('CWS 111'), 'the CMO courses show');
  assert.equal((await admin('POST', 'preview/start', {program_id: cmo.id})).s, 403, 'a student cannot start another view');
  assert.equal((await admin('POST', 'preview/back')).s, 200);
  const back = (await admin('GET', 'me')).j; assert.equal(back.role, 'admin'); assert.equal(back.id, aid); assert.ok(!admin.jar.cwa_staff);
  // a second visit uses the same practice account and the same place
  assert.equal((await admin('POST', 'preview/start', {program_id: cmo.id})).s, 200);
  const pv = get('SELECT id FROM users WHERE preview_of=?', aid);
  assert.equal(get('SELECT COUNT(*) AS n FROM users WHERE preview_of=?', aid).n, 1);
  assert.equal(get("SELECT COUNT(*) AS n FROM enrollments WHERE user_id=? AND program_id=? AND status='active'", pv.id, cmo.id).n, 1);
  assert.equal(get('SELECT run_start FROM enrollments WHERE user_id=?', pv.id).run_start, null, 'no intake dates, so nothing waits for a start date');
  assert.equal((await admin('POST', 'preview/back')).s, 200);
});

test('the practice account gets no mail and is not counted as a student', async () => {
  const pv = get('SELECT * FROM users WHERE preview_of=?', aid);
  const before = get('SELECT COUNT(*) AS n FROM mail_outbox').n; notify(pv, 'Hello', 'Test'); assert.equal(get('SELECT COUNT(*) AS n FROM mail_outbox').n, before);
  const list = (await admin('GET', 'staff/students?q=student%20view')).j; assert.equal(list.total, 0);
});

test('nobody else can use the way back', async () => {
  const anon = client(); assert.equal((await anon('POST', 'preview/back')).s, 401);
  anon.jar.cwa_staff = 'forged.value'; assert.equal((await anon('POST', 'preview/back')).s, 401);
  assert.equal((await anon('POST', 'preview/start', {program_id: cmo.id})).s, 401);
});

test.after(() => srv.close());
