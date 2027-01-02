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
  },
  {
    code: 'CHL 224', title: "CHL 224 Strategy Execution, Vision and Codes of Conduct",
    wasSessions: [SML_GROW.was['CHL 224'], "1. Vision Made Plain\n2. Cascading Church-Wide Goals\n3. Measuring What Matters and Keeping People Accountable\n4. Codifying Expectations: A Code of Conduct for Leaders\n5. Applying the Code Fairly\n6. Maintaining a Unified Front"],
    handouts: hs(224, 19, 24),
    quiz: readExam('chl/224-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan("Our Year on Two Pages, and Our Word on One", "Send three pieces and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: the department strategy for twelve months, on two pages; the code of conduct for those who lead with you, on one page, with half a page beside it headed When a line is broken; your covering letter to the tutor; and the sheet signed by your Pastor, or the leader your Pastor names. Write offices and no names, and leave out the real figures of your Church."),
    reflect_prompt: voice('CHL 224', "Which line of your own code will be the hardest for you yourself, and on what sort of day?", "Who may ask you about it? Say that you have asked this person, and what the answer was. Do not say who it is.")
  },
  {
    code: 'CHL 225', title: "CHL 225 Leading Change, Decisions and Problem Solving",
    wasSessions: ["1. Decisions That Affect Many\n2. Solving Problems at the Root\n3. Leading Change Without Splitting the House\n4. Risks, Crises and Setbacks in Ministry Projects\n5. Improving What Exists"],
    handouts: hs(225, 25, 29),
    quiz: readExam('chl/225-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan("From the Root to the First Step", "Send your Decision and Change Plan, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). The plan is four pages on one real problem from your own unit or project: the root, the decision, the change, and the risks and measures. The sheet is signed by your Pastor, or the leader your Pastor names. Write offices and no names."),
    reflect_prompt: voice('CHL 225', "Tell us about one change which you yourself found hard to receive. What stood behind your no?", "What does this teach you for the people whom you now lead through a change? Name nobody and no Church.")
  },
  {
    code: 'CHL 226', title: "CHL 226 Leading Leaders: Communication, Accountability and the Strategic Leader's Life",
    wasSessions: ["1. From Leading Workers to Leading Leaders\n2. Communicating to Many\n3. Ethics and Accountability for Strategic Leaders\n4. The Prayer Life Behind the Plan\n5. Working With the Pastor on Strategy"],
    handouts: hs(226, 30, 34),
    quiz: readExam('chl/226-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan("A Leader of Leaders Record", "Send your Leader of Leaders Record and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). The record has three pieces: the agenda and minutes of one meeting or briefing you held, with a short note of your own; one project update to your Pastor, with a line about how he answered; and your page as a strategic leader. The sheet is signed by your Pastor, or the leader your Pastor names. Write offices and no names."),
    reflect_prompt: voice('CHL 226', "Tell about one time when somebody whom you lead did a thing differently from the way you would have done it. What happened in you, and what did you do?", "What does it teach you for the leaders whom you now lead? No names.")
  },
  {
    code: 'CHL 227', title: 'CHL 227 Growth Strategy: Reaching, Keeping and Multiplying',
    wasSessions: ["1. Reading the Church's Growth\n2. A Church-Wide Outreach Plan\n3. Assimilation That Works\n4. Multiplying Cells and Units\n5. Community Impact"],
    handouts: hs(227, 35, 39),
    quiz: readExam('chl/227-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Church Growth Review and Plan', 'Send three pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: the Reading, on one to two pages; the one gap, on half a page; and the plan for the next quarter, on one to two pages, for reaching, keeping and multiplying. The sheet is signed by your Pastor, or the leader your Pastor names. Write offices and no names, and leave out the real figures of your Church.'),
    reflect_prompt: voice('CHL 227', 'Tell about one person, without a name or anything by which they could be known, who came near to your Church and then was no longer there. What did you learn when you asked, or what stopped you from asking?', 'What will you do differently in your unit now?')
  },
  {
    code: 'CHL 228', title: 'CHL 228 Raising Leaders Across the Church',
    wasSessions: ["1. The Church's Need for Many Leaders\n2. Spotting and Calling Emerging Leaders\n3. A Leadership Pipeline for Many Units\n4. Training Leaders in Groups\n5. Mentoring Emerging Leaders One to One\n6. Placing, Reviewing and Releasing Leaders\n7. Raising Leaders Loyal to the House"],
    handouts: hs(228, 40, 46),
    quiz: readExam('chl/228-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A Leadership Pipeline Plan', 'Send four pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: the map of your leaders, on one page; the three people who could one day lead, on half a page each; the plan for each of them for the next twelve weeks, on one page each or in one table; and the first mentoring meeting, held by Day 19, on half a page. The sheet is signed by your Pastor, or the leader your Pastor names. Name the three by initials only, and write down only what has been seen in them.'),
    reflect_prompt: voice('CHL 228', 'Tell, without a name or anything by which they could be known, about one person who saw something in you before you saw it yourself. What did they do?', 'Whom have you seen since Day 14 whom nobody had written down?')
  },
  {
    code: 'CHL 229', title: 'CHL 229 Systems and Structure for a Growing Church',
    wasSessions: ["1. Why Growth Needs Structure\n2. Knowing the House's Structure and Your Place in It\n3. Writing and Installing a System\n4. Information, Records and Reports That Flow\n5. The Yearly Rhythm: Review, Retreat and Planning\n6. Keeping Systems Alive and Spirit-Led"],
    handouts: hs(229, 47, 52),
    quiz: readExam('chl/229-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: plan('A System Installed', 'Send four pieces, your covering letter and the signature sheet by Day 21 of your intake (Day 26 with the 5-day extension). They are: the system, on one page or two at the most; how it came to the team, on one page; the first real time it was used, on half a page; and the review, on one page. The system must have been used at least once by Day 20. The sheet is signed by your Pastor, or the leader your Pastor names. Write offices and no names.'),
    reflect_prompt: voice('CHL 229', 'For whom is your page? Tell, without a name, about the one who would have been standing at a closed door without it.', 'This is the last voice note of your Diploma. What do you do differently today from what you did on Day 1, which somebody other than you has noticed?')
  }
];
