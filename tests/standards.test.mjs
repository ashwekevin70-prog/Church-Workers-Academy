import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {all, get, run} = await import('../lib/db.js');
const {totp, adminPath} = await import('../lib/core.js');
const srv = await start(0);
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
(await import('../lib/core.js')).setSetting('require_rules', '0'); (await import('../lib/core.js')).setSetting('require_video', '0'); (await import('../lib/core.js')).setSetting('require_pastor', '0'); // the Student Rules and the video review have their own tests (tests/growth.test.mjs)
const base = 'http://127.0.0.1:' + srv.address().port;
let ipn = 1;
function client(ip) {
  let cookie = ''; const addr = ip || '10.1.' + (ipn >> 8) + '.' + (ipn++ & 255);
  const f = async (method, p, body, o = {}) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr, ...(o.headers || {})}; if (cookie) h.cookie = cookie; let b;
    if (o.raw) { b = o.raw; h['content-type'] = 'application/octet-stream'; } else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    const ct = r.headers.get('content-type') || '';
    const j = o.buf ? Buffer.from(await r.arrayBuffer()) : ct.includes('json') ? await r.json() : await r.text();
    return {s: r.status, j, h: r.headers};
  };
  return f;
}
const reg = async (name, email) => { const c = client(); const r = await c('POST', 'register', {name, email, password: 'password123', consent: true}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const login = async (email, password) => { const c = client(); const r = await c('POST', 'login', {email, password}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const apply = (c, program_id, extra = {}) => c('POST', 'applications', {program_id, role_text: 'Usher', testimony: 'To serve my church better', church: 'Gracedale', phone: '0800', pastor_name: 'Pastor Sam', confirm: true, ...extra});
const adminLogin = async () => { const c = client(); const r = await c('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const lecLogin = async (email, password) => { const c = client(); const r = await c('POST', 'lecturer-login', {email, password}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
async function enrollAndPay(c, pid) {
  const a = await apply(c, pid); assert.equal(a.j.status, 'approved', JSON.stringify(a.j));
  const p = await c('POST', 'pay/start', {enrollment_id: a.j.enrollment_id}); assert.ok(p.j.dev, JSON.stringify(p.j));
  const d = await c('POST', 'pay/dev-confirm', {ref: p.j.ref}); assert.equal(d.j.status, 'paid');
  return {enr: a.j.enrollment_id, amount: a.j.amount, ref: p.j.ref};
}
import http from 'node:http';
import {pdfToText} from '../lib/pdftext.js';
import {makeExamFromText, makeExam, parseAiQuestions} from '../lib/examgen.js';
const adminC = await adminLogin();
const fx = n => fs.readFileSync(new URL('./fixtures/' + n, import.meta.url));
const progs = (await client()('GET', 'programs')).j, P1 = progs.find(p => p.fee > 0), FREE = progs.find(p => p.fee === 0);
const idOf = email => get('SELECT id FROM users WHERE email=?', email).id;
const course = async (s, enr) => (await s('GET', 'learn/courses')).j.find(x => x.id === enr);
const openPaid = async (s, pid) => { const a = await apply(s, pid); const enr = a.j.enrollment_id; const p = (await s('POST', 'pay/start', {enrollment_id: enr})).j; await s('POST', 'pay/dev-confirm', {ref: p.ref}); return enr; };

test('the PDF reader finds the text in PDFs made by Chrome, LibreOffice and reportlab', () => {
  for (const f of ['handout-chrome.pdf', 'handout-libreoffice.pdf', 'handout-reportlab.pdf', 'handout-long.pdf']) {
    const t = pdfToText(fx(f)); assert.ok(t.length > 1500, f + ' gave ' + t.length + ' characters');
    for (const w of ['stewards', 'faithful', 'ransom', 'Corinthians']) assert.ok(t.includes(w), `${f} should contain "${w}"`);
    assert.ok(!/\bchur ch\b|\br esponse\b/.test(t), f + ' has stray spaces inside words');
  }
  assert.equal(pdfToText(Buffer.from('not a pdf')), ''); assert.equal(pdfToText(Buffer.alloc(0)), '');
});

test('the exam generator writes fair multiple-choice questions from handout text', () => {
  const text = pdfToText(fx('handout-chrome.pdf')), r = makeExamFromText(text, {count: 12, seed: 7});
  assert.ok(r.questions.length >= 9, 'enough questions: ' + r.questions.length);
  const seen = new Set();
  for (const q of r.questions) {
    assert.ok(q.q.includes('_____'), 'each question has a gap: ' + q.q); assert.equal(q.options.length, 4); assert.equal(new Set(q.options.map(o => o.toLowerCase())).size, 4, 'four different choices');
    assert.ok(q.options.includes(q.answer), 'the answer is one of the choices'); assert.ok(!q.q.toLowerCase().includes(q.answer.toLowerCase()), 'the question does not give the answer away'); assert.ok(!seen.has(q.q), 'no repeated question'); seen.add(q.q);
  }
  assert.equal(JSON.stringify(makeExamFromText(text, {count: 12, seed: 7})), JSON.stringify(r), 'the same handout and seed give the same exam');
  const short = makeExamFromText('A short note.', {count: 10}); assert.equal(short.questions.length, 0); assert.ok(short.warnings.length);
});

test('the AI exam writer is optional: bad output falls back to the built-in method', async () => {
  const text = pdfToText(fx('handout-chrome.pdf')), good = JSON.stringify(Array.from({length: 10}, (_, i) => ({q: `Question number ${i} about stewards?`, options: ['a' + i, 'b' + i, 'c' + i, 'd' + i], answer: 'b' + i})));
  const ok = await makeExam(text, {count: 10, useAi: true, key: 'k', fetchImpl: async () => ({ok: true, json: async () => ({content: [{type: 'text', text: '```json\n' + good + '\n```'}]})})});
  assert.equal(ok.source, 'ai'); assert.equal(ok.questions.length, 10); assert.ok(ok.questions.every(q => q.options.includes(q.answer)));
  for (const f of [async () => ({ok: false, status: 500}), async () => ({ok: true, json: async () => ({content: [{text: 'sorry, I cannot'}]})}), async () => { throw new Error('offline'); }]) {
    const r = await makeExam(text, {count: 10, useAi: true, key: 'k', fetchImpl: f}); assert.equal(r.source, 'auto', 'fell back'); assert.ok(r.questions.length >= 5); assert.ok(/AI service could not be used/.test(r.warnings[0]));
  }
  assert.equal((await makeExam(text, {count: 10, useAi: false, key: 'k', fetchImpl: async () => { throw new Error('must not be called'); }})).source, 'auto', 'AI is not used unless switched on');
  assert.deepEqual(parseAiQuestions('[{"q":"x","options":["a","b"],"answer":"c"}]'), [], 'an answer that is not a choice is dropped');
});

test('uploading a handout makes the exam; only the admin and director can read or change it', async () => {
  const mod = get('SELECT m.id FROM modules m WHERE m.program_id=? ORDER BY pos', P1.id);
  const up = await adminC('PUT', `staff/modules/${mod.id}/handout`, undefined, {raw: fx('handout-chrome.pdf')}); assert.equal(up.s, 200, JSON.stringify(up.j)); assert.equal(up.j.exam.ok, true); assert.ok(up.j.exam.count >= 9);
  const m = get('SELECT quiz,exam_src,handout_text FROM modules WHERE id=?', mod.id); assert.equal(m.exam_src, 'auto'); assert.ok(JSON.parse(m.quiz).length >= 9); assert.ok(m.handout_text.length > 1000);
  // a lecturer cannot see or change it
  assert.equal((await adminC('POST', 'admin/lecturers', {name: 'Exam Lecturer', email: 'examlec@example.org', programs: [P1.id]})).s, 200);
  const tok = /reset\/([A-Za-z0-9_-]{20,})/.exec(all("SELECT html FROM mail_outbox WHERE to_email='examlec@example.org'")[0].html)[1]; assert.equal((await client()('POST', 'reset', {token: tok, password: 'lecturer-pass-1'})).s, 200);
  const L = await lecLogin('examlec@example.org', 'lecturer-pass-1');
  assert.equal((await L('GET', 'exams')).s, 403); assert.equal((await L('GET', 'exams/' + mod.id)).s, 403); assert.equal((await L('PUT', 'exams/' + mod.id, {questions: [{q: 'Hello world', answer: 'a', options: ['a', 'b']}]})).s, 403);
  const prog = (await L('GET', 'staff/programs')).j.find(p => p.id === P1.id); assert.ok(!JSON.stringify(prog).includes('"quiz"'), 'the lecturer is never sent the exam');
  assert.equal((await L('PUT', 'staff/modules/' + mod.id, {title: 'Same', quiz: '[{"q":"Hijack?","answer":"yes"}]'})).s, 403, 'a lecturer cannot swap the exam through the module form');
  const s = await reg('Peeker', 'peeker@example.org'); assert.equal((await s('GET', 'exams')).s, 403);
  // the admin edits it by hand: it becomes a person's exam and a new upload does not replace it
  const ex = (await adminC('GET', 'exams/' + mod.id)).j; assert.ok(ex.questions[0].answer); const qs = ex.questions.slice(0, 10); qs[0] = {q: 'Who wrote 1 Corinthians?', options: ['Paul', 'Peter', 'John', 'Luke'], answer: 'Paul'};
  assert.equal((await adminC('PUT', 'exams/' + mod.id, {questions: qs})).s, 200); assert.equal(get('SELECT exam_src FROM modules WHERE id=?', mod.id).exam_src, 'manual');
  const again = await adminC('PUT', `staff/modules/${mod.id}/handout`, undefined, {raw: fx('handout-libreoffice.pdf')}); assert.equal(again.j.exam.skipped, true); assert.equal(JSON.parse(get('SELECT quiz FROM modules WHERE id=?', mod.id).quiz)[0].answer, 'Paul');
  for (const bad of [[], [{q: 'x', answer: 'a'}], [{q: 'A real question?', options: ['a', 'b'], answer: 'zzz'}], [{q: 'A real question?', options: ['a'], answer: 'a'}], [{q: 'Same question?', options: ['a', 'b'], answer: 'a'}, {q: 'same question?', options: ['a', 'b'], answer: 'a'}]]) assert.equal((await adminC('PUT', 'exams/' + mod.id, {questions: bad})).s, 400, JSON.stringify(bad).slice(0, 60));
  const rebuilt = await adminC('POST', `exams/${mod.id}/regenerate`, {count: 12}); assert.equal(rebuilt.s, 200, JSON.stringify(rebuilt.j)); assert.equal(get('SELECT exam_src FROM modules WHERE id=?', mod.id).exam_src, 'auto');
  const empty = await adminC('POST', `exams/${mod.id}/regenerate`, {count: 10, text: 'Too short.'}); assert.equal(empty.s, 422);
  const pasted = await adminC('POST', `exams/${mod.id}/regenerate`, {count: 10, text: pdfToText(fx('handout-reportlab.pdf'))}); assert.equal(pasted.s, 200, 'pasted text works when a PDF cannot be read');
});

test('main courses: assignments add up to 40 marks, the exam is 60, and 85% is needed', async () => {
  const mods = all('SELECT id FROM modules WHERE program_id=? ORDER BY pos', P1.id), [m1] = mods;
  assert.equal((await adminC('PUT', 'staff/modules/' + m1.id, {assignments: [{title: 'A', marks: 10, brief: 'Write about stewardship.'}, {title: 'B', marks: 20, brief: 'Write about faithfulness.'}]})).s, 400, '30 marks is not 40');
  assert.equal((await adminC('PUT', 'staff/modules/' + m1.id, {assignments: [{title: 'A', marks: 10, brief: 'Write about stewardship.'}, {title: 'B', marks: 30, brief: 'Write about faithfulness.'}]})).s, 200);
  for (const m of mods) { // give every course an exam so a student can finish
    run("UPDATE modules SET quiz=?,exam_src='manual' WHERE id=?", JSON.stringify(Array.from({length: 10}, (_, i) => ({q: `Question ${i + 1}?`, options: ['right', 'wrong1', 'wrong2', 'wrong3'], answer: 'right'}))), m.id);
  }
  const s = await reg('Scorer', 'scorer@example.org'), enr = await openPaid(s, P1.id); let c = await course(s, enr), m = c.modules[0];
  assert.equal(m.assignments.length, 2); assert.deepEqual(m.assignments.map(a => a.marks), [10, 30]); assert.equal(m.pass_mark, 85);
  assert.equal((await s('POST', 'learn/progress', {module_id: m.id})).j.error, 'Take the exam first');
  const allRight = Array(10).fill('right'), r1 = (await s('POST', 'learn/quiz', {module_id: m.id, answers: allRight.map((a, i) => i < 8 ? a : 'x')})).j; assert.equal(r1.pct, 80); assert.equal(r1.marks, 48); assert.equal(r1.max, 60); assert.deepEqual(r1.wrong, [9, 10]);
  assert.match((await s('POST', 'learn/progress', {module_id: m.id})).j.error, /Submit assignment 1 first/);
  assert.equal((await s('POST', 'learn/submit', {module_id: m.id, assignment_no: 3, body: 'x'.repeat(30)})).s, 404, 'there is no assignment 3');
  for (const no of [1, 2]) assert.equal((await s('POST', 'learn/submit', {module_id: m.id, assignment_no: no, body: 'My answer for ' + no})).s, 200);
  assert.equal((await s('POST', 'learn/submit', {module_id: m.id, assignment_no: 1, body: 'again'})).s, 400, 'wait until it is graded');
  assert.match((await s('POST', 'learn/progress', {module_id: m.id})).j.error, /waiting to be graded/);
  const subs = (await adminC('GET', 'staff/submissions')).j.filter(x => x.name === 'Scorer');
  const grade = async (no, score) => adminC('POST', 'staff/grade', {id: subs.find(x => x.assignment_no === no).id, score});
  assert.equal((await grade(1, 11)).s, 400, 'assignment 1 is out of 10'); assert.equal((await grade(2, 31)).s, 400); assert.equal((await grade(1, 8)).s, 200); assert.equal((await grade(2, 24)).s, 200);
  let b = (await s('POST', 'learn/progress', {module_id: m.id})).j.error; assert.match(b, /Your score for this course is 80 out of 100.*85% to pass/, b);
  c = await course(s, enr); assert.equal(c.modules[0].score.total, 80); assert.equal(c.modules[0].score.pct, 80);
  // better exam and a resubmission lift the score to the pass mark
  await s('POST', 'learn/quiz', {module_id: m.id, answers: allRight}); c = await course(s, enr); assert.equal(c.modules[0].score.total, 92, 'best exam attempt counts: 60 + 8 + 24');
  assert.equal((await s('POST', 'learn/progress', {module_id: m.id})).s, 200, '92% passes');
  // finishing every course gives the certificate of completion
  for (const mm of c.modules.slice(1)) {
    await s('POST', 'learn/quiz', {module_id: mm.id, answers: allRight}); for (const a of mm.assignments) { await s('POST', 'learn/submit', {module_id: mm.id, assignment_no: a.no, body: 'Answer ' + a.no}); }
    for (const x of (await adminC('GET', 'staff/submissions')).j.filter(x => x.name === 'Scorer' && x.score == null)) await adminC('POST', 'staff/grade', {id: x.id, score: x.mt ? 0 : (x.assignment_no === 1 ? (mm.assignments.length === 1 ? 40 : 10) : 30)});
    const r = await s('POST', 'learn/progress', {module_id: mm.id}); assert.equal(r.s, 200, JSON.stringify(r.j));
  }
  const tr = (await s('GET', 'learn/transcript')).j.items[0].modules; assert.equal(tr[0].score, 92, 'the transcript uses assignments + exam'); assert.equal(tr[0].grade, 'Credit'); assert.ok(tr.every(x => x.grade && x.score >= 85), JSON.stringify(tr.map(x => [x.score, x.grade])));
  const done = await course(s, enr); assert.equal(done.status, 'completed'); assert.equal(done.cert.status, 'valid'); assert.equal((await s('GET', 'learn/certificate/' + enr)).j.kind, 'completion');
});

test('the free course has its own 7-day study plan and pace from the day the student starts, and closes after it', async () => {
  const s = await reg('Free Pacer', 'freepacer@example.org'); const st = await s('POST', 'free/start', {}); assert.equal(st.s, 200, JSON.stringify(st.j));
  const start = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10), end = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
  run('UPDATE enrollments SET activated=? WHERE id=?', start + ' 08:00:00', st.j.enrollment_id);
  let d = (await s('GET', 'learn/dashboard')).j, p = d.programmes.find(x => x.own_plan);
  assert.ok(p && p.own_plan, 'the free course shows a study plan'); assert.equal(p.own_plan.start, start); assert.equal(p.own_plan.end, end); assert.equal(p.own_plan.days, 7); assert.equal(p.own_plan.closes, true);
  assert.ok(p.pace, 'the free course has a pace'); assert.equal(p.pace.plan.length, p.pace.total, 'a finish-by date for each course');
  const adm = await adminLogin();
  assert.equal((await adm('POST', `admin/enrollments/${st.j.enrollment_id}/fresh-days`, {})).s, 409, 'no fresh start while the days are still running');
  // after the 7 days the handouts close; the student cannot restart, only the school can give fresh days
  run('UPDATE enrollments SET activated=? WHERE id=?', new Date(Date.now() - 9 * 864e5).toISOString().slice(0, 10) + ' 08:00:00', st.j.enrollment_id);
  const h = get('SELECT h.id FROM handouts h JOIN modules m ON m.id=h.module_id WHERE m.program_id=? ORDER BY m.pos,h.pos LIMIT 1', FREE.id);
  const closed = await s('GET', 'lc/handout/' + h.id); assert.equal(closed.s, 403); assert.match(closed.j.error, /days ended/);
  assert.equal((await s('POST', 'free/restart', {enrollment_id: st.j.enrollment_id})).s, 404, 'students have no Start again');
  assert.equal((await s('POST', `admin/enrollments/${st.j.enrollment_id}/fresh-days`, {})).s >= 400, true, 'only the admin');
  assert.equal((await adm('POST', `admin/enrollments/${st.j.enrollment_id}/fresh-days`, {})).s, 200);
  assert.equal((await s('GET', 'lc/handout/' + h.id)).s, 200, 'open again after a fresh start');
});

test('starting the free course sends a welcome email with the 7-day study plan and, when on, how learning checks work', async () => {
  const {all: a, get: g} = await import('../lib/db.js'), {lcGuide, daysText} = await import('../lib/checks.js');
  const s = await reg('Free Welcome', 'freewelcome@example.org'); assert.equal((await s('POST', 'free/start', {})).s, 200);
  const m = a('SELECT subject,html FROM mail_outbox WHERE to_email=? ORDER BY id', 'freewelcome@example.org').find(x => x.subject.startsWith('Welcome to '));
  assert.ok(m, 'a welcome email is sent'); assert.match(m.html, /Your study plan:/); assert.match(m.html, /7 days for 5 short courses/); assert.match(m.html, /try again 2 hours after your last attempt/); assert.match(m.html, /Everything closes at the end of/); assert.match(m.html, /3 new handouts a day, every day/); assert.match(m.html, /at least 50 words/); assert.match(m.html, /You need 85% to pass/); assert.doesNotMatch(m.html, /reflection/); assert.match(m.html, /#dashboard/);
  const p = g('SELECT * FROM programs WHERE fee=0 AND active=1 ORDER BY pos,id LIMIT 1');
  if (p.lc) assert.match(m.html, /learning checks/); else assert.doesNotMatch(m.html, /learning checks/);
  assert.match(lcGuide({lc: 1}), /Read the handout/); assert.equal(lcGuide({lc: 0}), '');
  assert.equal(daysText([1, 2, 3, 4, 5, 6]), 'Monday to Saturday'); assert.equal(daysText([1, 3]), 'Monday and Wednesday'); assert.equal(daysText([0, 1, 2, 3, 4, 5, 6]), 'every day');
  assert.equal((await s('POST', 'free/start', {})).j.existing, true);
  assert.equal(a('SELECT 1 FROM mail_outbox WHERE to_email=? AND subject LIKE ?', 'freewelcome@example.org', 'Welcome to %').length, 1, 'starting again sends no second welcome');
});

test('the free course: handouts three a day, a timed exam with an 85% pass mark, certificate of attendance', async () => {
  assert.ok(FREE, 'the free course exists'); assert.equal(FREE.fee, 0);
  const s = await reg('Free Learner', 'freelearner@example.org'); const st = await s('POST', 'free/start', {}); assert.equal(st.s, 200, JSON.stringify(st.j)); const enr = st.j.enrollment_id;
  assert.equal((await s('POST', 'free/start', {})).j.existing, true, 'starting twice does not make a second place');
  let c = await course(s, enr); assert.equal(c.status, 'active'); assert.equal(c.grading, 'exam_only'); assert.equal(c.cert_kind, 'attendance'); assert.ok(c.modules.every(m => m.assignments.length === 0));
  const m = c.modules[0]; assert.match(m.title, /^FREE 101/); assert.match(c.modules[1].title, /^FREE 102/); assert.match(c.modules[2].title, /^FREE 103/); assert.match(c.modules[3].title, /^FREE 104/); assert.match(c.modules[4].title, /^FREE 105/); assert.equal(c.modules.length, 5, 'all five free courses are live');
  assert.equal((await s('POST', 'learn/submit', {module_id: m.id, body: 'hello there'})).s, 400, 'no written assignments in the free course');
  assert.equal((await s('POST', `lc/quiz/${m.id}/start`, {})).s, 403, 'the exam waits for the handouts');
  const hs = get('SELECT COUNT(*) n FROM handouts WHERE module_id=?', m.id).n; assert.equal(hs, 4);
  const fifty = 'I learned that God chooses ordinary people like me. '.repeat(6);
  const readOne = async id => {
    let h = (await s('GET', 'lc/handout/' + id)).j;
    while (!h.done_reading) { assert.ok(h.waiting.length, 'a checkpoint stops the reading'); for (const w of h.waiting) h = (await s('POST', 'lc/checkpoint/' + w.id, {answer: 'In my own words, God makes ordinary people useful.'})).j.handout; }
    if (!readOne.short) { readOne.short = 1; assert.equal((await s('POST', 'lc/response/' + id, {body: 'Too short to count.'})).s, 400, 'a response needs 50 words'); }
    assert.equal((await s('POST', 'lc/response/' + id, {body: fifty})).s, 200);
  };
  const ids = all('SELECT id FROM handouts WHERE module_id=? ORDER BY pos', m.id).map(x => x.id);
  for (const id of ids.slice(0, 3)) await readOne(id);
  const fourth = await s('GET', 'lc/handout/' + ids[3]); assert.equal(fourth.s, 403); assert.match(fourth.j.error, /Day 1's handouts are open/, 'three handouts a day');
  run('UPDATE enrollments SET activated=? WHERE id=?', new Date(Date.now() - 864e5).toISOString().slice(0, 19).replace('T', ' '), enr);
  await readOne(ids[3]);
  // the exam: 20 questions drawn from the 52, 25 minutes, and the pass mark must be reached to finish
  const take = async right => {
    const q = (await s('POST', `lc/quiz/${m.id}/start`, {})).j; assert.equal(q.questions.length, 20); assert.equal(q.minutes, 25); assert.ok(q.questions.every(x => !('answer' in x)), 'answers are never sent');
    const items = JSON.parse(get('SELECT items FROM quiz_sessions WHERE id=?', q.session_id).items);
    return (await s('POST', 'learn/quiz', {module_id: m.id, session_id: q.session_id, answers: items.map((x, i) => i < right ? x.answer : 'wrong')})).j;
  };
  let r = await take(16); assert.equal(r.pct, 80); assert.equal(r.passed, false); assert.equal(r.pass_mark, 85);
  assert.match((await s('POST', 'learn/progress', {module_id: m.id})).j.error, /You need 85% to pass/);
  const wait = await s('POST', `lc/quiz/${m.id}/start`, {}); assert.equal(wait.s, 403); assert.match(wait.j.error, /next attempt opens 2 hours after your last one, in 1 hour 5\d minutes|in 2 hours/, 'a retake waits 2 hours');
  run("UPDATE quiz_attempts SET created=datetime('now','-3 hours') WHERE enrollment_id=?", enr);
  r = await take(18); assert.equal(r.pct, 90); assert.equal(r.passed, true);
  assert.equal((await s('POST', 'learn/progress', {module_id: m.id})).s, 200, 'a pass finishes FREE 101');
  c = await course(s, enr); assert.equal(c.status, 'active', 'the programme is not finished until FREE 102 is done too');
  // FREE 102: five handouts, then 25 questions in 30 minutes, five from each handout and a scenario question from each
  const m2 = c.modules[1], ids2 = all('SELECT id FROM handouts WHERE module_id=? ORDER BY pos', m2.id).map(x => x.id); assert.equal(ids2.length, 5);
  for (const id of ids2.slice(0, 2)) await readOne(id);
  assert.equal((await s('GET', 'lc/handout/' + ids2[2])).s, 403, 'Day 2 opens six handouts in all');
  run('UPDATE enrollments SET activated=? WHERE id=?', new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 19).replace('T', ' '), enr);
  for (const id of ids2.slice(2)) await readOne(id);
  const q2 = (await s('POST', `lc/quiz/${m2.id}/start`, {})).j; assert.equal(q2.questions.length, 25); assert.equal(q2.minutes, 30);
  const bank2 = JSON.parse(get('SELECT quiz FROM modules WHERE id=?', m2.id).quiz), byQ = new Map(bank2.map(x => [x.q, x]));
  const items2 = JSON.parse(get('SELECT items FROM quiz_sessions WHERE id=?', q2.session_id).items), per = {}, scen = {};
  for (const x of items2) { const b = byQ.get(x.q); per[b.g] = (per[b.g] || 0) + 1; if (b.s) scen[b.g] = (scen[b.g] || 0) + 1; }
  assert.deepEqual(Object.values(per), [5, 5, 5, 5, 5].slice(0, Object.keys(per).length)); assert.equal(Object.keys(per).length, 5, 'five questions from each of the five handouts');
  assert.ok(Object.keys(per).every(g => scen[g] >= 1), 'at least one scenario question from each handout');
  r = (await s('POST', 'learn/quiz', {module_id: m2.id, session_id: q2.session_id, answers: items2.map(x => x.answer)})).j; assert.equal(r.pct, 100);
  assert.equal((await s('POST', 'learn/progress', {module_id: m2.id})).s, 200);
  c = await course(s, enr); assert.equal(c.status, 'active', 'the programme is not finished until FREE 103 is done too');
  // FREE 103: four handouts (13 in all, so they open on Day 5), then 20 questions in 25 minutes, five from each handout
  const m3 = c.modules[2], ids3 = all('SELECT id FROM handouts WHERE module_id=? ORDER BY pos', m3.id).map(x => x.id); assert.equal(ids3.length, 4);
  run('UPDATE enrollments SET activated=? WHERE id=?', new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 19).replace('T', ' '), enr);
  for (const id of ids3.slice(0, 3)) await readOne(id);
  assert.equal((await s('GET', 'lc/handout/' + ids3[3])).s, 403, 'Day 4 opens twelve handouts in all');
  run('UPDATE enrollments SET activated=? WHERE id=?', new Date(Date.now() - 4 * 864e5).toISOString().slice(0, 19).replace('T', ' '), enr);
  await readOne(ids3[3]);
  const q3 = (await s('POST', `lc/quiz/${m3.id}/start`, {})).j; assert.equal(q3.questions.length, 20); assert.equal(q3.minutes, 25);
  const bank3 = JSON.parse(get('SELECT quiz FROM modules WHERE id=?', m3.id).quiz), byQ3 = new Map(bank3.map(x => [x.q, x]));
  const items3 = JSON.parse(get('SELECT items FROM quiz_sessions WHERE id=?', q3.session_id).items), per3 = {}, scen3 = {};
  for (const x of items3) { const b = byQ3.get(x.q); per3[b.g] = (per3[b.g] || 0) + 1; if (b.s) scen3[b.g] = (scen3[b.g] || 0) + 1; }
  assert.deepEqual(Object.values(per3), [5, 5, 5, 5], 'five questions from each of the four handouts'); assert.ok(Object.keys(per3).every(g => scen3[g] >= 1), 'a scenario question from each handout');
  r = (await s('POST', 'learn/quiz', {module_id: m3.id, session_id: q3.session_id, answers: items3.map(x => x.answer)})).j; assert.equal(r.pct, 100);
  assert.equal((await s('POST', 'learn/progress', {module_id: m3.id})).s, 200);
  c = await course(s, enr); assert.equal(c.status, 'active', 'the programme is not finished until FREE 104 is done too');
  // FREE 104: four handouts (17 in all, so the last opens on Day 6), then 20 questions in 25 minutes, five from each handout
  const m4 = c.modules[3], ids4 = all('SELECT id FROM handouts WHERE module_id=? ORDER BY pos', m4.id).map(x => x.id); assert.equal(ids4.length, 4);
  for (const id of ids4.slice(0, 2)) await readOne(id);
  assert.equal((await s('GET', 'lc/handout/' + ids4[2])).s, 403, 'Day 5 opens fifteen handouts in all');
  run('UPDATE enrollments SET activated=? WHERE id=?', new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 19).replace('T', ' '), enr);
  for (const id of ids4.slice(2)) await readOne(id);
  const q4 = (await s('POST', `lc/quiz/${m4.id}/start`, {})).j; assert.equal(q4.questions.length, 20); assert.equal(q4.minutes, 25);
  const bank4 = JSON.parse(get('SELECT quiz FROM modules WHERE id=?', m4.id).quiz), byQ4 = new Map(bank4.map(x => [x.q, x]));
  const items4 = JSON.parse(get('SELECT items FROM quiz_sessions WHERE id=?', q4.session_id).items), per4 = {}, scen4 = {};
  for (const x of items4) { const b = byQ4.get(x.q); per4[b.g] = (per4[b.g] || 0) + 1; if (b.s) scen4[b.g] = (scen4[b.g] || 0) + 1; }
  assert.deepEqual(Object.values(per4), [5, 5, 5, 5], 'five questions from each of the four handouts'); assert.ok(Object.keys(per4).every(g => scen4[g] >= 1), 'a scenario question from each handout');
  r = (await s('POST', 'learn/quiz', {module_id: m4.id, session_id: q4.session_id, answers: items4.map(x => x.answer)})).j; assert.equal(r.pct, 100);
  assert.equal((await s('POST', 'learn/progress', {module_id: m4.id})).s, 200);
  c = await course(s, enr); assert.equal(c.status, 'active', 'the programme is not finished until FREE 105 is done too');
  // FREE 105: four handouts (21 in all, so the last opens on Day 7), then 20 of 53 questions in 25 minutes, five from each handout
  const m5 = c.modules[4], ids5 = all('SELECT id FROM handouts WHERE module_id=? ORDER BY pos', m5.id).map(x => x.id); assert.equal(ids5.length, 4);
  await readOne(ids5[0]);
  assert.equal((await s('GET', 'lc/handout/' + ids5[1])).s, 403, 'Day 6 opens eighteen handouts in all');
  run('UPDATE enrollments SET activated=? WHERE id=?', new Date(Date.now() - 6 * 864e5).toISOString().slice(0, 19).replace('T', ' '), enr);
  for (const id of ids5.slice(1)) await readOne(id);
  const q5 = (await s('POST', `lc/quiz/${m5.id}/start`, {})).j; assert.equal(q5.questions.length, 20); assert.equal(q5.minutes, 25);
  const bank5 = JSON.parse(get('SELECT quiz FROM modules WHERE id=?', m5.id).quiz), byQ5 = new Map(bank5.map(x => [x.q, x]));
  const items5 = JSON.parse(get('SELECT items FROM quiz_sessions WHERE id=?', q5.session_id).items), per5 = {}, scen5 = {};
  for (const x of items5) { const b = byQ5.get(x.q); per5[b.g] = (per5[b.g] || 0) + 1; if (b.s) scen5[b.g] = (scen5[b.g] || 0) + 1; }
  assert.deepEqual(Object.values(per5), [5, 5, 5, 5], 'five questions from each of the four handouts'); assert.ok(Object.keys(per5).every(g => scen5[g] >= 1), 'a scenario question from each handout');
  r = (await s('POST', 'learn/quiz', {module_id: m5.id, session_id: q5.session_id, answers: items5.map(x => x.answer)})).j; assert.equal(r.pct, 100);
  assert.equal((await s('POST', 'learn/progress', {module_id: m5.id})).s, 200);
  c = await course(s, enr); assert.equal(c.status, 'completed'); const cert = (await s('GET', 'learn/certificate/' + enr)).j; assert.equal(cert.kind, 'attendance');
  const ft = (await s('GET', 'learn/transcript')).j.items[0].modules; assert.equal(ft[0].score, 90);
  const v = (await client()('GET', 'verify/' + cert.serial)).j; assert.equal(v.valid, true); assert.equal(v.kind, 'attendance');
});

test('course materials are view-only for students', async () => {
  const mod = get('SELECT id,handout_file,handout_url FROM modules WHERE program_id=? ORDER BY pos', P1.id), id = mod.id;;
  const srvAudio = http.createServer((req, res) => { const body = Buffer.alloc(1000, 7), m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ''); if (m) { const a = +m[1], z = m[2] ? +m[2] : 999; res.writeHead(206, {'Content-Type': 'audio/mpeg', 'Content-Range': `bytes ${a}-${z}/1000`, 'Content-Length': z - a + 1, 'Accept-Ranges': 'bytes'}); res.end(body.subarray(a, z + 1)); } else { res.writeHead(200, {'Content-Type': 'audio/mpeg', 'Content-Length': 1000, 'Accept-Ranges': 'bytes'}); res.end(body); } }).listen(0);
  await new Promise(r => srvAudio.once('listening', r)); const aurl = `http://127.0.0.1:${srvAudio.address().port}/secret-private-name.mp3`;
  run('UPDATE modules SET audio_url=? WHERE id=?', aurl, id);
  const s = await reg('Viewer', 'viewer@example.org'), enr = await openPaid(s, P1.id), c = await course(s, enr), mm = c.modules.find(x => x.id === id);
  assert.ok(!JSON.stringify(c).includes('secret-private-name'), 'the real audio address is never sent to the browser'); assert.equal(mm.audio, true); assert.equal(mm.has_pdf, true);
  const pdf = await s('GET', `files/handout/${id}?download=1`, undefined, {buf: true}); assert.equal(pdf.s, 403, 'a student cannot get the original PDF, with or without ?download=1'); assert.notEqual(pdf.j.slice(0, 4).toString(), '%PDF');
  assert.match((await adminC('GET', `files/handout/${id}?download=1`, undefined, {buf: true})).h.get('content-disposition'), /attachment/, 'staff may download');
  const {available} = await import('../lib/pages.js');
  const infoR = await s('GET', `files/handout/${id}/info`), info = infoR.j;
  if (available()) {
    assert.equal(info.mode, 'images'); assert.ok(info.pages >= 1);
    const pg1 = await s('GET', `files/handout/${id}/page/1`, undefined, {buf: true}); assert.equal(pg1.s, 200); assert.equal(pg1.h.get('content-type'), 'image/jpeg'); assert.equal(pg1.j[0], 0xff); assert.equal(pg1.j[1], 0xd8, 'a real JPEG picture of the page'); assert.match(pg1.h.get('cache-control'), /no-store/);
    assert.equal((await s('GET', `files/handout/${id}/page/${info.pages + 1}`)).s, 404); assert.equal((await s('GET', `files/handout/${id}/page/0`)).s, 404);
    const outsider0 = await reg('Outsider Pages', 'outsiderpages@example.org'); assert.equal((await outsider0('GET', `files/handout/${id}/page/1`)).s, 403); assert.equal((await client()('GET', `files/handout/${id}/page/1`)).s, 401);
  } else assert.equal((await s('GET', `files/handout/${id}/info`)).s, 503, 'without the page tools a student gets a message, never the PDF');
  assert.equal((await s('GET', `files/audio/${id}`, undefined, {buf: true})).s, 403, 'a plain download request for audio is refused');
  assert.equal((await s('GET', `files/audio/${id}`, undefined, {buf: true, headers: {'sec-fetch-dest': 'document', 'sec-fetch-mode': 'navigate'}})).s, 403, 'opening the audio address directly is refused');
  const a1 = await s('GET', `files/audio/${id}`, undefined, {buf: true, headers: {'sec-fetch-dest': 'audio', 'sec-fetch-mode': 'no-cors'}}); assert.equal(a1.s, 200); assert.equal(a1.j.length, 1000); assert.equal(a1.h.get('content-type'), 'audio/mpeg'); assert.equal(a1.h.get('content-disposition'), 'inline');
  const f = await fetch(base + `/api/files/audio/${id}`, {headers: {'x-cwa': '1', 'x-form-ms': '60000', cookie: 'cwa=' + (await (async () => { const c2 = client(); const r = await c2('POST', 'login', {email: 'viewer@example.org', password: 'password123'}); return ''; })())}}); await f.arrayBuffer();
  const outsider = await reg('Outsider', 'outsider@example.org'); assert.equal((await outsider('GET', `files/handout/${id}`)).s, 403); assert.equal((await outsider('GET', `files/audio/${id}`)).s, 403); assert.equal((await client()('GET', `files/audio/${id}`)).s, 401);
  srvAudio.close();
});

test('every sign-in, action and minute of study is recorded', async () => {
  const s = await reg('Tracked', 'tracked@example.org'), uid = idOf('tracked@example.org'); await s('POST', 'logout'); const s2 = await login('tracked@example.org', 'password123');
  const enr = await openPaid(s2, P1.id), c = await course(s2, enr), m = c.modules[0];
  assert.equal((await s2('POST', 'activity/ping', {module_id: m.id})).j.added, 0, 'the first signal only starts the clock');
  run('UPDATE presence SET last_ms=? WHERE user_id=?', Date.now() - 30000, uid); assert.equal((await s2('POST', 'activity/ping', {module_id: m.id})).j.added, 30);
  run('UPDATE presence SET last_ms=? WHERE user_id=?', Date.now() - 600000, uid); assert.equal((await s2('POST', 'activity/ping', {module_id: m.id})).j.added, 0, 'a long gap (the page was closed) adds nothing');
  assert.equal((await s2('POST', 'activity/event', {kind: 'handout_open', module_id: m.id})).s, 200); assert.equal((await s2('POST', 'activity/event', {kind: 'steal_data'})).s, 400, 'only known events');
  await s2('POST', 'learn/quiz', {module_id: m.id, answers: ['a']}); await s2('POST', 'learn/submit', {module_id: m.id, body: 'my work here'});
  const mine = (await s2('GET', 'me/activity')).j; assert.ok(mine.logins >= 2); assert.ok(mine.total_minutes >= 0);
  const act = (await adminC('GET', `staff/students/${uid}/activity`)).j, kinds = act.events.map(e => e.kind);
  for (const k of ['register', 'login', 'logout', 'apply', 'payment', 'handout_open', 'exam', 'assignment_submit']) assert.ok(kinds.includes(k), 'recorded: ' + k + ' in ' + kinds.join());
  assert.ok(act.sessions.length >= 2); assert.ok(act.sessions[0].ip !== undefined, 'the admin sees addresses'); assert.equal(act.per_module[0].title, m.title); assert.equal(act.logins, 2);
  const csv = await adminC('GET', `staff/students/${uid}/activity.csv`); assert.equal(csv.s, 200); assert.match(csv.h.get('content-type'), /csv/); assert.match(csv.j, /"login"/);
  assert.equal((await s2('GET', `staff/students/${uid}/activity`)).s, 403, 'a student cannot read activity records');
  assert.equal((await adminC('POST', 'admin/lecturers', {name: 'Other Lec', email: 'otherlec@example.org', programs: [FREE.id]})).s, 200);
  const tok = /reset\/([A-Za-z0-9_-]{20,})/.exec(all("SELECT html FROM mail_outbox WHERE to_email='otherlec@example.org'")[0].html)[1]; await client()('POST', 'reset', {token: tok, password: 'lecturer-pass-2'});
  const L = await lecLogin('otherlec@example.org', 'lecturer-pass-2'); assert.equal((await L('GET', `staff/students/${uid}/activity`)).s, 403, 'a lecturer of another programme cannot');
  assert.ok(all("SELECT 1 FROM activity WHERE user_id=? AND kind='viewed_activity'", 0).length >= 0);
});

test('the Director: invited by the admin, sees the whole Academy, changes nothing but exams', async () => {
  assert.equal((await adminC('POST', 'admin/directors', {name: 'Kevin Director', email: 'director@example.org'})).s, 200);
  const tok = /reset\/([A-Za-z0-9_-]{20,})/.exec(all("SELECT html FROM mail_outbox WHERE to_email='director@example.org'")[0].html)[1]; assert.equal((await client()('POST', 'reset', {token: tok, password: 'director-pass-1'})).s, 200);
  assert.equal((await client()('POST', 'login', {email: 'director@example.org', password: 'director-pass-1'})).s, 401, 'the director does not sign in at the student door');
  const D = await lecLogin('director@example.org', 'director-pass-1'); assert.equal((await D('GET', 'me')).j.role, 'director');
  const o = (await D('GET', 'director/overview')); assert.equal(o.s, 200);
  for (const k of ['totals', 'money', 'fund', 'trend', 'programmes', 'pace', 'teaching', 'standards', 'engagement', 'recent']) assert.ok(k in o.j, 'overview has ' + k);
  assert.equal(o.j.trend.length, 12); assert.ok(o.j.totals.students >= 5); assert.ok(o.j.programmes.length >= 8); assert.ok(o.j.standards.modules >= 30);
  assert.equal((await (await reg('Nosy', 'nosy@example.org'))('GET', 'director/overview')).s, 403); assert.equal((await adminC('GET', 'director/overview')).s, 200);
  assert.equal((await D('GET', 'exams')).s, 200); assert.equal((await D('GET', 'staff/students')).s, 200); assert.equal((await D('GET', `staff/students/${idOf('tracked@example.org')}/activity`)).s, 200);
  const mod = get('SELECT id FROM modules ORDER BY id'); const ex = (await D('GET', 'exams/' + mod.id)).j; assert.ok(Array.isArray(ex.questions));
  for (const [m, p, b] of [['PUT', 'staff/modules/' + mod.id, {title: 'x'}], ['POST', 'admin/programs', {title: 'x'}], ['PUT', 'admin/settings', {}], ['POST', 'admin/vouchers', {}], ['GET', 'admin/payments'], ['POST', 'admin/directors', {name: 'x', email: 'x@y.org'}], ['PUT', 'admin/site', {}], ['GET', 'staff/overview'], ['POST', 'staff/grade', {id: 1, score: 1}]]) assert.equal((await D(m, p, b)).s, 403, `${m} ${p} is closed to the director`);
  assert.equal((await adminC('PUT', `admin/directors/${idOf('director@example.org')}`, {active: false})).s, 200); assert.equal((await D('GET', 'director/overview')).s, 401, 'a suspended director is signed out');
});

test('the site editor: home page, social links, donations and certificate wording', async () => {
  const before = (await client()('GET', 'config')).j; assert.ok(before.site.home.headline.startsWith('Equipping those who serve')); assert.deepEqual(before.site.socials, []);
  const get_ = (await adminC('GET', 'admin/site')).j, edit = JSON.parse(JSON.stringify(get_)); edit.home.headline = 'Training that serves the Church.'; edit.name = 'Gracedale Academy';
  for (const bad of [{facebook: 'javascript:alert(1)'}, {instagram: 'http://insecure.example.org/x'}, {x: '@a'}, {whatsapp: '@notalink'}, {youtube: 'has spaces'}, {website: 'https://nodot'}]) assert.equal((await adminC('PUT', 'admin/site', {...edit, socials: bad})).s, 400, JSON.stringify(bad));
  assert.equal((await client()('GET', 'config')).j.site.name, 'Church Workers Academy', 'a refused save changed nothing');
  edit.socials = {facebook: '@gracedale', youtube: 'gracedale', x: 'https://x.com/gracedale', whatsapp: 'https://chat.whatsapp.com/abc123', website: 'https://gracedale.org'}; edit.donate = {...edit.donate, purposes: 'Scholarship fund\nLibrary', amounts: '3000, 7000', bank_name: 'GTBank', bank_account_name: 'Gracedale Church', bank_account_number: '0123456789'}; edit.cert = {title: 'Certificate of Excellence', text: 'has gloriously completed the', footer: 'Gracedale, Abuja'};
  assert.equal((await adminC('PUT', 'admin/site', edit)).s, 200);
  const c = (await client()('GET', 'config')).j.site; assert.equal(c.home.headline, 'Training that serves the Church.'); assert.equal(c.name, 'Gracedale Academy');
  assert.deepEqual(c.socials.map(x => x.key), ['facebook', 'youtube', 'x', 'whatsapp', 'website']); assert.equal(c.socials[0].url, 'https://facebook.com/gracedale'); assert.equal(c.socials[1].url, 'https://youtube.com/@gracedale'); assert.ok(c.socials.every(x => x.url.startsWith('https://')));
  assert.deepEqual(c.donate.purposes, ['Scholarship fund', 'Library']); assert.deepEqual(c.donate.amounts, [3000, 7000]); assert.equal(c.donate.bank.account_number, '0123456789'); assert.equal(c.cert.title, undefined, 'the title is fixed by the kind of certificate');
  assert.equal((await (await reg('Editor Wannabe', 'wannabe@example.org'))('PUT', 'admin/site', edit)).s, 403);
  // logo, signature and certificate background: add and remove
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  for (const k of ['logo', 'signature']) { assert.equal((await adminC('PUT', 'admin/brand/' + k, undefined, {raw: png})).s, 200, k); assert.equal((await client()('GET', 'brand/' + k, undefined, {buf: true})).s, 200); }
  assert.equal((await client()('GET', 'config')).j.has_logo, true); assert.equal((await adminC('PUT', 'admin/brand/logo', undefined, {raw: Buffer.from('<script>alert(1)</script>')})).s, 400, 'only real images');
  assert.equal((await adminC('DELETE', 'admin/brand/logo')).s, 200); assert.equal((await client()('GET', 'brand/logo')).s, 404); assert.equal((await client()('GET', 'config')).j.has_logo, false); assert.equal((await adminC('DELETE', 'admin/brand/../../etc')).s, 404);
  assert.equal((await adminC('PUT', 'admin/brand/certbg', undefined, {raw: png})).s, 404, 'no certificate background any more');
});

test('donations: purposes, messages, receipts and the public impact figures', async () => {
  const c = client(), r = await c('POST', 'give', {amount: 5000, purpose: 'Library', name: 'Ada Giver', email: 'ada.giver@example.org', message: 'God bless the work'}); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.ok(r.j.ref);
  const row = get('SELECT * FROM payments WHERE ref=?', r.j.ref); assert.equal(row.purpose, 'Library'); assert.equal(row.note, 'God bless the work'); assert.equal(row.amount, 5000);
  const other = await c('POST', 'give', {amount: 2000, purpose: '<script>x</script>', name: 'Odd', email: 'odd@example.org'}); assert.equal(get('SELECT purpose FROM payments WHERE ref=?', other.j.ref).purpose, 'Scholarship fund', 'an unknown purpose becomes the first one');
  assert.equal((await c('POST', 'give', {amount: 0, name: 'x', email: 'x@y.org'})).s, 400, 'too small'); assert.equal((await c('POST', 'give', {amount: 5000, name: 'x', email: 'bad'})).s, 400);
  await c('POST', 'pay/dev-confirm', {ref: r.j.ref}); await c('POST', 'pay/dev-confirm', {ref: other.j.ref});
  assert.ok(all("SELECT 1 FROM mail_outbox WHERE to_email='ada.giver@example.org'").length, 'a receipt is emailed');
  const d = (await adminC('GET', 'admin/donations')).j; assert.ok(d.by_purpose.some(x => x.purpose === 'Library' && x.total === 5000)); assert.ok(d.recent.some(x => x.note === 'God bless the work'));
  const imp = (await client()('GET', 'config')).j.site.donate.impact; assert.ok(imp.scholarship_raised >= 2000); assert.ok(imp.donors >= 2);
  assert.equal((await client()('GET', 'admin/donations')).s, 401);
});


test('shutdown', () => srv.close());

test('the free course is loaded from lib/free: FREE 101 to FREE 105 handouts, checkpoints in place, the exam banks and the 7-day rules', async () => {
  const {get: g, all: a} = await import('../lib/db.js'), {FREE_COURSE, FREE_PLAN} = await import('../lib/free-course.js'), {sectionsOf, LC} = await import('../lib/checks.js');
  const p = g('SELECT * FROM programs WHERE title=?', FREE_COURSE.title); assert.equal(p.lc, 1);
  assert.deepEqual(LC(p) && [LC(p).per_day, LC(p).min_words, LC(p).window, LC(p).reflect, LC(p).exam_pass, LC(p).exam_gap_hours], [3, 50, 7, false, true, 2]);
  assert.equal(LC(null).per_day, 1, 'other programmes keep the school-wide settings'); assert.equal(LC(null).window, 0);
  assert.equal(FREE_PLAN.length, 5); for (const t of FREE_PLAN) assert.ok(p.about.includes(t), 'the about text names all five courses');
  const m = g('SELECT * FROM modules WHERE program_id=? ORDER BY pos LIMIT 1', p.id); assert.equal(m.quiz_draw, 20); assert.equal(m.quiz_minutes, 25);
  const bank = JSON.parse(m.quiz); assert.equal(bank.length, 52); assert.ok(bank.every(q => q.options.length === 4 && q.options.includes(q.answer)));
  assert.equal(bank[0].answer, 'Not many'); assert.equal(bank[51].answer.slice(0, 18), 'God answered Moses');
  const hs = a('SELECT * FROM handouts WHERE module_id=? ORDER BY pos', m.id); assert.equal(hs.length, 4);
  for (const h of hs) {
    assert.ok(h.reflect_q.length > 40, 'each handout has its daily response question'); assert.doesNotMatch(h.body, /@checkpoint|^title:|CHURCH WORKERS ACADEMY|Daily Response/m);
    const cps = a('SELECT * FROM checkpoints WHERE handout_id=? ORDER BY pos', h.id), n = sectionsOf(h.body).length;
    assert.equal(cps.length, 3); assert.ok(cps.every(c => c.kind === 'short' && c.after >= 1 && c.after <= n));
  }
  assert.match(sectionsOf(hs[0].body)[a('SELECT after FROM checkpoints WHERE handout_id=? ORDER BY pos', hs[0].id)[0].after - 1], /## Five Things God Chooses/, 'the first checkpoint comes after the section it asks about');
  assert.ok(bank.every((q, i) => q.g === 'Handout ' + (i < 13 ? 1 : i < 26 ? 2 : i < 40 ? 3 : 4)) && bank.filter(q => q.s).length === 17, 'each FREE 101 question says which handout it is from');
  // FREE 102: five handouts and a 65-question bank, 25 drawn, 30 minutes
  const m2 = g('SELECT * FROM modules WHERE program_id=? AND title LIKE ?', p.id, 'FREE 102%'); assert.equal(m2.quiz_draw, 25); assert.equal(m2.quiz_minutes, 30);
  const bank2 = JSON.parse(m2.quiz); assert.equal(bank2.length, 65); assert.ok(bank2.every(q => q.options.length === 4 && q.options.includes(q.answer)));
  assert.equal(bank2.filter(q => q.s).length, 25, '25 scenario questions'); assert.equal(new Set(bank2.map(q => q.g)).size, 5);
  assert.match(bank2[0].answer, /^We are saved by grace/); assert.match(bank2[64].answer, /^Finish her course with joy/);
  const hs2 = a('SELECT * FROM handouts WHERE module_id=? ORDER BY pos', m2.id); assert.equal(hs2.length, 5);
  assert.deepEqual(hs2.map(h => h.title), FREE_COURSE.modules[1].handouts.map(h => h.title)); assert.equal(hs2[0].title, 'Saved to Serve: What Christian Service Is');
  for (const h of hs2) { assert.doesNotMatch(h.body, /@checkpoint|Daily Response|\\\*/); assert.equal(a('SELECT 1 FROM checkpoints WHERE handout_id=?', h.id).length, 3); }
  assert.match(sectionsOf(hs2[0].body)[a('SELECT after FROM checkpoints WHERE handout_id=? ORDER BY pos', hs2[0].id)[0].after - 1], /## The Bible's Words for Service/);
  // FREE 103: four handouts and a 52-question bank, 20 drawn, 25 minutes
  const m3 = g('SELECT * FROM modules WHERE program_id=? AND title LIKE ?', p.id, 'FREE 103%'); assert.equal(m3.quiz_draw, 20); assert.equal(m3.quiz_minutes, 25);
  const bank3 = JSON.parse(m3.quiz); assert.equal(bank3.length, 52); assert.ok(bank3.every(q => q.options.length === 4 && q.options.includes(q.answer)));
  assert.equal(bank3.filter(q => q.s).length, 20, '20 scenario questions'); assert.ok(bank3.every((q, i) => q.g === 'Handout ' + (Math.floor(i / 13) + 10)));
  assert.match(bank3[0].answer, /^"This thing is too heavy for thee/); assert.match(bank3[51].answer, /^No; reporting danger/);
  const hs3 = a('SELECT * FROM handouts WHERE module_id=? ORDER BY pos', m3.id); assert.equal(hs3.length, 4);
  assert.deepEqual(hs3.map(h => h.title), FREE_COURSE.modules[2].handouts.map(h => h.title)); assert.equal(hs3[3].title, 'Guarding Unity');
  for (const h of hs3) { assert.doesNotMatch(h.body, /@checkpoint|Daily Response|\\\*/); assert.equal(a('SELECT 1 FROM checkpoints WHERE handout_id=?', h.id).length, 3); }
  assert.match(sectionsOf(hs3[0].body)[a('SELECT after FROM checkpoints WHERE handout_id=? ORDER BY pos', hs3[0].id)[0].after - 1], /## Two Are Better Than One/);
  // FREE 104: four handouts and a 52-question bank, 20 drawn, 25 minutes
  const m4 = g('SELECT * FROM modules WHERE program_id=? AND title LIKE ?', p.id, 'FREE 104%'); assert.equal(m4.quiz_draw, 20); assert.equal(m4.quiz_minutes, 25);
  const bank4 = JSON.parse(m4.quiz); assert.equal(bank4.length, 52); assert.ok(bank4.every(q => q.options.length === 4 && q.options.includes(q.answer)));
  assert.equal(bank4.filter(q => q.s).length, 20, '20 scenario questions'); assert.ok(bank4.every((q, i) => q.g === 'Handout ' + (Math.floor(i / 13) + 14)));
  assert.equal(bank4[0].answer, '"Because thy seat will be empty"'); assert.match(bank4[51].answer, /^Look at their place again/);
  const hs4 = a('SELECT * FROM handouts WHERE module_id=? ORDER BY pos', m4.id); assert.equal(hs4.length, 4);
  assert.deepEqual(hs4.map(h => h.title), FREE_COURSE.modules[3].handouts.map(h => h.title)); assert.equal(hs4[0].title, 'God Gives Every Member a Place');
  for (const h of hs4) { assert.doesNotMatch(h.body, /@checkpoint|Daily Response|\\\*/); assert.equal(a('SELECT 1 FROM checkpoints WHERE handout_id=?', h.id).length, 3); }
  assert.match(sectionsOf(hs4[0].body)[a('SELECT after FROM checkpoints WHERE handout_id=? ORDER BY pos', hs4[0].id)[0].after - 1], /## God Hath Set the Members/);
  // FREE 105: four handouts and a 53-question bank (14 from Handout 19), 20 drawn, 25 minutes
  const m5 = g('SELECT * FROM modules WHERE program_id=? AND title LIKE ?', p.id, 'FREE 105%'); assert.equal(m5.quiz_draw, 20); assert.equal(m5.quiz_minutes, 25);
  const bank5 = JSON.parse(m5.quiz); assert.equal(bank5.length, 53); assert.ok(bank5.every(q => q.options.length === 4 && q.options.includes(q.answer)));
  assert.equal(bank5.filter(q => q.s).length, 21, '21 scenario questions');
  assert.deepEqual([18, 19, 20, 21].map(n => bank5.filter(q => q.g === 'Handout ' + n).length), [13, 14, 13, 13]);
  assert.match(bank5[0].answer, /^Both sit in the same seats/); assert.match(bank5[52].answer, /^Renew it as a seasoned worker/);
  const hs5 = a('SELECT * FROM handouts WHERE module_id=? ORDER BY pos', m5.id); assert.equal(hs5.length, 4);
  assert.deepEqual(hs5.map(h => h.title), FREE_COURSE.modules[4].handouts.map(h => h.title)); assert.equal(hs5[3].title, 'Recommitment: My Covenant of Commitment and Dedication');
  for (const h of hs5) { assert.doesNotMatch(h.body, /@checkpoint|Daily Response|\\\*/); assert.equal(a('SELECT 1 FROM checkpoints WHERE handout_id=?', h.id).length, 3); }
  assert.match(sectionsOf(hs5[0].body)[a('SELECT after FROM checkpoints WHERE handout_id=? ORDER BY pos', hs5[0].id)[0].after - 1], /## What Commitment and Dedication Really Mean/);
  assert.match(p.about, /All five courses are open now/);
});

test('a live school gets each new free course once, without touching students or edited text', async () => {
  const {get: g, all: a, run: r, freeAddCourses} = await import('../lib/db.js'), {FREE_COURSE, freeAbout} = await import('../lib/free-course.js');
  const p = g('SELECT * FROM programs WHERE title=?', FREE_COURSE.title);
  assert.equal(freeAddCourses(), 0, 'nothing to add on a school that has every course');
  // a school that only had FREE 101: no FREE 102, the old description and rules, and a student part way through
  const m2 = g('SELECT id FROM modules WHERE program_id=? AND title LIKE ?', p.id, 'FREE 102%').id;
  r('UPDATE modules SET program_id=? WHERE id=?', -p.id - 1000, m2); r("DELETE FROM settings WHERE key='free_course_102'");
  r('UPDATE programs SET about=?,lc_rules=? WHERE id=?', freeAbout(1), JSON.stringify({per_day: 3, days: [0, 1, 2, 3, 4, 5, 6], min_words: 50, reflect: false, window: 7, exam_pass: true}), p.id);
  const u = Number(r("INSERT INTO users(name,email,role,pass) VALUES('Mid Free','midfree@example.org','student','x')").lastInsertRowid);
  const e = Number(r("INSERT INTO enrollments(user_id,program_id,status,activated) VALUES(?,?,'active','2026-12-20 08:00:00')", u, p.id).lastInsertRowid);
  assert.equal(freeAddCourses(), 1, 'FREE 102 is added');
  const n2 = g('SELECT id FROM modules WHERE program_id=? AND title LIKE ?', p.id, 'FREE 102%'); assert.ok(n2);
  assert.equal(a('SELECT id FROM handouts WHERE module_id=?', n2.id).length, 5);
  const q = g('SELECT * FROM programs WHERE id=?', p.id); assert.match(q.about, /All five courses are open now/); assert.equal(JSON.parse(q.lc_rules).exam_gap_hours, 2);
  assert.equal(g('SELECT activated FROM enrollments WHERE id=?', e).activated, '2026-12-20 08:00:00', 'a student part way through keeps their days');
  // once added, it is not added again, even if the admin removes it; an edited description is left alone
  r('UPDATE modules SET program_id=? WHERE id=?', -p.id - 1000, n2.id); r('UPDATE programs SET about=? WHERE id=?', 'Our own words', p.id);
  assert.equal(freeAddCourses(), 0); assert.equal(g('SELECT about FROM programs WHERE id=?', p.id).about, 'Our own words');
  r('UPDATE modules SET program_id=? WHERE id=?', p.id, n2.id); r('UPDATE modules SET program_id=? WHERE id=?', p.id, m2); r('DELETE FROM modules WHERE id=?', m2);
});

test('a school with the old free course moves to the new one once, setting old material aside and keeping records', async () => {
  const {get: g, all: a, run: r, freeV2} = await import('../lib/db.js'), {FREE_COURSE} = await import('../lib/free-course.js');
  const p = g('SELECT * FROM programs WHERE title=?', FREE_COURSE.title), m101 = g('SELECT id FROM modules WHERE program_id=? ORDER BY pos LIMIT 1', p.id).id;
  assert.equal(freeV2(), 0, 'nothing to do on a school that already has it');
  // make it look like the old course: an old handout with a student's answer, an old FREE 102, and a student who started weeks ago
  r("DELETE FROM settings WHERE key='free_v2'");
  const oldH = Number(r('INSERT INTO handouts(module_id,pos,title,body) VALUES(?,9,?,?)', m101, 'Old handout', '## Old\nOld text').lastInsertRowid);
  const old102 = Number(r("INSERT INTO modules(program_id,pos,title,notes) VALUES(?,2,'FREE 102 Faithfulness and Character','old')", p.id).lastInsertRowid);
  const u = Number(r("INSERT INTO users(name,email,role,pass) VALUES('Old Free','oldfree@example.org','student','x')").lastInsertRowid);
  const e = Number(r("INSERT INTO enrollments(user_id,program_id,status,activated) VALUES(?,?,'active','2026-01-01 08:00:00')", u, p.id).lastInsertRowid);
  r('INSERT INTO daily_responses(enrollment_id,handout_id,body,words,status,created) VALUES(?,?,?,?,?,?)', e, oldH, 'kept', 1, 'done', '2026-01-02');
  assert.ok(freeV2() >= 1, 'students already in the course get a fresh start');
  assert.equal(g('SELECT program_id FROM modules WHERE id=?', old102).program_id, -p.id, 'the old FREE 102 is set aside, not deleted');
  assert.ok(g('SELECT module_id FROM handouts WHERE id=?', oldH).module_id < 0, 'the old handout is set aside');
  assert.equal(g('SELECT body FROM daily_responses WHERE handout_id=?', oldH).body, 'kept', 'student work is kept');
  assert.equal(a('SELECT id FROM handouts WHERE module_id=?', m101).length, 4, 'FREE 101 has the four new handouts');
  assert.ok(g('SELECT activated FROM enrollments WHERE id=?', e).activated > '2026-12-01');
  assert.equal(freeV2(), 0, 'it runs only once');
});
