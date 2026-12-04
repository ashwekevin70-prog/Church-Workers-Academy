// Church Workers Academy. Zero dependencies. Needs Node 22.13+. (The version number lives in package.json.)
process.env.UV_THREADPOOL_SIZE ||= '8';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {db, get, run, seed, ensureFreeCourse, ensurePastorTrack, ensureLevels, ROOT, snapshot} from './lib/db.js';
import {closeEndedRuns} from './lib/domain.js';
import {HttpError, Raw, PROD, SECURE, authUser, ipOf, hashPw, checkPw, checkRoute} from './lib/core.js';
import {startMailWorker} from './lib/mail.js';
import authRoutes from './routes/auth.js';
import studentRoutes from './routes/student.js';
import staffRoutes from './routes/staff.js';
import extraRoutes from './routes/extras.js';
import growthRoutes, {startNudges} from './routes/growth.js';
import examRoutes from './routes/exams.js';
import activityRoutes from './routes/activity.js';
import siteRoutes from './routes/site.js';
import storeRoutes from './routes/store.js';
import directorRoutes from './routes/director.js';
import academicRoutes from './routes/academic.js';
import admissionRoutes from './routes/admissions.js';
import blogRoutes, {publishedPosts, summary, ensureFirstPost} from './routes/blog.js';
import waitlistRoutes from './routes/waitlist.js';
import {ensureStructure} from './lib/academic.js';
import {startBackups} from './lib/backup.js';
import {pruneActivity} from './lib/activity.js';
import {cached} from './routes/auth.js';
import {all} from './lib/db.js';
import {fill, POLICIES} from './lib/content.js';
import {esc, BASE, unsubSig, setting, adminPath, safeEq, require2fa, money, CURRENCY} from './lib/core.js';

if (PROD && !process.env.APP_SECRET) { console.error('Set APP_SECRET before running in production.'); process.exit(1); }
const PORT = process.env.PORT || 3000;
const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');

// ---------- routing ----------
const R = [];
const r = (method, pat, roles, h, opt = {}) => { checkRoute(method, pat, roles, h); R.push({method, re: new RegExp('^/api/' + pat.replace(/:id/g, '(\\d+)').replace(/:s/g, '([^/]+)') + '$'), roles, h, opt}); };
authRoutes(r); studentRoutes(r); staffRoutes(r); extraRoutes(r); growthRoutes(r); examRoutes(r); activityRoutes(r); siteRoutes(r); storeRoutes(r); directorRoutes(r); academicRoutes(r); admissionRoutes(r); blogRoutes(r); waitlistRoutes(r);

const TS = process.env.TURNSTILE_SITEKEY ? ' https://challenges.cloudflare.com' : '';
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': `default-src 'self'; script-src 'self'${TS}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' https:; frame-src 'self' https://player.vimeo.com https://www.youtube-nocookie.com${TS}; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`,
  ...(SECURE ? {'Strict-Transport-Security': 'max-age=31536000; includeSubDomains'} : {})};

const gz = b => new Promise((ok, no) => zlib.gzip(b, (e, o) => (e ? no(e) : ok(o))));
async function send(req, res, out, extra = {}) {
  const base = {...SEC, ...extra};
  if (out instanceof Raw) {
    const h = {...base, ...out.headers, 'Content-Type': out.type || 'application/octet-stream'};
    res.writeHead(out.status, h);
    if (out.stream) { out.stream.on('error', () => res.destroy()); out.stream.pipe(res); } else res.end(out.body ?? '');
    return;
  }
  let body = Buffer.from(JSON.stringify(out ?? {})); const h = {...base, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store'};
  if (body.length > 1024 && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) { body = await gz(body); h['Content-Encoding'] = 'gzip'; }
  res.writeHead(extra.__status || 200, h); res.end(body);
}
// Collect raw bytes and decode once at the end: decoding each chunk on its own breaks a multi-byte letter (ẹ, ọ, ṣ, é) that is split
// between two network packets, which corrupts names and makes the Paystack signature check fail. The limit counts bytes, not letters.
const readBody = req => new Promise((ok, no) => {
  const parts = []; let n = 0;
  req.on('data', x => { n += x.length; if (n > 1e6) { no(new HttpError(413, 'Request too large')); req.destroy(); } else parts.push(x); });
  req.on('end', () => ok(Buffer.concat(parts).toString('utf8'))); req.on('error', no);
});

async function api(req, res, url) {
  for (const rt of R) {
    if (rt.method !== req.method) continue;
    const m = rt.re.exec(url.pathname); if (!m) continue;
    if (req.method !== 'GET' && !rt.opt.noCsrf && req.headers['x-cwa'] !== '1') throw new HttpError(403, 'Bad request origin');
    const u = authUser(req);
    if (rt.roles) { if (!u) throw new HttpError(401, 'Please log in'); if (Array.isArray(rt.roles) && !rt.roles.includes(u.role)) throw new HttpError(403, 'Not allowed');
      if (Array.isArray(rt.roles) && u.role !== 'student' && !u.totp_on && require2fa()) throw new HttpError(403, 'Please set up 2-step login on your Profile page before using staff tools.'); }
    const c = {u, req, res, ip: ipOf(req), p: m.slice(1), q: Object.fromEntries(url.searchParams), b: {}, headers: {}, rawBody: ''};
    if (!rt.opt.raw && (req.method === 'POST' || req.method === 'PUT')) {
      c.rawBody = await readBody(req);
      try { c.b = c.rawBody ? JSON.parse(c.rawBody) : {}; } catch { throw new HttpError(400, 'Bad JSON'); }
      if (!c.b || typeof c.b !== 'object' || Array.isArray(c.b)) throw new HttpError(400, 'Bad JSON'); // null, a list or a bare value would crash every handler
    }
    const out = await rt.h(c);
    return send(req, res, out, c.headers);
  }
  throw new HttpError(404, 'No such endpoint');
}

// ---------- static files (held in memory, gzip ready) ----------
const MIME = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp'};
const STATIC = new Map();
const walkPub = (d = '') => fs.readdirSync(path.join(PUB, d), {withFileTypes: true}).flatMap(e => e.isDirectory() ? walkPub(path.join(d, e.name)) : [path.join(d, e.name).split(path.sep).join('/')]);
for (const f of walkPub()) {
  const buf = fs.readFileSync(path.join(PUB, f)), ext = path.extname(f), text = /html|css|javascript|json|svg|manifest/.test(MIME[ext] || '');
  STATIC.set('/' + f, {buf, gz: text ? zlib.gzipSync(buf) : null, type: MIME[ext] || 'application/octet-stream', etag: '"' + crypto.createHash('md5').update(buf).digest('hex') + '"'});
}
// The page asks for /app.js?v=<content hash>, so a browser (and Cloudflare) can keep the file for a year and still
// fetch the new one the moment it changes. Our server is in the USA and most visits come from far away, so every
// round trip saved matters. Fonts and pictures are kept for 30 days; the page itself is always checked.
const hashOf = p => STATIC.get(p).etag.slice(1, 11);
const stamp = (p, from, to) => { const f = STATIC.get(p); if (!f) return; const t = f.buf.toString('utf8'); let out = t; for (const x of from) out = out.split(to(x, false)).join(to(x, true)); if (out !== t) { const buf = Buffer.from(out); STATIC.set(p, {...f, buf, gz: zlib.gzipSync(buf), etag: '"' + crypto.createHash('md5').update(buf).digest('hex') + '"'}); } };
stamp('/app.js', ['/staff.js'], (x, v) => `'${x}${v ? '?v=' + hashOf(x) : ''}'`);
stamp('/index.html', ['/style.css', '/app.js', '/more.js', '/admit.js'], (x, v) => `="${x}${v ? '?v=' + hashOf(x) : ''}"`);
const assetUrl = p => STATIC.has(p) ? p + '?v=' + hashOf(p) : p;
const LONG = /^\/(fonts|img)\/|\.(png|ico|webp|woff2)$/;
function serveStatic(req, res, pathname) {
  let f = STATIC.get(pathname);
  if (!f) { if (path.extname(pathname)) return false; f = STATIC.get('/index.html'); pathname = '/index.html'; }
  const versioned = /[?&]v=/.test(req.url) && pathname !== '/index.html' && pathname !== '/sw.js';
  const h = {...SEC, 'Content-Type': f.type, ETag: f.etag, 'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : LONG.test(pathname) ? 'public, max-age=2592000' : 'no-cache'};
  if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, h); res.end(); return true; }
  const useGz = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (useGz) h['Content-Encoding'] = 'gzip';
  if (pathname === '/sw.js') h['Service-Worker-Allowed'] = '/';
  res.writeHead(200, h); res.end(useGz ? f.gz : f.buf); return true;
}

// ---------- search-friendly pages (server-rendered) and one-click unsubscribe ----------
// light formatting: ## and ### headings, **bold**, [links](https://...), > quotes, - and 1. lists, and pictures uploaded to the blog
const inlMd = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/|#)[^\s)]*)\)/g, (m, t, u) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`);
const mdHtmlLine = l => { const m = /^!\[([^\]]*)\]\((\/api\/blog\/img\/img-[a-z0-9]+\.(?:png|jpg))\)$/.exec(l); return m ? `<figure><img src="${m[2]}" alt="${esc(m[1])}" loading="lazy">${m[1] ? `<figcaption>${esc(m[1])}</figcaption>` : ''}</figure>` : l.startsWith('### ') ? `<h3>${inlMd(l.slice(4))}</h3>` : l.startsWith('## ') ? `<h2>${inlMd(l.slice(3))}</h2>` : l.startsWith('> ') ? `<blockquote>${inlMd(l.slice(2))}</blockquote>` : `<p>${inlMd(l)}</p>`; };
const mdHtml = s => String(s || '').split(/\n{2,}/).map(b => { let o = '', ls = ''; for (const l of b.split('\n')) { const k = /^- /.test(l) ? 'ul' : /^\d+\. /.test(l) ? 'ol' : ''; if (k !== ls) { if (ls) o += `</${ls}>`; if (k) o += `<${k}>`; ls = k; } o += k ? `<li>${inlMd(l.replace(/^(- |\d+\. )/, ''))}</li>` : mdHtmlLine(l); } return o + (ls ? `</${ls}>` : ''); }).join('');
function shell({title, desc, body, p, ld, noindex, image, type}) {
  const url = BASE + p;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}">${noindex ? '<meta name="robots" content="noindex,nofollow">' : ''}<link rel="canonical" href="${esc(url)}"><meta property="og:type" content="${type || 'website'}"><meta property="og:site_name" content="Church Workers Academy"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${image ? esc(BASE + image) : BASE + '/icon-512.png'}"><meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}"><meta name="theme-color" content="#14284b"><link rel="icon" href="/icon-192.png"><link rel="stylesheet" href="${assetUrl('/style.css')}">${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}</head><body><header><div class="bar"><a class="logo" href="/">Church Workers <span>Academy</span></a><div><a class="btn alt sm" href="/#login">Log in</a> <a class="btn sm" href="/#apply">Apply</a></div></div></header><main>${body}</main><footer><a href="/">Home</a> <a href="/programmes">Programmes</a> <a href="/info/about">About</a> <a href="/blog">Blog</a> <a href="/info/faq">FAQ</a> <a href="/info/calendar">Calendar</a> <a href="/info/scholarship">Scholarships</a> <a href="/info/refunds">Refunds</a> <a href="/info/policies">Policies</a> <a href="/info/privacy">Privacy</a> <a href="/info/terms">Terms</a> <a href="/info/academic-structure">Academic structure</a><p class="small muted" style="flex-basis:100%">Church Workers Academy is the flagship online campus of The School of the Local Church, an educational and training institution.</p></footer></body></html>`;
}
const progs = () => cached('ssr-programs', 30000, () => all('SELECT p.id,p.level,p.title,p.duration,p.fee,p.about,p.pass_mark,p.admission,q.title AS prereq FROM programs p LEFT JOIN programs q ON q.id=p.prereq_id WHERE p.active=1 ORDER BY p.pos,p.id'));
const INFO = ['about', 'admissions', 'faq', 'faith', 'accreditation', 'calendar', 'scholarship', 'pathway', 'payments', 'academic-structure', ...POLICIES.map(x => x[0])];
function ssr(req, res, pn) {
  let m, out;
  if (pn === '/programmes') {
    out = shell({title: 'Programmes | Church Workers Academy', desc: 'Online certificates and diplomas for church workers and leaders. Apply, pay and start studying the same day.', p: pn,
      body: '<h1>Programmes</h1>' + ['certificate', 'diploma', 'advanced diploma', 'executive diploma'].map(l => { const ps = progs().filter(x => x.level === l); return ps.length ? `<h2>${l[0].toUpperCase() + l.slice(1)}s</h2><div class="grid">${ps.map(x => `<div class="card"><h3><a href="/p/${x.id}">${esc(x.title)}</a></h3><p class="muted">${esc(x.duration)}</p><p><b>${money(x.fee)}</b></p><p><a class="btn sm" href="/p/${x.id}">Details</a> <a class="btn alt sm" href="/#apply/${x.id}">Apply</a></p></div>`).join('')}</div>` : ''; }).join('')});
  } else if ((m = /^\/p\/(\d+)$/.exec(pn))) {
    const x = progs().find(p => p.id === Number(m[1]));
    if (!x) { res.writeHead(404, {...SEC, 'Content-Type': 'text/html; charset=utf-8'}); res.end(shell({title: 'Not found', desc: 'Not found', p: pn, body: '<h1>Programme not found</h1><p><a href="/programmes">See all programmes</a></p>'})); return true; }
    const mods = all('SELECT pos,title FROM modules WHERE program_id=? ORDER BY pos', x.id), desc = (x.about || `${x.title}: an online ${x.level} programme for church workers and leaders.`).slice(0, 200);
    out = shell({title: `${x.title} | Church Workers Academy`, desc, p: pn,
      ld: {'@context': 'https://schema.org', '@type': 'Course', name: x.title, description: desc, provider: {'@type': 'Organization', name: 'Church Workers Academy', sameAs: BASE}, offers: {'@type': 'Offer', price: x.fee, priceCurrency: CURRENCY, category: 'Paid'}},
      body: `<p><a href="/programmes">&larr; All programmes</a></p><h1>${esc(x.title)}</h1><p><span class="tag">${esc(x.level)}</span> <span class="tag">${esc(x.duration)}</span> <span class="tag green">${money(x.fee)}</span></p>${x.about ? mdHtml(x.about) : ''}${x.prereq ? `<p class="muted">Requires: ${esc(x.prereq)}</p>` : ''}<h2>Modules</h2><ol>${mods.map(y => `<li>${esc(y.title)}</li>`).join('')}</ol><p class="muted small">Pass mark ${x.pass_mark}%. Pay online and start the same day.</p><p><a class="btn" href="/#apply/${x.id}">Apply for this programme</a></p>`});
  } else if (pn === '/blog') {
    const l = cached('ssr-blog', 30000, () => publishedPosts(200));
    out = shell({title: 'Blog | Church Workers Academy', desc: 'Teaching, news and encouragement for church workers and leaders from Church Workers Academy.', p: pn,
      body: `<h1>Blog</h1><p class="muted">Teaching, news and encouragement for those who serve.</p>${l.length ? l.map(x => `<div class="card"><h2 style="margin-top:0"><a href="/blog/${esc(x.slug)}">${esc(x.title)}</a></h2><p class="small muted">${esc(String(x.published_at || x.created).slice(0, 10))}${x.author ? ' &middot; ' + esc(x.author) : ''}</p><p>${esc(summary(x))}</p></div>`).join('') : '<p>No posts yet.</p>'}`});
  } else if ((m = /^\/blog\/([a-z0-9-]{1,90})$/.exec(pn))) {
    const x = get("SELECT * FROM posts WHERE slug=? AND status='published'", m[1]);
    if (!x) { res.writeHead(404, {...SEC, 'Content-Type': 'text/html; charset=utf-8'}); res.end(shell({title: 'Not found', desc: 'Not found', p: pn, body: '<h1>Post not found</h1><p><a href="/blog">See all posts</a></p>'})); return true; }
    const desc = summary(x).slice(0, 200), cover = x.cover ? `/api/blog/cover/${x.id}` : '', when = String(x.published_at || x.created).slice(0, 10);
    out = shell({title: `${x.title} | Church Workers Academy`, desc, p: pn, type: 'article', image: cover,
      ld: {'@context': 'https://schema.org', '@type': 'BlogPosting', headline: x.title, description: desc, datePublished: when, author: {'@type': 'Person', name: x.author || 'Church Workers Academy'}, publisher: {'@type': 'Organization', name: 'Church Workers Academy'}, ...(cover ? {image: BASE + cover} : {})},
      body: `<p><a href="/blog">&larr; All posts</a></p><h1>${esc(x.title)}</h1><p class="small muted">${esc(when)}${x.author ? ' &middot; ' + esc(x.author) : ''}</p>${cover ? `<img src="${cover}" alt="" style="width:100%;max-height:420px;object-fit:cover;border-radius:6px">` : ''}${mdHtml(x.body)}<p><a class="btn" href="/#post/${esc(x.slug)}">Read on the Academy site</a> <a class="btn alt" href="/#programmes">See programmes</a></p>`});
  } else if (pn === '/info/policies') {
    out = shell({title: 'Policies | Church Workers Academy', desc: 'The twelve institutional policies of Church Workers Academy.', p: pn,
      body: `<h1>Policies</h1><p class="muted">The rules of the Academy, in one place.</p><div class="grid">${POLICIES.map(x => `<div class="card"><h3><a href="/info/${x[0]}">${esc(x[1])}</a></h3><p class="muted small">${esc(x[2])}</p></div>`).join('')}</div>`});
  } else if ((m = /^\/verify\/([A-Za-z0-9-]{4,40})$/.exec(pn))) {
    // the page a certificate's QR code opens: readable on any phone, never indexed by search engines
    const x = get("SELECT c.serial,c.issued,c.status,u.name,p.title,p.level FROM certificates c JOIN users u ON u.id=c.user_id JOIN programs p ON p.id=c.program_id WHERE c.serial=?", m[1].toUpperCase());
    const ok = x && x.status === 'valid', known = x && x.status !== 'denied';
    out = shell({title: 'Certificate check | Church Workers Academy', desc: 'Certificate verification', p: pn, noindex: true,
      body: known ? `<h1>Certificate check</h1><div class="card"><p class="${ok ? 'ok' : 'err'}" style="font-size:20px">${ok ? 'Valid certificate' : 'This certificate has been revoked'}</p><table><tr><th>Holder</th><td>${esc(x.name)}</td></tr><tr><th>Qualification</th><td>${esc(x.title)}</td></tr><tr><th>Date of issue</th><td>${esc(x.issued)}</td></tr><tr><th>Serial number</th><td>${esc(x.serial)}</td></tr><tr><th>Status</th><td><b>${ok ? 'Valid' : 'Revoked'}</b></td></tr></table></div><p class="muted small">Issued by Church Workers Academy, the online campus of The School of the Local Church. Qualifications are institutional. See <a href="/info/accreditation">what that means</a>.</p>` : `<h1>Certificate check</h1><div class="card"><p class="err" style="font-size:20px">No certificate with that serial number</p><p>Check the number and try again at <a href="/#verify">the verification page</a>.</p></div>`});
    if (!known) { res.writeHead(404, {...SEC, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex'}); res.end(out); return true; }
    res.writeHead(200, {...SEC, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex'}); res.end(out); return true;
  } else if ((m = /^\/info\/([a-z-]+)$/.exec(pn)) && INFO.includes(m[1])) {
    const pg = cached('ssr-page-' + m[1], 30000, () => all('SELECT title,body FROM pages WHERE slug=?', m[1])[0]); if (!pg) return false;
    out = shell({title: `${pg.title} | Church Workers Academy`, desc: String(fill(pg.body)).replace(/[#*\n]+/g, ' ').trim().slice(0, 190), p: pn, body: `<h1>${esc(pg.title)}</h1>${mdHtml(fill(pg.body))}<p><a class="btn" href="/#apply">Apply now</a></p>`});
  } else if (pn === '/sitemap.xml') {
    const urls = ['/', '/programmes', '/blog', '/info/policies', ...progs().map(x => '/p/' + x.id), ...INFO.map(x => '/info/' + x), ...publishedPosts(1000).map(x => '/blog/' + x.slug)];
    res.writeHead(200, {...SEC, 'Content-Type': 'application/xml', 'Cache-Control': 'public, max-age=3600'});
    res.end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(u => `<url><loc>${esc(BASE + u)}</loc></url>`).join('')}</urlset>`); return true;
  } else if (pn === '/robots.txt') {
    res.writeHead(200, {...SEC, 'Content-Type': 'text/plain', 'Cache-Control': 'public, max-age=3600'});
    res.end(`User-agent: *\nAllow: /\nDisallow: /api/\nSitemap: ${BASE}/sitemap.xml\n`); return true;
  } else return false;
  res.writeHead(200, {...SEC, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300'}); res.end(out); return true;
}
// The administrator sign-in page exists only at a secret address. Anything else gets the normal site.
function adminPage(req, res, url) {
  const seg = url.pathname.split('/')[1] || '', ap = adminPath();
  if (!seg || !safeEq(seg, ap)) return false;
  const rest = url.pathname.slice(ap.length + 1), h = {...SEC, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'no-referrer'};
  if (rest === '' || rest === '/') {
    res.writeHead(200, {...h, 'Content-Type': 'text/html; charset=utf-8'});
    res.end(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow,noarchive"><title>Sign in</title><link rel="stylesheet" href="${assetUrl('/style.css')}"></head><body><main style="max-width:420px"><h1>Administrator sign in</h1><form class="card" id="f"><label for="e">Email <span class="req" aria-hidden="true">*</span></label><input id="e" type="email" required autocomplete="username"><label for="p">Password <span class="req" aria-hidden="true">*</span></label><div class="pw"><input id="p" type="password" required autocomplete="current-password"><button type="button" class="pwt" id="t" aria-controls="p" aria-pressed="false">Show</button></div><div id="c" hidden><label for="k">6-digit code</label><input id="k" inputmode="numeric" autocomplete="one-time-code"></div><p id="m" role="alert"></p><p><button class="btn">Sign in</button></p><p class="small"><a href="/#forgot">Forgot your password?</a></p></form></main><script src="/${ap}/login.js"></script></body></html>`);
    return true;
  }
  if (rest === '/login.js') {
    res.writeHead(200, {...h, 'Content-Type': 'text/javascript'});
    res.end(`const f=document.getElementById('f'),m=document.getElementById('m'),E=document.getElementById('e'),P=document.getElementById('p'),K=document.getElementById('k'),T=document.getElementById('t');
T.addEventListener('click',()=>{const s=P.type==='password';P.type=s?'text':'password';T.textContent=s?'Hide':'Show';T.setAttribute('aria-pressed',String(s));P.focus()});
f.addEventListener('submit',async e=>{e.preventDefault();m.textContent='';const b=f.querySelector('button');b.disabled=true;
try{const r=await fetch('/api/a/${ap}/login',{method:'POST',headers:{'content-type':'application/json','x-cwa':'1'},body:JSON.stringify({email:E.value,password:P.value,code:K.value})});
const j=await r.json().catch(()=>({}));if(!r.ok)throw new Error(r.status===404?'Please try again later.':j.error||'Sign in failed');
if(j.need_code){document.getElementById('c').hidden=false;K.focus();m.className='muted';m.textContent='Enter the code from your authenticator app.';return}
location.href='/#staff'}catch(x){m.className='err';m.textContent=x.message}finally{b.disabled=false}});`);
    return true;
  }
  return false;
}
function unsubscribe(req, res, url) {
  const id = Number(url.searchParams.get('u')), t = url.searchParams.get('t') || '', okSig = id > 0 && t.length === unsubSig(id).length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(unsubSig(id)));
  const page = (h) => { res.writeHead(200, {...SEC, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}); res.end(shell({title: 'Email settings', desc: 'Email settings', p: '/unsubscribe', body: h})); };
  if (!okSig) { res.writeHead(400, SEC); return res.end('This link is not valid.'); }
  if (req.method === 'POST') { run('UPDATE users SET email_optin=0 WHERE id=?', id); return page('<h1>You are unsubscribed</h1><p>You will no longer get announcement emails. You will still get important account emails such as receipts and password resets. You can turn announcements back on from your profile.</p><p><a class="btn" href="/">Back to the academy</a></p>'); }
  page(`<h1>Unsubscribe from announcements?</h1><form method="post" action="/unsubscribe?u=${id}&t=${esc(t)}"><p><button class="btn">Yes, unsubscribe me</button></p></form>`);
}

const server = http.createServer(async (req, res) => {
  const t0 = Date.now();
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname === '/healthz') { get('SELECT 1 AS ok'); res.writeHead(200, {'Content-Type': 'text/plain'}); return res.end('ok'); }
    if (url.pathname === '/unsubscribe' && (req.method === 'GET' || req.method === 'POST')) unsubscribe(req, res, url);
    else if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else if (req.method === 'GET' && adminPage(req, res, url)) { /* served */ }
    else if (req.method === 'GET' && ssr(req, res, url.pathname)) { /* served */ }
    else if (!serveStatic(req, res, url.pathname)) { res.writeHead(404, SEC); res.end('Not found'); }
  } catch (e) {
    const code = e instanceof HttpError ? e.code : 500;
    if (code === 500) console.error(new Date().toISOString(), req.method, req.url, e);
    if (!res.headersSent) { res.writeHead(code, {...SEC, 'Content-Type': 'application/json', 'Cache-Control': 'no-store'}); res.end(JSON.stringify({error: code === 500 ? 'Something went wrong on our side. Please try again.' : e.message})); }
    else res.destroy();
  }
  if (Date.now() - t0 > 1500) console.warn('slow', req.method, req.url, Date.now() - t0, 'ms');
});
server.keepAliveTimeout = 65000; server.headersTimeout = 70000; server.requestTimeout = 120000;

// ---------- backups: a consistent copy of the database every 6 hours, last 28 kept ----------
async function backup() {
  try {
    const d = new Date(), name = `academy-${d.toISOString().slice(0, 13).replace(/[-T]/g, '')}.db`, f = path.join(ROOT, 'backups', name);
    if (!fs.existsSync(f)) { await snapshot(f + '.part'); fs.renameSync(f + '.part', f); } // a half-made copy is never left looking like a backup
    const all = fs.readdirSync(path.join(ROOT, 'backups')).filter(x => x.endsWith('.db')).sort();
    for (const old of all.slice(0, -28)) fs.unlinkSync(path.join(ROOT, 'backups', old));
  } catch (e) { try { fs.unlinkSync(path.join(ROOT, 'backups', `academy-${new Date().toISOString().slice(0, 13).replace(/[-T]/g, '')}.db.part`)); } catch {} console.error('backup failed', e.message); }
}
// ---------- start ----------
export async function start(port = PORT) {
  await seed(hashPw, PROD);
  // An admin made with the built-in first-run password (for example from a copied test database) is an open door: refuse to go live with it.
  const admins = all("SELECT email,pass FROM users WHERE role='admin' AND active=1");
  for (const a of admins) if (await checkPw('ChangeMe123!', a.pass)) {
    const msg = `The admin account ${a.email} still has the default password. Sign in and change it` + (PROD ? ' on a private copy before going live.' : '.');
    if (PROD) { console.error(msg); process.exit(1); } else console.warn('WARNING: ' + msg);
  }
  // Prices are US dollars. A database that still holds naira fees (for example 15000) would charge students 1,000 times too much.
  const big = all('SELECT title,fee FROM programs WHERE active=1 AND fee >= 1000');
  if (big.length) console.warn(`WARNING: ${big.length} programme fee(s) look like naira, not US dollars (for example "${big[0].title}": ${big[0].fee}). Fees are charged in US dollars. Fix them in Admin > Programmes before taking payments.`);
  const wanted = (process.env.ADMIN_EMAIL || '').toLowerCase();
  if (wanted && !admins.some(a => a.email === wanted)) console.warn(`WARNING: ADMIN_EMAIL is ${wanted}, but this database already has a different admin (${admins.map(a => a.email).join(', ') || 'none active'}). ADMIN_EMAIL and ADMIN_PASSWORD are only used the first time, on an empty database. Check that DATA_DIR points at the right data.`);
  ensureFreeCourse(); ensurePastorTrack(); ensureLevels(); ensureStructure(); ensureFirstPost();
  startMailWorker(); startBackups();
  closeEndedRuns(); setInterval(() => { try { closeEndedRuns(); } catch (e) { console.error('closeEndedRuns', e.message); } }, 3600e3).unref();
  backup(); setInterval(() => { backup(); }, 6 * 3600e3).unref(); startNudges(); pruneActivity(); setInterval(pruneActivity, 24 * 3600e3).unref();
  setInterval(() => { try { run('DELETE FROM tokens WHERE expires<?', Date.now() - 864e5); } catch {} }, 3600e3).unref();
  // HOST=127.0.0.1 keeps the app reachable only through Caddy or nginx on the same server (the deploy files set it)
  await new Promise(ok => (process.env.HOST ? server.listen(port, process.env.HOST, ok) : server.listen(port, ok)));
  console.log('Church Workers Academy on port ' + server.address().port);
  console.log('Admin sign-in address (keep it secret): ' + BASE + '/' + adminPath());
  return server;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Node stops the whole process on an unhandled promise error. A background job (mail, backups, reminders) must never take the school offline.
  process.on('unhandledRejection', e => console.error(new Date().toISOString(), 'unhandled error in a background job', e));
  start().catch(e => { console.error('The server could not start:', e); process.exit(1); });
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => { try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch {} process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); });
}
