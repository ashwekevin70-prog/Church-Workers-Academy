// The Student Rules and Regulations (read and accepted in the portal), the conduct hold, and the honest video review each student
// records before graduating. The admin watches each review and accepts it or asks for a new one.
import fs from 'node:fs';
import path from 'node:path';
import {get, all, run, ROOT} from '../lib/db.js';
import {bad, v, BASE, Raw, audit, setting, setSetting, saveStream, ipOf, toCsv, rid} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {fill} from '../lib/content.js';
import {tryIssue, progressOf} from '../lib/domain.js';
import {rulesVersion, rulesAccepted, needsVideo, reviewOf, reviewOpen, videoOn, rulesOn, needsPastor} from '../lib/standing.js';
import {bust} from './auth.js';

const ADMIN = ['admin'], DIR = path.join(ROOT, 'storage', 'reviews'), MAX = 60 * 1024 * 1024;
fs.mkdirSync(DIR, {recursive: true});
const admins = () => all("SELECT id,name,email FROM users WHERE role='admin' AND active=1");
// graduate every programme that was only waiting for this
const retry = uid => { for (const e of all("SELECT id FROM enrollments WHERE user_id=? AND status='active'", uid)) { try { tryIssue(e.id); } catch {} } };
// MP4 and MOV (phones), WebM (recorded in the browser)
function videoType(f) {
  const b = Buffer.alloc(12), fd = fs.openSync(f, 'r'); fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd);
  if (b.slice(4, 8).toString() === 'ftyp') return b.slice(8, 10).toString() === 'qt' ? ['mov', 'video/quicktime'] : ['mp4', 'video/mp4'];
  if (b.slice(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return ['webm', 'video/webm'];
  return null;
}
// a video plays and seeks only when it is sent in parts (range requests)
function stream(c, r, name) {
  const f = path.join(DIR, path.basename(r.file || '')); if (!r.file || !fs.existsSync(f)) bad('This video has been archived and is no longer on the server', 404);
  const size = fs.statSync(f).size, m = /^bytes=(\d*)-(\d*)$/.exec(c.req.headers.range || ''), h = {'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store'};
  if (c.q.dl === '1') { const n = name || `video-review-${r.enrollment_id}${path.extname(r.file)}`; h['Content-Disposition'] = `attachment; filename="${n.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(n)}`; }
  if (!m) return new Raw({type: r.mime, stream: fs.createReadStream(f), headers: {...h, 'Content-Length': String(size)}});
  let start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]), end = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) return new Raw({status: 416, type: r.mime, headers: {...h, 'Content-Range': `bytes */${size}`}, body: ''});
  return new Raw({status: 206, type: r.mime, stream: fs.createReadStream(f, {start, end}), headers: {...h, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1)}});
}
const ownEnr = c => { const e = get('SELECT e.*,p.title,p.fee FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.id=? AND e.user_id=?', Number(c.p[0]), c.u.id); if (!e) bad('Not found', 404); return e; };
const DETAILS = `SELECT r.*,(r.file<>'') AS has_file,u.id AS user_id,u.name,u.email,u.student_no,u.phone,u.country,u.church AS u_church,p.title,p.level,e.status AS enr_status,e.run_start,e.run_end,
  a.church AS a_church,a.role_text,a.details AS a_details,c.serial FROM video_reviews r JOIN enrollments e ON e.id=r.enrollment_id JOIN users u ON u.id=r.user_id JOIN programs p ON p.id=e.program_id
  LEFT JOIN applications a ON a.id=(SELECT MAX(id) FROM applications WHERE enrollment_id=e.id) LEFT JOIN certificates c ON c.enrollment_id=e.id AND c.status='valid'`;
const pj = s => { try { return JSON.parse(s || '{}') || {}; } catch { return {}; } };
const detailsOf = x => {
  const d = pj(x.a_details);
  return {id: x.id, status: x.status, note: x.note, consent: x.consent, size: x.size, created: x.created, reviewed_at: x.reviewed_at, has_file: x.has_file, text: x.text || '', enrollment_id: x.enrollment_id, published: !!x.published_at,
    user_id: x.user_id, name: x.name, email: x.email, student_no: x.student_no || '', phone: x.phone || d.phone || '', country: x.country || d.country || '',
    church: x.u_church || x.a_church || d.church || '', role: x.role_text || d.role_text || '', pastor: d.pastor_name || '', title: x.title, level: x.level,
    intake: x.run_start ? `${x.run_start} to ${x.run_end}` : '', enr_status: x.enr_status, serial: x.serial || ''};
};
// the downloaded file says whose review it is: "Grace Okon - CWA-2026-0012 - Certificate in Ministry Operations - 2026-12-04.mp4"
const fileName = (x, ext) => [x.name, x.student_no, x.title, String(x.created || '').slice(0, 10)].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) + ext;
const reviewOut = r => r ? {status: r.status, note: r.note, consent: !!r.consent, created: r.created, reviewed_at: r.reviewed_at, has_file: !!r.file, text: r.text || ''} : null;
// a student records while the programme is active, or after graduating when the Academy has reopened an accepted review
const mayRecord = (e, x) => e.status === 'active' || (e.status === 'completed' && !!x && x.status !== 'accepted');

const PUB = DETAILS + " WHERE r.published_at IS NOT NULL AND r.status='accepted' AND r.consent=1 AND r.file<>''";
export const publicVideos = () => all(PUB + ' ORDER BY r.published_at DESC LIMIT 30').map(detailsOf).map(x => ({id: x.id, name: x.name, country: x.country})); // only the name and country are public
export default function (r) {
  // ---- the student ----
  r('GET', 'rules', 'any', c => {
    const p = get("SELECT title,body FROM pages WHERE slug='student-rules'") || {title: 'Student Rules and Regulations', body: ''}, a = rulesAccepted(c.u.id);
    return {title: p.title, body: fill(p.body), version: rulesVersion(), accepted_at: a ? a.at : null, required: rulesOn()};
  });
  r('POST', 'rules/accept', 'any', c => {
    if (c.u.role !== 'student') bad('Only students accept the Student Rules', 403);
    if (c.b.agree !== true) bad('Tick the box to say you have read and accept the rules');
    run('INSERT OR IGNORE INTO rules_accept(user_id,version,ip) VALUES(?,?,?)', c.u.id, rulesVersion(), ipOf(c.req));
    audit(c.u.id, 'rules-accept', 'user:' + c.u.id, 'version ' + rulesVersion()); retry(c.u.id);
    return {ok: true, accepted_at: rulesAccepted(c.u.id).at};
  });
  // ---- the Pastor's one-line confirmation of good standing, before a certificate is issued ----
  const pastorOut = e => ({enrollment_id: e.id, title: e.title, required: needsPastor(e), asked: !!e.pastor_key, email: e.pastor_email || '', link: e.pastor_key ? `${BASE}/#standing/${e.pastor_key}` : '', confirmed_at: e.pastor_ok_at || '', confirmed_by: e.pastor_ok_name || '',
    pastor_name: pj((get('SELECT details FROM applications WHERE enrollment_id=? ORDER BY id DESC', e.id) || {}).details).pastor_name || ''});
  r('GET', 'pastor/:id', 'any', c => pastorOut(ownEnr(c)));
  r('POST', 'pastor/:id', 'any', c => {
    const e = ownEnr(c); if (e.pastor_ok_at) bad('Your Pastor has already confirmed your good standing');
    if (!['active', 'completed'].includes(e.status)) bad('Your programme is not active');
    const email = v(c.b.email, 160).toLowerCase(); if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) bad('Check the email address');
    if (email && email === String(c.u.email || '').toLowerCase()) bad('Give your Pastor\'s own email address, not yours');
    const key = e.pastor_key || rid(16); run('UPDATE enrollments SET pastor_key=?,pastor_email=? WHERE id=?', key, email, e.id);
    if (email) notify({email, name: v(c.b.name, 120) || 'Pastor'}, `Please confirm ${c.u.name}'s good standing`, `${c.u.name} is completing ${e.title} at Church Workers Academy, and has named you as their Pastor.\n\nBefore the Academy issues a certificate, it asks the student's Pastor to confirm, in one line, that the student is in good standing in their Local Church. It takes about a minute, and you do not need an account.\n\nIf you cannot confirm it, the same page lets you tell the Academy privately.`, {text: 'Confirm good standing', url: `${BASE}/#standing/${key}`});
    audit(c.u.id, 'pastor-ask', 'enr:' + e.id, email ? 'email' : 'link'); return pastorOut(ownEnr(c));
  });
  const byKey = c => { const k = String(c.p[0] || ''); const e = /^[0-9a-f]{32}$/.test(k) && get('SELECT e.*,p.title,p.fee,u.name,u.church,u.email AS u_email FROM enrollments e JOIN programs p ON p.id=e.program_id JOIN users u ON u.id=e.user_id WHERE e.pastor_key=?', k); if (!e) bad('This link is not valid. Ask the student to send it again.', 404); return e; };
  r('GET', 'good-standing/:s', null, c => { const e = byKey(c); return {student: e.name, church: e.church || '', title: e.title, confirmed_at: e.pastor_ok_at || ''}; });
  r('POST', 'good-standing/:s', null, c => {
    const e = byKey(c), name = v(c.b.name, 120), line = v(c.b.line, 400);
    if (c.u && c.u.id === e.user_id) bad('This page is for your Pastor. Send them the link.', 403);
    if (name.length < 3) bad('Please write your name');
    const student = {id: e.user_id, name: e.name, email: e.u_email};
    if (c.b.confirm !== true) {
      for (const a of admins()) notify(a, 'A Pastor could not confirm good standing', `${name} was asked to confirm the good standing of ${e.name} (${e.title}) and did not confirm it.${line ? `\n\nThey wrote: ${line}` : ''}`, {text: 'Open the student', url: `${BASE}/#student/${e.user_id}`});
      audit(0, 'pastor-decline', 'enr:' + e.id, name); return {ok: true, confirmed: false};
    }
    if (e.pastor_ok_at) return {ok: true, confirmed: true};
    run("UPDATE enrollments SET pastor_ok_at=?,pastor_ok_name=?,pastor_ok_line=?,pastor_ok_by='pastor' WHERE id=?", new Date().toISOString(), name, line || `I confirm that ${e.name} is in good standing in our Local Church.`, e.id);
    audit(0, 'pastor-confirm', 'enr:' + e.id, `${name} from ${ipOf(c.req)}`); notify(student, 'Your Pastor has confirmed your good standing', `${name} has confirmed your good standing in your Local Church for ${e.title}. Thank you for serving well.`, {text: 'Open my dashboard', url: BASE + '/#dashboard'});
    retry(e.user_id); return {ok: true, confirmed: true};
  });
  r('POST', 'admin/enrollments/:id/pastor-ok', ADMIN, c => {
    const e = get('SELECT * FROM enrollments WHERE id=?', Number(c.p[0])) || bad('Not found', 404), on = c.b.on !== false, note = v(c.b.note, 300);
    if (on && note.length < 3) bad('Write how the Pastor confirmed it, for example "By phone on 3 March"');
    run('UPDATE enrollments SET pastor_ok_at=?,pastor_ok_name=?,pastor_ok_line=?,pastor_ok_by=? WHERE id=?', on ? new Date().toISOString() : '', on ? 'Recorded by the Academy' : '', on ? note : '', on ? 'admin' : '', e.id);
    audit(c.u.id, on ? 'pastor-confirm' : 'pastor-clear', 'enr:' + e.id, note); if (on) retry(e.user_id); return {ok: true};
  });
  r('GET', 'review/:id', 'any', c => {
    const e = ownEnr(c), pr = progressOf(e.id, e.program_id);
    const x = reviewOf(e.id);
    return {enrollment_id: e.id, title: e.title, status: e.status, can_record: mayRecord(e, x), required: needsVideo(e) || !!x, open: reviewOpen(pr.done, pr.total), done: pr.done, total: pr.total, need: Math.ceil(pr.total / 2), review: reviewOut(reviewOf(e.id))};
  });
  r('PUT', 'review/:id', 'any', async c => {
    const e = ownEnr(c), pr = progressOf(e.id, e.program_id), old = reviewOf(e.id);
    if (!mayRecord(e, old)) bad(e.status === 'completed' ? 'You have already graduated from this programme' : 'Your programme is not active');
    if (!reviewOpen(pr.done, pr.total)) bad(`You can record your review once you have completed ${Math.ceil(pr.total / 2)} of your ${pr.total} courses`);
    if (old && old.status === 'accepted') bad('Your video review has already been accepted');
    const tmp = path.join(DIR, `up-${e.id}-${Date.now()}.tmp`); await saveStream(c.req, tmp, MAX);
    const t = videoType(tmp); if (!t) { fs.unlinkSync(tmp); bad('That file is not a video we can play. Record it here, or upload an MP4 or MOV video from your phone.'); }
    const size = fs.statSync(tmp).size; if (size < 20 * 1024) { fs.unlinkSync(tmp); bad('That video is too short. Please record your review again.'); }
    const name = `review-${e.id}-${Date.now()}.${t[0]}`; fs.renameSync(tmp, path.join(DIR, name));
    if (old && old.file) fs.unlink(path.join(DIR, path.basename(old.file)), () => {});
    const consent = c.q.consent === '1' ? 1 : 0;
    run(`INSERT INTO video_reviews(enrollment_id,user_id,file,mime,size,consent,status,note,created,sends) VALUES(?,?,?,?,?,?,'submitted','',CURRENT_TIMESTAMP,1)
      ON CONFLICT(enrollment_id) DO UPDATE SET text='',sends=video_reviews.sends+1,published_at=NULL,file=excluded.file,mime=excluded.mime,size=excluded.size,consent=excluded.consent,status='submitted',note='',created=CURRENT_TIMESTAMP,reviewed_at=NULL,reviewed_by=NULL`, e.id, c.u.id, name, t[1], size, consent);
    for (const a of admins()) notify(a, 'A video review is waiting', `${c.u.name} has recorded a video review of ${e.title}. Watch it, then accept it or ask for a new one.`, {text: 'Watch it', url: BASE + '/#reviewsadmin'});
    audit(c.u.id, 'review-upload', 'enr:' + e.id, String(size)); return {ok: true, review: reviewOut(reviewOf(e.id))};
  }, {raw: true});
  // feedback in writing, in place of the video, as long as the student wishes: any honest feedback is accepted, it does not need to be praise
  r('POST', 'review/:id/text', 'any', c => {
    const e = ownEnr(c), pr = progressOf(e.id, e.program_id), old = reviewOf(e.id);
    if (!mayRecord(e, old)) bad(e.status === 'completed' ? 'You have already graduated from this programme' : 'Your programme is not active');
    if (!reviewOpen(pr.done, pr.total)) bad(`You can send your feedback once you have completed ${Math.ceil(pr.total / 2)} of your ${pr.total} courses`);
    if (old && old.status === 'accepted') bad('Your feedback has already been accepted');
    const text = v(c.b.text, 30000), n = text.split(/\s+/).filter(Boolean).length; if (n < 5) bad('Please write your feedback in your own words.');
    if (old && old.file) fs.unlink(path.join(DIR, path.basename(old.file)), () => {});
    run(`INSERT INTO video_reviews(enrollment_id,user_id,file,mime,size,consent,status,note,created,sends,text) VALUES(?,?,'','',0,?,'submitted','',CURRENT_TIMESTAMP,1,?)
      ON CONFLICT(enrollment_id) DO UPDATE SET sends=video_reviews.sends+1,published_at=NULL,file='',mime='',size=0,consent=excluded.consent,status='submitted',note='',created=CURRENT_TIMESTAMP,reviewed_at=NULL,reviewed_by=NULL,text=excluded.text`, e.id, c.u.id, c.b.consent === true || c.b.consent === '1' ? 1 : 0, text);
    for (const a of admins()) notify(a, 'Written feedback is waiting', `${c.u.name} has written their feedback on ${e.title}. Read it, then accept it or ask for a new one.`, {text: 'Read it', url: BASE + '/#reviewsadmin'});
    audit(c.u.id, 'review-text', 'enr:' + e.id, String(n)); return {ok: true, review: reviewOut(reviewOf(e.id))};
  });
  r('GET', 'review/:id/video', 'any', c => { const e = ownEnr(c), x = reviewOf(e.id); if (!x) bad('Not found', 404); return stream(c, x, fileName(detailsOf(get(DETAILS + ' WHERE r.id=?', x.id)), path.extname(x.file || ''))); });

  // video testimonies on the public testimonies page: accepted, shared with the student's consent, and picked by an admin
  r('GET', 'testimony-videos', null, () => publicVideos());  // only the name and country are public
  r('GET', 'testimony-videos/:id/video', null, c => { const x = get(PUB + ' AND r.id=?', Number(c.p[0])) || bad('Not found', 404); c.q.dl = ''; return stream(c, x); });

  // suggestions for improving the Academy, sent at any time
  r('GET', 'suggestions', 'any', c => all('SELECT id,body,status,created FROM suggestions WHERE user_id=? ORDER BY id DESC LIMIT 50', c.u.id));
  r('POST', 'suggestions', 'any', c => {
    if (c.u.role !== 'student') bad('Only students send suggestions here', 403);
    const body = v(c.b.body, 3000); if (body.length < 10) bad('Write your suggestion in a sentence or two');
    if (get("SELECT COUNT(*) n FROM suggestions WHERE user_id=? AND created>datetime('now','-1 day')", c.u.id).n >= 10) bad('You have sent many suggestions today. Please send more tomorrow.', 429);
    run('INSERT INTO suggestions(user_id,body) VALUES(?,?)', c.u.id, body);
    for (const a of admins()) notify(a, 'A new suggestion from a student', `${c.u.name} wrote:\n\n${body}`, {text: 'Read suggestions', url: BASE + '/#suggestadmin'});
    audit(c.u.id, 'suggestion', 'user:' + c.u.id); return {ok: true};
  });

  // ---- the admin ----
  r('GET', 'admin/suggestions', ADMIN, c => {
    const st = ['new', 'read'].includes(c.q.status) ? c.q.status : '';
    return {counts: Object.fromEntries(all('SELECT status,COUNT(*) n FROM suggestions GROUP BY status').map(x => [x.status, x.n])),
      items: all(`SELECT s.id,s.body,s.status,s.created,u.name,u.email,u.student_no,(SELECT GROUP_CONCAT(p.title,', ') FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.user_id=u.id) AS programmes
        FROM suggestions s JOIN users u ON u.id=s.user_id WHERE (?='' OR s.status=?) ORDER BY (s.status='new') DESC,s.id DESC LIMIT 300`, st, st)};
  });
  r('POST', 'admin/suggestions/:id', ADMIN, c => {
    const x = get('SELECT id FROM suggestions WHERE id=?', Number(c.p[0])) || bad('Not found', 404);
    run('UPDATE suggestions SET status=? WHERE id=?', c.b.status === 'new' ? 'new' : 'read', x.id); return {ok: true};
  });
  r('GET', 'admin/reviews', ADMIN, c => {
    const st = ['submitted', 'accepted', 'redo'].includes(c.q.status) ? c.q.status : '';
    return {require_video: videoOn(), rules_version: rulesVersion(), rules_accepted: get('SELECT COUNT(*) n FROM rules_accept WHERE version=?', rulesVersion()).n,
      on_server: get("SELECT COUNT(*) n,COALESCE(SUM(size),0) bytes FROM video_reviews WHERE file<>''"),
      counts: Object.fromEntries(all('SELECT status,COUNT(*) n FROM video_reviews GROUP BY status').map(x => [x.status, x.n])),
      reviews: all(DETAILS + " WHERE (?='' OR r.status=?) ORDER BY (r.status='submitted') DESC,r.created DESC LIMIT 300", st, st).map(detailsOf)};
  });
  r('GET', 'admin/reviews/:id/video', ADMIN, c => { const x = get(DETAILS + ' WHERE r.id=?', Number(c.p[0])) || bad('Not found', 404); return stream(c, x, fileName(detailsOf(x), path.extname(x.file || ''))); });
  // every review with the student's details, in one spreadsheet. The "Video file" column matches the downloaded file's name.
  r('GET', 'admin/reviews.csv', ADMIN, () => {
    const rows = all(DETAILS + ' ORDER BY r.created DESC').map(detailsOf).map(x => [x.name, x.student_no, x.email, x.phone, x.country, x.church, x.role, x.pastor, x.title, x.level, x.intake,
      {submitted: 'Waiting', accepted: 'Accepted', redo: 'New one requested'}[x.status] || x.status, x.consent ? 'Yes' : 'No', x.created, x.reviewed_at || '', x.serial, x.has_file ? 'On the server' : 'Removed after download', fileName(x, path.extname(get('SELECT file FROM video_reviews WHERE id=?', x.id).file || '') || '.mp4')]);
    return new Raw({type: 'text/csv; charset=utf-8', headers: {'Content-Disposition': 'attachment; filename="video-reviews.csv"'}, body: '\ufeff' + toCsv(['Name', 'Student number', 'Email', 'Phone', 'Country', 'Church', 'Role in church', 'Pastor', 'Programme', 'Level', 'Intake', 'Review status', 'May be shared publicly', 'Sent', 'Reviewed', 'Certificate', 'Video', 'Video file'], rows)});
  });
  r('POST', 'admin/reviews/:id', ADMIN, c => {
    const x = get('SELECT r.*,p.title FROM video_reviews r JOIN enrollments e ON e.id=r.enrollment_id JOIN programs p ON p.id=e.program_id WHERE r.id=?', Number(c.p[0])) || bad('Not found', 404);
    const u = get('SELECT id,name,email FROM users WHERE id=?', x.user_id), act = c.b.action;
    if (act === 'accept') {
      run("UPDATE video_reviews SET status='accepted',note='',reviewed_at=CURRENT_TIMESTAMP,reviewed_by=? WHERE id=?", c.u.id, x.id);
      notify(u, 'Your video review has been accepted', `Thank you for your honest review of ${x.title}. It has been accepted. You can download a copy of your video from your review page.\n\nIf you have met every other requirement, your certificate is issued now. Your dashboard shows anything still needed.`, {text: 'Open my dashboard', url: BASE + '/#dashboard'});
      try { tryIssue(x.enrollment_id); } catch {}
    } else if (act === 'redo') {
      const note = v(c.b.note, 600); if (note.length < 5) bad('Tell the student why, so they know what to change');
      if (x.status === 'accepted') bad('This review is accepted. Use Reopen to ask for a new one.');
      run("UPDATE video_reviews SET status='redo',note=?,sends=0,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=? WHERE id=?", note, c.u.id, x.id);
      notify(u, 'Please record a new video review', `Thank you for recording your review of ${x.title}. We could not accept it, for this reason:\n\n${note}\n\nPlease record a new one from your dashboard. Your graduation waits for it.`, {text: 'Record a new review', url: BASE + '/#review/' + x.enrollment_id});
    } else if (act === 'reopen') {
      // an accepted review can be opened again, for example when the video turns out to be unusable. A certificate already issued stays valid.
      if (x.status !== 'accepted') bad('Only an accepted review can be reopened');
      const note = v(c.b.note, 600); if (note.length < 5) bad('Tell the student why, so they know what to record');
      run("UPDATE video_reviews SET status='redo',note=?,sends=0,published_at=NULL,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=? WHERE id=?", note, c.u.id, x.id);
      notify(u, 'Please record a new video review', `Thank you for your review of ${x.title}. We have opened it again and ask you to record a new one, for this reason:\n\n${note}\n\nYour earlier video stays with us until you send the new one.`, {text: 'Record a new review', url: BASE + '/#review/' + x.enrollment_id});
    } else bad('Choose accept, ask for a new video, or reopen');
    audit(c.u.id, 'review-' + act, 'review:' + x.id); return {ok: true};
  });
  // after downloading an accepted review, the admin can remove the file to free space. The record of the review stays.
  r('POST', 'admin/reviews/:id/remove', ADMIN, c => {
    const x = get('SELECT * FROM video_reviews WHERE id=?', Number(c.p[0])) || bad('Not found', 404);
    if (x.status !== 'accepted') bad('Only an accepted review can be removed from the server');
    if (x.published_at) bad('This video is on the testimonies page. Take it off the page first.');
    if (x.file) fs.unlink(path.join(DIR, path.basename(x.file)), () => {});
    run("UPDATE video_reviews SET file='' WHERE id=?", x.id); audit(c.u.id, 'review-remove', 'review:' + x.id, String(x.size)); return {ok: true};
  });
  r('POST', 'admin/reviews/:id/publish', ADMIN, c => {
    const x = get('SELECT * FROM video_reviews WHERE id=?', Number(c.p[0])) || bad('Not found', 404), on = !!c.b.on;
    if (on && x.status !== 'accepted') bad('Accept the review before you publish it');
    if (on && !x.consent) bad('The student did not allow this video to be shared publicly');
    if (on && !x.file) bad('This video has been removed from the server');
    run('UPDATE video_reviews SET published_at=? WHERE id=?', on ? new Date().toISOString() : null, x.id);
    audit(c.u.id, on ? 'review-publish' : 'review-unpublish', 'review:' + x.id); return {ok: true};
  });
  r('PUT', 'admin/reviews-settings', ADMIN, c => {
    if (c.b.require_video !== undefined) setSetting('require_video', c.b.require_video ? '1' : '0');
    if (c.b.new_rules_version === true) setSetting('rules_version', String(rulesVersion() + 1));
    audit(c.u.id, 'standing-settings', 'settings', `video ${setting('require_video', '1')}, rules v${rulesVersion()}`); bust();
    return {ok: true, require_video: videoOn(), rules_version: rulesVersion()};
  });
  // a conduct hold stops graduation until the matter is put right
  r('POST', 'admin/enrollments/:id/hold', ADMIN, c => {
    const e = get('SELECT * FROM enrollments WHERE id=?', Number(c.p[0])) || bad('Not found', 404), on = !!c.b.on, note = v(c.b.note, 1000);
    if (on && note.length < 10) bad('Tell the student why, and what they must do');
    run('UPDATE enrollments SET conduct_hold=? WHERE id=?', on ? note : '', e.id);
    const u = get('SELECT id,name,email FROM users WHERE id=?', e.user_id), p = get('SELECT title FROM programs WHERE id=?', e.program_id);
    notify(u, on ? 'A conduct hold has been placed on your programme' : 'Your conduct hold has been lifted', on ? `A conduct hold has been placed on ${p.title} under the Student Rules and Regulations. You keep your place and your access, but you cannot graduate until it is lifted.\n\nWhy, and what you must do:\n${note}\n\nYou may appeal under the Complaints and Appeals Policy.` : `The conduct hold on ${p.title} has been lifted.`, {text: 'Open my dashboard', url: BASE + '/#dashboard'});
    if (!on) { try { tryIssue(e.id); } catch {} }
    audit(c.u.id, on ? 'hold-on' : 'hold-off', 'enr:' + e.id, note); return {ok: true};
  });
}
