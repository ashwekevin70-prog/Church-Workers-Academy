// Builds an exam from the text of a handout.
// 1. Always available, no outside service: "fill the gap" multiple-choice questions taken from the handout's own sentences,
//    with wrong choices drawn from the same handout. The admin or director can edit every question afterwards.
// 2. Optional: if ANTHROPIC_API_KEY is set (and AI exams are switched on in Settings), Claude writes the questions from the
//    handout text instead. If that fails for any reason the first method is used, so an exam is always produced.

const STOP = new Set('about above after again against all also although always among and another any are around because been before being between both but can cannot could did does doing down during each either even every for from further had has have having her here him his how however into its just may might more most much must neither not now only other our out over own same shall she should since some such than that the their them then there these they this those through thus too under until upon very was were what when where whether which while who whom whose why will with within without would you your yours'.split(' '));
const STARTERS = /^(this|that|these|those|it|its|they|their|them|he|his|she|her|and|but|so|also|however|therefore|thus|then|there|here|such|both|another|other|yet|still|moreover|furthermore|instead|likewise|similarly|finally|next|first|second|third)\b/i;
const MONTHS = /^(January|February|March|April|May|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/;
const REF = /\b(?:[1-3]\s)?[A-Z][a-z]+(?:\s(?:of\s)?[A-Z][a-z]+)?\s\d{1,3}:\d{1,3}(?:[-\u2013]\d{1,3})?/g;

function rng(seed) { let a = seed >>> 0 || 1; return () => { a |= 0; a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const shuffle = (arr, rnd) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function sentencesOf(text) {
  const out = [];
  for (const para of String(text).replace(/\r/g, '').split(/\n+/)) {
    const p = para.trim(); if (!p) continue;
    for (const s of p.split(/(?<=[.!?])["\u201d')]*\s+(?=["\u201c(]?[A-Z0-9])/)) { const t = s.trim(); if (t) out.push(t); }
  }
  return out;
}
const wordsIn = s => s.match(/[A-Za-z][A-Za-z'-]*/g) || [];

function vocabulary(sentences) {
  const freq = new Map(), refs = new Set(), nums = new Set(), names = new Set(), lowerSeen = new Set();
  for (const s of sentences) for (const w of wordsIn(s)) if (/^[a-z]/.test(w)) lowerSeen.add(w.toLowerCase());
  for (const s of sentences) {
    for (const r of s.match(REF) || []) refs.add(r);
    const noRef = s.replace(REF, ' ');
    for (const n of noRef.match(/\b\d{1,4}(?:,\d{3})*(?:\.\d+)?%?/g) || []) nums.add(n);
    const ws = wordsIn(noRef);
    ws.forEach((w, i) => {
      const lw = w.toLowerCase(); freq.set(lw, (freq.get(lw) || 0) + 1);
      if (i > 0 && /^[A-Z][a-z]{2,}$/.test(w) && !MONTHS.test(w) && !STOP.has(lw) && !lowerSeen.has(lw)) names.add(w);
    });
  }
  return {freq, refs: [...refs], nums: [...nums], names: [...names]};
}

function candidates(sentence, voc) {
  const out = [];
  for (const r of sentence.match(REF) || []) out.push({type: 'ref', text: r, score: 9});
  const noRef = sentence.replace(REF, ' ');
  for (const n of noRef.match(/\b\d{1,4}(?:,\d{3})*(?:\.\d+)?%?/g) || []) if (!/^\d{1,2}$/.test(n) || /%/.test(n)) out.push({type: 'num', text: n, score: 8});
  const ws = wordsIn(sentence);
  const seen = new Map(); ws.forEach(w => seen.set(w.toLowerCase(), (seen.get(w.toLowerCase()) || 0) + 1));
  ws.forEach((w, i) => {
    const lw = w.toLowerCase(); if (STOP.has(lw) || seen.get(lw) !== 1) return;
    if (new RegExp('\\d\\s*' + esc(w) + '|' + esc(w) + '\\s*\\d').test(sentence)) return; // part of a reference such as "1 Corinthians 12"
    if (i > 0 && /^[A-Z][a-z]{2,}$/.test(w) && !MONTHS.test(w) && voc.names.includes(w)) out.push({type: 'name', text: w, score: lw === 'god' || lw === 'jesus' || lw === 'christ' || lw === 'lord' ? 3 : 6});
    else if (/^[a-z][a-z'-]{6,}$/.test(w)) { const f = voc.freq.get(lw) || 1; out.push({type: 'word', text: w, score: 4 + Math.min(2, w.length / 6) - Math.min(2, (f - 1) * 0.4)}); }
  });
  return out.sort((a, b) => b.score - a.score);
}

function distractors(c, sentence, voc, rnd) {
  const have = new Set([c.text.toLowerCase()]), res = [], lower = sentence.toLowerCase();
  const take = pool => { for (const x of shuffle(pool, rnd)) { if (res.length >= 3) break; const k = x.toLowerCase(); if (have.has(k) || lower.includes(k)) continue; have.add(k); res.push(x); } };
  if (c.type === 'ref') {
    take(voc.refs);
    const m = /^(.*?)(\d{1,3}):(\d{1,3})(?:[-\u2013](\d{1,3}))?$/.exec(c.text);
    if (m) for (const [dc, dv] of shuffle([[0, 1], [0, -1], [1, 0], [0, 3], [-1, 0], [0, -2], [2, 0]], rnd)) { if (res.length >= 3) break; const ch = Number(m[2]) + dc, vs = Number(m[3]) + dv; if (ch < 1 || vs < 1) continue; const t = `${m[1]}${ch}:${vs}`; if (!have.has(t.toLowerCase())) { have.add(t.toLowerCase()); res.push(t); } }
  } else if (c.type === 'num') {
    take(voc.nums.filter(n => /%$/.test(n) === /%$/.test(c.text)));
    const base = parseFloat(c.text.replace(/[,%]/g, ''));
    if (Number.isFinite(base)) for (const d of shuffle([1, -1, 2, -2, 10, -10, 5, -5, 100, -100, 3], rnd)) { if (res.length >= 3) break; const v = base + (Math.abs(base) < 20 && Math.abs(d) > 5 ? Math.sign(d) * 2 : d); if (v < 0) continue; const t = (/%$/.test(c.text) ? v + '%' : String(v)); if (!have.has(t)) { have.add(t); res.push(t); } }
  } else if (c.type === 'name') {
    take(voc.names);
  } else {
    const lw = c.text.toLowerCase(), pool = [...voc.freq.keys()].filter(w => w.length >= 6 && !STOP.has(w) && Math.abs(w.length - lw.length) <= 2 && w.slice(0, 5) !== lw.slice(0, 5) && !/^[A-Z]/.test(w) && !(voc.names.map(n => n.toLowerCase()).includes(w)));
    const suffix = lw.match(/(ing|tion|sion|ness|ment|ity|ous|ive|ful|less|ed|ly|s)$/); const same = suffix ? pool.filter(w => w.endsWith(suffix[1])) : pool;
    take(same); if (res.length < 3) take(pool);
  }
  return res.slice(0, 3).map(x => c.type === 'word' && /^[A-Z]/.test(c.text) ? x[0].toUpperCase() + x.slice(1) : x);
}

export function makeExamFromText(text, {count = 20, seed} = {}) {
  const warnings = [], sentences = sentencesOf(text);
  if (String(text).length < 300 || sentences.length < 6) return {questions: [], warnings: ['The handout has very little readable text.'], source: 'auto'};
  const rnd = rng(seed ?? hash(String(text).slice(0, 4000))), voc = vocabulary(sentences), pool = [], seenS = new Set();
  sentences.forEach((s, idx) => {
    // handouts often repeat a key sentence (in a summary or a review box); one question per sentence, or the exam repeats itself
    const key = s.toLowerCase().replace(/\s+/g, ' '); if (seenS.has(key)) return; seenS.add(key);
    const n = wordsIn(s).length;
    if (s.length < 50 || s.length > 280 || n < 8 || n > 45 || /\?$/.test(s) || STARTERS.test(s) || /^[-\u2022*\d]/.test(s) || /(www\.|https?:|@\w)/.test(s)) return;
    const cs = candidates(s, voc); if (!cs.length) return;
    for (const c of cs.slice(0, 3)) {
      if (new RegExp('^\\W*' + esc(c.text)).test(s)) continue;
      const d = distractors(c, s, voc, rnd); if (d.length < 3) continue;
      pool.push({idx, c, d, s, score: c.score + (n >= 12 && n <= 30 ? 1 : 0) + rnd() * 1.5});
      break;
    }
  });
  const chosen = [], used = new Set(), byScore = pool.slice().sort((a, b) => b.score - a.score), cap = {ref: Math.ceil(count * 0.25), num: Math.ceil(count * 0.15), name: Math.ceil(count * 0.3), word: count}, n = {ref: 0, num: 0, name: 0, word: 0};
  const add = p => { used.add(p.idx); n[p.c.type]++; chosen.push(p); };
  for (const p of byScore) { if (chosen.length >= count) break; if (n[p.c.type] >= cap[p.c.type] || used.has(p.idx) || used.has(p.idx - 1) || used.has(p.idx + 1)) continue; add(p); }
  for (const p of byScore) { if (chosen.length >= count) break; if (n[p.c.type] >= cap[p.c.type] || used.has(p.idx)) continue; add(p); }
  for (const p of byScore) { if (chosen.length >= count) break; if (used.has(p.idx)) continue; add(p); }
  chosen.sort((a, b) => a.idx - b.idx);
  const questions = chosen.map(p => {
    const blank = p.s.replace(new RegExp(p.c.type === 'word' || p.c.type === 'name' ? '\\b' + esc(p.c.text) + '\\b' : esc(p.c.text)), '_____');
    return {q: blank, options: shuffle([p.c.text, ...p.d], rnd), answer: p.c.text};
  });
  if (questions.length < count) warnings.push(`Only ${questions.length} good questions could be made from this handout.`);
  return {questions, warnings, source: 'auto'};
}

// ---- optional: Claude writes the questions ----
export function parseAiQuestions(raw, rnd = Math.random) {
  let t = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const a = t.indexOf('['), b = t.lastIndexOf(']'); if (a === -1 || b === -1) return [];
  let arr; try { arr = JSON.parse(t.slice(a, b + 1)); } catch { return []; }
  const out = [], seen = new Set();
  for (const x of Array.isArray(arr) ? arr : []) {
    if (!x || typeof x.q !== 'string' || !Array.isArray(x.options) || typeof x.answer !== 'string') continue;
    const opts = [...new Set(x.options.map(o => String(o).trim()).filter(Boolean))].slice(0, 6), ans = x.answer.trim();
    if (opts.length < 3 || !opts.includes(ans) || x.q.length < 12 || x.q.length > 500 || opts.some(o => o.length > 220) || seen.has(x.q.toLowerCase())) continue;
    seen.add(x.q.toLowerCase()); out.push({q: x.q.trim(), options: shuffle(opts, rnd), answer: ans});
  }
  return out;
}
export async function makeExamWithAI(text, {count = 20, key, model, fetchImpl = fetch, seed} = {}) {
  if (!key) throw new Error('No API key');
  const body = {model: model || process.env.EXAM_MODEL || 'claude-sonnet-5-5', max_tokens: 6000, system: 'You write fair, clear multiple-choice exam questions for a Bible school. Use ONLY the handout you are given. Every question must be answerable from the handout alone and have exactly one correct option among four. Never ask about page numbers, layout or the document itself. Vary the questions: facts, definitions, scripture references and practical application. Reply with a JSON array only.', messages: [{role: 'user', content: `Handout:\n"""\n${String(text).slice(0, 24000)}\n"""\n\nWrite ${count} multiple-choice questions as a JSON array: [{"q": "question", "options": ["a", "b", "c", "d"], "answer": "the exact text of the correct option"}]`}]};
  const r = await fetchImpl('https://api.anthropic.com/v1/messages', {method: 'POST', headers: {'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01'}, body: JSON.stringify(body), signal: AbortSignal.timeout(90000)});
  if (!r.ok) throw new Error('AI service returned ' + r.status);
  const j = await r.json(), raw = (j.content || []).map(c => c.text || '').join('');
  const qs = parseAiQuestions(raw, rng(seed ?? hash(String(text).slice(0, 2000))));
  if (qs.length < Math.max(5, Math.ceil(count * 0.6))) throw new Error('AI returned too few usable questions');
  return qs.slice(0, count);
}

// The one entry point: AI if switched on and it works, otherwise the built-in method.
export async function makeExam(text, {count = 20, useAi = false, key = process.env.ANTHROPIC_API_KEY, fetchImpl, seed} = {}) {
  if (useAi && key) { try { const questions = await makeExamWithAI(text, {count, key, fetchImpl, seed}); return {questions, source: 'ai', warnings: []}; } catch (e) { const r = makeExamFromText(text, {count, seed}); r.warnings.unshift('The AI service could not be used (' + e.message + '), so the built-in method was used.'); return r; } }
  return makeExamFromText(text, {count, seed});
}
