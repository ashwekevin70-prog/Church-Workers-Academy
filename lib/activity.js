// Records what each person does on the platform: sign-ins, actions and the time they spend studying.
// Time is counted only while the page is open and the person is active (the page sends a short "still here" signal
// every 30 seconds while it is visible and has been touched in the last two minutes).
import {get, all, run} from './db.js';

const clip = (s, n) => String(s ?? '').slice(0, n);

export function logEvent(u, kind, detail = '', {ref = '', ip = '', ua = ''} = {}) {
  try { run('INSERT INTO activity(user_id,kind,ref,detail,ip,ua) VALUES(?,?,?,?,?,?)', u && u.id ? u.id : 0, clip(kind, 40), clip(ref, 80), clip(detail, 300), clip(ip, 60), clip(ua, 200)); } catch {}
}
// the same action repeated within a few minutes (for example a PDF reloading) is recorded once
export function logOnce(u, kind, detail, ref, seconds = 600, extra = {}) {
  try {
    const last = get("SELECT id FROM activity WHERE user_id=? AND kind=? AND ref=? AND at > datetime('now', ?) ORDER BY id DESC LIMIT 1", u.id, kind, clip(ref, 80), `-${seconds} seconds`);
    if (!last) logEvent(u, kind, detail, {ref, ...extra});
  } catch {}
}
export function startSession(u, ip, ua) {
  try { run('INSERT INTO sessions(user_id,ip,ua) VALUES(?,?,?)', u.id, clip(ip, 60), clip(ua, 200)); } catch {}
  logEvent(u, 'login', '', {ip, ua});
}
const day = () => new Date().toISOString().slice(0, 10);

// called every 30 seconds by the open page
export function ping(u, {program_id = 0, module_id = 0} = {}, ip = '', ua = '') {
  const t = Date.now(), pres = get('SELECT last_ms FROM presence WHERE user_id=?', u.id);
  const gap = pres ? (t - pres.last_ms) / 1000 : 0, add = pres && gap > 0 && gap <= 120 ? Math.min(gap, 90) : 0;
  run('INSERT OR REPLACE INTO presence(user_id,last_ms) VALUES(?,?)', u.id, t);
  if (add) run('INSERT INTO time_spent(user_id,day,program_id,module_id,seconds) VALUES(?,?,?,?,?) ON CONFLICT(user_id,day,program_id,module_id) DO UPDATE SET seconds=seconds+excluded.seconds', u.id, day(), Number(program_id) || 0, Number(module_id) || 0, Math.round(add));
  const r = run("UPDATE sessions SET last_seen=CURRENT_TIMESTAMP WHERE id=(SELECT id FROM sessions WHERE user_id=? AND last_seen > datetime('now','-30 minutes') ORDER BY id DESC LIMIT 1)", u.id);
  if (!r.changes) run('INSERT INTO sessions(user_id,ip,ua) VALUES(?,?,?)', u.id, clip(ip, 60), clip(ua, 200));
  return {ok: true, added: Math.round(add)};
}

export function summaryOf(userId, {withIp = false} = {}) {
  const logins = get("SELECT COUNT(*) AS n,MAX(at) AS last FROM activity WHERE user_id=? AND kind='login'", userId);
  const secs = get("SELECT COALESCE(SUM(seconds),0) AS total,COALESCE(SUM(CASE WHEN day >= date('now','-30 days') THEN seconds END),0) AS d30,COALESCE(SUM(CASE WHEN day >= date('now','-7 days') THEN seconds END),0) AS d7,COUNT(DISTINCT CASE WHEN day >= date('now','-30 days') THEN day END) AS days30 FROM time_spent WHERE user_id=?", userId);
  const perProgram = all('SELECT t.program_id,COALESCE(p.title,\'Other pages\') AS title,SUM(t.seconds) AS seconds FROM time_spent t LEFT JOIN programs p ON p.id=t.program_id WHERE t.user_id=? GROUP BY t.program_id ORDER BY seconds DESC', userId);
  const perModule = all('SELECT t.module_id,m.title,SUM(t.seconds) AS seconds FROM time_spent t JOIN modules m ON m.id=t.module_id WHERE t.user_id=? AND t.module_id>0 GROUP BY t.module_id ORDER BY seconds DESC LIMIT 12', userId);
  const perDay = all("SELECT day,SUM(seconds) AS seconds FROM time_spent WHERE user_id=? AND day >= date('now','-29 days') GROUP BY day ORDER BY day", userId);
  const sessions = all('SELECT id,started,last_seen,ip,ROUND((julianday(last_seen)-julianday(started))*1440,1) AS minutes FROM sessions WHERE user_id=? ORDER BY id DESC LIMIT 25', userId).map(s => withIp ? s : {...s, ip: undefined});
  const events = all('SELECT id,at,kind,ref,detail,ip FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 200', userId).map(e => withIp ? e : {...e, ip: undefined});
  return {logins: logins.n, last_login: logins.last, total_minutes: Math.round(secs.total / 60), minutes_7d: Math.round(secs.d7 / 60), minutes_30d: Math.round(secs.d30 / 60), active_days_30: secs.days30, per_program: perProgram.map(x => ({...x, minutes: Math.round(x.seconds / 60)})), per_module: perModule.map(x => ({...x, minutes: Math.round(x.seconds / 60)})), per_day: perDay.map(x => ({day: x.day, minutes: Math.round(x.seconds / 60)})), sessions, events};
}
export const eventsCsv = (userId, withIp) => ['when (UTC),action,detail,reference' + (withIp ? ',ip' : ''), ...all('SELECT at,kind,detail,ref,ip FROM activity WHERE user_id=? ORDER BY id DESC LIMIT 5000', userId).map(e => [e.at, e.kind, e.detail, e.ref, ...(withIp ? [e.ip] : [])].map(x => '"' + String(x ?? '').replace(/"/g, '""') + '"').join(','))].join('\n');

// keep two years of detail
export function pruneActivity() { try { run("DELETE FROM activity WHERE at < datetime('now','-730 days')"); run("DELETE FROM sessions WHERE last_seen < datetime('now','-730 days')"); run("DELETE FROM time_spent WHERE day < date('now','-730 days')"); } catch {}
  // sent emails keep their full text; without this the outbox (and every backup) grows by megabytes with each announcement
  try { run("DELETE FROM mail_outbox WHERE status IN ('sent','skipped') AND created < datetime('now','-90 days')"); run("DELETE FROM mail_outbox WHERE status='failed' AND created < datetime('now','-365 days')"); } catch {} }
