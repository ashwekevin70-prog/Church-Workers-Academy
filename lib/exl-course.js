// The Executive Diploma in Pastoral Governance (Programme 10), course by course, as the handouts arrive from the Academy's
// Google Docs. The plan: ten courses, EXL 411 to 420, 61 handouts, 4 capstone guides and 36 credit units in a 21-day intake.
// Handouts are lib/chl/<code>-<n>.md and quiz banks lib/chl/<code>-quiz.txt, as for the other programmes. A course whose handouts
// have not come yet shows its outline. EXL 416, the capstone, stands last and is marked as a project.
import { readExam } from './free-course.js';
import { CHL_RULES, hs, voice, plan } from './chl-course.js';

export const EXL_TITLE = 'Executive Diploma in Pastoral Governance';
export const EXL_RULES = {...CHL_RULES, per_day: 5}; // four pieces a day to Day 9, five on Days 5 and 8, then three
export const EXL_GROW = {
  flag: 'exl_courses_10', duration: ['21 days, 6 courses, 18 credit units', '21 days, 10 courses, 36 credit units'], end: 'EXL 416',
  was: {
    'EXL 411': '1. The Dual Burden of the Pastorate\n2. Setting Apart Leaders',
    'EXL 412': '1. The Church as Spiritual Body and Legal Entity\n2. Registration, Trustees and the Constitution',
    'EXL 413': '1. Biblical Stewardship\n2. Institutional Separation',
    'EXL 414': '1. Vision Stewardship\n2. Self-Sustaining Operations and Legacy Architecture',
    'EXL 415': '1. The Pastor\u2019s Primary Vineyard\n2. Designing a Premarital Counseling Curriculum',
    'EXL 416': '1. Designing the Governance Audit\n2. Conducting the Audit'
  },
  swap: [['EXL 411-416', 'EXL 411-420'], ['Completion of all 6 courses (18 credit units)', 'Completion of all 10 courses (36 credit units)']],
  last: 'Audit and improve the governance of a real Church',
  more: ['Protect the flock with a safeguarding system, and set real accountability around the senior Pastor', 'Guard the doctrine and the pulpit, and plan the teaching of the whole counsel of God', 'Relate rightly with other Churches, with government and with your city', 'Govern a network of Churches with order and care']
};

export const EXL_COURSES = [
  {
    code: 'EXL 411', title: 'EXL 411 Pastoral Calling, Ordination and Ministerial Health', wasSessions: EXL_GROW.was['EXL 411'],
    handouts: hs(411, 1, 7),
    quiz: readExam('chl/411-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Personal Ministry Health and Priorities Plan', 'Send five parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: my week and my altar, with the week sheet; who may ask me; my strength and my rest; my house and the years to come; and how we set leaders apart, on two or three pages. The chairman of your board or council, or the one over you, reads it, asks you questions and signs the sheet. Write no health details, no amounts of money and no names.'),
    reflect_prompt: voice('EXL 411', 'How did God call you, and who saw it?', 'Then speak for half a minute to yourself as you will be at seventy-five. What would you like to be able to say to this person, and what are you going to do for it this week?')
  }
];
