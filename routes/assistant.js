// The help assistant's routes: ask a question, and the admin's settings and list of recent questions.
// The rules and the knowledge live in lib/assistant.js.
import {get, all, run} from '../lib/db.js';
import {bad, v, isEmail, money, setting, setSetting, hit, throttle, botCheck, mailOk, intOr, audit, sha, callName, BASE} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {assistOn, aiReady, LIMITS, LESSON_TOPIC, LESSON_VISITOR, askAI, matches, sure, factAnswer, recommend, smallTalk, forgetKnowledge} from '../lib/assistant.js';
import {dashboardFor} from './academic.js';
import {lcOn, courseChecks} from '../lib/checks.js';
import {todayISO} from '../lib/runs.js';

const ADMIN = ['admin'];
const SUGGEST = {
  student: ['What should I do next?', 'Where do I find my courses?', 'How do exams work?', 'How do I get my certificate?'],
  visitor: ['Which programme is right for me?', 'How do I apply?', 'How much are the fees?', 'When do classes start?'],
  staff: ['How do I mark daily responses?', 'Where do I add handouts and checkpoints?', 'Where are the school policies?'],
};
const roleOf = u => !u ? 'visitor' : u.role === 'student' ? 'student' : 'staff';

// what the assistant knows about the person asking: only their own places, progress and next step
// page: the screen they are on. Links that carry a private key (#reset/..., #offer/...) are cut down to the screen's name.
export const safePage = h => { const m = /^#?([a-z-]{1,30})(?:\/([a-z0-9-]{1,60}))?/i.exec(String(h || '')); return !m ? '' : '#' + m[1] + (m[2] && ['page', 'programme', 'course', 'handout', 'waitlist'].includes(m[1]) ? '/' + m[2] : ''); };
function personalFor(u, page = '') {
  const out = [`# The person asking\nToday is ${todayISO()}.${safePage(page) ? ` They are on the page ${safePage(page)}.` : ''}`];
  if (!u) return out.concat('They are not signed in (a visitor or applicant). They have no student details here. To see their own progress they must sign in on [Student portal](#login).').join('\n');
  if (u.role !== 'student') return out.concat(`They are signed in as staff (${u.role}), named ${callName(u)}. Staff screens: Learning checks (#lcadmin) to mark daily responses and reflections and see flags; Programmes (#manage) to edit courses, where each course has "Handouts and checkpoints" when learning checks are on; Grading (#grading) for assignments; Questions (#questions) for student questions; Exams (#exams).`).join('\n');
  let d; try { d = dashboardFor(u.id); } catch { d = null; }
  out.push(`Signed-in student: ${callName(u)}${d && d.student_no ? ', student number ' + d.student_no : ''}.`);
  for (const a of all("SELECT a.status,a.created,p.title FROM applications a JOIN programs p ON p.id=a.program_id WHERE a.user_id=? ORDER BY a.id DESC LIMIT 3", u.id)) out.push(`Application to ${a.title} on ${String(a.created).slice(0, 10)}: ${({submitted: 'waiting for the school to decide', approved: 'admitted', rejected: 'not admitted'})[a.status] || a.status}.`);
  for (const x of all('SELECT kind,amount,status,created FROM payments WHERE user_id=? ORDER BY id DESC LIMIT 3', u.id)) out.push(`Payment of ${money(x.amount)} (${x.kind}) on ${String(x.created).slice(0, 10)}: ${({paid: 'received', pending: 'started, not confirmed'})[x.status] || x.status}.`);
  if (!d || !d.programmes.length) return out.concat('They have no programme place yet. They can apply on [Programmes](#programmes).').join('\n');
  if (d.rules_pending) out.push('They have not yet accepted the Student Rules on [Rules](#rules).');
  for (const p of d.programmes.slice(0, 4)) {
    const lines = [`## ${p.title}: ${({active: 'studying', completed: 'graduated', pending_payment: 'waiting for payment'})[p.status] || p.status}`];
    if (p.run_label) lines.push(`Intake: ${p.run_label}.`);
    lines.push(`Courses done: ${p.progress.done} of ${p.progress.total}.${p.pace ? ' Pace: ' + p.pace.state.replace('_', ' ') + '.' : ''}`);
    if (p.next_action) lines.push(`Next step: ${p.next_action.text}${p.next_action.by ? ' (finish by ' + p.next_action.by + ')' : ''}${p.next_action.href ? ' Link: ' + p.next_action.href : ''}`);
    const todo = p.courses.filter(c => !c.done).slice(0, 3).map(c => `${c.title}${c.target ? ' (finish by ' + c.target + ')' : ''}`);
    if (todo.length) lines.push(`Courses still to do: ${todo.join('; ')}.`);
    if (p.exams_open.length) lines.push(`Exams waiting: ${p.exams_open.slice(0, 5).join('; ')}.`);
    if (p.assignments_todo) lines.push(`Assignments to do: ${p.assignments_todo}. Waiting for marking: ${p.assignments_waiting}.`);
    if (p.balance > 0) lines.push(`Fee still to pay: $${p.balance}.`);
    if (p.probation) lines.push('They are on academic probation.');
    if (p.latest_results.length) lines.push(`Latest results: ${p.latest_results.map(x => `${x.title} ${x.grade}`).join('; ')}.`);
    const left = p.graduation && !p.graduation.graduated ? p.graduation.requirements.filter(x => !x.met).map(x => x.label) : [];
    if (left.length) lines.push(`Still needed to graduate: ${left.join('; ')}.`);
    if (p.graduation && p.graduation.graduated) lines.push(`They have graduated. Certificate: #certificate/${p.enrollment_id}`);
    // learning checks: where they are in the current course
    const prog = get('SELECT * FROM programs WHERE id=(SELECT program_id FROM enrollments WHERE id=?)', p.enrollment_id), enr = get('SELECT * FROM enrollments WHERE id=?', p.enrollment_id);
    if (p.status === 'active' && lcOn(prog)) {
      const c = p.courses.find(x => !x.done), mod = c && get('SELECT * FROM modules WHERE id=?', c.id);
      if (mod) {
        const k = courseChecks(enr, mod), nx = k.handouts.find(h => !h.read || !h.response);
        lines.push(`Learning checks in ${mod.title}: ${k.finished} of ${k.total} handouts read, ${k.responses} daily responses sent.${nx ? ` Next handout: ${nx.title}, ${nx.opened ? 'in progress (link #handout/' + nx.id + ')' : nx.can_open ? 'ready to open (link #handout/' + nx.id + ')' : 'locked: ' + nx.why}.` : ''}${k.all_in ? ` Quiz open. Reflection: ${k.reflection ? k.reflection.status.replace('_', ' ') : 'not sent yet'}.` : ''}`);
      }
    }
    lines.push(`Course page: #course/${p.enrollment_id}`);
    out.push(lines.join('\n'));
  }
  return out.join('\n');
}

// the built-in reply when there is no AI or it failed
// a question about the content of a lesson or the Bible, or a request for answers: not the assistant's work
const BOOKS = 'genesis|exodus|leviticus|numbers|deuteronomy|joshua|judges|ruth|samuel|kings|chronicles|ezra|nehemiah|esther|job|psalms?|proverbs|ecclesiastes|isaiah|jeremiah|lamentations|ezekiel|daniel|hosea|joel|amos|obadiah|jonah|micah|nahum|habakkuk|zephaniah|haggai|zechariah|malachi|matthew|mark|luke|john|acts|romans|corinthians|galatians|ephesians|philippians|colossians|thessalonians|timothy|titus|philemon|hebrews|james|peter|jude|revelation';
export const lessonQuestion = q => new RegExp(`\\b(${BOOKS})\\s+\\d+(:\\d+)?`, 'i').test(q)
  || /\b(bible|scripture|verse|jesus|christ|holy spirit|salvation|sin|faith|tithe|tithing|prayer|pray|holiness|anointing)\b/i.test(q) && !/\b(rules?|policy|faith statement|statement of faith|page)\b/i.test(q)
  || /\b(answers?|solution|correct option|right option)\b[^.?]*\b(checkpoint|quiz|exam|test|question|assignment|handout)\b/i.test(q)
  || /\b(explain|summari[sz]e|meaning of|what does)\b[^.?]*\b(handout|lesson|lecture|passage|topic|chapter)\b/i.test(q)
  || /\b(write|do)\b[^.?]*\b(my )?(daily response|reflection|assignment)\b(?! .*\b(how|where|when)\b)/i.test(q) && !/\b(how|where|when|can i)\b/i.test(q);
// the reply without AI: {a, more} where more are "Did you mean" questions to tap
function builtIn(q, u) {
  const t = smallTalk(q); if (t) return t;
  if (lessonQuestion(q)) return {a: LESSON_TOPIC};
  const rec = recommend(q); if (rec) return rec;
  if (u && u.role === 'student' && /\b(next|what (should|do) i do|todo|to do)\b/i.test(q)) {
    let d; try { d = dashboardFor(u.id); } catch {}
    const p = d && d.programmes.find(x => x.next_action);
    if (p) return {a: `Your next step in **${p.title}**:\n\n${p.next_action.text}${p.next_action.href ? `\n\n[Open it here](${p.next_action.href})` : ''}${p.run && p.run.state === 'before' ? `\n\nUntil then:\n1. Read and accept the [Student Rules](#rules).\n2. Check your details on [Profile](#profile).\n3. On the first day, open your [Dashboard](#dashboard) to start.` : ''}`};
  }
  // when will I graduate: from the student's own intake and progress
  if (u && u.role === 'student' && /\b(graduat\w*|finish|complete|how long|end)\b/i.test(q) && !/\b(course|handout|quiz|exam) \d/i.test(q)) {
    let d; try { d = dashboardFor(u.id); } catch {}
    const ps = d ? d.programmes.filter(x => x.status === 'active' || x.status === 'pending_payment') : [];
    if (ps.length) return {a: ps.map(p => `**${p.title}**\n\n${p.status === 'pending_payment' ? '1. Pay your tuition to confirm your place. See your [Dashboard](#dashboard).\n2. ' : '1. '}${p.run_label ? `Your intake runs from **${p.run_label.replace(' to ', '** to **')}**. That is 21 days.` : 'Your intake dates are on your [Dashboard](#dashboard).'}\n${p.status === 'pending_payment' ? '3' : '2'}. You have finished **${p.progress.done} of ${p.progress.total}** courses. Finish them all before your intake ends.\n${p.status === 'pending_payment' ? '4' : '3'}. Then do the other steps in [Graduation requirements](#page/graduation-requirements).`).join('\n\n')};
  }
  const f = factAnswer(q); if (f) return {a: f};
  const m = matches(q);
  if (sure(m)) return {a: `**${m[0].it.q}**\n\n${m[0].it.a}`};
  const seen = new Set(), more = m.filter(x => x.cover >= 0.35 && !seen.has(x.it.q) && seen.add(x.it.q)).slice(0, 3).map(x => x.it.q);
  if (more.length) return {missed: 1, a: 'I am not sure what you mean. Did you mean one of these? Tap one, ask in other words, or send your question to the school.', more, handover: q};
  return {missed: 1, a: 'Sorry, I do not have an answer for that.\n\nPress **Send this to the school** and a person will reply by email. Or look on [Help](#help) for common questions.\n\nI can only help with Church Workers Academy and this website.', handover: q};
}

export default function assistantRoutes(r) {
  r('GET', 'assist', null, c => ({on: assistOn(), ai: aiReady(), suggestions: SUGGEST[roleOf(c.u)], visitor: !c.u, visitor_ok: LIMITS().visitor > 0,
    send: !!c.u || !process.env.TURNSTILE_SECRET})); // a visitor sends from the Contact page when the human check is on

  r('POST', 'assist', null, async c => {
    if (!assistOn()) bad('The help assistant is switched off.', 404);
    const q = v(c.b.q, 600); if (q.length < 2) bad('Type your question');
    const L = LIMITS(), who = c.u ? 'u' + c.u.id : 'ip' + c.ip;
    if (!c.u && !L.visitor) bad('Please sign in to use the help assistant.', 403);
    if (!hit('as:' + who, c.u ? L.student : L.visitor, 86400e3) || !hit('as:m:' + who, 8, 60e3)) bad('You have asked a lot of questions today. Please try again tomorrow, or see Help.', 429);
    // the conversation so far, as the browser holds it: user and assistant turns in order, short
    const hist = [], raw = Array.isArray(c.b.history) ? c.b.history.slice(-8) : [];
    for (const h of raw) {
      const role = h && h.role === 'assistant' ? 'assistant' : h && h.role === 'user' ? 'user' : null, text = v(h && h.text, 1500);
      if (!role || !text || (hist.length ? hist[hist.length - 1].role === role : role !== 'user')) { hist.length = 0; break; }
      hist.push({role, text});
    }
    if (hist.length && hist[hist.length - 1].role !== 'assistant') hist.pop();
    let a = '', src = 'local', more, handover = '', missed = 0;
    if (aiReady() && hit('as:all', L.all, 86400e3)) {
      try { const x = await askAI({question: q, history: hist, personal: personalFor(c.u, c.b.page)}); a = x.text; more = x.more; handover = x.handover; missed = x.answered ? 0 : 1; src = 'ai'; }
      catch (e) { console.error('assistant:', e.message); }
    }
    if (!a) ({a, more, handover = '', missed = 0} = builtIn(q, c.u));
    if (!c.u && a === LESSON_TOPIC) { a = LESSON_VISITOR; more = ['What will I learn in the free course?', 'Which programme is right for me?']; }
    const id = Number(run('INSERT INTO assist_log(user_id,who,q,a,src,missed) VALUES(?,?,?,?,?,?)', c.u ? c.u.id : null, c.u ? '' : sha('as' + c.ip).slice(0, 12), q, a, src, missed).lastInsertRowid);
    if (Math.random() < 0.02) run("DELETE FROM assist_log WHERE created < datetime('now','-90 days')");
    return {id, a, src, ...(more && more.length ? {more} : {}), ...(handover ? {handover: handover.trim() || ' '} : {})};
  });

  // "Did this help?" under an answer: only the person who asked can say
  const mine = (c, id) => get('SELECT * FROM assist_log WHERE id=? AND ' + (c.u ? 'user_id=?' : 'user_id IS NULL AND who=?'), Number(id) || 0, c.u ? c.u.id : sha('as' + c.ip).slice(0, 12));
  r('POST', 'assist/rate', null, c => { const l = mine(c, c.b.id) || bad('Not found', 404); run('UPDATE assist_log SET rating=? WHERE id=?', c.b.up ? 1 : -1, l.id); return {ok: true}; });

  // the person passes the matter to the school, in words they have seen and may change. It lands in the Inbox.
  r('POST', 'assist/send', null, c => {
    if (!assistOn()) bad('The help assistant is switched off.', 404);
    if (!c.u && process.env.TURNSTILE_SECRET) bad('Please write to us on the Contact page.', 403);
    throttle('ass:' + (c.u ? 'u' + c.u.id : c.ip), 5, 3600e3); if (!c.u) botCheck(c);
    const body = v(c.b.body, 2000), me = c.u ? get('SELECT name,email FROM users WHERE id=?', c.u.id) : {name: v(c.b.name, 100), email: v(c.b.email, 200).toLowerCase()};
    if (body.length < 5) bad('Write your message to the school'); if (!me.name || !isEmail(me.email)) bad('Your name and email are needed, so the school can reply');
    if (!hit('ass:*', 100, 3600e3)) bad('We are receiving a lot of messages right now. Please try again in an hour, or email us directly.', 429);
    const l = c.b.id ? mine(c, c.b.id) : null;
    run('INSERT INTO messages(name,email,body) VALUES(?,?,?)', me.name, me.email, `FROM THE HELP ASSISTANT${c.u ? ' (signed in)' : ''}\n${body}${l && l.q.trim() !== body.trim() ? `\n\nWhat they asked the assistant: ${l.q}` : ''}`);
    for (const a of all("SELECT id,name,email FROM users WHERE role='admin' AND active=1")) notify(a, 'A message from the help assistant', `${me.name} (${me.email}) asked the help assistant to pass this to the school:\n\n${body}`, {text: 'Open the inbox', url: BASE + '/#inbox'});
    if (mailOk(me.email)) notify(me, 'We received your message', `Thank you for writing to Church Workers Academy. A person at the school will read your message and reply to this email address.\n\nIf you did not write to us, you can ignore this email.`);
    return {ok: true};
  });

  r('GET', 'admin/assist', ADMIN, c => {
    const L = LIMITS(), onlyMissed = c.q.show === 'missed';
    return {up: get('SELECT COUNT(*) n FROM assist_log WHERE rating=1').n, down: get('SELECT COUNT(*) n FROM assist_log WHERE rating=-1').n, on: assistOn(), ai: setting('assist_ai', '1') === '1', key: !!process.env.ANTHROPIC_API_KEY, model: process.env.ASSIST_MODEL || 'claude-opus-5-6', daily: L.student, visitor_daily: L.visitor, all_daily: L.all,
      today: get("SELECT COUNT(*) n, SUM(src='ai') ai FROM assist_log WHERE created >= date('now')"),
      week: get("SELECT COUNT(*) n FROM assist_log WHERE created >= datetime('now','-7 days')").n,
      missed: get('SELECT COUNT(*) n FROM assist_log WHERE missed=1 OR rating=-1').n, show: onlyMissed ? 'missed' : 'all',
      items: all(`SELECT l.id,l.q,l.a,l.src,l.created,l.missed,l.rating,u.name,u.role FROM assist_log l LEFT JOIN users u ON u.id=l.user_id WHERE (l.missed>=? OR l.rating=-1) ORDER BY l.id DESC LIMIT ?`, onlyMissed ? 1 : 0, onlyMissed ? 500 : 100)};
  });
  r('PUT', 'admin/assist', ADMIN, c => {
    const b = c.b || {};
    setSetting('assist_on', b.on ? '1' : '0'); setSetting('assist_ai', b.ai ? '1' : '0');
    setSetting('assist_daily', intOr(b.daily, 40, 1, 500)); setSetting('assist_visitor_daily', intOr(b.visitor_daily, 10, 0, 200)); setSetting('assist_all_daily', intOr(b.all_daily, 3000, 10, 100000));
    forgetKnowledge(); audit(c.u.id, 'assist-settings', '', JSON.stringify(b).slice(0, 300)); return {ok: true};
  });
}

export {personalFor, builtIn};
