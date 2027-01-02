import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-f-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {all, get, run} = await import('../lib/db.js');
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
const sign = body => crypto.createHmac('sha512', 'sk_test_x').update(body).digest('hex');
const hook = (ref, amount) => { const body = JSON.stringify({event: 'charge.success', data: {reference: ref, amount, currency: 'USD'}}); return fetch(base + '/api/paystack/webhook', {method: 'POST', headers: {'content-type': 'application/json', 'x-paystack-signature': sign(body)}, body}); };
const status = async c => (await c('GET', 'learn/courses')).j[0];

test('payment: success', async () => {
  const c = await reg('Pay Ok', 'payok@t.org'); await pay(c, 1);
  const s = await status(c); assert.equal(s.status, 'active'); assert.equal(s.amount_paid, s.amount_due);
});
test('payment: abandoned checkout gives no access', async () => {
  const c = await reg('Pay Abandon', 'abandon@t.org'); const a = await apply(c, 1); await c('POST', 'pay/start', {enrollment_id: a.j.enrollment_id});
  const s = await status(c); assert.equal(s.status, 'pending_payment'); assert.equal(s.amount_paid, 0);
  assert.notEqual((await c('GET', `learn/course/${a.j.enrollment_id}`)).s, 200);
});
test('payment: part payment does not unlock, duplicate and delayed webhooks are safe', async () => {
  const c = await reg('Pay Delay', 'delay@t.org'); const a = await apply(c, 4); const p = await c('POST', 'pay/start', {enrollment_id: a.j.enrollment_id});
  process.env.PAYSTACK_SECRET = 'sk_test_x';
  try {
    assert.equal((await hook(p.j.ref, 100)).status, 200);                      // far too small
    assert.equal((await status(c)).status, 'pending_payment', 'an under-payment must not unlock the course');
    const realFetch = globalThis.fetch; globalThis.fetch = (u, o) => String(u).includes('api.paystack.co') ? Promise.resolve(new Response(JSON.stringify({status: true, data: {status: 'abandoned', amount: 0}}), {headers: {'content-type': 'application/json'}})) : realFetch(u, o);
    try { assert.equal((await c('POST', 'pay/verify', {ref: p.j.ref})).j.status === 'paid', false, 'verify before the money arrives must not mark it paid'); } finally { globalThis.fetch = realFetch; }
    assert.equal((await hook(p.j.ref, 1500000)).status, 200);                  // the delayed confirmation arrives
    assert.equal((await hook(p.j.ref, 1500000)).status, 200);                  // and arrives again
    const s = await status(c); assert.equal(s.status, 'active'); assert.equal(s.amount_paid, 15000);
    assert.equal(all("SELECT 1 FROM payments WHERE ref=? AND status='paid'", p.j.ref).length, 1);
  } finally { delete process.env.PAYSTACK_SECRET; }
});
test('refunds: policy check, override, manual and Paystack modes', async () => {
  const payments = async () => (await admin('GET', 'admin/payments?limit=200')).j;
  // within policy, nothing started -> manual refund closes the place
  const c = await reg('Refund One', 'ref1@t.org'); const a = await pay(c, 1);
  const p = (await payments()).find(x => x.email === 'ref1@t.org' && x.kind === 'tuition'); assert.ok(p, 'payment listed');
  const chk = await admin('GET', `admin/payments/${p.id}/refund-check`); assert.equal(chk.j.ok, true, JSON.stringify(chk.j));
  assert.equal((await c('POST', `admin/payments/${p.id}/refund`, {reason: 'Student request'})).s, 403, 'students cannot refund');
  assert.equal((await admin('POST', `admin/payments/${p.id}/refund`, {reason: 'x'})).s, 400, 'reason required');
  const r = await admin('POST', `admin/payments/${p.id}/refund`, {reason: 'Student asked within the window'}); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.equal(r.j.mode, 'manual');
  assert.equal((await admin('POST', `admin/payments/${p.id}/refund`, {reason: 'Again please'})).s, 409, 'cannot refund twice');
  const s = await status(c); assert.equal(s.status, 'withdrawn'); assert.equal(s.amount_paid, 0);
  assert.equal(get('SELECT status FROM payments WHERE id=?', p.id).status, 'refunded'); assert.equal(all('SELECT 1 FROM refunds WHERE payment_id=?', p.id).length, 1);
  assert.ok(all("SELECT 1 FROM mail_outbox WHERE to_email='ref1@t.org' AND subject LIKE '%refund%'").length >= 1);
  // 30 hours after registration is outside the 24-hour window until the override is ticked
  const d = await reg('Refund Two', 'ref2@t.org'); await pay(d, 1);
  const p2 = (await payments()).find(x => x.email === 'ref2@t.org' && x.kind === 'tuition');
  run("UPDATE payments SET paid_at=datetime('now','-30 hours') WHERE id=?", p2.id);
  const c2 = await admin('GET', `admin/payments/${p2.id}/refund-check`); assert.equal(c2.j.ok, false); assert.match(c2.j.why, /24 hours/);
  assert.equal((await admin('POST', `admin/payments/${p2.id}/refund`, {reason: 'Hardship case'})).s, 409);
  assert.equal((await admin('POST', `admin/payments/${p2.id}/refund`, {reason: 'Hardship case', override: true})).s, 200);
  // the window is a setting
  assert.equal((await admin('PUT', 'admin/academic-settings', {refund_hours: 48})).s, 200);
  const e2 = await reg('Refund Two B', 'ref2b@t.org'); await pay(e2, 1); const p2b = (await payments()).find(x => x.email === 'ref2b@t.org' && x.kind === 'tuition');
  run("UPDATE payments SET paid_at=datetime('now','-30 hours') WHERE id=?", p2b.id);
  assert.equal((await admin('GET', `admin/payments/${p2b.id}/refund-check`)).j.ok, true, '30 hours is inside a 48-hour window');
  await admin('PUT', 'admin/academic-settings', {refund_hours: 24});
  // through Paystack: a failed API call changes nothing, a good one is recorded as paystack
  const e = await reg('Refund Three', 'ref3@t.org'); const x = await pay(e, 1); const p3 = (await payments()).find(y => y.email === 'ref3@t.org' && y.kind === 'tuition');
  process.env.PAYSTACK_SECRET = 'sk_test_x'; const realFetch = globalThis.fetch;
  try {
    run("UPDATE payments SET provider='paystack' WHERE id=?", p3.id);
    globalThis.fetch = (u, o) => String(u).includes('api.paystack.co/refund') ? Promise.resolve(new Response(JSON.stringify({status: false, message: 'Insufficient balance'}), {headers: {'content-type': 'application/json'}})) : realFetch(u, o);
    assert.equal((await admin('POST', `admin/payments/${p3.id}/refund`, {reason: 'Test failure path'})).s, 502);
    assert.equal(get('SELECT status FROM payments WHERE id=?', p3.id).status, 'paid', 'a failed refund changes nothing');
    globalThis.fetch = (u, o) => String(u).includes('api.paystack.co/refund') ? Promise.resolve(new Response(JSON.stringify({status: true, data: {}}), {headers: {'content-type': 'application/json'}})) : realFetch(u, o);
    const ok = await admin('POST', `admin/payments/${p3.id}/refund`, {reason: 'Test success path'}); assert.equal(ok.s, 200); assert.equal(ok.j.mode, 'paystack');
    assert.equal(x.status, 'approved');
  } finally { globalThis.fetch = realFetch; delete process.env.PAYSTACK_SECRET; }
});
test('backups: status and run-now need admin', async () => {
  const st = await reg('Nosy', 'nosy@t.org'); assert.equal((await st('GET', 'admin/backup-status')).s, 403);
  const s = await admin('GET', 'admin/backup-status'); assert.equal(s.s, 200); assert.equal(typeof s.j.encrypted, 'boolean');
});
test('naira: prices stay in dollars, Paystack charges naira at the Admin rate, and only the naira asked for is accepted', async () => {
  const core = await import('../lib/core.js'), real = globalThis.fetch, sent = [];
  core.setSetting('pay_currency', 'NGN'); core.setSetting('ngn_rate', '1550'); process.env.PAYSTACK_SECRET = 'sk_test_x';
  let verifyReply = null;
  globalThis.fetch = async (url, o) => {
    if (String(url).startsWith('https://api.paystack.co/transaction/initialize')) { const b = JSON.parse(o.body); sent.push(b); return {json: async () => ({status: true, data: {authorization_url: 'https://checkout.paystack.com/x' + b.reference}})}; }
    if (String(url).startsWith('https://api.paystack.co/transaction/verify/')) return {json: async () => verifyReply};
    return real(url, o);
  };
  try {
    const c = await reg('Naira Payer', 'naira@t.org'); const a = await apply(c, 1);
    const fee = (await status(c)).amount_due;
    const p = await c('POST', 'pay/start', {enrollment_id: a.j.enrollment_id}); assert.equal(p.s, 200, JSON.stringify(p.j));
    assert.equal(sent[0].currency, 'NGN'); assert.equal(sent[0].amount, fee * 1550 * 100);
    const naira = (ref, amount, currency) => { const body = JSON.stringify({event: 'charge.success', data: {reference: ref, amount, currency}}); return fetch(base + '/api/paystack/webhook', {method: 'POST', headers: {'content-type': 'application/json', 'x-paystack-signature': sign(body)}, body}); };
    await naira(p.j.ref, fee * 100, 'USD'); assert.equal((await status(c)).status, 'pending_payment', 'dollars were not what was asked for');
    await naira(p.j.ref, fee * 1550 * 100, 'NGN'); const s = await status(c);
    assert.equal(s.status, 'active'); assert.equal(s.amount_paid, fee, 'recorded in dollars');
    // the return page checks with Paystack too
    const d = await reg('Naira Return', 'nairaret@t.org'); const b = await apply(d, 1); const q = await d('POST', 'pay/start', {enrollment_id: b.j.enrollment_id});
    verifyReply = {status: true, data: {status: 'success', currency: 'NGN', amount: sent[1].amount}};
    assert.equal((await d('POST', 'pay/verify', {ref: q.j.ref})).j.status, 'paid');
    // switching back to dollars in Admin keeps the dollar code working
    assert.equal((await admin('PUT', 'admin/settings', {intake_open: '1', pay_currency: 'NGN', ngn_rate: '0'})).s, 400);
    assert.equal((await admin('PUT', 'admin/settings', {intake_open: '1', pay_currency: 'USD', ngn_rate: '1550'})).s, 200);
    const e = await reg('Dollar Payer', 'dollar@t.org'); const g = await apply(e, 1); await e('POST', 'pay/start', {enrollment_id: g.j.enrollment_id});
    assert.equal(sent[2].currency, 'USD'); assert.equal(sent[2].amount, fee * 100);
    assert.equal((await admin('GET', 'admin/settings')).j.ngn_rate, '1550', 'the rate is kept for later');
  } finally { globalThis.fetch = real; delete process.env.PAYSTACK_SECRET; core.setSetting('pay_currency', 'USD'); }
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
