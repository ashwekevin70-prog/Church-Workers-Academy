// The Academy's own analytics. Everything stays in our database: no cookies, no outside service, nothing sold or shared.
// A visit is one person's stretch of reading, ended by 30 minutes of silence. It keeps where they came from, the country of
// their time zone, the kind of phone, each public page with the time really spent on it, what they pressed and what they
// finished (an application, a message...). The person is a code made from the address, browser, screen and language. The code
// changes every day and cannot be turned back. What people type in forms is never kept, and signed-in people are not followed.
import crypto from 'node:crypto';
import {get, all, run, tx} from './db.js';
import {SECRET, BASE, ipOf, hit} from './core.js';

const GAP = 30 * 60e3, KEEP = 400, TZ = 'Africa/Lagos';
const SELF = (() => { try { return new URL(BASE).hostname.replace(/^www\./, ''); } catch { return ''; } })();
const fmt = new Intl.DateTimeFormat('en-CA', {timeZone: TZ}), hourF = new Intl.DateTimeFormat('en-GB', {timeZone: TZ, hour: '2-digit', hourCycle: 'h23'});
export const dayOf = ms => fmt.format(new Date(ms));
const txt = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f<>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (x, max) => Math.max(0, Math.min(max, Math.round(Number(x) || 0)));

// ---------- who: the robots that say who they are ----------
// [what their name holds, name, kind]: ai-answer = reads a page to answer somebody now, ai-index = builds an AI search index, ai-train, search, social, tool
const ROBOTS = [
  [/ChatGPT-User/i, 'ChatGPT (answering a person)', 'ai-answer'], [/OAI-SearchBot/i, 'ChatGPT search', 'ai-index'], [/GPTBot/i, 'OpenAI (training)', 'ai-train'],
  [/Perplexity-User/i, 'Perplexity (answering a person)', 'ai-answer'], [/PerplexityBot/i, 'Perplexity search', 'ai-index'],
  [/Claude-User/i, 'Claude (answering a person)', 'ai-answer'], [/Claude-SearchBot/i, 'Claude search', 'ai-index'], [/ClaudeBot|anthropic-ai/i, 'Anthropic (training)', 'ai-train'],
  [/MistralAI-User/i, 'Mistral (answering a person)', 'ai-answer'], [/DuckAssistBot/i, 'DuckDuckGo AI', 'ai-answer'], [/meta-externalfetcher/i, 'Meta AI (answering a person)', 'ai-answer'], [/meta-externalagent/i, 'Meta AI (training)', 'ai-train'],
  [/Google-CloudVertexBot|GoogleOther/i, 'Google (other)', 'ai-train'], [/CCBot/i, 'Common Crawl', 'ai-train'], [/Bytespider/i, 'TikTok AI', 'ai-train'], [/Amazonbot/i, 'Amazon', 'ai-index'], [/cohere/i, 'Cohere', 'ai-train'],
  [/Googlebot|Google-InspectionTool|Storebot-Google/i, 'Google', 'search'], [/bingbot|BingPreview|msnbot/i, 'Bing (also feeds Copilot and ChatGPT)', 'search'], [/Applebot/i, 'Apple (Siri and Spotlight)', 'search'], [/DuckDuckBot/i, 'DuckDuckGo', 'search'],
  [/YandexBot|YandexImages/i, 'Yandex', 'search'], [/Baiduspider/i, 'Baidu', 'search'], [/SeznamBot/i, 'Seznam', 'search'], [/Qwantbot|Qwantify/i, 'Qwant', 'search'], [/PetalBot/i, 'Huawei Petal', 'search'],
  [/facebookexternalhit|facebookcatalog/i, 'Facebook link preview', 'social'], [/WhatsApp/i, 'WhatsApp link preview', 'social'], [/Twitterbot/i, 'X link preview', 'social'], [/LinkedInBot/i, 'LinkedIn link preview', 'social'], [/TelegramBot/i, 'Telegram link preview', 'social'], [/Discordbot|Slackbot|SkypeUriPreview|Pinterest/i, 'Other link previews', 'social'],
  [/AhrefsBot|SemrushBot|MJ12bot|DotBot|DataForSeo|serpstat/i, 'SEO tools', 'tool']];
export const robotOf = ua => { for (const [re, name, kind] of ROBOTS) if (re.test(ua || '')) return {name, kind}; return null; };
const KIND = Object.fromEntries(ROBOTS.map(x => [x[1], x[2]]));
export function recordRobot(req, page, status = 200) {
  const b = robotOf(req.headers['user-agent']); if (!b || status >= 500 || (status === 404 && !hit('bot404', 300, 864e5))) return;
  try { run('INSERT INTO an_bots(day,bot,page,status,n,last) VALUES(?,?,?,?,1,?) ON CONFLICT(day,bot,page,status) DO UPDATE SET n=n+1,last=excluded.last', dayOf(Date.now()), b.name, txt(page, 120), status, Date.now()); } catch {}
}

// ---------- where from ----------
const ENGINES = [[/(^|\.)google\.[a-z.]+$|googlequicksearchbox/, 'Google'], [/(^|\.)bing\.com$/, 'Bing'], [/duckduckgo\.com$/, 'DuckDuckGo'], [/search\.yahoo\.|(^|\.)yahoo\.com$/, 'Yahoo'], [/(^|\.)yandex\.|(^|\.)ya\.ru$/, 'Yandex'], [/ecosia\.org$/, 'Ecosia'], [/search\.brave\.com$/, 'Brave'], [/baidu\.com$/, 'Baidu'], [/startpage\.com$/, 'Startpage'], [/qwant\.com$/, 'Qwant'], [/petalsearch/, 'Petal'], [/ask\.com$/, 'Ask'], [/search\.opera|operasearch/, 'Opera search']];
const AIS = [[/chatgpt\.com$|chat\.openai\.com$|^openai$|^chatgpt/, 'ChatGPT'], [/perplexity/, 'Perplexity'], [/gemini\.google\.com$|bard\.google|^gemini$/, 'Gemini'], [/copilot\.microsoft\.com$|copilot\.cloud|^copilot$/, 'Copilot'], [/claude\.ai$|^claude$/, 'Claude'], [/(^|\.)meta\.ai$/, 'Meta AI'], [/deepseek/, 'DeepSeek'], [/grok\.com$|^grok$|x\.ai$/, 'Grok'], [/you\.com$/, 'You.com'], [/mistral\.ai$/, 'Mistral'], [/phind\.com$|poe\.com$/, 'Other AI']];
const SOCIAL = [[/facebook\.com$|fb\.me$|^(fb|facebook)$|com\.facebook/, 'Facebook'], [/instagram/, 'Instagram'], [/whatsapp|(^|\.)wa\.me$/, 'WhatsApp'], [/(^|\.)t\.co$|(^|\.)x\.com$|twitter|^x$/, 'X'], [/linkedin|lnkd\.in$/, 'LinkedIn'], [/youtube|youtu\.be$/, 'YouTube'], [/tiktok/, 'TikTok'], [/telegram|(^|\.)t\.me$/, 'Telegram'], [/threads\.(net|com)$/, 'Threads'], [/pinterest|(^|\.)pin\.it$/, 'Pinterest'], [/reddit/, 'Reddit'], [/snapchat/, 'Snapchat']];
const MAILS = /(^|\.)mail\.|outlook\.|android\.gm$|webmail|^(email|newsletter|brevo|gmail)$/;
const find = (list, s) => (list.find(([re]) => re.test(s)) || [])[1];
// returns {chan, src, kw}: the kind of source, its name, and the search words when the search engine still passes them on
export function sourceOf({ref, utm_source, utm_medium, utm_term, gclid, fbclid, ua, snip}) {
  let host = '', kw = txt(utm_term, 100), u = null;
  try { u = new URL(ref); host = (u.protocol === 'android-app:' ? u.pathname.replace(/^\/+/, '') + u.hostname : u.hostname).replace(/^www\./, '').toLowerCase(); } catch {}
  if (host === SELF || host === 'localhost' || host === '127.0.0.1') host = '';
  const s = txt(utm_source, 40).toLowerCase(), med = txt(utm_medium, 30).toLowerCase(), key = s || host;
  if (!kw && u && host && find(ENGINES, host)) kw = txt(u.searchParams.get('q') || u.searchParams.get('query') || u.searchParams.get('p') || u.searchParams.get('text') || u.searchParams.get('wd'), 100);
  if (!kw && snip) kw = '\u201c' + txt(snip, 90) + '\u201d';
  const paid = /cpc|ppc|paid|ads?$/.test(med) || !!gclid;
  const ai = find(AIS, key), mail = med === 'email' || MAILS.test(key);
  const eng = find(ENGINES, key) || (/^(google|bing|yahoo|duckduckgo)$/.test(key) ? key[0].toUpperCase() + key.slice(1) : '') || (gclid ? 'Google' : '');
  let soc = find(SOCIAL, key); if (!key && fbclid) soc = 'Facebook';
  if (!key && !soc) soc = /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook' : /Instagram/.test(ua) ? 'Instagram' : /musical_ly|BytedanceWebview|TikTok/i.test(ua) ? 'TikTok' : /LinkedInApp/.test(ua) ? 'LinkedIn' : /Twitter for|TwitterAndroid/.test(ua) ? 'X' : '';
  if (ai) return {chan: 'AI assistants', src: ai, kw};
  if (mail) return {chan: 'Email', src: s && s !== 'email' ? s : 'Email', kw};
  if (paid) return {chan: 'Paid ads', src: eng || soc || key, kw};
  if (eng) return {chan: 'Search engines', src: eng, kw};
  if (soc) return {chan: 'Social and chat', src: soc, kw};
  if (s === 'cwa_outreach') return {chan: 'Messages to Churches', src: 'Our message to a Church', kw};
  if (key) return {chan: s ? 'Tagged links' : 'Other websites', src: key.slice(0, 60), kw};
  return {chan: 'Direct', src: 'Typed in, saved, or a private app', kw};
}
// country from the phone's own time zone: no address look-up is needed, and it is right for nearly everyone who has not changed it
const ZONES = (() => { const m = new Map(); for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const cc = String.fromCharCode(a, b); if (/^(EU|EZ|UN|XA|XB|XK|ZZ|QO|AC|CP|DG|EA|IC|TA|UK|SU|YU|DD|FX|TP|ZR|BU|AN|CS|NT)$/.test(cc)) continue; try { const l = new Intl.Locale('und-' + cc), z = l.getTimeZones ? l.getTimeZones() : l.timeZones; for (const t of z || []) if (!m.has(t)) m.set(t, cc); } catch {} } return m; })();
const regions = new Intl.DisplayNames(['en'], {type: 'region'});
const ALIAS = {'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'America/Buenos_Aires': 'AR', 'Asia/Ho_Chi_Minh': 'VN', 'Asia/Kathmandu': 'NP', 'Asia/Yangon': 'MM', 'Europe/Kyiv': 'UA', 'Africa/Asmara': 'ER', 'America/Indiana/Indianapolis': 'US', 'America/Argentina/Buenos_Aires': 'AR', 'Atlantic/Faroe': 'FO', 'America/Nuuk': 'GL'};
export const countryOf = (tz, cf) => { const c = /^[A-Z]{2}$/.test(cf || '') && !/^(XX|T1)$/.test(cf) ? cf : ALIAS[tz] || ZONES.get(tz); try { return c ? regions.of(c) : ''; } catch { return ''; } };
export function deviceOf(ua, w) {
  const os = /iPhone|iPad|iPod/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'Chromebook' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const dev = /iPad|Tablet/.test(ua) || (os === 'Android' && !/Mobile/.test(ua)) ? 'Tablet' : /Mobi|iPhone|Android/.test(ua) || (w > 0 && w < 600) ? 'Phone' : 'Computer';
  const br = /OPR\/|Opera|OPiOS/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /UCBrowser/.test(ua) ? 'UC Browser' : /EdgA?\/|EdgiOS/.test(ua) ? 'Edge' : /FBAN|FBAV|FB_IAB/.test(ua) ? 'Facebook app' : /Instagram/.test(ua) ? 'Instagram app' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Other';
  return {os, dev, br};
}

// ---------- pages ----------
// the same page has an address in the app and one for search engines; both count as one
const APP = {home: '/', about: '/info/about', programmes: '/programmes', blog: '/blog', admissions: '/info/admissions', policies: '/info/policies', testimonies: '/testimonies', faculty: '/faculty', contact: '/contact', academics: '/info/academic-structure', faq: '/info/faq'};
const OPEN = new Set(['programme', 'p', 'post', 'page', 'author', 'apply', 'waitlist']); // the only app pages whose second part is not private
export function pageOf(raw) {
  let s = String(raw || '/').slice(0, 200); const h = s.indexOf('#');
  if (h < 0 || /^\/(blog|info|p|verify)\//.test(s)) { s = s.split(/[?#]/)[0].replace(/[^\w/.-]/g, '') || '/'; return /^\/verify\//.test(s) ? '/verify' : s.slice(0, 120); }
  const [name, arg] = s.slice(h + 1).split('?')[0].split('/').map(x => x.replace(/[^\w-]/g, '').slice(0, 90));
  if (!name) return '/';
  if (APP[name]) return APP[name];
  if (arg && OPEN.has(name)) return (name === 'programme' || name === 'p') ? '/p/' + arg : name === 'post' ? '/blog/' + arg : name === 'page' ? '/info/' + arg : name === 'author' ? '/blog/author/' + arg : `/#${name}/${arg}`;
  return '/#' + name;
}

// ---------- recording ----------
export const GOALS = {apply: 'Applied for a programme', free: 'Joined the free course', account: 'Opened an account', church: 'Registered a Church', wait: 'Joined a waiting list', contact: 'Sent a message', info: 'Asked for information', sub: 'Signed up for articles', ask: 'Asked the help assistant', give: 'Started a gift', pay: 'Went to pay', wa: 'Tapped WhatsApp'};
const STRONG = new Set(['apply', 'free', 'account', 'church', 'wait', 'contact', 'info', 'sub', 'pay', 'give']); // real results; asking the assistant or tapping WhatsApp is counted apart
const BOT = /bot|crawl|spider|slurp|preview|externalhit|curl|wget|python|java\/|go-http|headless|lighthouse|monitor|uptime|pingdom|scan|axios|node-fetch|okhttp|httpclient|phantom|selenium/i;
const code = (d, ip, ua, w, l) => crypto.createHmac('sha256', SECRET).update(['an', d, ip, ua, w, l].join('|')).digest('base64url').slice(0, 16);
// b: {k: kind, p: page, n: the page view's own number, ...}. Returns true when something was kept.
export function record(req, b, signedIn) {
  const ua = String(req.headers['user-agent'] || ''), ip = ipOf(req), now = Date.now();
  if (!ua || BOT.test(ua) || b.wd) return false;
  if (!hit('an:' + ip, 6000, 3600e3)) return false;
  const w = num(b.w, 20000), l = txt(b.l, 12), d = dayOf(now), kind = String(b.k || '');
  const ids = [code(d, ip, ua, w, l), code(dayOf(now - 864e5), ip, ua, w, l)];
  let v = get('SELECT * FROM an_visits WHERE vid IN (?,?) AND last>? ORDER BY id DESC LIMIT 1', ids[0], ids[1], now - GAP);
  if (signedIn && !(v && kind === 'goal')) return false; // a person who has just signed up still gets their last step counted
  const page = pageOf(b.p), pid = txt(b.n, 20);
  if (kind === 'view') {
    const from = sourceOf({ref: b.r, utm_source: b.us, utm_medium: b.um, utm_term: b.ut, gclid: b.gc, fbclid: b.fc, ua, snip: b.sn}), fresh = b.r || b.us || b.gc || b.fc;
    // a new outside source in the middle of a visit starts a new visit, so each source gets its own credit
    if (!v || (b.first && fresh && from.chan !== 'Direct' && from.src !== v.src)) {
      const x = deviceOf(ua, w), country = countryOf(txt(b.tz, 40), String(req.headers['cf-ipcountry'] || '').toUpperCase());
      const id = Number(run('INSERT INTO an_visits(vid,day,start,last,chan,src,kw,camp,land,exit,country,dev,br,os,lang) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ids[0], d, now, now, from.chan, from.src, from.kw, txt(b.uc, 60), page, page, country, x.dev, x.br, x.os, l.slice(0, 5)).lastInsertRowid);
      v = {id};
    }
    run('UPDATE an_visits SET last=?,views=views+1,exit=? WHERE id=?', now, page, v.id);
    run('INSERT INTO an_events(visit,at,kind,page,label,pid) VALUES(?,?,?,?,?,?)', v.id, now, b.nf ? 'missing' : 'view', page, '', pid);
    return true;
  }
  if (!v) return false;
  if (kind === 'time') { // the time really spent and how far down they read; sent again as it grows
    const e = get("SELECT id,secs,scroll FROM an_events WHERE visit=? AND pid=? AND kind IN ('view','missing') LIMIT 1", v.id, pid); if (!e) return false;
    const secs = Math.max(e.secs, num(b.s, 7200)), sc = Math.max(e.scroll, num(b.d, 100)), ms = num(b.ms, 60000);
    run('UPDATE an_events SET secs=?,scroll=?,ms=MAX(ms,?) WHERE id=?', secs, sc, ms, e.id); run('UPDATE an_visits SET last=?,secs=secs+? WHERE id=?', now, secs - e.secs, v.id);
    return true;
  }
  if (!['click', 'form', 'goal', 'error'].includes(kind) || !hit('anv:' + v.id, 400, 3600e3)) return false;
  let label = txt(b.t, 80); if (/\S@\S/.test(label)) label = 'Email address';
  if (kind === 'goal') { if (!GOALS[label]) return false; if (!v.goals.includes(',' + label + ',')) run('UPDATE an_visits SET goals=? WHERE id=?', (v.goals || ',') + label + ',', v.id); }
  if (kind === 'form' && get("SELECT 1 AS ok FROM an_events WHERE visit=? AND kind='form' AND label=? LIMIT 1", v.id, label)) return false;
  run('INSERT INTO an_events(visit,at,kind,page,label,pid) VALUES(?,?,?,?,?,?)', v.id, now, kind, page, label, pid);
  run('UPDATE an_visits SET last=? WHERE id=?', now, v.id);
  return true;
}
export function pruneAnalytics() {
  const t = Date.now() - KEEP * 864e5, d = dayOf(t);
  tx(() => { run('DELETE FROM an_events WHERE at<?', t); run('DELETE FROM an_visits WHERE start<?', t); run('DELETE FROM an_bots WHERE day<?', d); run('DELETE FROM an_search WHERE day<?', dayOf(Date.now() - 500 * 864e5)); });
}

// ---------- the report ----------
const count = (rows, key, more) => { const m = new Map(); for (const x of rows) { const k = key(x); if (!k) continue; let o = m.get(k); if (!o) m.set(k, o = {name: k, visits: 0, secs: 0, views: 0, results: 0, left: 0}); o.visits++; o.secs += x.secs; o.views += x.views; if (won(x)) o.results++; if (short(x)) o.left++; if (more) more(o, x); } return [...m.values()].sort((a, b) => b.visits - a.visits); };
const goalsOf = x => x.goals.split(',').filter(Boolean), won = x => goalsOf(x).some(g => STRONG.has(g));
const short = x => x.views < 2 && x.secs < 10 && x.goals.length < 2; // opened one page and left within 10 seconds
const totals = l => ({visits: l.length, visitors: new Set(l.map(x => x.vid)).size, views: l.reduce((n, x) => n + x.views, 0), secs: l.length ? Math.round(l.reduce((n, x) => n + x.secs, 0) / l.length) : 0, left: l.length ? Math.round(l.filter(short).length / l.length * 100) : 0, results: l.filter(won).length});
export const PERIODS = [1, 7, 30, 90, 365];
export const titles = () => {
  const m = {'/': 'Home page', '/programmes': 'Programmes', '/blog': 'Blog', '/testimonies': 'Testimonies', '/faculty': 'Faculty', '/contact': 'Contact', '/info/policies': 'Policies', '/verify': 'Certificate check', '/#free': 'Free course', '/#apply': 'Application form', '/#login': 'Student login', '/#register': 'Open an account', '/#finder': 'Find my programme', '/#pastors': 'Register a Church', '/#waitlist': 'Waiting list', '/#prospectus': 'Prospectus', '/#info': 'Ask for information', '/#donate': 'Donate', '/#sponsor': 'Sponsor a worker', '/#scholarship': 'Scholarships', '/#help': 'Help', '/#verify': 'Check a certificate', '/#track': 'Track an application', '/#join': 'Church join page'};
  for (const p of all('SELECT id,title FROM programs')) { m['/p/' + p.id] = p.title; m['/#apply/' + p.id] = 'Application form: ' + p.title; m['/#waitlist/' + p.id] = 'Waiting list: ' + p.title; }
  for (const p of all("SELECT slug,title FROM posts WHERE status='published'")) m['/blog/' + p.slug] = p.title;
  for (const p of all('SELECT slug,title FROM pages')) m['/info/' + p.slug] = p.title;
  return m;
};
export function report({days = 30, chan = '', country = '', dev = '', page = ''} = {}) {
  days = PERIODS.includes(Number(days)) ? Number(days) : 30;
  const now = Date.now(), from = dayOf(now - (days - 1) * 864e5), before = dayOf(now - (2 * days - 1) * 864e5), T = titles();
  const keep = x => (!chan || x.chan === chan) && (!country || x.country === country) && (!dev || x.dev === dev);
  let two = all('SELECT * FROM an_visits WHERE day>=? ORDER BY id DESC LIMIT 300000', before).filter(keep);
  const first = (get('SELECT MIN(day) AS d FROM an_visits') || {}).d || '';
  const ev = all("SELECT visit,kind,page,label,secs,scroll,ms,at FROM an_events WHERE at>=? LIMIT 800000", now - days * 864e5 - 864e5);
  if (page) { const on = new Set(all("SELECT DISTINCT visit FROM an_events WHERE page=? AND kind='view' AND at>=?", page, now - 2 * days * 864e5 - 864e5).map(x => x.visit)); two = two.filter(x => on.has(x.id)); }
  const V = two.filter(x => x.day >= from), old = two.filter(x => x.day < from), ids = new Map(V.map(x => [x.id, x])), E = ev.filter(e => ids.has(e.visit));
  // days and hours
  const byDay = new Map(); for (let i = days - 1; i >= 0; i--) byDay.set(dayOf(now - i * 864e5), {day: dayOf(now - i * 864e5), visitors: new Set(), visits: 0, results: 0});
  const hours = Array(24).fill(0);
  for (const x of V) { const o = byDay.get(x.day); if (o) { o.visitors.add(x.vid); o.visits++; if (won(x)) o.results++; } hours[Number(hourF.format(new Date(x.start)))]++; }
  const older = chan || country || dev || page || !first ? [] : all('SELECT day,COUNT(DISTINCT vid) AS n FROM visits WHERE day>=? AND day<? GROUP BY day', from, first);
  const od = new Map(older.map(x => [x.day, x.n]));
  // pages
  const pg = new Map(), clicks = new Map(), forms = new Map(), lost = new Map(), errs = new Map();
  for (const e of E) {
    if (e.kind === 'view') { let o = pg.get(e.page); if (!o) pg.set(e.page, o = {page: e.page, title: T[e.page] || e.page, views: 0, who: new Set(), secs: 0, timed: 0, scroll: 0, ms: [], lands: 0, exits: 0, results: 0}); o.views++; o.who.add(e.visit); if (e.secs || e.scroll) { o.secs += e.secs; o.scroll += e.scroll; o.timed++; } if (e.ms) o.ms.push(e.ms); }
    else if (e.kind === 'click') { const k = e.label + '\n' + e.page, o = clicks.get(k) || {label: e.label, page: e.page, title: T[e.page] || e.page, n: 0}; o.n++; clicks.set(k, o); }
    else if (e.kind === 'missing') lost.set(e.page, (lost.get(e.page) || 0) + 1);
    else if (e.kind === 'error') { const k = e.label + '\n' + e.page; errs.set(k, (errs.get(k) || 0) + 1); }
    else if (e.kind === 'form') { const s = forms.get(e.label) || new Set(); s.add(e.visit); forms.set(e.label, s); }
  }
  for (const x of V) { const a = pg.get(x.land), b = pg.get(x.exit); if (a) { a.lands++; if (won(x)) a.results++; } if (b) b.exits++; }
  const mid = a => { a.sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : 0; };
  const pages = [...pg.values()].map(o => ({page: o.page, title: o.title, views: o.views, visits: o.who.size, secs: o.timed ? Math.round(o.secs / o.timed) : 0, scroll: o.timed ? Math.round(o.scroll / o.timed) : 0, ms: mid(o.ms), timed: o.ms.length, lands: o.lands, exits: o.exits, results: o.results})).sort((a, b) => b.visits - a.visits);
  // the road to an application and to the free course: how many visits reached each step
  const reached = re => { const s = new Set(); for (const e of E) if (e.kind === 'view' && re.test(e.page)) s.add(e.visit); return s; };
  const had = g => new Set(V.filter(x => goalsOf(x).includes(g)).map(x => x.id)), uni = (...s) => new Set(s.flatMap(x => [...x]));
  const applied = had('apply'), wrote = uni(forms.get('apply') || [], applied), opened = uni(reached(/^\/#apply/), wrote), saw = uni(reached(/^\/(p\/\d+|programmes)$/), opened);
  const joined = had('free'), frees = new Set(['/#free', ...all('SELECT id FROM programs WHERE NOT fee>0').map(p => '/p/' + p.id)]), fsaw = uni(new Set(E.filter(e => e.kind === 'view' && frees.has(e.page)).map(e => e.visit)), joined);
  const goals = Object.entries(GOALS).map(([k, name]) => ({name, n: V.filter(x => goalsOf(x).includes(k)).length, strong: STRONG.has(k)})).filter(x => x.n);
  const bots = all('SELECT bot,SUM(n) AS n,COUNT(DISTINCT page) AS pages,MAX(last) AS last FROM an_bots WHERE day>=? GROUP BY bot ORDER BY n DESC', from).map(x => ({...x, kind: KIND[x.bot] || 'tool'}));
  const aiPages = all("SELECT page,SUM(n) AS n FROM an_bots WHERE day>=? AND bot LIKE '%(answering a person)' GROUP BY page ORDER BY n DESC LIMIT 12", from).map(x => ({...x, title: T[x.page] || x.page}));
  const t = totals(V);
  const out = {days, from, first, filter: {chan, country, dev, page, title: page ? T[page] || page : ''}, now: two.filter(x => x.last > now - 5 * 60e3).map(x => ({id: x.id, page: T[x.exit] || x.exit, country: x.country, src: x.src})),
    total: t, before: first && first <= before ? totals(old) : null,
    by_day: [...byDay.values()].map(o => ({day: o.day, visitors: o.visitors.size || od.get(o.day) || 0, visits: o.visits, results: o.results, older: !o.visitors.size && od.has(o.day)})), hours,
    channels: count(V, x => x.chan), sources: count(V, x => x.src, (o, x) => { o.chan = x.chan; }).slice(0, 25), campaigns: count(V, x => x.camp).slice(0, 15), countries: count(V, x => x.country || 'Not known').slice(0, 25), devices: count(V, x => x.dev), systems: count(V, x => x.os), browsers: count(V, x => x.br).slice(0, 8),
    words: count(V, x => x.kw, (o, x) => { o.src = x.src; }).slice(0, 30), pages: pages.slice(0, 60), landings: pages.filter(x => x.lands).sort((a, b) => b.lands - a.lands).slice(0, 25), clicks: [...clicks.values()].sort((a, b) => b.n - a.n).slice(0, 30),
    goals, apply: [['Came to the site', V.length], ['Saw a programme', saw.size], ['Opened the application', opened.size], ['Began to fill it', wrote.size], ['Sent it', applied.size]], free: [['Came to the site', V.length], ['Saw the free course', fsaw.size], ['Joined it', joined.size]],
    missing: [...lost].map(([p, n]) => ({page: p, n})).sort((a, b) => b.n - a.n).slice(0, 20), errors: [...errs].map(([k, n]) => ({text: k.split('\n')[0], page: k.split('\n')[1], n})).sort((a, b) => b.n - a.n).slice(0, 15), bots, ai_pages: aiPages,
    visits: V.slice(0, 60).map(x => ({id: x.id, at: x.start, country: x.country, dev: x.dev, br: x.br, os: x.os, chan: x.chan, src: x.src, kw: x.kw, land: T[x.land] || x.land, views: x.views, secs: x.secs, goals: goalsOf(x).map(g => GOALS[g])}))};
  out.advice = advice(out);
  return out;
}
export function visitSteps(id) {
  const T = titles();
  return all('SELECT at,kind,page,label,secs,scroll FROM an_events WHERE visit=? ORDER BY id LIMIT 300', id).map(e => ({...e, title: T[e.page] || e.page, label: e.kind === 'goal' ? GOALS[e.label] || e.label : e.label}));
}
// plain sentences, only when there are enough visits for them to be true
function advice(o) {
  const a = [], pct = (n, d) => d ? Math.round(n / d * 100) : 0, V = o.total.visits;
  if (V < 30) return a;
  const best = [...o.sources].filter(x => x.visits >= 15 && x.results >= 3).sort((x, y) => y.results / y.visits - x.results / x.visits)[0];
  if (best) a.push(`${best.name} brings the people who act most: ${pct(best.results, best.visits)}% of its visits end in a result. Put more effort there.`);
  const weak = o.landings.filter(x => x.lands >= 20 && !x.results).sort((x, y) => y.lands - x.lands)[0];
  if (weak) a.push(`"${weak.title}" was the first page of ${weak.lands} visits, but none of them led to a result. Give that page a clearer next step.`);
  const [, saw, open, began, sent] = o.apply.map(x => x[1]);
  if (saw >= 30 && pct(open, saw) < 10) a.push(`${saw} visits saw a programme, but only ${open} opened the application. The programme pages need a stronger reason to apply.`);
  if (began >= 10 && pct(sent, began) < 50) a.push(`${began} visits began the application and ${sent} sent it. Something in the form is stopping people.`);
  const slow = o.pages.filter(x => x.timed >= 10 && x.ms > 4000)[0]; if (slow) a.push(`"${slow.title}" takes about ${(slow.ms / 1000).toFixed(1)} seconds to open for half of the people.`);
  const phone = o.devices.find(x => x.name === 'Phone'); if (phone && pct(phone.visits, V) >= 70) a.push(`${pct(phone.visits, V)}% of visits are on a phone. Look at every new page on a phone first.`);
  const gone = o.missing[0]; if (gone && gone.n >= 3) a.push(`${gone.n} people opened an address that does not exist: ${gone.page}. Ask for it to be sent to the right page.`);
  return a;
}
