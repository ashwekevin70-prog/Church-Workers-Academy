// Making and keeping the exam for each course. The system writes it from the handout; only the admin and director edit it.
import fs from 'node:fs';
import path from 'node:path';
import {get, run, ROOT} from './db.js';
import {setting} from './core.js';
import {pdfToText} from './pdftext.js';
import {makeExam} from './examgen.js';

export const aiOn = () => setting('ai_exams', '1') !== '0' && !!process.env.ANTHROPIC_API_KEY;
export function handoutText(m) {
  if (!m || !m.handout_file) return '';
  try { return pdfToText(fs.readFileSync(path.join(ROOT, 'storage', 'handouts', path.basename(m.handout_file)))); } catch { return ''; }
}
// check an exam written or edited by a person; returns clean JSON text or throws a message
export function cleanExam(questions) {
  if (!Array.isArray(questions) || !questions.length) throw new Error('Add at least one question');
  if (questions.length > 200) throw new Error('An exam can have up to 200 questions');
  const seen = new Set();
  return questions.map((x, i) => {
    const q = String(x && x.q || '').trim(), answer = String(x && x.answer != null ? x.answer : '').trim();
    const options = Array.isArray(x && x.options) ? [...new Set(x.options.map(o => String(o).trim()).filter(Boolean))] : [];
    if (q.length < 5) throw new Error(`Question ${i + 1} is empty`);
    if (q.length > 600) throw new Error(`Question ${i + 1} is too long`);
    if (!answer) throw new Error(`Question ${i + 1} needs a correct answer`);
    if (options.length) { if (options.length < 2) throw new Error(`Question ${i + 1} needs at least two choices`); if (options.length > 6) throw new Error(`Question ${i + 1} has too many choices`); if (!options.includes(answer)) throw new Error(`The correct answer of question ${i + 1} must be one of its choices`); }
    if (seen.has(q.toLowerCase())) throw new Error(`Question ${i + 1} repeats an earlier question`);
    seen.add(q.toLowerCase());
    // the kind of question (what it tests) is optional and is kept when it is one of the three the school uses
    const kind = KINDS.includes(x && x.kind) ? x.kind : undefined, base = options.length ? {q, options, answer} : {q, answer};
    // which handout a question comes from (g), and whether it is a scenario question (s, with sn scenarios wanted from its handout
    // and tn questions taken from it in each sitting),
    // are kept, so the draw still takes the same number from each handout after the exam is edited
    const g = x && typeof x.g === 'string' && x.g.trim() ? x.g.trim().slice(0, 60) : '', sn = Number(x && x.sn), tn = Number(x && x.tn);
    return {...base, ...(kind ? {kind} : {}), ...(g ? {g} : {}), ...(x && x.s ? {s: 1} : {}), ...(Number.isInteger(sn) && sn > 0 && sn < 20 ? {sn} : {}), ...(Number.isInteger(tn) && tn > 0 && tn < 100 ? {tn} : {})};
  });
}
// what a question tests: remembering the teaching, understanding the principle, or applying it in a local church
export const KINDS = ['knowledge', 'understanding', 'application'];
export const mixOf = questions => { const m = {knowledge: 0, understanding: 0, application: 0, untagged: 0}; for (const q of questions || []) m[KINDS.includes(q && q.kind) ? q.kind : 'untagged']++; return m; };
// builds (or rebuilds) the exam of one module from its handout. Never replaces an exam a person wrote unless force is true.
export async function generateExam(moduleId, {text, count, force = false, fetchImpl} = {}) {
  const m = get('SELECT * FROM modules WHERE id=?', moduleId); if (!m) return {ok: false, note: 'Module not found'};
  if (!force && m.exam_src === 'manual' && m.quiz) return {ok: false, skipped: true, note: 'This exam was written by a person, so it was not replaced.'};
  const src = text != null ? String(text) : (m.handout_text && !m.handout_file ? m.handout_text : (handoutText(m) || m.handout_text || ''));
  if (src.length < 300) {
    run('UPDATE modules SET handout_text=?,exam_note=? WHERE id=?', src, 'The handout has too little readable text (it may be a scanned picture). Paste the text of the handout in Admin > Exams, or write the questions yourself.', m.id);
    return {ok: false, note: 'Not enough text to make an exam from.'};
  }
  const n = Math.max(5, Math.min(50, Number(count) || 20)), r = await makeExam(src, {count: n, useAi: aiOn(), fetchImpl, seed: (m.id * 7919 + Date.now()) >>> 0});
  // a machine-written exam never fails over a repeated question: the repeat is simply left out (a person's own exam is still checked strictly)
  const seenQ = new Set(); r.questions = r.questions.filter(x => { const k = String(x && x.q || '').trim().toLowerCase(); return k && !seenQ.has(k) && seenQ.add(k); });
  if (r.questions.length < 5) { run('UPDATE modules SET handout_text=?,exam_note=? WHERE id=?', src, (r.warnings.join(' ') || 'Too few questions could be made.') + ' Paste more text or write the questions yourself.', m.id); return {ok: false, note: 'Too few questions could be made.', warnings: r.warnings}; }
  run('UPDATE modules SET exam_ok=0,quiz=?,exam_src=?,exam_note=?,handout_text=? WHERE id=?', JSON.stringify(cleanExam(r.questions)), r.source, r.warnings.join(' '), src, m.id);
  return {ok: true, count: r.questions.length, source: r.source, warnings: r.warnings};
}
