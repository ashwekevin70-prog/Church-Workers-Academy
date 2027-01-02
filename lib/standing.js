// What a student must do beyond their courses before they graduate: accept the Student Rules and Regulations, stay in good
// standing under them (no conduct hold) and, for every programme except the free course, record an honest video review that the
// Academy accepts. graduationStatus shows these to the student and tryIssue waits for them.
import {get} from './db.js';
import {setting} from './core.js';

export const rulesVersion = () => Math.max(1, parseInt(setting('rules_version', '1'), 10) || 1);
export const rulesOn = () => setting('require_rules', '1') === '1';
export const videoOn = () => setting('require_video', '1') === '1';
export const rulesAccepted = uid => get('SELECT at FROM rules_accept WHERE user_id=? AND version=?', uid, rulesVersion());
export const pastorOn = () => setting('require_pastor', '1') === '1';
export const needsPastor = prog => pastorOn() && prog.fee > 0;
export const needsVideo = prog => videoOn() && prog.fee > 0;
export const reviewOf = enrId => get('SELECT * FROM video_reviews WHERE enrollment_id=?', enrId);
// a student may record their review once they have finished at least half of their courses, so it speaks from experience
export const reviewOpen = (done, total) => total > 0 && done >= Math.ceil(total / 2);

export function standingReqs(e, prog) {
  const out = [];
  if (rulesOn()) { const ok = !!rulesAccepted(e.user_id); out.push({key: 'rules', label: ok ? 'Student Rules and Regulations accepted' : 'Read and accept the Student Rules and Regulations', met: ok, href: '#rules'}); }
  out.push({key: 'conduct', label: e.conduct_hold ? 'A conduct hold must be lifted' : 'No conduct hold', met: !e.conduct_hold});
  if (needsVideo(prog)) {
    const r = reviewOf(e.id), ok = !!r && r.status === 'accepted';
    const w = !!r && !!r.text;
    out.push({key: 'video', label: ok ? (w ? 'Written feedback accepted' : 'Video review accepted') : !r ? 'Give your feedback on the programme, by short video or in writing' : r.status === 'redo' ? 'Send your feedback on the programme again' : w ? 'Written feedback waiting to be accepted' : 'Video review waiting to be accepted', met: ok, href: '#review/' + e.id});
  }
  if (needsPastor(prog)) {
    const ok = !!e.pastor_ok_at;
    out.push({key: 'pastor', label: ok ? 'Your Pastor has confirmed your good standing' : e.pastor_key ? 'Waiting for your Pastor to confirm your good standing' : 'Ask your Pastor to confirm your good standing', met: ok, href: '#goodstanding/' + e.id});
  }
  return out;
}
export const standingOk = (e, prog) => standingReqs(e, prog).every(r => r.met);
