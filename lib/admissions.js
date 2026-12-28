// Admissions: apply, receive the prospectus, wait for approval (or be approved automatically when the
// admin turns that on), pay from a private link, then receive the login details.
// The free programme goes through the same application: no payment, and the study days start on admission.
import {get, all, run, tx} from './db.js';
import {setting, rid, sha, makeToken, BASE, money, now} from './core.js';
import {notify} from './mail.js';
import {pitchMail} from './words.js';
import {lcGuide, LC} from './checks.js';
import {newEnrollment, awardLine, ensureStudentNo} from './domain.js';
import {classesLine, runLabel, findRun, upcomingRuns, todayISO, runsOn} from './runs.js';

export const autoApprove = () => setting('admissions_auto', '0') === '1';
export const prospectusUrl = () => BASE + '/#prospectus';

// The applicant has no password until they have paid. The link to the payment page is private to them:
// only its hash is kept, it works until the place is paid, and it shows nothing but the place and the fee.
export function payLink(enrId) {
  const key = rid(18); run('UPDATE enrollments SET pay_key=? WHERE id=?', sha(key), enrId);
  return BASE + '/#offer/' + key;
}
export const offerOf = key => (key && /^[a-f0-9]{36}$/.test(key) ? get("SELECT * FROM enrollments WHERE pay_key=?", sha(key)) : null);

// Login details: the username is the email address, and a one-time link lets the student choose a password.
// No password is ever written in an email.
// How a paid programme works, for the login-details email (programmes without learning checks)
const paidGuide = prog => {
  const n = get('SELECT COUNT(*) AS n FROM modules WHERE program_id=?', prog.id).n;
  return `How your programme works

1. You study online, in the student portal, at the times that suit you during your intake.
2. The programme has ${n} course${n === 1 ? '' : 's'}. Each course page shows its lessons, readings and assignments, and how it is marked.
3. You need ${prog.pass_mark || 85}% to pass each course. Finish every course before your intake ends.
4. Questions go to your lecturer through Messages.

Before you graduate: accept the Student Rules from your dashboard, and record a short video review of the programme. Your dashboard shows what to do next.`;
};

export function sendLoginDetails(u, enr) {
  const prog = get('SELECT id,title,lc,fee,pass_mark FROM programs WHERE id=?', enr.program_id), guide = lcGuide(prog);
  const link = BASE + '/#welcome/' + makeToken(u.id, 'reset', 14 * 24 * 3600e3);
  const when = prog.fee > 0 ? classesLine(get('SELECT * FROM enrollments WHERE id=?', enr.id)) : studyPlan(prog, true);
  notify(u, 'Your login details for Church Workers Academy', `Welcome to Church Workers Academy. Your place in ${prog.title} is confirmed.\n\nYou love God. Now learn to serve well. We are glad to walk with you.\n\nYour login: ${u.email}\nYour password: choose it with the button below. The link works once and expires in 14 days.\n\nAfter that, sign in at ${BASE}/#login. ${when}${guide ? '\n\n' + guide : prog.fee > 0 ? '\n\n' + paidGuide(prog) : ''}`, {text: 'Choose my password', url: link});
}

// The free programme's study plan, counted from today (the day of admission), for the welcome emails
// later: the study days start when the student chooses a password (the login-details email)
export function studyPlan(prog, later = false) {
  const day = n => { const d = new Date(todayISO() + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}); };
  const courses = get('SELECT COUNT(*) AS n FROM modules WHERE program_id=?', prog.id).n, win = LC(prog).window, days = win || 21;
  if (later) return `Your study days start on the day you choose your password, so you lose no time. You have ${days} days for ${courses} short course${courses === 1 ? '' : 's'}. Your dashboard shows the date to finish each one. ${win ? 'Everything closes at the end of the last day, so keep up each day.' : `If you need more time, the course stays open after the ${days} days.`}`;
  return `Your study plan: ${day(0)} to ${day(days - 1)}. That is ${days} days for ${courses} short course${courses === 1 ? '' : 's'}. Your dashboard shows the date to finish each one. ${win ? `Everything closes at the end of ${day(days - 1)}, so keep up each day.` : `If you need more time, the course stays open after the ${days} days.`}`;
}
// the welcome for a student who already has a password and is admitted to the free programme
export function freeWelcome(u, prog) {
  const guide = lcGuide(prog);
  notify(u, `Welcome to ${prog.title}`, `Welcome to ${prog.title}. You are admitted. The course is free, and you can start today.\n\nYou love God. Now learn to serve well.${pitchMail(prog.title)}\n\n${studyPlan(prog)}${guide ? '\n\n' + guide : ''}`, {text: 'Start learning', url: BASE + '/#dashboard'});
}

// A place a sponsor (a Pastor or church) has already paid for this email: it is used as soon as the worker is admitted.
// The worker's choice about sharing progress comes from their group invitation, if there was one.
export function useReservedPlace(u, enr) {
  if (!enr || enr.status !== 'pending_payment') return enr;
  const vc = get("SELECT * FROM vouchers WHERE status='unused' AND program_id=? AND email<>'' AND lower(email)=? ORDER BY id LIMIT 1", enr.program_id, String(u.email).toLowerCase());
  if (!vc || get('SELECT 1 AS ok FROM intake_award_uses WHERE enrollment_id=?', enr.id)) return enr;
  const m = get("SELECT gm.share FROM group_members gm JOIN pastor_groups g ON g.id=gm.group_id WHERE g.pastor_id=? AND g.program_id=? AND lower(gm.email)=? ORDER BY gm.id DESC LIMIT 1", vc.sponsor_id, enr.program_id, String(u.email).toLowerCase());
  const due = enr.amount_due - enr.amount_paid, covered = Math.min(due, Math.ceil(due * vc.percent / 100));
  tx(() => {
    run("UPDATE vouchers SET status='used',used_by=?,enrollment_id=?,used_at=?,share=? WHERE id=?", u.id, enr.id, now(), m && m.share ? 1 : 0, vc.id);
    run('UPDATE enrollments SET amount_due=amount_due-? WHERE id=?', covered, enr.id);
    const n = get('SELECT * FROM enrollments WHERE id=?', enr.id);
    if (n.amount_paid >= n.amount_due) run("UPDATE enrollments SET status='active',activated=? WHERE id=?", now(), enr.id);
  });
  return get('SELECT * FROM enrollments WHERE id=?', enr.id);
}

// A Pastor has just paid for a worker who was already admitted and waiting to pay: the place is confirmed at once, with no code
// to type. Returns false when there is no such worker, and the code is then emailed as before.
export function placePaid(programId, email) {
  const u = get('SELECT id,name,email,pass FROM users WHERE lower(email)=? AND active=1', String(email).toLowerCase());
  const waiting = u && get("SELECT * FROM enrollments WHERE user_id=? AND program_id=? AND status='pending_payment' ORDER BY id DESC LIMIT 1", u.id, programId);
  if (!waiting) return false;
  const enr = useReservedPlace(u, waiting); if (enr.status !== 'active') return false;
  ensureStudentNo(u.id);
  if (!u.pass) sendLoginDetails(u, enr);
  else notify(u, 'Your place is confirmed', `Your tuition is paid by your Pastor or Church. Someone believes in the work you do, so give your studies your best.\n\n${classesLine(enr)}`, {text: 'Start learning', url: BASE + '/#course/' + enr.id});
  return true;
}

// The tracking link: like the payment link, only its hash is kept. A new link replaces the old one.
export function trackLink(appId) {
  const key = rid(18); run('UPDATE applications SET track_key=? WHERE id=?', sha(key), appId);
  return BASE + '/#track/' + key;
}
export const trackOf = key => (key && /^[a-f0-9]{36}$/.test(key) ? get('SELECT * FROM applications WHERE track_key=?', sha(key)) : null);

// Tell every admin that a new application came in (the admin can switch this off in Settings)
export function alertAdmins(u, prog, reasons = []) {
  if (setting('notify_applications', '1') !== '1') return;
  const waiting = reasons.length ? `It is waiting for you:\n${reasons.map(r => '- ' + r).join('\n')}` : 'It met every rule, so the applicant was admitted automatically.';
  for (const a of all("SELECT id,name,email FROM users WHERE role='admin' AND active=1"))
    notify(a, `New application: ${u.name}`, `${u.name} (${u.email}) applied for ${prog.title}.\n\n${waiting}`, {text: 'Open applications', url: BASE + '/#applications'});
}

export function sendReceived(u, prog, reviewing, track = '') {
  if (!reviewing && !(prog.fee > 0)) {
    notify(u, 'You are admitted to the free course', `Thank you for applying to ${prog.title}. You are admitted, and there is nothing to pay.\n\nYou are willing to serve. Now prepare to serve well.\n\nYour login details come in a separate email, sent at the same time: "Your login details for Church Workers Academy". Press "Choose my password" in it. Your ${(LC(prog).window) || 7} days start on the day you choose your password.\n\nThe free course page tells you how the course works, day by day. Our prospectus tells you about the whole Academy: ${prospectusUrl()}${track ? `\n\nFollow your application at any time with your private link: ${track}` : ''}`, {text: 'How the free course works', url: BASE + '/#free'});
    return;
  }
  notify(u, 'We received your application', `Thank you for applying to ${prog.title} at Church Workers Academy. You are willing to serve, and you have chosen to prepare for it.${reviewing ? pitchMail(prog.title) : ''}\n\nOur prospectus tells you about the Academy, how studying works, the programmes, fees and intakes. Read it with the button below.\n\n${reviewing ? 'Our admissions team now reviews your application. We email you the decision, usually within a few working days.' : 'You meet the requirements, so you are admitted. A second email, sent at the same time, has your private link to pay your tuition: "You are admitted. Pay to confirm your place".'}${track ? `\n\nFollow your application at any time with your private link: ${track}` : ''}`, {text: 'Read the prospectus', url: prospectusUrl()});
}

// Approve an application: give the place, then tell the applicant what to do next.
export function approve(a, {note = '', waive = false} = {}) {
  const prog = get('SELECT * FROM programs WHERE id=?', a.program_id), u = get('SELECT id,name,email,pass FROM users WHERE id=?', a.user_id);
  const pick = prog.fee > 0 && runsOn() ? (findRun(a.intake) || upcomingRuns(todayISO(), 1)[0]) : null;
  let enr = newEnrollment(a.user_id, prog, waive, note, pick);
  const sponsored = enr.status === 'pending_payment' && (enr = {...useReservedPlace(u, enr), award: enr.award}).status === 'active';
  if (sponsored) ensureStudentNo(u.id);
  run("UPDATE applications SET status='approved',enrollment_id=?,reason=? WHERE id=?", enr.id, note, a.id);
  const aw = enr.award ? ' ' + awardLine(enr.award) : sponsored ? ' Your tuition is already paid by your Pastor or church.' : '';
  if (enr.status === 'active') {
    if (!u.pass) sendLoginDetails(u, enr);
    else if (prog.fee <= 0) freeWelcome(u, prog);
    else notify(u, 'You are admitted', `You have been admitted to ${prog.title}.${aw} ${classesLine(enr)}${pitchMail(prog.title)}`, {text: 'Start learning', url: BASE + '/#course/' + enr.id});
  } else {
    const due = enr.amount_due - enr.amount_paid, url = u.pass ? BASE + '/#pay/' + enr.id : payLink(enr.id);
    notify(u, 'You are admitted. Pay to confirm your place', `Congratulations. You have been admitted to ${prog.title}.${aw}${pitchMail(prog.title)}${note ? '\n\nNote from the school: ' + note : ''}${enr.run_start ? `\n\nYour intake: ${runLabel(enr.run_start, enr.run_end)}.` : ''}\n\nTo confirm your place, pay the tuition of ${money(due)} (US dollars) with the button below. You can pay with a card from any country. Have a scholarship or sponsorship code? Contact us before you pay: ${BASE}/#contact. Please read the Refund Policy before you pay: ${BASE}/#page/refunds\n\n${u.pass ? 'Your programme opens in your portal as soon as you have paid.' : 'As soon as you have paid, we email your login details for the student portal.'}`, {text: 'Pay and confirm my place', url});
  }
  return enr;
}
