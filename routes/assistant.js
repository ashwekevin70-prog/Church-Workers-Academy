// The help assistant's routes: ask a question, and the admin's settings and list of recent questions.
// The rules and the knowledge live in lib/assistant.js.
import {get, all, run} from '../lib/db.js';
import {bad, v, setting, setSetting, hit, intOr, audit, sha, callName} from '../lib/core.js';
import {assistOn, aiReady, LIMITS, askAI, localAnswer, forgetKnowledge} from '../lib/assistant.js';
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
function personalFor(u) {
  const out = [`# The person asking\nToday is ${todayISO()}.`];
  if (!u) return out.concat('They are not signed in (a visitor or applicant). They have no student details here. To see their own progress they must sign in on [Student portal](#login).').join('\n');
  if (u.role !== 'student') return out.concat(`They are signed in as staff (${u.role}), named ${callName(u)}. Staff screens: Learning checks (#lcadmin) to mark daily responses and reflections and see flags; Programmes (#manage) to edit courses, where each course has "Handouts and checkpoints" when learning checks are on; Grading (#grading) for assignments; Questions (#questions) for student questions; Exams (#exams).`).join('\n');
  let d; try { d = dashboardFor(u.id); } catch { d = null; }
  out.push(`Signed-in student: ${callName(u)}${d && d.student_no ? ', student number ' + d.student_no : ''}.`);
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
function builtIn(q, u) {
  if (u && u.role === 'student' && /\b(next|what (should|do) i do|todo|to do)\b/i.test(q)) {
    let d; try { d = dashboardFor(u.id); } catch {}
    const p = d && d.programmes.find(x => x.next_action);
    if (p) return `${p.title}: ${p.next_action.text}${p.next_action.href ? ` [Open it](${p.next_action.href})` : ''}`;
  }
  const a = localAnswer(q);
  return a ? `This may help: **${a.q}**\n\n${a.a}` : `I am not sure about that. Try [Help](#help), or [contact us](#contact) and the school will reply. I can only help with Church Workers Academy and its portal.`;
}

export default function assistantRoutes(r) {
  r('GET', 'assist', null, c => ({on: assistOn(), ai: aiReady(), suggestions: SUGGEST[roleOf(c.u)], visitor: !c.u, visitor_ok: LIMITS().visitor > 0}));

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
    let a = '', src = 'local';
    if (aiReady() && hit('as:all', L.all, 86400e3)) {
      try { a = (await askAI({question: q, history: hist, personal: personalFor(c.u)})).text; src = 'ai'; }
      catch (e) { console.error('assistant:', e.message); }
    }
    if (!a) a = builtIn(q, c.u);
    run('INSERT INTO assist_log(user_id,who,q,a,src) VALUES(?,?,?,?,?)', c.u ? c.u.id : null, c.u ? '' : sha('as' + c.ip).slice(0, 12), q, a, src);
    if (Math.random() < 0.02) run("DELETE FROM assist_log WHERE created < datetime('now','-90 days')");
    return {a, src};
  });

  r('GET', 'admin/assist', ADMIN, () => {
    const L = LIMITS();
    return {on: assistOn(), ai: setting('assist_ai', '1') === '1', key: !!process.env.ANTHROPIC_API_KEY, model: process.env.ASSIST_MODEL || 'claude-opus-5-6', daily: L.student, visitor_daily: L.visitor, all_daily: L.all,
      today: get("SELECT COUNT(*) n, SUM(src='ai') ai FROM assist_log WHERE created >= date('now')"),
      week: get("SELECT COUNT(*) n FROM assist_log WHERE created >= datetime('now','-7 days')").n,
      items: all('SELECT l.id,l.q,l.a,l.src,l.created,u.name,u.role FROM assist_log l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT 100')};
  });
  r('PUT', 'admin/assist', ADMIN, c => {
    const b = c.b || {};
    setSetting('assist_on', b.on ? '1' : '0'); setSetting('assist_ai', b.ai ? '1' : '0');
    setSetting('assist_daily', intOr(b.daily, 40, 1, 500)); setSetting('assist_visitor_daily', intOr(b.visitor_daily, 10, 0, 200)); setSetting('assist_all_daily', intOr(b.all_daily, 3000, 10, 100000));
    forgetKnowledge(); audit(c.u.id, 'assist-settings', '', JSON.stringify(b).slice(0, 300)); return {ok: true};
  });
}

export {personalFor, builtIn};
