// Visitor numbers, kept by the site itself: no cookies, no outside service, nothing sold or shared.
// For each page visit we keep the day, the page, the site that sent the visitor and (behind Cloudflare) the country,
// with a code made from the address and browser that changes every day and cannot be turned back into either.
// Robots, link previews and signed-in users are not counted. Records older than 400 days are deleted.
import crypto from 'node:crypto';
import {get, all, run} from '../lib/db.js';
import {SECRET, BASE, ipOf, hit, v} from '../lib/core.js';

const ADMIN = ['admin'];
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|skype|curl|wget|python|java\/|go-http|headless|lighthouse|monitor|uptime|pingdom|scan|fetch|axios|node|okhttp|httpclient/i;
const SELF = (() => { try { return new URL(BASE).hostname.replace(/^www\./, ''); } catch { return ''; } })();
const day = () => new Date().toISOString().slice(0, 10);
const source = (ref, utm) => {
  if (utm) return v(utm, 40).toLowerCase();
  try { const h = new URL(ref).hostname.replace(/^www\./, '').replace(/^(l|lm|m)\.facebook\.com$/, 'facebook.com').replace(/^t\.co$/, 'x.com'); return h === SELF || h === 'localhost' || h === '127.0.0.1' ? '' : h.slice(0, 60); } catch { return ''; }
};
// not a robot, a link preview or a page opened ahead of time
export const isPerson = req => { const ua = String(req.headers['user-agent'] || ''); return !!ua && !BOT.test(ua) && !/prefetch|prerender/i.test(String(req.headers['sec-purpose'] || req.headers.purpose || '')); };
export function record(req, page, ref, utm) {
  const ua = String(req.headers['user-agent'] || ''), ip = ipOf(req);
  if (!isPerson(req)) return;
  if (!hit('visit:' + ip, 600, 3600e3)) return;
  const d = day(), vid = crypto.createHmac('sha256', SECRET).update(`visit:${d}:${ip}:${ua}`).digest('base64url').slice(0, 16);
  const country = String(req.headers['cf-ipcountry'] || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 2).replace(/^(XX|T1)$/, '');
  try { run('INSERT INTO visits(day,page,src,country,vid) VALUES(?,?,?,?,?) ON CONFLICT(day,page,src,country,vid) DO UPDATE SET n=n+1', d, String(page).slice(0, 120), source(ref, utm), country, vid); } catch {}
}
export const pruneVisits = () => { try { run("DELETE FROM visits WHERE day<date('now','-400 days')"); } catch {} };

export default function (r) {
  // the app counts its public pages here (only for visitors who are not signed in)
  r('POST', 'hit', null, c => {
    if (c.u) return {ok: true};
    const p = String(c.b.p || '').replace(/[^a-z0-9#/_-]/gi, '').slice(0, 100);
    if (/^#[a-z]/.test(p)) record(c.req, '/' + p, c.b.r, c.b.utm);
    return {ok: true};
  });
  r('GET', 'admin/visits', ADMIN, c => {
    const days = [7, 30, 90, 365].includes(Number(c.q.days)) ? Number(c.q.days) : 30, from = `date('now','-${days - 1} days')`;
    const w = `WHERE day>=${from}`;
    const tot = get(`SELECT COUNT(DISTINCT day||vid) AS visitors,COALESCE(SUM(n),0) AS views FROM visits ${w}`);
    return {days, visitors: tot.visitors, views: tot.views,
      by_day: all(`SELECT day,COUNT(DISTINCT vid) AS visitors,SUM(n) AS views FROM visits ${w} GROUP BY day ORDER BY day`),
      pages: all(`SELECT page,COUNT(DISTINCT day||vid) AS visitors,SUM(n) AS views FROM visits ${w} GROUP BY page ORDER BY visitors DESC LIMIT 15`),
      sources: all(`SELECT src,COUNT(DISTINCT day||vid) AS visitors FROM visits ${w} AND src<>'' GROUP BY src ORDER BY visitors DESC LIMIT 12`),
      countries: all(`SELECT country,COUNT(DISTINCT day||vid) AS visitors FROM visits ${w} AND country<>'' GROUP BY country ORDER BY visitors DESC LIMIT 12`),
      applications: get(`SELECT COUNT(*) AS n FROM applications WHERE date(created)>=${from}`).n,
      messages: get(`SELECT COUNT(*) AS n FROM messages WHERE date(created)>=${from}`).n,
      subscribers: get(`SELECT COUNT(*) AS n FROM subscribers WHERE confirmed_at IS NOT NULL AND date(confirmed_at)>=${from}`).n};
  });
}
