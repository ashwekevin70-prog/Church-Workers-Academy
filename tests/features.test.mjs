import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-f-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {all, get} = await import('../lib/db.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
(await import('../lib/core.js')).setSetting('require_tests', '0'); // these tests use courses without tests; the strict rule has its own tests (tests/standards.test.mjs)
(await import('../lib/core.js')).setSetting('require_rules', '0'); (await import('../lib/core.js')).setSetting('require_video', '0'); (await import('../lib/core.js')).setSetting('require_pastor', '0'); // the Student Rules and the video review have their own tests (tests/growth.test.mjs)
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.2.0.' + (ipn++);
  return async (method, p, body, o = {}) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (o.raw) { b = o.raw; h['content-type'] = 'application/octet-stream'; } else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    const ct = r.headers.get('content-type') || '';
    return {s: r.status, j: o.buf ? Buffer.from(await r.arrayBuffer()) : ct.includes('json') ? await r.json() : await r.text(), h: r.headers};
  };
}
const reg = async (name, email) => { const c = client(); const r = await c('POST', 'register', {name, email, password: 'password123', consent: true}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const {adminPath} = await import('../lib/core.js');
const admin = client(); assert.equal((await admin('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 200);
const apply = (c, program_id) => c('POST', 'applications', {program_id, role_text: 'Usher', testimony: 'To serve my church better', church: 'Gracedale', phone: '0800', pastor_name: 'Pastor Sam', confirm: true});
async function pay(c, pid) {
  const a = await apply(c, pid); assert.equal(a.j.status, 'approved', JSON.stringify(a.j));
  const p = await c('POST', 'pay/start', {enrollment_id: a.j.enrollment_id}); await c('POST', 'pay/dev-confirm', {ref: p.j.ref}); return a.j;
}
const page = async p => { const r = await fetch(base + p); return {s: r.status, t: await r.text(), h: r.headers}; };

test('search engines: real pages, sitemap, robots', async () => {
  let r = await page('/p/1'); assert.equal(r.s, 200);
  assert.match(r.t, /<title>Foundations of Church Work \| Church Workers Academy<\/title>/); assert.match(r.t, /property="og:title"/); assert.match(r.t, /"@type":"Course"/); assert.match(r.t, /Apply for this programme/);
  assert.equal((await page('/p/9999')).s, 404);
  r = await page('/programmes'); assert.match(r.t, /Diploma in Church Leadership/);
  r = await page('/info/faq'); assert.match(r.t, /<h2>Who can enrol\?<\/h2>/);
  r = await page('/info/calendar'); assert.equal(r.s, 200);
  r = await page('/sitemap.xml'); assert.match(r.t, /\/p\/1</); assert.match(r.t, /\/info\/refunds</);
  r = await page('/robots.txt'); assert.match(r.t, /Disallow: \/api\//); assert.match(r.t, /Sitemap:/);
  assert.equal((await client()('GET', 'pages/scholarship')).s, 200); assert.equal((await client()('GET', 'pages/refunds')).s, 200);
});

let A, enrA;
test('student number, grades, credits, GPA', async () => {
  A = await reg('Student A', 'a@t.org');
  assert.equal((await A('GET', 'me')).j.student_no, null);
  const a = await pay(A, 1); enrA = a.enrollment_id;
  const me = (await A('GET', 'me')).j; assert.match(me.student_no, /^CWA-\d\d-00001$/);
  await admin('PUT', 'staff/modules/1', {title: 'M1', term: 'Year 1, Semester 1', credits: 3, quiz: JSON.stringify([{q: 'Capital?', answer: 'Abuja'}])});
  await admin('PUT', 'staff/modules/2', {title: 'M2', term: 'Year 1, Semester 1', credits: 2});
  // the official policy: assignment marks (out of 40) + exam marks (out of 60) = the course score out of 100
  await A('POST', 'learn/quiz', {module_id: 1, answers: ['Abuja']});
  await A('POST', 'learn/submit', {module_id: 1, assignment_no: 1, body: 'My written assignment'});
  const sub = (await admin('GET', 'staff/submissions')).j.find(x => x.name === 'Student A' && x.score == null);
  assert.equal((await admin('POST', 'staff/grade', {id: sub.id, score: 40})).s, 200);
  for (const m of [1, 2, 3, 4, 5, 6]) await A('POST', 'learn/progress', {module_id: m});
  const t = (await A('GET', 'learn/transcript')).j;
  assert.equal(t.student_no, me.student_no); const e = t.items[0];
  assert.equal(e.modules[0].score, 100); assert.equal(e.modules[0].grade, 'Distinction'); assert.equal(e.modules[0].term, 'Year 1, Semester 1');
  assert.equal(e.modules[0].quiz, undefined, 'the old raw quiz column is no longer exposed'); assert.equal(e.modules[0].work, undefined, 'assignment marks are never shown as a percentage');
  assert.equal(e.credits, 3, 'only the module with a score counts'); assert.equal(e.gpa, 5); assert.equal(t.cgpa, 5);
  assert.equal(e.classification, 'Distinction', 'every completed qualification carries a graduation classification');
  const c = (await A('GET', `learn/certificate/${enrA}`)).j; assert.equal(c.student_no, me.student_no);
});

test('questions and answers per module', async () => {
  const B = await reg('Student B', 'b@t.org'); const x = await pay(B, 1);
  assert.equal((await client()('GET', 'qa/module/1')).s, 401);
  const C = await reg('Outsider', 'c@t.org'); assert.equal((await C('GET', 'qa/module/1')).s, 403);
  assert.equal((await B('POST', 'qa', {module_id: 3, body: 'What does this module mean?'})).s, 200);
  assert.ok(all("SELECT 1 FROM mail_outbox WHERE subject='New student question'").length >= 1, 'staff emailed');
  assert.equal((await admin('GET', 'staff/questions')).j.length, 1);
  const q = (await B('GET', 'qa/module/3')).j[0]; assert.equal(q.replies.length, 0);
  assert.equal((await admin('POST', 'qa', {parent_id: q.id, body: 'Good question. It means this.'})).s, 200);
  assert.ok(all("SELECT 1 FROM mail_outbox WHERE to_email='b@t.org' AND subject='Your question was answered'").length === 1, 'asker emailed');
  assert.equal((await admin('GET', 'staff/questions')).j.length, 0, 'answered questions leave the list');
  assert.equal((await A('GET', 'qa/module/3')).j[0].replies[0].role, 'admin', 'classmates can read answers');
  assert.equal((await C('DELETE', `qa/${q.id}`)).s, 403);
});

test('church sponsorship with codes', async () => {
  const P = await reg('Pastor Paul', 'paul@t.org');
  const s = await P('POST', 'sponsor/start', {program_id: 2, seats: 3, emails: 'worker@t.org, other@t.org', label: 'Gracedale Church'}); assert.equal(s.j.amount, 45000, JSON.stringify(s.j));
  assert.equal((await P('GET', 'sponsor/mine')).j.length, 0, 'codes appear only after payment');
  await P('POST', 'pay/dev-confirm', {ref: s.j.ref});
  const mine = (await P('GET', 'sponsor/mine')).j; assert.equal(mine.length, 3); assert.ok(mine.every(v => v.status === 'unused'));
  const wcode = mine.find(v => v.email === 'worker@t.org').code, open = mine.find(v => !v.email).code;
  assert.ok(all("SELECT html FROM mail_outbox WHERE to_email='worker@t.org'")[0].html.includes(wcode), 'worker emailed their code');
  const W = await reg('Worker', 'worker@t.org'), a = await apply(W, 2); assert.equal(a.j.amount, 15000);
  const wrong = await reg('Wrong Person', 'wrong@t.org'), wa = await apply(wrong, 2);
  assert.equal((await wrong('POST', 'pay/redeem', {enrollment_id: wa.j.enrollment_id, code: wcode})).s, 400, 'email-locked code');
  assert.equal((await W('POST', 'pay/redeem', {enrollment_id: a.j.enrollment_id, code: 'SP-NOPE1234'})).s, 400);
  const r = await W('POST', 'pay/redeem', {enrollment_id: a.j.enrollment_id, code: wcode.toLowerCase(), share: true}); assert.equal(r.j.active, true, JSON.stringify(r.j));
  assert.match((await W('GET', 'me')).j.student_no, /^CWA-/); assert.equal((await W('GET', 'learn/courses')).j[0].status, 'active');
  assert.equal((await wrong('POST', 'pay/redeem', {enrollment_id: wa.j.enrollment_id, code: wcode})).s, 400, 'a used code cannot be reused');
  assert.equal((await wrong('POST', 'pay/redeem', {enrollment_id: wa.j.enrollment_id, code: open})).j.active, true, 'open code works for anyone');
  assert.equal((await P('GET', 'sponsor/mine')).j.filter(v => v.status === 'used').length, 2);
  const used = (await P('GET', 'sponsor/mine')).j.filter(v => v.status === 'used');
  const agreed = used.filter(v => v.share), silent = used.filter(v => !v.share);
  assert.equal(agreed.length, 1); assert.equal(silent.length, 1, 'one worker agreed to share, the other did not');
  assert.ok(agreed.every(v => v.enr_status === 'active' && v.done === 0 && v.total > 0 && v.pace), 'the sponsor sees how a worker who agreed is doing: ' + JSON.stringify(agreed[0]));
  assert.ok(silent.every(v => v.progress_hidden && v.total === undefined && v.pace === undefined), 'and nothing about a worker who did not agree');
  assert.ok(used.every(v => !('email_verified' in v) && !('password_hash' in v)), 'no private account fields leak to the sponsor');
  assert.ok(all("SELECT 1 FROM payments WHERE kind='sponsor' AND status='paid'").length === 1);
});

test('scholarships and free voucher batches', async () => {
  const S = await reg('Needy Student', 's@t.org'); const ap = await apply(S, 3);
  assert.equal((await S('POST', 'scholarship', {program_id: 3, reason: 'short'})).s, 400);
  assert.equal((await S('POST', 'scholarship', {program_id: 3, reason: 'I serve as a children teacher and cannot afford the fee this year.'})).s, 200);
  assert.equal((await S('POST', 'scholarship', {program_id: 3, reason: 'I serve as a children teacher and cannot afford the fee this year.'})).s, 409);
  const l = (await admin('GET', 'admin/scholarships')).j; assert.equal(l.length, 1);
  assert.equal((await S('GET', 'admin/scholarships')).s, 403);
  assert.equal((await admin('POST', `admin/scholarships/${l[0].id}/decide`, {status: 'approved', percent: 50})).s, 200);
  const code = /SP-[A-Z0-9]{8}/.exec(all("SELECT html FROM mail_outbox WHERE to_email='s@t.org' AND subject LIKE 'Your scholarship%'")[0].html)[0];
  const r = await S('POST', 'pay/redeem', {enrollment_id: ap.j.enrollment_id, code}); assert.equal(r.j.active, false); assert.equal(r.j.remaining, 7500, 'half of 15000 left to pay');
  const info = (await S('GET', `pay/info/${ap.j.enrollment_id}`)).j; assert.equal(info.amount_due, 7500);
  const p = await S('POST', 'pay/start', {enrollment_id: ap.j.enrollment_id}); await S('POST', 'pay/dev-confirm', {ref: p.j.ref});
  assert.equal((await S('GET', 'learn/courses')).j[0].status, 'active');
  const b = await admin('POST', 'admin/vouchers', {program_id: 1, count: 3, percent: 100, label: 'Mission fund'}); assert.equal(b.j.created, 3);
  assert.ok((await admin('GET', 'admin/vouchers')).j.filter(v => v.label === 'Mission fund').length === 3);
  assert.match((await admin('GET', 'admin/export-vouchers')).j, /Mission fund/);
});

test('one-click unsubscribe on bulk mail', async () => {
  await admin('POST', 'staff/announcements', {title: 'Bulk notice', body: 'Hello everyone', audience: 'all'});
  const row = all("SELECT to_email,html,unsub FROM mail_outbox WHERE subject='Bulk notice' AND to_email='a@t.org'")[0];
  assert.ok(row.unsub.includes('/unsubscribe?u='), 'header link stored'); assert.ok(row.html.includes('Unsubscribe from announcements'));
  const u = new URL(row.unsub);
  assert.equal((await fetch(base + u.pathname + u.search + 'x')).status, 400, 'bad signature');
  assert.equal((await fetch(base + u.pathname + u.search)).status, 200);
  assert.equal(get("SELECT email_optin FROM users WHERE email='a@t.org'").email_optin, 1, 'GET alone changes nothing');
  assert.equal((await fetch(base + u.pathname + u.search, {method: 'POST', body: 'List-Unsubscribe=One-Click'})).status, 200);
  assert.equal(get("SELECT email_optin FROM users WHERE email='a@t.org'").email_optin, 0);
  await admin('POST', 'staff/announcements', {title: 'Second notice', body: 'Again', audience: 'all'});
  assert.equal(all("SELECT 1 FROM mail_outbox WHERE subject='Second notice' AND to_email='a@t.org'").length, 0, 'opted-out users get nothing');
});

test('certificate branding, backup download, settings, human check', async () => {
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40)]);
  assert.equal((await admin('PUT', 'admin/brand/logo', undefined, {raw: Buffer.from('nope')})).s, 400);
  assert.equal((await admin('PUT', 'admin/brand/logo', undefined, {raw: png})).s, 200);
  const g = await client()('GET', 'brand/logo', undefined, {buf: true}); assert.equal(g.s, 200); assert.equal(g.h.get('content-type'), 'image/png');
  assert.equal((await client()('GET', 'brand/signature')).s, 200, 'the built-in signature is always there');
  assert.equal((await admin('PUT', 'admin/settings', {intake_open: '1', repeat_percent: 75, quiz_attempts: 3, whatsapp_group: 'not a link'})).s, 400);
  assert.equal((await admin('PUT', 'admin/settings', {intake_open: '1', repeat_percent: 75, quiz_attempts: 3, whatsapp_group: 'https://chat.whatsapp.com/abc', cert_signer_name: 'Pastor K. Ashwe', cert_signer_title: 'Director'})).s, 200);
  assert.equal((await client()('GET', 'config')).j.whatsapp_group, 'https://chat.whatsapp.com/abc');
  const bk = await admin('GET', 'admin/backup', undefined, {buf: true}); assert.equal(bk.s, 200); assert.equal(bk.j.slice(0, 15).toString(), 'SQLite format 3');
  assert.equal((await A('GET', 'admin/backup')).s, 403);
  const ov = (await admin('GET', 'staff/overview')).j; assert.ok(ov.last_backup > 0);
  process.env.TURNSTILE_SECRET = 'x';
  try { assert.equal((await client()('POST', 'register', {name: 'Bot', email: 'bot@t.org', password: 'password123', consent: true})).s, 400, 'human check required'); } finally { delete process.env.TURNSTILE_SECRET; }
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
