// The Executive Diploma in Pastoral Governance (Programme 10), course by course, as the handouts arrive from the Academy's
// Google Docs. The plan: ten courses, EXL 411 to 420, 61 handouts, 4 capstone guides and 36 credit units in a 21-day intake.
// Handouts are lib/chl/<code>-<n>.md and quiz banks lib/chl/<code>-quiz.txt, as for the other programmes. A course whose handouts
// have not come yet shows its outline. EXL 416, the capstone, stands last and is marked as a project.
import { readExam } from './free-course.js';
import { CHL_RULES, hs, hl, voice, plan } from './chl-course.js';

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
  },
  {
    code: 'EXL 412', title: 'EXL 412 Church Legal Structure and Corporate Governance', wasSessions: [EXL_GROW.was['EXL 412'], '1. The Church as Spiritual Body and Legal Entity\n2. Biblical Governance and Spiritual Authority\n3. Registration and the Legal Form of the Church'],
    handouts: hs(412, 8, 15),
    quiz: readExam('chl/412-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Governance Gap Report', 'Send six parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: who we are in the books; our constitution under the lamp; our board and its checks, with two samples; what is coming towards us; the gaps, and who builds where; and our board charter, on one page. The chairman of your board or council, or the one over you, reads it and signs the sheet. The course teaches in general and is not legal advice: a lawyer of your own country has the last word.'),
    reflect_prompt: voice('EXL 412', 'Tell about one paper of your Church that you held in your hand during these weeks. Where was it lying, who had kept it, and what went through you?', 'Then speak for half a minute to the one who will open your box in twenty years\u2019 time. What should they know about the people who put these things in?')
  },
  {
    code: 'EXL 413', title: 'EXL 413 Financial Governance and Treasury Stewardship', wasSessions: [EXL_GROW.was['EXL 413'], '1. Biblical Stewardship: Tithes, Offerings and Firstfruits\n2. Institutional Separation: The Pastor\'s Money and the Church\'s Money\n3. Honouring and Paying the Pastor Rightly'],
    handouts: hl(413, 16, 17, 18, '18A', 19, 20, 21, 22),
    quiz: readExam('chl/413-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Church Financial Controls Manual, with a Yearly Budget and a Page for the Board', 'Send seven parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: how we ask and receive; the road of a gift, counting and banking; who may say yes, and who may sign; who is looking, and what belongs to somebody else; our yearly budget; the page for the board; and how our Pastor\u2019s pay is set, on one page. The chairman of your board or council, or the one over you, reads it and signs the sheet. Write no sums of money in the copy for the Academy: put dots where a figure belongs. Ask a lawyer and an accountant of your own country about law and tax.'),
    reflect_prompt: voice('EXL 413', 'Tell about the count at which you stood by, or about one gift whose road you followed from the beginning to the end. What did you see, and what did you feel when you saw where it arrived?', 'Then speak for half a minute to the person who gave it, without knowing who it was. What would you like to tell them?')
  },
  {
    code: 'EXL 414', title: 'EXL 414 Institutional Longevity, Succession and Vision Management', wasSessions: [EXL_GROW.was['EXL 414'], '1. Vision Stewardship: Receiving, Writing and Renewing the Vision\n2. Casting the Vision and Keeping It Alive in the Whole Church'],
    handouts: hl(414, 23, 24, 25, 26, 27, 28, 29, '29A'),
    quiz: readExam('chl/414-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Vision Document and a Pastoral Succession Framework', 'Send seven parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). The vision document: the sentence, and the page behind it; how it is kept alive; and what is in your Legacy File. The succession framework: what happens if the captain goes overboard; the road of a planned handover; our own; and the charge, and the place afterwards. The chairman of your board or council, or the one over you, reads it and signs the sheet. Leave out telephone numbers, keys, passwords, property details and the places where papers lie.'),
    reflect_prompt: voice('EXL 414', 'Tell a child the story of how the vision of your Church came about, so that a six-year-old could follow it. Begin with the place and the weather.', 'Then speak for half a minute to the one who will one day stand where you are standing, or where your Pastor stands. What would you like this person to know on the first evening?')
  },
  {
    code: 'EXL 415', title: 'EXL 415 Family Life Structures and Premarital Counseling Pathways', wasSessions: [EXL_GROW.was['EXL 415'], '1. The Pastor\'s Primary Vineyard\n2. The Pastor\'s Spouse and Children'],
    handouts: hl(415, 30, 31, 32, 33, 34, 35, 36),
    quiz: readExam('chl/415-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Premarital Counseling Pathway and a Counseling Policy', 'Send seven parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). Our road before the wedding: how it has been until now; the road, evening by evening; who walks beside the couple, and the three answers; and our wedding policy. Our counselling policy: danger comes first; the place, the people, the paper; and our doors. The chairman of your board or council, or the one over you, reads it and signs the sheet. The page for your own home is for you, and you do not hand it in. Leave out telephone numbers, the address of any shelter, and the places where records or keys lie.'),
    reflect_prompt: voice('EXL 415', 'Imagine that a couple are sitting in front of you, both very young and very happy. They want to get married, and they have never heard of a road. Tell them in two minutes what is waiting for them, so that afterwards they look forward to it.', 'Then speak for half a minute to somebody else, who has just sat down alone on the chair: say your half minute, as you will say it from now on.')
  },
  {
    code: 'EXL 417', title: 'EXL 417 Safeguarding, Accountability and the Protection of the Flock', wasSessions: ['1. The Shepherd\'s Duty to Protect\n2. A Safeguarding Policy and System for the Whole Church'],
    handouts: hl(417, 37, 38, 39, 40, 41, 42),
    quiz: readExam('chl/417-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Safeguarding and Accountability Pack', 'Send five parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension): my round; our safeguarding policy; the first day; how the senior Pastor gives account; and what the two cases changed. Write about no real case, not an old one and not a changed one. Leave out telephone numbers, amounts, and the places where keys or records are kept.'),
    reflect_prompt: voice('EXL 417', 'Imagine that the children of your Church are sitting in front of you on the floor, and behind them their parents. Tell them in simple words what you have promised them, and whom they can go to if something is not right, at any time.', 'Then one of them puts a hand up and asks, "And what if it is you?" Answer her.')
  },
  {
    code: 'EXL 418', title: 'EXL 418 Doctrine, the Pulpit and Guarding the Faith', wasSessions: ['1. The Pastor as Guardian of Doctrine\n2. The Statement of Faith and Doctrinal Standards'],
    handouts: hl(418, 43, 44, 45, 46, 47),
    quiz: readExam('chl/418-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Doctrine and Pulpit File', 'Send four parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension): what we believe; our policy on preaching and guest ministers, with its letter; next year\'s teaching; and what the course changed. Name no Church, preacher, movement or author as an example of error; write down the sentence. Use no case from your own house, not an old one and not a changed one.'),
    reflect_prompt: voice('EXL 418', 'You are sitting in a bus. Beside you sits somebody who drives a lorry, or sells onions, or cleans offices, who has seen your Bible and asks, "So what do you people actually believe?" This person is getting off at the next stop but one. Tell them.', 'Then comes one more question, with a hand already on the rail: "And do you believe it?" Answer it. You may speak in the language in which you pray, and then write three lines in English saying what you said.')
  },
  {
    code: 'EXL 419', title: 'EXL 419 Ecclesiastical Relationships, Covering and Public Witness', wasSessions: ['1. Covering, Fathers and Ecclesiastical Oversight\n2. Fellowships, Denominations and Councils'],
    handouts: hl(419, 48, 49, 50, 51, 52, 53),
    quiz: readExam('chl/419-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Relationships and Witness Map', 'Send four parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension): whom we belong to; how we treat other Churches, with its letter; our witness in this town; and what the course changed. Name no Pastor, Church, denomination, party, politician or town; write offices. Use no real quarrel and no real parting, not an old one and not a changed one.'),
    reflect_prompt: voice('EXL 419', 'It is evening. You are ringing up a Pastor whose Church is not far from yours, and to whom you have not spoken for a long time. Invent the matter, and do not use a real name. Say who you are, why you are ringing, and what you are sorry for, if there is something.', 'Then the Pastor asks you, "And why just now?" Answer. And before you hang up, pray for this Pastor and for the Church there, in three sentences. You may speak in the language in which you would really ring, and then write three lines in English saying what you said.')
  },
  {
    code: 'EXL 420', title: 'EXL 420 Governing a Network: The General Overseer\'s Office', wasSessions: ['1. The General Overseer\'s Office\n2. The Network Charter and Its Manuals'],
    handouts: hl(420, 54, 55, 56, 57, 58, 59),
    quiz: readExam('chl/420-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Network Governance Outline', 'Send six parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension): the houses, and the one who carries them; the charter; coming and going; the floor; the council, and the year on one page; and what the course changed. Name no Pastor, Church, denomination or town; write offices, and House one, House two. Use no real case, and give no sums, percentages or account numbers.'),
    reflect_prompt: voice('EXL 420', 'It is evening, and you are ringing up a Pastor who leads the smallest and most distant house that you can imagine. Nobody from the centre has rung there for half a year. Invent the house and the Pastor. Say who you are, ask for no figures and announce nothing. Ask, "What has God done at your place?" Be quiet for a moment, and then repeat in your own words what you were told.', 'Then the Pastor asks you, "And is somebody coming?" Answer with something that is true, and with a day. Before you hang up, pray in three sentences for this Pastor, for the one who shares the house, and for whoever will hold the rope after them. You may speak in the language in which you would really ring, and then write three lines in English saying what you said.')
  }
];
