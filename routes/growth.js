// Features learned from other online schools: preview lesson, faculty and testimonies pages,
// request-info form, mentors and pace tracking, shareable badges and next-step suggestions.
import {leadFromForm} from '../lib/leads.js';
import {humanCheck} from './admissions.js';
import {get, all, run} from '../lib/db.js';
import {bad, v, isEmail, intOr, now, BASE, throttle, setting, audit, esc, Raw, callName, botCheck, mailOk, hit} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {pushTo} from '../lib/push.js';
import {progressOf, canProg} from '../lib/domain.js';
import {runState, todayISO, dayOf, addDays} from '../lib/runs.js';
import {LC} from '../lib/checks.js';

const STAFF = ['lecturer', 'admin'], ADMIN = ['admin'];
const DAY = 864e5;

// ---- pace: a gentle target of one course every N days (admin can change N in Settings) ----
export const paceDays = () => intOr(setting('pace_days', '14'), 14, 3, 60);
// The day each course should be finished by, spread evenly over the student's 21-day intake (shown on the dashboard as the study plan).
// The window a student's pace is measured in: their intake, or for the free course (which has no intakes) their own days from the day
// they started. A programme with its own window in its rules (the free course: 7 days) closes at the end of it; FREE_DAYS is only a
// fallback for a free programme with no window set.
export const FREE_DAYS = 21;
export function windowOf(e) {
  if (!e) return null;
  if (e.run_start && e.run_end) return {start: e.run_start, end: e.run_end, own: false};
  if (!e.activated) return null;
  const p = e.program_id != null && get('SELECT fee FROM programs WHERE id=?', e.program_id); if (!p || p.fee > 0) return null;
  const start = dayOf(e.activated); if (!start) return null;
  const days = LC({id: e.program_id}).window; // a programme with its own window (the free course: 7 days) closes after it
  return {start, end: addDays(start, (days || FREE_DAYS) - 1), own: true, days: days || FREE_DAYS, closes: !!days};
}
export function planOf(e, total) {
  const w = windowOf(e); if (!w || !total) return [];
  const L = Math.round((Date.parse(w.end) - Date.parse(w.start)) / DAY) + 1;
  return Array.from({length: total}, (_, k) => addDays(w.start, Math.ceil((k + 1) * L / total) - 1));
}
// Pace. A student in an intake is measured against the intake: all their courses must be finished inside its 21 days, so the courses are
// spread evenly across it. (Before the intake starts, or after it ends, there is nothing to measure.) A place with no intake, such as one
// an older version created, keeps the old rule of one course every few days from activation.
export function paceOf(e, total, done) {
  if (!e || e.status !== 'active') return null;
  const w = windowOf(e);
  if (w) {
    if (!total || (!w.own && runState(e).state !== 'open')) return null;
    const L = Math.round((Date.parse(w.end) - Date.parse(w.start)) / DAY) + 1, d = Math.min(L, Math.round((Date.parse(todayISO()) - Date.parse(w.start)) / DAY) + 1), left = Math.round((Date.parse(w.end) - Date.parse(todayISO())) / DAY);
    const expected = Math.min(total, Math.floor(total * d / L)), gap = expected - done;
    const behind = done < total && (gap >= 2 || (gap >= 1 && left <= 10) || left <= 3);
    return {expected, done, total, gap, state: done >= total ? 'done' : behind ? 'behind' : gap <= -1 ? 'ahead' : 'on_track', days: d - 1, days_left: left, plan: planOf(e, total)};
  }
  if (!e.activated) return null;
  const start = new Date(/[zZ+]|T/.test(e.activated) ? e.activated : e.activated.replace(' ', 'T') + 'Z').getTime();
  if (!Number.isFinite(start)) return null;
  const days = Math.max(0, Math.floor((Date.now() - start) / DAY)), expected = Math.min(total, Math.floor(days / paceDays()) + 1), gap = expected - done;
  return {expected, done, total, gap, state: done >= total ? 'done' : gap >= 2 ? 'behind' : gap <= -1 ? 'ahead' : 'on_track', days};
}
const mentorOf = id => id ? get('SELECT id,name FROM users WHERE id=? AND role IN (\'lecturer\',\'admin\') AND active=1', id) || null : null;

// ---- daily nudge: a kind message to students who have fallen behind (at most once a week each) ----
export function nudgeTick() {
  const rows = all("SELECT e.*,p.title FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.status='active' AND e.nudged_at<?", Date.now() - 7 * DAY);
  const ids = [];
  for (const e of rows) {
    const {total, done} = progressOf(e.id, e.program_id), p = paceOf(e, total, done);
    if (!p || p.state !== 'behind') continue;
    const u = get('SELECT id,name,known_as,email,email_optin FROM users WHERE id=? AND active=1', e.user_id); if (!u) continue;
    run('UPDATE enrollments SET nudged_at=? WHERE id=?', Date.now(), e.id);
    const w = windowOf(e), intake = p.days_left != null && w ? (p.days_left >= 0 ? ` Your ${w.own ? 'study plan' : 'intake'} ends on ${w.end} (${p.days_left} day${p.days_left === 1 ? '' : 's'} left), so each course you finish this week counts.` : ` Your study plan ended on ${w.end}, but the course is still open. Finish it this week.`) : ' Even one lesson this week keeps you moving.';
    if (u.email_optin) notify(u, 'Your lessons are waiting for you', `Peace, ${callName(u)}. You have finished ${done} of ${total} courses in ${e.title}.${intake}\n\nWhat you are learning is for real people in your Church, so do not stop here. One lesson today is enough to get moving again.\n\nIf something is in the way, reply to this email or ask your class leader.`, {text: 'Continue learning', url: BASE + '/#learn'});
    ids.push(u.id);
  }
  if (ids.length) pushTo(ids).catch(() => {});
  return ids.length;
}
// ---- intake reminders: 7, 3 and 1 day before an intake ends, to each student who still has courses to finish (each reminder is sent once) ----
export function intakeReminders() {
  const today = todayISO(), rows = all("SELECT e.*,p.title FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.status='active' AND e.run_end IS NOT NULL AND e.run_end>=? AND e.remind_at>1", today), ids = [];
  for (const e of rows) {
    const left = Math.round((Date.parse(e.run_end) - Date.parse(today)) / DAY), t = [1, 3, 7].find(x => left <= x); if (t === undefined || e.remind_at <= t) continue;
    const {total, done} = progressOf(e.id, e.program_id); run('UPDATE enrollments SET remind_at=? WHERE id=?', t, e.id);
    if (!total || done >= total) continue;
    const u = get('SELECT id,name,known_as,email,email_optin FROM users WHERE id=? AND active=1', e.user_id); if (!u) continue;
    const todo = all('SELECT m.title FROM modules m WHERE m.program_id=? AND m.id NOT IN (SELECT module_id FROM progress WHERE enrollment_id=?) ORDER BY m.pos', e.program_id, e.id).map(x => x.title);
    if (u.email_optin) notify(u, left === 0 ? 'Your intake ends today' : `${left} day${left === 1 ? '' : 's'} left in your intake`, `Peace, ${callName(u)}. Your intake of ${e.title} ends on ${e.run_end}. You have finished ${done} of ${total} courses. Still to finish: ${todo.slice(0, 6).join('; ')}. Your assignments and exams must be done before the intake ends, because the lessons close after that. If you cannot finish, tell the school now.`, {text: 'Continue learning', url: BASE + '/#learn'});
    ids.push(u.id);
  }
  if (ids.length) pushTo(ids).catch(() => {});
  return ids.length;
}
export const startNudges = () => { const tick = () => { try { nudgeTick(); intakeReminders(); } catch {} }; setTimeout(tick, 60e3).unref(); setInterval(tick, 24 * 3600e3).unref(); };

// lecturers with a bio, and approved written testimonies: shown in the app and on the public pages search engines read
export const facultyList = () => all("SELECT u.id,u.name,u.bio,(SELECT GROUP_CONCAT(p.title,'|') FROM staff_programs sp JOIN programs p ON p.id=sp.program_id WHERE sp.user_id=u.id) AS programmes FROM users u WHERE u.role='lecturer' AND u.active=1 AND u.bio<>'' ORDER BY u.name").map(x => ({id: x.id, name: x.name, bio: x.bio, programmes: x.programmes ? x.programmes.split('|') : []}));
export const testimonyList = () => all("SELECT id,name,role_text,church,quote FROM testimonies WHERE status='approved' ORDER BY approved_at DESC,id DESC LIMIT 60");
export default function (r) {
  // ---- free preview lesson: shows a sample course outline, nothing that needs login ----
  r('GET', 'preview/:id', null, c => {
    const p = get('SELECT id,title,level,fee FROM programs WHERE id=? AND active=1', Number(c.p[0])); if (!p) bad('Not found', 404);
    const mods = all("SELECT id,pos,title,notes FROM modules WHERE program_id=? AND preview=1 AND notes<>'' ORDER BY pos LIMIT 3", p.id);
    return {programme: p, modules: mods};
  });

  // ---- faculty ----
  r('GET', 'faculty', null, () => facultyList());

  // ---- testimonies: a graduate writes one, an admin approves it before it shows ----
  r('GET', 'testimonies', null, () => testimonyList());
  r('POST', 'testimonies', 'any', c => {
    throttle('ts:' + c.u.id, 3, 24 * 3600e3);
    const quote = v(c.b.quote, 1200); if (quote.length < 20) bad('Please write a few sentences');
    if (!(c.b.consent === true || c.b.consent === 'on' || c.b.consent === '1')) bad('Please tick the box to allow us to share your words');
    if (!get('SELECT 1 FROM enrollments WHERE user_id=?', c.u.id)) bad('Testimonies come from students and graduates');
    run('INSERT INTO testimonies(user_id,name,role_text,church,quote) VALUES(?,?,?,?,?)', c.u.id, v(c.b.name, 100) || c.u.name, v(c.b.role_text, 100), v(c.b.church, 100) || c.u.church || '', quote);
    return {ok: true};
  });
  r('GET', 'admin/testimonies', ADMIN, () => all('SELECT * FROM testimonies ORDER BY (status=\'pending\') DESC,id DESC LIMIT 200'));
  r('POST', 'admin/testimonies', ADMIN, c => {
    const quote = v(c.b.quote, 1200); if (quote.length < 10 || !v(c.b.name, 100)) bad('Name and testimony are required');
    run("INSERT INTO testimonies(user_id,name,role_text,church,quote,status,approved_at) VALUES(0,?,?,?,?,'approved',?)", v(c.b.name, 100), v(c.b.role_text, 100), v(c.b.church, 100), quote, now());
    audit(c.u.id, 'testimony-add', ''); return {ok: true};
  });
  r('POST', 'admin/testimonies/:id/decide', ADMIN, c => {
    const t = get('SELECT * FROM testimonies WHERE id=?', Number(c.p[0])); if (!t) bad('Not found', 404);
    if (c.b.status === 'approved') run("UPDATE testimonies SET status='approved',approved_at=? WHERE id=?", now(), t.id);
    else if (c.b.status === 'deleted') run('DELETE FROM testimonies WHERE id=?', t.id);
    else bad('Choose approve or delete');
    audit(c.u.id, 'testimony-' + c.b.status, 'id:' + t.id); return {ok: true};
  });

  // ---- request information (leads) ----
  r('POST', 'request-info', null, async c => {
    throttle('ri:' + c.ip, 5, 3600e3); botCheck(c); await humanCheck(c);
    if (!hit('ri:*', 100, 3600e3)) bad('We are receiving a lot of requests right now. Please try again in an hour.', 429);
    const email = v(c.b.email, 200).toLowerCase(), name = v(c.b.name, 100); if (!isEmail(email) || !name) bad('Name and email are required');
    if (!(c.b.consent === true || c.b.consent === 'on' || c.b.consent === '1')) bad('Please tick the box so we may reply to you');
    const prog = c.b.program_id ? get('SELECT title FROM programs WHERE id=?', Number(c.b.program_id)) : null;
    const body = ['REQUEST FOR INFORMATION', `Programme: ${prog ? prog.title : 'not sure yet'}`, `Church: ${v(c.b.church, 120) || '-'}`, `Role: ${v(c.b.role_text, 120) || '-'}`, `Phone / WhatsApp: ${v(c.b.phone, 40) || '-'}`, `Question: ${v(c.b.question, 1500) || '-'}`].join('\n');
    run('INSERT INTO messages(name,email,body) VALUES(?,?,?)', name, email, body);
    leadFromForm({name, email, phone: v(c.b.phone, 40), church: v(c.b.church, 120), about: [prog && 'Asked about ' + prog.title + '.', v(c.b.role_text, 120) && 'Role: ' + v(c.b.role_text, 120) + '.', v(c.b.question, 400)].filter(Boolean).join(' ')}); // Admin > Leads
    if (mailOk(email)) notify({name, email}, 'We received your request', `Peace, ${callName({name})}. Thank you for your interest in Church Workers Academy. We have your request and will reply soon.\n\nWe train the people who serve the local Church: workers, ministry leaders and Pastors. The teaching is biblical, practical and online.\n\nWhile you wait, you can read the programmes and apply any time. Not sure yet? Our free course, Introduction to Serving in the Local Church, is a good place to begin: ${BASE}/#free`, {text: 'See programmes', url: BASE + '/#programmes'});
    return {ok: true};
  });

  // ---- a single news post ----

  // ---- next steps up the pathway for a graduate ----
  r('GET', 'learn/next', 'any', c => all(`SELECT DISTINCT p.id,p.title,p.level,p.fee,p.duration FROM programs p JOIN enrollments e ON e.program_id=p.prereq_id AND e.user_id=? AND e.status='completed' WHERE p.active=1 AND NOT EXISTS(SELECT 1 FROM enrollments x WHERE x.user_id=? AND x.program_id=p.id AND x.status IN ('active','pending_payment','completed')) ORDER BY p.pos`, c.u.id, c.u.id));

  // ---- shareable digital badge (SVG) for a valid certificate ----
  r('GET', 'badge/:s', null, c => {
    const s = String(c.p[0] || '').replace(/\.svg$/i, '').toUpperCase();
    const cert = get("SELECT c.serial,c.issued,u.name,p.title,p.level FROM certificates c JOIN users u ON u.id=c.user_id JOIN programs p ON p.id=c.program_id WHERE c.serial=? AND c.status='valid'", s); if (!cert) bad('Not found', 404);
    const wrap = (t, n) => { const w = String(t).split(' '), L = []; let cur = ''; for (const x of w) { if ((cur + ' ' + x).trim().length > n && cur) { L.push(cur); cur = x; } else cur = (cur + ' ' + x).trim(); } if (cur) L.push(cur); return L.slice(0, 3); };
    const lines = wrap(cert.title, 26).map((t, i) => `<text x="200" y="${178 + i * 26}" text-anchor="middle" font-size="22" font-weight="700" fill="#fff">${esc(t)}</text>`).join('');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400" font-family="Georgia,serif"><circle cx="200" cy="200" r="190" fill="#0b4a8f"/><circle cx="200" cy="200" r="176" fill="none" stroke="#e8c15a" stroke-width="3"/><text x="200" y="92" text-anchor="middle" font-size="15" letter-spacing="3" fill="#e8c15a">CHURCH WORKERS ACADEMY</text><text x="200" y="128" text-anchor="middle" font-size="13" fill="#cfe0f5" letter-spacing="2">${esc(String(cert.level).toUpperCase())}</text>${lines}<text x="200" y="285" text-anchor="middle" font-size="18" fill="#e8c15a">${esc(cert.name)}</text><text x="200" y="316" text-anchor="middle" font-size="12" fill="#cfe0f5">Issued ${esc(String(cert.issued || '').slice(0, 10))}</text><text x="200" y="338" text-anchor="middle" font-size="12" fill="#cfe0f5">${esc(cert.serial)}</text></svg>`;
    return new Raw({type: 'image/svg+xml', body: svg, headers: {'Cache-Control': 'public, max-age=3600'}});
  });

  // ---- mentors (class leaders) ----
  r('POST', 'admin/enrollments/:id/mentor', ADMIN, c => {
    const e = get('SELECT * FROM enrollments WHERE id=?', Number(c.p[0])); if (!e) bad('Not found', 404);
    const mid = c.b.mentor_id ? Number(c.b.mentor_id) : null;
    if (mid && !mentorOf(mid)) bad('Choose a lecturer or admin');
    run('UPDATE enrollments SET mentor_id=? WHERE id=?', mid, e.id);
    if (mid) { const m = mentorOf(mid), s = get('SELECT id,name,email FROM users WHERE id=?', e.user_id); notify(s, 'Your class leader', `${m.name} has been assigned to walk with you through your studies. Reach out any time you need help.`, {text: 'Open my classes', url: BASE + '/#learn'}); }
    audit(c.u.id, 'mentor', 'enr:' + e.id, String(mid || '')); return {ok: true};
  });
  r('GET', 'staff/mentees', STAFF, c => all("SELECT e.id,e.user_id,e.program_id,e.activated,e.status,u.name,u.email,p.title FROM enrollments e JOIN users u ON u.id=e.user_id JOIN programs p ON p.id=e.program_id WHERE e.mentor_id=? AND e.status='active' ORDER BY u.name", c.u.id).map(e => { const pr = progressOf(e.id, e.program_id); return {...e, ...pr, pace: paceOf(e, pr.total, pr.done)}; }));
  r('POST', 'staff/modules/:id/preview', STAFF, c => {
    const m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); if (!m) bad('Not found', 404);
    if (!canProg(c.u, m.program_id)) bad('This is not open to your account. If you think it should be, please contact the school.', 403);
    run('UPDATE modules SET preview=? WHERE id=?', c.b.preview ? 1 : 0, m.id); return {ok: true};
  });
  r('GET', 'staff/behind', STAFF, c => {
    const rows = all(`SELECT e.*,u.name,u.email,p.title FROM enrollments e JOIN users u ON u.id=e.user_id JOIN programs p ON p.id=e.program_id WHERE e.status='active'${c.u.role === 'admin' ? '' : ' AND (e.mentor_id=? OR e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?))'} ORDER BY e.id DESC LIMIT 1500`, ...(c.u.role === 'admin' ? [] : [c.u.id, c.u.id]));
    return rows.map(e => { const pr = progressOf(e.id, e.program_id); return {id: e.id, user_id: e.user_id, name: e.name, email: e.email, title: e.title, ...pr, pace: paceOf(e, pr.total, pr.done)}; }).filter(x => x.pace && x.pace.state === 'behind').slice(0, 200);
  });
}
