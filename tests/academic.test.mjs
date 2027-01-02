import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-f-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {all, get, run} = await import('../lib/db.js');
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
(await import('../lib/core.js')).setSetting('require_tests', '0'); // these tests use courses without tests; the strict rule has its own tests (tests/standards.test.mjs)
(await import('../lib/core.js')).setSetting('require_rules', '0'); (await import('../lib/core.js')).setSetting('require_video', '0'); (await import('../lib/core.js')).setSetting('require_pastor', '0'); // the Student Rules and the video review have their own tests (tests/growth.test.mjs)
let ipn = 1;
function client() {
  let cookie = ''; const addr = '10.2.0.' + (ipn++);
  return async (method, p, body, o = {}) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (o.raw) { b = o.raw; h['content-type'] = 'application/octet-stream'; } else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    const ct = r.headers.get('content-type') || '';
    return {s: r.status, j: o.buf ? Buffer.from(await r.arrayBuffer()) : ct.includes('json') ? await r.json() : await r.text(), h: r.headers};
  };
}
const reg = async (name, email) => { const c = client(); const r = await c('POST', 'register', {name, email, password: 'password123', consent: true}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const {adminPath} = await import('../lib/core.js');
const admin = client(); assert.equal((await admin('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 200);
const apply = (c, program_id) => c('POST', 'applications', {program_id, role_text: 'Usher', testimony: 'To serve my church better', church: 'Gracedale', phone: '0800', pastor_name: 'Pastor Sam', confirm: true});
async function pay(c, pid) {
  const a = await apply(c, pid); assert.equal(a.j.status, 'approved', JSON.stringify(a.j));
  const p = await c('POST', 'pay/start', {enrollment_id: a.j.enrollment_id}); await c('POST', 'pay/dev-confirm', {ref: p.j.ref}); return a.j;
}

test('structure, no semesters, and the dashboard', async () => {
  const s = await client()('GET', 'structure'); assert.equal(s.s, 200); assert.ok(s.j.faculties.length >= 1 && s.j.faculties[0].departments.length >= 3);
  assert.equal((await client()('GET', 'calendar')).s, 404, 'there is no semester calendar');
  assert.equal(get("SELECT name FROM sqlite_master WHERE name IN ('semesters','academic_sessions','registrations','exam_slots')"), undefined, 'semester tables are gone');
  const st = await reg('Dash Student', 'dash@example.org'); await pay(st, 1);
  const d = await st('GET', 'learn/dashboard'); assert.equal(d.s, 200, JSON.stringify(d.j));
  assert.ok(d.j.student_no && d.j.programmes.length === 1 && d.j.programmes[0].courses.length > 0);
  assert.equal(JSON.stringify(d.j).match(/semester|session/i), null, 'no semester or session in the dashboard');
  assert.equal(d.j.programmes[0].progress.remaining, d.j.programmes[0].progress.total);
  assert.ok(d.j.programmes[0].graduation.requirements.length >= 4);
  assert.equal((await admin('GET', 'learn/dashboard')).s, 403);
  assert.equal((await st('POST', 'learn/register', {enrollment_id: 1})).s, 404, 'registration is automatic, there is no registration route');
});

test('registration is automatic: every course opens straight away', async () => {
  const st = await reg('Auto Student', 'auto@example.org'); const a = await pay(st, 1);
  const c = (await st('GET', 'learn/courses')).j[0]; assert.equal(c.status, 'active'); assert.ok(c.total > 0);
  const m = (await st('GET', 'learn/dashboard')).j.programmes[0].courses[0];
  const r = await st('POST', 'learn/progress', {module_id: m.id}); assert.ok(!/regist/i.test(JSON.stringify(r.j)), 'nothing asks the student to register');
  assert.ok(a.enrollment_id);
});

test('admin academic set-up, deferment, probation, workload', async () => {
  const f = await admin('POST', 'admin/faculties', {name: 'Faculty of Testing'}); assert.equal(f.s, 200);
  const dp = await admin('POST', 'admin/departments', {name: 'Dept of Tests', faculty_id: f.j.id}); assert.equal(dp.s, 200);
  const ac = (await admin('GET', 'admin/academic')).j; assert.ok(ac.modules.length); assert.equal(ac.settings.refund_hours, '24'); assert.equal(JSON.stringify(ac).match(/semester/i), null);
  for (const gone of ['admin/semesters', 'admin/sessions', 'admin/exam-slots']) assert.equal((await admin('POST', gone, {})).s, 404, gone + ' is removed');
  const st = await reg('Probation Student', 'prob@example.org'); const a = await pay(st, 1);
  const mod = (await st('GET', 'learn/dashboard')).j.programmes[0].courses[0];
  const df = await st('POST', 'learn/deferment', {enrollment_id: a.enrollment_id, module_id: mod.id, reason: 'I was in hospital and could not take the exam.'}); assert.equal(df.s, 200, JSON.stringify(df.j));
  assert.equal((await st('POST', 'learn/deferment', {enrollment_id: a.enrollment_id, module_id: mod.id, reason: 'I was in hospital and could not take the exam.'})).s, 409);
  assert.equal((await admin('POST', `admin/deferments/${df.j.id}/decide`, {status: 'approved', new_date: '2031-01-15'})).s, 200);
  assert.equal((await admin('POST', `admin/enrollments/${a.enrollment_id}/probation`, {on: true, note: 'Please submit overdue work'})).s, 200);
  const pd = (await st('GET', 'learn/dashboard')).j.programmes[0]; assert.equal(pd.probation, true); assert.equal(pd.graduation.eligible, false);
  assert.equal((await admin('POST', `admin/enrollments/${a.enrollment_id}/probation`, {on: false})).s, 200);
  assert.ok((await admin('GET', 'admin/eligibility')).j.length >= 1);
  assert.equal((await admin('GET', 'admin/deferments')).s, 200);
  assert.equal((await admin('GET', 'admin/workload')).s, 200);
  assert.equal((await st('POST', 'admin/faculties', {name: 'Nope nope'})).s, 403);
});

test('results appear immediately after the exam', async () => {
  const st = await reg('Instant Student', 'instant@example.org'); const a = await pay(st, 1);
  const m = all('SELECT id FROM modules WHERE program_id=1 ORDER BY pos')[0];
  run("UPDATE modules SET quiz=?,exam_src='manual' WHERE id=?", JSON.stringify(Array.from({length: 4}, (_, i) => ({q: `Q${i}?`, options: ['right', 'a', 'b', 'c'], answer: 'right'}))), m.id);
  const r = await st('POST', 'learn/quiz', {module_id: m.id, answers: ['right', 'right', 'right', 'right']}); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.equal(r.j.pct, 100);
  const t = (await st('GET', 'learn/transcript')).j.items[0].modules[0]; assert.ok(t.score != null, 'score is on the transcript straight away');
  assert.ok(a.enrollment_id);
});

test('the pass mark is 85 everywhere', async () => {
  const c = (await client()('GET', 'config')).j; assert.equal(c.grading.pass, 85);
  assert.ok(all("SELECT pass_mark FROM programs WHERE grading!='exam_only'").every(x => x.pass_mark === 85));
  const t = (await client()('GET', 'pages/assessment-grading-policy')).j; assert.match(t.body, /85/); assert.doesNotMatch(t.body, /\b90%/);
  assert.equal(all("SELECT 1 FROM programs WHERE about LIKE '%60 percent%'").length, 0, 'no leftover 60 percent in programme text');
});

test('policy pages mention no semesters', async () => {
  for (const slug of ['academic-regulations', 'examination-policy', 'assessment-grading-policy', 'academic-structure', 'refunds']) {
    const p = (await client()('GET', 'pages/' + slug)).j; assert.doesNotMatch(p.body, /academic calendar|results publication|registration closes|in Semesters/i, slug);
  }
  assert.match((await client()('GET', 'pages/refunds')).j.body, /24 hours/);
});

test('a machine-written exam is hidden from students until approved', async () => {
  const st = await reg('Approval Student', 'approval@example.org'); await pay(st, 1);
  const m = all('SELECT id FROM modules WHERE program_id=1 ORDER BY pos')[0], q = JSON.stringify([{q: 'Pick right', options: ['right', 'a', 'b', 'c'], answer: 'right'}]);
  run("UPDATE modules SET quiz=?,exam_src='auto',exam_ok=0 WHERE id=?", q, m.id);
  assert.equal((await st('POST', 'learn/quiz', {module_id: m.id, answers: ['right']})).s, 404, 'an unapproved exam cannot be taken');
  const c = (await st('GET', 'learn/courses')); assert.equal(c.s, 200);
  assert.equal((await st('POST', `exams/${m.id}/approve`, {})).s, 403, 'students cannot approve');
  assert.equal((await admin('POST', `exams/${m.id}/approve`, {})).s, 200);
  assert.equal((await st('POST', 'learn/quiz', {module_id: m.id, answers: ['right']})).s, 200, 'approved, so it can be taken');
  assert.equal((await admin('POST', `exams/${m.id}/approve`, {approve: false})).s, 200);
  assert.equal((await st('POST', 'learn/quiz', {module_id: m.id, answers: ['right']})).s, 404, 'approval withdrawn');
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
