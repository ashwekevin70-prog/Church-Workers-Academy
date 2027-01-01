// Admin > Leads: find Churches and Pastors, draft a message, follow up. Admin only. Nothing is sent from here (see lib/leads.js).
import {get, all, run} from '../lib/db.js';
import {bad, v, isEmail, audit, setSetting, setting, throttle} from '../lib/core.js';
import * as L from '../lib/leads.js';
import {COUNTRIES, NINE, countryCode, countryName, warning, csvLeads, FREE_MAIL, hostOf} from '../lib/leadfind.js';
import {countryList, loadedCountries, KINDS_OF} from '../lib/churchlist.js';

const ADMIN = ['admin'], KEY = () => !!process.env.ANTHROPIC_API_KEY, NOKEY = 'This search needs an AI key. Add ANTHROPIC_API_KEY in GitHub Secrets and run the deploy again.';
const one = id => get('SELECT * FROM leads WHERE id=?', Number(id)) || bad('Not found', 404);
const show = (l, hint) => { const {page, token, sent, people, ...x} = l; return {...x, read: !!page, personal: l.origin === 'csv' && FREE_MAIL.test(hostOf(l.email)), ...(hint ? hint(l) : {})}; };
const stamp = () => new Date().toISOString();
const check = () => L.checkEmails(); // in the background: the page shows the result the next time it opens
const searches = () => ({searches: all('SELECT id,query,kind,status,found,note FROM lead_searches ORDER BY CASE status WHEN \'running\' THEN 0 WHEN \'queued\' THEN 1 ELSE 2 END,CASE WHEN status=\'queued\' THEN id ELSE -id END LIMIT 30'), busy: !!L.running() || L.waiting() > 0, key: KEY(), spent: L.spent(), cap: L.cap()});
// the details an admin may type: the same rules for a new lead and for a correction
const details = b => {
  const d = {church: v(b.church, 140), pastor: v(b.pastor, 100), role: v(b.role, 200), city: v(b.city, 80), country: countryName(v(b.country, 60)), email: v(b.email, 200).toLowerCase(), phone: v(b.phone, 40), website: v(b.website, 400), note: v(b.note, 1000)};
  if (!d.church && !d.pastor) bad('Write the name of the Church or the Pastor');
  if (d.email && !isEmail(d.email)) bad('Check the email address');
  if (d.website && !(d.website = L.webUrl(/^https?:\/\//i.test(d.website) ? d.website : 'https://' + d.website))) bad('Check the website address');
  return d;
};

export default function (r) {
  r('GET', 'admin/leads', ADMIN, c => {
    L.readyFollowUps(); const hint = L.matchStudents(), due = c.q.status === 'due', st = due || L.STATUS.includes(c.q.status) ? c.q.status : 'new', page = Math.max(0, Number(c.q.page) || 0);
    const counts = Object.fromEntries(all('SELECT status,COUNT(*) n FROM leads GROUP BY status').map(x => [x.status, x.n])), DUE = "status='contacted' AND stage='follow' AND message<>''";
    counts.due = get('SELECT COUNT(*) n FROM leads WHERE ' + DUE).n;
    return {status: st, counts, key: KEY(), busy: !!L.running() || L.waiting() > 0,
      leads: (due ? all(`SELECT * FROM leads WHERE ${DUE} ORDER BY contacted_at LIMIT 40 OFFSET ?`, page * 40) : all("SELECT * FROM leads WHERE status=? ORDER BY origin='form' DESC,clicks>0 DESC,id DESC LIMIT 40 OFFSET ?", st, page * 40)).map(l => show(l, hint))};
  });
  // Today: the page asks for the day's Churches, and the next messages are written while the admin reads this one
  r('GET', 'admin/leads/today', ADMIN, c => {
    const t = Date.parse(c.q.since), now = Date.now(), since = new Date(t > now - 36 * 3600e3 && t <= now ? t : now - 12 * 3600e3).toISOString(); // midnight where the admin is
    const x = L.today(since, Math.min(100, Math.max(1, Number(c.q.goal) || 10))), hint = L.matchStudents(), l = x.list[0];
    L.prepare(x.list.filter(y => !y.message).slice(0, 4).map(y => y.id));
    return {sent: x.sent, left: x.list.length, more: x.more, strict: x.strict, no_email: x.noEmail, key: KEY(), lead: l ? {...show(l, hint), warn: warning(l.country)} : null};
  });
  r('POST', 'admin/leads/:id/skip', ADMIN, c => { run('UPDATE leads SET skipped_at=? WHERE id=?', stamp(), one(c.p[0]).id); return {ok: true}; });
  // the page for Pastors, opened from the link in a message (public)
  r('GET', 'for-pastors/:s', null, c => { throttle('fp:' + c.ip, 200, 3600e3); return L.linkInfo(c.p[0]); });
  r('POST', 'for-pastors/:s/stop', null, c => { throttle('fs:' + c.ip, 20, 3600e3); if (L.stopByToken(c.p[0])) audit(0, 'lead-stop', '', 'A Church asked us not to write again'); return {ok: true}; });
  r('GET', 'admin/leads/find', ADMIN, () => ({...searches(), countries: [...NINE.map(c => [c, countryName(c)]), ...COUNTRIES.filter(x => !NINE.includes(x[0]))], nine: NINE.length, warnings: Object.fromEntries(COUNTRIES.map(([c]) => [c, warning(c)]).filter(x => x[1]))}));
  r('GET', 'admin/leads/results', ADMIN, c => { L.matchStudents(); return {nine: c.q.nine === '1', results: L.results(c.q.nine === '1'), spent: L.spent(), cap: L.cap()}; });
  // several cities at once: each becomes one search, and they run one after the other
  r('POST', 'admin/leads/search', ADMIN, c => {
    const kind = L.KINDS.includes(c.b.kind) ? c.b.kind : 'web', code = countryCode(c.b.country), what = v(c.b.what, 80).replace(/\s+/g, ' ') || 'Churches';
    if (!code) bad('Choose a country');
    const cities = [...new Set(String(c.b.cities || '').split(/[\n,;]+/).map(x => v(x, 60).replace(/\s+/g, ' ')).filter(Boolean))]; if (!cities.length) bad('Write at least one city');
    if (cities.length + L.waiting() > 20) bad('Up to 20 cities can wait at one time.');
    if (kind !== 'map') { if (!KEY()) bad(NOKEY); if (L.overCap()) bad('You have reached your limit for this month. You can raise it under Results.', 402); }
    const country = countryName(code), ids = [];
    for (const city of cities) {
      const query = kind === 'map' ? `Churches on the free map in ${city}, ${country}` : kind === 'linkedin' ? `Pastors on LinkedIn in ${city}, ${country}` : `${what} in ${city}, ${country}`;
      if (!get("SELECT 1 ok FROM lead_searches WHERE query=? AND status IN ('queued','running')", query)) ids.push(L.startSearch({query, kind, city, country}, c.u.id));
    }
    audit(c.u.id, 'lead-search', '', `${kind}: ${cities.join(', ')}, ${country}`);
    L.runQueue().catch(e => console.error('lead search', e.message)); // it takes a few minutes: the page looks again by itself
    return {ok: true, queued: ids.length};
  });
  // the whole-country list: get it once, then add the next few Churches from it to the leads
  const pick = q => ({code: countryCode(q.country) || bad('Choose a country'), city: v(q.city, 80), kind: KINDS_OF.includes(q.kind) ? q.kind : '', need: ['site', 'social', 'email'].includes(q.need) ? q.need : 'site'});
  r('GET', 'admin/leads/country', ADMIN, c => ({loaded: loadedCountries(), ...(countryCode(c.q.country) ? {list: countryList(pick(c.q))} : {})}));
  r('POST', 'admin/leads/country', ADMIN, c => {
    const o = pick(c.b), country = countryName(o.code), add = c.b.what === 'add', n = c.b.n === 'all' ? 'all' : [10, 25, 50].includes(Number(c.b.n)) ? Number(c.b.n) : 25;
    if (L.waiting() >= 20) bad('Up to 20 searches can wait at one time.'); if (add && !countryList(o)[n === 'all' ? 'ready' : 'left']) bad('There are no more Churches like this on the list. Change the choices and try again.');
    const query = add ? `${n === 'all' ? 'All' : 'Next ' + n} ${o.kind ? o.kind + ' ' : ''}Churches in ${o.city ? o.city + ', '  : ''}${country}${n === 'all' ? {site: ', with a website and an email', social: ', with a Facebook page and an email', email: ', with an email'}[o.need] : ''}` : `The whole list for ${country}`;
    if (get("SELECT 1 ok FROM lead_searches WHERE query=? AND status IN ('queued','running')", query)) bad('This is already running. Please wait for it to finish.', 409);
    L.startSearch({query, kind: add ? 'list' : 'country', country, city: add ? o.city : '', opts: {need: o.need, kind: o.kind, n}}, c.u.id); audit(c.u.id, 'lead-search', '', query); L.runQueue().catch(e => console.error('lead list', e.message)); return {ok: true};
  });
  r('POST', 'admin/leads/stop', ADMIN, () => ({ok: true, stopped: L.stopQueue()}));
  r('POST', 'admin/leads/import', ADMIN, c => {
    const source = v(c.b.source, 200); if (source.length < 4) bad('Write where you got this list');
    const rows = csvLeads(c.b.csv); if (!rows || !rows.length) bad('We could not read this file. Save it as CSV, with the column names in the first row: name, title, church_name, country, email, linkedin_bio');
    if (rows.length > 1000) bad('This file has more than 1,000 rows. Please split it into smaller files.');
    const x = L.importLeads(rows, source); audit(c.u.id, 'lead-import', '', `${x.added} added, ${x.skipped} left out: ${source}`); check(); return {ok: true, ...x};
  });
  r('PUT', 'admin/leads/cap', ADMIN, c => {
    const n = Number(c.b.cap); if (c.b.cap === '' || c.b.cap == null || !Number.isFinite(n) || n < 0 || n > 500) bad('Write an amount from 0 to 500');
    setSetting('leads_cap', n); audit(c.u.id, 'lead-cap', '', String(n)); return {ok: true, cap: Number(setting('leads_cap'))};
  });
  r('POST', 'admin/leads', ADMIN, c => { const d = details(c.b), k = L.known(d); if (k) bad(`This Church is already on your list${k.status === 'dnc' ? ', marked Do not contact' : k.status === 'removed' ? ', under Removed' : ''}.`, 409); const id = L.addLead(d, 'typed'); check(); return {ok: true, id}; });
  r('GET', 'admin/leads/:id', ADMIN, c => {
    L.readyFollowUps(); const hint = L.matchStudents(), l = one(c.p[0]), free = L.freeCourse(), rest = all('SELECT id,title FROM programs WHERE active=1 ORDER BY pos,id').filter(p => !free || p.id !== free.id);
    return {lead: {...show(l, hint), sent: JSON.parse(l.sent || '[]'), warn: warning(l.country), follow_on: l.status === 'contacted' && !l.followed_at && l.contacted_at ? new Date(Date.parse(l.contacted_at) + L.FOLLOW_DAYS * 86400e3).toISOString() : ''}, programs: [...(free ? [free] : []), ...rest], key: KEY()};
  });
  r('PUT', 'admin/leads/:id', ADMIN, c => { const l = one(c.p[0]), d = details(c.b); run("UPDATE leads SET church=?,pastor_url=CASE WHEN pastor=? THEN pastor_url ELSE '' END,pastor=?,role=?,city=?,country=?,email_ok=CASE WHEN email=? THEN email_ok ELSE '' END,email=?,phone=?,website=?,note=?,updated=? WHERE id=?", d.church, d.pastor, d.pastor, d.role, d.city, d.country, d.email, d.email, d.phone, d.website, d.note, stamp(), l.id); check(); return {ok: true}; });
  r('POST', 'admin/leads/:id/learn', ADMIN, async c => {
    const l = one(c.p[0]); if (l.status === 'dnc') bad('This Church asked not to be contacted.', 409); throttle('ll:' + c.u.id, 60, 3600e3);
    const source = await L.learnAbout(l).catch(e => { console.error('lead learn', e.message); return 'failed'; }); if (source !== 'failed') check(); return {ok: true, source, pastor: one(l.id).pastor, key: KEY(), full: L.overCap()};
  });
  r('POST', 'admin/leads/:id/paste', ADMIN, async c => {
    const l = one(c.p[0]), words = v(c.b.words, 6000); if (l.status !== 'new') bad('You have already written to this Church.', 409); if (words.length < 15) bad('Paste a few more words first.'); if (!KEY()) bad(NOKEY); if (L.overCap()) bad('You have reached your limit for this month. You can raise it under Results.', 402); throttle('lp:' + c.u.id, 60, 3600e3);
    const x = await L.fromPaste(l, words).catch(e => { console.error('lead paste', e.message); bad('This did not work. Please try again.', 502); }); if (!x.facts && !x.pastor) return {ok: true, ...x};
    const n = one(l.id), prog = L.freeCourse() || null, m = await L.writeMessage(n, prog); run("UPDATE leads SET subject=?,message=?,stage='first',program_id=?,updated=? WHERE id=?", m.subject, m.message, prog ? prog.id : null, stamp(), l.id); return {ok: true, ...x};
  });
  r('POST', 'admin/leads/:id/write', ADMIN, async c => {
    const l = one(c.p[0]); if (l.status === 'dnc') bad('This Church asked not to be contacted.', 409); throttle('lw:' + c.u.id, 60, 3600e3);
    const stage = ['follow', 'invite'].includes(c.b.stage) ? c.b.stage : 'first';
    if (stage === 'invite' && !['replied', 'enrolled'].includes(l.status)) bad('You can ask for a link after the Church has answered or has workers studying with us.', 409);
    const prog = stage === 'first' && c.b.program_id ? get('SELECT id,title,fee,duration FROM programs WHERE id=? AND active=1', Number(c.b.program_id)) || bad('Choose a programme') : null;
    if (stage === 'first' && l.website && !l.page && !l.facts_url) { await L.learnAbout(l, {free: true}).catch(() => {}); Object.assign(l, one(l.id)); } // their own website first: it costs nothing
    if (stage === 'first' && !l.pastor && l.people) { await L.askPastor(l.id); Object.assign(l, one(l.id)); }
    const m = await L.writeMessage(l, prog, {stage}); run('UPDATE leads SET subject=?,message=?,stage=?,program_id=?,updated=? WHERE id=?', m.subject, m.message, stage, stage === 'first' ? (prog ? prog.id : null) : l.program_id, stamp(), l.id);
    return {ok: true, source: m.source};
  });
  r('PUT', 'admin/leads/:id/message', ADMIN, c => { const l = one(c.p[0]); run('UPDATE leads SET subject=?,message=?,updated=? WHERE id=?', v(c.b.subject, 150), v(c.b.message, 4000), stamp(), l.id); return {ok: true}; });
  r('POST', 'admin/leads/:id/sent', ADMIN, c => { const l = one(c.p[0]); if (!l.message) bad('There is no message to mark as sent.'); L.markSent(l); audit(c.u.id, 'lead-sent', 'lead:' + l.id, l.stage); return {ok: true}; });
  r('PUT', 'admin/leads/:id/status', ADMIN, c => {
    const l = one(c.p[0]), s = L.STATUS.includes(c.b.status) ? c.b.status : bad('Choose a status');
    L.setStatus(l, s); audit(c.u.id, 'lead-status', 'lead:' + l.id, s); return {ok: true};
  });
}
