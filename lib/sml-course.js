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
  },
  {
    code: 'CHL 222', title: 'CHL 222 Ministry Budgeting and Financial Accountability',
    wasSessions: [SML_GROW.was['CHL 222'], '1. The Fear of God With Ministry Money\n2. Building and Defending a Budget'],
    handouts: hs(222, 7, 12),
    quiz: readExam('chl/222-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Year of Ministry Money, Planned and Answered For', 'Send five pieces and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: your covenant and three rules; the two budgets, for your department and for your project, with reasons, the twelve months and the page for the meeting; the control and reporting plan; resources and support; the closing report format; and the sheet signed by your Pastor, or the leader your Pastor names. Use the same real project as in CHL 221. Write offices and no names, and use round amounts your finance office agrees may be shown, or parts of 1,000. Leave out account numbers, the income of the Church and any amount a person gave.'),
    reflect_prompt: voice('CHL 222', 'Where has the fear of God changed something in the way you handle what belongs to His house?', 'What can others now see which used to be known only to you?')
  },
  {
    code: 'CHL 223', title: 'CHL 223 Team Conflict Resolution and Managing Difficult Personalities',
    wasSessions: [SML_GROW.was['CHL 223'], '1. Understanding Conflict in Ministry Teams\n2. Matthew 18 in Practice'],
    handouts: hs(223, 13, 18),
    quiz: readExam('chl/223-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('Two Conflicts, Told Truthfully', 'Send two case studies and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). The first is a conflict between workers or members, the second between leaders or between two units. For each, show where the trouble began, the steps taken or advised, the words used, what was written down and when the Pastor was brought in. Write real conflicts that nobody can recognise, with no names. Leave out abuse, a child, violence at home, a crime, money that was taken, private sin and anything told in confidence: those go to your Pastor and the safeguarding lead, and to the authorities as the law requires. Your Pastor, or the leader your Pastor names, reads both before you send them.'),
    reflect_prompt: voice('CHL 223', 'Which brother or sister have you gone to, or will you go to, because of this course? Do not say who it is or what it was about.', 'What did you have to lay down first?')
  }
];
