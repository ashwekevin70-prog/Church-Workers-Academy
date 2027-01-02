import fs from 'node:fs';
import crypto from 'node:crypto';
import {standingOk} from './standing.js';
import {get, all, run, tx} from './db.js';
import {bad, now, rid, setting, setSetting, BASE, PROD, money, CURRENCY, audit} from './core.js';
import {notify} from './mail.js';
import {pitchMail} from './words.js';
import {logEvent} from './activity.js';
import {openFrom, openUntil, runState, runLabel, classesLine, upcomingRuns, todayISO, runFor, addDays} from './runs.js';
import {lcBlock, LC, isProject} from './checks.js';

// other modules register themselves here
export const hooks = {};

// ---------- access ----------
// A graduate keeps their materials. A student in an intake can open classes only while the intake is open (a place with no run, such as the free course, has no limit).
export const hasAccess = (uid, pid) => !!get("SELECT 1 AS ok FROM enrollments WHERE user_id=? AND program_id=? AND (status='completed' OR (status='active' AND (run_start IS NULL OR (run_start<=? AND run_end>=?))))", uid, pid, openFrom(), openUntil());
// the student's active place for work that must be done inside the intake: assignments, exams and the rest. Says why when there is none.
export function activeEnr(uid, pid) {
  const e = get("SELECT * FROM enrollments WHERE user_id=? AND program_id=? AND status='active' ORDER BY id DESC", uid, pid); if (!e) bad('You do not have an active place in this programme', 403);
  const s = runState(e); if (s.state === 'before') bad(`Your intake has not started. Lessons open on ${runLabel(e.run_start, e.run_end).split(' to ')[0]}.`, 403);
  if (s.state === 'ended') bad('Your intake has ended. Ask the school to move you to a later intake, or join the next one.', 403);
  return e;
}
export const isAlumni = uid => !!get("SELECT 1 AS ok FROM certificates WHERE user_id=? AND status='valid'", uid);
export const isStudent = uid => !!get("SELECT 1 AS ok FROM enrollments WHERE user_id=? AND status='active'", uid);
export const staffIds = u => all('SELECT program_id FROM staff_programs WHERE user_id=?', u.id).map(x => Number(x.program_id));
export const canProg = (u, pid) => u.role === 'admin' || u.role === 'director' || (u.role === 'lecturer' && !!get('SELECT 1 AS ok FROM staff_programs WHERE user_id=? AND program_id=?', u.id, pid));
// the column name is always a literal written in the code that calls this, and the ids are forced to whole numbers here
export function scope(u, col) { if (u.role === 'admin' || u.role === 'director') return ''; const ids = staffIds(u).map(Number).filter(Number.isSafeInteger); return ids.length ? ` AND ${col} IN (${ids.join(',')})` : ' AND 0'; }

// ---------- fees ----------
export function feeFor(uid, prog) {
  const pct = Math.min(100, Math.max(1, Number(setting('repeat_percent', '75'))));
  const rep = get("SELECT 1 AS ok FROM enrollments WHERE user_id=? AND program_id=? AND status='repeat'", uid, prog.id);
  return rep ? Math.ceil(prog.fee * pct / 100) : prog.fee;
}
export function ensureStudentNo(uid) {
  const u = get('SELECT student_no FROM users WHERE id=?', uid); if (!u || u.student_no) return u && u.student_no;
  const n = Number(setting('student_seq', '0')) + 1; setSetting('student_seq', n);
  const no = `CWA-${String(new Date().getFullYear()).slice(2)}-${String(n).padStart(5, '0')}`;
  run('UPDATE users SET student_no=? WHERE id=?', no, uid); return no;
}
// ---------- THE OFFICIAL GRADING POLICY (one place; every calculation and every screen uses it) ----------
// A main course is marked out of 100: continuous assessment (the written assignments, including the final project) is 40 marks
// and the final examination is 60 marks. The pass mark is set per programme (85% by default). Grades follow the score:
// Distinction 95 and above, Credit 92 and above, Pass from the pass mark up. Grade points are 5, 4 and 3. A course that
// is not yet passed carries no grade points. The free course is the one exception: it has a digital exam only (see gradeOf).
export const POLICY = {assignments: 40, exam: 60, pass: 85, distinction: 95, credit: 92, attendance_bands: {distinction: 80, credit: 70, pass: 60}};
export const MARKS = {assignments: POLICY.assignments, exam: POLICY.exam};
// the free course only: an exam marked out of 100 and graded at once
// the free course: one digital exam with a pass mark, a certificate of attendance and no grade points (it counts towards no qualification)
export const examOnlyGrade = (s, pass) => ({letter: s >= (pass || 85) ? 'Passed' : 'Not yet passed', gp: null});
export const gradeOf = s => s >= POLICY.attendance_bands.distinction ? {letter: 'Distinction', gp: 5} : s >= POLICY.attendance_bands.credit ? {letter: 'Credit', gp: 4} : s >= POLICY.attendance_bands.pass ? {letter: 'Pass', gp: 3} : {letter: 'Not yet passed', gp: 0};
// graduation class from the GPA of the qualification (grade points 5, 4 and 3)
export const classOf = g => g >= 4.5 ? 'Distinction' : g >= 3.5 ? 'Credit' : 'Pass';
export function newEnrollment(uid, prog, waive = false, note = '', run_ = null) {
  run_ = runFor(prog, run_);
  const att = (get('SELECT MAX(attempt) AS a FROM enrollments WHERE user_id=? AND program_id=?', uid, prog.id).a || 0) + 1;
  const due = waive ? 0 : feeFor(uid, prog), st = due === 0 ? 'active' : 'pending_payment';
  const id = Number(run('INSERT INTO enrollments(user_id,program_id,attempt,status,amount_due,note,activated,run_start,run_end) VALUES(?,?,?,?,?,?,?,?,?)', uid, prog.id, att, st, due, note, st === 'active' ? now() : null, run_ ? run_.start : null, run_ ? run_.end : null).lastInsertRowid);
  if (st === 'active') ensureStudentNo(uid);
  const e = get('SELECT * FROM enrollments WHERE id=?', id), aw = applyIntakeAward(e);
  return aw ? {...get('SELECT * FROM enrollments WHERE id=?', id), award: aw} : e;
}

// ---------- intake scholarships ----------
// An administrator can give a scholarship to a whole intake, to the first N students who join it, or to chosen students in it.
// One discount per place: a place that already used a code, or already has an intake scholarship, is not given another.
export const awardUsed = a => get('SELECT COUNT(*) AS n FROM intake_award_uses WHERE award_id=?', a.id).n;
export const awardLeft = a => (a.places == null ? Infinity : Math.max(0, a.places - awardUsed(a)));
// the scholarship a new student in this intake would get: the biggest one that still has places (chosen-student awards are never automatic)
export function openAwardFor(runStart, programId) {
  if (!runStart) return null;
  return all("SELECT * FROM intake_awards WHERE status='active' AND mode<>'pick' AND run_start=? AND (program_id IS NULL OR program_id=?) ORDER BY percent DESC,id", runStart, programId).find(a => awardLeft(a) > 0) || null;
}
// Give award a to place e. Returns {award_id, percent, covered, active} or null when the place cannot have it.
export function giveAward(a, e) {
  if (!a || !e || e.status !== 'pending_payment') return null;
  if (get('SELECT 1 AS ok FROM intake_award_uses WHERE enrollment_id=?', e.id) || get("SELECT 1 AS ok FROM vouchers WHERE enrollment_id=? AND status='used'", e.id)) return null;
  const due = e.amount_due - e.amount_paid; if (due <= 0) return null;
  const covered = Math.min(due, Math.ceil(due * a.percent / 100));
  const active = tx(() => {
    if (awardLeft(a) <= 0) return null; // checked again inside the write, so places are never over-given
    run('INSERT INTO intake_award_uses(award_id,enrollment_id,covered) VALUES(?,?,?)', a.id, e.id, covered);
    run('UPDATE enrollments SET amount_due=amount_due-? WHERE id=?', covered, e.id);
    const n = get('SELECT amount_due,amount_paid FROM enrollments WHERE id=?', e.id);
    if (n.amount_paid >= n.amount_due) { run("UPDATE enrollments SET status='active',activated=? WHERE id=?", now(), e.id); return true; }
    return false;
  });
  if (active === null) return null;
  if (active) ensureStudentNo(e.user_id);
  return {award_id: a.id, percent: a.percent, covered, active, remaining: Math.max(0, due - covered)};
}
export const applyIntakeAward = e => (e && e.status === 'pending_payment' && e.run_start ? giveAward(openAwardFor(e.run_start, e.program_id), e) : null);
// the intakes a person can join, each with its whole-school scholarship if there is one (for the home page and the application form)
export const publicRuns = () => upcomingRuns(todayISO(), 6).map(x => { const a = openAwardFor(x.start, 0); return {...x, label: runLabel(x.start, x.end), ...(a ? {scholarship: {percent: a.percent, label: a.label, places_left: a.places == null ? null : awardLeft(a)}} : {})}; });
// the sentence for emails
export const awardLine = aw => (aw ? (aw.active ? `Good news: you have a scholarship that covers your full tuition, so your place is confirmed.` : `Good news: you have a scholarship that covers ${aw.percent}% of your tuition (${money(aw.covered)}).`) : '');

// ---------- media ----------
export function embedUrl(u) {
  if (!u) return '';
  let m = /vimeo\.com\/(?:video\/)?(\d+)(?:\/([a-z0-9]+))?/i.exec(u);
  if (m) return 'https://player.vimeo.com/video/' + m[1] + '?dnt=1' + (m[2] ? '&h=' + m[2] : '');
  m = /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([\w-]{11})/.exec(u);
  return m ? 'https://www.youtube-nocookie.com/embed/' + m[1] + '?rel=0&modestbranding=1' : '';
}
// An exam is live for students when it exists and a person wrote it, or the admin or director approved the machine-written one.
export const examLive = m => !!m.quiz && (m.exam_src === 'manual' || !!m.exam_ok);
// Quality control: a course is ready to teach when it has teaching material, an approved exam, and a person has signed off each of three reviews.
export const SIGNOFFS = ['academic', 'biblical', 'practical'];
export const courseReady = m => (!!m.handout_file || !!m.notes) && (examLive(m) || isProject(m)) && SIGNOFFS.every(k => !!get('SELECT 1 AS ok FROM module_signoffs WHERE module_id=? AND kind=?', m.id, k));
export const programReady = pid => { const ms = all('SELECT * FROM modules WHERE program_id=?', pid); return ms.length > 0 && ms.every(courseReady); };
export function quizForStudent(raw) {
  try { return JSON.parse(raw).map((q, i) => ({i, q: String(q.q || ''), options: Array.isArray(q.options) ? q.options.map(String) : undefined})); } catch { return []; }
}
export function validQuiz(raw) {
  if (!raw) return '';
  let a; try { a = JSON.parse(raw); } catch { bad('Quiz must be valid JSON'); }
  if (!Array.isArray(a) || a.length > 50 || a.some(q => !q || typeof q.q !== 'string' || q.answer == null)) bad('Each quiz question needs "q" and "answer"');
  return JSON.stringify(a);
}
const norm = x => String(x ?? '').trim().toLowerCase();
// how many of the questions were answered correctly, and how many there were
export function countRight(raw, answers) {
  const qs = JSON.parse(raw); let ok = 0;
  qs.forEach((q, i) => { const acc = Array.isArray(q.answer) ? q.answer : [q.answer]; if (acc.some(a => norm(a) === norm(answers[i]))) ok++; });
  return [ok, qs.length];
}
// The written questions of a course quiz: {take, marks, words: [from, to], how, items: [{n, from, q, guide}]}, or null
export function writtenOf(m) { try { const w = JSON.parse((m && m.quiz_written) || ''); return w && Array.isArray(w.items) && w.items.length >= (w.take || 2) ? w : null; } catch { return null; } }
// a course taught in tracks (CWS 128) has its own written questions for each track: one comes from the student's track, the rest from the shared ones
export function drawWritten(enr, W, shuffle) {
  const take = W.take || 2, own = (enr.track && W.tracks && W.tracks[enr.track]) || [];
  return own.length ? [...shuffle(W.items).slice(0, take - 1), shuffle(own)[0]] : shuffle(W.items).slice(0, take);
}
export function gradeQuiz(raw, answers) {
  const qs = JSON.parse(raw); let ok = 0;
  qs.forEach((q, i) => { const acc = Array.isArray(q.answer) ? q.answer : [q.answer]; if (acc.some(a => norm(a) === norm(answers[i]))) ok++; });
  return qs.length ? Math.round(ok / qs.length * 100) : 0;
}

// ---------- completion and certificates ----------
// The Academy's standard: in every main course the written assignments add up to 40 marks and the exam is 60 marks.
// Both count towards the pass mark. The free course has a digital exam only (graded automatically) and an attendance certificate.
export const requireTests = () => setting('require_tests', '1') !== '0';
export function defaultBrief(mod) {
  const t = String((mod && mod.title) || 'this course').replace(/^[A-Z]{2,5}\s*\d{2,4}\s+/, '');
  return `Write about 400 words on the main teaching of "${t}" and how you will apply it in your ministry. Refer to at least two scripture references from the handout.`;
}
// check the assignments a lecturer wrote: up to 6, and their marks must add up to 40 (100 in a project course, which has no exam)
export function validAssignments(input, project) {
  const all = project ? 100 : MARKS.assignments;
  let a = input; if (typeof a === 'string') { if (!a.trim()) return ''; try { a = JSON.parse(a); } catch { bad('The assignments could not be read'); } }
  if (a == null || (Array.isArray(a) && !a.length)) return '';
  if (!Array.isArray(a) || a.length > 6) bad('A course can have up to 6 assignments');
  const out = a.map((x, i) => {
    const marks = Number(x && x.marks), brief = String(x && x.brief || '').trim(), title = String(x && x.title || '').trim() || 'Assignment ' + (i + 1);
    if (!Number.isInteger(marks) || marks < 1 || marks > all) bad(`Assignment ${i + 1} needs whole marks between 1 and ${all}`);
    if (brief.length < 10) bad(`Assignment ${i + 1} needs instructions for the student`);
    return {title: title.slice(0, 120), brief: brief.slice(0, 4000), marks};
  });
  const sum = out.reduce((t, x) => t + x.marks, 0); if (sum !== all) bad(`The assignment marks add up to ${sum}. They must add up to ${all}.`);
  return JSON.stringify(out);
}
export function assignmentsOf(mod, prog) {
  if (prog && prog.grading === 'exam_only') return [];
  try {
    const a = JSON.parse((mod && mod.assignments) || '[]');
    if (Array.isArray(a) && a.length && a.length <= 6 && a.every(x => x && Number.isInteger(x.marks) && x.marks > 0)) return a.map((x, i) => ({no: i + 1, title: String(x.title || 'Assignment ' + (i + 1)).slice(0, 120), brief: String(x.brief || '').slice(0, 4000), marks: x.marks,
      // out_of: the tutor marks out of this number and the site turns it into the course's marks; files: the student uploads files with it
      ...(Number.isInteger(x.out_of) && x.out_of > 0 && x.out_of !== x.marks ? {out_of: x.out_of} : {}), ...(x.files ? {files: 1} : {})}));
  } catch {}
  return [{no: 1, title: 'Written assignment', brief: defaultBrief(mod), marks: MARKS.assignments}];
}
// Extra days at the end of an intake: the Certificate and the Diploma give 5 to any student who asks, once in an intake
// What a student begins on the first day of the intake, before the course that asks for it opens (shown for the first week)
export const DAY_ONE = {
  'Certificate in Ministry Operations': ['Begin your attendance and punctuality log today. Write down every gathering and duty, the call or start time, the time you arrived, and the honest reason if you were late or absent. CWS 115 asks for three weeks of it, and the page to fill is there.', 'Look at your rota and plan your service days. Your CWS 121 service day records may come from any day you serve, starting today.'],
  'Diploma in Specialized Ministry': ['Begin your Supervised Service Log. After every duty, write the date, the duty, what you did and what you learned.', 'Begin your prayer journal. After each duty day, write the date, the duty, what you prayed for your department and anything God showed you. CWS 129 asks for at least 5 entries from Day 1 to Day 21, with at least three on days you served.']
};
// The Day 1 orientation sheet of a programme (lib/orient/), the first page a student reads on the portal
const ORIENT_FILES = {'Certificate in Ministry Operations': 'cmo', 'Diploma in Specialized Ministry': 'dip', 'Advanced Diploma in Ministry Practice': 'adv', 'Certificate in Christian Leadership Foundations': 'lf', 'Diploma in Strategic Ministry Leadership': 'sml', 'Advanced Diploma in Organizational Leadership': 'ado'}, orientCache = {};
export function orientation(title) {
  const k = ORIENT_FILES[title]; if (!k) return null;
  if (!orientCache[k]) orientCache[k] = fs.readFileSync(new URL(`./orient/${k}.md`, import.meta.url), 'utf8');
  return orientCache[k];
}
export const EXTRA_DAYS = {'Certificate in Ministry Operations': 5, 'Diploma in Specialized Ministry': 5, 'Advanced Diploma in Ministry Practice': 5, 'Certificate in Christian Leadership Foundations': 5, 'Diploma in Strategic Ministry Leadership': 5, 'Advanced Diploma in Organizational Leadership': 5, 'Certificate in Pastoral Ministry Foundations': 5, 'Diploma in Pastoral Leadership and Care': 5, 'Advanced Diploma in Pastoral Administration': 5, 'Executive Diploma in Pastoral Governance': 5, 'Executive Diploma in Church Growth': 5};
export function giveExtraDays(e, title) {
  const n = EXTRA_DAYS[title] || 0; if (!n) bad('This programme has no extra days');
  if (!e.run_start || !e.run_end) bad('This student has no intake dates');
  if (e.extra_days) bad(`The ${n} extra days for this intake were already given`, 409);
  if (!['active', 'repeat'].includes(e.status)) bad('Extra days are for a student who is still studying', 409);
  if (runState(e).state === 'before') bad('This intake has not started yet', 409);
  const end = addDays(e.run_end > todayISO() ? e.run_end : todayISO(), n);
  run("UPDATE enrollments SET run_end=?,extra_days=?,status='active' WHERE id=?", end, n, e.id); return {end, days: n};
}
// the score for one course: assignments (best mark each) + exam (best attempt, scaled)
export function courseScore(enrId, mod, prog) {
  const examOnly = prog.grading === 'exam_only', asg = assignmentsOf(mod, prog);
  const by = Object.fromEntries(all('SELECT assignment_no AS n,MAX(score) AS b,COUNT(*) AS tries,SUM(score IS NULL) AS pend FROM submissions WHERE enrollment_id=? AND module_id=? GROUP BY assignment_no', enrId, mod.id).map(r => [r.n, r]));
  let a = 0;
  const items = asg.map(x => { const r = by[x.no], best = r && r.b != null ? Math.min(Number(r.b), x.marks) : null; a += best || 0; return {...x, best, pending: r ? Number(r.pend) : 0, tries: r ? Number(r.tries) : 0}; });
  const q = get('SELECT MAX(pct) AS b,COUNT(*) AS n FROM quiz_attempts WHERE enrollment_id=? AND module_id=?', enrId, mod.id);
  const examMax = examOnly ? 100 : isProject(mod) ? 0 : MARKS.exam, exam = q.b == null ? null : Math.round(q.b * examMax) / 100;
  const asgMax = asg.reduce((t, x) => t + x.marks, 0), total = Math.round(((exam || 0) + a) * 10) / 10, max = examMax + asgMax;
  return {items, assignments: a, assignments_max: asgMax, exam, exam_max: examMax, exam_pct: q.b, exam_tries: Number(q.n), total, max, pct: max ? Math.round(total / max * 1000) / 10 : 0};
}
export const gradeOfStrict = (s, pass) => s < pass ? {letter: 'Not yet passed', gp: 0} : s >= POLICY.distinction ? {letter: 'Distinction', gp: 5} : s >= POLICY.credit ? {letter: 'Credit', gp: 4} : {letter: 'Pass', gp: 3};
// the result of one course under the official policy; the transcript, the dashboard and the graduation check all use this
export function courseResult(enr, mod, prog, doneAt) {
  const cs = courseScore(enr.id, mod, prog), any = cs.exam != null || cs.items.some(x => x.best != null);
  let g = null;
  if (any && doneAt) g = prog.grading === 'exam_only' ? examOnlyGrade(cs.pct, prog.pass_mark) : gradeOfStrict(cs.pct, prog.pass_mark);
  return {cs, score: any ? Math.round(cs.pct) : null, grade: g && g.letter, gp: g && g.gp};
}
export function moduleBlock(enr, mod, prog) {
  const lb = lcBlock(enr, mod, prog); if (lb) return lb;
  const strict = requireTests(), pass = prog.pass_mark, cs = courseScore(enr.id, mod, prog), project = !cs.exam_max;
  if (!examLive(mod) && strict && !project) return 'The exam for this course is not ready yet. Your lecturer will add it.';
  if (prog.grading === 'exam_only') {
    if (examLive(mod) && cs.exam == null) return 'Take the exam first';
    if (examLive(mod) && LC(prog).exam_pass && cs.exam_pct < pass) return `Your best exam score is ${Math.round(cs.exam_pct)}%. You need ${pass}% to pass. Retake the exam.`;
    return '';
  }
  if (strict) {
    if (cs.exam == null && !project) return 'Take the exam first';
    for (const x of cs.items) if (x.best == null) return x.pending ? `Assignment ${x.no} is waiting to be graded` : `Submit assignment ${x.no} first`;
    if (cs.pct < pass) return `Your score for this course is ${cs.total} out of ${cs.max}. You need ${pass}% to pass. ${project ? 'Resubmit an assignment.' : 'Retake the exam or resubmit an assignment.'}`;
    return '';
  }
  if (examLive(mod) && (cs.exam_pct == null || cs.exam_pct < pass)) return `Pass the exam first (${pass}% needed)`;
  if (mod.needs_work) for (const x of cs.items) if (x.best == null || x.best / x.marks * 100 < pass) return `Your written assignment needs a passing grade (${pass}% needed)`;
  return '';
}
// which questions were answered wrongly, so a student knows what to revise without being shown the answers
export function wrongQuestions(raw, answers) {
  const qs = JSON.parse(raw), out = [];
  qs.forEach((q, i) => { const acc = Array.isArray(q.answer) ? q.answer : [q.answer]; if (!acc.some(a => norm(a) === norm(answers[i]))) out.push(i + 1); });
  return out;
}
export function progressOf(enrId, progId) {
  const total = get('SELECT COUNT(*) AS n FROM modules WHERE program_id=?', progId).n;
  const done = get('SELECT COUNT(*) AS n FROM progress p JOIN modules m ON m.id=p.module_id WHERE p.enrollment_id=? AND m.program_id=?', enrId, progId).n;
  return {total, done};
}
export function transcriptData(uid) {
    const u = get('SELECT name,student_no FROM users WHERE id=?', uid);
    const enrs = all('SELECT e.id,e.program_id,e.status,e.attempt,e.created,p.title,p.level,p.pass_mark,p.grading FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.user_id=? ORDER BY e.id', uid);
    let qp = 0, cr = 0;
    const items = enrs.map(e => {
      const mods = all('SELECT m.id,m.pos,m.title,m.term,m.credits,m.assignments,(SELECT done_at FROM progress x WHERE x.enrollment_id=? AND x.module_id=m.id) AS done_at FROM modules m WHERE m.program_id=? ORDER BY m.pos', e.id, e.program_id).map(m => {
        // one official policy for every course: assignments (40) + exam (60); the free course is graded on its exam alone
        const r = courseResult(e, m, e, m.done_at);
        return {...m, assignments: undefined, score: r.score, grade: r.grade, gp: r.gp};
      });
      const graded = mods.filter(m => m.credits > 0 && m.gp != null), c1 = graded.reduce((a, m) => a + m.credits, 0), q1 = graded.reduce((a, m) => a + m.credits * m.gp, 0);
      if (e.status === 'completed') { qp += q1; cr += c1; }
      return {...e, ...progressOf(e.id, e.program_id), certificate: get('SELECT serial,issued,status FROM certificates WHERE enrollment_id=?', e.id) || null, modules: mods, credits: c1, gpa: c1 ? +(q1 / c1).toFixed(2) : null, classification: e.grading !== 'exam_only' && c1 && e.status === 'completed' ? classOf(q1 / c1) : null};
    });
    return {name: u.name, student_no: u.student_no, cgpa: cr ? +(qp / cr).toFixed(2) : null, items};
}
export function tryIssue(enrId, force = false, by = 0) {
  const e = get('SELECT * FROM enrollments WHERE id=?', enrId); if (!e || e.status !== 'active') return null;
  const prog = get('SELECT * FROM programs WHERE id=?', e.program_id);
  if (!force && !prog.auto_cert) return null;
  if (!force && e.amount_paid < e.amount_due) return null; // balance must be cleared first
  if (!force && e.probation) return null; // a student on academic probation is not graduated until it is lifted
  if (!force && !standingOk(e, prog)) return null; // the Student Rules accepted, no conduct hold, and an accepted video review
  const old = get('SELECT * FROM certificates WHERE enrollment_id=?', enrId); if (old && old.status !== 'denied') return old;
  if (old && !force) return null;
  const {total, done} = progressOf(enrId, e.program_id);
  if (!total || done < total) return null;
  if (e.amount_paid < e.amount_due) return null;
  const serial = 'CWA-' + new Date().getFullYear() + '-' + rid(4).toUpperCase();
  tx(() => {
    if (old) run('DELETE FROM certificates WHERE id=?', old.id);
    run("INSERT INTO certificates(enrollment_id,user_id,program_id,serial,issued,status,by_user) VALUES(?,?,?,?,?,'valid',?)", enrId, e.user_id, e.program_id, serial, now().slice(0, 10), by);
    run("UPDATE enrollments SET status='completed',finished=? WHERE id=?", now(), enrId);
  });
  const u = get('SELECT id,name,email FROM users WHERE id=?', e.user_id);
  logEvent(u, 'certificate', prog.title, {ref: 'serial:' + serial});
  notify(u, 'Congratulations, you have graduated', `You have completed ${prog.title}. You did the work, and you earned this. Your certificate serial number is ${serial}.\n\nNow put it to use. Take one thing you learned and do it in your Church this week.\n\nYou keep access to all your lecture materials, and you now have access to the alumni forum. To see the next step on the path, go to ${BASE}/#page/pathway`, {text: 'View my certificate', url: BASE + '/#certificate/' + enrId});
  return get('SELECT * FROM certificates WHERE enrollment_id=?', enrId);
}

// ---------- payments ----------
export const paystackOn = () => !!process.env.PAYSTACK_SECRET;
export const devPay = () => !paystackOn() && !PROD && process.env.DEV_PAY === '1'; // test-mode payments must be switched on on purpose
export async function ps(path, opt = {}) {
  const r = await fetch('https://api.paystack.co' + path, {...opt, headers: {Authorization: 'Bearer ' + process.env.PAYSTACK_SECRET, 'Content-Type': 'application/json'}, signal: AbortSignal.timeout(15000)});
  return r.json();
}
// Prices are in US dollars. Paystack charges in the currency set in Admin > Settings: US dollars, or naira at the
// director's rate (rounded to the whole naira). What was charged is kept on the payment and checked on return.
export const payCurrency = () => setting('pay_currency', 'USD') === 'NGN' ? 'NGN' : 'USD';
export const ngnRate = () => { const n = Number(setting('ngn_rate', '0')); return Number.isFinite(n) && n > 0 ? n : 0; };
export function charge(usd) {
  if (payCurrency() === 'USD') return {currency: 'USD', minor: Math.round(usd * 100)};
  const rate = ngnRate(); if (!rate) bad('Online payment is not set up yet. Please contact the school.', 503);
  return {currency: 'NGN', minor: Math.round(usd * rate) * 100};
}
export async function initPay(email, amount, ref, meta) {
  const c = charge(amount);
  run('UPDATE payments SET pay_currency=?,pay_minor=? WHERE ref=?', c.currency, c.minor, ref);
  const j = await ps('/transaction/initialize', {method: 'POST', body: JSON.stringify({email, amount: c.minor, reference: ref, currency: c.currency, callback_url: BASE + '/#paid/' + ref, metadata: meta})});
  if (!j.status) bad(/currency/i.test(j.message || '') ? 'This payment currency is not switched on with our payment provider yet. Please contact the school.' : j.message || 'The payment provider is not available. Try again shortly.', 502);
  return j.data.authorization_url;
}
// What Paystack says was paid, turned back into US dollars. Null when the currency is not the one asked for.
export function paidUsd(ref, currency, minor) {
  const p = get('SELECT amount,pay_currency,pay_minor FROM payments WHERE ref=?', ref);
  if (!p || !Number.isFinite(minor) || minor <= 0) return null;
  if (p.pay_currency && p.pay_minor) return currency === p.pay_currency ? p.amount * Math.min(1, minor / p.pay_minor) : null;
  return currency === CURRENCY ? minor / 100 : null; // payments started before the currency was recorded
}
export async function verifyPay(ref) {
  const j = await ps('/transaction/verify/' + encodeURIComponent(ref));
  if (!(j.status && j.data && j.data.status === 'success')) return null;
  const usd = paidUsd(ref, j.data.currency, j.data.amount);
  return usd == null ? null : {amount: usd};
}
export function newPayment(o) {
  const ref = 'CWA' + rid(7).toUpperCase();
  run('INSERT INTO payments(user_id,enrollment_id,kind,name,email,purpose,amount,ref,provider,note) VALUES(?,?,?,?,?,?,?,?,?,?)', o.user_id ?? null, o.enrollment_id ?? null, o.kind, o.name || '', o.email || '', o.purpose || '', o.amount, ref, o.provider || 'paystack', o.note || '');
  return ref;
}
// Idempotent: safe to call from the webhook, the callback page and the admin screen.
export const instalmentsOn = () => false; // tuition is paid in full before classes open; discount codes are how a fee is lowered
export const firstPart = due => due;
export function settle(ref, paid) {
  const res = tx(() => {
    const p = get('SELECT * FROM payments WHERE ref=?', ref);
    if (!p) return null;
    if (p.status === 'paid') return {p, already: true};
    if (paid != null && paid < p.amount) return {p, short: true};
    run("UPDATE payments SET status='paid',paid_at=? WHERE id=?", now(), p.id);
    let enr = null, activated = false;
    if (p.kind === 'sponsor') run("UPDATE vouchers SET status='unused' WHERE payment_ref=? AND status='pending'", p.ref);
    if (p.kind === 'tuition' && p.enrollment_id) {
      run('UPDATE enrollments SET amount_paid=amount_paid+? WHERE id=?', p.amount, p.enrollment_id);
      enr = get('SELECT * FROM enrollments WHERE id=?', p.enrollment_id);
      if (enr.status === 'pending_payment' && enr.amount_paid >= firstPart(enr.amount_due)) { run("UPDATE enrollments SET status='active',activated=? WHERE id=?", now(), enr.id); activated = true; }
    }
    return {p, enr, activated};
  });
  if (res && res.activated) ensureStudentNo(res.p.user_id);
  if (res && !res.already && !res.short && res.p && res.p.user_id) logEvent({id: res.p.user_id}, 'payment', money(res.p.amount) + ' ' + res.p.kind, {ref: res.p.ref});
  // a student who finished every course while a balance was owing graduates the moment the balance is cleared
  if (res && !res.already && !res.short && res.enr && res.enr.status === 'active') { try { tryIssue(res.enr.id); } catch {} }
  if (res && !res.already && !res.short) {
    const {p} = res, to = p.user_id ? get('SELECT id,name,email FROM users WHERE id=?', p.user_id) : {name: p.name, email: p.email};
    if (to && to.email) {
      if (p.kind === 'sponsor') {
        const vs = all("SELECT v.code,v.email,v.program_id,pr.title FROM vouchers v JOIN programs pr ON pr.id=v.program_id WHERE v.payment_ref=? ORDER BY v.id", p.ref);
        notify(to, 'Your sponsorship codes', `Thank you for sponsoring ${vs.length} place${vs.length == 1 ? '' : 's'} in ${vs[0] ? vs[0].title : 'the Academy'}. You are helping willing workers become well equipped for the local Church.\n\nPayment received: ${money(p.amount)}.\n\nYour codes:\n${vs.map(x => x.code + (x.email ? ' (for ' + x.email + ')' : '')).join('\n')}\n\nA worker who is already admitted with that email starts at once, with no code. Any other worker enters their code on the payment page to start. You can also see your codes in your account under Sponsor a worker.`, {text: 'See my codes', url: BASE + '/#vouchers'});
        for (const x of vs) if (x.email && !(hooks.placePaid && hooks.placePaid(x.program_id, x.email))) notify({name: '', email: x.email}, 'A place has been paid for you', `Someone believes in the work you do for the Church, and has paid for your studies in ${x.title}.${pitchMail(x.title)}\n\nYour code: ${x.code}\n\nCreate an account (use this email address), apply to the programme, and enter the code on the payment page. That confirms your place.`, {text: 'Apply now', url: BASE + '/#apply'});
      } else if (p.kind === 'gift') notify(to, 'Thank you for your gift', `We received your gift of ${money(p.amount)} (${p.purpose || 'general'}). Reference: ${p.ref}.\n\nYour gift helps train a Church worker who is willing to serve and ready to learn. God bless you.`);
      else if (res.activated && p.user_id && !get('SELECT pass FROM users WHERE id=?', p.user_id).pass && hooks.loginDetails) hooks.loginDetails(get('SELECT id,name,email FROM users WHERE id=?', p.user_id), res.enr);
      else if (res.activated) {
        const prog = get('SELECT title FROM programs WHERE id=?', res.enr.program_id);
        notify(to, 'Payment received. Your place is confirmed', `We received ${money(p.amount)} for ${prog.title}. Reference: ${p.ref}.\n\nYour place is confirmed. You have taken a real step to serve well. ${classesLine(get('SELECT * FROM enrollments WHERE id=?', res.enr.id))}`, {text: 'Start learning', url: BASE + '/#course/' + res.enr.id});
      } else notify(to, 'Payment received', `We received ${money(p.amount)}. Reference: ${p.ref}.`);
    }
  }
  return res;
}

// ---------- audiences ----------
export function recipients(audience, programId) {
  const base = 'u.active=1 AND u.email_verified=1 AND u.email_optin=1';
  if (audience === 'students') return all(`SELECT DISTINCT u.id,u.name,u.email FROM users u JOIN enrollments e ON e.user_id=u.id WHERE e.status='active' AND ${base}`);
  if (audience === 'alumni') return all(`SELECT DISTINCT u.id,u.name,u.email FROM users u JOIN certificates c ON c.user_id=u.id WHERE c.status='valid' AND ${base}`);
  if (audience === 'program') return all(`SELECT DISTINCT u.id,u.name,u.email FROM users u JOIN enrollments e ON e.user_id=u.id WHERE e.program_id=? AND e.status IN ('active','completed') AND ${base}`, programId);
  return all(`SELECT u.id,u.name,u.email FROM users u WHERE ${base}`);
}
export function pushIds(audience, programId) {
  const q = {
    students: "SELECT DISTINCT user_id AS id FROM enrollments WHERE status='active'",
    alumni: "SELECT DISTINCT user_id AS id FROM certificates WHERE status='valid'"}[audience];
  if (audience === 'program') return all("SELECT DISTINCT user_id AS id FROM enrollments WHERE program_id=? AND status IN ('active','completed')", programId).map(x => Number(x.id));
  return q ? all(q).map(x => Number(x.id)) : null;
}
export const boardWhere = "(a.audience='all' OR (a.audience='students' AND ?) OR (a.audience='alumni' AND ?) OR (a.audience='program' AND EXISTS(SELECT 1 FROM enrollments e WHERE e.user_id=? AND e.program_id=a.program_id AND e.status IN ('active','completed'))))";

// A student whose run has ended without finishing moves to 'repeat' (the existing status for someone who must take the programme again,
// at the repeat fee). An administrator can instead move them to a later intake from their student file and they carry on with their progress.
export function closeEndedRuns() {
  const rows = all("SELECT e.id,e.user_id,e.run_start,e.run_end,p.title FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.status='active' AND e.run_end IS NOT NULL AND e.run_end<?", openUntil()); // only once the last day has ended everywhere
  for (const e of rows) {
    run("UPDATE enrollments SET status='repeat' WHERE id=? AND status='active'", e.id);
    const u = get('SELECT id,name,email FROM users WHERE id=? AND active=1', e.user_id);
    if (u) notify(u, 'Your intake has ended', `Your intake of ${e.title} (${runLabel(e.run_start, e.run_end)}) has ended and the programme was not finished. This does not have to be the end of it. You can join a later intake at the repeat fee, or ask the school to move you.`, {text: 'See the next intakes', url: BASE + '/#admissions'});
  }
  return rows.length;
}
