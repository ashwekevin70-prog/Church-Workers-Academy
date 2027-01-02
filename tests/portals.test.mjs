import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-p-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {all, get} = await import('../lib/db.js');
const {adminPath, totp} = await import('../lib/core.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
(await import('../lib/core.js')).setSetting('require_tests', '0'); // these tests use courses without tests; the strict rule has its own tests (tests/standards.test.mjs)
(await import('../lib/core.js')).setSetting('require_rules', '0'); (await import('../lib/core.js')).setSetting('require_video', '0'); (await import('../lib/core.js')).setSetting('require_pastor', '0'); // the Student Rules and the video review have their own tests (tests/growth.test.mjs)
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.3.' + (ipn >> 8) + '.' + (ipn++ & 255);
  return async (method, p, body) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    const ct = r.headers.get('content-type') || '';
    return {s: r.status, j: ct.includes('json') ? await r.json() : await r.text(), h: r.headers};
  };
}
const page = async p => { const r = await fetch(base + p); return {s: r.status, t: await r.text(), h: r.headers}; };
const reg = async (name, email) => { const c = client(); const r = await c('POST', 'register', {name, email, password: 'password123', consent: true}); assert.equal(r.s, 200); return c; };
const AP = () => `a/${adminPath()}/login`;
const adminIn = async () => { const c = client(); const r = await c('POST', AP(), {email: 'admin@example.org', password: 'ChangeMe123!'}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
let admin = await adminIn();
async function makeLecturer(email) {
  assert.equal((await admin('POST', 'admin/lecturers', {name: 'Lec ' + email, email, programs: [1]})).s, 200);
  const tok = /#reset\/([0-9a-f]+)/.exec(all('SELECT html FROM mail_outbox WHERE to_email=?', email)[0].html)[1];
  assert.equal((await client()('POST', 'reset', {token: tok, password: 'lecpass1234'})).s, 200);
}
await makeLecturer('lec@t.org');
const S = await reg('Student S', 's@t.org');
const apply = (c, pid, extra = {}) => c('POST', 'applications', {program_id: pid, role_text: 'Usher', testimony: 'To serve my church better', church: 'Gracedale', phone: '0800', pastor_name: 'Pastor Sam', confirm: true, ...extra});

test('three separate sign-in doors, each for its own accounts', async () => {
  const wrong = (await client()('POST', 'login', {email: 'nobody@t.org', password: 'x'})).j.error;
  const door = async (p, email, pw) => (await client()('POST', p, {email, password: pw}));
  assert.equal((await door('login', 's@t.org', 'password123')).s, 200);
  assert.equal((await door('lecturer-login', 'lec@t.org', 'lecpass1234')).s, 200);
  assert.equal((await door(AP(), 'admin@example.org', 'ChangeMe123!')).s, 200);
  for (const [p, e, pw] of [['login', 'lec@t.org', 'lecpass1234'], ['login', 'admin@example.org', 'ChangeMe123!'], ['lecturer-login', 's@t.org', 'password123'], ['lecturer-login', 'admin@example.org', 'ChangeMe123!'], [AP(), 's@t.org', 'password123'], [AP(), 'lec@t.org', 'lecpass1234']]) {
    const r = await door(p, e, pw); assert.equal(r.s, 401, `${e} at ${p}`); assert.equal(r.j.error, wrong, 'same answer as a wrong password');
  }
  assert.equal((await client()('POST', 'a/not-the-secret/login', {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 404);
});

test('session lengths by role', async () => {
  const age = async (p, e, pw) => { const r = await client()('POST', p, {email: e, password: pw}); return Number(/Max-Age=(\d+)/.exec(r.h.get('set-cookie'))[1]); };
  assert.equal(await age(AP(), 'admin@example.org', 'ChangeMe123!'), 8 * 3600);
  assert.equal(await age('lecturer-login', 'lec@t.org', 'lecpass1234'), 24 * 3600);
  assert.equal(await age('login', 's@t.org', 'password123'), 7 * 86400);
});

test('the admin page exists only at the secret address', async () => {
  const ap = adminPath();
  let r = await page('/' + ap); assert.equal(r.s, 200); assert.match(r.t, /Administrator sign in/); assert.match(r.h.get('x-robots-tag'), /noindex/); assert.equal(r.h.get('cache-control'), 'no-store');
  r = await page(`/${ap}/login.js`); assert.equal(r.s, 200); assert.ok(r.t.includes(`/api/a/${ap}/login`));
  for (const p of ['/admin', '/admin-login', '/wp-admin', '/administrator', '/login', '/staff', '/manage']) { r = await page(p); assert.ok(!/Administrator sign in/.test(r.t), p + ' must not show an admin form'); }
  assert.equal((await page('/login.js')).s, 404); assert.equal((await page('/admin.html')).s, 404);
  for (const p of ['/robots.txt', '/sitemap.xml', '/', '/app.js', '/staff.js']) assert.ok(!(await page(p)).t.includes(ap), p + ' must not mention the secret address');
  assert.ok(/^x[0-9a-f]{14}$/.test(ap), 'random by default');
});

test('lockout after repeated wrong passwords, and silent 404s for hammering', async () => {
  await makeLecturer('lec2@t.org');
  let last; for (let i = 0; i < 8; i++) { last = await client()('POST', 'lecturer-login', {email: 'lec2@t.org', password: 'wrong' + i}); assert.equal(last.s, 401); }
  assert.equal((await client()('POST', 'lecturer-login', {email: 'lec2@t.org', password: 'lecpass1234'})).s, 429, 'even the right password is refused while locked');
  assert.ok(get("SELECT locked_until FROM users WHERE email='lec2@t.org'").locked_until > Date.now());
  const h = client(); let codes = [];
  for (let i = 0; i < 36; i++) codes.push((await h('POST', AP(), {email: `x${i}@t.org`, password: 'nope'})).s);
  assert.deepEqual(codes.slice(-4), [404, 404, 404, 404], 'after many tries from one address the door looks like it does not exist');
  assert.ok(all("SELECT 1 FROM audit WHERE action='admin-signin-failed'").length >= 8);
});

test('admin sign-in is alerted and logged; address can be changed', async () => {
  assert.ok(all("SELECT 1 FROM mail_outbox WHERE subject='New admin sign-in'").length >= 1);
  assert.ok(all("SELECT 1 FROM audit WHERE action='admin-signin'").length >= 1);
  admin = await adminIn(); const old = adminPath();
  assert.equal((await S('GET', 'admin/security')).s, 403);
  const r = await admin('POST', 'admin/security/rotate'); assert.equal(r.s, 200); assert.ok(!r.j.url.includes(old));
  assert.equal((await client()('POST', `a/${old}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 404);
  assert.ok(!/Administrator sign in/.test((await page('/' + old)).t));
  assert.match((await page('/' + adminPath())).t, /Administrator sign in/); admin = await adminIn();
});

test('full application form', async () => {
  assert.equal((await apply(S, 6, {pastor_name: ''})).s, 400);
  assert.equal((await apply(S, 6, {confirm: false})).s, 400);
  const a = await apply(S, 6, {country: 'Nigeria', state: 'Abuja', education: 'Diploma', years: '5', pastor_phone: '0803', heard: 'WhatsApp', role_text: 'Usher'});
  assert.equal(a.j.status, 'submitted');
  const l = (await admin('GET', 'staff/applications')).j.find(x => x.email === 's@t.org');
  assert.equal(l.details.pastor_name, 'Pastor Sam'); assert.equal(l.details.education, 'Diploma'); assert.equal(l.details.state, 'Abuja'); assert.ok(l.details.confirmed);
  assert.equal((await S('GET', 'me')).j.country, 'Nigeria');
});

test('student Q&A page', async () => {
  const pay = async c => { const a = await apply(c, 1); const p = await c('POST', 'pay/start', {enrollment_id: a.j.enrollment_id}); await c('POST', 'pay/dev-confirm', {ref: p.j.ref}); };
  const A = await reg('Student A', 'a@t.org'), B = await reg('Student B', 'b@t.org'), C = await reg('Outsider', 'c@t.org');
  await pay(A); await pay(B);
  assert.equal((await A('POST', 'qa', {module_id: 1, body: 'How do I welcome a first-time guest?'})).s, 200);
  assert.equal((await B('GET', 'qa/feed')).j.length, 1, 'classmates see it');
  assert.equal((await B('GET', 'qa/feed?q=welcome')).j.length, 1); assert.equal((await B('GET', 'qa/feed?q=zzzz')).j.length, 0);
  assert.equal((await C('GET', 'qa/feed')).j.length, 0, 'outsiders see nothing');
  assert.equal((await A('GET', 'qa/mine')).j.length, 1); assert.equal((await B('GET', 'qa/mine')).j.length, 0);
  const q = (await A('GET', 'qa/mine')).j[0]; await admin('POST', 'qa', {parent_id: q.id, body: 'Smile and greet them by name.'});
  assert.equal((await A('GET', 'qa/mine')).j[0].replies[0].role, 'admin');
  assert.equal((await admin('GET', 'qa/feed')).j.length, 0, 'staff use the Questions screen');
});

test('staff must turn on 2-step login when it is required', async () => {
  process.env.REQUIRE_2FA = '1';
  try {
    const ad = await adminIn();
    const r = await ad('GET', 'staff/overview'); assert.equal(r.s, 403); assert.match(r.j.error, /2-step/);
    assert.equal((await ad('GET', 'me')).s, 200);
    const s = await ad('POST', '2fa/setup'); assert.equal((await ad('POST', '2fa/enable', {code: totp(s.j.secret)})).s, 200);
    assert.equal((await ad('GET', 'staff/overview')).s, 200);
    assert.equal((await S('GET', 'learn/courses')).s, 200, 'students are never blocked');
  } finally { delete process.env.REQUIRE_2FA; }
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
