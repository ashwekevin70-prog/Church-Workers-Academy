// Academic administration and the student dashboard: faculty and departments, deferred examinations, academic probation,
// graduation eligibility, lecturer workload, refunds and backups. The Academy is self-paced: there are no semesters or sessions,
// students are registered for every course of their programme, and results appear straight after each exam.
import {get, all, run, tx} from '../lib/db.js';
import {bad, v, intOr, now, BASE, audit, setSetting, setting, callName, money} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {courseScore, moduleBlock, progressOf, tryIssue, transcriptData, paystackOn, ps, examLive, assignmentsOf} from '../lib/domain.js';
import {runState, runLabel} from '../lib/runs.js';
import {standingReqs, rulesOn, rulesAccepted} from '../lib/standing.js';
import {paceOf, planOf, windowOf} from './growth.js';
import {cached, bust} from './auth.js';
import {backupStatus, dailyBackup, weeklyRestoreTest} from '../lib/backup.js';
import {lcOn, courseChecks, isProject} from '../lib/checks.js';

// The one thing a student should do next in a programme, in plain words, with the button that takes them there.
// c: the courses in order with done and target (finish-by date). Returns {text, href, button, course, by, wait}.
export function nextStep(e, prog, courses) {
  const c = courses.find(x => !x.done);
  if (!c) return {text: 'Every course is done. See below what is left before you graduate.', href: '#course/' + e.id, button: 'See my programme'};
  const m = get('SELECT * FROM modules WHERE id=?', c.id), base = {course: c.title, by: c.target || null}, here = `#course/${e.id}/${c.id}`;
  if (lcOn(prog)) {
    const k = courseChecks(e, m);
    if (k.closed) return {...base, text: 'Your study days have ended. What you finished is kept. Contact the school if you need more time.', href: '#contact', button: 'Contact the school'};
    const h = k.handouts.find(x => !x.read);
    if (h && h.opened) return {...base, text: `Finish reading "${h.title}"`, href: '#handout/' + h.id, button: 'Continue reading'};
    if (h && h.can_open) return {...base, text: `Read "${h.title}"`, href: '#handout/' + h.id, button: 'Start reading'};
    if (h) return {...base, text: h.why, href: null, wait: true};
    const r = k.handouts.find(x => !x.response || x.response === 'not_done');
    if (r) return {...base, text: r.response === 'not_done' ? `Your tutor asked you to write your daily response for "${r.title}" again` : `Write your daily response for "${r.title}"`, href: '#handout/' + r.id, button: 'Write my response'};
  }
  const why = moduleBlock(e, m, prog);
  if (!why) return {...base, text: `Everything for this course is done. Finish it to move on.`, href: here, button: 'Finish the course'};
  if (/reflection/i.test(why)) return {...base, text: why, href: here, button: /waiting/i.test(why) ? 'Open the course' : 'Send my reflection'};
  if (/^Take the exam|^Pass the exam/.test(why)) return {...base, text: `Take the exam for ${c.title}`, href: here, button: 'Go to the exam'};
  if (/Retake the exam/.test(why)) return {...base, text: why, href: here, button: 'Go to the exam'};
  if (/assignment/i.test(why)) return {...base, text: why, href: here, button: /waiting/i.test(why) ? 'Open the course' : 'Go to the assignment'};
  return {...base, text: why, href: here, button: 'Open the course'};
}

const ADMIN = ['admin'], DIR = ['director', 'admin'], STAFF = ['lecturer', 'admin'];
const date = (x, label) => { const s = v(x, 10); if (s && !/^\d{4}-\d{2}-\d{2}$/.test(s)) bad(`${label} must be a date`); return s; };

// ---------- graduation eligibility: exactly what is still needed ----------
export function graduationStatus(e) {
  const prog = get('SELECT * FROM programs WHERE id=?', e.program_id), mods = all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', e.program_id);
  const done = new Set(all('SELECT module_id FROM progress WHERE enrollment_id=?', e.id).map(x => Number(x.module_id)));
  const todo = mods.filter(m => !done.has(m.id)).map(m => ({id: m.id, title: m.title, why: moduleBlock(e, m, prog) || 'Mark it complete'}));
  const cert = get('SELECT status FROM certificates WHERE enrollment_id=?', e.id);
  const reqs = [
    {key: 'courses', label: `Complete every course (${done.size} of ${mods.length} done)`, met: mods.length > 0 && todo.length === 0},
    ...(prog.fee > 0 ? [{key: 'tuition', label: e.amount_paid >= e.amount_due ? 'Tuition paid in full' : `Clear the tuition balance of ${e.amount_due - e.amount_paid}`, met: e.amount_paid >= e.amount_due}] : []),
    {key: 'standing', label: 'Admission in good standing', met: e.status !== 'revoked' && !(cert && cert.status === 'denied')},
    {key: 'probation', label: e.probation ? 'Academic probation must be lifted' : 'Not on academic probation', met: !e.probation}, ...standingReqs(e, prog)];
  return {eligible: e.status === 'completed' || reqs.every(r => r.met), graduated: e.status === 'completed' || !!(cert && cert.status === 'valid'), requirements: reqs, remaining_courses: todo};
}

// ---------- the student dashboard ----------
const longDate = d => { const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z'); return isNaN(t) ? String(d) : t.toLocaleDateString('en-GB', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}); };
export function dashboardFor(uid) {
  const u = get('SELECT id,name,known_as,student_no FROM users WHERE id=?', uid);
  const tr = transcriptData(uid), trBy = Object.fromEntries(tr.items.map(i => [i.id, i]));
  const enrs = all("SELECT e.*,p.title,p.level,p.pass_mark,p.grading,p.department_id FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.user_id=? AND e.status IN ('active','completed','pending_payment') ORDER BY (e.status='active') DESC,e.id DESC", uid);
  const programmes = enrs.map(e => {
    const pr = progressOf(e.id, e.program_id), item = trBy[e.id];
    const dep = e.department_id ? get('SELECT d.name,f.name AS faculty FROM departments d JOIN faculties f ON f.id=d.faculty_id WHERE d.id=?', e.department_id) : null;
    const mods = all('SELECT id,pos,title,term,credits FROM modules WHERE program_id=? ORDER BY pos', e.program_id);
    const open = e.status === 'active', pending = [], examsOpen = [];
    const courses = mods.map(m => {
      const tm = item && item.modules.find(x => x.id === m.id), done = !!(tm && tm.done_at);
      if (open && !done) { const cs0 = courseScore(e.id, m, e); if (cs0.exam == null && cs0.exam_max) examsOpen.push(m.title); }
      if (open && !done) for (const a of courseScore(e.id, m, e).items) if (a.best == null) pending.push({module: m.title, no: a.no, title: a.title, marks: a.marks, state: a.pending ? 'waiting' : 'todo'});
      return {id: m.id, pos: m.pos, title: m.title, credits: m.credits, done, score: tm ? tm.score : null, grade: tm ? tm.grade : null};
    });
    // the study plan: the day each course should be finished by, spread over the 21-day intake
    const plan = e.status === 'active' ? planOf(e, mods.length) : []; courses.forEach((c, i) => { c.target = plan[i] || null; });
    // the one thing the student should do next
    let next = null; const rs = runState(e);
    if (e.status === 'pending_payment') next = {text: 'Pay your tuition to confirm your place', href: '#pay/' + e.id, button: 'Pay my tuition'};
    else if (e.status === 'active' && rs.state === 'before') next = {text: `Your lessons open on ${longDate(e.run_start)}. Until then, read the Student Rules and get to know the portal.`, href: null, wait: true};
    else if (e.status === 'active' && rs.state === 'ended') next = {text: 'Your intake has ended. Ask the school to move you to a later intake.', href: '#contact', button: 'Contact the school'};
    else if (e.status === 'active') next = nextStep(e, get('SELECT * FROM programs WHERE id=?', e.program_id), courses);
    const latest = courses.filter(c => c.done && c.grade).slice(-5).reverse();
    return {enrollment_id: e.id, title: e.title, level: e.level, status: e.status, department: dep && dep.name, faculty: dep && dep.faculty, attempt: e.attempt, run_start: e.run_start, run_end: e.run_end, run: runState(e), run_label: e.run_start ? runLabel(e.run_start, e.run_end) : '',
      own_plan: e.status === 'active' ? (w => w && w.own ? {start: w.start, end: w.end, days: w.days, closes: w.closes} : null)(windowOf(e)) : null,
      progress: {done: pr.done, total: pr.total, pct: pr.total ? Math.round(pr.done / pr.total * 100) : 0, remaining: pr.total - pr.done},
      courses, next_action: next, assignments_pending: pending.slice(0, 10), assignments_waiting: pending.filter(p => p.state === 'waiting').length, assignments_todo: pending.filter(p => p.state === 'todo').length,
      exams_open: examsOpen, latest_results: latest, gpa: item ? item.gpa : null, credits: item ? item.credits : 0, classification: item ? item.classification : null,
      graduation: open || e.status === 'completed' ? graduationStatus(e) : null, probation: !!e.probation, probation_note: e.probation ? e.probation_note : '',
      pace: open ? paceOf(e, pr.total, pr.done) : null, balance: Math.max(0, e.amount_due - e.amount_paid), deferments: all('SELECT d.id,d.status,d.new_date,d.note,m.title AS course FROM deferments d JOIN modules m ON m.id=d.module_id WHERE d.enrollment_id=? ORDER BY d.id DESC LIMIT 5', e.id)};
  });
  return {name: u.name, call: callName(u), student_no: u.student_no, cgpa: tr.cgpa, programmes, rules_pending: rulesOn() && !rulesAccepted(uid)};
}

// ---------- the public academic structure ----------
export function structureOut() {
  return {faculties: all('SELECT id,name,description FROM faculties ORDER BY pos,id').map(f => ({...f, departments: all('SELECT id,name,description FROM departments WHERE faculty_id=? ORDER BY pos,id', f.id).map(d => ({...d, programmes: all('SELECT id,title,level,duration FROM programs WHERE department_id=? AND active=1 ORDER BY pos,id', d.id).map(p => ({...p, courses: get('SELECT COUNT(*) AS n FROM modules WHERE program_id=?', p.id).n}))}))})),};
}
// The refund window is counted from registration, which is complete when the tuition is paid. Default: 24 hours.
export const refundHours = () => intOr(setting('refund_hours', '24'), 24, 0, 24 * 90);

export default function (r) {
  r('GET', 'structure', null, () => cached('structure', 30000, structureOut));
  r('GET', 'learn/dashboard', 'any', c => { if (c.u.role !== 'student') bad('The dashboard is for students', 403); return dashboardFor(c.u.id); });

  // ----- deferred examinations -----
  r('POST', 'learn/deferment', 'any', c => {
    const e = get("SELECT * FROM enrollments WHERE id=? AND user_id=? AND status='active'", Number(c.b.enrollment_id), c.u.id); if (!e) bad('You have no active place here', 404);
    const m = get('SELECT id,title FROM modules WHERE id=? AND program_id=?', Number(c.b.module_id), e.program_id); if (!m) bad('Choose a course');
    const reason = v(c.b.reason, 2000); if (reason.length < 15) bad('Please explain the reason in a few sentences');
    if (get("SELECT 1 AS ok FROM deferments WHERE enrollment_id=? AND module_id=? AND status='pending'", e.id, m.id)) bad('You already asked to defer this exam. We will reply soon.', 409);
    const id = Number(run('INSERT INTO deferments(user_id,enrollment_id,module_id,reason) VALUES(?,?,?,?)', c.u.id, e.id, m.id, reason).lastInsertRowid);
    for (const a of all("SELECT id,name,email FROM users WHERE role='admin' AND active=1")) notify(a, 'Request to defer an exam', `${c.u.name} asked to defer the exam for ${m.title}:\n\n${reason}`, {text: 'Review it', url: BASE + '/#academic'});
    return {id};
  });
  r('GET', 'admin/deferments', ADMIN, () => all("SELECT d.id,d.status,d.reason,d.new_date,d.note,d.created,u.name,u.email,m.title AS course FROM deferments d JOIN users u ON u.id=d.user_id JOIN modules m ON m.id=d.module_id ORDER BY (d.status='pending') DESC,d.id DESC LIMIT 100"));
  r('POST', 'admin/deferments/:id/decide', ADMIN, c => {
    const d = get("SELECT * FROM deferments WHERE id=? AND status='pending'", Number(c.p[0])); if (!d) bad('Not found or already decided', 404);
    const ok = c.b.status === 'approved'; if (!ok && c.b.status !== 'declined') bad('Choose approve or decline');
    const nd = date(c.b.new_date, 'The new date'), note = v(c.b.note, 500); if (ok && !nd) bad('Give the new date for the exam');
    run('UPDATE deferments SET status=?,new_date=?,note=?,decided_at=? WHERE id=?', ok ? 'approved' : 'declined', nd, note, now(), d.id);
    const u = get('SELECT id,name,email FROM users WHERE id=?', d.user_id), m = get('SELECT title FROM modules WHERE id=?', d.module_id);
    notify(u, ok ? 'Your deferred examination is approved' : 'About your deferment request', ok ? `Your exam for ${m.title} is deferred. You may take it until ${nd}. This does not use up an attempt.${note ? '\n\n' + note : ''}` : `We could not approve your request to defer the exam for ${m.title}.${note ? '\n\n' + note : ''}\n\nYou may appeal under the Complaints and Appeals Policy.`, {text: 'Open my dashboard', url: BASE + '/#dashboard'});
    audit(c.u.id, 'deferment-' + c.b.status, 'def:' + d.id, note); return {ok: true};
  });

  // ----- academic probation -----
  r('POST', 'admin/enrollments/:id/probation', ADMIN, c => {
    const e = get('SELECT * FROM enrollments WHERE id=?', Number(c.p[0])); if (!e) bad('Not found', 404);
    const on = !!c.b.on, note = v(c.b.note, 1000); if (on && note.length < 10) bad('Tell the student why, and what they must do');
    run('UPDATE enrollments SET probation=?,probation_note=? WHERE id=?', +on, on ? note : '', e.id);
    const u = get('SELECT id,name,email FROM users WHERE id=?', e.user_id), p = get('SELECT title FROM programs WHERE id=?', e.program_id);
    notify(u, on ? 'You have been placed on academic probation' : 'Your academic probation has been lifted', on ? `You are on academic probation in ${p.title}. You keep your place and your access.\n\nWhy, and what you must do:\n${note}\n\nSee the Academic Regulations. You may appeal under the Complaints and Appeals Policy.` : `Your academic probation in ${p.title} has been lifted.`, {text: 'Open my dashboard', url: BASE + '/#dashboard'});
    if (!on) { try { tryIssue(e.id); } catch {} }
    audit(c.u.id, on ? 'probation-on' : 'probation-off', 'enr:' + e.id, note); return {ok: true};
  });
  r('GET', 'admin/probation', DIR, () => all("SELECT e.id,e.probation_note,u.name,p.title FROM enrollments e JOIN users u ON u.id=e.user_id JOIN programs p ON p.id=e.program_id WHERE e.probation=1 ORDER BY e.id DESC"));

  // ----- graduation eligibility (admin and director) -----
  r('GET', 'admin/eligibility', DIR, () => all("SELECT e.*,u.name,p.title FROM enrollments e JOIN users u ON u.id=e.user_id JOIN programs p ON p.id=e.program_id WHERE e.status='active' ORDER BY e.id DESC LIMIT 400").map(e => { const g = graduationStatus(e), pr = progressOf(e.id, e.program_id); return {id: e.id, name: e.name, title: e.title, done: pr.done, total: pr.total, eligible: g.eligible, missing: g.requirements.filter(x => !x.met).map(x => x.label)}; }).sort((a, b) => b.eligible - a.eligible || (b.done / (b.total || 1)) - (a.done / (a.total || 1))));

  // ----- the academic set-up screen -----
  r('GET', 'admin/academic', ADMIN, () => ({
    structure: structureOut(), departments: all('SELECT d.id,d.name,f.name AS faculty FROM departments d JOIN faculties f ON f.id=d.faculty_id ORDER BY f.pos,d.pos'),
    programmes: all('SELECT id,title,level,department_id FROM programs ORDER BY pos,id'), modules: all('SELECT m.id,m.title,p.title AS programme FROM modules m JOIN programs p ON p.id=m.program_id ORDER BY p.pos,m.pos'),
    settings: {refund_hours: String(refundHours())},
    lecturers: all("SELECT id,name FROM users WHERE role='lecturer' AND active=1 ORDER BY name")}));
  const touch = () => bust();
  r('POST', 'admin/faculties', ADMIN, c => { const n = v(c.b.name, 120); if (n.length < 3) bad('Give the faculty a name'); const id = Number(run('INSERT INTO faculties(name,description,pos) VALUES(?,?,?)', n, v(c.b.description, 400), (get('SELECT MAX(pos) AS p FROM faculties').p || 0) + 1).lastInsertRowid); audit(c.u.id, 'faculty-add', 'fac:' + id, n); touch(); return {id}; });
  r('PUT', 'admin/faculties/:id', ADMIN, c => { const n = v(c.b.name, 120); if (n.length < 3) bad('Give the faculty a name'); run('UPDATE faculties SET name=?,description=? WHERE id=?', n, v(c.b.description, 400), Number(c.p[0])); touch(); return {ok: true}; });
  r('POST', 'admin/departments', ADMIN, c => { const n = v(c.b.name, 120); if (n.length < 3) bad('Give the department a name'); if (!get('SELECT 1 AS ok FROM faculties WHERE id=?', Number(c.b.faculty_id))) bad('Choose a faculty'); const id = Number(run('INSERT INTO departments(faculty_id,name,description,pos) VALUES(?,?,?,?)', Number(c.b.faculty_id), n, v(c.b.description, 400), (get('SELECT MAX(pos) AS p FROM departments').p || 0) + 1).lastInsertRowid); audit(c.u.id, 'department-add', 'dep:' + id, n); touch(); return {id}; });
  r('PUT', 'admin/departments/:id', ADMIN, c => { const n = v(c.b.name, 120); if (n.length < 3) bad('Give the department a name'); run('UPDATE departments SET name=?,description=? WHERE id=?', n, v(c.b.description, 400), Number(c.p[0])); touch(); return {ok: true}; });
  r('PUT', 'admin/programs/:id/department', ADMIN, c => { const d = c.b.department_id ? Number(c.b.department_id) : null; if (d && !get('SELECT 1 AS ok FROM departments WHERE id=?', d)) bad('Choose a department'); run('UPDATE programs SET department_id=? WHERE id=?', d, Number(c.p[0])); audit(c.u.id, 'programme-department', 'prog:' + c.p[0], String(d)); touch(); return {ok: true}; });

  // ----- refunds -----
  r('PUT', 'admin/academic-settings', ADMIN, c => { setSetting('refund_hours', String(intOr(c.b.refund_hours, 24, 0, 24 * 90))); audit(c.u.id, 'refund-window', '', String(c.b.refund_hours)); return {ok: true}; });
  const refundCheck = p => {
    if (!p) bad('Payment not found', 404);
    if (p.status !== 'paid') return {ok: false, why: p.status === 'refunded' ? 'Already refunded' : 'Only a paid payment can be refunded'};
    if (!p.enrollment_id) return {ok: false, why: 'This is not a tuition payment (donations and store orders are handled by hand)'};
    const hours = refundHours(), t = String(p.paid_at || p.created), age = (Date.now() - new Date(t.replace(' ', 'T') + (/[zZ]|\+/.test(t) ? '' : 'Z')).getTime()) / 36e5;
    const ok = age <= hours;
    return {ok, why: ok ? `Within the ${hours}-hour refund window (registered ${Math.floor(age)} hours ago)` : `Outside the refund policy: registered ${age < 48 ? Math.floor(age) + ' hours' : Math.floor(age / 24) + ' days'} ago and the window is ${hours} hours`, hours};
  };
  r('GET', 'admin/payments/:id/refund-check', ADMIN, c => refundCheck(get('SELECT * FROM payments WHERE id=?', Number(c.p[0]))));
  r('POST', 'admin/payments/:id/refund', ADMIN, async c => {
    const p = get('SELECT * FROM payments WHERE id=?', Number(c.p[0])), chk = refundCheck(p);
    if (p.status !== 'paid' || !p.enrollment_id) bad(chk.why, 409);
    const reason = v(c.b.reason, 500); if (reason.length < 5) bad('Write the reason for the refund');
    if (!chk.ok && !c.b.override) bad(chk.why + '. Tick the override box if you still want to refund it.', 409);
    let mode = 'manual';
    if (p.provider === 'paystack' && paystackOn()) {
      const j = await ps('/refund', {method: 'POST', body: JSON.stringify({transaction: p.ref, merchant_note: reason.slice(0, 200)})});
      if (!j.status) bad('Paystack did not accept the refund: ' + (j.message || 'unknown error') + '. Nothing was changed.', 502);
      mode = 'paystack';
    }
    tx(() => {
      run('INSERT INTO refunds(payment_id,amount,reason,mode,by_user) VALUES(?,?,?,?,?)', p.id, p.amount, reason, mode, c.u.id);
      run("UPDATE payments SET status='refunded',refunded=? WHERE id=?", p.amount, p.id);
      const e = get('SELECT * FROM enrollments WHERE id=?', p.enrollment_id), paid = Math.max(0, e.amount_paid - p.amount);
      run('UPDATE enrollments SET amount_paid=?,status=? WHERE id=?', paid, e.status === 'active' && paid < e.amount_due ? 'withdrawn' : e.status, e.id);
    });
    const u = get('SELECT id,name,email FROM users WHERE id=?', p.user_id);
    if (u) notify(u, 'Your refund', `We have refunded ${money(p.amount)} for your tuition.${mode === 'paystack' ? ' It goes back to the card or bank account you paid with. Your bank may take a few days to show it.' : ' We will send it to you by bank transfer. Please reply to this email with your account details if we have not contacted you.'}\n\nYour place has been closed. You are welcome to apply again at any time.`);
    audit(c.u.id, 'refund', 'pay:' + p.id, `${p.amount} ${mode} ${reason}`); bust(); return {ok: true, mode};
  });
  r('GET', 'admin/refunds', ADMIN, () => all('SELECT f.id,f.amount,f.reason,f.mode,f.created,p.ref,u.name FROM refunds f JOIN payments p ON p.id=f.payment_id LEFT JOIN users u ON u.id=p.user_id ORDER BY f.id DESC LIMIT 100'));

  // ----- backups: status, and run now -----
  r('GET', 'admin/backup-status', ADMIN, () => backupStatus());
  r('POST', 'admin/backup-run', ADMIN, async c => { await dailyBackup(); if (c.b.test) await weeklyRestoreTest(); audit(c.u.id, 'backup-run', '', c.b.test ? 'with restore test' : ''); return backupStatus(); });

  // ----- course readiness: what each course still needs before it should be opened to students -----
  r('GET', 'admin/readiness', DIR, () => {
    const out = all('SELECT m.*,p.title AS programme,p.grading,p.id AS pid,p.active FROM modules m JOIN programs p ON p.id=m.program_id ORDER BY p.pos,p.id,m.pos').map(m => {
      const prog = get('SELECT * FROM programs WHERE id=?', m.pid), asg = assignmentsOf(m, prog).length, hasTeaching = !!(m.handout_file || (m.handout_text || '').length > 500);
      const checks = {teaching: hasTeaching, objectives: (m.notes || '').length > 80, assignments: prog.grading === 'exam_only' || asg > 0, exam: examLive(m) || isProject(m), approved: !m.quiz || m.exam_src === 'manual' || !!m.exam_ok};
      const missing = [!checks.teaching && 'teaching handout', !checks.objectives && 'course description and objectives', !checks.assignments && 'practical assignment', !m.quiz ? !isProject(m) && 'exam' : !checks.approved && 'exam approval'].filter(Boolean);
      return {id: m.id, programme: m.programme, title: m.title, ready: missing.length === 0, missing, checks};
    });
    return {total: out.length, ready: out.filter(x => x.ready).length, courses: out};
  });

  // ----- lecturer workload allocation -----
  r('POST', 'admin/workload', ADMIN, c => {
    const u = get("SELECT id FROM users WHERE id=? AND role='lecturer'", Number(c.b.user_id)), m = get('SELECT id,program_id FROM modules WHERE id=?', Number(c.b.module_id)); if (!u || !m) bad('Choose a lecturer and a course');
    run('INSERT OR IGNORE INTO course_lecturers(module_id,user_id) VALUES(?,?)', m.id, u.id);
    run('INSERT OR IGNORE INTO staff_programs(user_id,program_id) VALUES(?,?)', u.id, m.program_id); // a lecturer must be on the programme to see its students
    audit(c.u.id, 'workload-add', 'mod:' + m.id, 'user:' + u.id); return {ok: true};
  });
  r('DELETE', 'admin/workload/:id/:id', ADMIN, c => { run('DELETE FROM course_lecturers WHERE user_id=? AND module_id=?', Number(c.p[0]), Number(c.p[1])); return {ok: true}; });
  r('GET', 'admin/workload', DIR, () => all("SELECT id,name FROM users WHERE role='lecturer' AND active=1 ORDER BY name").map(u => {
    const mods = all('SELECT m.id,m.title,p.title AS programme,(SELECT COUNT(*) FROM enrollments e WHERE e.program_id=m.program_id AND e.status=\'active\') AS students,(SELECT COUNT(*) FROM submissions s WHERE s.module_id=m.id AND s.score IS NULL) AS to_grade FROM course_lecturers cl JOIN modules m ON m.id=cl.module_id JOIN programs p ON p.id=m.program_id WHERE cl.user_id=? ORDER BY p.pos,m.pos', u.id);
    return {...u, courses: mods, students: mods.reduce((t, m) => t + m.students, 0), to_grade: mods.reduce((t, m) => t + m.to_grade, 0), programmes: get('SELECT COUNT(*) AS n FROM staff_programs WHERE user_id=?', u.id).n,
      graded_30d: get("SELECT COUNT(*) AS n FROM submissions WHERE graded_by=? AND graded_at >= datetime('now','-30 days')", u.id).n};
  }));
}
