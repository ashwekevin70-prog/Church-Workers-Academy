// Zero-dependency syntax check of every source file: npm run check
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const files = ['server.js', ...['lib', 'routes', 'public', 'tests'].flatMap(d => fs.readdirSync(d).filter(f => /\.m?js$/.test(f)).map(f => path.join(d, f)))];
let bad = 0;
for (const f of files) { try { execFileSync(process.execPath, ['--check', f], {stdio: 'pipe'}); } catch (e) { bad++; console.error('SYNTAX ERROR in', f, '\n' + e.stderr); } }
console.log(bad ? `${bad} file(s) failed` : `${files.length} files OK`); process.exit(bad ? 1 : 0);
