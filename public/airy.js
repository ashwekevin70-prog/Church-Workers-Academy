// Long paragraphs are hard to read on a phone. This breaks a long paragraph into shorter ones at the end of a
// sentence, without changing a single word. Headings, lists, quotes and tables are left as they are.
(() => {
'use strict';
const LONG = 60, AIM = 42, MIN = 18;
const ABBR = /(?:\b(?:e\.g|i\.e|etc|cf|vs?|vv|ch|Mr|Mrs|Ms|Dr|St|Rev|Prof|No|Gen|Ex|Lev|Num|Deut|Matt|Rom|Cor|Gal|Eph|Phil|Col|Thess|Tim|Heb|Pet|Rev)\.)$/i;
const words = s => (s.match(/\S+/g) || []).length;
// sentence ends: . ! ? (with any closing quote or bracket) followed by a space and a capital, a quote or bold
function sentences(p) {
  const out = []; let start = 0, depth = 0, dq = false;
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '(' || ch === '[') depth++; else if ((ch === ')' || ch === ']') && depth) depth--;
    else if (ch === '\u201c') dq = true; else if (ch === '\u201d') dq = false; else if (ch === '"') dq = !dq;
    if (!/[.!?]/.test(ch) || depth) continue;
    let j = i + 1; while (j < p.length && /["\u201d'\u2019)*_]/.test(p[j])) j++;
    if (p[j] !== ' ' || !/["\u201c'\u2018*_A-Z0-9]/.test(p[j + 1] || '')) continue;
    const closedQuote = j > i + 1 && /["\u201d]/.test(p.slice(i + 1, j));
    if (dq && !closedQuote) continue;
    if (closedQuote) { dq = false; i = j - 1; }
    const piece = p.slice(start, j);
    if (ch === '.' && (ABBR.test(piece) || /\b[A-Z]\.$/.test(piece) || /\d\.$/.test(piece) && /^\s\d/.test(p.slice(j)))) continue;
    out.push(piece.trim()); start = j + 1;
  }
  const rest = p.slice(start).trim(); if (rest) out.push(rest);
  return out;
}
function split(p) {
  if (words(p) <= LONG) return [p];
  const ss = sentences(p); if (ss.length < 2) return [p];
  const total = words(p), parts = Math.max(2, Math.round(total / AIM)), target = total / parts, out = []; let cur = [], n = 0;
  ss.forEach((s, k) => {
    const w = words(s), left = ss.slice(k).reduce((t, x) => t + words(x), 0);
    if (cur.length && n >= MIN && n + w / 2 > target && left >= MIN) { out.push(cur.join(' ')); cur = []; n = 0; }
    cur.push(s); n += w;
  });
  if (cur.length) { if (out.length && n < MIN) out[out.length - 1] += ' ' + cur.join(' '); else out.push(cur.join(' ')); }
  return out;
}
const plain = b => !/^\s*(#|>|- |\* |\d+\. |\||@|<|```)/.test(b) && !b.includes('\n- ') && !/\n\d+\. /.test(b) && !b.includes('\n|');
const airy = body => String(body || '').split(/\n{2,}/).map(b => plain(b) ? split(b.replace(/\n(?!\n)/g, ' ')).join('\n\n') : b).join('\n\n');
if (typeof window !== 'undefined') (window.CWA = window.CWA || {}).airy = airy;
if (typeof module !== 'undefined') module.exports = {airy, sentences};
})();
