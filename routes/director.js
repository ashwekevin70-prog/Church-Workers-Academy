// The Director's view of the whole Academy, and the admin's tools to invite a director.
import {get, all, run} from '../lib/db.js';
import {bad, v, isEmail, hashPw, makeToken, rid, now, BASE, audit, dropUser, intOr} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {mixOf} from '../lib/exams.js';
import {progressOf, examLive, assignmentsOf, courseReady, SIGNOFFS} from '../lib/domain.js';
import {setting, setSetting} from '../lib/core.js';
import {paceOf} from './growth.js';
import {donatePurposes} from './site.js';

const DIR = ['director', 'admin'], ADMIN = ['admin'];
const months = n => { const out = [], d = new Date(); d.setUTCDate(1); for (let i = n - 1; i >= 0; i--) { const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)); out.push(x.toISOString().slice(0, 7)); } return out; };
const sum = (rows, key = 'n') => rows.reduce((t, r) => t + (Number(r[key]) || 0), 0);

export function overview() {
  const t = {
    students: get("SELECT COUNT(*) AS n FROM users WHERE role='student' AND active=1").n,
    active: get("SELECT COUNT(*) AS n FROM enrollments WHERE status='active'").n,
    graduates: get("SELECT COUNT(DISTINCT user_id) AS n FROM certificates WHERE status='valid'").n,
    certificates: get("SELECT COUNT(*) AS n FROM certificates WHERE status='valid'").n,
    applications: get("SELECT COUNT(*) AS n FROM applications WHERE status='submitted'").n,
    awaiting_payment: get("SELECT COUNT(*) AS n FROM enrollments WHERE status='pending_payment'").n,
    lecturers: get("SELECT COUNT(*) AS n FROM users WHERE role='lecturer' AND active=1").n,
    programmes: get('SELECT COUNT(*) AS n FROM programs WHERE active=1').n
  };
  const paid = (kinds, since) => get(`SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE status='paid' AND kind IN (${kinds.map(() => '?').join(',')})${since ? " AND substr(paid_at,1,10) >= date('now', ?)" : ''}`, ...kinds, ...(since ? [since] : [])).n;
  const money = {
    tuition: paid(['tuition', 'sponsor']), tuition_30d: paid(['tuition', 'sponsor'], '-30 days'), gifts: paid(['gift']), gifts_30d: paid(['gift'], '-30 days'), store: paid(['store']), store_30d: paid(['store'], '-30 days')
  };
  // scholarship fund: what donors gave to the first donation purpose minus the value of the places awarded
  const fundPurpose = donatePurposes()[0];
  const raised = get("SELECT COALESCE(SUM(amount),0) AS n FROM payments WHERE kind='gift' AND status='paid' AND purpose=?", fundPurpose).n;
  const award = get("SELECT COALESCE(SUM((p.fee*v.percent+99)/100),0) AS n FROM vouchers v JOIN programs p ON p.id=v.program_id WHERE v.label='Scholarship' AND v.status IN ('used','unused')").n
    + get('SELECT COALESCE(SUM(covered),0) AS n FROM intake_award_uses').n; // intake scholarships given
  const out_ = get("SELECT COALESCE(SUM((p.fee*v.percent+99)/100),0) AS n FROM vouchers v JOIN programs p ON p.id=v.program_id WHERE v.status='unused'").n;
  const fund = {purpose: fundPurpose, raised, awarded: award, balance: raised - award, codes_outstanding: out_, requests_waiting: get("SELECT COUNT(*) AS n FROM scholarship_requests WHERE status='pending'").n};
  const ms = months(12), by = (sql, key = 'm') => Object.fromEntries(all(sql).map(r => [r[key], r]));
  const stu = by("SELECT substr(created,1,7) AS m,COUNT(*) AS n FROM users WHERE role='student' GROUP BY m"), enr = by('SELECT substr(created,1,7) AS m,COUNT(*) AS n FROM enrollments GROUP BY m'), grad = by("SELECT substr(issued,1,7) AS m,COUNT(*) AS n FROM certificates WHERE status='valid' GROUP BY m");
  const rev = {}; for (const r of all("SELECT substr(paid_at,1,7) AS m,kind,SUM(amount) AS n FROM payments WHERE status='paid' GROUP BY m,kind")) (rev[r.m] ||= {})[r.kind] = r.n;
  const trend = ms.map(m => ({month: m, students: (stu[m] || {}).n || 0, enrolments: (enr[m] || {}).n || 0, graduates: (grad[m] || {}).n || 0, tuition: ((rev[m] || {}).tuition || 0) + ((rev[m] || {}).sponsor || 0), gifts: (rev[m] || {}).gift || 0, store: (rev[m] || {}).store || 0}));
  const programmes = all("SELECT p.id,p.title,p.level,p.fee,p.active,p.grading,(SELECT COUNT(*) FROM enrollments e WHERE e.program_id=p.id AND e.status IN ('active','completed','repeat','revoked')) AS started,(SELECT COUNT(*) FROM enrollments e WHERE e.program_id=p.id AND e.status='active') AS active_n,(SELECT COUNT(*) FROM enrollments e WHERE e.program_id=p.id AND e.status='completed') AS completed,(SELECT ROUND(AVG(a.pct),1) FROM quiz_attempts a JOIN modules m ON m.id=a.module_id WHERE m.program_id=p.id) AS avg_exam,(SELECT COUNT(*) FROM submissions s JOIN modules m ON m.id=s.module_id WHERE m.program_id=p.id AND s.score IS NULL) AS to_grade FROM programs p ORDER BY p.pos,p.id").map(p => ({...p, completion: p.started ? Math.round(p.completed / p.started * 100) : null}));
  const pace = {behind: 0, on_track: 0, ahead: 0};
  for (const e of all("SELECT * FROM enrollments WHERE status='active' AND activated IS NOT NULL")) { const pr = progressOf(e.id, e.program_id), pc = paceOf(e, pr.total, pr.done); if (pc && pace[pc.state] !== undefined) pace[pc.state]++; }
  const old = get('SELECT MIN(created) AS c FROM submissions WHERE score IS NULL').c;
  const teaching = {to_grade: get('SELECT COUNT(*) AS n FROM submissions WHERE score IS NULL').n, oldest_days: old ? Math.max(0, Math.floor((Date.now() - new Date(String(old).replace(' ', 'T') + (String(old).includes('Z') ? '' : 'Z')).getTime()) / 864e5)) : 0, questions_open: get("SELECT COUNT(*) AS n FROM qa q WHERE q.parent_id IS NULL AND NOT EXISTS(SELECT 1 FROM qa a WHERE a.parent_id=q.id)").n,
    lecturers: all("SELECT u.id,u.name,(SELECT COUNT(*) FROM staff_programs sp WHERE sp.user_id=u.id) AS programmes,(SELECT COUNT(*) FROM submissions s JOIN modules m ON m.id=s.module_id WHERE s.score IS NULL AND m.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=u.id)) AS to_grade FROM users u WHERE u.role='lecturer' AND u.active=1 ORDER BY to_grade DESC,u.name")};
  const mods = all("SELECT m.id,m.title,m.quiz<>'' AS exam,m.exam_src,m.handout_file<>'' AS handout,m.notes<>'' AS notes,p.title AS program,p.grading FROM modules m JOIN programs p ON p.id=m.program_id WHERE p.active=1 ORDER BY p.pos,m.pos");
  const standards = {modules: mods.length, with_exam: mods.filter(m => m.exam).length, with_handout: mods.filter(m => m.handout).length, auto_exams: mods.filter(m => m.exam_src === 'auto' || m.exam_src === 'ai').length, written_exams: mods.filter(m => m.exam_src === 'manual').length,
    missing: mods.filter(m => !m.exam || !(m.handout || m.notes)).slice(0, 12).map(m => ({id: m.id, program: m.program, title: m.title, missing: [!m.exam ? 'exam' : '', !(m.handout || m.notes) ? 'handout' : ''].filter(Boolean)}))};
  const engagement = {
    active_7d: get("SELECT COUNT(DISTINCT user_id) AS n FROM time_spent WHERE day >= date('now','-6 days')").n,
    minutes_7d: Math.round(get("SELECT COALESCE(SUM(seconds),0) AS n FROM time_spent WHERE day >= date('now','-6 days')").n / 60),
    logins_14d: all("SELECT substr(at,1,10) AS day,COUNT(*) AS n FROM activity WHERE kind='login' AND at >= datetime('now','-14 days') GROUP BY day ORDER BY day"),
    top_courses: all("SELECT m.title,SUM(t.seconds) AS seconds,COUNT(DISTINCT t.user_id) AS students FROM time_spent t JOIN modules m ON m.id=t.module_id WHERE t.day >= date('now','-29 days') GROUP BY t.module_id ORDER BY seconds DESC LIMIT 6").map(x => ({title: x.title, minutes: Math.round(x.seconds / 60), students: x.students}))
  };
  engagement.avg_minutes = engagement.active_7d ? Math.round(engagement.minutes_7d / engagement.active_7d) : 0;
  const store = {products: get('SELECT COUNT(*) AS n FROM products WHERE active=1').n, orders: get("SELECT COUNT(*) AS n FROM orders WHERE status IN ('paid','shipped')").n, to_ship: get("SELECT COUNT(*) AS n FROM orders o WHERE o.status='paid' AND EXISTS(SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.kind='physical')").n, revenue: money.store};
  const recent = {gifts: all("SELECT name,purpose,amount,paid_at FROM payments WHERE kind='gift' AND status='paid' ORDER BY id DESC LIMIT 6"), graduates: all("SELECT u.name,p.title,c.issued FROM certificates c JOIN users u ON u.id=c.user_id JOIN programs p ON p.id=c.program_id WHERE c.status='valid' ORDER BY c.id DESC LIMIT 6")};
  return {at: new Date().toISOString(), totals: t, money, fund, trend, programmes, pace, teaching, standards, engagement, store, recent};
}

// The overview reads the whole database (about half a second with 10,000 students), so it is kept for 5 minutes.
// Every director and admin shares the one copy. "Refresh now" (?fresh=1) builds a new one, but not more than once in 15 seconds.
const KEEP = 5 * 60e3, MIN_GAP = 15e3; let kept = null, keptAt = 0;
export function cachedOverview(fresh = false) {
  const age = Date.now() - keptAt;
  if (kept && age < (fresh ? MIN_GAP : KEEP)) return kept;
  kept = overview(); keptAt = Date.now(); return kept;
}
export function forgetOverview() { kept = null; keptAt = 0; }

export default function (r) {
  // ---- quality control: is each course ready to teach? ----
  r('GET', 'admin/readiness', DIR, () => {
    const names = Object.fromEntries(all('SELECT id,name FROM users').map(u => [u.id, u.name])), so = all('SELECT * FROM module_signoffs');
    const programmes = all('SELECT * FROM programs WHERE active=1 ORDER BY pos,id').map(p => {
      const courses = all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', p.id).map(m => {
        const signoffs = {}; for (const x of so.filter(y => y.module_id === m.id)) signoffs[x.kind] = {by: names[x.by_user] || '', at: String(x.at).slice(0, 10), note: x.note};
        let qs = []; try { qs = m.quiz ? JSON.parse(m.quiz) : []; } catch {}
        return {id: m.id, title: m.title, mix: mixOf(qs), material: !!(m.handout_file || m.notes), exam: examLive(m), assignments: assignmentsOf(m, p).length, signoffs, ready: courseReady(m)};
      });
      return {id: p.id, title: p.title, fee: p.fee, courses, ready: courses.length > 0 && courses.every(c => c.ready)};
    });
    return {rule: setting('require_signoff', '0') === '1', programmes};
  });
  r('POST', 'admin/signoff', DIR, c => {
    const id = Number(c.b.module_id), kind = String(c.b.kind || ''); if (!SIGNOFFS.includes(kind)) bad('Unknown review');
    if (!get('SELECT id FROM modules WHERE id=?', id)) bad('Not found', 404);
    if (c.b.on) run('INSERT OR REPLACE INTO module_signoffs(module_id,kind,by_user,note,at) VALUES(?,?,?,?,?)', id, kind, c.u.id, v(c.b.note, 300), now()); else run('DELETE FROM module_signoffs WHERE module_id=? AND kind=?', id, kind);
    audit(c.u.id, c.b.on ? 'signoff' : 'unsign', 'module:' + id, kind); return {ok: true};
  });
  r('POST', 'admin/readiness/rule', ADMIN, c => { setSetting('require_signoff', c.b.on ? '1' : '0'); audit(c.u.id, 'readiness-rule', 'settings', c.b.on ? 'on' : 'off'); return {ok: true}; });
  r('GET', 'director/overview', DIR, c => cachedOverview(c.q.fresh === '1'));
  // inviting a director (admin only)
  r('GET', 'admin/directors', ADMIN, () => all("SELECT id,name,email,active FROM users WHERE role='director' ORDER BY name"));
  r('POST', 'admin/directors', ADMIN, async c => {
    const name = v(c.b.name, 100), email = v(c.b.email, 200).toLowerCase(); if (name.length < 2 || !isEmail(email)) bad('Enter a name and a valid email');
    if (get('SELECT id FROM users WHERE email=?', email)) bad('That email is already registered', 409);
    const id = Number(run("INSERT INTO users(name,email,pass,role,email_verified,consent_at) VALUES(?,?,?,'director',1,?)", name, email, await hashPw(rid(16)), now()).lastInsertRowid);
    notify({name, email}, 'You have been invited as Director', 'You have been added as Director of Church Workers Academy. Use the button to choose your password, then sign in from the "Lecturer login" link at the bottom of the site. The link works once and lasts 7 days.', {text: 'Set my password', url: BASE + '/#reset/' + makeToken(id, 'reset', 7 * 86400e3)});
    audit(c.u.id, 'director-add', 'user:' + id, email); return {id};
  });
  r('PUT', 'admin/directors/:id', ADMIN, c => { const id = Number(c.p[0]); if (!get("SELECT id FROM users WHERE id=? AND role='director'", id)) bad('Not found', 404); run('UPDATE users SET active=?,token_ver=token_ver+1 WHERE id=?', +!!c.b.active, id); dropUser(id); audit(c.u.id, 'director-edit', 'user:' + id); return {ok: true}; });
}
