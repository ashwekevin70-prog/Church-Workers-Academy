// The Advanced Diploma in Organizational Leadership (Programme 6), course by course, as the handouts arrive from the Academy's
// Google Docs. The plan: ten courses, CHL 231 to 240, 53 handouts, 4 capstone guides and 33 credit units in a 21-day intake.
// Handouts are lib/chl/<code>-<n>.md and quiz banks lib/chl/<code>-quiz.txt. A course whose handouts have not come yet shows
// its outline. CHL 235, the capstone, stands last; its guides open on Days 1, 7, 13 and 18, and it is marked as a project.
import { readExam } from './free-course.js';
import { CHL_RULES, hs, voice, plan } from './chl-course.js';

export const ADO_TITLE = 'Advanced Diploma in Organizational Leadership';
export const ADO_RULES = {...CHL_RULES, per_day: 4}; // three pieces a day, and four on Days 14 to 16
export const ADO_GROW = {
  flag: 'ado_courses_10', duration: ['21 days, 5 courses, 15 credit units', '21 days, 10 courses, 33 credit units'], end: 'CHL 235',
  was: {
    'CHL 231': '1. Structural X-Ray\n2. Designing Organizational Charts',
    'CHL 232': '1. What Culture Is and How It Is Built\n2. Aligning Departments to One Vision',
    'CHL 233': '1. Self-Sustaining Operations\n2. Documenting Institutional Knowledge',
    'CHL 234': '1. Principles of Healthy Growth\n2. Leader Capacity and Burnout',
    'CHL 235': '1. Selecting the Capstone Problem\n2. Design and Implementation'
  },
  swap: [['CHL 231-235', 'CHL 231-240'], ['Completion of all 5 courses (15 credit units)', 'Completion of all 10 courses (33 credit units)']],
  last: 'Scale ministries while protecting leaders from burnout',
  more: ["Lead a senior team beside your Pastor, and oversee branches and regions", "Lead calmly through a crisis, and keep policies, data and partnerships in order", "Lead the Church well in a digital age, and keep your own walk with God first"]
};

export const ADO_COURSES = [
  {
    code: 'CHL 231', title: 'CHL 231 Structural Diagnosis and Organizational Design', wasSessions: [ADO_GROW.was['CHL 231'], '1. Seeing the Whole House: Body and Organisation\n2. The Structural X-Ray\n3. Designing the Organogram for a Multi-Tiered Church\n4. Matching Structure to the Size of the House\n5. Decision Rights, Councils and Delegated Authority\n6. From Volunteer Model to Documented System\n7. Restructuring Without Wounding People'],
    handouts: hs(231, 1, 7),
    quiz: readExam('chl/231-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Diagnostic Report and a Proposed Organogram', 'Send four pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 12. They are: the X-ray, on two or three pages; the proposed organogram, with the drawing on one sheet and two pages; who decides what, on one page; and how it would be brought in, on two pages. Your Pastor, or a leader your Pastor names, gives you leave before you ask the first question, reads the report first and signs the sheet. Write "Proposed" on every page, and write offices and no names.'),
    reflect_prompt: voice('CHL 231', 'Tell, without a name, about the person in this house whom the old arrangement let fall. What would be different for this person if your proposal were brought in?', 'What have you thanked God for in this house which you had never noticed before?')
  },
  {
    code: 'CHL 232', title: 'CHL 232 Multi-Department Culture and Alignment', wasSessions: [ADO_GROW.was['CHL 232'], '1. What Culture Is and How It Is Built\n2. Reading the Culture You Actually Have\n3. Aligning Departments to One Vision\n4. Dealing With Silos and Rivalry\n5. Role Clarity, Shared Scorecards and Knowledge Systems\n6. One House, Many Peoples'],
    handouts: hs(232, 8, 13),
    quiz: readExam('chl/232-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('The Biblical Culture Framework and an Alignment Plan for Three Departments', 'Send three pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 15. They are: the Biblical Culture Framework for one value of your Church, with what you have seen; the alignment plan for three departments, in four parts on three or four pages; and the first step, really taken, on half a page. Your Pastor, or a leader your Pastor names, knows of it before you begin and signs the sheet. Write offices and no names, and name no tribe, language or family as an example of a fault.'),
    reflect_prompt: voice('CHL 232', 'Tell, without a name, of a moment in these weeks in which you were "the nearest one". Did you go, or did you walk past?', "What in the culture of your house would you like a child to find there in twenty years' time, without anybody having to explain it?")
  },
  {
    code: 'CHL 233', title: 'CHL 233 Succession Planning and Sustainable Leadership', wasSessions: [ADO_GROW.was['CHL 233'], '1. A Church That Runs Well in Your Absence\n2. Documenting Institutional Knowledge\n3. Identifying Successors for Key Roles\n4. Developing Successors Without Creating Factions\n5. Handing Over, Taking Over and Emergency Cover\n6. Building a Multi-Generational Culture'],
    handouts: hs(233, 14, 19),
    quiz: readExam('chl/233-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Succession and Continuity Plan', 'Send six pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 15. They are: what must go on, and four to eight key roles; two possible successors for each role; the development steps; the emergency cover plan; the contents of the handover file; and one test that you have really tried. The plan is about the key roles under the Pastor, and not about who will follow the senior Pastor. Your Pastor, or a leader your Pastor names, knows of it before you begin and signs the sheet. Use initials only, promise nobody anything, and keep the key to the initials between you and your Pastor.'),
    reflect_prompt: voice('CHL 233', 'Tell, without a name, of somebody from whom you received something: a work, a faith, a way of praying. How did it pass over to you?', 'Imagine the person who will one day sit where you are sitting. What would you like to say to them?')
  },
  {
    code: 'CHL 234', title: 'CHL 234 Scaling Ministries and Preventing Leader Burnout', wasSessions: [ADO_GROW.was['CHL 234'], '1. Principles of Healthy Growth\n2. Leader Capacity: How Much One Leader Can Carry'],
    handouts: hs(234, 20, 25),
    quiz: readExam('chl/234-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Scaling and Burnout-Prevention Plan', 'Send six pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 18. They are: where you stand and the next stage; the structure and the staffing it needs; the workload review of four to twelve roles; the rhythms of rest; strength for long service and early help; and the whole plan on one sheet. Your Pastor, or a leader your Pastor names, knows of it before you begin and signs the sheet. Write about the work and never about the people, and keep every filled Load Page and Early Help Page at home, your own included.'),
    reflect_prompt: voice('CHL 234', 'Tell, without a name, of somebody who served God gladly when there were few hands. What did they do, and what has grown out of it?', 'Imagine that somebody is listening who has sat in your Church for a year and has never been asked. What would you like to say to them?', 'If this comes too near to you just now, answer this one instead: what has God done through a small thing that you did for Him?')
  },
  {
    code: 'CHL 236', title: "CHL 236 Leading the Senior Team and the Senior Leader's Life", wasSessions: '1. Leading a Team of Senior Leaders\n2. The Leadership Council and Its Meetings',
    handouts: hs(236, 26, 31),
    quiz: readExam('chl/236-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Senior Team Record', 'Send three pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: the terms of reference for one council or senior team, with a few lines on how they came about; the agenda and minutes of one real meeting that you led or served as secretary, held by Day 19; and your own rule of life on one page. The team needs at least three people besides you. Your Pastor, or a leader your Pastor names, knows of it before you begin and signs the sheet. Tell the team that you are learning, and take out everything that concerns a person: no names, no illness, no correction and no sums that anybody gave or owes.')
  },
  {
    code: 'CHL 237', title: 'CHL 237 Multi-Branch and Regional Oversight', wasSessions: '1. One Church in Many Places\n2. Readiness and Planning for a New Branch',
    handouts: hs(237, 32, 37),
    quiz: readExam('chl/237-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Branch Oversight Plan', 'Send four pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: how the branch or zone is, or how ready you are for a planned one; what is the same in every house; a year of reports and visits; and a care plan for the one who leads there, written together with them. Visit the place for at least half a day by Day 19; if it is too far away, hold two conversations by telephone or on a screen. Your Pastor, or a leader your Pastor names, knows of it before you begin and signs the sheet. Use no names, no amounts, no account numbers and no addresses.')
  },
  {
    code: 'CHL 238', title: 'CHL 238 Crisis Leadership and Protecting the Organisation', wasSessions: '1. Why Churches Face Crises and How Structure Protects Them\n2. Building Buffers Before the Storm',
    handouts: hs(238, 38, 43),
    quiz: readExam('chl/238-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Crisis Readiness Plan', 'Send five pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: the risk register; the crisis team; the first twenty-four hours on one page; what you say, with one holding statement; and the review afterwards, with its form tried out once. Try the plan by Day 19 on an evening that never happened, with at least three people. Your Pastor, or a leader your Pastor names, knows of it before you begin and signs the sheet. The copy you send has no names, telephone numbers or addresses, and nothing that would help a person who wishes to do harm. Never write about something that really happened to a real person.')
  }
];
