// Learning checks: the rules behind sectioned handouts, checkpoint questions, daily responses, the timed scenario quiz
// and the reflection at the end of each course. A programme uses them only when the admin switches them on (programs.lc).
import {get, all} from './db.js';
import {setting, intOr} from './core.js';
import {todayISO, dayOf} from './runs.js';

// The part of a welcome email that explains learning checks, worded from the admin's current settings ('' when the programme does not use them)
const DAYN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function daysText(days) {
  const d = [...new Set(days)].sort((a, b) => a - b); if (!d.length) return 'any day';
  if (d.length === 7) return 'every day';
  if (d.length > 2 && d.every((x, i) => i === 0 || x === d[i - 1] + 1)) return `${DAYN[d[0]]} to ${DAYN[d[d.length - 1]]}`;
  return d.map(x => DAYN[x]).join(', ').replace(/, ([^,]*)$/, ' and $1');
}
export function lcGuide(prog) {
  if (!lcOn(prog)) return '';
  const s = LC(prog);
  return `How you will study: learning checks

Each course has short handouts. For each one:
1. Read the handout. Answer the short questions inside it as you go.
2. Send your daily response. Write at least ${s.min_words} words on what you learned. You can open ${s.per_day} new handout${s.per_day === 1 ? '' : 's'} a day, ${daysText(s.days)}.
3. Take the course ${s.exam_pass ? 'exam' : 'quiz'}. It opens when you have read every handout and sent each response.${s.exam_pass ? ` You need ${prog.pass_mark || 85}% to pass.` : ''}${s.exam_gap_hours ? ` If you do not pass, you may try again ${s.exam_gap_hours} hour${s.exam_gap_hours === 1 ? '' : 's'} after your last attempt.` : ''}${s.reflect ? `
4. Give your reflection. At the end of each course, record a voice note (at least ${s.voice_min} seconds) or write at least ${s.written_words} words.` : ''}${s.window ? `

Everything must be finished within ${s.window} days of the day you start. After that the handouts and exams close.` : ''}

Your dashboard shows what to do next each day. Accept the Student Rules from your dashboard too: your certificate needs it. If you are unsure, press the Ask button on any page.`;
}

// the admin's settings, with the defaults the director asked for
// A programme's own rules (programs.lc_rules, JSON), laid over the school-wide settings. Used by the free course:
// {per_day, days, min_words, reflect: false (no end-of-course reflection), window: 7 (days from the start, then the work closes),
//  exam_pass: true (the exam must reach the pass mark), exam_gap_hours: 2 (a retake waits this long after the last attempt)}
export function rulesOf(prog) {
  if (!prog) return {};
  let raw = prog.lc_rules;
  if (raw === undefined && (prog.id || prog.program_id)) { const r = get('SELECT lc_rules FROM programs WHERE id=?', prog.program_id || prog.id); raw = r && r.lc_rules; }
  try { const o = JSON.parse(raw || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; }
}
export const LC = prog => {
  const b = LCBASE(), r = rulesOf(prog), n = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  return {...b,
    per_day: n(r.per_day, 1, 20) ? r.per_day : b.per_day,
    days: Array.isArray(r.days) && r.days.length && r.days.every(d => n(d, 0, 6)) ? r.days : b.days,
    min_words: n(r.min_words, 10, 1000) ? r.min_words : b.min_words,
    reflect: r.reflect !== false, window: n(r.window, 1, 120) ? r.window : 0, exam_pass: r.exam_pass === true,
    exam_gap_hours: n(r.exam_gap_hours, 1, 168) ? r.exam_gap_hours : 0};
};
const LCBASE = () => ({
  per_day: intOr(setting('lc_per_day', '1'), 1, 1, 20),
  days: String(setting('lc_days', '1,2,3,4,5,6')).split(',').map(Number).filter(n => n >= 0 && n <= 6),
  min_words: intOr(setting('lc_min_words', '80'), 80, 10, 1000),
  fast_minutes: intOr(setting('lc_fast_minutes', '5'), 5, 0, 240),
  voice_min: intOr(setting('lc_voice_min', '90'), 90, 10, 600),
  written_words: intOr(setting('lc_written_words', '120'), 120, 50, 3000),
  sample: intOr(setting('lc_sample', '100'), 100, 0, 100),
  voice_sample: intOr(setting('lc_voice_sample', '100'), 100, 0, 100),
  reflect_q: setting('lc_reflect_q', 'What is one thing from this handout that you will put into practice in your service this week, and how?'),
  reflect_prompt: setting('lc_reflect_prompt', 'What did God deal with in you in this course, and what are you changing in how you serve?'),
});
export const CATCH_UP = 4; // handouts a day for a student who is behind in an intake
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const words = s => (String(s || '').trim().match(/\S+/g) || []).length;
export const lcOn = prog => !!(prog && prog.lc);

// A handout is written in plain text. Every line that starts with "## " begins a new section.
export function sectionsOf(body) {
  const out = []; let cur = [];
  for (const line of String(body || '').replace(/\r\n?/g, '\n').split('\n')) {
    if (/^##\s+\S/.test(line) && cur.some(x => /^##\s+\S/.test(x))) { out.push(cur.join('\n').trim()); cur = []; }
    cur.push(line);
  }
  if (cur.some(x => x.trim())) out.push(cur.join('\n').trim());
  return out.length ? out : [''];
}
export const sectionTitle = (s, i) => { const m = /^##\s+(.+)$/m.exec(s); return m ? m[1].trim() : `Section ${i + 1}`; };

export const handoutsOfModule = (mid, track) => track === undefined ? all('SELECT * FROM handouts WHERE module_id=? ORDER BY pos,id', mid) : all("SELECT * FROM handouts WHERE module_id=? AND (track='' OR track=?) ORDER BY pos,id", mid, track);
// every handout of a programme in the order a student meets them: course by course, then handout by handout
// (without the text of the handouts). With a track given, a course taught in tracks lists its shared handouts and that track only.
const LISTED = 'SELECT h.id,h.module_id,h.pos,h.title,h.track,h.rel FROM handouts h JOIN modules m ON m.id=h.module_id WHERE m.program_id=?';
export const handoutsOfProgram = (pid, track) => track === undefined ? all(LISTED + ' ORDER BY m.pos,m.id,h.pos,h.id', pid) : all(LISTED + " AND (h.track='' OR h.track=?) ORDER BY m.pos,m.id,h.pos,h.id", pid, track);
// the handout's number as it is printed: 1 to 32 for the shared handouts, and A1, A2 and so on in a track
// The order in which handouts open. A few open out of course order: the practicum guides of CWS 137 open on Days 1, 5, 12 and 17,
// beside the other courses, and the capstone guides of CHL 235 on Days 1, 7, 13 and 18. Such a handout has rel, the number of handouts of the
// main sequence that come before it (-1: it opens before the first).
export const releaseOrder = list => { const main = list.filter(h => !h.rel), out = main.slice(); for (const h of list.filter(h => h.rel).sort((a, b) => b.rel - a.rel)) out.splice(Math.max(0, Math.min(h.rel, main.length)), 0, h); return out; };
// A capstone guide carries its own number in its title, so it has none here.
export const handoutNo = (h, list) => { if (/^Capstone Guide \d/.test(h.title || '')) return ''; const same = list.filter(x => (x.track || '') === (h.track || '')); return (h.track || '') + (same.findIndex(x => x.id === h.id) + 1); };
// ---------- tracks (CWS 128): a student studies the shared handouts and one track ----------
export const tracksOf = mid => all('SELECT code,title,task FROM module_tracks WHERE module_id=? ORDER BY code', mid);
export const trackModule = pid => get('SELECT id,title FROM modules WHERE program_id=? AND id IN (SELECT module_id FROM module_tracks) ORDER BY pos LIMIT 1', pid);
const needsTrack = (enr, mid) => !enr.track && !!get('SELECT 1 AS ok FROM module_tracks WHERE module_id=? LIMIT 1', mid);
const PICK = 'Choose your department track first. You will find it at the top of your course page.';
// once a handout of the student's track is open, only the school can change the track
export const trackLocked = enr => !!get("SELECT 1 AS ok FROM handout_state s JOIN handouts h ON h.id=s.handout_id WHERE s.enrollment_id=? AND h.track<>'' LIMIT 1", enr.id);
export const checkpointsOf = hid => all('SELECT * FROM checkpoints WHERE handout_id=? ORDER BY after,pos,id', hid);
export const opts = c => { try { const a = JSON.parse(c.options || '[]'); return Array.isArray(a) ? a.map(String) : []; } catch { return []; } };
// a checkpoint is passed when it was answered (a short answer, or a choice with no single right answer) or answered correctly
const passed = (c, a) => !!a && (c.kind === 'short' || c.answer < 0 || a.correct === 1);

// how far a student may read: sections 1..reached are open; "waiting" are the checkpoints that hold the next section
export function readState(enrId, h) {
  const secs = sectionsOf(h.body), cps = checkpointsOf(h.id), n = secs.length;
  const ans = Object.fromEntries(all('SELECT * FROM cp_answers WHERE enrollment_id=? AND checkpoint_id IN (SELECT id FROM checkpoints WHERE handout_id=?)', enrId, h.id).map(a => [a.checkpoint_id, a]));
  let reached = 1;
  for (;;) {
    const at = cps.filter(c => (reached >= n ? c.after >= reached : c.after === reached));
    const waiting = at.filter(c => !passed(c, ans[c.id]));
    if (waiting.length) return {sections: secs, reached, waiting, cps, ans, done_reading: false};
    if (reached >= n) return {sections: secs, reached: n, waiting: [], cps, ans, done_reading: true};
    reached++;
  }
}
export const stateRow = (enrId, hid) => get('SELECT * FROM handout_state WHERE enrollment_id=? AND handout_id=?', enrId, hid);
export const responseOf = (enrId, hid) => get('SELECT * FROM daily_responses WHERE enrollment_id=? AND handout_id=?', enrId, hid);
export const reflectionOf = (enrId, mid) => get('SELECT * FROM reflections WHERE enrollment_id=? AND module_id=?', enrId, mid);

// The last day of a programme's study window (YYYY-MM-DD), counted from the day the student started; '' when it has none
export function windowEnd(enr, s = LC({id: enr.program_id})) {
  if (!s.window || !enr || !enr.activated || enr.run_start) return '';
  const d = new Date(dayOf(enr.activated) + 'T00:00:00Z'); if (isNaN(d)) return '';
  d.setUTCDate(d.getUTCDate() + s.window - 1); return d.toISOString().slice(0, 10);
}
// May this student open this handout now? One handout a day (or as many as the admin allows), on the school days,
// and only once the daily response for the handout before it is in. A handout already opened stays open.
export function canOpen(enr, h, list = handoutsOfProgram(enr.program_id, enr.track || ''), today = todayISO()) {
  const s = LC({id: enr.program_id}), w = windowEnd(enr, s);
  if (w && today > w) return {ok: false, why: `Your ${s.window} days ended on ${w}. The handouts are closed.`, wait: 'closed'};
  if (stateRow(enr.id, h.id)) return {ok: true};
  if (needsTrack(enr, h.module_id)) return {ok: false, why: PICK, wait: 'track'};
  const order = releaseOrder(list), i = order.findIndex(x => x.id === h.id); if (i < 0) return {ok: false, why: 'This handout is not part of your programme'};
  const prev = order[i - 1];
  if (prev && !responseOf(enr.id, prev.id)) return {ok: false, why: `Finish "${prev.title}" and send its daily response first.`, wait: 'response'};
  const day = new Date(today + 'T00:00:00Z').getUTCDay();
  if (!s.days.includes(day)) { const next = [1, 2, 3, 4, 5, 6, 7].map(k => (day + k) % 7).find(d => s.days.includes(d)); return {ok: false, why: `New handouts do not open on ${DAY_NAMES[day]}. The next one opens on ${DAY_NAMES[next ?? 1]}.`, wait: 'day'}; }
  if (w) { // a set window: Day 1 releases per_day handouts, Day 2 the next per_day, and a missed day can be caught up
    const dayNo = Math.floor((Date.parse(today) - Date.parse(dayOf(enr.activated))) / 864e5) + 1;
    const total = get('SELECT COUNT(*) n FROM handout_state WHERE enrollment_id=?', enr.id).n;
    if (total >= s.per_day * dayNo) return {ok: false, why: `Day ${dayNo}'s handouts are open. The next one opens tomorrow at 5:00 a.m. Lagos time.`, wait: 'day'};
    return {ok: true};
  }
  const opened = get('SELECT COUNT(*) n FROM handout_state WHERE enrollment_id=? AND opened_day=?', enr.id, today).n;
  // In an intake, a student who is behind the plan may catch up: the day's own handouts and those still owed, up to four a day.
  if (enr.run_start && opened >= s.per_day) {
    const dayNo = Math.floor((Date.parse(today) - Date.parse(enr.run_start)) / 864e5) + 1, before = get('SELECT COUNT(*) n FROM handout_state WHERE enrollment_id=?', enr.id).n - opened;
    const owed = Math.min(list.length, s.per_day * (dayNo - 1)) - before, cap = Math.min(Math.max(CATCH_UP, s.per_day), s.per_day + Math.max(0, owed));
    if (opened < cap) return {ok: true};
    if (cap > s.per_day) return {ok: false, why: `You have opened ${opened} handouts today, the most allowed while you catch up. The next one opens tomorrow at 5:00 a.m. Lagos time.`, wait: 'day'};
  }
  if (opened >= s.per_day) return {ok: false, why: s.per_day === 1 ? 'You have opened today\u2019s handout. The next one opens tomorrow at 5:00 a.m. Lagos time.' : `You have opened ${opened} handouts today, the most allowed. The next one opens tomorrow at 5:00 a.m. Lagos time.`, wait: 'day'};
  return {ok: true};
}

// A project course (the practicum, CWS 137) has no exam: its assignments carry all 100 marks, and the recorded presentation takes
// the place of the voice note at the end of the course.
export const isProject = mod => { try { const a = JSON.parse((mod && mod.assignments) || '[]'); return Array.isArray(a) && a.reduce((t, x) => t + (Number(x && x.marks) || 0), 0) === 100; } catch { return false; } };
// where a student stands in one course
export function courseChecks(enr, mod) {
  const list = handoutsOfProgram(enr.program_id, enr.track || ''), hs = list.filter(h => h.module_id === mod.id), s = LC({id: enr.program_id}), w = windowEnd(enr, s);
  const items = hs.map(h => {
    const st = stateRow(enr.id, h.id), r = responseOf(enr.id, h.id), o = canOpen(enr, h, list);
    return {id: h.id, title: h.title, opened: !!st, read: !!(st && st.finished_at), response: r ? r.status : null, can_open: o.ok, why: o.ok ? '' : o.why};
  });
  const finished = items.filter(x => x.read).length, responses = items.filter(x => x.response).length, all_in = finished === hs.length && responses === hs.length;
  const ref = reflectionOf(enr.id, mod.id);
  return {handouts: items, total: hs.length, finished, responses, all_in, quiz_open: all_in,
    reflection: ref ? {kind: ref.kind, status: ref.status, note: ref.note, created: ref.created, seconds: ref.seconds, words: ref.words} : null,
    reflect_prompt: mod.reflect_prompt || s.reflect_prompt, voice_min: s.voice_min, written_words: s.written_words,
    reflect: s.reflect && !isProject(mod), min_words: s.min_words, window_end: w, closed: !!(w && todayISO() > w)};
}
// why a course cannot be marked complete yet under the learning checks (empty when it can)
export function lcBlock(enr, mod, prog) {
  if (!lcOn(prog)) return '';
  if (needsTrack(enr, mod.id)) return PICK;
  const c = courseChecks(enr, mod);
  if (c.finished < c.total) return `Read every handout of this course and answer its checkpoints first (${c.finished} of ${c.total} done).`;
  if (c.responses < c.total) return `Send the daily response for every handout first (${c.responses} of ${c.total} sent).`;
  if (!c.reflect) return '';
  if (!c.reflection) return 'Send your end-of-course reflection (a voice note or a written reflection) first.';
  if (c.reflection.status === 'not_done') return 'Your tutor asked you to redo your end-of-course reflection. Please send it again.';
  if (c.reflection.status !== 'done') return 'Your end-of-course reflection is waiting for your tutor. You can complete the course once it is marked Done.';
  return '';
}
// the quiz may only be taken once every handout and daily response of the course is in
export function quizGate(enr, mod, prog) {
  if (!lcOn(prog)) return '';
  if (needsTrack(enr, mod.id)) return PICK;
  const c = courseChecks(enr, mod);
  if (c.closed) return `Your study days ended on ${c.window_end}. The exam is closed.`;
  if (c.total && !c.all_in) return `The quiz opens when you have read every handout of this course and sent each daily response (${Math.min(c.finished, c.responses)} of ${c.total} done).`;
  const gap = LC(prog).exam_gap_hours, last = gap && get('SELECT created FROM quiz_attempts WHERE enrollment_id=? AND module_id=? ORDER BY id DESC LIMIT 1', enr.id, mod.id);
  if (last) {
    const wait = Date.parse(String(last.created).replace(' ', 'T') + (/Z|[+-]\d\d:?\d\d$/.test(last.created) ? '' : 'Z')) + gap * 36e5 - Date.now();
    if (wait > 0) { const mins = Math.ceil(wait / 6e4), h = Math.floor(mins / 60), mm = mins % 60;
      return `Your next attempt opens ${gap} hour${gap === 1 ? '' : 's'} after your last one, in ${h ? `${h} hour${h === 1 ? '' : 's'}${mm ? ' ' : ''}` : ''}${mm ? `${mm} minute${mm === 1 ? '' : 's'}` : ''}.`; }
  }
  return '';
}
// The questions for one sitting. A bank whose questions carry a group (one per handout) gives the same number from each group,
// the spare places going to random groups, and at least one scenario question (s) from each group that has them. When every
// group sets its own number (tn) and those numbers add up to the sitting, each group gives exactly its number instead.
export function drawExam(bank, n, shuffle) {
  if (!(n > 0) || n >= bank.length) return shuffle(bank);
  const groups = [...new Set(bank.map(q => q.g || ''))];
  if (groups.length < 2 || groups.includes('')) return shuffle(bank).slice(0, n);
  const want = Object.fromEntries(groups.map(g => [g, Math.floor(n / groups.length)]));
  for (const g of shuffle(groups).slice(0, n % groups.length)) want[g]++;
  const tn = Object.fromEntries(groups.map(g => [g, Math.max(0, ...bank.filter(q => q.g === g).map(q => q.tn || 0))]));
  if (groups.every(g => tn[g] > 0) && groups.reduce((t, g) => t + tn[g], 0) === n) Object.assign(want, tn);
  const out = [];
  for (const g of groups) {
    const pool = shuffle(bank.filter(q => q.g === g)), take = Math.min(want[g], pool.length);
    // a group that sets its number of scenario questions (sn) gets exactly that many; otherwise at least one
    const set = Math.max(0, ...pool.map(q => q.sn || 0)), sn = Math.min(take, set || 1), sc = pool.filter(q => q.s).slice(0, sn);
    const rest = pool.filter(q => !sc.includes(q) && !(set && q.s));
    const pick = take ? [...sc, ...rest.slice(0, take - sc.length)] : [];
    out.push(...pick);
  }
  return shuffle(out);
}
// A course taught in tracks draws two fifths of each sitting (12 of 30) from its shared bank and the rest (18) from the bank of the
// student's own track, evenly across the handouts of each, with scenario questions from every handout.
export const ownShare = n => n - Math.round(n * 0.4);
export function drawForStudent(enr, mod, shuffle) {
  const parse = t => { try { const a = JSON.parse(t || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
  const bank = parse(mod.quiz), t = enr.track && get('SELECT quiz FROM module_tracks WHERE module_id=? AND code=?', mod.id, enr.track), own = t ? parse(t.quiz) : [];
  if (!own.length || !(mod.quiz_draw > 0)) return drawExam(bank, mod.quiz_draw, shuffle);
  const shared = Math.min(bank.length, mod.quiz_draw - ownShare(mod.quiz_draw));
  return shuffle([...drawExam(bank, shared, shuffle), ...drawExam(own, mod.quiz_draw - shared, shuffle)]);
}
