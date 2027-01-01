// Admin > Leads: find Churches, draft a message, follow up. Admin only. Nothing is sent from here (see lib/leads.js).
import {get, all, run} from '../lib/db.js';
import {bad, v, isEmail, audit, setSetting, setting, throttle} from '../lib/core.js';
import {STATUS, running, startSearch, runSearch, overCap, spent, cap, leadsModel, writeMessage, waNumber, webUrl, addLead, known} from '../lib/leads.js';

const ADMIN = ['admin'];
const one = id => get('SELECT * FROM leads WHERE id=?', Number(id)) || bad('Not found', 404);
const programs = () => all('SELECT id,title,fee FROM programs WHERE active=1 ORDER BY pos,id');
const show = l => ({...l, wa: waNumber(l.phone)});
const stamp = () => new Date().toISOString();
// the details an admin may type: the same rules for a new lead and for a correction
const details = b => {
  const d = {church: v(b.church, 140), pastor: v(b.pastor, 100), city: v(b.city, 80), country: v(b.country, 60), email: v(b.email, 200).toLowerCase(), phone: v(b.phone, 40), website: v(b.website, 400), note: v(b.note, 1000)};
  if (!d.church && !d.pastor) bad('Write the name of the Church or the Pastor');
  if (d.email && !isEmail(d.email)) bad('Check the email address');
  if (d.website && !(d.website = webUrl(/^https?:\/\//i.test(d.website) ? d.website : 'https://' + d.website))) bad('Check the website address');
  return d;
};

export default function (r) {
  r('GET', 'admin/leads', ADMIN, c => {
    const st = STATUS.includes(c.q.status) ? c.q.status : 'new', page = Math.max(0, Number(c.q.page) || 0);
    return {status: st, counts: Object.fromEntries(all('SELECT status,COUNT(*) n FROM leads GROUP BY status').map(x => [x.status, x.n])),
      leads: all("SELECT * FROM leads WHERE status=? ORDER BY origin='form' DESC,id DESC LIMIT 40 OFFSET ?", st, page * 40).map(show),
      searches: all('SELECT id,query,status,found,note,created FROM lead_searches ORDER BY id DESC LIMIT 5'), running: !!running(),
      key: !!process.env.ANTHROPIC_API_KEY, model: leadsModel(), spent: spent(), cap: cap()};
  });
  r('POST', 'admin/leads/search', ADMIN, c => {
    const q = v(c.b.query, 200).replace(/\s+/g, ' '); if (q.length < 6) bad('Write what to look for, such as: Pentecostal Churches in Douala');
    if (!process.env.ANTHROPIC_API_KEY) bad('The lead finder needs an AI key. Add ANTHROPIC_API_KEY in GitHub Secrets and run the deploy again.');
    if (running()) bad('A search is already running. Please wait for it to finish.', 409);
    if (overCap()) bad('You have reached your limit for this month. You can raise it at the bottom of this page.', 402);
    const id = startSearch(q, c.u.id); audit(c.u.id, 'lead-search', 'search:' + id, q);
    runSearch(id).catch(e => console.error('lead search', e.message)); // it takes a few minutes: the page looks again by itself
    return {ok: true, id};
  });
  r('PUT', 'admin/leads/cap', ADMIN, c => {
    const n = Number(c.b.cap); if (c.b.cap === '' || c.b.cap == null || !Number.isFinite(n) || n < 0 || n > 500) bad('Write an amount from 0 to 500');
    setSetting('leads_cap', n); audit(c.u.id, 'lead-cap', '', String(n)); return {ok: true, cap: Number(setting('leads_cap'))};
  });
  r('POST', 'admin/leads', ADMIN, c => { const d = details(c.b), k = known(d); if (k) bad(`This Church is already on your list${k.status === 'dnc' ? ', marked Do not contact' : k.status === 'removed' ? ', under Removed' : ''}.`, 409); const id = addLead(d, 'typed'); run('UPDATE leads SET note=? WHERE id=?', d.note, id); return {ok: true, id}; });
  r('GET', 'admin/leads/:id', ADMIN, c => ({lead: show(one(c.p[0])), programs: programs(), key: !!process.env.ANTHROPIC_API_KEY}));
  r('PUT', 'admin/leads/:id', ADMIN, c => { const l = one(c.p[0]), d = details(c.b); run('UPDATE leads SET church=?,pastor=?,city=?,country=?,email=?,phone=?,website=?,note=?,updated=? WHERE id=?', d.church, d.pastor, d.city, d.country, d.email, d.phone, d.website, d.note, stamp(), l.id); return {ok: true}; });
  r('POST', 'admin/leads/:id/write', ADMIN, async c => {
    const l = one(c.p[0]); if (l.status === 'dnc') bad('This Church asked not to be contacted.', 409); throttle('lw:' + c.u.id, 60, 3600e3);
    const prog = c.b.program_id ? get('SELECT id,title,fee FROM programs WHERE id=? AND active=1', Number(c.b.program_id)) || bad('Choose a programme') : null;
    const m = await writeMessage(l, prog); run('UPDATE leads SET subject=?,message=?,program_id=?,updated=? WHERE id=?', m.subject, m.message, prog ? prog.id : null, stamp(), l.id);
    return {ok: true, source: m.source};
  });
  r('PUT', 'admin/leads/:id/message', ADMIN, c => { const l = one(c.p[0]); run('UPDATE leads SET subject=?,message=?,updated=? WHERE id=?', v(c.b.subject, 150), v(c.b.message, 4000), stamp(), l.id); return {ok: true}; });
  r('PUT', 'admin/leads/:id/status', ADMIN, c => {
    const l = one(c.p[0]), s = STATUS.includes(c.b.status) ? c.b.status : bad('Choose a status');
    run('UPDATE leads SET status=?,contacted_at=CASE WHEN ?=\'contacted\' THEN ? ELSE contacted_at END,updated=? WHERE id=?', s, s, stamp(), stamp(), l.id);
    if (s === 'dnc') run("UPDATE leads SET about='',subject='',message='' WHERE id=?", l.id); // keep only what is needed to never write to them again
    audit(c.u.id, 'lead-status', 'lead:' + l.id, s); return {ok: true};
  });
}
