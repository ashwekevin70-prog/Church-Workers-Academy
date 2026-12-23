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
    reflect_prompt: 'What did God deal with in you during CWS 111 Understanding Service in God\u2019s House, and what are you changing in the way you serve?',
    // the first copy of the course page ran the sample covenant together; a page still showing it gets the corrected one
    stale: '> My Personal Service Covenant Name:'
  },
  {
    code: 'CWS 112', title: 'CWS 112 Acceptable and Rewardable Service',
    was: 'CWS 112 Principles of Acceptable and Rewardable Service',
    wasSessions: '## Sessions\n1. Spiritual Rules of Engagement\n2. Identifying and Decoupling Wrong Motives\n3. The Divine Reward System\n4. Guarding the Heart Against Offence and Weariness',
    handouts: ['cmo/112-5.md', 'cmo/112-6.md', 'cmo/112-7.md', 'cmo/112-8.md'].map(readHandout),
    quiz: readExam('cmo/112-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Motive Audit and Three Corrective Actions', marks: 40,
      brief: 'A Motive Audit of your present role in your Local Church, about two to three pages, written in your own words and ending with three specific corrective actions. Send it with a short note (50 to 100 words) on how you shared your corrective actions with your head of department or another leader. Due 7 days after Handout 8 is released. The full guide, with the seven parts, a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 112 Acceptable and Rewardable Service, and what are you changing in the way you serve?'
  },
  {
    // the old CWS 113 (church order and attendance) moves to CWS 115 in the twelve-course plan
    code: 'CWS 113', title: 'CWS 113 Understanding Your Local Church',
    was: 'CWS 113 Church Order and Attendance Discipline',
    wasSessions: '## Sessions\n1. The Heavenly Pattern\n2. The Risks of Disorder and Rebellion\n3. The Assembly Ecosystem\n4. Overcoming Rationalized Absenteeism',
    handouts: ['cmo/113-9.md', 'cmo/113-10.md', 'cmo/113-11.md', 'cmo/113-12.md'].map(readHandout),
    quiz: readExam('cmo/113-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Local Church Profile', marks: 40,
      brief: 'A one-page profile of your own Local Church: its identity, its vision sentence, its structure, the traditions of the house, the culture you carry and where you fit, written in your own words. Send it with a short note (50 to 100 words) on how you checked it with your head of department. Due 7 days after Handout 12 is released. The full guide, with the six parts, a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 113 Understanding Your Local Church, and what are you changing in the way you serve?'
  },
  {
    // a new course: it has no earlier title or outline on the site
    code: 'CWS 114', title: 'CWS 114 Understanding Spiritual Gifts for Service',
    was: '', wasSessions: '',
    handouts: ['cmo/114-13.md', 'cmo/114-14.md', 'cmo/114-15.md', 'cmo/114-16.md'].map(readHandout),
    quiz: readExam('cmo/114-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Gifts and Placement Worksheet', marks: 40,
      brief: 'The Gifts and Placement Worksheet: what you have received, the gifts you and others see in you, where you serve now and where you may fit, your 90-day growth plan and your commitment, completed in your own words and discussed with your head of department. Send it with a short note (50 to 100 words) on your conversation with your head of department. Due 7 days after Handout 16 is released. The full guide, with the six parts, a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 114 Understanding Spiritual Gifts for Service, and what are you changing in the way you use your gifts?'
  },
  {
    // takes in the old CWS 113 Church Order and Attendance Discipline
    code: 'CWS 115', title: 'CWS 115 Church Attendance, Order and Punctuality',
    was: '', wasSessions: '',
    handouts: ['cmo/115-17.md', 'cmo/115-18.md', 'cmo/115-19.md', 'cmo/115-20.md'].map(readHandout),
    quiz: readExam('cmo/115-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Attendance and Punctuality Log', marks: 40,
      brief: 'Start your attendance and punctuality log the day Handout 17 opens. By the last day of your intake, send your Personal Punctuality Plan (Handout 20), your log so far, a short reflection (about 250 words) on what it shows, and a line from your head of department agreeing to review your full log with you. After the course, keep the log for four full weeks and go through it with your head of department; that part is not marked. The full guide is on the course page.'}],
    // the first copy gave a 31-day assignment, longer than the 21-day intake; a course still carrying it is brought up to date
    stale: '| Due | 31 days after Handout 20', staleBrief: 'Due 31 days after Handout 20 is released.',
    reflect_prompt: 'What did God deal with in you during CWS 115 about order, attendance and punctuality, and what are you changing in how you serve?'
  }
];
