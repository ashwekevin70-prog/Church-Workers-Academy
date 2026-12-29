// The new Certificate quiz banks reach a school that is already running, once, and no student's result changes.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-qb-'));
delete process.env.SEED_SAMPLE; // the real programmes, not the sample ones
const {start} = await import('../server.js');
const {all, get, run, cmoAddCourses, dipAddCourses} = await import('../lib/db.js');
const {CMO_COURSES, CMO_TITLE} = await import('../lib/cmo-course.js');
const {DIP_COURSES, DIP_TITLE} = await import('../lib/dip-course.js');
const {cleanExam} = await import('../lib/exams.js');
const srv = await start(0);
const pid = get('SELECT id FROM programs WHERE title=?', CMO_TITLE).id;
const mod = c => get('SELECT * FROM modules WHERE program_id=? AND title=?', pid, c.title);

// the editor takes 100 questions at a time and CWS 126 and 127 have more, so each bank is checked in two halves
test('every bank passes the checks of the exam editor', () => {
  for (const c of [...CMO_COURSES, ...DIP_COURSES]) { const h = Math.ceil(c.quiz.length / 2); assert.equal(cleanExam(c.quiz.slice(0, h)).length + cleanExam(c.quiz.slice(h)).length, c.quiz.length, c.code); assert.equal(new Set(c.quiz.map(q => q.q.toLowerCase())).size, c.quiz.length, c.code + ' repeats a question'); }
});
test('a running school gets the new banks once; results, open quizzes and settings of the quiz stay', () => {
  const old = JSON.stringify([{q: 'An older question here?', options: ['True', 'False'], answer: 'True'}]);
  for (const c of CMO_COURSES) run('UPDATE modules SET quiz=? WHERE id=?', old, mod(c).id);
  const gone = CMO_COURSES[11], first = mod(CMO_COURSES[0]);
  run("UPDATE modules SET quiz='' WHERE id=?", mod(gone).id);
  run('UPDATE modules SET quiz_minutes=41 WHERE id=?', first.id);
  run('INSERT INTO quiz_attempts(enrollment_id,module_id,pct) VALUES(9001,?,90)', first.id);
  run("INSERT INTO quiz_sessions(enrollment_id,module_id,items,started,deadline) VALUES(9001,?,?,'2026-12-29',0)", first.id, old);
  run("DELETE FROM settings WHERE key='cmo_quiz_2026_12_29'");
  const kept = () => JSON.stringify([all('SELECT * FROM quiz_attempts'), all('SELECT * FROM quiz_sessions'), all('SELECT * FROM submissions'), all('SELECT * FROM certificates')]), before = kept();
  cmoAddCourses();
  for (const c of CMO_COURSES) if (c !== gone) assert.equal(mod(c).quiz, JSON.stringify(c.quiz), c.code);
  assert.equal(mod(gone).quiz, '', 'a quiz that was taken away is not put back');
  assert.equal(mod(CMO_COURSES[0]).quiz_minutes, 41);
  assert.equal(kept(), before);
  assert.equal(get("SELECT value FROM settings WHERE key='cmo_quiz_before_2026_12_29_CWS 111'").value, old, 'an edited bank is kept as a copy');
  run('UPDATE modules SET quiz=? WHERE id=?', old, first.id); cmoAddCourses();
  assert.equal(mod(CMO_COURSES[0]).quiz, old, 'a later edit in the admin is not replaced');
});
test('the Diploma banks reach a running school once, and results stay', () => {
  const dp = get('SELECT id FROM programs WHERE title=?', DIP_TITLE).id, dm = c => get('SELECT * FROM modules WHERE program_id=? AND title=?', dp, c.title);
  const old = JSON.stringify([{q: 'An older question here?', options: ['True', 'False'], answer: 'True'}]);
  for (const c of DIP_COURSES) { run('UPDATE modules SET quiz=? WHERE id=?', old, dm(c).id); run('INSERT INTO quiz_attempts(enrollment_id,module_id,pct) VALUES(9002,?,87)', dm(c).id); }
  run("DELETE FROM settings WHERE key='dip_quiz_2026_12_29'");
  const kept = () => JSON.stringify([all('SELECT * FROM quiz_attempts'), all('SELECT * FROM quiz_sessions')]), before = kept();
  dipAddCourses();
  for (const c of DIP_COURSES) { assert.equal(dm(c).quiz, JSON.stringify(c.quiz), c.code); assert.ok(!c.quiz.some(q => /\*/.test(q.q + q.options.join(''))), c.code + ' has no stars'); }
  assert.equal(kept(), before);
  run('UPDATE modules SET quiz=? WHERE id=?', old, dm(DIP_COURSES[0]).id); dipAddCourses();
  assert.equal(dm(DIP_COURSES[0]).quiz, old, 'a later edit in the admin is not replaced');
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
