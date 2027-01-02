import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-'));
process.env.TRUST_PROXY = '1';
const {start} = await import('../server.js');
const {all, get, run} = await import('../lib/db.js');
const {totp, adminPath} = await import('../lib/core.js');
const srv = await start(0);
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
(await import('../lib/core.js')).setSetting('require_tests', '0'); // these tests use courses without tests; the strict rule has its own tests (tests/standards.test.mjs)
(await import('../lib/core.js')).setSetting('require_rules', '0'); (await import('../lib/core.js')).setSetting('require_video', '0'); (await import('../lib/core.js')).setSetting('require_pastor', '0'); // the Student Rules and the video review have their own tests (tests/growth.test.mjs)
const base = 'http://127.0.0.1:' + srv.address().port;
let ipn = 1;
function client(ip) {
  let cookie = ''; const addr = ip || '10.1.' + (ipn >> 8) + '.' + (ipn++ & 255);
  const f = async (method, p, body, o = {}) => {
    const h = {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': addr}; if (cookie) h.cookie = cookie; let b;
    if (o.raw) { b = o.raw; h['content-type'] = 'application/octet-stream'; } else if (body !== undefined) { h['content-type'] = 'application/json'; b = JSON.stringify(body); }
    if (o.headers) Object.assign(h, o.headers);
    const r = await fetch(base + '/api/' + p, {method, headers: h, body: b});
    const sc = r.headers.get('set-cookie'); if (sc) { const m = /cwa=([^;]*)/.exec(sc); cookie = m && m[1] ? 'cwa=' + m[1] : ''; }
    const ct = r.headers.get('content-type') || '';
    const j = o.buf ? Buffer.from(await r.arrayBuffer()) : ct.includes('json') ? await r.json() : await r.text();
    return {s: r.status, j, h: r.headers};
  };
  return f;
}
const reg = async (name, email) => { const c = client(); const r = await c('POST', 'register', {name, email, password: 'password123', consent: true}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const login = async (email, password) => { const c = client(); const r = await c('POST', 'login', {email, password}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const apply = (c, program_id, extra = {}) => c('POST', 'applications', {program_id, role_text: 'Usher', testimony: 'To serve my church better', church: 'Gracedale', phone: '0800', pastor_name: 'Pastor Sam', confirm: true, ...extra});
const adminLogin = async () => { const c = client(); const r = await c('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
const lecLogin = async (email, password) => { const c = client(); const r = await c('POST', 'lecturer-login', {email, password}); assert.equal(r.s, 200, JSON.stringify(r.j)); return c; };
async function enrollAndPay(c, pid) {
  const a = await apply(c, pid); assert.equal(a.j.status, 'approved', JSON.stringify(a.j));
  const p = await c('POST', 'pay/start', {enrollment_id: a.j.enrollment_id}); assert.ok(p.j.dev, JSON.stringify(p.j));
  const d = await c('POST', 'pay/dev-confirm', {ref: p.j.ref}); assert.equal(d.j.status, 'paid');
  return {enr: a.j.enrollment_id, amount: a.j.amount, ref: p.j.ref};
}
const adminC = await adminLogin();
const progs = (await client()('GET', 'programs')).j, P1 = progs[0];

test('config shows intake and pace once an admin sets them', async () => {
  const s = await adminC('PUT', 'admin/settings', {intake_open: '1', repeat_percent: 75, quiz_attempts: 3, whatsapp: '', whatsapp_group: '', contact_email: '', cert_signer_name: '', cert_signer_title: '', next_intake_date: '2099-01-20', next_intake_label: 'January intake', pace_days: 10});
  assert.equal(s.s, 200, JSON.stringify(s.j));
  const c = (await client()('GET', 'config')).j;
  assert.equal(c.next_intake.date, '2099-01-20'); assert.equal(c.next_intake.label, 'January intake'); assert.equal(c.pace_days, 10); assert.equal(c.instalments, false, 'tuition is paid in full');
  const bad = await adminC('PUT', 'admin/settings', {next_intake_date: 'tomorrow'}); assert.equal(bad.s, 400);
});

test('free preview shows only flagged modules that have notes', async () => {
  const mod = get('SELECT id FROM modules WHERE program_id=? ORDER BY pos', P1.id);
  assert.equal((await client()('GET', 'preview/' + P1.id)).j.modules.length, 0, 'no notes yet');
  run("UPDATE modules SET notes='Sample lesson text', preview=1 WHERE id=?", mod.id);
  const r = (await client()('GET', 'preview/' + P1.id)).j; assert.equal(r.modules.length, 1); assert.equal(r.modules[0].notes, 'Sample lesson text');
  assert.ok(!('handout_file' in r.modules[0]) && !('video_url' in r.modules[0]), 'nothing but the notes is public');
  const off = await adminC('POST', `staff/modules/${mod.id}/preview`, {preview: false}); assert.equal(off.s, 200);
  assert.equal((await client()('GET', 'preview/' + P1.id)).j.modules.length, 0);
});

test('request-info needs consent and lands in the inbox', async () => {
  const c = client();
  assert.equal((await c('POST', 'request-info', {name: 'Ada', email: 'ada@example.org'})).s, 400, 'consent is required');
  const ok = await c('POST', 'request-info', {name: 'Ada', email: 'ada@example.org', program_id: P1.id, church: 'Gracedale', question: 'When do classes start?', consent: true}); assert.equal(ok.s, 200, JSON.stringify(ok.j));
  const m = (await adminC('GET', 'admin/messages')).j; assert.ok(m.some(x => /REQUEST FOR INFORMATION/.test(x.body) && /When do classes start/.test(x.body)));
  assert.equal((await c('POST', 'request-info', {name: 'X', email: 'not-an-email', consent: true})).s, 400);
});

test('testimonies wait for approval before they show', async () => {
  const stranger = await reg('No Course', 'nocourse@example.org');
  assert.equal((await stranger('POST', 'testimonies', {quote: 'This training changed how I serve in church.', consent: true})).s, 400, 'only students with an enrolment');
  const s = await reg('Grace Writer', 'grace.writer@example.org'); await enrollAndPay(s, P1.id);
  assert.equal((await s('POST', 'testimonies', {quote: 'This training changed how I serve in church.'})).s, 400, 'consent is required');
  assert.equal((await s('POST', 'testimonies', {quote: 'This training changed how I serve in church.', consent: true, role_text: 'Usher'})).s, 200);
  assert.equal((await client()('GET', 'testimonies')).j.length, 0, 'not public until approved');
  const pend = (await adminC('GET', 'admin/testimonies')).j.find(t => t.status === 'pending'); assert.ok(pend);
  assert.equal((await s('GET', 'admin/testimonies')).s, 403, 'students cannot moderate');
  assert.equal((await adminC('POST', `admin/testimonies/${pend.id}/decide`, {status: 'approved'})).s, 200);
  const pub = (await client()('GET', 'testimonies')).j; assert.equal(pub.length, 1); assert.equal(pub[0].role_text, 'Usher'); assert.ok(!('user_id' in pub[0]), 'no private fields');
  assert.equal((await adminC('POST', 'admin/testimonies', {name: 'Pastor Sam', quote: 'My team now works with order and joy.'})).s, 200);
  assert.equal((await client()('GET', 'testimonies')).j.length, 2);
});

test('pace tracker, class leader and the weekly nudge', async () => {
  const {nudgeTick} = await import('../routes/growth.js');
  const s = await reg('Slow Starter', 'slow@example.org'); const {enr} = await enrollAndPay(s, P1.id);
  let c = (await s('GET', 'learn/courses')).j.find(x => x.id === enr); assert.equal(c.pace.state, 'on_track'); assert.equal(c.mentor, null);
  run("UPDATE enrollments SET activated=datetime('now','-90 days') WHERE id=?", enr);
  c = (await s('GET', 'learn/courses')).j.find(x => x.id === enr); assert.equal(c.pace.state, 'behind'); assert.ok(c.pace.gap >= 2);
  assert.equal(nudgeTick(), 1, 'one kind reminder goes out'); assert.equal(nudgeTick(), 0, 'and not again within the week');
  const sid = get('SELECT id FROM users WHERE email=?', 'slow@example.org').id;
  const late = (await adminC('GET', 'staff/behind')).j; assert.ok(late.some(x => x.user_id === sid));
  const me = (await adminC('GET', 'me')).j;
  assert.equal((await s('POST', `admin/enrollments/${enr}/mentor`, {mentor_id: me.id})).s, 403, 'students cannot assign');
  assert.equal((await adminC('POST', `admin/enrollments/${enr}/mentor`, {mentor_id: sid})).s, 400, 'a student cannot be a class leader');
  assert.equal((await adminC('POST', `admin/enrollments/${enr}/mentor`, {mentor_id: me.id})).s, 200);
  c = (await s('GET', 'learn/courses')).j.find(x => x.id === enr); assert.equal(c.mentor, me.name);
  assert.ok((await adminC('GET', 'staff/mentees')).j.some(x => x.user_id === sid));
  const st = (await adminC('GET', 'staff/students/' + sid)).j; assert.equal(st.enrollments[0].pace.state, 'behind'); assert.equal(st.enrollments[0].mentor, me.name);
});

test('badges are public for valid certificates only, and graduates see next steps', async () => {
  assert.equal((await client()('GET', 'badge/CWA-0000-NOPE')).s, 404);
  const s = await reg('Badge Holder', 'badge@example.org'); const {enr} = await enrollAndPay(s, P1.id);
  const uid = get('SELECT id FROM users WHERE email=?', 'badge@example.org').id;
  run("INSERT INTO certificates(enrollment_id,user_id,program_id,serial,issued,status) VALUES(?,?,?,?,?,'valid')", enr, uid, P1.id, 'CWA-2099-BADGE001', '2099-01-01');
  const b = await client()('GET', 'badge/CWA-2099-BADGE001.svg'); assert.equal(b.s, 200); assert.match(b.h.get('content-type'), /svg/); assert.match(b.j, /Badge Holder/); assert.ok(!/<script/i.test(b.j));
  run("UPDATE certificates SET status='revoked' WHERE serial='CWA-2099-BADGE001'");
  assert.equal((await client()('GET', 'badge/CWA-2099-BADGE001')).s, 404, 'revoked certificates have no badge');
  run("UPDATE enrollments SET status='completed' WHERE id=?", enr);
  const next = (await s('GET', 'learn/next')).j; assert.ok(Array.isArray(next));
  const stranger = await reg('New Person', 'newperson@example.org'); assert.deepEqual((await stranger('GET', 'learn/next')).j, []);
});

test('faculty lists only lecturers who wrote a bio, and posts have their own page', async () => {
  const lec = await adminC('POST', 'admin/lecturers', {name: 'Dr Example', email: 'dr.example@example.org', programs: [P1.id]}); assert.equal(lec.s, 200, JSON.stringify(lec.j));
  assert.ok(!(await client()('GET', 'faculty')).j.some(x => x.name === 'Dr Example'), 'no bio yet');
  run("UPDATE users SET bio='Taught church leadership for twenty years.' WHERE email='dr.example@example.org'");
  const f = (await client()('GET', 'faculty')).j.find(x => x.name === 'Dr Example'); assert.ok(f); assert.ok(!('email' in f), 'no email is shown');
  assert.ok(!(await client()('GET', 'faculty')).j.some(x => x.name === 'Admin'), 'admins are not listed');
  const post = (await client()('GET', 'posts')).j.posts[0]; assert.equal((await client()('GET', 'posts/' + post.id)).j.title, post.title);
  assert.equal((await client()('GET', 'posts/99999')).s, 404);
});


test('blog: the admin writes a draft, publishes it with a cover and a picture, readers see only published posts', async () => {
  const a = await adminLogin(), pub = client();
  const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b40000000049454e44ae426082', 'hex');
  const d = await a('POST', 'admin/posts', {title: 'Why we serve', body: 'First draft', status: 'draft'}); assert.equal(d.s, 200, JSON.stringify(d.j));
  assert.equal(d.j.slug, 'why-we-serve'); assert.equal(d.j.status, 'draft');
  assert.equal((await pub('GET', 'posts/why-we-serve')).s, 404, 'a draft is not public');
  assert.ok(!(await pub('GET', 'posts')).j.posts.some(x => x.slug === 'why-we-serve'));
  assert.equal((await pub('POST', 'admin/posts', {title: 'Hack', body: 'x'})).s, 401);
  const img = await a('PUT', 'admin/blog/images', undefined, {raw: PNG}); assert.equal(img.s, 200, JSON.stringify(img.j)); assert.match(img.j.url, /^\/api\/blog\/img\/img-[a-z0-9]+\.png$/);
  assert.equal((await a('PUT', 'admin/blog/images', undefined, {raw: Buffer.from('not a picture')})).s, 400);
  const body = `## A heading\n\nWe serve because **He** served. [Read more](https://example.com)\n\n![The team](${img.j.url})`;
  const u = await a('PUT', 'admin/posts/' + d.j.id, {title: 'Why we serve', body, status: 'published', excerpt: 'A short word on service.', author: 'Pastor Sam'}); assert.equal(u.s, 200, JSON.stringify(u.j));
  assert.equal((await a('PUT', `admin/posts/${d.j.id}/cover`, undefined, {raw: PNG})).s, 200);
  const l = (await pub('GET', 'posts')).j; const c = l.posts.find(x => x.slug === 'why-we-serve');
  assert.ok(c && c.cover && c.excerpt === 'A short word on service.' && c.author === 'Pastor Sam' && !('body' in c));
  const full = (await pub('GET', 'posts/why-we-serve')).j; assert.equal(full.body, body);
  assert.equal((await pub('GET', 'posts/' + d.j.id)).j.slug, 'why-we-serve', 'a post opens by its number too');
  const cv = await pub('GET', c.cover.slice(5), undefined, {buf: true}); assert.equal(cv.s, 200); assert.equal(cv.h.get('content-type'), 'image/png');
  assert.equal((await pub('GET', img.j.url.slice(5), undefined, {buf: true})).s, 200);
  assert.equal((await pub('GET', 'blog/img/..%2Facademy.db')).s, 404);
  // a second post with the same title gets its own address
  const d2 = await a('POST', 'admin/posts', {title: 'Why we serve', body: 'Again', status: 'published'}); assert.equal(d2.j.slug, 'why-we-serve-2');
  // the search-friendly page and the sitemap
  const page = await (await fetch(base + '/blog/why-we-serve')).text();
  assert.match(page, /<h2 id="a-heading">A heading<\/h2>/); assert.match(page, /<a href="https:\/\/example.com" target="_blank" rel="noopener">Read more<\/a>/); assert.match(page, /BlogPosting/); assert.match(page, /og:type" content="article"/);
  assert.match(await (await fetch(base + '/blog')).text(), /Why we serve/);
  assert.match(await (await fetch(base + '/sitemap.xml')).text(), /\/blog\/why-we-serve</);
  assert.equal((await fetch(base + '/blog/no-such-post')).status, 404);
  // back to draft hides it; delete removes it
  await a('PUT', 'admin/posts/' + d2.j.id, {title: 'Why we serve', body: 'Again', status: 'draft'});
  assert.equal((await pub('GET', 'posts/why-we-serve-2')).s, 404);
  assert.equal((await a('GET', 'admin/posts')).j.filter(x => x.title === 'Why we serve').length, 2);
  assert.equal((await a('DELETE', 'admin/posts/' + d2.j.id)).s, 200);
  assert.equal((await a('GET', 'admin/posts/' + d2.j.id)).s, 404);
});

test('a programme can be closed: no applications, a notice and a waiting list; opening it emails the list once', async () => {
  const a = await adminLogin(), pub = client();
  const paid = get('SELECT * FROM programs WHERE fee>0 AND active=1 ORDER BY pos,id LIMIT 1'), free = get('SELECT * FROM programs WHERE fee=0 AND active=1 ORDER BY pos,id LIMIT 1');
  assert.equal((await pub('PUT', `admin/programs/${paid.id}/admission`, {admission: 'waitlist'})).s, 401);
  assert.equal((await a('PUT', `admin/programs/${paid.id}/admission`, {admission: 'waitlist', closed_note: 'We open this in March.'})).s, 200);
  const listed = (await pub('GET', 'programs')).j.find(x => x.id === paid.id); assert.equal(listed.admission, 'waitlist'); assert.equal(listed.closed_note, 'We open this in March.');
  // nobody can apply, signed in or not
  const ap = await pub('POST', 'admissions/apply', {name: 'Wait Person', email: 'wait1@t.org', program_id: paid.id});
  assert.equal(ap.s, 403); assert.match(ap.j.error, /waiting list/);
  const st = await reg('Closed Applicant', 'closedapp@t.org'); run("UPDATE users SET email_verified=1 WHERE email='closedapp@t.org'");
  assert.equal((await apply(st, paid.id)).s, 403);
  // the waiting list
  assert.equal((await pub('POST', 'waitlist', {program_id: paid.id, name: 'Wait Person', email: 'wait1@t.org'})).s, 400, 'privacy consent is needed');
  assert.equal((await pub('POST', 'waitlist', {program_id: paid.id, name: 'Wait Person', email: 'Wait1@t.org', phone: '0801', country: 'Ghana', consent: true})).s, 200);
  assert.equal((await pub('POST', 'waitlist', {program_id: paid.id, name: 'Wait Person', email: 'wait1@t.org', consent: true})).s, 200, 'joining twice is fine');
  assert.equal((await pub('POST', 'waitlist', {program_id: paid.id, name: 'Second', email: 'wait2@t.org', consent: true})).s, 200);
  const row = (await a('GET', 'admin/waitlist')).j.find(x => x.id === paid.id); assert.equal(row.total, 2); assert.equal(row.waiting, 2);
  assert.equal((await a('GET', 'admin/waitlist/' + paid.id)).j.length, 2);
  const csv = await a('GET', `admin/waitlist/${paid.id}/csv`); assert.match(csv.j, /wait1@t\.org/); assert.match(csv.j, /Ghana/);
  assert.ok(get("SELECT 1 AS ok FROM mail_outbox WHERE to_email='wait1@t.org' AND subject LIKE 'You are on the waiting list%'"), 'a confirmation email');
  assert.equal((await a('POST', `admin/waitlist/${paid.id}/notify`, {})).s, 400, 'it must be open first');
  // the programme page looks as usual: the notice shows only after Apply
  assert.match(await (await fetch(base + '/p/' + paid.id)).text(), /Apply for this programme/);
  // open it again: one click emails the list, once
  await a('PUT', `admin/programs/${paid.id}/admission`, {admission: 'open'});
  assert.equal((await a('POST', `admin/waitlist/${paid.id}/notify`, {})).j.sent, 2);
  assert.equal((await a('POST', `admin/waitlist/${paid.id}/notify`, {})).j.sent, 0);
  assert.ok(get("SELECT 1 AS ok FROM mail_outbox WHERE to_email='wait2@t.org' AND subject LIKE 'Applications are open%'"));
  assert.deepEqual((await pub('POST', 'waitlist', {program_id: paid.id, name: 'Late', email: 'late@t.org', consent: true})).j, {open: true}, 'an open programme sends people to apply');
  assert.equal((await apply(st, paid.id)).s, 200, 'applications work again');
  // the free course can be paused the same way
  await a('PUT', `admin/programs/${free.id}/admission`, {admission: 'waitlist'});
  const fs1 = await st('POST', 'free/start', {}); assert.equal(fs1.s, 403); assert.match(fs1.j.error, /next session/);
  await a('PUT', `admin/programs/${free.id}/admission`, {admission: 'open'});
  assert.equal((await st('POST', 'free/start', {})).s, 200);
});

test('automatic approval is switched on or off per programme', async () => {
  const a = await adminLogin(), p = get("SELECT * FROM programs WHERE fee>0 AND active=1 AND prereq_id IS NULL AND require_docs=0 AND admission<>'waitlist' ORDER BY pos,id LIMIT 1");
  assert.ok(p, 'a simple programme to test with');
  assert.equal((await client()('PUT', `admin/programs/${p.id}/approval`, {auto: false})).s, 401);
  assert.equal((await a('PUT', `admin/programs/${p.id}/approval`, {auto: false})).s, 200);
  assert.equal((await a('GET', 'admin/waitlist')).j.find(x => x.id === p.id).auto_admit, 0);
  const s1 = await reg('Team Approved', 'teamappr@t.org'); run("UPDATE users SET email_verified=1 WHERE email='teamappr@t.org'");
  const r1 = await apply(s1, p.id); assert.equal(r1.s, 200, JSON.stringify(r1.j)); assert.equal(r1.j.status, 'submitted', 'waits for the team');
  assert.equal((await a('PUT', `admin/programs/${p.id}/approval`, {auto: true})).s, 200);
  const s2 = await reg('Auto Approved', 'autoappr@t.org'); run("UPDATE users SET email_verified=1 WHERE email='autoappr@t.org'");
  const r2 = await apply(s2, p.id); assert.equal(r2.s, 200, JSON.stringify(r2.j)); assert.equal(r2.j.status, 'approved', 'admitted at once');
});

test('search engines and AI assistants: feeds, llms.txt, plain text, robots, structured data and verification codes', async () => {
  const a = await adminLogin();
  const body = '## One\n\nText one.\n\n## Two\n\nText two.\n\n## Three\n\nSee [the programmes](/programmes).';
  const p = await a('POST', 'admin/posts', {title: 'Order in the house', body, status: 'published', excerpt: 'Why order matters.'}); assert.equal(p.s, 200, JSON.stringify(p.j));
  const get = async u => { const r = await fetch(base + u); return {s: r.status, t: await r.text(), type: r.headers.get('content-type')}; };
  const page = await get('/blog/order-in-the-house');
  assert.match(page.t, /In this article/); assert.match(page.t, /class=\"sharebox\"/); assert.match(page.t, /https:\/\/wa\.me\/\?text=Order%20in%20the%20house%20http/); assert.match(page.t, /src=\"\/share\.js\?v=/); assert.match(page.t, /<h2 id="two">Two<\/h2>/); assert.match(page.t, /"@graph"/); assert.match(page.t, /"wordCount":\d+/); assert.match(page.t, /BreadcrumbList/); assert.match(page.t, /article:published_time/);
  const md = await get('/blog/order-in-the-house.md'); assert.equal(md.s, 200); assert.match(md.type, /text\/markdown/); assert.match(md.t, /^# Order in the house/); assert.match(md.t, /\]\(http:\/\/[^)]+\/programmes\)/, 'links are made absolute');
  const rss = await get('/blog/rss.xml'); assert.match(rss.type, /rss\+xml/); assert.match(rss.t, /<title>Order in the house<\/title>/); assert.match(rss.t, /content:encoded/);
  const llms = await get('/llms.txt'); assert.match(llms.t, /^# Church Workers Academy/); assert.match(llms.t, /## Programmes\n- \[[^\]]+\]\(http[^)]+\/p\/\d+\)/); assert.match(llms.t, /\[Order in the house\]\(http[^)]+\/blog\/order-in-the-house\)/);
  const full = await get('/llms-full.txt'); assert.match(full.t, /Text two\./);
  const robots = (await get('/robots.txt')).t; assert.match(robots, /GPTBot/); assert.match(robots, /ClaudeBot/); assert.match(robots, /PerplexityBot/); assert.match(robots, /Sitemap: /); assert.match(robots, /Disallow: \/api\//);
  assert.match((await get('/sitemap.xml')).t, /order-in-the-house<\/loc><lastmod>/);
  const home = (await get('/')).t; assert.match(home, /<link rel="canonical" href="http/); assert.match(home, /application\/ld\+json/); assert.match(home, /EducationalOrganization/); assert.match(home, /<section class="pre"><h1>/); assert.ok(!home.includes('<noscript>'), 'the real words are in the page itself'); assert.match(home, /<nav id="nav"[^>]*><a href="\/info\/about"/); assert.match(home, /href="\/info\/privacy" data-h="#page\/privacy"/); assert.match(home, /\/blog\/order-in-the-house/);
  // verification codes: a whole pasted tag is reduced to its code, and the tag then appears on every page
  assert.equal((await client()('PUT', 'admin/seo', {google_verify: 'x'})).s, 401);
  const v = await a('PUT', 'admin/seo', {google_verify: '<meta name="google-site-verification" content="abc_DEF-123" />', bing_verify: 'B1C2D3"><script>'}); assert.equal(v.s, 200, JSON.stringify(v.j));
  assert.equal(v.j.google_verify, 'abc_DEF-123'); assert.equal(v.j.bing_verify, 'B1C2D3script');
  assert.match((await get('/blog')).t, /<meta name="google-site-verification" content="abc_DEF-123">/);
  assert.match((await get('/')).t, /<meta name="msvalidate.01" content="B1C2D3script">/);
  const k = (await a('GET', 'admin/seo')).j; assert.match(k.sitemap, /\/sitemap\.xml$/); assert.equal(k.live, false, 'nothing is sent to search engines from a test copy');
  await a('PUT', 'admin/seo', {google_verify: '', bing_verify: ''}); await a('DELETE', 'admin/posts/' + p.j.id);
});

test('graduation waits for the Student Rules, good standing and an accepted video review', async () => {
  const core = await import('../lib/core.js'), {tryIssue} = await import('../lib/domain.js');
  core.setSetting('require_rules', '1'); core.setSetting('require_video', '1');
  try {
    const s = await reg('Review Student', 'review@example.org'), other = await reg('Other Student', 'other-rv@example.org');
    const {enr} = await enrollAndPay(s, P1.id), a = await adminLogin();
    assert.ok(P1.fee > 0, 'the sample programme has a fee, so it needs a video review');
    // the rules are in the portal, and the dashboard asks for them
    const rules = (await s('GET', 'rules')).j; assert.match(rules.title, /Student Rules and Regulations/); assert.match(rules.body, /Your feedback on the programme/); assert.equal(rules.accepted_at, null);
    assert.equal((await s('GET', 'learn/dashboard')).j.rules_pending, true);
    assert.match(await (await fetch(base + '/info/student-rules')).text(), /Student Rules and Regulations/);
    // the review opens only after half the courses
    let rv = (await s('GET', 'review/' + enr)).j; assert.equal(rv.required, true); assert.equal(rv.open, false);
    const MP4 = Buffer.concat([Buffer.from('000000186674797069736f6d0000020069736f6d69736f32', 'hex'), Buffer.alloc(40 * 1024)]);
    assert.equal((await s('PUT', `review/${enr}?consent=1`, undefined, {raw: MP4})).s, 400);
    for (const m of all('SELECT id FROM modules WHERE program_id=?', P1.id)) run('INSERT OR IGNORE INTO progress(enrollment_id,module_id,done_at) VALUES(?,?,CURRENT_TIMESTAMP)', enr, m.id);
    assert.equal(tryIssue(enr), null, 'every course is done, but the rules and the review are not');
    const reqs = (await s('GET', 'learn/dashboard')).j.programmes.find(p => p.enrollment_id === enr).graduation.requirements;
    assert.ok(reqs.some(r => r.key === 'rules' && !r.met) && reqs.some(r => r.key === 'video' && !r.met && r.href === '#review/' + enr) && reqs.some(r => r.key === 'conduct' && r.met));
    // accepting the rules
    assert.equal((await s('POST', 'rules/accept', {agree: false})).s, 400);
    assert.equal((await s('POST', 'rules/accept', {agree: true})).s, 200);
    assert.ok((await s('GET', 'rules')).j.accepted_at); assert.equal((await s('GET', 'learn/dashboard')).j.rules_pending, false);
    // the video: only real videos, only the student's own enrolment
    assert.equal((await s('PUT', `review/${enr}?consent=1`, undefined, {raw: Buffer.alloc(40 * 1024, 1)})).s, 400);
    assert.equal((await other('PUT', `review/${enr}?consent=1`, undefined, {raw: MP4})).s, 404);
    // the Pastor's one line: asked by the student, confirmed on a page of the Pastor's own, and needed before the certificate
    core.setSetting('require_pastor', '1');
    try {
      const pr0 = (await s('GET', 'pastor/' + enr)).j; assert.equal(pr0.required, true); assert.equal(pr0.asked, false);
      assert.ok((await s('GET', 'learn/dashboard')).j.programmes.find(p => p.enrollment_id === enr).graduation.requirements.some(r => r.key === 'pastor' && !r.met && r.href === '#goodstanding/' + enr));
      const ask = (await s('POST', 'pastor/' + enr, {name: 'Pastor Ade', email: ''})).j; assert.match(ask.link, /#standing\/[0-9a-f]{32}$/); const key = ask.link.split('/').pop();
      assert.equal((await s('POST', 'good-standing/' + key, {name: 'Pastor Ade', confirm: true})).s, 403, 'a student cannot confirm for themself');
      assert.equal((await other('GET', 'good-standing/' + 'a'.repeat(32))).s, 404);
      const seen = (await other('GET', 'good-standing/' + key)).j; assert.ok(seen.student && seen.title && !seen.confirmed_at && !('email' in seen));
      assert.equal((await other('POST', 'good-standing/' + key, {name: 'Pastor Ade', line: 'Not yet.', confirm: false})).j.confirmed, false);
      assert.equal((await s('GET', 'pastor/' + enr)).j.confirmed_at, '');
      assert.equal((await other('POST', 'good-standing/' + key, {name: 'Pastor Ade', confirm: true})).j.confirmed, true);
      const pr1 = (await s('GET', 'pastor/' + enr)).j; assert.ok(pr1.confirmed_at); assert.equal(pr1.confirmed_by, 'Pastor Ade');
      assert.ok((await s('GET', 'learn/dashboard')).j.programmes.find(p => p.enrollment_id === enr).graduation.requirements.some(r => r.key === 'pastor' && r.met));
    } finally { core.setSetting('require_pastor', '0'); }
    // feedback may be written instead: in the student's own words, and a video sent later takes its place
    assert.equal((await s('POST', `review/${enr}/text`, {text: 'Good.', consent: false})).s, 400);
    const wr = await s('POST', `review/${enr}/text`, {text: Array(70).fill('word').join(' '), consent: false}); assert.equal(wr.s, 200, JSON.stringify(wr.j)); assert.equal(wr.j.review.status, 'submitted'); assert.equal(wr.j.review.has_file, false); assert.equal(wr.j.review.text.split(' ').length, 70);
    assert.match((await s('GET', 'learn/dashboard')).j.programmes.find(p => p.enrollment_id === enr).graduation.requirements.find(r => r.key === 'video').label, /Written feedback waiting/);
    const up = await s('PUT', `review/${enr}?consent=1`, undefined, {raw: MP4}); assert.equal(up.s, 200, JSON.stringify(up.j)); assert.equal(up.j.review.status, 'submitted'); assert.equal(up.j.review.consent, true);
    assert.equal(get('SELECT status FROM enrollments WHERE id=?', enr).status, 'active', 'a review waiting to be accepted does not graduate the student');
    const own = await s('GET', `review/${enr}/video`, undefined, {buf: true}); assert.equal(own.s, 200); assert.equal(own.h.get('content-type'), 'video/mp4');
    const part = await s('GET', `review/${enr}/video`, undefined, {buf: true, headers: {range: 'bytes=0-99'}}); assert.equal(part.s, 206); assert.equal(part.j.length, 100);
    assert.equal((await other('GET', `review/${enr}/video`)).s, 404);
    // the admin asks for a new one
    const list = (await a('GET', 'admin/reviews')).j, x = list.reviews.find(r => r.email === 'review@example.org'); assert.ok(x && x.status === 'submitted' && x.consent === 1);
    assert.equal((await s('POST', 'admin/reviews/' + x.id, {action: 'accept'})).s, 403);
    assert.equal((await a('POST', 'admin/reviews/' + x.id, {action: 'redo', note: ''})).s, 400);
    assert.equal((await a('POST', 'admin/reviews/' + x.id, {action: 'redo', note: 'We cannot hear you clearly.'})).s, 200);
    rv = (await s('GET', 'review/' + enr)).j; assert.equal(rv.review.status, 'redo'); assert.equal(rv.review.note, 'We cannot hear you clearly.');
    assert.equal((await s('PUT', `review/${enr}?consent=0`, undefined, {raw: MP4})).s, 200);
    // a conduct hold stops graduation even when the review is accepted; lifting it graduates the student
    assert.equal((await a('POST', `admin/enrollments/${enr}/hold`, {on: true, note: 'short'})).s, 400);
    assert.equal((await a('POST', `admin/enrollments/${enr}/hold`, {on: true, note: 'Please speak with the Dean about your forum posts.'})).s, 200);
    assert.equal((await a('POST', 'admin/reviews/' + x.id, {action: 'accept'})).s, 200);
    assert.equal(get('SELECT status FROM enrollments WHERE id=?', enr).status, 'active');
    assert.ok((await s('GET', 'learn/dashboard')).j.programmes.find(p => p.enrollment_id === enr).graduation.requirements.some(r => r.key === 'conduct' && !r.met));
    assert.equal((await a('POST', `admin/enrollments/${enr}/hold`, {on: false})).s, 200);
    assert.equal(get('SELECT status FROM enrollments WHERE id=?', enr).status, 'completed', 'the student graduates the moment the last requirement is met');
    assert.ok(get("SELECT serial FROM certificates WHERE enrollment_id=? AND status='valid'", enr));
    // the student keeps a copy; the admin can free space once the review is accepted
    const dl = await s('GET', `review/${enr}/video?dl=1`, undefined, {buf: true}); assert.equal(dl.s, 200); assert.match(dl.h.get('content-disposition'), /attachment; filename="Review Student - [^"]+ - \d{4}-\d{2}-\d{2}\.mp4"/);
    const ad = await a('GET', `admin/reviews/${x.id}/video?dl=1`, undefined, {buf: true}); assert.match(ad.h.get('content-disposition'), /filename="Review Student - /);
    const det = (await a('GET', 'admin/reviews')).j.reviews.find(r => r.id === x.id); assert.equal(det.name, 'Review Student'); assert.equal(det.church, 'Gracedale'); assert.equal(det.role, 'Usher'); assert.equal(det.pastor, 'Pastor Sam');
    const csv = await a('GET', 'admin/reviews.csv'); assert.equal(csv.s, 200); assert.match(csv.h.get('content-type'), /text\/csv/); assert.match(csv.j, /Student number/); assert.match(csv.j, /"Review Student"/); assert.match(csv.j, /"Gracedale"/);
    assert.equal((await s('GET', 'admin/reviews.csv')).s, 403);
    assert.equal((await s('GET', 'review/' + enr)).j.review.has_file, true);
    assert.equal((await s('POST', `admin/reviews/${x.id}/remove`, {})).s, 403);
    assert.equal((await a('POST', `admin/reviews/${x.id}/remove`, {})).s, 200);
    assert.equal((await s('GET', 'review/' + enr)).j.review.has_file, false); assert.equal((await s('GET', `review/${enr}/video`)).s, 404);
    assert.equal((await a('GET', 'admin/reviews?status=accepted')).j.on_server.n, 0);
    // the admin can reopen an accepted review; the graduate records again and the certificate stays valid
    assert.equal((await a('POST', 'admin/reviews/' + x.id, {action: 'redo', note: 'Wrong one here'})).s, 400, 'an accepted review is reopened, not sent back');
    assert.equal((await s('PUT', `review/${enr}?consent=0`, undefined, {raw: MP4})).s, 400, 'a graduate cannot send another video unasked');
    assert.equal((await a('POST', 'admin/reviews/' + x.id, {action: 'reopen', note: ''})).s, 400);
    assert.equal((await a('POST', 'admin/reviews/' + x.id, {action: 'reopen', note: 'The sound stops halfway.'})).s, 200);
    rv = (await s('GET', 'review/' + enr)).j; assert.equal(rv.can_record, true); assert.equal(rv.review.status, 'redo'); assert.equal(rv.review.note, 'The sound stops halfway.');
    assert.equal((await a('POST', 'admin/reviews/' + x.id, {action: 'reopen', note: 'Again please.'})).s, 400, 'only an accepted review can be reopened');
    // a student may record over and over until they get it right
    for (let i = 0; i < 7; i++) assert.equal((await s('PUT', `review/${enr}?consent=0`, undefined, {raw: MP4})).s, 200);
    // suggestions for improvement: the student sends, the admin reads
    assert.equal((await s('POST', 'suggestions', {body: 'short'})).s, 400);
    assert.equal((await s('POST', 'suggestions', {body: 'Please add audio versions of the lessons.'})).s, 200);
    assert.equal((await s('GET', 'suggestions')).j[0].status, 'new');
    assert.equal((await s('GET', 'admin/suggestions')).s, 403);
    const sg = (await a('GET', 'admin/suggestions?status=new')).j; assert.equal(sg.counts.new, 1); assert.equal(sg.items[0].name, 'Review Student'); assert.match(sg.items[0].body, /audio versions/);
    assert.equal((await a('POST', 'admin/suggestions/' + sg.items[0].id, {status: 'read'})).s, 200);
    assert.equal((await s('GET', 'suggestions')).j[0].status, 'read');
    assert.equal((await a('POST', 'suggestions', {body: 'An admin suggestion here.'})).s, 403);
    assert.equal((await a('POST', 'admin/reviews/' + x.id, {action: 'accept'})).s, 200);
    assert.equal(all("SELECT id FROM certificates WHERE enrollment_id=? AND status='valid'", enr).length, 1, 'the certificate stays valid and is not issued twice');
    assert.equal((await s('GET', 'review/' + enr)).j.can_record, false);
    // the admin picks accepted reviews to show on the public testimonies page, only with the student's consent
    assert.equal((await a('POST', `admin/reviews/${x.id}/publish`, {on: true})).s, 400, 'the last video was sent as private');
    run('UPDATE video_reviews SET consent=1 WHERE id=?', x.id);
    assert.equal((await s('POST', `admin/reviews/${x.id}/publish`, {on: true})).s, 403);
    assert.equal((await a('POST', `admin/reviews/${x.id}/publish`, {on: true})).s, 200);
    const pub = (await client()('GET', 'testimony-videos')).j; assert.equal(pub.length, 1); assert.equal(pub[0].name, 'Review Student'); assert.deepEqual(Object.keys(pub[0]).sort(), ['country', 'id', 'name'], 'only the name and country are public');
    assert.equal((await client()('GET', `testimony-videos/${x.id}/video`, undefined, {buf: true})).s, 200);
    assert.equal((await a('POST', `admin/reviews/${x.id}/remove`, {})).s, 400, 'take it off the page before removing it');
    assert.equal((await a('POST', `admin/reviews/${x.id}/publish`, {on: false})).s, 200);
    assert.equal((await client()('GET', 'testimony-videos')).j.length, 0); assert.equal((await client()('GET', `testimony-videos/${x.id}/video`)).s, 404);
    // a new version of the rules must be accepted again
    const v = (await a('PUT', 'admin/reviews-settings', {new_rules_version: true})).j; assert.equal(v.rules_version, 2);
    assert.equal((await s('GET', 'rules')).j.accepted_at, null);
  } finally { core.setSetting('require_rules', '0'); core.setSetting('require_video', '0'); core.setSetting('require_pastor', '0'); core.setSetting('rules_version', '1'); }
});

test('spam guard: robots are turned away from public forms, and automatic emails are limited', async () => {
  const {mailOk} = await import('../lib/core.js');
  const msg = {email: 'visitor@example.org', name: 'Visitor', body: 'Hello, I have a question about the programmes.'};
  // a robot that posts without the page, sends at once, or fills the hidden field
  assert.equal((await client()('POST', 'contact', msg, {headers: {'x-form-ms': 'none'}})).s, 400, 'no timing: not sent from the page');
  assert.equal((await client()('POST', 'contact', msg, {headers: {'x-form-ms': '300'}})).s, 400, 'too fast');
  assert.equal((await client()('POST', 'contact', msg, {headers: {'x-form-hp': '1'}})).s, 400, 'hidden field filled');
  assert.equal((await client()('POST', 'request-info', {...msg, consent: true}, {headers: {'x-form-ms': '100'}})).s, 400);
  assert.equal((await client()('POST', 'waitlist', {name: 'Visitor', email: 'w@example.org', program_id: 1, consent: true}, {headers: {'x-form-hp': '1'}})).s, 400);
  assert.equal((await client()('POST', 'register', {name: 'Robot', email: 'robot@example.org', password: 'password123', consent: true}, {headers: {'x-form-ms': '50'}})).s, 400);
  // a person gets through
  assert.equal((await client()('POST', 'contact', msg)).s, 200);
  // five automatic emails an hour to any one address: enough for a real person, too few for a flood
  for (let i = 0; i < 5; i++) assert.ok(mailOk(i % 2 ? 'Target@example.org' : 'target@example.org'), 'email ' + (i + 1));
  assert.equal(mailOk('target@example.org'), false, 'the sixth in an hour is not sent'); assert.equal(mailOk('someone-else@example.org'), true);
  // the trap and timing go only with forms; an unknown form age is treated as a person, so nobody real is turned away
  assert.equal((await client()('POST', 'contact', msg, {headers: {'x-form-ms': '600000'}})).s, 200);
});

test('author pages: byline links to a bio and a list of the author\'s posts', async () => {
  const pub = client();
  const mk = await adminC('POST', 'admin/posts', {title: 'Author page test post', body: 'Some words for the test.', status: 'published', author: 'Kevin Ashwe'});
  assert.equal(mk.s, 200, JSON.stringify(mk.j));
  const sv = await adminC('PUT', 'admin/authors/kevin-ashwe', {name: 'Kevin Ashwe', role: 'Founder', bio: 'Kevin trains **church workers**.'});
  assert.equal(sv.s, 200);
  assert.equal((await pub('PUT', 'admin/authors/kevin-ashwe', {name: 'X', bio: 'hack'})).s >= 400, true);
  const a = await pub('GET', 'authors/kevin-ashwe');
  assert.equal(a.j.name, 'Kevin Ashwe'); assert.equal(a.j.role, 'Founder'); assert.ok(a.j.posts.some(x => x.title === 'Author page test post'));
  assert.equal((await pub('GET', 'authors/nobody-here')).s, 404);
  const page = await (await fetch(base + '/blog/author/kevin-ashwe')).text();
  assert.match(page, /<h1>Kevin Ashwe<\/h1>/); assert.match(page, /<b>church workers<\/b>/); assert.match(page, /Author page test post/); assert.match(page, /ProfilePage/);
  const slug = a.j.posts.find(x => x.title === 'Author page test post').slug;
  const art = await (await fetch(base + '/blog/' + slug)).text();
  assert.match(art, /By <a href="\/blog\/author\/kevin-ashwe" rel="author">Kevin Ashwe<\/a>/);
  assert.match(await (await fetch(base + '/sitemap.xml')).text(), /\/blog\/author\/kevin-ashwe/);
  assert.equal((await fetch(base + '/blog/author/nobody-here')).status, 404);
});

test('blog sign-up: confirm by email, new posts are sent once, one-click stop', async () => {
  const pub = client(), mail = () => all('SELECT * FROM mail_outbox ORDER BY id DESC LIMIT 5');
  assert.equal((await pub('POST', 'subscribe', {email: 'not-an-email'})).s, 400);
  const r = await pub('POST', 'subscribe', {email: 'Reader@Example.org'}); assert.equal(r.s, 200, JSON.stringify(r.j)); assert.match(r.j.message, /Check your email/);
  const s = get("SELECT * FROM subscribers WHERE email='reader@example.org'"); assert.ok(s && !s.confirmed_at);
  assert.ok(mail().some(m => m.to_email === 'reader@example.org' && m.html.includes('/subscribe/confirm?t=' + s.token)));
  const conf = base + '/subscribe/confirm?t=' + s.token;
  assert.match(await (await fetch(conf)).text(), /Confirm your email/);
  assert.ok(!get('SELECT confirmed_at FROM subscribers WHERE id=?', s.id).confirmed_at); // a link scanner opening the page does not confirm
  assert.match(await (await fetch(conf, {method: 'POST'})).text(), /You are signed up/);
  assert.match(await (await fetch(base + '/subscribe/confirm?t=bad')).text(), /not valid/);
  assert.match((await pub('POST', 'subscribe', {email: 'reader@example.org'})).j.message, /already signed up/);
  // a new post goes out once, after 20 minutes
  const mk = await adminC('POST', 'admin/posts', {title: 'Sign-up test article', body: 'Words for readers.', status: 'published'}); assert.equal(mk.s, 200);
  const {mailNewPosts} = await import('../routes/blog.js');
  mailNewPosts(); assert.ok(!mail().some(m => m.subject === 'Sign-up test article'));
  run("UPDATE posts SET published_at=datetime('now','-30 minutes') WHERE id=?", mk.j.id);
  mailNewPosts(); mailNewPosts();
  const sent = all("SELECT * FROM mail_outbox WHERE subject='Sign-up test article'"); assert.equal(sent.length, 1);
  assert.equal(sent[0].unsub, base.replace(/127\.0\.0\.1:\d+/, x => x) && sent[0].unsub); assert.match(sent[0].unsub, /\/subscribe\/stop\?t=/); assert.match(sent[0].html, /Read the article/);
  // older posts were never sent
  assert.equal(all("SELECT id FROM mail_outbox WHERE subject='Welcome to Church Workers Academy'").length, 0);
  // one-click stop (what Gmail sends)
  const stop = await fetch(sent[0].unsub.replace(/^https?:\/\/[^/]+/, base), {method: 'POST'}); assert.match(await stop.text(), /No more article emails/);
  assert.ok(get('SELECT stopped_at FROM subscribers WHERE id=?', s.id).stopped_at);
  const cnt = await adminC('GET', 'admin/subscribers'); assert.equal(cnt.s, 200); assert.equal(cnt.j.stopped, 1);
  const page = await (await fetch(base + '/blog')).text(); assert.match(page, /data-subscribe/);
});

test('public pages for testimonies, faculty and contact; FAQ markup; share picture; no drafts', async () => {
  for (const [u, re] of [['/testimonies', /What students say/], ['/faculty', /<h1>Faculty<\/h1>/], ['/contact', /Contact us/]]) {
    const r = await fetch(base + u); assert.equal(r.status, 200, u); assert.match(await r.text(), re);
  }
  const sm = await (await fetch(base + '/sitemap.xml')).text(); for (const u of ['/testimonies', '/faculty', '/contact']) assert.ok(sm.includes(u + '</loc>'), u);
  const faq = await (await fetch(base + '/info/faq')).text(); assert.match(faq, /"@type":"FAQPage"/); assert.match(faq, /"@type":"Question"/);
  const home = await (await fetch(base + '/programmes')).text(); assert.match(home, /og:image" content="[^"]*\/img\/share\.png"/); assert.match(home, /summary_large_image/);
  assert.equal((await fetch(base + '/img/share.png')).status, 200);
  for (const x of all('SELECT slug,body FROM pages')) assert.ok(!/^(DRAFT|SAMPLE):/.test(x.body), x.slug);
  assert.match(get("SELECT body FROM pages WHERE slug='privacy'").body, /Visitor counts/);
});

test('the older visitor counts can still be read by the admin', async () => {
  run('DELETE FROM visits'); run("INSERT INTO visits(day,page,src,country,vid,n) VALUES(date('now'),'/programmes','google.com','','a',2)");
  const d = await adminC('GET', 'admin/visits?days=7'); assert.equal(d.s, 200); assert.equal(d.j.visitors, 1); assert.equal(d.j.views, 2);
  assert.equal((await client()('GET', 'admin/visits')).s >= 400, true);
});

test('shutdown', () => srv.close());
