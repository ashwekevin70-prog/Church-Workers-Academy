// The Certificate in Ministry Operations, course by course, as the handouts arrive from the Academy's Google Docs.
// Each course: its handouts (lib/cmo/<code>-<n>.md, read the same way as the free course handouts), its quiz bank
// (lib/cmo/<code>-quiz.txt), its written assignment and the prompt for the end-of-course voice note.
import { readHandout, readExam } from './free-course.js';

export const CMO_TITLE = 'Certificate in Ministry Operations';
// How the programme is studied (from the CMO Plan): one handout a day, Monday to Saturday, each with a daily response of at
// least 80 words, a voice note at the end of each course, and 85% needed in each course quiz.
export const CMO_RULES = {per_day: 1, days: [1, 2, 3, 4, 5, 6], min_words: 80, reflect: true, exam_pass: true};

export const CMO_COURSES = [
  {
    code: 'CWS 111', title: 'CWS 111 Understanding Service in God\u2019s House',
    // the title and session list the course had before its handouts came, to tell an untouched course from one an admin edited
    was: 'CWS 111 Foundations of Faithful Ministry Service',
    wasSessions: '## Sessions\n1. The Biblical Paradigm of Church Workers as Structural Pillars\n2. From Volunteer to Faithful Kingdom Servant\n3. Case Studies of Biblical Assistants\n4. The Heart of a Servant',
    handouts: ['cmo/111-1.md', 'cmo/111-2.md', 'cmo/111-3.md', 'cmo/111-4.md'].map(readHandout),
    quiz: readExam('cmo/111-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Personal Service Covenant', marks: 40,
      brief: 'A one-page Personal Service Covenant, written in your own words, signed by you and presented to your head of department. Send it with a short note (50 to 100 words) on how the conversation with your head of department went. Due 7 days after Handout 4 is released. The full guide, with the seven parts, a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 111 Understanding Service in God\u2019s House, and what are you changing in the way you serve?'
  }
];
