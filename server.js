// Church Workers Academy. Zero dependencies. Needs Node 22.13+. (The version number lives in package.json.)
process.env.UV_THREADPOOL_SIZE ||= '8';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {db, get, run, seed, ensureFreeCourse, freeChecksOn, freeCheckpointsOn, freeV2, freeAddCourses, cmoAddCourses, dipAddCourses, updates2027, privacyAnalytics, advAddCourses, chlAddCourses, smlAddCourses, adoAddCourses, exlAddCourses, textFixes, loadWritten, rules2026, ensurePastorTrack, ensureLevels, tidyProgrammes, ensureCourseNotes, ROOT, snapshot} from './lib/db.js';
import {closeEndedRuns} from './lib/domain.js';
import {HttpError, Raw, PROD, SECURE, authUser, ipOf, hashPw, checkPw, checkRoute, hit} from './lib/core.js';
import {startMailWorker} from './lib/mail.js';
import authRoutes from './routes/auth.js';
import studentRoutes from './routes/student.js';
import staffRoutes from './routes/staff.js';
import extraRoutes from './routes/extras.js';
import growthRoutes, {startNudges, facultyList, testimonyList} from './routes/growth.js';
import examRoutes from './routes/exams.js';
import activityRoutes from './routes/activity.js';
import siteRoutes, {contactInfo, homeContent} from './routes/site.js';
import directorRoutes from './routes/director.js';
import academicRoutes from './routes/academic.js';
import admissionRoutes from './routes/admissions.js';
import blogRoutes, {publishedPosts, summary, ensureFirstPost, slugify, authorOf, authorList, mailNewPosts, subscriberByToken} from './routes/blog.js';
import waitlistRoutes from './routes/waitlist.js';
import leadRoutes from './routes/leads.js';
import {tidySearches, openLink, forgetOld} from './lib/leads.js';
import visitRoutes, {isPerson, pruneVisits} from './routes/visits.js';
import analyticsRoutes from './routes/analytics.js';
import {recordRobot, pruneAnalytics} from './lib/analytics.js';
import {dailySearch} from './lib/searchdata.js';
import standingRoutes, {publicVideos} from './routes/standing.js';
import practicumRoutes, {practicumSetup, sweepPracticumVideos} from './routes/practicum.js';
import checkRoutes from './routes/checks.js';
import groupRoutes from './routes/groups.js';
import assistantRoutes from './routes/assistant.js';
import seoRoutes, {org, website, verifyMeta, indexNowKey, announce, DESCRIPTION} from './routes/seo.js';
import {ensureStructure} from './lib/academic.js';
import {startBackups} from './lib/backup.js';
import {pruneActivity} from './lib/activity.js';
import {cached} from './routes/auth.js';
import {all} from './lib/db.js';
import {fill, POLICIES} from './lib/content.js';
import {FOUNDER, FOUNDER_BY} from './lib/words.js';
import {esc, programFacts, BASE, unsubSig, setting, setSetting, adminPath, safeEq, require2fa, money, CURRENCY} from './lib/core.js';

if (PROD && !process.env.APP_SECRET) { console.error('Set APP_SECRET before running in production.'); process.exit(1); }
const PORT = process.env.PORT || 3000;
const PUB = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');

// ---------- routing ----------
const R = [];
const r = (method, pat, roles, h, opt = {}) => { checkRoute(method, pat, roles, h); R.push({method, re: new RegExp('^/api/' + pat.replace(/:id/g, '(\\d+)').replace(/:s/g, '([^/]+)') + '$'), roles, h, opt}); };
authRoutes(r); studentRoutes(r); staffRoutes(r); extraRoutes(r); growthRoutes(r); examRoutes(r); activityRoutes(r); siteRoutes(r); directorRoutes(r); academicRoutes(r); admissionRoutes(r); blogRoutes(r); waitlistRoutes(r); seoRoutes(r); standingRoutes(r); practicumRoutes(r); checkRoutes(r); groupRoutes(r); assistantRoutes(r); visitRoutes(r); analyticsRoutes(r, () => sitePaths()); leadRoutes(r);

const TS = process.env.TURNSTILE_SITEKEY ? ' https://challenges.cloudflare.com' : '';
const SEC = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=()', // the camera and microphone are used only to record a video review
  'Content-Security-Policy': `default-src 'self'; script-src 'self'${TS}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob: https:; frame-src 'self' https://player.vimeo.com https://www.youtube-nocookie.com${TS}; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`,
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

// A flood guard for the whole API: one address may make up to API_PER_MIN requests a minute (3,000 by default).
// It is set far above what a church hall full of students on one Wi-Fi uses, so it only stops scripts hammering the site.
// The sign-in, sign-up and form routes have their own much tighter limits.
const API_PER_MIN = Math.max(100, Number(process.env.API_PER_MIN) || 3000);
async function api(req, res, url) {
  // behind Cloudflare every visitor would share Cloudflare's few addresses, so its visitor header is used here when present
  const fk = process.env.TRUST_PROXY !== 'cloudflare' && req.headers['cf-connecting-ip'] ? 'cf:' + String(req.headers['cf-connecting-ip']).slice(0, 60) : ipOf(req);
  if (url.pathname !== '/api/paystack/webhook' && !hit('api:' + fk, API_PER_MIN, 60e3)) throw new HttpError(429, 'Too many requests. Please wait a minute and try again.');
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
const MIME = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.pdf': 'application/pdf'};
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
stamp('/index.html', ['/style.css', '/home.css', '/track.js', '/app.js', '/more.js', '/home.js', '/admit.js', '/airy.js', '/checks.js', '/assist.js'], (x, v) => `="${x}${v ? '?v=' + hashOf(x) : ''}"`);
const assetUrl = p => STATIC.has(p) ? p + '?v=' + hashOf(p) : p;
const LONG = /^\/(fonts|img)\/|\.(png|ico|webp|woff2)$/;
function serveStatic(req, res, pathname) {
  let f = STATIC.get(pathname);
  if (!f) { if (path.extname(pathname)) return false; if (pathname !== '/') return notFound(res, pathname); f = STATIC.get('/index.html'); pathname = '/index.html'; }
  if (pathname === '/index.html') f = homeFile(f);
  const versioned = /[?&]v=/.test(req.url) && pathname !== '/index.html' && pathname !== '/sw.js';
  const h = {...SEC, 'Content-Type': f.type, ETag: f.etag, 'Cache-Control': versioned ? 'public, max-age=31536000, immutable' : LONG.test(pathname) ? 'public, max-age=2592000' : 'no-cache'};
  if (req.headers['if-none-match'] === f.etag) { res.writeHead(304, h); res.end(); return true; }
  const useGz = f.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
  if (useGz) h['Content-Encoding'] = 'gzip';
  if (pathname === '/sw.js') h['Service-Worker-Allowed'] = '/';
  res.writeHead(200, h); res.end(useGz ? f.gz : f.buf); return true;
}

// An address that does not exist says so, to people and to search engines (a page that says "found" for everything weakens the whole site).
function notFound(res, p) {
  res.writeHead(404, {...SEC, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex'});
  res.end(shell({title: 'Page not found | Church Workers Academy', desc: 'Page not found', p, noindex: true, missing: true, body: '<h1>We cannot find that page</h1><p class="lede">The address may be old or mistyped. These will take you where you want to go.</p><p><a class="btn" href="/">Home page</a> <a class="btn alt" href="/programmes">Programmes</a> <a class="btn alt" href="/blog">Blog</a> <a class="btn alt" href="/contact">Contact us</a></p>'}));
  return true;
}

// ---------- helpers for search engines and AI assistants ----------
const isoDate = d => { const s = String(d || '').trim(); return !s ? '' : s.includes('T') ? s : s.length <= 10 ? s : s.replace(' ', 'T') + 'Z'; };
const longDate = d => { const t = new Date(isoDate(d)); return isNaN(t) ? '' : t.toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}); };
const wordCount = s => String(s || '').replace(/[#*>\[\]()!-]/g, ' ').split(/\s+/).filter(Boolean).length;
const readMins = s => Math.max(1, Math.round(wordCount(s) / 220));
const crumbs = l => ({'@type': 'BreadcrumbList', itemListElement: l.map(([name, u], i) => ({'@type': 'ListItem', position: i + 1, name, item: BASE + u}))});
const anchorOf = h => h.replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'section';
// the share panel at the end of every article. It works without JavaScript; share.js adds the phone's own share sheet and Copy link.
const shareLinks = (t, u) => { const e = encodeURIComponent; return [
  ['s-wa', 'WhatsApp', `https://wa.me/?text=${e(t + ' ' + u)}`], ['s-fb', 'Facebook', `https://www.facebook.com/sharer/sharer.php?u=${e(u)}`],
  ['s-x', 'X', `https://x.com/intent/post?text=${e(t)}&url=${e(u)}`], ['s-li', 'LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${e(u)}`],
  ['s-tg', 'Telegram', `https://t.me/share/url?url=${e(u)}&text=${e(t)}`], ['s-em', 'Email', `mailto:?subject=${e(t)}&body=${e(t + '\n\n' + u)}`]]; };
const shareBox = (t, u) => `<section class="sharebox" aria-labelledby="share-h"><h2 id="share-h">Found this helpful? Pass it on.</h2><p>Send it to a pastor or church worker who needs to read it today.</p><button type="button" class="sharebig" data-share data-title="${esc(t)}" data-url="${esc(u)}" hidden>Share this article</button><div class="sharebtns">${shareLinks(t, u).map(([k, n, h]) => `<a class="sh ${k}" href="${esc(h)}"${k === 's-em' ? '' : ' target="_blank" rel="noopener"'}>${n}</a>`).join('')}<button type="button" class="sh s-em" data-copy="${esc(u)}" hidden>Copy link</button></div><div class="sharebtns printbtns"><button type="button" class="sh s-em" data-print hidden>Print or save as PDF</button></div><p class="printtip" data-print-tip hidden>To keep a copy, choose Save as PDF in the print window.</p></section>`;
// the sign-up for new articles by email (share.js sends it)
const subBox = () => `<section class="subbox noprint" aria-labelledby="sub-h"><h2 id="sub-h">Get new articles by email</h2><p>We email you when a new article is published. Nothing else, and you can stop at any time.</p><form data-subscribe novalidate><label for="sub-e">Your email</label><div class="subrow"><input id="sub-e" type="email" name="email" required autocomplete="email" placeholder="you@example.com"><button class="btn">Send me new articles</button></div><div class="hpf" aria-hidden="true"><label>Leave this empty <input name="cwa_trap" tabindex="-1" autocomplete="off"></label></div><p class="small" data-sub-msg role="status"></p></form></section>`;
// on paper the article always says where it came from: a line at the top and a full reference at the end. The page margins carry the Academy's address on every page (style.css).
const printRef = (t, u, when) => ({top: `<div class="printref printtop">Church Workers Academy &middot; churchworkersacademy.com</div>`,
  end: `<div class="printref printend"><p><b>Source:</b> &ldquo;${esc(t)}&rdquo;. Church Workers Academy${when ? ', ' + esc(when) : ''}. ${esc(u)}</p><p>Church Workers Academy is the flagship online campus of The School of the Local Church. Read more articles and train to serve at churchworkersacademy.com</p></div>`});
// give every section heading an anchor, so search engines can link straight to it, and list them as a table of contents
function withAnchors(html) {
  const toc = [], used = new Set();
  const out = html.replace(/<h2>(.*?)<\/h2>/g, (m, inner) => { let id = anchorOf(inner), n = 2; while (used.has(id)) id = anchorOf(inner) + '-' + n++; used.add(id); toc.push([id, inner]); return `<h2 id="${id}">${inner}</h2>`; });
  return {html: out, toc};
}
const absLinks = s => String(s || '').replace(/\]\(\//g, `](${BASE}/`);
const postMd = x => `# ${x.title}\n\nBy ${x.author || 'Kevin Ashwe'}. Published ${longDate(x.published_at || x.created)}${x.updated ? `, updated ${longDate(x.updated)}` : ''}.\nSource: ${BASE}/blog/${x.slug}\n\n> ${summary(x)}\n\n${absLinks(x.body)}\n`;
const pageText = slug => { const pg = get('SELECT title,body FROM pages WHERE slug=?', slug); return pg ? `# ${pg.title}\n\nSource: ${BASE}/info/${slug}\n\n${absLinks(fill(pg.body))}\n` : ''; };
function llmsTxt(full) {
  return cached('llms-' + (full ? 'full' : 'short'), 300000, () => {
    const ps = progs().filter(x => x.fee > 0), free = progs().find(x => !(x.fee > 0)), posts = publishedPosts(200);
    let t = `# Church Workers Academy

> ${DESCRIPTION}

Church Workers Academy (CWA) is the flagship online campus of The School of the Local Church, an educational and training institution that equips the local Church: its workers, its leaders and its Pastors. Its mission is to train Church workers, leaders and Pastors in the character, skill and structure needed to serve the local Church with excellence. Its vision is a trained worker in every department, a trained leader over every team and a trained shepherd in every pulpit. Its core values are faithfulness, order, excellence, loyalty and unity, integrity and fruitfulness.

Key facts:
- Five levels: Church Workers (Level 100), Church Leaders (Level 200), Pastors (Level 300), Executive Leadership (Level 400) and Church Growth (Level 500).
- Awards: Certificate, Diploma, Advanced Diploma and Executive Diploma. These are the school's own institutional ministry qualifications. They are not accredited by a government body and are not university degrees.
- Every programme lasts 21 days and is studied fully online, on a phone or computer, in the student's own time zone. The school opens six intakes a year.
- Teaching is biblical and practical. Each course is assessed with written assignments (40 marks) and an exam (60 marks).
- Students apply online, are approved by the admissions team, pay tuition (or receive a scholarship) and then receive their login details.
- Fees are in US dollars. The Academy is open to students in every country.

## Programmes
${ps.map(x => `- [${x.title}](${BASE}/p/${x.id}): ${x.level}, ${money(x.fee)} tuition, ${x.admission === 'waitlist' ? 'opening soon (waiting list)' : 'open for applications'}.${words(x) ? ` ${words(x).learn} For: ${words(x).who}` : ''}`).join('\n')}
${free ? `- [${free.title}](${BASE}${freePage()}): free introductory course with a certificate of attendance` : ''}

## Blog
${posts.length ? posts.map(x => `- [${x.title}](${BASE}/blog/${x.slug}): ${summary(x)} Plain text: ${BASE}/blog/${x.slug}.md`).join('\n') : '- No articles yet.'}

## About the school
- [About us](${BASE}/info/about)
- [What we believe](${BASE}/info/faith)
- [Recognition and accreditation](${BASE}/info/accreditation)
- [Admissions](${BASE}/info/admissions)
- [Frequently asked questions](${BASE}/info/faq)
- [The pathway through the five levels](${BASE}/info/pathway)
- [Fees and payments](${BASE}/info/payments)
- [Scholarships](${BASE}/info/scholarship)
- [Policies](${BASE}/info/policies)

## Optional
- [Full text of the articles and main pages](${BASE}/llms-full.txt)
- [RSS feed](${BASE}/blog/rss.xml)
- [Sitemap](${BASE}/sitemap.xml)
`;
    if (full) t += '\n---\n\n' + [...posts.map(postMd), ...['about', 'faith', 'accreditation', 'admissions', 'faq', 'pathway', 'academic-structure', 'payments', 'scholarship'].map(pageText)].filter(Boolean).join('\n---\n\n');
    return t;
  });
}
// The home page is the app. Search engines and AI readers that do not run JavaScript still get the facts, the
// programmes and the latest articles, with real links, plus the school's structured data.
function homeFile(f) {
  return cached('home-html', 60000, () => {
    let t = f.buf.toString('utf8');
    t = t.replace('<link rel="canonical" href="/">', `<link rel="canonical" href="${esc(BASE)}/">`).replace('<meta name="twitter:card" content="summary">', '<meta name="twitter:card" content="summary_large_image">').replace('<meta property="og:image" content="/icon-512.png">', `<meta property="og:image" content="${esc(BASE)}${SHARE_IMG}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:url" content="${esc(BASE)}/">`);
    const ld = JSON.stringify({'@context': 'https://schema.org', '@graph': [org(), website()]}).replace(/</g, '\\u003c');
    t = t.replace('</head>', `${verifyMeta()}<link rel="alternate" type="application/rss+xml" title="Church Workers Academy blog" href="${esc(BASE)}/blog/rss.xml"><script type="application/ld+json">${ld}</script>\n</head>`);
    const ps = progs(), posts = publishedPosts(6);
    const h = homeContent();
    const ns = `<section class="pre"><h1>${esc(h.headline.replace(/\.$/, ''))}</h1>${h.sub.split(/\n+/).filter(Boolean).map(x => `<p>${esc(x.trim())}</p>`).join('')}<p>${esc(DESCRIPTION)}</p><p>A trained worker in every department, a trained leader over every team, a trained shepherd in every pulpit.</p><h2>Where do you want to begin?</h2><ul><li><b>I serve or lead in my Church.</b> Answer three short questions and see the programme that fits you. <a href="/#finder">Find my programme</a></li><li><b>I am a Pastor.</b> Register your Church once and share one link. Your workers sign up themselves. <a href="/info/for-pastors">Train my workers</a></li><li><b>Not sure where to begin?</b> Begin with the free 7-day course. <a href="${freePage()}">Start the free course</a></li></ul><h2>Willing is not the same as trained</h2><p>Most workers are given a task but never taught how to do it. We teach the character, skill and order that service needs.</p><h2>Programmes</h2><p>Begin with a certificate. Grow to a diploma, an advanced diploma and an executive diploma.</p><ul>${ps.map(x => `<li><a href="/p/${x.id}">${esc(x.title)}</a> (${esc(x.level)}${x.fee > 0 ? ', ' + money(x.fee) : ', free'})</li>`).join('')}</ul>${posts.length ? `<h2>From the blog</h2><ul>${posts.map(x => `<li><a href="/blog/${esc(x.slug)}">${esc(x.title)}</a></li>`).join('')}</ul>` : ''}<p><a href="/programmes">All programmes</a> | <a href="/blog">Blog</a> | <a href="/info/about">About us</a> | <a href="/info/admissions">Admissions</a> | <a href="/info/faq">FAQ</a></p></section>`;
    t = t.replace('<main id="app" tabindex="-1"><p class="muted">Loading...</p></main>', `<main id="app" tabindex="-1"><p class="muted">Loading...</p>${ns}</main>`).replace('<nav id="nav" aria-label="Main"></nav>', `<nav id="nav" aria-label="Main">${pubNav(true)}</nav>`);
    // the footer links get real addresses too; inside the app they stay in the app (data-h, see app.js)
    const real = {about: '/info/about', blog: '/blog', faculty: '/faculty', academics: '/info/academic-structure', testimonies: '/testimonies', programmes: '/programmes', admissions: '/info/admissions', scholarship: '/info/scholarship', policies: '/info/policies', contact: '/contact', free: freePage()};
    t = t.replace(/href="#([a-z-]+)(?:\/([a-z-]+))?"/g, (m, k, a) => { const u = k === 'page' && INFO.includes(a) ? '/info/' + a : a ? '' : real[k]; return u && u[1] !== '#' ? `href="${u}" data-h="${m.slice(6, -1)}"` : m; });
    const buf = Buffer.from(t);
    return {...f, buf, gz: zlib.gzipSync(buf), etag: '"' + crypto.createHash('md5').update(buf).digest('hex') + '"'};
  });
}

// ---------- search-friendly pages (server-rendered) and one-click unsubscribe ----------
// light formatting: ## and ### headings, **bold**, [links](https://...), > quotes, - and 1. lists, and pictures uploaded to the blog
const inlMd = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/|#)[^\s)]*)\)/g, (m, t, u) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`);
const mdHtmlLine = l => { const m = /^!\[([^\]]*)\]\((\/api\/blog\/img\/img-[a-z0-9]+\.(?:png|jpg))\)$/.exec(l); return m ? `<figure><img src="${m[2]}" alt="${esc(m[1])}" loading="lazy">${m[1] ? `<figcaption>${esc(m[1])}</figcaption>` : ''}</figure>` : l.startsWith('### ') ? `<h3>${inlMd(l.slice(4))}</h3>` : l.startsWith('## ') ? `<h2>${inlMd(l.slice(3))}</h2>` : l.startsWith('> ') ? `<blockquote>${inlMd(l.slice(2))}</blockquote>` : `<p>${inlMd(l)}</p>`; };
const mdHtml = s => String(s || '').split(/\n{2,}/).map(b => { let o = '', ls = ''; for (const l of b.split('\n')) { const k = /^- /.test(l) ? 'ul' : /^\d+\. /.test(l) ? 'ol' : ''; if (k !== ls) { if (ls) o += `</${ls}>`; if (k) o += `<${k}>`; ls = k; } o += k ? `<li>${inlMd(l.replace(/^(- |\d+\. )/, ''))}</li>` : mdHtmlLine(l); } return o + (ls ? `</${ls}>` : ''); }).join('');
// the picture shown when a page is shared on WhatsApp, Facebook, X or LinkedIn (a post with a cover uses its cover)
const SHARE_IMG = '/img/share.png';
// Google shows about 155 characters of a description; cut longer ones at a whole word so it never ends mid-word.
const clipDesc = s => { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s.length <= 158) return s; const c = s.slice(0, 155); return c.slice(0, c.lastIndexOf(' ')).replace(/[,;:.\-]+$/, '') + '...'; };
// the same menu as public/app.js shows a visitor
const freePage = () => { const x = progs().find(p => !(p.fee > 0)); return x ? '/p/' + x.id : '/#free'; }; // a real address, because search engines ignore what follows a #
const pubNav = inApp => [['/info/about', 'About', 'about'], ['/programmes', 'Programmes', 'programmes'], ['/info/admissions', 'Admissions', 'admissions'], [freePage(), 'Free course', 'free'], ['/#login', 'Student login', 'login']].map(([h, t, k]) => `<a href="${h}"${inApp ? ` data-h="#${k}"` : ''}>${t}</a>`).join('');
function shell({title, desc, body, p, ld, noindex, image, type, head, missing}) {
  desc = clipDesc(desc);
  const url = BASE + p;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}">${noindex ? '<meta name="robots" content="noindex,nofollow">' : ''}<link rel="canonical" href="${esc(url)}"><meta property="og:type" content="${type || 'website'}"><meta property="og:site_name" content="Church Workers Academy"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(BASE + (image || SHARE_IMG))}">${image ? '' : '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="Church Workers Academy: online training for church workers, leaders and pastors">'}<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${esc(title)}"><meta name="twitter:description" content="${esc(desc)}"><meta name="theme-color" content="#14284b"><link rel="icon" href="/icon-192.png">${verifyMeta()}<link rel="alternate" type="application/rss+xml" title="Church Workers Academy blog" href="${BASE}/blog/rss.xml">${head || ''}<link rel="stylesheet" href="${assetUrl('/style.css')}"><link rel="stylesheet" href="${assetUrl('/home.css')}">${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>` : ''}<script src="${assetUrl('/track.js')}" data-page="1"${missing ? ' data-nf="1"' : ''} defer></script><script src="${assetUrl('/share.js')}" defer></script></head><body class="pub"><header><div class="bar"><a class="logo" href="/"><span>Church Workers Academy</span></a><div id="hr"><a class="btn sm" href="/#apply"><span class="pl">Apply for admission</span><span class="ps">Apply</span></a></div></div><nav aria-label="Main">${pubNav()}</nav><details class="smenu"><summary>Menu</summary><div>${pubNav()}</div></details></header><main>${body}</main><footer><div class="slim ssr"><a href="/">Home</a> <a href="/programmes">Programmes</a> <a href="/info/about">About</a> <a href="/blog">Blog</a> <a href="/testimonies">Testimonies</a> <a href="/faculty">Faculty</a> <a href="/info/faq">FAQ</a> <a href="/contact">Contact</a> <a href="/info/calendar">Calendar</a> <a href="/info/scholarship">Scholarships</a> <a href="/info/refunds">Refunds</a> <a href="/info/policies">Policies</a> <a href="/info/privacy">Privacy</a> <a href="/info/terms">Terms</a> <a href="/info/for-pastors">For pastors</a> <a href="/info/academic-structure">Academic structure</a> <a href="/info/pathway">Pathway</a> <a href="/info/accreditation">Accreditation</a> <a href="/info/faith">Statement of faith</a> <a href="/info/payments">Fees and payments</a></div><div class="fbase"><p class="small muted">Church Workers Academy is the flagship online campus of The School of the Local Church, an educational and training institution.</p>${(() => { const ct = contactInfo(); return ct.address || ct.email ? `<p class="small muted" style="margin:0">${esc(ct.address)}${ct.address && ct.email ? ' &middot; ' : ''}${ct.email ? `<a href="mailto:${esc(ct.email)}">${esc(ct.email)}</a>` : ''}</p>` : ''; })()}</div></footer></body></html>`;
}
const words = x => programFacts(x).pitch;
const pitchHtml = x => { const w = words(x); return w ? `<p class="lede">${esc(w.learn)}</p><dl class="pitch"><div><dt>You will be ready to</dt><dd>${esc(w.ready)}</dd></div><div><dt>Ideal for</dt><dd>${esc(w.who)}</dd></div></dl>` : ''; };
const glanceHtml = f => `${f.outcomes.length ? `<h2>What you will learn</h2><ul class="outcomes">${f.outcomes.map(o => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}<h2>At a glance</h2><div class="card glance"><dl>${f.audience ? `<dt>Who it is for</dt><dd>${esc(f.audience)}</dd>` : ''}<dt>Entry requirements</dt><dd>${esc(f.entry)}</dd><dt>How you are assessed</dt><dd>${esc(f.assessment)}</dd><dt>What you receive</dt><dd>${esc(f.award)}</dd></dl></div>`;
const progs = () => cached('ssr-programs', 30000, () => all('SELECT p.id,p.level,p.title,p.duration,p.fee,p.about,p.pass_mark,p.admission,p.require_docs,p.grading,p.cert_kind,p.audience,p.entry,p.outcomes,p.assessment,p.award,q.title AS prereq FROM programs p LEFT JOIN programs q ON q.id=p.prereq_id WHERE p.active=1 ORDER BY p.pos,p.id'));
// what people really type, for the pages whose own titles are too short to be found by
const SEO = {
  about: ['About Us: Online Training for Church Workers | CWA', 'Church Workers Academy trains Church workers, ministry leaders and Pastors online. Who we are, what we teach, and why willing is not the same as trained.'],
  faq: ['Online Ministry Training: Questions and Answers | CWA', 'Answers about studying at Church Workers Academy: fees, the free course, how long it takes, assessment, certificates and how to apply.'],
  admissions: ['How to Apply for Online Ministry Training | CWA', 'How admission works at Church Workers Academy: who can apply, what you need, the steps from application to your first lesson, and when you can start.'],
  'for-pastors': ['Train Your Church Workers Online: For Pastors | CWA', 'Pastor, register your Church once and share one link. Your workers and leaders sign up themselves and train online, with a recorded result.'],
  payments: ['Fees: What Ministry Training Costs | Church Workers Academy', null],
  pathway: ['Ministry Training Pathway: Certificate to Diploma | CWA', null],
  scholarship: ['Scholarships for Ministry Training | Church Workers Academy', null],
  calendar: ['When You Can Start: Intake Dates | Church Workers Academy', null],
  accreditation: ['Recognition and Accreditation | Church Workers Academy', null],
  faith: ['What We Believe: Statement of Faith | Church Workers Academy', null]};
const INFO = ['about', 'for-pastors', 'admissions', 'faq', 'faith', 'accreditation', 'calendar', 'scholarship', 'pathway', 'payments', 'academic-structure', 'student-rules', ...POLICIES.map(x => x[0])];
// every public page: [address, last change, picture, picture title]
function siteUrls() {
  const posts = publishedPosts(1000), latest = posts.length ? isoDate(posts[0].updated || posts[0].published_at) : '';
  return [['/', ''], ['/programmes', ''], ['/blog', latest], ['/testimonies', ''], ['/faculty', ''], ['/contact', ''], ['/info/policies', ''], ...progs().map(x => ['/p/' + x.id, '']), ...INFO.map(x => ['/info/' + x, '']),
    ...posts.map(x => ['/blog/' + x.slug, isoDate(x.updated || x.published_at || x.created), x.cover ? `/api/blog/cover/${x.id}` : '', x.title]), ...authorList().map(a => ['/blog/author/' + a.slug, ''])];
}
const sitePaths = () => siteUrls().map(x => x[0]);
function ssr(req, res, pn) {
  let m, out;
  if (pn === '/programmes') {
    out = shell({title: 'Online Church Ministry Courses: Certificates and Diplomas | CWA', desc: 'Choose the training that fits where you serve: Church worker, leader or Pastor. Certificates and diplomas, 21 days each, fully online.', p: pn, ld: {'@context': 'https://schema.org', '@graph': [crumbs([['Home', '/'], ['Programmes', '/programmes']]), {'@type': 'ItemList', name: 'Programmes of Church Workers Academy', itemListElement: progs().map((x, i) => ({'@type': 'ListItem', position: i + 1, url: BASE + '/p/' + x.id}))}, org()]},
      body: '<h1>Programmes</h1><p class="lede">Choose by where you serve today. Each programme says what you will learn, what you will be ready to do and who it is for.</p>' + [...new Set(progs().map(x => x.level))].map(l => { const ps = progs().filter(x => x.level === l); return ps.length ? `<h2>${l === 'free' ? 'Free course' : l[0].toUpperCase() + l.slice(1) + 's'}</h2><div class="grid">${ps.map(x => `<div class="card"><h3><a href="/p/${x.id}">${esc(x.title)}</a></h3>${words(x) ? `<p>${esc(words(x).learn)}</p><p class="small"><b>Ideal for:</b> ${esc(words(x).who)}</p>` : ''}<p class="muted">${esc(x.duration)}</p><p><b>${x.fee ? money(x.fee) : 'Free'}</b></p><p><a class="btn alt sm" href="/p/${x.id}">Details</a> ${x.fee ? `<a class="btn sm cta" href="/#apply/${x.id}">Apply</a>` : `<a class="btn sm" href="/#free">Start free</a>`}</p></div>`).join('')}</div>` : ''; }).join('')});
  } else if ((m = /^\/p\/(\d+)$/.exec(pn))) {
    const x = progs().find(p => p.id === Number(m[1]));
    if (!x) { res.writeHead(404, {...SEC, 'Content-Type': 'text/html; charset=utf-8'}); res.end(shell({title: 'Not found', desc: 'Not found', p: pn, noindex: true, missing: true, body: '<h1>Programme not found</h1><p><a href="/programmes">See all programmes</a></p>'})); return true; }
    const mods = all('SELECT pos,title FROM modules WHERE program_id=? ORDER BY pos', x.id), desc = (words(x) ? `${x.title}. ${words(x).learn}` : x.audience ? `${x.title}, online. For ${x.audience.charAt(0).toLowerCase()}${x.audience.slice(1)}` : String(x.about || `${x.title}: an online ${x.level} programme for church workers and leaders.`).replace(/\*\*|##+ ?|\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s*\|\s*/g, ', ')).slice(0, 200);
    out = shell({title: x.title.length > 41 ? `${x.title} | Online, CWA` : `${x.title} | Church Workers Academy`, desc, p: pn,
      ld: {'@context': 'https://schema.org', '@graph': [crumbs([['Home', '/'], ['Programmes', '/programmes'], [x.title, pn]]), {'@type': 'Course', name: x.title, description: desc, url: BASE + pn, inLanguage: 'en', provider: {'@type': 'Organization', name: 'Church Workers Academy', url: BASE + '/'}, ...(x.award ? {educationalCredentialAwarded: x.award} : {}), hasCourseInstance: {'@type': 'CourseInstance', courseMode: 'Online', courseSchedule: {'@type': 'Schedule', repeatFrequency: 'Daily', repeatCount: Number((/\d+/.exec(x.duration) || [21])[0])}}, offers: {'@type': 'Offer', price: x.fee, priceCurrency: CURRENCY, category: x.fee ? 'Paid' : 'Free'}}, org()]},
      body: `<p><a href="/programmes">&larr; All programmes</a></p><h1>${esc(x.title)}</h1><p><span class="tag">${esc(x.level)}</span> <span class="tag">${esc(x.duration)}</span> <span class="tag green">${money(x.fee)}</span></p>${pitchHtml(x)}${glanceHtml(programFacts(x))}<h2>Courses</h2><ol>${mods.map(y => `<li>${esc(y.title)}</li>`).join('')}</ol>${x.about ? '<h2>More about this programme</h2>' + mdHtml(x.about) : ''}<p>${x.fee ? `<a class="btn" href="/#apply/${x.id}">Apply for this programme</a>` : '<a class="btn" href="/#free">Start the free course</a>'}</p>`});
  } else if (pn === '/blog') {
    const l = cached('ssr-blog', 30000, () => publishedPosts(200));
    out = shell({title: 'Blog: training for Church workers | Church Workers Academy', desc: 'Articles from Church Workers Academy on serving in the local church: training church workers, leading teams, pastoral ministry, soul winning and church growth.', p: pn,
      ld: {'@context': 'https://schema.org', '@graph': [{'@type': 'Blog', '@id': BASE + '/blog#blog', url: BASE + '/blog', name: 'Church Workers Academy blog', description: 'Biblical, practical teaching for church workers, leaders and pastors.', inLanguage: 'en', publisher: {'@id': BASE + '/#org'},
        blogPost: l.slice(0, 50).map(x => ({'@type': 'BlogPosting', headline: x.title, url: BASE + '/blog/' + x.slug, datePublished: isoDate(x.published_at || x.created)}))}, crumbs([['Home', '/'], ['Blog', '/blog']]), org()]},
      body: `<div class="small crumbs" role="navigation" aria-label="Breadcrumb"><a href="/">Home</a> / Blog</div><h1>Blog</h1><p class="lede">Biblical, practical teaching for church workers, leaders and pastors, from Church Workers Academy.</p>${l.length ? l.map(x => `<article class="card"><h2 style="margin-top:0"><a href="/blog/${esc(x.slug)}">${esc(x.title)}</a></h2><p class="small muted"><time datetime="${isoDate(x.published_at || x.created)}">${longDate(x.published_at || x.created)}</time>${x.author ? ` &middot; <a href="/blog/author/${slugify(x.author)}">${esc(x.author)}</a>` : ''} &middot; ${readMins(x.body)} min read</p><p>${esc(summary(x))}</p><p><a href="/blog/${esc(x.slug)}">Read the article</a></p></article>`).join('') : '<p>No posts yet.</p>'}${subBox()}<p class="small"><a href="/blog/rss.xml">Follow the blog by RSS</a></p>`});
  } else if ((m = /^\/blog\/author\/([a-z0-9-]{1,80})$/.exec(pn))) {
    // an author's page: their bio and every article they have published
    const a = authorOf(m[1]);
    if (!a) { res.writeHead(404, {...SEC, 'Content-Type': 'text/html; charset=utf-8'}); res.end(shell({title: 'Not found', desc: 'Not found', p: pn, noindex: true, missing: true, body: '<h1>Author not found</h1><p><a href="/blog">See all articles</a></p>'})); return true; }
    const plain = String(a.bio || '').replace(/[#*_>\[\]()`]/g, '').replace(/\s+/g, ' ').trim();
    out = shell({title: `${a.name}: articles and bio | Church Workers Academy`, desc: (plain || `Articles by ${a.name} on the Church Workers Academy blog.`).slice(0, 200), p: pn,
      ld: {'@context': 'https://schema.org', '@graph': [{'@type': 'ProfilePage', '@id': BASE + pn + '#page', url: BASE + pn, name: a.name, mainEntity: {'@type': 'Person', '@id': BASE + pn + '#person', name: a.name, url: BASE + pn, ...(a.role ? {jobTitle: a.role} : {}), ...(plain ? {description: plain.slice(0, 500)} : {}), worksFor: {'@id': BASE + '/#org'}}},
        crumbs([['Home', '/'], ['Blog', '/blog'], [a.name, pn]]), org()]},
      body: `<div class="small crumbs" role="navigation" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/blog">Blog</a> / ${esc(a.name)}</div><h1>${esc(a.name)}</h1>${a.role ? `<p class="lede">${esc(a.role)}</p>` : ''}${a.bio ? `<div class="article">${mdHtml(a.bio)}</div>` : ''}
<h2>Articles by ${esc(a.name)} (${a.posts.length})</h2>${a.posts.length ? a.posts.map(x => `<article class="card"><h3 style="margin-top:0"><a href="/blog/${esc(x.slug)}">${esc(x.title)}</a></h3><p class="small muted"><time datetime="${isoDate(x.published_at || x.created)}">${longDate(x.published_at || x.created)}</time> &middot; ${readMins(x.body)} min read</p><p>${esc(summary(x))}</p><p><a href="/blog/${esc(x.slug)}">Read the article</a></p></article>`).join('') : '<p>No articles yet.</p>'}${subBox()}<p class="small"><a href="/blog">All articles</a></p>`});
  } else if ((m = /^\/blog\/([a-z0-9-]{1,90})\.md$/.exec(pn))) {
    // the plain-text version of an article, for AI assistants and readers that prefer Markdown
    const x = get("SELECT * FROM posts WHERE slug=? AND status='published'", m[1]); if (!x) return false;
    res.writeHead(200, {...SEC, 'Content-Type': 'text/markdown; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'X-Robots-Tag': 'noindex', Link: `<${BASE}/blog/${x.slug}>; rel="canonical"`});
    res.end(postMd(x)); return true;
  } else if ((m = /^\/blog\/([a-z0-9-]{1,90})$/.exec(pn))) {
    const x = get("SELECT * FROM posts WHERE slug=? AND status='published'", m[1]);
    if (!x) { res.writeHead(404, {...SEC, 'Content-Type': 'text/html; charset=utf-8'}); res.end(shell({title: 'Not found', desc: 'Not found', p: pn, noindex: true, missing: true, body: '<h1>Post not found</h1><p><a href="/blog">See all posts</a></p>'})); return true; }
    const desc = summary(x).slice(0, 200), cover = x.cover ? `/api/blog/cover/${x.id}` : '', pub = isoDate(x.published_at || x.created), mod = isoDate(x.updated || x.published_at || x.created), url = BASE + pn;
    const {html, toc} = withAnchors(mdHtml(x.body)), words = wordCount(x.body), more = publishedPosts(4).filter(y => y.id !== x.id).slice(0, 3);
    const author = x.author || 'Kevin Ashwe', isOrg = /academy|school|church/i.test(author);
    out = shell({title: `${x.title} | Church Workers Academy`, desc, p: pn, type: 'article', image: cover,
      head: `<meta property="article:published_time" content="${pub}"><meta property="article:modified_time" content="${mod}"><meta property="article:author" content="${esc(author)}"><meta name="author" content="${esc(author)}"><meta name="robots" content="max-image-preview:large, max-snippet:-1"><link rel="alternate" type="text/markdown" href="${url}.md">`,
      ld: {'@context': 'https://schema.org', '@graph': [{'@type': 'BlogPosting', '@id': url + '#article', mainEntityOfPage: url, url, headline: x.title.slice(0, 110), description: desc, datePublished: pub, dateModified: mod, wordCount: words, timeRequired: `PT${readMins(x.body)}M`, inLanguage: 'en',
        author: isOrg ? {'@type': 'Organization', name: author, url: BASE + '/'} : {'@type': 'Person', name: author, url: BASE + '/blog/author/' + slugify(author)}, publisher: {'@id': BASE + '/#org'}, isPartOf: {'@id': BASE + '/blog#blog'}, image: BASE + (cover || SHARE_IMG),
        articleSection: 'Church ministry training', about: ['Church workers', 'Ministry training', 'The local church', 'Christian service'].map(n => ({'@type': 'Thing', name: n}))},
        crumbs([['Home', '/'], ['Blog', '/blog'], [x.title, pn]]), org()]},
      body: `<div class="small crumbs noprint" role="navigation" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/blog">Blog</a></div><article>${printRef(x.title, BASE + pn).top}<header><h1>${esc(x.title)}</h1><p class="small muted">By <a href="/blog/author/${slugify(author)}" rel="author">${esc(author)}</a> &middot; <time datetime="${pub}">${longDate(x.published_at || x.created)}</time>${mod.slice(0, 10) !== pub.slice(0, 10) ? ` &middot; Updated <time datetime="${mod}">${longDate(x.updated)}</time>` : ''} &middot; ${readMins(x.body)} min read</p><p class="lede">${esc(summary(x))}</p></header>${cover ? `<img src="${cover}" alt="${esc(x.title)}" width="1200" height="630" style="width:100%;height:auto;max-height:440px;object-fit:cover;border-radius:6px">` : ''}${toc.length >= 3 ? `<div class="card toc" role="navigation" aria-label="In this article"><b>In this article</b><ol>${toc.map(t => `<li><a href="#${t[0]}">${t[1].replace(/^\d+\.\s+/, '')}</a></li>`).join('')}</ol></div>` : ''}${html}${printRef(x.title, BASE + pn, longDate(x.published_at || x.created)).end}</article>${shareBox(x.title, BASE + pn)}
${subBox()}<div class="noprint"><p><a class="btn" href="/#apply">Apply for admission</a> <a class="btn alt" href="/programmes">See the programmes</a></p>${more.length ? `<h2>More from the blog</h2><ul>${more.map(y => `<li><a href="/blog/${esc(y.slug)}">${esc(y.title)}</a></li>`).join('')}</ul>` : ''}</div><p class="small noprint"><a href="/blog">All articles</a> &middot; <a href="/#post/${esc(x.slug)}">Open in the Academy app</a></p>`});
  } else if (pn === '/info/policies') {
    out = shell({title: 'Academic and Student Policies | Church Workers Academy', desc: 'The institutional policies of Church Workers Academy: admission, examinations, grading, certificates, conduct, refunds, complaints and privacy.', p: pn, ld: {'@context': 'https://schema.org', '@graph': [crumbs([['Home', '/'], ['Policies', pn]]), org()]},
      body: `<h1>Policies</h1><p class="muted">The rules of the Academy, in one place.</p><div class="card"><h2 class="h3"><a href="/info/student-rules">Student Rules and Regulations</a></h2><p class="muted small">The rules every student accepts. Keeping them is part of what qualifies you to graduate.</p></div><div class="grid">${POLICIES.map(x => `<div class="card"><h2 class="h3"><a href="/info/${x[0]}">${esc(x[1])}</a></h2><p class="muted small">${esc(x[2])}</p></div>`).join('')}</div>`});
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
    const faq = m[1] === 'faq' ? String(fill(pg.body)).split(/^## /m).slice(1).map(b => { const [q, ...a] = b.split('\n'); return {'@type': 'Question', name: q.trim(), acceptedAnswer: {'@type': 'Answer', text: a.join(' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[#*>_`]+/g, '').replace(/\s+/g, ' ').trim()}}; }).filter(x => x.name && x.acceptedAnswer.text) : null;
    const [st, sd] = SEO[m[1]] || [];
    out = shell({title: st || `${pg.title} | Church Workers Academy`, desc: sd || String(fill(pg.body)).replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*\n]+/g, ' ').trim().slice(0, 190), p: pn, ld: {'@context': 'https://schema.org', '@graph': [crumbs([['Home', '/'], [pg.title, pn]]), org(), ...(faq && faq.length ? [{'@type': 'FAQPage', mainEntity: faq}] : [])]}, body: `<h1>${esc(pg.title)}</h1>${m[1] === 'about' ? (([a, ...b]) => mdHtml(a) + `<section class="founder"><img src="/img/home/founder.webp" alt="Kevin Ashwe, founder of Church Workers Academy" width="900" height="900"><div>${FOUNDER}<p class="fby">${FOUNDER_BY}</p></div></section>` + mdHtml(b.join('\n')))(fill(pg.body).split(/\n(?=## )/)) : mdHtml(fill(pg.body))}<p><a class="btn" href="/#apply">Apply now</a></p>`});
  } else if (pn === '/testimonies') {
    const l = cached('ssr-testimonies', 30000, () => testimonyList()), vids = cached('ssr-tvideos', 30000, () => publicVideos());
    out = shell({title: 'What students say: testimonies | Church Workers Academy', desc: 'Testimonies from students and graduates of Church Workers Academy: what they learned, what changed in their service, and whether they would recommend it.', p: pn,
      ld: {'@context': 'https://schema.org', '@graph': [{'@type': 'WebPage', '@id': BASE + pn + '#page', url: BASE + pn, name: 'Student testimonies', about: {'@id': BASE + '/#org'}}, crumbs([['Home', '/'], ['Testimonies', pn]]), org()]},
      body: `<div class="small crumbs" role="navigation" aria-label="Breadcrumb"><a href="/">Home</a> / Testimonies</div><h1>What students say</h1><p class="lede">Church workers, leaders and pastors on what they learned at Church Workers Academy and what changed in their service.</p>${vids.length ? `<h2>Video testimonies</h2><div class="grid">${vids.map(x => `<div class="card"><video controls playsinline preload="none" src="/api/testimony-videos/${x.id}/video" style="width:100%;max-height:340px;background:#000;border-radius:6px"></video><p style="margin:8px 0 0"><b>${esc(x.name)}</b></p>${x.country ? `<p class="small muted" style="margin:0">${esc(x.country)}</p>` : ''}</div>`).join('')}</div>` : ''}${l.length ? `${vids.length ? '<h2>In their words</h2>' : ''}<div class="grid">${l.map(t => `<figure class="card" style="margin:0"><blockquote style="margin:0">&ldquo;${esc(t.quote)}&rdquo;</blockquote><figcaption class="small muted">${esc(t.name)}${t.role_text ? ', ' + esc(t.role_text) : ''}${t.church ? ', ' + esc(t.church) : ''}</figcaption></figure>`).join('')}</div>` : vids.length ? '' : '<p>Testimonies from our students and graduates will appear here.</p>'}<p><a class="btn" href="/#apply">Apply for admission</a> <a class="btn alt" href="/programmes">See the programmes</a></p><p class="small muted">Are you a student or graduate? <a href="/#testimonies">Share your testimony</a>.</p>`});
  } else if (pn === '/faculty') {
    const l = cached('ssr-faculty', 30000, () => facultyList()), pg = l.length ? null : get("SELECT body FROM pages WHERE slug='faculty'");
    out = shell({title: 'Faculty and lecturers | Church Workers Academy', desc: 'The lecturers of Church Workers Academy: pastors and church leaders who teach from one syllabus, grading scheme and standard.', p: pn,
      ld: {'@context': 'https://schema.org', '@graph': [{'@type': 'WebPage', '@id': BASE + pn + '#page', url: BASE + pn, name: 'Faculty', ...(l.length ? {mainEntity: {'@type': 'ItemList', itemListElement: l.map((x, i) => ({'@type': 'ListItem', position: i + 1, item: {'@type': 'Person', name: x.name, worksFor: {'@id': BASE + '/#org'}}}))}} : {})}, crumbs([['Home', '/'], ['Faculty', pn]]), org()]},
      body: `<div class="small crumbs" role="navigation" aria-label="Breadcrumb"><a href="/">Home</a> / Faculty</div><h1>Faculty</h1>${l.length ? `<p class="lede">Every lecturer teaches from the same syllabus, grading scheme and standards.</p><div class="grid">${l.map(x => `<div class="card"><h2 style="margin-top:0;font-size:1.25rem">${esc(x.name)}</h2>${mdHtml(x.bio)}${x.programmes.length ? `<p class="small muted">Teaches: ${x.programmes.map(esc).join(', ')}</p>` : ''}</div>`).join('')}</div>` : mdHtml(fill((pg && pg.body) || 'Every lecturer is bound by the same syllabus, grading scheme and standards.'))}<p><a class="btn" href="/programmes">See the programmes</a></p>`});
  } else if (pn === '/contact') {
    const ct = contactInfo(), wa = setting('whatsapp', process.env.WHATSAPP || '').replace(/[^\d+]/g, '');
    out = shell({title: 'Contact us | Church Workers Academy', desc: `Contact Church Workers Academy${ct.address ? ', ' + ct.address : ''}. Ask about programmes, admission, fees or your studies.`, p: pn,
      ld: {'@context': 'https://schema.org', '@graph': [{'@type': 'ContactPage', '@id': BASE + pn + '#page', url: BASE + pn, name: 'Contact Church Workers Academy', about: {'@id': BASE + '/#org'}}, crumbs([['Home', '/'], ['Contact', pn]]), org()]},
      body: `<div class="small crumbs" role="navigation" aria-label="Breadcrumb"><a href="/">Home</a> / Contact</div><h1>Contact us</h1><p class="lede">Not sure where you fit, or how to train your workers? Ask us. We help with programmes, admission, fees and your studies, and we reply by email.</p><div class="card">${ct.address ? `<p><b>Address</b><br>${esc(ct.address)}</p>` : ''}${ct.email ? `<p><b>Email</b><br><a href="mailto:${esc(ct.email)}">${esc(ct.email)}</a></p>` : ''}${wa ? `<p><b>WhatsApp</b><br><a href="https://wa.me/${esc(wa.replace(/^\+/, ''))}" target="_blank" rel="noopener">+${esc(wa.replace(/^\+/, ''))}</a></p>` : ''}</div><p><a class="btn" href="/#contact">Send us a message</a> <a class="btn alt" href="/#info">Ask about a programme</a></p><p class="small muted">Answers to common questions are in the <a href="/info/faq">FAQ</a>.</p>`});
  } else if (pn === '/sitemap.xml') {
    const urls = siteUrls();
    res.writeHead(200, {...SEC, 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600'});
    res.end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${urls.map(([u, mod, img, t]) => `<url><loc>${esc(BASE + u)}</loc>${mod ? `<lastmod>${mod}</lastmod>` : ''}${img ? `<image:image><image:loc>${esc(BASE + img)}</image:loc><image:title>${esc(t)}</image:title></image:image>` : ''}</url>`).join('')}</urlset>`); return true;
  } else if (pn === '/blog/rss.xml' || pn === '/feed') {
    const posts = publishedPosts(30), rfc = d => new Date(isoDate(d)).toUTCString();
    res.writeHead(200, {...SEC, 'Content-Type': 'application/rss+xml; charset=utf-8', 'Cache-Control': 'public, max-age=900'});
    res.end(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>Church Workers Academy blog</title><link>${esc(BASE)}/blog</link><atom:link href="${esc(BASE)}/blog/rss.xml" rel="self" type="application/rss+xml"/><description>Biblical, practical teaching for church workers, leaders and pastors.</description><language>en</language>${posts.length ? `<lastBuildDate>${rfc(posts[0].updated || posts[0].published_at)}</lastBuildDate>` : ''}<image><url>${esc(BASE)}/icon-512.png</url><title>Church Workers Academy blog</title><link>${esc(BASE)}/blog</link></image>${posts.map(x => `<item><title>${esc(x.title)}</title><link>${esc(BASE)}/blog/${esc(x.slug)}</link><guid isPermaLink="true">${esc(BASE)}/blog/${esc(x.slug)}</guid><pubDate>${rfc(x.published_at || x.created)}</pubDate><dc:creator>${esc(x.author || 'Kevin Ashwe')}</dc:creator><description>${esc(summary(x))}</description><content:encoded><![CDATA[${mdHtml(x.body).replace(/src="\//g, `src="${BASE}/`).replace(/href="\//g, `href="${BASE}/`).split(']]>').join(']]]]><![CDATA[>')}]]></content:encoded></item>`).join('')}</channel></rss>`); return true;
  } else if (pn === '/llms.txt' || pn === '/llms-full.txt') {
    res.writeHead(200, {...SEC, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600'});
    res.end(llmsTxt(pn === '/llms-full.txt')); return true;
  } else if (pn === `/${indexNowKey()}.txt`) {
    res.writeHead(200, {...SEC, 'Content-Type': 'text/plain; charset=utf-8'}); res.end(indexNowKey()); return true;
  } else if (pn === '/robots.txt') {
    // search engines and AI assistants are all welcome to read and cite the public site; the private API is not for crawling
    const bots = ['Googlebot', 'Bingbot', 'Google-Extended', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'Claude-User', 'anthropic-ai', 'PerplexityBot', 'Perplexity-User', 'Applebot', 'Applebot-Extended', 'DuckDuckBot', 'YandexBot', 'meta-externalagent', 'CCBot', 'Amazonbot', 'cohere-ai', 'MistralAI-User'];
    res.writeHead(200, {...SEC, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600'});
    res.end(`${bots.map(b => `User-agent: ${b}`).join('\n')}\nUser-agent: *\nAllow: /\nAllow: /api/blog/\nAllow: /api/brand/\nDisallow: /api/\n\nSitemap: ${BASE}/sitemap.xml\n`); return true;
  } else return false;
  res.writeHead(200, {...SEC, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300'}); res.end(out);
  return true;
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
// confirm a blog sign-up, or stop it (the stop link also takes the one-click POST that Gmail and Yahoo send)
function blogMail(req, res, url) {
  const s = subscriberByToken(url.searchParams.get('t')), stop = url.pathname === '/subscribe/stop', t = esc(url.searchParams.get('t') || '');
  const page = h => { res.writeHead(200, {...SEC, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}); res.end(shell({title: 'New articles by email', desc: 'New articles by email', p: url.pathname, noindex: true, body: h})); };
  if (!s) return page('<h1>This link is not valid</h1><p>It may be old. You can sign up again at the bottom of any <a href="/blog">article</a>.</p>');
  if (req.method === 'POST') {
    if (stop) { run('UPDATE subscribers SET stopped_at=CURRENT_TIMESTAMP WHERE id=?', s.id); return page('<h1>Done. No more article emails.</h1><p>You will not get new articles by email any more. You can sign up again at any time on the <a href="/blog">blog</a>.</p>'); }
    run('UPDATE subscribers SET confirmed_at=COALESCE(confirmed_at,CURRENT_TIMESTAMP),stopped_at=NULL WHERE id=?', s.id);
    return page('<h1>Thank you. You are signed up.</h1><p>We will email you each new article from the Church Workers Academy blog.</p><p><a class="btn" href="/blog">Read the blog</a></p>');
  }
  page(stop ? `<h1>Stop getting new articles by email?</h1><form method="post" action="/subscribe/stop?t=${t}"><p><button class="btn">Yes, stop these emails</button></p></form>`
    : `<h1>Confirm your email</h1><p>Press the button to get new articles from the Church Workers Academy blog.</p><form method="post" action="/subscribe/confirm?t=${t}"><p><button class="btn">Yes, send me new articles</button></p></form>`);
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
    if (url.pathname === '/pastors' && (req.method === 'GET' || req.method === 'HEAD')) { res.writeHead(302, {...SEC, Location: '/' + url.search + '#pastors'}); return res.end(); } // a short address to share
    if (/^\/go\/[\w-]{8}$/.test(url.pathname) && (req.method === 'GET' || req.method === 'HEAD')) { // the personal link in a message to a Church (Admin > Leads)
      res.writeHead(302, {...SEC, Location: openLink(url.pathname.slice(4), req.method === 'GET' && isPerson(req) && hit('go:' + ipOf(req), 60, 3600e3)), 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex'}); return res.end();
    }
    if (url.pathname === '/unsubscribe' && (req.method === 'GET' || req.method === 'POST')) unsubscribe(req, res, url);
    else if ((url.pathname === '/subscribe/confirm' || url.pathname === '/subscribe/stop') && (req.method === 'GET' || req.method === 'POST')) blogMail(req, res, url);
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
  if (req.method === 'GET' && !/^\/(api\/|healthz)|\.(js|css|png|ico|webp|jpg|woff2?|svg|webmanifest)(\?|$)/.test(req.url)) recordRobot(req, req.url.split('?')[0], res.statusCode);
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
  ensureFreeCourse(); if (PROD) { freeChecksOn(); freeCheckpointsOn(); } freeV2(); freeAddCourses(); ensurePastorTrack(); ensureLevels(); tidyProgrammes(); ensureCourseNotes(); cmoAddCourses(); dipAddCourses(); updates2027(); await privacyAnalytics(); advAddCourses(); chlAddCourses(); smlAddCourses(); adoAddCourses(); exlAddCourses(); textFixes(); rules2026(); loadWritten(); practicumSetup(); ensureStructure(); ensureFirstPost();
  // the first time the site runs with this version, tell search engines about its main pages and articles
  if (setting('indexnow_seeded', '') !== BASE) { announce(['/', '/blog', '/programmes', ...publishedPosts(50).map(x => '/blog/' + x.slug)]); setSetting('indexnow_seeded', BASE); }
  startMailWorker(); startBackups();
  try { sweepPracticumVideos(); } catch {} setInterval(() => { try { sweepPracticumVideos(); } catch (e) { console.error('sweepPracticumVideos', e.message); } }, 6 * 3600e3).unref();
  closeEndedRuns(); setInterval(() => { try { closeEndedRuns(); } catch (e) { console.error('closeEndedRuns', e.message); } }, 3600e3).unref();
  backup(); setInterval(() => { backup(); }, 6 * 3600e3).unref(); startNudges(); pruneActivity(); setInterval(pruneActivity, 24 * 3600e3).unref();
  setInterval(() => { try { run('DELETE FROM tokens WHERE expires<?', Date.now() - 864e5); } catch {} }, 3600e3).unref();
  tidySearches(); pruneVisits(); forgetOld(); setInterval(() => { pruneVisits(); try { forgetOld(); } catch (e) { console.error('forgetOld', e.message); } }, 24 * 3600e3).unref();
  const daily = () => { try { pruneAnalytics(); } catch (e) { console.error('pruneAnalytics', e.message); } if (PROD) dailySearch(sitePaths).catch(e => console.error('dailySearch', e.message)); };
  setTimeout(daily, 90e3).unref(); setInterval(daily, 24 * 3600e3).unref();
  setInterval(() => { try { mailNewPosts(); } catch (e) { console.error('mailNewPosts', e.message); } }, 5 * 60e3).unref();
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
