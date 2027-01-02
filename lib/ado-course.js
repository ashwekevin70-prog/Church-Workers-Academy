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
    assignments: plan('A Senior Team Record', 'Send three pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: the terms of reference for one council or senior team, with a few lines on how they came about; the agenda and minutes of one real meeting that you led or served as secretary, held by Day 19; and your own rule of life on one page. The team needs at least three people besides you. Your Pastor, or a leader your Pastor names, knows of it before you begin and signs the sheet. Tell the team that you are learning, and take out everything that concerns a person: no names, no illness, no correction and no sums that anybody gave or owes.'),
    reflect_prompt: voice('CHL 236', 'Tell, without a name, of a table at which somebody truly listened to you, or of one at which nobody did. What did it do to you, and what has it changed in the way you lead a meeting?', 'Say aloud one line of your rule of life, and tell us who at home knows about it.', 'If the first question comes too near to you just now, answer this one instead: at whose table would you like to sit once more, and why?')
  },
  {
    code: 'CHL 237', title: 'CHL 237 Multi-Branch and Regional Oversight', wasSessions: '1. One Church in Many Places\n2. Readiness and Planning for a New Branch',
    handouts: hs(237, 32, 37),
    quiz: readExam('chl/237-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Branch Oversight Plan', 'Send four pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: how the branch or zone is, or how ready you are for a planned one; what is the same in every house; a year of reports and visits; and a care plan for the one who leads there, written together with them. Visit the place for at least half a day by Day 19; if it is too far away, hold two conversations by telephone or on a screen. Your Pastor, or a leader your Pastor names, knows of it before you begin and signs the sheet. Use no names, no amounts, no account numbers and no addresses.'),
    reflect_prompt: voice('CHL 237', 'Tell, without a name or a place, of a day on which somebody came a long way in order to see you, or on which you waited and nobody came. What did it do to you?', 'Imagine the one who leads out there, on the way home on Sunday evening, tired, with the key in a pocket. Speak to that person for half a minute. What would you like them to hear from the mother house?', 'If the first question comes too near to you just now, answer this one instead: which road would you like to walk once more, and who was waiting at the end of it?')
  },
  {
    code: 'CHL 238', title: 'CHL 238 Crisis Leadership and Protecting the Organisation', wasSessions: '1. Why Churches Face Crises and How Structure Protects Them\n2. Building Buffers Before the Storm',
    handouts: hs(238, 38, 43),
    quiz: readExam('chl/238-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Crisis Readiness Plan', 'Send five pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: the risk register; the crisis team; the first twenty-four hours on one page; what you say, with one holding statement; and the review afterwards, with its form tried out once. Try the plan by Day 19 on an evening that never happened, with at least three people. Your Pastor, or a leader your Pastor names, knows of it before you begin and signs the sheet. The copy you send has no names, telephone numbers or addresses, and nothing that would help a person who wishes to do harm. Never write about something that really happened to a real person.'),
    reflect_prompt: voice('CHL 238', 'Tell, without a name, of somebody who stayed calm on a hard day, so that others could breathe again. What did that person do or say?', 'It is four in the morning, and your people are standing in the yard and looking at you. Say aloud the first three sentences that you would speak to them.', 'If the first question comes too near to you just now, answer this one instead: which verse would you like to know by heart before the next hard night, and why just that one?')
  },
  {
    code: 'CHL 239', title: 'CHL 239 Policies, Data and Partnerships', wasSessions: '1. Why a Church Needs Written Policies\n2. Core Policies Every Church Organisation Needs',
    handouts: hs(239, 44, 49),
    quiz: readExam('chl/239-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Policy and Dashboard Pack', 'Send two parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). Part One is one policy that your Church lacks or has to renew: the need, the policy on one page, and how it was tried out and made known. Part Two is a monthly dashboard on one page for those who lead with your Pastor, with a page on how it is counted, carried and read. Your Pastor, or a leader your Pastor names, chooses the policy with you before you begin and signs the sheet. Write DRAFT on every page. Use no names, no sums of money and nothing about a real case, and take every legal question to a lawyer or the authority responsible in your country.'),
    reflect_prompt: voice('CHL 239', 'Tell, without a name, of a time when one clear sentence, known to everybody, would have spared somebody in the house of God a hard day. What happened, and what would the sentence have been?', 'Imagine that Mama Talatu is holding your page, with her finger beneath the first word. What would you like to tell her about why you wrote it?', 'If the question comes too near to you just now, answer this one instead: whom do you hope to meet at the gate one day, to whom your page will have done good?')
  },
  {
    code: 'CHL 240', title: 'CHL 240 Leading the Church in a Digital Age', wasSessions: '1. The Church Beyond the Building\n2. Systems That Serve the Work',
    handouts: hs(240, 50, 53),
    quiz: readExam('chl/240-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Digital Ministry Plan', 'Send four parts, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: how those who listen from afar are welcomed and brought from the line to the table; the tools you work with; your standard for social media and data on one page; and the team under your Pastor, with a drawing. Your Pastor, or a leader your Pastor names, knows of it before you begin and signs the sheet. Write no password, code or account number anywhere, no names or data of members, and nothing about a real case. Nothing is switched on, sent or closed because of this assignment.'),
    reflect_prompt: voice('CHL 240', 'Tell, without a name, of a time when the voice of somebody reached you from far away, or when you were far away yourself and no voice reached you. What did it do to you?', 'Speak for half a minute to somebody who will listen to your Church next Sunday and whom you cannot see. What would you like to say to them?', 'If the first question comes too near to you just now, answer this one instead: whose voice would you know again with your eyes shut, and why?')
  },
  {
    // the capstone is a project: no quiz and no voice note, and its three parts carry all 100 marks (report 60, defence 30, sign-off 10)
    code: 'CHL 235', title: 'CHL 235 Organizational Leadership Capstone', wasSessions: [ADO_GROW.was['CHL 235']],
    handouts: hs(235, 1, 4),
    assignments: [
      {title: 'Capstone Report, with One Plan for One House', marks: 60, files: true, brief: 'Send your capstone report of 3,000 to 5,000 words by Day 20 of your intake (Day 25 with the 5-day extension). If you wish to be questioned on Day 20, send it by the evening of Day 19. Use the opening and the seven headings on the course page: the house and the problem; the goal and the yes; the design; what was done; the results; what we changed, and what I learned; one plan for one house. Put Form 6 behind it, and up to five pages of your own. Your Proposal, Design Page, Halfway Page, One Table and log are already on your capstone page. Your Pastor reads the report before the Academy does. Write offices and numbers, and name nobody. Form 5 and Marking Guide A are on the course page.'},
      {title: 'The defence: your recording, and the live questions', marks: 30, brief: 'Record 12 to 15 minutes in your own voice, as a video or as sound only, and upload it on your capstone page (the button on this course) by Day 20 (Day 25 with the extension). Book your defence there too, by the evening of Day 18 if you can. On Day 20 or 21 (Day 25 or 26 with the extension) two people from the Academy put five questions to you, for about fifteen minutes. The recording carries 15 marks and the live questions carry 15. No other person may be seen, heard or named. Marking Guide B is on the course page.'},
      {title: "The Pastor's Sign-off", marks: 10, files: true, brief: 'Sit with your Pastor, or the leader your Pastor names, for about an hour on Day 19 or 20, once the report has been read. Upload Form 7, filled in and signed by them. If the one who signs is related to you, a second person signs beside them. If you are the senior Pastor, somebody over you in the Lord, or a member of your board who has seen the work, signs as a witness. Never sign for another person. Marking Guide C is on the course page.'}
    ]
  }
];
