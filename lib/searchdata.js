// What people typed into Google and Bing before they saw or opened the site. No website can read this from its visitors any
// more: the search engines hide it. They give it only to the owner, through Search Console and Bing Webmaster Tools, so this
// asks them once a day with the owner's own read-only keys, and keeps the answers longer than they do.
import crypto from 'node:crypto';
import {get, all, run, tx} from './db.js';
import {SECRET, BASE, setting, setSetting, bad} from './core.js';
import {dayOf, titles} from './analytics.js';

const KEY = crypto.createHash('sha256').update('search-keys:' + SECRET).digest();
const lock = s => { const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', KEY, iv), b = Buffer.concat([c.update(s, 'utf8'), c.final()]); return [iv, c.getAuthTag(), b].map(x => x.toString('base64')).join('.'); };
const unlock = s => { try { const [iv, t, b] = s.split('.').map(x => Buffer.from(x, 'base64')), d = crypto.createDecipheriv('aes-256-gcm', KEY, iv); d.setAuthTag(t); return d.update(b, undefined, 'utf8') + d.final('utf8'); } catch { return ''; } };
const host = () => new URL(BASE).hostname.replace(/^www\./, '');
const say = (k, m) => setSetting(k, `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC: ${m}`);
const ask = async (url, o = {}) => {
  const r = await fetch(url, {...o, redirect: 'error', signal: AbortSignal.timeout(30000)}), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && (j.error.message || j.error_description || j.error)) || j.Message || `The answer was ${r.status}`);
  return j;
};

// ---------- Google ----------
let tok = null;
async function gToken(k) {
  if (tok && tok.for === k.client_email && tok.until > Date.now()) return tok.t;
  const e = o => Buffer.from(JSON.stringify(o)).toString('base64url'), n = Math.floor(Date.now() / 1000);
  const body = e({alg: 'RS256', typ: 'JWT'}) + '.' + e({iss: k.client_email, scope: 'https://www.googleapis.com/auth/webmasters.readonly', aud: 'https://oauth2.googleapis.com/token', iat: n, exp: n + 3600});
  const jwt = body + '.' + crypto.sign('RSA-SHA256', Buffer.from(body), k.private_key).toString('base64url');
  const j = await ask('https://oauth2.googleapis.com/token', {method: 'POST', headers: {'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt})});
  tok = {for: k.client_email, t: j.access_token, until: Date.now() + 50 * 60e3}; return tok.t;
}
const gKey = () => { try { return JSON.parse(unlock(setting('gsc_key', ''))); } catch { return null; } };
async function gSite(t) {
  const l = ((await ask('https://www.googleapis.com/webmasters/v3/sites', {headers: {authorization: 'Bearer ' + t}})).siteEntry || []).filter(x => x.permissionLevel !== 'siteUnverifiedUser').map(x => x.siteUrl);
  const s = ['sc-domain:' + host(), BASE + '/', `https://www.${host()}/`].find(x => l.includes(x));
  if (!s) throw new Error(`The key works, but it has not been added as a user of ${host()} in Search Console yet.`);
  return s;
}
const path = u => { try { return decodeURI(new URL(u).pathname) || '/'; } catch { return '/'; } };
export async function pullGoogle(days = 10) {
  const k = gKey(); if (!k) return 0;
  const t = await gToken(k), site = await gSite(t), url = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(site)}/searchAnalytics/query`, H = {authorization: 'Bearer ' + t, 'content-type': 'application/json'};
  const from = dayOf(Date.now() - days * 864e5), to = dayOf(Date.now()), rows = [];
  for (let start = 0; start < 100000; start += 25000) { const j = await ask(url, {method: 'POST', headers: H, body: JSON.stringify({startDate: from, endDate: to, dimensions: ['date', 'query', 'page', 'country', 'device'], rowLimit: 25000, startRow: start, dataState: 'all'})}); rows.push(...(j.rows || [])); if ((j.rows || []).length < 25000) break; }
  // the totals hold the searches Google hides because too few people made them
  const tot = (await ask(url, {method: 'POST', headers: H, body: JSON.stringify({startDate: from, endDate: to, dimensions: ['date'], rowLimit: 1000, dataState: 'all'})})).rows || [];
  tx(() => {
    run("DELETE FROM an_search WHERE engine IN ('google','google-total') AND day>=?", from);
    for (const r of rows) run('INSERT OR REPLACE INTO an_search(engine,day,query,page,country,device,clicks,impr,pos) VALUES(?,?,?,?,?,?,?,?,?)', 'google', r.keys[0], r.keys[1].slice(0, 200), path(r.keys[2]), r.keys[3], r.keys[4], r.clicks, r.impressions, r.position);
    for (const r of tot) run('INSERT OR REPLACE INTO an_search(engine,day,query,page,country,device,clicks,impr,pos) VALUES(?,?,?,?,?,?,?,?,?)', 'google-total', r.keys[0], '', '', '', '', r.clicks, r.impressions, r.position);
  });
  say('gsc_last', `${rows.length} lines read`); return rows.length;
}
// is each page in Google, and if not, why? Google allows 2,000 questions a day; the pages asked longest ago go first
export async function inspectGoogle(paths, max = 200) {
  const k = gKey(); if (!k) return 0;
  const t = await gToken(k), site = await gSite(t), seen = new Map(all('SELECT page,checked FROM an_index').map(x => [x.page, x.checked]));
  const list = [...paths].sort((a, b) => (seen.get(a) || 0) - (seen.get(b) || 0)).filter(p => (seen.get(p) || 0) < Date.now() - 5 * 864e5).slice(0, max); let n = 0;
  for (const p of list) {
    const r = ((await ask('https://searchconsole.googleapis.com/v1/urlInspection/index:inspect', {method: 'POST', headers: {authorization: 'Bearer ' + t, 'content-type': 'application/json'}, body: JSON.stringify({inspectionUrl: BASE + p, siteUrl: site})})).inspectionResult || {}).indexStatusResult || {};
    run('INSERT OR REPLACE INTO an_index(page,verdict,state,crawled,checked) VALUES(?,?,?,?,?)', p, r.verdict || '', r.coverageState || '', r.lastCrawlTime || '', Date.now()); n++;
  }
  run('DELETE FROM an_index WHERE checked<?', Date.now() - 60 * 864e5);
  return n;
}
// ---------- Bing ----------
const bingDay = s => { const m = /(\d{10,})/.exec(String(s)); return m ? dayOf(Number(m[1])) : ''; };
export async function pullBing() {
  const key = unlock(setting('bing_key', '')); if (!key) return 0;
  const q = m => ask(`https://ssl.bing.com/webmaster/api.svc/json/${m}?siteUrl=${encodeURIComponent(BASE + '/')}&apikey=${encodeURIComponent(key)}`).then(j => j.d || []).catch(e => { throw new Error(String(e.message).split(key).join('')); });
  const rows = await q('GetQueryStats');
  tx(() => { for (const r of rows) { const d = bingDay(r.Date); if (d) run('INSERT OR REPLACE INTO an_search(engine,day,query,page,country,device,clicks,impr,pos) VALUES(?,?,?,?,?,?,?,?,?)', 'bing', d, String(r.Query || '').slice(0, 200), '', '', '', r.Clicks || 0, r.Impressions || 0, Math.max(0, r.AvgImpressionPosition || 0)); } });
  say('bing_last', `${rows.length} lines read`); return rows.length;
}
// ---------- keys and the daily round ----------
export const searchState = () => { const g = gKey(); return {google: !!g, google_user: g ? g.client_email : '', google_last: setting('gsc_last', ''), bing: !!setting('bing_key', ''), bing_last: setting('bing_last', '')}; };
export async function saveKey(kind, val) {
  const name = kind === 'bing' ? 'bing_key' : 'gsc_key', old = setting(name, ''), last = kind === 'bing' ? 'bing_last' : 'gsc_last'; val = String(val || '').trim();
  if (!val) { setSetting(name, ''); setSetting(last, ''); tok = null; return {ok: true}; }
  if (kind === 'google') { let k; try { k = JSON.parse(val); } catch { bad('That is not the whole key file. Open the file, copy everything in it and paste it here.'); }
    if (k.type !== 'service_account' || !/^[^\s@]+@[^\s@]+\.gserviceaccount\.com$/.test(k.client_email || '') || !/BEGIN PRIVATE KEY/.test(k.private_key || '')) bad('That is not a Google service account key. Follow the steps and download the JSON key.');
    val = JSON.stringify({client_email: k.client_email, private_key: k.private_key}); }
  else if (!/^[a-zA-Z0-9]{20,64}$/.test(val)) bad('That does not look like a Bing API key.');
  setSetting(name, lock(val)); tok = null;
  // the Google key is kept even when it has not been let in yet, because its address is needed for the next step
  try { const rows = kind === 'bing' ? await pullBing() : await pullGoogle(480); return {ok: true, rows}; } catch (e) { say(last, e.message); if (kind === 'bing') setSetting(name, old); return {ok: false, message: e.message}; }
}
export async function dailySearch(paths) {
  for (const [k, f] of [['gsc_last', () => pullGoogle()], ['bing_last', pullBing]]) try { await f(); } catch (e) { say(k, e.message); }
  try { await inspectGoogle(paths()); } catch (e) { console.error('search inspect', e.message); }
}
// ---------- the report ----------
const FREQ = {nga: 'Nigeria', usa: 'United States', gbr: 'United Kingdom', gha: 'Ghana', ken: 'Kenya', zaf: 'South Africa', ind: 'India', can: 'Canada', uga: 'Uganda', phl: 'Philippines', zmb: 'Zambia', aus: 'Australia', cmr: 'Cameroon', tza: 'Tanzania', mwi: 'Malawi', zwe: 'Zimbabwe', lbr: 'Liberia', sle: 'Sierra Leone', rwa: 'Rwanda', deu: 'Germany', jam: 'Jamaica'};
export function searchReport(days) {
  const T = titles(), from = dayOf(Date.now() - (days + 2) * 864e5); // Google is two to three days behind
  const sum = (rows, key) => { const m = new Map(); for (const r of rows) { const k = key(r); if (!k) continue; const o = m.get(k) || {name: k, clicks: 0, impr: 0, p: 0, pages: new Map()}; o.clicks += r.clicks; o.impr += r.impr; o.p += r.pos * r.impr; if (r.page) o.pages.set(r.page, (o.pages.get(r.page) || 0) + r.impr); m.set(k, o); } return [...m.values()].map(o => ({name: o.name, clicks: o.clicks, impr: o.impr, pos: o.impr ? Math.round(o.p / o.impr * 10) / 10 : 0, page: [...o.pages].sort((a, b) => b[1] - a[1]).map(x => T[x[0]] || x[0])[0] || ''})).sort((a, b) => b.clicks - a.clicks || b.impr - a.impr); };
  const rows = all("SELECT * FROM an_search WHERE day>=? AND engine IN ('google','bing')", from), g = rows.filter(r => r.engine === 'google');
  const words = sum(rows, r => r.query), total = get("SELECT COALESCE(SUM(clicks),0) AS clicks,COALESCE(SUM(impr),0) AS impr FROM an_search WHERE engine='google-total' AND day>=?", from);
  const pages = sum(g, r => r.page).slice(0, 30).map(x => ({...x, title: T[x.name] || x.name, words: sum(g.filter(r => r.page === x.name), r => r.query).slice(0, 5).map(w => w.name)}));
  const ix = all('SELECT page,verdict,state,crawled FROM an_index');
  return {...searchState(), total, shown: g.reduce((n, r) => n + r.clicks, 0), words: words.slice(0, 100), near: words.filter(w => w.impr >= 10 && w.pos > 3 && w.pos <= 20).sort((a, b) => b.impr - a.impr).slice(0, 15), pages, countries: sum(g, r => FREQ[r.country] || String(r.country || '').toUpperCase()).slice(0, 12),
    index: ix.length ? {checked: ix.length, in: ix.filter(x => x.verdict === 'PASS').length, out: ix.filter(x => x.verdict !== 'PASS').map(x => ({page: x.page, title: T[x.page] || x.page, why: x.state || 'Not known to Google yet'})).slice(0, 60)} : null};
}
