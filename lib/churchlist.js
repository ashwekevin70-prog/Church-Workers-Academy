// The whole-country list of Churches, from Overture Maps (free and open, licence CDLA Permissive 2.0). The list of a country is kept
// apart from the leads: the admin takes the next few from it, and only those become leads.
import fs from 'node:fs';
import {Worker} from 'node:worker_threads';
import {get, all, run, tx} from './db.js';
import {siteKey, webUrl, clean, pastorOf} from './leads.js';
import {world, each, readSite, countryName} from './leadfind.js';
import {honour} from './words.js';
export {KINDS_OF} from './churchrow.js';
const BOXES = JSON.parse(fs.readFileSync(new URL('./country-boxes.json', import.meta.url), 'utf8'));

// reads one country in its own thread; each part goes to onRows as it arrives
export const readCountry = (code, onRows) => new Promise((done, fail) => {
  if (!BOXES[code]) return fail(new Error('This country is not on the list'));
  const w = new Worker(new URL('./churchlist-worker.js', import.meta.url), {workerData: {code, boxes: BOXES[code]}, resourceLimits: {maxOldGenerationSizeMb: 1024}}), t = setTimeout(() => w.terminate(), 60 * 60e3); let bad = null;
  w.on('message', m => { try { onRows(m); } catch (e) { bad = e; w.terminate(); } }); w.on('error', e => { bad = e; });
  w.on('exit', n => { clearTimeout(t); if (bad || n) { console.error('church list', code, bad && bad.message); fail(new Error('The country list could not be read just now. Please try again later')); } else done(); });
});
world.country = readCountry;

// ---------- keeping the list ----------
// The new list is written beside the old one and takes its place only when it is complete. taken: -1 being written, 0 free, 1 used.
export async function loadCountry(code) {
  run('DELETE FROM church_list WHERE taken=-1'); const t = new Date().toISOString();
  await world.country(code, m => tx(() => { for (const r of m.rows) run('INSERT INTO church_list(code,name,city,kind,email,phone,website,social,score,taken,loaded) VALUES(?,?,?,?,?,?,?,?,?,-1,?)', code, honour(clean(r.name, 140)), r.city, r.kind, r.email, r.phone, webUrl(r.website), webUrl(r.social), (r.email ? 4 : 0) + (r.website ? 2 : 0) + (r.phone ? 1 : 0), t); }));
  // one address, one Church. A website that many Churches share (a denomination's) tells us nothing about one of them
  const n = new Map(), rows = all("SELECT id,website FROM church_list WHERE taken=-1 AND website<>''"); for (const r of rows) { r.k = siteKey(r.website); n.set(r.k, (n.get(r.k) || 0) + 1); }
  return tx(() => {
    for (const r of rows) if (n.get(r.k) > 3) run("UPDATE church_list SET website='',score=score-2 WHERE id=?", r.id);
    run("DELETE FROM church_list WHERE taken=-1 AND ((email<>'' AND id NOT IN (SELECT MIN(id) FROM church_list WHERE taken=-1 AND email<>'' GROUP BY email)) OR (email='' AND phone='' AND website=''))");
    run('DELETE FROM church_list WHERE code=? AND taken>=0', code); return run('UPDATE church_list SET taken=0 WHERE taken=-1').changes;
  });
}
const NEED = {site: " AND website<>''", email: " AND email<>''", social: " AND website='' AND social<>'' AND email<>''"};
const where = o => [`code=? AND taken=0${NEED[o.need] ?? NEED.site}${o.city ? ' AND city=?' : ''}${o.kind ? ' AND kind=?' : ''}`, [o.code, ...(o.city ? [o.city] : []), ...(o.kind ? [o.kind] : [])]];
export function countryList(o) {
  const a = get('SELECT COUNT(*) total,SUM(email<>\'\') email,SUM(website<>\'\') site,SUM(website=\'\' AND social<>\'\' AND email<>\'\') social,SUM(taken=1) taken,MAX(loaded) loaded FROM church_list WHERE code=? AND taken>=0', o.code), [w, p] = where(o);
  return {...a, left: get(`SELECT COUNT(*) n FROM church_list WHERE ${w}`, ...p).n, ready: get(`SELECT COUNT(*) n FROM church_list WHERE ${w} AND email<>''`, ...p).n, cities: all("SELECT city,COUNT(*) n FROM church_list WHERE code=? AND taken=0 AND city<>'' GROUP BY city ORDER BY n DESC LIMIT 400", o.code).map(x => x.city), kinds: all('SELECT kind,COUNT(*) n FROM church_list WHERE code=? AND taken=0 GROUP BY kind ORDER BY n DESC', o.code)};
}
export const loadedCountries = () => all('SELECT code,COUNT(*) n FROM church_list WHERE taken=0 GROUP BY code ORDER BY n DESC').map(x => ({...x, name: countryName(x.code)}));
// Takes the next few, the ones with most details first. Each one's own website is read (free) for what the message can say and for its language.
export async function takeNext(o, idx, isStudent) {
  const out = [], [w, p] = where(o), n = Math.min(50, Math.max(1, Number(o.n) || 25)); let old = 0;
  for (let tried = 0; out.length < n && tried < n * 8;) {
    const rows = all(`SELECT * FROM church_list WHERE ${w} ORDER BY score DESC,id LIMIT 12`, ...p); if (!rows.length) break; tried += rows.length;
    await each(rows, 6, async r => {
      if (out.length >= n) return;
      const l = {church: r.name, city: r.city, country: countryName(r.code), email: r.email, phone: r.phone, website: r.website, kind: r.kind === 'Other' ? '' : r.kind, source_url: r.social || r.website};
      if (idx.find(l) || isStudent(l.email)) { old++; run('UPDATE church_list SET taken=1 WHERE id=?', r.id); return; }
      const s = l.website ? await readSite(l.website, l.church).catch(() => null) : null;
      if (l.website && !s) { run("UPDATE church_list SET website='',score=score-2 WHERE id=?", r.id); if (o.need === 'site' || !o.need) { old++; return; } l.website = ''; } // the site does not open: it stays on the list without one
      if (out.length >= n) return;
      run('UPDATE church_list SET taken=1 WHERE id=?', r.id);
      if (s && !s.english) { old++; return; }
      if (s) Object.assign(l, {about: honour(clean(s.about, 500)), page: clean(s.text, 3500), ...pastorOf(s), email: l.email || s.email, phone: l.phone || clean(s.phone, 40)});
      if (!l.email) { old++; return; }
      idx.add(l); out.push(l);
    });
  }
  return {out, old};
}
// Takes every Church with an email at once. No website is read here: that is done just before the message for that Church is written.
// A batch is added and marked as taken together, so after a restart nothing is lost or added twice.
export async function takeAll(o, idx, isStudent, add) {
  const [w, p] = where(o); let added = 0, old = 0;
  for (let rows; (rows = all(`SELECT * FROM church_list WHERE ${w} AND email<>'' ORDER BY score DESC,id LIMIT 300`, ...p)).length;) {
    tx(() => { for (const r of rows) {
      run('UPDATE church_list SET taken=1 WHERE id=?', r.id);
      const l = {church: r.name, city: r.city, country: countryName(r.code), email: r.email, phone: r.phone, website: r.website, kind: r.kind === 'Other' ? '' : r.kind, source_url: r.social || r.website};
      if (idx.find(l) || isStudent(l.email)) { old++; continue; } add(l); idx.add(l); added++;
    } });
    await new Promise(f => setTimeout(f, 20)); // the site answers its visitors in between
  }
  return {added, old};
}
