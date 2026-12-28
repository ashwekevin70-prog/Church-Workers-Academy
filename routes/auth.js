import {pitch} from '../lib/words.js';
import fs from 'node:fs';
import {humanCheck} from './admissions.js';
import {get, all, run} from '../lib/db.js';
import {programFacts, bad, v, isEmail, esc, authUser, setting, hashPw, checkPw, needsRehash, sign, cookieFor, clearCookie, dropUser, makeToken, useToken, throttle, hit, safeEq, adminPath, totp, totpOk, totpStep, b32enc, Raw, intOr, BASE, now, audit, botCheck, mailOk} from '../lib/core.js';
import {mailEnabled, notify} from '../lib/mail.js';
import {vapidPublic} from '../lib/push.js';
import {paystackOn, devPay, payCurrency, ngnRate, isAlumni, boardWhere, isStudent, instalmentsOn, POLICY, publicRuns, canProg, newEnrollment} from '../lib/domain.js';
import {SECURE} from '../lib/core.js';
import {PREVIEW_MAIL} from '../lib/mail.js';
import crypto from 'node:crypto';
import {startSession, logEvent} from '../lib/activity.js';
import {siteInfo} from './site.js';
import {fill, POLICIES} from '../lib/content.js';
import {qrSvg} from '../lib/qr.js';
import {LC} from '../lib/checks.js';
import {b32enc as enc} from '../lib/core.js';

import {runsOn, upcomingRuns, runLabel, todayISO} from '../lib/runs.js';
const publicCache = new Map();
export const cached = (k, ms, fn) => { const c = publicCache.get(k); if (c && Date.now() - c.t < ms) return c.v; const val = fn(); publicCache.set(k, {v: val, t: Date.now()}); return val; };
export const bust = () => publicCache.clear();

const staffCookie = (tok, age) => `cwa_staff=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${SECURE ? '; Secure' : ''}`;
export function meOf(id) {
  const u = get('SELECT id,name,known_as,email,role,email_verified,phone,country,church,bio,email_optin,board_seen,totp_on,student_no,preview_of FROM users WHERE id=?', id);
  const alumni = isAlumni(id), student = isStudent(id);
  const staff = u.role !== 'student';
  const unread = staff ? 0 : get(`SELECT COUNT(*) AS n FROM announcements a WHERE a.id>? AND ${boardWhere}`, u.board_seen, +student, +alumni, id).n;
  return {...u, alumni, student, unread};
}
// a real hash of a random password, made once at start-up: checking against it takes as long as checking a real account
let DUMMY = 's1$32768$8$3$00$' + '0'.repeat(64); hashPw(crypto.randomBytes(16).toString('hex')).then(h => { DUMMY = h; }).catch(() => {});
const pwOk = pw => pw.length >= 8 && pw.length <= 200;
function login(c, id) { const u = get('SELECT id,token_ver,role FROM users WHERE id=?', id); c.headers['Set-Cookie'] = cookieFor(sign(u), u.role); }
function sendVerify(u) { const t = makeToken(u.id, 'verify', 48 * 3600e3); notify(u, 'Confirm your email', 'Please confirm your email address to finish setting up your account.', {text: 'Confirm my email', url: BASE + '/#verify-email/' + t}); }

export default function (r) {
  r('GET', 'config', null, () => ({
    whatsapp: setting('whatsapp', process.env.WHATSAPP || ''), email: setting('contact_email', process.env.CONTACT_EMAIL || ''),
    intake_open: setting('intake_open', '1') === '1', repeat_percent: Number(setting('repeat_percent', '75')),
    whatsapp_group: setting('whatsapp_group', ''), instalments: instalmentsOn(), pace_days: Number(setting('pace_days', '14')), runs_on: runsOn(), runs: publicRuns(), next_intake: {date: setting('next_intake_date', ''), label: setting('next_intake_label', '')}, turnstile: process.env.TURNSTILE_SITEKEY || '',
    grading: POLICY, paystack: paystackOn(), dev_pay: devPay(), pay_currency: payCurrency(), ngn_rate: ngnRate(), mail: mailEnabled(), vapid: vapidPublic(), site: siteInfo(), brand_ver: setting('brand_ver', '0'), has_logo: !!setting('brand_logo', ''), has_hero: !!setting('brand_hero', '')}));

  r('POST', 'register', null, async c => {
    throttle('reg:' + c.ip, Number(process.env.REG_PER_IP_HOUR) || 150, 3600e3); botCheck(c); // many phones can share one carrier address; Turnstile is the bot guard
    const name = v(c.b.name, 100), email = v(c.b.email, 200).toLowerCase(), pw = String(c.b.password || '');
    await humanCheck(c);
    if (name.length < 2) bad('Enter your full name');
    if (!isEmail(email)) bad('Enter a valid email address');
    if (pw.length < 8 || pw.length > 200) bad('Choose a password of 8 or more characters');
    if (!c.b.consent) bad('Please accept the Privacy Policy and Terms to continue');
    const had = get('SELECT id,removed_at FROM users WHERE email=?', email);
    if (had && had.removed_at) bad('This email belongs to a student whose account was closed. Please contact the school and we will reopen it with your earlier record.', 409);
    if (had) bad('That email is already registered. Try logging in.', 409);
    const verified = mailEnabled() ? 0 : 1, hash = await hashPw(pw); let id; // hashed first: a 'very busy' reply must not read as 'already registered'
    try { id = Number(run('INSERT INTO users(name,known_as,email,pass,email_verified,consent_at) VALUES(?,?,?,?,?,?)', name, v(c.b.known_as, 40), email, hash, verified, now()).lastInsertRowid); }
    catch { bad('That email is already registered. Try logging in.', 409); }
    if (!verified) sendVerify({id, name, email});
    login(c, id); logEvent({id}, 'register', '', {ip: c.ip}); startSession({id}, c.ip, String(c.req.headers['user-agent'] || '')); return meOf(id);
  });
  // Three separate sign-in doors. Each accepts only its own kind of account, and a wrong door
  // gives exactly the same answer as a wrong password, so nobody can tell which accounts exist.
  async function doLogin(c, roles, o) {
    const email = v(c.b.email, 200).toLowerCase(), admin = roles.includes('admin');
    throttle(`li:${roles[0]}:${c.ip}`, o.ipMax, 15 * 60e3); throttle('le:' + email, o.emailMax, 15 * 60e3);
    const row = get('SELECT * FROM users WHERE email=?', email), mine = row && row.active && roles.includes(row.role);
    if (mine && row.locked_until > Date.now()) bad('Too many attempts. Please wait a few minutes and try again.', 429);
    const fail = (why) => {
      if (mine) { const n = (row.fail_count || 0) + 1; run('UPDATE users SET fail_count=?,locked_until=? WHERE id=?', n, n >= 8 ? Date.now() + o.lockMin * 60e3 : 0, row.id); }
      if (admin) audit(0, 'admin-signin-failed', c.ip, why + ' ' + email);
      bad(why === 'code' ? 'That 2-step code did not work. Open your authenticator app and enter the newest code.' : 'That email and password do not match. Check both and try again, or choose Forgot password.', 401);
    };
    // a student the school has removed: only someone who knows the password is told, so nobody can probe which emails exist
    if (row && row.removed_at && roles.includes(row.role) && await checkPw(String(c.b.password || ''), row.pass)) bad('This account has been closed. Please contact the school and we will reopen it.', 403);
    // an unknown email still costs one full password check, so the response time does not reveal which emails have accounts
    if (!mine) { await checkPw(String(c.b.password || ''), DUMMY); fail('password'); }
    if (!(await checkPw(String(c.b.password || ''), row.pass))) fail('password');
    if (row.totp_on) { if (!c.b.code) return {need_code: true}; const step = totpStep(row.totp_secret, c.b.code, row.totp_last); if (!step) fail('code'); run('UPDATE users SET totp_last=? WHERE id=?', step, row.id); }
    run('UPDATE users SET fail_count=0,locked_until=0 WHERE id=?', row.id);
    if (needsRehash(row.pass)) { try { run('UPDATE users SET pass=? WHERE id=?', await hashPw(String(c.b.password || '')), row.id); } catch {} } // an older, lighter hash is upgraded now that the password is known
    login(c, row.id); startSession(row, c.ip, String(c.req.headers['user-agent'] || ''));
    if (admin) { audit(row.id, 'admin-signin', c.ip); notify(row, 'New admin sign-in', `Your admin account was just signed in.\n\nTime: ${new Date().toUTCString()}\nAddress: ${c.ip}\nBrowser: ${v(c.req.headers['user-agent'], 120)}\n\nIf this was not you, change your password and log out everywhere from your profile now.`); }
    return meOf(row.id);
  }
  r('POST', 'login', null, c => doLogin(c, ['student'], {ipMax: Number(process.env.LOGIN_PER_IP) || 200, emailMax: 8, lockMin: 15}));
  r('POST', 'lecturer-login', null, c => doLogin(c, ['lecturer', 'director'], {ipMax: 20, emailMax: 8, lockMin: 15}));
  r('POST', 'a/:s/login', null, async c => {
    if (!hit('adm:' + c.ip, 30, 3600e3) || !safeEq(c.p[0], adminPath())) bad('Not found', 404);
    return doLogin(c, ['admin'], {ipMax: 8, emailMax: 8, lockMin: 30});
  });
  r('POST', 'logout', null, c => { if (c.u) logEvent(c.u, 'logout', '', {ip: c.ip}); c.headers['Set-Cookie'] = [clearCookie(), staffCookie('', 0)]; return {ok: true}; });
  // See it as a student: a lecturer or admin moves into their own practice student account, enrolled free in the programme
  // chosen, with no intake dates, so they meet every page, lock and checkpoint as a student does. Their staff sign-in is
  // kept in a second cookie, and preview/back returns to it. No mail is ever sent to the practice account.
  r('POST', 'preview/start', ['lecturer', 'admin'], c => {
    const prog = get('SELECT * FROM programs WHERE id=?', Number(c.b.program_id)); if (!prog) bad('Choose a programme', 404);
    if (!canProg(c.u, prog.id)) bad('This programme is not open to your account.', 403);
    const email = `preview-${c.u.id}${PREVIEW_MAIL}`;
    if (!get('SELECT id FROM users WHERE email=?', email)) run("INSERT INTO users(name,email,role,email_verified,consent_at,preview_of) VALUES(?,?,'student',1,CURRENT_TIMESTAMP,?)", `${c.u.name} (student view)`, email, c.u.id);
    const s = get('SELECT id,token_ver,role FROM users WHERE email=? AND preview_of=?', email, c.u.id); if (!s) bad('The student view could not be opened.', 409);
    if (!get("SELECT 1 AS ok FROM enrollments WHERE user_id=? AND program_id=? AND status IN ('active','completed')", s.id, prog.id)) newEnrollment(s.id, prog, true, 'Student view for staff', null);
    const m = /(?:^|;\s*)cwa=([^;]+)/.exec(c.req.headers.cookie || '');
    c.headers['Set-Cookie'] = [cookieFor(sign(s), 'student'), staffCookie(m[1], 8 * 3600)];
    logEvent(c.u, 'student_view', prog.title, {ip: c.ip});
    return {ok: true};
  });
  r('POST', 'preview/back', null, c => {
    const m = /(?:^|;\s*)cwa_staff=([^;]+)/.exec(c.req.headers.cookie || ''), staff = m && authUser({headers: {cookie: 'cwa=' + m[1]}});
    if (!staff || staff.role === 'student' || (c.u && c.u.preview_of !== staff.id)) bad('Please sign in again.', 401);
    c.headers['Set-Cookie'] = [cookieFor(m[1], staff.role), staffCookie('', 0)];
    return {ok: true, role: staff.role};
  });
  r('POST', 'logout-all', 'any', c => { run('UPDATE users SET token_ver=token_ver+1 WHERE id=?', c.u.id); dropUser(c.u.id); c.headers['Set-Cookie'] = clearCookie(); return {ok: true}; });
  r('GET', 'me', 'any', c => meOf(c.u.id));
  r('PUT', 'me', 'any', c => {
    const b = c.b;
    run('UPDATE users SET name=?,known_as=?,phone=?,country=?,church=?,bio=?,email_optin=? WHERE id=?', v(b.name, 100) || c.u.name, v(b.known_as, 40), v(b.phone, 40), v(b.country, 60), v(b.church, 120), v(b.bio, 600), +!!b.email_optin, c.u.id);
    dropUser(c.u.id); return meOf(c.u.id);
  });
  r('POST', 'verify-email', null, c => { const id = useToken(c.b.token, 'verify'); run('UPDATE users SET email_verified=1 WHERE id=?', id); dropUser(id); return {ok: true}; });
  r('POST', 'resend-verification', 'any', c => { throttle('rv:' + c.u.id, 3, 3600e3); if (!c.u.email_verified) sendVerify(c.u); return {ok: true}; });
  r('POST', 'forgot', null, c => {
    throttle('fg:' + c.ip, 10, 3600e3); botCheck(c, 1000);
    // an applicant who has not paid has no password yet and no portal: the login details come when the place is paid
    const u = get("SELECT id,name,email FROM users WHERE email=? AND active=1 AND (pass IS NOT NULL OR EXISTS(SELECT 1 FROM enrollments e WHERE e.user_id=users.id AND e.status IN ('active','completed')))", v(c.b.email, 200).toLowerCase());
    if (u && mailOk(u.email)) notify(u, 'Reset your password', 'Use the button below to choose a new password. The link works once and expires in 1 hour.', {text: 'Choose a new password', url: BASE + '/#reset/' + makeToken(u.id, 'reset', 3600e3)});
    return {ok: true};
  });
  r('POST', 'reset', null, async c => {
    const pw = String(c.b.password || ''); if (!pwOk(pw)) bad('Choose a password of 8 to 200 characters');
    const id = useToken(c.b.token, 'reset'), first = !get('SELECT pass FROM users WHERE id=?', id).pass;
    run('UPDATE users SET pass=?,token_ver=token_ver+1,email_verified=1 WHERE id=?', await hashPw(pw), id); dropUser(id);
    // a new student admitted to the free programme: the study days start today, when they can first sign in, so no day is lost waiting
    if (first) run("UPDATE enrollments SET activated=? WHERE user_id=? AND status='active' AND run_start IS NULL AND program_id IN (SELECT id FROM programs WHERE fee=0)", now(), id);
    // only for the first password of a student (the link came to their own email), so the page can sign them straight in
    const who = first && get('SELECT email,role FROM users WHERE id=?', id);
    return who && who.role === 'student' ? {ok: true, email: who.email} : {ok: true};
  });
  r('POST', 'change-password', 'any', async c => {
    throttle('cp:' + c.u.id, 8, 3600e3);
    const row = get('SELECT pass FROM users WHERE id=?', c.u.id), next = String(c.b.next || '');
    if (!(await checkPw(String(c.b.current || ''), row.pass))) bad('That is not the current password. Check it and try again.', 401);
    if (!pwOk(next)) bad('Choose a new password of 8 to 200 characters');
    run('UPDATE users SET pass=?,token_ver=token_ver+1 WHERE id=?', await hashPw(next), c.u.id); dropUser(c.u.id);
    const u = get('SELECT id,token_ver,role FROM users WHERE id=?', c.u.id); c.headers['Set-Cookie'] = cookieFor(sign(u), u.role); return {ok: true};
  });

  // two-step login
  r('POST', '2fa/setup', 'any', c => {
    // setting up again would switch the current protection off with no password and no code; turning it off has its own checked route
    if (c.u.totp_on) bad('2-step login is already on. Turn it off first (that needs your password and a code), then set it up again.', 409);
    const s = enc(crypto.randomBytes(20)); run('UPDATE users SET totp_secret=?,totp_on=0 WHERE id=?', s, c.u.id); dropUser(c.u.id); return {secret: s, uri: `otpauth://totp/Church%20Workers%20Academy:${encodeURIComponent(c.u.email)}?secret=${s}&issuer=Church%20Workers%20Academy`}; });
  r('POST', '2fa/enable', 'any', c => { throttle('2fe:' + c.u.id, 10, 15 * 60e3); const row = get('SELECT totp_secret FROM users WHERE id=?', c.u.id); if (!row.totp_secret || !totpOk(row.totp_secret, c.b.code)) bad('That code is not right. Check your authenticator app.'); run('UPDATE users SET totp_on=1 WHERE id=?', c.u.id); dropUser(c.u.id); return {ok: true}; });
  r('POST', '2fa/disable', 'any', async c => {
    throttle('2fd:' + c.u.id, 8, 3600e3);
    const row = get('SELECT pass,totp_secret,totp_last FROM users WHERE id=?', c.u.id);
    if (!(await checkPw(String(c.b.password || ''), row.pass)) || !totpStep(row.totp_secret, c.b.code, row.totp_last)) bad('The password or code does not match. Check both and try again.', 401);
    run("UPDATE users SET totp_on=0,totp_secret='' WHERE id=?", c.u.id); dropUser(c.u.id); return {ok: true};
  });

  // your data
  r('GET', 'me/export', 'any', c => {
    const id = c.u.id;
    const data = {exported: now(), user: get('SELECT id,name,email,role,phone,country,church,bio,created FROM users WHERE id=?', id), enrollments: all('SELECT * FROM enrollments WHERE user_id=?', id), applications: all('SELECT * FROM applications WHERE user_id=?', id),
      payments: all('SELECT kind,amount,ref,status,created,paid_at FROM payments WHERE user_id=?', id), certificates: all('SELECT serial,issued,status FROM certificates WHERE user_id=?', id),
      submissions: all('SELECT s.* FROM submissions s JOIN enrollments e ON e.id=s.enrollment_id WHERE e.user_id=?', id), activity: all('SELECT at,kind,detail,ref,ip FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 5000', id), sessions: all('SELECT started,last_seen,ip,ua FROM sessions WHERE user_id=? ORDER BY id DESC LIMIT 500', id), study_time: all('SELECT day,program_id,module_id,seconds FROM time_spent WHERE user_id=?', id), forum: all('SELECT id,title,body,created FROM forum WHERE user_id=?', id)};
    return new Raw({type: 'application/json', headers: {'Content-Disposition': 'attachment; filename="my-data.json"'}, body: JSON.stringify(data, null, 2)});
  });
  r('POST', 'me/delete-request', 'any', async c => {
    throttle('dr:' + c.u.id, 5, 3600e3);
    const row = get('SELECT pass FROM users WHERE id=?', c.u.id);
    if (!(await checkPw(String(c.b.password || ''), row.pass))) bad('That password does not match. Check it and try again.', 401);
    run('INSERT INTO messages(name,email,body) VALUES(?,?,?)', c.u.name, c.u.email, 'ACCOUNT DELETION REQUEST for user #' + c.u.id);
    audit(c.u.id, 'delete-request', 'user:' + c.u.id); return {ok: true};
  });

  // push
  r('POST', 'push/subscribe', 'any', c => {
    throttle('ps:' + c.u.id, 20, 3600e3);
    const s = c.b; if (typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || s.endpoint.length > 600) bad('Bad subscription');
    if (get('SELECT COUNT(*) AS n FROM push_subs WHERE user_id=?', c.u.id).n >= 10) run('DELETE FROM push_subs WHERE id IN (SELECT id FROM push_subs WHERE user_id=? ORDER BY id LIMIT 1)', c.u.id); // ten devices at most; the oldest makes room
    run('INSERT INTO push_subs(user_id,endpoint,p256dh,auth) VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id', c.u.id, s.endpoint, v(s.keys && s.keys.p256dh, 200), v(s.keys && s.keys.auth, 100)); return {ok: true};
  });
  r('POST', 'push/unsubscribe', 'any', c => { run('DELETE FROM push_subs WHERE endpoint=? AND user_id=?', v(c.b.endpoint, 600), c.u.id); return {ok: true}; });

  // public content
  r('GET', 'programs', null, () => cached('programs', 30000, () => all('SELECT p.id,p.level,p.title,p.duration,p.fee,p.about,p.auto_admit,p.require_docs,p.prereq_id,p.admission,p.closed_note,q.title AS prereq FROM programs p LEFT JOIN programs q ON q.id=p.prereq_id WHERE p.active=1 ORDER BY p.pos,p.id').map(p => ({...p, pitch: pitch(p.title)}))));
  r('GET', 'programs/:id', null, c => {
    const p = get('SELECT p.id,p.level,p.title,p.duration,p.run_days,p.fee,p.about,p.auto_admit,p.require_docs,p.pass_mark,p.admission,p.closed_note,p.grading,p.cert_kind,p.audience,p.entry,p.outcomes,p.assessment,p.award,p.lc,q.title AS prereq FROM programs p LEFT JOIN programs q ON q.id=p.prereq_id WHERE p.id=? AND p.active=1', Number(c.p[0])); if (!p) bad('Programme not found', 404);
    const {lc, ...pub} = p, s = lc ? LC({id: p.id}) : null;
    return {...pub, rules: s && {per_day: s.per_day, min_words: s.min_words, window: s.window, exam_gap_hours: s.exam_gap_hours, exam_pass: s.exam_pass}, facts: programFacts(p), modules: all('SELECT pos,title FROM modules WHERE program_id=? ORDER BY pos', p.id)};
  });
  r('GET', 'pages/:s', null, c => {
    const p = get('SELECT slug,title,body FROM pages WHERE slug=?', c.p[0]); if (!p) bad('Page not found', 404);
    const u = c.q.raw === '1' ? authUser(c.req) : null; // the editor asks for the text with its {{tokens}} still in it
    return u && u.role === 'admin' ? p : {...p, body: fill(p.body)};
  });
  r('GET', 'policies', null, () => POLICIES.map(([slug, title, summary]) => ({slug, title, summary})));
  r('POST', 'contact', null, async c => {
    throttle('ct:' + c.ip, 5, 3600e3); botCheck(c); await humanCheck(c);
    if (!isEmail(v(c.b.email, 200)) || !v(c.b.body, 3000)) bad('Email and message are required');
    if (!hit('ct:*', 100, 3600e3)) bad('We are receiving a lot of messages right now. Please try again in an hour, or email us directly.', 429);
    const topic = ['Complaint', 'Appeal', 'Refund request', 'Data request'].includes(c.b.topic) ? c.b.topic : '';
    const id = Number(run('INSERT INTO messages(name,email,body) VALUES(?,?,?)', v(c.b.name, 100), v(c.b.email, 200), (topic ? `[${topic}] ` : '') + v(c.b.body, 3000)).lastInsertRowid);
    if (!topic) return {ok: true};
    // a complaint, appeal, refund request or data request is acknowledged at once with a reference number
    const ref = 'CWA-' + topic.slice(0, 3).toUpperCase() + '-' + String(id).padStart(5, '0');
    if (mailOk(c.b.email)) notify({name: v(c.b.name, 100), email: v(c.b.email, 200)}, `We received your ${topic.toLowerCase()}`, `Thank you. We received your ${topic.toLowerCase()}.\n\nYour reference: ${ref}\n\nPlease quote it if you write to us again. We will acknowledge and answer it as our Complaints and Appeals Policy and Refund Policy describe.`, {text: 'Read the policies', url: BASE + '/#policies'});
    return {ok: true, ref};
  });
  // public certificate check: the holder's name, the qualification, the date of issue, the serial number and the current status
  const certOf = serial => get("SELECT c.serial,c.issued,c.status,u.name,p.title,p.level,p.cert_kind AS kind FROM certificates c JOIN users u ON u.id=c.user_id JOIN programs p ON p.id=c.program_id WHERE c.serial=?", String(serial || '').toUpperCase());
  r('GET', 'verify/:s', null, c => {
    throttle('vf:' + c.ip, 60, 600e3);
    const x = certOf(c.p[0]);
    if (!x || x.status === 'denied') bad('No certificate with that serial number', 404);
    const base = {name: x.name, programme: x.title, level: x.level, kind: x.kind, issued: x.issued, serial: x.serial};
    return x.status === 'valid' ? {valid: true, status: 'valid', ...base} : {valid: false, revoked: true, status: 'revoked', ...base};
  });
  // the QR code printed on a certificate: it opens the verification page for that serial number
  r('GET', 'qr/:s', null, c => {
    const x = certOf(String(c.p[0]).replace(/\.svg$/i, '')); if (!x || x.status === 'denied') bad('Not found', 404);
    return new Raw({type: 'image/svg+xml', body: qrSvg(BASE + '/verify/' + x.serial, {scale: 4}), headers: {'Cache-Control': 'public, max-age=86400'}});
  });
}
