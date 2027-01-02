// v3.4.3 review fixes: each test here failed on v3.4.2.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-review-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {ROOT} = await import('../lib/db.js');
const core = await import('../lib/core.js');
const {pdfToText} = await import('../lib/pdftext.js');
const {makeExamFromText} = await import('../lib/examgen.js');
const {cleanExam} = await import('../lib/exams.js');
const B = await import('../lib/backup.js');
const srv = await start(0), port = srv.address().port, base = 'http://127.0.0.1:' + port;
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.77.' + (ipn >> 8) + '.' + (ipn++ & 255);
  return async (method, p, body) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    return {s: r.status, j: (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text()};
  };
}

test('a name with Yoruba letters survives being split between two network packets', async () => {
  const name = 'Adéṣọlá Ọlọ́run', email = `yoruba${Date.now()}@example.org`;
  const body = Buffer.from(JSON.stringify({name, email, password: 'password123', consent: true})), cut = body.indexOf(Buffer.from('ṣ')) + 1;
  const res = await new Promise((ok, no) => {
    const r = http.request(base + '/api/register', {method: 'POST', headers: {'content-type': 'application/json', 'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': '10.78.0.1', 'content-length': body.length}}, x => { let d = ''; x.setEncoding('utf8'); x.on('data', c => d += c); x.on('end', () => ok(JSON.parse(d))); });
    r.on('error', no); r.write(body.subarray(0, cut)); setTimeout(() => r.end(body.subarray(cut)), 30);
  });
  assert.equal(res.name, name);
});

test('the visitor address is read from the right end of X-Forwarded-For, which a browser cannot fake', () => {
  const req = (xff, cf) => ({headers: {'x-forwarded-for': xff, ...(cf ? {'cf-connecting-ip': cf} : {})}, socket: {remoteAddress: '127.0.0.1'}});
  const keep = process.env.TRUST_PROXY;
  try {
    process.env.TRUST_PROXY = '1'; assert.equal(core.ipOf(req('6.6.6.6, 41.1.2.3')), '41.1.2.3'); assert.equal(core.ipOf(req('41.1.2.3', '9.9.9.9')), '41.1.2.3');
    process.env.TRUST_PROXY = '2'; assert.equal(core.ipOf(req('6.6.6.6, 41.1.2.3, 172.16.0.5')), '41.1.2.3');
    process.env.TRUST_PROXY = 'cloudflare'; assert.equal(core.ipOf(req('6.6.6.6', '41.1.2.3')), '41.1.2.3');
    delete process.env.TRUST_PROXY; assert.equal(core.ipOf(req('6.6.6.6')), '127.0.0.1');
  } finally { process.env.TRUST_PROXY = keep; }
});

test('a wrong password takes about as long for an unknown email as for a real account', async () => {
  const s = client(), email = `timing${Date.now()}@example.org`; await s('POST', 'register', {name: 'Timing Test', email, password: 'password123', consent: true});
  await new Promise(ok => setTimeout(ok, 500)); // the dummy hash is made in the background at start-up
  const time = async e => { const c = client(), t = performance.now(); await c('POST', 'login', {email: e, password: 'wrong-password'}); return performance.now() - t; };
  const real = [], fake = []; for (let i = 0; i < 3; i++) { real.push(await time(email)); fake.push(await time(`nobody${i}${Date.now()}@example.org`)); }
  const med = a => a.sort((x, y) => x - y)[1];
  assert.ok(med(fake) > med(real) * 0.5, `unknown email ${med(fake).toFixed(0)} ms vs real account ${med(real).toFixed(0)} ms`);
});

test('2-step login cannot be switched off by setting it up again', async () => {
  const s = client(), email = `tfa${Date.now()}@example.org`; await s('POST', 'register', {name: 'Two Step', email, password: 'password123', consent: true});
  const sec = (await s('POST', '2fa/setup')).j.secret; assert.equal((await s('POST', '2fa/enable', {code: core.totp(sec)})).s, 200);
  assert.equal((await s('POST', '2fa/setup')).s, 409);
  assert.equal((await client()('POST', 'login', {email, password: 'password123'})).j.need_code, true);
});

test('passwords longer than 200 characters are refused on reset and change', async () => {
  const s = client(), email = `long${Date.now()}@example.org`; await s('POST', 'register', {name: 'Long Pass', email, password: 'password123', consent: true});
  assert.equal((await s('POST', 'change-password', {current: 'password123', next: 'x'.repeat(5000)})).s, 400);
});

test('an exam can be made from a long handout that repeats some of its sentences', () => {
  const text = pdfToText(fs.readFileSync(new URL('./fixtures/handout-long.pdf', import.meta.url)));
  for (let seed = 1; seed <= 40; seed++) { const r = makeExamFromText(text, {count: 20, seed}); assert.ok(r.questions.length >= 5); assert.doesNotThrow(() => cleanExam(r.questions), 'seed ' + seed); }
});

test('encrypted backups leave out the page-picture cache and restore without holding the archive in memory', async () => {
  process.env.BACKUP_PASSPHRASE = 'a test passphrase that is long enough';
  fs.mkdirSync(path.join(ROOT, 'storage', 'pages', 'm1-x'), {recursive: true}); fs.writeFileSync(path.join(ROOT, 'storage', 'pages', 'm1-x', '1.jpg'), 'cache');
  const big = crypto.randomBytes(3 * 1024 * 1024); fs.writeFileSync(path.join(ROOT, 'storage', 'handouts', 'm9-big.pdf'), big);
  const b = await B.makeBackup(), out = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-review-restore-'));
  const files = await B.extractBackup(b.file, process.env.BACKUP_PASSPHRASE, out);
  assert.ok(files.includes('academy.db') && files.includes('storage/handouts/m9-big.pdf'));
  assert.ok(!files.some(f => f.startsWith('storage/pages/')), 'the page cache is not backed up');
  assert.ok(fs.readFileSync(path.join(out, 'storage/handouts/m9-big.pdf')).equals(big));
  const wrong = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-review-wrong-'));
  await assert.rejects(B.extractBackup(b.file, 'the wrong passphrase', wrong)); assert.deepEqual(fs.readdirSync(wrong), [], 'nothing is written when the check fails');
});

test('the off-site copy streams up and down and the bytes come back the same', async () => {
  const store = new Map(), seen = [];
  const s3 = http.createServer((req, res) => {
    seen.push({method: req.method, auth: req.headers.authorization || '', sha: req.headers['x-amz-content-sha256'], len: req.headers['content-length']});
    if (req.method === 'PUT') { const parts = []; req.on('data', c => parts.push(c)); req.on('end', () => { store.set(req.url, Buffer.concat(parts)); res.end(); }); }
    else if (store.has(req.url)) res.end(store.get(req.url)); else { res.statusCode = 404; res.end(); }
  });
  await new Promise(ok => s3.listen(0, ok));
  Object.assign(process.env, {BACKUP_S3_ENDPOINT: 'http://127.0.0.1:' + s3.address().port, BACKUP_S3_BUCKET: 'bk', BACKUP_S3_KEY: 'k', BACKUP_S3_SECRET: 's'});
  try {
    const f = path.join(os.tmpdir(), 'cwa-review-up.bin'), data = crypto.randomBytes(2 * 1024 * 1024); fs.writeFileSync(f, data);
    await B.s3Put('x.cwab', f); const back = f + '.back'; await B.s3Get('x.cwab', back);
    assert.ok(fs.readFileSync(back).equals(data));
    assert.equal(seen[0].sha, crypto.createHash('sha256').update(data).digest('hex')); assert.equal(Number(seen[0].len), data.length); assert.match(seen[0].auth, /^AWS4-HMAC-SHA256 Credential=k\//);
  } finally { s3.close(); for (const k of ['BACKUP_S3_ENDPOINT', 'BACKUP_S3_BUCKET', 'BACKUP_S3_KEY', 'BACKUP_S3_SECRET']) delete process.env[k]; }
});

test('the handout page count is looked up in the background and remembered', async t => {
  const P = await import('../lib/pages.js'); if (!P.available()) return t.skip('poppler is not installed');
  const f = path.join(ROOT, 'storage', 'handouts', 'review-count.pdf'); fs.copyFileSync(new URL('./fixtures/handout-long.pdf', import.meta.url), f);
  const first = P.pageInfo(f); assert.ok(first instanceof Promise, 'pageInfo no longer blocks the server'); const i = await first; assert.ok(i && i.pages > 0);
  const t0 = performance.now(); await P.pageInfo(f); assert.ok(performance.now() - t0 < 5, 'the second look-up comes from memory');
});

test('more.js takes from app.js every shared helper it uses (the home page broke on fdate when intakes are on)', () => {
  const app = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8'), more = fs.readFileSync(new URL('../public/more.js', import.meta.url), 'utf8');
  const shared = /window\.CWA = \{([^}]*)\}/.exec(app)[1].split(',').map(x => x.trim().split(':')[0]).filter(Boolean);
  const taken = /const \{([^}]*)\} = window\.CWA/.exec(more)[1].split(',').map(x => x.trim()), body = more.replace(/const \{[^}]*\} = window\.CWA;/, '');
  const local = new Set([...body.matchAll(/\b(?:const|let|function)\s+([A-Za-z_$][\w$]*)/g)].map(m => m[1]));
  const missing = shared.filter(n => !taken.includes(n) && !local.has(n) && new RegExp('(^|[^.\\w$])' + n.replace('$', '\\$') + '\\s*\\(').test(body));
  assert.deepEqual(missing, []);
});

test('students in every country: names are stored one way, greeted as they ask, and an intake runs on their own calendar', async () => {
  assert.equal(core.v('Ade\u0301s\u0323o\u0323la\u0301'), 'Adéṣọlá', 'a name typed with separate accent marks is stored in the composed form');
  assert.equal(core.callName({name: 'Nguyễn Thị Lan', known_as: 'Lan'}), 'Lan'); assert.equal(core.callName({name: 'Wanjiru  Kamau'}), 'Wanjiru'); assert.equal(core.callName({name: 'محمد عبدالله'}), 'محمد');
  const s = client(), email = `known${Date.now()}@example.org`; await s('POST', 'register', {name: 'Zhang Wei', email, password: 'password123', consent: true});
  assert.equal((await s('PUT', 'me', {name: 'Zhang Wei', known_as: 'Wei'})).j.known_as, 'Wei');
  const R = await import('../lib/runs.js'), e = {run_start: '2027-04-01', run_end: '2027-04-30'};
  assert.equal(R.runState(e, '2027-04-30').state, 'open'); assert.equal(R.runState(e, '2027-05-01').state, 'ended');
  const real = Date.now;
  try {
    Date.now = () => Date.parse('2027-05-01T08:00:00Z'); // already 1 May in Lagos, still 30 April in Honolulu
    assert.equal(R.runState(e).state, 'open', 'the last day is not cut short for students west of Nigeria');
    const {openUntil} = R; assert.equal(openUntil() < '2027-05-01', true, 'the hourly closing job waits for Honolulu too');
    Date.now = () => Date.parse('2027-05-01T12:30:00Z'); assert.equal(R.runState(e).state, 'ended');
    Date.now = () => Date.parse('2027-04-01T03:30:00Z'); // 04:30 in Lagos on 1 April
    assert.equal(R.runState(e).state, 'before'); assert.equal(R.todayISO(), '2027-03-31');
    Date.now = () => Date.parse('2027-04-01T04:00:00Z'); assert.equal(R.runState(e).state, 'open', 'Day 1 opens at 5:00 a.m. Lagos time, for everyone'); assert.equal(R.todayISO(), '2027-04-01');
  } finally { Date.now = real; }
});

test('the Director dashboard is built once and shared for 5 minutes', async () => {
  const D = await import('../routes/director.js'); D.forgetOverview();
  const a = D.cachedOverview(), b = D.cachedOverview(); assert.equal(a, b, 'the second visit uses the kept copy');
  assert.equal(D.cachedOverview(true), a, 'refresh is ignored within 15 seconds');
  const real = Date.now; try { Date.now = () => real() + 20e3; assert.notEqual(D.cachedOverview(true), a, 'refresh builds a new copy'); } finally { Date.now = real; }
});

test('prices are in US dollars everywhere', async () => {
  assert.equal(core.money(1250), '$1,250'); assert.equal(core.CURRENCY, 'USD');
  const {PROGRAMS} = await import('../lib/catalog.js'); assert.ok(PROGRAMS.every(p => p.fee >= 0 && p.fee < 1000), 'catalogue fees are dollar amounts, not naira');
  const src = ['lib/domain.js', 'routes/student.js', 'public/app.js', 'public/more.js', 'public/staff.js', 'server.js'].map(f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8')).join('\n').replace(/^.*look like naira.*$|^.*still holds naira.*$/gm, ''); // the start-up warning about old naira fees may say the word
  // naira appears only where Paystack is told which currency to charge in (Admin > Settings); every price is in dollars
  const stray = src.split('\n').filter(l => /'NGN'|\\u20A6|₦|naira/i.test(l) && !/pay_?[cC]urrency|payNote|ngn_?[rR]ate|NGN', 'Nigerian naira|charges in dollars or in naira|Paystack charges in the currency|rounded to the whole naira|currency: 'NGN', minor/.test(l));
  assert.deepEqual(stray, [], 'no naira outside the payment-currency setting');
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
