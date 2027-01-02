// Learning checks: handouts read in sections with checkpoint questions, the daily response, the timed scenario quiz,
// the voice or written reflection at the end of each course, the Pastor's view, and the staff screens for all of it.
(() => {
'use strict';
const {P, A, F, esc, fdate, md, api, view, toast, modal, closeModal, fld, sel, chk, go, tag, table, render} = window.CWA;
const $ = s => document.querySelector(s), U = () => window.CWA.user();
const S = {};
const plural = (n, w) => `${n} ${w}${n == 1 ? '' : 's'}`;
// Days open at 5:00 a.m. Lagos time (04:00 UTC). A student in another zone is shown what that is where they are.
const myTime = s => String(s || '').replace(/(tomorrow )?at 5:00 a\.m\. Lagos time/, m => { const d = new Date(); d.setUTCHours(4, 0, 0, 0); return d.getTimezoneOffset() === -60 ? m : `${m.replace('tomorrow ', '')} (${d.toLocaleTimeString([], {hour: 'numeric', minute: '2-digit'})} where you are)`; });
const words = s => (String(s || '').trim().match(/\S+/g) || []).length;
const secs = n => n >= 60 ? `${Math.floor(n / 60)} min ${n % 60} s` : `${n} s`;
const mins = m => m < 1 ? 'under a minute' : `${Math.round(m)} min`;
const when = d => d ? new Date(d).toLocaleString('en-GB', {day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'}) : '';
const STATUS = {pending: ['Waiting for tutor', 'amber'], done: ['Done', 'green'], not_done: ['Not done: please redo', 'red']};
const stTag = s => s ? `<span class="tag ${STATUS[s][1]}">${STATUS[s][0]}</span>` : '';
const wrap = (name, fn) => { const old = P[name]; P[name] = async (...a) => { await old(...a); try { await fn(...a); } catch (x) { console.error(x); } }; };

// ================= the student: the course page =================
wrap('course', async id => {
  const eid = String(id).split('/')[0], c = (window.CWA.ST && window.CWA.ST.courses || []).find(x => x.id == eid) || (await api('learn/courses')).find(x => x.id == eid);
  if (!c || !c.modules) return;
  // the quiz button waits until every handout and daily response of the course is in
  for (const m of c.modules) {
    const b = document.querySelector(`button[data-act="quiz"][data-id="${m.id}"]`);
    if (b && m.quiz_locked) b.outerHTML = `<span class="small muted">${esc(m.quiz_locked)}</span>`;
    else if (b && m.timed) b.insertAdjacentHTML('afterend', ` <span class="small muted">${plural(m.quiz_count, 'question')}${m.quiz_written ? ` and ${m.quiz_written} short written answers` : ''}${m.quiz_minutes ? `, ${m.quiz_minutes} minutes` : ''}. Questions are drawn at random.${m.quiz_pending ? ' <b>Your written answers are with your tutor. Your result shows here when they are marked.</b>' : ''}</span>`);
  }
  if (!c.lc) return;
  const how = $('#howto');
  const L0 = (c.modules.find(m => m.lc) || {}).lc || {};
  if (how && c.status === 'active') how.innerHTML = (`<details class="howto"><summary>How each course works</summary><p class="small">Each course is taught in handouts. Read each handout section by section and answer the checkpoint questions. At the end, write your daily response${L0.min_words ? ` (at least ${L0.min_words} words)` : ''}. The next handout opens when your response is in.${L0.reflect === false ? " When a course's handouts are done, take its exam." : " When a course's handouts are done, take the quiz and send your reflection."}${L0.window_end ? ` Everything closes at the end of ${fdate(L0.window_end)}.` : ''}</p></details><p class="small toollinks"><a href="#myrecord/${c.id}">My learning record</a> <span class="sep">|</span> <button class="linkbtn" data-act="lcpastor" data-id="${c.id}">Share my progress with my Pastor</button></p>`);
  for (const m of c.modules) {
    const box = document.querySelector(`details.mod[data-id="${m.id}"] .in`); if (!box || !m.lc) continue;
    const l = m.lc, next = l.handouts.find(x => !x.read || !x.response);
    let h = `<div class="card substep" style="margin:10px 0"><h4><span class="n">1</span> Read the handouts</h4><p class="small muted">${l.finished} of ${l.total} read, ${l.responses} of ${l.total} daily responses sent.</p>`;
    if (l.closed) h += `<p class="small err">Your study days ended on ${fdate(l.window_end)}. The handouts and exam are closed. What you finished is kept. If you need more time, <a href="#contact">contact the school</a>.</p>`;
    if (!l.total) h += `<p class="small muted">This course has no handouts in sections yet. Study the lesson notes and materials below${l.reflect === false ? '' : ', then send your reflection when you finish'}.</p>`;
    h += `<ol class="lclist">${l.handouts.map(x => {
      const st = x.read && x.response ? `<span class="tag green">Done</span>${x.response === 'not_done' ? ' <span class="tag red">Redo response</span>' : ''}` : x.opened ? '<span class="tag amber">In progress</span>' : x.can_open ? '<span class="tag">Ready</span>' : '<span class="tag">Locked</span>';
      const btn = x.opened || x.can_open ? `<a class="btn sm ${x.read && x.response ? 'alt' : ''}" href="#handout/${x.id}">${x.opened ? (x.read && x.response ? 'Read again' : 'Continue') : 'Open'}</a>` : '';
      return `<li><div class="row sp"><span>${esc(x.title)} ${st}</span>${btn}</div>${!x.opened && !x.can_open && x === next ? `<p class="small muted">${esc(myTime(x.why))}</p>` : ''}</li>`;
    }).join('')}</ol></div>`;
    if (l.reflect !== false) h += reflectionBox(m, c);
    if (m.project && /^CHL 235 /.test(m.title)) h += `<div class="card substep" style="margin:10px 0"><h4>Your capstone page</h4><p class="small">Write your Proposal and send it to your Pastor by Day 2, then your Design Page and your Halfway Page. Keep your log. Upload your recording, and book your defence.</p><p><a class="btn" href="#practicum/${c.id}">Open my capstone</a></p></div>`;
    else if (m.project) h += `<div class="card substep" style="margin:10px 0"><h4>Your practicum page</h4><p class="small">Write your Project Brief and send it to your supervisor for approval by Day 3. Keep your Practicum Log. Upload your recorded presentation.</p><p><a class="btn" href="#practicum/${c.id}">Open my practicum</a></p></div>`;
    const exam = box.querySelector('.card'); if (exam) exam.insertAdjacentHTML('beforebegin', h); else box.insertAdjacentHTML('afterbegin', h);
  }
});
function reflectionBox(m, c) {
  const l = m.lc, r = l.reflection;
  let h = `<div class="card substep" style="margin:10px 0"><h4><span class="n">2</span> Send your reflection</h4><p class="small"><b>${esc(l.reflect_prompt)}</b></p>`;
  if (r) h += `<p class="small">Sent ${fdate(r.created)}: ${r.kind === 'voice' ? `voice note, ${secs(r.seconds)}` : `written, ${r.words} words`} ${stTag(r.status)}</p>${r.note ? `<p class="small"><b>Your tutor:</b> ${esc(r.note)}</p>` : ''}`;
  if (c.status !== 'active' || (r && r.status !== 'not_done' && r.status !== 'pending')) return h + '</div>';
  if (!l.all_in) return h + `<p class="small muted">You can send it when every handout of this course is read and each daily response is in.</p></div>`;
  return h + `<p class="small muted">Record a voice note of 2 to 3 minutes (at least ${Math.round(l.voice_min)} seconds), or write at least ${l.written_words} words instead.${r ? ' Sending again replaces what you sent.' : ''}</p><p class="row"><button class="btn sm" data-act="lcrec" data-id="${m.id}">Record a voice note</button><button class="btn alt sm" data-act="lcwrite" data-id="${m.id}">Write it instead</button></p></div>`;
}
const findMod = id => { for (const c of (window.CWA.ST && window.CWA.ST.courses) || []) for (const m of c.modules || []) if (m.id == id) return m; };

// ================= the student: reading a handout =================
P.handout = async id => {
  if (!U()) { location.hash = 'login'; return; }
  if (U().role !== 'student') return P.lcview(id); // staff read the whole handout, with its answers
  let h; try { h = await api('lc/handout/' + id); } catch (x) { return view(`<p><a href="#dashboard">&larr; Dashboard</a></p><div class="card"><p>${esc(x.message)}</p></div>`); }
  showHandout(h);
};
// the top of every handout, as in the printed handouts: the school logo, then a blue band with the school, programme,
// course, session and handout number
function handoutHead(h) {
  const cfg = (window.CWA.cfg && window.CWA.cfg()) || {}, site = (cfg.site && cfg.site.name) || 'Church Workers Academy';
  const logo = cfg.has_logo ? `/api/brand/logo?v=${esc(cfg.brand_ver || 0)}` : '/logo.png';
  return `<header class="hhead"><img src="${logo}" alt="" class="hlogo2"><div class="hband"><b>${esc(site.toUpperCase())}</b>${h.programme ? `<span>${esc(h.programme)}</span>` : ''}<span>${esc(h.module_title)}</span>${h.sessions ? `<span>Session ${h.session} of ${h.sessions}</span>` : ''}${/^Capstone Guide/.test(h.title) ? `<span>${esc(h.title.split(':')[0])}</span>` : h.number ? `<span>Handout ${h.number}</span>` : ''}<span>${esc(location.host || 'churchworkersacademy.com')}</span></div></header>`;
}
function showHandout(h) {
  const secs = h.sections.map((s, i) => `<section class="card lcsec" id="sec${i + 1}"><p class="small muted">Section ${i + 1} of ${h.total_sections}</p>${md(window.CWA.airy ? window.CWA.airy(s.body) : s.body)}</section>`).join('');
  const cps = h.waiting.map(x => `<form class="card lccp" data-form="lccp" data-id="${x.id}"><p class="small muted">Checkpoint</p><p><b>${esc(x.q)}</b></p>${x.kind === 'choice' ? x.options.map((o, k) => `<label class="chk"><input type="radio" name="answer" value="${k}" required> <span>${esc(o)}</span></label>`).join('') : fld('answer', 'Your answer', {area: 1, rows: 3, req: 1})}${x.tried ? '<p class="small err">Not quite. Read the section again and try once more.</p>' : ''}<p><button class="btn sm">Answer and continue</button></p></form>`).join('');
  let end = '';
  if (h.done_reading) {
    const r = h.response;
    if (r && r.status !== 'not_done') end = `<div class="card"><h3>Your daily response</h3><p class="small muted">${esc(h.reflect_q)}</p><div class="small" style="white-space:pre-wrap">${esc(r.body)}</div><p class="small">${plural(r.words, 'word')}, sent ${when(r.created)} ${stTag(r.status)}</p>${replyList(r.replies)}</div>`;
    else if (!h.review) end = `<form class="card" data-form="lcresp" data-id="${h.id}"><h3>Daily response</h3>${r && r.note ? `<p class="small err"><b>Your tutor asked you to redo this:</b> ${esc(r.note)}</p>` : ''}<p><b>${esc(h.reflect_q)}</b></p>${fld('body', `Your response (at least ${h.min_words} words)`, {area: 1, rows: 8, req: 1, val: r ? r.body : ''})}<p class="small muted" id="lcwc">0 words</p><p><button class="btn">Send my response</button></p></form>`;
    if (r && r.status !== 'not_done' && h.next) end += h.next.ok ? `<p><a class="btn" href="#handout/${h.next.id}">Next handout: ${esc(h.next.title)}</a></p>` : `<div class="note">${esc(myTime(h.next.why))}</div>`;
    else if (r && !h.next) end += '<div class="note">This was the last handout of the programme.</div>';
  }
  const reps = (h.replies || []).length ? `<div class="card"><h3>Replies to your checkpoint answers</h3>${h.replies.map(a => `<p class="small"><b>${esc(a.q)}</b></p><div class="small muted" style="white-space:pre-wrap">${esc(a.answer)}</div>${replyList(a.replies)}`).join('')}</div>` : '';
  view(`<p><a href="#course/${h.enrollment_id}/${h.module_id}">&larr; Back to the course</a></p>${handoutHead(h)}<h1 class="htitle">${esc(h.title)}</h1>${h.review ? '' : `<div class="prog"><i style="width:${Math.round(h.sections.length / h.total_sections * 100)}%"></i></div><p class="small muted">${h.sections.length} of ${h.total_sections} sections open. ${h.checkpoints ? `${h.answered} of ${h.checkpoints} checkpoints answered.` : ''}</p>`}${secs}${cps}${reps}${end}`);
}
F.lccp = async (d, f) => {
  const r = await api('lc/checkpoint/' + f.dataset.id, 'POST', {answer: d.answer});
  if (!r.correct) toast('Not quite. Read the section again and try once more.', true);
  const y = window.scrollY; showHandout(r.handout);
  const nx = r.correct && document.querySelector(`#sec${r.handout.sections.length}`); if (nx && r.handout.waiting.length !== undefined) nx.scrollIntoView({behavior: 'smooth', block: 'start'}); else window.scrollTo(0, y);
};
F.lcresp = async (d, f) => { const r = await api('lc/response/' + f.dataset.id, 'POST', {body: d.body}); toast('Your response is in. Thank you.'); showHandout(r.handout); };
document.addEventListener('input', e => { if (e.target.closest && e.target.closest('form[data-form="lcresp"],form[data-form="lcwritten"]') && e.target.name === 'body') { const el = $('#lcwc'); if (el) el.textContent = plural(words(e.target.value), 'word'); } });

// ================= the student: the timed quiz =================
const oldQuiz = A.quiz;
A.quiz = async t => {
  const m = findMod(t.dataset.id); if (!m || !m.timed) return oldQuiz(t);
  if (!confirm(`This quiz has ${plural(m.quiz_count, 'question')}${m.quiz_written ? `, then ${m.quiz_written} short written answers that a tutor marks,` : ''}${m.quiz_minutes ? ` and you have ${m.quiz_minutes} minutes. The time keeps running if you leave the page, and the quiz is sent by itself when time is up` : ''}. Start now?`)) return;
  const s = await api(`lc/quiz/${m.id}/start`, 'POST', {});
  modal(m.title + ': quiz', `<form data-form="lcquiz"><input type="hidden" name="module_id" value="${m.id}"><input type="hidden" name="session_id" value="${s.session_id}">${s.deadline ? '<p class="note" id="lctimer" aria-live="polite"></p>' : ''}${s.resumed ? '<p class="small muted">You started this quiz earlier. Carry on where you left off.</p>' : ''}<p class="small muted">Choose one answer for every question.</p>${s.questions.map((q, i) => `<fieldset style="border:0;padding:0;margin:12px 0"><legend><b>${i + 1}. ${esc(q.q)}</b></legend>${q.options ? q.options.map(o => `<label class="chk"><input type="radio" name="q${i}" value="${esc(o)}"> <span>${esc(o)}</span></label>`).join('') : `<input name="q${i}" aria-label="Answer ${i + 1}">`}</fieldset>`).join('')}${(s.written || []).length ? `<h3>Written answers</h3><p class="small muted">Write each answer in your own words. A tutor marks these two, so your full result comes after the tutor has read them.</p>` + s.written.map((w, i) => `<div class="wq" style="margin:12px 0"><label for="lcw${i}"><b>${esc(w.q)}</b></label><textarea id="lcw${i}" name="w${i}" rows="9" data-wq></textarea><p class="small muted">${w.words ? `About ${w.words[0]} to ${w.words[1]} words. ` : ''}<span data-wc>0 words</span></p></div>`).join('') : ''}<p><button class="btn">Submit answers</button></p></form>`);
  document.querySelectorAll('textarea[data-wq]').forEach(t => t.addEventListener('input', () => { const c = t.parentNode.querySelector('[data-wc]'); if (c) c.textContent = plural(t.value.trim() ? t.value.trim().split(/\s+/).length : 0, 'word'); }));
  clearInterval(S.timer);
  if (s.deadline) {
    const tick = () => {
      const left = Math.max(0, Math.round((s.deadline - Date.now()) / 1000)), el = $('#lctimer'); if (!el) return clearInterval(S.timer);
      el.textContent = `Time left: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      if (left <= 0) { clearInterval(S.timer); S.auto = true; const f = document.querySelector('form[data-form="lcquiz"]'); if (f) f.requestSubmit(); }
    };
    tick(); S.timer = setInterval(tick, 1000);
  }
};
F.lcquiz = async (d, f) => {
  const n = f.querySelectorAll('fieldset').length, answers = Array.from({length: n}, (_, i) => d['q' + i] || '');
  const written = [...f.querySelectorAll('textarea[data-wq]')].map(t => t.value.trim());
  if (!S.auto && (answers.some(a => !a) || written.some(a => !a)) && !confirm('Some questions have no answer. Submit anyway?')) return;
  S.auto = false; clearInterval(S.timer);
  const r = await api('learn/quiz', 'POST', {module_id: +d.module_id, session_id: +d.session_id, answers, written}); closeModal();
  if (r.written && !r.late) { toast(r.written.pending ? `You answered ${r.written.objective} of the ${r.written.objective_n} questions correctly. Your written answers have gone to your tutor and carry ${r.written.max} more marks. You need ${r.pass_mark}% of all the marks to pass, and your result shows on this page, and comes by email, when they are marked (within 5 working days).${r.wrong && r.wrong.length ? ' Questions to review: ' + r.wrong.join(', ') + '.' : ''}` : `You answered ${r.written.objective} of the ${r.written.objective_n} questions correctly and wrote no written answer, so this attempt scored ${r.pct}%. ${plural(r.left, 'attempt')} left.`); return render(true); }
  toast(r.late ? 'The time ran out before your answers arrived, so this attempt scored 0.' : `You scored ${r.pct}%, which is ${r.marks} out of ${r.max} marks.${r.pass_mark ? (r.passed ? ' You passed.' : ` You need ${r.pass_mark}% to pass.`) : ''}${r.wrong && r.wrong.length ? ' Questions to review: ' + r.wrong.join(', ') + '.' : ''} ${plural(r.left, 'attempt')} left.`, !!r.late);
  await render(true);
};

// ================= the student: the reflection =================
A.lcwrite = t => {
  const m = findMod(t.dataset.id);
  modal('Written reflection', `<form data-form="lcwritten" data-id="${m.id}"><p><b>${esc(m.lc.reflect_prompt)}</b></p>${fld('body', `Your reflection (at least ${m.lc.written_words} words)`, {area: 1, rows: 12, req: 1})}<p class="small muted" id="lcwc">0 words</p><p><button class="btn">Send my reflection</button></p></form>`);
};
F.lcwritten = async (d, f) => { await api(`lc/reflection/${f.dataset.id}/written`, 'POST', {body: d.body}); closeModal(); toast('Your reflection is in. Thank you.'); render(true); };
A.lcrec = t => {
  const m = findMod(t.dataset.id), can = !!(navigator.mediaDevices && window.MediaRecorder);
  S.rec = {mod: m, blob: null, secs: 0};
  modal('Voice note', `<p><b>${esc(m.lc.reflect_prompt)}</b></p><p class="small muted">Speak for 2 to 3 minutes. The least is ${m.lc.voice_min} seconds.</p>
${can ? `<p class="row"><button type="button" class="btn" data-act="lcrecgo" id="lcrecbtn">Start recording</button><span id="lcrect" class="small" aria-live="polite"></span></p>` : '<p class="small">This browser cannot record here. Record a voice note on your phone and upload it below.</p>'}
<div id="lcrecplay"></div><p class="small muted">Or upload a voice note you recorded elsewhere (MP3, M4A, OGG, AMR, WAV).</p><input type="file" accept="audio/*" id="lcrecfile">
<p id="lcrecst" class="small"></p><p><button type="button" class="btn" data-act="lcrecsend" id="lcrecsend" disabled>Send my voice note</button></p>`);
};
A.lcrecgo = async t => {
  const R = S.rec;
  if (R.mr && R.mr.state === 'recording') { R.mr.stop(); return; }
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({audio: true}); } catch { return toast('The microphone could not be opened. Allow the microphone, or upload a recording instead.', true); }
  const type = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'].find(x => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(x)) || '';
  const parts = []; R.mr = new MediaRecorder(stream, type ? {mimeType: type, audioBitsPerSecond: 32000} : {}); R.start = Date.now();
  R.mr.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
  R.mr.onstop = () => {
    stream.getTracks().forEach(x => x.stop()); clearInterval(R.tick); R.secs = Math.round((Date.now() - R.start) / 1000);
    R.blob = new Blob(parts, {type: R.mr.mimeType || 'audio/webm'}); t.textContent = 'Record again';
    $('#lcrecplay').innerHTML = `<audio controls src="${URL.createObjectURL(R.blob)}"></audio>`; ready();
  };
  R.mr.start(1000); t.textContent = 'Stop recording';
  R.tick = setInterval(() => { const s = Math.round((Date.now() - R.start) / 1000); $('#lcrect').textContent = `Recording ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; if (s >= 300) R.mr.stop(); }, 500);
};
const ready = () => {
  const R = S.rec, min = R.mod.lc.voice_min, ok = R.blob && R.secs >= min, st = $('#lcrecst');
  st.innerHTML = !R.blob ? '' : ok ? `<span class="ok">${Math.floor(R.secs / 60)} min ${R.secs % 60} s. Listen to it, then send it.</span>` : `<span class="err">This is ${R.secs} seconds. Please speak for at least ${min} seconds.</span>`;
  $('#lcrecsend').disabled = !ok;
};
document.addEventListener('change', e => {
  if (e.target.id !== 'lcrecfile' || !e.target.files[0] || !S.rec) return;
  const f = e.target.files[0], a = new Audio(), url = URL.createObjectURL(f);
  a.preload = 'metadata'; a.onloadedmetadata = () => { S.rec.blob = f; S.rec.secs = Math.round(a.duration) || 0; $('#lcrecplay').innerHTML = `<audio controls src="${url}"></audio>`; ready(); };
  a.onerror = () => toast('That file could not be played. Try an MP3 or M4A recording.', true); a.src = url;
});
A.lcrecsend = async t => {
  const R = S.rec; if (!R || !R.blob) return; t.disabled = true; $('#lcrecst').textContent = 'Sending, please wait...';
  try { await api(`lc/reflection/${R.mod.id}?seconds=${R.secs}`, 'PUT', R.blob); closeModal(); toast('Your voice note is in. Thank you.'); render(true); }
  catch (x) { $('#lcrecst').innerHTML = `<span class="err">${esc(x.message)}</span>`; t.disabled = false; }
};

// ================= the student: sharing progress with the Pastor =================
A.lcpastor = async t => {
  const id = t.dataset.id, r = await api('lc/pastor/' + id), l = r.link;
  modal('Share with my Pastor', `<p class="small">Your Pastor can open a private page that shows your progress: handouts read, checkpoints, daily responses, quiz scores, reflections and dates. Nobody can change anything from it.</p>
<form data-form="lcpastor" data-id="${id}">${chk('show_reflections', 'Also let my Pastor read my daily responses and reflections', l && l.show_reflections)}<p><button class="btn">${l ? 'Save' : 'Make the link'}</button></p></form>
${l ? `<div class="card"><p class="small"><b>Your link</b></p><p><input readonly value="${esc(l.url)}" onclick="this.select()" aria-label="Link for your Pastor"></p><p class="row"><button class="btn alt sm" data-act="lccopy" data-v="${esc(l.url)}">Copy link</button><button class="btn alt sm" data-act="lcpastorrenew" data-id="${id}">Make a new link</button><button class="btn alt sm" data-act="lcpastoroff" data-id="${id}">Turn the link off</button></p><p class="small muted">A new link stops the old one working.</p></div>` : ''}`);
};
F.lcpastor = async (d, f) => { await api('lc/pastor/' + f.dataset.id, 'POST', {show_reflections: !!d.show_reflections}); toast('Saved.'); A.lcpastor({dataset: {id: f.dataset.id}}); };
A.lcpastorrenew = async t => { if (!confirm('Make a new link? The old link will stop working.')) return; const cur = document.querySelector('form[data-form="lcpastor"] input[name=show_reflections]'); await api('lc/pastor/' + t.dataset.id, 'POST', {renew: true, show_reflections: !!(cur && cur.checked)}); A.lcpastor(t); };
A.lcpastoroff = async t => { if (!confirm('Turn the link off? Your Pastor will no longer be able to open it.')) return; await api('lc/pastor/' + t.dataset.id, 'DELETE'); closeModal(); toast('The link is off.'); };
A.lccopy = async t => { try { await navigator.clipboard.writeText(t.dataset.v); toast('Link copied.'); } catch { toast('Select the link and copy it.', true); } };

// ================= replies from a lecturer or admin =================
const replyList = (rs, staff) => (rs || []).map(x => `<div class="lcreply"><p class="small"><b>${x.as === 'admin' ? 'Admin' : `Lecturer${x.name ? ': ' + esc(x.name) : ''}`}</b> <span class="muted">${when(x.created)}</span>${staff && (x.author_id === U().id || U().role === 'admin') ? ` <button class="btn alt sm" data-act="lcreplydel" data-id="${x.id}">Remove</button>` : ''}</p><div class="small" style="white-space:pre-wrap">${esc(x.body)}</div></div>`).join('');
const replyForm = (kind, enr, ref) => `<details class="lcreplyf"><summary class="small">Reply to the student</summary><form data-form="lcreply" data-k="${kind}" data-e="${enr}" data-r="${ref}">${fld('body', 'Your reply', {area: 1, rows: 3, req: 1, hint: 'The student sees it under their answer and gets it by email.'})}${U().role === 'admin' ? sel('as', 'Reply as', [['admin', 'Admin'], ['lecturer', 'Lecturer']], 'admin') : ''}<p><button class="btn sm">Send reply</button></p></form></details>`;
F.lcreply = async (d, f) => { await api('staff/lc/reply', 'POST', {kind: f.dataset.k, enrollment_id: +f.dataset.e, ref_id: +f.dataset.r, body: d.body, as: d.as}); toast('Reply sent.'); render(true); };
A.lcreplydel = async t => { if (!confirm('Remove this reply? The student will no longer see it.')) return; await api('staff/lc/reply/' + t.dataset.id, 'DELETE'); toast('Removed.'); render(true); };

// ================= the learning record (student, staff and Pastor) =================
function recordHtml(r, o = {}) {
  const s = r.summary, flag = (on, txt) => on ? ` <span class="tag red">${txt}</span>` : '';
  const head = `<div class="grid g2">${[[`${s.finished} of ${s.handouts}`, 'handouts read'], [`${s.answered} of ${s.checkpoints}`, 'checkpoints answered'], [`${s.responses} of ${s.handouts}`, 'daily responses'], [`${s.courses_done} of ${s.courses}`, 'courses complete'], [s.quizzes, 'quizzes taken'], [s.reflections, 'reflections sent']].map(x => `<div class="card stat"><b>${x[0]}</b><span class="muted small">${x[1]}</span></div>`).join('')}</div>${o.flags !== false && (s.fast || s.short) ? `<div class="note">${s.fast ? `${plural(s.fast, 'handout')} finished in under ${r.fast_minutes} minutes. ` : ''}${s.short ? `${plural(s.short, 'daily response')} under ${r.short_words} words.` : ''}</div>` : ''}`;
  const courses = r.courses.map(m => `<details class="mod"><summary><span>${esc(m.title)}</span>${m.done_at ? '<span class="tag green">Complete</span>' : ''}</summary><div class="in">
${m.handouts.length ? table(['Handout', 'Opened', 'Finished', 'Checkpoints', 'Daily response'], m.handouts.map(h => [esc(h.title), when(h.opened_at), h.finished_at ? when(h.finished_at) + (h.minutes != null ? ` (${mins(h.minutes)})` : '') + flag(h.fast, 'Fast') : '', h.checkpoints ? `${h.answered} of ${h.checkpoints}${h.answered ? `, ${h.first_try} right first time` : ''}` : '', h.response ? `${when(h.response.created)}, ${plural(h.response.words, 'word')}${flag(h.response.short, 'Short')} ${stTag(h.response.status)}` : ''])) : '<p class="small muted">No handouts in this course yet.</p>'}
${m.handouts.some(h => h.response && h.response.body) ? `<h4>Daily responses</h4>${m.handouts.filter(h => h.response && h.response.body).map(h => `<div class="card"><p class="small muted">${esc(h.title)}</p><div class="small" style="white-space:pre-wrap">${esc(h.response.body)}</div>${replyList(h.response.replies, o.staff)}${o.staff ? replyForm('response', r.enrollment_id, h.response.id) : ''}</div>`).join('')}` : ''}
${m.handouts.some(h => h.answers && h.answers.length) ? `<h4>Checkpoint answers</h4>${m.handouts.filter(h => h.answers && h.answers.length).map(h => `<div class="card small"><p class="muted">${esc(h.title)}</p>${h.answers.map(a => `<p><b>${esc(a.q)}</b><br>${esc(a.answer)}${a.correct === true ? ' <span class="tag green">Right</span>' : a.correct === false ? ' <span class="tag red">Wrong</span>' : ''}${a.tries > 1 ? ` (${a.tries} tries)` : ''}</p>${replyList(a.replies, o.staff)}${o.staff && a.kind === 'short' ? replyForm('checkpoint', r.enrollment_id, a.id) : ''}`).join('')}</div>`).join('')}` : ''}
<p class="small"><b>Quiz:</b> ${m.quiz.length ? m.quiz.map(q => `${q.pct}% (${fdate(q.created)})`).join(', ') : 'not taken yet'}</p>
<p class="small"><b>Reflection:</b> ${m.reflection ? `${m.reflection.kind === 'voice' ? `voice note, ${secs(m.reflection.seconds)}` : `written, ${plural(m.reflection.words, 'word')}`}, ${fdate(m.reflection.created)} ${stTag(m.reflection.status)}` : 'not sent yet'}</p>
${m.reflection && m.reflection.has_audio && o.audio ? `<audio controls preload="none" src="${o.audio(m.reflection.id)}"></audio>` : ''}${m.reflection && m.reflection.body ? `<div class="card small" style="white-space:pre-wrap">${esc(m.reflection.body)}</div>` : ''}${m.reflection ? replyList(m.reflection.replies, o.staff) + (o.staff ? replyForm('reflection', r.enrollment_id, m.reflection.id) : '') : ''}
</div></details>`).join('');
  return head + courses;
}
P.myrecord = async id => {
  if (!U()) { location.hash = 'login'; return; }
  const r = await api('lc/mine/' + id);
  view(`<p><a href="#course/${id}">&larr; Back to the course</a></p><h1>My learning record</h1><p class="muted">${esc(r.programme)}</p>${recordHtml(r, {flags: false, audio: rid => `/api/lc/reflection/${rid}/audio`})}`);
};
P.pastor = async token => {
  let r; try { r = await api('lc/view/' + token); } catch (x) { return view(`<div class="card"><h1>Learning record</h1><p>${esc(x.message)}</p></div>`); }
  view(`<h1>${esc(r.name)}</h1><p class="muted">${esc(r.programme)}${r.run_start ? `, intake ${fdate(r.run_start)} to ${fdate(r.run_end)}` : ''}</p><p class="small muted">This is a read-only record shared by the student. ${r.show_reflections ? 'The student has chosen to let you read their responses and reflections.' : 'The student has kept their written responses and reflections private.'}</p>${recordHtml(r, {audio: rid => `/api/lc/view/${token}/audio/${rid}`})}`);
};

// ================= staff: review lists, flags and settings =================
P.lcadmin = async () => {
  const tab = S.tab || 'answers', st = S.st || 'pending', admin = U().role === 'admin';
  const tabs = [['answers', 'Checkpoint answers'], ['responses', 'Daily responses'], ['reflections', 'Reflections'], ['written', 'Quiz written answers'], ['practicum', 'Projects'], ['flags', 'Flags']].concat(admin ? [['settings', 'Settings']] : []);
  const bar = `<div class="chips" style="margin-bottom:12px">${tabs.map(x => `<button class="${x[0] === tab ? 'on' : ''}" data-act="lctab" data-v="${x[0]}">${x[1]}</button>`).join('')}</div>`;
  const stbar = counts => `<div class="chips" style="margin-bottom:12px">${[['pending', 'To review'], ['done', 'Done'], ['not_done', 'Not done']].map(x => `<button class="${x[0] === st ? 'on' : ''}" data-act="lcst" data-v="${x[0]}">${x[1]} (${(counts || {})[x[0]] || 0})</button>`).join('')}</div>`;
  const head = `<h1>Learning checks</h1>${bar}`;
  if (tab === 'answers') {
    const ast = S.ast || 'open', r = await api('staff/lc/answers?status=' + ast);
    const abar = `<div class="chips" style="margin-bottom:12px">${[['open', 'To reply'], ['replied', 'Replied']].map(x => `<button class="${x[0] === ast ? 'on' : ''}" data-act="lcast" data-v="${x[0]}">${x[1]} (${r.counts[x[0]] || 0})</button>`).join('')}</div>`;
    return view(head + `<p class="small muted">What students wrote at the checkpoints in their handouts. Reply to encourage, correct or ask them to think further.</p>` + abar + (r.items.map(x => `<div class="card"><div class="row sp"><b><a href="#lcrecord/${x.enrollment_id}">${esc(x.name)}</a></b><span class="small muted">${when(x.at)}</span></div><p class="small muted">${esc(x.programme)} | ${esc(x.course)} | ${esc(x.handout)}</p><p class="small"><b>${esc(x.q)}</b></p><div style="white-space:pre-wrap">${esc(x.answer)}</div>${replyList(x.replies, true)}${replyForm('checkpoint', x.enrollment_id, x.checkpoint_id)}</div>`).join('') || '<p class="muted">Nothing here.</p>'));
  }
  if (tab === 'responses') {
    const r = await api('staff/lc/responses?status=' + st);
    return view(head + stbar(r.counts) + (r.items.map(x => `<div class="card"><div class="row sp"><b><a href="#lcrecord/${x.enrollment_id}">${esc(x.name)}</a></b><span class="small muted">${when(x.created)}</span></div><p class="small muted">${esc(x.programme)} | ${esc(x.course)} | ${esc(x.handout)}</p><div style="white-space:pre-wrap">${esc(x.body)}</div><p class="small">${plural(x.words, 'word')}${x.minutes != null ? `. Handout read in ${mins(x.minutes)}` : ''} ${x.short ? '<span class="tag red">Short</span> ' : ''}${x.minutes != null && x.minutes < r.fast_minutes ? '<span class="tag red">Fast</span> ' : ''}${stTag(x.status)}</p>${x.note ? `<p class="small"><b>Note:</b> ${esc(x.note)}</p>` : ''}<p class="row"><button class="btn sm" data-act="lcmark" data-k="responses" data-id="${x.id}" data-v="done">Done</button><button class="btn alt sm" data-act="lcmark" data-k="responses" data-id="${x.id}" data-v="not_done">Not done</button></p>${replyList(x.replies, true)}${replyForm('response', x.enrollment_id, x.id)}</div>`).join('') || '<p class="muted">Nothing here.</p>'));
  }
  if (tab === 'reflections') {
    const r = await api('staff/lc/reflections?status=' + st);
    return view(head + stbar(r.counts) + (r.items.map(x => `<div class="card"><div class="row sp"><b><a href="#lcrecord/${x.enrollment_id}">${esc(x.name)}</a></b><span class="small muted">${when(x.created)}</span></div><p class="small muted">${esc(x.programme)} | ${esc(x.course)}</p>${x.kind === 'voice' ? `<audio controls preload="none" src="/api/lc/reflection/${x.id}/audio"></audio><p class="small">Voice note, ${secs(x.seconds)}</p>` : `<div style="white-space:pre-wrap">${esc(x.body)}</div><p class="small">Written, ${plural(x.words, 'word')}</p>`}<p>${stTag(x.status)}</p>${x.note ? `<p class="small"><b>Note:</b> ${esc(x.note)}</p>` : ''}<p class="row"><button class="btn sm" data-act="lcmark" data-k="reflections" data-id="${x.id}" data-v="done">Done</button><button class="btn alt sm" data-act="lcmark" data-k="reflections" data-id="${x.id}" data-v="not_done">Not done</button></p>${replyList(x.replies, true)}${replyForm('reflection', x.enrollment_id, x.id)}</div>`).join('') || '<p class="muted">Nothing here.</p>'));
  }
  if (tab === 'written') {
    const wst = st === 'pending' ? 'pending' : 'marked', r = await api('staff/lc/written?status=' + wst);
    const wbar = `<div class="chips" style="margin-bottom:12px">${[['pending', 'To mark'], ['done', 'Marked']].map(x => `<button class="${(x[0] === 'pending') === (wst === 'pending') ? 'on' : ''}" data-act="lcst" data-v="${x[0]}">${x[1]} (${r.counts[x[0] === 'pending' ? 'pending' : 'marked'] || 0})</button>`).join('')}</div>`;
    return view(head + `<p class="small muted">The two written answers at the end of a course quiz. Read each answer against its marking guide and give it a mark. The student's quiz result is worked out when you save.</p>` + wbar + (r.items.map(x => `<form class="card" data-form="lcwmark" data-id="${x.id}"><div class="row sp"><b><a href="#lcrecord/${x.enrollment_id}">${esc(x.name)}</a></b><span class="small muted">${when(x.created)}</span></div><p class="small muted">${esc(x.programme)} | ${esc(x.course)} | Other questions: ${x.obj} of ${x.obj_n}${x.w_status === 'marked' ? ` | Result: ${x.pct}%` : ''}</p>${x.how ? `<details><summary class="small">How to mark</summary><p class="small">${esc(x.how)}</p></details>` : ''}${x.written.map((w, i) => `<div style="margin:14px 0"><p><b>${i + 1}. ${esc(w.q)}</b></p><div style="white-space:pre-wrap">${w.answer ? esc(w.answer) : '<span class="muted">No answer was written.</span>'}</div><p class="small muted">${plural(w.words || 0, 'word')}</p><details open><summary class="small">Marking guide (${w.marks} marks)</summary><ul class="small">${w.guide.map(g => `<li>${esc(g)}</li>`).join('')}</ul></details>${sel('m' + i, `Mark for answer ${i + 1}`, [['', 'Choose a mark']].concat(Array.from({length: w.marks + 1}, (_, k) => [String(k), `${k} out of ${w.marks}`])), w.got != null ? String(w.got) : (w.answer ? '' : '0'))}</div>`).join('')}${fld('note', 'A word to the student (optional)', {area: 1, rows: 3, val: x.w_note || ''})}<p><button class="btn sm">${x.w_status === 'marked' ? 'Save the marks again' : 'Save the marks'}</button></p></form>`).join('') || '<p class="muted">Nothing here.</p>'));
  }
  if (tab === 'practicum') {
    const r = await api('staff/practicum');
    return view(head + `<p class="small muted">Each Advanced Diploma student's practicum or capstone: the page the Pastor or supervisor approved, the log, and the recording. The report and the sign-off are marked with the other assignments.</p>` + (r.items.map(x => { const a = ANS[x.answer]; const cap = x.kind === 'capstone', has = cap ? x.brief.problem : x.brief.title; return `<details class="card"><summary><b>${esc(x.name)}</b> <span class="small muted">${esc(x.student_no || '')}${x.day > 0 ? `, Day ${x.day}` : ''}</span> ${a ? `<span class="tag ${a[1]}">Brief: ${a[0]}</span>` : x.sent_at ? '<span class="tag amber">Brief with supervisor</span>' : '<span class="tag">No brief sent</span>'} <span class="tag">${plural(x.log.length, 'log line')}</span> ${x.video ? '<span class="tag green">Video in</span>' : ''}</summary>
<p class="small muted">${esc(x.course)}</p><h3>${cap ? 'Proposal' : 'Project Brief'}</h3>${has ? briefRead(x.lines, x.brief) : '<p class="muted small">Not written yet.</p>'}<p class="small"><b>${cap ? 'Pastor, or the leader named' : 'Supervisor'}:</b> ${esc(x.supervisor.name || 'not named')}${x.supervisor.role ? ', ' + esc(x.supervisor.role) : ''}${x.supervisor.email ? ', ' + esc(x.supervisor.email) : ''}</p>${x.answer ? `<p class="small"><b>${esc(x.answer_name)}</b>, ${fdate(x.answer_at)}: ${esc(x.answer_word)}. <span style="white-space:pre-wrap">${esc(x.answer_note)}</span>${x.answer_hold ? ` <b>Not to touch:</b> ${esc(x.answer_hold)}` : ''}</p>` : ''}${admin && has && !x.approved ? `<p><button class="btn alt sm" data-act="pstaffok" data-id="${x.enrollment_id}">Record the supervisor's approval</button></p>` : ''}
${cap ? ['design', 'halfway'].map(k => x.papers[k].pages.map((g, i) => `<h3>${esc(x.papers[k].title)}${i ? ` ${i + 1}` : ''}</h3>${briefRead(x.papers[k].lines, {...g.v, measures: g.measures || []})}${capAns(g) || (admin && i === x.papers[k].pages.length - 1 ? `<p><button class="btn alt sm" data-act="pstaffok" data-id="${x.enrollment_id}" data-paper="${k}">Record the Pastor's approval</button></p>` : '')}`).join('')).join('') + `<h3>One Table, Nine Questions</h3>${briefRead(x.table.lines, {...x.table.v, measures: []})}` : ''}<h3>${cap ? 'Implementation' : 'Practicum'} Log</h3>${logRead(x.log, x.kind)}${cap ? `<h3>The defence</h3>${x.booking.sent ? briefRead(x.booking.lines, {...x.booking.v, measures: []}) : '<p class="muted small">Not booked yet.</p>'}<p class="small">${x.booking.set ? `<b>Time agreed:</b> ${esc(x.booking.set)} ` : ''}<button class="btn alt sm" data-act="pdefence" data-id="${x.enrollment_id}" data-v="${esc(x.booking.set)}">${x.booking.set ? 'Change the time' : 'Set the time'}</button></p>` : ''}<h3>Recorded presentation</h3>${x.video ? `${recPlay(x.video, 'none')}<p class="small muted">Uploaded ${fdate(x.video.at)}, ${mb(x.video.size)}.</p>` : '<p class="muted small">Not uploaded yet.</p>'}</details>`; }).join('') || '<p class="muted">No students in a practicum or capstone yet.</p>'));
  }
  if (tab === 'flags') {
    const r = await api('staff/lc/flags');
    return view(head + `<p class="small muted">Students who finished a handout in under ${r.fast_minutes} minutes, or sent daily responses under ${r.short_words} words.</p>` + table(['Student', 'Programme', 'Fast handouts', 'Short responses'], r.items.map(x => [`<a href="#lcrecord/${x.enrollment_id}">${esc(x.name)}</a>`, esc(x.programme), x.fast, x.short])));
  }
  const s = await api('admin/lc/settings'), days = s.days.split(',').map(Number);
  view(head + `<form class="card" data-form="lcset"><h3>Programmes that use learning checks</h3>${s.programmes.map(p => chk('p' + p.id, esc(p.title), p.lc)).join('')}
<h3>Handouts</h3>${fld('per_day', 'Handouts a student may open each day', {type: 'number', val: s.per_day, req: 1})}<p class="small"><b>Days on which a new handout opens</b></p><div data-multi>${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => chk('d' + i, d, days.includes(i))).join('')}</div>
${fld('min_words', 'Least number of words in a daily response', {type: 'number', val: s.min_words, req: 1})}${fld('reflect_q', 'Daily response question (used when a handout has none of its own)', {area: 1, rows: 2, val: s.reflect_q})}
${fld('fast_minutes', 'Flag a handout finished in under this many minutes', {type: 'number', val: s.fast_minutes})}${fld('sample', 'Share of daily responses tutors review (percent)', {type: 'number', val: s.sample, hint: 'Responses not picked are marked Done automatically.'})}
<h3>End-of-course reflection</h3>${fld('reflect_prompt', 'Reflection prompt (used when a course has none of its own)', {area: 1, rows: 2, val: s.reflect_prompt})}${fld('voice_min', 'Shortest voice note (seconds)', {type: 'number', val: s.voice_min})}${fld('written_words', 'Least number of words in a written reflection', {type: 'number', val: s.written_words})}${fld('voice_sample', 'Share of reflections tutors review (percent)', {type: 'number', val: s.voice_sample, hint: 'Reflections not picked are marked Done automatically.'})}
<p><button class="btn">Save settings</button></p></form>`);
  S.progs = s.programmes;
};
A.lctab = t => { S.tab = t.dataset.v; S.st = 'pending'; render(); };
A.lcst = t => { S.st = t.dataset.v; render(); };
F.lcwmark = async (d, f) => {
  const n = f.querySelectorAll('select[name^="m"]').length, marks = Array.from({length: n}, (_, i) => d['m' + i]);
  if (marks.some(m => m === '' || m == null)) return toast('Give each answer a mark', true);
  const r = await api('staff/lc/written/' + f.dataset.id, 'POST', {marks: marks.map(Number), note: d.note || ''}); toast(`Saved. The student's result for this attempt is ${r.pct}%.`); render();
};
A.lcast = t => { S.ast = t.dataset.v; render(); };
A.lcmark = async t => {
  let note = '';
  if (t.dataset.v === 'not_done') { note = prompt('Tell the student in a sentence what to do again. They will get this by email.'); if (note === null) return; }
  await api(`staff/lc/${t.dataset.k}/${t.dataset.id}`, 'POST', {status: t.dataset.v, note}); toast('Marked.'); render(true);
};
F.lcset = async d => {
  const days = [0, 1, 2, 3, 4, 5, 6].filter(i => d['d' + i]).join(',');
  await api('admin/lc/settings', 'PUT', {...d, days});
  for (const p of S.progs || []) if (!!d['p' + p.id] !== !!p.lc) await api(`admin/programs/${p.id}/lc`, 'PUT', {on: !!d['p' + p.id]});
  toast('Saved.'); render();
};
P.lcrecord = async id => {
  const r = await api('staff/lc/record/' + id);
  view(`<p><a href="#lcadmin">&larr; Learning checks</a></p><h1>${esc(r.name)}</h1><p class="muted">${esc(r.student_no || '')} | ${esc(r.programme)}${r.run_start ? ` | intake ${fdate(r.run_start)} to ${fdate(r.run_end)}` : ''}</p>${recordHtml(r, {staff: true, audio: rid => `/api/lc/reflection/${rid}/audio`})}`);
};

// ================= staff: handouts, checkpoints and quiz settings for one course =================
P.lcmod = async id => {
  const m = await api('staff/lc/modules/' + id); S.mod = m;
  view(`<p><a href="#lccourses">&larr; Courses</a></p><p class="small muted">${esc(m.program.title)}</p><h1>${esc(m.title)}</h1>${m.handouts.length ? `<p><a class="btn sm" href="#lcview/${m.handouts[0].id}">Open the first handout</a></p>` : ''}${m.program.lc ? '' : '<div class="note">Learning checks are off for this programme, so students do not see these handouts yet. Switch them on in Learning checks &gt; Settings.</div>'}
<form class="card" data-form="lcmodset" data-id="${m.id}"><h3>Quiz and reflection</h3><p class="small muted">The question bank has ${plural(m.bank, 'question')} (edit it on the Exams screen). Keep 2 to 3 times as many questions in the bank as each student is given, so students get different sets.</p>${fld('quiz_draw', 'Questions drawn for each student (0 means all)', {type: 'number', val: m.quiz_draw})}${fld('quiz_minutes', 'Time limit in minutes (0 means no limit)', {type: 'number', val: m.quiz_minutes})}${fld('reflect_prompt', 'Reflection prompt for this course (leave empty to use the school\u2019s)', {area: 1, rows: 2, val: m.reflect_prompt, ph: m.default_prompt})}<p><button class="btn sm">Save</button></p></form>
<details class="card"><summary><b>Course page</b> <span class="small muted">(the course guide, assignment and checklist students see)</span></summary><div class="lcnotes">${m.notes ? md(m.notes) : '<p class="muted">No course page yet.</p>'}</div><p><button class="btn alt sm" data-act="lcnotesedit">Edit the course page</button></p></details>
<div class="row sp"><h2>Handouts</h2><span class="row"><button class="btn sm" data-act="lchnew">Add a handout</button>${m.has_pdf ? '<button class="btn alt sm" data-act="lchpdf">Add from the course PDF</button>' : ''}</span></div>
<p class="small muted">Start each section with a line beginning with two hashes and a space, for example <code>## Why order matters</code>. Checkpoints appear after the section you choose.</p>
${m.handouts.map((h, i) => `<details class="mod" data-id="h${h.id}" ${S.openH == h.id ? 'open' : ''}><summary><span>${i + 1}. ${esc(h.title)} <span class="small muted">(${plural(h.sections.length, 'section')}, ${plural(h.checkpoints.length, 'checkpoint')}${h.opened ? `, opened by ${plural(h.opened, 'student')}` : ''})</span></span></summary><div class="in">
<p class="row"><a class="btn sm" href="#lcview/${h.id}">Open</a><button class="btn alt sm" data-act="lchedit" data-id="${h.id}">Edit text</button><button class="btn alt sm" data-act="lchmove" data-id="${h.id}" data-v="up">Move up</button><button class="btn alt sm" data-act="lchmove" data-id="${h.id}" data-v="down">Move down</button>${h.opened ? '' : `<button class="btn alt sm" data-act="lchdel" data-id="${h.id}">Delete</button>`}</p>
<p class="small"><b>Daily response question:</b> ${esc(h.reflect_q || m.default_q)}</p>
<h4>Checkpoints</h4>${h.checkpoints.map(x => `<div class="card small"><p><b>After section ${x.after}</b> (${esc(h.sections[x.after - 1] || '')}): ${esc(x.q)}</p>${x.kind === 'choice' ? `<ol>${x.options.map((o, k) => `<li>${esc(o)}${k === x.answer ? ' <span class="tag green">Right answer</span>' : ''}</li>`).join('')}</ol>${x.answer < 0 ? '<p class="muted">No single right answer: any choice continues.</p>' : ''}` : '<p class="muted">Short answer</p>'}<p class="row"><button class="btn alt sm" data-act="lccpedit" data-h="${h.id}" data-id="${x.id}">Edit</button><button class="btn alt sm" data-act="lccpmove" data-h="${h.id}" data-id="${x.id}" data-v="up">Up</button><button class="btn alt sm" data-act="lccpmove" data-h="${h.id}" data-id="${x.id}" data-v="down">Down</button><button class="btn alt sm" data-act="lccpdel" data-h="${h.id}" data-id="${x.id}">Delete</button></p></div>`).join('') || '<p class="small muted">No checkpoints yet. Add 2 or 3.</p>'}
<p><button class="btn sm" data-act="lccpnew" data-h="${h.id}">Add a checkpoint</button></p></div></details>`).join('') || '<p class="muted">No handouts yet.</p>'}`);
};
// ================= staff: every course, and each handout read whole =================
P.lccourses = async () => {
  const ps = await api('staff/lc/courses');
  view(`<h1>Courses</h1><p class="muted">Open any course to read every handout whole, with the checkpoints and their answers, or edit its text, checkpoints, quiz and course page. To walk through a programme exactly as a student does, with its locks and daily limits, press <b>See it as a student</b>.</p>${ps.map(p => `<details class="mod" ${ps.length < 3 ? 'open' : ''}><summary><span>${esc(p.title)} ${p.active ? '' : '<span class="tag red">Hidden</span>'} <span class="small muted">(${plural(p.modules.length, 'course')})</span></span></summary><div class="in"><p><button class="btn sm" data-act="asstudent" data-id="${p.id}">See it as a student</button></p>${p.modules.map(m => `<div class="card"><div class="row sp"><b>${esc(m.title)}</b><span class="row">${m.handouts.length ? `<a class="btn sm" href="#lcview/${m.handouts[0].id}">Open</a>` : ''}<a class="btn alt sm" href="#lcmod/${m.id}">Edit</a></span></div><p class="small muted">${plural(m.handouts.length, 'handout')}, ${plural(m.handouts.reduce((t, h) => t + h.checkpoints, 0), 'checkpoint')}, ${plural(m.bank, 'quiz question')}</p>${m.handouts.length ? `<ol class="small">${m.handouts.map(h => `<li><a href="#lcview/${h.id}">${esc(h.title)}</a></li>`).join('')}</ol>` : ''}</div>`).join('') || '<p class="muted">No courses yet.</p>'}</div></details>`).join('') || '<p class="muted">No programmes are open to your account.</p>'}`);
};
P.lcview = async id => {
  const h = await api(`staff/lc/handouts/${id}/view`); S.view = h;
  const cpHtml = x => `<div class="card lccp"><p class="small muted">Checkpoint ${x.kind === 'choice' ? '(multiple choice)' : '(written answer)'}</p><p><b>${esc(x.q)}</b></p>${x.kind === 'choice' ? `<ol class="small">${x.options.map((o, k) => `<li>${esc(o)}${k === x.answer ? ' <span class="tag green">Right answer</span>' : ''}</li>`).join('')}</ol>` : '<p class="small muted">Students write their answer here. You can reply to it under Learning checks &gt; Checkpoint answers.</p>'}</div>`;
  const secs = h.sections.map((sx, i) => `<section class="card lcsec" id="sec${i + 1}"><p class="small muted">Section ${i + 1} of ${h.sections.length}</p>${md(window.CWA.airy ? window.CWA.airy(sx.body) : sx.body)}</section>${h.checkpoints.filter(x => x.after === i + 1).map(cpHtml).join('')}`).join('');
  const nav = `<p class="row sp">${h.prev ? `<a class="btn alt sm" href="#lcview/${h.prev.id}">&larr; ${esc(h.prev.title)}</a>` : '<span></span>'}${h.next ? `<a class="btn alt sm" href="#lcview/${h.next.id}">${esc(h.next.title)} &rarr;</a>` : ''}</p>`;
  view(`<p class="row sp"><a href="#lcmod/${h.module_id}">&larr; Edit this course</a><span class="row"><button class="btn sm" data-act="lcviewedit">Edit text</button><a class="btn alt sm" href="#lccourses">All courses</a></span></p><div class="note">Staff view: every section is open and each checkpoint shows where students meet it. Students open one section at a time.</div>${handoutHead(h)}<h1 class="htitle">${esc(h.title)}</h1>${secs || '<p class="muted">This handout has no text yet.</p>'}<div class="card"><h3>Daily response</h3><p><b>${esc(h.reflect_q || h.default_q)}</b></p><p class="small muted">Students write at least the number of words set in Learning checks &gt; Settings.</p></div>${nav}`);
};
// See it as a student: move into this account's practice student, enrolled in the programme; the banner at the top brings you back
A.asstudent = async t => { await api('preview/start', 'POST', {program_id: +t.dataset.id}); await window.CWA.refreshMe(); location.hash = '#learn'; toast('You are now seeing the portal as a student.'); };
A.lcviewedit = async () => { const v = S.view; S.mod = await api('staff/lc/modules/' + v.module_id); S.openH = v.id; modal('Edit handout', hForm(S.mod.handouts.find(x => x.id == v.id))); };
A.lcnotesedit = () => modal('Edit the course page', `<form data-form="lcnotes" data-id="${S.mod.id}">${fld('notes', 'Course page text', {area: 1, rows: 20, val: S.mod.notes, hint: 'Use ## for a heading, ### for a smaller heading, and | for tables, as in the handouts.'})}<p><button class="btn">Save</button></p></form>`);
F.lcnotes = async (d, f) => { await api(`staff/lc/modules/${f.dataset.id}/notes`, 'PUT', {notes: d.notes}); closeModal(); toast('Course page saved.'); render(); };
const hForm = h => `<form data-form="lch" data-id="${h ? h.id : ''}">${fld('title', 'Handout title', {req: 1, val: h && h.title})}${fld('body', 'Handout text', {area: 1, rows: 18, val: h && h.body, hint: 'Begin each section with ## and a space.'})}${fld('reflect_q', 'Daily response question (leave empty to use the school\u2019s)', {area: 1, rows: 2, val: h && h.reflect_q, ph: S.mod.default_q})}<p><button class="btn">Save handout</button></p></form>`;
A.lchnew = () => modal('Add a handout', hForm(null));
A.lchedit = t => { S.openH = +t.dataset.id; modal('Edit handout', hForm(S.mod.handouts.find(x => x.id == t.dataset.id))); };
F.lch = async (d, f) => {
  if (f.dataset.id) { const r = await api('staff/lc/handouts/' + f.dataset.id, 'PUT', d); toast(`Saved. ${plural(r.sections, 'section')}.`); }
  else { const r = await api(`staff/lc/modules/${S.mod.id}/handouts`, 'POST', d); S.openH = r.id; toast('Handout added.'); }
  closeModal(); render();
};
A.lchpdf = async () => { if (!confirm('Copy the text of this course\u2019s PDF into a new handout? You can then split it into sections and handouts.')) return; const r = await api(`staff/lc/modules/${S.mod.id}/handouts`, 'POST', {from_pdf: true}); S.openH = r.id; toast('Handout added from the PDF. Edit it to add section headings.'); render(); };
A.lchmove = async t => { await api(`staff/lc/handouts/${t.dataset.id}/move`, 'POST', {dir: t.dataset.v}); render(); };
A.lchdel = async t => { if (!confirm('Delete this handout and its checkpoints?')) return; await api('staff/lc/handouts/' + t.dataset.id, 'DELETE'); render(); };
const cpForm = (h, x) => `<form data-form="lccp2" data-h="${h.id}" data-id="${x ? x.id : ''}">${sel('after', 'Show it after section', h.sections.map((s, i) => [i + 1, `${i + 1}. ${s}`]), x ? x.after : 1)}${sel('kind', 'Type', [['choice', 'Multiple choice'], ['short', 'Short answer']], x ? x.kind : 'choice')}${fld('q', 'Question', {area: 1, rows: 3, req: 1, val: x && x.q})}${fld('options', 'Answers, one on each line (multiple choice only)', {area: 1, rows: 5, val: x ? x.options.join('\n') : ''})}${fld('answer', 'Number of the right answer (1, 2, 3...). Leave empty if any answer may continue.', {type: 'number', val: x && x.answer >= 0 ? x.answer + 1 : ''})}<p><button class="btn">Save checkpoint</button></p></form>`;
A.lccpnew = t => { const h = S.mod.handouts.find(x => x.id == t.dataset.h); S.openH = h.id; modal('Add a checkpoint', cpForm(h, null)); };
A.lccpedit = t => { const h = S.mod.handouts.find(x => x.id == t.dataset.h); S.openH = h.id; modal('Edit checkpoint', cpForm(h, h.checkpoints.find(x => x.id == t.dataset.id))); };
F.lccp2 = async (d, f) => {
  const b = {...d, after: +d.after, answer: d.answer === '' ? '' : +d.answer - 1};
  if (f.dataset.id) await api('staff/lc/checkpoints/' + f.dataset.id, 'PUT', b); else await api(`staff/lc/handouts/${f.dataset.h}/checkpoints`, 'POST', b);
  closeModal(); toast('Checkpoint saved.'); render();
};
A.lccpmove = async t => { S.openH = +t.dataset.h; await api(`staff/lc/checkpoints/${t.dataset.id}/move`, 'POST', {dir: t.dataset.v}); render(); };
A.lccpdel = async t => { if (!confirm('Delete this checkpoint? Students\u2019 answers to it are removed too.')) return; S.openH = +t.dataset.h; await api('staff/lc/checkpoints/' + t.dataset.id, 'DELETE'); render(); };
F.lcmodset = async (d, f) => { await api('staff/lc/modules/' + f.dataset.id, 'PUT', {quiz_draw: +d.quiz_draw || 0, quiz_minutes: +d.quiz_minutes || 0, reflect_prompt: d.reflect_prompt}); toast('Saved.'); };
// ================= the practicum (CWS 137): the brief, the supervisor's answer, the log and the presentation =================
const ANS = {approved: ['Approved', 'green'], changes: ['Approved with changes', 'green'], no: ['Not this one', 'red']};
const measRead = a => { const x = a[0] || {}, mid = 'how' in x ? 'how' : 'now' in x ? 'now' : '', rows = a.filter(m => m.m); return rows.length ? table(['Measure', 'Before'].concat(mid === 'now' ? ['Now'] : [], ['Target'], mid === 'how' ? ['How we count, and who'] : []), rows.map(m => [esc(m.m), esc(m.before)].concat(mid === 'now' ? [esc(m.now)] : [], [esc(m.target)], mid === 'how' ? [esc(m.how)] : []))) : ''; };
const briefRead = (lines, b) => `<dl class="brief">${lines.map(([k, label]) => b[k] ? `<dt><b>${esc(label)}</b></dt><dd style="white-space:pre-wrap;margin:0 0 12px">${esc(b[k])}</dd>` : '').join('')}</dl>${b.measures.some(m => m.m) ? measRead(b.measures) : ''}`;
const logRead = (log, kind) => log.length ? table(kind === 'capstone' ? ['Day', 'What we did, or what happened', 'What we saw, or what somebody said', 'What follows from it'] : ['Day', 'What was done', 'Who (by number)', 'What I learned'], log.map(x => [`Day ${x.day}${x.late ? '<br><span class="tag amber">Written later</span>' : ''}`, esc(x.done), esc(x.who), esc(x.learned)])) : '<p class="muted small">No lines yet.</p>';
const mb = n => n >= 1048576 ? `${Math.round(n / 1048576)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;
P.practicum = async id => {
  if (!U()) return go('login');
  const r = await api('practicum/' + Number(id)), b = r.brief, a = ANS[r.answer];
  if (r.kind === 'capstone') return view(capstonePage(r));
  const status = a ? `<span class="tag ${a[1]}">${a[0]}</span>` : r.sent_at ? '<span class="tag amber">With your supervisor</span>' : '<span class="tag">Not sent yet</span>';
  let h = `<p class="small"><a href="#course/${r.enrollment_id}">Back to my programme</a></p><h1>My practicum</h1><p class="lede">${esc(r.course || r.title)}${r.day > 0 ? `. Today is Day ${r.day} of your intake.` : ''}</p>`;
  // 1. the brief
  h += `<div class="card"><div class="row sp"><h2 style="margin:0">1. Project Brief</h2>${status}</div><p class="small muted">Form 1. One page, approved by your supervisor by Day 3. Workers are numbered, never named. Handout 31 teaches each line.</p>`;
  if (r.answer) h += `<div class="note"><b>${esc(r.answer_name)}</b> answered on ${fdate(r.answer_at)}: <b>${esc(r.answer_word)}</b>.${r.answer_note ? `<br><span style="white-space:pre-wrap">${esc(r.answer_note)}</span>` : ''}${r.answer_hold ? `<br><b>Please do not touch:</b> <span style="white-space:pre-wrap">${esc(r.answer_hold)}</span>` : ''}</div>`;
  if (r.can_edit && r.status === 'active') {
    h += `<form data-form="pbrief" data-id="${r.enrollment_id}">${r.lines.map(([k, label, must]) => fld(k, label, k === 'department' || k === 'title' ? {val: b[k], req: must} : {area: 1, rows: 3, val: b[k], req: must})).join('')}
<h3>Your measures</h3><p class="small muted">What you will count, how it stands before you begin, and your target. One measure is enough. Three is the most.</p>${b.measures.map((m, i) => `<fieldset style="border:0;padding:0;margin:0 0 10px"><legend class="small"><b>Measure ${i + 1}${i ? ' (if there is one)' : ''}</b></legend>${fld('m' + i, 'What you will count', {val: m.m})}<div class="grid2">${fld('b' + i, 'Before', {val: m.before})}${fld('t' + i, 'Target', {val: m.target})}</div></fieldset>`).join('')}
<p class="row"><button type="button" class="btn alt" data-act="pbsave">Save my brief</button></p>
<h3>Send it to your supervisor</h3><p class="small muted">Your supervisor is your Pastor, or a leader your Pastor names. They read the brief on a private page and answer there. They do not need an account. Nobody approves for another person.</p>
${fld('sup_name', "Supervisor's name", {val: r.supervisor.name})}${fld('sup_role', 'Their role, and who named them', {val: r.supervisor.role, ph: 'Head of ushering, named by Pastor ...'})}${fld('sup_email', 'Their email address (leave it empty to send them the link yourself)', {val: r.supervisor.email, type: 'email'})}
<p class="row"><button class="btn cta">${r.sent_at ? 'Save and send it again' : 'Save and send for approval'}</button></p></form>`;
  } else h += briefRead(r.lines, b);
  if (r.link && !r.approved) h += `<p class="small"><b>Your supervisor's private link:</b><br><span style="word-break:break-all">${esc(r.link)}</span><br><button class="btn alt sm" data-act="pcopy" data-v="${esc(r.link)}">Copy the link</button> Send it to them by WhatsApp or text if they do not use email.</p>`;
  h += '</div>';
  // 2. the log
  h += `<div class="card"><h2 style="margin-top:0">2. Practicum Log</h2><p class="small muted">Form 2. Days 3 to 19. Write on the same day as the work. A line about an earlier day is marked "Written later", and that is honest. A line cannot be changed once it is saved.</p>`;
  if (!r.approved) h += '<p class="small">Your log opens when your supervisor has approved your brief.</p>';
  else {
    h += logRead(r.log);
    if (r.status === 'active') h += `<form data-form="plog" data-id="${r.enrollment_id}"><h3>Add a line</h3>${fld('day', 'Day of your intake', {type: 'number', val: r.day > 0 ? Math.min(r.day, 26) : 3})}${fld('done', 'What was done', {area: 1, rows: 3, req: 1})}${fld('who', 'Who (by number: Worker 1, Worker 2)', {})}${fld('learned', 'What I learned', {area: 1, rows: 3})}<p><button class="btn">Add this line</button></p></form>`;
  }
  h += '</div>';
  // 3. the presentation
  h += `<div class="card"><h2 style="margin-top:0">3. Recorded presentation</h2><p class="small muted">10 to 12 minutes, in your own voice, by Day 20 and no later than Day 21. No child may be seen, heard or named. Every adult seen, heard or named must first say a clear yes on Form 6. The video stays on the portal for marking only, and is deleted once your diploma is issued. If you do not receive the diploma, it is deleted when your intake, and any deferral or appeal, has closed.</p>`;
  if (r.video) h += `<video controls playsinline preload="metadata" src="${r.video.url}" style="width:100%;max-height:360px;background:#000;border-radius:6px"></video><p class="small muted">Uploaded ${fdate(r.video.at)}, ${mb(r.video.size)}. It has been handed in for marking.</p>`;
  if (r.status === 'active') h += `<p><label for="pvideo"><b>${r.video ? 'Upload a new video in its place' : 'Choose your video'}</b></label><input type="file" id="pvideo" accept="video/mp4,video/quicktime,video/webm,video/*" data-id="${r.enrollment_id}" data-max="${r.max_mb}" data-chunk="${r.chunk}"></p><p class="small muted">MP4 or MOV, up to ${r.max_mb} MB. Record at 480p or 720p so that the file is small enough. Keep this page open until the upload is finished.</p><p id="pvbar" class="small muted" role="status" hidden></p><p><button class="btn" data-act="pvsend">Upload my presentation</button></p>`;
  h += `</div><p class="small muted">Your Practicum Report (Form 5), Progress Reports and your supervisor's sign-off (Form 7) are handed in on your programme page, under CWS 137.</p>`;
  view(h);
};
// ----- the capstone (CHL 235): the same page with its own forms -----
const capAns = g => g.answer ? `<div class="note"><b>${esc(g.name || g.answer_name)}</b> answered on ${fdate(g.at || g.answer_at)}: <b>${esc(g.answer_word)}</b>.${g.note || g.answer_note ? `<br><span style="white-space:pre-wrap">${esc(g.note || g.answer_note)}</span>` : ''}${g.hold || g.answer_hold ? `<br><b>Leave alone, or wait for my yes:</b> <span style="white-space:pre-wrap">${esc(g.hold || g.answer_hold)}</span>` : ''}</div>` : '';
const capTag = g => ANS[g.answer] ? `<span class="tag ${ANS[g.answer][1]}">${ANS[g.answer][0]}</span>` : g.sent_at ? '<span class="tag amber">With your Pastor</span>' : '<span class="tag">Not sent yet</span>';
const capLines = (lines, b) => lines.map(([k, label, must]) => fld(k, label, {area: 1, rows: 3, val: b[k], req: must})).join('');
const capMeas = (a, mid, label) => a.map((m, i) => `<fieldset style="border:0;padding:0;margin:0 0 10px"><legend class="small"><b>Measure ${i + 1}${i ? ' (if there is one)' : ''}</b></legend>${fld('m' + i, 'What is counted', {val: m.m})}<div class="grid2">${fld('b' + i, 'Before', {val: m.before})}${mid === 'now' ? fld('x' + i, label, {val: m.now}) : ''}${fld('t' + i, mid === 'now' ? 'Target' : 'By Day 19', {val: m.target})}${mid === 'how' ? fld('x' + i, label, {val: m.how}) : ''}</div></fieldset>`).join('');
const capRead = f => { const v = {}; for (const el of f.elements) if (el.name && !/^(m|b|t|x)\d$|^sup_/.test(el.name)) v[el.name] = el.value; const mid = f.dataset.mid, g = n => f.elements[n] ? f.elements[n].value : ''; return {v, measures: mid ? [0, 1, 2].map(i => ({m: g('m' + i), before: g('b' + i), target: g('t' + i), [mid]: g('x' + i)})) : undefined}; };
const capIds = (html, k) => html.replace(/ (id|for)="f_/g, ` $1="${k}_`); // three forms on one page: each field keeps its own label
function capstonePage(r) {
  const id = r.enrollment_id, live = r.status === 'active', b = r.brief;
  let h = `<p class="small"><a href="#course/${id}">Back to my programme</a></p><h1>My capstone</h1><p class="lede">${esc(r.course || r.title)}${r.day > 0 ? `. Today is Day ${r.day} of your intake.` : ''}</p><p class="small muted">Write offices and numbers, and never a name. Nothing about a child, an illness, or what anybody gives, owes or earns. Abuse, a crime or danger does not belong here: it goes the same day to your Pastor and the safeguarding lead, and to the authorities where somebody is in danger.</p>`;
  h += `<div class="card"><div class="row sp"><h2 style="margin:0">1. Proposal</h2>${capTag({answer: r.answer, sent_at: r.sent_at})}</div><p class="small muted">Form 1. One page, approved by your Pastor by Day 2. Capstone Guide 1 teaches each line.</p>${capAns(r)}`;
  if (r.can_edit && live) h += `<form data-form="capprop" data-id="${id}" data-mid="how">${capLines(r.lines, b)}<h3>Your measures</h3><p class="small muted">Up to three. The first is needed.</p>${capMeas(b.measures, 'how', 'How we count, and who')}
<p class="row"><button type="button" class="btn alt" data-act="capsave">Save my proposal</button></p><h3>Send it to your Pastor</h3><p class="small muted">Your Pastor, or the leader your Pastor names, reads it on a private page and answers there. They do not need an account. If you are the senior Pastor, name somebody over you in the Lord, or a member of your board, as a witness. Nobody answers for another person.</p>
${fld('sup_name', 'Their name', {val: r.supervisor.name})}${fld('sup_role', 'Their office, and who named them', {val: r.supervisor.role})}${fld('sup_email', 'Their email address (leave it empty to send them the link yourself)', {val: r.supervisor.email, type: 'email'})}<p class="row"><button class="btn cta">${r.sent_at ? 'Save and send it again' : 'Save and send to my Pastor'}</button></p></form>`;
  else h += briefRead(r.lines, b);
  if (r.link && r.sent_at) h += `<p class="small"><b>Your Pastor's private link</b> (the same link for all three pages):<br><span style="word-break:break-all">${esc(r.link)}</span><br><button class="btn alt sm" data-act="pcopy" data-v="${esc(r.link)}">Copy the link</button> Send it by WhatsApp or text if they do not use email.</p>`;
  h += '</div>';
  const paper = (k, n, hint) => {
    const P0 = r.papers[k], pages = P0.pages, last = pages[pages.length - 1]; let o = `<div class="card"><div class="row sp"><h2 style="margin:0">${n}. ${esc(P0.title)}</h2>${last ? capTag(last) : ''}</div><p class="small muted">${hint}</p>`;
    pages.forEach((g, i) => { if (g.can_edit && i === pages.length - 1 && live) return; o += `${pages.length > 1 ? `<h3>Page ${i + 1}</h3>` : ''}${capAns(g)}<details><summary class="small">Read the page</summary>${briefRead(P0.lines, {...g.v, measures: g.measures || []})}</details>`; });
    const form = (v, m, fresh) => `<form data-form="cappaper" data-id="${id}" data-k="${k}" ${P0.measures ? 'data-mid="now"' : ''} ${fresh ? 'data-fresh="1"' : ''}>${capLines(P0.lines, v)}${P0.measures ? `<h3>2. The measures</h3>${capMeas(m, 'now', 'Now')}` : ''}<p class="row"><button type="button" class="btn alt" data-act="capsave">Save</button><button class="btn cta">Save and send to my Pastor</button></p></form>`;
    if (!live) return o + '</div>'; if (!r.approved) return o + '<p class="small">This page opens when your Pastor has approved your proposal.</p></div>';
    const start = b.measures.map(m => ({m: m.m, before: m.before, now: '', target: m.target}));
    if (!last) o += capIds(form({}, start, 0), k); else if (last.can_edit) o += capAns(last) + capIds(form(last.v, last.measures, 0), k);
    if (last && last.answer && last.answer !== 'no') o += `<details><summary class="small"><b>Begin a new page</b>, if something has to change again</summary>${capIds(form({}, last.measures || start, 1), k + '2')}</details>`;
    return o + '</div>';
  };
  h += paper('design', 2, 'Form 2. Decided by your Pastor by Day 8. Nothing is tried before your Pastor says yes. Capstone Guide 2 shows one filled in.');
  h += `<div class="card"><h2 style="margin-top:0">3. One Table, Nine Questions</h2><p class="small muted">Begun on Day 7, and added to each time a course opens. For each course write one of three: <b>carries</b>, <b>gives counsel</b>, or <b>not here, because ...</b> An honest "not here" counts as much as a tool that you used.</p>${live ? `<form data-form="captable" data-id="${id}">${r.table.lines.map(([k, l]) => fld(k, l, {area: 1, rows: 2, val: r.table.v[k]})).join('')}<p><button class="btn">Save my table</button></p></form>` : briefRead(r.table.lines, {...r.table.v, measures: []})}</div>`;
  h += `<div class="card"><h2 style="margin-top:0">4. Implementation Log</h2><p class="small muted">Form 3. Days 1 to 19, on the same evening. First what happened, and then what it means. A line about an earlier day is marked "Written later", and that is honest. A line cannot be changed once it is saved.</p>${logRead(r.log, 'capstone')}${live ? `<form data-form="plog" data-id="${id}"><h3>Add a line</h3>${fld('day', 'Day of your intake', {type: 'number', val: r.day > 0 ? Math.min(r.day, 26) : 1})}${fld('done', 'What we did, or what happened', {area: 1, rows: 3, req: 1})}${fld('who', 'What we saw, or what somebody said', {area: 1, rows: 3})}${fld('learned', 'What follows from it', {area: 1, rows: 3})}<p><button class="btn">Add this line</button></p></form>` : ''}</div>`;
  h += paper('halfway', 5, 'Form 4. Decided by your Pastor by Day 14. Use it again on any later day on which something has to be changed. Capstone Guide 3 shows one filled in.');
  h += `<div class="card"><h2 style="margin-top:0">6. Recording</h2><p class="small muted">12 to 15 minutes, in your own voice, by Day 20 (by the evening of Day 19 if you wish to be questioned on Day 20). Only the voice is allowed too: say so in the first sentence. No other people in the picture or the sound. It is kept for marking only, and is deleted once your diploma is issued. If you do not receive the diploma, it is deleted when your intake, and any deferral or appeal, has closed.</p>${r.video ? `${recPlay(r.video, 'metadata')}<p class="small muted">Uploaded ${fdate(r.video.at)}, ${mb(r.video.size)}. It has been handed in for marking.</p>` : ''}${live ? `<p><label for="pvideo"><b>${r.video ? 'Upload a new recording in its place' : 'Choose your recording'}</b></label><input type="file" id="pvideo" accept="video/*,audio/*" data-id="${id}" data-max="${r.max_mb}" data-chunk="${r.chunk}"></p><p class="small muted">A video (MP4 or MOV) or sound only (M4A, MP3, OGG or WAV), up to ${r.max_mb} MB. Keep this page open until the upload is finished.</p><p id="pvbar" class="small muted" role="status" hidden></p><p><button class="btn" data-act="pvsend">Upload my recording</button></p>` : ''}</div>`;
  const k = r.booking;
  h += `<div class="card"><h2 style="margin-top:0">7. Book your defence</h2><p class="small muted">Form 8. By the evening of Day 18, if you can. You may change it once. The telephone numbers serve for this one call, are seen only by the Academy, and are removed afterwards.</p>${k.set ? `<div class="note"><b>Your defence:</b> <span style="white-space:pre-wrap">${esc(k.set)}</span></div>` : ''}${k.sent ? `<p class="small">Sent ${fdate(k.at)}.${k.set ? '' : ' The Academy will write to you with the time.'}</p>` : ''}${live && k.sent < 2 ? `<form data-form="capbook" data-id="${id}">${k.lines.map(([n, l, must]) => fld(n, l, {area: n === 'times' || n === 'help' ? 1 : 0, rows: 3, val: k.v[n], req: must})).join('')}${chk('ready', 'I have read the nine kinds of question, and know that number 5 and number 8 always come', false, 1)}<p><button class="btn cta">${k.sent ? 'Change my booking' : 'Book my defence'}</button></p></form>` : briefRead(k.lines, {...k.v, measures: []})}</div>`;
  return h + `<p class="small muted">Your report (Form 5) with Form 6 behind it, and your Pastor's Sign-off (Form 7), are handed in on your programme page, under CHL 235.</p>`;
}
const recPlay = (x, pre) => x.sound ? `<audio controls preload="${pre}" src="${x.url}" style="width:100%"></audio>` : `<video controls playsinline preload="${pre}" src="${x.url}" style="width:100%;max-height:360px;background:#000;border-radius:6px"></video>`;
// what is written in the page's other forms is saved before the page is drawn again
const capKeep = async me => { for (const f of document.querySelectorAll('form[data-form=capprop],form[data-form=cappaper],form[data-form=captable]')) { if (f === me || f.dataset.fresh || ![...f.elements].some(el => el.name && el.defaultValue !== undefined && el.value !== el.defaultValue)) continue; try { await (f.dataset.form === 'captable' ? capTable(f) : capPut(f)); } catch {} } };
const capTable = f => api(`practicum/${f.dataset.id}/paper/table`, 'PUT', {v: capRead(f).v});
const capPut = f => { const o = capRead(f); return f.dataset.form === 'capprop' ? api('practicum/' + f.dataset.id, 'PUT', {brief: {...o.v, measures: o.measures}}) : api(`practicum/${f.dataset.id}/paper/${f.dataset.k}`, 'PUT', {...o, fresh: f.dataset.fresh === '1'}); };
A.capsave = async t => { const f = t.closest('form'); await capPut(f); toast('Saved.'); if (f.dataset.fresh) await capKeep(f), P.practicum(f.dataset.id); };
F.capprop = async (d, f) => {
  const id = f.dataset.id; await capPut(f); await capKeep(f); if (!String(d.sup_name || '').trim()) throw new Error("Your proposal is saved. Write your Pastor's name to send it.");
  if (!confirm('Send this proposal to your Pastor now? You cannot change it until they answer.')) return;
  const r = await api('practicum/' + id + '/send', 'POST', {name: d.sup_name, role: d.sup_role, email: d.sup_email});
  toast(r.supervisor.email ? 'Sent. Your Pastor has an email with the link.' : 'Saved. Now send your Pastor the private link on this page.'); P.practicum(id);
};
F.cappaper = async (d, f) => {
  const id = f.dataset.id; await capPut(f); delete f.dataset.fresh; await capKeep(f);
  if (!confirm('Send this page to your Pastor now? You cannot change it until they answer.')) return P.practicum(id);
  const r = await api(`practicum/${id}/paper/${f.dataset.k}`, 'POST', {}); toast(r.supervisor.email ? 'Sent. Your Pastor has an email with the link.' : 'Saved. Now send your Pastor the private link on this page.'); P.practicum(id);
};
F.captable = async (d, f) => { await capTable(f); toast('Your table is saved.'); };
F.capbook = async (d, f) => { await api(`practicum/${f.dataset.id}/paper/booking`, 'POST', {v: capRead(f).v}); await capKeep(f); toast('Your booking is sent.'); P.practicum(f.dataset.id); };
const briefOf = f => { const brief = {measures: [0, 1, 2].map(i => ({m: f.elements['m' + i].value, before: f.elements['b' + i].value, target: f.elements['t' + i].value}))}; for (const el of f.elements) if (el.name && !/^(m|b|t)\d$|^sup_/.test(el.name)) brief[el.name] = el.value; return brief; };
A.pbsave = async t => { const f = t.closest('form'); await api('practicum/' + f.dataset.id, 'PUT', {brief: briefOf(f)}); toast('Your brief is saved.'); };
F.pbrief = async (d, f) => {
  const id = f.dataset.id; await api('practicum/' + id, 'PUT', {brief: briefOf(f)});
  if (!String(d.sup_name || '').trim()) throw new Error("Your brief is saved. Write your supervisor's name to send it.");
  if (!confirm('Send this brief to your supervisor now? You cannot change it until they answer.')) return;
  const r = await api('practicum/' + id + '/send', 'POST', {name: d.sup_name, role: d.sup_role, email: d.sup_email});
  toast(r.supervisor.email ? 'Sent. Your supervisor has an email with the link.' : 'Saved. Now send your supervisor the private link on this page.'); P.practicum(id);
};
F.plog = async (d, f) => { await api('practicum/' + f.dataset.id + '/log', 'POST', {day: +d.day, done: d.done, who: d.who, learned: d.learned}); await capKeep(f); toast('Added to your log.'); P.practicum(f.dataset.id); };
A.pcopy = async t => { try { await navigator.clipboard.writeText(t.dataset.v); toast('Link copied.'); } catch { toast('Press and hold the link to copy it.', true); } };
A.pvsend = async t => {
  const inp = $('#pvideo'), file = inp && inp.files[0], bar = $('#pvbar'); if (!file) return toast('Choose your video first', true);
  const max = +inp.dataset.max * 1048576, chunk = +inp.dataset.chunk, id = inp.dataset.id, parts = Math.max(1, Math.ceil(file.size / chunk));
  if (file.size > max) return toast(`That video is ${mb(file.size)}. The most is ${inp.dataset.max} MB. Record at a lower quality and try again.`, true);
  t.disabled = true; bar.hidden = false; bar.textContent = 'Uploading: 0%';
  try {
    for (let i = 0; i < parts; i++) {
      let done = false, tries = 0, last;
      while (!done) {
        try {
          const res = await fetch(`/api/practicum/${id}/video?part=${i}&parts=${parts}&size=${file.size}`, {method: 'PUT', headers: {'x-cwa': '1', 'content-type': 'application/octet-stream'}, body: file.slice(i * chunk, (i + 1) * chunk), credentials: 'same-origin'});
          const j = await res.json().catch(() => ({})); if (!res.ok) { const e = new Error(j.error || 'The upload failed'); e.final = res.status < 500; throw e; }
          done = true;
        } catch (x) { last = x; if (x.final || ++tries >= 4) throw last; bar.textContent = 'The connection dropped. Trying again...'; await new Promise(ok => setTimeout(ok, 3000 * tries)); }
      }
      bar.textContent = `Uploading: ${Math.round((i + 1) / parts * 100)}%`;
    }
    await capKeep(); toast('Your recording is uploaded and handed in.'); P.practicum(id);
  } catch (x) { t.disabled = false; bar.hidden = true; toast(x.message || 'The upload failed. Please try again.', true); }
};
// the supervisor's page, by private link: no account is needed
P.brief = async key => {
  const r = await api('practicum-brief/' + encodeURIComponent(key));
  if (r.kind === 'capstone') {
    const form = (paper, hold) => `<form data-form="pbanswer" data-key="${esc(key)}" ${paper ? `data-paper="${paper}"` : ''}><h3>Your answer</h3><label class="chk"><input type="radio" name="answer" value="approved" required> <span>Approved</span></label><label class="chk"><input type="radio" name="answer" value="changes"> <span>Approved with these changes</span></label><label class="chk"><input type="radio" name="answer" value="no"> <span>${paper ? 'Not yet, or not this' : 'Not this one'}</span></label>${fld('note', paper ? 'What may be tried or changed and from which day, what you have changed, and what is told to the Church, by whom' : 'The changes or the reason. Also, if you wish: with whom the student may speak, and who walks with them', {area: 1, rows: 4})}${fld('hold', hold, {area: 1, rows: 2})}${fld('name', 'Your name and office', {req: 1, val: r.supervisor || ''})}<p><button class="btn cta">Send my answer</button></p></form>`;
    const sent = r.papers.filter(p => p.pages.length).reverse();
    return view(`<h1>A capstone in your Church</h1><p class="lede">${esc(r.student)}${r.church ? ', ' + esc(r.church) : ''}</p><p>${esc(r.student)} is studying <b>${esc(r.title)}</b> at Church Workers Academy, and works for 21 days on one real problem in your Church. You decide what is looked at, what is tried and what is told. Your no, or your "wait", costs the student no mark. No names of people stand on these pages. If you see one, ask the student to take it out.</p>
${sent.map(p => { const g = p.pages[p.pages.length - 1]; return `<div class="card"><h2 style="margin-top:0">${esc(p.title)}</h2>${briefRead(p.lines, {...g.v, measures: g.measures || []})}${capAns(g)}${g.answer === 'approved' ? '' : capIds(form(p.key, 'What has to wait for your yes'), p.key)}</div>`; }).join('')}
<div class="card"><h2 style="margin-top:0">Proposal</h2>${briefRead(r.lines, r.brief)}${r.answer === 'approved' ? `<div class="note">This proposal was approved on ${fdate(r.answer_at)}. Thank you, and God bless you.</div>` : `${r.answer ? `<div class="note">Your last answer was: <b>${esc(r.answer_word)}</b>. You may answer again.</div>` : ''}${sent.length ? '' : form('', 'What you ask the student to leave alone')}`}</div><p class="small muted">Only you should answer on this page. The Academy records each answer with its date.</p>`);
  }
  view(`<h1>Practicum project brief</h1><p class="lede">${esc(r.student)}${r.church ? ', ' + esc(r.church) : ''}</p><p>${esc(r.student)} is studying <b>${esc(r.title)}</b> at Church Workers Academy and has named you as the supervisor of their practicum: one real project in their own department, led over about three weeks. Please read the brief and give your answer. The student is marked on seeing a real need, planning with care, leading people well and telling the truth about the result, not on the size of the project.</p>
<div class="card">${briefRead(r.lines, r.brief)}</div>
${r.answer === 'approved' ? `<div class="note">This brief was approved on ${fdate(r.answer_at)}. Thank you, and God bless you.</div>` : `${r.answer ? `<div class="note">Your last answer was: <b>${esc(r.answer_word)}</b>. The student may have changed the brief since. You may answer again.</div>` : ''}<form class="card" data-form="pbanswer" data-key="${esc(key)}"><h2 style="margin-top:0">Your answer</h2>
<label class="chk"><input type="radio" name="answer" value="approved" required> <span>Approved</span></label><label class="chk"><input type="radio" name="answer" value="changes"> <span>Approved with these changes</span></label><label class="chk"><input type="radio" name="answer" value="no"> <span>Not this one</span></label>
${fld('note', 'The changes, or the reason (or a word to the student)', {area: 1, rows: 4})}${fld('hold', 'Anything which you ask the student not to touch', {area: 1, rows: 2})}${fld('name', 'Your name and role', {req: 1, val: r.supervisor || ''})}<p><button class="btn cta">Send my answer</button></p><p class="small muted">Only you should answer on this page. The Academy records the answer with its date.</p></form>`}`);
};
F.pbanswer = async (d, f) => {
  if (!d.answer) throw new Error('Choose your answer');
  const r = await api('practicum-brief/' + encodeURIComponent(f.dataset.key), 'POST', {answer: d.answer, note: d.note, hold: d.hold, name: d.name, paper: f.dataset.paper});
  if (r.paper) return view('<div class="card"><h1>Thank you</h1><p>Your answer is recorded and the Academy has told the student. God bless you and your Church.</p></div>');
  view(`<div class="card"><h1>Thank you</h1><p>${r.answer === 'no' ? 'The Academy has told the student, who will sit with you and choose again.' : 'Your answer is recorded and the Academy has told the student. Near the end of the project the student will ask you for a sign-off conversation of about thirty minutes.'} God bless you and your Church.</p></div>`);
};
A.pdefence = async t => { const when = prompt('The day, the time with its time zone, and how you will meet. The student receives these words by email.', t.dataset.v || ''); if (!when) return; await api(`staff/practicum/${t.dataset.id}/defence`, 'POST', {when}); toast('Saved. The student has been told.'); render(); };
A.pstaffok = async t => {
  const name = prompt("The supervisor's name and role"); if (!name) return; const note = prompt('How did they approve it? For example: By phone on 3 March'); if (!note) return;
  await api(`staff/practicum/${t.dataset.id}/approve`, 'POST', {name, note, paper: t.dataset.paper}); toast('Recorded.'); render();
};
})();
