// The Diploma in Specialized Ministry: CWS 125 to 129, loaded from lib/dip/. The tracks of CWS 128 have their own tests in tracks.test.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {DIP_COURSES, DIP_RULES} from '../lib/dip-course.js';
import {drawExam} from '../lib/checks.js';

const shuffle = a => [...a].sort(() => Math.random() - 0.5);
const by = code => DIP_COURSES.find(x => x.code === code);

test('the Diploma courses carry Handouts 1 to 32, each with three checkpoints and a daily response', () => {
  assert.deepEqual(DIP_COURSES.map(c => [c.code, c.handouts.length]), [['CWS 125', 6], ['CWS 126', 7], ['CWS 127', 8], ['CWS 128', 6], ['CWS 129', 5]]);
  assert.equal(by('CWS 127').title, 'CWS 127 The Worker and the Word');
  assert.equal(by('CWS 129').handouts[4].title, 'Praying Over Your Department');
  for (const c of DIP_COURSES) for (const h of c.handouts) {
    assert.equal(h.checkpoints.length, 3, h.title);
    assert.ok(h.reflect_q.length > 20, h.title);
    assert.ok(!/forum participation|share it on the forum|Day 2[2-9]\b/i.test(h.body), h.title);
  }
});

test('each bank has 15 questions per handout, a third of them scenarios, and every sitting draws 30 as the quiz settings say', () => {
  const take = {'CWS 125': [5, 5, 5, 5, 5, 5], 'CWS 126': [5, 4, 4, 4, 5, 4, 4], 'CWS 127': [3, 3, 4, 4, 4, 4, 4, 4], 'CWS 129': [6, 6, 6, 6, 6]};
  const scen = {'CWS 125': [2, 2, 2, 2, 1, 1], 'CWS 126': [2, 1, 2, 1, 2, 1, 1], 'CWS 127': [2, 2, 1, 1, 1, 1, 1, 1], 'CWS 129': [2, 2, 2, 2, 2]};
  for (const c of DIP_COURSES.filter(x => !x.tracks)) {
    const groups = [...new Set(c.quiz.map(q => q.g))];
    assert.equal(c.quiz.length, 15 * c.handouts.length, c.code);
    assert.equal(c.quiz.filter(q => q.s).length, 5 * c.handouts.length, c.code);
    assert.equal(c.quiz_draw, 30); assert.equal(c.quiz_minutes, 45);
    for (let i = 0; i < 20; i++) {
      const x = drawExam(c.quiz, c.quiz_draw, shuffle);
      assert.equal(x.length, 30, c.code);
      assert.deepEqual(groups.map(g => x.filter(q => q.g === g).length), take[c.code], c.code);
      assert.deepEqual(groups.map(g => x.filter(q => q.g === g && q.s).length), scen[c.code], c.code);
    }
  }
});

test('a bank without @take still spreads the questions evenly', () => {
  const bank = ['a', 'b', 'c'].flatMap(g => Array.from({length: 6}, (_, i) => ({q: g + i, options: ['x', 'y'], answer: 'x', g})));
  const x = drawExam(bank, 7, shuffle);
  assert.equal(x.length, 7); assert.ok(['a', 'b', 'c'].every(g => x.filter(q => q.g === g).length >= 2));
});

test('the course pages run inside a 21-day intake, with no forum and no Day 24', () => {
  for (const n of [125, 126, 127, 128, 129]) {
    const page = fs.readFileSync(new URL(`../lib/courses/CWS-${n}.md`, import.meta.url), 'utf8');
    assert.ok(page.startsWith('## Sessions\n1. '), n);
    assert.ok(!/forum|Day 2[2-9]\b/i.test(page), n);
  }
});

test('two handouts a day opens every handout of the longest track inside the 21 days', () => {
  assert.equal(DIP_RULES.per_day, 2); assert.equal(DIP_RULES.days.length, 7);
  const n = DIP_COURSES.reduce((t, c) => t + c.handouts.length, 0);
  assert.equal(n, 32); assert.ok(Math.ceil((n + 9) / DIP_RULES.per_day) <= 21);
});
