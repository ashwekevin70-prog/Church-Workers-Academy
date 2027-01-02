// The simple visitor counts kept until January 2027, when lib/analytics.js took over. They can still be read, and are
// deleted after 400 days like the rest. isPerson() is used by the links in messages to Churches.
import {get, all, run} from '../lib/db.js';

const ADMIN = ['admin'];
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|telegram|discord|skype|curl|wget|python|java\/|go-http|headless|lighthouse|monitor|uptime|pingdom|scan|fetch|axios|node|okhttp|httpclient/i;
// not a robot, a link preview or a page opened ahead of time
export const isPerson = req => { const ua = String(req.headers['user-agent'] || ''); return !!ua && !BOT.test(ua) && !/prefetch|prerender/i.test(String(req.headers['sec-purpose'] || req.headers.purpose || '')); };
export const pruneVisits = () => { try { run("DELETE FROM visits WHERE day<date('now','-400 days')"); } catch {} };

export default function (r) {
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
