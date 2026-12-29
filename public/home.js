// The home page, as approved: the open Bible, the next intake, the red-letter verse, "Where do you serve?" and the rest.
// Prices, intakes, waiting lists, the free course, blog posts and testimonies are read from the site, so nothing here goes
// out of date when the admin changes them. The look is in home.css, where every class starts with h-.
(() => {
'use strict';
const {P, api, view, esc, money, fdate} = window.CWA, C = () => window.CWA.cfg() || {}, $ = s => document.querySelector(s);
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const day = iso => { const [y, m, d] = iso.split('-').map(Number); return {y, m: MONTHS[m - 1], d}; };
const daysTo = iso => Math.round((new Date(iso + 'T00:00:00') - new Date().setHours(0, 0, 0, 0)) / 864e5);
// "1 to 21 February", or "20 February to 12 March" when an intake runs into the next month
const span = (r, short) => { const a = day(r.start), b = day(r.end); return a.m === b.m ? `${a.d} to ${b.d}${short ? '' : ' ' + a.m}` : `${a.d} ${a.m} to ${b.d} ${b.m}`; };
// the line under the headline: each new line is its own paragraph, and the first of two stands out
const lead = s => { const l = String(s || '').split(/\s*\n\s*/).filter(Boolean); return l.length < 2 ? esc(l[0] || '') : l.map((x, i) => i ? `<span>${esc(x)}</span>` : `<span class="h-say">${x.split(/(?<=[.!?])\s+/).map(y => `<b>${esc(y)}</b>`).join(' ')}</span>`).join(' '); };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// Who each level is for, in the visitor's own words, and the programmes at that level. They are found by title, because the
// ids are not the same on every installation. A programme that is not listed here still shows on the Programmes page.
const LEVELS = [
  ['I’m a Church worker', 'Level 100', 'Training for Church workers', 'For new converts, volunteers and department heads who want to be faithful, productive and effective.', ['Certificate in Ministry Operations', 'Diploma in Specialized Ministry', 'Advanced Diploma in Ministry Practice']],
  ['I lead a team or branch', 'Level 200', 'Training for Church leaders', 'For cell leaders, elders, deacons, administrators and branch leaders.', ['Certificate in Christian Leadership Foundations', 'Diploma in Strategic Ministry Leadership', 'Advanced Diploma in Organizational Leadership']],
  ['I’m a Pastor', 'Level 300', 'Training for Pastors', 'For Pastors, ordained clergy and Church planters: leadership, care and administration.', ['Certificate in Pastoral Ministry Foundations', 'Diploma in Pastoral Leadership and Care', 'Advanced Diploma in Pastoral Administration']],
  ['I oversee Churches', 'Level 400', 'Executive leadership', 'For senior Pastors and overseers: legal and spiritual oversight, finance, succession and vision.', ['Executive Diploma in Pastoral Governance']],
  ['I want my Church to grow', 'Level 500', 'Church growth', 'For Pastors and leaders who carry the growth of a Church: soul winning and the practical issues of a healthy Church.', ['Executive Diploma in Church Growth']]
];
const WHY = [['Rooted in Scripture', 'Every course is taught from the Bible and applied to the work of ministry.'], ['Practical', 'We deal with the real duties, people and problems you meet in a local Church.'], ['A clear path', 'Five levels, from new worker to senior Pastor. You always know the next step.'], ['Assessed', 'Assignments and exams test what you have learned. You pass a course at 85%.'], ['Online, around your life', 'Study on your phone or computer without leaving your ministry or your job.'], ['Built for the local Church', 'Our one concern is the health, order and growth of the local Church.']];
const VISION = ['A trained worker in every department,', 'a trained leader over every team,', 'a trained shepherd in every pulpit.']; // the Academy’s vision, as on the About page
const MENU = [
  ['Academy', [['about', 'About us'], ['page/faith', 'What we believe'], ['faculty', 'Faculty'], ['page/accreditation', 'Recognition'], ['testimonies', 'Testimonies'], ['blog', 'Blog']]],
  ['Admissions', [['programmes', 'All programmes'], ['page/payments', 'Fees'], ['scholarship', 'Scholarships'], ['prospectus', 'Prospectus'], ['finder', 'Help me choose'], ['page/for-pastors', 'For Pastors']]],
  ['Students', [['login', 'Student login'], ['page/calendar', 'When you can start'], ['verify', 'Verify a certificate'], ['help', 'Help'], ['contact', 'Contact us']]]
];
const LEGAL = [['page/privacy', 'Privacy'], ['page/terms', 'Terms'], ['page/refunds', 'Refunds'], ['policies', 'All policies'], ['donate', 'Donate'], ['lecturer-login', 'Staff login']];
const links = l => l.map(([h, t]) => `<a href="#${h}">${t}</a>`).join('');

function intake(c, fee) {
  const runs = c.runs_on && c.runs && c.runs.length ? c.runs : [], r = runs[0], ni = c.next_intake || {};
  let title = 'Next intake', when = 'Six intakes a year', note = 'Choose yours when you apply', award = '';
  if (r) {
    const d = daysTo(r.start), y = day(r.start).y; title = r.open ? 'This intake is open' : 'Next intake'; when = span(r);
    note = r.open ? `Join by ${fdate(r.join_until)}` : d > 0 ? `${y}, starts in ${plural(d, 'day')}` : d === 0 ? `${y}, starts today` : String(y);
    const s = r.scholarship; if (s) award = `<p class="h-award">${s.percent === 100 ? 'Full scholarship' : s.percent + '% scholarship'} for this intake${s.places_left != null ? `: ${plural(s.places_left, 'place')} left` : ''}.</p>`;
  } else if (ni.date && daysTo(ni.date) >= 0) { const d = daysTo(ni.date); title = esc(ni.label || title); when = fdate(ni.date); note = d ? `Starts in ${plural(d, 'day')}` : 'Starts today'; }
  return `<section class="h-intake" aria-labelledby="h-ih"><div class="h-in"><div><h2 id="h-ih" class="h-lab">${title}</h2><p class="h-when">${esc(when)}<span>${esc(note)}</span></p>${award}<div class="h-acts"><a class="h-btn" href="#apply">Apply for this intake</a></div></div>
<dl class="h-facts"><div><dt>Length</dt><dd>21 days per programme</dd></div><div><dt>Pace</dt><dd>Intensive. Plan to study every day.</dd></div>${fee ? `<div><dt>Tuition</dt><dd>From ${money(fee)}</dd></div>` : ''}<div><dt>Taught in</dt><dd>English, fully online, in your own time zone</dd></div></dl>
${runs.length > 1 ? `<ol class="h-year" aria-label="Coming intakes">${runs.slice(0, 6).map((x, i) => `<li${i ? '' : ' class="on" aria-current="date"'}><b>${day(x.start).m}</b>${span(x, true)}</li>`).join('')}</ol>` : ''}</div></section>`;
}
function panel(l) {
  const open = l.progs.find(p => p.admission !== 'waitlist'), to = open || l.progs[0];
  return `<h3>${l.title}</h3><p class="h-for">${l.who}</p><ul class="h-prog">${l.progs.map(p => `<li><a href="#programme/${p.id}"><b>${esc(p.title)}</b><span class="h-pr">${money(p.fee)}</span>${p.pitch ? `<span class="h-does">${esc(p.pitch.learn)}</span>` : ''}<small>${esc(String(p.duration || '').split(', ').slice(0, 2).join(', '))}. ${p.prereq ? `Needs the ${esc(p.prereq)}.` : l === levels[0] && p === l.progs[0] ? 'Begin here.' : ''} <span class="h-st${p.admission === 'waitlist' ? '' : ' h-open'}">${p.admission === 'waitlist' ? 'Waiting list.' : 'Open now.'}</span></small></a></li>`).join('')}</ul>
<div class="h-acts"><a class="h-btn" href="#${open ? 'apply' : 'waitlist'}/${to.id}">${open ? 'Apply for' : 'Join the waiting list for'} ${l.level}</a><a class="h-link" href="#programmes">See all programmes</a></div>`;
}
// on a phone the footer groups and the first question start closed, so the page is short; on a wider screen they are open
const phone = window.matchMedia('(max-width:700px)');
const fold = () => {
  document.querySelectorAll('#hfoot .h-fold').forEach(d => { d.open = !phone.matches; d.firstElementChild.tabIndex = phone.matches ? 0 : -1; });
  const q = $('.h-qa details'); if (q) q.open = !phone.matches;
};
phone.addEventListener('change', fold);
function footer(c) {
  const s = c.site || {}, ct = s.contact || {}, so = s.socials || [];
  let f = $('#hfoot'); if (!f) { f = document.createElement('div'); f.id = 'hfoot'; f.className = 'nh'; $('#app').after(f); }
  f.innerHTML = `<footer><div class="h-in"><div class="h-end"><h2>Your Church is waiting for a better you. Begin today.</h2><a class="h-btn h-white" href="#apply">Apply for admission</a></div>
<div class="h-cols"><div class="h-id"><img src="${c.has_logo ? `/api/brand/logo?v=${esc(c.brand_ver || 0)}` : '/logo.png'}" alt="" width="76" height="76" loading="lazy"><div><b>${esc(s.name || 'Church Workers Academy')}</b>The flagship online campus of The School of the Local Church.${ct.address ? `<br>${esc(ct.address)}` : ''}${ct.email ? `<a href="mailto:${esc(ct.email)}">${esc(ct.email)}</a>` : ''}${c.whatsapp ? `<a href="https://wa.me/${esc(c.whatsapp)}" target="_blank" rel="noopener">Message us on WhatsApp</a>` : ''}${so.map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer me">${esc(x.label)}</a>`).join('')}</div></div>
${MENU.map(([t, l]) => `<details class="h-fold" open><summary>${t}</summary>${links(l)}</details>`).join('')}</div>
<p class="h-legal"><span>© ${new Date().getFullYear()} ${esc(s.name || 'Church Workers Academy')}</span>${links(LEGAL)}</p></div></footer>`;
  fold();
}

// gentle movement, only for people who have not asked their device for less of it
const moves = () => 'IntersectionObserver' in window && !window.matchMedia('(prefers-reduced-motion:reduce)').matches;
const RISE = '.nh section:not(.h-hero) h2,.h-about figure,.h-pick,.h-free .h-pic,.h-steps li,.h-how figure,.h-cert .h-tx,.h-pas dl>div,.h-qa details';
const plainHome = P.home; // shown only if the site's settings cannot be loaded
let levels = [];
P.home = async () => {
  const c = C(), s = c.site || {}, h = s.home, free = s.free; if (!h) return plainHome();
  const [progs, fc] = await Promise.all([api('programs').catch(() => []), free ? api('programs/' + free.id).catch(() => null) : null]);
  const fees = progs.map(p => p.fee).filter(f => f > 0), fee = fees.length ? Math.min(...fees) : 0;
  levels = LEVELS.map(([tab, level, title, who, names]) => ({tab, level, title, who, progs: names.map(n => progs.find(p => p.title.trim().toLowerCase() === n.toLowerCase())).filter(Boolean)})).filter(l => l.progs.length);
  const lessons = ((fc && fc.modules) || []).map(m => String(m.title).replace(/^[A-Z]{2,5} \d+\s+/, '')), days = (fc && fc.rules && fc.rules.window) || 7;
  // a photograph uploaded in Admin > Site takes the place of the open Bible
  const photo = c.has_hero ? `class="h-ph h-own" aria-label="Church Workers Academy" style="background-image:url(/api/brand/hero?v=${encodeURIComponent(c.brand_ver || 0)})"` : 'class="h-ph" aria-label="An open Bible on a wooden table with coffee, yellow flowers and a notebook"';
  view(`<div class="nh">
<section class="h-hero"><div role="img" ${photo}></div><div class="h-frame"><h1>${esc(h.headline.replace(/\.$/, ''))}</h1><p class="h-lead">${lead(h.sub)}</p><div class="h-acts"><a class="h-btn h-line" href="#apply">Apply for admission</a><a class="h-link" href="#free">Start with the free course</a></div></div></section>
<section class="h-ways" aria-labelledby="h-wh"><div class="h-in"><h2 id="h-wh">Where do you want to begin?</h2><div class="h-two"><a href="#finder"><b>I serve or lead in my Church</b><span>Answer three short questions and see the programme that fits you.</span><i>Find my programme</i></a><a href="#page/for-pastors"><b>I am a Pastor</b><span>Register your Church once and share one link. Your workers sign up themselves.</span><i>Train my workers</i></a></div></div></section>
${intake(c, fee)}
<section class="h-about"><div class="h-in"><p class="h-verse" id="h-verse">${VISION.map((t, i) => `<span class="h-ln">${t.replace('trained', `<span class="h-r" style="--i:${i * 4}">trained</span>`)}</span>`).join(' ')}</p>
<div class="h-two"><div><h2>Willing is not the same as trained</h2><p>Most workers are given a task but never taught how to do it. So good people get tired, small offences grow, and the Pastor carries the load. We teach the character, skill and order that service needs.</p><p>You study online, on your phone or computer, with sound biblical teaching, practical skill and a recorded result you can show.</p><a class="h-link" href="#about">More about the Academy</a></div><img src="/img/home/world.webp" alt="A grid of adults of different ages and nations studying with laptops, notebooks and Bibles" width="1440" height="900" loading="lazy" decoding="async"></div>
${(s.figures || []).length ? `<dl class="h-figs" aria-label="The Academy in numbers">${s.figures.map(f => `<div><dt>${esc(f.label)}</dt><dd>${f.n.toLocaleString('en-GB')}</dd></div>`).join('')}</dl>` : ''}
<div class="h-need"><p>The local Church needs more than people who are available. It needs <b>workers</b> who understand the work, <b>leaders</b> who know how to lead, <b>administrators</b> who understand systems and <b>Pastors</b> who keep growing.</p><p>Do not settle for holding a position. Be equipped for the responsibility.</p></div></div></section>
<section class="h-why"><div class="h-in"><h2>Why Church Workers Academy?</h2><dl>${WHY.map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl><p class="h-of"><b>An initiative of The School of the Local Church.</b> We are its flagship online campus<span class="h-more">, set up to equip Church workers, develop ministry leaders and strengthen local Churches</span>. <a href="#about">More about us</a></p></div></section>
<section class="h-lead1"><div class="h-in"><img src="/img/home/founder.webp" alt="Kevin Ashwe, founder of Church Workers Academy" width="900" height="900" loading="lazy" decoding="async"><div><h2>Why I started the Academy</h2><p>In 19 years of teaching and training Church workers, I have met passionate people who did not have the skill, and people who love God but were never taught how to serve Him well.</p><p>Their hearts were ready. They only needed training. That is why I started Church Workers Academy. I want every Pastor to have workers who are trained, faithful and ready.</p><p class="h-by"><b>Kevin Ashwe</b>Founder, Church Workers Academy<br>Senior Pastor, Gracedale Church</p></div></div></section>
${free ? `<section class="h-free"><div class="h-g"><div class="h-pic" role="img" aria-label="A woman taking notes beside her laptop at home"></div><div class="h-tx"><p class="h-new">Not sure where to begin?</p><p class="h-big">Begin free.</p><h2>${esc(free.title)}</h2><p>Learn why God calls ordinary people to serve, and find your place in your local Church. ${free.admission === 'waitlist' ? 'The next session opens soon.' : `${days === 7 ? 'Seven' : days} days. Nothing to pay. Start any day.`}</p>${lessons.length ? `<ol class="h-five">${lessons.map(t => `<li>${esc(t)}</li>`).join('')}</ol>` : ''}<p>Finish in ${days} days and you receive a certificate of attendance.</p><div class="h-acts"><a class="h-btn" href="#free">${free.admission === 'waitlist' ? 'Join the waiting list' : 'Start the free course'}</a></div></div></div></section>` : ''}
${levels.length ? `<section class="h-path" id="h-levels" tabindex="-1"><div class="h-in"><div class="h-hd"><h2>See the programmes for your role</h2><p class="h-climb">Begin with a certificate. Grow to a diploma, an advanced diploma and an executive diploma.</p><p>Choose the one closest to you. You will see your programmes, what they cost and where to begin.</p></div>
<div class="h-pick"><div class="h-tabs" role="tablist" aria-label="Where do you serve?">${levels.map((l, i) => `<button type="button" role="tab" id="h-t${i}" aria-controls="h-panel" aria-selected="${!i}" tabindex="${i ? -1 : 0}" data-v="${i}">${l.tab}<small>${l.level}</small></button>`).join('')}</div><div class="h-panel" role="tabpanel" id="h-panel" aria-labelledby="h-t0" tabindex="0">${panel(levels[0])}</div></div>
<p class="h-note">Higher programmes need the one before them. Already trained elsewhere? Ask for a review of your credentials when you apply.</p></div></section>` : ''}
<section class="h-how"><div class="h-in"><h2>How to join and study</h2><div class="h-g"><ol class="h-steps">${[['Choose', 'Pick the programme for your level of service.'], ['Apply', 'Fill in one form. Our prospectus comes to your email straight away.'], ['Be admitted and pay', 'Pay your tuition from the private link we send you. Your login details follow at once.'], ['Study for 21 days', 'Classes open on the first day of your intake. Take each exam when you are ready and see the result straight after it.']].map(([t, d], i) => `<li><span class="h-n" aria-hidden="true">${i + 1}</span><div><h3>${t}</h3><p>${d}</p></div></li>`).join('')}</ol>
<figure><div class="h-shot"><img src="/img/portal-course.webp" alt="A course page in the student portal, showing progress, lecture aims and key Scriptures" width="1100" height="760" loading="lazy" decoding="async"></div><figcaption class="h-cap">Inside the student portal: a course page.</figcaption></figure></div><div class="h-acts"><a class="h-btn" href="#apply">Apply for admission</a><a class="h-link" href="#admissions">Admission requirements</a></div></div></section>
<section class="h-cert"><div class="h-in h-g"><h2>Finish with a certificate your Church can trust</h2>
<div class="h-tx"><p>Pass your programme and you receive a certificate in your name. You earn it: your assignments and exams are marked, and you pass a course at 85%. It carries its own serial number and QR code, so any Church can confirm it is real. It is the Academy’s own ministry award, and we do not claim outside accreditation. <a href="#page/accreditation">Read what this means</a></p>
<div class="h-acts"><a class="h-link" href="#verify">See a sample, or check a certificate</a></div></div></div></section>
<section class="h-pas"><div class="h-g"><div class="h-tx"><h2>Pastor, your workers need more than a chance to serve</h2><p class="h-say1">They need to be equipped. Train them with us and build a stronger, more effective Church.</p><dl><div><dt>1. Register your Church</dt><dd>Fill in one short form and you get one link for all your workers.</dd></div><div><dt>2. Share your link</dt><dd>Send it to your Church WhatsApp group. Each worker registers on their own phone.</dd></div><div><dt>3. Follow their progress</dt><dd>See who has registered, and how far each worker has got if they agree to share it.</dd></div><div><dt>What it costs</dt><dd>The first course is free. For the others, your workers can pay, or the Church can pay for them.</dd></div></dl><div class="h-acts"><a class="h-btn h-white" href="#group">Register my Church</a><a class="h-link" href="#sponsor">Pay for your workers</a></div></div><div class="h-pic" role="img" aria-label="Four adults following a lesson together on one laptop"></div></div></section>
<div id="h-say"></div>
<section class="h-qa"><div class="h-in h-g"><div><h2>Questions people ask first</h2><div class="h-list">${[
    ['Can I study from any country?', 'Yes. The Academy is fully online and open to students in every country. Each day of an intake is counted in your own time zone.'],
    ['Who can enrol?', 'Any born-again Church member recommended by their Pastor. Higher programmes need the programme before them, or a credential review.'],
    ['What currency do I pay in?', c.pay_currency === 'NGN' ? 'Fees are set in US dollars. For now, payment is taken in naira at the rate shown on the payment page. Cards from most countries work.' : 'Fees are set and paid in US dollars. You can pay with a card from any country, and your bank converts the amount.'],
    ['Can I get my money back?', 'Yes, if you ask within 24 hours of registering. Your tuition is refunded in full and your place is withdrawn.'],
    ['What if I fail?', `You may repeat the programme at ${Number(c.repeat_percent) || 75}% of the tuition fee. The pass mark is ${(c.grading && c.grading.pass) || 85}% unless the programme page says otherwise.`]
  ].map(([q, a], i) => `<details${i ? '' : ' open'}><summary>${q}</summary><p>${a}</p></details>`).join('')}</div><a class="h-link" href="#page/faq">See all questions</a></div>
<aside class="h-blog" id="h-blog" hidden></aside></div></section></div>`);
  footer(c);
  const v = $('#h-verse');
  if (moves()) {
    v.classList.add('anim'); new window.IntersectionObserver((e, o) => { if (e[0].isIntersecting) { v.classList.add('h-seen'); o.disconnect(); } }, {threshold: .4}).observe(v);
    // the opening settles once; each later part rises once as it comes into view. Parts already on the screen are left alone.
    const hero = $('.h-hero'); if (window.scrollY < 100) { hero.classList.add('h-start'); void hero.offsetHeight; hero.classList.remove('h-start'); }
    const o = new window.IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting || e.boundingClientRect.top < 0) { e.target.classList.remove('h-wait'); o.unobserve(e.target); } }), {rootMargin: '0px 0px -8% 0px'});
    document.querySelectorAll(RISE).forEach(x => { if (x.getBoundingClientRect().top > window.innerHeight) { x.classList.add('h-rise', 'h-wait'); o.observe(x); } });
  }
  const clip = t => t.length > 140 ? t.slice(0, t.lastIndexOf(' ', 137)) + '...' : t;
  api('posts').then(r => { const b = $('#h-blog'); if (!b || !r.posts.length) return; b.hidden = false; b.innerHTML = `<h3>From the blog</h3><ul>${r.posts.slice(0, 3).map(x => `<li><a href="#post/${esc(x.slug)}"><b>${esc(x.title)}</b><p>${esc(clip(x.excerpt || ''))}</p></a></li>`).join('')}</ul><a class="h-link" href="#blog">Read the blog</a>`; }).catch(() => {});
  api('testimonies').then(t => { const b = $('#h-say'); if (!b || !t.length) return; b.innerHTML = `<section class="h-say"><div class="h-in"><h2>What students say</h2><ul>${t.slice(0, 3).map(x => `<li><figure><blockquote>${esc(x.quote)}</blockquote><figcaption>${esc(x.name)}${x.role_text ? ', ' + esc(x.role_text) : ''}${x.church ? ', ' + esc(x.church) : ''}</figcaption></figure></li>`).join('')}</ul><a class="h-link" href="#testimonies">Read more testimonies</a></div></section>`; }).catch(() => {});
};
const choose = i => {
  document.querySelectorAll('.h-tabs button').forEach((b, j) => { b.setAttribute('aria-selected', String(i === j)); b.tabIndex = i === j ? 0 : -1; });
  const p = $('#h-panel'); p.setAttribute('aria-labelledby', 'h-t' + i); p.innerHTML = panel(levels[i]);
  if (moves()) { p.classList.add('h-wait'); void p.offsetHeight; p.classList.remove('h-wait'); }
};
document.addEventListener('click', e => { const b = e.target.closest('.h-tabs button'); if (b) choose(Number(b.dataset.v)); });
document.addEventListener('keydown', e => {
  const b = e.target.closest && e.target.closest('.h-tabs button'), n = {ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1}[e.key];
  if (b && n) { e.preventDefault(); const i = (Number(b.dataset.v) + n + levels.length) % levels.length; choose(i); $('#h-t' + i).focus(); }
});
})();
