// Builds the zip you may share: the source and the documents only. It never includes the database, backups, uploaded files, .env or node_modules.
import {execFileSync} from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
const root = path.resolve(import.meta.dirname, '..'), name = path.basename(root), v = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const out = path.resolve(root, '..', `${name}-v${v}.zip`);
fs.rmSync(out, {force: true});
const ex = ['*/node_modules/*', '*/.env', '*/*.db', '*/*.db-wal', '*/*.db-shm', '*/academy.db*', '*/backups/*', '*/storage/*', '*/data/*', '*/.git/*'];
execFileSync('zip', ['-rq', out, name, '-x', ...ex], {cwd: path.dirname(root)});
const list = execFileSync('unzip', ['-Z1', out], {encoding: 'utf8'}).split('\n');
const bad = list.filter(f => /\.db(-wal|-shm)?$|\/backups\/|\/storage\/|\/\.env$/.test(f));
if (bad.length) { fs.rmSync(out); console.error('Refusing: the zip would contain', bad.slice(0, 5)); process.exit(1); }
console.log('Wrote', out, `(${list.length} files, no database, backups or uploads)`);
