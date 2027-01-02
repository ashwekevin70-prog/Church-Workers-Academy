import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {Readable} from 'node:stream';
import {get, all, run, tx, ROOT} from '../lib/db.js';
import {HttpError, bad, v, isEmail, setting, throttle, saveStream, sniff, rid, now, Raw, intOr, BASE, dropUser, money, safeEq, PROD} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {pitchMail} from '../lib/words.js';
import {paceOf} from './growth.js';
import {donatePurposes} from './site.js';
import {pageInfo, renderPage} from '../lib/pages.js';
import {logEvent, logOnce} from '../lib/activity.js';
import {autoApprove, sendReceived, alertAdmins, approve} from '../lib/admissions.js';
import {examLive, instalmentsOn, firstPart, gradeOf, examOnlyGrade, classOf, courseResult, transcriptData, MARKS, hasAccess, activeEnr, programReady, isAlumni, isStudent, feeFor, newEnrollment, awardLine, publicRuns, embedUrl, quizForStudent, gradeQuiz, countRight, writtenOf, moduleBlock, courseScore, assignmentsOf, extraEarly, giveExtraDays, EXTRA_DAYS, DAY_ONE, orientation, gradeOfStrict, progressOf, tryIssue, paystackOn, devPay, initPay, verifyPay, paidUsd, newPayment, settle, boardWhere, canProg, wrongQuestions, requireTests} from '../lib/domain.js';

import {graduationStatus} from './academic.js';
import {runsOn, upcomingRuns, findRun, runState, runLabel, todayISO, classesLine} from '../lib/runs.js';
import {isOpen, closedError} from './waitlist.js';
import {lcOn, courseChecks, quizGate, lcGuide, LC, windowEnd, tracksOf, trackModule, trackLocked} from '../lib/checks.js';
const pg = q => { const l = intOr(q.limit, 30, 1, 100); return {limit: l, offset: intOr(q.page, 0, 0, 1e6) * l}; };

export default function (r) {
  // ----- documents -----
  r('PUT', 'docs', 'any', async c => {
    if (get('SELECT COUNT(*) AS n FROM user_docs WHERE user_id=?', c.u.id).n >= 10) bad('You can upload up to 10 files');
    const file = `${c.u.id}-${rid(6)}`, dest = path.join(ROOT, 'storage', 'docs', file);
    await saveStream(c.req, dest, 5 * 1024 * 1024);
    const t = sniff(dest); if (!t) { fs.unlinkSync(dest); bad('Please upload a PDF, JPG or PNG file'); }
    let orig = 'file'; try { orig = decodeURIComponent(c.req.headers['x-filename'] || 'file'); } catch {}
    orig = v(orig, 120);
    const id = Number(run('INSERT INTO user_docs(user_id,file,orig,mime,size) VALUES(?,?,?,?,?)', c.u.id, file, orig, t, fs.statSync(dest).size).lastInsertRowid);
    return {id, orig, type: t};
  }, {raw: true});
  r('GET', 'docs', 'any', c => all('SELECT id,orig,mime,created FROM user_docs WHERE user_id=? ORDER BY id DESC', c.u.id));

  // ----- the free public course: by application, like every programme (one click for a signed-in student) -----
  r('POST', 'free/start', 'any', c => {
    if (c.u.role !== 'student') bad('Only students can take courses', 403);
    const prog = (c.b.program_id ? get('SELECT * FROM programs WHERE id=? AND active=1 AND fee=0', Number(c.b.program_id)) : get('SELECT * FROM programs WHERE active=1 AND fee=0 ORDER BY pos,id LIMIT 1')); if (!prog) bad('There is no free course open right now', 404);
    const have = get("SELECT id,status FROM enrollments WHERE user_id=? AND program_id=? AND status IN ('active','completed') ORDER BY id DESC LIMIT 1", c.u.id, prog.id);
    if (have) return {enrollment_id: have.id, status: have.status, existing: true};
    if (!isOpen(prog)) closedError(prog);
    throttle('fs:' + c.u.id, 10, 3600e3);
    // the free programme is by application too: a signed-in student applies with one click, using the details on their account,
    // and the programme's own approval settings decide whether they start now or wait for the admissions team
    if (get("SELECT 1 AS ok FROM applications WHERE user_id=? AND program_id=? AND status='submitted'", c.u.id, prog.id)) return {status: 'submitted', existing: true};
    const u = get('SELECT * FROM users WHERE id=?', c.u.id), reasons = [];
    if (!prog.auto_admit) reasons.push('This programme needs staff approval');
    if (!autoApprove()) reasons.push('Waiting for approval by the admissions team');
    const appId = Number(run('INSERT INTO applications(user_id,program_id,intake,church,role_text,testimony,docs,reason,details) VALUES(?,?,?,?,?,?,?,?,?)', u.id, prog.id, '', u.church || '', v(c.b.role_text, 120), v(c.b.testimony, 3000) || 'Applied from the student portal', '[]', reasons.join('; '), JSON.stringify({country: u.country || '', source: 'portal'})).lastInsertRowid);
    logEvent(c.u, 'apply', prog.title + ' (free course)', {ref: 'programme:' + prog.id, ip: c.ip});
    alertAdmins(u, prog, reasons);
    if (reasons.length) { sendReceived(u, prog, true); return {status: 'submitted'}; }
    const enr = approve(get('SELECT * FROM applications WHERE id=?', appId));
    return {enrollment_id: enr.id, status: enr.status};
  });
  // ----- apply: qualify, then pay -----
  r('POST', 'applications', 'any', c => {
    const u = c.u, b = c.b; throttle('ap:' + u.id, 12, 3600e3);
    if (!u.email_verified) bad('Please confirm your email first. Check your inbox for the link.', 403);
    if (setting('intake_open', '1') !== '1') bad('Applications are closed right now');
    const prog = get('SELECT * FROM programs WHERE id=? AND active=1', Number(b.program_id)); if (!prog) bad('Choose a programme');
    if (!isOpen(prog)) closedError(prog);
    if (get("SELECT 1 AS ok FROM enrollments WHERE user_id=? AND program_id=? AND status IN ('pending_payment','active','completed')", u.id, prog.id)) bad('You already have a place in this programme', 409);
    if (get("SELECT 1 AS ok FROM applications WHERE user_id=? AND program_id=? AND status='submitted'", u.id, prog.id)) bad('Your application is already waiting for review', 409);
    if (prog.fee > 0 && setting('require_signoff', '0') === '1' && !programReady(prog.id)) bad('This programme is still being finalised and is not open for applications yet. Please check again soon.', 403);
    // every paid programme lasts 21 days: the student chooses which one to join
    const chosen = prog.fee > 0 && runsOn() ? findRun(b.run) : null; if (prog.fee > 0 && runsOn() && !chosen) bad('Choose the intake you want to join. The list shows the intakes that are still open.');
    const church = v(b.church, 120) || u.church; if (!church) bad('Enter your church');
    if (v(b.role_text, 120).length < 2) bad('Enter your role in church');
    if (v(b.testimony, 3000).length < 10) bad('Tell us in a sentence or two why you want to study');
    const pastor = v(b.pastor_name, 100); if (pastor.length < 2) bad('Enter your pastor\u2019s name');
    if (!b.confirm) bad('Please confirm that the information you gave is true');
    const phone = v(b.phone, 40) || u.phone; if (!phone) bad('Enter your phone or WhatsApp number');
    const ids = (Array.isArray(b.doc_ids) ? b.doc_ids : []).map(Number).filter(n => get('SELECT 1 AS ok FROM user_docs WHERE id=? AND user_id=?', n, u.id));
    if (prog.require_docs && !ids.length) bad('Please upload your credentials for this programme');
    const reasons = [];
    if (prog.prereq_id && !get("SELECT 1 AS ok FROM enrollments WHERE user_id=? AND program_id=? AND status='completed'", u.id, prog.prereq_id)) reasons.push('Prerequisite not completed: ' + get('SELECT title FROM programs WHERE id=?', prog.prereq_id).title);
    if (get("SELECT 1 AS ok FROM enrollments WHERE user_id=? AND status='revoked'", u.id)) reasons.push('An earlier admission was revoked');
    if (!prog.auto_admit) reasons.push('This programme needs staff approval');
    else if (prog.fee > 0 && !autoApprove()) reasons.push('Waiting for approval by the admissions team');
    const country = v(b.country, 60) || u.country, details = {country, state: v(b.state, 60), education: v(b.education, 60), years: v(b.years, 10), pastor_name: pastor, pastor_phone: v(b.pastor_phone, 40), heard: v(b.heard, 80), route: b.route === 'rpl' ? 'rpl' : 'prerequisite', rpl_portfolio: b.route === 'rpl' ? v(b.rpl_portfolio, 2000) : '', specialization: v(b.specialization, 60), group_code: v(b.group_code, 40), confirmed: now()};
    if (details.route === 'rpl') reasons.push('Recognition of Prior Learning: credential review, pastor or overseer letter and placement assessment needed');
    run('UPDATE users SET church=?,phone=?,country=? WHERE id=?', church, phone, country, u.id); dropUser(u.id);
    const appId = Number(run('INSERT INTO applications(user_id,program_id,intake,church,role_text,testimony,docs,reason,details) VALUES(?,?,?,?,?,?,?,?,?)', u.id, prog.id, chosen ? chosen.start : v(b.intake, 30), church, v(b.role_text, 120), v(b.testimony, 3000), JSON.stringify(ids), reasons.join('; '), JSON.stringify(details)).lastInsertRowid);
    alertAdmins(u, prog, reasons);
    if (reasons.length) {
      sendReceived(u, prog, true);
      return {status: 'submitted', reasons};
    }
    const enr = newEnrollment(u.id, prog, false, '', chosen); logEvent(u, 'apply', prog.title + (enr.status === 'active' ? ' (admitted)' : ' (admitted, to pay)'), {ref: 'programme:' + prog.id, ip: c.ip});
    run("UPDATE applications SET status='approved',enrollment_id=? WHERE id=?", enr.id, appId);
    if (enr.status === 'pending_payment') notify(u, 'You qualify. Pay to start', `You qualify for ${prog.title}.${enr.award ? ' ' + awardLine(enr.award) : ''} Pay the tuition of ${money(enr.amount_due - enr.amount_paid)} to confirm your place. Once it is paid, your lessons open in the portal on the first day of your intake.${pitchMail(prog.title)}`, {text: 'Pay and start', url: BASE + '/#pay/' + enr.id});
    else if (enr.award) notify(u, 'You are admitted, with a scholarship', `You are admitted to ${prog.title}. ${awardLine(enr.award)} ${classesLine(enr)}`, {text: 'Open my classes', url: BASE + '/#dashboard'});
    return {status: 'approved', enrollment_id: enr.id, pay: enr.status === 'pending_payment', amount: enr.amount_due - enr.amount_paid, active: enr.status === 'active', scholarship: enr.award ? {percent: enr.award.percent, covered: enr.award.covered} : null};
  });
  // the intakes a person can still join (public: shown on the programme pages, the admissions page and the application form)
  r('GET', 'runs', null, () => ({on: runsOn(), today: todayISO(), runs: publicRuns()}));
  r('GET', 'applications/mine', 'any', c => all(`SELECT a.id,a.status,a.reason,a.created,p.title,e.id AS enrollment_id,e.status AS enr_status,e.amount_due,e.amount_paid,e.attempt FROM applications a JOIN programs p ON p.id=a.program_id LEFT JOIN enrollments e ON e.id=a.enrollment_id WHERE a.user_id=? ORDER BY a.id DESC`, c.u.id));
  r('GET', 'pay/info/:id', 'any', c => {
    const e = get("SELECT e.id,e.status,e.amount_due,e.amount_paid,e.attempt,p.title FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.id=? AND e.user_id=?", Number(c.p[0]), c.u.id); if (!e) bad('Not found', 404); return {...e, instalments: instalmentsOn(), min_pay: Math.max(1, Math.min(e.amount_due - e.amount_paid, e.status === 'pending_payment' ? firstPart(e.amount_due) - e.amount_paid : 1))};
  });

  // ----- payments -----
  r('POST', 'pay/start', 'any', async c => {
    throttle('pay:' + c.u.id, 20, 3600e3);
    const e = get("SELECT * FROM enrollments WHERE id=? AND user_id=? AND status IN ('pending_payment','active') AND amount_paid<amount_due", Number(c.b.enrollment_id), c.u.id); if (!e) bad('There is nothing to pay for here', 404);
    if (!paystackOn() && !devPay()) bad('Online payment is not set up yet. Please contact the school.', 503);
    const left = e.amount_due - e.amount_paid, lo = Math.max(1, Math.min(left, e.status === 'pending_payment' ? firstPart(e.amount_due) - e.amount_paid : 1));
    const due = left; if (c.b.amount != null && Math.round(Number(c.b.amount)) !== left) bad(`Tuition is paid in full: ${money(left)}. Use a discount code if you have one.`);
    const ref = newPayment({user_id: c.u.id, enrollment_id: e.id, kind: 'tuition', email: c.u.email, name: c.u.name, amount: due, provider: paystackOn() ? 'paystack' : 'dev'});
    return paystackOn() ? {ref, url: await initPay(c.u.email, due, ref, {enrollment_id: e.id})} : {ref, dev: true};
  });
  const payOut = ref => { const out = get('SELECT status,kind,enrollment_id,amount FROM payments WHERE ref=?', ref); return out; };
  r('POST', 'pay/verify', null, async c => {
    throttle('pv:' + c.ip, 60, 600e3);
    const p = get('SELECT * FROM payments WHERE ref=?', v(c.b.ref, 40)); if (!p) bad('Payment not found', 404);
    if (p.status !== 'paid' && paystackOn()) { const x = await verifyPay(p.ref); if (x) settle(p.ref, x.amount); }
    return payOut(p.ref);
  });
  r('POST', 'pay/dev-confirm', null, c => {
    if (!devPay()) bad('Not available', 404);
    const p = get('SELECT ref FROM payments WHERE ref=?', v(c.b.ref, 40)); if (!p) bad('Payment not found', 404);
    settle(p.ref); return payOut(p.ref);
  });
  r('POST', 'give', null, async c => {
    throttle('gv:' + c.ip, 10, 3600e3);
    const amt = intOr(c.b.amount, 0, 0, 1e6), email = v(c.b.email, 200).toLowerCase();
    if (!isEmail(email) || amt < 1) bad('Enter a valid email and an amount of at least 1 dollar');
    if (!paystackOn() && !devPay()) bad('Online giving is not set up yet. Please contact the school.', 503);
    const purposes = donatePurposes(), purpose = purposes.includes(v(c.b.purpose, 80)) ? v(c.b.purpose, 80) : purposes[0];
    const ref = newPayment({kind: 'gift', user_id: c.u ? c.u.id : null, name: v(c.b.name, 100), email, purpose, amount: amt, note: v(c.b.message, 300), provider: paystackOn() ? 'paystack' : 'dev'});
    if (c.u) logEvent(c.u, 'donation_started', purpose + ' ' + money(amt), {ref});
    return paystackOn() ? {ref, url: await initPay(email, amt, ref, {gift: true})} : {ref, dev: true};
  });
  r('POST', 'paystack/webhook', null, c => {
    if (!paystackOn()) bad('Off', 404);
    const sig = crypto.createHmac('sha512', process.env.PAYSTACK_SECRET).update(c.rawBody || '').digest('hex');
    if (!safeEq(sig, c.req.headers['x-paystack-signature'] || '')) bad('Bad signature', 401);
    const d = c.b.data;
    if (c.b.event === 'charge.success' && d) { const usd = paidUsd(String(d.reference), d.currency, d.amount); if (usd != null) settle(String(d.reference), usd); }
    return {ok: true};
  }, {noCsrf: true});

  // ----- learning -----
  r('GET', 'learn/courses', 'any', c => {
    const rows = all('SELECT e.*,p.title,p.level,p.pass_mark,p.auto_cert FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.user_id=? ORDER BY e.id DESC', c.u.id);
    return rows.map(e => {
      const cert = get('SELECT serial,issued,status,reason FROM certificates WHERE enrollment_id=?', e.id) || null;
      const out = {id: e.id, program_id: e.program_id, title: e.title, level: e.level, status: e.status, run_start: e.run_start, run_end: e.run_end, run: runState(e), run_label: e.run_start ? runLabel(e.run_start, e.run_end) : '', attempt: e.attempt, amount_due: e.amount_due, amount_paid: e.amount_paid, note: e.note, pass_mark: e.pass_mark, cert, ...progressOf(e.id, e.program_id)};
      out.pace = paceOf(e, out.total, out.done); out.mentor = e.mentor_id ? (get('SELECT name FROM users WHERE id=?', e.mentor_id) || {}).name || null : null;
      // the lessons, notes and exam questions are sent only while the student's run is open (a graduate keeps their materials)
      if (e.status === 'active' && (out.run.state === 'before' || out.run.state === 'ended')) { out.locked = out.run.state; }
      else if (e.status === 'active' || e.status === 'completed') {
        const done = new Set(all('SELECT module_id FROM progress WHERE enrollment_id=?', e.id).map(x => Number(x.module_id)));
        const qb = Object.fromEntries(all('SELECT module_id,MAX(pct) b,COUNT(*) n FROM quiz_attempts WHERE enrollment_id=? GROUP BY module_id', e.id).map(x => [x.module_id, x]));
        const wp = Object.fromEntries(all("SELECT module_id,COUNT(*) n FROM quiz_attempts WHERE enrollment_id=? AND w_status='pending' GROUP BY module_id", e.id).map(x => [x.module_id, x.n]));
        const wb = Object.fromEntries(all('SELECT module_id,MAX(score) b,COUNT(*) n,SUM(score IS NULL) pend FROM submissions WHERE enrollment_id=? GROUP BY module_id', e.id).map(x => [x.module_id, x]));
        const progRow = get('SELECT * FROM programs WHERE id=?', e.program_id), PASS = progRow.pass_mark;
        out.grading = progRow.grading; out.cert_kind = progRow.cert_kind; out.lc = lcOn(progRow);
        const tm = out.lc && trackModule(e.program_id), tracks = tm ? tracksOf(tm.id) : [], mine = tracks.find(t => t.code === e.track);
        if (tracks.length) out.track = {module_id: tm.id, code: mine ? mine.code : '', title: mine ? mine.title : '', locked: trackLocked(e), options: tracks.map(t => ({code: t.code, title: t.title}))};
        if (e.status === 'active' && EXTRA_DAYS[e.title] && !e.extra_days && out.run.state === 'open' && (out.run.days_left <= 7 || extraEarly(e.title))) out.extra = EXTRA_DAYS[e.title];
        if (orientation(e.title)) out.orient = {done: !!e.oriented_at, mentor: e.mentor_name || ''};
        if (e.status === 'active' && DAY_ONE[e.title] && out.run.state === 'open' && Date.now() < Date.parse(e.run_start) + 7 * 864e5) out.day_one = DAY_ONE[e.title];
        out.modules = all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', e.program_id).map(m => {
          const cs = courseScore(e.id, m, progRow);
          return {
            id: m.id, pos: m.pos, title: m.title, term: m.term, credits: m.credits, notes: m.notes, has_pdf: !!(m.handout_file || m.handout_url), video: embedUrl(m.video_url), live: m.live_url,
            quiz: examLive(m) && !(m.quiz_draw || m.quiz_minutes) ? quizForStudent(m.quiz) : [], timed: !!(m.quiz_draw || m.quiz_minutes), quiz_minutes: m.quiz_minutes || 0, quiz_written: (writtenOf(m) || {}).take || 0, quiz_pending: wp[m.id] || 0, quiz_count: examLive(m) ? Math.min(m.quiz_draw || 1e9, quizForStudent(m.quiz).length) : 0,
            quiz_locked: e.status === 'active' ? quizGate(e, m, progRow) : '', lc: out.lc ? courseChecks(e, m) : null, needs_work: cs.items.length ? 1 : 0, test_ready: examLive(m), project: !cs.exam_max, pass_mark: PASS, audio: !!m.audio_url, done: done.has(m.id),
            block: e.status === 'active' && !done.has(m.id) ? moduleBlock(e, m, progRow) : '', quiz_best: cs.exam_pct, quiz_tries: cs.exam_tries, exam_marks: cs.exam, exam_max: cs.exam_max,
            assignments: cs.items.map(x => ({no: x.no, title: x.title, brief: x.brief + (mine && tm.id === m.id && mine.task ? `\n\n**Your track task (${mine.title}).** ${mine.task}` : ''), marks: x.marks, out_of: x.out_of, files: x.files ? all('SELECT id,orig FROM work_files WHERE enrollment_id=? AND module_id=? AND assignment_no=? AND submission_id IS NULL ORDER BY id', e.id, m.id, x.no) : undefined, best: x.best, pending: x.pending, tries: x.tries})),
            score: {total: cs.total, max: cs.max, pct: cs.pct, assignments: cs.assignments, assignments_max: cs.assignments_max},
            work_best: cs.items.length ? cs.assignments : null, work_pending: cs.items.reduce((t, x) => t + x.pending, 0), work_n: cs.items.reduce((t, x) => t + x.tries, 0)};
        });
        out.graduation = graduationStatus(e); out.cert_kind = progRow.cert_kind; out.fee = progRow.fee;
        out.deferments = all('SELECT d.id,d.status,d.new_date,m.title AS course FROM deferments d JOIN modules m ON m.id=d.module_id WHERE d.enrollment_id=? ORDER BY d.id DESC LIMIT 5', e.id);
      }
      return out;
    });
  });
  // Course materials are for viewing on the school's pages. Students never get a download link:
  // the handout opens inline, the audio is streamed through the school (so its real address is never shown), and videos are embedded.
  const canSee = (c, m) => c.u.role !== 'student' ? (c.u.role === 'admin' || canProg(c.u, m.program_id)) : hasAccess(c.u.id, m.program_id);
  const FRAMEABLE = {'Content-Security-Policy': "frame-ancestors 'self'", 'X-Frame-Options': 'SAMEORIGIN', 'X-Content-Type-Options': 'nosniff'};
  async function relay(c, url, okTypes, fallbackType) {
    if (!/^https:\/\//.test(url) && !(!PROD && /^http:\/\/(127\.0\.0\.1|localhost)[:\/]/.test(url))) bad('This file cannot be shown', 404);
    const h = {}; if (c.req.headers.range) h.Range = c.req.headers.range;
    let r; try { r = await fetch(url, {headers: h, redirect: 'follow', signal: AbortSignal.timeout(20000)}); } catch { bad('The file could not be loaded right now. Please try again.', 502); }
    if (!r.ok && r.status !== 206) bad('The file could not be loaded right now. Please try again.', 502);
    const type = (r.headers.get('content-type') || fallbackType).split(';')[0].trim();
    if (!okTypes.test(type)) bad('This file is not in a format that can be shown here', 502);
    const keep = {}; for (const k of ['content-length', 'content-range', 'accept-ranges']) if (r.headers.get(k)) keep[k.replace(/(^|-)./g, x => x.toUpperCase())] = r.headers.get(k);
    return new Raw({status: r.status, type, stream: Readable.fromWeb(r.body), headers: {...keep, 'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline'}});
  }
  // The ORIGINAL PDF is for staff only. A student can never download it: students read the handout as page pictures (see below).
  r('GET', 'files/handout/:id', 'any', async c => {
    const m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); if (!m) bad('Not found', 404);
    if (!canSee(c, m)) bad('You do not have access to this file', 403);
    if (c.u.role === 'student') { logOnce(c.u, 'handout_download_blocked', m.title, 'module:' + m.id, 600, {ip: c.ip}); bad('Handouts are view-only and cannot be downloaded. Open the handout from your course page.', 403); }
    const name = (m.title.replace(/[^\w\- ]+/g, '').trim().slice(0, 60) || 'handout') + '.pdf';
    const dispo = c.q.download === '1' ? `attachment; filename="${name}"` : 'inline';
    if (m.handout_file) {
      const f = path.join(ROOT, 'storage', 'handouts', path.basename(m.handout_file)); if (!fs.existsSync(f)) bad('File missing', 404);
      return new Raw({type: 'application/pdf', stream: fs.createReadStream(f), headers: {...FRAMEABLE, 'Content-Disposition': dispo, 'Cache-Control': 'private, no-store'}});
    }
    if (m.handout_url) { const out = await relay(c, m.handout_url, /^application\/pdf$/, 'application/pdf'); out.headers = {...out.headers, ...FRAMEABLE, 'Content-Disposition': dispo}; return out; }
    bad('No handout for this module', 404);
  });
  // Handouts are shown as pictures of the pages: the PDF file itself is never sent to a student.
  // A handout that is a link to a PDF elsewhere is fetched once by the school's server, kept privately, and shown the same way.
  async function cacheUrlPdf(url) {
    const f = path.join(ROOT, 'storage', 'handouts', 'u-' + crypto.createHash('sha1').update(url).digest('hex').slice(0, 20) + '.pdf');
    if (fs.existsSync(f)) return f;
    if (!/^https:\/\//.test(url) && !(!PROD && /^http:\/\/(127\.0\.0\.1|localhost)[:\/]/.test(url))) bad('This file cannot be shown', 404);
    let r; try { r = await fetch(url, {redirect: 'follow', signal: AbortSignal.timeout(30000)}); } catch { bad('The file could not be loaded right now. Please try again.', 502); }
    if (!r.ok) bad('The file could not be loaded right now. Please try again.', 502);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 60 * 1024 * 1024 || buf.subarray(0, 4).toString() !== '%PDF') bad('This file is not in a format that can be shown here', 502);
    fs.writeFileSync(f + '.part', buf); fs.renameSync(f + '.part', f); return f;
  }
  const handoutFile = async c => {
    const m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); if (!m) bad('Not found', 404);
    if (!canSee(c, m)) bad('You do not have access to this file', 403);
    const f = m.handout_file ? path.join(ROOT, 'storage', 'handouts', path.basename(m.handout_file)) : m.handout_url ? await cacheUrlPdf(m.handout_url) : '';
    return {m, f};
  };
  r('GET', 'files/handout/:id/info', 'any', async c => {
    let m, f; try { ({m, f} = await handoutFile(c)); } catch (e) { if (c.u.role === 'student' || !(e instanceof HttpError) || e.code !== 502) throw e; m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); f = ''; }
    if (!m.handout_file && !m.handout_url) bad('No handout for this module', 404);
    const i = f ? await pageInfo(f) : null; if (i) return {mode: 'images', pages: i.pages};
    // a student is never given the PDF as a fallback; only staff may preview it that way
    if (c.u.role === 'student') bad('The reader is not available for this handout right now. Please try again later or tell the school.', 503);
    return {mode: 'pdf'};
  });
  r('GET', 'files/handout/:id/page/:id', 'any', async c => {
    const {m, f} = await handoutFile(c), n = Number(c.p[1]); if (!f || !n || n < 1) bad('Not found', 404);
    const i = await pageInfo(f); if (!i || n > i.pages) bad('Not found', 404);
    if (c.u.role === 'student' && n === 1) logOnce(c.u, 'handout_view', m.title, 'module:' + m.id, 600, {ip: c.ip});
    let out; try { out = await renderPage(f, n); } catch { bad('The page could not be prepared. Please try again.', 502); }
    return new Raw({type: 'image/jpeg', stream: fs.createReadStream(out), headers: {'Cache-Control': 'private, no-store', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff'}});
  });
  r('GET', 'files/audio/:id', 'any', async c => {
    const m = get('SELECT * FROM modules WHERE id=?', Number(c.p[0])); if (!m || !m.audio_url) bad('Not found', 404);
    if (!canSee(c, m)) bad('You do not have access to this file', 403);
    if (c.u.role === 'student') {
      // Students can only stream: the browser's own audio player asks for it as media. A pasted link, a "save as" or a plain download request is refused.
      const dest = String(c.req.headers['sec-fetch-dest'] || ''), mode = String(c.req.headers['sec-fetch-mode'] || '');
      const asMedia = dest ? /^(audio|video)$/.test(dest) : !!c.req.headers.range;
      if (!asMedia || mode === 'navigate') bad('Audio lectures can be played on the course page but cannot be downloaded.', 403);
      logOnce(c.u, 'audio_play', m.title, 'module:' + m.id, 900, {ip: c.ip});
    }
    const out = await relay(c, m.audio_url, /^(audio\/|video\/mp4$|application\/ogg$)/, 'audio/mpeg'); out.headers = {...out.headers, 'Accept-Ranges': out.headers['Accept-Ranges'] || 'bytes'}; return out;
  });
  r('POST', 'learn/progress', 'any', c => {
    const m = get('SELECT m.*,p.pass_mark FROM modules m JOIN programs p ON p.id=m.program_id WHERE m.id=?', Number(c.b.module_id)); if (!m) bad('Not found', 404);
    const e = activeEnr(c.u.id, m.program_id);
    if (get('SELECT 1 AS ok FROM progress WHERE enrollment_id=? AND module_id=?', e.id, m.id)) { run('DELETE FROM progress WHERE enrollment_id=? AND module_id=?', e.id, m.id); return {done: false}; }
    const block = moduleBlock(e, m, get('SELECT * FROM programs WHERE id=?', m.program_id)); if (block) bad(block);
    run('INSERT INTO progress(enrollment_id,module_id,done_at) VALUES(?,?,?)', e.id, m.id, now()); logEvent(c.u, 'course_done', m.title, {ref: 'module:' + m.id, ip: c.ip});
    const cert = tryIssue(e.id);
    return {done: true, graduated: !!(cert && cert.status === 'valid'), enrollment_id: e.id};
  });
  r('POST', 'learn/quiz', 'any', c => {
    throttle('qz:' + c.u.id, 30, 600e3);
    const m = get('SELECT m.*,p.pass_mark,p.grading FROM modules m JOIN programs p ON p.id=m.program_id WHERE m.id=?', Number(c.b.module_id)); if (!m || !examLive(m)) bad('There is no exam here yet', 404);
    const e = activeEnr(c.u.id, m.program_id);
    const max = intOr(setting('quiz_attempts', '3'), 3, 1, 20), n = get('SELECT COUNT(*) AS n FROM quiz_attempts WHERE enrollment_id=? AND module_id=?', e.id, m.id).n;
    if (n >= max) bad(`You have used all ${max} attempts for this exam. Ask your lecturer for another chance.`);
    const gate = quizGate(e, m, get('SELECT * FROM programs WHERE id=?', m.program_id)); if (gate) bad(gate, 403);
    // a drawn or timed quiz is graded against the questions this student was given, in the order they were given
    let raw = m.quiz, answers = Array.isArray(c.b.answers) ? c.b.answers : [], late = false, wq = [];
    if (m.quiz_draw || m.quiz_minutes) {
      const s = get('SELECT * FROM quiz_sessions WHERE id=? AND enrollment_id=? AND module_id=? AND finished=0', intOr(c.b.session_id, 0), e.id, m.id); if (!s) bad('This quiz is no longer open. Please start it again.', 409);
      raw = s.items; if (s.deadline && Date.now() > s.deadline + 90e3) { answers = []; late = true; }
      if (s.written && !late) { try { wq = JSON.parse(s.written); } catch { wq = []; } }
      run('UPDATE quiz_sessions SET finished=1 WHERE id=?', s.id);
    }
    // a quiz with written answers: the other questions are marked now, and the written answers wait for a tutor (they count 0 until then)
    const mine = Array.isArray(c.b.written) ? c.b.written : [], wmax = wq.reduce((t, x) => t + (x.marks || 5), 0);
    wq = wq.map((x, i) => { const answer = v(mine[i], 6000); return {n: x.n, from: x.from, q: x.q, guide: x.guide, marks: x.marks || 5, answer, words: answer ? answer.split(/\s+/).filter(Boolean).length : 0}; });
    const [ok, qn] = wq.length ? countRight(raw, answers) : [0, 0], pending = wq.some(x => x.answer);
    const pct = wq.length ? Math.round(ok / (qn + wmax) * 100) : gradeQuiz(raw, answers);
    if (wq.length) run('INSERT INTO quiz_attempts(enrollment_id,module_id,pct,obj,obj_n,written,w_status) VALUES(?,?,?,?,?,?,?)', e.id, m.id, pct, ok, qn, JSON.stringify(wq), pending ? 'pending' : 'marked');
    else run('INSERT INTO quiz_attempts(enrollment_id,module_id,pct) VALUES(?,?,?)', e.id, m.id, pct);
    logEvent(c.u, 'exam', `${m.title}: ${pct}%`, {ref: 'module:' + m.id, ip: c.ip});
    const examMax = m.grading === 'exam_only' ? 100 : MARKS.exam;
    const mustPass = m.grading !== 'exam_only' || LC({id: m.program_id}).exam_pass;
    return {pct, passed: mustPass ? pct >= m.pass_mark : true, pass_mark: mustPass ? m.pass_mark : null, marks: Math.round(pct * examMax) / 100, max: examMax, grade: m.grading === 'exam_only' ? examOnlyGrade(pct, m.pass_mark) : undefined, left: max - n - 1, ...(wq.length ? {written: {pending, objective: ok, objective_n: qn, max: wmax}} : {}), pass_mark: m.pass_mark, wrong: pct >= m.pass_mark ? [] : wrongQuestions(raw, answers), late};
  });
  r('POST', 'learn/submit', 'any', c => {
    throttle('sb:' + c.u.id, 20, 3600e3);
    const m = get('SELECT * FROM modules WHERE id=?', Number(c.b.module_id)); if (!m) bad('Not found', 404);
    const e = activeEnr(c.u.id, m.program_id);
    const prog = get('SELECT * FROM programs WHERE id=?', m.program_id), asg = assignmentsOf(m, prog), no = Number(c.b.assignment_no || 1);
    if (!asg.length) bad('This course has no written assignments. It ends with a digital exam.');
    if (!asg.find(x => x.no === no)) bad('That assignment does not exist', 404);
    const body = v(c.b.body, 8000); if (body.length < 2) bad('Write your answer first');
    if (get('SELECT COUNT(*) AS n FROM submissions WHERE enrollment_id=? AND module_id=? AND assignment_no=? AND score IS NULL', e.id, m.id, no).n >= 1) bad('Please wait until your earlier work is graded');
    const cap = intOr(setting('assignment_attempts', '2'), 2, 1, 20), back = get('SELECT graded_at FROM submissions WHERE enrollment_id=? AND module_id=? AND assignment_no=? AND score IS NOT NULL ORDER BY id DESC LIMIT 1', e.id, m.id, no);
    // one resubmission after the tutor's feedback, within 7 days (the rules settled on 30 December 2026)
    if (cap === 2 && back && back.graded_at && Date.now() - new Date(String(back.graded_at).replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(back.graded_at) ? '' : 'Z')).getTime() > 7 * 864e5) bad('The 7 days for sending this assignment again have passed.');
    if (get('SELECT COUNT(*) AS n FROM submissions WHERE enrollment_id=? AND module_id=? AND assignment_no=?', e.id, m.id, no).n >= cap) bad(cap === 2 ? 'You have already sent this assignment again once. The better mark counts.' : `You have used all ${cap} submissions for this assignment. Ask your lecturer.`);
    const mine = "enrollment_id=? AND module_id=? AND assignment_no=? AND submission_id IS NULL";
    if (asg.find(x => x.no === no).files && !get('SELECT 1 AS ok FROM work_files WHERE ' + mine + ' LIMIT 1', e.id, m.id, no)) bad('Upload your files first. This assignment needs them.');
    tx(() => { const sid = Number(run('INSERT INTO submissions(enrollment_id,module_id,body,assignment_no) VALUES(?,?,?,?)', e.id, m.id, body, no).lastInsertRowid); run('UPDATE work_files SET submission_id=? WHERE ' + mine, sid, e.id, m.id, no); }); logEvent(c.u, 'assignment_submit', `${m.title}, assignment ${no}`, {ref: 'module:' + m.id, ip: c.ip}); return {ok: true};
  });
  // extra days at the end of the intake, for any student who asks (the programmes in EXTRA_DAYS), once
  // the Day 1 orientation sheet, with the leader the student names at the foot of it
  const orientEnr = c => { const e = get('SELECT e.*,p.title FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.id=? AND e.user_id=?', Number(c.p[0]), c.u.id); if (!e || !orientation(e.title)) bad('Not found', 404); return e; };
  r('GET', 'learn/orientation/:id', 'any', c => { const e = orientEnr(c); return {id: e.id, title: e.title, body: orientation(e.title), mentor_name: e.mentor_name || '', mentor_contact: e.mentor_contact || '', done: !!e.oriented_at}; });
  r('POST', 'learn/orientation/:id', 'any', c => {
    const e = orientEnr(c), name = String(c.b.mentor_name || '').trim().slice(0, 120), contact = String(c.b.mentor_contact || '').trim().slice(0, 160);
    if (name.length < 3) bad('Write the name of the leader'); if (contact.length < 5) bad('Write a phone number or an email address for them');
    run('UPDATE enrollments SET mentor_name=?,mentor_contact=?,oriented_at=CASE WHEN oriented_at IS NULL OR oriented_at=\'\' THEN ? ELSE oriented_at END WHERE id=?', name, contact, now(), e.id);
    if (!e.oriented_at) logEvent(c.u, 'orientation', e.title, {ref: 'enr:' + e.id, ip: c.ip}); return {ok: true};
  });
  r('POST', 'learn/extra-days/:id', 'any', c => {
    const e = get('SELECT e.*,p.title FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.id=? AND e.user_id=?', Number(c.p[0]), c.u.id); if (!e) bad('Not found', 404);
    const s = runState(e); if (e.status !== 'active' || s.state === 'ended') bad('Your intake has ended. Write to the school and ask for your extra days.', 409);
    if (s.state === 'open' && s.days_left > 7 && !extraEarly(e.title)) bad('You can ask for extra days in the last 7 days of your intake.', 409);
    const g = giveExtraDays(e, e.title); logEvent(c.u, 'extra_days', `${e.title}: ${g.days} days, to ${g.end}`, {ref: 'enr:' + e.id, ip: c.ip}); return g;
  });
  r('GET', 'learn/transcript', 'any', c => transcriptData(c.u.id));
  r('GET', 'learn/certificate/:id', 'any', c => {
    const e = get('SELECT e.id,e.program_id FROM enrollments e WHERE e.id=? AND e.user_id=?', Number(c.p[0]), c.u.id); if (!e) bad('Not found', 404);
    const cert = get('SELECT * FROM certificates WHERE enrollment_id=?', e.id);
    if (!cert) bad('Your certificate is not ready yet.', 403);
    if (cert.status === 'denied') bad('A certificate was not issued: ' + (cert.reason || 'please contact the school'), 403);
    if (cert.status === 'revoked') bad('This certificate was revoked: ' + (cert.reason || 'please contact the school'), 403);
    const p = get('SELECT title,level,cert_kind FROM programs WHERE id=?', e.program_id);
    const sno = get('SELECT student_no FROM users WHERE id=?', c.u.id).student_no;
    return {name: c.u.name, student_no: sno, programme: p.title, level: p.level, serial: cert.serial, date: cert.issued, modules_completed: progressOf(e.id, e.program_id).total, signer_name: setting('cert_signer_name', '') || 'Kevin Ashwe', signer_title: setting('cert_signer_title', '') || 'Founder', has_logo: !!setting('brand_logo'), has_sig: true, kind: p.cert_kind, classification: p.cert_kind === 'attendance' ? null : ((transcriptData(c.u.id).items.find(x => x.id === e.id) || {}).classification || null), footer: setting('cert_footer', ''), site_name: setting('site_name', 'Church Workers Academy')};
  });

  // ----- board -----
  r('GET', 'board', 'any', c => {
    const {limit, offset} = pg(c.q), id = c.u.id;
    const items = c.u.role !== 'student'
      ? all('SELECT a.id,a.title,a.body,a.audience,a.pinned,a.created,u.name AS author,p.title AS program FROM announcements a LEFT JOIN users u ON u.id=a.author_id LEFT JOIN programs p ON p.id=a.program_id ORDER BY a.pinned DESC,a.id DESC LIMIT ? OFFSET ?', limit, offset)
      : all(`SELECT a.id,a.title,a.body,a.audience,a.pinned,a.created,u.name AS author,p.title AS program FROM announcements a LEFT JOIN users u ON u.id=a.author_id LEFT JOIN programs p ON p.id=a.program_id WHERE ${boardWhere} ORDER BY a.pinned DESC,a.id DESC LIMIT ? OFFSET ?`, +isStudent(id), +isAlumni(id), id, limit, offset);
    return {items, seen: c.u.board_seen};
  });
  r('GET', 'board/unread', 'any', c => c.u.role !== 'student' ? {unread: 0} : {unread: get(`SELECT COUNT(*) AS n FROM announcements a WHERE a.id>? AND ${boardWhere}`, c.u.board_seen, +isStudent(c.u.id), +isAlumni(c.u.id), c.u.id).n});
  r('POST', 'board/seen', 'any', c => { run('UPDATE users SET board_seen=(SELECT COALESCE(MAX(id),0) FROM announcements) WHERE id=?', c.u.id); dropUser(c.u.id); return {ok: true}; });

  // ----- alumni forum -----
  const alum = c => { if (c.u.role === 'student' && !isAlumni(c.u.id)) bad('The alumni forum is for graduates', 403); };
  r('GET', 'forum', 'any', c => { alum(c); const {limit, offset} = pg(c.q); return all('SELECT f.id,f.title,f.pinned,f.created,f.last_activity,u.name,(SELECT COUNT(*) FROM forum x WHERE x.parent_id=f.id) AS replies FROM forum f JOIN users u ON u.id=f.user_id WHERE f.parent_id IS NULL ORDER BY f.pinned DESC,f.last_activity DESC LIMIT ? OFFSET ?', limit, offset); });
  r('GET', 'forum/:id', 'any', c => {
    alum(c); const {limit, offset} = pg(c.q);
    const root = get('SELECT f.id,f.title,f.body,f.pinned,f.created,f.user_id,u.name FROM forum f JOIN users u ON u.id=f.user_id WHERE f.id=? AND f.parent_id IS NULL', Number(c.p[0])); if (!root) bad('Not found', 404);
    return {root, replies: all('SELECT f.id,f.body,f.created,f.user_id,u.name FROM forum f JOIN users u ON u.id=f.user_id WHERE f.parent_id=? ORDER BY f.id LIMIT ? OFFSET ?', root.id, limit, offset)};
  });
  r('POST', 'forum', 'any', c => {
    alum(c); throttle('fo:' + c.u.id, 15, 600e3);
    const body = v(c.b.body, 5000), pid = c.b.parent_id ? Number(c.b.parent_id) : null; if (body.length < 2) bad('Write something first');
    if (pid) { if (!get('SELECT id FROM forum WHERE id=? AND parent_id IS NULL', pid)) bad('Thread not found', 404); }
    else if (v(c.b.title, 140).length < 3) bad('Give your topic a title');
    const id = Number(run('INSERT INTO forum(user_id,parent_id,title,body) VALUES(?,?,?,?)', c.u.id, pid, pid ? '' : v(c.b.title, 140), body).lastInsertRowid);
    if (pid) run('UPDATE forum SET last_activity=? WHERE id=?', now(), pid);
    return {id};
  });
  r('DELETE', 'forum/:id', 'any', c => {
    alum(c); const f = get('SELECT * FROM forum WHERE id=?', Number(c.p[0])); if (!f) bad('Not found', 404);
    if (f.user_id !== c.u.id && c.u.role === 'student') bad('This is not open to your account. If you think it should be, please contact the school.', 403);
    tx(() => { run('DELETE FROM forum WHERE parent_id=?', f.id); run('DELETE FROM forum WHERE id=?', f.id); }); return {ok: true};
  });
  r('POST', 'forum/:id/pin', ['admin', 'lecturer'], c => { run('UPDATE forum SET pinned=1-pinned WHERE id=? AND parent_id IS NULL', Number(c.p[0])); return {ok: true}; });
}
