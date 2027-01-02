// The Advanced Diploma in Ministry Practice (Programme 3), course by course, as the handouts arrive from the Academy's Google Docs.
// The plan: seven courses, CWS 131 to 137, 34 handouts and 24 credit units in a 21-day intake. Each course here has its handouts
// (lib/adv/<code>-<n>.md, read the same way as the earlier programmes), its quiz bank (lib/adv/<code>-quiz.txt), its assignment and
// the prompt for the end-of-course voice note. A course whose handouts have not come yet shows its outline from lib/catalog.js.
import { readHandout, readExam } from './free-course.js';
import { stripForum } from './cmo-course.js';

export const ADV_TITLE = 'Advanced Diploma in Ministry Practice';
// two handouts a day, every day, with a daily response of at least 80 words, a voice note after each course and 85% in each quiz
export const ADV_RULES = {per_day: 2, days: [0, 1, 2, 3, 4, 5, 6], min_words: 80, reflect: true, exam_pass: true, exam_gap_hours: 2};

const rh = f => { const h = readHandout(f); return {...h, body: stripForum(h.body)}; };
const hs = (code, a, b) => Array.from({length: b - a + 1}, (_, i) => rh(`adv/${code}-${a + i}.md`));
const voice = (code, ...qs) => `Your ${code} voice note. Speak as you would to another head, and name nobody. ${qs.join(' ')}`;
// every written part is marked out of 100 by the guide on the course page, and the site turns that into the 40 course marks
const plan = (title, brief) => [{title, marks: 40, out_of: 100, files: true, brief: brief + ' Use roles or first initials only, with no private details of any person. The full guide, with the forms, samples and how it is marked, is on the course page.'}];

export const ADV_COURSES = [
  {
    code: 'CWS 131', title: 'CWS 131 Department Leadership and Delegation',
    wasSessions: '1. The Pitfalls of Over-Centralized Leadership\n2. Entrusting Authority Without Surrendering Accountability',
    handouts: hs(131, 1, 7),
    quiz: readExam('adv/131-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('My Department Delegation and Succession Plan', 'Send seven parts by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 12. They are: your department at a glance; what your load audit showed; the Delegation Map, with every regular task, its standard, its one owner, its rung on the Decision Ladder and its review date; one delegation brief you have used in a real handover; the 12-week training plan of an assistant head or successor; the form signed by your Pastor, or the leader your Pastor names; and your reflection of about 200 to 300 words.'),
    reflect_prompt: voice('CWS 131', 'Which one of the seven handouts has changed the way you lead?', 'What have you already done differently with a real person in your department, and what happened?', 'What do you still find hard, and what will you ask God to do in you?')
  },
  {
    code: 'CWS 132', title: 'CWS 132 Team Selection, Placement and Evaluation',
    wasSessions: '1. The Jethro Principle\n2. Vetting for Motive',
    handouts: hs(132, 8, 12),
    quiz: readExam('adv/132-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan("My Department's Right Person, Right Place Plan", 'Send six parts by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 15. They are: a role description for one position; the selection checklist for that position, written before any name; a 90-day onboarding plan with three reviews; a thirteen-week training outline for the whole team, with one drill card you have used; the form signed by your Pastor, or the leader your Pastor names; and your reflection of about 200 to 300 words.'),
    reflect_prompt: voice("CWS 132", "How did you use to choose or correct people?", "What have you done differently with a real person during this course, and what happened?", "Which conversation do you still need God's courage for? Say only what kind of conversation it is.")
  },
  {
    code: 'CWS 133', title: 'CWS 133 Sunday Service Operations and Frontline Protocols',
    wasSessions: '1. Spiritual Atmosphere Management\n2. Standard Operating Procedures for Greeters, Ushers and Guest Logistics',
    handouts: hs(133, 13, 17),
    quiz: readExam('adv/133-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan("My Department's Service-Day Standard", "Send six parts by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 18. Choose your two services first, because the code and the checklist must be used at both. The parts are: your department's code of conduct, approved or approved for trial; your service-day checklist, version 1; the debrief record of the first service; version 2 of the checklist with the debrief record of the second service; the form signed by your Pastor, or the leader your Pastor names; and your reflection of about 200 to 300 words."),
    reflect_prompt: voice("CWS 133", "What did a service day use to look like in your department?", "What did your team do differently in one real service during this course?", "What do you still need God for on service days?")
  },
  {
    code: 'CWS 134', title: 'CWS 134 Outreach, Invitation and Retention Systems',
    wasSessions: '1. The Urgency of the Harvest\n2. Structuring Repeatable Outreaches\n3. Targeted Invitation and Follow-up Funnels',
    handouts: hs(134, 18, 22),
    quiz: readExam('adv/134-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan("My Department's 12-Week Outreach and Follow-up Plan", 'Send eight parts by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 19. They are: your soul statement and the names prayed over, in counts only; the 12-week calendar with one repeatable outreach; one invitation effort; your part in the follow-up funnel and the watch over your own people; your people and information rules; the form signed by your Pastor, or the leader your Pastor names; the report of the first step you have carried out; and your reflection of about 200 to 300 words.'),
    reflect_prompt: voice("CWS 134", "What did your department use to think about souls?", "Tell of one person you have prayed for, invited or gone to see during this course, with no detail by which they could be known. What happened?", "What do you still need God for in this work?")
  },
  {
    // the practicum had this code before; it is now CWS 137
    code: 'CWS 135', title: 'CWS 135 Spiritual Leadership, Prayer and Keeping Teams Strengthened', was: 'CWS 135 Ministry Practicum',
    wasSessions: '1. Project Selection and Planning\n2. Execution and Team Leadership',
    handouts: hs(135, 23, 26),
    quiz: readExam('adv/135-quiz.txt'), quiz_draw: 20, quiz_minutes: 35,
    assignments: plan('My 30-Day Department Prayer and Morale Plan', 'Send seven parts by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 20. They are: your 30-day prayer roster covering every member of your team, and how the praying is going; one department prayer meeting; your Load Map and one change; one action of encouragement and one of unity, both done within the intake; your own guard; the form on your conversation with your Pastor, or the leader your Pastor names; and your reflection of about 200 to 300 words.'),
    reflect_prompt: voice("CWS 135", "What has changed in how you carry your team since you began to pray for them by name?", "Tell of one act of encouragement or of peace. What came of it?", "What do you still need God to strengthen in you?")
  },
  {
    code: 'CWS 136', title: 'CWS 136 Building From Scratch and Turning Around Troubled Teams',
    wasSessions: '1. Starting a New Department From Nothing\n2. Posted to a Troubled Team: The First 30 Days',
    handouts: hs(136, 27, 30),
    quiz: readExam('adv/136-quiz.txt'), quiz_draw: 20, quiz_minutes: 35,
    assignments: plan('Build or Mend: My Department Plan', 'Send six parts by Day 21 of your intake (Day 26 with the 5-day extension); aim for Day 20. They are: a New Department Launch Plan (Route A, Build) or a 30-Day Team Diagnosis and Turnaround Plan (Route B, Mend); the audit of your records and equipment; your year on one page; the budget outline with one practice requisition; the form signed by your supervisor, who is your Pastor or a leader your Pastor names; and your reflection of about 200 to 300 words.'),
    reflect_prompt: voice('CWS 136', 'What are you building, or what are you mending?', 'What is one thing you found out by listening or by counting, and had not known before?', 'What are you asking God to establish?')
  },
  {
    // the practicum is a project: no quiz and no voice note, and its three parts carry all 100 marks
    code: 'CWS 137', title: 'CWS 137 Ministry Practicum',
    wasSessions: '1. Choosing and Planning Your Practicum Project\n2. Leading the Project: Execution and Team Leadership',
    handouts: hs(137, 31, 34),
    assignments: [
      {title: 'Practicum Report, with your log and progress reports', marks: 60, files: true, brief: 'Send your practicum report (about 1,200 to 2,000 words with the tables) by Day 19 of your intake (Day 26 with the 5-day extension). Use the six headings on the course page: the need and the starting facts; the goal and the plan; leading the people; the results; setbacks and changes; lessons and next steps. Attach your approved Project Brief, your Practicum Log, Progress Reports 1 and 2, and any Change Note. Number your workers, and name nobody. The forms and the marking guide are on the course page.'},
      {title: 'Recorded presentation', marks: 25, brief: 'Record your presentation, 10 to 12 minutes, in your own voice, and send a private link to it here by Day 20, and no later than Day 21 (Day 26 with the 5-day extension). An Academy panel of two watches and marks it. No child may be seen, heard or named, and every adult who is seen, heard or named must first say a clear yes on Form 6.'},
      {title: "Supervisor's Sign-Off", marks: 15, files: true, brief: "Sit with your supervisor, who is your Pastor or a leader your Pastor names, on Day 20 or 21 for about thirty minutes. Upload Form 7, completed and signed by your supervisor. If your supervisor is your relative, your Pastor countersigns it. Never sign for another person."}
    ]
  }
];
