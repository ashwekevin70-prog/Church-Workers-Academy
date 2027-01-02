// The Diploma in Specialized Ministry (Programme 2), course by course, as the handouts arrive from the Academy's Google Docs.
// Each course: its handouts (lib/dip/<code>-<n>.md, read the same way as the Programme 1 handouts), its quiz bank
// (lib/dip/<code>-quiz.txt), its written assignment and the prompt for the end-of-course voice note.
// CWS 128 (the Specialization Elective) is taught in fifteen tracks (lib/dip/128-tracks.json). Every student studies the shared
// Handouts 22 to 27 and the handouts of one track (lib/dip/128-A1.md and so on), which open between Handout 24 and Handout 25.
// A track is offered to students once its quiz bank (lib/dip/128-A-quiz.txt) and all its handouts are here.
import {existsSync, readFileSync} from 'node:fs';
import { readHandout, readExam } from './free-course.js';
import { stripForum } from './cmo-course.js';

export const DIP_TITLE = 'Diploma in Specialized Ministry';
const rh = f => { const h = readHandout(f); return {...h, body: stripForum(h.body)}; };
// How the programme is studied: the handouts open two a day, every day of the week (each student is also serving in a department
// under supervision), within the 21-day intake. Each has a daily response of at least 80 words; there is a voice note at the end of
// each course, and 85% is needed in each course quiz.
export const DIP_RULES = {per_day: 2, days: [0, 1, 2, 3, 4, 5, 6], min_words: 80, reflect: true, exam_pass: true, exam_gap_hours: 2};

const hs = (code, nums) => nums.map(n => rh(`dip/${code}-${n}.md`));
const voice = (code, title, what) => `What did God deal with in you during ${code} ${title}, and what are you changing in ${what}?`;

const here = n => existsSync(new URL(`./dip/128-${n}`, import.meta.url));
export const DIP_TRACKS = JSON.parse(readFileSync(new URL('./dip/128-tracks.json', import.meta.url), 'utf8'))
  .filter(t => here(t.code + '-quiz.txt'))
  .map(t => ({...t, handouts: hs(128, Array.from({length: t.handouts}, (_, i) => t.code + (i + 1))), quiz: readExam(`dip/128-${t.code}-quiz.txt`)}));

export const DIP_COURSES = [
  {
    code: 'CWS 125', title: 'CWS 125 The Ministry of Helps: Operational Frameworks',
    handouts: hs(125, [1, 2, 3, 4, 5, 6]),
    quiz: readExam('dip/125-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: [{title: "My Church's Ministry of Helps", marks: 40,
      brief: "Send five items by Day 10 of your intake (7 days after Handout 6 is released): your Helps Roles Map of the eight areas of support in your Church (Part H, Handout 4); two gaps from your map, each with a proposal of about 250 to 400 words; your Service Flow Map for one real service, with a drawing of the flow, your department's joints circled and a short note on the weakest joint (Part K, Handout 5); your reflection of about 250 to 350 words under four headings; and a short confirmation from your head of department. The full guide, with a sample and how it is marked, is on the course page."}],
    reflect_prompt: voice('CWS 125', 'The Ministry of Helps', 'the way you stand with your Pastor, your department and the other departments')
  },
  {
    code: 'CWS 126', title: 'CWS 126 Workforce Metrics for Sustainable Church Growth',
    handouts: hs(126, [7, 8, 9, 10, 11, 12, 13]),
    quiz: readExam('dip/126-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: [{title: "My Worker's Scorecard and 90-Day Targets", marks: 40,
      brief: "Send five items by Day 14 of your intake (7 days after Handout 13 is released): your Ten Standards Scorecard, with a score, colour and evidence note for each standard (Part I.2, Handout 11); your evidence summary from your Worker's Record, your Workforce Mirror and the capacity you chose to grow; three 90-day targets on the target form; your review with your head of department, with their scores, comments and agreed changes; and your reflection of about 250 to 350 words under four headings. The full guide, with a sample and how it is marked, is on the course page."}],
    reflect_prompt: voice('CWS 126', 'Workforce Metrics', 'how you measure and grow your own work')
  },
  {
    code: 'CWS 127', title: 'CWS 127 The Worker and the Word',
    // the course was first called the Church Workers Bible Course
    was: 'CWS 127 Church Workers Bible Course',
    handouts: hs(127, [14, 15, 16, 17, 18, 19, 20, 21]),
    quiz: readExam('dip/127-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: [{title: 'My Bible Study Journal and One-Page Vision Summary', marks: 40,
      brief: 'Send four items on Day 21 of your intake: your Bible study journal, at least 12 entries from the day Handout 16 opens, each with the date, passage, Observe, Interpret, Apply and a one-line prayer (Part F, Handout 16); a journal review of about 200 to 300 words; your One-Page Vision Summary under the eleven headings, checked with your head of department (Part D, Handout 15); and your reflection of about 250 to 350 words under four headings. Do not upload the private parts of your workbook. The full guide and how it is marked are on the course page.'}],
    reflect_prompt: voice('CWS 127', 'The Worker and the Word', 'how you study the Word and how you serve')
  },
  {
    code: 'CWS 128', title: 'CWS 128 Specialization Elective',
    handouts: [...hs(128, [22, 23, 24]), ...hs(128, [25, 26, 27]).map(h => ({...h, after_tracks: true}))],
    tracks: DIP_TRACKS,
    // the shared bank; each sitting takes 12 questions from it and 18 from the bank of the student's track (drawForStudent)
    quiz: readExam('dip/128-shared-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    // the tutor marks it out of 100, as the marking guide on the course page does, and the site turns that into the 40 course marks
    assignments: [{title: 'Proved in My Department', marks: 40, out_of: 100, files: true,
      brief: "Send five items by Day 21 of your intake: your Supervised Service Log, with one line for every duty from Day 1 to Day 21 (Handout 22, Part B.6); your Supervised Service Evaluation, completed and signed by your head of department, with your 12-month growth plan (Handout 27, Part L); one department SOP on the 27-field template, with its Review Checklist, checked by your head of department (Handout 23, Part D); your track practical task; and your reflection of about 300 to 400 words under four headings. Scan or photograph each item clearly and upload it as a PDF, JPG or PNG file, then write a short note to your tutor or paste your reflection. Never fill in the evaluation yourself, and do not upload any member's or child's details, giving figures or security arrangements. The full instructions and the marking guide are on this course page."}],
    reflect_prompt: voice('CWS 128', 'Specialization Elective', 'the way you serve in your own department')
  },
  {
    // a new course: it has no earlier outline on the site
    code: 'CWS 129', title: 'CWS 129 The Spirit-Filled Worker',
    handouts: hs(129, [28, 29, 30, 31, 32]),
    quiz: readExam('dip/129-quiz.txt'), quiz_draw: 30, quiz_minutes: 45,
    assignments: [{title: 'My Department Prayer Plan, Prayer Journal and Two Sides of My Department', marks: 40,
      brief: 'Send three items on Day 21 of your intake: your Department Prayer Plan, checked with your head of department, with the daily record of praying it from the day Handout 32 opens (Handout 32, Parts I.2 and I.3); your CWS 129 prayer journal of at least 5 entries from Day 1 of the intake, at least three of them on days you served in your department, with a journal review of about 150 to 250 words; and one page on how the spiritual side and the physical side of your department work together, with one change you will make. The full guide and how it is marked are on the course page.'}],
    reflect_prompt: voice('CWS 129', 'The Spirit-Filled Worker', 'the spiritual side of your service in your department')
  }
];
