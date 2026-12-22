// v3.6: apply without an account, receive the prospectus, approval (manual or automatic), pay from a private link,
// then receive the login details. The free course stays instant.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-adm-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {get, all, run} = await import('../lib/db.js');
const {adminPath, setSetting} = await import('../lib/core.js');
const {settle} = await import('../lib/domain.js');
const R = await import('../lib/runs.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.7.' + (ipn >> 8) + '.' + (ipn++ & 255);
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
const RUN = plus(-2), PROG = get("SELECT id FROM programs WHERE fee>0 AND active=1 AND prereq_id IS NULL AND auto_admit=1 ORDER BY id LIMIT 1").id;
let n = 0;
const form = (o = {}) => ({name: 'Applicant ' + (++n), email: `app${n}@t.org`, phone: '+44 7700 900000', country: 'United Kingdom', role_text: 'Usher', testimony: 'To serve my church better', church: 'Grace Chapel', pastor_name: 'Pastor Ade', program_id: PROG, run: RUN, consent: true, confirm: true, ...o});
const mails = email => all('SELECT subject,html FROM mail_outbox WHERE to_email=? ORDER BY id', email);
const linkIn = (html, kind) => { const m = new RegExp('#' + kind + '/([a-f0-9]+)').exec(html); return m && m[1]; };

test('an applicant applies without an account, receives the prospectus, and has no portal until approved and paid', async () => {
  setSetting('admissions_auto', '0');
  const f = form(), visitor = client();
  const r = await visitor('POST', 'admissions/apply', f); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.equal(r.j.status, 'submitted');
  const m = mails(f.email); assert.equal(m[0].subject, 'We received your application'); assert.match(m[0].html, /#prospectus/);
  const adm = get("SELECT email FROM users WHERE role='admin' AND active=1 LIMIT 1").email, alert = mails(adm).find(x => x.subject === 'New application: ' + f.name);
  assert.ok(alert, 'every admin is told about a new application'); assert.match(alert.html, /#applications/); assert.match(alert.html, /waiting for you/);
  const u = get('SELECT * FROM users WHERE email=?', f.email); assert.equal(u.pass, null, 'no password until the place is paid');
  assert.equal((await visitor('POST', 'login', {email: f.email, password: 'anything123'})).s, 401, 'no way into the portal');
  await visitor('POST', 'forgot', {email: f.email});
  assert.ok(!mails(f.email).some(x => x.subject === 'Reset your password'), 'a password reset cannot open the portal early');
  assert.equal((await visitor('POST', 'admissions/apply', f)).s, 409, 'the same application twice is refused');

  // the admissions team approves it: the applicant gets a private payment link
  const app = (await admin('GET', 'staff/applications')).j.find(a => a.email === f.email); assert.ok(app);
  assert.equal((await admin('POST', `staff/applications/${app.id}/decide`, {status: 'approved'})).s, 200);
  const approved = mails(f.email).find(x => x.subject === 'You are admitted. Pay to confirm your place'); assert.ok(approved);
  const key = linkIn(approved.html, 'offer'); assert.ok(key, 'the email carries the payment link');
  const o = await client()('GET', 'offer/' + key); assert.equal(o.s, 200); assert.ok(o.j.due > 0); assert.equal(o.j.status, 'pending_payment');
  assert.equal((await client()('GET', 'offer/' + 'a'.repeat(36))).s, 404, 'a made-up link opens nothing');

  // paying sends the login details: the email address and a one-time link to choose a password
  const pay = await client()('POST', `offer/${key}/pay`); assert.equal(pay.s, 200, JSON.stringify(pay.j));
  settle(pay.j.ref);
  const enr = get('SELECT * FROM enrollments WHERE user_id=?', u.id); assert.equal(enr.status, 'active');
  const login = mails(f.email).find(x => x.subject === 'Your login details for Church Workers Academy'); assert.ok(login, 'login details are emailed after payment');
  const lcProg = get('SELECT p.lc FROM programs p JOIN enrollments e ON e.program_id=p.id JOIN users u ON u.id=e.user_id WHERE u.email=? ORDER BY e.id DESC LIMIT 1', f.email);
  if (lcProg && lcProg.lc) { assert.match(login.html, /How you will study: learning checks/); assert.match(login.html, /Monday to Saturday/); assert.match(login.html, /at least 80 words/); }
  else assert.doesNotMatch(login.html, /learning checks/, 'no learning checks section when the programme does not use them');
  assert.ok(login.html.includes(f.email)); assert.ok(!/password:\s*\w{6,}/i.test(login.html.replace('choose it', '')), 'no password is written in the email');
  const t = linkIn(login.html, 'welcome'); assert.ok(t);
  const s = client();
  assert.equal((await s('POST', 'reset', {token: t, password: 'MyNewPass2026'})).s, 200);
  assert.equal((await s('POST', 'login', {email: f.email, password: 'MyNewPass2026'})).s, 200, 'now the student can sign in');
  assert.equal((await client()('POST', `offer/${key}/pay`)).s, 409, 'a paid place cannot be paid twice');
});

test('automatic approval: an applicant who meets the requirements is approved at once and gets the payment link', async () => {
  setSetting('admissions_auto', '1');
  const f = form(), r = await client()('POST', 'admissions/apply', f); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.equal(r.j.status, 'approved');
  const subjects = mails(f.email).map(x => x.subject);
  assert.deepEqual(subjects.slice(0, 2), ['We received your application', 'You are admitted. Pay to confirm your place']);
  setSetting('admissions_auto', '0');
});

test('signed-in students wait for approval too, unless the admin turned on automatic approval', async () => {
  setSetting('admissions_auto', '0');
  const s = client(); await s('POST', 'register', {name: 'Free Learner', email: 'free1@t.org', password: 'password123', consent: true});
  const a = await s('POST', 'applications', {program_id: PROG, role_text: 'Usher', testimony: 'To serve my church better', church: 'Gracedale', phone: '0800', pastor_name: 'Pastor K', confirm: true, run: RUN});
  assert.equal(a.s, 200); assert.equal(a.j.status, 'submitted');
});

test('an existing account cannot be taken over through the public form, and the free course is by application too', async () => {
  const r = await client()('POST', 'admissions/apply', form({email: 'free1@t.org'})); assert.equal(r.s, 409);
  const free = get('SELECT id FROM programs WHERE fee=0 AND active=1 LIMIT 1');
  if (free) { const fa = await client()('POST', 'admissions/apply', form({program_id: free.id, run: ''})); assert.equal(fa.s, 200, JSON.stringify(fa.j)); assert.equal(fa.j.status, 'submitted', 'approval is off here, so the free course waits for the admissions team too'); assert.equal(fa.j.free, true); }
  assert.equal((await client()('POST', 'admissions/apply', form({consent: false}))).s, 400);
});

test('only the admin changes the approval setting', async () => {
  const s = client(); await s('POST', 'register', {name: 'Nosy', email: 'nosy-adm@t.org', password: 'password123', consent: true});
  assert.equal((await s('PUT', 'admin/settings', {admissions_auto: '1'})).s >= 400, true);
  const got = (await admin('GET', 'admin/settings')).j; assert.equal(got.admissions_auto, '0');
});

// v3.20 and v3.21: programme pages say who a programme is for, what students learn, how they are assessed and what they
// receive; applicants follow their application from a private link; the home page shows real figures.
test('applicants follow their application from a private tracking link', async () => {
  const f = form(), visitor = client();
  const r = await visitor('POST', 'admissions/apply', f); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.ok(r.j.track, 'the confirmation screen gets the link');
  const recv = mails(f.email).find(x => x.subject === 'We received your application'); assert.ok(recv);
  const key = linkIn(recv.html, 'track'); assert.equal(key, r.j.track, 'the email carries the same link');
  const anyone = client();
  let t = await anyone('GET', 'track/' + key); assert.equal(t.s, 200); assert.equal(t.j.stage, 'review'); assert.equal(t.j.programme, get('SELECT title FROM programs WHERE id=?', PROG).title);
  assert.equal(t.j.email, undefined, 'the page shows no email address');
  assert.equal((await anyone('GET', 'track/' + 'b'.repeat(36))).s, 404, 'a made-up link opens nothing');
  assert.equal((await anyone('POST', `track/${key}/pay-link`)).s, 409, 'nothing to pay before admission');

  const app = (await admin('GET', 'staff/applications')).j.find(a => a.email === f.email);
  assert.equal((await admin('POST', `staff/applications/${app.id}/decide`, {status: 'approved'})).s, 200);
  t = await anyone('GET', 'track/' + key); assert.equal(t.j.stage, 'pay'); assert.ok(t.j.due > 0);

  // a lost payment link: a fresh one is emailed and the old one stops working
  const first = linkIn(mails(f.email).find(x => x.subject === 'You are admitted. Pay to confirm your place').html, 'offer');
  assert.equal((await anyone('POST', `track/${key}/pay-link`)).s, 200);
  const again = linkIn(mails(f.email).find(x => x.subject === 'Your payment link').html, 'offer'); assert.ok(again && again !== first);
  assert.equal((await anyone('GET', 'offer/' + first)).s, 404); assert.equal((await anyone('GET', 'offer/' + again)).s, 200);
  const pay = await anyone('POST', `offer/${again}/pay`); settle(pay.j.ref);
  t = await anyone('GET', 'track/' + key); assert.equal(t.j.stage, 'enrolled');

  // a lost tracking link: the answer never says whether an email applied; only a real applicant gets mail
  const before = mails(f.email).length;
  assert.equal((await client()('POST', 'track-find', {email: f.email})).s, 200);
  const found = mails(f.email).slice(before).find(x => x.subject === 'Follow your application'); assert.ok(found);
  const fresh = linkIn(found.html, 'track'); assert.equal((await anyone('GET', 'track/' + fresh)).j.stage, 'enrolled');
  assert.equal((await anyone('GET', 'track/' + key)).s, 404, 'the old tracking link is replaced');
  const nobody = await client()('POST', 'track-find', {email: 'never-applied@t.org'}); assert.equal(nobody.s, 200); assert.equal(mails('never-applied@t.org').length, 0);
});

test('a declined applicant sees the decision and the school note', async () => {
  const f = form(); const r = await client()('POST', 'admissions/apply', f);
  const app = (await admin('GET', 'staff/applications')).j.find(a => a.email === f.email);
  assert.equal((await admin('POST', `staff/applications/${app.id}/decide`, {status: 'rejected', note: 'Please complete the free course first.'})).s, 200);
  const t = await client()('GET', 'track/' + r.j.track); assert.equal(t.j.stage, 'rejected'); assert.equal(t.j.note, 'Please complete the free course first.');
});

test('programme pages show who it is for, what students learn, assessment and award', async () => {
  let p = (await client()('GET', 'programs/' + PROG)).j;
  assert.equal(p.facts.audience, ''); assert.deepEqual(p.facts.outcomes, [], 'nothing is invented when the admin has not written it');
  assert.match(p.facts.assessment, new RegExp(p.pass_mark + '%')); assert.match(p.facts.award, /Verify page/); assert.ok(p.facts.entry);
  const full = (await admin('GET', 'staff/programs')).j.find(x => x.id === PROG);
  assert.equal((await admin('PUT', 'admin/programs/' + PROG, {...full, audience: 'Ushers and department heads', outcomes: '- Lead a department\nPlan a service rota\n\n', award: 'A diploma.'})).s, 200);
  p = (await client()('GET', 'programs/' + PROG)).j;
  assert.equal(p.facts.audience, 'Ushers and department heads'); assert.deepEqual(p.facts.outcomes, ['Lead a department', 'Plan a service rota']); assert.equal(p.facts.award, 'A diploma.');
  const html = await (await fetch(base + '/p/' + PROG)).text();
  assert.match(html, /What you will learn/); assert.match(html, /Plan a service rota/); assert.match(html, /At a glance/);
});

test('home page figures come from the records and only show once they mean something', async () => {
  const cfg = async () => (await client()('GET', 'config')).j.site.figures;
  assert.deepEqual(await cfg(), [], 'a young school shows no figures');
  for (let i = 0; i < 55; i++) {
    const u = Number(run("INSERT INTO users(name,email,role,country) VALUES(?,?,'student',?)", 'Fig ' + i, `fig${i}@t.org`, ['Nigeria', 'Ghana', 'Kenya', 'Uganda'][i % 4]).lastInsertRowid);
    run("INSERT INTO enrollments(user_id,program_id,status) VALUES(?,?,'active')", u, PROG);
  }
  const s = (await admin('GET', 'admin/site')).j; assert.ok(s.figure_counts.students >= 55); assert.equal(s.show_figures, true);
  const f = await cfg(); assert.ok(f.find(x => x.key === 'students' && x.n >= 55)); assert.ok(f.find(x => x.key === 'countries' && x.n >= 4));
  assert.equal(f.find(x => x.key === 'graduates'), undefined, 'too few graduates to show');
  setSetting('show_figures', '0'); assert.deepEqual(await cfg(), [], 'the admin can hide the row'); setSetting('show_figures', '1');
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
