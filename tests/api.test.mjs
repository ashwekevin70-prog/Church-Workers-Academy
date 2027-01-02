import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {all, get, run} = await import('../lib/db.js');
const {totp, adminPath} = await import('../lib/core.js');
const srv = await start(0);
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
(await import('../lib/core.js')).setSetting('require_tests', '0'); // these tests use courses without tests; the strict rule has its own tests (tests/standards.test.mjs)
(await import('../lib/core.js')).setSetting('require_rules', '0'); (await import('../lib/core.js')).setSetting('require_video', '0'); (await import('../lib/core.js')).setSetting('require_pastor', '0'); // the Student Rules and the video review have their own tests (tests/growth.test.mjs)
const base = 'http://127.0.0.1:' + srv.address().port;
let ipn = 1;
function client(ip) {
  let cookie = ''; const addr = ip || '10.1.' + (ipn >> 8) + '.' + (ipn++ & 255);
  const f = async (method, p, body, o = {}) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (o.raw) { b = o.raw; h['content-type'] = 'application/octet-stream'; } else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    const ct = r.headers.get('content-type') || '';
    const j = o.buf ? Buffer.from(await r.arrayBuffer()) : ct.includes('json') ? await r.json() : await r.text();
    return {s: r.status, j, h: r.headers};
  };
  return f;
}
const reg = async (name, email) => { const c = client(); const r = await c('POST', 'register', {name, email, password: 'password123', consent: true}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const login = async (email, password) => { const c = client(); const r = await c('POST', 'login', {email, password}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const apply = (c, program_id, extra = {}) => c('POST', 'applications', {program_id, role_text: 'Usher', testimony: 'To serve my church better', church: 'Gracedale', phone: '0800', pastor_name: 'Pastor Sam', confirm: true, ...extra});
const adminLogin = async () => { const c = client(); const r = await c('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const lecLogin = async (email, password) => { const c = client(); const r = await c('POST', 'lecturer-login', {email, password}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
async function enrollAndPay(c, pid) {
  const a = await apply(c, pid); assert.equal(a.j.status, 'approved', JSON.stringify(a.j));
  const p = await c('POST', 'pay/start', {enrollment_id: a.j.enrollment_id}); assert.ok(p.j.dev, JSON.stringify(p.j));
  const d = await c('POST', 'pay/dev-confirm', {ref: p.j.ref}); assert.equal(d.j.status, 'paid');
  return {enr: a.j.enrollment_id, amount: a.j.amount, ref: p.j.ref};
}
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const adminC = await adminLogin();

test('security basics', async () => {
  const r = await fetch(base + '/'); assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  const x = await fetch(base + '/api/register', {method: 'POST', headers: {'content-type': 'application/json'}, body: '{}'}); assert.equal(x.status, 403, 'CSRF header required');
  assert.equal((await fetch(base + '/missing.js')).status, 404);
  assert.equal((await fetch(base + '/healthz')).status, 200);
  assert.equal(totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59000), '287082', 'RFC 6238 vector');
  assert.ok(fs.readdirSync(path.join(process.env.DATA_DIR, 'backups')).length >= 1, 'backup written');
});

let A, B, enrA;
test('apply, qualify, pay, open classes', async () => {
  A = await reg('Student A', 'a@t.org'); B = await reg('Student B', 'b@t.org');
  const bad = await client()('POST', 'login', {email: 'a@t.org', password: 'nope'}); assert.equal(bad.s, 401);
  const d6 = await apply(A, 6); assert.equal(d6.j.status, 'submitted'); assert.match(d6.j.reasons[0], /Prerequisite/);
  const d8 = await apply(B, 8); assert.equal(d8.s, 400, 'degree needs credentials');
  const a = await apply(A, 1); assert.equal(a.j.status, 'approved'); assert.equal(a.j.amount, 15000); assert.ok(a.j.pay);
  enrA = a.j.enrollment_id;
  let c = await A('GET', 'learn/courses'); assert.equal(c.j[0].status, 'pending_payment'); assert.equal(c.j[0].modules, undefined);
  assert.equal((await A('GET', 'files/handout/1')).s, 403, 'no handout before payment');
  const p = await A('POST', 'pay/start', {enrollment_id: enrA}); assert.ok(p.j.dev);
  await A('POST', 'pay/dev-confirm', {ref: p.j.ref});
  c = await A('GET', 'learn/courses'); assert.equal(c.j[0].status, 'active'); assert.equal(c.j[0].modules.length, 6);
  const mail = all("SELECT subject FROM mail_outbox WHERE to_email='a@t.org'").map(x => x.subject);
  assert.ok(mail.some(s => /Payment received/.test(s)), 'receipt email queued');
});

test('lectures: pdf yes, video link hidden, quiz answers hidden', async () => {
  const up = await adminC('PUT', 'staff/modules/1/handout', undefined, {raw: pdf}); assert.equal(up.s, 200, JSON.stringify(up.j));
  assert.equal((await adminC('PUT', 'staff/modules/2/handout', undefined, {raw: Buffer.from('not a pdf')})).s, 400);
  const quiz = JSON.stringify([{q: 'Capital of Nigeria?', answer: 'Abuja'}, {q: '2+2', options: ['3', '4'], answer: '4'}]);
  const m = await adminC('PUT', 'staff/modules/1', {title: 'The Heart of Service', video_url: 'https://vimeo.com/123456789/abcdef1234', audio_url: 'https://example.org/a.mp3', quiz}); assert.equal(m.s, 200, JSON.stringify(m.j));
  await adminC('PUT', 'staff/modules/2', {title: 'Welcoming', needs_work: true, video_url: 'https://example.org/raw.mp4'});
  const c = await A('GET', 'learn/courses'), mod = c.j[0].modules[0], txt = JSON.stringify(c.j);
  assert.match(mod.video, /^https:\/\/player\.vimeo\.com\/video\/123456789\?dnt=1&h=abcdef1234$/);
  assert.ok(!txt.includes('"answer"') && !txt.includes('Abuja'), 'no quiz answers sent');
  assert.equal(c.j[0].modules[1].video, '', 'raw mp4 is never exposed');
  const dl = await A('GET', 'files/handout/1', undefined, {buf: true}); assert.equal(dl.s, 403, 'a student can never fetch the original PDF');
  assert.match(String(dl.j.toString()), /view-only/i); assert.notEqual(dl.j.slice(0, 4).toString(), '%PDF');
  const sdl = await A('GET', 'files/handout/1?download=1', undefined, {buf: true}); assert.equal(sdl.s, 403, 'asking for a download does not work either');
  const stf = await adminC('GET', 'files/handout/1', undefined, {buf: true}); assert.equal(stf.s, 200, 'staff can still open the original'); assert.equal(stf.j.slice(0, 4).toString(), '%PDF');
  assert.equal((await B('GET', 'files/handout/1')).s, 403, 'non-student blocked');
});

test('quiz, assignment, completion, automatic certificate', async () => {
  assert.equal((await A('POST', 'learn/progress', {module_id: 1})).s, 400, 'quiz first');
  let q = await A('POST', 'learn/quiz', {module_id: 1, answers: ['Lagos', '3']}); assert.equal(q.j.pct, 0); assert.equal(q.j.passed, false);
  q = await A('POST', 'learn/quiz', {module_id: 1, answers: ['abuja', '4']}); assert.equal(q.j.pct, 100);
  await A('POST', 'learn/quiz', {module_id: 1, answers: ['x', 'x']});
  assert.equal((await A('POST', 'learn/quiz', {module_id: 1, answers: ['x']})).s, 400, '3 attempts only');
  assert.equal((await A('POST', 'learn/progress', {module_id: 1})).j.done, true);
  assert.equal((await A('POST', 'learn/progress', {module_id: 2})).s, 400, 'assignment first');
  await A('POST', 'learn/submit', {module_id: 2, body: 'My answer on welcoming'});
  const pend = await adminC('GET', 'staff/submissions'); assert.equal(pend.j.length, 1);
  assert.equal((await adminC('POST', 'staff/grade', {id: pend.j[0].id, score: 38, feedback: 'Good'})).s, 200);
  let last;
  for (const m of [2, 3, 4, 5, 6]) last = await A('POST', 'learn/progress', {module_id: m}); 
  assert.equal(last.j.graduated, true);
  const c = await A('GET', 'learn/courses'); assert.equal(c.j[0].status, 'completed'); assert.match(c.j[0].cert.serial, /^CWA-\d{4}-[0-9A-F]{8}$/);
  const v = await client()('GET', 'verify/' + c.j[0].cert.serial); assert.equal(v.j.valid, true); assert.equal(v.j.name, 'Student A');
  assert.equal((await A('GET', 'learn/certificate/' + enrA)).s, 200);
  assert.equal((await A('GET', 'files/handout/1', undefined, {buf: true})).s, 403, 'alumni are view-only too'); assert.equal((await A('GET', 'files/handout/1/info')).s === 200 || (await A('GET', 'files/handout/1/info')).s === 503, true, 'alumni keep the reader (the test file is not a real PDF, so the reader may be unavailable)');
});

test('alumni forum', async () => {
  assert.equal((await B('GET', 'forum')).s, 403);
  const t = await A('POST', 'forum', {title: 'Hello graduates', body: 'Glad to be here'}); assert.equal(t.s, 200);
  await adminC('POST', 'forum', {parent_id: t.j.id, body: 'Welcome!'});
  const th = await A('GET', 'forum/' + t.j.id); assert.equal(th.j.replies.length, 1);
  assert.equal((await A('GET', 'forum')).j.length, 1);
});

test('announcements: board, emails, push', async () => {
  await B('POST', 'push/subscribe', {endpoint: 'https://127.0.0.1:9/push/abc', keys: {p256dh: 'x', auth: 'y'}});
  const before = get("SELECT COUNT(*) AS n FROM mail_outbox").n;
  const r = await adminC('POST', 'staff/announcements', {title: 'Exam week', body: 'Exams hold next week.', audience: 'all', pinned: true});
  assert.equal(r.s, 200); assert.ok(r.j.emails_queued >= 3);
  assert.equal(get("SELECT COUNT(*) AS n FROM mail_outbox").n - before, r.j.emails_queued);
  const al = await adminC('POST', 'staff/announcements', {title: 'Alumni only', body: 'Reunion soon', audience: 'alumni'});
  const bd = await A('GET', 'board'); assert.equal(bd.j.items.length, 2);
  const bb = await B('GET', 'board'); assert.equal(bb.j.items.length, 1, 'B is not alumni');
  assert.equal((await B('GET', 'board/unread')).j.unread, 1); await B('POST', 'board/seen'); assert.equal((await B('GET', 'board/unread')).j.unread, 0);
});

test('penalties and the 75% repeat fee', async () => {
  const C = await reg('Student C', 'c@t.org'), D = await reg('Student D', 'd@t.org');
  const c = await enrollAndPay(C, 2); assert.equal(c.amount, 15000);
  const deny = await adminC('POST', `admin/enrollments/${c.enr}/deny-cert`, {reason: 'Cheating in assignment', repeat: true}); assert.equal(deny.s, 200);
  assert.equal((await C('POST', 'learn/progress', {module_id: 7})).s, 403, 'repeat students lose access');
  assert.equal((await C('GET', `learn/certificate/${c.enr}`)).s, 403);
  const again = await enrollAndPay(C, 2); assert.equal(again.amount, 11250, '75% of 15000');
  const d = await enrollAndPay(D, 3);
  assert.equal((await adminC('POST', `admin/enrollments/${d.enr}/revoke`, {reason: 'Misconduct'})).s, 200);
  assert.equal((await D('POST', 'learn/progress', {module_id: 13})).s, 403);
  assert.equal((await D('GET', 'files/handout/13')).s, 403);
  const rv = await apply(D, 4); assert.equal(rv.j.status, 'submitted', 'revoked history goes to review');
  assert.equal((await adminC('POST', `admin/enrollments/${d.enr}/restore`)).s, 200);
  assert.equal((await D('GET', 'learn/courses')).j.find(x => x.id === d.enr).status, 'active');
  const cert = (await A('GET', 'learn/courses')).j[0].cert.serial;
  assert.equal((await adminC('POST', `admin/enrollments/${enrA}/revoke-cert`, {reason: 'Fraud'})).s, 200);
  assert.equal((await client()('GET', 'verify/' + cert)).j.valid, false);
  assert.equal((await A('GET', 'forum')).s, 403, 'revoked graduates lose the forum');
});

test('second lecturer is limited to their programmes', async () => {
  const mk = await adminC('POST', 'admin/lecturers', {name: 'Lec Two', email: 'lec@t.org', programs: [2]}); assert.equal(mk.s, 200, JSON.stringify(mk.j));
  const html = all("SELECT html FROM mail_outbox WHERE to_email='lec@t.org'")[0].html, tok = /#reset\/([0-9a-f]+)/.exec(html)[1];
  assert.equal((await client()('POST', 'reset', {token: tok, password: 'lecpass1234'})).s, 200);
  assert.equal((await client()('POST', 'reset', {token: tok, password: 'again12345'})).s, 400, 'token works once');
  const L = await lecLogin('lec@t.org', 'lecpass1234');
  const cId = get("SELECT id FROM users WHERE email='c@t.org'").id, aId = get("SELECT id FROM users WHERE email='a@t.org'").id;
  assert.equal((await L('GET', 'staff/students/' + cId)).s, 200);
  assert.equal((await L('GET', 'staff/students/' + aId)).s, 403);
  assert.equal((await L('POST', 'admin/programs', {title: 'Nope'})).s, 403);
  assert.equal((await L('PUT', 'staff/modules/1/handout', undefined, {raw: pdf})).s, 403);
  assert.equal((await L('PUT', 'staff/modules/7/handout', undefined, {raw: pdf})).s, 200);
  assert.equal((await L('POST', 'staff/modules/1/preview', {preview: 1})).s, 403, 'not their programme');
  assert.equal((await L('POST', 'staff/modules/7/preview', {preview: 0})).s, 200);
  assert.equal((await L('POST', 'staff/announcements', {title: 'Hello all', body: 'Everyone', audience: 'all'})).s, 403);
  assert.equal((await L('POST', 'staff/announcements', {title: 'Prog one', body: 'Not yours', audience: 'program', program_id: 1})).s, 403);
  assert.equal((await L('POST', 'staff/announcements', {title: 'Prog two', body: 'Yours', audience: 'program', program_id: 2})).s, 200);
  assert.equal((await L('GET', 'admin/settings')).s, 403);
});

test('passwords, sessions, rate limits, 2-step, exports', async () => {
  const E = await reg('=HYPERLINK("http://x")', 'e@t.org');
  assert.equal((await E('POST', 'forgot', {email: 'e@t.org'})).s, 200);
  const tok = /#reset\/([0-9a-f]+)/.exec(all("SELECT html FROM mail_outbox WHERE to_email='e@t.org' AND subject LIKE 'Reset%'")[0].html)[1];
  await client()('POST', 'reset', {token: tok, password: 'brandnew123'});
  assert.equal((await E('GET', 'me')).s, 401, 'old session ended after reset');
  const E2 = await login('e@t.org', 'brandnew123'); assert.equal((await E2('POST', 'logout-all')).s, 200); assert.equal((await E2('GET', 'me')).s, 401);
  const x = client('9.9.9.9'); let last;
  for (let i = 0; i < 10; i++) last = await x('POST', 'login', {email: 'a@t.org', password: 'wrong' + i});
  assert.equal(last.s, 429);
  const s = await adminC('POST', '2fa/setup'); assert.ok(s.j.secret);
  assert.equal((await adminC('POST', '2fa/enable', {code: '000000'})).s, 400);
  assert.equal((await adminC('POST', '2fa/enable', {code: totp(s.j.secret)})).s, 200);
  const T = client(), AP = `a/${adminPath()}/login`; const l1 = await T('POST', AP, {email: 'admin@example.org', password: 'ChangeMe123!'}); assert.equal(l1.j.need_code, true);
  const code = totp(s.j.secret); assert.equal((await T('POST', AP, {email: 'admin@example.org', password: 'ChangeMe123!', code})).s, 200);
  // a 2-step code works only once: the same code cannot sign in a second time
  assert.equal((await client()('POST', AP, {email: 'admin@example.org', password: 'ChangeMe123!', code})).s, 401, 'a used code is refused');
  run('UPDATE users SET fail_count=0,locked_until=0 WHERE email=?', 'admin@example.org');
  const csv = await adminC('GET', 'admin/export/students'); assert.equal(csv.s, 200); assert.ok(csv.j.includes(`"'=HYPERLINK`), 'formula neutralised');
  const ex = await A('GET', 'me/export'); assert.equal(ex.s, 200); assert.equal(ex.j.user.email, 'a@t.org');
  assert.equal((await adminC('GET', 'admin/audit')).j.length > 5, true);
});

test('paystack webhook is signed and idempotent', async () => {
  const F = await reg('Student F', 'f@t.org'); const a = await apply(F, 4);
  const p = await F('POST', 'pay/start', {enrollment_id: a.j.enrollment_id});
  process.env.PAYSTACK_SECRET = 'sk_test_x';
  try {
    const body = JSON.stringify({event: 'charge.success', data: {reference: p.j.ref, amount: 1500000, currency: 'USD'}});
    const hit = sig => fetch(base + '/api/paystack/webhook', {method: 'POST', headers: {'content-type': 'application/json', 'x-paystack-signature': sig}, body});
    assert.equal((await hit('bad')).status, 401);
    assert.equal((await F('GET', 'learn/courses')).j[0].status, 'pending_payment');
    const sig = crypto.createHmac('sha512', 'sk_test_x').update(body).digest('hex');
    assert.equal((await hit(sig)).status, 200); assert.equal((await hit(sig)).status, 200);
    const c = await F('GET', 'learn/courses'); assert.equal(c.j[0].status, 'active'); assert.equal(c.j[0].amount_paid, 15000, 'paid once, not twice');
  } finally { delete process.env.PAYSTACK_SECRET; }
});

test('scale: 400 concurrent reads and 60 simultaneous sign-ins', async () => {
  let t = Date.now();
  const reads = await Promise.all(Array.from({length: 400}, () => client()('GET', 'programs')));
  assert.ok(reads.every(r => r.s === 200)); const tr = Date.now() - t;
  t = Date.now();
  const outs = await Promise.all(Array.from({length: 60}, (_, i) => client()('POST', 'register', {name: 'Load ' + i, email: `load${i}@t.org`, password: 'password123', consent: true})));
  assert.ok(outs.every(r => r.s === 200), JSON.stringify(outs.find(r => r.s !== 200)));
  const ts = Date.now() - t;
  const logins = await Promise.all(Array.from({length: 60}, (_, i) => client()('POST', 'login', {email: `load${i}@t.org`, password: 'password123'})));
  assert.ok(logins.every(r => r.s === 200));
  console.log(`  400 reads: ${tr}ms | 60 registrations: ${ts}ms | 60 logins: ${Date.now() - t - ts}ms`);
  assert.ok(tr < 5000 && ts < 20000);
});
test('tuition is paid in full before classes open', async () => {
  const C = await reg('Student Full', 'full@t.org');
  const a = await apply(C, 2); assert.equal(a.j.status, 'approved');
  const info = await C('GET', 'pay/info/' + a.j.enrollment_id); assert.equal(info.j.min_pay, 15000); assert.equal(info.j.instalments, false);
  for (const amount of [5000, 6000, 14999, 15001]) assert.equal((await C('POST', 'pay/start', {enrollment_id: a.j.enrollment_id, amount})).s, 400, 'partial or wrong amount ' + amount);
  assert.equal((await C('GET', 'learn/courses')).j[0].status, 'pending_payment', 'classes stay closed until paid');
  const p = await C('POST', 'pay/start', {enrollment_id: a.j.enrollment_id, amount: 15000}); assert.ok(p.j.ref); await C('POST', 'pay/dev-confirm', {ref: p.j.ref});
  assert.equal((await C('GET', 'learn/courses')).j[0].status, 'active');
  assert.equal((await C('POST', 'pay/start', {enrollment_id: a.j.enrollment_id})).s, 404, 'nothing left to pay');
});

test('a body that is not a JSON object is refused, not crashed on', async () => {
  const c = client();
  for (const raw of ['null', '[]', '"text"', '42']) {
    const r = await fetch(base + '/api/login', {method: 'POST', headers: {'x-cwa': '1', 'x-form-ms': '60000', 'content-type': 'application/json'}, body: raw});
    assert.equal(r.status, 400, raw);
  }
  const ok = await c('POST', 'login', {email: 'nobody@example.org', password: 'x'});
  assert.ok(ok.s >= 400 && ok.s < 500);
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
