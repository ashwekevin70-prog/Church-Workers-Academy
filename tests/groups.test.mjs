// v3.30: the free programme is by application, and a Pastor can sign up a list of workers at once.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {get, all, run} = await import('../lib/db.js');
const {adminPath, setSetting} = await import('../lib/core.js');
const R = await import('../lib/runs.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
setSetting('require_rules', '0'); setSetting('require_video', '0'); setSetting('require_pastor', '0');
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.9.' + (ipn >> 8) + '.' + (ipn++ & 255);
  return async (method, p, body) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    const ct = r.headers.get('content-type') || ''; return {s: r.status, j: ct.includes('json') ? await r.json() : await r.text()};
  };
}
const reg = async (name, email, verified = true) => { const c = client(); const r = await c('POST', 'register', {name, email, password: 'password123', consent: true}); assert.equal(r.s, 200, JSON.stringify(r.j)); run('UPDATE users SET email_verified=? WHERE email=?', verified ? 1 : 0, email); return c; };
const admin = client(); { const r = await admin('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'}); assert.equal(r.s, 200, JSON.stringify(r.j)); }
const FREE = get('SELECT * FROM programs WHERE fee=0 AND active=1 ORDER BY pos,id LIMIT 1');
const PAID = get('SELECT * FROM programs WHERE fee>0 AND active=1 AND prereq_id IS NULL AND auto_admit=1 ORDER BY id LIMIT 1');
let n = 0;
const form = (o = {}) => ({name: 'Free Applicant ' + (++n), email: `fa${n}@t.org`, phone: '+234 800 000 0000', country: 'Nigeria', role_text: 'Usher', testimony: 'To serve my church better', church: 'Grace Chapel', pastor_name: 'Pastor Ade', program_id: FREE.id, consent: true, confirm: true, ...o});
const mails = email => all('SELECT subject,html FROM mail_outbox WHERE to_email=? ORDER BY id', email);
const keyIn = (html, kind) => { const m = new RegExp('#' + kind + '/([A-Za-z0-9_-]+)').exec(html); return m && m[1]; };
const plus = d => { const x = new Date(R.todayISO() + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + d); return x.toISOString().slice(0, 10); };

test('the free course is by application: admitted at once when approval is automatic, and the days start at the password', async () => {
  setSetting('admissions_auto', '1');
  const f = form(), r = await client()('POST', 'admissions/apply', f);
  assert.equal(r.s, 200, JSON.stringify(r.j)); assert.equal(r.j.status, 'approved'); assert.equal(r.j.free, true); assert.equal(r.j.has_login, false);
  const u = get('SELECT * FROM users WHERE email=?', f.email); assert.equal(u.pass, null, 'no password until they choose one');
  const e = get('SELECT * FROM enrollments WHERE user_id=? AND program_id=?', u.id, FREE.id); assert.equal(e.status, 'active'); assert.equal(e.amount_due, 0);
  const login = mails(f.email).find(m => m.subject === 'Your login details for Church Workers Academy'); assert.ok(login, 'login details sent');
  assert.match(login.html, /study days start on the day you choose your password/);
  // the admission waited a few days in the inbox: the 7 days start when the password is chosen
  run('UPDATE enrollments SET activated=? WHERE id=?', plus(-4) + ' 09:00:00', e.id);
  const tok = /#welcome\/([^"'<\s]+)/.exec(login.html)[1];
  assert.equal((await client()('POST', 'reset', {token: decodeURIComponent(tok), password: 'password123'})).s, 200);
  assert.equal(get('SELECT activated FROM enrollments WHERE id=?', e.id).activated.slice(0, 10), new Date().toISOString().slice(0, 10));
});

test('a free course started just after the day opens, at 5 a.m. in Lagos, keeps all of its 7 days', async () => {
  const {windowEnd, canOpen, handoutsOfProgram} = await import('../lib/checks.js'), {windowOf} = await import('../routes/growth.js');
  assert.equal(R.dayOf('2027-02-10T04:30:00.000Z'), '2027-02-10'); assert.equal(R.dayOf('2027-02-10 04:30:00'), '2027-02-10');
  assert.equal(R.dayOf('2027-02-10T03:59:00.000Z'), '2027-02-09', 'before 5 a.m. in Lagos it is still the day before'); assert.equal(R.dayOf('2027-02-09'), '2027-02-09'); assert.equal(R.dayOf(''), ''); assert.equal(R.dayOf('2026-12-28T23:30:00.000Z'), '2026-12-29', 'a time from before the 5 a.m. rule keeps its old day'); assert.equal(R.dayOf('soon'), '');
  const f = form(); await client()('POST', 'admissions/apply', f);
  const id = get('SELECT e.id FROM enrollments e JOIN users u ON u.id=e.user_id WHERE u.email=?', f.email).id, list = handoutsOfProgram(FREE.id);
  for (const at of ['2027-02-10T04:30:00.000Z', '2027-02-10T20:00:00.000Z']) { // 05:30 and 21:00 on 10 February in Lagos: the same first day
    run('UPDATE enrollments SET activated=? WHERE id=?', at, id); const e = get('SELECT * FROM enrollments WHERE id=?', id);
    assert.equal(windowEnd(e), '2027-02-16', at); assert.deepEqual([windowOf(e).start, windowOf(e).end], ['2027-02-10', '2027-02-16'], at);
    run('DELETE FROM handout_state WHERE enrollment_id=?', id);
    assert.equal(canOpen(e, list[0], list, '2027-02-16').ok, true, 'the seventh day is open'); assert.equal(canOpen(e, list[0], list, '2027-02-17').wait, 'closed');
  }
});

test('the free course follows the admin approval settings: it waits for review when they say so', async () => {
  setSetting('admissions_auto', '0');
  const f = form(), r = await client()('POST', 'admissions/apply', f);
  assert.equal(r.j.status, 'submitted'); const u = get('SELECT id FROM users WHERE email=?', f.email);
  assert.equal(get('SELECT COUNT(*) AS n FROM enrollments WHERE user_id=?', u.id).n, 0, 'no place yet');
  const a = get("SELECT id FROM applications WHERE user_id=? AND status='submitted'", u.id);
  assert.equal((await admin('POST', `staff/applications/${a.id}/decide`, {status: 'approved'})).s, 200);
  assert.equal(get('SELECT status FROM enrollments WHERE user_id=?', u.id).status, 'active');
  assert.ok(mails(f.email).some(m => m.subject === 'Your login details for Church Workers Academy'));
  // a signed-in student applies with one click and waits the same way
  const s = await reg('Portal Student', 'portalfree@t.org'), st = await s('POST', 'free/start', {});
  assert.equal(st.s, 200); assert.equal(st.j.status, 'submitted'); assert.equal(st.j.enrollment_id, undefined);
  assert.equal((await s('POST', 'free/start', {})).j.existing, true, 'applying twice does not make a second application');
  // the programme's own box wins too: auto approval on, but this programme needs staff approval
  setSetting('admissions_auto', '1'); run('UPDATE programs SET auto_admit=0 WHERE id=?', FREE.id);
  assert.equal((await client()('POST', 'admissions/apply', form())).j.status, 'submitted');
  run('UPDATE programs SET auto_admit=1 WHERE id=?', FREE.id);
  const s2 = await reg('Portal Two', 'portalfree2@t.org'), st2 = await s2('POST', 'free/start', {});
  assert.ok(st2.j.enrollment_id, 'admitted at once when both settings allow it'); assert.ok(mails('portalfree2@t.org').some(m => m.subject === 'Welcome to ' + FREE.title));
});

test('a Pastor signs up several workers; each applies from a private link and chooses what the Pastor sees', async () => {
  setSetting('admissions_auto', '1');
  const unv = await reg('New Pastor', 'unverified-pastor@t.org', false);
  assert.equal((await unv('POST', 'group/start', {program_id: FREE.id, church: 'Gracedale', workers: 'Ada Obi, ada@t.org'})).s, 403, 'the email must be confirmed first');
  const p = await reg('Pastor Kevin', 'pastor@t.org');
  assert.equal((await p('POST', 'group/start', {program_id: FREE.id, church: 'Gracedale', workers: 'Ada Obi, ada@t.org\njust a name'})).s, 400, 'a line without an email is caught');
  const g = await p('POST', 'group/start', {program_id: FREE.id, church: 'Gracedale', workers: 'Ada Obi, ada@t.org\nJohn Bello <john@t.org>\nmary@t.org Mary Eze\nAda Obi, ADA@t.org'});
  assert.equal(g.s, 200, JSON.stringify(g.j)); assert.equal(g.j.invited, 3, 'the repeated email is counted once'); assert.equal(g.j.paid, false);
  const inv = mails('ada@t.org').find(m => /has put you forward/.test(m.subject)); assert.ok(inv); const key = keyIn(inv.html, 'join'); assert.ok(key);
  // the same list again: nobody is invited twice
  assert.equal((await p('POST', 'group/start', {program_id: FREE.id, church: 'Gracedale', workers: 'Ada Obi, ada@t.org'})).s, 409);
  // the worker opens the link (no account needed) and applies; the email comes from the invitation
  const anon = client(), info = await anon('GET', 'join/' + key);
  assert.equal(info.j.name, 'Ada Obi'); assert.equal(info.j.pastor, 'Pastor Kevin'); assert.equal(info.j.church, 'Gracedale');
  assert.equal((await anon('GET', 'join/nope')).s, 404);
  const ap = await anon('POST', 'join/' + key, {name: 'Ada Obi', email: 'someone-else@t.org', phone: '0800', country: 'Nigeria', role_text: 'Usher', testimony: 'To serve my church better', share: 'yes', consent: true, confirm: true});
  assert.equal(ap.s, 200, JSON.stringify(ap.j)); assert.equal(ap.j.status, 'approved');
  assert.ok(get("SELECT 1 AS ok FROM users WHERE email='ada@t.org' AND email_verified=1"), 'the invitation link proved the email'); assert.equal(get("SELECT COUNT(*) AS n FROM users WHERE email='someone-else@t.org'").n, 0);
  assert.equal((await anon('POST', 'join/' + key, {})).s, 409, 'one application per invitation');
  // John says no to sharing
  const jk = keyIn(mails('john@t.org').find(m => /has put you forward/.test(m.subject)).html, 'join');
  assert.equal((await client()('POST', 'join/' + jk, {name: 'John Bello', phone: '0800', country: 'Nigeria', role_text: 'Choir', testimony: 'To serve my church better', share: 'no', consent: true, confirm: true})).j.status, 'approved');
  const mine = (await p('GET', 'group/mine')).j; assert.equal(mine.length, 1);
  const by = Object.fromEntries(mine[0].members.map(m => [m.email, m]));
  assert.equal(by['ada@t.org'].stage, 'studying'); assert.equal(by['ada@t.org'].shared, true); assert.equal(typeof by['ada@t.org'].total, 'number');
  assert.equal(by['john@t.org'].stage, 'studying'); assert.equal(by['john@t.org'].shared, false); assert.equal(by['john@t.org'].done, undefined, 'no progress for a worker who did not agree');
  assert.equal(by['mary@t.org'].stage, 'invited');
  // send again only while invited, and only by the Pastor who sent it
  assert.equal((await p('POST', 'group/remind/' + by['mary@t.org'].id, {})).s, 200);
  assert.equal((await p('POST', 'group/remind/' + by['ada@t.org'].id, {})).s, 409);
  const other = await reg('Other Pastor', 'other-pastor@t.org');
  assert.equal((await other('POST', 'group/remind/' + by['mary@t.org'].id, {})).s, 404);
  assert.deepEqual((await other('GET', 'group/mine')).j, [], 'a Pastor sees only their own workers');
});

test('for a paid programme, places the Pastor paid for are used as soon as the worker is admitted', async () => {
  setSetting('admissions_auto', '1');
  const p = await reg('Pastor Paid', 'pastor-paid@t.org');
  const g = await p('POST', 'group/start', {program_id: PAID.id, church: 'Gracedale', workers: 'Tolu Ade, tolu@t.org'}); assert.equal(g.j.paid, true);
  assert.equal(g.s, 200, JSON.stringify(g.j));
  const sp = await p('POST', 'sponsor/start', {program_id: PAID.id, seats: 1, emails: g.j.emails.join(' ')}); assert.ok(sp.j.dev, JSON.stringify(sp.j));
  const dc = await p('POST', 'pay/dev-confirm', {ref: sp.j.ref}); assert.equal(dc.j.status, 'paid', JSON.stringify(dc.j));
  const key = keyIn(mails('tolu@t.org').find(m => /has put you forward/.test(m.subject)).html, 'join');
  const run1 = (await client()('GET', 'runs')).j.runs.find(r => r.open) || (await client()('GET', 'runs')).j.runs[0];
  const ap = await client()('POST', 'join/' + key, {name: 'Tolu Ade', phone: '0800', country: 'Nigeria', role_text: 'Usher', testimony: 'To serve my church better', share: 'yes', consent: true, confirm: true, run: run1 && run1.start});
  assert.equal(ap.s, 200, JSON.stringify(ap.j) + JSON.stringify(run1)); assert.equal(ap.j.status, 'approved'); assert.equal(ap.j.paid, true, 'the paid place covers the tuition');
  const u = get("SELECT id FROM users WHERE email='tolu@t.org'"), e = get('SELECT * FROM enrollments WHERE user_id=?', u.id);
  assert.equal(e.status, 'active'); assert.equal(get('SELECT status,share FROM vouchers WHERE enrollment_id=?', e.id).share, 1);
  const m = (await p('GET', 'group/mine')).j[0].members[0]; assert.equal(m.stage, 'studying');
});

const worker = (o = {}) => ({name: 'Worker One', email: 'w1@t.org', phone: '0800', country: 'Ghana', role_text: 'Usher', share: 'yes', consent: true, ...o});
test('a Church link: the Pastor makes one link and each worker registers from it', async () => {
  setSetting('admissions_auto', '1');
  const p = await reg('Pastor Link', 'pastor-link@t.org', false); // no email has to be confirmed before the link is ready
  assert.equal((await client()('POST', 'group/link', {program_id: FREE.id, church: 'Hope Church'})).s, 401);
  assert.equal((await p('POST', 'group/link', {program_id: FREE.id, church: ''})).s, 400);
  const l = await p('POST', 'group/link', {program_id: FREE.id, church: 'Hope Church'}); assert.equal(l.s, 200, JSON.stringify(l.j)); assert.match(l.j.url, /#church\/[a-f0-9]{16}$/);
  assert.equal((await p('POST', 'group/link', {program_id: FREE.id, church: 'Hope Church'})).j.key, l.j.key, 'the same link comes back');
  const info = await client()('GET', 'church-link/' + l.j.key); assert.equal(info.j.church, 'Hope Church'); assert.equal(info.j.pastor, 'Pastor Link'); assert.equal(info.j.open, true); assert.equal(info.j.email, undefined);
  assert.match((await client()('GET', `church-link/${l.j.key}/qr`)).j, /^<svg/);
  assert.equal((await client()('GET', 'church-link/nope')).s, 404);
  // the worker: six answers, no essay, and the Church and Pastor are filled in by the link
  const w = await client()('POST', 'church-link/' + l.j.key, worker({church: 'Another Church', pastor_name: 'Someone'})); assert.equal(w.s, 200, JSON.stringify(w.j)); assert.equal(w.j.status, 'approved');
  const u = get("SELECT * FROM users WHERE email='w1@t.org'"); assert.equal(u.church, 'Hope Church'); assert.equal(u.email_verified, 0, 'an open link does not prove the email');
  assert.equal((await client()('POST', 'church-link/' + l.j.key, worker())).s, 409, 'nobody registers twice');
  assert.equal((await client()('POST', 'church-link/' + l.j.key, worker({email: 'w2@t.org', consent: false}))).s, 400);
  assert.equal((await client()('POST', 'church-link/' + l.j.key, worker({name: 'Worker Two', email: 'w2@t.org', share: 'no'}))).s, 200);
  // someone with an account has to sign in first; signed in, they register with their own email whatever they type
  const s = await reg('Has Account', 'has-account@t.org');
  assert.equal((await client()('POST', 'church-link/' + l.j.key, worker({email: 'has-account@t.org'}))).s, 409);
  assert.equal((await s('POST', 'church-link/' + l.j.key, worker({name: 'Has Account', email: 'w9@t.org'}))).s, 200); assert.equal(get("SELECT 1 AS ok FROM users WHERE email='w9@t.org'"), undefined);
  const g = (await p('GET', 'group/mine')).j[0]; assert.equal(g.members.length, 3); assert.equal(g.members[0].stage, 'studying'); assert.equal(g.members[0].shared, true); assert.equal(g.members[1].done, undefined);
  // another Pastor can neither see nor change it
  const o = await reg('Not Theirs', 'not-theirs@t.org');
  assert.equal((await o('POST', 'group/link/' + g.id, {on: false})).s, 404); assert.equal((await o('POST', 'group/remove/' + g.members[0].id, {})).s, 404);
  assert.equal((await p('POST', 'group/remove/' + g.members[1].id, {})).s, 200); assert.equal((await p('GET', 'group/mine')).j[0].members.length, 2);
  assert.ok(get("SELECT 1 AS ok FROM enrollments e JOIN users u ON u.id=e.user_id WHERE u.email='w2@t.org'"), 'their own place is not touched');
  // stopped, on again, and a new address
  await p('POST', 'group/link/' + g.id, {on: false}); assert.equal((await client()('GET', 'church-link/' + l.j.key)).s, 404); assert.equal((await client()('POST', 'church-link/' + l.j.key, worker({email: 'w3@t.org'}))).s, 404);
  await p('POST', 'group/link/' + g.id, {on: true}); assert.equal((await client()('GET', 'church-link/' + l.j.key)).s, 200);
  await p('POST', 'group/link/' + g.id, {renew: true}); assert.equal((await client()('GET', 'church-link/' + l.j.key)).s, 404);
});
test('a worker put forward by name who uses the Church link keeps one line on the list', async () => {
  const p = await reg('Pastor Both', 'pastor-both@t.org');
  await p('POST', 'group/start', {program_id: FREE.id, church: 'Both Church', workers: 'Bola Ade, bola@t.org'});
  const l = await p('POST', 'group/link', {program_id: FREE.id, church: 'Both Church'});
  assert.equal((await client()('POST', 'church-link/' + l.j.key, worker({name: 'Bola Ade', email: 'bola@t.org'}))).s, 200);
  const all1 = (await p('GET', 'group/mine')).j.flatMap(g => g.members); assert.equal(all1.length, 1); assert.equal(all1[0].stage, 'studying');
});
test('a Pastor pays for workers who are already admitted: their places are confirmed at once', async () => {
  setSetting('admissions_auto', '1');
  const p = await reg('Pastor Pays', 'pastor-pays@t.org'), l = await p('POST', 'group/link', {program_id: PAID.id, church: 'Pay Church'});
  const runs = (await client()('GET', 'runs')).j.runs, start = (runs.find(r => r.open) || runs[0]).start;
  for (const e of ['pp1@t.org', 'pp2@t.org']) { const r = await client()('POST', 'church-link/' + l.j.key, worker({email: e, run: start})); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.equal(r.j.paid, false); }
  const g = (await p('GET', 'group/mine')).j[0]; assert.deepEqual(g.members.map(m => m.stage), ['to pay', 'to pay']);
  const sp = await p('POST', 'sponsor/start', {program_id: PAID.id, seats: 2, emails: 'pp1@t.org not-yet@t.org'});
  assert.equal((await p('POST', 'pay/dev-confirm', {ref: sp.j.ref})).j.status, 'paid');
  const m = (await p('GET', 'group/mine')).j[0].members; assert.deepEqual(m.map(x => x.stage), ['studying', 'to pay'], 'only the worker who was paid for');
  const subj = mails('pp1@t.org').map(x => x.subject); assert.equal(subj.filter(x => x === 'Your login details for Church Workers Academy').length, 1); assert.ok(!subj.includes('A place has been paid for you'));
  assert.ok(mails('not-yet@t.org').some(x => x.subject === 'A place has been paid for you'), 'a worker who has not applied still gets the code');
  assert.equal(get("SELECT COUNT(*) AS n FROM vouchers WHERE payment_ref=? AND status='used'", sp.j.ref).n, 1);
});

test.after(() => srv.close());
