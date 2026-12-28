// The public application. No account and no password: the applicant applies, receives the prospectus,
// is approved (by the admissions team, or at once when the admin has turned on automatic approval),
// pays from a private link, and then receives the login details. See lib/admissions.js.
import {get, run} from '../lib/db.js';
import {bad, v, isEmail, setting, throttle, now, money, botCheck, mailOk, BASE} from '../lib/core.js';
import {newPayment, initPay, paystackOn, devPay, hooks, programReady} from '../lib/domain.js';
import {findRun, runsOn, runLabel} from '../lib/runs.js';
import {logEvent} from '../lib/activity.js';
import {autoApprove, approve, sendReceived, alertAdmins, sendLoginDetails, placePaid, offerOf, payLink, trackLink, trackOf} from '../lib/admissions.js';
import {notify} from '../lib/mail.js';
import {isOpen, closedError} from './waitlist.js';

hooks.loginDetails = sendLoginDetails; hooks.placePaid = placePaid;

export async function humanCheck(c) {
  if (!process.env.TURNSTILE_SECRET) return;
  const tk = String(c.b['cf-turnstile-response'] || ''); if (!tk) bad('Please complete the human check');
  let ok = false;
  try { const x = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({secret: process.env.TURNSTILE_SECRET, response: tk, remoteip: c.ip}), signal: AbortSignal.timeout(10000)}); ok = (await x.json()).success === true; } catch { ok = true; console.warn('Cloudflare human check could not be reached; letting the form through'); } // an outage at Cloudflare must not turn real people away
  if (!ok) bad('The human check failed. Please try again.');
}

// One public application (from the form, or from a Pastor's group invitation). The free programme goes through it too:
// it is admitted at once when its "approve automatically" box is ticked, and otherwise waits for the admissions team.
// member: the group invitation it came from. The invitation link was sent to this email, so it proves the email is theirs.
// group: the Church link it came from (a pastor_groups row). The link is shared openly, so it proves nothing about the email.
// signedIn: the person already signed in, who may use a Church link with their own account.
export function applyPublic(b, prog, ip, member = null, group = null, signedIn = null) {
  if (setting('intake_open', '1') !== '1') bad('Applications are closed right now');
  const free = prog.fee <= 0, name = v(b.name, 100), email = v(b.email, 200).toLowerCase();
  if (name.length < 2) bad('Enter your full name');
  if (!isEmail(email)) bad('Enter a valid email address');
  if (!isOpen(prog)) closedError(prog);
  const chosen = !free && runsOn() ? findRun(b.run) : null; if (!free && runsOn() && !chosen) bad('Choose the intake you want to join. The list shows the intakes that are still open.');
  const phone = v(b.phone, 40); if (!phone) bad('Enter your phone or WhatsApp number');
  const country = v(b.country, 60); if (!country) bad('Enter your country');
  const church = v(b.church, 120); if (!church) bad('Enter your church');
  if (v(b.role_text, 120).length < 2) bad('Enter your role in church');
  if (!group && v(b.testimony, 3000).length < 10) bad('Tell us in a sentence or two why you want to study');
  const pastor = v(b.pastor_name, 100); if (pastor.length < 2) bad('Enter your pastor’s name');
  if (!b.consent) bad('Please accept the Privacy Policy and Terms to continue');
  if (!b.confirm) bad('Please confirm that the information you gave is true');
  if (!free && setting('require_signoff', '0') === '1' && !programReady(prog.id)) bad('This programme is still being finalised and is not open for applications yet. Please check again soon.', 403);

  let u = get('SELECT id,name,email,pass,removed_at FROM users WHERE email=?', email);
  if (u && u.removed_at) bad('This email belongs to a student whose account was closed. Please contact the school and we will reopen it with your earlier record.', 409);
  if (u && u.pass && group && !(signedIn && signedIn.id === u.id)) bad('This email already has a student account. Sign in first, then open your Church link again.', 409);
  if (u && u.pass && !member && !group) bad('This email already has a student account. Please sign in and apply from your portal.', 409);
  if (u) {
    if (get("SELECT 1 AS ok FROM applications WHERE user_id=? AND program_id=? AND status='submitted'", u.id, prog.id)) bad('Your application is already waiting for review. We will email you the decision.', 409);
    if (get("SELECT 1 AS ok FROM enrollments WHERE user_id=? AND program_id=? AND status IN ('pending_payment','active','completed')", u.id, prog.id)) bad(free ? 'You already have a place in this programme. Sign in to study.' : 'You already have a place in this programme. Check your email for the payment link.', 409);
    if (u.pass) run('UPDATE users SET phone=?,country=?,church=? WHERE id=?', phone, country, church, u.id);
    else run('UPDATE users SET name=?,known_as=?,phone=?,country=?,church=? WHERE id=?', name, v(b.known_as, 40), phone, country, church, u.id);
  } else {
    u = {id: Number(run('INSERT INTO users(name,known_as,email,pass,email_verified,consent_at,phone,country,church) VALUES(?,?,?,NULL,?,?,?,?,?)', name, v(b.known_as, 40), email, member ? 1 : 0, now(), phone, country, church).lastInsertRowid)};
  }
  u = get('SELECT id,name,email,pass FROM users WHERE id=?', u.id);

  const details = {country, state: v(b.state, 60), education: v(b.education, 60), years: v(b.years, 10), pastor_name: pastor, pastor_phone: v(b.pastor_phone, 40), heard: v(b.heard, 80), route: b.route === 'rpl' ? 'rpl' : 'prerequisite', rpl_portfolio: b.route === 'rpl' ? v(b.rpl_portfolio, 3000) : '', group: member ? member.group_id : group ? group.id : undefined};
  const reasons = [];
  if (prog.prereq_id) reasons.push('Prerequisite to check: ' + get('SELECT title FROM programs WHERE id=?', prog.prereq_id).title);
  if (details.route === 'rpl') reasons.push('Recognition of Prior Learning: credential review, pastor or overseer letter and placement assessment needed');
  if (prog.require_docs) reasons.push('Credentials to collect from the applicant');
  if (!prog.auto_admit) reasons.push('This programme needs staff approval');
  if (!autoApprove()) reasons.push('Waiting for approval by the admissions team');
  const appId = Number(run('INSERT INTO applications(user_id,program_id,intake,church,role_text,testimony,docs,reason,details) VALUES(?,?,?,?,?,?,?,?,?)', u.id, prog.id, chosen ? chosen.start : '', church, v(b.role_text, 120), v(b.testimony, 3000), '[]', reasons.join('; '), JSON.stringify(details)).lastInsertRowid);
  if (member) run("UPDATE group_members SET status='applied',application_id=?,user_id=?,share=?,answered=? WHERE id=?", appId, u.id, b.share === 'yes' || b.share === true ? 1 : 0, now(), member.id);
  if (group) {
    const share = b.share === 'yes' || b.share === true ? 1 : 0;
    // a worker the same Pastor had already put forward by name keeps that line; anyone else gets a new one
    const was = get("SELECT gm.id FROM group_members gm JOIN pastor_groups g ON g.id=gm.group_id WHERE g.pastor_id=? AND g.program_id=? AND lower(gm.email)=? ORDER BY gm.id DESC LIMIT 1", group.pastor_id, prog.id, email);
    if (was) run("UPDATE group_members SET status='applied',application_id=?,user_id=?,share=?,answered=? WHERE id=?", appId, u.id, share, now(), was.id);
    else run("INSERT INTO group_members(group_id,name,email,status,share,application_id,user_id,answered) VALUES(?,?,?,'applied',?,?,?,?)", group.id, name, email, share, appId, u.id, now());
  }
  logEvent(u, 'apply', prog.title + (member ? ' (group invitation)' : group ? ' (Church link)' : ' (public application)'), {ref: 'programme:' + prog.id, ip});
  const track = trackLink(appId), tkey = track.split('/').pop();
  if (mailOk(email)) sendReceived(u, prog, reasons.length > 0, track);
  alertAdmins(u, prog, reasons);
  if (reasons.length) return {status: 'submitted', programme: prog.title, free, needs_docs: !!prog.require_docs, track: tkey};
  const enr = approve(get('SELECT * FROM applications WHERE id=?', appId));
  return {status: 'approved', programme: prog.title, free, paid: enr.status === 'active', has_login: !!u.pass, track: tkey};
}

export default function (r) {
  r('POST', 'admissions/apply', null, async c => {
    const b = c.b; throttle('adm:' + c.ip, Number(process.env.REG_PER_IP_HOUR) || 150, 3600e3); botCheck(c, 3000);
    await humanCheck(c);
    const email = v(b.email, 200).toLowerCase(); throttle('adme:' + email, 6, 3600e3);
    const prog = get('SELECT * FROM programs WHERE id=? AND active=1', Number(b.program_id)); if (!prog) bad('Choose a programme');
    return applyPublic(b, prog, c.ip);
  });

  // The applicant's private tracking page: where the application stands and what to do next. It shows nothing an
  // applicant has not already been told by email, and the link is the only thing that opens it.
  const tracked = c => { throttle('tr:' + c.ip, 120, 600e3); const a = trackOf(v(c.p[0], 80)); if (!a) bad('This link is not valid. Use the newest link in your email, or ask for a new one below.', 404); return a; };
  r('GET', 'track/:s', null, c => {
    const a = tracked(c), p = get('SELECT title,fee FROM programs WHERE id=?', a.program_id), u = get('SELECT name,known_as,pass FROM users WHERE id=?', a.user_id);
    const e = a.enrollment_id ? get('SELECT status,amount_due,amount_paid,run_start,run_end FROM enrollments WHERE id=?', a.enrollment_id) : null;
    const stage = a.status === 'rejected' ? 'rejected' : !e ? 'review' : e.status === 'pending_payment' ? 'pay' : e.status === 'completed' ? 'completed' : ['active'].includes(e.status) ? 'enrolled' : 'closed';
    return {name: u.known_as || u.name, programme: p.title, applied: a.created, stage, note: a.status === 'rejected' ? a.reason : '',
      due: e ? Math.max(0, e.amount_due - e.amount_paid) : p.fee, intake: e && e.run_start ? runLabel(e.run_start, e.run_end) : a.intake ? runLabel(a.intake, a.intake).split(' to ')[0] : '', has_login: !!u.pass};
  });
  // the payment link is emailed again (a fresh one: the old link stops working)
  r('POST', 'track/:s/pay-link', null, c => {
    const a = tracked(c), e = a.enrollment_id && get('SELECT id,status FROM enrollments WHERE id=?', a.enrollment_id);
    if (!e || e.status !== 'pending_payment') bad('There is nothing to pay on this application.', 409);
    const u = get('SELECT id,name,email,pass FROM users WHERE id=?', a.user_id), p = get('SELECT title FROM programs WHERE id=?', a.program_id);
    if (!mailOk(u.email)) bad('We have sent several emails to this address today. Please check your inbox and spam folder, or try again tomorrow.', 429);
    const url = u.pass ? BASE + '/#pay/' + e.id : payLink(e.id);
    notify(u, 'Your payment link', `Here is your link to pay the tuition for ${p.title} and confirm your place.${u.pass ? ' Sign in first if you are asked to.' : ' It replaces any payment link we sent before.'}`, {text: 'Pay my tuition', url});
    return {ok: true};
  });
  // a lost tracking link: the newest application for that email gets a new link, by email only.
  // The answer is the same whether or not the email has an application, so nobody can learn who applied.
  r('POST', 'track-find', null, async c => {
    throttle('trf:' + c.ip, 10, 3600e3); botCheck(c, 1000); await humanCheck(c);
    const email = v(c.b.email, 200).toLowerCase(); if (!isEmail(email)) bad('Enter a valid email address');
    const a = get('SELECT a.id,a.user_id,p.title FROM applications a JOIN users u ON u.id=a.user_id JOIN programs p ON p.id=a.program_id WHERE u.email=? ORDER BY a.id DESC LIMIT 1', email);
    if (a && mailOk(email)) notify(get('SELECT id,name,email FROM users WHERE id=?', a.user_id), 'Follow your application', `Here is your private link to follow your application for ${a.title}. It replaces any tracking link we sent before.`, {text: 'See my application', url: trackLink(a.id)});
    return {ok: true};
  });

  // The approved applicant's private payment page. The key in the link is the only thing that opens it.
  const offer = c => { throttle('of:' + c.ip, 120, 600e3); const e = offerOf(v(c.p[0], 80)); if (!e) bad('This payment link is not valid. Use the newest link in your email, or contact the school.', 404); return e; };
  r('GET', 'offer/:s', null, c => {
    const e = offer(c), p = get('SELECT title,level,duration FROM programs WHERE id=?', e.program_id), u = get('SELECT name,known_as FROM users WHERE id=?', e.user_id);
    return {title: p.title, level: p.level, duration: p.duration, name: u.known_as || u.name, status: e.status, due: Math.max(0, e.amount_due - e.amount_paid), fee: e.amount_due, intake: e.run_start ? runLabel(e.run_start, e.run_end) : '', paystack: paystackOn(), dev: !paystackOn() && devPay()};
  });
  r('POST', 'offer/:s/pay', null, async c => {
    const e = offer(c); if (e.status !== 'pending_payment') bad('This place is already paid. Check your email for your login details.', 409);
    if (!paystackOn() && !devPay()) bad('Online payment is not set up yet. Please contact the school.', 503);
    const u = get('SELECT id,name,email FROM users WHERE id=?', e.user_id), due = e.amount_due - e.amount_paid;
    const ref = newPayment({user_id: u.id, enrollment_id: e.id, kind: 'tuition', email: u.email, name: u.name, amount: due, provider: paystackOn() ? 'paystack' : 'dev'});
    return paystackOn() ? {ref, url: await initPay(u.email, due, ref, {enrollment_id: e.id})} : {ref, dev: true, amount: money(due)};
  });
}
