// Each programme is open for applications or closed. When it is closed, visitors see a short notice and can join its waiting list.
// When the admin opens it again, one click emails everyone on the list that they can now apply (the free course too).
import {get, all, run} from '../lib/db.js';
import {bad, v, isEmail, throttle, BASE, Raw, toCsv, audit, setSetting, botCheck, mailOk} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {pitchMail} from '../lib/words.js';
import {bust} from './auth.js';
import {humanCheck} from './admissions.js';

const ADMIN = ['admin'];
export const isOpen = p => !p || p.admission !== 'waitlist';
// the notice a visitor sees, unless the admin wrote their own
export const closedNote = p => p.closed_note || (p.fee > 0
  ? 'This programme will soon be in session. Join the waiting list and we will email you as soon as applications open.'
  : 'We are preparing the next session of this course. Join the waiting list and we will email you as soon as enrolment opens.');
export const closedError = p => bad(p.fee > 0 ? `Applications for ${p.title} are not open yet. You can join the waiting list on the programme page and we will email you when they open.` : `The next session of ${p.title} opens soon. Join the waiting list and we will email you as soon as enrolment opens.`, 403);
const link = p => `${BASE}/#apply/${p.id}`;

export default function (r) {
  r('POST', 'waitlist', null, async c => {
    const b = c.b; throttle('wl:' + c.ip, 30, 3600e3); botCheck(c);
    await humanCheck(c);
    const p = get('SELECT * FROM programs WHERE id=? AND active=1', Number(b.program_id)); if (!p) bad('Choose a programme');
    const name = v(b.name, 100), email = v(b.email, 200).toLowerCase(); throttle('wle:' + email, 8, 3600e3);
    if (name.length < 2) bad('Enter your full name');
    if (!isEmail(email)) bad('Enter a valid email address');
    if (!b.consent) bad('Please accept the Privacy Policy to continue');
    if (isOpen(p)) return {open: true};
    const known = get('SELECT id FROM waitlist WHERE program_id=? AND email=?', p.id, email);
    if (known) run("UPDATE waitlist SET name=?,phone=COALESCE(NULLIF(?,''),phone),country=COALESCE(NULLIF(?,''),country),church=COALESCE(NULLIF(?,''),church),notified_at=NULL WHERE id=?", name, v(b.phone, 40), v(b.country, 60), v(b.church, 120), known.id);
    else {
      run('INSERT INTO waitlist(program_id,name,email,phone,country,church) VALUES(?,?,?,?,?,?)', p.id, name, email, v(b.phone, 40), v(b.country, 60), v(b.church, 120));
      const s = `You are on the waiting list: ${p.title}`;
      if (mailOk(email)) notify({email, name}, s, `Dear ${name},\n\nThank you for your interest in ${p.title} at Church Workers Academy. You are now on the waiting list.${pitchMail(p.title)}\n\nWe will email you as soon as ${p.fee > 0 ? 'applications open' : 'the course opens again'}. You do not need to do anything until then.${p.fee > 0 ? `\n\nWant to begin now? Our free course, Introduction to Serving in the Local Church, costs nothing: ${BASE}/#free` : ''}`);
    }
    return {ok: true};
  });

  // ---- the admin ----
  r('GET', 'admin/waitlist', ADMIN, () => all(`SELECT p.id,p.title,p.level,p.fee,p.active,p.admission,p.closed_note,p.auto_admit,p.require_docs,p.prereq_id,
      (SELECT COUNT(*) FROM waitlist w WHERE w.program_id=p.id) AS total, (SELECT COUNT(*) FROM waitlist w WHERE w.program_id=p.id AND w.notified_at IS NULL) AS waiting
      FROM programs p ORDER BY p.pos,p.id`));
  r('GET', 'admin/waitlist/:id', ADMIN, c => all('SELECT id,name,email,phone,country,church,created,notified_at FROM waitlist WHERE program_id=? ORDER BY id DESC', Number(c.p[0])));
  r('GET', 'admin/waitlist/:id/csv', ADMIN, c => {
    const p = get('SELECT id,title FROM programs WHERE id=?', Number(c.p[0])) || bad('Not found', 404);
    const rows = all('SELECT name,email,phone,country,church,created,notified_at FROM waitlist WHERE program_id=? ORDER BY id', p.id).map(x => Object.values(x));
    return new Raw({type: 'text/csv; charset=utf-8', headers: {'Content-Disposition': `attachment; filename="waiting-list-${p.id}.csv"`}, body: toCsv(['name', 'email', 'phone', 'country', 'church', 'joined', 'emailed'], rows)});
  });
  r('PUT', 'admin/programs/:id/admission', ADMIN, c => {
    const p = get('SELECT * FROM programs WHERE id=?', Number(c.p[0])) || bad('Not found', 404), admission = c.b.admission === 'waitlist' ? 'waitlist' : 'open';
    run('UPDATE programs SET admission=?,closed_note=? WHERE id=?', admission, c.b.closed_note !== undefined ? v(c.b.closed_note, 400) : p.closed_note, p.id);
    audit(c.u.id, 'program-admission', 'prog:' + p.id, admission); bust(); return {ok: true, admission};
  });
  // automatic approval, per programme. Applications that need a check (credentials, a prerequisite, prior learning) still wait for the team.
  r('PUT', 'admin/programs/:id/approval', ADMIN, c => {
    const p = get('SELECT * FROM programs WHERE id=?', Number(c.p[0])) || bad('Not found', 404), on = c.b.auto === true || c.b.auto === '1';
    run('UPDATE programs SET auto_admit=? WHERE id=?', on ? 1 : 0, p.id); if (on) setSetting('admissions_auto', '1');
    audit(c.u.id, 'program-approval', 'prog:' + p.id, on ? 'automatic' : 'team'); bust(); return {ok: true, auto: on};
  });
  // tell everyone on the list who has not been told yet that the programme is open
  r('POST', 'admin/waitlist/:id/notify', ADMIN, c => {
    const p = get('SELECT * FROM programs WHERE id=?', Number(c.p[0])) || bad('Not found', 404);
    if (!isOpen(p) || !p.active) bad('Open the programme first, then email the waiting list');
    const l = all('SELECT id,name,email FROM waitlist WHERE program_id=? AND notified_at IS NULL', p.id);
    const s = p.fee > 0 ? `Applications are open: ${p.title}` : `${p.title} is open again`;
    for (const x of l) {
      notify(x, s, `Dear ${x.name},\n\nGood news. You asked us to tell you when ${p.title} opens. ${p.fee > 0 ? 'Applications are now open.' : 'The course is open again and it is free. Apply for your place and we will send you the next step.'}${pitchMail(p.title)}\n\nUse the button below to apply.`, {text: 'Apply now', url: link(p)});
      run('UPDATE waitlist SET notified_at=CURRENT_TIMESTAMP WHERE id=?', x.id);
    }
    audit(c.u.id, 'waitlist-notify', 'prog:' + p.id, String(l.length)); return {sent: l.length};
  });
  r('DELETE', 'admin/waitlist/entry/:id', ADMIN, c => { run('DELETE FROM waitlist WHERE id=?', Number(c.p[0])); return {ok: true}; });
}
