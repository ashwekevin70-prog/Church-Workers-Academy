// Reads the text out of an uploaded handout (PDF) without any outside library.
// It handles the PDFs that Word, Google Docs, LibreOffice, Chrome and most office tools produce:
// compressed streams, object streams, simple fonts and fonts with a ToUnicode map.
// Scanned pages (pictures of text), encrypted files and unusual fonts give little or no text; the caller then asks for the text to be pasted.
import zlib from 'node:zlib';

const CP1252 = {0x80: '\u20ac', 0x82: '\u201a', 0x83: '\u0192', 0x84: '\u201e', 0x85: '\u2026', 0x86: '\u2020', 0x87: '\u2021', 0x88: '\u02c6', 0x89: '\u2030', 0x8a: '\u0160', 0x8b: '\u2039', 0x8c: '\u0152', 0x8e: '\u017d', 0x91: '\u2018', 0x92: '\u2019', 0x93: '\u201c', 0x94: '\u201d', 0x95: '\u2022', 0x96: '\u2013', 0x97: '\u2014', 0x98: '\u02dc', 0x99: '\u2122', 0x9a: '\u0161', 0x9b: '\u203a', 0x9c: '\u0153', 0x9e: '\u017e', 0x9f: '\u0178'};
const LIGATURES = {'\ufb00': 'ff', '\ufb01': 'fi', '\ufb02': 'fl', '\ufb03': 'ffi', '\ufb04': 'ffl'};

// ---- reading the file into objects ----
function readObjects(buf) {
  const s = buf.toString('latin1'), objs = new Map(), re = /(\d+)\s+(\d+)\s+obj\b/g;
  let m;
  while ((m = re.exec(s))) {
    const num = Number(m[1]), start = re.lastIndex, sp = s.indexOf('stream', start), ep = s.indexOf('endobj', start);
    if (sp !== -1 && (ep === -1 || sp < ep) && !s.slice(start, sp).includes('endstream')) {
      const dict = s.slice(start, sp); let ds = sp + 6; if (s[ds] === '\r') ds++; if (s[ds] === '\n') ds++;
      const es = s.indexOf('endstream', ds), raw = buf.subarray(ds, es === -1 ? (ep === -1 ? buf.length : ep) : es);
      objs.set(num, {dict, raw}); re.lastIndex = es === -1 ? ds : es + 9;
    } else { objs.set(num, {dict: ep === -1 ? s.slice(start) : s.slice(start, ep)}); re.lastIndex = ep === -1 ? start : ep + 6; }
  }
  return objs;
}
function ascii85(buf) {
  let t = buf.toString('latin1').replace(/\s+/g, ''); if (t.startsWith('<~')) t = t.slice(2); const e = t.indexOf('~>'); if (e !== -1) t = t.slice(0, e);
  const out = []; let group = [];
  const flush = k => { let v = 0; for (let i = 0; i < 5; i++) v = v * 85 + (i < group.length ? group[i] : 84); const b = [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; out.push(...b.slice(0, k)); };
  for (const ch of t) {
    if (ch === 'z' && !group.length) { out.push(0, 0, 0, 0); continue; }
    group.push(ch.charCodeAt(0) - 33); if (group.length === 5) { flush(4); group = []; }
  }
  if (group.length > 1) flush(group.length - 1);
  return Buffer.from(out);
}
function streamOf(o) {
  if (!o || !o.raw) return null;
  if (o.data !== undefined) return o.data;
  let d = o.raw;
  const filters = [...valueOf(o.dict, 'Filter').matchAll(/\/(\w+)/g)].map(m => m[1]);
  for (const f of filters) {
    if (!d) break;
    if (f === 'FlateDecode' || f === 'Fl') { try { d = zlib.inflateSync(d); } catch { try { d = zlib.inflateSync(d, {finishFlush: zlib.constants.Z_SYNC_FLUSH}); } catch { d = null; } } }
    else if (f === 'ASCII85Decode' || f === 'A85') d = ascii85(d);
    else if (f === 'ASCIIHexDecode' || f === 'AHx') d = Buffer.from(d.toString('latin1').replace(/[^0-9A-Fa-f]/g, ''), 'hex');
    else d = null;
  }
  o.data = d; return d;
}
function unpackObjectStreams(objs) {
  for (const [, o] of [...objs]) {
    if (!/\/Type\s*\/ObjStm/.test(o.dict || '')) continue;
    const d = streamOf(o); if (!d) continue;
    const n = Number((/\/N\s+(\d+)/.exec(o.dict) || [])[1]), first = Number((/\/First\s+(\d+)/.exec(o.dict) || [])[1]); if (!n || !first) continue;
    const t = d.toString('latin1'), head = t.slice(0, first).trim().split(/\s+/).map(Number), offs = [];
    for (let i = 0; i < n; i++) offs.push([head[2 * i], head[2 * i + 1]]);
    offs.forEach(([num, off], i) => { const end = i + 1 < offs.length ? first + offs[i + 1][1] : t.length; if (!objs.has(num)) objs.set(num, {dict: t.slice(first + off, end)}); });
  }
}

// ---- a small reader for PDF dictionaries ----
function balanced(str, i, open, close) {
  let depth = 0;
  for (let j = i; j < str.length; j++) {
    if (str.startsWith(open, j)) { depth++; j += open.length - 1; }
    else if (str.startsWith(close, j)) { depth--; j += close.length - 1; if (depth === 0) return j + 1; }
  }
  return str.length;
}
function valueOf(dict, key) {
  const re = new RegExp('/' + key + '(?![A-Za-z0-9])\\s*'), m = re.exec(dict || ''); if (!m) return '';
  const i = m.index + m[0].length, rest = dict.slice(i);
  if (rest.startsWith('<<')) return dict.slice(i, balanced(dict, i, '<<', '>>'));
  if (rest.startsWith('[')) return dict.slice(i, balanced(dict, i, '[', ']'));
  const r = /^\d+\s+\d+\s+R/.exec(rest); if (r) return r[0];
  const t = /^\/?[^\s/<>\[\]()]+/.exec(rest); return t ? t[0] : '';
}
const refNum = v => { const m = /^(\d+)\s+\d+\s+R/.exec(String(v).trim()); return m ? Number(m[1]) : 0; };
const refsIn = v => [...String(v).matchAll(/(\d+)\s+\d+\s+R/g)].map(m => Number(m[1]));
function resolveDict(objs, v) { const n = refNum(v); return n && objs.get(n) ? objs.get(n).dict : v; }

// ---- fonts ----
function parseCMap(text) {
  const map = new Map(); let width = 1;
  const cs = /begincodespacerange\s*<([0-9A-Fa-f]+)>/.exec(text); if (cs) width = Math.max(1, Math.ceil(cs[1].length / 2));
  const u16 = h => { let out = ''; for (let i = 0; i + 4 <= h.length; i += 4) out += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return out || String.fromCharCode(parseInt(h, 16)); };
  for (const b of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) for (const m of b[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g)) map.set(parseInt(m[1], 16), u16(m[2]));
  for (const b of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const m of b[1].matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<[0-9A-Fa-f]+>|\[[^\]]*\])/g)) {
      const lo = parseInt(m[1], 16), hi = parseInt(m[2], 16);
      if (m[3][0] === '[') { const arr = [...m[3].matchAll(/<([0-9A-Fa-f]+)>/g)].map(x => u16(x[1])); for (let c = lo; c <= hi && c - lo < arr.length; c++) map.set(c, arr[c - lo]); }
      else { const base = m[3].slice(1, -1), cp = parseInt(base.slice(-4), 16), pre = base.length > 4 ? u16(base.slice(0, -4)) : ''; for (let c = lo; c <= hi && c - lo < 65536; c++) map.set(c, pre + String.fromCharCode(cp + (c - lo))); }
    }
  }
  return {map, width};
}
function fontInfo(objs, fnum, cache) {
  if (cache.has(fnum)) return cache.get(fnum);
  const o = objs.get(fnum); let info = {map: null, width: 1};
  if (o) {
    const tu = refNum(valueOf(o.dict, 'ToUnicode'));
    if (tu && objs.get(tu)) { const d = streamOf(objs.get(tu)); if (d) info = parseCMap(d.toString('latin1')); }
    else if (/\/Type0/.test(o.dict) && /Identity/.test(o.dict)) info = {map: null, width: 2, unknown: true};
  }
  cache.set(fnum, info); return info;
}
function decodeBytes(bytes, font) {
  if (font && font.map) {
    let out = '';
    for (let i = 0; i < bytes.length; i += font.width) { let code = 0; for (let k = 0; k < font.width && i + k < bytes.length; k++) code = code * 256 + bytes[i + k]; const ch = font.map.get(code); out += ch === undefined ? '' : ch; }
    return out;
  }
  if (font && font.unknown) return '';
  let out = ''; for (const b of bytes) out += b >= 0x80 && b <= 0x9f ? (CP1252[b] || '') : String.fromCharCode(b); return out;
}

// ---- reading one page's drawing instructions ----
function pageText(cs, fonts, objs, cache, spaceOnMove) {
  let out = '', font = null, i = 0, pendingSpace = false;
  const stack = [], n = cs.length, isWs = c => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\0', isDelim = c => '()<>[]{}/%'.includes(c);
  const nl = () => { if (out && !out.endsWith('\n')) out += '\n'; pendingSpace = false; };
  const sp = () => { if (out && !out.endsWith('\n') && !out.endsWith(' ')) pendingSpace = true; };
  const show = bytes => { const t = decodeBytes(bytes, font); if (!t) return; if (pendingSpace) { out += ' '; pendingSpace = false; } out += t; };
  const readString = () => {
    const b = []; let depth = 1; i++;
    while (i < n && depth > 0) {
      const c = cs[i];
      if (c === '\\') { const d = cs[i + 1]; i += 2; if (d === 'n') b.push(10); else if (d === 'r') b.push(13); else if (d === 't') b.push(9); else if (d === 'b') b.push(8); else if (d === 'f') b.push(12); else if (d === '\n') {} else if (d === '\r') { if (cs[i] === '\n') i++; } else if (d >= '0' && d <= '7') { let o = d; while (o.length < 3 && cs[i] >= '0' && cs[i] <= '7') o += cs[i++]; b.push(parseInt(o, 8) & 255); } else b.push(d.charCodeAt(0)); }
      else if (c === '(') { depth++; b.push(40); i++; } else if (c === ')') { depth--; if (depth > 0) b.push(41); i++; } else { b.push(c.charCodeAt(0) & 255); i++; }
    }
    return b;
  };
  const readHex = () => { const j = cs.indexOf('>', i); const h = cs.slice(i + 1, j === -1 ? n : j).replace(/\s+/g, ''); i = j === -1 ? n : j + 1; const b = []; for (let k = 0; k < h.length; k += 2) b.push(parseInt((h.slice(k, k + 2) + '0').slice(0, 2), 16)); return b; };
  const readArray = () => {
    const arr = []; i++;
    while (i < n && cs[i] !== ']') {
      const c = cs[i];
      if (isWs(c)) i++; else if (c === '(') arr.push({s: readString()}); else if (c === '<' && cs[i + 1] !== '<') arr.push({s: readHex()});
      else { const m = /^[-+]?[0-9]*\.?[0-9]+/.exec(cs.slice(i, i + 24)); if (m) { arr.push(parseFloat(m[0])); i += m[0].length; } else i++; }
    }
    i++; return arr;
  };
  while (i < n) {
    const c = cs[i];
    if (isWs(c)) { i++; continue; }
    if (c === '%') { while (i < n && cs[i] !== '\n' && cs[i] !== '\r') i++; continue; }
    if (c === '(') { stack.push({s: readString()}); continue; }
    if (c === '<') { if (cs[i + 1] === '<') { i = balanced(cs, i, '<<', '>>'); stack.length = 0; continue; } stack.push({s: readHex()}); continue; }
    if (c === '[') { stack.push(readArray()); continue; }
    if (c === '/') { let j = i + 1; while (j < n && !isWs(cs[j]) && !isDelim(cs[j])) j++; stack.push({name: cs.slice(i + 1, j)}); i = j; continue; }
    if (c === ']' || c === ')' || c === '>' || c === '{' || c === '}') { i++; continue; }
    let j = i; while (j < n && !isWs(cs[j]) && !isDelim(cs[j])) j++;
    const tok = cs.slice(i, j); i = j;
    if (/^[-+]?[0-9]*\.?[0-9]+$/.test(tok)) { stack.push(parseFloat(tok)); continue; }
    switch (tok) {
      case 'BI': { const e = cs.indexOf('EI', i); i = e === -1 ? n : e + 2; break; }
      case 'Tf': { const nm = stack[stack.length - 2]; font = nm && nm.name && fonts[nm.name] ? fontInfo(objs, fonts[nm.name], cache) : null; break; }
      case 'Tj': { const a = stack[stack.length - 1]; if (a && a.s) show(a.s); break; }
      case "'": { nl(); const a = stack[stack.length - 1]; if (a && a.s) show(a.s); break; }
      case '"': { nl(); const a = stack[stack.length - 1]; if (a && a.s) show(a.s); break; }
      case 'TJ': { const a = stack[stack.length - 1]; if (Array.isArray(a)) for (const e of a) { if (e && e.s) show(e.s); else if (typeof e === 'number' && e < -180) sp(); } break; }
      case 'Td': case 'TD': { const ty = stack[stack.length - 1], tx = stack[stack.length - 2]; if (Math.abs(ty) > 0.5) nl(); else if (tx > 0.5 && spaceOnMove) sp(); break; }
      case 'Tm': { const y = stack[stack.length - 1]; if (typeof y === 'number') { if (pageText.lastY !== undefined && Math.abs(y - pageText.lastY) > 1) nl(); else if (spaceOnMove) sp(); pageText.lastY = y; } break; }
      case 'T*': nl(); break;
      case 'ET': nl(); break;
      case 'BT': pageText.lastY = undefined; break;
      default: break;
    }
    stack.length = 0;
  }
  return out;
}

function pageOrder(objs) {
  const pages = [];
  const cat = [...objs.entries()].find(([, o]) => /\/Type\s*\/Catalog/.test(o.dict || ''));
  const walk = (num, seen = new Set()) => {
    if (!num || seen.has(num) || !objs.has(num)) return; seen.add(num);
    const d = objs.get(num).dict;
    if (/\/Type\s*\/Pages/.test(d)) for (const k of refsIn(valueOf(d, 'Kids'))) walk(k, seen);
    else if (/\/Type\s*\/Page\b/.test(d) || /\/Contents/.test(d)) pages.push(num);
  };
  if (cat) walk(refNum(valueOf(cat[1].dict, 'Pages')));
  if (!pages.length) for (const [num, o] of objs) if (/\/Type\s*\/Page(?![s\w])/.test(o.dict || '')) pages.push(num);
  return pages;
}
function inherited(objs, num, key, depth = 0) {
  const o = objs.get(num); if (!o || depth > 12) return '';
  const v = valueOf(o.dict, key); if (v) return v;
  return inherited(objs, refNum(valueOf(o.dict, 'Parent')), key, depth + 1);
}
function tidy(text) {
  text = text.replace(/[\ufb00-\ufb04]/g, c => LIGATURES[c]).replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n');
  const lines = text.split('\n').map(l => l.trim()), out = [];
  for (const l of lines) {
    if (!l) { if (out.length && out[out.length - 1] !== '') out.push(''); continue; }
    const prev = out.length ? out[out.length - 1] : '';
    if (prev && prev.length > 45 && !/[.?!:;"\u201d)]$/.test(prev) && !/^([-\u2022*]|\d+[.)])\s/.test(l)) out[out.length - 1] = /[a-z]-$/.test(prev) && /^[a-z]/.test(l) ? prev.slice(0, -1) + l : prev + ' ' + l;
    else out.push(l);
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export function pdfToText(buf) {
  try {
    if (!Buffer.isBuffer(buf) || buf.subarray(0, 5).toString('latin1') !== '%PDF-') return '';
    const objs = readObjects(buf); unpackObjectStreams(objs);
    if (/\/Encrypt\b/.test(buf.subarray(Math.max(0, buf.length - 2048)).toString('latin1'))) return '';
    const cache = new Map(), pages = pageOrder(objs), jobs = [];
    for (const pn of pages) {
      const po = objs.get(pn); if (!po) continue;
      const res = resolveDict(objs, inherited(objs, pn, 'Resources')), fontDict = resolveDict(objs, valueOf(res, 'Font')), fonts = {};
      for (const m of String(fontDict).matchAll(/\/([^\s/<>\[\]()]+)\s+(\d+)\s+\d+\s+R/g)) fonts[m[1]] = Number(m[2]);
      const contents = refsIn(valueOf(po.dict, 'Contents'));
      const cs = contents.map(k => streamOf(objs.get(k))).filter(Boolean).map(b => b.toString('latin1')).join('\n');
      if (cs) jobs.push({cs, fonts});
    }
    const run = spaceOnMove => jobs.map(j => pageText(j.cs, j.fonts, objs, cache, spaceOnMove)).join('\n\n');
    let text = run(false);
    // some tools position every word on its own and write no space characters: then a move between words means a space
    if (text.length > 80 && (text.match(/ /g) || []).length / text.length < 0.1) text = run(true);
    return tidy(text);
  } catch { return ''; }
}
