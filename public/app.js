(() => {
'use strict';
const $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// Prices are in US dollars. Paystack takes the payment in dollars and the student's bank converts from their own currency.
const money = n => { const x = Number(n || 0); return (x < 0 ? '-$' : '$') + Math.abs(x).toLocaleString('en-US', {maximumFractionDigits: 2}); };
// Prices are in dollars; Paystack charges in dollars or in naira at the rate set in Admin > Settings.
const payNote = usd => { const r = Number(cfg.ngn_rate || 0); if (cfg.pay_currency !== 'NGN' || !r) return 'You can pay with a card from any country. Your bank converts the amount from your own currency and may add a small fee.'; const ng = n => '\u20a6' + Number(n).toLocaleString('en-NG', {maximumFractionDigits: 2}); return (usd != null ? `You pay in Nigerian naira: <b>${ng(Math.round(usd * r))}</b>, at ${ng(r)} to $1. ` : `Payment is taken in Nigerian naira, at ${ng(r)} to $1. `) + 'Cards from other countries usually work too. Your bank converts the amount and may add a small fee.'; };
const fdate = s => { if (!s) return ''; const d = new Date(/[zZ+]|T/.test(s) ? s : s.replace(' ', 'T') + 'Z'); return isNaN(d) ? esc(s) : d.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', year: 'numeric'}); };
// light formatting: ## and ### headings, **bold**, *italic*, [links](https://...), > quotes, - and 1. lists, | tables |, and pictures uploaded to the blog
const inl = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g, '$1<i>$2</i>').replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/|#)[^\s)]*)\)/g, (m, t, u) => `<a href="${u}"${/^https?:/.test(u) ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`);
const mdLine = l => { const m = /^!\[([^\]]*)\]\((\/api\/blog\/img\/img-[a-z0-9]+\.(?:png|jpg))\)$/.exec(l); return m ? `<figure><img src="${m[2]}" alt="${esc(m[1])}" loading="lazy">${m[1] ? `<figcaption>${esc(m[1])}</figcaption>` : ''}</figure>` : l.startsWith('### ') ? `<h3>${inl(l.slice(4))}</h3>` : l.startsWith('## ') ? `<h2>${inl(l.slice(3))}</h2>` : l.startsWith('> ') ? `<blockquote>${inl(l.slice(2))}</blockquote>` : `<p>${inl(l)}</p>`; };
// a block of "| a | b |" lines with a "| --- |" second line is a table; a first row with an empty first cell still heads the columns
const cellsOf = l => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
const mdTable = b => { const ls = b.split('\n'), head = cellsOf(ls[0]), rows = ls.slice(2).map(cellsOf);
  return `<div class="scroll mdtable"><table><thead><tr>${head.map(c => `<th scope="col">${inl(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${head.map((_, i) => `<td>${inl(r[i] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; };
const isTable = b => { const ls = b.split('\n'); return ls.length >= 2 && ls.every(l => /^\s*\|.*\|\s*$/.test(l)) && /^\s*\|(\s*:?-{3,}:?\s*\|)+\s*$/.test(ls[1]); };
const md = s => String(s || '').split(/\n{2,}/).map(b => { if (isTable(b.trim())) return mdTable(b.trim()); let o = '', ls = ''; for (const l of b.split('\n')) { if (/^>\s*$/.test(l)) continue; const k = /^- /.test(l) ? 'ul' : /^\d+\. /.test(l) ? 'ol' : ''; if (k !== ls) { if (ls) o += `</${ls}>`; if (k) o += `<${k}>`; ls = k; } o += k ? `<li>${inl(l.replace(/^(- |\d+\. )/, ''))}</li>` : mdLine(l); } return o + (ls ? `</${ls}>` : ''); }).join('');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let user = null, cfg = {}, ST = {};
const P = {}, A = {}, F = {};
const CWA = window.CWA = {P, A, F, esc, money, fdate, md, api: null, view: null, toast: null, modal: null, closeModal: null, fld: null, sel: null, chk: null, go: null, render: null, user: () => user, cfg: () => cfg, payNote, tag: null, table: null, refreshMe: null};
// the notice a visitor sees when a programme is closed, unless the admin wrote their own (the same words as routes/waitlist.js)
CWA.closedNote = p => p.closed_note || (p.fee > 0 ? 'This programme will soon be in session. Join the waiting list and we will email you as soon as applications open.' : 'We are preparing the next session of this course. Join the waiting list and we will email you as soon as enrolment opens.');

// every page load gets a number; if the person moves on before a page finishes loading, the old page's data is dropped instead of painted over the new page
let navSeq = 0;
async function api(p, m = 'GET', b) {
  const tag = navSeq, o = {method: m, headers: {'x-cwa': '1'}};
  if (m !== 'GET' && formGuard) { o.headers['x-form-ms'] = String(formGuard.ms); if (formGuard.hp) o.headers['x-form-hp'] = '1'; }
  if (b instanceof Blob) { o.body = b; o.headers['x-filename'] = encodeURIComponent(b.name || 'file'); }
  else if (b !== undefined) { o.headers['content-type'] = 'application/json'; o.body = JSON.stringify(b); }
  let r; try { r = await fetch('/api/' + p, o); } catch { throw new Error('No internet connection. Please try again.'); }
  const j = (r.headers.get('content-type') || '').includes('json') ? await r.json() : await r.text();
  if (m === 'GET' && tag !== navSeq) return new Promise(() => {});
  if (!r.ok) { if (r.status === 401 && user) { user = null; chrome(); } throw Object.assign(new Error((j && j.error) || 'Something went wrong'), {status: r.status}); }
  if (m === 'POST' && window.CWASEE) window.CWASEE.done(p, j);
  return j;
}
// spam guard: every form gets a hidden field only robots fill in, and remembers when it was shown. Both go with the request.
const HP = '<div class="hpf" aria-hidden="true"><label>Leave this empty <input name="cwa_trap" tabindex="-1" autocomplete="off"></label></div>';
const stamp = root => root.querySelectorAll('form[data-form]').forEach(f => { if (f.dataset.t) return; f.dataset.t = Date.now(); f.noValidate = true; f.insertAdjacentHTML('beforeend', HP); });
// Field checks: a field is checked when the person leaves it after typing, the message sits under the field,
// and it clears as soon as they change it. Pressing the button checks everything and points to the first problem.
const fieldMsg = el => {
  const v = el.validity; if (v.valid) return '';
  if (v.valueMissing) return el.type === 'checkbox' ? 'Tick this box to go on.' : el.tagName === 'SELECT' ? 'Choose one.' : 'Fill in this field.';
  if (v.typeMismatch && el.type === 'email') return 'Enter an email address, like name@example.com.';
  if (v.typeMismatch) return 'Check the format of this field.';
  if (v.tooShort) return `Use at least ${el.minLength} characters.`;
  if (v.rangeUnderflow || v.rangeOverflow) return `Enter a number from ${el.min || 0}${el.max ? ' to ' + el.max : ''}.`;
  return el.validationMessage || 'Check this field.';
};
const errAnchor = el => el.closest('label.chk') || el.closest('.pw') || el;
function showFieldErr(el, msg) {
  clearFieldErr(el); if (!msg) return;
  const id = 'err_' + (el.id || el.name || Math.random().toString(36).slice(2)), p = document.createElement('p');
  p.className = 'ferr'; p.id = id; p.textContent = msg; errAnchor(el).insertAdjacentElement('afterend', p);
  el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', id);
}
function clearFieldErr(el) {
  const n = errAnchor(el).nextElementSibling; if (n && n.classList.contains('ferr')) n.remove();
  el.removeAttribute('aria-invalid'); if ((el.getAttribute('aria-describedby') || '').startsWith('err_')) el.removeAttribute('aria-describedby');
}
const checkable = el => el.willValidate && el.name !== 'cwa_trap' && (el.offsetParent !== null || el.type === 'checkbox');
document.addEventListener('input', e => { const el = e.target; if (!el.closest || !el.closest('form[data-form]')) return; el.dataset.dirty = '1'; if (el.getAttribute('aria-invalid')) clearFieldErr(el); });
document.addEventListener('change', e => { const el = e.target; if (el.closest && el.closest('form[data-form]') && el.getAttribute('aria-invalid') && el.validity.valid) clearFieldErr(el); });
document.addEventListener('focusout', e => { const el = e.target; if (!el.closest || !el.closest('form[data-form]') || !el.dataset.dirty || !checkable(el)) return; showFieldErr(el, fieldMsg(el)); });
function checkForm(f) {
  const bad = [...f.elements].filter(el => checkable(el) && !el.validity.valid);
  for (const el of f.elements) if (el.getAttribute && el.getAttribute('aria-invalid') && el.validity.valid) clearFieldErr(el);
  for (const el of bad) showFieldErr(el, fieldMsg(el));
  if (bad.length) { bad[0].focus(); toast(bad.length === 1 ? 'One field needs attention. It is marked below.' : `${bad.length} fields need attention. They are marked below.`, true); }
  return !bad.length;
}
let formGuard = null;
// the Cloudflare human check (only when its keys are set)
const humanBox = () => cfg.turnstile ? `<div class="cf-turnstile" data-sitekey="${esc(cfg.turnstile)}" style="margin-top:10px"></div>` : '';
const humanLoad = () => { if (!cfg.turnstile) return; if (!document.getElementById('ts-js')) { const s = document.createElement('script'); s.id = 'ts-js'; s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'; s.async = true; document.head.appendChild(s); } else if (window.turnstile) document.querySelectorAll('.cf-turnstile:empty').forEach(el => window.turnstile.render(el)); };
const view = h => { app.innerHTML = h; stamp(app); };
let tt; const toast = (m, bad) => { const t = $('#toast'); t.textContent = m; t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(tt); tt = setTimeout(() => t.className = '', 4200); };
const closeModal = () => document.querySelectorAll('dialog').forEach(d => d.close());
function modal(title, html) { closeModal(); const d = document.createElement('dialog'); d.innerHTML = `<div class="hd"><b>${esc(title)}</b><button class="btn alt sm" data-act="close">Close</button></div><div class="bd">${html}</div>`; document.body.appendChild(d); stamp(d); d.addEventListener('close', () => d.remove()); d.showModal(); return d; }
const go = h => { if (location.hash === '#' + h) render(); else location.hash = h; };
// a required field has a red mark after its label (screen readers hear "required" from the field itself)
const REQ = ' <span class="req" aria-hidden="true">*</span>';
const fld = (n, label, o = {}) => {
  const input = `<input id="f_${n}" name="${n}" type="${o.type || 'text'}" value="${esc(o.val)}" ${o.req ? 'required' : ''} ${o.ph ? `placeholder="${esc(o.ph)}"` : ''} ${o.attrs || ''}>`;
  return `<label for="f_${n}">${esc(label)}${o.req ? REQ : ''}</label>${o.area ? `<textarea id="f_${n}" name="${n}" rows="${o.rows || 4}" ${o.req ? 'required' : ''} ${o.attrs || ''}>${esc(o.val)}</textarea>` : o.type === 'password' ? `<div class="pw">${input}<button type="button" class="pwt" data-act="pwshow" aria-controls="f_${n}" aria-pressed="false">Show</button></div>` : input}${o.hint ? `<p class="muted small">${esc(o.hint)}</p>` : ''}`;
};
const sel = (n, label, opts, val, o = {}) => `<label for="f_${n}">${esc(label)}${o.req ? REQ : ''}</label><select id="f_${n}" name="${n}" ${o.req ? 'required' : ''}>${opts.map(x => `<option value="${esc(x[0])}" ${String(x[0]) === String(val) ? 'selected' : ''}>${esc(x[1])}</option>`).join('')}</select>`;
const chk = (n, label, on, req) => `<label class="chk"><input type="checkbox" name="${n}" ${on ? 'checked' : ''} ${req ? 'required' : ''}> <span>${label}${req ? REQ : ''}</span></label>`;
// show or hide the password being typed
A.pwshow = t => { const i = document.getElementById(t.getAttribute('aria-controls')), show = i.type === 'password'; i.type = show ? 'text' : 'password'; t.textContent = show ? 'Hide' : 'Show'; t.setAttribute('aria-pressed', String(show)); t.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); i.focus(); };
const STAT = {pending_payment: ['Awaiting payment', 'amber'], active: ['Active', 'green'], completed: ['Graduated', 'green'], repeat: ['Repeat required', 'amber'], revoked: ['Admission revoked', 'red'], withdrawn: ['Withdrawn', ''], probation: ['Academic probation', 'amber'], submitted: ['Under review', 'amber'], approved: ['Approved', 'green'], rejected: ['Not admitted', 'red'], valid: ['Valid', 'green'], denied: ['Denied', 'red'], revoked_c: ['Revoked', 'red']};
const tag = (s, txt) => { const x = STAT[s] || [s, '']; return `<span class="tag ${x[1]}">${esc(txt || x[0])}</span>`; };
const table = (head, rows) => `<div class="scroll"><table><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${head.length}" class="muted">Nothing here yet.</td></tr>`}</table></div>`;
Object.assign(CWA, {humanBox, humanLoad, api, view, toast, modal, closeModal, fld, sel, chk, go, tag, table, STAT, ST});

const STAFFP = new Set(['staff', 'applications', 'students', 'student', 'grading', 'announce', 'manage', 'lecturers', 'academic', 'runs', 'readiness', 'backups', 'content', 'payments', 'settings', 'audit', 'inbox', 'questions', 'codes', 'scholarships', 'behind', 'tmadmin', 'director', 'exams', 'exam', 'site', 'shop', 'donations', 'studentact', 'blogadmin', 'waitlistadmin', 'reviewsadmin', 'suggestadmin', 'visitors', 'analytics', 'lcadmin', 'lcmod', 'lcrecord', 'lccourses', 'lcview', 'assistadmin', 'leads', 'lead']);
let staffReady = null;
const loadStaff = () => staffReady || (staffReady = new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/staff.js'; s.onload = ok; s.onerror = () => no(new Error('Could not load the staff tools')); document.head.appendChild(s); }));
A.pvback = async () => { try { await api('preview/back', 'POST'); } catch (e) { toast(e.message, true); await refreshMe(); location.hash = '#login'; return; } await refreshMe(); location.hash = '#lccourses'; };
async function refreshMe() { try { user = await api('me'); } catch { user = null; } chrome(); }
CWA.refreshMe = refreshMe;
CWA.reloadConfig = async () => { try { cfg = await api('config'); } catch {} chrome(); };
const isStaff = () => user && user.role !== 'student';
const need = () => { if (user) return true; try { sessionStorage.next = location.hash.slice(1); } catch {} location.hash = 'login'; return false; };

function chrome(cur) {
  cur = cur || (location.hash.slice(1) || 'home').split('/')[0];
  // the student view: a lecturer or admin inside their practice student account sees this bar on every page
  let pv = $('#pvbar');
  if (user && user.preview_of) { if (!pv) { pv = document.createElement('div'); pv.id = 'pvbar'; pv.setAttribute('role', 'status'); pv.innerHTML = '<span>You are seeing the portal as a student. Nothing you do here reaches real students.</span><button class="btn sm" data-act="pvback">Back to staff</button>'; document.body.prepend(pv); } }
  else if (pv) pv.remove();
  let items;
  const G = (label, list) => ({label, list});   // a drop-down group of links
  if (user && user.role === 'director') {
    items = [['director', 'Dashboard'], ['exams', 'Exams'], ['readiness', 'Readiness'], ['students', 'Students'], ['board', 'Board'], ['profile', 'Profile']];
  } else if (isStaff()) {
    items = [['staff', 'Dashboard'], ['students', 'Students'], ['grading', 'Grading'], ['questions', 'Questions']];
    if (user.role === 'admin') items.push(['applications', 'Applications'], ['leads', 'Leads'], G('Academics', [['lccourses', 'Courses'], ['manage', 'Programmes'], ['waitlistadmin', 'Open and closed'], ['reviewsadmin', 'Video reviews'], ['lcadmin', 'Learning checks'], ['suggestadmin', 'Suggestions'], ['runs', 'Intakes'], ['academic', 'Academic'], ['exams', 'Exams'], ['readiness', 'Readiness'], ['behind', 'Pace'], ['lecturers', 'Lecturers'], ['announce', 'Announce']]), G('Finance', [['payments', 'Payments'], ['scholarships', 'Scholarships'], ['codes', 'Codes'], ['donations', 'Donations']]), G('Site', [['analytics', 'Analytics'], ['blogadmin', 'Blog'], ['content', 'Content'], ['site', 'Site'], ['tmadmin', 'Testimonies'], ['inbox', 'Inbox'], ['assistadmin', 'Help assistant'], ['settings', 'Settings'], ['backups', 'Backups'], ['audit', 'Audit'], ['director', 'Director view']]));
    else items.push(G('Teaching', [['lccourses', 'Courses'], ['applications', 'Applications'], ['announce', 'Announce'], ['manage', 'Programmes'], ['lcadmin', 'Learning checks'], ['behind', 'Pace']]));
    items.push(['board', 'Board'], ['forum', 'Forum'], ['profile', 'Profile']);
  } else if (user) {
    items = [['dashboard', 'Dashboard'], ['learn', 'My courses'], ['board', 'Messages' + (user.unread ? ` <span class="dot">${user.unread}</span>` : '')], ['profile', 'Profile'],
      G('More', [['rules', 'Student Rules'], ['qna', 'Questions and answers'], ['transcript', 'Transcript'], ...(user.alumni ? [['forum', 'Alumni forum']] : []), ['suggest', 'Suggestions'], ['programmes', 'Programmes'], ['blog', 'Blog'], ['sponsor', 'Sponsor a worker'], ['policies', 'Policies'], ['donate', 'Donate'], ['help', 'Help']])];
  } else items = [['about', 'About'], ['programmes', 'Programmes'], ['admissions', 'Admissions'], ['free', 'Free course'], ['login', 'Student login']];
  // the public pages that belong under each menu item, so the right one is highlighted
  const AREA = {about: ['about', 'faculty', 'testimonies', 'academics', 'policies'], programmes: ['programmes', 'programme'], admissions: ['admissions', 'apply', 'waitlist', 'prospectus', 'offer', 'track', 'scholarship', 'sponsor', 'group', 'pastors', 'join', 'finder', 'info'], free: ['free', 'donate', 'help', 'verify'], blog: ['blog', 'post', 'author'], learn: ['learn', 'course', 'handout', 'myrecord', 'certificate', 'pay'], login: ['login', 'lecturer-login', 'register', 'forgot', 'reset', 'welcome']};
  const slug = (location.hash.slice(1).split('/')[1] || '').split('?')[0];
  const pageArea = cur === 'page' ? (['faq', 'calendar', 'payments', 'study-groups'].includes(slug) ? 'admissions' : 'about') : null;
  const isOn = r => { const k = r.split('/')[0]; return pageArea ? k === pageArea : k === cur || (AREA[k] || []).includes(cur); };
  const sn = (cfg.site && cfg.site.name) || 'Church Workers Academy', lg = $('.logo'), lh = `<img src="${cfg.has_logo ? `/api/brand/logo?v=${esc(cfg.brand_ver || 0)}` : '/logo.png'}" alt="" class="hlogo"><span class="lname">${esc(sn)}<small>The School of the Local Church</small></span>`;
  if (lg && lg.dataset.k !== lh) { lg.innerHTML = lh; lg.dataset.k = lh; document.title = sn + ' | Ministry training for the local church'; }
  const fc = $('#fcontact'); if (fc) { const ct = (cfg.site && cfg.site.contact) || {}, h = (ct.address ? `<span>${esc(ct.address)}</span>` : '') + (ct.email ? `<a href="mailto:${esc(ct.email)}">${esc(ct.email)}</a>` : ''); if (fc.dataset.k !== h) { fc.innerHTML = h; fc.dataset.k = h; } }
  const so = $('#soc'); if (so) { const l = (cfg.site && cfg.site.socials) || []; const h = l.length ? '<span class="small muted">Follow us:</span> ' + l.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer me">${esc(x.label)}</a>`).join(' ') : ''; if (so.dataset.k !== h) { so.innerHTML = h; so.dataset.k = h; } }
  const nv = $('#nav'), nvh = items.map(i => i.list ? `<details class="dd ${i.list.some(x => isOn(x[0])) ? 'on' : ''}"><summary>${i.label}</summary><div>${i.list.map(x => `<a href="#${x[0]}" class="${isOn(x[0]) ? 'on' : ''}">${x[1]}</a>`).join('')}</div></details>` : `<a href="#${i[0]}" class="${isOn(i[0]) ? 'on' : ''}">${i[1]}</a>`).join('');
  nv.classList.toggle('hasdd', items.some(i => i.list)); nv.innerHTML = nvh;
  $('#hr').innerHTML = user ? `<span class="small muted who"><bdi>${esc(user.known_as || user.name.split(/\s+/)[0])}</bdi></span> <button class="btn alt sm" data-act="logout">Log out</button>` : '<a class="btn cta sm" href="#apply"><span class="pl">Apply for admission</span><span class="ps">Apply</span></a>';
  document.body.classList.toggle('pub', !user); // visitors get the navy menu bar (home.css)
  document.body.classList.toggle('nhome', cur === 'home' || !P[cur] && !STAFFP.has(cur)); // the home page is full width and has its own footer
  document.body.classList.toggle('signed', !!user); // signed-in people get a short footer instead of the whole prospectus
  nv.classList.remove('open'); const mb = $('.menu'); if (mb) mb.setAttribute('aria-expanded', 'false');
  $('#banner').innerHTML = (user && !user.email_verified ? '<div class="note">Please confirm your email address. We sent you a link. <button class="btn sm" data-act="resend">Resend link</button></div>' : '') + (isStaff() && !user.totp_on ? '<div class="note">Protect your account: turn on 2-step login in <a href="#profile">your profile</a>.</div>' : '');
}

// how the public pages are used (public/track.js): nothing is sent for anyone who is signed in
const countVisit = () => { if (window.CWASEE) window.CWASEE.page('/' + location.hash); };
async function render(keep) {
  navSeq++;
  const opens = keep ? [...document.querySelectorAll('details.mod[open]')].map(d => d.dataset.id) : [], y = window.scrollY;
  const [name, ...rest] = (location.hash.slice(1) || 'home').split('/'), arg = decodeURIComponent(rest.join('/'));
  chrome(name);
  try { if (STAFFP.has(name)) { if (!isStaff()) { if (need()) view('<div class="card"><p class="err">That page is for staff only.</p></div>'); return; } await loadStaff(); } await (P[name] || P.home)(arg); }
  catch (x) { if (user && /2-step login/.test(x.message)) { toast(x.message, true); if (location.hash !== '#profile') location.hash = 'profile'; return; } view(`<div class="card"><p class="err">${esc(x.message)}</p></div>`); }
  if (user) { if (window.CWASEE) window.CWASEE.stop(); } else if (!keep) { if (window.CWASEE) window.CWASEE.off = false; countVisit(); }
  if (keep) { opens.forEach(id => { const d = document.querySelector(`details.mod[data-id="${id}"]`); if (d) d.open = true; }); window.scrollTo(0, y); } else window.scrollTo(0, 0);
}
CWA.render = render;

// ---------- events ----------
document.addEventListener('click', e => { for (const d of document.querySelectorAll('details.dd[open]')) if (!d.contains(e.target)) d.removeAttribute('open'); });
window.addEventListener('hashchange', () => { for (const d of document.querySelectorAll('details.dd[open]')) d.removeAttribute('open'); });
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-act]'); if (!t) return;
  const fn = A[t.dataset.act]; if (!fn) return;
  e.preventDefault(); t.disabled = t.tagName === 'BUTTON' ? true : t.disabled;
  try { await fn(t, e); } catch (x) { toast(x.message, true); } finally { if (t.isConnected) t.disabled = false; }
});
A.menu = t => { const open = $('#nav').classList.toggle('open'); t.setAttribute('aria-expanded', String(open)); };
document.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-form]'); if (!f) return; e.preventDefault();
  if (!checkForm(f)) return;
  const fn = F[f.dataset.form]; if (!fn) return;
  const btn = f.querySelector('button:not([type=button])'); if (btn) btn.disabled = true;
  try { const d = Object.fromEntries(new FormData(f)); f.querySelectorAll('input[type=checkbox][name]').forEach(c => { if (!c.closest('[data-multi]')) d[c.name] = c.checked; }); formGuard = {ms: f.dataset.t ? Date.now() - Number(f.dataset.t) : 600000, hp: d.cwa_trap || ''}; delete d.cwa_trap; await fn(d, f); }
  catch (x) { toast(x.message, true); } finally { formGuard = null; if (btn && btn.isConnected) btn.disabled = false; }
});
document.addEventListener('change', async e => {
  const i = e.target.closest('input[data-upload]'); if (!i || !i.files[0]) return;
  const out = i.dataset.upload, res = $('#' + out); res.textContent = 'Uploading...';
  try { const r = await api('docs', 'PUT', i.files[0]); (ST.docs = ST.docs || []).push(r.id); res.innerHTML += `<p class="ok small">Uploaded: ${esc(r.orig)}</p>`; if (res.firstChild && res.firstChild.nodeType === 3) res.firstChild.remove(); i.value = ''; }
  catch (x) { res.textContent = ''; toast(x.message, true); }
});
window.addEventListener('hashchange', () => render());

// ---------- common actions ----------
A.close = () => closeModal();
A.logout = async () => { await api('logout', 'POST'); user = null; go('home'); };
A.resend = async () => { await api('resend-verification', 'POST'); toast('Link sent. Check your inbox.'); };
A.print = () => window.print();

// ---------- public pages ----------
P.home = () => view(`<div class="hero"><h1>A trained worker in every department, a trained leader over every team, a trained shepherd in every pulpit.</h1><p>You love God. Now learn to serve well. Biblical, practical training, online, for Church workers, ministry leaders and Pastors.</p><p><a class="btn" href="#programmes">See programmes</a> <a class="btn alt" href="#apply">Apply now</a></p></div>
<h2>Three tracks, one pathway</h2><div class="grid">${[['Church Workers','Level 100','Certificate in Ministry Operations, Diploma in Specialized Ministry, Advanced Diploma in Ministry Practice.','For new converts, volunteers and department heads.'],['Church Leaders','Level 200','Certificate in Christian Leadership Foundations, Diploma in Strategic Ministry Leadership, Advanced Diploma in Organizational Leadership.','For cell leaders, elders, deacons, administrators and branch leaders.'],['Pastors','Level 300','Certificate in Pastoral Ministry Foundations, Diploma in Pastoral Leadership and Care, Advanced Diploma in Pastoral Administration, Executive Diploma in Pastoral Governance.','For senior pastors, overseers, ordained clergy and church planters.']].map(t => `<div class="card track"><span class="tag">${t[1]}</span><h3>${t[0]}</h3><p class="small">${t[2]}</p><p class="muted small">${t[3]}</p><p><a class="btn alt sm" href="#programmes">View programmes</a></p></div>`).join('')}</div>
<h2>How it works</h2><div class="grid">${[['1. Choose', 'Pick the programme for your level of service.'], ['2. Apply', 'Fill in one form. Our prospectus comes to your email, and our team emails you the decision.'], ['3. Pay', 'Pay your tuition securely online.'], ['4. Study', 'Your lessons open on the first day of your intake. Finish before the intake ends.']].map(s => `<div class="card"><h3>${s[0]}</h3><p class="muted">${s[1]}</p></div>`).join('')}</div>
<h2>What you get</h2><div class="grid"><div class="card"><h3>Lecture notes</h3><p class="muted">Read every handout online, on any device.</p></div><div class="card"><h3>Video and audio</h3><p class="muted">Stream lectures on any device. Audio uses very little data.</p></div><div class="card"><h3>Announcements</h3><p class="muted">Get notices on your phone, laptop and email.</p></div><div class="card"><h3>Alumni forum</h3><p class="muted">After you graduate you keep your materials and join the alumni community.</p></div></div>`);

P.programmes = async () => {
  const ps = await api('programs'), lv = ST.lv || 'all', f = lv === 'all' ? ps : ps.filter(p => p.level === lv);
  const lvs = ['all', ...new Set(ps.map(p => p.level))];
  view(`<h1>Programmes</h1><p class="lede">Choose by where you serve today. Each programme says what you will learn, what you will be ready to do and who it is for.</p><div class="chips">${lvs.map(l => `<button class="${l === lv ? 'on' : ''}" aria-pressed="${l === lv}" data-act="level" data-v="${esc(l)}">${l === 'all' ? 'All' : l === 'free' ? 'Free' : esc(l[0].toUpperCase() + l.slice(1)) + 's'}</button>`).join('')}</div><div class="grid" style="margin-top:14px">${f.length ? '' : '<p>No programmes at this level right now. <a href="#finder">Find my course</a>, or choose All above.</p>'}${f.map(p => `<div class="card"><span class="tag">${esc(p.level)}</span>${p.auto_admit && !p.require_docs && !p.prereq ? '<span class="tag green">Open entry</span>' : ''}<h2 class="h3">${esc(p.title)}</h2>${p.pitch ? `<p>${esc(p.pitch.learn)}</p><p class="small"><b>Ideal for:</b> ${esc(p.pitch.who)}</p>` : ''}<p class="muted">${esc(p.duration)}</p>${p.prereq ? `<p class="small muted">Requires: ${esc(p.prereq)}</p>` : ''}<p><b>${p.fee ? money(p.fee) : 'Free'}</b></p><p>${p.admission === 'waitlist' ? `<a class="btn sm" href="#waitlist/${p.id}">Join the waiting list</a>` : p.fee ? `<a class="btn sm cta" href="#apply/${p.id}">Apply</a>` : '<a class="btn sm" href="#apply/' + p.id + '">Apply free</a>'} <a class="btn alt sm" href="#programme/${p.id}">Details</a></p></div>`).join('')}</div>`);
};
A.level = t => { ST.lv = t.dataset.v; render(); };
const pitch = p => { const w = p.facts && p.facts.pitch; return w ? `<p class="lede">${esc(w.learn)}</p><dl class="pitch"><div><dt>You will be ready to</dt><dd>${esc(w.ready)}</dd></div><div><dt>Ideal for</dt><dd>${esc(w.who)}</dd></div></dl><p>${p.admission === 'waitlist' ? `<a class="btn cta" href="#waitlist/${p.id}">Join the waiting list</a>` : `<a class="btn cta" href="#apply/${p.id}">Apply for this ${p.fee ? 'programme' : 'free course'}</a>`}</p><p class="small muted">Handouts are view only. You read them on the Academy portal, and they cannot be downloaded, printed, copied or shared.</p>` : ''; };
const glance = f => !f ? '' : `${f.outcomes.length ? `<h2>What you will learn</h2><ul class="outcomes">${f.outcomes.map(o => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}<h2>At a glance</h2><div class="card glance"><dl>${f.audience ? `<dt>Who it is for</dt><dd>${esc(f.audience)}</dd>` : ''}<dt>Entry requirements</dt><dd>${esc(f.entry)}</dd><dt>How you are assessed</dt><dd>${esc(f.assessment)}</dd><dt>What you receive</dt><dd>${esc(f.award)}</dd></dl></div>`;
P.programme = async id => {
  const p = await api('programs/' + id);
  view(`<p><a href="#programmes">&larr; All programmes</a></p><h1>${esc(p.title)}</h1><p><span class="tag">${esc(p.level)}</span> <span class="tag">${esc(p.duration)}</span> <span class="tag green">${money(p.fee)}</span></p>${pitch(p)}${glance(p.facts)}<h2>Courses</h2>${table(['#', 'Course'], p.modules.map(m => [m.pos, esc(m.title)]))}${p.about ? '<h2>More about this programme</h2>' + md(p.about) : ''}<p><a class="btn alt" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(p.title + ' at Church Workers Academy: ' + location.origin + '/p/' + p.id)}">Share on WhatsApp</a></p>`);
};
// the founder's words on About (lib/words.js holds the same words for the page search engines read)
const FOUNDER = '<h2>Why I started the Academy</h2><p>In 19 years of teaching and training Church workers and leaders, I have met passionate people who did not have the skill, and people who love God but were never taught how to serve Him well.</p><p>I have also met people who only attended Church and did not want to get involved. After training, they saw the need to serve, and to do it well.</p><p>I have seen what training can do. That is why I started Church Workers Academy. I want every Pastor to have workers who are trained, faithful and ready.</p>';
const FOUNDER_BY = '<b>Kevin Ashwe</b>Founder, Church Workers Academy<br>Senior Pastor, Gracedale Church';
const founderCard = () => `<section class="founder"><img src="/img/home/founder.webp" alt="Kevin Ashwe, founder of Church Workers Academy" width="900" height="900" loading="lazy" decoding="async"><div>${FOUNDER}<p class="fby">${FOUNDER_BY}</p></div></section>`;
P.page = async slug => { const p = await api('pages/' + encodeURIComponent(slug || 'about')); view(`<h1>${esc(p.title)}</h1>${slug === 'about' ? md(p.body.split(/\n(?=## )/)[0]) + founderCard() + md(p.body.split(/\n(?=## )/).slice(1).join('\n')) : md(p.body)}${slug === 'about' ? '<h2>From the blog</h2><div id="posts"></div><p><a href="#blog">Read the blog</a></p>' : ''}`); if (slug === 'about') { const r = await api('posts'); $('#posts').innerHTML = r.posts.slice(0, 3).map(x => `<p><a href="#post/${esc(x.slug)}"><b>${esc(x.title)}</b></a><br><span class="small muted">${fdate(x.published_at)}</span></p>`).join('') || '<p class="muted">No posts yet.</p>'; } };
P.policies = async () => { const l = await api('policies'); view(`<h1>Policies</h1><p class="muted">The rules of the Academy, in one place. Every one of them applies to every student and member of staff.</p><a class="card" style="display:block;text-decoration:none;color:inherit" href="#page/student-rules"><h3>Student Rules and Regulations</h3><p class="muted small">The rules every student accepts. Keeping them is part of what qualifies you to graduate.</p></a><div class="grid">${l.map(x => `<a class="card" style="display:block;text-decoration:none;color:inherit" href="#page/${esc(x.slug)}"><h3>${esc(x.title)}</h3><p class="muted small">${esc(x.summary)}</p></a>`).join('')}</div>`); };
P.about = () => P.page('about');
P.admissions = async () => { const p = await api('pages/admissions'); view(`<h1>${esc(p.title)}</h1>${md(p.body)}<p><a class="btn cta" href="#apply">Apply for admission</a> <a class="btn alt" href="#programmes">See programmes</a> <a class="btn alt" href="#finder">Find my course</a></p><p>Already applied? <a href="#track">Track your application</a>.</p><p>A Pastor training your workers? <a href="#page/for-pastors">See how to equip your whole team</a>.</p>`); };
const waLink = () => 'https://wa.me/' + String(cfg.whatsapp).replace(/\D/g, '') + '?text=' + encodeURIComponent('Hello. I have a question about Church Workers Academy.');
P.contact = () => { const ct = (cfg.site && cfg.site.contact) || {}; view(`<h1>Contact us</h1><p class="lede">Not sure where you fit, or how to train your workers? Ask us, and we reply by email.</p>${ct.address || ct.email || cfg.whatsapp ? `<div class="card">${cfg.whatsapp ? `<p><b>WhatsApp</b><br><a href="${waLink()}" target="_blank" rel="noopener">+${esc(String(cfg.whatsapp).replace(/\D/g, ''))}</a></p>` : ''}${ct.address ? `<p><b>Address</b><br>${esc(ct.address)}</p>` : ''}${ct.email ? `<p><b>Email</b><br><a href="mailto:${esc(ct.email)}">${esc(ct.email)}</a></p>` : ''}</div><h2>Send us a message</h2>` : ''}<form class="card" data-form="contact">${sel('topic', 'What is this about?', [['', 'General question'], ['Complaint', 'Complaint'], ['Appeal', 'Appeal'], ['Refund request', 'Refund request'], ['Data request', 'Data request (my personal information)']])}${fld('name', 'Your name', {val: user ? user.name : ''})}${fld('email', 'Email', {type: 'email', req: 1, val: user ? user.email : ''})}${fld('body', 'Message', {area: 1, req: 1})}${humanBox()}<p><button class="btn">Send message</button></p></form>`); humanLoad(); };
F.contact = async d => { const r = await api('contact', 'POST', d); toast(r.ref ? `Received. Your reference is ${r.ref}. We have emailed you.` : 'Message sent. We will reply by email.'); go('home'); };
P.give = () => view(`<h1>Give</h1><p class="muted">Support the academy or fund a scholarship for a church worker.</p><form class="card" data-form="give">${fld('name', 'Name', {val: user ? user.name : ''})}${fld('email', 'Email', {type: 'email', req: 1, val: user ? user.email : ''})}${sel('purpose', 'Purpose', [['Scholarship fund', 'Scholarship fund'], ['General support', 'General support']])}${fld('amount', 'Amount (money)', {type: 'number', req: 1, attrs: 'min="100"'})}<p><button class="btn">Give now</button></p></form>`);
F.give = async d => { const r = await api('give', 'POST', d); if (r.url) { location.href = r.url; return; } view(`<h1>Test mode</h1><div class="note">No real payment is taken in test mode.</div><button class="btn" data-act="devgift" data-ref="${esc(r.ref)}">Confirm test gift</button>`); };
A.devgift = async t => { await api('pay/dev-confirm', 'POST', {ref: t.dataset.ref}); view('<div class="card"><h1>Thank you</h1><p>Your gift was received. God bless you.</p></div>'); };
P.verify = async s => {
  view(`<h1>Verify a certificate</h1><form class="card" data-form="verify">${fld('s', 'Serial number', {req: 1, val: s, ph: 'CWA-2026-XXXXXXXX'})}<p><button class="btn">Check</button></p></form><div id="vr"></div>${s ? '' : `<h2>A sample certificate</h2><p>Every certificate has the student’s name, the programme, the date, a serial number and a QR code. Scan the code, or type the serial number above, to check it.</p><p><img class="vsample" src="/img/home/certificate-sample.webp" alt="A sample of the Academy’s Certificate of Completion" width="1600" height="1092" loading="lazy" decoding="async"></p><p class="small muted">This is a sample, not a real certificate.</p>`}`);
  if (!s) return;
  try { const c = await api('verify/' + encodeURIComponent(s)); $('#vr').innerHTML = `<div class="card"><p class="${c.valid ? 'ok' : 'err'}">${c.valid ? 'Valid certificate' : 'This certificate has been revoked'}</p><h3>${esc(c.name)}</h3><p>${esc(c.programme)} (${esc(c.level)})</p><table><tr><th>Holder</th><td>${esc(c.name)}</td></tr><tr><th>Qualification</th><td>${esc(c.programme)}</td></tr><tr><th>Date of issue</th><td>${esc(c.issued)}</td></tr><tr><th>Serial number</th><td>${esc(c.serial)}</td></tr><tr><th>Status</th><td><b>${c.valid ? 'Valid' : 'Revoked'}</b></td></tr></table></div>`; }
  catch (x) { $('#vr').innerHTML = `<p class="err">${esc(x.message)}</p>`; }
};
F.verify = d => { go('verify/' + encodeURIComponent(d.s.trim())); };

// ---------- accounts ----------
const after = () => { let n = ''; try { n = sessionStorage.next || ''; sessionStorage.next = ''; } catch {} go(n && !/^(login|register)/.test(n) ? n : (user && user.role === 'director' ? 'director' : isStaff() ? 'staff' : 'dashboard')); };
const loginForm = (title, intro, form, extra) => view(`<h1>${title}</h1><p class="muted">${intro}</p><form class="card" data-form="${form}">${fld('email', 'Email', {type: 'email', req: 1, attrs: 'autocomplete="username"'})}${fld('password', 'Password', {type: 'password', req: 1, attrs: 'autocomplete="current-password"'})}<div id="code"></div><p><button class="btn">Log in</button></p><p class="small"><a href="#forgot">Forgot your password?</a>${extra}</p></form>`);
P.login = () => { if (user) return after(); loginForm('Student portal', 'Log in to continue your studies.', 'login', ' | New here? <a href="#register">Create an account</a> | <a href="#lecturer-login">Lecturer portal</a>'); };
P['lecturer-login'] = () => { if (user) return after(); loginForm('Lecturer portal', 'For lecturers only. Students should use the <a href="#login">student portal</a>.', 'llogin', ''); };
const signin = async (path, d) => {
  // on a very busy day the server may ask us to wait; try again quietly a few times before showing the message
  let r;
  for (let n = 0; ; n++) {
    try { r = await api(path, 'POST', d); break; }
    catch (e) { if (e.status !== 503 || n >= 4) throw e; toast('Many students are signing in. Trying again for you...'); await new Promise(ok => setTimeout(ok, 4000 + Math.random() * 6000)); }
  }
  if (r.need_code) { $('#code').innerHTML = fld('code', '6-digit code from your authenticator app', {req: 1, attrs: 'inputmode="numeric" autocomplete="one-time-code"'}); toast('Enter your 2-step code'); return; }
  user = r; await refreshMe(); after();
};
F.login = d => signin('login', d); F.llogin = d => signin('lecturer-login', d);
P.register = () => { if (user) return after(); view(`<h1>Create your account</h1><form class="card" data-form="register">${fld('name', 'Full name', {req: 1, attrs: 'autocomplete="name"', hint: 'As it should appear on your certificate, in the order your country writes it.'})}${fld('known_as', 'What should we call you? (optional)', {attrs: 'maxlength="40" autocomplete="nickname"', ph: 'For example Lan, Wei, Ji-ho or Ade', hint: 'Leave it empty and we will use the first word of your full name.'})}${fld('email', 'Email', {type: 'email', req: 1, attrs: 'autocomplete="email"'})}${fld('password', 'Password (8 or more characters)', {type: 'password', req: 1, attrs: 'minlength="8" autocomplete="new-password"'})}<p class="muted small">We record when you sign in, your IP address and device, the courses you open and your study time, so your teachers can support you. We keep it for 2 years. Our server is in the United States. <a href="#page/privacy" target="_blank">See exactly what we record and who can see it</a>.</p>${chk('consent', 'I agree to the <a href="#page/privacy" target="_blank">Privacy Policy</a> and <a href="#page/terms" target="_blank">Terms</a>', false, true)}${cfg.turnstile ? `<div class="cf-turnstile" data-sitekey="${esc(cfg.turnstile)}" style="margin-top:10px"></div>` : ''}<p><button class="btn">Create account</button></p><p class="small">Already registered? <a href="#login">Log in</a> | <a href="#forgot">Forgot your password?</a></p></form>`); if (cfg.turnstile && !document.getElementById('ts-js')) { const s = document.createElement('script'); s.id = 'ts-js'; s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js'; s.async = true; document.head.appendChild(s); } else if (cfg.turnstile && window.turnstile) window.turnstile.render('.cf-turnstile'); };
F.register = async d => { if (!d.consent) throw new Error('Please accept the Privacy Policy and Terms'); await api('register', 'POST', d); await refreshMe(); toast('Welcome! Your account is ready.'); after(); };
P.forgot = () => view(`<h1>Reset your password</h1><p class="muted">Enter the email you use to log in. We will email you a link to choose a new password.</p><form class="card" data-form="forgot">${fld('email', 'Your email', {type: 'email', req: 1})}<p><button class="btn">Send reset link</button></p></form>`);
F.forgot = async d => { await api('forgot', 'POST', d); view('<div class="card"><h3>Check your email</h3><p>If that address has an account, a reset link is on its way. It works for one hour.</p></div>'); };
P.reset = t => view(`<h1>Choose a new password</h1><form class="card" data-form="reset"><input type="hidden" name="token" value="${esc(t)}">${fld('password', 'New password', {type: 'password', req: 1, attrs: 'minlength="8" autocomplete="new-password"'})}<p><button class="btn">Save password</button></p></form>`);
F.reset = async d => { await api('reset', 'POST', d); toast('Password saved. Please log in.'); go('login'); };
P['verify-email'] = async t => { await api('verify-email', 'POST', {token: t}); await refreshMe(); view('<div class="card"><h3 class="ok">Email confirmed</h3><p>Thank you. You can now apply to a programme.</p><a class="btn" href="#programmes">See programmes</a></div>'); };

// ---------- apply and pay ----------
P.apply = async pid => {
  if (!need()) return; ST.docs = [];
  const all_ = await api('programs'), shut = all_.find(p => p.id == pid && p.admission === 'waitlist'); if (shut) return go('waitlist/' + shut.id);
  const ps = all_.filter(p => p.admission !== 'waitlist'), mine = await api('applications/mine'), first = pid || (ps[0] && ps[0].id);
  if (!ps.length) return view('<h1>Student application</h1><div class="card"><p>No programme is open for applications right now. Open a <a href="#programmes">programme</a> and join its waiting list. We will email you as soon as applications open.</p></div>');
  const opt = l => l.map(x => [x, x]);
  view(`<h1>Student application</h1><p class="muted">Fill in the form below. Our admissions team reviews it and emails you the decision. When you are admitted you can pay and start.</p><form class="card" data-form="apply">
<h3>About you</h3>${fld('name_ro', 'Full name', {val: user.name, attrs: 'readonly'})}${fld('email_ro', 'Email', {val: user.email, attrs: 'readonly'})}${fld('phone', 'Phone / WhatsApp number', {req: 1, val: user.phone, type: 'tel'})}${CWA.countrySel ? CWA.countrySel(user.country || '') : fld('country', 'Country', {val: user.country})}${fld('state', 'State or city')}
<h3 style="margin-top:20px">Your church and ministry</h3>${fld('church', 'Your church', {req: 1, val: user.church})}${fld('pastor_name', 'Your pastor\u2019s name', {req: 1})}${fld('pastor_phone', 'Your pastor\u2019s phone (optional)', {type: 'tel'})}${fld('role_text', 'Your role in church', {req: 1, ph: 'For example usher, cell leader, pastor'})}${sel('years', 'Years serving in ministry', [['', 'Choose'], ...opt(['Less than 1', '1 to 2', '3 to 5', '6 to 10', 'More than 10'])])}
<h3 style="margin-top:20px">Education</h3>${sel('education', 'Highest education', [['', 'Choose'], ...opt(['Secondary school', 'Diploma or OND', 'Bachelor\u2019s degree', 'Master\u2019s or higher', 'Other'])])}
<h3 style="margin-top:20px">Programme</h3>${sel('program_id', 'Programme', ps.map(p => [p.id, `${p.title} (${money(p.fee)})`]), first)}${cfg.runs_on ? `${sel('run', 'Intake you want to join (each programme lasts 21 days)', cfg.runs.map(r => [r.start, r.label + (r.open ? ' (open now, join by ' + fdate(r.join_until) + ')' : '') + (r.scholarship ? ` | ${r.scholarship.percent}% scholarship` : '')]), '', {req: 1})}<p class="small muted">Your lessons, assignments and exam are open only during your intake. Our programmes are intensive. Plan to study every day of your intake.</p>` : sel('intake', 'Intake', [['January', 'January'], ['May', 'May'], ['September', 'September']])}
<h3 style="margin-top:20px">How you qualify</h3>${sel('route', 'Entry route', [['prerequisite', 'I completed the programme before this one (or this is the first one)'], ['rpl', 'Recognition of Prior Learning (experience, no certificate)']])}${fld('rpl_portfolio', 'Prior learning portfolio (Recognition of Prior Learning only)', {area: 1, rows: 3, ph: 'Summarise your service history and training. Upload your pastor or overseer letter below. You will sit a short placement assessment. Prerequisites may be waived, but every course is still required.'})}${fld('group_code', 'Study group or church code (optional)', {ph: 'Given by your church or facilitator'})}${sel('specialization', 'Specialization (Diploma in Specialized Ministry only)', [['', 'Not applicable'], ...opt(['Hospitality and Greeters', 'Music Ministry', 'Media Ministry', 'Evangelism and Soul Winning', 'New Timers and Follow-up', 'Visitation and Care'])])}
<h3 style="margin-top:20px">Your story</h3>${fld('testimony', 'Why do you want to study?', {area: 1, rows: 3, req: 1})}${sel('heard', 'How did you hear about us?', [['', 'Choose'], ...opt(['WhatsApp', 'My church', 'A friend', 'Facebook or Instagram', 'Google search', 'Other'])])}
<h3 style="margin-top:20px">Credentials</h3><label for="up">Upload credentials (PDF, JPG or PNG, up to 5 MB each)</label><input id="up" type="file" data-upload="docs" accept=".pdf,.jpg,.jpeg,.png"><div id="docs" class="small"></div><p class="muted small">Upload your pastor or overseer recommendation letter and any certificate or transcript the programme requires.</p>
${chk('confirm', 'I confirm that the information I have given is true.', false, true)}${chk('viewonly', 'I understand that handouts are view only and cannot be downloaded, copied or shared.', false, true)}<p><button class="btn">Submit application</button></p></form>${mine.length ? `<h2>Your applications</h2>${mine.map(a => `<div class="card row sp"><span>${esc(a.title)} ${tag(a.status)}</span><span class="small muted">${fdate(a.created)}</span></div>`).join('')}` : ''}`);
};
F.apply = async d => {
  d.doc_ids = ST.docs || []; const r = await api('applications', 'POST', d); await refreshMe();
  if (r.status === 'approved') { toast('You qualify. Approved!'); go(r.pay ? 'pay/' + r.enrollment_id : 'course/' + r.enrollment_id); }
  else view(`<div class="card"><h2>Application received</h2><p>Our team will review it and email you the decision.</p>${r.reasons && r.reasons.length ? `<p class="muted small">Why it needs a review: ${esc(r.reasons.join('; '))}</p>` : ''}<a class="btn" href="#learn">My learning</a></div>`);
};
P.pay = async id => {
  if (!need()) return; const e = await api('pay/info/' + id);
  if ((e.status === 'active' || e.status === 'completed') && e.amount_paid >= e.amount_due) return go('course/' + id);
  const due = e.amount_due - e.amount_paid;
  view(`<h1>Pay tuition</h1><div class="card"><h3>${esc(e.title)}</h3>${e.attempt > 1 ? `<p><span class="tag amber">Repeat fee: ${cfg.repeat_percent}% of the normal fee</span></p>` : ''}<p>Amount to pay: <b>${money(due)}</b> (US dollars)</p><p class="muted small">${payNote(due)}</p><p class="muted small">Tuition is paid in full. Your place is confirmed when payment is received, and your lessons open ${e.run_start ? 'on the first day of your intake (' + fdate(e.run_start) + ')' : 'at once'}.</p><button class="btn" data-act="pay" data-id="${e.id}">Pay now</button></div><form class="card" data-form="redeem"><h3>Have a discount, scholarship or sponsorship code?</h3><input type="hidden" name="enrollment_id" value="${e.id}">${fld('code', 'Your code', {req: 1, ph: 'SP-XXXXXXXX', attrs: 'autocapitalize="characters" autocomplete="off"'})}<p><button class="btn alt">Apply my code</button></p></form>${cfg.dev_pay ? '<div class="note">Test mode is on. No real money is taken. Add your Paystack key to go live.</div>' : ''}<div id="dev"></div>`);
};
A.pay = async t => {
  const am = $('#payamt'), r = await api('pay/start', 'POST', {enrollment_id: +t.dataset.id, ...(am ? {amount: +am.value} : {})});
  if (r.url) { location.href = r.url; return; }
  $('#dev').innerHTML = `<div class="card"><p>Test payment ready.</p><button class="btn" data-act="devpay" data-ref="${esc(r.ref)}" data-id="${t.dataset.id}">Simulate successful payment</button></div>`;
};
A.devpay = async t => { await api('pay/dev-confirm', 'POST', {ref: t.dataset.ref}); await refreshMe(); toast('Payment received. Your place is confirmed.'); go('course/' + t.dataset.id); };
P.paid = async ref => {
  view('<div class="card"><p>Confirming your payment...</p></div>'); let r;
  for (let i = 0; i < 4; i++) { r = await api('pay/verify', 'POST', {ref}); if (r.status === 'paid') break; await sleep(2500); }
  if (r.status !== 'paid') return view(`<div class="card"><h3>Still confirming</h3><p>Your payment has not been confirmed yet. This can take a minute. If money left your account, do not pay again. Check back shortly.</p><a class="btn" href="#paid/${esc(ref)}">Check again</a></div>`);
  if (user) await refreshMe();
  view(r.kind === 'gift' ? '<div class="card"><h1>Thank you</h1><p>Your gift was received. God bless you.</p></div>' : r.kind === 'sponsor' ? '<div class="card"><h1>Thank you for sponsoring</h1><p>Your codes are ready and have been emailed to you.</p><a class="btn" href="#vouchers">See my codes</a></div>' : `<div class="card"><h1>Payment received</h1><p>Your lessons are open.</p><a class="btn" href="#course/${r.enrollment_id}">Start learning</a></div>`);
};

// ---------- learning ----------
P.learn = async () => {
  if (!need()) return; const [cs, apps] = await Promise.all([api('learn/courses'), api('applications/mine')]);
  ST.courses = cs; const review = apps.filter(a => a.status === 'submitted');
  view(`<h1>My courses</h1>${cs.length || review.length ? '' : '<div class="card"><p>You are not enrolled yet.</p><a class="btn" href="#programmes">Choose a programme</a></div>'}
${cs.map(c => `<div class="card"><div class="row sp"><h3>${esc(c.title)}</h3>${tag(c.status)}</div><p class="muted small">${esc(c.level)}${c.attempt > 1 ? ' | attempt ' + c.attempt : ''}</p>
${c.status === 'active' || c.status === 'completed' ? `<div class="prog"><i style="width:${c.total ? Math.round(c.done / c.total * 100) : 0}%"></i></div><p class="small muted">${c.done} of ${c.total} courses done</p><p><a class="btn sm" href="#course/${c.id}">${c.status === 'completed' ? 'Open materials' : 'Continue'}</a> ${c.cert && c.cert.status === 'valid' ? `<a class="btn alt sm" href="#certificate/${c.id}">Certificate</a>` : ''}</p>` : ''}
${c.status === 'pending_payment' ? `<p>Tuition due: <b>${money(c.amount_due - c.amount_paid)}</b></p><a class="btn sm" href="#pay/${c.id}">Pay and start</a>` : ''}
${c.status === 'repeat' ? `<p>You may repeat this programme at ${cfg.repeat_percent}% of the fee.</p>${c.cert && c.cert.reason ? `<p class="small muted">Reason given: ${esc(c.cert.reason)}</p>` : ''}<a class="btn sm" href="#apply/${c.program_id}">Apply to repeat</a>` : ''}
${c.status === 'revoked' ? `<p class="err">Your admission was revoked.${c.note ? ' Reason: ' + esc(c.note) : ''} Please contact the school.</p>` : ''}</div>`).join('')}
${review.length ? `<h2>Applications under review</h2>${review.map(a => `<div class="card"><b>${esc(a.title)}</b> ${tag('submitted')}<p class="small muted">${esc(a.reason)}</p></div>`).join('')}` : ''}
<p><a href="#transcript">View my transcript</a></p>`);
};
// ---------- the student campus dashboard ----------
const bar = (pct, label) => `<div class="prog" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(label)}"><i style="width:${pct}%"></i></div>`;
const closed = p => p.status === 'active' && p.run && (p.run.state === 'before' || p.run.state === 'ended');
const runLine = p => {
  if (!p.run_start && p.own_plan) { const o = p.own_plan, left = Math.round((Date.parse(o.end) - Date.parse(new Date().toISOString().slice(0, 10))) / 864e5);
    if (left < 0 && o.closes) return `<div class="note"><b>Your ${o.days} days ended on ${fdate(o.end)}.</b> The handouts and exams are closed. What you finished is kept. If you need more time, <a href="#contact">contact the school</a>. We can give you fresh days to carry on from where you stopped.</div>`;
    return `<div class="note"><b>Your study plan:</b> ${fdate(o.start)} to ${fdate(o.end)}. ${left >= 0 ? `${left === 0 ? 'Today is your last day.' : `${left} day${left === 1 ? '' : 's'} left.`} Finish each course by the date shown below.${o.closes ? ` Everything closes at the end of ${fdate(o.end)}.` : ''}` : 'Your plan has ended, but this course stays open. Finish it soon.'}</div>`; }
  const r = p.run || p.run_info; if (!p.run_start) return '';
  const s = r && r.state, base = `<b>Your intake:</b> ${esc(p.run_label)}`;
  return `<div class="note">${base}. ${s === 'before' ? `Lessons open on ${fdate(p.run_start)} (${r.days_to_start} day${r.days_to_start === 1 ? '' : 's'} to go).` : s === 'open' ? `${r.days_left} day${r.days_left === 1 ? '' : 's'} left. Finish all your courses and exams before ${fdate(p.run_end)}.` : s === 'ended' ? '<span class="err">Your intake has ended.</span> Join a later intake or ask the school to move you.' : ''}</div>`;
};
P.dashboard = async () => {
  if (!need()) return; if (user.role !== 'student') return go(user.role === 'director' ? 'director' : 'staff');
  const d = await api('learn/dashboard'); ST.dash = d;
  // names are written as letter + accent mark so the book serif can draw Yoruba letters such as ṣ that it has no ready-made shape for
  const first = String(d.call || d.name || '').normalize('NFD'), hr = new Date().getHours();
  const facts = [d.student_no ? `Student number <b>${esc(d.student_no)}</b>` : '', d.cgpa != null ? `cumulative GPA <b>${Number(d.cgpa).toFixed(2)}</b> of 5.00` : ''].filter(Boolean).join(', ');
  const head = `<div class="hello"><h1>Good ${hr < 12 ? 'morning' : hr < 17 ? 'afternoon' : 'evening'}, <bdi>${esc(first)}</bdi></h1>${facts ? `<p>${facts}.</p>` : ''}</div>`;
  // one card per programme: progress, days left, and the single next thing to do. Everything else is on the programme page.
  const left = p => { const o = p.own_plan, r = p.run || {};
    if (p.status !== 'active') return '';
    if (o) { const n = Math.round((Date.parse(o.end) - Date.parse(new Date().toISOString().slice(0, 10))) / 864e5); return n < 0 ? (o.closes ? 'Study days ended' : '') : n === 0 ? 'Last day today' : `${n + 1} days left, including today`; }
    return r.state === 'open' ? `${r.days_left} day${r.days_left === 1 ? '' : 's'} left` : r.state === 'before' ? `Opens ${fdate(p.run_start)}` : ''; };
  const one = p => {
    const g = p.graduation, pr = p.progress, nx = p.next_action, go2 = `#course/${p.enrollment_id}`, l = left(p);
    const todo = g && !g.graduated ? g.requirements.filter(r => !r.met && r.key !== 'courses' && r.key !== 'tuition' && !(d.rules_pending && r.key === 'rules')) : [];
    const step = p.status === 'completed' ? `<div class="nextstep done"><p class="eyebrow">Completed</p><p class="what">${g && g.graduated ? 'You have graduated. Well done.' : 'All done. Your certificate is being prepared.'}</p><a class="btn" href="${go2}">Open my materials</a></div>`
      : nx ? `<div class="nextstep${nx.wait ? ' wait' : ''}"><p class="eyebrow">Your next step${nx.course ? ` <span>in ${esc(nx.course)}</span>` : ''}</p><p class="what">${esc(nx.text)}</p>${nx.by ? `<p class="small muted">Aim to finish this course by ${fdate(nx.by)}.</p>` : ''}${nx.href ? `<a class="btn cta" href="${esc(nx.href)}">${esc(nx.button || 'Continue')}</a>` : ''}</div>` : '';
    return `<section class="pcard"><div class="phead"><div><p class="eyebrow">${esc(p.level)}${p.attempt > 1 ? `, attempt ${p.attempt}` : ''}</p><h2><a href="${go2}">${esc(p.title)}</a></h2></div>${p.status === 'active' ? '' : tag(p.status)}</div>
${p.status === 'pending_payment' ? '' : `<div class="pline">${bar(pr.pct, 'Programme progress')}<p class="small"><b>${pr.done} of ${pr.total}</b> courses done${l ? ` <span class="sep">|</span> ${esc(l)}` : ''}${p.pace && p.pace.state === 'behind' ? ' <span class="tag amber">Behind</span>' : ''}</p></div>`}
${p.probation ? `<p class="note err small"><b>Academic probation.</b> ${esc(p.probation_note)}</p>` : ''}
${p.balance && p.status === 'active' ? `<p class="note small">Tuition balance: <b>${money(p.balance)}</b> <a href="#pay/${p.enrollment_id}">Pay now</a></p>` : ''}
${step}
${todo.length ? `<div class="also"><p class="small muted">Also needed before you graduate:</p><ul>${todo.map(r => `<li>${r.href ? `<a href="${esc(r.href)}">${esc(r.label)}</a>` : esc(r.label)}</li>`).join('')}</ul></div>` : ''}
<p class="plinks small">${p.status === 'pending_payment' ? '' : `<a href="${go2}">Open the programme</a>`}${p.status === 'pending_payment' ? '' : ' <span class="sep">|</span> '}<a href="#transcript">Transcript</a></p></section>`;
  };
  const free = (cfg.site && cfg.site.free) || null;
  const empty = `<div class="next"><h2>Choose where to begin</h2><p>You have an account but no programme yet. Most students start with one of these.</p></div><div class="start">
${free ? `<div class="card"><h3>Begin free</h3><p>${esc(free.title)}. No fee. Apply in a few minutes.</p><p><a class="btn" href="#free">See the free course</a></p></div>` : ''}
<div class="card"><h3>Find my course</h3><p>Three questions and we point you to the right programme for your service.</p><p><a class="btn alt" href="#finder">Help me choose</a></p></div>
<div class="card"><h3>Apply for a programme</h3><p>Certificates and diplomas for workers, leaders and pastors.</p><p><a class="btn cta" href="#programmes">See the programmes</a></p></div></div>`;
  const rulesBox = d.rules_pending ? `<div class="remind"><p><b>Read and accept the Student Rules.</b> It is needed before you graduate and takes about five minutes.</p><a class="btn sm" href="#rules">Read the rules</a></div>` : '';
  view(`${head}${rulesBox}<div class="plist">${d.programmes.map(one).join('') || empty}</div><p class="small muted" style="margin-top:24px">How the school works: <a href="#academics">academic structure</a> and <a href="#policies">policies</a>.</p>`);
};
A.defer = t => { const p = (ST.dash && ST.dash.programmes.find(x => x.enrollment_id == t.dataset.id)) || ((c => c && {enrollment_id: c.id, courses: c.modules})((ST.courses || []).find(x => x.id == t.dataset.id))); modal('Ask to defer an exam', `<form data-form="defer"><input type="hidden" name="enrollment_id" value="${p.enrollment_id}">${sel('module_id', 'Course', p.courses.filter(c => !c.done).map(c => [c.id, c.title]))}${fld('reason', 'Why do you need to defer?', {area: 1, req: 1})}<p class="small muted">Read the Examination Policy first. We will reply by email.</p><p><button class="btn">Send request</button></p></form>`); };
F.defer = async d => { await api('learn/deferment', 'POST', {enrollment_id: +d.enrollment_id, module_id: +d.module_id, reason: d.reason}); closeModal(); toast('Request sent.'); render(); };
// the public academic structure
P.academics = async () => {
  const s = await api('structure');
  view(`<h1>Academic structure</h1><p class="lede">A clear path, so you always know the next step.</p><p class="muted">Every programme lasts 21 days, and we open six intakes a year. Our programmes are intensive. Plan to study every day of your intake. You join one intake, study inside it and see your result straight after each exam.</p>
${s.faculties.map(f => `<div class="card"><h2>${esc(f.name)}</h2><p class="muted">${esc(f.description)}</p>${f.departments.map(d => `<h3>${esc(d.name)}</h3><p class="small muted">${esc(d.description)}</p>${d.programmes.length ? `<ul>${d.programmes.map(p => `<li><a href="#programme/${p.id}">${esc(p.title)}</a> <span class="muted small">(${esc(p.level)}, ${p.courses} courses)</span></li>`).join('')}</ul>` : ''}`).join('')}</div>`).join('')}`);
};
// the programme page: the courses as a numbered path. Only the current course is open; inside it the handouts,
// the reflection and the exam follow one another, and the last step finishes the course.
const stepNote = (m, c, cur) => {
  if (m.done) return m.quiz_best != null ? `Done. Best exam score ${m.quiz_best}%${c.grading === 'exam_only' ? ` (${gradeWord(m.quiz_best)})` : ''}` : 'Done';
  if (c.status !== 'active') return '';
  if (m === cur) { const l = m.lc; if (l && l.total) return `Current course. ${l.finished} of ${l.total} handouts read`; return m.block ? `Current course. ${m.block}` : 'Current course. Everything is in. Finish it below.'; }
  return 'Not started yet';
};
P.orientation = async id => {
  const o = await api('learn/orientation/' + id);
  view(`<p><a href="#course/${o.id}">&larr; Back to my programme</a></p><p class="eyebrow">Day 1 orientation</p><h1>${esc(o.title)}</h1><div class="prose">${md(o.body)}</div>
<form class="card" data-form="orientation" data-id="${o.id}"><h3>${/Advanced Diploma|Leadership Foundations/.test(o.title) ? 'Your Pastor, or the leader your Pastor names' : 'Your head of department or service mentor'}</h3><p class="small muted">${/Advanced Diploma|Leadership Foundations/.test(o.title) ? 'The leader who will see and sign your work.' : 'The leader who will read your work and write a short comment.'} The Academy keeps this with your record.</p>${fld('mentor_name', 'Their name', {req: 1, val: o.mentor_name})}${fld('mentor_contact', 'Their phone number or email', {req: 1, val: o.mentor_contact})}<button class="btn cta">${o.done ? 'Save' : 'I have read this. Open my handouts'}</button></form>`);
};
F.orientation = async (d, f) => { await api('learn/orientation/' + f.dataset.id, 'POST', d); toast('Saved. You are ready to begin.'); go('course/' + f.dataset.id); };
P.course = async id => {
  if (!need()) return; const [eid, focus] = String(id).split('/'); const cs = await api('learn/courses'); ST.courses = cs; const c = cs.find(x => x.id == eid);
  if (!c) return view('<div class="card"><p class="err">Programme not found.</p><p><a href="#dashboard">Back to the dashboard</a></p></div>');
  const back = '<p class="crumb"><a href="#dashboard">&larr; Dashboard</a></p>';
  if (!c.modules && c.locked) return view(`${back}<div class="card"><h1>${esc(c.title)}</h1>${runLine(c)}<p>${c.locked === 'before' ? 'Your lessons open when your intake starts.' : 'Your intake is over, so the lessons are closed.'}</p></div>`);
  if (!c.modules) return view(`${back}<div class="card"><h1>${esc(c.title)}</h1><p>This programme is not open yet (${esc(c.status.replace('_', ' '))}).</p>${c.status === 'pending_payment' ? `<a class="btn cta" href="#pay/${c.id}">Pay my tuition</a>` : ''}</div>`);
  const cur = c.modules.find(x => !x.done), pct = c.total ? Math.round(c.done / c.total * 100) : 0, g = c.graduation;
  const openId = focus ? Number(focus) : cur && cur.id;
  const mats = m => [m.has_pdf ? `<button class="btn alt sm" data-act="read" data-id="${m.id}">Read the handout</button>` : '', m.video ? `<button class="btn alt sm" data-act="watch" data-src="${esc(m.video)}">Watch the video</button>` : '', m.live ? `<a class="btn alt sm" href="${esc(m.live)}" target="_blank" rel="noopener">Join the live class</a>` : ''].join('');
  const inner = m => `${m.notes ? `<div class="notes">${md(m.notes)}</div>` : ''}${mats(m) ? `<div class="row">${mats(m)}</div>` : ''}<div class="vbox"></div>${m.audio ? `<audio controls controlsList="nodownload noplaybackrate" preload="none" src="/api/files/audio/${m.id}"></audio>` : ''}
${examBlock(m, c)}
${c.status === 'active' && !m.done ? (m.block ? '' : `<div class="finish"><p><b>Everything for this course is in.</b> Finish it to move on to the next one.</p><button class="btn cta" data-act="done" data-id="${m.id}">Finish this course</button></div>`) : ''}
<p class="small coursefoot"><button class="linkbtn" data-act="qa" data-id="${m.id}">Questions and answers</button>${c.status === 'active' && m.done ? ' <span class="sep">|</span> <button class="linkbtn" data-act="done" data-id="' + m.id + '">Mark as not done</button>' : ''}</p><div class="qabox"></div>`;
  view(`${back}<p class="eyebrow">${esc(c.level || '')}</p><h1>${esc(c.title)}</h1>
<div class="pline">${bar(pct, 'Programme progress')}<p class="small"><b>${c.done} of ${c.total}</b> courses done. Pass mark ${c.pass_mark}%.</p></div>
${runLine(c)}
${c.status === 'completed' ? `<div class="note">You have graduated. All your materials stay open to you. ${c.cert && c.cert.status === 'valid' ? `<a href="#certificate/${c.id}">View your certificate</a>` : ''}</div>` : (c.done === c.total && c.total ? '<div class="note">All courses are done. Your certificate is issued once the school confirms your results.</div>' : '')}
${c.cert && c.cert.status === 'denied' ? `<div class="note err">Certificate not issued: ${esc(c.cert.reason)}</div>` : ''}
${c.orient && !c.orient.done && c.status === 'active' ? `<div class="note orient"><b>Read this first: your Day 1 orientation</b><p>It shows how the 21 days run, what to do today, and how you are assessed. It takes about 15 minutes.</p><a class="btn cta" href="#orientation/${c.id}">Open my orientation</a></div>` : ''}${c.orient && c.orient.done ? `<p class="small"><a href="#orientation/${c.id}">Day 1 orientation</a>${c.orient.mentor ? ' <span class="sep">|</span> Service mentor: ' + esc(c.orient.mentor) : ''}</p>` : ''}${c.day_one && !(c.orient && !c.orient.done) ? `<div class="note"><b>Start these on Day 1</b><ul>${c.day_one.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
${trackCard(c)}${c.extra ? `<div class="note"><b>Need more time?</b> You can add ${c.extra} extra days to this intake, once. <button class="btn alt sm" data-act="extradaysme" data-id="${c.id}" data-n="${c.extra}">Add ${c.extra} days</button></div>` : ''}
<div id="howto"></div>
<h2 class="pathhead">Your courses</h2>
<ol class="path">${c.modules.map((m, i) => `${m.term && (i === 0 || c.modules[i - 1].term !== m.term) ? `<li class="term">${esc(m.term)}</li>` : ''}<li class="step ${m.done ? 'done' : m === cur ? 'now' : 'later'}" id="m${m.id}"><details class="mod" data-id="${m.id}" ${m.id === openId ? 'open' : ''}><summary><span class="dot" aria-hidden="true">${m.done ? '&#10003;' : m.pos}</span><span class="st"><b>${esc(m.title)}</b><small>${esc(stepNote(m, c, cur))}</small></span></summary><div class="in">${inner(m)}</div></details></li>`).join('')}</ol>
${g ? `<section class="card grad"><h2>Before you graduate</h2>${g.graduated ? '<p><span class="tag green">Graduated</span></p>' : g.eligible ? '<p><span class="tag green">You are ready to graduate</span></p>' : ''}<ul class="checks">${g.requirements.map(r => `<li class="${r.met ? 'met' : ''}"><span aria-hidden="true">${r.met ? '&#10003;' : '&#9675;'}</span> ${!r.met && r.href ? `<a href="${esc(r.href)}">${esc(r.label)}</a>` : esc(r.label)}${r.met ? '<span class="sr"> (done)</span>' : ''}</li>`).join('')}</ul></section>` : ''}
<p class="small plinks"><a href="#transcript">Transcript</a>${c.status === 'active' && c.modules.some(m => !m.done && m.test_ready) ? ` <span class="sep">|</span> <button class="linkbtn" data-act="defer" data-id="${c.id}">Ask for more time on an exam</button>` : ''}${(c.deferments || []).length ? `<br>${c.deferments.map(x => esc(x.course) + ': ' + esc(x.status) + (x.new_date ? ' until ' + fdate(x.new_date) : '')).join('; ')}` : ''}</p>`);
  if (focus) { const el = document.getElementById('m' + focus); if (el) el.scrollIntoView({block: 'start'}); }
};
// a course taught in tracks: the student chooses their department's track once, before the track's first handout is opened
const trackCard = c => {
  const t = c.track; if (!t) return '';
  if (c.status !== 'active' || (t.code && t.locked)) return t.code ? `<p class="small"><b>Your track:</b> ${esc(t.title)}</p>` : '';
  return `<form class="card" data-form="track"><h3>${t.code ? 'Your department track' : 'Choose your department track'}</h3><p class="small">In CWS 128 you study six shared handouts and the handouts of one department. Choose the department you serve in. You can change it until you open the first handout of your track.</p><input type="hidden" name="id" value="${c.id}"><label for="trackpick">Track</label><select id="trackpick" name="code" required><option value="">Choose a track</option>${t.options.map(o => `<option value="${esc(o.code)}" ${o.code === t.code ? 'selected' : ''}>${esc(o.title)}</option>`).join('')}</select><p><button class="btn ${t.code ? 'alt' : ''}">Save my track</button></p></form>`;
};
F.track = async d => { const r = await api('lc/track/' + d.id, 'POST', {code: d.code}); toast('Your track is ' + r.title + '.'); render(true); };
A.extradaysme = async t => { if (!confirm(`Add ${t.dataset.n} days to the end of your intake? You can do this once.`)) return; try { const r = await api('learn/extra-days/' + t.dataset.id, 'POST', {}); toast(`Done. Your intake now ends on ${fdate(r.end)}.`); render(true); } catch (x) { toast(x.message, true); } };
A.watch = t => { t.closest('.in').querySelector('.vbox').innerHTML = `<div class="video"><iframe src="${esc(t.dataset.src)}" allow="fullscreen; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="Lecture video"></iframe></div>`; t.hidden = true; };
const findMod = id => { for (const c of ST.courses || []) for (const m of c.modules || []) if (m.id == id) return m; };
const gradeWord = p => p >= 80 ? 'Distinction' : p >= 70 ? 'Credit' : p >= 60 ? 'Pass' : 'Below pass';
function examBlock(m, c) {
  const open = c.status === 'active', exam = c.grading === 'exam_only';
  if (!m.test_ready && !m.project) return `<div class="note">The exam for this course is not ready yet. Your lecturer will add it.</div>`;
  let h = `<div class="card substep" style="margin:10px 0"><h4>${c.lc ? `<span class="n">${m.lc && m.lc.reflect !== false ? 3 : 2}</span> ` : ''}${exam ? 'Take the exam' : m.project ? 'Your project' : 'Exam and assignments'}</h4>`;
  if (m.project) h += '<p class="small">This course has no exam. The parts below carry all 100 marks.</p>';
  else h += `<p class="small">Exam${exam ? '' : ' (60 marks)'}: ${m.quiz_best != null ? (exam ? `best score ${m.quiz_best}% (${gradeWord(m.quiz_best)})` : `best ${m.exam_marks} out of ${m.exam_max} (${m.quiz_best}%)`) + `, ${m.quiz_tries} attempt${m.quiz_tries == 1 ? '' : 's'}` : 'not taken yet'} <button class="btn alt sm" data-act="quiz" data-id="${m.id}" ${open ? '' : 'hidden'}>${m.quiz_tries ? 'Retake exam' : 'Take exam'}</button></p>`;
  if (exam) h += `<p class="small muted">The system marks and grades this exam for you straight away. When you finish every course you receive a certificate of attendance.</p>`;
  for (const a of m.assignments) h += `<details class="small" style="margin:6px 0"><summary><b>Assignment ${a.no}: ${esc(a.title)}</b> (${a.marks} marks) ${a.best != null ? `<span class="tag green">${a.best} / ${a.marks}</span>` : a.pending ? '<span class="tag amber">Waiting to be graded</span>' : '<span class="tag">Not submitted</span>'}</summary><div style="margin-top:6px">${md(a.brief)}<button class="btn alt sm" data-act="work" data-id="${m.id}" data-no="${a.no}" ${open && !a.pending ? '' : 'hidden'}>${a.tries ? 'Submit again' : 'Submit'} assignment ${a.no}</button></div></details>`;
  if (!exam) h += `<p class="small"><b>Course score: ${m.score.total} out of ${m.score.max}</b> (${m.score.pct}%). You need ${m.pass_mark}% to pass.</p><div class="prog"><i style="width:${Math.min(100, m.score.pct)}%"></i></div>`;
  return h + '</div>';
}
A.quiz = t => {
  const m = findMod(t.dataset.id), shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  modal(m.title + ': exam', `<form data-form="quiz"><input type="hidden" name="module_id" value="${m.id}"><p class="small muted">Choose one answer for every question. You can retake the exam, and your best result counts.</p>${m.quiz.map((q, i) => `<fieldset style="border:0;padding:0;margin:12px 0"><legend><b>${i + 1}. ${esc(q.q)}</b></legend>${q.options ? shuffle(q.options).map(o => `<label class="chk"><input type="radio" name="q${i}" value="${esc(o)}"> <span>${esc(o)}</span></label>`).join('') : `<input name="q${i}" aria-label="Answer ${i + 1}">`}</fieldset>`).join('')}<p><button class="btn">Submit answers</button></p></form>`);
};
F.quiz = async (d, f) => {
  const n = f.querySelectorAll('fieldset').length, answers = Array.from({length: n}, (_, i) => d['q' + i] || '');
  if (answers.some(a => !a) && !confirm('Some questions have no answer. Submit anyway?')) return;
  const r = await api('learn/quiz', 'POST', {module_id: +d.module_id, answers}), exam = r.max === 100; closeModal();
  const msg = exam ? `You scored ${r.pct}% (${(r.grade && r.grade.letter) || gradeWord(r.pct)}). Your result is recorded.` : `You scored ${r.pct}%, which is ${r.marks} out of ${r.max} marks.${r.wrong && r.wrong.length ? ' Questions to review: ' + r.wrong.join(', ') + '.' : ''} ${r.left} attempt${r.left == 1 ? '' : 's'} left.`;
  toast(msg, false); await render(true);
};
A.work = t => { const m = findMod(t.dataset.id), a = m.assignments.find(x => x.no == (t.dataset.no || 1)) || m.assignments[0]; modal(`${m.title}: assignment ${a.no}`, `<form data-form="work"><input type="hidden" name="module_id" value="${m.id}"><input type="hidden" name="assignment_no" value="${a.no}"><p><b>${esc(a.title)}</b> (${a.marks} marks)</p>${md(a.brief)}${a.files ? `<label for="wfup">Your files (PDF, JPG or PNG, up to 10 MB each, 12 files at most)</label><input id="wfup" type="file" data-workfile="${m.id}" data-no="${a.no}" accept=".pdf,.jpg,.jpeg,.png"><ul id="wflist" class="small">${a.files.map(wfRow).join('')}</ul>` : ''}${fld('body', a.files ? 'A short note to your tutor, or the text of your work' : 'Your answer', {area: 1, rows: a.files ? 6 : 9, req: 1})}<p><button class="btn">Send my answer</button></p></form>`); };
const wfRow = f => `<li><a href="/api/lc/workfile/${f.id}" target="_blank" rel="noopener">${esc(f.orig)}</a> <button type="button" class="linkbtn" data-act="wfdel" data-id="${f.id}">Remove</button></li>`;
const wfAsg = id => { for (const c of ST.courses || []) for (const m of c.modules || []) for (const a of m.assignments || []) if (a.files && a.files.some(f => f.id == id)) return a; };
A.wfdel = async t => { await api('lc/workfile/' + t.dataset.id, 'DELETE'); const a = wfAsg(t.dataset.id); if (a) a.files = a.files.filter(f => f.id != t.dataset.id); t.closest('li').remove(); };
document.addEventListener('change', async e => {
  const i = e.target.closest('input[data-workfile]'); if (!i || !i.files[0]) return; i.disabled = true;
  try { const r = await api(`lc/workfile/${i.dataset.workfile}?no=${i.dataset.no}`, 'PUT', i.files[0]); const a = findMod(i.dataset.workfile).assignments.find(x => x.no == i.dataset.no); a.files.push(r); $('#wflist').insertAdjacentHTML('beforeend', wfRow(r)); toast('File uploaded.'); }
  catch (x) { toast(x.message, true); }
  i.disabled = false; i.value = '';
});
F.work = async d => { await api('learn/submit', 'POST', {module_id: +d.module_id, assignment_no: +d.assignment_no || 1, body: d.body}); closeModal(); toast('Submitted. Your lecturer will grade it online.'); render(true); };
// handouts open inside the page and cannot be downloaded; the student's name is printed faintly across the page
A.read = async t => {
  const who = esc((user && user.name) || ''), id = +t.dataset.id;
  const w = document.createElement('div'); w.className = 'viewer';
  w.innerHTML = `<div class="bar"><b>Handout</b><span class="small muted">View only. It cannot be downloaded or shared.</span><button class="btn alt sm" data-act="closeviewer">Close</button></div><div class="stage"><div class="pages" aria-live="polite"><p class="muted" style="padding:20px">Opening the handout...</p></div><div class="mark" aria-hidden="true">${Array(24).fill(`<span>${who}</span>`).join('')}</div></div>`;
  document.body.appendChild(w); document.body.style.overflow = 'hidden';
  // best-effort protection: no right-click menu, no dragging or copying of the page pictures (a screenshot can never be prevented)
  for (const ev of ['contextmenu', 'dragstart', 'copy', 'cut']) w.addEventListener(ev, e => e.preventDefault());
  api('activity/event', 'POST', {kind: 'handout_open', module_id: id}).catch(() => {});
  try {
    const info = await api(`files/handout/${id}/info`), box = w.querySelector('.pages');
    if (info.mode === 'images') box.innerHTML = Array.from({length: info.pages}, (_, i) => `<img src="/api/files/handout/${id}/page/${i + 1}" alt="Page ${i + 1} of ${info.pages}" draggable="false" loading="${i < 2 ? 'eager' : 'lazy'}">`).join('');
    else box.innerHTML = `<iframe src="/api/files/handout/${id}#toolbar=0&navpanes=0&view=FitH" title="Handout"></iframe>`;
  } catch (e) { w.querySelector('.pages').innerHTML = `<p class="err" style="padding:20px">${esc(e.message)}</p>`; }
};
A.closeviewer = () => { const w = document.querySelector('.viewer'); if (w) w.remove(); document.body.style.overflow = ''; };
A.done = async t => {
  const r = await api('learn/progress', 'POST', {module_id: +t.dataset.id});
  if (r.graduated) { await refreshMe(); toast('Congratulations! You have graduated.'); go('certificate/' + r.enrollment_id); } else render(true);
};
P.certificate = async id => {
  if (!need()) return; const c = await api('learn/certificate/' + id), att = c.kind === 'attendance';
  const logo = c.has_logo ? `/api/brand/logo?v=${esc(cfg.brand_ver || 0)}` : '/logo.png';
  view(certDesign(c, att ? 'Certificate of Attendance' : 'Certificate of Completion', logo, att));
};
// The school's certificates, one design for every programme: the logo's blue, a double frame, the student's name,
// the programme, then the date, the signature and the QR code to verify it. The free programme gives a certificate of
// attendance; the others a certificate of completion with the level and, where earned, the class (with Distinction).
// Signed by the signer in Settings with the signature built in (Kevin Ashwe), or one uploaded in Admin.
const LEVEL = l => { const t = String(l || '').trim(); return !t || /^free$/i.test(t) ? '' : t.replace(/\b\w/g, x => x.toUpperCase()) + ' programme'; };
function certDesign(c, title, logo, att) {
  const v = esc(cfg.brand_ver || 0), long = d => { const t = new Date(String(d).slice(0, 10) + 'T00:00:00Z'); return isNaN(t) ? esc(d) : t.toLocaleDateString('en-GB', {day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'}); };
  const sig = c.has_sig || c.signer_name ? `<div class="ca-sig">${c.has_sig ? `<img src="/api/brand/signature?v=${v}" alt="Signature">` : '<span class="ca-gap"></span>'}<b>${esc(c.signer_name || '')}</b><span>${esc(c.signer_title || '')}</span></div>` : '<div class="ca-sig"><span class="ca-gap"></span><b>&nbsp;</b><span>For the Academy</span></div>';
  const lead = att ? 'has attended the free programme' : 'has successfully completed the', lvl = att ? '' : LEVEL(c.level);
  return `<div class="cert-att${att ? '' : ' done'}"><div class="ca-in">
<img class="ca-logo" src="${logo}" alt="">
<p class="ca-school">${esc((c.site_name || 'Church Workers Academy').toUpperCase())}</p>
<p class="ca-sub">The School of the Local Church</p>
<h1>${esc(title)}</h1>
<p class="ca-lead">This is to certify that</p>
<p class="ca-name">${esc(c.name)}</p>
${c.student_no ? `<p class="ca-no">Student number ${esc(c.student_no)}</p>` : ''}
<p class="ca-lead">${esc(lead)}${lvl ? ` ${esc(lvl)}` : ''}</p>
<p class="ca-prog">${esc(c.programme)}</p>
${!att && c.classification ? `<p class="ca-class">with ${esc(c.classification)}</p>` : ''}
<div class="ca-foot"><div class="ca-date"><b>${long(c.date)}</b><span>Date issued</span></div>${sig}<div class="ca-qr"><img src="/api/qr/${encodeURIComponent(c.serial)}" alt="QR code: scan to verify this certificate" width="92" height="92"><span>Serial ${esc(c.serial)}</span></div></div>
${c.footer ? `<p class="ca-note">${esc(c.footer)}</p>` : ''}
</div><p class="ca-band">Verify this certificate at ${esc(location.host)}/verify/${esc(c.serial)}</p></div><p class="noprint" style="text-align:center;margin-top:16px"><button class="btn" data-act="print">Print or save as PDF</button></p>`;
}
// the one official grading policy, worded from the numbers the server holds
const gradingNote = () => { const g = cfg.grading || {assignments: 40, exam: 60, pass: 85, distinction: 95, credit: 92, attendance_bands: {distinction: 80, credit: 70, pass: 60}}, f = g.attendance_bands; return `Official grading policy: every course is marked out of 100, with ${g.assignments} marks for written assignments and ${g.exam} marks for the examination. The pass mark is ${g.pass}% unless the programme says otherwise. Grades: Distinction ${g.distinction}% and above (5 grade points), Credit ${g.credit}% and above (4), Pass from the pass mark (3). The GPA is the average of grade points weighted by credit units, and the cumulative GPA counts the qualifications you have completed. The free course has no grades: each exam needs 85% to pass, and the programme earns a certificate of attendance. <a href="#page/assessment-grading-policy">Read the full policy</a>.`; };
P.transcript = async () => {
  if (!need()) return; const t = await api('learn/transcript');
  view(`<h1>Transcript</h1><p class="muted">${esc(t.name)}${t.student_no ? ' | Student number ' + esc(t.student_no) : ''}${t.cgpa != null ? ' | Cumulative GPA ' + t.cgpa + ' / 5.00' : ''}</p>${t.items.map(e => `<div class="card"><div class="row sp"><h3>${esc(e.title)}</h3>${tag(e.status)}</div>${e.certificate && e.certificate.serial ? `<p class="small">Certificate ${esc(e.certificate.serial)} (${esc(e.certificate.status)})</p>` : ''}${e.gpa != null ? `<p class="small"><b>GPA ${e.gpa}</b> from ${e.credits} credits${e.classification ? ' | ' + esc(e.classification) : ''}</p>` : ''}${table(['Term', 'Module', 'Credits', 'Score', 'Grade', 'Completed'], e.modules.map(m => [esc(m.term || ''), m.pos + '. ' + esc(m.title), m.credits || '-', m.score != null ? m.score + '%' : '-', m.grade || '-', m.done_at ? fdate(m.done_at) : '-']))}</div>`).join('') || '<p class="muted">No records yet.</p>'}<p class="muted small">${gradingNote()}</p><p class="noprint"><button class="btn alt" data-act="print">Print</button></p>`);
};

// ---------- questions and answers ----------
const qaHtml = (list, mid, canDel) => `${list.map(q => `<div class="card"><p class="small muted">${esc(q.name)}${q.role !== 'student' ? ' <span class="tag">Staff</span>' : ''} | ${fdate(q.created)}</p>${md(q.body)}${canDel(q) ? `<button class="btn alt sm" data-act="qadel" data-id="${q.id}">Delete</button>` : ''}${q.replies.map(r => `<div style="margin:8px 0 0 14px;padding-left:10px;border-left:3px solid var(--sky)"><p class="small muted">${esc(r.name)}${r.role !== 'student' ? ' <span class="tag">Staff</span>' : ''} | ${fdate(r.created)}</p>${md(r.body)}${canDel(r) ? `<button class="btn alt sm" data-act="qadel" data-id="${r.id}">Delete</button>` : ''}</div>`).join('')}<form data-form="qareply" class="row" style="margin-top:8px"><input type="hidden" name="parent_id" value="${q.id}"><input name="body" required placeholder="Write a reply" style="flex:1;min-width:160px" aria-label="Reply"><button class="btn alt sm">Reply</button></form></div>`).join('') || '<p class="muted small">No questions yet. Be the first to ask.</p>'}<form data-form="qa"><input type="hidden" name="module_id" value="${mid}">${fld('body', 'Ask your lecturer a question', {area: 1, rows: 3, req: 1})}<p><button class="btn sm">Post question</button></p></form>`;
A.qa = async t => {
  const box = t.closest('.in').querySelector('.qabox'); if (box.innerHTML) { box.innerHTML = ''; return; }
  const l = await api('qa/module/' + t.dataset.id); box.innerHTML = qaHtml(l, t.dataset.id, x => x.user_id === user.id || isStaff()); box.dataset.mid = t.dataset.id;
};
F.qa = async (d, f) => { await api('qa', 'POST', {module_id: +d.module_id, body: d.body}); toast('Posted. Your lecturer has been told.'); const box = f.closest('.qabox'); box.innerHTML = qaHtml(await api('qa/module/' + d.module_id), d.module_id, x => x.user_id === user.id || isStaff()); };
F.qareply = async (d, f) => { await api('qa', 'POST', {parent_id: +d.parent_id, body: d.body}); toast('Reply posted.'); const box = f.closest('.qabox'); if (box) { const mid = box.dataset.mid; box.innerHTML = qaHtml(await api('qa/module/' + mid), mid, x => x.user_id === user.id || isStaff()); } else render(); };
A.qadel = async t => { if (!confirm('Delete this?')) return; await api('qa/' + t.dataset.id, 'DELETE'); const box = t.closest('.qabox'); if (box) { const mid = box.dataset.mid; box.innerHTML = qaHtml(await api('qa/module/' + mid), mid, x => x.user_id === user.id || isStaff()); } else render(); };

// ---------- the Q&A page ----------
const qCard = q => `<div class="card"><p class="small muted"><span class="tag">${esc(q.program)}</span><span class="tag">${esc(q.module)}</span> ${q.name ? esc(q.name) + ' | ' : ''}${fdate(q.created)} ${q.replies.some(r => r.role !== 'student') ? '<span class="tag green">Answered</span>' : '<span class="tag amber">Waiting for an answer</span>'}</p>${md(q.body)}${q.replies.map(r => `<div style="margin:8px 0 0 14px;padding-left:10px;border-left:3px solid var(--sky)"><p class="small muted">${esc(r.name)}${r.role !== 'student' ? ' <span class="tag">Lecturer</span>' : ''} | ${fdate(r.created)}</p>${md(r.body)}</div>`).join('')}<form data-form="qareply" class="row" style="margin-top:8px"><input type="hidden" name="parent_id" value="${q.id}"><input name="body" required placeholder="Add a reply" style="flex:1;min-width:160px" aria-label="Reply"><button class="btn alt sm">Reply</button></form></div>`;
P.qna = async () => {
  if (!need()) return; const tab = ST.qt || 'ask', cs = (await api('learn/courses')).filter(c => c.modules && c.modules.length);
  const tabsHtml = `<div class="chips" style="margin-bottom:12px">${[['ask', 'Ask a question'], ['mine', 'My questions'], ['all', 'Everyone\u2019s questions']].map(t => `<button class="${t[0] === tab ? 'on' : ''}" data-act="qtab" data-v="${t[0]}">${t[1]}</button>`).join('')}</div>`;
  let body = '';
  if (tab === 'ask') body = cs.length ? `<form class="card" data-form="qask"><label for="qm">Which module is it about?</label><select id="qm" name="module_id">${cs.map(c => `<optgroup label="${esc(c.title)}">${c.modules.map(m => `<option value="${m.id}">${m.pos}. ${esc(m.title)}</option>`).join('')}</optgroup>`).join('')}</select>${fld('body', 'Your question', {area: 1, rows: 4, req: 1, hint: 'Your lecturer is emailed. You are emailed when it is answered. Classmates can read the answer too.'})}<p><button class="btn">Send question</button></p></form><p class="muted small">Looking for general questions about fees or how the school works? See the <a href="#page/faq">FAQ</a>.</p>` : '<div class="card"><p>You can ask questions once you are enrolled in a programme.</p><a class="btn" href="#programmes">See programmes</a></div>';
  else if (tab === 'mine') { const l = await api('qa/mine'); body = l.map(qCard).join('') || '<p class="muted">You have not asked anything yet.</p>'; }
  else { const l = await api('qa/feed?q=' + encodeURIComponent(ST.qs || '')); body = `<form class="row" data-form="qsearch" style="margin-bottom:12px"><input name="q" value="${esc(ST.qs || '')}" placeholder="Search questions" style="flex:1;min-width:160px" aria-label="Search"><button class="btn">Search</button></form>${l.map(qCard).join('') || '<p class="muted">Nothing found.</p>'}`; }
  view(`<h1>Questions and answers</h1>${tabsHtml}${body}`);
};
A.qtab = t => { ST.qt = t.dataset.v; render(); };
F.qask = async d => { await api('qa', 'POST', {module_id: +d.module_id, body: d.body}); toast('Sent. We will email you when it is answered.'); ST.qt = 'mine'; render(); };
F.qsearch = d => { ST.qs = d.q; render(); };

// ---------- sponsorship, codes and scholarships ----------
P.sponsor = async () => {
  if (!need()) return; const ps = await api('programs');
  view(`<h1>Sponsor a worker</h1><p class="lede">Give a willing worker the training their service needs. <a href="#page/for-pastors">Why train your workers with us</a></p><p class="muted">Pastors and Churches can pay for several workers at once. You get a code for each place. Give a code to a worker, or enter their email and we send it for you. The worker applies and enters the code on the payment page to start. Your payment is secure and your codes appear in your account.</p><form class="card" data-form="sponsor">${sel('program_id', 'Programme', ps.filter(p => p.fee > 0).map(p => [p.id, `${p.title} (${money(p.fee)} each)`]))}${fld('seats', 'How many places?', {type: 'number', val: 1, req: 1, attrs: 'min="1" max="200"'})}${fld('emails', 'Worker emails (optional, one per line)', {area: 1, rows: 3, hint: 'If you add emails, each code is locked to that email and sent to that worker.'})}${fld('label', 'Name of church or fund (optional)', {val: user.church})}<p><button class="btn">Continue to payment</button></p></form><p><a href="#vouchers">See my codes</a></p>`);
};
F.sponsor = async d => {
  const r = await api('sponsor/start', 'POST', {program_id: +d.program_id, seats: +d.seats, emails: d.emails, label: d.label});
  if (r.url) { location.href = r.url; return; }
  view(`<h1>Test mode</h1><div class="note">No real payment is taken in test mode. Total: ${money(r.amount)}.</div><button class="btn" data-act="devsponsor" data-ref="${esc(r.ref)}">Confirm test payment</button>`);
};
A.devsponsor = async t => { await api('pay/dev-confirm', 'POST', {ref: t.dataset.ref}); go('vouchers'); };
P.vouchers = async () => {
  if (!need()) return; const l = await api('sponsor/mine');
  view(`<h1>My sponsorship codes</h1><p><a class="btn sm" href="#sponsor">Sponsor more workers</a></p>${l.map(v => `<div class="card"><div class="row sp"><b style="font-size:18px;letter-spacing:1px">${esc(v.code)}</b>${tag(v.status === 'used' ? 'approved' : v.status === 'void' ? 'rejected' : 'submitted', v.status === 'unused' ? 'Not used yet' : v.status === 'used' ? 'Used' : 'Void')}</div><p class="small muted">${esc(v.title)} | ${v.percent}% of tuition${v.email ? ' | for ' + esc(v.email) : ''}${v.used_by_name ? ' | used by ' + esc(v.used_by_name) : ''}</p>${v.status === 'unused' ? `<a class="btn alt sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Your tuition at Church Workers Academy is paid for. Apply at ' + location.origin + ' and enter this code on the payment page: ' + v.code)}">Send on WhatsApp</a>` : ''}</div>`).join('') || '<p class="muted">No codes yet.</p>'}`);
};
F.redeem = async d => {
  const r = await api('pay/redeem', 'POST', {enrollment_id: +d.enrollment_id, code: d.code, share: !!d.share}); await refreshMe();
  if (r.active) { toast('Code accepted. Your place is confirmed.'); go('course/' + d.enrollment_id); } else { toast(`Code accepted. ${money(r.remaining)} left to pay.`); render(); }
};
P.scholarship = async () => {
  const pageData = await api('pages/scholarship'), ps = await api('programs'); let mine = [];
  if (user) mine = await api('scholarship/mine');
  view(`<h1>${esc(pageData.title)}</h1>${md(pageData.body)}${user ? `<form class="card" data-form="scholar"><h3>Ask for a scholarship</h3>${sel('program_id', 'Programme', ps.filter(p => p.fee > 0).map(p => [p.id, p.title]))}${fld('reason', 'Tell us about your need and your service', {area: 1, rows: 5, req: 1})}<p><button class="btn">Send request</button></p></form>${mine.length ? `<h2>Your requests</h2>${mine.map(m => `<div class="card row sp"><span>${esc(m.title)}</span>${tag(m.status === 'declined' ? 'rejected' : m.status === 'approved' ? 'approved' : 'submitted', m.status)}</div>`).join('')}` : ''}` : '<p><a class="btn" href="#register">Create an account to apply</a></p>'}`);
};
F.scholar = async d => { await api('scholarship', 'POST', {program_id: +d.program_id, reason: d.reason}); toast('Request sent. We will reply by email.'); render(); };

// ---------- board, notifications, forum ----------
const pushOK = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
A.push = async () => {
  if (!pushOK()) throw new Error('This browser cannot show notifications. On iPhone, tap Share then Add to Home Screen first.');
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications were blocked. Allow them in your browser settings.');
  const reg = await navigator.serviceWorker.ready; let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64(cfg.vapid)});
  await api('push/subscribe', 'POST', sub.toJSON()); toast('Notifications are on for this device.'); render();
};
P.board = async () => {
  if (!need()) return; const b = await api('board'); const on = pushOK() && Notification.permission === 'granted';
  view(`<h1>Notice board</h1>${cfg.whatsapp_group ? `<div class="note">Join our WhatsApp group for quick updates. <a class="btn sm" href="${esc(cfg.whatsapp_group)}" target="_blank" rel="noopener">Join WhatsApp group</a></div>` : ''}${pushOK() && !on ? '<div class="note">Get a pop-up on this device when there is a new announcement. <button class="btn sm" data-act="push">Turn on notifications</button></div>' : ''}${b.items.map(a => `<div class="card ann ${a.pinned ? 'pin' : ''}"><div class="row sp"><h3>${esc(a.title)}</h3><span class="small muted">${fdate(a.created)}</span></div>${a.id > b.seen && !isStaff() ? '<span class="tag">New</span>' : ''}${a.program ? `<span class="tag">${esc(a.program)}</span>` : ''}${md(a.body)}<p class="small muted">${esc(a.author || '')}</p>${isStaff() ? `<button class="btn alt sm" data-act="delann" data-id="${a.id}">Delete</button>` : ''}</div>`).join('') || '<p class="muted">No announcements yet.</p>'}`);
  if (!isStaff() && user.unread) { await api('board/seen', 'POST'); refreshMe(); }
};
A.delann = async t => { if (!confirm('Delete this announcement?')) return; await api('staff/announcements/' + t.dataset.id, 'DELETE'); render(); };
P.forum = async () => {
  if (!need()) return; const l = await api('forum');
  view(`<h1>Alumni forum</h1><p class="muted">A place for graduates to share, ask and encourage one another.</p><form class="card" data-form="thread"><h3>Start a topic</h3>${fld('title', 'Title', {req: 1})}${fld('body', 'Message', {area: 1, req: 1})}<p><button class="btn">Post</button></p></form>${l.map(t => `<a class="card" style="display:block;text-decoration:none;color:inherit" href="#thread/${t.id}">${t.pinned ? '<span class="tag">Pinned</span>' : ''}<h3>${esc(t.title)}</h3><p class="small muted">${esc(t.name)} | ${t.replies} repl${t.replies == 1 ? 'y' : 'ies'} | ${fdate(t.last_activity)}</p></a>`).join('')}`);
};
F.thread = async d => { const r = await api('forum', 'POST', d); go('thread/' + r.id); };
P.thread = async id => {
  if (!need()) return; const t = await api('forum/' + id), mine = x => x === user.id || isStaff();
  view(`<p><a href="#forum">&larr; Forum</a></p><div class="card"><h2>${esc(t.root.title)}</h2><p class="small muted">${esc(t.root.name)} | ${fdate(t.root.created)}</p>${md(t.root.body)}${mine(t.root.user_id) ? `<button class="btn alt sm" data-act="delpost" data-id="${t.root.id}" data-top="1">Delete</button>` : ''}${isStaff() ? ` <button class="btn alt sm" data-act="pin" data-id="${t.root.id}">Pin / unpin</button>` : ''}</div>${t.replies.map(r => `<div class="card"><p class="small muted">${esc(r.name)} | ${fdate(r.created)}</p>${md(r.body)}${mine(r.user_id) ? `<button class="btn alt sm" data-act="delpost" data-id="${r.id}">Delete</button>` : ''}</div>`).join('')}<form class="card" data-form="reply"><input type="hidden" name="parent_id" value="${t.root.id}">${fld('body', 'Reply', {area: 1, rows: 3, req: 1})}<p><button class="btn">Reply</button></p></form>`);
};
F.reply = async d => { await api('forum', 'POST', {parent_id: +d.parent_id, body: d.body}); render(); };
A.delpost = async t => { if (!confirm('Delete this post?')) return; await api('forum/' + t.dataset.id, 'DELETE'); if (t.dataset.top) go('forum'); else render(); };
A.pin = async t => { await api('forum/' + t.dataset.id + '/pin', 'POST'); render(); };

// ---------- profile ----------
P.profile = async () => {
  if (!need()) return; await refreshMe(); const on = pushOK() && Notification.permission === 'granted';
  view(`<h1>My profile</h1>${user.student_no ? `<p class="muted">Student number: <b>${esc(user.student_no)}</b></p>` : ''}<form class="card" data-form="profile">${fld('name', 'Full name', {req: 1, val: user.name, hint: 'As it should appear on your certificate, in the order your country writes it.'})}${fld('known_as', 'What should we call you? (optional)', {val: user.known_as, attrs: 'maxlength="40"', hint: 'We greet you by the first word of your full name unless you write something here.'})}${fld('phone', 'Phone / WhatsApp', {val: user.phone, type: 'tel'})}${fld('country', 'Country', {val: user.country})}${fld('church', 'Church', {val: user.church})}${fld('bio', 'About you (optional)', {area: 1, rows: 2, val: user.bio})}${chk('email_optin', 'Email me announcements', user.email_optin)}<p><button class="btn">Save</button></p></form>
<div class="card"><h3>Notifications on this device</h3><p class="muted small">${on ? 'On. You will get a pop-up for new announcements.' : 'Get a pop-up on your phone or laptop for new announcements.'}</p>${pushOK() && !on ? '<button class="btn sm" data-act="push">Turn on notifications</button>' : ''}</div>
<form class="card" data-form="password"><h3>Change password</h3>${fld('current', 'Current password', {type: 'password', req: 1})}${fld('next', 'New password', {type: 'password', req: 1, attrs: 'minlength="8"'})}<p><button class="btn">Change password</button></p></form>
<div class="card"><h3>2-step login</h3><p class="muted small">${user.totp_on ? 'On. You need a code from your authenticator app to log in.' : 'Adds a second check when you log in. Recommended for staff.'}</p><div id="tf">${user.totp_on ? '<button class="btn alt sm" data-act="tf-off">Turn off</button>' : '<button class="btn sm" data-act="tf-on">Set up</button>'}</div></div>
<div class="card"><h3>Your data</h3><p><a class="btn alt sm" href="/api/me/export" download>Download my data</a> <button class="btn alt sm" data-act="logoutall">Log out everywhere</button> <button class="btn alt sm" data-act="delreq">Request account deletion</button></p></div>`);
};
F.profile = async d => { user = await api('me', 'PUT', d); chrome(); toast('Saved.'); };
F.password = async (d, f) => { await api('change-password', 'POST', d); f.reset(); toast('Password changed.'); };
A.logoutall = async () => { await api('logout-all', 'POST'); user = null; go('login'); };
A.delreq = () => modal('Request account deletion', `<form data-form="delreq"><p class="muted small">We will review your request and delete your account. Certificate records may be kept so certificates can still be verified.</p>${fld('password', 'Confirm your password', {type: 'password', req: 1})}<p><button class="btn red">Send request</button></p></form>`);
F.delreq = async d => { await api('me/delete-request', 'POST', d); closeModal(); toast('Request sent. We will be in touch.'); };
A['tf-on'] = async () => { const s = await api('2fa/setup', 'POST'); $('#tf').innerHTML = `<p class="small">In Google Authenticator, Microsoft Authenticator or Authy choose "Enter a setup key" and type this key:</p><p><b style="word-break:break-all">${esc(s.secret)}</b></p><form data-form="tf">${fld('code', 'Then enter the 6-digit code', {req: 1, attrs: 'inputmode="numeric"'})}<p><button class="btn sm">Turn on</button></p></form>`; };
F.tf = async d => { await api('2fa/enable', 'POST', d); toast('2-step login is on.'); render(); };
A['tf-off'] = () => modal('Turn off 2-step login', `<form data-form="tfoff">${fld('password', 'Password', {type: 'password', req: 1})}${fld('code', 'Current 6-digit code', {req: 1})}<p><button class="btn red">Turn off</button></p></form>`);
F.tfoff = async d => { await api('2fa/disable', 'POST', d); closeModal(); toast('2-step login is off.'); render(); };

// ---------- start ----------
(async () => {
  for (const a of document.querySelectorAll('a[data-h]')) a.setAttribute('href', a.dataset.h); // search engines get real addresses; inside the app the same links stay in the app
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (window.matchMedia('(max-width:759px)').matches) for (const d of document.querySelectorAll('footer details')) d.removeAttribute('open'); // folded on phones, open on wider screens
  try { cfg = await api('config'); } catch {}
  try { user = await api('me'); } catch {}
  setInterval(async () => { if (user && !isStaff() && !document.hidden) { try { const r = await api('board/unread'); if (r.unread !== user.unread) { user.unread = r.unread; chrome(); } } catch {} } }, 60000);
  render();
})();
})();
