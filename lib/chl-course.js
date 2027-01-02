// The Certificate in Christian Leadership Foundations (Programme 4), course by course, as the handouts arrive from the Academy's
// Google Docs. The plan: six courses, CHL 211 to 216, 42 handouts and 18 credit units in a 21-day intake. Handouts are
// lib/chl/<code>-<n>.md and quiz banks lib/chl/<code>-quiz.txt. All six are in since 2 January 2027.
import { readHandout, readExam } from './free-course.js';
import { stripForum } from './cmo-course.js';

export const CHL_TITLE = 'Certificate in Christian Leadership Foundations';
// two handouts a day to Day 12 and three from Day 13, so up to three may be opened in a day; the rest as in the other programmes
export const CHL_RULES = {per_day: 3, days: [0, 1, 2, 3, 4, 5, 6], min_words: 80, reflect: true, exam_pass: true, exam_gap_hours: 2};
// the session lists the three first courses had before, so that a page nobody has edited takes its new outline
export const CHL_WAS = {
  'CHL 211': '1. Biblical Definitions of Leadership\n2. Self-Leadership and Personal Discipline',
  'CHL 212': '1. The Divine Order of Pastoral Oversight\n2. Mirroring the Heart of the House',
  'CHL 213': '1. Emotional Intelligence for Leaders\n2. Spiritual Disciplines of the Leader'
};

// the plan it grew to on 2 January 2027
export const CHL_GROW = {
  flag: 'chl_courses_6', was: CHL_WAS, duration: ['21 days, 3 courses, 9 credit units', '21 days, 6 courses, 18 credit units'],
  swap: [['CHL 211-213', 'CHL 211-216'], ['Completion of all 3 courses (9 credit units)', 'Completion of all 6 courses (18 credit units)']],
  last: 'Communicate clearly and resolve small conflicts early',
  more: ['Stand in your calling with wisdom, and order your home, your rest and your money', 'Lead a small group, and share a short word', 'Shepherd the few given to you: hold sound doctrine, win souls, visit, pray and disciple']
};

const rh = f => { const h = readHandout(f); return {...h, body: stripForum(h.body)}; };
export const hs = (code, a, b) => Array.from({length: b - a + 1}, (_, i) => rh(`chl/${code}-${a + i}.md`));
export const hl = (code, ...names) => names.map(n => rh(`chl/${code}-${n}.md`)); // for a course with a handout such as 18A
export const voice = (code, ...qs) => `Your ${code} voice note. Speak as you would to a friend, name nobody and tell no private matter. ${qs.join(' ')}`;
export const plan = (title, brief) => [{title, marks: 40, out_of: 100, files: true, brief: brief + ' Name no member, worker or child, and keep private matters out of it. The full guide, with the forms, samples and how it is marked, is on the course page.'}];

export const CHL_COURSES = [
  {
    code: 'CHL 211', title: 'CHL 211 Biblical Leadership and Self-Leadership', wasSessions: CHL_WAS['CHL 211'],
    handouts: hs(211, 1, 7),
    quiz: readExam('chl/211-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('My Personal Leadership Development Plan', 'Send five parts by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 19. They are: three to five 90-day goals; your weekly plan, with the record of the fourteen days in which you kept it; the written agreement with your accountability partner, signed by both of you; the form signed by your Pastor, or the leader your Pastor names; and your reflection of about 200 to 300 words. Begin the fourteen-day record by Day 3 or Day 4, because nobody can write it at the end.'),
    reflect_prompt: voice('CHL 211', 'What is one thing about yourself which you have begun to lead?', 'What is one thing which people will be able to see in you ninety days from now?')
  },
  {
    // before its handouts came, CHL 212 had four written lecture sessions on its page; the school keeps them in its settings
    code: 'CHL 212', title: 'CHL 212 Followership, Loyalty and Pastoral Alignment',
    wasSessions: ['## Session 1: The Divine Order of Pastoral Oversight', '1. The Divine Order of Oversight\n2. Following Before Leading'],
    handouts: hs(212, 8, 14),
    quiz: readExam('chl/212-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('My Alignment Charter', 'Send four parts by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 19. They are: your Alignment Charter on one page (what you will say, do, carry and never do); your case study of Absalom in seven steps, from 2 Samuel 13 to 18; the form signed by your Pastor, or the leader your Pastor names; and your reflection of about 200 to 300 words. Write the first draft by Day 9 and live by it for a week before it is signed. Bring no complaint against a leader, and compare nobody in your Church with Absalom.'),
    reflect_prompt: voice('CHL 212', 'What is one thing you have understood about following?', 'What is one thing your people will now hear or see you do differently toward your Pastor?')
  },
  {
    code: 'CHL 213', title: 'CHL 213 Emotional Intelligence, Spiritual Discipline and Communication',
    wasSessions: '1. Emotional Maturity in Leadership\n2. Reading the Room and Caring for People',
    handouts: hs(213, 15, 21),
    quiz: readExam('chl/213-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('Three Difficult Conversations', 'Send three parts by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 20. They are: three conversation records (one instruction, one correction and one small friction settled); your reflection of about 300 to 400 words; and the peer evaluation, written and signed by a fellow leader in your Church, your Pastor or a leader your Pastor names. Choose the three on Day 11 and hold the first by Day 13. Abuse, danger, crime, missing money or anything like it is never an assignment: take it at once to the Pastor or the safeguarding lead.'),
    reflect_prompt: voice('CHL 213', 'What is one thing you have learned about your own heart or your own mouth?', 'What is one thing your people will now hear or see?')
  },
  {
    code: 'CHL 214', title: "CHL 214 The Leader's Calling, Wisdom and Endurance",
    wasSessions: '1. Called and Enabled to Lead\n2. Wisdom and Decisions',
    handouts: hs(214, 22, 28),
    quiz: readExam('chl/214-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan("A Leader's Calling and Life Plan", 'Send four pieces and the signed form by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 20. They are: your testimony of calling, with two or three witnesses; your decision steps, tried on one real decision; your home and rest rhythm for a normal week; your Finishing Well Covenant of five commitments; and the form signed by your Pastor, or a leader your Pastor names. Ask for your half hour with your Pastor before you do anything else.'),
    reflect_prompt: voice('CHL 214', 'How do you know that God has given you this work?', 'Which of your five commitments will be the hardest to keep, and what will help you?')
  },
  {
    code: 'CHL 215', title: 'CHL 215 Personal Stewardship, Testimony and Leading Your Group',
    wasSessions: "1. Money and Personal Stewardship\n2. The Leader's Digital Testimony",
    handouts: hs(215, 29, 34),
    quiz: readExam('chl/215-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Stewardship and Group Leadership Record', 'Send three pieces by Day 21 of your intake (Day 26 with the 5-day extension). They are: your plan for money and the phone; your Boundary Statement of about 200 words, with one sentence from somebody who knows you; and the record of one meeting or devotion you led by Day 19, with a short word in it and written feedback. Settle the day of your meeting first, with leave from the one over you. Write no amounts anywhere: not what you earn, save, owe or give.'),
    reflect_prompt: voice('CHL 215', 'Give no amounts.', "What is one change you've made during this course, in money, in the use of your phone, or in your promises?", 'What did you learn when you led the meeting?')
  },
  {
    code: 'CHL 216', title: 'CHL 216 The Shepherding Heart: Doctrine, Soul Winning and Care',
    wasSessions: '1. Grounded in Sound Doctrine\n2. Guarding Your Group From Error',
    handouts: hs(216, 35, 42),
    quiz: readExam('chl/216-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Shepherding Record', 'Send five pieces and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: what your Church believes, on one page in your own words; one person you shared the gospel with during this intake; one visit or call to a member who is sick, absent or grieving; your weekly prayer list; your four-week plan for walking with a new convert or a newer member; and the sheet signed by your Pastor, or the leader your Pastor names. We do not count converts: what the person answered has no marks beside it. Use initials only in the prayer list and the plan.'),
    reflect_prompt: voice('CHL 216', "Whom do you carry differently since this course? Say 'somebody', and say what has changed in you.", 'What has God changed in you through the whole programme, from the first handout until today?')
  }
];
