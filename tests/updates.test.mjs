// The course updates of January 2027: they go into a live school once, and leave edited text and student work alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-upd-'));
delete process.env.SEED_SAMPLE; // the real programmes, not the sample ones
const {all, get, run, seed, ensureFreeCourse, cmoAddCourses, dipAddCourses, updates2027} = await import('../lib/db.js');
const {EXTRA_DAYS, DAY_ONE} = await import('../lib/domain.js');
const U = JSON.parse(fs.readFileSync(new URL('../lib/updates-2027-01.json', import.meta.url), 'utf8'));
await seed(async () => 'x', false); ensureFreeCourse(); cmoAddCourses(); dipAddCourses();
const snap = () => JSON.stringify([all('SELECT id,body FROM handouts ORDER BY id'), all('SELECT id,notes,assignments,quiz FROM modules ORDER BY id')]);

test('a live school gets each change once, and ends the same as a new school', () => {
  const fresh = snap();
  // put the old words back, as on a school made before the update
  const back = (t, c, w, code, a, b) => run(`UPDATE ${t} SET ${c}=replace(${c},?,?) WHERE ${w}`, b, a, code + ' %');
  const j = s => JSON.stringify(s).slice(1, -1);
  for (const [c, a, b] of U.handouts) assert.ok(back('handouts', 'body', 'module_id IN (SELECT id FROM modules WHERE title LIKE ?)', c, a, b).changes);
  for (const [c, a, b] of U.pages) back('modules', 'notes', 'title LIKE ?', c, a, b);
  for (const [c, a, b] of U.briefs) back('modules', 'assignments', 'title LIKE ?', c, j(a), j(b));
  const f = get("SELECT id,quiz FROM modules WHERE title LIKE 'FREE 103%'"), q = JSON.parse(f.quiz); q[0].options = q[0].options.map(o => o === q[0].answer ? o : o + ' (old)');
  run('UPDATE modules SET quiz=? WHERE id=?', JSON.stringify(q), f.id);
  assert.notEqual(snap(), fresh);
  run("DELETE FROM settings WHERE key='updates_2027_01'");
  assert.ok(updates2027() > 60); assert.equal(snap(), fresh);
  run("DELETE FROM settings WHERE key='updates_2027_01'"); assert.equal(updates2027(), 0, 'a second run changes nothing'); assert.equal(snap(), fresh);
});
test('text that staff have edited is kept', () => {
  const h = get("SELECT h.id FROM handouts h JOIN modules m ON m.id=h.module_id WHERE m.title LIKE 'CWS 111%' ORDER BY h.pos LIMIT 1");
  run("UPDATE handouts SET body='Our own words' WHERE id=?", h.id); run("DELETE FROM settings WHERE key='updates_2027_01'"); updates2027();
  assert.equal(get('SELECT body FROM handouts WHERE id=?', h.id).body, 'Our own words');
});
test('the attendance log runs three weeks from Day 1, and both programmes give 5 extra days', () => {
  const m = get("SELECT notes,assignments FROM modules WHERE title LIKE 'CWS 115%'");
  assert.match(m.notes, /Day 1 of the intake/); assert.doesNotMatch(m.notes, /four full weeks|Part 1/); assert.match(m.assignments, /three weeks/);
  for (const t of ['Certificate in Ministry Operations', 'Diploma in Specialized Ministry']) { assert.equal(EXTRA_DAYS[t], 5); assert.equal(DAY_ONE[t].length, 2); }
});
