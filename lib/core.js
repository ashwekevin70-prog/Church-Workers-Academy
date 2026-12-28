import {pitch} from './words.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {get, all, run} from './db.js';

export class HttpError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
export class Raw { constructor(o) { Object.assign(this, {status: 200, headers: {}}, o); } }
export const bad = (m, c = 400) => { throw new HttpError(c, m); };

export const PROD = process.env.NODE_ENV === 'production';
export const SECRET = process.env.APP_SECRET || 'dev-secret-change-me';
export const BASE = (process.env.BASE_URL || 'http://localhost:' + (process.env.PORT || 3000)).replace(/\/$/, '');
export const SECURE = PROD || BASE.startsWith('https');
// What a programme page shows "at a glance". Entry, assessment and award come from the programme's real settings
// unless the admin has written their own wording; who it is for and what students learn are only shown when written.
export function programFacts(p) {
  const pass = p.pass_mark || 85, lines = s => String(s || '').split(/\n+/).map(x => x.replace(/^\s*[-*\u2022]\s*/, '').trim()).filter(Boolean);
  const entry = [String(p.entry || '').trim() || (p.prereq ? `You must have completed the ${p.prereq} first.` : 'No earlier programme is needed.'), p.require_docs ? 'Upload your credentials with your application.' : ''].filter(Boolean).join(' ');
  const assessment = String(p.assessment || '').trim() || (p.grading === 'exam_only' ? `Each course ends with a digital exam, marked at once. You pass a course with ${pass}% or more.` : `Each course is marked out of 100: assignments 40 marks and the exam 60 marks. You pass a course with ${pass}% or more.`);
  const award = String(p.award || '').trim() || `${p.cert_kind === 'attendance' ? 'A certificate of attendance' : 'A certificate of completion'} for the ${p.title}, with a serial number anyone can check on our Verify page${p.grading === 'exam_only' ? '' : ', and a transcript of your grades'}.`;
  return {pitch: pitch(p.title), audience: String(p.audience || '').trim(), outcomes: lines(p.outcomes), entry, assessment, award};
}
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
export const v = (x, n = 500) => (x == null ? '' : String(x).normalize('NFC').trim().slice(0, n));
// What to call a person: the name they chose, else the first word of their full name.
export const callName = u => { const k = String((u && u.known_as) || '').trim(); return k || String((u && u.name) || '').trim().split(/\s+/)[0]; };
export const isEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e || '') && e.length <= 200;
export const isUrl = u => /^https:\/\/[^\s]+$/i.test(u || '') && u.length <= 600;
// Prices are kept in whole US dollars. Paystack charges the card in dollars and the student's bank converts from their own currency.
export const CURRENCY = 'USD';
export const money = n => { const x = Number(n || 0); return (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', {maximumFractionDigits: 2}); };
export const now = () => new Date().toISOString();
export const rid = n => crypto.randomBytes(n).toString('hex');
export const sha = s => crypto.createHash('sha256').update(s).digest('hex');
export const intOr = (x, d, lo = 0, hi = 1e9) => { const n = Math.round(Number(x)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

export const setting = (k, d = '') => { const r = get('SELECT value FROM settings WHERE key=?', k); return r ? r.value : d; };
export const setSetting = (k, val) => run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(val));
export const audit = (actor, action, target = '', detail = '') => run('INSERT INTO audit(actor_id,action,target,detail) VALUES(?,?,?,?)', actor || 0, action, String(target), v(detail, 1000));

// ---------- passwords (async so thousands of logins do not block the server) ----------
// Password hashing: scrypt. OWASP lists N=2^15, r=8, p=3 as equal in strength to N=2^17, r=8, p=1, with a quarter of the memory
// (32 MB, not 128 MB), which matters when hundreds of students log in on the first day of an intake. The settings travel with each
// hash ("s1$N$r$p$salt$hash"), so they can be raised later; an older hash ("salt:hash", N=2^14, p=1) still works and is upgraded at the
// student's next successful login.
const SCRYPT = {N: 32768, r: 8, p: 3};
// Password checks share Node's small pool of worker threads with page compression and file reads. Left alone, a rush of
// sign-ins (or someone guessing passwords from many addresses) fills every thread and signed-in students wait up to a minute
// for ordinary pages. So only a few checks run at once, the rest wait their turn, and when the line is already long the
// newcomer is told at once to try again shortly, instead of everyone waiting.
const PW_RUN = Math.max(1, Number(process.env.PW_CONCURRENCY) || 2), PW_QUEUE = Math.max(1, Number(process.env.PW_QUEUE_MAX) || 60);
let pwBusy = 0; const pwWait = [];
const pwDone = () => { pwBusy--; const n = pwWait.shift(); if (n) { pwBusy++; n(); } };
export const pwLoad = () => ({running: pwBusy, waiting: pwWait.length});
const scryptRaw = (pw, salt, P) => new Promise((ok, no) => crypto.scrypt(pw, salt, 32, {N: P.N, r: P.r, p: P.p, maxmem: 256 * 1024 * 1024}, (e, k) => (e ? no(e) : ok(k))));
async function scryptA(pw, salt, P = SCRYPT) {
  if (pwBusy >= PW_RUN) {
    if (pwWait.length >= PW_QUEUE) bad('The site is very busy right now. Please wait a minute and try again.', 503);
    await new Promise(r => pwWait.push(r));
  } else pwBusy++;
  try { return await scryptRaw(pw, salt, P); } finally { pwDone(); }
}
export async function hashPw(pw) { const s = rid(16); return `s1$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${s}$${(await scryptA(pw, s)).toString('hex')}`; }
// reads a stored hash; refuses settings outside a safe range, so a damaged or tampered value cannot ask the server for huge memory
export function parseHash(stored) {
  if (typeof stored !== 'string') return null;
  if (stored.startsWith('s1$')) {
    const [, N, r, p, s, h] = stored.split('$'), P = {N: +N, r: +r, p: +p};
    if (!(P.N >= 16384 && P.N <= 131072 && (P.N & (P.N - 1)) === 0 && P.r === 8 && P.p >= 1 && P.p <= 8 && s && /^[0-9a-f]+$/.test(s) && /^[0-9a-f]{64}$/.test(h || ''))) return null;
    return {P, s, h};
  }
  if (stored.includes(':')) { const [s, h] = stored.split(':'); return s && /^[0-9a-f]+$/.test(h || '') ? {P: {N: 16384, r: 8, p: 1}, s, h, legacy: true} : null; }
  return null;
}
export async function checkPw(pw, stored) {
  const x = parseHash(stored); if (!x) return false;
  const a = await scryptA(pw, x.s, x.P), b = Buffer.from(x.h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const needsRehash = stored => { const x = parseHash(stored); return !!x && (x.legacy || x.P.N !== SCRYPT.N || x.P.r !== SCRYPT.r || x.P.p !== SCRYPT.p); };

// ---------- sessions (cookie, revocable through token_ver) ----------
const hmac = a => crypto.createHmac('sha256', SECRET).update(a).digest('base64url');
const TTL = {admin: 8 * 3600e3, lecturer: 24 * 3600e3, student: 7 * 864e5};
export const sign = u => { const a = Buffer.from(JSON.stringify({id: u.id, tv: u.token_ver || 0, exp: Date.now() + (TTL[u.role] || TTL.student)})).toString('base64url'); return a + '.' + hmac(a); };
export const cookieFor = (tok, role) => `cwa=${tok}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor((TTL[role] || TTL.student) / 1000)}${SECURE ? '; Secure' : ''}`;
export const clearCookie = () => `cwa=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${SECURE ? '; Secure' : ''}`;
const UC = new Map();
export const dropUser = id => UC.delete(id);
const COLS = 'id,name,email,role,email_verified,token_ver,phone,country,church,bio,email_optin,board_seen,totp_on,active,preview_of';
export function authUser(req) {
  const m = /(?:^|;\s*)cwa=([^;]+)/.exec(req.headers.cookie || ''); if (!m) return null;
  const [a, s] = m[1].split('.'); if (!a || !s) return null;
  const ok = hmac(a); if (s.length !== ok.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(ok))) return null;
  let p; try { p = JSON.parse(Buffer.from(a, 'base64url')); } catch { return null; }
  if (!p.exp || p.exp < Date.now()) return null;
  let c = UC.get(p.id);
  if (!c || Date.now() - c.t > 10000) { c = {u: get(`SELECT ${COLS} FROM users WHERE id=?`, p.id), t: Date.now()}; UC.set(p.id, c); if (UC.size > 20000) UC.clear(); }
  const u = c.u; return !u || !u.active || u.token_ver !== p.tv ? null : u;
}
export const unsubSig = id => crypto.createHmac('sha256', SECRET).update('unsub:' + id).digest('base64url').slice(0, 22);
export const unsubLink = id => `${BASE}/unsubscribe?u=${id}&t=${unsubSig(id)}`;
export const makeToken = (userId, kind, ttl) => { const t = rid(32); run('INSERT INTO tokens(user_id,kind,hash,expires) VALUES(?,?,?,?)', userId, kind, sha(t), Date.now() + ttl); return t; };
export function useToken(t, kind) {
  const r = get('SELECT * FROM tokens WHERE hash=? AND kind=?', sha(String(t || '')), kind);
  if (!r || r.used || r.expires < Date.now()) bad('This link has expired or was already used', 400);
  run('UPDATE tokens SET used=1 WHERE id=?', r.id); return r.user_id;
}

// ---------- rate limiting ----------
const RL = new Map();
// The visitor's address. The LEFT end of X-Forwarded-For is whatever the browser sent, so anyone could fake it and dodge every
// rate limit. Each proxy adds the address it saw to the RIGHT end, so with TRUST_PROXY=N (N proxies in front, default 1) we read the
// N-th entry from the right. TRUST_PROXY=cloudflare reads Cloudflare's own header instead; then let only Cloudflare reach the server.
export const ipOf = req => {
  const tp = process.env.TRUST_PROXY, sock = req.socket.remoteAddress || 'x';
  if (!tp || tp === '0') return sock;
  if (tp === 'cloudflare') return String(req.headers['cf-connecting-ip'] || '').trim() || sock;
  const hops = Math.max(1, parseInt(tp, 10) || 1), list = String(req.headers['x-forwarded-for'] || '').split(',').map(s => s.trim()).filter(Boolean);
  return list[list.length - hops] || sock;
};
export function hit(key, max, ms) {
  const n = Date.now(); let e = RL.get(key);
  if (!e || n > e.r) { e = {c: 0, r: n + ms}; RL.set(key, e); }
  return ++e.c <= max;
}
// Spam guard for public forms. The page sends how long the form was open and whether the hidden trap field was filled.
// A robot that fills every field, sends the form in under two seconds, or posts without the page at all is turned away.
export function botCheck(c, minMs = 2000) {
  const h = c.req.headers, ms = Number(h['x-form-ms']);
  if (h['x-form-hp']) bad('We could not send this. Please refresh the page and try again.');
  if (!(ms >= minMs)) bad('That was very quick. Please check your details and send again.');
}
// Automatic emails sent because of a public form (acknowledgements, password resets...) are limited: 5 an hour and 12 a day
// to any one address, and 1,000 an hour in all. Plenty for a real person (several password resets, an application and a
// question in one day), but someone typing another person's address cannot flood their inbox or harm our sending name.
export const mailOk = email => { const k = 'mo:' + String(email || '').toLowerCase(); return hit(k + ':h', 5, 3600e3) && hit(k + ':d', 12, 86400e3) && hit('mo:*', 1000, 3600e3); };
export function throttle(key, max, ms) { if (!hit(key, max, ms)) bad('Too many attempts. Please wait a few minutes and try again.', 429); }
export const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
export const require2fa = () => process.env.REQUIRE_2FA === '1' || (PROD && process.env.REQUIRE_2FA !== '0');
// The admin sign-in lives at a secret address that is never linked anywhere.
export function adminPath() {
  const e = (process.env.ADMIN_PATH || '').replace(/^\/+|\/+$/g, '');
  if (/^[A-Za-z0-9_-]{8,60}$/.test(e)) return e;
  let s = setting('admin_path'); if (!s) { s = 'x' + rid(7); setSetting('admin_path', s); } return s;
}
export const adminPathLocked = () => /^[A-Za-z0-9_-]{8,60}$/.test((process.env.ADMIN_PATH || '').replace(/^\/+|\/+$/g, ''));
setInterval(() => { const n = Date.now(); for (const [k, e] of RL) if (n > e.r) RL.delete(k); }, 60000).unref();

// ---------- two-step login (TOTP, RFC 6238) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export const b32enc = buf => { let b = '', o = ''; for (const x of buf) b += x.toString(2).padStart(8, '0'); for (let i = 0; i < b.length; i += 5) o += B32[parseInt(b.slice(i, i + 5).padEnd(5, '0'), 2)]; return o; };
export const b32dec = s => { let b = ''; for (const c of s.replace(/=+$/, '').toUpperCase()) b += B32.indexOf(c).toString(2).padStart(5, '0'); const o = []; for (let i = 0; i + 8 <= b.length; i += 8) o.push(parseInt(b.slice(i, i + 8), 2)); return Buffer.from(o); };
export function totp(sec, t = Date.now(), digits = 6) {
  const c = Buffer.alloc(8); c.writeBigUInt64BE(BigInt(Math.floor(t / 30000)));
  const h = crypto.createHmac('sha1', b32dec(sec)).update(c).digest(), o = h[19] & 15;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, '0');
}
export const totpOk = (sec, code) => [-1, 0, 1].some(d => totp(sec, Date.now() + d * 30000) === String(code || '').trim());
// Like totpOk, but a code is good only once: it gives the time step that matched (to be saved), or 0 if the code is wrong
// or was already used. Someone who sees a code over a shoulder or through a fake page cannot sign in with it again.
export const totpStep = (sec, code, last = 0) => { const k = String(code || '').trim(), now = Math.floor(Date.now() / 30000); if (!/^\d{6}$/.test(k)) return 0; for (const d of [-1, 0, 1]) if (now + d > (last || 0) && totp(sec, (now + d) * 30000) === k) return now + d; return 0; };

// ---------- uploads ----------
export function saveStream(req, dest, max) {
  return new Promise((ok, no) => {
    const tmp = dest + '.part', ws = fs.createWriteStream(tmp); let n = 0, dead = false;
    req.on('data', c => { n += c.length; if (n > max && !dead) { dead = true; ws.destroy(); fs.unlink(tmp, () => {}); no(new HttpError(413, 'That file is too large')); req.resume(); } });
    req.pipe(ws);
    ws.on('finish', () => { if (!dead) { fs.renameSync(tmp, dest); ok(n); } });
    ws.on('error', e => { if (!dead) no(e); });
    // a phone that loses signal mid-upload: without this the request waits forever and a half-written .part file stays on disk
    req.on('close', () => { if (!req.complete && !dead) { dead = true; ws.destroy(); fs.unlink(tmp, () => {}); no(new HttpError(400, 'The upload was interrupted. Please try again.')); } });
  });
}
export function sniff(file) {
  const b = Buffer.alloc(8), fd = fs.openSync(file, 'r'); fs.readSync(fd, b, 0, 8, 0); fs.closeSync(fd);
  if (b.slice(0, 4).toString() === '%PDF') return 'pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.slice(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'png';
  return '';
}
export const csvCell = x => { let s = String(x ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
export const toCsv = (head, rows) => head.join(',') + '\n' + rows.map(r => r.map(csvCell).join(',')).join('\n');

// A route must say who may use it. A typo or a forgotten argument stops the server from starting,
// instead of silently making an endpoint open to everyone or to any signed-in user.
export const ROLES = ['student', 'lecturer', 'director', 'admin'];
export function checkRoute(method, pat, roles, h) {
  const name = `${method} ${pat}`;
  if (!['GET', 'POST', 'PUT', 'DELETE'].includes(method)) throw new Error(`Route ${name}: unknown method`);
  if (typeof h !== 'function') throw new Error(`Route ${name}: the handler is missing (is the roles argument missing?)`);
  const ok = roles === null || roles === 'any' || (Array.isArray(roles) && roles.length > 0 && roles.every(x => ROLES.includes(x)));
  if (!ok) throw new Error(`Route ${name}: roles must be null (public), 'any' (signed in) or a list of ${ROLES.join('/')}`);
}
