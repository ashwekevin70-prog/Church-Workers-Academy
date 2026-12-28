import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {get, all, run, tx, ROOT, db} from '../lib/db.js';
import {bad, v, isEmail, intOr, now, BASE, throttle, saveStream, sniff, Raw, setting, setSetting, audit, toCsv, adminPath, adminPathLocked, rid} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {pitchMail} from '../lib/words.js';
import {hasAccess, canProg, scope, paystackOn, devPay, initPay, newPayment, ensureStudentNo, progressOf} from '../lib/domain.js';
import {paceOf} from './growth.js';
import {classesLine} from '../lib/runs.js';
import {bust} from './auth.js';

const STAFF = ['lecturer', 'admin'], ADMIN = ['admin'];
const pg = q => { const l = intOr(q.limit, 40, 1, 200); return {limit: l, offset: intOr(q.page, 0, 0, 1e6) * l}; };
const CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const mkCode = () => 'SP-' + Array.from(crypto.randomBytes(8), b => CH[b % CH.length]).join('');
const staffFor = pid => all("SELECT u.id,u.name,u.email FROM users u WHERE u.active=1 AND (u.role='admin' OR (u.role='lecturer' AND EXISTS(SELECT 1 FROM staff_programs sp WHERE sp.user_id=u.id AND sp.program_id=?)))", pid);

const BRAND = ['logo', 'signature', 'hero']; // hero: the photograph on the home page
export default function (r) {
  // ----- questions and answers inside each module -----
  const access = (u, m) => (u.role === 'student' ? hasAccess(u.id, m.program_id) : canProg(u, m.program_id));
  r('GET', 'qa/module/:id', 'any', c => {
    const m = get('SELECT id,program_id,title FROM modules WHERE id=?', Number(c.p[0])); if (!m) bad('Not found', 404);
    if (!access(c.u, m)) bad('You do not have access to this module', 403);
    return all('SELECT q.id,q.body,q.created,q.user_id,u.name,u.role FROM qa q JOIN users u ON u.id=q.user_id WHERE q.module_id=? AND q.parent_id IS NULL ORDER BY q.id DESC LIMIT 50', m.id)
      .map(q => ({...q, replies: all('SELECT q.id,q.body,q.created,q.user_id,u.name,u.role FROM qa q JOIN users u ON u.id=q.user_id WHERE q.parent_id=? ORDER BY q.id', q.id)}));
  });
  r('POST', 'qa', 'any', c => {
    throttle('qa:' + c.u.id, 20, 3600e3);
    const body = v(c.b.body, 3000); if (body.length < 3) bad('Write your question or answer first');
    let parent = null, mid = Number(c.b.module_id);
    if (c.b.parent_id) { parent = get('SELECT * FROM qa WHERE id=? AND parent_id IS NULL', Number(c.b.parent_id)); if (!parent) bad('Question not found', 404); mid = parent.module_id; }
    const m = get('SELECT m.id,m.program_id,m.title,p.title AS ptitle FROM modules m JOIN programs p ON p.id=m.program_id WHERE m.id=?', mid); if (!m) bad('Module not found', 404);
    if (!access(c.u, m)) bad('You do not have access to this module', 403);
    const id = Number(run('INSERT INTO qa(module_id,user_id,parent_id,body) VALUES(?,?,?,?)', m.id, c.u.id, parent ? parent.id : null, body).lastInsertRowid);
    if (!parent) for (const s of staffFor(m.program_id)) notify(s, 'New student question', `${c.u.name} asked in ${m.ptitle}, ${m.title}:\n\n${body}`, {text: 'Answer it', url: BASE + '/#questions'});
    else if (parent.user_id !== c.u.id) { const asker = get('SELECT id,name,email FROM users WHERE id=?', parent.user_id); if (asker) notify(asker, c.u.role === 'student' ? 'A classmate replied to your question' : 'Your question was answered', `${m.ptitle}, ${m.title}:\n\n${body}`, {text: 'Open my course', url: BASE + '/#learn'}); }
    return {id};
  });
  r('DELETE', 'qa/:id', 'any', c => {
    const q = get('SELECT * FROM qa WHERE id=?', Number(c.p[0])); if (!q) bad('Not found', 404);
    if (q.user_id !== c.u.id && (c.u.role === 'student' || !access(c.u, get('SELECT program_id FROM modules WHERE id=?', q.module_id) || {}))) bad('This is not open to your account. If you think it should be, please contact the school.', 403);
    tx(() => { run('DELETE FROM qa WHERE parent_id=?', q.id); run('DELETE FROM qa WHERE id=?', q.id); }); return {ok: true};
  });
  r('GET', 'staff/questions', STAFF, c => all(`SELECT q.id,q.body,q.created,u.name,m.title AS module,p.title AS program FROM qa q JOIN users u ON u.id=q.user_id JOIN modules m ON m.id=q.module_id JOIN programs p ON p.id=m.program_id WHERE q.parent_id IS NULL AND NOT EXISTS(SELECT 1 FROM qa x JOIN users xu ON xu.id=x.user_id WHERE x.parent_id=q.id AND xu.role<>'student')${scope(c.u, 'p.id')} ORDER BY q.id LIMIT 100`));

  // ----- the student Q&A page -----
  const withReplies = rows => rows.map(q => ({...q, replies: all('SELECT x.id,x.body,x.created,x.user_id,u.name,u.role FROM qa x JOIN users u ON u.id=x.user_id WHERE x.parent_id=? ORDER BY x.id', q.id)}));
  r('GET', 'qa/mine', 'any', c => withReplies(all('SELECT q.id,q.body,q.created,m.id AS module_id,m.title AS module,p.title AS program FROM qa q JOIN modules m ON m.id=q.module_id JOIN programs p ON p.id=m.program_id WHERE q.user_id=? AND q.parent_id IS NULL ORDER BY q.id DESC LIMIT 100', c.u.id)));
  r('GET', 'qa/feed', 'any', c => {
    if (c.u.role !== 'student') return [];
    const {limit, offset} = pg(c.q), like = '%' + v(c.q.q, 60).replace(/[%_]/g, '') + '%';
    return withReplies(all("SELECT q.id,q.body,q.created,q.user_id,u.name,m.id AS module_id,m.title AS module,p.title AS program FROM qa q JOIN users u ON u.id=q.user_id JOIN modules m ON m.id=q.module_id JOIN programs p ON p.id=m.program_id WHERE q.parent_id IS NULL AND EXISTS(SELECT 1 FROM enrollments e WHERE e.user_id=? AND e.program_id=m.program_id AND e.status IN ('active','completed')) AND (q.body LIKE ? OR m.title LIKE ?) ORDER BY q.id DESC LIMIT ? OFFSET ?", c.u.id, like, like, limit, offset));
  });

  // ----- the secret admin sign-in address -----
  r('GET', 'admin/security', ADMIN, () => ({path: adminPath(), url: BASE + '/' + adminPath(), env_locked: adminPathLocked()}));
  r('POST', 'admin/security/rotate', ADMIN, c => {
    if (adminPathLocked()) bad('The address is fixed by the ADMIN_PATH setting on the server. Change it there.');
    setSetting('admin_path', 'x' + rid(7)); audit(c.u.id, 'admin-address-changed'); return {url: BASE + '/' + adminPath()};
  });

  // ----- sponsorship: a pastor or church pays for many workers -----
  r('POST', 'sponsor/start', 'any', async c => {
    if (!c.u.email_verified) bad('Please confirm your email first', 403);
    throttle('sp:' + c.u.id, 10, 3600e3);
    if (!paystackOn() && !devPay()) bad('Online payment is not set up yet. Please contact the school.', 503);
    const prog = get('SELECT * FROM programs WHERE id=? AND active=1', Number(c.b.program_id)); if (!prog) bad('Choose a programme');
    if (prog.fee <= 0) bad('This programme has no fee to sponsor');
    const emails = [...new Set(String(c.b.emails || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
    if (emails.some(e => !isEmail(e))) bad('One of the email addresses is not valid');
    const seats = Math.max(intOr(c.b.seats, 0, 0, 200), emails.length); if (seats < 1 || seats > 200) bad('Choose between 1 and 200 places');
    const amount = seats * prog.fee, label = v(c.b.label, 80) || c.u.church || c.u.name;
    const ref = newPayment({user_id: c.u.id, kind: 'sponsor', email: c.u.email, name: c.u.name, amount, provider: paystackOn() ? 'paystack' : 'dev', note: JSON.stringify({program_id: prog.id, seats})});
    tx(() => { for (let i = 0; i < seats; i++) run("INSERT INTO vouchers(code,program_id,sponsor_id,email,label,percent,status,payment_ref) VALUES(?,?,?,?,?,100,'pending',?)", mkCode(), prog.id, c.u.id, emails[i] || '', label, ref); });
    return paystackOn() ? {ref, url: await initPay(c.u.email, amount, ref, {sponsor: true})} : {ref, dev: true, amount};
  });
  r('GET', 'sponsor/mine', 'any', c => all("SELECT v.id,v.code,v.email,v.label,v.percent,v.status,v.created,v.used_at,v.enrollment_id,v.share,p.title,p.id AS program_id,u.name AS used_by_name FROM vouchers v JOIN programs p ON p.id=v.program_id LEFT JOIN users u ON u.id=v.used_by WHERE v.sponsor_id=? AND v.status<>'pending' ORDER BY v.id DESC LIMIT 500", c.u.id).map(x => {
    if (!x.enrollment_id) return x;
    if (!x.share) return {...x, progress_hidden: true}; // the worker did not agree to share progress with the sponsor
    const e = get('SELECT * FROM enrollments WHERE id=?', x.enrollment_id); if (!e) return x;
    const pr = progressOf(e.id, e.program_id), pc = paceOf(e, pr.total, pr.done);
    return {...x, enr_status: e.status, done: pr.done, total: pr.total, pace: pc ? pc.state : null};
  }));
  // the sponsor's overview: how many places, how many are in use, and (only for workers who agreed to share) how they are doing
  r('GET', 'sponsor/summary', 'any', c => {
    const vs = all("SELECT v.id,v.status,v.share,v.enrollment_id,v.program_id FROM vouchers v WHERE v.sponsor_id=? AND v.status IN ('unused','used')", c.u.id);
    const out = {places: vs.length, unused: 0, used: 0, studying: 0, graduated: 0, behind: 0, not_started: 0, not_shared: 0};
    for (const x of vs) {
      if (x.status === 'unused') { out.unused++; continue; } out.used++;
      if (!x.share) { out.not_shared++; continue; }
      const en = x.enrollment_id && get('SELECT * FROM enrollments WHERE id=?', x.enrollment_id); if (!en) continue;
      if (en.status === 'completed') out.graduated++; else if (en.status === 'active') { out.studying++; const pr = progressOf(en.id, en.program_id), pc = paceOf(en, pr.total, pr.done); if (pc && pc.state === 'behind') out.behind++; } else out.not_started++;
    }
    return out;
  });
  r('POST', 'pay/redeem', 'any', c => {
    throttle('rd:' + c.u.id, 10, 3600e3);
    const e = get("SELECT * FROM enrollments WHERE id=? AND user_id=? AND status='pending_payment'", Number(c.b.enrollment_id), c.u.id); if (!e) bad('There is nothing to pay for here', 404);
    const code = v(c.b.code, 30).toUpperCase().replace(/\s/g, ''), vc = get('SELECT * FROM vouchers WHERE code=?', code);
    if (!vc || vc.status !== 'unused') bad('That code is not valid or was already used');
    if (vc.program_id !== e.program_id) bad('That code is for a different programme');
    if (get("SELECT 1 AS ok FROM vouchers WHERE enrollment_id=? AND status='used'", e.id)) bad('A code has already been used on this place. Only one code can be applied.');
    if (get('SELECT 1 AS ok FROM intake_award_uses WHERE enrollment_id=?', e.id)) bad('This place already has an intake scholarship. Only one discount can be applied.');
    if (vc.email && vc.email.toLowerCase() !== c.u.email.toLowerCase()) bad('That code was issued to a different email address');
    const due = e.amount_due - e.amount_paid, covered = Math.min(due, Math.ceil(due * vc.percent / 100)); let active = false;
    tx(() => {
      run("UPDATE vouchers SET status='used',used_by=?,enrollment_id=?,used_at=?,share=? WHERE id=?", c.u.id, e.id, now(), vc.sponsor_id && (c.b.share === true || c.b.share === '1' || c.b.share === 1 || c.b.share === 'on') ? 1 : 0, vc.id);
      run('UPDATE enrollments SET amount_due=amount_due-? WHERE id=?', covered, e.id);
      const n = get('SELECT * FROM enrollments WHERE id=?', e.id);
      if (n.amount_paid >= n.amount_due) { run("UPDATE enrollments SET status='active',activated=? WHERE id=?", now(), e.id); active = true; }
    });
    if (active) { ensureStudentNo(c.u.id); notify(c.u, 'Your place is confirmed', `Your code covered your tuition. Someone believes in the work you do, so give your studies your best.\n\n${classesLine(get('SELECT * FROM enrollments WHERE id=?', e.id))}`, {text: 'Start learning', url: BASE + '/#course/' + e.id}); }
    return {active, covered, remaining: Math.max(0, due - covered)};
  });
  r('POST', 'admin/vouchers', ADMIN, c => {
    const prog = get('SELECT id FROM programs WHERE id=?', Number(c.b.program_id)); if (!prog) bad('Choose a programme');
    const n = intOr(c.b.count, 1, 1, 500), pct = intOr(c.b.percent, 100, 1, 100), label = v(c.b.label, 80) || 'Scholarship';
    tx(() => { for (let i = 0; i < n; i++) run("INSERT INTO vouchers(code,program_id,sponsor_id,label,percent,status) VALUES(?,?,?,?,?,'unused')", mkCode(), prog.id, c.u.id, label, pct); });
    audit(c.u.id, 'vouchers-create', 'prog:' + prog.id, `${n} x ${pct}% ${label}`); return {created: n};
  });
  r('GET', 'admin/vouchers', ADMIN, c => { const {limit, offset} = pg(c.q); return all("SELECT v.id,v.code,v.email,v.label,v.percent,v.status,v.created,p.title,u.name AS used_by_name,s.name AS sponsor FROM vouchers v JOIN programs p ON p.id=v.program_id LEFT JOIN users u ON u.id=v.used_by LEFT JOIN users s ON s.id=v.sponsor_id WHERE v.status<>'pending' ORDER BY v.id DESC LIMIT ? OFFSET ?", limit, offset); });
  r('POST', 'admin/vouchers/:id/void', ADMIN, c => { run("UPDATE vouchers SET status='void' WHERE id=? AND status='unused'", Number(c.p[0])); audit(c.u.id, 'voucher-void', 'vou:' + c.p[0]); return {ok: true}; });

  // ----- scholarships -----
  r('POST', 'scholarship', 'any', c => {
    throttle('sc:' + c.u.id, 5, 24 * 3600e3);
    const prog = get('SELECT id,title FROM programs WHERE id=? AND active=1', Number(c.b.program_id)); if (!prog) bad('Choose a programme');
    const reason = v(c.b.reason, 3000); if (reason.length < 20) bad('Please tell us a little more about your need (a few sentences)');
    if (get("SELECT 1 AS ok FROM scholarship_requests WHERE user_id=? AND program_id=? AND status='pending'", c.u.id, prog.id)) bad('You already asked for help with this programme. We will reply soon.', 409);
    run('INSERT INTO scholarship_requests(user_id,program_id,reason) VALUES(?,?,?)', c.u.id, prog.id, reason);
    for (const s of staffFor(0)) notify(s, 'New scholarship request', `${c.u.name} asked for a scholarship for ${prog.title}.`, {text: 'Review it', url: BASE + '/#scholarships'});
    return {ok: true};
  });
  r('GET', 'scholarship/mine', 'any', c => all('SELECT s.id,s.status,s.note,s.created,p.title FROM scholarship_requests s JOIN programs p ON p.id=s.program_id WHERE s.user_id=? ORDER BY s.id DESC', c.u.id));
  r('GET', 'admin/scholarships', ADMIN, c => { const {limit, offset} = pg(c.q), st = ['pending', 'approved', 'declined'].includes(c.q.status) ? c.q.status : 'pending'; return all('SELECT s.id,s.reason,s.status,s.note,s.created,u.name,u.email,u.church,p.title FROM scholarship_requests s JOIN users u ON u.id=s.user_id JOIN programs p ON p.id=s.program_id WHERE s.status=? ORDER BY s.id DESC LIMIT ? OFFSET ?', st, limit, offset); });
  r('POST', 'admin/scholarships/:id/decide', ADMIN, c => {
    const s = get("SELECT * FROM scholarship_requests WHERE id=? AND status='pending'", Number(c.p[0])); if (!s) bad('Not found or already decided', 404);
    const u = get('SELECT id,name,email FROM users WHERE id=?', s.user_id), prog = get('SELECT title FROM programs WHERE id=?', s.program_id), note = v(c.b.note, 500);
    if (c.b.status === 'declined') { run("UPDATE scholarship_requests SET status='declined',note=?,decided_at=? WHERE id=?", note, now(), s.id); notify(u, 'About your scholarship request', `We are sorry. We cannot offer a scholarship for ${prog.title} at this time.${note ? '\n\n' + note : ''}`); }
    else if (c.b.status === 'approved') {
      const pct = intOr(c.b.percent, 100, 1, 100), code = mkCode();
      const vid = Number(run("INSERT INTO vouchers(code,program_id,sponsor_id,email,label,percent,status) VALUES(?,?,?,?,'Scholarship',?,'unused')", code, s.program_id, c.u.id, u.email, pct).lastInsertRowid);
      run("UPDATE scholarship_requests SET status='approved',note=?,voucher_id=?,decided_at=? WHERE id=?", note, vid, now(), s.id);
      notify(u, 'Your scholarship is approved', `Good news. We will cover ${pct}% of your tuition for ${prog.title}.${pitchMail(prog.title)}\n\nYour code: ${code}\n\nApply to the programme, then enter the code on the payment page.${note ? '\n\n' + note : ''}`, {text: 'Apply now', url: BASE + '/#apply'});
    } else bad('Choose approve or decline');
    audit(c.u.id, 'scholarship-' + c.b.status, 'sch:' + s.id, note); return {ok: true};
  });

  // ----- certificate logo and signature -----
  r('PUT', 'admin/brand/:s', ADMIN, async c => {
    const k = c.p[0]; if (!BRAND.includes(k)) bad('Unknown image', 404);
    const max = k === 'hero' ? 3 : 1, dest = path.join(ROOT, 'storage', 'brand', k); await saveStream(c.req, dest, max * 1024 * 1024);
    const t = sniff(dest); if (t !== 'png' && t !== 'jpg') { fs.unlinkSync(dest); bad(`Please upload a PNG or JPG image under ${max} MB`); }
    setSetting('brand_' + k, t === 'png' ? 'image/png' : 'image/jpeg'); setSetting('brand_ver', String(Date.now())); bust(); audit(c.u.id, 'brand-upload', k); return {ok: true};
  }, {raw: true});
  // take a logo, signature or certificate background away again
  r('DELETE', 'admin/brand/:s', ADMIN, c => {
    const k = c.p[0]; if (!BRAND.includes(k)) bad('Unknown image', 404);
    try { fs.unlinkSync(path.join(ROOT, 'storage', 'brand', k)); } catch {}
    setSetting('brand_' + k, ''); setSetting('brand_ver', String(Date.now())); bust(); audit(c.u.id, 'brand-remove', k); return {ok: true};
  });
  r('GET', 'brand/:s', null, c => {
    const k = c.p[0], f = path.join(ROOT, 'storage', 'brand', k), t = BRAND.includes(k) && setting('brand_' + k);
    // Kevin Ashwe's signature is built in; one uploaded in Admin takes its place
    if (k === 'signature' && (!t || !fs.existsSync(f))) return new Raw({type: 'image/png', stream: fs.createReadStream(new URL('../lib/brand/signature.png', import.meta.url)), headers: {'Cache-Control': c.q.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300'}});
    if (!t || !fs.existsSync(f)) bad('Not found', 404);
    // a link carrying ?v= changes whenever the picture changes, so the browser may keep it for a year instead of asking again every 5 minutes
    return new Raw({type: t, stream: fs.createReadStream(f), headers: {'Cache-Control': c.q.v ? 'public, max-age=31536000, immutable' : 'public, max-age=300'}});
  });

  // ----- backups you can take off the server -----
  r('GET', 'admin/backup', ADMIN, c => {
    const f = path.join(ROOT, 'backups', 'download-' + Date.now() + '.db');
    db.exec(`VACUUM INTO '${f.replace(/'/g, "''")}'`);
    const s = fs.createReadStream(f); s.on('close', () => fs.unlink(f, () => {}));
    audit(c.u.id, 'backup-download');
    return new Raw({type: 'application/octet-stream', stream: s, headers: {'Content-Disposition': `attachment; filename="academy-backup-${new Date().toISOString().slice(0, 10)}.db"`, 'Cache-Control': 'no-store'}});
  });
  r('GET', 'admin/export-vouchers', ADMIN, () => new Raw({type: 'text/csv; charset=utf-8', headers: {'Content-Disposition': 'attachment; filename="vouchers.csv"'}, body: toCsv(['code', 'programme', 'percent', 'label', 'email', 'status', 'sponsor'], all("SELECT v.code,p.title,v.percent,v.label,v.email,v.status,u.name FROM vouchers v JOIN programs p ON p.id=v.program_id LEFT JOIN users u ON u.id=v.sponsor_id WHERE v.status<>'pending'").map(x => Object.values(x)))}));
}
