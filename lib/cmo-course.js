// The Certificate in Ministry Operations, course by course, as the handouts arrive from the Academy's Google Docs.
// Each course: its handouts (lib/cmo/<code>-<n>.md, read the same way as the free course handouts), its quiz bank
// (lib/cmo/<code>-quiz.txt), its written assignment and the prompt for the end-of-course voice note.
import { readFileSync } from 'node:fs';
import { readHandout, readExam } from './free-course.js';

export const CMO_TITLE = 'Certificate in Ministry Operations';
// The handouts and course guides were written for a course forum. The school has no forum, so every mention of it comes out:
// the forum question box, the forum line in each course checklist, and the forum in the study and grading notes.
export const stripForum = t => String(t || '')
  .replace(/^> \*\*Forum question\.\*\*[^\n]*\n(?:\n)?/gm, '')
  .replace(/^## Forum Question\n\n[^\n]*\n(?:\n)?/gm, '')
  .replace(/^\| Forum question answered[^\n]*\n/gm, '')
  .replace(' Complete the worksheet honestly, take part in the forum, and write', ' Complete the worksheet honestly and write')
  .replace(/counts within the 20 percent for forum participation, handout completion and learning checks/g, 'counts within the 20 percent for handout completion and learning checks')
  .replace(/weighted as follows: forum participation, handout completion and learning checks/g, 'weighted as follows: handout completion and learning checks');
// The programme runs in a 21-day intake, so the due dates written as "7 or 14 days after this handout" become "by the last day of
// your intake" (lib/cmo/due-21.json; the course pages in lib/courses already carry the change)
export const DUE_21 = JSON.parse(readFileSync(new URL('./cmo/due-21.json', import.meta.url), 'utf8'));
export const due21 = t => DUE_21.handouts.reduce((s, [a, b]) => s.split(a).join(b), String(t || ''));
const rh = f => { const h = readHandout(f); return {...h, body: due21(stripForum(h.body))}; };
// How the programme is studied: the 54 handouts open three a day, every day of the week, so that all of them are open by day 18
// of the 21-day intake (the daily limit follows the number of handouts; see cmoAddCourses). Each has a daily response of at
// least 80 words; there is a voice note at the end of each course, and 85% is needed in each course quiz.
export const CMO_RULES = {per_day: 3, days: [0, 1, 2, 3, 4, 5, 6], min_words: 80, reflect: true, exam_pass: true};

export const CMO_COURSES = [
  {
    code: 'CWS 111', title: 'CWS 111 Understanding Service in God\u2019s House',
    // the title and session list the course had before its handouts came, to tell an untouched course from one an admin edited
    was: 'CWS 111 Foundations of Faithful Ministry Service',
    wasSessions: '## Sessions\n1. The Biblical Paradigm of Church Workers as Structural Pillars\n2. From Volunteer to Faithful Kingdom Servant\n3. Case Studies of Biblical Assistants\n4. The Heart of a Servant',
    handouts: ['cmo/111-1.md', 'cmo/111-2.md', 'cmo/111-3.md', 'cmo/111-4.md'].map(rh),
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
    handouts: ['cmo/112-5.md', 'cmo/112-6.md', 'cmo/112-7.md', 'cmo/112-8.md'].map(rh),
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
    handouts: ['cmo/113-9.md', 'cmo/113-10.md', 'cmo/113-11.md', 'cmo/113-12.md'].map(rh),
    quiz: readExam('cmo/113-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Local Church Profile', marks: 40,
      brief: 'A one-page profile of your own Local Church: its identity, its vision sentence, its structure, the traditions of the house, the culture you carry and where you fit, written in your own words. Send it with a short note (50 to 100 words) on how you checked it with your head of department. Due 7 days after Handout 12 is released. The full guide, with the six parts, a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 113 Understanding Your Local Church, and what are you changing in the way you serve?'
  },
  {
    // a new course: it has no earlier title or outline on the site
    code: 'CWS 114', title: 'CWS 114 Understanding Spiritual Gifts for Service',
    // briefly due 7 or 14 days after the last handout; a course still carrying that brief gets the 21-day one
    staleBrief: 'Due 7 days after Handout 16 is released.',
    was: '', wasSessions: '',
    handouts: ['cmo/114-13.md', 'cmo/114-14.md', 'cmo/114-14A.md', 'cmo/114-15.md', 'cmo/114-16.md'].map(rh),
    quiz: readExam('cmo/114-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Gifts and Placement Worksheet', marks: 40,
      brief: 'The Gifts and Placement Worksheet: what you have received, the gifts you and others see in you, where you serve now and where you may fit, your 90-day growth plan and your commitment, completed in your own words and discussed with your head of department. Send it with a short note (50 to 100 words) on your conversation with your head of department. Due by the last day of your intake. The full guide, with the six parts, a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 114 Understanding Spiritual Gifts for Service, and what are you changing in the way you use your gifts?'
  },
  {
    // takes in the old CWS 113 Church Order and Attendance Discipline
    code: 'CWS 115', title: 'CWS 115 Church Attendance, Order and Punctuality',
    was: '', wasSessions: '',
    handouts: ['cmo/115-17.md', 'cmo/115-18.md', 'cmo/115-19.md', 'cmo/115-20.md'].map(rh),
    quiz: readExam('cmo/115-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Attendance and Punctuality Log', marks: 40,
      brief: 'Start your attendance and punctuality log the day Handout 17 opens. By the last day of your intake, send your Personal Punctuality Plan (Handout 20), your log so far, a short reflection (about 250 words) on what it shows, and a line from your head of department agreeing to review your full log with you. After the course, keep the log for four full weeks and go through it with your head of department; that part is not marked. The full guide is on the course page.'}],
    // the first copy gave a 31-day assignment, longer than the 21-day intake; a course still carrying it is brought up to date
    stale: '| Due | 31 days after Handout 20', staleBrief: 'Due 31 days after Handout 20 is released.',
    reflect_prompt: 'What did God deal with in you during CWS 115 about order, attendance and punctuality, and what are you changing in how you serve?'
  },
  {
    code: 'CWS 116', title: 'CWS 116 Working and Walking with Your Pastor and Leaders',
    // briefly due 7 or 14 days after the last handout; a course still carrying that brief gets the 21-day one
    staleBrief: 'Due 14 days after Handout 24A is released.',
    was: '', wasSessions: '',
    handouts: ['cmo/116-21.md', 'cmo/116-22.md', 'cmo/116-23.md', 'cmo/116-24.md', 'cmo/116-24A.md'].map(rh),
    quiz: readExam('cmo/116-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Honour and Support Plan and Two Duty Reports', marks: 40,
      brief: 'Write your Honour and Support Plan (one page, about 400 to 550 words, under six headings) and a duty report on each of your next two duties after Handout 24 opens, using the ten parts from Handout 24. Discuss them with your head of department and send the plan, the reports and their comments by the last day of your intake. If you have only one duty before then, send that report and write the second after the course for your head of department. The full guide, with samples and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 116, and what are you changing in how you relate to your Pastor and leaders?'
  },
  {
    code: 'CWS 117', title: 'CWS 117 Unity and Teamwork Among Church Workers',
    was: '', wasSessions: '',
    handouts: ['cmo/117-25.md', 'cmo/117-26.md', 'cmo/117-27.md', 'cmo/117-28.md'].map(rh),
    quiz: readExam('cmo/117-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Unity Mending Plan and Team Player Self-Check', marks: 40,
      brief: 'Send four items, due 7 days after Handout 28 is released: your Unity Threat Report (about 150 to 200 words, without names), your Mending Plan (about 250 to 350 words, under five headings), your Team Player Self-Check from Handout 28 scored by you and one teammate, and a short comment from your head of department. You are not expected to have finished mending the problem in 7 days. The full guide, with a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 117, and what are you changing in how you work with others on your team?'
  },
  {
    code: 'CWS 118', title: "CWS 118 The Worker's Altar",
    // briefly due 7 or 14 days after the last handout; a course still carrying that brief gets the 21-day one
    staleBrief: 'Due 14 days after Handout 32 is released.',
    was: '', wasSessions: '',
    handouts: ['cmo/118-29.md', 'cmo/118-29A.md', 'cmo/118-30.md', 'cmo/118-31.md', 'cmo/118-32.md'].map(rh),
    quiz: readExam('cmo/118-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: "My Worker's Altar Plan and Two-Week Record", marks: 40,
      brief: "Start a short daily record the day Handout 29 opens. By the last day of your intake, send four items: your Worker's Altar Plan (about 300 to 450 words, under eight headings), your record so far (at least 7 days), your reflection (about 300 to 400 words, under five headings) and a short comment from your accountability partner after your first check-in. Then keep the record to the full 14 days after the course; that part is not marked. The full guide, with a sample and how it is marked, is on the course page."}],
    reflect_prompt: 'What did God deal with in you during CWS 118, and what are you changing in your private life with Him and in how you serve?'
  },
  {
    code: 'CWS 119', title: 'CWS 119 The Character and Attitude of a Church Worker',
    was: '', wasSessions: '',
    handouts: ['cmo/119-33.md', 'cmo/119-34.md', 'cmo/119-35.md', 'cmo/119-36.md', 'cmo/119-37.md', 'cmo/119-38.md'].map(rh),
    quiz: readExam('cmo/119-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: [{title: 'My Character and Attitude Self-Assessment and 30-Day Growth Plan', marks: 40,
      brief: 'Send four items, due 7 days after Handout 38 is released: your Character Profile (your six scores, your total, and your strongest and weakest areas), your 30-Day Growth Plan for three areas on the form, your reflection (about 250 to 350 words, under five headings) and the head of department review. Submit only scores, areas and plans, never the details of private sin or other people\'s matters. After you submit, you live out the plan for 30 days; the Day 30 review is encouraged but not marked. The full guide, with a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 119, and what are you changing in your character and attitude as a church worker?'
  },
  {
    code: 'CWS 120', title: 'CWS 120 Handling Correction, Conflict and Offences',
    was: '', wasSessions: '',
    handouts: ['cmo/120-39.md', 'cmo/120-40.md', 'cmo/120-41.md', 'cmo/120-42.md'].map(rh),
    quiz: readExam('cmo/120-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Resolution Plan and Offence Check', marks: 40,
      brief: 'Send four items, due 7 days after Handout 42 is released: your Offence Check scores (first and final, out of 30, with your three lowest statements and what changed), your Resolution Plan for one real or past conflict (about 400 to 600 words, under seven headings), your reflection (about 200 to 300 words, under four headings) and a short comment from a leader who has read your plan. Do not upload the Forgiveness Release, and never use a matter of abuse, misconduct or crime. You do not need to have finished settling the conflict. The full guide, with a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 120, and what are you changing in how you receive correction, handle offence, settle conflict and forgive?'
  },
  {
    code: 'CWS 121', title: 'CWS 121 Serving People Well',
    was: '', wasSessions: '',
    handouts: ['cmo/121-43.md', 'cmo/121-44.md', 'cmo/121-45.md', 'cmo/121-46.md'].map(rh),
    quiz: readExam('cmo/121-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Service Day Record', marks: 40,
      brief: 'Send four items by the last day of your intake: three Service Day Records, one for each of three separate days you serve from the day Handout 43 opens (about 150 to 250 words each), your workbook scores from the Every Person, Courtesy and Patience Checks, your reflection (about 250 to 350 words, under four headings) and a short comment from your head of department. Keep names and confidential matters out, and do not upload your Difficult Person Plan. The full guide, with a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 121, and what are you changing in how you see, receive, speak to and serve the people God sends?'
  },
  {
    code: 'CWS 122', title: 'CWS 122 How to Serve in God\'s House',
    // briefly due 7 or 14 days after the last handout; a course still carrying that brief gets the 21-day one
    staleBrief: 'due 14 days after Handout 50 is released:',
    was: '', wasSessions: '',
    handouts: ['cmo/122-47.md', 'cmo/122-48.md', 'cmo/122-49.md', 'cmo/122-49A.md', 'cmo/122-50.md'].map(rh),
    quiz: readExam('cmo/122-quiz.txt'), quiz_draw: 20, quiz_minutes: 30,
    assignments: [{title: 'My Duty Portfolio', marks: 40,
      brief: 'Send four items by the last day of your intake: your Duty Checklist, all four sections completed on one service day after Handout 50 opens and signed off by your head of department; two duty reports from two different service days from the day Handout 47 opens; a short signed note from your head of department; and your workbook scores with a reflection of about 250 to 350 words on the course and the whole programme. Use roles, not names, and leave out confidential, money and security details. The full guide, with a sample and how it is marked, is on the course page.'}],
    reflect_prompt: 'What did God deal with in you during CWS 122, and what are you changing in how you prepare, take instructions, report, hand over and finish your work in God\'s house?'
  }
];
