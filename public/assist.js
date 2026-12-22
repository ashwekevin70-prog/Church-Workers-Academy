// The help assistant: a small "Ask" button on every page that opens a chat box. It answers questions about the Academy,
// its portal and the student's own progress, and points to the right screen. The admin settings page is here too.
(() => {
'use strict';
const {P, A, F, ST, esc, md, api, view, toast, chk, fld, table, render} = window.CWA;
const $ = s => document.querySelector(s), U = () => window.CWA.user();
const S = {open: false, busy: false, msgs: [], cfg: null};
const KEY = 'cwa-assist';
const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(S.msgs.slice(-20))); } catch {} };
try { S.msgs = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch { S.msgs = []; }

async function boot() {
  try { S.cfg = await api('assist'); } catch { return; }
  if (!S.cfg.on || (S.cfg.visitor && !S.cfg.visitor_ok)) return;
  const b = document.createElement('button');
  b.id = 'askbtn'; b.type = 'button'; b.setAttribute('aria-haspopup', 'dialog'); b.setAttribute('aria-controls', 'askbox');
  b.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path fill="currentColor" d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 4v-4H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm3 6.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm5 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zm5 0a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"/></svg><span>Ask</span>';
  b.addEventListener('click', () => toggle(true));
  document.body.appendChild(b);
}
function toggle(on) {
  S.open = on; let box = $('#askbox');
  if (!on) { if (box) box.remove(); const b = $('#askbtn'); if (b) { b.hidden = false; b.focus(); } return; }
  if (!box) {
    box = document.createElement('section'); box.id = 'askbox'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Help assistant');
    box.innerHTML = `<header><div><b>Ask the Academy</b><span class="small">Questions about your courses, the portal, admissions and fees</span></div><button type="button" class="askx" data-act="askclose" aria-label="Close the help assistant">&times;</button></header>
<div class="asklog" id="asklog" aria-live="polite"></div>
<form id="askform" autocomplete="off"><label class="sr" for="askq">Your question</label><textarea id="askq" rows="1" maxlength="600" placeholder="Type your question" required></textarea><button class="btn sm" id="asksend">Send</button></form>
<p class="askfoot small">${S.cfg.ai ? 'Answers are written by AI from the school\u2019s own pages. Check important details on the page it links to.' : 'Answers come from the school\u2019s Help pages.'} <a href="#help">Help</a> | <a href="#contact">Contact us</a>${S.msgs.length ? ' | <button type="button" class="linkbtn" data-act="askclear">Start again</button>' : ''}</p>`;
    document.body.appendChild(box);
    $('#askform').addEventListener('submit', e => { e.preventDefault(); send($('#askq').value); });
    $('#askq').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(e.target.value); } });
    box.addEventListener('keydown', e => { if (e.key === 'Escape') toggle(false); });
    box.addEventListener('click', e => { const a = e.target.closest('a[href^="#"]'); if (a && window.matchMedia('(max-width: 640px)').matches) toggle(false); });
  }
  $('#askbtn').hidden = true; draw(); $('#askq').focus();
}
function draw() {
  const log = $('#asklog'); if (!log) return;
  const name = U() ? (U().known_as || String(U().name || '').split(' ')[0]) : '';
  let h = `<div class="msg bot">${md(`Hello${name ? ' ' + name : ''}. I can help with ${U() && U().role === 'student' ? 'your courses, what to do next, ' : ''}admissions, fees, exams, certificates and where to find things on this site. What would you like to know?`)}</div>`;
  h += S.msgs.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'bot'}">${m.role === 'user' ? esc(m.text).replace(/\n/g, '<br>') : md(m.text)}</div>`).join('');
  const last = S.msgs[S.msgs.length - 1];
  if (!S.busy && last && last.more) h += `<div class="asksug">${last.more.map(s => `<button type="button" data-act="asksug">${esc(s)}</button>`).join('')}</div>`;
  if (S.busy) h += '<div class="msg bot typing" aria-label="Writing an answer"><i></i><i></i><i></i></div>';
  else if (!S.msgs.length) h += `<div class="asksug">${S.cfg.suggestions.map(s => `<button type="button" data-act="asksug">${esc(s)}</button>`).join('')}</div>`;
  log.innerHTML = h; log.scrollTop = log.scrollHeight;
}
async function send(q) {
  q = String(q || '').trim(); if (!q || S.busy) return;
  const history = S.msgs.slice(-8); S.msgs.push({role: 'user', text: q}); S.busy = true; $('#askq').value = ''; draw();
  try { const r = await api('assist', 'POST', {q, history}); S.msgs.push({role: 'assistant', text: r.a, ...(r.more ? {more: r.more.slice(0, 3)} : {})}); }
  catch (x) { S.msgs.push({role: 'assistant', text: x.message || 'Something went wrong. Please try again, or see [Help](#help).'}); }
  S.busy = false; save(); draw(); const i = $('#askq'); if (i) i.focus();
}
A.askclose = () => toggle(false);
A.asksug = t => send(t.textContent);
A.askclear = () => { S.msgs = []; save(); const b = $('#askbox'); if (b) b.remove(); toggle(true); };
// a fresh conversation for a different person
window.addEventListener('hashchange', () => { const id = U() ? U().id : 0; if (S.who !== undefined && S.who !== id) { S.msgs = []; save(); } S.who = id; });
document.addEventListener('DOMContentLoaded', boot);
if (document.readyState !== 'loading') boot();

// ---------- admin: settings and the questions people ask ----------
P.assistadmin = async () => {
  const missed = ST.asShow === 'missed', d = await api('admin/assist' + (missed ? '?show=missed' : ''));
  view(`<h1>Help assistant</h1><p class="muted">The Ask button on every page. It answers only questions about the Academy, from the school\u2019s own pages, the programmes, a guide to the portal, and the student\u2019s own progress.</p>
<div class="grid g2"><div class="card stat"><b>${d.today.n || 0}</b><span class="muted small">questions today${d.today.ai ? `, ${d.today.ai} answered by AI` : ''}</span></div><div class="card stat"><b>${d.week}</b><span class="muted small">questions in the last 7 days</span></div></div>
${d.key ? '' : '<div class="note">No AI key is set, so answers come from the Help questions and the built-in portal guide. For full answers, add ANTHROPIC_API_KEY in GitHub Secrets and run the deploy again.</div>'}

<h2>Questions people ask</h2>
<div class="chips" role="group" aria-label="Which questions to show"><button class="${missed ? '' : 'on'}" aria-pressed="${!missed}" data-act="asshow" data-v="all">All questions</button><button class="${missed ? 'on' : ''}" aria-pressed="${missed}" data-act="asshow" data-v="missed">Not answered (${d.missed})</button></div>
<p class="small muted">${missed ? 'These are the questions the assistant could not answer. To fix one, add it to the FAQ page in Content: write the question as a line that starts with "## ", and the answer below it. The assistant uses it straight away.' : 'The last 100 questions. Use them to see what people need. Kept for 90 days.'}</p>
${d.items.length ? table(['When', 'Who', 'Question', 'Answer'], d.items.map(x => [esc(String(x.created).slice(0, 16)), x.name ? esc(x.name) + (x.role !== 'student' ? ` (${esc(x.role)})` : '') : 'Visitor', esc(x.q) + (x.missed && !missed ? ' <span class="tag">Not answered</span>' : ''), `<details><summary class="small">${x.src === 'ai' ? 'AI' : 'Built-in'}</summary><div class="small">${md(x.a)}</div></details>`])) : `<p class="muted">${missed ? 'No unanswered questions. Well done.' : 'No questions yet.'}</p>`}
<form class="card" data-form="assistset"><h3>Settings</h3>${chk('on', 'Show the Ask button', d.on)}${d.key ? chk('ai', `Use AI for answers (${esc(d.model)}). Questions are sent to Anthropic.`, d.ai) : ''}
${fld('daily', 'Questions each signed-in person may ask a day', {type: 'number', val: d.daily})}${fld('visitor_daily', 'Questions each visitor may ask a day (0 means visitors must sign in)', {type: 'number', val: d.visitor_daily})}${fld('all_daily', 'AI answers for the whole school each day (after this the built-in answers are used)', {type: 'number', val: d.all_daily})}
<p><button class="btn">Save</button></p></form>`);
};
A.asshow = t => { ST.asShow = t.dataset.v; render(); };
F.assistset = async d => { await api('admin/assist', 'PUT', d); toast('Saved.'); render(); };
})();
