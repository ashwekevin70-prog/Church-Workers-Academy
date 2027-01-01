// v3.4.1: password hashing, the one place SQL is built from a variable, and a guard that makes every new interpolation get reviewed.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-sec-'));
process.env.TRUST_PROXY = '1';
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const {start} = await import('../server.js');
const {all, get, run} = await import('../lib/db.js');
const {hashPw, checkPw, needsRehash, parseHash} = await import('../lib/core.js');
const {recipients, scope} = await import('../lib/domain.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once

const legacy = async pw => { const s = crypto.randomBytes(16).toString('hex'); const k = await new Promise((ok, no) => crypto.scrypt(pw, s, 32, {N: 16384, r: 8, p: 1}, (e, d) => (e ? no(e) : ok(d)))); return s + ':' + k.toString('hex'); };

test('passwords are hashed with scrypt N=2^15, r=8, p=3, and the settings are stored with the hash', async () => {
  const h = await hashPw('correct horse battery'); const [tag, N, r, p, salt, hex] = h.split('$');
  assert.deepEqual([tag, +N, +r, +p], ['s1', 32768, 8, 3]); assert.match(salt, /^[0-9a-f]{32}$/); assert.match(hex, /^[0-9a-f]{64}$/);
  assert.equal(await checkPw('correct horse battery', h), true); assert.equal(await checkPw('wrong', h), false);
  assert.notEqual(await hashPw('same'), await hashPw('same'), 'a new salt each time');
  assert.equal(needsRehash(h), false);
});

test('an older hash still works and is marked for upgrade; damaged or oversized settings are refused, not run', async () => {
  const old = await legacy('old password'); assert.equal(await checkPw('old password', old), true); assert.equal(await checkPw('nope', old), false); assert.equal(needsRehash(old), true);
  const good = await hashPw('x'), [t, N, r, p, s, h] = good.split('$');
  for (const bad of [`${t}$1073741824$${r}$${p}$${s}$${h}`, `${t}$${N}$${r}$99$${s}$${h}`, `${t}$${N}$16$${p}$${s}$${h}`, `${t}$16385$${r}$${p}$${s}$${h}`, `${t}$${N}$${r}$${p}$${s}$zz`, `${t}$${N}$${r}$${p}$${s}`, '', 'x', null, undefined, 42]) {
    assert.equal(parseHash(bad), null, 'refused: ' + bad); assert.equal(await checkPw('x', bad), false);
  }
  assert.equal(needsRehash(`s1$16384$8$1$${s}$${h}`), true, 'lighter settings are upgraded');
});

test('a student with an older hash can log in once, and the hash is upgraded', async () => {
  run("INSERT INTO users(name,email,pass,role,email_verified,consent_at) VALUES('Old Hash','oldhash@t.org',?,'student',1,CURRENT_TIMESTAMP)", await legacy('password123'));
  const login = pw => fetch(base + '/api/login', {method: 'POST', headers: {'x-cwa': '1', 'x-form-ms': '60000', 'content-type': 'application/json', 'x-forwarded-for': '10.20.0.1'}, body: JSON.stringify({email: 'oldhash@t.org', password: pw})});
  assert.equal((await login('wrong-password')).status, 401); assert.ok(!get("SELECT pass FROM users WHERE email='oldhash@t.org'").pass.startsWith('s1$'), 'a failed login upgrades nothing');
  assert.equal((await login('password123')).status, 200);
  const now = get("SELECT pass FROM users WHERE email='oldhash@t.org'").pass; assert.ok(now.startsWith('s1$32768$8$3$')); assert.equal(await checkPw('password123', now), true);
  assert.equal((await login('password123')).status, 200, 'and the next login works');
});

test('who gets an announcement can only be narrowed by fixed branches, never by the caller', () => {
  const vs = ["students' OR 1=1 --", "'; DROP TABLE users; --", 'all', 'students', 'alumni', 'program', '', null, undefined, {toString: () => "x') OR ('1'='1"}];
  const ids = all('SELECT id FROM users').map(u => u.id), ok = new Set(all('SELECT id FROM users WHERE active=1 AND email_verified=1 AND email_optin=1').map(u => u.id));
  for (const a of vs) for (const prog of [1, "1; DROP TABLE users", "1 OR 1=1", null]) {
    const rows = recipients(a, prog); assert.ok(Array.isArray(rows)); assert.ok(rows.every(u => ok.has(u.id)), 'never more than active, verified, opted-in users: ' + String(a));
  }
  assert.deepEqual(all('SELECT id FROM users').map(u => u.id), ids, 'no table was touched');
  assert.equal(scope({role: 'lecturer', id: 1}, 'p.id').includes(';'), false);
  for (const u of [{role: 'admin'}, {role: 'director'}]) assert.equal(scope(u, 'p.id'), '');
});

// Every place the code builds SQL with a ${...} must be on this list, which a person has read and found safe: a fixed word, a fixed
// column list, a number the code makes itself, or a value passed through scope() (whole numbers only). A new interpolation fails this
// test until someone reviews it and adds it here. Values that come from a person go in ? placeholders, never in ${...}.
const ALLOWED = new Set([
  // the visitors page: days is one of 7, 30, 90 or 365, and w and from are built only from it
  'routes/visits.js :: w', 'routes/visits.js :: from',
  "lib/backup.js :: okOnly ? 'AND ok=1' : ''",
  "lib/backup.js :: t",
  "lib/db.js :: String(dest).replace(/'/g, \"''\")",
  "lib/core.js :: COLS",
  "lib/db.js :: i + 1",
  "lib/db.js :: path.join(ROOT, 'backups', 'pre-migration-' + Date.now() + '.db').replace(/'/g, \"''\")",
  "lib/domain.js :: base",
  "lib/push.js :: userIds.map(Number).join(',') || 0",
  "routes/auth.js :: boardWhere",
  "routes/director.js :: kinds.map(() => '?').join(',')",
  "routes/director.js :: since ? \" AND substr(paid_at,1,10) >= date('now', ?)\" : ''",
  "routes/extras.js :: f.replace(/'/g, \"''\")",
  "routes/extras.js :: scope(c.u, 'p.id')",
  "routes/growth.js :: c.u.role === 'admin' ? '' : ' AND (e.mentor_id=? OR e.program_id IN (SELECT program_id FROM staff_programs WHERE user_id=?))'",
  "routes/staff.js :: ids.map(() => '?').join(',')", // intake scholarship for chosen students: placeholders only
  "routes/staff.js :: prog ? ' AND program_id=?' : ''", // a fixed condition with a placeholder
  "routes/staff.js :: done ? 'DESC' : 'ASC'",
  "routes/staff.js :: done ? 'NOT ' : ''",
  "routes/staff.js :: sc",
  "routes/staff.js :: scope(c.u, 'a.program_id')",
  "routes/staff.js :: scope(c.u, 'e.program_id')",
  "routes/staff.js :: scope(c.u, 'p.id')",
  "routes/staff.js :: scope(u, 'e.program_id')",
  "routes/student.js :: boardWhere",
  "routes/checks.js :: has",
  "routes/checks.js :: from",
  "routes/checks.js :: st === 'replied' ? has : notHas",
  // the lead finder: a fixed list of columns, a fixed filter with ? for each country, and a fixed condition
  "lib/leads.js :: FIELDS.join(',')",
  "lib/leads.js :: FIELDS.map(() => '?').join(',')",
  "lib/leads.js :: w",
  "routes/leads.js :: DUE",
  "lib/churchlist.js :: w", // built only from fixed pieces, with ? for the country, city and kind
]);
const files = [...fs.readdirSync(path.join(ROOT, 'lib')).filter(f => f.endsWith('.js')).map(f => 'lib/' + f), ...fs.readdirSync(path.join(ROOT, 'routes')).filter(f => f.endsWith('.js')).map(f => 'routes/' + f), 'server.js'];
const SQL = /^\s*(SELECT|INSERT|UPDATE|DELETE|WITH|PRAGMA|VACUUM|ATTACH|CREATE|ALTER|DROP)\b/; // a template that starts like a statement
function interpolations() {
  const found = new Set();
  for (const f of files) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const m of src.matchAll(/`((?:[^`\\]|\\.)*)`/gs)) { if (!m[1].includes('${') || !SQL.test(m[1])) continue; for (const e of m[1].matchAll(/\$\{([^}]*)\}/g)) found.add(`${f} :: ${e[1].replace(/\s+/g, ' ').trim()}`); }
  }
  return found;
}
test('every SQL interpolation in the code has been reviewed', () => {
  const found = interpolations();
  if (process.env.PRINT_ALLOWED) { fs.writeFileSync(process.env.PRINT_ALLOWED, JSON.stringify([...found].sort())); return; }
  const added = [...found].filter(x => !ALLOWED.has(x)), gone = [...ALLOWED].filter(x => !found.has(x));
  assert.deepEqual(added, [], 'New SQL interpolation. Use ? placeholders for anything a person can influence; if this one is safe, add it to ALLOWED after review.');
  assert.deepEqual(gone, [], 'These reviewed interpolations no longer exist. Remove them from ALLOWED so the list stays honest.');
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
