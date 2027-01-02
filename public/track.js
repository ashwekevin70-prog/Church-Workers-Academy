// Tells our own server how the public pages are used: the page, the time really spent on it, how far down it was read, what was
// pressed and what was finished. No cookies, nothing is stored on the phone, and what people type is never read or sent.
// It stops for anyone who is signed in. See lib/analytics.js and the Privacy page.
(() => {
'use strict';
const w = window, d = document, nav = navigator, me = d.currentScript, t = {page: null, off: false};
const dev = {w: Math.round(screen.width || 0), l: nav.language || '', ...(nav.webdriver ? {wd: 1} : {})};
let cur = null, first = true, active = Date.now();
// as a page closes the browser may drop an ordinary message, so the last one goes as a beacon
let leaving = false;
const send = b => { if (t.off) return; const j = JSON.stringify({...dev, ...b}); try { if (leaving && nav.sendBeacon) return void nav.sendBeacon('/api/see', new Blob([j], {type: 'application/json'})); fetch('/api/see', {method: 'POST', headers: {'content-type': 'application/json', 'x-cwa': '1'}, body: j, keepalive: true}).catch(() => {}); } catch {} };
const entry = () => (performance.getEntriesByType && performance.getEntriesByType('navigation')[0]) || null;
// where this person came from: asked once, on the first page
const from = () => {
  const q = new URLSearchParams(location.search), b = {first: 1}; let r = '';
  try { if (d.referrer && new URL(d.referrer).host !== location.host) r = d.referrer.slice(0, 300); } catch {}
  for (const [k, n] of [['us', 'utm_source'], ['um', 'utm_medium'], ['uc', 'utm_campaign'], ['ut', 'utm_term'], ['gc', 'gclid'], ['fc', 'fbclid']]) { const v = q.get(n); if (v) b[k] = k.length === 2 && /c$/.test(k) && k !== 'uc' ? 1 : v.slice(0, 100); }
  if (r) b.r = r;
  try { b.tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch {}
  // Google sometimes opens a page at the very words that answered the question: keep those words
  const e = entry(), m = e && /:~:text=([^&]+)/.exec(e.name || ''); if (m) try { b.sn = decodeURIComponent(m[1]).replace(/^[^,]*-,|,-[^,]*$/g, '').slice(0, 120); } catch {}
  return b;
};
const depth = () => { const h = d.documentElement.scrollHeight; return h ? Math.min(100, Math.round((w.scrollY + w.innerHeight) / h * 100)) : 0; };
const flush = () => { if (!cur) return; const s = Math.round(cur.s); if (s === cur.sent && cur.d === cur.sentD && !(cur.ms && !cur.sentM)) return; cur.sent = s; cur.sentD = cur.d; const b = {k: 'time', n: cur.n, p: cur.p, s, d: cur.d}; if (cur.ms && !cur.sentM) { b.ms = cur.ms; cur.sentM = 1; } send(b); };
// a page was opened. The app calls this each time it shows another page.
t.page = p => {
  flush();
  cur = {p, n: Date.now().toString(36) + Math.random().toString(36).slice(2, 8), s: 0, d: 0, sent: 0, sentD: 0, ms: 0};
  const b = {k: 'view', p, n: cur.n, ...(first ? from() : {})}; if (me && me.dataset.nf) b.nf = 1;
  if (first) { const c = cur, done = () => setTimeout(() => { const e = entry(); if (e && e.loadEventEnd > 0) c.ms = Math.round(e.loadEventEnd); }, 0); if (d.readyState === 'complete') done(); else w.addEventListener('load', done); }
  first = false; active = Date.now(); send(b); setTimeout(() => { if (cur) cur.d = Math.max(cur.d, depth()); }, 800);
};
t.goal = g => { if (cur) send({k: 'goal', p: cur.p, n: cur.n, t: g}); };
t.stop = () => { flush(); t.off = true; cur = null; };
for (const e of ['scroll', 'pointerdown', 'pointermove', 'keydown', 'touchstart']) w.addEventListener(e, () => { active = Date.now(); if (e === 'scroll' && cur) cur.d = Math.max(cur.d, depth()); }, {passive: true});
let n = 0, last = Date.now();
setInterval(() => { const now = Date.now(), step = Math.min(2, (now - last) / 1000); last = now; if (cur && !d.hidden && now - active < 60e3) cur.s += step; if (++n % 15 === 0 || (cur && cur.s >= 3 && !cur.sent)) flush(); }, 1000);
d.addEventListener('visibilitychange', () => { leaving = d.hidden; if (d.hidden) flush(); else active = Date.now(); });
w.addEventListener('pagehide', () => { leaving = true; flush(); });
w.addEventListener('pageshow', e => { leaving = false; if (e.persisted && cur) t.page(cur.p); });
d.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a,button,summary'); if (!a || !cur) return;
  let s = (a.getAttribute('aria-label') || a.innerText || a.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60); const h = a.getAttribute('href') || '';
  if (/^https:\/\/wa\.me\/\d/.test(h)) { t.goal('wa'); return send({k: 'click', p: cur.p, n: cur.n, t: 'WhatsApp'}); }
  if (/^mailto:/.test(h)) s = a.closest('.sharebox') ? 'Share by email' : 'Email address'; else if (/^tel:/.test(h)) s = 'Phone number';
  else if (/^https?:/.test(h)) { try { const u = new URL(h); if (u.host !== location.host) s = (a.closest('.sharebox') ? 'Share: ' : 'Left for ' + u.hostname.replace(/^www\./, '') + ': ') + s; } catch {} }
  if (s) send({k: 'click', p: cur.p, n: cur.n, t: s});
}, true);
// a form was begun: only the name of the form goes, never what is typed
const begun = new Set(), NAMES = {admit: 'apply', joinapply: 'apply', apply: 'apply', waitjoin: 'wait', subscribe: 'sub'};
d.addEventListener('input', e => { const f = e.target.closest && e.target.closest('form'); if (!f || !cur) return; const k = f.dataset.form || ('subscribe' in f.dataset ? 'subscribe' : ''); if (!k || begun.has(k)) return; begun.add(k); send({k: 'form', p: cur.p, n: cur.n, t: NAMES[k] || k}); });
let errs = 0;
w.addEventListener('error', e => { if (cur && e.message && e.filename && e.filename.startsWith(location.origin) && errs++ < 3) send({k: 'error', p: cur.p, n: cur.n, t: e.message.slice(0, 60) + ' (' + e.filename.split('/').pop().split('?')[0] + ':' + e.lineno + ')'}); });
// a finished step, seen by the app after the server said yes
const DONE = {'admissions/apply': 'apply', 'free/start': 'free', register: 'account', 'group/start': 'church', waitlist: 'wait', contact: 'contact', 'request-info': 'info', subscribe: 'sub', assist: 'ask', 'assist/send': 'contact', give: 'give', 'sponsor/start': 'give', 'pay/start': 'pay'};
t.done = (path, r) => { const g = path === 'admissions/apply' && r && r.free ? 'free' : DONE[path] || (/^join\//.test(path) ? 'apply' : /^offer\/[^/]+\/pay$/.test(path) ? 'pay' : ''); if (g) t.goal(g); };
w.CWASEE = t;
// pages made by the server count themselves; the app counts its own
if (me && me.dataset.page) { const go = () => t.page(location.pathname); if (d.prerendering) d.addEventListener('prerenderingchange', go, {once: true}); else go(); }
})();
