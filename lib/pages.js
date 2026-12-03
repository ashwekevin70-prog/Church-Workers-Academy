// Handouts are shown to students as pictures of the pages, so the PDF file itself never reaches their phone.
// This needs the "poppler" tools (pdftoppm and pdfinfo). The Docker image installs them. If they are missing the reader falls back to showing the PDF inside the page.
import {spawnSync, execFile} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {ROOT} from './db.js';

let has;
export const available = () => { if (has === undefined) { try { has = spawnSync('pdftoppm', ['-v'], {timeout: 4000}).error == null && spawnSync('pdfinfo', ['-v'], {timeout: 4000}).error == null; } catch { has = false; } } return has; };
const dirOf = file => path.join(ROOT, 'storage', 'pages', path.basename(file, '.pdf'));
export function pageInfo(file) {
  if (!available() || !fs.existsSync(file)) return null;
  try { const out = spawnSync('pdfinfo', [file], {timeout: 15000}).stdout.toString(), n = Number((/Pages:\s+(\d+)/.exec(out) || [])[1]); return n > 0 && n <= 400 ? {pages: n} : null; } catch { return null; }
}
const inflight = new Map();
export function renderPage(file, n) {
  const d = dirOf(file), out = path.join(d, n + '.jpg'); if (fs.existsSync(out)) return Promise.resolve(out);
  if (inflight.has(out)) return inflight.get(out);
  const job = new Promise((ok, no) => {
    fs.mkdirSync(d, {recursive: true}); const tmp = path.join(d, n + '.tmp');
    execFile('pdftoppm', ['-jpeg', '-jpegopt', 'quality=65', '-r', '100', '-f', String(n), '-l', String(n), '-singlefile', file, tmp], {timeout: 40000}, err => {
      const made = tmp + '.jpg'; if (err || !fs.existsSync(made)) return no(new Error('The page could not be prepared'));
      fs.renameSync(made, out); ok(out);
    });
  }).finally(() => inflight.delete(out));
  inflight.set(out, job); return job;
}
// prepare the pages ahead of time so the first student does not wait
export async function prerender(file) { const i = pageInfo(file); if (!i) return; for (let n = 1; n <= Math.min(i.pages, 80); n++) { try { await renderPage(file, n); } catch { break; } } }
export function dropPages(file) { try { fs.rmSync(dirOf(file), {recursive: true, force: true}); } catch {} }
