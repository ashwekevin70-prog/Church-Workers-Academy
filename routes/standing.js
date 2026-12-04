// The Student Rules and Regulations (read and accepted in the portal), the conduct hold, and the honest video review each student
// records before graduating. The admin watches each review and accepts it or asks for a new one.
import fs from 'node:fs';
import path from 'node:path';
import {get, all, run, ROOT} from '../lib/db.js';
import {bad, v, BASE, Raw, audit, setting, setSetting, saveStream, ipOf} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {fill} from '../lib/content.js';
import {tryIssue, progressOf} from '../lib/domain.js';
import {rulesVersion, rulesAccepted, needsVideo, reviewOf, reviewOpen, videoOn, rulesOn} from '../lib/standing.js';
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
function stream(c, r) {
  const f = path.join(DIR, path.basename(r.file || '')); if (!r.file || !fs.existsSync(f)) bad('This video has been archived and is no longer on the server', 404);
  const size = fs.statSync(f).size, m = /^bytes=(\d*)-(\d*)$/.exec(c.req.headers.range || ''), h = {'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store'};
  if (c.q.dl === '1') h['Content-Disposition'] = `attachment; filename="video-review-${r.enrollment_id}${path.extname(r.file)}"`;
  if (!m) return new Raw({type: r.mime, stream: fs.createReadStream(f), headers: {...h, 'Content-Length': String(size)}});
  let start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]), end = m[1] !== '' && m[2] !== '' ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start >= size || start > end) return new Raw({status: 416, type: r.mime, headers: {...h, 'Content-Range': `bytes */${size}`}, body: ''});
  return new Raw({status: 206, type: r.mime, stream: fs.createReadStream(f, {start, end}), headers: {...h, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1)}});
}
const ownEnr = c => { const e = get('SELECT e.*,p.title,p.fee FROM enrollments e JOIN programs p ON p.id=e.program_id WHERE e.id=? AND e.user_id=?', Number(c.p[0]), c.u.id); if (!e) bad('Not found', 404); return e; };
const reviewOut = r => r ? {status: r.status, note: r.note, consent: !!r.consent, created: r.created, reviewed_at: r.reviewed_at, has_file: !!r.file} : null;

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
  r('GET', 'review/:id', 'any', c => {
    const e = ownEnr(c), pr = progressOf(e.id, e.program_id);
    return {enrollment_id: e.id, title: e.title, status: e.status, required: needsVideo(e), open: reviewOpen(pr.done, pr.total), done: pr.done, total: pr.total, need: Math.ceil(pr.total / 2), review: reviewOut(reviewOf(e.id))};
  });
  r('PUT', 'review/:id', 'any', async c => {
    const e = ownEnr(c), pr = progressOf(e.id, e.program_id), old = reviewOf(e.id);
    if (e.status !== 'active') bad(e.status === 'completed' ? 'You have already graduated from this programme' : 'Your programme is not active');
    if (!reviewOpen(pr.done, pr.total)) bad(`You can record your review once you have completed ${Math.ceil(pr.total / 2)} of your ${pr.total} courses`);
    if (old && old.status === 'accepted') bad('Your video review has already been accepted');
    const tmp = path.join(DIR, `up-${e.id}-${Date.now()}.tmp`); await saveStream(c.req, tmp, MAX);
    const t = videoType(tmp); if (!t) { fs.unlinkSync(tmp); bad('That file is not a video we can play. Record it here, or upload an MP4 or MOV video from your phone.'); }
    const size = fs.statSync(tmp).size; if (size < 20 * 1024) { fs.unlinkSync(tmp); bad('That video is too short. Please record your review again.'); }
    const name = `review-${e.id}-${Date.now()}.${t[0]}`; fs.renameSync(tmp, path.join(DIR, name));
    if (old && old.file) fs.unlink(path.join(DIR, path.basename(old.file)), () => {});
    const consent = c.q.consent === '1' ? 1 : 0;
    run(`INSERT INTO video_reviews(enrollment_id,user_id,file,mime,size,consent,status,note,created) VALUES(?,?,?,?,?,?,'submitted','',CURRENT_TIMESTAMP)
      ON CONFLICT(enrollment_id) DO UPDATE SET file=excluded.file,mime=excluded.mime,size=excluded.size,consent=excluded.consent,status='submitted',note='',created=CURRENT_TIMESTAMP,reviewed_at=NULL,reviewed_by=NULL`, e.id, c.u.id, name, t[1], size, consent);
    for (const a of admins()) notify(a, 'A video review is waiting', `${c.u.name} has recorded a video review of ${e.title}. Watch it, then accept it or ask for a new one.`, {text: 'Watch it', url: BASE + '/#reviewsadmin'});
    audit(c.u.id, 'review-upload', 'enr:' + e.id, String(size)); return {ok: true, review: reviewOut(reviewOf(e.id))};
  }, {raw: true});
  r('GET', 'review/:id/video', 'any', c => { const e = ownEnr(c), x = reviewOf(e.id); if (!x) bad('Not found', 404); return stream(c, x); });

  // ---- the admin ----
  r('GET', 'admin/reviews', ADMIN, c => {
    const st = ['submitted', 'accepted', 'redo'].includes(c.q.status) ? c.q.status : '';
    return {require_video: videoOn(), rules_version: rulesVersion(), rules_accepted: get('SELECT COUNT(*) n FROM rules_accept WHERE version=?', rulesVersion()).n,
      on_server: get("SELECT COUNT(*) n,COALESCE(SUM(size),0) bytes FROM video_reviews WHERE file<>''"),
      counts: Object.fromEntries(all('SELECT status,COUNT(*) n FROM video_reviews GROUP BY status').map(x => [x.status, x.n])),
      reviews: all(`SELECT r.id,r.status,r.note,r.consent,r.size,r.created,r.reviewed_at,(r.file<>'') AS has_file,u.id AS user_id,u.name,u.email,p.title,e.status AS enr_status FROM video_reviews r JOIN enrollments e ON e.id=r.enrollment_id JOIN users u ON u.id=r.user_id JOIN programs p ON p.id=e.program_id WHERE (?='' OR r.status=?) ORDER BY (r.status='submitted') DESC,r.created DESC LIMIT 300`, st, st)};
  });
  r('GET', 'admin/reviews/:id/video', ADMIN, c => stream(c, get('SELECT * FROM video_reviews WHERE id=?', Number(c.p[0])) || bad('Not found', 404)));
  r('POST', 'admin/reviews/:id', ADMIN, c => {
    const x = get('SELECT r.*,p.title FROM video_reviews r JOIN enrollments e ON e.id=r.enrollment_id JOIN programs p ON p.id=e.program_id WHERE r.id=?', Number(c.p[0])) || bad('Not found', 404);
    const u = get('SELECT id,name,email FROM users WHERE id=?', x.user_id), act = c.b.action;
    if (act === 'accept') {
      run("UPDATE video_reviews SET status='accepted',note='',reviewed_at=CURRENT_TIMESTAMP,reviewed_by=? WHERE id=?", c.u.id, x.id);
      notify(u, 'Your video review has been accepted', `Thank you for your honest review of ${x.title}. It has been accepted. You can download a copy of your video from your review page.\n\nIf you have met every other requirement, your certificate is issued now. Your dashboard shows anything still needed.`, {text: 'Open my dashboard', url: BASE + '/#dashboard'});
      try { tryIssue(x.enrollment_id); } catch {}
    } else if (act === 'redo') {
      const note = v(c.b.note, 600); if (note.length < 5) bad('Tell the student why, so they know what to change');
      run("UPDATE video_reviews SET status='redo',note=?,reviewed_at=CURRENT_TIMESTAMP,reviewed_by=? WHERE id=?", note, c.u.id, x.id);
      notify(u, 'Please record a new video review', `Thank you for recording your review of ${x.title}. We could not accept it, for this reason:\n\n${note}\n\nPlease record a new one from your dashboard. Your graduation waits for it.`, {text: 'Record a new review', url: BASE + '/#review/' + x.enrollment_id});
    } else bad('Choose accept or ask for a new video');
    audit(c.u.id, 'review-' + act, 'review:' + x.id); return {ok: true};
  });
  // after downloading an accepted review, the admin can remove the file to free space. The record of the review stays.
  r('POST', 'admin/reviews/:id/remove', ADMIN, c => {
    const x = get('SELECT * FROM video_reviews WHERE id=?', Number(c.p[0])) || bad('Not found', 404);
    if (x.status !== 'accepted') bad('Only an accepted review can be removed from the server');
    if (x.file) fs.unlink(path.join(DIR, path.basename(x.file)), () => {});
    run("UPDATE video_reviews SET file='' WHERE id=?", x.id); audit(c.u.id, 'review-remove', 'review:' + x.id, String(x.size)); return {ok: true};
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
