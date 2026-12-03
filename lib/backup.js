// Daily encrypted backups, copied off the server, with a weekly restore test.
//
// What is backed up: the whole database (a consistent snapshot) and every uploaded file under storage/.
// The archive is compressed and then encrypted with AES-256-GCM. The key comes from BACKUP_PASSPHRASE (scrypt).
// Off-site copy: any S3-compatible bucket (Backblaze B2, Cloudflare R2, Wasabi, AWS S3...) through BACKUP_S3_* settings.
// Every run is written to the backup_log table so Admin can see it. See DISASTER_RECOVERY.md.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import {Readable, Transform} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {DatabaseSync} from 'node:sqlite';
import {db, get, all, run, ROOT} from './db.js';

const MAGIC = Buffer.from('CWAB1');
const env = k => process.env[k] || '';
export const dir = () => path.join(ROOT, 'backups', 'encrypted');
export const configured = () => ({encrypted: !!env('BACKUP_PASSPHRASE'), offsite: !!(env('BACKUP_S3_ENDPOINT') && env('BACKUP_S3_BUCKET') && env('BACKUP_S3_KEY') && env('BACKUP_S3_SECRET'))});
const log = (kind, ok, detail = '') => { try { run('INSERT INTO backup_log(kind,ok,detail) VALUES(?,?,?)', kind, +!!ok, String(detail).slice(0, 500)); } catch {} };

// ---------- the archive: a list of (name, bytes) entries, each written as a JSON header line then the bytes ----------
function walk(base, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(path.join(base, rel), {withFileTypes: true})) {
    const r = path.join(rel, e.name);
    if (e.isDirectory()) out.push(...walk(base, r)); else if (e.isFile()) out.push(r);
  }
  return out;
}
async function* archive(dbCopy) {
  const files = [['academy.db', dbCopy]];
  const st = path.join(ROOT, 'storage');
  if (fs.existsSync(st)) for (const r of walk(st)) files.push([path.join('storage', r).split(path.sep).join('/'), path.join(st, r)]);
  for (const [name, f] of files) {
    const size = fs.statSync(f).size;
    yield Buffer.from(JSON.stringify({name, size}) + '\n');
    for await (const chunk of fs.createReadStream(f)) yield chunk;
  }
}
const keyFor = (salt, pass) => crypto.scryptSync(pass, salt, 32);

// encrypt a stream: output = MAGIC + salt + iv + ciphertext + authTag
function encryptor(pass) {
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', keyFor(salt, pass), iv);
  let first = true;
  return new Transform({
    transform(chunk, _e, cb) { if (first) { this.push(Buffer.concat([MAGIC, salt, iv])); first = false; } cb(null, c.update(chunk)); },
    flush(cb) { if (first) this.push(Buffer.concat([MAGIC, salt, iv])); this.push(c.final()); this.push(c.getAuthTag()); cb(); }
  });
}

// ---------- make one encrypted backup ----------
export async function makeBackup() {
  const pass = env('BACKUP_PASSPHRASE'); if (!pass) throw new Error('BACKUP_PASSPHRASE is not set');
  fs.mkdirSync(dir(), {recursive: true});
  const tmp = path.join(os.tmpdir(), `cwa-snap-${process.pid}-${Date.now()}.db`), name = `academy-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 13)}.cwab`, out = path.join(dir(), name);
  try {
    db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    await pipeline(Readable.from(archive(tmp)), zlib.createGzip(), encryptor(pass), fs.createWriteStream(out + '.part'));
    fs.renameSync(out + '.part', out);
  } finally { try { fs.unlinkSync(tmp); } catch {} try { fs.unlinkSync(out + '.part'); } catch {} }
  const keep = fs.readdirSync(dir()).filter(f => f.endsWith('.cwab')).sort();
  for (const old of keep.slice(0, -14)) fs.unlinkSync(path.join(dir(), old));
  return {name, file: out, bytes: fs.statSync(out).size};
}

// ---------- decrypt and read an archive; used by the restore test and by scripts/restore.mjs ----------
export async function extractBackup(file, pass, dest) {
  const fd = fs.openSync(file, 'r'), size = fs.fstatSync(fd).size, head = Buffer.alloc(MAGIC.length + 28), tag = Buffer.alloc(16);
  try { fs.readSync(fd, head, 0, head.length, 0); fs.readSync(fd, tag, 0, 16, size - 16); } finally { fs.closeSync(fd); }
  if (!head.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('This is not a Church Workers Academy backup');
  const salt = head.subarray(MAGIC.length, MAGIC.length + 16), iv = head.subarray(MAGIC.length + 16), d = crypto.createDecipheriv('aes-256-gcm', keyFor(salt, pass), iv);
  d.setAuthTag(tag);
  const chunks = [];
  await pipeline(fs.createReadStream(file, {start: head.length, end: size - 17}), d, zlib.createGunzip(), new Transform({transform(c, _e, cb) { chunks.push(c); cb(); }}));
  const buf = Buffer.concat(chunks), files = [];
  for (let p = 0; p < buf.length;) {
    const nl = buf.indexOf(10, p), h = JSON.parse(buf.subarray(p, nl).toString()), start = nl + 1, rel = path.normalize(h.name);
    if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Unsafe path in backup');
    const to = path.join(dest, rel); fs.mkdirSync(path.dirname(to), {recursive: true}); fs.writeFileSync(to, buf.subarray(start, start + h.size));
    files.push(h.name); p = start + h.size;
  }
  return files;
}

// ---------- S3-compatible upload (AWS Signature Version 4, no libraries) ----------
const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
function s3Request(method, key, body = Buffer.alloc(0)) {
  const ep = new URL(env('BACKUP_S3_ENDPOINT')), region = env('BACKUP_S3_REGION') || 'auto', bucket = env('BACKUP_S3_BUCKET'), prefix = (env('BACKUP_S3_PREFIX') || 'cwa').replace(/^\/|\/$/g, '');
  const uri = '/' + [bucket, prefix, key].filter(Boolean).map(encodeURIComponent).join('/'), amz = new Date().toISOString().replace(/[-:]|\.\d{3}/g, ''), day = amz.slice(0, 8), ph = sha(body);
  const hdrs = {host: ep.host, 'x-amz-content-sha256': ph, 'x-amz-date': amz}, names = Object.keys(hdrs).sort();
  const canon = [method, uri, '', names.map(n => n + ':' + hdrs[n]).join('\n') + '\n', names.join(';'), ph].join('\n'), scope = `${day}/${region}/s3/aws4_request`;
  const sts = ['AWS4-HMAC-SHA256', amz, scope, sha(canon)].join('\n');
  const sig = crypto.createHmac('sha256', hmac(hmac(hmac(hmac('AWS4' + env('BACKUP_S3_SECRET'), day), region), 's3'), 'aws4_request')).update(sts).digest('hex');
  return {url: ep.origin + uri, headers: {...hdrs, authorization: `AWS4-HMAC-SHA256 Credential=${env('BACKUP_S3_KEY')}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}`}};
}
export async function s3Put(key, file) {
  const body = fs.readFileSync(file), q = s3Request('PUT', key, body), r = await fetch(q.url, {method: 'PUT', headers: q.headers, body});
  if (!r.ok) throw new Error(`Off-site upload failed (${r.status}) ${(await r.text()).slice(0, 150)}`);
}
export async function s3Get(key, to) {
  const q = s3Request('GET', key), r = await fetch(q.url, {headers: q.headers}); if (!r.ok) throw new Error(`Off-site download failed (${r.status})`);
  fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
}

// ---------- the restore test: decrypt the newest backup into a scratch folder and check it really opens ----------
export async function restoreTest() {
  const pass = env('BACKUP_PASSPHRASE'); if (!pass) throw new Error('BACKUP_PASSPHRASE is not set');
  const latest = fs.existsSync(dir()) ? fs.readdirSync(dir()).filter(f => f.endsWith('.cwab')).sort().pop() : null; if (!latest) throw new Error('There is no backup to test yet');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-restore-')); let file = path.join(dir(), latest);
  try {
    if (configured().offsite) { file = path.join(tmp, latest); await s3Get(latest, file); }   // test the copy that is really off the server
    const out = path.join(tmp, 'out'), files = await extractBackup(file, pass, out), d = new DatabaseSync(path.join(out, 'academy.db'), {readOnly: true});
    try {
      const ic = d.prepare('PRAGMA integrity_check').get(); if (Object.values(ic)[0] !== 'ok') throw new Error('The restored database failed its integrity check');
      const n = t => d.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n, users = n('users'), enr = n('enrollments');
      if (!users) throw new Error('The restored database has no users');
      return {file: latest, files: files.length, users, enrollments: enr};
    } finally { d.close(); }
  } finally { fs.rmSync(tmp, {recursive: true, force: true}); }
}

// ---------- the daily job ----------
export async function dailyBackup() {
  const c = configured();
  if (!c.encrypted) { log('daily', false, 'BACKUP_PASSPHRASE is not set, so no encrypted backup was made'); return; }
  try {
    const b = await makeBackup(); let where = 'on the server only';
    if (c.offsite) { await s3Put(b.name, b.file); where = 'copied off-site'; }
    log('daily', c.offsite, `${b.name} (${Math.round(b.bytes / 1024)} KB), ${where}${c.offsite ? '' : ': set the BACKUP_S3_* settings so a copy leaves the server'}`);
  } catch (e) { log('daily', false, e.message); console.error('encrypted backup failed', e.message); }
}
export async function weeklyRestoreTest() {
  try { const r = await restoreTest(); log('restore-test', true, `restored ${r.file}: ${r.users} users, ${r.enrollments} enrolments, ${r.files} files`); }
  catch (e) { log('restore-test', false, e.message); console.error('restore test failed', e.message); }
}
const since = (kind, days, okOnly = false) => get(`SELECT 1 AS ok FROM backup_log WHERE kind=? ${okOnly ? 'AND ok=1' : ''} AND at >= datetime('now', ?)`, kind, `-${days} days`);
let busy = false;
export async function backupTick() {
  if (busy) return; busy = true;
  try {
    if (!since('daily', 1)) await dailyBackup();
    if (configured().encrypted && !since('restore-test', 7) && since('daily', 1, true)) await weeklyRestoreTest();
  } finally { busy = false; }
}
export function startBackups() { setTimeout(() => backupTick().catch(() => {}), 20000).unref(); setInterval(() => backupTick().catch(() => {}), 3600e3).unref(); }

export function backupStatus() {
  const last = k => get('SELECT at,ok,detail FROM backup_log WHERE kind=? ORDER BY id DESC LIMIT 1', k), lastOk = k => get('SELECT at FROM backup_log WHERE kind=? AND ok=1 ORDER BY id DESC LIMIT 1', k);
  return {...configured(), daily: last('daily') || null, daily_ok_at: (lastOk('daily') || {}).at || null, restore: last('restore-test') || null, restore_ok_at: (lastOk('restore-test') || {}).at || null, history: all('SELECT at,kind,ok,detail FROM backup_log ORDER BY id DESC LIMIT 14')};
}
