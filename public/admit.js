// Admissions pages: the public application, the prospectus, the private payment page and
// "choose your password" for new students. Applicants have no account: they apply, the prospectus comes
// to their email, the school approves them (or the admin turns on automatic approval in Settings),
// they pay from a private link and then receive their login details. The free course is by application too, with nothing to pay.
(() => {
'use strict';
const {P, A, F, esc, money, fdate, api, view, toast, go, fld, sel, chk} = window.CWA;
const $ = s => document.querySelector(s), U = () => window.CWA.user(), C = () => window.CWA.cfg() || {};
const SITE = () => C().site || {};
const opt = l => l.map(x => [x, x]);
const COUNTRIES = ["Afghanistan", "Åland Islands", "Albania", "Algeria", "American Samoa", "Andorra", "Angola", "Anguilla", "Antigua and Barbuda", "Argentina", "Armenia", "Aruba", "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain", "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bermuda", "Bhutan", "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "British Virgin Islands", "Brunei", "Bulgaria", "Burkina Faso", "Burundi", "Cambodia", "Cameroon", "Canada", "Cape Verde", "Caribbean Netherlands", "Cayman Islands", "Central African Republic", "Chad", "Chile", "China", "Christmas Island", "Cocos (Keeling) Islands", "Colombia", "Comoros", "Congo, Democratic Republic of the", "Congo, Republic of the", "Cook Islands", "Costa Rica", "Croatia", "Cuba", "Curaçao", "Cyprus", "Czechia (Czech Republic)", "Côte d'Ivoire (Ivory Coast)", "Denmark", "Djibouti", "Dominica", "Dominican Republic", "Ecuador", "Egypt", "El Salvador", "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini (Swaziland)", "Ethiopia", "Falkland Islands", "Faroe Islands", "Fiji", "Finland", "France", "French Guiana", "French Polynesia", "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Gibraltar", "Greece", "Greenland", "Grenada", "Guadeloupe", "Guam", "Guatemala", "Guernsey", "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Honduras", "Hong Kong", "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Isle of Man", "Israel", "Italy", "Jamaica", "Japan", "Jersey", "Jordan", "Kazakhstan", "Kenya", "Kiribati", "Kosovo", "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho", "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg", "Macao", "Madagascar", "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands", "Martinique", "Mauritania", "Mauritius", "Mayotte", "Mexico", "Micronesia", "Moldova", "Monaco", "Mongolia", "Montenegro", "Montserrat", "Morocco", "Mozambique", "Myanmar", "Namibia", "Nauru", "Nepal", "Netherlands", "New Caledonia", "New Zealand", "Nicaragua", "Niger", "Nigeria", "Niue", "Norfolk Island", "North Korea", "North Macedonia", "Northern Mariana Islands", "Norway", "Oman", "Pakistan", "Palau", "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines", "Pitcairn Islands", "Poland", "Portugal", "Puerto Rico", "Qatar", "Romania", "Russia", "Rwanda", "Réunion", "Saint Barthélemy", "Saint Helena", "Saint Kitts and Nevis", "Saint Lucia", "Saint Martin", "Saint Pierre and Miquelon", "Saint Vincent and Grenadines", "Samoa", "San Marino", "Saudi Arabia", "Senegal", "Serbia", "Seychelles", "Sierra Leone", "Singapore", "Sint Maarten", "Slovakia", "Slovenia", "Solomon Islands", "Somalia", "South Africa", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan", "Suriname", "Svalbard and Jan Mayen", "Sweden", "Switzerland", "Syria", "São Tomé and Príncipe", "Taiwan", "Tajikistan", "Tanzania", "Thailand", "Timor-Leste", "Togo", "Tokelau", "Tonga", "Trinidad and Tobago", "Tunisia", "Turkmenistan", "Turks and Caicos Islands", "Tuvalu", "Türkiye (Turkey)", "US Virgin Islands", "Uganda", "Ukraine", "United Arab Emirates", "United Kingdom", "United States", "Uruguay", "Uzbekistan", "Vanuatu", "Vatican City", "Venezuela", "Vietnam", "Wallis and Futuna", "Western Sahara", "Yemen", "Zambia", "Zimbabwe"];
const countrySel = (val, req = true) => sel('country', 'Country', [['', 'Choose your country'], ...opt(COUNTRIES)], val, {req});
window.CWA.countrySel = countrySel;
const STEPS = [['Apply', 'One form, about ten minutes.'], ['Prospectus', 'Sent to your email at once.'], ['Admission', 'Our team reviews your application.'], ['Pay', 'From the private link we email you.'], ['Study', 'Your login details arrive by email.']];
const journey = now => `<ol class="journey" id="journey">${STEPS.map((s, i) => `<li data-step="${i}" class="${i === now ? 'now' : i < now ? 'done' : ''}"><b>${s[0]}</b> <span>${s[1]}</span></li>`).join('')}</ol>`;
const turnstile = () => {
  const c = C(); if (!c.turnstile) return;
  if (!document.getElementById('ts-js')) { const s = document.createElement('script'); s.id = 'ts-js'; s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'; s.async = true; document.head.appendChild(s); }
  else if (window.turnstile) window.turnstile.render('.cf-turnstile');
};

// ---------- sign-in pages: point new people to the application, not to a free account ----------
const oldLogin = P.login;
P.login = async () => {
  await oldLogin(); if (U()) return;
  const extra = $('#app form[data-form=login] p.small');
  if (extra) extra.innerHTML = '<a href="#forgot">Forgot your password?</a> | New here? <a href="#apply">Apply for admission</a> | <a href="#free">Free course</a> | <a href="#lecturer-login">Lecturer portal</a>';
  const h = $('#app h1'); if (h) h.insertAdjacentHTML('afterend', '<p class="small muted">Applied recently? Your login details come by email once you are admitted (for a paid programme, once you have paid).</p>');
};
const oldRegister = P.register;
P.register = async () => {
  await oldRegister(); if (U()) return;
  const h = $('#app h1'); if (!h) return;
  h.textContent = 'Create a free account';
  h.insertAdjacentHTML('afterend', '<p class="muted">With an account you can apply from your portal, sign up your workers as a Pastor, and give. To study, <a href="#apply">apply for admission</a>, the free course too. New students receive their login details when they are admitted.</p>');
};

// ---------- the waiting list of a programme that is closed for now ----------
P.waitlist = async id => {
  const p = await api('programs/' + Number(id)), u = U();
  if (p.admission !== 'waitlist') return go('apply/' + p.id);
  view(`<p><a href="#programmes">&larr; All programmes</a></p><h1>${esc(p.title)}</h1><p><span class="tag amber">Opening soon</span></p>${p.pitch || (p.facts && p.facts.pitch) ? `<p class="lede">${esc((p.pitch || p.facts.pitch).learn)}</p>` : ''}<div class="card"><p>${esc(window.CWA.closedNote(p))}</p></div>${p.fee > 0 ? '<p>Do not wait to begin. <a href="#free">Start with the free course</a> while this programme is getting ready.</p>' : ''}
<h2>Join the waiting list</h2><form class="card" data-form="waitjoin" novalidate><p class="reqnote"><span class="req">*</span> Required</p><input type="hidden" name="program_id" value="${p.id}">${fld('name', 'Full name', {req: 1, val: u ? u.name : '', attrs: 'autocomplete="name" maxlength="100"'})}${fld('email', 'Email', {type: 'email', req: 1, val: u ? u.email : '', attrs: 'autocomplete="email" autocapitalize="off" spellcheck="false"', hint: 'We email you here as soon as it opens.'})}${fld('phone', 'Phone or WhatsApp number (optional)', {type: 'tel', val: u ? u.phone || '' : ''})}${countrySel(u ? u.country || '' : '', false)}${fld('church', 'Your church (optional)', {val: u ? u.church || '' : ''})}${chk('consent', 'I agree to the <a href="#page/privacy" target="_blank">Privacy Policy</a>.', false, true)}${C().turnstile ? `<div class="cf-turnstile" data-sitekey="${esc(C().turnstile)}" style="margin-top:10px"></div>` : ''}<p><button class="btn">Join the waiting list</button></p></form>
<p class="small">See the <a href="#programme/${p.id}">programme details</a> or <a href="#programmes">other programmes</a>.</p>`);
  turnstile();
};
F.waitjoin = async (d, f) => {
  const ts = f.querySelector('[name="cf-turnstile-response"]');
  const r = await api('waitlist', 'POST', {...d, program_id: +d.program_id, consent: !!d.consent, 'cf-turnstile-response': ts ? ts.value : ''});
  if (r.open) { toast('Good news: it is open now.'); return go('programme/' + d.program_id); }
  view(`<h1>You are on the waiting list</h1><div class="card"><p>Thank you, ${esc(d.name)}. We have sent a confirmation to <b>${esc(d.email)}</b>. We will email you as soon as it opens. You do not need to do anything until then.</p><p><a class="btn alt" href="#programmes">See the programmes</a> <a class="btn alt" href="#blog">Read the blog</a></p></div>`);
  scrollTo(0, 0);
};

// ---------- the public application ----------
const oldApply = P.apply;
P.apply = async pid => {
  if (U()) return oldApply(pid);
  const c = C();
  if (!c.intake_open) return view('<h1>Applications are closed right now</h1><div class="card"><p>We open applications again before the next intake. Read the <a href="#prospectus">prospectus</a> in the meantime, or <a href="#info">ask us to tell you</a> when they open.</p></div>');
  const paid = (await api('programs')).sort((a, b) => (a.fee > 0) - (b.fee > 0)), shut = paid.find(p => p.id == pid && p.admission === 'waitlist'); if (shut) return go('waitlist/' + shut.id);
  const ps = paid.filter(p => p.admission !== 'waitlist'), first = ps.some(p => p.id == pid) ? pid : '';
  if (!ps.length) return view('<h1>Apply for admission</h1><div class="card"><p>No programme is open for applications right now. Choose a <a href="#programmes">programme</a> and join its waiting list. We will email you as soon as applications open.</p></div>');
  const runs = c.runs_on && c.runs && c.runs.length ? c.runs : null;
  view(`<h1>Apply for admission</h1><p class="lede">You are willing to serve. Now prepare to serve well. Fill in one form. Our prospectus comes to your email as soon as you send it. There is nothing to pay now.</p>${journey(0)}
<form class="card" data-form="admit" novalidate><p class="reqnote"><span class="req">*</span> Required</p>
<h3>About you</h3>${fld('name', 'Full name', {req: 1, attrs: 'autocomplete="name" maxlength="100"', hint: 'As it should appear on your certificate.'})}${fld('email', 'Email', {type: 'email', req: 1, attrs: 'autocomplete="email" autocapitalize="off" spellcheck="false"', hint: 'Your prospectus, decision and login details come to this address.'})}${fld('phone', 'Phone or WhatsApp number', {type: 'tel', req: 1, attrs: 'autocomplete="tel"'})}${countrySel('')}${fld('state', 'State or city (optional)')}
<h3 style="margin-top:20px">Your church and ministry</h3>${fld('church', 'Your church', {req: 1})}${fld('pastor_name', 'Your pastor’s name', {req: 1})}${fld('pastor_phone', 'Your pastor’s phone (optional)', {type: 'tel'})}${fld('role_text', 'Your role in church', {req: 1, ph: 'For example usher, cell leader, pastor'})}${sel('years', 'Years serving in ministry', [['', 'Choose'], ...opt(['Less than 1', '1 to 2', '3 to 5', '6 to 10', 'More than 10'])])}
<h3 style="margin-top:20px">Education</h3>${sel('education', 'Highest education', [['', 'Choose'], ...opt(['Secondary school', 'Diploma or OND', 'Bachelor’s degree', 'Master’s or higher', 'Other'])])}
<h3 style="margin-top:20px">Programme</h3>${ps.length ? sel('program_id', 'Programme', [['', 'Choose a programme'], ...ps.map(p => [p.id, `${p.title} (${p.fee > 0 ? money(p.fee) : 'Free'})`])], first, {req: 1}) : '<p class="err">No programme is open for applications right now.</p>'}<p class="small muted" id="pnote"></p>${runs ? '<div id="runbox">' + sel('run', 'Intake you want to join (each programme lasts 21 days)', runs.map(r => [r.start, r.label + (r.open ? ' (open now, join by ' + fdate(r.join_until) + ')' : '') + (r.scholarship ? ` | ${r.scholarship.percent}% scholarship` : '')]), '', {req: 1}) + '<p class="small muted">Our programmes are intensive. Plan to study every day of your intake.</p></div>' : ''}
<div id="qualify"><h3 style="margin-top:20px">How you qualify</h3>${sel('route', 'Entry route', [['prerequisite', 'I completed the programme before this one (or this is the first one)'], ['rpl', 'Recognition of Prior Learning (experience, no certificate)']])}<div id="rpl" hidden>${fld('rpl_portfolio', 'Your service and training so far', {area: 1, rows: 3, ph: 'Where you have served, for how long, and any training you have had.'})}<p class="small muted">We will ask for a letter from your pastor or overseer, and you sit a short placement assessment.</p></div></div>
<h3 style="margin-top:20px">Your story</h3>${fld('testimony', 'Why do you want to study?', {area: 1, rows: 3, req: 1})}${sel('heard', 'How did you hear about us?', [['', 'Choose'], ...opt(['WhatsApp', 'My church', 'A friend', 'Facebook or Instagram', 'YouTube', 'Google search', 'Other'])])}
<div style="margin-top:20px">${chk('confirm', 'I confirm that the information I have given is true.', false, true)}${chk('viewonly', 'I understand that handouts are view only and cannot be downloaded, copied or shared.', false, true)}${chk('consent', 'I agree to the <a href="#page/privacy" target="_blank">Privacy Policy</a> and <a href="#page/terms" target="_blank">Terms</a>.', false, true)}</div>${c.turnstile ? `<div class="cf-turnstile" data-sitekey="${esc(c.turnstile)}" style="margin-top:10px"></div>` : ''}
<p><button class="btn cta">Send my application</button></p></form>
${paid.length > ps.length ? `<p class="small">Only the programmes open for applications are listed. Others are opening soon: <a href="#programmes">see all programmes</a> and join a waiting list.</p>` : ''}<p class="small">Already a student? <a href="#login">Log in</a> and apply from your portal. Want to begin free? Choose the free course in the list above. A Pastor with several workers? <a href="#group">Register your Church</a>.</p>`);
  const note = () => { const p = ps.find(x => x.id == $('#f_program_id').value), n = $('#pnote'), rb = $('#runbox');
    const free = !!p && !(p.fee > 0);
    if (rb) { rb.hidden = free; rb.querySelector('select').required = !free; }
    // the free course: nothing to pay and no entry route, so those parts are not shown
    const q = $('#qualify'); if (q) q.hidden = free;
    const pay = document.querySelector('#journey [data-step="3"]'); if (pay) pay.hidden = free;
    const adm = document.querySelector('#journey [data-step="2"] span'); if (adm) adm.textContent = free ? 'Usually at once for the free course.' : 'Our team reviews your application.';
    const st = document.querySelector('#journey [data-step="4"] span'); if (st) st.textContent = free ? 'Your login details arrive by email. Your study days start when you choose your password.' : 'Your login details arrive by email.';
    if (n) n.textContent = !p ? '' : [!(p.fee > 0) ? 'The free course has nothing to pay. Your login details come by email when you are admitted.' : `Tuition is ${money(p.fee)}. You pay nothing now: once you are admitted, we email you a private link to pay.`, p.prereq ? `Comes after ${p.prereq}. We check this before admission.` : '', p.require_docs ? 'This programme asks for credentials. We will email you about them.' : ''].filter(Boolean).join(' '); };
  const pr = $('#f_program_id'); if (pr) { pr.addEventListener('change', note); note(); }
  $('#f_route').addEventListener('change', e => { $('#rpl').hidden = e.target.value !== 'rpl'; });
  turnstile();
};
F.admit = async (d, f) => {
  const miss = [...f.querySelectorAll('[required]')].find(i => !i.value.trim());
  if (miss) { miss.focus(); throw new Error('Please fill in: ' + ((f.querySelector(`label[for="${miss.id}"]`) || {}).textContent || 'every required field')); }
  if (!d.country) { $('#f_country').focus(); throw new Error('Choose your country'); }
  if (!d.program_id) { $('#f_program_id').focus(); throw new Error('Choose a programme'); }
  if (!d.confirm) throw new Error('Please confirm that the information you gave is true');
  if (!d.consent) throw new Error('Please accept the Privacy Policy and Terms to continue');
  const r = await api('admissions/apply', 'POST', {...d, program_id: +d.program_id});
  view(`<h1>Thank you. Your application is in.</h1>${r.free ? '' : journey(r.status === 'approved' ? 3 : 2)}<div class="card">${r.free ? freeThanks(r) : r.status === 'approved'
    ? `<p>You meet the requirements for <b>${esc(r.programme)}</b>, so you are admitted. We have emailed you the prospectus and a private link to pay your tuition.</p><p>As soon as you have paid, your login details for the student portal come to the same email.</p>`
    : `<p>We have emailed you our prospectus. Our admissions team now reviews your application for <b>${esc(r.programme)}</b> and emails you the decision, usually within a few working days.</p>${r.needs_docs ? '<p>This programme asks for credentials. We will tell you by email what to send.</p>' : ''}<p>When you are admitted, we email you a private link to pay. Your login details follow as soon as you have paid.</p>`}
${r.track ? `<p>Follow your application at any time from <a href="#track/${esc(r.track)}">your private tracking page</a>. The link is also in your email. Keep it to yourself.</p>` : ''}<p class="small muted">Nothing in your inbox after ten minutes? Look in your spam folder, then <a href="#contact">contact us</a>.</p><p>${r.free ? '<a class="btn" href="#free">See how the free course works</a>' : '<a class="btn" href="#prospectus">Read the prospectus</a> <a class="btn alt" href="#free">Try the free course</a>'}</p></div>`);
};

// what a free-course applicant sees after applying (from the form or from a Pastor's invitation)
const freeThanks = r => r.status === 'approved'
  ? (r.has_login ? `<p>You are admitted to <b>${esc(r.programme)}</b>. Sign in and start today.</p><p><a class="btn" href="#login">Sign in</a></p>` : `<p>You are admitted to <b>${esc(r.programme)}</b>. There is nothing to pay.</p><p>We have emailed you your login details.</p><h3>What happens next</h3><ol><li>Open the email <b>Your login details for Church Workers Academy</b>.</li><li>Press <b>Choose my password</b>. The link works once and lasts 14 days.</li><li>Your portal opens. Your study days start that day, so choose it when you are ready to study every day.</li></ol>`)
  : `<p>Our admissions team now reviews your application for <b>${esc(r.programme)}</b> and emails you the decision, usually within a few working days. There is nothing to pay.</p>`;
const paidThanks = r => r.status === 'approved'
  ? `<p>You are admitted to <b>${esc(r.programme)}</b>.${r.paid ? ' Your place is already paid for. Your login details come to your email.' : ' We have emailed you a private link to pay your tuition. Your login details follow as soon as you have paid.'}</p>`
  : `<p>Our admissions team now reviews your application for <b>${esc(r.programme)}</b> and emails you the decision, usually within a few working days.</p>`;

// ---------- a Pastor registers the Church, shares one link, and sees who has registered ----------
const STAGE = {invited: ['Invited', 'amber'], applied: ['Applied', ''], admitted: ['Admitted', 'green'], 'to pay': ['Admitted, to pay', 'amber'], studying: ['Studying', 'green'], completed: ['Completed', 'green'], 'not admitted': ['Not admitted', '']};
const PACE = {ahead: 'Ahead', on_track: 'On track', behind: 'Behind'};
const openProgs = ps => ps.filter(p => p.admission !== 'waitlist').sort((a, b) => (a.fee > 0) - (b.fee > 0));
const progSel = (open, label, hint) => sel('program_id', label, open.map(p => [p.id, `${p.title} (${p.fee > 0 ? money(p.fee) + ' each' : 'Free'})`]), open[0] ? open[0].id : '', {req: 1}) + (hint ? `<p class="muted small">${hint}</p>` : '');
const ids = (html, x) => html.replace(/((?:id|for|aria-controls)="f_\w+)"/g, `$1_${x}"`); // two forms on one page: each field keeps its own id
const human = () => C().turnstile ? `<div class="cf-turnstile" data-sitekey="${esc(C().turnstile)}" style="margin-top:10px"></div>` : '';
// one Church link: the address, the buttons to pass it on, and who has registered
const linkCard = g => {
  const msg = `${g.church}: ${U().name} invites you to study ${g.title} at Church Workers Academy.${g.fee > 0 ? '' : ' It is free.'} Tap to register: ${g.link}`;
  return g.link_on ? `<p>Send this link to your workers. Each one opens it and registers on their own phone.</p><p class="clink"><b>${esc(g.link.replace(/^https?:\/\//, ''))}</b></p>
<p class="row"><a class="btn cta" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(msg)}">Share on WhatsApp</a><button class="btn alt" data-act="copylink" data-v="${esc(g.link)}">Copy the link</button></p>
<details class="cmore"><summary>More: a code to scan, or stop the link</summary><p><img src="/api/church-link/${esc(g.link_key)}/qr" alt="QR code that opens the registration page for ${esc(g.church)}" width="220" height="220" loading="lazy"></p><p class="small muted">Show it on a screen or print it. Workers point their phone camera at it.</p><p class="row"><button class="btn sm alt" data-act="clinkset" data-id="${g.id}" data-v="off">Stop this link</button><button class="btn sm alt" data-act="clinkset" data-id="${g.id}" data-v="new">Get a new link</button></p></details>`
    : `<p>This link is stopped. Nobody can register with it now. Workers who have already registered are not affected.</p><p><button class="btn sm" data-act="clinkset" data-id="${g.id}" data-v="on">Turn it on again</button></p>`;
};
const groupCard = g => {
  const bar = m => m.total ? `<span class="small muted">${m.done} of ${m.total} done${m.pace ? ', ' + esc(PACE[m.pace] || m.pace) : ''}</span>` : '';
  const n = g.members.length, owing = g.members.filter(m => m.stage === 'to pay'), row = m => {
    const prog = m.shared ? bar(m) || '<span class="small muted">Not started</span>' : m.stage === 'invited' ? '' : '<span class="small muted">Progress kept private</span>';
    return `<li><div><b>${esc(m.name)}</b><br><span class="small muted">${esc(m.email)}</span></div><div><span class="tag ${(STAGE[m.stage] || ['', ''])[1]}">${esc((STAGE[m.stage] || [m.stage])[0])}</span> ${prog}</div><div>${m.stage === 'invited' ? `<button class="btn sm alt" data-act="groupremind" data-id="${m.id}">Send again</button> ` : ''}<button class="linkb small" data-act="groupremove" data-id="${m.id}" data-name="${esc(m.name)}">Remove</button></div></li>`; };
  return `<section class="card" id="g${g.id}"><h2>${esc(g.church)}</h2><p class="muted">${esc(g.title)}</p>${g.link ? linkCard(g) : ''}
<h3>${n ? `${n} worker${n === 1 ? '' : 's'} ${g.link ? 'registered' : 'on your list'}` : 'No workers yet'}</h3>${n ? `<ul class="wlist">${g.members.map(row).join('')}</ul>` : '<p class="muted">Each worker appears here as soon as they register.</p>'}
${owing.length ? `<p>${owing.length} ${owing.length === 1 ? 'worker is' : 'workers are'} admitted and waiting to pay. They can pay for themselves, or you can pay for them now.</p><p><button class="btn" data-act="grouppay" data-prog="${g.program_id}" data-emails="${esc(owing.map(m => m.email).join(' '))}">Pay for ${owing.length === 1 ? 'this worker' : `these ${owing.length} workers`} (${money(owing.length * g.fee)})</button></p>` : ''}</section>`;
};
// the one form a Pastor fills in: it opens his account and makes the Church link
const startForm = (what, church = '', lead = '') => `<form class="card" data-form="churchstart" novalidate>${lead ? `<input type="hidden" name="lead" value="${esc(lead)}">` : ''}${fld('church', 'Name of your Church', {req: 1, val: church, attrs: 'autocomplete="organization" maxlength="120"'})}${fld('name', 'Your name', {req: 1, attrs: 'autocomplete="name" maxlength="100"', hint: 'Your workers see this name when they open the link.'})}${fld('email', 'Your email', {type: 'email', req: 1, attrs: 'autocomplete="email" autocapitalize="off" spellcheck="false"'})}${fld('password', 'Choose a password (8 or more characters)', {type: 'password', req: 1, attrs: 'minlength="8" autocomplete="new-password"', hint: 'So that only you can see who has registered.'})}${what}
<div style="margin-top:16px">${chk('consent', 'I agree to the <a href="#page/privacy" target="_blank">Privacy Policy</a> and <a href="#page/terms" target="_blank">Terms</a>.', false, true)}</div>${human()}<p><button class="btn cta">Get my Church link</button></p></form>`;
P.group = async () => {
  const u = U(), head = '<h1>Register your Church</h1>';
  const open = openProgs(await api('programs'));
  if (!open.length) return view(`${head}<div class="card"><p>No programme is open for registration right now. Please check again soon, or <a href="#contact">contact us</a>.</p></div>`);
  const what = progSel(open, 'What should your workers study first?', 'We suggest the free course. You can add another programme later.');
  if (!u) {
    view(`${head}<p class="lede">Your workers need more than a chance to serve. They need to be equipped. Fill in this form once. You get one link to share with all your workers, and each one registers on their own phone.</p>
${startForm(what)}
<p>Already have an account? <button class="linkb" data-act="signinhere" data-v="group">Sign in</button></p><p class="small"><a href="#page/for-pastors">Why train your workers with us</a></p>`);
    return turnstile();
  }
  const gs = await api('group/mine'), linked = gs.filter(g => g.link), left = open.filter(p => !linked.some(g => g.program_id === p.id));
  const form = (list, btn) => `<form class="card" data-form="churchlink" novalidate>${fld('church', 'Name of your Church', {req: 1, val: (linked[0] && linked[0].church) || u.church || '', attrs: 'maxlength="120"'})}${progSel(list, linked.length ? 'Programme' : 'What should your workers study first?', linked.length ? '' : 'We suggest the free course. You can add another programme later.')}<p><button class="btn cta">${btn}</button></p></form>`;
  view(`${linked.length ? '<h1>Your Church</h1>' : `${head}<p class="lede">You get one link to share with all your workers, and each one registers on their own phone.</p>${form(left, 'Get my Church link')}`}
${[...linked, ...gs.filter(g => !g.link)].map(groupCard).join('')}
${linked.length && left.length ? `<details><summary>Add another programme for your Church</summary>${ids(form(left, 'Get this link'), 'a')}</details>` : ''}
<details><summary>Invite workers by email instead</summary>${ids(`<form class="card" data-form="groupstart" novalidate>${progSel(open, 'Programme')}${fld('church', 'Your church', {req: 1, val: u.church || (linked[0] && linked[0].church) || ''})}${fld('workers', 'Your workers, one a line: name, then email', {area: 1, rows: 6, req: 1, hint: 'For example: Ada Obi, ada@example.org. Up to 100 at a time.'})}<p><button class="btn">Send the invitations</button></p></form>`, 'e')}</details>
<p class="small muted">Each worker chooses whether you may see their progress. Their marks and messages always stay private. <a href="#page/for-pastors">Why train your workers with us</a></p>`);
};
const filled = f => { const miss = [...f.querySelectorAll('[required]')].find(i => i.type === 'checkbox' ? !i.checked : !i.value.trim()); if (miss) { miss.focus(); throw new Error(miss.type === 'checkbox' ? 'Please tick the box at the end of the form' : 'Please fill in: ' + ((f.querySelector(`label[for="${miss.id}"]`) || {}).textContent || 'every required field').replace('*', '').trim()); } };
const tsOf = f => { const x = f.querySelector('[name="cf-turnstile-response"]'); return x ? x.value : ''; };
// from the page for Pastors, the address changes too, so opening it again shows the Church and not the form
const showGroup = async () => { if (location.hash !== '#group') history.replaceState(null, '', location.pathname + location.search + '#group'); await P.group(); };
F.churchstart = async (d, f) => {
  filled(f); if (d.password.length < 8) { $('#f_password').focus(); throw new Error('Choose a password of 8 or more characters'); }
  await api('register', 'POST', {name: d.name, email: d.email, password: d.password, consent: !!d.consent, 'cf-turnstile-response': tsOf(f)});
  await window.CWA.refreshMe();
  try { await api('group/link', 'POST', {program_id: +d.program_id, church: d.church, lead: d.lead}); } finally { await showGroup(); }
  toast('Your Church link is ready'); scrollTo(0, 0);
};
F.churchlink = async (d, f) => { filled(f); await api('group/link', 'POST', {program_id: +d.program_id, church: d.church, lead: d.lead}); await showGroup(); toast('Your Church link is ready'); scrollTo(0, 0); };
A.clinkset = async t => {
  if (t.dataset.v === 'new' && !confirm('Get a new link? The old one stops working, so you will need to share the new one.')) return;
  await api('group/link/' + t.dataset.id, 'POST', t.dataset.v === 'new' ? {renew: true} : {on: t.dataset.v === 'on'}); await P.group();
};
A.groupremove = async t => { if (!confirm(`Remove ${t.dataset.name} from your list? Their own place in the Academy is not affected.`)) return; await api('group/remove/' + t.dataset.id, 'POST', {}); await P.group(); };
A.signinhere = t => { try { sessionStorage.next = t.dataset.v; } catch {} go('login'); };

// ---------- the page for Pastors: where the link in our message goes, and a short address to share (/pastors) ----------
P.pastors = async arg => {
  const key = /^[\w-]{8}$/.test(arg || '') ? arg : '', u = U(), c = C();
  const [info, ps, mine] = await Promise.all([key ? api('for-pastors/' + key).catch(() => ({})) : {}, api('programs'), u ? api('group/mine') : []]);
  const all = openProgs(ps), first = all.find(p => p.id === info.program_id) || all[0], open = first ? [first, ...all.filter(p => p !== first)] : [], church = info.church || '', has = mine.some(g => g.link);
  const p = first ? await api('programs/' + first.id) : null, free = p && !p.fee, learn = p && p.facts ? p.facts.outcomes.slice(0, 5) : [], days = p && (/\d+ days/.exec(p.duration) || [])[0];
  const wa = c.whatsapp && 'https://wa.me/' + String(c.whatsapp).replace(/\D/g, '') + '?text=' + encodeURIComponent(`Hello. I am a Pastor${church ? ' at ' + church : ''}. I have a question about training our workers.`);
  const what = open.length ? progSel(open, 'What should your workers study first?', free ? 'We suggest the free course. You can add another programme later.' : '') : '';
  view(`<div class="forp"><p class="eyebrow">${church ? 'For ' + esc(church) : 'For Pastors'}</p><h1>Train the people who serve with you</h1>
<p class="lede">Pastor, your workers need more than a chance to serve. They need to be equipped. We train them with you, online, on their own phones.</p>
<p class="row">${has ? '<a class="btn cta" href="#group">Open my Church page</a>' : open.length ? '<button class="btn cta" data-act="pastorgo">Get my Church link</button>' : ''}${wa ? `<a class="btn alt" href="${esc(wa)}" target="_blank" rel="noopener">Ask a question on WhatsApp</a>` : '<a class="btn alt" href="#contact">Ask a question</a>'}</p>
${p ? `<h2>${free ? 'Begin with the free course' : 'What they will study'}</h2><p><b>${esc(p.title)}.</b> ${[days && `It takes ${days}.`, free ? 'It costs nothing, for you or for your workers.' : `It costs ${money(p.fee)} for each worker. They can pay, or the Church can pay for them.`, 'They study at home, at their own time of day.'].filter(Boolean).join(' ')}</p>${learn.length ? `<p>Your workers will learn to:</p><ul class="outcomes">${learn.map(o => `<li>${esc(o)}</li>`).join('')}</ul>` : p.modules && p.modules.length ? `<p>Your workers will study:</p><ul class="outcomes">${p.modules.map(m => `<li>${esc(m.title.replace(/^[A-Z]+ \d+[:.]?\s+/, ''))}</li>`).join('')}</ul>` : ''}` : ''}
<h2>How it works</h2><ol class="psteps"><li><b>Register your Church.</b> One short form, and you get one link.</li><li><b>Share the link.</b> Send it to your workers on WhatsApp. Each one registers on their own phone in about two minutes.</li><li><b>Follow their progress.</b> You see who has registered. You see how far each worker has got, if they agree.</li></ol>
<section id="pstart"><h2>${has ? 'Your Church is registered' : church ? `Register ${esc(church)}` : 'Register your Church'}</h2>${has ? '<p><a class="btn" href="#group">See my link and my workers</a></p>' : !open.length ? '<div class="card"><p>No programme is open for registration right now. Please <a href="#contact">contact us</a>.</p></div>' : u ? `<form class="card" data-form="churchlink" novalidate>${key ? `<input type="hidden" name="lead" value="${esc(key)}">` : ''}${fld('church', 'Name of your Church', {req: 1, val: church || u.church || '', attrs: 'maxlength="120"'})}${what}<p><button class="btn cta">Get my Church link</button></p></form>` : startForm(what, church, key) + `<p>Already have an account? <button class="linkb" data-act="signinhere" data-v="pastors${key ? '/' + esc(key) : ''}">Sign in</button></p>`}</section>
<section class="founder pf"><img src="/img/home/founder.webp" alt="Pastor Kevin Ashwe" width="900" height="900" loading="lazy" decoding="async"><div><p>In 19 years of teaching and training Church workers and leaders, I have met people who love God but were never taught how to serve Him well. That is why I started the Academy.</p><p class="fby"><b>Pastor Kevin Ashwe</b>Founder, Church Workers Academy<br>Senior Pastor, Gracedale Church</p></div></section>
<p class="small"><a href="#page/for-pastors">Read more for Pastors</a></p>${key ? `<p class="small muted">Not for your Church? <button class="linkb" data-act="pastorstop" data-k="${esc(key)}">Please do not write to us again</button></p>` : ''}</div>`);
  if (!u && !has) turnstile();
};
A.pastorgo = () => { $('#pstart').scrollIntoView({block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'}); const i = $('#pstart input:not([type=hidden])'); if (i) i.focus({preventScroll: true}); };
A.pastorstop = async t => { if (!confirm('We will not write to your Church again. Is that right?')) return; await api(`for-pastors/${t.dataset.k}/stop`, 'POST', {}); view('<h1>Thank you for telling us</h1><div class="card"><p>We will not write to your Church again. God bless you and the work you do.</p></div>'); };

// ---------- the page a worker opens from the Church link ----------
P.church = async key => {
  let j; try { j = await api('church-link/' + encodeURIComponent(key || '')); } catch (e) { return view(`<h1>Your Church link</h1><div class="note">${esc(e.message)}</div>`); }
  if (!j.open) return view(`<h1>${esc(j.church)}</h1><div class="card"><p>${esc(j.programme)} is not open for registration right now. Please ask your Pastor when to try again.</p></div>`);
  const u = U(), c = C(), paid = j.fee > 0, runs = paid && c.runs_on && c.runs && c.runs.length ? c.runs : null;
  view(`<h1>${esc(j.church)}</h1><p class="lede">${esc(j.pastor || 'Your Pastor')} invites you to study <b>${esc(j.programme)}</b> online.${paid ? ` Tuition is ${money(j.fee)}. You pay nothing now.` : ' It is free.'} Register here. It takes about two minutes.</p>
<form class="card" data-form="churchjoin" novalidate><input type="hidden" name="key" value="${esc(key)}">${fld('name', 'Full name', {req: 1, val: u ? u.name : '', attrs: 'autocomplete="name" maxlength="100"', hint: 'As it should appear on your certificate.'})}${u ? `<p class="small">Email: <b>${esc(u.email)}</b></p>` : fld('email', 'Email', {type: 'email', req: 1, attrs: 'autocomplete="email" autocapitalize="off" spellcheck="false"', hint: 'Your login details come to this address.'})}${fld('phone', 'Phone or WhatsApp number', {type: 'tel', req: 1, val: u ? u.phone || '' : '', attrs: 'autocomplete="tel"'})}${countrySel(u ? u.country || '' : '')}${fld('role_text', 'How do you serve in Church?', {req: 1, ph: 'For example usher, choir, media'})}
${runs ? sel('run', 'When do you want to study?', runs.map(r => [r.start, r.label + (r.open ? ' (open now, join by ' + fdate(r.join_until) + ')' : '')]), '', {req: 1}) : ''}
<div style="margin-top:16px">${chk('share', 'My Pastor may see how far I have got. (Never my marks or messages.)', false)}${chk('consent', 'My details are true, and I agree to the <a href="#page/privacy" target="_blank">Privacy Policy</a> and <a href="#page/terms" target="_blank">Terms</a>.', false, true)}</div>${human()}<p><button class="btn cta">Register</button></p><p class="small muted">Your Pastor sees your name, your email and that you have registered.</p></form>${u ? '' : `<p>Already a student? <button class="linkb" data-act="signinhere" data-v="church/${esc(key)}">Sign in first</button></p>`}`);
  turnstile();
};
F.churchjoin = async (d, f) => {
  filled(f);
  const r = await api('church-link/' + encodeURIComponent(d.key), 'POST', {...d, share: d.share ? 'yes' : 'no', consent: !!d.consent, 'cf-turnstile-response': tsOf(f)});
  view(`<h1>You are registered</h1><div class="card">${r.free ? freeThanks(r) : paidThanks(r)}${r.track ? `<p>Follow your application from <a href="#track/${esc(r.track)}">your private tracking page</a>. The link is also in your email.</p>` : ''}</div>`);
  scrollTo(0, 0);
};

F.groupstart = async (d, f) => {
  filled(f);
  const r = await api('group/start', 'POST', {...d, program_id: +d.program_id});
  await P.group(); $('#g' + r.group_id).scrollIntoView({block: 'start'});
  toast(`${r.invited} invitation${r.invited === 1 ? '' : 's'} sent.${r.skipped.length ? ` We skipped ${r.skipped.length} who already had one.` : ''}`);
};
A.grouppay = async t => { const em = t.dataset.emails.split(' ').filter(Boolean); await F.sponsor({program_id: t.dataset.prog, seats: em.length, emails: em.join(' '), label: ''}); };
A.groupremind = async t => { await api('group/remind/' + t.dataset.id, 'POST', {}); toast('Invitation sent again'); };

// ---------- the worker's invitation ----------
P.join = async key => {
  let j; try { j = await api('join/' + encodeURIComponent(key || '')); } catch (e) { return view(`<h1>Your invitation</h1><div class="note">${esc(e.message)}</div>`); }
  if (j.done) return view(`<h1>You have applied</h1><div class="card"><p>Thank you, ${esc(j.name)}. Your application for <b>${esc(j.programme)}</b> is in. Check your email for the next step.</p><p class="small muted">Nothing there? Look in your spam folder, then <a href="#contact">contact us</a>.</p></div>`);
  if (!j.open) return view(`<h1>${esc(j.programme)}</h1><div class="card"><p>This programme is not open for applications right now. Keep this email. We will tell your Pastor when it opens.</p></div>`);
  view(`<h1>Welcome, ${esc(j.name)}</h1><p class="lede">${esc(j.pastor || 'Your Pastor')} has put you forward for <b>${esc(j.programme)}</b>.${j.fee > 0 ? '' : ' It is free.'} Fill in this short form to take your place.</p>
<form class="card" data-form="joinapply" novalidate><p class="reqnote"><span class="req">*</span> Required</p><input type="hidden" name="key" value="${esc(key)}">
${fld('name', 'Full name', {req: 1, val: j.name, attrs: 'autocomplete="name" maxlength="100"', hint: 'As it should appear on your certificate.'})}<p class="small">Email: <b>${esc(j.email)}</b></p>${fld('phone', 'Phone or WhatsApp number', {type: 'tel', req: 1, attrs: 'autocomplete="tel"'})}${countrySel('')}
${fld('church', 'Your church', {req: 1, val: j.church})}${fld('pastor_name', 'Your pastor’s name', {req: 1, val: j.pastor})}${fld('role_text', 'Your role in church', {req: 1, ph: 'For example usher, choir, media'})}${fld('testimony', 'Why do you want to study?', {area: 1, rows: 3, req: 1})}
<div style="margin-top:16px">${chk('share', 'My Pastor may see how far I have got and whether I am keeping up. (Never my marks or messages.)', false)}${chk('confirm', 'I confirm that the information I have given is true.', false, true)}${chk('viewonly', 'I understand that handouts are view only and cannot be downloaded, copied or shared.', false, true)}${chk('consent', 'I agree to the <a href="#page/privacy" target="_blank">Privacy Policy</a> and <a href="#page/terms" target="_blank">Terms</a>.', false, true)}</div>${C().turnstile ? `<div class="cf-turnstile" data-sitekey="${esc(C().turnstile)}" style="margin-top:10px"></div>` : ''}
<p><button class="btn cta">Take my place</button></p></form>`);
  turnstile();
};
F.joinapply = async (d, f) => {
  const miss = [...f.querySelectorAll('[required]')].find(i => i.type === 'checkbox' ? !i.checked : !i.value.trim());
  if (miss) { miss.focus(); throw new Error(miss.type === 'checkbox' ? 'Please tick the boxes at the end of the form' : 'Please fill in: ' + ((f.querySelector(`label[for="${miss.id}"]`) || {}).textContent || 'every required field')); }
  const ts = f.querySelector('[name="cf-turnstile-response"]');
  const r = await api('join/' + encodeURIComponent(d.key), 'POST', {...d, share: d.share ? 'yes' : 'no', confirm: !!d.confirm, consent: !!d.consent, 'cf-turnstile-response': ts ? ts.value : ''});
  view(`<h1>Thank you. Your application is in.</h1><div class="card">${r.free ? freeThanks(r) : paidThanks(r)}${r.track ? `<p>Follow your application from <a href="#track/${esc(r.track)}">your private tracking page</a>. The link is also in your email.</p>` : ''}</div>`);
  scrollTo(0, 0);
};

// ---------- the applicant's tracking page (the link in the "we received your application" email) ----------
const trackFind = () => `<h2>Lost your link?</h2><form class="card" data-form="trackfind" novalidate><p class="muted">Enter the email you applied with. If we have an application from it, we email you a new link.</p>${fld('email', 'Email', {type: 'email', req: 1, attrs: 'autocomplete="email" autocapitalize="off" spellcheck="false"'})}${C().turnstile ? `<div class="cf-turnstile" data-sitekey="${esc(C().turnstile)}" style="margin-top:10px"></div>` : ''}<p><button class="btn">Email me my link</button></p></form>`;
P.track = async key => {
  if (!key) { view(`<h1>Track your application</h1><p class="lede">Your private tracking link is in the email we sent when you applied, with the subject "We received your application".</p>${trackFind()}`); turnstile(); return; }
  let t; try { t = await api('track/' + encodeURIComponent(key)); } catch (e) { view(`<h1>Track your application</h1><div class="note">${esc(e.message)}</div>${trackFind()}`); turnstile(); return; }
  const at = {review: 2, rejected: 2, pay: 3, enrolled: 4, completed: 5, closed: 4}[t.stage];
  const next = {
    review: `<p>Our admissions team is reviewing your application. We email you the decision, usually within a few working days. You do not need to do anything now.</p><p>While you wait, <a href="#prospectus">read the prospectus</a> or <a href="#free">try the free course</a>.</p>`,
    rejected: `<p>We are sorry. We could not admit you to this programme at this time.</p>${t.note ? `<p><b>Note from the school:</b> ${esc(t.note)}</p>` : ''}<p>You can <a href="#contact">contact us</a> with any question, or <a href="#finder">find a programme</a> that fits you now.</p>`,
    pay: `<p><b>You are admitted.</b> Pay the tuition of <b>${money(t.due)}</b> to confirm your place. Use the payment link in your email${t.has_login ? ', or sign in and pay from your portal' : ''}.</p><p><button class="btn cta" data-act="trackpay" data-k="${esc(key)}">Email me the payment link</button></p>`,
    enrolled: `<p><b>Your place is confirmed.</b> ${t.has_login ? 'Sign in to the student portal to study.' : 'Your login details are in your email. Use the link there to choose your password.'}</p><p><a class="btn" href="#login">Log in</a></p>`,
    completed: `<p><b>You have finished this programme.</b> Well done. Your results and certificate are in your student portal.</p><p><a class="btn" href="#login">Log in</a></p>`,
    closed: `<p>This place is no longer open. Please <a href="#contact">contact us</a> if you have a question.</p>`
  }[t.stage];
  view(`<h1>Your application</h1><p class="lede">${esc(t.name)}, here is where your application for <b>${esc(t.programme)}</b> stands.</p>${t.stage === 'rejected' ? '' : journey(at)}<div class="card">${next}<table class="kv"><tr><th>Programme</th><td>${esc(t.programme)}</td></tr><tr><th>Applied</th><td>${esc(fdate(t.applied))}</td></tr>${t.intake ? `<tr><th>Intake</th><td>${esc(t.intake)}</td></tr>` : ''}</table></div><p class="small muted">This page is private to you. Do not share its link.</p>`);
};
A.trackpay = async b => { await api('track/' + encodeURIComponent(b.dataset.k) + '/pay-link', 'POST'); toast('Sent. Check your email, and your spam folder too.'); };
F.trackfind = async (d, f) => { const ts = f && f.querySelector('[name="cf-turnstile-response"]'); await api('track-find', 'POST', {email: d.email, 'cf-turnstile-response': ts ? ts.value : ''}); view(`<h1>Check your email</h1><div class="card"><p>If we have an application from <b>${esc(d.email)}</b>, a new tracking link is on its way. It can take a few minutes. Look in your spam folder too.</p></div>`); };

// ---------- the private payment page (the link in the admission email) ----------
P.offer = async key => {
  const o = await api('offer/' + encodeURIComponent(key)), paid = o.status !== 'pending_payment' || o.due <= 0;
  const lv = o.level ? o.level.charAt(0).toUpperCase() + o.level.slice(1) : '';
  view(`<h1>${paid ? 'Your place is paid' : `Congratulations, ${esc(o.name.split(/\s+/)[0])}`}</h1>${journey(paid ? 4 : 3)}<div class="card"><h3>${esc(o.title)}</h3>
<table class="kv">${lv ? `<tr><th>Level</th><td>${esc(lv)}</td></tr>` : ''}${o.duration ? `<tr><th>Length</th><td>${esc(o.duration)}</td></tr>` : ''}${o.intake ? `<tr><th>Your intake</th><td>${esc(o.intake)}</td></tr>` : ''}<tr><th>Tuition</th><td>${money(o.fee)}</td></tr>${paid ? '' : `<tr><th>To pay now</th><td><b>${money(o.due)}</b> (US dollars)</td></tr>`}</table>
${paid ? '<p>Your login details are in your email. <a href="#login">Log in</a></p>' : `<p><button class="btn cta" data-act="offerpay" data-k="${esc(key)}">Pay and confirm my place</button></p><p class="muted small">${window.CWA.payNote(o.due)} As soon as you have paid, we email your login details: your login is your email address, and a one-time link lets you choose your password.</p>${!o.paystack && !o.dev ? '<p class="err small">Online payment is not switched on yet. Please contact the school to pay.</p>' : ''}${o.dev ? '<div class="note">Test mode is on. No real money is taken.</div>' : ''}<div id="dev"></div>`}
${paid ? '' : '<p class="small">Before you pay, read the <a href="#page/refunds" target="_blank">Refund Policy</a>.</p>'}<p class="small muted">This page is private to you. Please do not share the link. Have a scholarship or sponsorship code? <a href="#contact">Contact us</a> before you pay and we apply it for you.</p></div>`);
};
A.offerpay = async t => {
  const r = await api('offer/' + encodeURIComponent(t.dataset.k) + '/pay', 'POST');
  if (r.url) { location.href = r.url; return; }
  $('#dev').innerHTML = `<div class="card"><p>Test payment of ${esc(r.amount)} ready.</p><button class="btn" data-act="offerdev" data-ref="${esc(r.ref)}">Simulate successful payment</button></div>`;
};
A.offerdev = async t => { await api('pay/dev-confirm', 'POST', {ref: t.dataset.ref}); go('paid/' + t.dataset.ref); };

// After paying, a new student is not signed in yet: send them to their email, not to a course they cannot open.
const oldPaid = P.paid;
P.paid = async ref => {
  if (U()) return oldPaid(ref);
  view('<div class="card"><p>Confirming your payment...</p></div>'); let r;
  for (let i = 0; i < 4; i++) { r = await api('pay/verify', 'POST', {ref}); if (r.status === 'paid') break; await new Promise(ok => setTimeout(ok, 2500)); }
  if (r.status !== 'paid' || r.kind !== 'tuition') return oldPaid(ref);
  view(`<h1>Payment received. Welcome to the Academy.</h1>${journey(4)}<div class="card"><h3>Check your email</h3><p>Your login details are on their way. Your login is your email address, and a one-time link lets you choose your password. The link works for 14 days.</p><p class="small muted">Nothing after ten minutes? Look in your spam folder, then <a href="#contact">contact us</a>.</p><p><a class="btn" href="#login">Log in</a></p></div>`);
};

// ---------- choose a password: new students (from the login email) and password resets ----------
const pwForm = (t, first) => view(`<h1>${first ? 'Welcome. Choose your password.' : 'Choose a new password'}</h1>${first ? '<p class="muted">Your place is confirmed. Your login is your email address. Choose a password and your student portal opens.</p>' : ''}<form class="card" data-form="reset"><input type="hidden" name="token" value="${esc(t)}"><input type="hidden" name="first" value="${first ? 1 : ''}">${fld('password', 'Password (8 or more characters)', {type: 'password', req: 1, attrs: 'minlength="8" autocomplete="new-password"'})}${fld('password2', 'Type it again', {type: 'password', req: 1, attrs: 'minlength="8" autocomplete="new-password"'})}<p><button class="btn">Save password</button></p></form>`);
P.reset = t => pwForm(t, false);
P.welcome = t => pwForm(t, true);
F.reset = async d => {
  if (d.password !== d.password2) throw new Error('The two passwords are different. Please type them again.');
  const r = await api('reset', 'POST', {token: d.token, password: d.password});
  // the first password: sign the new student straight in, so the portal opens as the page promised
  if (d.first && r.email) { try { await api('login', 'POST', {email: r.email, password: d.password}); toast('Password saved. Welcome to your portal.'); location.hash = '#dashboard'; location.reload(); return; } catch {} }
  toast(d.first ? 'Password saved. Log in with your email and new password.' : 'Password saved. Please log in.'); go('login');
};

// ---------- the prospectus: built from the site, printable ----------
P.prospectus = async () => {
  const s = SITE(), h = s.home || {}, c = C(), name = s.name || 'Church Workers Academy';
  const [ps, pol] = await Promise.all([api('programs'), api('policies').catch(() => [])]);
  const paid = ps.filter(p => p.fee > 0), free = ps.find(p => p.fee <= 0), runs = c.runs_on && c.runs ? c.runs.slice(0, 6) : [];
  const byLevel = {}; for (const p of paid) (byLevel[p.level || 'Programmes'] = byLevel[p.level || 'Programmes'] || []).push(p);
  const cap = x => x.charAt(0).toUpperCase() + x.slice(1);
  view(`<div class="row sp"><h1>${esc(name)} prospectus</h1><button class="btn alt noprint" data-act="print">Print or save as PDF</button></div>
${h.statement ? `<p class="lede"><b>${esc(h.statement)}</b></p>` : ''}${String(h.sub || '').split(/\n+/).map(x => `<p class="lede">${esc(x)}</p>`).join('')}
<h2>The Academy</h2><p>${esc(h.about || '')}</p>
${h.tracks && h.tracks.length ? `<h2>Five levels, one pathway</h2><div class="grid">${h.tracks.map(t => `<div class="card"><p class="small muted">${esc(t.level)}</p><h3>${esc(t.title)}</h3><p>${esc(t.text)}</p><p class="small muted">${esc(t.who)}</p></div>`).join('')}</div>` : ''}
<h2>Programmes and fees</h2><p>All fees are in US dollars and paid in full before your intake starts. Every programme lasts 21 days. Our programmes are intensive. Plan to study every day of your intake.</p>${Object.entries(byLevel).map(([lv, l]) => `<h3>${esc(cap(lv))}</h3><div class="scroll"><table><tr><th>Programme</th><th>Entry</th><th>Tuition</th></tr>${l.map(p => `<tr><td><a href="#programme/${p.id}">${esc(p.title)}</a>${p.pitch ? `<br><span class="small">${esc(p.pitch.learn)}</span>` : ''}</td><td>${p.prereq ? 'After ' + esc(p.prereq) : 'Open entry'}${p.require_docs ? '; credentials needed' : ''}</td><td>${money(p.fee)}</td></tr>`).join('')}</table></div>`).join('')}
${c.repeat_percent ? `<p class="small muted">If you need to repeat a programme, the repeat fee is ${c.repeat_percent}% of the normal fee.</p>` : ''}${free ? `<p>Not ready to apply? <b>${esc(free.title)}</b> is free, with nothing to pay. <a href="#apply/${free.id}">Apply for it here</a>.</p>` : ''}
${runs.length ? `<h2>Intakes</h2><ul class="plain">${runs.map(r => `<li><b>${esc(r.label)}</b>${r.open ? `: open now, join by ${fdate(r.join_until)}` : ''}${r.scholarship ? `, ${r.scholarship.percent}% scholarship` : ''}</li>`).join('')}</ul>` : ''}
${h.features && h.features.length ? `<h2>How studying works</h2><ul class="plain">${h.features.map(f => `<li><b>${esc(f.t)}.</b> ${esc(f.d)}</li>`).join('')}</ul><p>Everything is taught in English and fully online. You study on your phone or computer, take each exam when you are ready and see the result straight after it.</p>` : ''}
<h2>How to join</h2>${journey(-1)}
${pol.length ? `<h2>Policies</h2><p>The rules of the Academy apply to every student and member of staff. Please read them before you apply.</p><ul class="plain">${pol.map(x => `<li><a href="#page/${esc(x.slug)}">${esc(x.title)}</a></li>`).join('')}</ul>` : ''}
<p class="noprint"><a class="btn cta" href="#apply">Apply for admission</a> <a class="btn alt" href="#info">Ask us a question</a></p>
<p class="small muted">Fees and intakes can change. The website always shows the current ones. Printed ${fdate(new Date().toISOString())}.</p>`);
};
})();
