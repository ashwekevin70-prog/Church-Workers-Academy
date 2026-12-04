// Additions learned from other online schools: course finder, free preview, cost and time guide,
// intake countdown, help search, request-info form, faculty, testimonies, pace tracker,
// next steps, shareable badges and sponsor progress.
(() => {
'use strict';
const {P, A, F, esc, money, fdate, md, api, view, toast, go, fld, sel, chk} = window.CWA;
const $ = s => document.querySelector(s), U = () => window.CWA.user(), C = () => window.CWA.cfg() || {};
const H = {items: []};
const wrap = (name, fn) => { const old = P[name]; P[name] = async (...a) => { await old(...a); try { await fn(...a); } catch {} }; };
const quote = t => `<div class="card"><p>\u201C${esc(t.quote)}\u201D</p><p class="small muted">${esc(t.name)}${t.role_text ? ', ' + esc(t.role_text) : ''}${t.church ? ', ' + esc(t.church) : ''}</p></div>`;
const LEVELS = ['certificate', 'diploma', 'advanced diploma', 'executive diploma'];

// ---------- next intake countdown ----------
const intake = () => {
  const c = C(), r = c.runs_on && c.runs && c.runs[0]; if (!r) { const n = c.next_intake; if (!n || !n.date) return ''; const d = new Date(n.date + 'T00:00:00'); if (isNaN(d)) return ''; const days = Math.ceil((d - new Date().setHours(0, 0, 0, 0)) / 864e5); if (days < 0) return ''; return `<div class="note"><b>${esc(n.label || 'Next intake')}</b> starts ${fdate(n.date)}${days === 0 ? ' (today)' : ` (${days} day${days === 1 ? '' : 's'} to go)`}. <a href="#programmes">Choose a programme</a></div>`; }
  const days = Math.ceil((new Date(r.start + 'T00:00:00') - new Date().setHours(0, 0, 0, 0)) / 864e5);
  return `<div class="note"><b>${r.open ? 'The current intake is open' : 'Next intake'}:</b> ${esc(r.label)}${r.open ? ` (you can still join until ${fdate(r.join_until)})` : days > 0 ? ` (${days} day${days === 1 ? '' : 's'} to go)` : ''}. <a href="#apply">Apply for this intake</a></div>`;
};

// ---------- home and programme list ----------
wrap('home', async () => {
  const app = $('#app'); app.insertAdjacentHTML('afterbegin', intake());
  const t = await api('testimonies').catch(() => []);
  app.insertAdjacentHTML('beforeend', `<h2>Not sure where to start?</h2><div class="card"><p>Answer three quick questions and we will point you to the right programme.</p><p><a class="btn" href="#finder">Find my course</a> <a class="btn alt" href="#info">Ask us a question</a></p></div>${t.length ? `<h2>What students say</h2><div class="grid">${t.slice(0, 3).map(quote).join('')}</div><p><a href="#testimonies">Read more testimonies</a></p>` : ''}`);
});
wrap('programmes', async () => {
  const app = $('#app'), h = app.querySelector('h1'); if (!h) return;
  h.insertAdjacentHTML('afterend', `${intake()}<p class="muted">Not sure which one fits you? <a href="#finder">Find my course</a> or <a href="#info">ask us</a>.</p>`);
});

// ---------- programme page: cost and time guide, free preview ----------
wrap('page', async slug => {
  if (slug !== 'calendar') return; const c = C(); if (!c.runs_on || !c.runs) return;
  $('#app').insertAdjacentHTML('beforeend', `<div class="card"><h3>Intakes you can join</h3><ul>${c.runs.map(r => `<li><b>${esc(r.label)}</b>${r.open ? ' (open now, join by ' + window.CWA.fdate(r.join_until) + ')' : ''}</li>`).join('')}</ul><p><a class="btn" href="#apply">Apply and choose an intake</a></p></div>`);
});
wrap('programme', async id => {
  const [p, pv] = await Promise.all([api('programs/' + id), api('preview/' + id).catch(() => ({modules: []}))]);
  const c = C(), rep = Math.ceil(p.fee * (c.repeat_percent || 75) / 100), n = (p.modules || []).length;
  const rows = p.fee > 0 ? [['Tuition (paid in full to start)', money(p.fee)], ['How you pay', 'By card or bank, in US dollars. Your bank converts from your own currency.'], ['Language of study', 'English'], ...(c.runs_on && c.runs && c.runs.length ? [['Next intakes you can join', c.runs.slice(0, 3).map(r => r.label).join('; ')]] : []), ['If you ever need to repeat', money(rep)]] : [['Tuition', 'No tuition'], ['Language of study', 'English']];
  const html = `<h2>What it costs and how long it takes</h2><div class="card"><div class="scroll"><table>${rows.map(r => `<tr><td>${esc(r[0])}</td><td><b>${esc(r[1])}</b></td></tr>`).join('')}</table></div>${n ? `<p class="small muted">${n} course${n === 1 ? '' : 's'}. ${p.fee && c.runs_on ? 'The programme lasts 30 days, and your classes, assignments and exam are open only during your intake. A student who does not finish can join a later intake.' : 'Study faster or slower as your life allows.'}</p>` : ''}${p.fee > 0 ? '<p class="small">Have a discount code? Enter it on the payment page after you apply. Need help with the fee? <a href="#scholarship">Ask for a scholarship</a>, or ask your church to <a href="#sponsor">sponsor you</a>.</p>' : ''}</div>`
    + (pv.modules.length ? `<h2>Free preview</h2><p class="muted small">Read a sample from this programme. No sign-up needed.</p>${pv.modules.map((m, i) => `<details class="card" ${i === 0 ? 'open' : ''}><summary><b>${esc(m.title)}</b></summary>${md(m.notes)}</details>`).join('')}` : '')
    + `<p>${p.fee ? `<a class="btn" href="#apply/${p.id}">Apply for this programme</a>` : '<a class="btn" href="#free">Start the free course</a>'} <a class="btn alt" href="#info/${p.id}">Ask a question about it</a> <a class="btn alt" href="#finder">Not sure? Find my course</a></p>`;
  $('#app').insertAdjacentHTML('beforeend', html);
});

// ---------- course finder ----------
P.finder = () => view(`<h1>Find my course</h1><p class="muted">Three quick questions. No sign-up needed.</p><form class="card" data-form="finder">${sel('who', 'Which describes your service best?', [['worker', 'I serve on a team (usher, choir, media, children, and so on)'], ['leader', 'I lead a team, cell, department or branch'], ['pastor', 'I am a pastor, or preparing for pastoral ministry']])}${sel('exp', 'How long have you served in church?', [['new', 'Less than 2 years'], ['some', '2 to 5 years'], ['long', 'More than 5 years']])}${sel('goal', 'What do you most want?', [['skill', 'Practical skills for my work'], ['lead', 'To lead people and build teams'], ['gov', 'To govern and shepherd a church'], ['grow', 'To win souls and grow my church']])}<p><button class="btn">Show my recommendation</button></p></form>`);
F.finder = async d => {
  const ps = (await api('programs')).filter(p => p.active !== 0);
  const growth = ps.find(p => /church growth/i.test(p.title) && p.fee > 0);
  if (d.goal === 'grow' && growth) { const g = growth; view(`<h1>Your recommendation</h1><div class="card"><h2>${esc(g.title)}</h2><p>${esc(g.duration || '')}. Soul winning and the practical work of growing a healthy church.</p><p class="muted small">Open to holders of an Advanced Diploma from any level, and to serving pastors and senior leaders through Recognition of Prior Learning. New to ministry training? Start with the Certificate for your level of service.</p><p><a class="btn" href="#programme/${g.id}">See the programme</a> <a class="btn alt" href="#apply/${g.id}">Apply</a></p></div>`); return; }
  const track = d.goal === 'gov' || d.who === 'pastor' ? 'pastor' : d.goal === 'lead' || d.who === 'leader' ? 'leader' : 'worker';
  const re = {worker: /ministry (operations|practice)|specialized ministry|worker|usher|foundation/i, leader: /leadership|organizational|strategic/i, pastor: /pastoral|governance|executive/i}[track];
  let list = ps.filter(p => !/church growth/i.test(p.title) && (p.fee > 0 && re.test(p.title) || (track === 'pastor' && p.level === 'executive diploma'))); if (!list.length) list = ps.filter(p => p.fee > 0);
  list.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
  const want = track === 'pastor' ? 3 : {new: 0, some: 1, long: 2}[d.exp];
  const best = list.reduce((a, b) => Math.abs(LEVELS.indexOf(b.level) - want) < Math.abs(LEVELS.indexOf(a.level) - want) ? b : a, list[0]);
  const byT = Object.fromEntries(ps.map(p => [p.title, p])), chain = [best];
  while (chain[0].prereq && byT[chain[0].prereq] && chain.length < 8) chain.unshift(byT[chain[0].prereq]);
  const after = list.filter(p => LEVELS.indexOf(p.level) > LEVELS.indexOf(best.level) && !chain.includes(p));
  const card = (p, label, main) => `<div class="card"><span class="tag">${esc(p.level)}</span>${label ? `<span class="tag ${main ? 'green' : 'amber'}">${esc(label)}</span>` : ''}<h3>${esc(p.title)}</h3><p class="muted small">${esc(p.duration || '')}</p><p><b>${p.fee > 0 ? money(p.fee) : 'No tuition'}</b></p><p>${p.fee ? `<a class="btn sm" href="#apply/${p.id}">Apply</a>` : '<a class="btn sm" href="#free">Start free</a>'} <a class="btn alt sm" href="#programme/${p.id}">Details and free preview</a></p></div>`;
  view(`<h1>Your recommendation</h1><div class="card"><p>The best fit for you is <b>${esc(best.title)}</b>.${chain.length > 1 ? ` Each programme asks for the one before it, so you take them in this order:` : ''}</p></div>${chain.map((p, i) => card(p, i === chain.length - 1 ? 'Best fit' : i === 0 ? 'Start here' : 'Step ' + (i + 1), i === chain.length - 1)).join('')}${chain.length > 1 ? '<div class="note">Already trained or experienced? You can apply by <b>Recognition of Prior Learning</b> instead. Choose that entry route on the application form and the team will place you.</div>' : ''}${after.length ? `<h2>Then, if you want to go further</h2><div class="grid">${after.map(p => card(p)).join('')}</div>` : ''}<p class="row"><button class="btn alt sm" data-act="finderagain">Start again</button> <a class="btn alt sm" href="#info">Ask us a question</a></p>`);
};
A.finderagain = () => { P.finder(); window.scrollTo(0, 0); };

// ---------- help (searchable FAQ) ----------
const faqHtml = (items, q) => items.length ? items.map(i => `<details class="card" ${q ? 'open' : ''}><summary><b>${esc(i.q)}</b></summary>${md(i.a)}</details>`).join('') : '<p class="muted">No match. Ask us below and we will answer.</p>';
P.help = async () => {
  const pg = await api('pages/faq').catch(() => ({body: ''}));
  H.items = String(pg.body).split(/\n(?=## )/).map(b => { const m = /^## (.+)\n?([\s\S]*)$/.exec(b.trim()); return m ? {q: m[1], a: m[2]} : null; }).filter(Boolean);
  const wa = C().whatsapp ? `<a class="btn alt" target="_blank" rel="noopener" href="https://wa.me/${esc(C().whatsapp)}">Chat on WhatsApp</a> ` : '';
  view(`<h1>Help</h1><input id="faqq" type="search" placeholder="Search, for example: fees, certificate, repeat" aria-label="Search help"><div id="faqs" style="margin-top:12px">${faqHtml(H.items)}</div><h2>Still need help?</h2><div class="card"><p class="row">${wa}<a class="btn" href="#info">Ask us a question</a> <a class="btn alt" href="#contact">Send a message</a></p></div>`);
};
document.addEventListener('input', e => {
  if (e.target.id !== 'faqq') return;
  const q = e.target.value.toLowerCase().trim(), box = $('#faqs'); if (box) box.innerHTML = faqHtml(H.items.filter(i => !q || (i.q + ' ' + i.a).toLowerCase().includes(q)), q);
});

// ---------- request information ----------
P.info = async id => {
  const ps = await api('programs');
  view(`<h1>Ask us a question</h1><p class="muted">Tell us a little about you and we will reply by email.</p><form class="card" data-form="info">${fld('name', 'Your name', {req: 1, val: U() ? U().name : ''})}${fld('email', 'Email', {type: 'email', req: 1, val: U() ? U().email : ''})}${fld('phone', 'Phone or WhatsApp (optional)')}${sel('program_id', 'Programme you are looking at', [['', 'Not sure yet'], ...ps.map(p => [p.id, p.title])], id || '')}${fld('church', 'Your church (optional)', {val: U() ? U().church : ''})}${fld('role_text', 'Your role in church (optional)', {ph: 'Usher, choir, department head, pastor'})}${fld('question', 'Your question', {area: 1, rows: 4})}${chk('consent', 'I agree that the Academy may reply to me about this enquiry.', false, true)}<p><button class="btn">Send</button></p></form>`);
};
F.info = async d => { await api('request-info', 'POST', {...d, program_id: d.program_id ? +d.program_id : null}); toast('Thank you. We will reply soon.'); go('home'); };

// ---------- faculty, testimonies, news post ----------
const pageOld = P.page;
P.faculty = async () => {
  const l = await api('faculty'); if (!l.length) return pageOld('faculty');
  view(`<h1>Faculty</h1><p class="muted">Every lecturer teaches from the same syllabus, grading scheme and standards.</p><div class="grid">${l.map(x => `<div class="card"><h3>${esc(x.name)}</h3>${md(x.bio)}${x.programmes.length ? `<p class="small muted">Teaches: ${x.programmes.map(esc).join(', ')}</p>` : ''}</div>`).join('')}</div>`);
};
P.testimonies = async () => {
  const [l, vids] = await Promise.all([api('testimonies'), api('testimony-videos').catch(() => [])]), u = U();
  view(`<h1>What students say</h1>${vids.length ? `<h2>Video testimonies</h2><div class="grid">${vids.map(x => `<div class="card"><video controls playsinline preload="metadata" src="/api/testimony-videos/${x.id}/video" style="width:100%;max-height:340px;background:#000;border-radius:6px"></video><p style="margin:8px 0 0"><b>${esc(x.name)}</b></p><p class="small muted" style="margin:0">${esc([x.role, x.church].filter(Boolean).join(', '))}${x.role || x.church ? '<br>' : ''}${esc(x.title)}</p></div>`).join('')}</div>${l.length ? '<h2>In their words</h2>' : ''}` : ''}${l.length ? `<div class="grid">${l.map(quote).join('')}</div>` : vids.length ? '' : '<p class="muted">Testimonies from our students and graduates will appear here.</p>'}${u && u.role === 'student' ? `<h2>Share your testimony</h2><form class="card" data-form="testimony">${fld('name', 'Name to show', {val: u.name, req: 1})}${fld('role_text', 'Your role (optional)', {ph: 'Usher, teacher, pastor'})}${fld('church', 'Church (optional)', {val: u.church})}${fld('quote', 'Your testimony', {area: 1, rows: 4, req: 1, hint: 'A few sentences about how the training helped you.'})}${chk('consent', 'I allow the Academy to publish my words and name on its website.', false, true)}<p><button class="btn">Send for approval</button></p></form>` : ''}`);
};
F.testimony = async d => { await api('testimonies', 'POST', d); toast('Thank you. We will review it before it is shown.'); go('home'); };
// ---------- the blog ----------
const postCard = x => `<a class="card post-card" href="#post/${esc(x.slug)}">${x.cover ? `<img src="${esc(x.cover)}" alt="" loading="lazy">` : ''}<span class="small muted">${window.CWA.fdate(x.published_at)}${x.author ? ' &middot; ' + esc(x.author) : ''}</span><h3>${esc(x.title)}</h3><p>${esc(x.excerpt)}</p><span class="small">Read more</span></a>`;
let blogPage = 0;
P.blog = async () => {
  const pg = blogPage, r = await api('posts?page=' + pg);
  view(`<h1>Blog</h1><p class="muted">Teaching, news and encouragement for those who serve.</p>${r.posts.length ? `<div class="grid posts">${r.posts.map(postCard).join('')}</div>` : '<p class="muted">No posts yet. Check back soon.</p>'}<p class="row">${pg > 0 ? '<button class="btn alt sm" data-act="blogpg" data-v="-1">Newer posts</button>' : ''}${r.more ? '<button class="btn alt sm" data-act="blogpg" data-v="1">Older posts</button>' : ''}</p>`);
};
A.blogpg = t => { blogPage = Math.max(0, blogPage + Number(t.dataset.v)); window.CWA.render(); scrollTo(0, 0); };
P.post = async id => {
  const x = await api('posts/' + encodeURIComponent(id)), link = location.origin + '/blog/' + x.slug, enc = encodeURIComponent;
  view(`<article class="article"><p><a href="#blog">&larr; All posts</a></p><h1>${esc(x.title)}</h1><p class="small muted">${window.CWA.fdate(x.published_at)}${x.author ? ' &middot; ' + esc(x.author) : ''}</p>${x.cover ? `<img class="cover" src="${esc(x.cover)}" alt="">` : ''}${md(x.body)}
</article>${shareBox(x.title, link)}
${x.more.length ? `<h2>More from the blog</h2><div class="grid posts">${x.more.map(postCard).join('')}</div>` : ''}<p><a class="btn" href="#programmes">See programmes</a> <a class="btn alt" href="#apply">Apply for admission</a></p>`);
  popShare();
};
// the share panel at the end of every article
const shareBox = (t, u) => { const e = encodeURIComponent, l = [
  ['s-wa', 'WhatsApp', `https://wa.me/?text=${e(t + ' ' + u)}`], ['s-fb', 'Facebook', `https://www.facebook.com/sharer/sharer.php?u=${e(u)}`],
  ['s-x', 'X', `https://x.com/intent/post?text=${e(t)}&url=${e(u)}`], ['s-li', 'LinkedIn', `https://www.linkedin.com/sharing/share-offsite/?url=${e(u)}`],
  ['s-tg', 'Telegram', `https://t.me/share/url?url=${e(u)}&text=${e(t)}`], ['s-em', 'Email', `mailto:?subject=${e(t)}&body=${e(t + '\n\n' + u)}`]];
  return `<section class="sharebox" aria-labelledby="share-h"><h2 id="share-h">Found this helpful? Pass it on.</h2><p>Send it to a pastor or church worker who needs to read it today.</p>${navigator.share ? `<button type="button" class="sharebig" data-act="sharenative" data-title="${esc(t)}" data-v="${esc(u)}">Share this article</button>` : ''}<div class="sharebtns">${l.map(([k, n, h]) => `<a class="sh ${k}" href="${esc(h)}"${k === 's-em' ? '' : ' target="_blank" rel="noopener"'}>${n}</a>`).join('')}<button type="button" class="sh s-em" data-act="copylink" data-v="${esc(u)}">Copy link</button></div></section>`;
};
const popShare = () => { const b = document.querySelector('.sharebox'); if (b && 'IntersectionObserver' in window) { const o = new IntersectionObserver(e => { if (e[0].isIntersecting) { b.classList.add('in'); o.disconnect(); } }, {threshold: 0.4}); o.observe(b); } };
A.sharenative = t => navigator.share({title: t.dataset.title, url: t.dataset.v}).catch(() => {});
A.copylink = async t => { try { await navigator.clipboard.writeText(t.dataset.v); toast('Link copied.'); } catch { prompt('Copy this link', t.dataset.v); } };

// ---------- student learning: pace, class leader, next steps ----------
const PACE = {behind: c => `<span class="tag amber">${c.pace.gap > 0 ? 'Behind by ' + c.pace.gap : 'Time is short'}</span> <span class="small muted">${c.pace.days_left != null ? c.pace.days_left + ' day' + (c.pace.days_left === 1 ? '' : 's') + ' left in your intake. Finish a course this week to catch up.' : 'No pressure. One lesson this week gets you moving.'}</span>`, on_track: () => '<span class="tag green">On track</span>', ahead: () => '<span class="tag green">Ahead of pace</span> <span class="small muted">Well done.</span>', done: () => ''};
const owing = c => c.status === 'active' && c.amount_due > c.amount_paid;
const balHtml = c => `<div class="note"><b>Balance to clear: ${money(c.amount_due - c.amount_paid)}.</b> ${c.done === c.total && c.total ? 'You have finished every course. Your certificate is issued the moment the balance is paid.' : 'Your classes are open. The balance must be cleared before your certificate is issued.'} <a class="btn sm" href="#pay/${c.id}">Pay balance</a></div>`;
const paceHtml = c => `<p class="small">${PACE[c.pace.state](c)}${c.mentor ? ` <span class="muted">| Your class leader: ${esc(c.mentor)}</span>` : ''}</p>`;
wrap('learn', async () => {
  const cs = await api('learn/courses'), app = $('#app');
  for (const c of cs) if (c.status === 'active') { const a = app.querySelector(`a[href="#course/${c.id}"]`), p = a && a.closest('p'); if (p) p.insertAdjacentHTML('beforebegin', (c.pace ? paceHtml(c) : '') + (owing(c) ? balHtml(c) : '')); }
  if (cs.some(c => c.status === 'completed')) {
    const nx = await api('learn/next').catch(() => []);
    app.insertAdjacentHTML('beforeend', `${nx.length ? `<h2>Your next step</h2><div class="grid">${nx.map(p => `<div class="card"><span class="tag">${esc(p.level)}</span><h3>${esc(p.title)}</h3><p><b>${p.fee > 0 ? money(p.fee) : 'No tuition'}</b></p><p><a class="btn sm" href="#apply/${p.id}">Apply</a> <a class="btn alt sm" href="#programme/${p.id}">Details</a></p></div>`).join('')}</div>` : ''}<div class="card"><p>Has the training helped you? <a href="#testimonies">Share your testimony</a>, and tell a fellow worker about the Academy.</p></div>`);
  }
});
wrap('course', async id => {
  const cs = await api('learn/courses'), c = cs.find(x => x.id == id); if (!c) return;
  const app = $('#app'), p = app.querySelector('.prog + p');
  if (owing(c)) { app.querySelectorAll('.note').forEach(n => { if (/All modules done/.test(n.textContent)) n.remove(); }); if (p) p.insertAdjacentHTML('afterend', balHtml(c)); }
  if (c.pace && p) p.insertAdjacentHTML('afterend', paceHtml(c));
});

// ---------- certificate: share and badge ----------
const shareHtml = (serial, name, title) => {
  const url = location.origin + '/#verify/' + encodeURIComponent(serial), text = `I completed ${title} at Church Workers Academy. Verify it here: ${url}`;
  return `<img src="/api/badge/${encodeURIComponent(serial)}" alt="Digital badge for ${esc(title)}" width="180" height="180" style="border-radius:50%"><p class="row"><a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(text)}">Share on WhatsApp</a><a class="btn alt sm" target="_blank" rel="noopener" href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}">Share on LinkedIn</a><button class="btn alt sm" data-act="copylink" data-v="${esc(url)}">Copy verify link</button><a class="btn alt sm" href="/api/badge/${encodeURIComponent(serial)}" download="${esc(serial)}.svg">Download badge</a></p>`;
};
A.copylink = async t => { await navigator.clipboard.writeText(t.dataset.v); toast('Link copied.'); };
wrap('certificate', async id => {
  const cs = await api('learn/courses'), c = cs.find(x => x.id == id); if (!c || !c.cert || c.cert.status !== 'valid') return;
  $('#app').insertAdjacentHTML('beforeend', `<div class="card noprint"><h3>Share your achievement</h3>${shareHtml(c.cert.serial, '', c.title)}<p class="small muted">Anyone can check this certificate at the verify page.</p></div>`);
});
wrap('verify', async s => {
  const box = $('#vr'); if (!s || !box || !/Valid certificate/.test(box.textContent)) return;
  box.insertAdjacentHTML('beforeend', `<div class="card"><img src="/api/badge/${encodeURIComponent(s)}" alt="Digital badge" width="160" height="160" style="border-radius:50%"></div>`);
});

// ---------- sponsor: how the workers are doing ----------
wrap('sponsor', async () => {
  const [all_, sm] = await Promise.all([api('sponsor/mine'), api('sponsor/summary')]); if (!sm.places) return;
  const l = all_.filter(x => x.used_by_name || x.enr_status);
  const state = {behind: '<span class="tag amber">Behind</span>', on_track: '<span class="tag green">On track</span>', ahead: '<span class="tag green">Ahead</span>'};
  const tile = (n, t) => `<div class="card" style="min-width:110px;text-align:center"><div style="font-size:26px;font-weight:700">${n}</div><div class="small muted">${t}</div></div>`;
  $('#app').insertAdjacentHTML('beforeend', `<h2>Your church training overview</h2><div class="row" style="gap:10px;flex-wrap:wrap">${tile(sm.places, 'Places bought')}${tile(sm.unused, 'Not used yet')}${tile(sm.studying, 'Studying')}${tile(sm.graduated, 'Graduated')}${tile(sm.behind, 'Behind')}</div>${sm.not_shared ? `<p class="small muted">${sm.not_shared} worker${sm.not_shared === 1 ? ' has' : 's have'} used a code without agreeing to share progress, so their progress is not shown. Ask them to tell you how they are doing.</p>` : ''}
${l.length ? `<h2>How your sponsored workers are doing</h2><div class="scroll"><table><tr><th>Worker</th><th>Programme</th><th>Progress</th><th>Pace</th></tr>${l.map(x => `<tr><td>${esc(x.used_by_name || x.email || '')}</td><td>${esc(x.title)}</td><td>${x.progress_hidden ? '<span class="small muted">Not shared</span>' : x.total ? `${x.done}/${x.total}` : 'Not started'}</td><td>${x.progress_hidden ? '' : x.enr_status === 'completed' ? '<span class="tag green">Graduated</span>' : state[x.pace] || ''}</td></tr>`).join('')}</table></div>` : ''}`);
});

// ======================= home page you can edit, free course, donations, store =======================
const SITE = () => (window.CWA.cfg() || {}).site || {};
const clean = h => h;
const oldHome = P.home;
// The home page reads like the title page of a prospectus: the headline, and beside it the one thing a visitor needs in order
// to act, the next intake, set as a printed notice. With a photograph uploaded (Admin > Site), the photograph takes that place
// and the notice runs across the page below it.
const daysTo = iso => Math.ceil((new Date(iso + 'T00:00:00') - new Date().setHours(0, 0, 0, 0)) / 864e5);
const noticeOf = (c, fee, wide) => {
  const r = c.runs_on && c.runs && c.runs[0], plural = n => `${n} day${n === 1 ? '' : 's'}`;
  let title, when, left, btn = '<a class="btn cta" href="#apply">Apply for this intake</a>';
  if (r) { const d = daysTo(r.start); title = r.open ? 'The intake is open' : 'Next intake'; when = r.label; left = r.open ? `You can still join until ${fdate(r.join_until)}.` : d > 0 ? `Starts in ${plural(d)}. Apply now and your place is ready on day one.` : '';
    if (r.scholarship) { const s = r.scholarship; left = `<b class="award-line">${s.percent === 100 ? 'Full scholarship' : s.percent + '% scholarship'} for this intake${s.places_left != null ? `: ${s.places_left} place${s.places_left === 1 ? '' : 's'} left` : ''}.</b> ` + left; } }
  else if (c.next_intake && c.next_intake.date && daysTo(c.next_intake.date) >= 0) { const d = daysTo(c.next_intake.date); title = esc(c.next_intake.label || 'Next intake'); when = fdate(c.next_intake.date); left = d ? `Starts in ${plural(d)}.` : 'Starts today.'; }
  else { title = 'Start when you are ready'; when = 'Study at your own pace'; left = 'Apply today. Our prospectus comes to your email at once.'; btn = '<a class="btn cta" href="#apply">Apply now</a>'; }
  const facts = `<dl><dt>Length</dt><dd>30 days per programme</dd>${fee ? `<dt>Tuition</dt><dd>From ${money(fee)}</dd>` : ''}<dt>Taught in</dt><dd>English, fully online</dd><dt>Free course</dt><dd><a href="#free">Start today, no fee</a></dd></dl>`;
  return `<aside class="notice${wide ? ' wide' : ''}" aria-label="${title}"><h2>${title}</h2><p class="when">${esc(when)}</p>${left ? `<p class="left">${left}</p>` : ''}${btn}${wide ? '' : facts}</aside>`;
};
P.home = async () => {
  const h = SITE().home, free = SITE().free, c = C(); if (!h) return oldHome();
  const progs = await api('programs').catch(() => []), fees = progs.map(p => p.fee).filter(f => f > 0), fee = fees.length ? Math.min(...fees) : 0;
  const photo = c.has_hero ? `<figure><img src="/api/brand/hero?v=${esc(c.brand_ver || 0)}" alt="Students of the Academy" width="800" height="600" fetchpriority="high"></figure>` : '';
  const para = String(h.about || '').split(/\n+/).filter(Boolean).map(t => `<p class="lede">${esc(t)}</p>`).join('');
  const shot = (f, alt, cap) => `<figure><img src="/img/${f}.webp" alt="${alt}" width="1100" height="760" loading="lazy" decoding="async"><figcaption>${cap}</figcaption></figure>`;
  view(`<section class="front"><div>${h.statement ? `<p class="statement">${esc(h.statement)}</p>` : ''}<h1>${esc(h.headline)}</h1><p class="sub">${esc(h.sub)}</p><div class="actions"><a class="btn cta" href="#apply">Apply for admission</a><a class="btn alt" href="#programmes">See the programmes</a></div></div>${photo || noticeOf(c, fee)}</section>
${photo ? noticeOf(c, fee, true) : ''}<hr class="rule">
<section class="sec"><h2>A college for those who serve</h2>${para}<p>Read more <a href="#about">about the Academy</a> and <a href="#page/accreditation">how our awards are recognised</a>.</p></section>
<section class="sec"><h2>Five levels, one pathway</h2><div class="ledger">${h.tracks.map(t => `<div><span class="lv">${esc(t.level)}</span><h3>${esc(t.title)}</h3><p>${esc(t.text)}</p><p class="muted small">${esc(t.who)}</p></div>`).join('')}</div><div class="actions"><a class="btn alt" href="#programmes">View all programmes</a><a class="btn alt" href="#page/pathway">See the pathway</a><a class="btn alt" href="#finder">Help me choose</a></div></section>
${free ? `<section class="sec"><h2>Begin free: ${esc(free.title)}</h2><p class="lede">${esc(((a) => a.length > 260 ? a.slice(0, a.lastIndexOf(' ', 260)) + '...' : a)(free.about || ''))}</p><div class="actions"><a class="btn" href="#free">Start the free course</a></div></section>` : ''}
<section class="sec"><h2>How studying works</h2><ol class="steps">${h.steps.map(s => `<li><b>${esc(s.t)}</b>${esc(s.d)}</li>`).join('')}</ol>
<div class="shots">${shot('portal-dashboard', 'The student dashboard showing the next step, progress and courses', 'Your dashboard: your next step, your progress and every course.')}${shot('portal-course', 'A course page with lecture notes, audio and the exam', 'A course: lecture notes to read, audio, assignments and the exam.')}${shot('portal-transcript', 'A student transcript with grades and GPA', 'Your transcript, updated the moment each exam is marked.')}</div>
<ul class="plain">${h.features.map(f => `<li><b>${esc(f.t)}.</b> ${esc(f.d)}</li>`).join('')}</ul></section>
<div id="tm"></div><div id="blogh"></div>
<section class="sec"><h2>How to join</h2><p class="lede">Every programme lasts 30 days, and we open six intakes a year. Apply, choose your intake, and if you meet the entry requirements you are admitted at once. Your classes open on the first day of your intake, once your tuition is paid. Tuition is refunded in full if you ask within 24 hours of registering.</p><div class="actions"><a class="btn cta" href="#apply">Apply for admission</a><a class="btn alt" href="#admissions">Admission requirements</a><a class="btn alt" href="#info">Ask us a question</a></div></section>`);
  api('posts').then(r => { if (r.posts.length && $('#blogh')) $('#blogh').innerHTML = `<section class="sec"><h2>From the blog</h2><div class="grid posts">${r.posts.slice(0, 3).map(postCard).join('')}</div><p><a href="#blog">Read the blog</a></p></section>`; }).catch(() => {});
  const t = await api('testimonies').catch(() => []);
  if (t.length && $('#tm')) $('#tm').innerHTML = `<section class="sec"><h2>What students say</h2><div class="grid">${t.slice(0, 3).map(x => `<figure style="margin:0"><blockquote class="quote">${esc(x.quote)}</blockquote><figcaption class="small muted" style="margin:8px 0 0 18px">${esc(x.name)}${x.role_text ? ', ' + esc(x.role_text) : ''}${x.church ? ', ' + esc(x.church) : ''}</figcaption></figure>`).join('')}</div><p><a href="#testimonies">Read more testimonies</a></p></section>`;
};

// ---------- the free public course ----------
P.free = async () => {
  const fc = SITE().free; if (!fc) return view('<div class="card"><h1>Free course</h1><p>There is no free course open right now. See our <a href="#programmes">programmes</a>.</p></div>');
  const p = await api('programs/' + fc.id), u = U();
  if (p.admission === 'waitlist') return view(`<h1>${esc(p.title)}</h1><p><span class="tag green">Free</span> <span class="tag amber">Next session opening soon</span></p><div class="card"><p>${esc(window.CWA.closedNote(p))}</p><p><a class="btn" href="#waitlist/${p.id}">Join the waiting list</a> <a class="btn alt" href="#programmes">See the programmes</a></p></div>`);
  view(`<h1>${esc(p.title)}</h1><p><span class="tag green">Free</span> <span class="tag">Certificate of attendance</span></p><p>${esc(p.about || '')}</p>
<div class="card"><h3>What is inside</h3><ul>${(p.modules || []).map(m => `<li>${esc(m.title)}</li>`).join('')}</ul><p class="small muted">Read the notes online, then take a short digital exam. The system marks and grades it straight away. There are no written assignments.</p></div>
${u && u.role === 'student' ? `<p><button class="btn" data-act="freestart">Start now</button></p>` : u ? '<p class="note">Staff accounts cannot take courses. Use a student account.</p>' : `<h2>Start in one minute</h2><form class="card" data-form="freereg"><p class="small muted">Create your free account and the course opens at once. Already have an account? <a href="#login">Log in</a> first, then come back. <a href="#forgot">Forgot your password?</a> Please read our <a href="#page/privacy">Privacy Policy</a> and <a href="#page/terms">Terms</a>.</p>${fld('name', 'Your name', {req: 1})}${fld('email', 'Email', {type: 'email', req: 1})}${fld('password', 'Choose a password (8 or more characters)', {type: 'password', req: 1})}${chk('consent', 'I accept the Privacy Policy and Terms.', false, true)}<p><button class="btn">Create my account and start</button></p></form>`}`);
};
A.freestart = async () => { const r = await api('free/start', 'POST', {}); go('course/' + r.enrollment_id); };
F.freereg = async d => {
  if (!d.consent) throw new Error('Please accept the Privacy Policy and Terms to continue');
  await api('register', 'POST', {name: d.name, email: d.email, password: d.password, consent: true}); await window.CWA.refreshMe();
  const r = await api('free/start', 'POST', {}); toast('Welcome! Your free course is open.'); go('course/' + r.enrollment_id);
};

// ---------- donations ----------
P.donate = () => {
  const d = SITE().donate || {purposes: ['General support'], amounts: [5000], impact: {}}, u = U(), im = d.impact || {};
  view(`<h1>Give to the work</h1><p>${esc(d.intro)}</p>
${im.total_raised ? `<div class="grid"><div class="card stat"><b>${money(im.scholarship_raised || 0)}</b><span class="small muted">given to ${esc(d.purposes[0])}</span></div><div class="card stat"><b>${im.places_funded || 0}</b><span class="small muted">scholarship places funded</span></div><div class="card stat"><b>${im.donors || 0}</b><span class="small muted">generous givers</span></div></div>` : ''}
<form class="card" data-form="give"><h3>Make a gift</h3>${sel('purpose', 'What would you like to support?', d.purposes.map(x => [x, x]))}
<label>Amount (US dollars)</label><div class="chips">${d.amounts.map(a => `<button type="button" data-act="amt" data-v="${a}">${money(a)}</button>`).join('')}</div>${fld('amount', 'Or type another amount', {type: 'number', req: 1, ph: 'for example 5000'})}${fld('name', 'Your name', {req: 1, val: u ? u.name : ''})}${fld('email', 'Email (for your receipt)', {type: 'email', req: 1, val: u ? u.email : ''})}${fld('message', 'A short message (optional)', {area: 1, rows: 2})}<p><button class="btn">Give securely</button></p><p class="small muted">Payments are processed securely by Paystack. You will receive a receipt by email.</p></form>
${d.bank ? `<div class="card"><h3>Prefer a bank transfer?</h3><p>${esc(d.bank.name)}<br>Account name: <b>${esc(d.bank.account_name)}</b><br>Account number: <b>${esc(d.bank.account_number)}</b></p><p class="small muted">After you transfer, please <a href="#contact">tell us</a> so we can thank you and record your gift.</p></div>` : ''}`);
};
P.give = P.donate;
A.amt = t => { const i = $('#f_amount'); if (i) { i.value = t.dataset.v; document.querySelectorAll('.chips button[data-act=amt]').forEach(b => b.classList.toggle('on', b === t)); } };

// ---------- the store ----------
const cartGet = () => { try { return JSON.parse(localStorage.getItem('cwa_cart') || '[]').filter(x => x && x.id); } catch { return []; } };
const cartSet = c => { try { localStorage.setItem('cwa_cart', JSON.stringify(c)); } catch {} };
const cartCount = () => cartGet().reduce((t, x) => t + x.qty, 0);
// The store is switched off: old links go to the home page.
P.store = () => go('home');
P.cart = () => go('home');
const storeOff = async () => {
  const list = await api('store/products'), s = SITE().store || {}, n = cartCount();
  view(`<div class="row sp"><h1>Store</h1><a class="btn ${n ? '' : 'alt'}" href="#cart">Basket (${n})</a></div><p class="muted">${esc(s.intro || '')}</p>${list.length ? `<div class="grid">${list.map(p => `<div class="card prod">${p.cover ? `<img class="cover" src="/api/store/cover/${p.id}" alt="Cover of ${esc(p.title)}" loading="lazy">` : '<div class="cover ph">Book</div>'}<h3>${esc(p.title)}</h3>${p.author ? `<p class="small muted">${esc(p.author)}</p>` : ''}<p><span class="tag">${p.kind === 'digital' ? 'Digital book' : p.kind === 'physical' ? 'Printed book' : 'Buy online'}</span></p><p class="small">${esc(p.description)}</p><p><b>${p.price ? money(p.price) : 'Free'}</b>${p.left != null ? ` <span class="tag amber">Only ${p.left} left</span>` : ''}</p>${p.kind === 'external' ? `<a class="btn sm" href="${esc(p.link)}" target="_blank" rel="noopener noreferrer">Buy this book</a>` : p.available ? `<button class="btn sm" data-act="addcart" data-id="${p.id}">Add to basket</button>` : '<span class="tag red">Out of stock</span>'}</div>`).join('')}</div>` : '<div class="card"><p>Our books will be here soon.</p></div>'}`);
};
A.addcart = t => { const c = cartGet(), id = +t.dataset.id, x = c.find(i => i.id === id); if (x) x.qty = Math.min(10, x.qty + 1); else c.push({id, qty: 1}); cartSet(c); toast('Added to your basket.'); P.store(); };
const cartOff = async () => {
  const list = await api('store/products'), c = cartGet().filter(x => list.some(p => p.id === x.id)), s = SITE().store || {}, u = U();
  cartSet(c);
  if (!c.length) return view('<h1>Your basket</h1><div class="card"><p>Your basket is empty.</p><a class="btn" href="#store">Browse the store</a></div>');
  const rows = c.map(x => ({x, p: list.find(p => p.id === x.id)})), physical = rows.some(r => r.p.kind === 'physical'), sub = rows.reduce((t, r) => t + r.p.price * (r.p.kind === 'digital' ? 1 : r.x.qty), 0), ship = physical ? s.shipping || 0 : 0;
  view(`<h1>Your basket</h1><div class="card">${rows.map(({x, p}) => `<div class="row sp" style="padding:8px 0;border-bottom:1px solid var(--line)"><div><b>${esc(p.title)}</b><br><span class="small muted">${p.kind === 'digital' ? 'Digital book' : 'Printed book'} | ${p.price ? money(p.price) : 'Free'}</span></div><div class="row">${p.kind === 'physical' ? `<button class="btn alt sm" data-act="cartqty" data-id="${p.id}" data-d="-1" aria-label="Fewer">-</button><b>${x.qty}</b><button class="btn alt sm" data-act="cartqty" data-id="${p.id}" data-d="1" aria-label="More">+</button>` : ''}<button class="btn alt sm" data-act="cartdel" data-id="${p.id}">Remove</button></div></div>`).join('')}<p style="margin-top:10px">Books: <b>${money(sub)}</b>${physical ? `<br>Delivery: <b>${money(ship)}</b>` : ''}<br>Total: <b>${money(sub + ship)}</b></p></div>
<form class="card" data-form="checkout"><h3>Your details</h3>${fld('name', 'Your name', {req: 1, val: u ? u.name : ''})}${fld('email', 'Email (your receipt and download link are sent here)', {type: 'email', req: 1, val: u ? u.email : ''})}${physical ? `${fld('phone', 'Phone number', {req: 1})}${fld('address', 'Delivery address', {area: 1, rows: 3, req: 1})}` : ''}<p><button class="btn">${sub + ship ? 'Pay ' + money(sub + ship) : 'Get my free book'}</button></p><p class="small muted">${physical ? 'Printed books are posted to you and we email you when they are on the way. ' : ''}Digital books can be downloaded as soon as payment is confirmed.</p></form>`);
};
A.cartqty = t => { const c = cartGet(), x = c.find(i => i.id === +t.dataset.id); if (x) x.qty = Math.max(1, Math.min(10, x.qty + +t.dataset.d)); cartSet(c); P.cart(); };
A.cartdel = t => { cartSet(cartGet().filter(i => i.id !== +t.dataset.id)); P.cart(); };
F.checkout = async d => {
  const r = await api('store/checkout', 'POST', {items: cartGet(), name: d.name, email: d.email, phone: d.phone, address: d.address});
  if (r.url) { location.href = r.url; return; }
  if (r.free) { cartSet([]); return go('order/' + r.token); }
  view(`<h1>Test mode</h1><div class="note">No real payment is taken in test mode.</div><button class="btn" data-act="devstore" data-ref="${esc(r.ref)}" data-token="${esc(r.token)}">Confirm test payment</button>`);
};
A.devstore = async t => { await api('pay/dev-confirm', 'POST', {ref: t.dataset.ref}); cartSet([]); go('order/' + t.dataset.token); };
P.order = async token => {
  const o = await api('store/order/' + encodeURIComponent(token)), paid = o.status === 'paid' || o.status === 'shipped';
  if (paid) cartSet([]);
  view(`<h1>${paid ? 'Thank you for your order' : 'Order not paid yet'}</h1><div class="card"><p>${paid ? (o.status === 'shipped' ? '<span class="tag green">Posted</span>' : '<span class="tag green">Payment received</span>') : '<span class="tag amber">Waiting for payment</span>'} Order ${o.id} for ${esc(o.name)}</p>${o.items.map(i => `<div class="row sp" style="padding:6px 0;border-bottom:1px solid var(--line)"><span>${esc(i.title)} x ${i.qty}</span>${i.download ? `<a class="btn sm" href="${esc(i.download)}">Download book</a>` : `<span class="small muted">${money(i.price * i.qty)}</span>`}</div>`).join('')}<p style="margin-top:10px">Total: <b>${money(o.total)}</b></p>${o.address ? `<p class="small">Delivery to: ${esc(o.address)}</p>` : ''}${paid && o.items.some(i => i.download) ? '<p class="small muted">Keep this page or the email we sent: the link is your proof of purchase.</p>' : ''}</div><p><a href="#store">Back to the store</a></p>`);
};

// ---------- the page tells the school when someone is really there, and a few actions ----------
(() => {
  let lastInput = Date.now();
  for (const ev of ['click', 'keydown', 'scroll', 'touchstart', 'mousemove']) addEventListener(ev, () => { lastInput = Date.now(); }, {passive: true, capture: true});
  setInterval(() => {
    const u = U(); if (!u || document.visibilityState !== 'visible' || Date.now() - lastInput > 120000) return;
    const open = document.querySelector('details.mod[open]'); api('activity/ping', 'POST', {module_id: open ? +open.dataset.id : 0}).catch(() => {});
  }, 30000);
  document.addEventListener('toggle', e => { const d = e.target; if (d && d.matches && d.matches('details.mod') && d.open && U()) api('activity/event', 'POST', {kind: 'module_open', module_id: +d.dataset.id}).catch(() => {}); }, true);
  document.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('.viewer, audio, .video')) e.preventDefault(); });
  const w = A.watch; A.watch = t => { const d = t.closest('details.mod'); if (d) api('activity/event', 'POST', {kind: 'video_open', module_id: +d.dataset.id}).catch(() => {}); w(t); };
})();


// ---------- the Student Rules and Regulations ----------
P.rules = async () => {
  if (!U()) return go('page/student-rules');
  const r = await api('rules');
  view(`<article class="article"><h1>${esc(r.title)}</h1>${r.accepted_at ? `<p class="note"><span class="tag green">Accepted</span> You accepted these rules on ${fdate(r.accepted_at)}.</p>` : ''}${md(r.body)}</article>
${r.accepted_at || !U() || U().role !== 'student' ? '' : `<form class="card" data-form="rulesok"><h3>Accept the rules</h3>${chk('agree', 'I have read the Student Rules and Regulations. I understand them, I accept them, and by the grace of God I will keep them. I understand that keeping them is part of what qualifies me to graduate and to keep my certificate.', false, true)}<p><button class="btn cta">I accept the rules</button></p></form>`}`);
};
F.rulesok = async d => { await api('rules/accept', 'POST', {agree: !!d.agree}); toast('Thank you. Your acceptance is recorded.'); window.CWA.render(); };

// ---------- suggestions for improving the Academy ----------
P.suggest = async () => {
  if (!U()) return go('login');
  const l = await api('suggestions');
  view(`<h1>Suggestions</h1><p class="lede">How can we make the Academy better? Tell us what to improve in the courses, the portal, the lecturers or anything else. We read every one.</p>
<form class="card" data-form="suggest">${fld('body', 'Your suggestion', {area: 1, rows: 5, req: 1, hint: 'Be specific. For example: which course or page, what is hard, and what would help.'})}<p><button class="btn cta">Send my suggestion</button></p></form>
${l.length ? `<h2>What you have sent</h2>${l.map(x => `<div class="card"><div class="row sp"><span class="small muted">${fdate(x.created)}</span>${x.status === 'read' ? '<span class="tag green">Read</span>' : '<span class="tag">Sent</span>'}</div><p style="white-space:pre-wrap;margin:6px 0 0">${esc(x.body)}</p></div>`).join('')}` : ''}`);
};
F.suggest = async d => { await api('suggestions', 'POST', {body: d.body}); toast('Thank you. Your suggestion has been sent.'); window.CWA.render(); };

// ---------- the video review, recorded before graduation ----------
let rec = null; // {stream, recorder, chunks, blob, timer, secs}
const stopCam = () => { if (rec && rec.stream) rec.stream.getTracks().forEach(t => t.stop()); if (rec && rec.cs) rec.cs.getTracks().forEach(t => t.stop()); if (rec) { clearInterval(rec.timer); clearInterval(rec.draw); if (rec.ac) { rec.ac.close().catch(() => {}); rec.ac = null; } } };
// a live sound bar, so the student knows they can be heard before they record
function meter(stream) {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  const ac = new AC(), an = ac.createAnalyser(), buf = new Float32Array(1024); an.fftSize = 2048; ac.createMediaStreamSource(stream).connect(an); rec.ac = ac;
  let quiet = 0, loud = 0;
  const loop = () => {
    if (!rec || rec.ac !== ac) return;
    an.getFloatTimeDomainData(buf); let s = 0, peak = 0; for (const x of buf) { s += x * x; peak = Math.max(peak, Math.abs(x)); }
    const lvl = Math.min(1, Math.sqrt(s / buf.length) * 6), bar = $id('rv-lvl'), msg = $id('rv-lvlmsg'); if (!bar) return;
    bar.style.width = Math.round(lvl * 100) + '%'; bar.style.background = peak > 0.97 ? 'var(--err)' : lvl < 0.08 ? 'var(--warn)' : 'var(--ok)';
    quiet = lvl < 0.08 ? quiet + 1 : 0; loud = peak > 0.97 ? 40 : Math.max(0, loud - 1);
    msg.textContent = loud ? 'Too loud. Hold the phone a little further away.' : quiet > 90 ? 'We can hardly hear you. Speak up or move closer.' : lvl >= 0.08 ? 'Your sound is good.' : '';
    requestAnimationFrame(loop);
  };
  ac.resume().catch(() => {}); loop();
}
const REVIEW_MAX = 180, REVIEW_BYTES = 60 * 1024 * 1024; // HD (720p) at about 2 Mbps: a 3-minute review is near 47 MB
// the five points, in order. The same list shows on the page and, one at a time, on the cue card while recording.
const RV_POINTS = [
  ['Who you are', 'Your name, your church, and where you serve.', 'My name is Grace Okon. I serve as an usher at ...'],
  ['What you learned', 'One or two lessons that stayed with you.', 'The lesson that stayed with me was ...'],
  ['What changed', 'Your testimony: one real story of how you serve differently now.', 'Before this programme I used to ... Now I ...'],
  ['Would you recommend it', 'To whom, and why.', 'I would tell every church worker to take it, because ...']
];
const rvGuide = () => `<div class="card"><h2 style="margin-top:0">What we need from you</h2>
<p><b>1 to 3 minutes, in one take.</b> Speak to the camera in your own words, as you would share a testimony in church. About 30 to 45 seconds for each of these four points, in this order:</p>
<ol class="rvpts">${RV_POINTS.map(p => `<li><b>${p[0]}.</b> ${p[1]}<br><span class="small muted">You could start: “${p[2]}”</span></li>`).join('')}</ol>
<div class="grid2"><div><h3>Please do not</h3><ul class="small"><li>Read a script word for word. A few notes are fine.</li><li>Add music, filters, stickers or effects.</li><li>Film other people without their permission.</li><li>Talk about things that are not about the programme. Ideas for improving it go in <a href="#suggest">Suggestions</a>.</li><li>Record while driving.</li></ul></div>
<div><h3>Before you send, check</h3><ul class="small"><li>We can see your face clearly.</li><li>We can hear you clearly.</li><li>You covered all four points.</li><li>It is between 1 and 3 minutes long.</li></ul></div></div>
<p class="small muted">For clear sound: find a quiet room, switch off fans, the TV and generators nearby if you can, and hold the phone about an arm's length from your face. For a clear picture: face the light, not a window behind you, and hold the phone upright and steady.</p></div>`;
P.review = async id => {
  stopCam(); rec = null; if (!U()) return go('login');
  const r = await api('review/' + Number(id)), x = r.review;
  const state = x ? {submitted: '<span class="tag amber">Waiting to be accepted</span>', accepted: '<span class="tag green">Accepted</span>', redo: '<span class="tag red">Please record a new one</span>'}[x.status] : '';
  const canRecord = r.can_record && r.open && (!x || x.status !== 'accepted');
  view(`<p><a href="#dashboard">&larr; Dashboard</a></p><h1>Your video review</h1><p class="lede">${esc(r.title)}</p><p>Your review is also your testimony: the story of your training, in your own words. Testimonies like yours encourage other church workers to be trained.</p>
${!r.required ? '<p class="note">A video review is not needed for this programme.</p>' : ''}
${x ? `<div class="card"><div class="row sp"><h3 style="margin:0">Your review</h3>${state}</div>${x.status === 'redo' ? `<p class="err">${esc(x.note)}</p>` : ''}${x.has_file ? `<video controls playsinline preload="metadata" src="/api/review/${r.enrollment_id}/video" style="width:100%;max-height:360px;background:#000;border-radius:6px;margin-top:10px"></video><p><a class="btn alt sm" href="/api/review/${r.enrollment_id}/video?dl=1">Download my video</a></p>` : '<p class="small">The Academy has archived your video. Thank you for your review.</p>'}<p class="small muted">Sent ${fdate(x.created)}. ${x.consent ? 'You allowed the Academy to share it publicly.' : 'Only the Academy’s staff can see it.'}</p></div>` : ''}
${r.required && !r.open ? `<div class="card"><p>You can record your review once you have completed ${r.need} of your ${r.total} courses. You have completed ${r.done}.</p><p class="small muted">We ask you to wait so that your review speaks from real experience of the programme.</p></div>` : ''}
${r.required && canRecord ? rvGuide() + `<div class="card"><h2 style="margin-top:0">${x ? 'Record a new review' : 'Record your review'}</h2>${x ? `<p class="note">${x.status === 'redo' ? 'Record your new review below.' : 'Not happy with the one you sent? You can record a new one until the Academy accepts it.'} When you send it, it replaces your earlier video, which is deleted.</p>` : ''}
<p class="small muted">This recorder is for your review of the programme only. Videos recorded here carry the Academy’s mark.</p>
<div id="rv-cam" hidden><div style="position:relative"><video id="rv-live" playsinline muted autoplay style="width:100%;max-height:360px;background:#000;border-radius:6px;transform:scaleX(-1)"></video><div id="rv-cue" class="cue" hidden aria-live="polite"></div></div><p class="small" style="margin:8px 0 4px">Say a few words before you start and watch the sound bar.</p><div class="row" style="align-items:center;gap:10px;flex-wrap:nowrap"><div class="meter" aria-hidden="true"><span id="rv-lvl"></span></div><span id="rv-lvlmsg" class="small" aria-live="polite"></span></div><p class="row" style="align-items:center"><button type="button" class="btn cta" data-act="rvstart" id="rv-start">Start recording</button><button type="button" class="btn alt" data-act="rvstop" id="rv-stop" hidden>Stop</button><b id="rv-time" aria-live="polite"></b></p></div>
<div id="rv-pick"><p class="row"><button type="button" class="btn cta" data-act="rvcam">Record here</button><label class="btn alt" style="margin:0">Upload a video from my phone<input type="file" accept="video/*" data-rvfile hidden></label></p><p class="small muted">Uploads can be up to 60 MB and 3 minutes. If your video is larger, use Record here.</p></div>
<div id="rv-done" hidden><video id="rv-play" controls playsinline style="width:100%;max-height:360px;background:#000;border-radius:6px"></video>
<p class="small">Watch it through. Did you cover all four points, and can we see and hear you clearly?</p>
<fieldset style="border:0;padding:0;margin:14px 0 0"><legend><b>May the Academy share your testimony publicly?</b> <span class="req" aria-hidden="true">*</span></legend>
<label class="chk"><input type="radio" name="rvconsent" value="1"> Yes. The Academy may share it on its website and social media to encourage other church workers.</label>
<label class="chk"><input type="radio" name="rvconsent" value="0"> No. Only the Academy’s staff may see it.</label></fieldset>
<p class="row"><button type="button" class="btn cta" data-act="rvsend">Send my review</button><button type="button" class="btn alt" data-act="rvagain">Record again</button></p><p class="small muted">You can download a copy of your video once it is sent.</p><div id="rv-st" class="small" aria-live="polite"></div></div></div>` : ''}`);
};
const $id = s => document.getElementById(s);
const showDone = blob => {
  rec = rec || {}; rec.blob = blob; stopCam();
  $id('rv-cam').hidden = true; $id('rv-pick').hidden = true; $id('rv-done').hidden = false;
  const v = $id('rv-play'); if (v.src) URL.revokeObjectURL(v.src); v.src = URL.createObjectURL(blob);
};
A.rvcam = async () => {
  if (!navigator.mediaDevices || !window.MediaRecorder) return toast('This browser cannot record video. Use "Upload a video from my phone" instead.', true);
  try {
    const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'user', width: {ideal: 1280}, height: {ideal: 720}, frameRate: {ideal: 30}}, audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, sampleRate: 48000}});
    rec = {stream}; $id('rv-live').srcObject = stream; $id('rv-cam').hidden = false; $id('rv-pick').hidden = true; meter(stream);
  } catch { toast('We could not open your camera. Allow camera and microphone for this site, or upload a video instead.', true); }
};
// the video is drawn onto a canvas with the Academy's mark, so it is plainly a review and not a free video maker
function marked(stream) {
  const live = $id('rv-live'), cv = document.createElement('canvas');
  if (!cv.captureStream || !live.videoWidth) return stream;
  const W = cv.width = live.videoWidth, H = cv.height = live.videoHeight, g = cv.getContext('2d'), fs = Math.max(14, Math.round(Math.min(W, H) * 0.034));
  const draw = () => {
    g.drawImage(live, 0, 0, W, H);
    g.font = `600 ${fs}px system-ui, sans-serif`; g.textBaseline = 'middle';
    const top = 'Church Workers Academy', tw = g.measureText(top).width;
    g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(fs * 0.6, fs * 0.6, tw + fs, fs * 1.7);
    g.fillStyle = '#fff'; g.fillText(top, fs * 1.1, fs * 1.45);
  };
  draw(); rec.draw = setInterval(draw, 1000 / 30);
  const cs = cv.captureStream(30); rec.cs = cs;
  return new MediaStream([...cs.getVideoTracks(), ...stream.getAudioTracks()]);
}
// the four points stay on screen while recording, so the student can glance at them without tapping anything. They are not in the video.
const cue = () => { const el = $id('rv-cue'); el.hidden = false; el.innerHTML = RV_POINTS.map((p, i) => `<span>${i + 1}. ${p[0]}</span>`).join(''); };
A.rvstart = () => {
  const type = ['video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp8,opus', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  const mr = new MediaRecorder(marked(rec.stream), {...(type ? {mimeType: type} : {}), videoBitsPerSecond: 2000000, audioBitsPerSecond: 128000});
  rec.recorder = mr; rec.chunks = []; rec.secs = 0; rec.bytes = 0; cue();
  mr.ondataavailable = e => { if (e.data.size) { rec.chunks.push(e.data); rec.bytes = (rec.bytes || 0) + e.data.size; if (rec.bytes > REVIEW_BYTES * 0.97 && mr.state === 'recording') { toast('Your review has reached the size limit, so recording has stopped.'); A.rvstop(true); } } };
  mr.onstop = () => showDone(new Blob(rec.chunks, {type: mr.mimeType || type || 'video/webm'}));
  mr.start(1000); $id('rv-start').hidden = true; $id('rv-stop').hidden = false;
  const tick = () => { const m = Math.floor(rec.secs / 60), s = rec.secs % 60; $id('rv-time').textContent = `Recording ${m}:${String(s).padStart(2, '0')} of 3:00`; };
  tick(); rec.timer = setInterval(() => { rec.secs++; tick(); if (rec.secs >= REVIEW_MAX) A.rvstop(); }, 1000);
};
A.rvstop = force => { clearInterval(rec.timer); if (force !== true && rec.secs < 20 && !confirm('Your review is shorter than 20 seconds. Stop anyway?')) { rec.timer = setInterval(() => { rec.secs++; $id('rv-time').textContent = `Recording ${Math.floor(rec.secs / 60)}:${String(rec.secs % 60).padStart(2, '0')} of 3:00`; if (rec.secs >= REVIEW_MAX) A.rvstop(); }, 1000); return; } if (rec.recorder && rec.recorder.state !== 'inactive') rec.recorder.stop(); };
A.rvagain = () => { const id = location.hash.split('/')[1]; P.review(id); };
document.addEventListener('change', e => {
  const f = e.target.closest('input[data-rvfile]'); if (!f || !f.files[0]) return;
  const file = f.files[0];
  if (file.size > REVIEW_BYTES) { toast('That video is larger than 60 MB. Record it here instead, or trim it on your phone.', true); f.value = ''; return; }
  const probe = document.createElement('video'), u = URL.createObjectURL(file); probe.preload = 'metadata';
  const done = ok => { URL.revokeObjectURL(u); if (ok) showDone(file); else { toast('Your review should be no longer than 3 minutes. Trim it on your phone, or record it here.', true); f.value = ''; } };
  probe.onloadedmetadata = () => done(!(isFinite(probe.duration) && probe.duration > REVIEW_MAX + 15)); probe.onerror = () => done(true); probe.src = u;
});
A.rvsend = () => {
  const c = document.querySelector('input[name=rvconsent]:checked'), st = $id('rv-st');
  if (!c) return toast('Choose whether the Academy may share your video.', true);
  if (!rec || !rec.blob) return;
  const id = Number(location.hash.split('/')[1]), x = new XMLHttpRequest();
  x.open('PUT', `/api/review/${id}?consent=${c.value}`); x.setRequestHeader('x-cwa', '1'); x.setRequestHeader('x-filename', 'review');
  x.upload.onprogress = e => { if (e.lengthComputable) st.textContent = `Sending... ${Math.round(e.loaded / e.total * 100)}%`; };
  x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch {} if (x.status < 300) { toast('Thank you. Your review has been sent.'); P.review(id); } else st.innerHTML = `<span class="err">${esc(j.error || 'The video could not be sent. Please try again.')}</span>`; };
  x.onerror = () => { st.innerHTML = '<span class="err">No internet connection. Please try again.</span>'; };
  document.querySelectorAll('[data-act=rvsend],[data-act=rvagain]').forEach(b => { b.disabled = true; });
  x.onloadend = () => document.querySelectorAll('[data-act=rvsend],[data-act=rvagain]').forEach(b => { b.disabled = false; });
  st.textContent = 'Sending...'; x.send(rec.blob);
};
window.addEventListener('hashchange', () => { if (!location.hash.startsWith('#review/')) stopCam(); });
})();
