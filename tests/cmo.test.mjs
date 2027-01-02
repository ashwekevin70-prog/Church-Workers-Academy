// CWS 111 in the Certificate in Ministry Operations: its handouts, checkpoints, quiz bank and draw, loaded from lib/cmo/.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {CMO_COURSES, CMO_RULES} from '../lib/cmo-course.js';
import {drawExam} from '../lib/checks.js';
import {cleanExam} from '../lib/exams.js';

const c = CMO_COURSES.find(x => x.code === 'CWS 111');
const shuffle = a => [...a].sort(() => Math.random() - 0.5);

test('with the daily limit the site sets, every CMO handout is open by day 18 of a 21-day intake, whatever the start day', () => {
  const total = CMO_COURSES.reduce((a, x) => a + x.handouts.length, 0), perDay = Math.ceil(total / 18);
  for (let start = 0; start < 7; start++) {
    let opened = 0, day = 0;
    while (opened < total) { if (CMO_RULES.days.includes((start + day) % 7)) opened += perDay; day++; }
    assert.ok(day <= 18, `starting on day ${start} of the week the last handout opens on day ${day}`);
  }
});
test('CWS 111 has four handouts, three checkpoints each, and a daily response question', () => {
  assert.equal(c.handouts.length, 4);
  for (const h of c.handouts) { assert.equal(h.checkpoints.length, 3); assert.ok(h.reflect_q.length > 20); assert.ok(!/Checkpoint \d \(answer/.test(h.body)); }
});
test('CWS 112 has Handouts 5 to 8, each with three checkpoints, and a 60-question bank with the same build', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 112');
  assert.deepEqual(d.handouts.map(h => h.title), ['Not All Service Is Accepted', 'Exposing Wrong Motives', 'Hidden Labour and God\'s Reward', 'Be Not Weary in Well Doing']);
  for (const h of d.handouts) assert.equal(h.checkpoints.length, 3);
  assert.equal(d.quiz.length, 60); assert.equal(d.quiz.filter(q => q.s).length, 20);
  for (const g of ['Handout 5', 'Handout 6', 'Handout 7', 'Handout 8']) assert.equal(d.quiz.filter(q => q.g === g).length, 15);
  for (let i = 0; i < 30; i++) { const x = drawExam(d.quiz, 20, shuffle); assert.equal(x.filter(q => q.s).length, 7); }
  assert.ok(!d.handouts.some(h => /If you lead others If you/.test(h.body)), 'box titles stand apart from their text');
});
test('CWS 113 has Handouts 9 to 12, each with three checkpoints, and a 60-question bank with the same build', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 113');
  assert.deepEqual(d.handouts.map(h => h.title), ['What the Church Is', 'No Christian Walks Alone', 'Heaven\'s Embassy: Oversight and the Pastor\'s Office', 'Vision, Structure and the Traditions of the House']);
  for (const h of d.handouts) assert.equal(h.checkpoints.length, 3);
  assert.equal(d.quiz.length, 60); assert.equal(d.quiz.filter(q => q.s).length, 20);
  for (const g of ['Handout 9', 'Handout 10', 'Handout 11', 'Handout 12']) assert.equal(d.quiz.filter(q => q.g === g).length, 15);
  for (let i = 0; i < 30; i++) { const x = drawExam(d.quiz, 20, shuffle); assert.equal(x.filter(q => q.s).length, 7); }
  assert.equal(d.assignments.reduce((a, x) => a + x.marks, 0), 40);
});
test('CWS 114 has Handouts 13, 14, 14A, 15 and 16, each with three checkpoints, and a 75-question bank', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 114');
  assert.deepEqual(d.handouts.map(h => h.title), ['The Divine Source of Gifts', 'Kinds of Gifts and What They Are For', 'The Nine Manifestations of the Spirit', 'Discovering Your Gift and Your Place of Service', 'Stirring, Growing and Using Your Gift']);
  for (const h of d.handouts) { assert.equal(h.checkpoints.length, 3); assert.ok(h.reflect_q); assert.ok(!/\\\./.test(h.body), 'no stray backslashes'); }
  assert.equal(d.quiz.length, 75); assert.equal(d.quiz.filter(q => q.s).length, 25);
  assert.deepEqual(['Handout 13', 'Handout 14', 'Handout 14A', 'Handout 15', 'Handout 16'].map(g => d.quiz.filter(q => q.g === g).length), [15, 15, 15, 15, 15]);
  for (let i = 0; i < 30; i++) { const x = drawExam(d.quiz, 20, shuffle); assert.equal(x.filter(q => q.s).length, 7); for (const g of ['Handout 13', 'Handout 14', 'Handout 14A', 'Handout 15', 'Handout 16']) assert.equal(x.filter(q => q.g === g).length, 4); }
  assert.equal(d.assignments.reduce((a, x) => a + x.marks, 0), 40);
});
test('CWS 115 has Handouts 17 to 20, each with three checkpoints and a daily response, and a 60-question bank with the same build', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 115');
  assert.deepEqual(d.handouts.map(h => h.title), ['God Is a God of Order', 'Why the Assembly Matters', 'Excuses Are Expensive', 'Punctuality, the Rota and Reliability']);
  for (const h of d.handouts) { assert.equal(h.checkpoints.length, 3); assert.ok(h.reflect_q); }
  assert.equal(d.quiz.length, 60); assert.equal(d.quiz.filter(q => q.s).length, 20);
  for (const g of ['Handout 17', 'Handout 18', 'Handout 19', 'Handout 20']) assert.equal(d.quiz.filter(q => q.g === g).length, 15);
  for (let i = 0; i < 30; i++) { const x = drawExam(d.quiz, 20, shuffle); assert.equal(x.filter(q => q.s).length, 7); }
  assert.equal(d.assignments.reduce((a, x) => a + x.marks, 0), 40);
  assert.match(d.assignments[0].brief, /By Day 21 \(Day 26 with the 5-day extension\)/); assert.doesNotMatch(d.assignments[0].brief, /31 days/, 'the marked part fits inside the intake');
});
test('CWS 116 has Handouts 21 to 24 and 24A with their checkpoints (two in Handout 23) and a 75-question bank', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 116');
  assert.deepEqual(d.handouts.map(h => h.title), ['Honouring the Pastor God Gave You', 'Loyalty and Submission', 'Carrying the Vision with Your Pastor', 'Accountability to Leadership', 'Working Under Other Leaders and Raising Concerns the Right Way']);
  assert.deepEqual(d.handouts.map(h => h.checkpoints.length), [3, 3, 2, 3, 3]);
  for (const h of d.handouts) { assert.ok(h.reflect_q); assert.ok(!h.body.includes('\\.')); }
  assert.equal(d.quiz.length, 75); assert.equal(d.quiz.filter(q => q.s).length, 25);
  for (const g of ['Handout 21', 'Handout 22', 'Handout 23', 'Handout 24', 'Handout 24A']) assert.equal(d.quiz.filter(q => q.g === g).length, 15);
  for (let i = 0; i < 30; i++) { const x = drawExam(d.quiz, 20, shuffle); assert.equal(x.filter(q => q.s).length, 7); }
  assert.equal(d.assignments.reduce((a, x) => a + x.marks, 0), 40); assert.match(d.assignments[0].brief, /last day of your intake/);
});
test('CWS 117 has Handouts 25 to 28, three checkpoints each, and a 60-question bank with the same build', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 117');
  assert.deepEqual(d.handouts.map(h => h.title), ['One Body, Many Members', 'The Enemies of Unity', 'Building Together: How Church Teams Work', 'Being a Team Player']);
  for (const h of d.handouts) { assert.equal(h.checkpoints.length, 3); assert.ok(h.reflect_q); assert.ok(!/forum/i.test(h.body), 'no course forum'); }
  assert.equal(d.quiz.length, 60); assert.equal(d.quiz.filter(q => q.s).length, 20);
  for (const g of ['Handout 25', 'Handout 26', 'Handout 27', 'Handout 28']) assert.equal(d.quiz.filter(q => q.g === g).length, 15);
  for (let i = 0; i < 30; i++) { const x = drawExam(d.quiz, 20, shuffle); assert.equal(x.filter(q => q.s).length, 7); }
  assert.equal(d.assignments.reduce((a, x) => a + x.marks, 0), 40);
});
test('CWS 118 has Handouts 29, 29A and 30 to 32, three checkpoints each, a 75-question bank, and the plan kept for two weeks', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 118');
  assert.deepEqual(d.handouts.map(h => h.title), ['The Worker Who Prays', 'The Worker Who Feeds on the Word', 'Fasting and Spiritual Preparation', 'Rekindling the Fire', 'Serving for Many Years Without Wearing Out']);
  for (const h of d.handouts) { assert.equal(h.checkpoints.length, 3); assert.ok(h.reflect_q); assert.ok(!/forum/i.test(h.body), 'no course forum'); }
  assert.equal(d.quiz.length, 75); assert.equal(d.quiz.filter(q => q.s).length, 25);
  assert.deepEqual(['Handout 29', 'Handout 29A', 'Handout 30', 'Handout 31', 'Handout 32'].map(g => d.quiz.filter(q => q.g === g).length), [15, 15, 15, 15, 15]);
  for (let i = 0; i < 30; i++) { const x = drawExam(d.quiz, 20, shuffle); assert.equal(x.filter(q => q.s).length, 7); }
  assert.match(d.assignments[0].brief, /last day of your intake/);
  const page = fs.readFileSync(new URL('../lib/courses/CWS-118.md', import.meta.url), 'utf8');
  assert.ok(!/14 days after Handout 32|starting the day after Handout 32|forum/i.test(page) && /starting the day Handout 29 opens/.test(page));
});
test('CWS 119 has six handouts (33 to 38) and a 90-question bank: 30 a sitting, 5 a handout, 10 scenarios', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 119');
  assert.equal(d.handouts.length, 6);
  for (const h of d.handouts) { assert.equal(h.checkpoints.length, 3); assert.ok(h.reflect_q); assert.ok(!/forum/i.test(h.body), 'no course forum'); }
  assert.equal(d.quiz.length, 90); assert.equal(d.quiz.filter(q => q.s).length, 30);
  for (let n = 33; n <= 38; n++) assert.equal(d.quiz.filter(q => q.g === 'Handout ' + n).length, 15);
  assert.equal(d.quiz_draw, 30); assert.equal(d.quiz_minutes, 45);
  for (let i = 0; i < 30; i++) { const x = drawExam(d.quiz, 30, shuffle); assert.equal(x.length, 30); assert.equal(x.filter(q => q.s).length, 10); for (let n = 33; n <= 38; n++) assert.equal(x.filter(q => q.g === 'Handout ' + n).length, 5); }
});
test('CWS 120 has Handouts 39 to 42 (Handout 40 has two checkpoints, as written) and a 60-question bank', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 120');
  assert.deepEqual(d.handouts.map(h => h.checkpoints.length), [3, 2, 3, 3]);
  for (const h of d.handouts) { assert.ok(h.reflect_q); assert.ok(!/forum|\u2022/i.test(h.body), 'no forum, no inline bullets'); }
  assert.equal(d.quiz.length, 60); assert.equal(d.quiz.filter(q => q.s).length, 20);
  for (let i = 0; i < 30; i++) { const x = drawExam(d.quiz, 20, shuffle); assert.equal(x.filter(q => q.s).length, 7); }
  const page = fs.readFileSync(new URL('../lib/courses/CWS-120.md', import.meta.url), 'utf8');
  assert.ok(!/forum/i.test(page));
});
test('CWS 121 has Handouts 43 to 46, a 60-question bank, and its service days fit inside the intake', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 121');
  assert.deepEqual(d.handouts.map(h => h.title), ['Every Person Is Someone God Sent', 'First Impressions and Courtesy', 'Patience and Handling Complaints', 'Difficult People, Grief and Joy']);
  for (const h of d.handouts) { assert.equal(h.checkpoints.length, 3); assert.ok(h.reflect_q); assert.ok(!/forum|\u2022/i.test(h.body)); }
  assert.equal(d.quiz.length, 60); assert.equal(d.quiz.filter(q => q.s).length, 20);
  for (let i = 0; i < 30; i++) { const x = drawExam(d.quiz, 20, shuffle); assert.equal(x.filter(q => q.s).length, 7); }
  assert.match(d.assignments[0].brief, /by Day 21 of your intake/);
  const page = fs.readFileSync(new URL('../lib/courses/CWS-121.md', import.meta.url), 'utf8');
  assert.ok(!/forum|14 days after Handout 46/i.test(page));
});
test('CWS 122 closes the programme with Handouts 47 to 49, 49A and 50, a 75-question bank, and work due 14 days after Handout 50', () => {
  const d = CMO_COURSES.find(x => x.code === 'CWS 122');
  assert.deepEqual(d.handouts.map(h => h.title), ['Preparing for Duty', 'Taking and Carrying Out Instructions', 'Reporting, Handover and Teamwork on Duty', 'Caring for Church Property, Equipment and Safety on Duty', 'Finishing Tasks Well']);
  for (const h of d.handouts) { assert.equal(h.checkpoints.length, 3); assert.ok(h.reflect_q); assert.ok(!/forum|\u2022/i.test(h.body)); }
  assert.equal(d.quiz.length, 75); assert.equal(d.quiz.filter(q => q.s).length, 25);
  for (let i = 0; i < 30; i++) assert.equal(drawExam(d.quiz, 20, shuffle).filter(q => q.s).length, 7);
  assert.match(d.assignments[0].brief, /last day of your intake/);
  for (const n of ['114', '116', '118', '122']) { const page = fs.readFileSync(new URL(`../lib/courses/CWS-${n}.md`, import.meta.url), 'utf8'); assert.ok(!/forum|(7|14) days after Handout/i.test(page), n); assert.match(page, /last day of (your|my) intake/); }
  for (const c of CMO_COURSES) for (const h of c.handouts) assert.ok(!/due (7|14) days after this handout/.test(h.body) || !['CWS 114', 'CWS 116', 'CWS 118', 'CWS 122'].includes(c.code), c.code + ' ' + h.title);
  assert.equal(CMO_COURSES.reduce((n, c) => n + c.handouts.length, 0), 54);
});
test('the CWS 111 bank has 60 questions, 15 per handout, 20 scenarios and 5 true or false', () => {
  assert.equal(c.quiz.length, 60);
  assert.equal(c.quiz.filter(q => q.s).length, 20);
  assert.equal(c.quiz.filter(q => q.options.length === 2).length, 5);
  for (const g of ['Handout 1', 'Handout 2', 'Handout 3', 'Handout 4']) assert.equal(c.quiz.filter(q => q.g === g).length, 15);
  for (const q of c.quiz) assert.ok(q.options.includes(q.answer));
});
test('each sitting takes 5 from each handout, with exactly 2 scenarios from Handouts 1 to 3 and 1 from Handout 4 (7 in all)', () => {
  for (let i = 0; i < 50; i++) {
    const d = drawExam(c.quiz, c.quiz_draw, shuffle);
    assert.equal(d.length, 20);
    for (const [g, sc] of [['Handout 1', 2], ['Handout 2', 2], ['Handout 3', 2], ['Handout 4', 1]]) {
      assert.equal(d.filter(q => q.g === g).length, 5);
      assert.equal(d.filter(q => q.g === g && q.s).length, sc);
    }
  }
});
test('editing the bank in the admin keeps each question\'s handout and scenario marks', () => {
  const kept = cleanExam(c.quiz);
  assert.equal(kept.length, 60);
  assert.deepEqual(kept.map(q => [q.g, !!q.s, q.sn || 0]), c.quiz.map(q => [q.g, !!q.s, q.sn || 0]));
});
test('the CMO rules: three handouts a day, every day, 80 words, voice note, 85% quiz, 2 hours between attempts', () => {
  assert.deepEqual(CMO_RULES, {per_day: 3, days: [0, 1, 2, 3, 4, 5, 6], min_words: 80, reflect: true, exam_pass: true, exam_gap_hours: 2});
  assert.equal(c.quiz_draw, 20); assert.equal(c.quiz_minutes, 30);
  assert.equal(c.assignments.reduce((t, a) => t + a.marks, 0), 40);
});
test('the 54-handout upgrade knows the old text of every changed course, and only the four new handouts have none', async () => {
  const seed = JSON.parse(fs.readFileSync(new URL('../lib/cmo/seeded-v1.json', import.meta.url), 'utf8'));
  assert.deepEqual(Object.keys(seed), ['CWS 114', 'CWS 116', 'CWS 118', 'CWS 122']);
  const fresh = [];
  for (const [code, sd] of Object.entries(seed)) {
    const d = CMO_COURSES.find(x => x.code === code); assert.equal(sd.title, d.title);
    for (const h of d.handouts) if (!sd.handouts[h.title]) fresh.push(h.title);
  }
  assert.deepEqual(fresh, ['The Nine Manifestations of the Spirit', 'Working Under Other Leaders and Raising Concerns the Right Way', 'The Worker Who Feeds on the Word', 'Caring for Church Property, Equipment and Safety on Duty']);
  assert.equal(seed['CWS 118'].handouts['The Worker Who Prays'].was, 'The Worker Who Prays and Feeds on the Word');
});
test('a programme with its own length keeps the intake start and ends that many days later', async () => {
  const {runFor} = await import('../lib/runs.js');
  const r = {start: '2027-02-01', end: '2027-02-21', join_until: '2027-02-08'};
  assert.deepEqual(runFor({run_days: 77}, r), {...r, end: '2027-04-18'});
  assert.equal(runFor({run_days: 0}, r), r); assert.equal(runFor({run_days: 77}, null), null);
});
test('the 54 handouts fit the 21-day intake: three a day, every day, all open by day 18', () => {
  assert.equal(CMO_RULES.per_day, 3); assert.deepEqual(CMO_RULES.days, [0, 1, 2, 3, 4, 5, 6]);
  assert.ok(CMO_COURSES.reduce((n, c) => n + c.handouts.length, 0) <= CMO_RULES.per_day * 18);
});
