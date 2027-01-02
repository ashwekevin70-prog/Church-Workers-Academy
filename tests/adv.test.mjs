// The Advanced Diploma in Ministry Practice: seven courses and 24 units, CWS 131 to 137 loaded from lib/adv/, on new and running schools.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-adv-'));
delete process.env.SEED_SAMPLE; // the real programmes, not the sample ones
const {start} = await import('../server.js');
const {all, get, run, advAddCourses} = await import('../lib/db.js');
const {ADV_COURSES, ADV_TITLE} = await import('../lib/adv-course.js');
const {drawExam} = await import('../lib/checks.js');
const {cleanExam} = await import('../lib/exams.js');
const {sectionsOf} = await import('../lib/checks.js');
const srv = await start(0);
const P = () => get('SELECT * FROM programs WHERE title=?', ADV_TITLE), mods = () => all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', P().id);
const shuffle = a => [...a].sort(() => Math.random() - 0.5);

test('the handouts are numbered 1 to 34, each with three checkpoints and a daily response, and no forum', () => {
  assert.deepEqual(ADV_COURSES.map(c => c.handouts.length), [7, 5, 5, 5, 4, 4, 4]);
  for (const c of ADV_COURSES) for (const h of c.handouts) {
    assert.equal(h.checkpoints.length, 3, h.title); assert.ok(h.reflect_q.length > 40, h.title);
    assert.doesNotMatch(h.body, /course forum|## Forum|@checkpoint|<[a-z]+|\u2014/, h.title);
    if (sectionsOf) assert.ok(h.checkpoints.every(k => k.after >= 1 && k.after <= sectionsOf(h.body).length), h.title);
  }
});
test('each bank draws what its quiz settings say', () => {
  const want = {'CWS 131': [105, 30, [4, 4, 5, 4, 4, 5, 4], 10], 'CWS 132': [90, 30, [6, 6, 6, 6, 6], 10], 'CWS 133': [90, 30, [6, 6, 6, 6, 6], 10], 'CWS 134': [90, 30, [6, 6, 6, 6, 6], 10], 'CWS 135': [72, 20, [5, 5, 5, 5], 8], 'CWS 136': [72, 20, [5, 5, 5, 5], 8]};
  for (const c of ADV_COURSES.filter(x => x.quiz)) {
    const [size, draw, take, scen] = want[c.code], groups = [...new Set(c.quiz.map(q => q.g))];
    assert.equal(c.quiz.length, size); assert.equal(c.quiz_draw, draw); assert.deepEqual(cleanExam(c.quiz), c.quiz, c.code);
    assert.ok(!c.quiz.some(q => /\*/.test(q.q + q.options.join(''))), c.code + ' has no stars');
    for (let i = 0; i < 20; i++) { const x = drawExam(c.quiz, draw, shuffle); assert.equal(x.length, draw); assert.deepEqual(groups.map(g => x.filter(q => q.g === g).length), take, c.code); assert.equal(x.filter(q => q.s).length, scen, c.code); }
  }
});
test('a new school has the seven courses and 24 units', () => {
  const p = P(), m = mods();
  assert.equal(p.duration, '21 days, 7 courses, 24 credit units'); assert.match(p.about, /CWS 131-137/); assert.match(p.about, /all 7 courses \(24 credit units\)/); assert.equal(p.lc, 1); assert.equal(JSON.parse(p.lc_rules).per_day, 2);
  assert.equal(m.length, 7); assert.equal(m.reduce((n, x) => n + x.credits, 0), 24); assert.equal(m[6].title, 'CWS 137 Ministry Practicum'); assert.match(m[6].notes, /60 marks.*carries 40/s);
  for (const c of ADV_COURSES) { const x = m.find(y => y.title === c.title); assert.ok(x, c.title); assert.equal(all('SELECT 1 FROM handouts WHERE module_id=?', x.id).length, c.handouts.length); assert.match(x.notes, /## The Course Assignment: /); assert.equal(JSON.parse(x.assignments)[0].out_of, c.quiz ? 100 : undefined); }
});
test('a running school moves from five courses to seven once, and an edited page is kept', () => {
  const p = P(), m = mods(), ids = m.map(x => x.id);
  run('DELETE FROM modules WHERE id IN (?,?)', ids[5], ids[6]);
  ADV_COURSES.forEach((c, i) => { for (const h of all('SELECT id FROM handouts WHERE module_id=?', ids[i])) run('DELETE FROM checkpoints WHERE handout_id=?', h.id); run('DELETE FROM handouts WHERE module_id=?', ids[i]); run("UPDATE modules SET notes=?,quiz='',assignments='',reflect_prompt='',exam_src='' WHERE id=?", i === 1 ? 'My own page' : `Old intro\n\n## Sessions\n${c.wasSessions}\n`, ids[i]); });
  run("UPDATE modules SET title='CWS 135 Ministry Practicum' WHERE id=?", ids[4]);
  run("UPDATE programs SET duration='21 days, 5 courses, 15 credit units',about=replace(replace(about,'131-137','131-135'),'all 7 courses (24 credit units)','all 5 courses (15 credit units)'),outcomes='Complete a supervised practicum that improves a real department' WHERE id=?", p.id);
  run("DELETE FROM settings WHERE key LIKE 'adv_%'");
  assert.equal(advAddCourses(), 7);
  const q = P(), n = mods();
  assert.equal(q.duration, '21 days, 7 courses, 24 credit units'); assert.match(q.about, /CWS 131-137/); assert.match(q.outcomes, /^Carry a team in prayer[^\n]*\nStart a new department[^\n]*\nComplete a supervised/); assert.equal(q.admission, p.admission, 'it is not opened for payment'); assert.equal(q.fee, p.fee);
  assert.equal(n.length, 7); assert.equal(n[4].title, ADV_COURSES[4].title); assert.equal(n[1].notes, 'My own page'); assert.match(n[0].notes, /## The Course Assignment/);
  const snap = () => JSON.stringify([P(), mods(), all('SELECT * FROM handouts')]), s = snap(); assert.equal(advAddCourses(), 0); assert.equal(snap(), s);
});
test('the practicum is marked out of 100 with no exam and no voice note', async () => {
  const {courseScore, moduleBlock, validAssignments} = await import('../lib/domain.js'), {courseChecks, isProject} = await import('../lib/checks.js');
  const p = P(), m = mods()[6], u = Number(run("INSERT INTO users(name,email,pass,role) VALUES('Prac','prac@example.com','x','student')").lastInsertRowid);
  assert.equal(m.quiz, ''); assert.ok(isProject(m)); assert.ok(!isProject(mods()[0]));
  const e = get('SELECT * FROM enrollments WHERE id=?', Number(run("INSERT INTO enrollments(user_id,program_id,status) VALUES(?,?,'active')", u, p.id).lastInsertRowid));
  assert.equal(courseChecks(e, m).reflect, false); assert.equal(courseChecks(e, mods()[0]).reflect, true);
  const s0 = courseScore(e.id, m, p); assert.equal(s0.max, 100); assert.equal(s0.exam_max, 0); assert.deepEqual(s0.items.map(x => x.marks), [60, 25, 15]);
  const plain = {...p, lc: 0};
  assert.equal(moduleBlock(e, m, plain), 'Submit assignment 1 first');
  [[1, 50], [2, 20], [3, 14]].forEach(([n, k]) => run('INSERT INTO submissions(enrollment_id,module_id,body,assignment_no,score) VALUES(?,?,?,?,?)', e.id, m.id, 'x', n, k));
  assert.match(moduleBlock(e, m, plain), /84 out of 100.*Resubmit an assignment/);
  run('UPDATE submissions SET score=55 WHERE enrollment_id=? AND assignment_no=1', e.id); assert.equal(moduleBlock(e, m, plain), '');
  assert.throws(() => validAssignments(m.assignments), /40|marks/); assert.ok(validAssignments(m.assignments, true));
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
