// The free programme: Introduction to Serving in the Local Church. It has no written assignments: each course is taught in
// handouts with checkpoint questions and a short daily response, and ends with a digital exam that the system marks.
// The certificate is a certificate of attendance. Only the admin or director can edit these exams (Admin > Exams).
// The handouts and exam banks live in lib/free/ as plain text, so they are easy to read and correct.
import {readFileSync} from 'node:fs';

const file = name => readFileSync(new URL(`./free/${name}`, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');

// A handout file: "title:" and "respond:" (the daily response question) lines, then the body in "## " sections.
// An "@checkpoint:" line is a short-answer question shown after the section it sits in (after = how many sections are read).
export function readHandout(name) {
  const lines = file(name).split('\n'), head = {}, body = [], checkpoints = [];
  let k = 0;
  for (; k < lines.length && /^(title|respond):/.test(lines[k]); k++) { const [, key, val] = lines[k].match(/^(\w+):\s*(.*)$/); head[key] = val.trim(); }
  let section = -1, seenHeading = false;
  for (const line of lines.slice(k)) {
    if (/^##\s+\S/.test(line)) { if (seenHeading) section++; else { seenHeading = true; section = 0; } }
    const m = line.match(/^@checkpoint:\s*(.+)$/);
    if (m) { checkpoints.push({after: Math.max(section, 0) + 1, kind: 'short', q: m[1].trim(), options: [], answer: -1}); continue; }
    body.push(line);
  }
  return {title: head.title, reflect_q: head.respond || '', body: body.join('\n').replace(/\n{3,}/g, '\n\n').trim(), checkpoints};
}

// An exam bank file: "number letter question" then the choices "A ..." to "D ...". The answer is stored as the right choice's text.
export function readExam(name) {
  const out = [];
  for (const block of file(name).split(/\n\s*\n/)) {
    const lines = block.split('\n').filter(l => l.trim() && !l.startsWith('#')); if (!lines.length) continue;
    const m = lines[0].match(/^(\d+)\s+([A-D])\s+(.+)$/); if (!m) throw new Error(`Exam ${name}: cannot read "${lines[0]}"`);
    const options = lines.slice(1).map(l => { const o = l.match(/^([A-D])\s+(.+)$/); if (!o) throw new Error(`Exam ${name}, question ${m[1]}: cannot read "${l}"`); return o[2].trim(); });
    if (options.length !== 4) throw new Error(`Exam ${name}, question ${m[1]}: needs four choices`);
    out.push({q: m[3].trim(), options, answer: options['ABCD'.indexOf(m[2])]});
  }
  return out;
}

// The five courses of the plan. A course goes live when its handouts are in lib/free/.
export const FREE_PLAN = [
  'FREE 101 Why God Calls Ordinary People to Serve',
  'FREE 102 Introduction to Christian Service',
  'FREE 103 Working Together as a Team',
  'FREE 104 Finding Your Place in the Local Church',
  'FREE 105 Commitment and Dedication to God\u2019s Work'
];

// The free programme's own learning-check rules: three handouts a day, every day, 50-word responses,
// no end-of-course reflection, everything closes after 7 days, and the exam must reach the pass mark.
export const FREE_RULES = {per_day: 3, days: [0, 1, 2, 3, 4, 5, 6], min_words: 50, reflect: false, window: 7, exam_pass: true};

export const FREE_COURSE = {
  level: 'free',
  title: 'Introduction to Serving in the Local Church',
  duration: '7 days, free for everyone',
  about: `A free 7-day introduction for anyone who serves, or wants to serve, in a Local Church. It has five short courses: ${FREE_PLAN.join('; ')}. FREE 101 is open now, and the other courses open as they are added.

Each course is taught in short handouts. You open three handouts a day, read each one section by section, answer its checkpoint questions, and write a daily response of at least 50 words. When a course's handouts are done, you take its digital exam. The pass mark is 85 percent. There are no written assignments. Finish within 7 days of the day you start and you receive a certificate of attendance.`,
  rules: FREE_RULES,
  modules: [
    {
      title: FREE_PLAN[0],
      notes: '',
      handouts: ['101-1.md', '101-2.md', '101-3.md', '101-4.md'].map(readHandout),
      quiz: readExam('101-exam.txt'), quiz_draw: 20, quiz_minutes: 25
    }
  ]
};
