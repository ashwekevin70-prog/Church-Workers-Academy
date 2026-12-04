// Load test: simulates a rush of students (sign up, log in, apply, pay, study).
//   npm run load                     300 students against a private test copy (nothing real is touched)
//   N=1000 CONC=200 npm run load     bigger rush
//   BASE_URL=https://staging.yourdomain.org N=200 node tests/load.mjs
//        runs against a running server. Use a STAGING copy, never the live school: it creates
//        real student accounts. Payments are skipped unless the server is in test mode.
//        Spreads fake client IPs with X-Forwarded-For, which only works if that server has TRUST_PROXY=1.
// Pass mark: no errors, and the 95th percentile of every step under P95_MS (default 3000).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const N = Number(process.env.N || 300), CONC = Number(process.env.CONC || 100), P95_MS = Number(process.env.P95_MS || 3000);
let base = process.env.BASE_URL || '', srv = null;
if (!base) {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-load-'));
  Object.assign(process.env, {TRUST_PROXY: '1', DEV_PAY: '1', SEED_SAMPLE: '1'});
  const {start} = await import('../server.js');
  srv = await start(0); base = 'http://127.0.0.1:' + srv.address().port;
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
}
const REMOTE = !!process.env.BASE_URL;

class Student {
  constructor(i) { this.i = i; this.cookie = ''; this.ip = `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`; this.email = `load${Date.now()}x${i}@example.org`; }
  async call(method, p, body) {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': this.ip}; if (this.cookie) h.cookie = this.cookie;
    if (body !== undefined) h['content-type'] = 'application/json';
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: body === undefined ? undefined : JSON.stringify(body)});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); if (m && m[1]) this.cookie = 'cwa=' + m[1]; }
    const ct = r.headers.get('content-type') || '';
    return {s: r.status, j: ct.includes('json') ? await r.json() : await r.text()};
  }
}

const pct = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
const results = [];
async function phase(name, items, fn) {
  const lat = [], errs = new Map(); let next = 0; const t0 = performance.now();
  await Promise.all(Array.from({length: Math.min(CONC, items.length)}, async () => {
    while (next < items.length) {
      const it = items[next++], t = performance.now();
      try { const r = await fn(it); if (r === false) continue; lat.push(performance.now() - t); }
      catch (e) { errs.set(e.message, (errs.get(e.message) || 0) + 1); }
    }
  }));
  const secs = (performance.now() - t0) / 1000; lat.sort((a, b) => a - b);
  const bad = [...errs.values()].reduce((a, b) => a + b, 0);
  results.push({name, ok: lat.length, bad, p50: pct(lat, 0.5), p95: pct(lat, 0.95), max: lat[lat.length - 1] || 0, rps: lat.length / secs, errs});
}
const expect = (r, ...codes) => { if (!codes.includes(r.s)) throw new Error(`HTTP ${r.s} ${JSON.stringify(r.j).slice(0, 80)}`); return r; };

const students = Array.from({length: N}, (_, i) => new Student(i + 1));
console.log(`Load test: ${N} students, ${CONC} at a time, ${REMOTE ? base : 'private test copy'}\n`);

await phase('1 Sign up', students, async s => expect(await s.call('POST', 'register', {name: 'Load Student ' + s.i, email: s.email, password: 'password123', consent: true}), 200));
await phase('2 Log in', students, async s => { s.cookie = ''; expect(await s.call('POST', 'login', {email: s.email, password: 'password123'}), 200); });

const progs = (await new Student(0).call('GET', 'programs')).j;
const prog = Array.isArray(progs) && (progs.find(p => p.auto_admit) || progs[0]);
if (!prog) { console.log('No programme found, skipping apply and pay.'); }
else {
  await phase('3 Apply', students, async s => { const r = expect(await s.call('POST', 'applications', {program_id: prog.id, role_text: 'Usher', testimony: 'To serve my church better', role_text: 'Usher', testimony: 'To serve my church better', church: 'Load Church', phone: '0800', pastor_name: 'Pastor Load', confirm: true}), 200); s.enr = r.j.enrollment_id; if (r.j.status !== 'approved') { s.enr = null; throw new Error('not auto-approved: ' + r.j.status); } });
  if (!REMOTE) await phase('4 Pay (test mode)', students.filter(s => s.enr), async s => { const p = expect(await s.call('POST', 'pay/start', {enrollment_id: s.enr}), 200); expect(await s.call('POST', 'pay/dev-confirm', {ref: p.j.ref}), 200); });
  else console.log('(Pay step skipped: needs a test-mode server.)\n');
  const paid = students.filter(s => s.enr);
  await phase('5 Study (3 page loads each)', paid, async s => { for (let k = 0; k < 3; k++) { expect(await s.call('GET', 'learn/courses'), 200); expect(await s.call('GET', 'programs'), 200); } });
}
await phase('6 Public pages (anonymous)', students, async s => { const r = await fetch(base + '/programmes', {headers: {'x-forwarded-for': s.ip}}); if (r.status !== 200) throw new Error('HTTP ' + r.status); await r.text(); });

const ms = x => (x < 10 ? x.toFixed(1) : Math.round(x)) + 'ms';
console.log('Step'.padEnd(30) + 'done'.padStart(6) + 'fail'.padStart(6) + 'median'.padStart(9) + 'p95'.padStart(9) + 'slowest'.padStart(9) + 'per sec'.padStart(9));
let pass = true;
for (const r of results) {
  const slow = r.p95 > P95_MS; if (r.bad || slow) pass = false;
  console.log(r.name.padEnd(30) + String(r.ok).padStart(6) + String(r.bad).padStart(6) + ms(r.p50).padStart(9) + ms(r.p95).padStart(9) + ms(r.max).padStart(9) + r.rps.toFixed(0).padStart(9) + (slow ? '  SLOW' : '') + (r.bad ? '  ERRORS' : ''));
  for (const [m, n] of r.errs) console.log(`    ${n} x ${m}`);
}
const mem = process.memoryUsage().rss / 1048576;
console.log(`\n${os.cpus().length} CPU cores here. ${REMOTE ? '' : 'Server memory about ' + Math.round(mem) + ' MB. '}Pass mark: no failures and p95 under ${P95_MS}ms.`);
console.log(pass ? 'RESULT: PASS' : 'RESULT: NEEDS ATTENTION');
if (srv) srv.close();
process.exit(pass ? 0 : 1);
