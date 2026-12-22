// Admissions: apply, receive the prospectus, wait for approval (or be approved automatically when the
// admin turns that on), pay from a private link, then receive the login details.
// The free course is not part of this: anyone can still make an account and start it at once.
import {get, all, run} from './db.js';
import {setting, rid, sha, makeToken, BASE, money} from './core.js';
import {notify} from './mail.js';
import {lcGuide} from './checks.js';
import {newEnrollment, awardLine} from './domain.js';
import {classesLine, findRun, upcomingRuns, todayISO, runsOn} from './runs.js';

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
export function sendLoginDetails(u, enr) {
  const prog = get('SELECT title,lc FROM programs WHERE id=?', enr.program_id), guide = lcGuide(prog);
  const link = BASE + '/#welcome/' + makeToken(u.id, 'reset', 14 * 24 * 3600e3);
  notify(u, 'Your login details for Church Workers Academy', `Welcome to Church Workers Academy. Your place in ${prog.title} is confirmed.\n\nYour login: ${u.email}\nYour password: choose it with the button below. The link works once and expires in 14 days.\n\nAfter that, sign in at ${BASE}/#login. ${classesLine(get('SELECT * FROM enrollments WHERE id=?', enr.id))}${guide ? '\n\n' + guide : ''}`, {text: 'Choose my password', url: link});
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
  notify(u, 'We received your application', `Thank you for applying to ${prog.title} at Church Workers Academy.\n\nOur prospectus tells you about the Academy, how studying works, the programmes, fees and intakes. Read it with the button below.\n\n${reviewing ? 'Our admissions team now reviews your application. We email you the decision, usually within a few working days.' : 'We will email you shortly.'}${track ? `\n\nFollow your application at any time with your private link: ${track}` : ''}`, {text: 'Read the prospectus', url: prospectusUrl()});
}

// Approve an application: give the place, then tell the applicant what to do next.
export function approve(a, {note = '', waive = false} = {}) {
  const prog = get('SELECT * FROM programs WHERE id=?', a.program_id), u = get('SELECT id,name,email,pass FROM users WHERE id=?', a.user_id);
  const pick = prog.fee > 0 && runsOn() ? (findRun(a.intake) || upcomingRuns(todayISO(), 1)[0]) : null;
  const enr = newEnrollment(a.user_id, prog, waive, note, pick);
  run("UPDATE applications SET status='approved',enrollment_id=?,reason=? WHERE id=?", enr.id, note, a.id);
  const aw = enr.award ? ' ' + awardLine(enr.award) : '';
  if (enr.status === 'active') {
    if (!u.pass) sendLoginDetails(u, enr);
    else notify(u, 'You are admitted', `You have been admitted to ${prog.title}.${aw} ${classesLine(enr)}`, {text: 'Start learning', url: BASE + '/#course/' + enr.id});
  } else {
    const due = enr.amount_due - enr.amount_paid, url = u.pass ? BASE + '/#pay/' + enr.id : payLink(enr.id);
    notify(u, 'You are admitted. Pay to confirm your place', `Congratulations. You have been admitted to ${prog.title}.${aw}${note ? '\n\nNote from the school: ' + note : ''}\n\nTo confirm your place, pay the tuition of ${money(due)} (US dollars) with the button below. You can pay with a card from any country.\n\n${u.pass ? 'Your classes open in your portal as soon as you have paid.' : 'As soon as you have paid, we email your login details for the student portal.'}`, {text: 'Pay and confirm my place', url});
  }
  return enr;
}
