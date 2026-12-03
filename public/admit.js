// Admissions pages: the public application, the prospectus, the private payment page,
// "choose your password" for new students, and the sign-in pages.
// Applicants have no account: they apply, the prospectus comes to their email, the school approves them
// (or the admin turns on automatic approval), they pay from a private link and then receive their login details.
(() => {
'use strict';
const {P, A, F, esc, money, fdate, api, view, toast, go, fld, sel, chk} = window.CWA;
const $ = s => document.querySelector(s), U = () => window.CWA.user(), C = () => window.CWA.cfg() || {};
const SITE = () => C().site || {};
const name = () => SITE().name || 'Church Workers Academy';
const opt = l => l.map(x => [x, x]);
const LOCK = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>';
const JOURNEY = [['Apply', 'One form, about ten minutes'], ['Prospectus', 'Sent to your email at once'], ['Admission', 'Our team reviews your application'], ['Pay', 'From the private link we send'], ['Study', 'Your login details arrive']];
const journey = now => `<ol class="journey">${JOURNEY.map((j, i) => `<li class="${i === now ? 'now' : ''}"><b>${j[0]}</b>${j[1]}</li>`).join('')}</ol>`;
const pw = (n, label, auto) => `<div class="pw">${fld(n, label, {type: 'password', req: 1, attrs: `minlength="8" autocomplete="${auto}"`})}<button type="button" data-act="pwshow" aria-controls="f_${n}" aria-pressed="false">Show</button></div>`;
A.pwshow = t => { const i = document.getElementById(t.getAttribute('aria-controls')), on = i.type === 'password'; i.type = on ? 'text' : 'password'; t.textContent = on ? 'Hide' : 'Show'; t.setAttribute('aria-pressed', String(on)); i.focus(); };
const turnstile = () => {
  const c = C(); if (!c.turnstile) return;
  if (!document.getElementById('ts-js')) { const s = document.createElement('script'); s.id = 'ts-js'; s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'; s.async = true; document.head.appendChild(s); }
  else if (window.turnstile) window.turnstile.render('.cf-turnstile');
};
const tsBox = () => C().turnstile ? `<div class="cf-turnstile" data-sitekey="${esc(C().turnstile)}" style="margin-top:12px"></div>` : '';
const after = () => { let n = ''; try { n = sessionStorage.next || ''; sessionStorage.next = ''; } catch {} const u = U(); go(n && !/^(login|register|welcome|reset)/.test(n) ? n : (u && u.role === 'director' ? 'director' : u && u.role !== 'student' ? 'staff' : 'dashboard')); };

// ---------- the doorway: a navy side with the school's promise, and the form ----------
const door = (side, main) => view(`<div class="door-page"><div class="side"><div class="arch" aria-hidden="true"><span class="cross"></span></div>${side}</div><div class="main"><div>${main}</div></div></div>`);
const SECURE = `<p class="secure">${LOCK}<span>Your connection is encrypted. We never ask for your password by email, phone or WhatsApp.</span></p>`;

const loginPage = (kind) => {
  if (U()) return after();
  const lect = kind === 'lecturer';
  door(`<h1>${lect ? 'Lecturer portal' : 'Welcome back'}</h1><p>${lect ? 'Mark work, answer questions and follow your students, wherever you teach from.' : 'Your courses, lecture notes, results and certificates, in one place.'}</p><ul><li>Lecture notes, audio and video in every course</li><li>Exams marked as soon as you finish</li><li>Certificates you can verify online</li></ul>`,
    `<h2>${lect ? 'Sign in to teach' : 'Sign in to the student portal'}</h2><p class="muted">${lect ? 'For lecturers only. Students use the <a href="#login">student portal</a>.' : 'Use the email address you applied with.'}</p>
<form class="card" data-form="${lect ? 'llogin' : 'login'}">${fld('email', 'Email', {type: 'email', req: 1, attrs: 'autocomplete="username" autocapitalize="off" spellcheck="false"'})}${pw('password', 'Password', 'current-password')}<div id="code"></div><p class="row sp" style="margin-top:14px"><button class="btn cta">Sign in</button><a href="#forgot">Forgot your password?</a></p></form>
${SECURE}${lect ? '' : `<p class="fine">New to the Academy? <a href="#apply">Apply for admission</a>. Want to try first? <a href="#free">Start the free course</a>.<br>Lecturers: <a href="#lecturer-login">sign in here</a>.</p>`}`);
};
P.login = () => loginPage('student');
P['lecturer-login'] = () => loginPage('lecturer');

P.forgot = () => door(`<h1>Forgotten your password?</h1><p>It happens. We send a link to your email and you choose a new one.</p>`,
  `<h2>Reset your password</h2><p class="muted">Enter the email address you use for the portal.</p><form class="card" data-form="forgot">${fld('email', 'Email', {type: 'email', req: 1, attrs: 'autocomplete="email"'})}<p><button class="btn cta">Send me a reset link</button></p></form>${SECURE}<p class="fine">Remembered it? <a href="#login">Sign in</a>. Still waiting for your first login details? They arrive by email once your tuition is paid.</p>`);
F.forgot = async d => { await api('forgot', 'POST', d); $('.door-page .main > div').innerHTML = `<h2>Check your email</h2><p>If <b>${esc(d.email)}</b> has a portal account, a reset link is on its way. It works for one hour.</p><p class="fine">Nothing after ten minutes? Check your spam folder, or <a href="#contact">contact us</a>.</p><p><a class="btn alt" href="#login">Back to sign in</a></p>`; };

const setPw = (t, first) => door(first ? `<h1>Welcome to the Academy</h1><p>Your place is confirmed. Choose a password and your student portal opens.</p><ul><li>Your login is your email address</li><li>Use 8 or more characters</li><li>This link works once</li></ul>` : `<h1>A new password</h1><p>Choose a password you do not use anywhere else.</p>`,
  `<h2>${first ? 'Choose your password' : 'Choose a new password'}</h2><form class="card" data-form="reset"><input type="hidden" name="token" value="${esc(t)}"><input type="hidden" name="first" value="${first ? 1 : ''}">${pw('password', 'Password (8 or more characters)', 'new-password')}${pw('password2', 'Type it again', 'new-password')}<p><button class="btn cta">${first ? 'Save and open my portal' : 'Save my password'}</button></p></form>${SECURE}`);
P.reset = t => setPw(t, false);
P.welcome = t => setPw(t, true);
F.reset = async d => {
  if (d.password !== d.password2) throw new Error('The two passwords are different. Please type them again.');
  await api('reset', 'POST', {token: d.token, password: d.password});
  toast(d.first ? 'Password saved. Sign in with your email and new password.' : 'Password saved. Please sign in.'); go('login');
};

// The free account is only for the free course. Paid programmes start with an application.
const oldRegister = P.register;
P.register = async () => {
  if (U()) return after();
  await oldRegister();
  const h = $('#app h1'); if (!h) return;
  h.textContent = 'Create a free account';
  h.insertAdjacentHTML('afterend', `<p class="muted">A free account opens the free course at once. For a certificate or diploma programme, <a href="#apply">apply for admission</a> instead: you receive your login details after you are admitted and have paid.</p>`);
  const p = $('#app input[name=password]'); if (p) { const w = document.createElement('div'); w.className = 'pw'; p.parentNode.insertBefore(w, p.previousElementSibling); w.append(p.previousElementSibling, p); w.insertAdjacentHTML('beforeend', '<button type="button" data-act="pwshow" aria-controls="f_password" aria-pressed="false">Show</button>'); }
  const b = $('#app form[data-form=register] button:not([type])'); if (b) { b.textContent = 'Create my free account'; b.classList.add('cta'); }
};

// ---------- the public application ----------
const oldApply = P.apply;
P.apply = async pid => {
  if (U()) return oldApply(pid);
  const c = C();
  if (!c.intake_open) return view(`<section class="sec"><h1>Applications are closed right now</h1><p class="lede">We open applications again before the next intake. Read the <a href="#prospectus">prospectus</a> in the meantime, or <a href="#info">ask us to tell you</a> when they open.</p></section>`);
  const ps = (await api('programs')).filter(p => p.fee > 0);
  const first = ps.some(p => p.id == pid) ? pid : '';
  const runs = c.runs_on && c.runs && c.runs.length ? c.runs : null;
  view(`<div class="apply-head"><h1>Apply for admission</h1><p class="lede">One form, about ten minutes. Our prospectus comes to your email as soon as you send it.</p>${journey(0)}</div>
<div class="apply-wrap"><form class="card apply-form" data-form="admit" novalidate>
<fieldset><legend>About you</legend><div class="two"><div>${fld('name', 'Full name', {req: 1, attrs: 'autocomplete="name" maxlength="100"', hint: 'As it should appear on your certificate.'})}</div><div>${fld('known_as', 'What should we call you? (optional)', {attrs: 'autocomplete="nickname" maxlength="40"'})}</div>
<div>${fld('email', 'Email', {type: 'email', req: 1, attrs: 'autocomplete="email" autocapitalize="off" spellcheck="false"', hint: 'Your prospectus, decision and login details come here.'})}</div><div>${fld('phone', 'Phone or WhatsApp number', {type: 'tel', req: 1, attrs: 'autocomplete="tel"', ph: '+234 803 000 0000'})}</div>
<div>${fld('country', 'Country', {req: 1, attrs: 'autocomplete="country-name"'})}</div><div>${fld('state', 'State or city (optional)', {attrs: 'autocomplete="address-level1"'})}</div></div></fieldset>
<fieldset><legend>Your church and ministry</legend><div class="two"><div>${fld('church', 'Your church', {req: 1})}</div><div>${fld('role_text', 'Your role in church (optional)', {ph: 'Usher, cell leader, pastor'})}</div>
<div>${fld('pastor_name', 'Your pastor’s name', {req: 1})}</div><div>${fld('pastor_phone', 'Your pastor’s phone (optional)', {type: 'tel'})}</div>
<div>${sel('years', 'Years serving in ministry', [['', 'Choose'], ...opt(['Less than 1', '1 to 2', '3 to 5', '6 to 10', 'More than 10'])])}</div><div>${sel('education', 'Highest education', [['', 'Choose'], ...opt(['Secondary school', 'Diploma or OND', 'Bachelor’s degree', 'Master’s or higher', 'Other'])])}</div></div></fieldset>
<fieldset><legend>Your programme</legend>${ps.length ? sel('program_id', 'Programme', [['', 'Choose a programme'], ...ps.map(p => [p.id, `${p.title}: ${money(p.fee)}`])], first) : '<p class="err">No programme is open for applications right now.</p>'}<p class="small muted" id="pnote"></p>
${runs ? sel('run', 'The intake you want to join', runs.map(r => [r.start, r.label + (r.open ? ', open now' : '') + (r.scholarship ? `, ${r.scholarship.percent}% scholarship` : '')])) + '<p class="small muted">Each programme lasts 30 days. Your classes open on the first day of your intake.</p>' : ''}
${sel('route', 'How you qualify', [['prerequisite', 'I completed the programme before this one, or this is the first one'], ['rpl', 'Recognition of Prior Learning: years of service, no certificate']])}
<div id="rpl" hidden>${fld('rpl_portfolio', 'Your service and training so far', {area: 1, rows: 3, ph: 'Where you have served, for how long, and any training you have had.'})}<p class="small muted">We will ask for a letter from your pastor or overseer, and you sit a short placement assessment.</p></div></fieldset>
<fieldset><legend>Your story</legend>${fld('testimony', 'Why do you want to study? (optional)', {area: 1, rows: 3})}${sel('heard', 'How did you hear about us? (optional)', [['', 'Choose'], ...opt(['WhatsApp', 'My church', 'A friend', 'Facebook or Instagram', 'YouTube', 'Google search', 'Other'])])}</fieldset>
<fieldset><legend>Your agreement</legend>${chk('confirm', 'The information I have given is true.', false)}${chk('consent', 'I am 18 or older (or my parent or guardian agrees), and I agree to the <a href="#page/privacy" target="_blank">Privacy Policy</a> and <a href="#page/terms" target="_blank">Terms</a>.', false)}${tsBox()}
<p style="margin-top:18px"><button class="btn cta">Send my application</button></p><p class="small muted">No payment now. You pay only after you are admitted.</p></fieldset></form>
<aside class="card"><h2>Before you start</h2><p>Have these ready:</p><ul><li>Your church and your pastor’s name</li><li>The programme and intake you want</li><li>An email address you check often</li></ul><p class="small muted">Not sure which programme fits? <a href="#finder">Find my course</a> or read the <a href="#prospectus">prospectus</a>.</p></aside></div>
<p class="fine" style="margin-top:22px">Already a student? <a href="#login">Sign in</a> and apply from your portal. Only want the free course? <a href="#free">Start it here</a>, no application needed.</p>`);
  const note = () => { const p = ps.find(x => x.id == $('#f_program_id').value), n = $('#pnote'); if (n) n.textContent = !p ? '' : [p.prereq ? `Comes after ${p.prereq}. We check this before admission.` : '', p.require_docs ? 'This programme asks for credentials. We will email you about them.' : ''].filter(Boolean).join(' '); };
  const pr = $('#f_program_id'); if (pr) { pr.addEventListener('change', note); note(); }
  $('#f_route').addEventListener('change', e => { $('#rpl').hidden = e.target.value !== 'rpl'; });
  turnstile();
};
F.admit = async (d, f) => {
  const miss = [...f.querySelectorAll('[required]')].find(i => !i.value.trim());
  if (miss) { miss.focus(); throw new Error('Please fill in: ' + (f.querySelector(`label[for="${miss.id}"]`) || {}).textContent); }
  if (!d.program_id) { $('#f_program_id').focus(); throw new Error('Choose a programme'); }
  if (!d.confirm) throw new Error('Please confirm that the information you gave is true');
  if (!d.consent) throw new Error('Please accept the Privacy Policy and Terms to continue');
  const r = await api('admissions/apply', 'POST', {...d, program_id: +d.program_id});
  window.scrollTo(0, 0);
  view(`<section class="sec done-apply"><h1>Thank you. Your application is in.</h1>${journey(r.status === 'approved' ? 3 : 2)}
<div class="pair"><div><h2>What happens now</h2>${r.status === 'approved'
    ? `<p>You meet the requirements for <b>${esc(r.programme)}</b>, so you are admitted. We have emailed you the prospectus and a private link to pay your tuition.</p><p>As soon as you have paid, your login details for the student portal come to the same email.</p>`
    : `<p>We have emailed you our prospectus. Our admissions team now reviews your application for <b>${esc(r.programme)}</b> and emails you the decision, usually within a few working days.</p>${r.needs_docs ? '<p>This programme asks for credentials. We will tell you by email what to send.</p>' : ''}<p>When you are admitted, we send a private link to pay. Your login details follow as soon as you have paid.</p>`}
<p class="small muted">Nothing in your inbox after ten minutes? Look in your spam folder, then <a href="#contact">contact us</a>.</p></div>
<div class="card"><h3>While you wait</h3><p><a class="btn" href="#prospectus">Read the prospectus</a></p><p><a class="btn alt" href="#free">Try the free course</a></p></div></div></section>`);
};

// ---------- the private payment page (from the email) ----------
P.offer = async key => {
  const o = await api('offer/' + encodeURIComponent(key));
  const paid = o.status !== 'pending_payment' || o.due <= 0;
  view(`<section class="sec offer"><h1>${paid ? 'Your place is paid' : `Congratulations, ${esc(o.name.split(/\s+/)[0])}`}</h1>${journey(paid ? 4 : 3)}
<div class="pair"><div class="card"><h2 class="h3">${esc(o.title)}</h2><table class="facts-t">${o.level ? `<tr><th>Level</th><td>${esc(o.level.charAt(0).toUpperCase() + o.level.slice(1))}</td></tr>` : ''}${o.duration ? `<tr><th>Length</th><td>${esc(o.duration)}</td></tr>` : ''}${o.intake ? `<tr><th>Your intake</th><td>${esc(o.intake)}</td></tr>` : ''}<tr><th>Tuition</th><td>${money(o.fee)}</td></tr>${!paid ? `<tr><th>To pay now</th><td><b>${money(o.due)}</b> (US dollars)</td></tr>` : ''}</table>
${paid ? `<p>Your login details are in your email. <a href="#login">Sign in</a></p>` : `<p><button class="btn cta" data-act="offerpay" data-k="${esc(key)}">Pay and confirm my place</button></p><p class="small muted">Pay with a card from any country. Your bank converts from your own currency and may add a small fee.</p>${!o.paystack && !o.dev ? '<p class="err small">Online payment is not switched on yet. Please contact the school to pay.</p>' : ''}${o.dev ? '<div class="note">Test mode: no real money is taken.</div>' : ''}<div id="dev"></div>`}</div>
<div><h2>After you pay</h2><p>We email your login details straight away: your login is your email address, and a one-time link lets you choose your password.</p><p class="secure">${LOCK}<span>This page is private to you. Do not share the link.</span></p><p class="small muted">Have a scholarship or sponsorship code? Sign in after you pay, or <a href="#contact">contact us</a> before you pay and we apply it for you.</p></div></div></section>`);
};
A.offerpay = async t => {
  const r = await api('offer/' + encodeURIComponent(t.dataset.k) + '/pay', 'POST');
  if (r.url) { location.href = r.url; return; }
  $('#dev').innerHTML = `<div class="card"><p>Test payment of ${esc(r.amount)} ready.</p><button class="btn" data-act="offerdev" data-ref="${esc(r.ref)}">Simulate a successful payment</button></div>`;
};
A.offerdev = async t => { await api('pay/dev-confirm', 'POST', {ref: t.dataset.ref}); go('paid/' + t.dataset.ref); };

// After paying, a new student is not signed in yet: send them to their email, not to a course they cannot open.
const oldPaid = P.paid;
P.paid = async ref => {
  if (U()) return oldPaid(ref);
  view('<section class="sec"><p>Confirming your payment...</p></section>'); let r;
  for (let i = 0; i < 4; i++) { r = await api('pay/verify', 'POST', {ref}); if (r.status === 'paid') break; await new Promise(ok => setTimeout(ok, 2500)); }
  if (r.status !== 'paid' || r.kind !== 'tuition') return oldPaid(ref);
  view(`<section class="sec"><h1>Payment received. Welcome to the Academy.</h1>${journey(4)}<div class="pair"><div><h2>Check your email</h2><p>Your login details are on their way: your login is your email address, and a one-time link lets you choose your password. The link works for 14 days.</p><p class="small muted">Nothing after ten minutes? Look in your spam folder, then <a href="#contact">contact us</a>.</p></div><div class="card"><h3>Already chosen your password?</h3><p><a class="btn cta" href="#login">Sign in</a></p></div></div></section>`);
};

// ---------- the prospectus: built from the site, printable ----------
P.prospectus = async () => {
  const s = SITE(), h = s.home || {}, c = C();
  const [ps, pol] = await Promise.all([api('programs'), api('policies').catch(() => [])]);
  const paid = ps.filter(p => p.fee > 0), free = ps.find(p => p.fee <= 0);
  const runs = c.runs_on && c.runs ? c.runs.slice(0, 6) : [];
  const byLevel = {}; for (const p of paid) (byLevel[p.level || 'Programmes'] = byLevel[p.level || 'Programmes'] || []).push(p);
  view(`<article class="prospectus">
<header class="cover"><div class="arch" aria-hidden="true"><span class="cross"></span></div><h1>${esc(name())}</h1><p class="lede">Prospectus ${new Date().getFullYear()}</p><span class="seal"></span><p>${esc(h.statement || '')} ${esc(h.sub || '')}</p><p class="noprint" style="margin-top:28px"><a class="btn cta" href="#apply">Apply for admission</a> <button class="btn alt on-navy" data-act="print">Print or save as PDF</button></p></header>
<section><h2>The Academy</h2><p>${esc(h.about || '')}</p></section>
${h.tracks && h.tracks.length ? `<section><h2>Three tracks, one pathway</h2><div class="ledger">${h.tracks.map((t, i) => `<div><span class="num" aria-hidden="true">${(i + 1) * 100}</span><span class="lv">${esc(t.level)}</span><h3>${esc(t.title)}</h3><p>${esc(t.text)}</p><p class="small muted">${esc(t.who)}</p></div>`).join('')}</div></section>` : ''}
<section><h2>Programmes and fees</h2><p>All fees are in US dollars and paid in full before classes open. Every programme lasts 30 days.</p>${Object.entries(byLevel).map(([lv, l]) => `<h3 class="lvl">${esc(lv.charAt(0).toUpperCase() + lv.slice(1))}</h3><div class="scroll"><table class="fees"><tr><th>Programme</th><th>Entry</th><th>Tuition</th></tr>${l.map(p => `<tr><td><a href="#programme/${p.id}">${esc(p.title)}</a></td><td class="small">${p.prereq ? 'After ' + esc(p.prereq) : 'Open entry'}${p.require_docs ? '; credentials needed' : ''}</td><td>${money(p.fee)}</td></tr>`).join('')}</table></div>`).join('')}
${c.repeat_percent ? `<p class="small muted">If you need to repeat a programme, the repeat fee is ${c.repeat_percent}% of the normal fee.</p>` : ''}${free ? `<p>Not ready to apply? <b>${esc(free.title)}</b> is free and opens at once. <a href="#free">Start it here</a>.</p>` : ''}</section>
${runs.length ? `<section><h2>Intakes</h2><p>We open new intakes through the year. Intakes open and close by the calendar date wherever you live.</p><ul class="plain">${runs.map(r => `<li><b>${esc(r.label)}</b>${r.open ? `: open now, join by ${fdate(r.join_until)}` : ''}${r.scholarship ? `, ${r.scholarship.percent}% scholarship` : ''}</li>`).join('')}</ul></section>` : ''}
${h.features && h.features.length ? `<section><h2>How studying works</h2><div class="feats">${h.features.map(f => `<div><h3>${esc(f.t)}</h3><p>${esc(f.d)}</p></div>`).join('')}</div><p>Everything is taught in English and fully online. You study on your phone or computer, take each exam when you are ready and see the result straight after it.</p></section>` : ''}
<section><h2>How to join</h2>${journey(-1)}<p>Apply with one form. When you are admitted we email you a private link to pay. As soon as you have paid, your login details arrive and your classes open on the first day of your intake.</p></section>
${pol.length ? `<section><h2>Policies</h2><p>The rules of the Academy apply to every student and member of staff. Read them before you apply.</p><ul class="plain cols">${pol.map(x => `<li><a href="#page/${esc(x.slug)}">${esc(x.title)}</a></li>`).join('')}</ul></section>` : ''}
<section class="noprint"><h2>Ready?</h2><p><a class="btn cta" href="#apply">Apply for admission</a> <a class="btn alt" href="#info">Ask us a question</a></p></section>
<p class="small muted">${esc(name())}. Prospectus printed from ${esc(location.host)} on ${fdate(new Date().toISOString())}. Fees and intakes can change; the website always shows the current ones.</p>
</article>`);
};
})();
