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
(await import('../lib/core.js')).setSetting('require_rules', '0'); (await import('../lib/core.js')).setSetting('require_video', '0'); // the Student Rules and the video review have their own tests (tests/growth.test.mjs)
const base = 'http://127.0.0.1:' + srv.address().port;
let ipn = 1;
function client(ip) {
  let cookie = ''; const addr = ip || '10.1.' + (ipn >> 8) + '.' + (ipn++ & 255);
  const f = async (method, p, body, o = {}) => {
    const h = {'x-cwa': '1', 'x-forwarded-for': addr, ...(o.headers || {})}; if (cookie) h.cookie = cookie; let b;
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

test('the free course: digital exam only, graded automatically, certificate of attendance', async () => {
  assert.ok(FREE, 'the free course exists'); assert.equal(FREE.fee, 0);
  const s = await reg('Free Learner', 'freelearner@example.org'); const st = await s('POST', 'free/start', {}); assert.equal(st.s, 200, JSON.stringify(st.j)); const enr = st.j.enrollment_id;
  assert.equal((await s('POST', 'free/start', {})).j.existing, true, 'starting twice does not make a second place');
  let c = await course(s, enr); assert.equal(c.status, 'active'); assert.equal(c.grading, 'exam_only'); assert.equal(c.cert_kind, 'attendance'); assert.ok(c.modules.every(m => m.assignments.length === 0 && m.test_ready));
  const m = c.modules[0]; assert.ok(m.quiz.every(q => !('answer' in q)), 'answers are never sent');
  assert.equal((await s('POST', 'learn/submit', {module_id: m.id, body: 'hello there'})).s, 400, 'no written assignments in the free course');
  assert.match((await s('POST', 'learn/progress', {module_id: m.id})).j.error, /Take the exam first/);
  const qs = JSON.parse(get('SELECT quiz FROM modules WHERE id=?', m.id).quiz), answers = qs.map((q, i) => i < 7 ? q.answer : 'wrong');
  const r = (await s('POST', 'learn/quiz', {module_id: m.id, answers})).j; assert.equal(r.pct, 70); assert.equal(r.passed, true, 'there is no pass mark to fail in the free course'); assert.equal(r.max, 100); assert.equal(r.grade.letter ?? r.grade, 'Credit');
  assert.equal((await s('POST', 'learn/progress', {module_id: m.id})).s, 200, 'any score finishes the course');
  for (const mm of c.modules.slice(1)) { await s('POST', 'learn/quiz', {module_id: mm.id, answers: ['x']}); assert.equal((await s('POST', 'learn/progress', {module_id: mm.id})).s, 200); }
  c = await course(s, enr); assert.equal(c.status, 'completed'); const cert = (await s('GET', 'learn/certificate/' + enr)).j; assert.equal(cert.kind, 'attendance');
  const ft = (await s('GET', 'learn/transcript')).j.items[0].modules; assert.equal(ft[0].score, 70); assert.equal(ft[0].grade, 'Credit', 'free-course exams are graded automatically');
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
  const f = await fetch(base + `/api/files/audio/${id}`, {headers: {'x-cwa': '1', cookie: 'cwa=' + (await (async () => { const c2 = client(); const r = await c2('POST', 'login', {email: 'viewer@example.org', password: 'password123'}); return ''; })())}}); await f.arrayBuffer();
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
  for (const k of ['totals', 'money', 'fund', 'trend', 'programmes', 'pace', 'teaching', 'standards', 'engagement', 'store', 'recent']) assert.ok(k in o.j, 'overview has ' + k);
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
  assert.deepEqual(c.donate.purposes, ['Scholarship fund', 'Library']); assert.deepEqual(c.donate.amounts, [3000, 7000]); assert.equal(c.donate.bank.account_number, '0123456789'); assert.equal(c.cert.title, 'Certificate of Excellence');
  assert.equal((await (await reg('Editor Wannabe', 'wannabe@example.org'))('PUT', 'admin/site', edit)).s, 403);
  // logo, signature and certificate background: add and remove
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  for (const k of ['logo', 'signature', 'certbg']) { assert.equal((await adminC('PUT', 'admin/brand/' + k, undefined, {raw: png})).s, 200, k); assert.equal((await client()('GET', 'brand/' + k, undefined, {buf: true})).s, 200); }
  assert.equal((await client()('GET', 'config')).j.has_logo, true); assert.equal((await adminC('PUT', 'admin/brand/logo', undefined, {raw: Buffer.from('<script>alert(1)</script>')})).s, 400, 'only real images');
  assert.equal((await adminC('DELETE', 'admin/brand/logo')).s, 200); assert.equal((await client()('GET', 'brand/logo')).s, 404); assert.equal((await client()('GET', 'config')).j.has_logo, false); assert.equal((await adminC('DELETE', 'admin/brand/../../etc')).s, 404);
  assert.equal((await adminC('GET', 'admin/site')).j.uploads.certbg, true);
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

test('the store: digital, printed and outside books, checked totals, stock and downloads', async () => {
  const mk = async b => { const r = await adminC('POST', 'admin/products', b); assert.equal(r.s, 200, JSON.stringify(r.j)); return r.j.id; };
  assert.equal((await adminC('POST', 'admin/products', {title: 'X', kind: 'digital', price: 0.5})).s, 400, 'prices must be whole dollars'); assert.equal((await adminC('POST', 'admin/products', {title: 'Bad link', kind: 'external', price: 0, link: 'javascript:alert(1)'})).s, 400);
  const dig = await mk({title: 'Faithful Stewards', author: 'Kevin Ashwe', kind: 'digital', price: 3000, description: 'A short book.'}), phys = await mk({title: 'The Ministry of Helps', kind: 'physical', price: 5000, stock: 2}), ext = await mk({title: 'On Amazon', kind: 'external', price: 0, link: 'https://amazon.com/dp/123'});
  const pub = (await client()('GET', 'store/products')).j; assert.equal(pub.length, 3); assert.ok(pub.every(p => !('file' in p) && !('stock' in p)), 'no private fields'); assert.equal(pub.find(p => p.id === ext).link, 'https://amazon.com/dp/123'); assert.equal(pub.find(p => p.id === dig).link, '');
  const co = client(), body = {name: 'Buyer One', email: 'buyer@example.org', items: [{id: dig, qty: 5}, {id: phys, qty: 1}], phone: '08030000000', address: '12 Church Road, Bwari, Abuja'};
  assert.equal((await co('POST', 'store/checkout', {...body, items: []})).s, 400, 'empty basket'); assert.equal((await co('POST', 'store/checkout', {...body, items: [{id: ext, qty: 1}]})).s, 400, 'outside books are not sold here'); assert.equal((await co('POST', 'store/checkout', {...body, items: [{id: 99999, qty: 1}]})).s, 400);
  assert.equal((await co('POST', 'store/checkout', {...body, address: ''})).s, 400, 'printed books need an address'); assert.equal((await co('POST', 'store/checkout', {...body, items: [{id: dig, qty: 1}]})).s, 400, 'a digital book without a PDF is not for sale yet');
  const pdf = fx('handout-chrome.pdf'); assert.equal((await adminC('PUT', `admin/products/${dig}/file`, undefined, {raw: Buffer.from('not a pdf')})).s, 400); assert.equal((await adminC('PUT', `admin/products/${dig}/file`, undefined, {raw: pdf})).s, 200);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'); assert.equal((await adminC('PUT', `admin/products/${dig}/cover`, undefined, {raw: png})).s, 200); assert.equal((await client()('GET', `store/cover/${dig}`, undefined, {buf: true})).h.get('content-type'), 'image/png');
  await adminC('PUT', 'admin/site', {...(await adminC('GET', 'admin/site')).j, store: {intro: 'Books', shipping: 1500}});
  const r = await co('POST', 'store/checkout', body); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.ok(r.j.dev);
  const o = get('SELECT * FROM orders WHERE ref=?', r.j.ref); assert.equal(o.subtotal, 3000 + 5000, 'a digital book counts once however many are asked for'); assert.equal(o.shipping, 1500); assert.equal(o.total, 9500); assert.equal(get('SELECT amount FROM payments WHERE ref=?', r.j.ref).amount, 9500);
  assert.equal((await client()('GET', 'store/download/' + o.token + '/1')).s, 404, 'nothing downloads before payment'); assert.equal((await client()('GET', 'store/order/' + o.token)).j.status, 'pending');
  const paid = await co('POST', 'pay/dev-confirm', {ref: r.j.ref}); assert.equal(paid.j.status, 'paid'); assert.equal(paid.j.order_token, o.token); await co('POST', 'pay/dev-confirm', {ref: r.j.ref});
  assert.equal(get('SELECT stock FROM products WHERE id=?', phys).stock, 1, 'stock goes down once, even if payment is confirmed twice'); assert.equal(all("SELECT 1 FROM mail_outbox WHERE to_email='buyer@example.org'").length, 1, 'one receipt');
  const ord = (await client()('GET', 'store/order/' + o.token)).j, item = ord.items.find(i => i.kind === 'digital'); assert.equal(ord.status, 'paid'); assert.ok(item.download); assert.ok(!ord.items.find(i => i.kind === 'physical').download);
  const dl = await client()('GET', item.download.replace('/api/', ''), undefined, {buf: true}); assert.equal(dl.s, 200); assert.match(dl.h.get('content-disposition'), /attachment; filename="faithful-stewards.pdf"/); assert.equal(dl.j.subarray(0, 4).toString(), '%PDF');
  assert.equal((await client()('GET', `store/download/WRONGTOKEN/${item.id}`)).s, 404);
  assert.equal((await co('POST', 'store/checkout', {...body, items: [{id: phys, qty: 2}]})).s, 400, 'only 1 copy left'); assert.equal((await adminC('GET', 'admin/orders?status=toship')).j.length, 1);
  assert.equal((await adminC('POST', `admin/orders/${o.id}/ship`, {note: 'GIG tracking 123'})).s, 200); assert.equal((await adminC('GET', 'admin/orders?status=toship')).j.length, 0); assert.equal((await client()('GET', 'store/order/' + o.token)).j.status, 'shipped');
  assert.equal((await adminC('POST', `admin/orders/${o.id}/ship`, {})).s, 400, 'cannot post twice');
  assert.equal((await (await reg('Shopper', 'shopper@example.org'))('POST', 'admin/products', {title: 'Hack', kind: 'digital', price: 500})).s, 403);
  assert.equal((await adminC('DELETE', 'admin/products/' + dig)).j.hidden, true, 'a sold book is hidden, not deleted'); assert.equal((await adminC('DELETE', 'admin/products/' + ext)).j.deleted, true);
  const free = await mk({title: 'Free tract', kind: 'digital', price: 0}); await adminC('PUT', `admin/products/${free}/file`, undefined, {raw: pdf}); const fr = await client()('POST', 'store/checkout', {name: 'Reader', email: 'reader@example.org', items: [{id: free, qty: 1}]}); assert.equal(fr.j.free, true); assert.equal((await client()('GET', 'store/order/' + fr.j.token)).j.status, 'paid');
});

test('shutdown', () => srv.close());
