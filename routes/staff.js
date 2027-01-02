import fs from 'node:fs';
import path from 'node:path';
import {get, all, run, tx, ROOT} from '../lib/db.js';
import {bad, v, isEmail, isUrl, setting, setSetting, hashPw, makeToken, saveStream, sniff, rid, now, Raw, intOr, BASE, audit, toCsv, dropUser, money, callName, throttle} from '../lib/core.js';
import {notify, notifyMany, mailEnabled, mailVia, sesLastError, sesOn, sesTest} from '../lib/mail.js';
import {pushTo} from '../lib/push.js';
import {scope, canProg, staffIds, newEnrollment, awardLine, giveAward, applyIntakeAward, awardUsed, validQuiz, validAssignments, assignmentsOf, giveExtraDays, EXTRA_DAYS, progressOf, tryIssue, newPayment, settle, recipients, pushIds, feeFor, firstPart} from '../lib/domain.js';
import {windowEnd, LC, tracksOf, trackModule, isProject} from '../lib/checks.js';
import {classesLine, runsOn, upcomingRuns, findRun, anyRun, runState, runLabel, runPattern, validPattern, joinDays, todayISO, runFor} from '../lib/runs.js';
import {bust} from './auth.js';
import {paceOf} from './growth.js';
import {logEvent} from '../lib/activity.js';
import {approve} from '../lib/admissions.js';
import {generateExam} from '../lib/exams.js';
import {prerender, dropPages} from '../lib/pages.js';

const STAFF = ['lecturer', 'admin'], ADMIN = ['admin'];
const pg = q => { const l = intOr(q.limit, 40, 1, 200); return {limit: l, offset: intOr(q.page, 0, 0, 1e6) * l}; };
const enrOr404 = id => { const e = get('SELECT * FROM enrollments WHERE id=?', Number(id)); if (!e) bad('Enrolment not found', 404); return e; };
const userOf = id => get('SELECT id,name,email FROM users WHERE id=?', id);
const progTitle = id => get('SELECT title FROM programs WHERE id=?', id).title;

export default function (r) {
  r('GET', 'staff/overview', STAFF, c => {
    const u = c.u, sc = scope(u, 'e.program_id');
    const n = (sql, ...a) => get(sql, ...a).n;
    const out = {
      students: n(`SELECT COUNT(DISTINCT e.user_id) AS n FROM enrollments e WHERE e.status IN ('active','completed')${sc}`),
      active: n(`SELECT COUNT(*) AS n FROM enrollments e WHERE e.status='active'${sc}`),
      alumni: n(`SELECT COUNT(*) AS n FROM certificates e WHERE e.status='valid'${scope(u, 'e.program_id')}`),
      review: n(`SELECT COUNT(*) AS n FROM applications e WHERE e.status='submitted'${scope(u, 'e.program_id')}`),
      to_grade: n(`SELECT COUNT(*) AS n FROM submissions s JOIN modules e ON e.id=s.module_id WHERE s.score IS NULL${scope(u, 'e.program_id')}`)};
    if (u.role === 'admin') Object.assign(out, {
      awaiting_payment: n("SELECT COUNT(*) AS n FROM enrollments WHERE status='pending_payment'"),
      revenue: n("SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE status='paid' AND kind IN ('tuition','sponsor')"),
      last_backup: (() => { try { return fs.readdirSync(path.join(ROOT, 'backups')).map(f => fs.statSync(path.join(ROOT, 'backups', f)).mtimeMs).reduce((a, b) => Math.max(a, b), 0); } catch { return 0; } })(),
      scholarships: n("SELECT COUNT(*) AS n FROM scholarship_requests WHERE status='pending'"),
      gifts: n("SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE status='paid' AND kind='gift'"),
      mail_pending: n("SELECT COUNT(*) AS n FROM mail_outbox WHERE status='pending'"), mail_failed: n("SELECT COUNT(*) AS n FROM mail_outbox WHERE status='failed'"),
      mail_on: mailEnabled(), mail_via: mailVia(), ses_on: sesOn(), ses_error: sesLastError(), messages: n('SELECT COUNT(*) AS n FROM messages')});
    return out;
  });

  // ----- applications -----
  r('GET', 'staff/applications', STAFF, c => {
    const {limit, offset} = pg(c.q), st = ['submitted', 'approved', 'rejected'].includes(c.q.status) ? c.q.status : 'submitted';
    return all(`SELECT a.id,a.status,a.reason,a.intake,a.church,a.role_text,a.testimony,a.docs,a.details,a.created,u.id AS user_id,u.name,u.email,u.phone,p.title FROM applications a JOIN users u ON u.id=a.user_id JOIN programs p ON p.id=a.program_id WHERE a.status=?${scope(c.u, 'a.program_id')} ORDER BY a.id DESC LIMIT ? OFFSET ?`, st, limit, offset)
      .map(a => ({...a, details: (() => { try { return JSON.parse(a.details || '{}'); } catch { return {}; } })(), docs: JSON.parse(a.docs || '[]').map(id => get('SELECT id,orig,mime FROM user_docs WHERE id=?', id)).filter(Boolean)}));
  });
  r('POST', 'staff/applications/:id/decide', STAFF, c => {
    const a = get('SELECT * FROM applications WHERE id=?', Number(c.p[0])); if (!a) bad('Not found', 404);
    if (!canProg(c.u, a.program_id)) bad('This is not open to your account. If you think it should be, please contact the school.', 403);
    if (a.status !== 'submitted') bad('This application was already decided');
    const prog = get('SELECT * FROM programs WHERE id=?', a.program_id), user = userOf(a.user_id), note = v(c.b.note, 500);
    if (c.b.status === 'rejected') {
      run("UPDATE applications SET status='rejected',reason=? WHERE id=?", note, a.id);
      notify(user, 'About your application', `We are sorry. We could not admit you to ${prog.title} at this time.${note ? '\n\nNote from the school: ' + note : ''}`);
    } else if (c.b.status === 'approved') approve(a, {note, waive: !!c.b.waive && c.u.role === 'admin'});
    else bad('Choose approve or reject');
    audit(c.u.id, 'application-' + c.b.status, 'app:' + a.id, note); return {ok: true};
  });
  r('POST', 'admin/mail/test', ADMIN, async c => { throttle('mt:' + c.u.id, 10, 3600e3); const out = await sesTest(c.u); audit(c.u.id, 'ses-test', '', out.ok ? 'ok' : out.error); return out; });
  r('GET', 'staff/docs/:id', STAFF, c => {
    const d = get('SELECT * FROM user_docs WHERE id=?', Number(c.p[0])); if (!d) bad('Not found', 404);
    if (c.u.role !== 'admin' && !get(`SELECT 1 AS ok FROM applications a WHERE a.user_id=?${scope(c.u, 'a.program_id')} LIMIT 1`, d.user_id)) bad('This is not open to your account. If you think it should be, please contact the school.', 403);
    const f = path.join(ROOT, 'storage', 'docs', path.basename(d.file)); if (!fs.existsSync(f)) bad('File missing', 404);
    return new Raw({type: {pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png'}[d.mime] || 'application/octet-stream', stream: fs.createReadStream(f), headers: {'Content-Disposition': `inline; filename="${d.orig.replace(/[^\w.\- ]/g, '')}"`, 'Cache-Control': 'private, no-store'}});
  });

  // ----- students -----
  const STAFFD = ['lecturer', 'admin', 'director'];
  r('GET', 'staff/students', STAFFD, c => {
    const {limit, offset} = pg(c.q), like = '%' + v(c.q.q, 60) + '%';
    const sc0 = c.u.role === 'admin' ? '' : ` AND EXISTS(SELECT 1 FROM enrollments e WHERE e.user_id=u.id${scope(c.u, 'e.program_id')})`;
    // removed students are kept on record but hidden from the normal list; the administrator can show them with ?show=removed or ?show=all
    const show = c.u.role === 'admin' ? v(c.q.show, 10) : '', sc = sc0 + (show === 'all' ? '' : show === 'removed' ? ' AND u.removed_at IS NOT NULL' : ' AND u.removed_at IS NULL');
    const items = all(`SELECT u.id,u.name,u.email,u.created,u.removed_at,u.removed_reason,(SELECT COUNT(*) FROM enrollments e WHERE e.user_id=u.id AND e.status='active') AS active_n,(SELECT COUNT(*) FROM certificates x WHERE x.user_id=u.id AND x.status='valid') AS grads FROM users u WHERE u.role='student' AND u.preview_of IS NULL AND (u.name LIKE ? OR u.email LIKE ?)${sc} ORDER BY u.id DESC LIMIT ? OFFSET ?`, like, like, limit, offset);
    return {items, total: get(`SELECT COUNT(*) AS n FROM users u WHERE u.role='student' AND u.preview_of IS NULL AND (u.name LIKE ? OR u.email LIKE ?)${sc}`, like, like).n};
  });
  r('GET', 'staff/students/:id', STAFFD, c => {
    const id = Number(c.p[0]), u = get('SELECT id,name,known_as,email,student_no,phone,country,church,created,email_verified,active,removed_at,removed_reason FROM users WHERE id=?', id); if (!u) bad('Not found', 404);
    const enr = all(`SELECT e.*,p.title,cert.serial,cert.status AS cert_status,cert.reason AS cert_reason FROM enrollments e JOIN programs p ON p.id=e.program_id LEFT JOIN certificates cert ON cert.enrollment_id=e.id WHERE e.user_id=?${scope(c.u, 'e.program_id')} ORDER BY e.id DESC`, id).map(e => { const pr = progressOf(e.id, e.program_id), tm = trackModule(e.program_id); return {...e, ...pr, tracks: tm ? tracksOf(tm.id).map(t => ({code: t.code, title: t.title})) : [], can_extra: EXTRA_DAYS[e.title] && !e.extra_days && ['active', 'repeat'].includes(e.status) && ['open', 'ended'].includes(runState(e).state) ? EXTRA_DAYS[e.title] : 0, window_end: windowEnd(e), review: (get('SELECT id,status FROM video_reviews WHERE enrollment_id=?', e.id) || null), pace: paceOf(e, pr.total, pr.done), mentor: e.mentor_id ? (get('SELECT name FROM users WHERE id=?', e.mentor_id) || {}).name || null : null}; });
    if (c.u.role !== 'admin' && !enr.length) bad('This is not open to your account. If you think it should be, please contact the school.', 403);
    return {user: u, enrollments: enr, docs: all('SELECT id,orig,mime FROM user_docs WHERE user_id=?', id),
      payments: c.u.role === 'admin' ? all('SELECT kind,amount,ref,status,provider,created,paid_at FROM payments WHERE user_id=? ORDER BY id DESC', id) : []};
  });
  // the free course's days have ended: only the school gives a fresh study period (finished work is kept)
  r('POST', 'admin/enrollments/:id/fresh-days', ADMIN, c => {
    const e = get("SELECT e.* FROM enrollments e WHERE e.id=? AND e.status='active'", Number(c.p[0])); if (!e) bad('Not found', 404);
    const w = windowEnd(e); if (!w) bad('This programme has no study-day limit', 409); if (todayISO() <= w) bad('This student still has study days left', 409);
    run('UPDATE enrollments SET activated=? WHERE id=?', now(), e.id); audit(c.u.id, 'fresh-days', 'enr:' + e.id);
    const u = get('SELECT id,name,email FROM users WHERE id=?', e.user_id), s = LC({id: e.program_id}), p = get('SELECT title FROM programs WHERE id=?', e.program_id);
    notify(u, 'Your study days have started again', `The school has given you a fresh ${s.window} days for ${p.title}, starting today. What you finished before is kept, so carry on from where you stopped.`, {text: 'Carry on', url: BASE + '/#dashboard'});
    return {ok: true, window_end: windowEnd(get('SELECT * FROM enrollments WHERE id=?', e.id))};
  });
  r('POST', 'admin/enrollments/:id/revoke', ADMIN, c => {
    const e = enrOr404(c.p[0]), reason = v(c.b.reason, 500); if (!reason) bad('Give a reason');
    run("UPDATE enrollments SET status='revoked',note=? WHERE id=?", reason, e.id);
    notify(userOf(e.user_id), 'Your admission has been revoked', `Your admission to ${progTitle(e.program_id)} has been revoked.\n\nReason: ${reason}\n\nIf you think this is a mistake, please contact the school.`);
    audit(c.u.id, 'revoke-admission', 'enr:' + e.id, reason); return {ok: true};
  });
  r('POST', 'admin/enrollments/:id/restore', ADMIN, c => {
    const e = enrOr404(c.p[0]), cert = get('SELECT status FROM certificates WHERE enrollment_id=?', e.id);
    const st = cert && cert.status === 'valid' ? 'completed' : e.amount_paid >= firstPart(e.amount_due) ? 'active' : 'pending_payment'; // the starting amount opens classes, so a restored student who already paid it is not asked to pay again
    run('UPDATE enrollments SET status=?,note=? WHERE id=?', st, '', e.id);
    notify(userOf(e.user_id), 'Your place has been restored', `Your place in ${progTitle(e.program_id)} has been restored.`, {text: 'Open my courses', url: BASE + '/#learn'});
    audit(c.u.id, 'restore', 'enr:' + e.id); return {ok: true};
  });
  r('POST', 'admin/enrollments/:id/deny-cert', ADMIN, c => {
    const e = enrOr404(c.p[0]), reason = v(c.b.reason, 500); if (!reason) bad('Give a reason');
    const old = get('SELECT status FROM certificates WHERE enrollment_id=?', e.id); if (old && old.status === 'valid') bad('This certificate is already issued. Use revoke instead.');
    const repeat = !!c.b.repeat;
    tx(() => { run('DELETE FROM certificates WHERE enrollment_id=?', e.id); run("INSERT INTO certificates(enrollment_id,user_id,program_id,serial,status,reason,by_user) VALUES(?,?,?,NULL,'denied',?,?)", e.id, e.user_id, e.program_id, reason, c.u.id); if (repeat) run("UPDATE enrollments SET status='repeat' WHERE id=?", e.id); });
    const prog = get('SELECT * FROM programs WHERE id=?', e.program_id), fee = Math.ceil(prog.fee * Number(setting('repeat_percent', '75')) / 100);
    notify(userOf(e.user_id), 'Certificate decision', `We could not issue your certificate for ${prog.title}.\n\nReason: ${reason}${repeat ? `\n\nYou may repeat the programme at ${setting('repeat_percent', '75')}% of the fee (${money(fee)}). Apply again from your account.` : ''}`);
    audit(c.u.id, 'deny-cert' + (repeat ? '+repeat' : ''), 'enr:' + e.id, reason); return {ok: true};
  });
  r('POST', 'admin/enrollments/:id/approve-cert', ADMIN, c => {
    const e = enrOr404(c.p[0]), cert = tryIssue(e.id, true, c.u.id);
    if (!cert) bad('The student must have an active place, finish every module and have paid in full');
    audit(c.u.id, 'issue-cert', 'enr:' + e.id, cert.serial); return {serial: cert.serial};
  });
  r('POST', 'admin/enrollments/:id/revoke-cert', ADMIN, c => {
    const e = enrOr404(c.p[0]), reason = v(c.b.reason, 500); if (!reason) bad('Give a reason');
    const cert = get('SELECT * FROM certificates WHERE enrollment_id=? AND status=?', e.id, 'valid'); if (!cert) bad('There is no valid certificate to revoke');
    tx(() => { run("UPDATE certificates SET status='revoked',reason=? WHERE id=?", reason, cert.id); run('UPDATE enrollments SET status=? WHERE id=?', c.b.repeat ? 'repeat' : 'revoked', e.id); });
    notify(userOf(e.user_id), 'Your certificate has been revoked', `Your certificate for ${progTitle(e.program_id)} has been revoked.\n\nReason: ${reason}`);
    audit(c.u.id, 'revoke-cert', 'enr:' + e.id, reason); return {ok: true};
  });
  r('POST', 'admin/enrollments/:id/mark-paid', ADMIN, c => {
    const e = enrOr404(c.p[0]), amt = intOr(c.b.amount, e.amount_due - e.amount_paid, 1, 1e9);
    const ref = newPayment({user_id: e.user_id, enrollment_id: e.id, kind: 'tuition', amount: amt, provider: 'manual', note: v(c.b.note, 200)});
    settle(ref); audit(c.u.id, 'mark-paid', 'enr:' + e.id, money(amt)); return {ok: true};
  });
  r('POST', 'admin/enroll', ADMIN, c => {
    const u = get('SELECT id,name,email FROM users WHERE email=?', v(c.b.email, 200).toLowerCase()); if (!u) bad('No account with that email. Ask them to register first.', 404);
    const prog = get('SELECT * FROM programs WHERE id=?', Number(c.b.program_id)); if (!prog) bad('Choose a programme');
    if (get("SELECT 1 AS ok FROM enrollments WHERE user_id=? AND program_id=? AND status IN ('pending_payment','active','completed')", u.id, prog.id)) bad('Already enrolled', 409);
    const pick = prog.fee > 0 && runsOn() ? (c.b.run ? anyRun(c.b.run) : upcomingRuns(todayISO(), 1)[0]) : null; if (prog.fee > 0 && runsOn() && !pick) bad('Choose an intake that has not finished');
    const e = newEnrollment(u.id, prog, !!c.b.waive, 'Added by admin', pick);
    notify(u, 'You have been enrolled', `You have been enrolled in ${prog.title}.${e.status === 'active' ? ' ' + classesLine(e) : ' Pay your tuition to begin.'}`, {text: e.status === 'active' ? 'Start learning' : 'Pay and start', url: BASE + (e.status === 'active' ? '/#course/' : '/#pay/') + e.id});
    audit(c.u.id, 'enroll', 'user:' + u.id, prog.title); return {enrollment_id: e.id};
  });
  r('POST', 'admin/users/:id/reset-link', ADMIN, c => { const u = userOf(Number(c.p[0])); if (!u) bad('Not found', 404); notify(u, 'Reset your password', 'An administrator sent you this link to choose a new password. It works once and expires in 24 hours.', {text: 'Choose a new password', url: BASE + '/#reset/' + makeToken(u.id, 'reset', 86400e3)}); audit(c.u.id, 'reset-link', 'user:' + u.id); return {ok: true}; });
  // Remove a student from the school but keep the whole record. Nothing is deleted: grades, payments and certificates stay,
  // and the student's active studies are put on hold ('removed') so they can be picked up again if the person returns.
  r('POST', 'admin/users/:id/remove', ADMIN, c => {
    const id = Number(c.p[0]), u = get('SELECT id,name,email,role,removed_at FROM users WHERE id=?', id); if (!u) bad('Not found', 404);
    if (u.role !== 'student') bad('Only students can be removed this way', 400); if (u.removed_at) bad('This student is already removed', 409);
    const reason = v(c.b.reason, 500); if (reason.length < 3) bad('Give a short reason, so the record explains itself later');
    tx(() => {
      run('UPDATE users SET active=0,token_ver=token_ver+1,removed_at=?,removed_reason=? WHERE id=?', now(), reason, id);
      run("UPDATE enrollments SET status='removed' WHERE user_id=? AND status='active'", id);
    });
    dropUser(id); bust(); audit(c.u.id, 'remove-student', 'user:' + id, reason); return {ok: true};
  });
  r('POST', 'admin/users/:id/restore', ADMIN, c => {
    const id = Number(c.p[0]), u = get('SELECT id,name,known_as,email,removed_at FROM users WHERE id=?', id); if (!u) bad('Not found', 404);
    if (!u.removed_at) bad('This student has not been removed', 409);
    tx(() => {
      run("UPDATE users SET active=1,token_ver=token_ver+1,removed_at=NULL,removed_reason='' WHERE id=?", id);
      run("UPDATE enrollments SET status='active' WHERE user_id=? AND status='removed'", id);
    });
    dropUser(id); bust(); audit(c.u.id, 'restore-student', 'user:' + id, v(c.b.note, 300));
    notify(u, 'Your student account is open again', `Peace, ${callName(u)}. Your account at Church Workers Academy has been reopened. Your earlier results and progress are still there.`, {text: 'Log in', url: BASE + '/#login'});
    return {ok: true};
  });
  r('POST', 'admin/users/:id/active', ADMIN, c => { const id = Number(c.p[0]); if (id === c.u.id) bad('You cannot suspend yourself'); if ((get('SELECT removed_at FROM users WHERE id=?', id) || {}).removed_at) bad('This student was removed. Use Restore student to reopen the account and the studies.', 409); run('UPDATE users SET active=?,token_ver=token_ver+1 WHERE id=?', +!!c.b.active, id); dropUser(id); audit(c.u.id, c.b.active ? 'unsuspend' : 'suspend', 'user:' + id); return {ok: true}; });

  // ----- grading -----
  r('GET', 'staff/submissions', STAFF, c => {
    const {limit, offset} = pg(c.q), done = c.q.status === 'graded';
    return all(`SELECT s.id,s.body,s.score,s.feedback,s.created,s.assignment_no,m.assignments,m.title AS mtitle,m.needs_work,u.name,m.title AS module,p.title AS program,p.pass_mark,p.grading,e.track,s.module_id FROM submissions s JOIN enrollments e ON e.id=s.enrollment_id JOIN users u ON u.id=e.user_id JOIN modules m ON m.id=s.module_id JOIN programs p ON p.id=m.program_id WHERE s.score IS ${done ? 'NOT ' : ''}NULL${scope(c.u, 'p.id')} ORDER BY s.id ${done ? 'DESC' : 'ASC'} LIMIT ? OFFSET ?`, limit, offset).map(({assignments, ...s}) => {
      const a = assignmentsOf({assignments, title: s.mtitle}, s).find(x => x.no === (s.assignment_no || 1)) || {marks: 100}, t = s.track && get('SELECT title FROM module_tracks WHERE module_id=? AND code=?', s.module_id, s.track);
      return {...s, marks: a.marks, out_of: a.out_of || a.marks, track: t ? t.title : '', files: all('SELECT id,orig FROM work_files WHERE submission_id=? ORDER BY id', s.id)};
    });
  });
  r('POST', 'staff/grade', STAFF, c => {
    const s = get('SELECT s.*,m.program_id,m.title AS mt,e.user_id FROM submissions s JOIN modules m ON m.id=s.module_id JOIN enrollments e ON e.id=s.enrollment_id WHERE s.id=?', Number(c.b.id)); if (!s) bad('Not found', 404);
    if (!canProg(c.u, s.program_id)) bad('This is not open to your account. If you think it should be, please contact the school.', 403);
    const mod = get('SELECT * FROM modules WHERE id=?', s.module_id), prog = get('SELECT * FROM programs WHERE id=?', s.program_id), asg = assignmentsOf(mod, prog).find(x => x.no === (s.assignment_no || 1));
    if (!asg) bad('This course has no written assignments', 400);
    const sc = Number(c.b.score); if (!Number.isFinite(sc) || sc < 0 || sc > (asg.out_of || asg.marks)) bad(`The mark must be from 0 to ${asg.out_of || asg.marks}`);
    const mark = asg.out_of ? Math.round(sc / asg.out_of * asg.marks * 10) / 10 : Math.round(sc * 2) / 2;
    run('UPDATE submissions SET score=?,feedback=?,graded_by=?,graded_at=? WHERE id=?', mark, v(c.b.feedback, 1500), c.u.id, now(), s.id);
    logEvent(c.u, 'graded', `assignment ${asg.no} of ${s.mt}: ${mark}/${asg.marks}`, {ref: 'student:' + s.user_id});
    notify(userOf(s.user_id), 'Your work has been graded', `${s.mt}, ${asg.title}: ${asg.out_of ? `${sc} out of ${asg.out_of}, which is ` : ''}${mark} out of ${asg.marks} course marks.${c.b.feedback ? '\n\n' + v(c.b.feedback, 1500) : ''}`, {text: 'Open my course', url: BASE + '/#learn'});
    return {ok: true};
  });

  // ----- programmes and modules -----
  r('GET', 'staff/programs', STAFF, c => all(`SELECT * FROM programs p WHERE 1=1${scope(c.u, 'p.id')} ORDER BY pos,id`).map(p => ({...p, modules: all("SELECT id,pos,title,term,credits,handout_file,handout_url,video_url,audio_url,live_url,needs_work,notes,preview,assignments,exam_src,exam_note,CASE WHEN quiz='' THEN 0 ELSE json_array_length(quiz) END AS exam_questions FROM modules WHERE program_id=? ORDER BY pos", p.id).map(m => ({...m, assignment_list: assignmentsOf(m, p)}))})));
  const progFields = b => ({level: ['free', 'certificate', 'diploma', 'advanced diploma', 'executive diploma'].includes(b.level) ? b.level : 'certificate', title: v(b.title, 140), duration: v(b.duration, 40), run_days: intOr(b.run_days, 0, 0, 366), fee: intOr(b.fee, 0, 0, 1e8), about: v(b.about, 6000), active: +!!b.active, auto_admit: +!!b.auto_admit, require_docs: +!!b.require_docs, pass_mark: intOr(b.pass_mark, 85, 1, 100), auto_cert: +!!b.auto_cert, prereq_id: b.prereq_id ? Number(b.prereq_id) : null, cert_kind: b.cert_kind === 'attendance' ? 'attendance' : 'completion', grading: b.grading === 'exam_only' ? 'exam_only' : 'full', audience: v(b.audience, 600), entry: v(b.entry, 600), outcomes: v(b.outcomes, 3000), assessment: v(b.assessment, 600), award: v(b.award, 600)});
  r('POST', 'admin/programs', ADMIN, c => {
    const f = progFields({active: true, auto_admit: true, auto_cert: true, ...c.b}); if (f.title.length < 3) bad('Give the programme a title');
    const id = Number(run('INSERT INTO programs(level,title,duration,run_days,fee,about,active,auto_admit,require_docs,pass_mark,auto_cert,prereq_id,cert_kind,grading,audience,entry,outcomes,assessment,award,pos) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,(SELECT COALESCE(MAX(pos),0)+1 FROM programs))', f.level, f.title, f.duration, f.run_days, f.fee, f.about, f.active, f.auto_admit, f.require_docs, f.pass_mark, f.auto_cert, f.prereq_id, f.cert_kind, f.grading, f.audience, f.entry, f.outcomes, f.assessment, f.award).lastInsertRowid);
    if (setting('lc_new', '1') === '1') run('UPDATE programs SET lc=1 WHERE id=?', id); // new programmes use learning checks too
    bust(); audit(c.u.id, 'program-create', 'prog:' + id, f.title); return {id};
  });
  r('PUT', 'admin/programs/:id', ADMIN, c => {
    const id = Number(c.p[0]); if (!get('SELECT id FROM programs WHERE id=?', id)) bad('Not found', 404);
    const f = progFields(c.b); if (f.title.length < 3) bad('Give the programme a title'); if (f.prereq_id === id) f.prereq_id = null;
    run('UPDATE programs SET level=?,title=?,duration=?,run_days=?,fee=?,about=?,active=?,auto_admit=?,require_docs=?,pass_mark=?,auto_cert=?,prereq_id=?,cert_kind=?,grading=?,audience=?,entry=?,outcomes=?,assessment=?,award=? WHERE id=?', f.level, f.title, f.duration, f.run_days, f.fee, f.about, f.active, f.auto_admit, f.require_docs, f.pass_mark, f.auto_cert, f.prereq_id, f.cert_kind, f.grading, f.audience, f.entry, f.outcomes, f.assessment, f.award, id);
    bust(); audit(c.u.id, 'program-edit', 'prog:' + id, f.title); return {ok: true};
  });
  r('POST', 'staff/programs/:id/modules', STAFF, c => {
    const pid = Number(c.p[0]); if (!canProg(c.u, pid)) bad('This is not open to your account. If you think it should be, please contact the school.', 403);
    const id = Number(run('INSERT INTO modules(program_id,pos,title) VALUES(?,(SELECT COALESCE(MAX(pos),0)+1 FROM modules WHERE program_id=?),?)', pid, pid, v(c.b.title, 140) || 'New module').lastInsertRowid); return {id};
  });
  const modOr404 = (c) => { const m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); if (!m) bad('Not found', 404); if (!canProg(c.u, m.program_id)) bad('This is not open to your account. If you think it should be, please contact the school.', 403); return m; };
  r('PUT', 'staff/modules/:id', STAFF, c => {
    const m = modOr404(c), b = c.b;
    for (const k of ['handout_url', 'video_url', 'audio_url', 'live_url']) if (b[k] && !isUrl(b[k])) bad(`${k.replace('_', ' ')} must start with https://`);
    // exams are made from the handout and only the admin (or the director, on the Exams screen) may change them
    if (b.quiz !== undefined && b.quiz !== m.quiz && c.u.role !== 'admin') bad('Only the admin or director can change an exam', 403);
    const quiz = b.quiz !== undefined && c.u.role === 'admin' ? validQuiz(v(b.quiz, 60000)) : m.quiz, src = b.quiz !== undefined && c.u.role === 'admin' && b.quiz !== m.quiz ? (b.quiz ? 'manual' : '') : m.exam_src;
    let asg = b.assignments !== undefined ? validAssignments(b.assignments, isProject(m)) : m.assignments;
    // the editor does not show these two settings of an assignment, so saving keeps them
    if (asg && asg !== m.assignments) { let was = []; try { was = JSON.parse(m.assignments || '[]') || []; } catch {} asg = JSON.stringify(JSON.parse(asg).map((x, i) => { const o = was[i] || {}; return {...x, ...(o.out_of ? {out_of: o.out_of} : {}), ...(o.files ? {files: true} : {})}; })); }
    run('UPDATE modules SET title=?,term=?,credits=?,handout_url=?,video_url=?,audio_url=?,live_url=?,quiz=?,exam_src=?,assignments=?,needs_work=?,notes=?,pos=? WHERE id=?', v(b.title, 140) || m.title, v(b.term, 60), intOr(b.credits, 0, 0, 30), v(b.handout_url, 600), v(b.video_url, 600), v(b.audio_url, 600), v(b.live_url, 600), quiz, src, asg, b.needs_work === undefined ? m.needs_work : +!!b.needs_work, v(b.notes, 3000), intOr(b.pos, m.pos, 1, 999), m.id);
    audit(c.u.id, 'module-edit', 'mod:' + m.id); return {ok: true};
  });
  r('DELETE', 'staff/modules/:id', ADMIN, c => {
    const m = modOr404(c); if (get('SELECT 1 AS ok FROM progress WHERE module_id=? LIMIT 1', m.id)) bad('Students already have progress on this module');
    run('DELETE FROM modules WHERE id=?', m.id); audit(c.u.id, 'module-delete', 'mod:' + m.id); return {ok: true};
  });
  r('PUT', 'staff/modules/:id/handout', STAFF, async c => {
    const m = modOr404(c), name = `m${m.id}-${rid(5)}.pdf`, dest = path.join(ROOT, 'storage', 'handouts', name);
    await saveStream(c.req, dest, 60 * 1024 * 1024);
    if (sniff(dest) !== 'pdf') { fs.unlinkSync(dest); bad('Please upload a PDF file'); }
    if (m.handout_file) { const old = path.join(ROOT, 'storage', 'handouts', path.basename(m.handout_file)); dropPages(old); fs.unlink(old, () => {}); }
    run('UPDATE modules SET handout_file=? WHERE id=?', name, m.id); audit(c.u.id, 'handout-upload', 'mod:' + m.id);
    setImmediate(() => prerender(dest).catch(() => {}));
    // the system writes the exam from the new handout (a person's own exam is never replaced)
    // the handout is already saved; a problem making the exam is reported, it does not turn the whole upload into an error
    let exam; try { exam = await generateExam(m.id); } catch (e) { console.error('exam generation failed for module', m.id, e.message); exam = {ok: false, note: 'The handout was saved, but the exam could not be made automatically: ' + e.message + '. Rebuild it or write it in Admin > Exams.'}; }
    return {ok: true, exam};
  }, {raw: true});
  r('DELETE', 'staff/modules/:id/handout', STAFF, c => { const m = modOr404(c); if (m.handout_file) fs.unlink(path.join(ROOT, 'storage', 'handouts', path.basename(m.handout_file)), () => {}); run("UPDATE modules SET handout_file='' WHERE id=?", m.id); return {ok: true}; });

  // ----- lecturers -----
  r('GET', 'admin/lecturers', ADMIN, () => all("SELECT id,name,email,active FROM users WHERE role='lecturer' ORDER BY id").map(l => ({...l, programs: all('SELECT program_id FROM staff_programs WHERE user_id=?', l.id).map(x => Number(x.program_id))})));
  const setProgs = (uid, list) => tx(() => { run('DELETE FROM staff_programs WHERE user_id=?', uid); for (const p of new Set((Array.isArray(list) ? list : []).map(Number))) if (get('SELECT id FROM programs WHERE id=?', p)) run('INSERT INTO staff_programs(user_id,program_id) VALUES(?,?)', uid, p); });
  r('POST', 'admin/lecturers', ADMIN, async c => {
    const name = v(c.b.name, 100), email = v(c.b.email, 200).toLowerCase(); if (name.length < 2 || !isEmail(email)) bad('Enter a name and a valid email');
    if (get('SELECT id FROM users WHERE email=?', email)) bad('That email is already registered', 409);
    const id = Number(run("INSERT INTO users(name,email,pass,role,email_verified,consent_at) VALUES(?,?,?,'lecturer',1,?)", name, email, await hashPw(rid(16)), now()).lastInsertRowid);
    setProgs(id, c.b.programs);
    notify({name, email}, 'You have been invited to teach', 'You have been added as a lecturer at Church Workers Academy. You will teach people who serve the local Church, so teach for the real work they do.\n\nUse the button to choose your password. The link works once and lasts 7 days.', {text: 'Set my password', url: BASE + '/#reset/' + makeToken(id, 'reset', 7 * 86400e3)});
    audit(c.u.id, 'lecturer-add', 'user:' + id, email); return {id};
  });
  r('PUT', 'admin/lecturers/:id', ADMIN, c => { const id = Number(c.p[0]); if (!get("SELECT id FROM users WHERE id=? AND role='lecturer'", id)) bad('Not found', 404); setProgs(id, c.b.programs); if (c.b.active != null) { run('UPDATE users SET active=?,token_ver=token_ver+1 WHERE id=?', +!!c.b.active, id); dropUser(id); } audit(c.u.id, 'lecturer-edit', 'user:' + id); return {ok: true}; });

  // ----- announcements -----
  r('POST', 'staff/announcements', STAFF, c => {
    const title = v(c.b.title, 140), body = v(c.b.body, 5000), aud = c.b.audience, pid = c.b.program_id ? Number(c.b.program_id) : null;
    if (title.length < 3 || body.length < 3) bad('Write a title and a message');
    if (!['all', 'students', 'alumni', 'program'].includes(aud)) bad('Choose who should receive it');
    if (aud === 'program' && !(pid && canProg(c.u, pid))) bad('Choose one of your programmes', 403);
    if (aud !== 'program' && c.u.role !== 'admin') bad('Lecturers can post to their own programmes only', 403);
    const id = Number(run('INSERT INTO announcements(title,body,audience,program_id,author_id,pinned) VALUES(?,?,?,?,?,?)', title, body, aud, aud === 'program' ? pid : null, c.u.id, +!!c.b.pinned).lastInsertRowid);
    const sent = notifyMany(recipients(aud, pid), title, body, {text: 'Open the board', url: BASE + '/#board'});
    pushTo(pushIds(aud, pid)).catch(() => {});
    audit(c.u.id, 'announce', 'ann:' + id, title); return {id, emails_queued: sent};
  });
  r('DELETE', 'staff/announcements/:id', STAFF, c => { const a = get('SELECT * FROM announcements WHERE id=?', Number(c.p[0])); if (!a) bad('Not found', 404); if (c.u.role !== 'admin' && a.author_id !== c.u.id) bad('This is not open to your account. If you think it should be, please contact the school.', 403); run('DELETE FROM announcements WHERE id=?', a.id); return {ok: true}; });

  // ----- site content and settings -----
  r('PUT', 'admin/pages/:s', ADMIN, c => { const slug = c.p[0]; if (!/^[a-z0-9-]{2,30}$/.test(slug)) bad('Bad page name'); run('INSERT INTO pages(slug,title,body) VALUES(?,?,?) ON CONFLICT(slug) DO UPDATE SET title=excluded.title,body=excluded.body', slug, v(c.b.title, 140) || slug, v(c.b.body, 20000)); audit(c.u.id, 'page-edit', slug); return {ok: true}; });
  // move a student to another intake: they keep all their progress. This is also how a student whose run ended is given another chance.
  r('POST', 'admin/enrollments/:id/run', ADMIN, c => {
    const e = get('SELECT e.*,p.title,p.run_days FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.id=?', Number(c.p[0])); if (!e) bad('Not found', 404);
    if (!['active', 'repeat', 'pending_payment'].includes(e.status)) bad('Only a student who is still studying can be moved', 409);
    const to = runFor(e, anyRun(c.b.run_start)); if (!to) bad('Choose an intake that has not finished');
    tx(() => { run('UPDATE enrollments SET run_start=?,run_end=?,extra_days=0 WHERE id=?', to.start, to.end, e.id); if (e.status === 'repeat') run("UPDATE enrollments SET status='active' WHERE id=?", e.id); });
    applyIntakeAward(get('SELECT * FROM enrollments WHERE id=?', e.id));
    const u = get('SELECT id,name,email FROM users WHERE id=?', e.user_id); notify(u, 'Your intake has changed', `You have been moved to the intake of ${e.title} from ${runLabel(to.start, to.end)}. Your earlier progress is kept.`, {text: 'Open my classes', url: BASE + '/#dashboard'});
    audit(c.u.id, 'move-run', 'enr:' + e.id, to.start); return {ok: true};
  });
  // extra days at the end of the intake (also after it has ended), once in an intake
  r('POST', 'admin/enrollments/:id/extra-days', ADMIN, c => {
    const e = get('SELECT e.*,p.title FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.id=?', Number(c.p[0])); if (!e) bad('Not found', 404);
    const g = giveExtraDays(e, e.title); audit(c.u.id, 'extra-days', 'enr:' + e.id, g.end);
    notify(get('SELECT id,name,email FROM users WHERE id=?', e.user_id), `You have ${g.days} extra days`, `The school has given you ${g.days} extra days for ${e.title}. Your intake now ends on ${g.end}. Your earlier progress is kept.`, {text: 'Carry on', url: BASE + '/#dashboard'});
    return {ok: true, ...g};
  });
  // the intake dates have their own save, so saving them can never reset the other settings
  r('PUT', 'admin/runs', ADMIN, c => {
    const b = c.b; if (!validPattern(b.runs)) bad('Each intake needs a real start date and end date, written month-day, for example 04-01 and 04-21');
    setSetting('runs', JSON.stringify(b.runs.map(x => [String(x[0]).trim(), String(x[1]).trim()]))); setSetting('runs_on', b.runs_on === '1' || b.runs_on === true ? '1' : '0'); setSetting('run_join_days', intOr(b.run_join_days, 7, 0, 30));
    audit(c.u.id, 'edit-runs', 'settings', JSON.stringify(b.runs)); return {ok: true};
  });
  // who is in each intake
  r('GET', 'admin/runs', ADMIN, () => {
    const rows = all("SELECT e.run_start,e.run_end,e.status,p.title FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.run_start IS NOT NULL AND e.status IN ('active','pending_payment') AND e.run_end>=?", todayISO());
    const by = {}; for (const x of rows) { const k = x.run_start; (by[k] = by[k] || {start: x.run_start, end: x.run_end, active: 0, to_pay: 0, programmes: {}}); by[k][x.status === 'active' ? 'active' : 'to_pay']++; by[k].programmes[x.title] = (by[k].programmes[x.title] || 0) + 1; }
    return {on: runsOn(), today: todayISO(), runs: upcomingRuns(todayISO(), 6).map(x => ({...x, label: runLabel(x.start, x.end), active: 0, to_pay: 0, programmes: {}, ...(by[x.start] || {})})), other: Object.values(by).filter(x => !upcomingRuns(todayISO(), 6).some(u => u.start === x.start)).map(x => ({...x, label: runLabel(x.start, x.end)}))};
  });
  // ---- intake scholarships ----
  const awardOut = a => ({...a, used: awardUsed(a), run_label: a.run_start ? runLabel(a.run_start, (anyRun(a.run_start, a.run_start) || {end: a.run_start}).end) : '', programme: a.program_id ? (get('SELECT title FROM programs WHERE id=?', a.program_id) || {}).title : 'All programmes',
    given: all('SELECT x.covered,x.at,u.name,u.email,p.title,e.status FROM intake_award_uses x JOIN enrollments e ON e.id=x.enrollment_id JOIN users u ON u.id=e.user_id JOIN programs p ON p.id=e.program_id WHERE x.award_id=? ORDER BY x.id', a.id)});
  r('GET', 'admin/awards', ADMIN, () => all('SELECT * FROM intake_awards ORDER BY id DESC LIMIT 100').map(awardOut));
  // everyone in an intake, so the admin can choose who gets a scholarship
  r('GET', 'admin/runs/:s/students', ADMIN, c => all(`SELECT e.id,e.status,e.amount_due,e.amount_paid,u.name,u.email,p.title,p.id AS program_id,
      (SELECT a.percent FROM intake_award_uses x JOIN intake_awards a ON a.id=x.award_id WHERE x.enrollment_id=e.id) AS award,
      (SELECT v.percent FROM vouchers v WHERE v.enrollment_id=e.id AND v.status='used') AS code
    FROM enrollments e JOIN users u ON u.id=e.user_id JOIN programs p ON p.id=e.program_id WHERE e.run_start=? AND e.status IN ('pending_payment','active') ORDER BY p.pos,u.name`, String(c.p[0])));
  r('POST', 'admin/awards', ADMIN, c => {
    const b = c.b, to = anyRun(b.run_start); if (!to) bad('Choose an intake that has not finished');
    const prog = b.program_id ? get('SELECT id,title FROM programs WHERE id=?', Number(b.program_id)) : null; if (b.program_id && !prog) bad('Choose a programme');
    const pct = intOr(b.percent, 0, 0, 100); if (pct < 1) bad('Choose how much of the tuition the scholarship covers (1 to 100%)');
    const mode = ['all', 'first', 'pick'].includes(b.mode) ? b.mode : bad('Choose who gets the scholarship');
    const ids = mode === 'pick' ? [...new Set((Array.isArray(b.enrollment_ids) ? b.enrollment_ids : []).map(Number).filter(n => n > 0))] : [];
    if (mode === 'pick' && !ids.length) bad('Tick at least one student');
    const places = mode === 'all' ? null : mode === 'first' ? intOr(b.places, 0, 0, 100000) : ids.length; if (mode === 'first' && places < 1) bad('Enter how many students get the scholarship');
    const label = v(b.label, 80) || 'Scholarship', note = v(b.note, 500);
    const id = Number(run('INSERT INTO intake_awards(run_start,program_id,percent,places,mode,label,note,created_by) VALUES(?,?,?,?,?,?,?,?)', to.start, prog ? prog.id : null, pct, places, mode, label, note, c.u.id).lastInsertRowid);
    const a = get('SELECT * FROM intake_awards WHERE id=?', id);
    // students already in the intake and waiting to pay get it now (oldest first); students who already paid are listed, not refunded
    const scope_ = mode === 'pick' ? all(`SELECT * FROM enrollments WHERE id IN (${ids.map(() => '?').join(',')}) AND run_start=? ORDER BY id`, ...ids, to.start)
      : all(`SELECT * FROM enrollments WHERE run_start=? AND status IN ('pending_payment','active')${prog ? ' AND program_id=?' : ''} ORDER BY id`, to.start, ...(prog ? [prog.id] : []));
    let given = 0, opened = 0; const paid = [], skipped = [];
    for (const e of scope_) {
      if (e.status === 'active') { paid.push(e.id); continue; }
      const aw = giveAward(a, e); if (!aw) { skipped.push(e.id); continue; }
      given++; if (aw.active) opened++;
      const u = get('SELECT id,name,known_as,email FROM users WHERE id=?', e.user_id), t = get('SELECT title FROM programs WHERE id=?', e.program_id).title;
      notify(u, 'You have a scholarship', `Peace, ${callName(u)}. ${label === 'Scholarship' ? 'The Academy' : label + ':'} has given you a scholarship for ${t} in the intake of ${runLabel(to.start, to.end)}. It covers ${pct}% of your tuition (${money(aw.covered)}).${aw.active ? ' Your place is confirmed and nothing is left to pay.' : ` Pay the remaining ${money(aw.remaining)} to confirm your place.`}${note ? '\n\n' + note : ''}`, aw.active ? {text: 'Open my classes', url: BASE + '/#dashboard'} : {text: 'Pay the rest', url: BASE + '/#pay/' + e.id});
    }
    if (mode === 'pick') run("UPDATE intake_awards SET places=? WHERE id=?", given, id); // a chosen-student award is only ever for the students ticked
    audit(c.u.id, 'award-create', 'award:' + id, `${to.start} ${prog ? prog.title : 'all'} ${pct}% ${mode} ${places ?? 'everyone'}`);
    return {id, given, opened, already_paid: paid.length, skipped: skipped.length};
  });
  r('POST', 'admin/awards/:id/stop', ADMIN, c => { const a = get('SELECT * FROM intake_awards WHERE id=?', Number(c.p[0])); if (!a) bad('Not found', 404); run("UPDATE intake_awards SET status='stopped' WHERE id=?", a.id); audit(c.u.id, 'award-stop', 'award:' + a.id); return {ok: true}; });
  r('GET', 'admin/settings', ADMIN, () => ({intake_open: setting('intake_open', '1'), notify_applications: setting('notify_applications', '1'), admissions_auto: setting('admissions_auto', '0'), repeat_percent: setting('repeat_percent', '75'), pay_currency: setting('pay_currency', 'USD'), ngn_rate: setting('ngn_rate', ''), quiz_attempts: setting('quiz_attempts', '3'), whatsapp: setting('whatsapp', ''), whatsapp_group: setting('whatsapp_group', ''), contact_email: setting('contact_email', ''), cert_signer_name: setting('cert_signer_name', ''), cert_signer_title: setting('cert_signer_title', ''), require_tests: setting('require_tests', '1'), assignment_attempts: setting('assignment_attempts', '3'), next_intake_date: setting('next_intake_date', ''), next_intake_label: setting('next_intake_label', ''), pace_days: setting('pace_days', '14'), runs_on: setting('runs_on', '1'), run_join_days: String(joinDays()), runs: runPattern(), has_logo: !!setting('brand_logo'), has_sig: !!setting('brand_signature')}));
  r('PUT', 'admin/settings', ADMIN, c => {
    const b = c.b;
    // check everything first, so a refused save never leaves half the settings changed
    const nd = v(b.next_intake_date, 10); if (nd && !/^\d{4}-\d{2}-\d{2}$/.test(nd)) bad('Enter the intake date as year-month-day, for example 2027-01-20');
    if (b.whatsapp_group && !isUrl(b.whatsapp_group)) bad('The WhatsApp group link must start with https://');
    setSetting('intake_open', b.intake_open === '1' || b.intake_open === true ? '1' : '0'); if (b.notify_applications !== undefined) setSetting('notify_applications', b.notify_applications === '0' || b.notify_applications === false ? '0' : '1'); if (b.admissions_auto !== undefined) setSetting('admissions_auto', b.admissions_auto === '1' || b.admissions_auto === true ? '1' : '0'); setSetting('repeat_percent', intOr(b.repeat_percent, 75, 1, 100)); if (b.pay_currency !== undefined) { const cur = b.pay_currency === 'NGN' ? 'NGN' : 'USD', rate = Number(b.ngn_rate); if (cur === 'NGN' && !(rate >= 1 && rate <= 100000)) bad('Enter the naira exchange rate, for example 1550'); setSetting('pay_currency', cur); if (rate >= 1 && rate <= 100000) setSetting('ngn_rate', Math.round(rate * 100) / 100); } setSetting('quiz_attempts', intOr(b.quiz_attempts, 3, 1, 20));
    setSetting('whatsapp', v(b.whatsapp, 20).replace(/\D/g, '')); setSetting('contact_email', v(b.contact_email, 200));
    setSetting('whatsapp_group', v(b.whatsapp_group, 300)); setSetting('cert_signer_name', v(b.cert_signer_name, 100)); setSetting('cert_signer_title', v(b.cert_signer_title, 100));
    setSetting('require_tests', b.require_tests === '0' || b.require_tests === false ? '0' : '1'); setSetting('assignment_attempts', intOr(b.assignment_attempts, 3, 1, 20)); setSetting('next_intake_date', nd); setSetting('next_intake_label', v(b.next_intake_label, 60)); setSetting('pace_days', intOr(b.pace_days, 14, 3, 60));
    audit(c.u.id, 'settings', ''); return {ok: true};
  });
  r('GET', 'admin/messages', ADMIN, c => { const {limit, offset} = pg(c.q); return all('SELECT * FROM messages ORDER BY id DESC LIMIT ? OFFSET ?', limit, offset); });
  r('GET', 'admin/audit', ADMIN, c => { const {limit, offset} = pg(c.q); return all('SELECT a.*,u.name FROM audit a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT ? OFFSET ?', limit, offset); });
  r('GET', 'admin/payments', ADMIN, c => { const {limit, offset} = pg(c.q); return all("SELECT p.id,p.kind,p.amount,p.ref,p.status,p.provider,p.created,p.paid_at,p.purpose,p.enrollment_id,COALESCE(u.name,p.name) AS name,COALESCE(u.email,p.email) AS email FROM payments p LEFT JOIN users u ON u.id=p.user_id WHERE p.status IN ('paid','refunded') ORDER BY p.id DESC LIMIT ? OFFSET ?", limit, offset); });
  r('GET', 'admin/export/:s', ADMIN, c => {
    const k = c.p[0], file = {
      students: () => toCsv(['id', 'name', 'email', 'phone', 'church', 'country', 'joined'], all("SELECT id,name,email,phone,church,country,created FROM users WHERE role='student' AND preview_of IS NULL").map(x => Object.values(x))),
      applications: () => toCsv(['id', 'name', 'email', 'programme', 'intake', 'church', 'status', 'created'], all('SELECT a.id,u.name,u.email,p.title,a.intake,a.church,a.status,a.created FROM applications a JOIN users u ON u.id=a.user_id JOIN programs p ON p.id=a.program_id').map(x => Object.values(x))),
      payments: () => toCsv(['ref', 'kind', 'name', 'email', 'amount', 'provider', 'paid_at'], all("SELECT p.ref,p.kind,COALESCE(u.name,p.name),COALESCE(u.email,p.email),p.amount,p.provider,p.paid_at FROM payments p LEFT JOIN users u ON u.id=p.user_id WHERE p.status='paid'").map(x => Object.values(x))),
      grades: () => toCsv(['student', 'email', 'programme', 'module', 'score', 'graded'], all('SELECT u.name,u.email,p.title,m.title,s.score,s.graded_at FROM submissions s JOIN enrollments e ON e.id=s.enrollment_id JOIN users u ON u.id=e.user_id JOIN modules m ON m.id=s.module_id JOIN programs p ON p.id=m.program_id WHERE s.score IS NOT NULL').map(x => Object.values(x)))}[k];
    if (!file) bad('Unknown export', 404);
    audit(c.u.id, 'export', k); return new Raw({type: 'text/csv; charset=utf-8', body: file(), headers: {'Content-Disposition': `attachment; filename="${k}.csv"`}});
  });
}
