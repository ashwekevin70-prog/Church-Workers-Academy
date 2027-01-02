// The Certificate in Christian Leadership Foundations: six courses and 18 units, with CHL 211 to 216 loaded from lib/chl/.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-chl-'));
delete process.env.SEED_SAMPLE;
const {start} = await import('../server.js');
const {all, get, run, chlAddCourses, smlAddCourses, adoAddCourses, exlAddCourses} = await import('../lib/db.js');
const {CHL_COURSES, CHL_TITLE, CHL_WAS} = await import('../lib/chl-course.js');
const {SML_COURSES, SML_TITLE, SML_GROW} = await import('../lib/sml-course.js');
const {ADO_COURSES, ADO_TITLE, ADO_GROW} = await import('../lib/ado-course.js');
const {EXL_COURSES, EXL_TITLE, EXL_GROW} = await import('../lib/exl-course.js');
const {drawExam, sectionsOf} = await import('../lib/checks.js');
const {cleanExam} = await import('../lib/exams.js');
const srv = await start(0);
const P = () => get('SELECT * FROM programs WHERE title=?', CHL_TITLE), mods = () => all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', P().id);

test('the handouts read well, and the bank draws what its settings say', () => {
  assert.deepEqual(CHL_COURSES.map(c => c.handouts.length), [7, 7, 7, 7, 6, 8]); assert.deepEqual(SML_COURSES.map(c => c.handouts.length), [6, 6, 6, 6, 5, 5, 5, 7, 6]); assert.deepEqual(ADO_COURSES.map(c => c.handouts.length), [7, 6, 6, 6, 6, 6, 6, 6, 4, 4]); assert.deepEqual(EXL_COURSES.map(c => c.handouts.length), [7, 8, 8, 8, 7, 6, 5, 6, 6]);
  for (const c of [...CHL_COURSES, ...SML_COURSES, ...ADO_COURSES, ...EXL_COURSES]) {
    for (const h of c.handouts) { assert.ok(h.checkpoints.length === 3 || (c.code.startsWith('EXL') && h.checkpoints.length === 2), h.title); assert.ok(h.reflect_q.length > 40, h.title); assert.doesNotMatch(h.body, /course forum|## Forum|@checkpoint|<[a-z]+|\u2014/, h.title); assert.ok(h.checkpoints.every(k => k.after >= 1 && k.after <= sectionsOf(h.body).length), h.title); }
    if (c.quiz) assert.deepEqual(cleanExam(c.quiz), c.quiz); assert.ok(!(c.quiz || []).some(q => /\*/.test(q.q + q.options.join(''))));
  }
  for (const c of [...CHL_COURSES, ...SML_COURSES, ...ADO_COURSES, ...EXL_COURSES].filter(c => c.quiz)) { const groups = [...new Set(c.quiz.map(q => q.g))]; assert.ok(c.quiz.length >= 80 && c.quiz.length <= 98); assert.equal(groups.length, c.handouts.length);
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
test('the Advanced Diploma in Organizational Leadership grows from five courses to ten once, with the capstone last, and stays closed', async () => {
  const ap = () => get('SELECT * FROM programs WHERE title=?', ADO_TITLE), am = () => all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', ap().id);
  const ok = () => {
    const p = ap(), m = am(); assert.equal(p.duration, '21 days, 10 courses, 33 credit units'); assert.match(p.about, /CHL 231-240/); assert.match(p.about, /all 10 courses \(33 credit units\)/); for (const o of ADO_GROW.more) assert.ok((p.about + p.outcomes).includes(o));
    assert.deepEqual(m.map(x => x.title.slice(4, 7)), ['231', '232', '233', '234', '236', '237', '238', '239', '240', '235']); assert.deepEqual(m.map(x => x.credits), [3, 3, 3, 3, 3, 3, 3, 3, 3, 6]);
    ADO_COURSES.forEach((c, i) => { assert.equal(m[i].title, c.title); assert.equal(all('SELECT 1 FROM handouts WHERE module_id=?', m[i].id).length, c.handouts.length); if (c.quiz) assert.equal(JSON.parse(m[i].quiz).length, c.quiz.length); else assert.equal(m[i].quiz, ''); assert.match(m[i].notes, /## The Course Assignment: /); });
    assert.match(m[9].notes, /It has no quiz/); assert.equal(JSON.parse(p.lc_rules).per_day, 4);
  };
  ok(); const p = ap(), m = am();
  for (const x of m.slice(4, 9)) run('DELETE FROM modules WHERE id=?', x.id);
  for (const x of [...m.slice(0, 4), m[9]]) { for (const h of all('SELECT id FROM handouts WHERE module_id=?', x.id)) run('DELETE FROM checkpoints WHERE handout_id=?', h.id); run('DELETE FROM handouts WHERE module_id=?', x.id); run("UPDATE modules SET notes=?,credits=3,quiz='',assignments='',reflect_prompt='',exam_src='' WHERE id=?", '## Sessions\n' + ADO_GROW.was[x.title.slice(0, 7)], x.id); }
  run('UPDATE programs SET duration=?,about=?,outcomes=? WHERE id=?', ADO_GROW.duration[0], ADO_GROW.swap.map(x => x[0]).join('\n'), ADO_GROW.last, p.id); run("DELETE FROM settings WHERE key LIKE 'ado_%'");
  assert.equal(adoAddCourses(), ADO_COURSES.length); ok(); assert.equal(ap().admission, p.admission); assert.equal(adoAddCourses(), 0);
  // a course revised in its documents is put in afresh, unless a student has opened a handout of it
  const {textFixes} = await import('../lib/db.js'), mid = am()[2].id, one = () => get('SELECT * FROM handouts WHERE module_id=? ORDER BY pos LIMIT 1', mid), again = () => { run("DELETE FROM settings WHERE key='drive_2027_01_02e'"); return textFixes(); };
  run("UPDATE handouts SET body='old' WHERE id=?", one().id); assert.equal(again(), 1); assert.equal(one().body, ADO_COURSES[2].handouts[0].body); ok(); assert.equal(get('SELECT COUNT(*) AS n FROM checkpoints WHERE handout_id=?', one().id).n, 3); assert.equal(textFixes(), 0);
  run("UPDATE handouts SET body='old' WHERE id=?", one().id); run("INSERT INTO handout_state(enrollment_id,handout_id,opened_at) VALUES(99,?,'x')", one().id); assert.equal(again(), 0); assert.equal(one().body, 'old');
});
test('the Executive Diploma in Pastoral Governance grows from six courses to ten once, with the capstone last, and stays closed', () => {
  const ep = () => get('SELECT * FROM programs WHERE title=?', EXL_TITLE), em = () => all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', ep().id);
  const ok = () => {
    const p = ep(), m = em(); assert.equal(p.duration, '21 days, 10 courses, 36 credit units'); assert.match(p.about, /EXL 411-420/); assert.match(p.about, /all 10 courses \(36 credit units\)/); for (const o of EXL_GROW.more) assert.ok((p.about + p.outcomes).includes(o));
    assert.deepEqual(m.map(x => x.title.slice(4, 7)), ['411', '412', '413', '414', '415', '417', '418', '419', '420', '416']); assert.deepEqual(m.map(x => x.credits), [3, 4, 3, 3, 3, 3, 3, 3, 3, 8]);
    EXL_COURSES.forEach((c, i) => { assert.equal(m[i].title, c.title); assert.equal(all('SELECT 1 FROM handouts WHERE module_id=?', m[i].id).length, c.handouts.length); assert.equal(JSON.parse(m[i].quiz).length, c.quiz.length); assert.match(m[i].notes, /## The Course Assignment: /); });
    assert.match(m[3].notes, /8\. Legacy and Finishing Well at the Top/); assert.match(m[9].notes, /It has no quiz/); assert.equal(JSON.parse(p.lc_rules).per_day, 5);
  };
  ok(); const p = ep(), m = em();
  for (const x of m.slice(5, 9)) run('DELETE FROM modules WHERE id=?', x.id);
  for (const x of [...m.slice(0, 5), m[9]]) { for (const h of all('SELECT id FROM handouts WHERE module_id=?', x.id)) run('DELETE FROM checkpoints WHERE handout_id=?', h.id); run('DELETE FROM handouts WHERE module_id=?', x.id); run("UPDATE modules SET notes=?,credits=3,quiz='',assignments='',reflect_prompt='',exam_src='' WHERE id=?", '## Sessions\n' + EXL_GROW.was[x.title.slice(0, 7)], x.id); }
  run('UPDATE programs SET duration=?,about=?,outcomes=? WHERE id=?', EXL_GROW.duration[0], EXL_GROW.swap.map(x => x[0]).join('\n'), EXL_GROW.last, p.id); run("DELETE FROM settings WHERE key LIKE 'exl_%'");
  assert.equal(exlAddCourses(), EXL_COURSES.length); ok(); assert.equal(ep().admission, p.admission); assert.equal(exlAddCourses(), 0);
  // the written case: the decision comes first, and the debrief is the section after it
  for (const [c, i] of [[0, 4], [0, 5], [1, 3], [1, 5], [2, 2], [2, 6], [3, 4], [3, 5], [4, 2], [4, 4], [5, 2], [5, 3], [6, 2], [6, 3], [7, 3], [7, 4], [8, 2], [8, 4]]) { const h = EXL_COURSES[c].handouts[i], k = h.checkpoints.find(x => x.q.startsWith('Your decision')), secs = h.body.split(/^(?=## )/m).filter(x => x.startsWith('## ')); assert.match(secs[k.after], /^## Debrief/); }
});
test('the rules settled on 30 December 2026 are on the pages and in the settings, once', async () => {
  const {rules2026} = await import('../lib/db.js'), pg = slug => get('SELECT body FROM pages WHERE slug=?', slug).body, prog = t => get('SELECT * FROM programs WHERE title=?', t);
  const one = prog('Certificate in Ministry Operations'), two = prog('Diploma in Specialized Ministry');
  assert.equal(one.duration, '21 days, 12 courses, 12 credit units'); assert.match(one.about, /all 12 courses \(12 credit units\)/);
  assert.deepEqual(all('SELECT credits FROM modules WHERE program_id=? ORDER BY pos', one.id).map(x => x.credits), Array(12).fill(1));
  assert.deepEqual(all('SELECT credits FROM modules WHERE program_id=? ORDER BY pos', two.id).map(x => x.credits), [2, 2, 3, 6, 2]);
  for (const p of [one, two, P()]) assert.equal(JSON.parse(p.lc_rules).exam_gap_hours, 2);
  assert.match(pg('student-rules'), /Discipline Process/); assert.doesNotMatch(pg('student-rules'), /camera on/); assert.match(pg('discipline-process'), /Level 3: a grave breach/);
  assert.match(pg('faq'), /## What happens if I break a rule\?/); assert.match(pg('faq'), /once more after your tutor's feedback/); assert.doesNotMatch(pg('faq') + pg('calendar') + pg('academic-regulations'), /Videos and audio are streamed|at the repeat fee/);
  // a running school: the old sentences are swapped once, and a page the administrator rewrote is left alone
  const R = JSON.parse(fs.readFileSync(new URL('../lib/rules-2026-12-30.json', import.meta.url), 'utf8')).swaps, cal = R.find(x => x[0] === 'calendar');
  run("UPDATE pages SET body=? WHERE slug='calendar'", pg('calendar').replace(cal[2], cal[1])); run("UPDATE pages SET body='Our own words' WHERE slug='complaints-appeals-policy'");
  run("UPDATE settings SET value='3' WHERE key='assignment_attempts'"); run("UPDATE modules SET credits=3 WHERE program_id=?", one.id); run("DELETE FROM settings WHERE key='rules_2026_12_30'");
  assert.ok(rules2026() >= 1); assert.ok(pg('calendar').includes(cal[2])); assert.equal(pg('complaints-appeals-policy'), 'Our own words');
  assert.equal(get("SELECT value FROM settings WHERE key='assignment_attempts'").value, '2'); assert.equal(all('SELECT credits FROM modules WHERE program_id=?', one.id).reduce((n, x) => n + x.credits, 0), 12);
  assert.equal(rules2026(), 0);
});
test('the Day 1 orientation sheets say nothing the site does not do', async () => {
  const {orientation} = await import('../lib/domain.js');
  for (const t of ['Certificate in Ministry Operations', 'Diploma in Specialized Ministry', 'Advanced Diploma in Ministry Practice', 'Certificate in Christian Leadership Foundations', 'Diploma in Strategic Ministry Leadership']) { const b = orientation(t); assert.ok(b.length > 9000); assert.doesNotMatch(b, /forum|\u2014|Nigeria|<[a-z]/i); assert.match(b, /## Day 1 Checklist/); }
  assert.equal(orientation('Executive Diploma in Church Growth'), null);
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
