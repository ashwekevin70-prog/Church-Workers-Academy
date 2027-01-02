// The Certificate in Christian Leadership Foundations: six courses and 18 units, with CHL 211 to 216 loaded from lib/chl/.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-chl-'));
delete process.env.SEED_SAMPLE;
const {start} = await import('../server.js');
const {all, get, run, chlAddCourses, smlAddCourses} = await import('../lib/db.js');
const {CHL_COURSES, CHL_TITLE, CHL_WAS} = await import('../lib/chl-course.js');
const {SML_COURSES, SML_TITLE, SML_GROW} = await import('../lib/sml-course.js');
const {drawExam, sectionsOf} = await import('../lib/checks.js');
const {cleanExam} = await import('../lib/exams.js');
const srv = await start(0);
const P = () => get('SELECT * FROM programs WHERE title=?', CHL_TITLE), mods = () => all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', P().id);

test('the handouts read well, and the bank draws what its settings say', () => {
  assert.deepEqual(CHL_COURSES.map(c => c.handouts.length), [7, 7, 7, 7, 6, 8]); assert.deepEqual(SML_COURSES.map(c => c.handouts.length), [6, 6, 6]);
  for (const c of [...CHL_COURSES, ...SML_COURSES]) {
    for (const h of c.handouts) { assert.equal(h.checkpoints.length, 3, h.title); assert.ok(h.reflect_q.length > 40, h.title); assert.doesNotMatch(h.body, /course forum|## Forum|@checkpoint|<[a-z]+|\u2014/, h.title); assert.ok(h.checkpoints.every(k => k.after >= 1 && k.after <= sectionsOf(h.body).length), h.title); }
    assert.deepEqual(cleanExam(c.quiz), c.quiz); assert.ok(!c.quiz.some(q => /\*/.test(q.q + q.options.join(''))));
  }
  for (const c of [...CHL_COURSES, ...SML_COURSES]) { const groups = [...new Set(c.quiz.map(q => q.g))]; assert.ok(c.quiz.length >= 90 && c.quiz.length <= 98); assert.equal(groups.length, c.handouts.length);
  for (let i = 0; i < 20; i++) { const x = drawExam(c.quiz, 30, a => [...a].sort(() => Math.random() - 0.5)); assert.equal(x.length, 30); assert.equal(x.filter(q => q.s).length, 10); assert.ok(groups.every(g => x.filter(q => q.g === g).length >= 3)); } }
});
const right = () => {
  const p = P(), m = mods();
  assert.equal(p.duration, '21 days, 6 courses, 18 credit units'); assert.match(p.about, /CHL 211-216/); assert.match(p.about, /all 6 courses \(18 credit units\)/); assert.equal((p.about + p.outcomes).match(/Shepherd the few/g).length, 1); assert.equal(p.lc, 1);
  assert.deepEqual(m.map(x => x.title.slice(0, 7)), ['CHL 211', 'CHL 212', 'CHL 213', 'CHL 214', 'CHL 215', 'CHL 216']); assert.equal(m.reduce((n, x) => n + x.credits, 0), 18);
  assert.match(m[0].notes, /## The Course Assignment: My Personal Leadership/); assert.equal(all('SELECT 1 FROM handouts WHERE module_id=?', m[0].id).length, 7); assert.equal(JSON.parse(m[0].quiz).length, 98);
  CHL_COURSES.forEach((c, i) => { assert.equal(m[i].title, c.title); assert.equal(all('SELECT 1 FROM handouts WHERE module_id=?', m[i].id).length, c.handouts.length); assert.equal(JSON.parse(m[i].quiz).length, c.quiz.length); assert.ok(m[i].reflect_prompt.startsWith('Your ' + c.code)); });
};
test('a new school has the six courses, and is open for applications', () => { right(); assert.equal(P().admission, 'open'); assert.equal(get("SELECT COUNT(*) AS n FROM handouts WHERE instr(body,'forum participation')>0").n, 0); });
test('a running school moves from three courses to six once, and an edited page is kept', () => {
  const p = P(), m = mods(), adm = p.admission;
  for (const x of m.slice(3)) run('DELETE FROM modules WHERE id=?', x.id);
  for (const h of all('SELECT id FROM handouts WHERE module_id=?', m[0].id)) run('DELETE FROM checkpoints WHERE handout_id=?', h.id);
  run('DELETE FROM handouts WHERE module_id=?', m[0].id);
  run("UPDATE modules SET notes=?,quiz='',assignments='',reflect_prompt='',exam_src='' WHERE id=?", '## Sessions\n' + CHL_WAS['CHL 211'], m[0].id); run("UPDATE modules SET notes='My own page' WHERE id=?", m[1].id); run('UPDATE modules SET notes=? WHERE id=?', '## Sessions\n' + CHL_WAS['CHL 213'], m[2].id);
  run("UPDATE programs SET duration='21 days, 3 courses, 9 credit units',about=replace(replace(about,'211-216','211-213'),'all 6 courses (18 credit units)','all 3 courses (9 credit units)'),outcomes='Communicate clearly and resolve small conflicts early' WHERE id=?", p.id);
  run("DELETE FROM settings WHERE key LIKE 'chl_%'");
  assert.equal(chlAddCourses(), 4); right(); assert.equal(P().admission, adm); assert.equal(mods()[1].notes, 'My own page'); assert.match(mods()[2].notes, /Settling Small Frictions Early/);
  const snap = () => JSON.stringify([P(), mods(), all('SELECT * FROM handouts')]), s = snap(); assert.equal(chlAddCourses(), 0); assert.equal(snap(), s);
  // the course page with the four lecture sessions gives way to the new one, and is kept
  run("DELETE FROM settings WHERE key='chl_course_CHL 212'"); run('UPDATE modules SET notes=? WHERE id=?', '## Session 1: The Divine Order of Pastoral Oversight\n\nOld lecture.', m[1].id);
  chlAddCourses(); assert.match(mods()[1].notes, /## The Course Assignment: My Alignment Charter/); assert.match(get("SELECT value FROM settings WHERE key='chl_page_before_CHL 212'").value, /Old lecture/);
});
test('the Diploma in Strategic Ministry Leadership grows from four courses to nine once, and stays closed', () => {
  const sp = () => get('SELECT * FROM programs WHERE title=?', SML_TITLE), sm = () => all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', sp().id);
  const ok = () => {
    const p = sp(), m = sm();
    assert.equal(p.duration, '21 days, 9 courses, 27 credit units'); assert.match(p.about, /CHL 221-229/); assert.match(p.about, /all 9 courses \(27 credit units\)/); for (const o of SML_GROW.more) assert.ok((p.about + p.outcomes).includes(o));
    assert.deepEqual(m.map(x => x.title.slice(0, 7)), [1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => 'CHL 22' + n)); assert.equal(m.reduce((n, x) => n + x.credits, 0), 27);
    SML_COURSES.forEach((c, i) => { assert.equal(m[i].title, c.title); assert.equal(all('SELECT 1 FROM handouts WHERE module_id=?', m[i].id).length, c.handouts.length); assert.equal(JSON.parse(m[i].quiz).length, c.quiz.length); assert.match(m[i].notes, /## The Course Assignment: /); });
  };
  ok(); const p = sp(), m = sm();
  for (const x of m.slice(4)) run('DELETE FROM modules WHERE id=?', x.id);
  for (const x of m.slice(0, 4)) { for (const h of all('SELECT id FROM handouts WHERE module_id=?', x.id)) run('DELETE FROM checkpoints WHERE handout_id=?', h.id); run('DELETE FROM handouts WHERE module_id=?', x.id); run("UPDATE modules SET notes=?,quiz='',assignments='',reflect_prompt='',exam_src='' WHERE id=?", '## Sessions\n' + SML_GROW.was[x.title.slice(0, 7)], x.id); }
  run('UPDATE programs SET duration=?,about=?,outcomes=? WHERE id=?', SML_GROW.duration[0], SML_GROW.swap.map(x => x[0]).join('\n'), SML_GROW.last, p.id);
  run("DELETE FROM settings WHERE key LIKE 'sml_%'");
  assert.equal(smlAddCourses(), SML_COURSES.length); ok(); assert.equal(sp().admission, p.admission); assert.match(sm()[3].notes, /Vision Made Plain/);
  assert.equal(smlAddCourses(), 0);
  // on a school already on the nine-course plan, a new course takes the place of its new outline
  const two = sm()[1]; for (const h of all('SELECT id FROM handouts WHERE module_id=?', two.id)) run('DELETE FROM checkpoints WHERE handout_id=?', h.id); run('DELETE FROM handouts WHERE module_id=?', two.id);
  run("UPDATE modules SET notes='## Sessions\n1. The Fear of God With Ministry Money\n2. Building and Defending a Budget',quiz='',assignments='',reflect_prompt='',exam_src='' WHERE id=?", two.id); run("DELETE FROM settings WHERE key='sml_course_CHL 222'");
  assert.equal(smlAddCourses(), 1); ok();
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
