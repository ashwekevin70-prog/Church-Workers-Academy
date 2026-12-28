// The home page (public/home.js, public/home.css): it loads, its pictures exist, and its styles cannot reach the portal or the certificate.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = f => fs.readFileSync(new URL('../public/' + f, import.meta.url), 'utf8');
const js = read('home.js'), css = read('home.css');

test('the page loads the home page files, after more.js', () => {
  const html = read('index.html');
  assert.ok(html.includes('href="/home.css"'));
  assert.ok(html.indexOf('src="/home.js"') > html.indexOf('src="/more.js"'));
});
test('every picture and font it asks for is in public/', () => {
  const files = [...new Set((js + css).match(/\/(?:img|fonts)\/[\w/-]+\.(?:webp|woff2|png)/g))];
  assert.ok(files.length >= 8);
  for (const f of files) assert.ok(fs.existsSync(new URL('../public' + f, import.meta.url)), f);
});
test('the styles stay on the home page and the visitor menu bar', () => {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@font-face\s*{[^}]*}/g, '').replace(/@media[^{]*{/g, '');
  for (const sel of [...rules.matchAll(/([^{}]+)\{[^{}]*\}/g)].flatMap(m => m[1].split(/,(?![^()]*\))/)).map(s => s.trim()).filter(Boolean))
    assert.match(sel, /^(\.nh\b|body\.pub>header\b|body\.nhome\b|body:not\(\.nhome\)>#hfoot)/, sel);
});
test('the programmes it lists by title are the ones in the catalogue', async () => {
  const {CATALOG} = await import('../lib/catalog.js').then(m => ({CATALOG: JSON.stringify(m)}));
  for (const t of js.match(/'(?:Certificate|Diploma|Advanced Diploma|Executive Diploma) in [^']+'/g)) assert.ok(CATALOG.includes(t.slice(1, -1)), t);
});
