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
const adminC = await adminLogin();
const progs = (await client()('GET', 'programs')).j, P1 = progs[0];
const studentId = email => get('SELECT id FROM users WHERE email=?', email).id;
const progress = async (s, enr) => (await s('GET', 'learn/courses')).j.find(x => x.id === enr);
const markAll = async (s, enr) => { for (const m of (await progress(s, enr)).modules) { const r = await s('POST', 'learn/progress', {module_id: m.id}); assert.equal(r.s, 200, JSON.stringify(r.j)); } };

// Places paid in part before full payment became compulsory still work: the balance graduates them.
const legacyPartial = async (name, email) => {
  const s = await reg(name, email); const enr = (await apply(s, P1.id)).j.enrollment_id;
  run("UPDATE enrollments SET status='active',activated=datetime('now'),amount_paid=6000 WHERE id=?", enr);
  return {s, enr};
};
test('a place that was part-paid earlier graduates when the balance is paid', async () => {
  const {s, enr} = await legacyPartial('Legacy Partial', 'legacypartial@example.org');
  await markAll(s, enr);
  let c = await progress(s, enr); assert.equal(c.status, 'active'); assert.equal(c.cert, null, 'no certificate while a balance is owing');
  const rest = (await s('POST', 'pay/start', {enrollment_id: enr})).j; await s('POST', 'pay/dev-confirm', {ref: rest.ref});
  c = await progress(s, enr); assert.equal(c.status, 'completed'); assert.equal(c.cert.status, 'valid');
});

test('admin mark-paid graduates a part-paid student who was only waiting on the balance', async () => {
  const {s, enr} = await legacyPartial('Legacy Bank', 'legacybank@example.org');
  await markAll(s, enr);
  const left = get('SELECT amount_due-amount_paid AS n FROM enrollments WHERE id=?', enr).n;
  assert.equal((await adminC('POST', `admin/enrollments/${enr}/mark-paid`, {amount: left, note: 'bank transfer'})).s, 200);
  assert.equal((await progress(s, enr)).status, 'completed');
});

test('only the full tuition can be paid, and only by its owner', async () => {
  const s = await reg('Amount Tester', 'amounttester@example.org'); const enr = (await apply(s, P1.id)).j.enrollment_id, info = (await s('GET', 'pay/info/' + enr)).j;
  assert.equal(info.min_pay, info.amount_due);
  for (const amount of [0, -5, 1, info.amount_due - 1, info.amount_due + 1, 'abc']) assert.equal((await s('POST', 'pay/start', {enrollment_id: enr, amount})).s, 400, 'amount ' + amount);
  assert.equal((await s('POST', 'pay/start', {enrollment_id: enr + 999})).s, 404);
  const other = await reg('Other Student', 'otherstudent@example.org'); assert.equal((await other('POST', 'pay/start', {enrollment_id: enr})).s, 404, 'nobody else can pay into your place');
  assert.equal((await s('POST', 'pay/start', {enrollment_id: enr, amount: info.amount_due})).s, 200);
});

const makeCode = async (programId, percent, label) => { assert.equal((await adminC('POST', 'admin/vouchers', {program_id: programId, count: 1, percent, label})).s, 200); return get("SELECT code FROM vouchers WHERE label=? AND percent=? AND status='unused' ORDER BY id DESC", label, percent).code; };
test('discount codes of any percentage lower the tuition, but the rest is still paid in full', async () => {
  for (const pct of [10, 25, 50, 75]) {
    const code = await makeCode(P1.id, pct, 'Promo ' + pct), s = await reg('Discount ' + pct, `discount${pct}@example.org`); const enr = (await apply(s, P1.id)).j.enrollment_id;
    const r = await s('POST', 'pay/redeem', {enrollment_id: enr, code}); const left = P1.fee - Math.ceil(P1.fee * pct / 100);
    assert.equal(r.s, 200, JSON.stringify(r.j)); assert.equal(r.j.active, false, 'a part discount does not open classes'); assert.equal(r.j.remaining, left);
    const info = (await s('GET', 'pay/info/' + enr)).j; assert.equal(info.amount_due, left); assert.equal(info.min_pay, left);
    assert.equal((await progress(s, enr)).status, 'pending_payment');
    const p = (await s('POST', 'pay/start', {enrollment_id: enr})).j; await s('POST', 'pay/dev-confirm', {ref: p.ref});
    assert.equal((await progress(s, enr)).status, 'active', pct + '% off then paid in full opens the classes');
  }
  const free = await makeCode(P1.id, 100, 'Promo 100'), f = await reg('Fully Covered', 'fullycovered@example.org'); const fe = (await apply(f, P1.id)).j.enrollment_id;
  assert.equal((await f('POST', 'pay/redeem', {enrollment_id: fe, code: free})).j.active, true, 'a 100% code opens the classes at once');
});

test('a discount code works once, for its own programme, and not twice on one place', async () => {
  const a = await makeCode(P1.id, 20, 'Rules A'), b = await makeCode(P1.id, 30, 'Rules B'), other = progs[1];
  const s = await reg('Code Rules', 'coderules@example.org'); const enr = (await apply(s, P1.id)).j.enrollment_id;
  assert.equal((await s('POST', 'pay/redeem', {enrollment_id: enr, code: 'SP-NOTREAL1'})).s, 400, 'unknown code');
  assert.equal((await s('POST', 'pay/redeem', {enrollment_id: enr, code: a})).s, 200);
  assert.equal((await s('POST', 'pay/redeem', {enrollment_id: enr, code: b})).s, 400, 'a second code cannot be stacked on the same place');
  const t = await reg('Code Thief', 'codethief@example.org'); const te = (await apply(t, P1.id)).j.enrollment_id;
  assert.equal((await t('POST', 'pay/redeem', {enrollment_id: te, code: a})).s, 400, 'a used code cannot be reused');
  if (other) { const wrongProg = await makeCode(other.id, 50, 'Rules C'); assert.equal((await t('POST', 'pay/redeem', {enrollment_id: te, code: wrongProg})).s, 400, 'a code for another programme is refused'); }
  await adminC('POST', `admin/vouchers/${get("SELECT id FROM vouchers WHERE code=?", b).id}/void`, {});
  assert.equal((await t('POST', 'pay/redeem', {enrollment_id: te, code: b})).s, 400, 'a voided code is refused');
});

test('quizzes and graded assignments gate each course', async () => {
  const s = await reg('Gated Student', 'gated@example.org'); const enr = (await apply(s, P1.id)).j.enrollment_id;
  const p = (await s('POST', 'pay/start', {enrollment_id: enr})).j; await s('POST', 'pay/dev-confirm', {ref: p.ref});
  const mods = (await progress(s, enr)).modules, [m1, m2, m3] = mods;
  run("UPDATE modules SET quiz=?,exam_src='manual' WHERE id=?", JSON.stringify([{q: 'Two plus two?', answer: '4'}]), m1.id); run('UPDATE modules SET needs_work=1 WHERE id=?', m2.id);
  assert.equal((await s('POST', 'learn/progress', {module_id: m1.id})).s, 400, 'quiz first');
  const bad = (await s('POST', 'learn/quiz', {module_id: m1.id, answers: ['5']})).j; assert.equal(bad.passed, false);
  assert.equal((await s('POST', 'learn/progress', {module_id: m1.id})).s, 400, 'still blocked after a failed attempt');
  assert.equal((await s('POST', 'learn/quiz', {module_id: m1.id, answers: ['4']})).j.passed, true);
  assert.equal((await s('POST', 'learn/progress', {module_id: m1.id})).s, 200);
  assert.equal((await s('POST', 'learn/progress', {module_id: m2.id})).s, 400, 'assignment first');
  assert.equal((await s('POST', 'learn/submit', {module_id: m2.id, body: 'My answer'})).s, 200);
  const sub = (await adminC('GET', 'staff/submissions')).j.find(x => x.name === 'Gated Student'); assert.ok(sub);
  assert.equal((await adminC('POST', 'staff/grade', {id: sub.id, score: 30})).s, 200);
  assert.equal((await s('POST', 'learn/progress', {module_id: m2.id})).s, 400, 'a failing grade does not unlock it');
  assert.equal((await s('POST', 'learn/submit', {module_id: m2.id, body: 'Second try'})).s, 200);
  const sub2 = (await adminC('GET', 'staff/submissions')).j.find(x => x.name === 'Gated Student' && x.score == null); assert.ok(sub2, 'the second try appears for grading');
  assert.equal((await adminC('POST', 'staff/grade', {id: sub2.id, score: 38})).s, 200);
  assert.equal((await s('POST', 'learn/progress', {module_id: m2.id})).s, 200);
  let last; for (const m of mods.slice(2)) last = await s('POST', 'learn/progress', {module_id: m.id}); assert.equal(last.j.graduated, true, 'the final course graduates the student');
  assert.equal((await adminC('POST', 'staff/grade', {id: sub2.id, score: 41})).s, 400, 'scores above 100 are refused');
});

test('a denied certificate with repeat lets the student come back at the repeat fee', async () => {
  const s = await reg('Repeater', 'repeater@example.org'); const enr = (await apply(s, P1.id)).j.enrollment_id;
  const p = (await s('POST', 'pay/start', {enrollment_id: enr})).j; await s('POST', 'pay/dev-confirm', {ref: p.ref});
  assert.equal((await adminC('POST', `admin/enrollments/${enr}/deny-cert`, {reason: 'Missed too many classes', repeat: true})).s, 200);
  assert.equal((await progress(s, enr)).status, 'repeat');
  const again = await apply(s, P1.id); assert.equal(again.s, 200, JSON.stringify(again.j)); assert.equal(again.j.amount, Math.ceil(P1.fee * 0.75), 'repeat fee is 75%');
  const info = (await s('GET', 'pay/info/' + again.j.enrollment_id)).j; assert.equal(info.attempt, 2);
});

test('a revoked place can be restored without making a paying student pay again', async () => {
  const s = await reg('Restored Student', 'restored@example.org'); const enr = (await apply(s, P1.id)).j.enrollment_id;
  const p = (await s('POST', 'pay/start', {enrollment_id: enr, amount: (await s('GET', 'pay/info/' + enr)).j.min_pay})).j; await s('POST', 'pay/dev-confirm', {ref: p.ref});
  assert.equal((await adminC('POST', `admin/enrollments/${enr}/revoke`, {reason: 'Testing'})).s, 200);
  assert.equal((await s('GET', 'learn/courses')).j.find(x => x.id === enr).status, 'revoked');
  assert.equal((await adminC('POST', `admin/enrollments/${enr}/restore`, {})).s, 200);
  assert.equal((await progress(s, enr)).status, 'active', 'they already paid the starting amount, so the classes reopen');
});

test('scholarship code covers a place in full', async () => {
  const s = await reg('Scholar', 'scholar@example.org'); const enr = (await apply(s, P1.id)).j.enrollment_id;
  assert.equal((await s('POST', 'scholarship', {program_id: P1.id, reason: 'My church cannot afford it and I serve every week.'})).s, 200);
  const req = (await adminC('GET', 'admin/scholarships')).j.find(x => /Scholar/.test(x.name || '') || x.email === 'scholar@example.org'); assert.ok(req, 'request visible to admin');
  assert.equal((await adminC('POST', `admin/scholarships/${req.id}/decide`, {status: 'approved', percent: 100})).s, 200);
  const mine = (await s('GET', 'scholarship/mine')).j[0]; assert.equal(mine.status, 'approved');
  const code = get("SELECT code FROM vouchers WHERE email='scholar@example.org' AND status='unused'"); assert.ok(code, 'a code is issued to the student');
  const r = await s('POST', 'pay/redeem', {enrollment_id: enr, code: code.code}); assert.equal(r.j.active, true, JSON.stringify(r.j));
  assert.equal((await progress(s, enr)).status, 'active');
});

test('shutdown', () => srv.close());
