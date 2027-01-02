// The Diploma in Strategic Ministry Leadership (Programme 5), course by course, as the handouts arrive from the Academy's Google
// Docs. The plan: nine courses, CHL 221 to 229, 52 handouts and 27 credit units in a 21-day intake. Handouts are
// lib/chl/<code>-<n>.md and quiz banks lib/chl/<code>-quiz.txt. A course whose handouts have not come yet shows its outline.
import { readExam } from './free-course.js';
import { CHL_RULES, hs, voice, plan } from './chl-course.js';

export const SML_TITLE = 'Diploma in Strategic Ministry Leadership';
export const SML_RULES = CHL_RULES; // three handouts a day to Day 16, then two
export const SML_GROW = {
  flag: 'sml_courses_9', duration: ['21 days, 4 courses, 12 credit units', '21 days, 9 courses, 27 credit units'],
  was: {
    'CHL 221': "1. From Vision to Plan\n2. Event Planning and Logistics",
    'CHL 222': "1. Biblical Principles of Stewardship\n2. Building a Departmental Budget",
    'CHL 223': "1. Understanding Conflict in Ministry Teams\n2. Matthew 18 in Practice",
    'CHL 224': "1. Vision and Strategy\n2. Executing Church-Wide Strategy"
  },
  swap: [['CHL 221-224', 'CHL 221-229'], ['Completion of all 4 courses (12 credit units)', 'Completion of all 9 courses (27 credit units)']],
  last: 'Execute Church-wide strategy and uphold a code of conduct',
  more: ["Decide well, solve problems at the root and lead change without splitting the house", "Lead other leaders, and raise new ones across the Church", "Help the whole Church reach, keep and multiply people, with systems that carry the growth"]
};

export const SML_COURSES = [
  {
    code: 'CHL 221', title: 'CHL 221 Planning and Executing Ministry Events and Projects', wasSessions: SML_GROW.was['CHL 221'],
    handouts: hs(221, 1, 6),
    quiz: readExam('chl/221-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('One Event or Project, From Concept to Review', 'Send five pieces and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: your one-page plan; the project brief, approved and signed; the people (committee, three role cards and who decides what); the day (countdown, run sheet and If-Then Card); the review, with one Friday half-page; and the sheet signed by your Pastor, or the leader your Pastor names. Agree on one real project with your Pastor on Day 1 and keep the same one all the way through. Write offices and no names, and leave out the real figures of your Church accounts.'),
    reflect_prompt: voice('CHL 221', 'What did you carry in your head that is now on paper, and who can see it now?', 'What has God said to you about the work while you were planning it?')
  }
];
