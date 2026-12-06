// Activity: the page's "still here" signal, a few client events, a student's own summary, and the staff view of a student's activity.
import {get} from '../lib/db.js';
import {bad, throttle, Raw} from '../lib/core.js';
import {hasAccess, canProg} from '../lib/domain.js';
import {logEvent, logOnce, ping, summaryOf, eventsCsv} from '../lib/activity.js';

const WATCHERS = ['lecturer', 'admin', 'director'];
const CLIENT_EVENTS = {module_open: 'Opened a course', handout_open: 'Opened a handout', video_open: 'Opened a video', audio_play: 'Played audio', live_open: 'Opened a live class link', page: 'Viewed a page'};
export default function (r) {
  r('POST', 'activity/ping', 'any', c => {
    throttle('ping:' + c.u.id, 6, 60e3);
    const mod = Number(c.b.module_id) ? get('SELECT id,program_id FROM modules WHERE id=?', Number(c.b.module_id)) : null;
    return ping(c.u, {program_id: mod ? mod.program_id : Number(c.b.program_id) || 0, module_id: mod ? mod.id : 0}, c.ip, String(c.req.headers['user-agent'] || ''));
  });
  r('POST', 'activity/event', 'any', c => {
    throttle('evt:' + c.u.id, 60, 60e3);
    const kind = String(c.b.kind || ''); if (!CLIENT_EVENTS[kind]) bad('Unknown event');
    const mod = Number(c.b.module_id) ? get('SELECT id,title,program_id FROM modules WHERE id=?', Number(c.b.module_id)) : null;
    if (mod && c.u.role === 'student' && !hasAccess(c.u.id, mod.program_id)) bad('This is not open to your account. If you think it should be, please contact the school.', 403);
    logOnce(c.u, kind, mod ? mod.title : String(c.b.page || '').slice(0, 80), mod ? 'module:' + mod.id : 'page', 120, {ip: c.ip});
    return {ok: true};
  });
  r('GET', 'me/activity', 'any', c => { const s = summaryOf(c.u.id); return {logins: s.logins, last_login: s.last_login, total_minutes: s.total_minutes, minutes_7d: s.minutes_7d, minutes_30d: s.minutes_30d, active_days_30: s.active_days_30, per_program: s.per_program, per_day: s.per_day}; });
  const allowed = (c, uid) => {
    const u = get('SELECT id,name,email,role FROM users WHERE id=?', uid); if (!u) bad('Not found', 404);
    if (c.u.role === 'lecturer' && !get('SELECT 1 AS ok FROM enrollments e WHERE e.user_id=? AND e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?) LIMIT 1', uid, c.u.id)) bad('This is not open to your account. If you think it should be, please contact the school.', 403);
    return u;
  };
  r('GET', 'staff/students/:id/activity', WATCHERS, c => {
    const u = allowed(c, Number(c.p[0])), withIp = c.u.role === 'admin';
    logEvent(c.u, 'viewed_activity', u.name, {ref: 'student:' + u.id});
    return {name: u.name, ...summaryOf(u.id, {withIp})};
  });
  r('GET', 'staff/students/:id/activity.csv', WATCHERS, c => {
    const u = allowed(c, Number(c.p[0]));
    return new Raw({type: 'text/csv; charset=utf-8', body: eventsCsv(u.id, c.u.role === 'admin'), headers: {'Content-Disposition': `attachment; filename="activity-${u.id}.csv"`, 'Cache-Control': 'private, no-store'}});
  });
}
