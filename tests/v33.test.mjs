// v3.3: removing a student without losing the record, and the Resource centre and Library being gone.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-v33-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {all, get} = await import('../lib/db.js');
const {adminPath, setSetting} = await import('../lib/core.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
setSetting('require_tests', '0');
setSetting('require_rules', '0'); setSetting('require_video', '0'); setSetting('require_pastor', '0'); // the Student Rules and the video review have their own tests (tests/growth.test.mjs)
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.7.' + (ipn >> 8) + '.' + (ipn++ & 255);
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
const idOf = e => get('SELECT id FROM users WHERE email=?', e).id;

test('an administrator can remove a student, the record is kept, and the student can be restored', async () => {
  const s = client(); assert.equal((await s('POST', 'register', {name: 'Returning Student', email: 'back@t.org', password: 'password123', consent: true})).s, 200);
  const uid = idOf('back@t.org');
  assert.equal((await admin('POST', 'admin/enroll', {email: 'back@t.org', program_id: 1, waive: true})).s, 200);
  const enr = get("SELECT id FROM enrollments WHERE user_id=?", uid).id;
  assert.equal((await s('GET', 'learn/dashboard')).s, 200);

  assert.equal((await admin('POST', `admin/users/${uid}/remove`, {})).s, 400, 'a reason is required');
  assert.equal((await admin('POST', `admin/users/${uid}/remove`, {reason: 'Moved abroad; may return'})).s, 200);
  const u = get('SELECT * FROM users WHERE id=?', uid);
  assert.ok(u.removed_at && u.removed_reason === 'Moved abroad; may return' && u.active === 0, 'the user row stays, marked removed');
  assert.equal(get('SELECT status FROM enrollments WHERE id=?', enr).status, 'removed', 'studies are put on hold, not deleted');
  assert.equal((await admin('POST', `admin/users/${uid}/remove`, {reason: 'again'})).s, 409, 'cannot remove twice');

  assert.equal((await s('GET', 'learn/dashboard')).s, 401, 'the old session stops working');
  const wrong = await client()('POST', 'login', {email: 'back@t.org', password: 'not-the-password'}); assert.equal(wrong.s, 401); assert.match(wrong.j.error, /email and password do not match/);
  const right = await client()('POST', 'login', {email: 'back@t.org', password: 'password123'}); assert.equal(right.s, 403); assert.match(right.j.error, /closed/);
  const again = await client()('POST', 'register', {name: 'Returning Student', email: 'back@t.org', password: 'password123', consent: true}); assert.equal(again.s, 409); assert.match(again.j.error, /closed/);

  const cur = (await admin('GET', 'staff/students')).j, gone = (await admin('GET', 'staff/students?show=removed')).j, all_ = (await admin('GET', 'staff/students?show=all')).j;
  assert.ok(!cur.items.some(x => x.id === uid), 'hidden from the normal list');
  assert.ok(gone.items.some(x => x.id === uid && x.removed_at), 'shown in the removed list');
  assert.ok(all_.items.some(x => x.id === uid));
  const file = (await admin('GET', 'staff/students/' + uid)).j; assert.ok(file.user.removed_at, 'the student file is still open to the administrator'); assert.equal(file.enrollments.length, 1);

  assert.equal((await admin('POST', `admin/users/${uid}/active`, {active: true})).s, 409, 'the suspend switch cannot half-restore a removed student');
  assert.equal((await admin('POST', `admin/users/${uid}/restore`, {})).s, 200);
  assert.equal(get('SELECT removed_at FROM users WHERE id=?', uid).removed_at, null);
  assert.equal(get('SELECT status FROM enrollments WHERE id=?', enr).status, 'active', 'the studies pick up where they were');
  const back = client(); assert.equal((await back('POST', 'login', {email: 'back@t.org', password: 'password123'})).s, 200);
  assert.equal((await back('GET', 'learn/dashboard')).s, 200);
  assert.equal((await admin('POST', `admin/users/${uid}/restore`, {})).s, 409, 'cannot restore someone who is not removed');
  assert.ok(all('SELECT action FROM audit WHERE target=?', 'user:' + uid).map(x => x.action).includes('remove-student'), 'removal is written to the activity log');
});

test('only an administrator can remove, and only students', async () => {
  const s = client(); await s('POST', 'register', {name: 'Plain Student', email: 'plain@t.org', password: 'password123', consent: true});
  assert.equal((await s('POST', `admin/users/${idOf('plain@t.org')}/remove`, {reason: 'self'})).s, 403);
  assert.equal((await admin('POST', `admin/users/${idOf('admin@example.org')}/remove`, {reason: 'oops'})).s, 400, 'staff accounts are not removed this way');
  assert.equal((await admin('POST', 'admin/users/99999/remove', {reason: 'nobody'})).s, 404);
});

test('a graduate who is removed keeps a certificate that still verifies', async () => {
  const uid = idOf('plain@t.org');
  const {run} = await import('../lib/db.js');
  run("INSERT INTO enrollments(user_id,program_id,attempt,status,amount_due,amount_paid) VALUES(?,1,1,'completed',0,0)", uid);
  const e = get("SELECT id FROM enrollments WHERE user_id=?", uid).id;
  run("INSERT INTO certificates(enrollment_id,user_id,program_id,serial,issued,status) VALUES(?,?,1,'CWA-TEST-0001',date('now'),'valid')", e, uid);
  assert.equal((await admin('POST', `admin/users/${uid}/remove`, {reason: 'testing'})).s, 200);
  assert.equal(get('SELECT status FROM enrollments WHERE id=?', e).status, 'completed', 'a finished programme is left as it is');
  assert.equal(get('SELECT status FROM certificates WHERE enrollment_id=?', e).status, 'valid');
  assert.equal((await client()('GET', 'verify/CWA-TEST-0001')).s, 200);
});

test('the Resource centre and the Library are gone', async () => {
  assert.equal((await client()('GET', 'library')).s, 404);
  assert.equal((await admin('POST', 'admin/library', {title: 'x'})).s, 404);
  assert.equal(get("SELECT name FROM sqlite_master WHERE name='library'"), undefined);
  const html = await (await fetch(base + '/')).text(), app = await (await fetch(base + '/app.js')).text(), more = await (await fetch(base + '/more.js')).text();
  for (const t of [html, app, more]) { assert.doesNotMatch(t, /Resource centre|#resources|#library|P\.library|P\.resources/); }
  assert.match(html, /#free/, 'the free course is still linked');
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
