// The Academy's own analytics, the search words from Google, and what search engines and AI assistants are given to read.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-an-')); process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'admin@example.org'; process.env.ADMIN_PASSWORD = 'Str0ng-Pass-77'; process.env.BASE_URL = 'https://academy.example';
delete process.env.SEED_SAMPLE;
const {start} = await import('../server.js'); const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port;
const {all, get, run} = await import('../lib/db.js');
const {sourceOf, countryOf, pageOf, deviceOf, report, dayOf} = await import('../lib/analytics.js');
const {adminPath, setSetting} = await import('../lib/core.js');
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
const see = (b, h = {}) => fetch(base + '/api/see', {method: 'POST', headers: {'content-type': 'application/json', 'x-cwa': '1', 'user-agent': UA, ...h}, body: JSON.stringify({w: 412, l: 'en-GB', ...b})});
let cookie = '';
const admin = async (m, p, b) => { const r = await fetch(base + '/api/' + p, {method: m, headers: {'content-type': 'application/json', 'x-cwa': '1', cookie}, body: b && JSON.stringify(b)}); return {s: r.status, j: await r.json()}; };
test('sign in', async () => { const r = await fetch(`${base}/api/a/${adminPath()}/login`, {method: 'POST', headers: {'content-type': 'application/json', 'x-cwa': '1'}, body: JSON.stringify({email: 'admin@example.org', password: 'Str0ng-Pass-77'})}); cookie = r.headers.get('set-cookie').split(';')[0]; assert.equal(r.status, 200); });

test('where a visit came from', () => {
  const f = (o, c, s, kw) => { const r = sourceOf({ua: UA, ...o}); assert.equal(r.chan, c, JSON.stringify(o)); assert.equal(r.src, s, JSON.stringify(o)); if (kw !== undefined) assert.equal(r.kw, kw); };
  f({ref: 'https://www.google.com/'}, 'Search engines', 'Google', ''); f({ref: 'https://www.google.com.ng/'}, 'Search engines', 'Google');
  f({ref: 'android-app://com.google.android.googlequicksearchbox/'}, 'Search engines', 'Google');
  f({ref: 'https://www.bing.com/search?q=church+ushers+course'}, 'Search engines', 'Bing', 'church ushers course');
  f({ref: 'https://chatgpt.com/'}, 'AI assistants', 'ChatGPT'); f({utm_source: 'chatgpt.com'}, 'AI assistants', 'ChatGPT'); f({ref: 'https://gemini.google.com/'}, 'AI assistants', 'Gemini'); f({ref: 'https://www.perplexity.ai/'}, 'AI assistants', 'Perplexity');
  f({ref: 'https://l.facebook.com/'}, 'Social and chat', 'Facebook'); f({utm_source: 'whatsapp'}, 'Social and chat', 'WhatsApp'); f({ref: 'https://t.co/x'}, 'Social and chat', 'X'); f({ref: 'https://t.me/x'}, 'Social and chat', 'Telegram');
  f({ref: 'https://mail.google.com/'}, 'Email', 'Email'); f({ref: 'android-app://com.google.android.gm/'}, 'Email', 'Email'); f({utm_source: 'google', utm_medium: 'cpc', utm_term: 'bible school'}, 'Paid ads', 'Google', 'bible school');
  f({utm_source: 'cwa_outreach'}, 'Messages to Churches', 'Our message to a Church'); f({ref: 'https://some-church.org/links'}, 'Other websites', 'some-church.org'); f({utm_source: 'flyer'}, 'Tagged links', 'flyer');
  f({}, 'Direct', 'Typed in, saved, or a private app'); f({ref: 'https://academy.example/blog'}, 'Direct', 'Typed in, saved, or a private app'); f({ua: UA + ' [FBAN/FB4A]'}, 'Social and chat', 'Facebook');
});
test('countries, pages and devices', () => {
  assert.equal(countryOf('Africa/Lagos'), 'Nigeria'); assert.equal(countryOf('Africa/Accra'), 'Ghana'); assert.equal(countryOf('Europe/London'), 'United Kingdom'); assert.equal(countryOf('America/New_York'), 'United States'); assert.equal(countryOf('Asia/Kolkata'), 'India'); assert.equal(countryOf('Africa/Nairobi'), 'Kenya'); assert.equal(countryOf('UTC'), ''); assert.equal(countryOf('<x>'), '');
  for (const [a, b] of [['/', '/'], ['/#', '/'], ['/#home', '/'], ['/#about', '/info/about'], ['/#programme/3', '/p/3'], ['/#post/a-b', '/blog/a-b'], ['/#page/faq', '/info/faq'], ['/#apply/2', '/#apply/2'], ['/#reset/SECRETTOKEN', '/#reset'], ['/#pastors/tok', '/#pastors'], ['/verify/CWA-1', '/verify'], ['/blog/x#part', '/blog/x'], ['/?utm_source=a#free', '/#free']]) assert.equal(pageOf(a), b, a);
  assert.deepEqual(deviceOf(UA, 412), {os: 'Android', dev: 'Phone', br: 'Chrome'});
});
test('a whole visit is joined together, step by step', async () => {
  await see({k: 'view', p: '/blog', n: 'a1', first: 1, r: 'https://www.google.com/', tz: 'Africa/Lagos'});
  await see({k: 'time', p: '/blog', n: 'a1', s: 40, d: 70, ms: 1200}); await see({k: 'time', p: '/blog', n: 'a1', s: 30, d: 60}); // an older message never lowers the time
  await see({k: 'view', p: '/#programme/1', n: 'a2'}); await see({k: 'click', p: '/#programme/1', n: 'a2', t: 'Apply for <b>admission'}); await see({k: 'click', p: '/#programme/1', n: 'a2', t: 'me@example.org'});
  await see({k: 'view', p: '/#apply/1', n: 'a3'}); await see({k: 'form', p: '/#apply/1', n: 'a3', t: 'apply'}); await see({k: 'form', p: '/#apply/1', n: 'a3', t: 'apply'}); await see({k: 'goal', p: '/#apply/1', n: 'a3', t: 'apply'}); await see({k: 'goal', n: 'a3', t: 'not-a-goal'});
  const v = all('SELECT * FROM an_visits'); assert.equal(v.length, 1);
  assert.equal(v[0].country, 'Nigeria'); assert.equal(v[0].src, 'Google'); assert.equal(v[0].views, 3); assert.equal(v[0].secs, 40); assert.equal(v[0].land, '/blog'); assert.equal(v[0].exit, '/#apply/1'); assert.equal(v[0].goals, ',apply,');
  const r = (await admin('GET', 'admin/analytics?days=7')).j;
  assert.equal(r.total.visits, 1); assert.equal(r.total.results, 1); assert.deepEqual(r.apply.map(x => x[1]), [1, 1, 1, 1, 1]); assert.equal(r.now.length, 1); assert.equal(r.before, null, 'no comparison before there is a full earlier period');
  const blog = r.pages.find(x => x.page === '/blog'); assert.equal(blog.secs, 40); assert.equal(blog.scroll, 70); assert.equal(blog.ms, 1200);
  assert.ok(r.clicks.some(x => x.label === 'Apply for b admission')); assert.ok(!JSON.stringify(r).includes('me@example.org'), 'an address is never kept');
  const s = (await admin('GET', 'admin/analytics/visit/' + v[0].id)).j.steps; assert.deepEqual(s.map(x => x.kind), ['view', 'view', 'click', 'click', 'view', 'form', 'goal']);
  assert.ok(!JSON.stringify(v).includes('127.0.0.1') && !JSON.stringify(v).includes('Pixel'), 'no address and no browser name that could point to a person');
});
test('a new source starts a new visit; robots, signed-in people and silence', async () => {
  await see({k: 'view', p: '/', n: 'b1', first: 1, r: 'https://l.facebook.com/', tz: 'Africa/Lagos'}); assert.equal(get('SELECT COUNT(*) AS n FROM an_visits').n, 2);
  for (const h of [{'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)'}, {'user-agent': 'curl/8'}, {cookie}]) await see({k: 'view', p: '/', n: 'c', first: 1}, h);
  await see({k: 'view', p: '/', n: 'c', first: 1, wd: 1}); assert.equal(get('SELECT COUNT(*) AS n FROM an_visits').n, 2);
  run('UPDATE an_visits SET last=last-?', 31 * 60e3); await see({k: 'view', p: '/', n: 'd1'}); assert.equal(get('SELECT COUNT(*) AS n FROM an_visits').n, 3, 'after 30 minutes of silence it is a new visit');
  assert.equal(report({days: 7}).total.visitors, 1); assert.equal(report({days: 7, chan: 'Social and chat'}).total.visits, 1); assert.equal(report({days: 7, page: '/blog'}).total.visits, 1); assert.equal(report({days: 7, country: 'Ghana'}).total.visits, 0);
});
test('search and AI robots are written down apart', async () => {
  for (const u of ['/blog', '/robots.txt', '/p/1', '/nowhere']) await fetch(base + u, {headers: {'user-agent': 'Mozilla/5.0 (compatible; ChatGPT-User/1.0; +https://openai.com/bot)'}});
  await fetch(base + '/style.css', {headers: {'user-agent': 'Googlebot/2.1'}});
  const r = (await admin('GET', 'admin/analytics?days=1')).j; assert.equal(r.bots.length, 1); assert.equal(r.bots[0].n, 4); assert.equal(r.bots[0].kind, 'ai-answer'); assert.ok(r.ai_pages.some(x => x.page === '/blog'));
});
test('only the admin sees it', async () => { for (const [m, p] of [['GET', 'admin/analytics'], ['GET', 'admin/analytics/visit/1'], ['PUT', 'admin/analytics/key'], ['POST', 'admin/analytics/refresh']]) assert.equal((await fetch(base + '/api/' + p, {method: m, headers: {'x-cwa': '1', 'content-type': 'application/json'}, body: m === 'GET' ? undefined : '{}'})).status, 401, p); });
test('the Google key: read only, locked away, never given back; words come in', async () => {
  const {privateKey, publicKey} = crypto.generateKeyPairSync('rsa', {modulusLength: 2048}), pem = privateKey.export({type: 'pkcs8', format: 'pem'}), real = globalThis.fetch, asked = []; let allowed = false;
  globalThis.fetch = async (u, o) => { u = String(u); if (u.startsWith(base)) return real(u, o); asked.push(u); const J = x => new Response(JSON.stringify(x), {headers: {'content-type': 'application/json'}});
    if (u.includes('oauth2')) { const jwt = o.body.get('assertion').split('.'), c = JSON.parse(Buffer.from(jwt[1], 'base64url')); assert.match(c.scope, /webmasters\.readonly$/); assert.ok(crypto.verify('RSA-SHA256', Buffer.from(jwt[0] + '.' + jwt[1]), publicKey, Buffer.from(jwt[2], 'base64url'))); return J({access_token: 't'}); }
    if (u.endsWith('/sites')) return J({siteEntry: allowed ? [{siteUrl: 'sc-domain:academy.example', permissionLevel: 'siteRestrictedUser'}] : []});
    const q = JSON.parse(o.body); if (q.inspectionUrl) return J({inspectionResult: {indexStatusResult: {verdict: q.inspectionUrl.endsWith('/blog') ? 'PASS' : 'NEUTRAL', coverageState: 'Crawled - currently not indexed'}}});
    const day = dayOf(Date.now() - 2 * 864e5); return J({rows: q.dimensions.length > 1 ? [{keys: [day, 'church ushers training', 'https://academy.example/blog', 'nga', 'MOBILE'], clicks: 3, impressions: 40, position: 7.5}] : [{keys: [day], clicks: 5, impressions: 60, position: 9}]}); };
  try {
    assert.equal((await admin('PUT', 'admin/analytics/key', {kind: 'google', value: 'hello'})).s, 400);
    const key = JSON.stringify({type: 'service_account', client_email: 'reader@x.iam.gserviceaccount.com', private_key: pem});
    let r = await admin('PUT', 'admin/analytics/key', {kind: 'google', value: key}); assert.equal(r.j.ok, false); assert.match(r.j.message, /not been added/);
    allowed = true; r = await admin('PUT', 'admin/analytics/key', {kind: 'google', value: key}); assert.equal(r.j.ok, true, JSON.stringify(r.j)); assert.equal(r.j.rows, 1);
    assert.equal((await admin('POST', 'admin/analytics/refresh', {})).s, 200);
    const a = (await admin('GET', 'admin/analytics?days=7')).j, all2 = JSON.stringify(a); assert.ok(!all2.includes('PRIVATE KEY')); assert.ok(!get("SELECT value FROM settings WHERE key='gsc_key'").value.includes('PRIVATE'));
    assert.equal(a.search.google_user, 'reader@x.iam.gserviceaccount.com'); assert.equal(a.search.words[0].name, 'church ushers training'); assert.equal(a.search.words[0].pos, 7.5); assert.equal(a.search.near.length, 1); assert.equal(a.search.total.clicks, 5); assert.equal(a.search.shown, 3);
    assert.equal(a.search.index.in, 1); assert.ok(a.search.index.checked > 20);
    await admin('PUT', 'admin/analytics/key', {kind: 'google', value: ''}); assert.equal((await admin('GET', 'admin/analytics')).j.search.google, false);
  } finally { globalThis.fetch = real; }
});
test('what search engines are given', async () => {
  const g = async u => { const r = await fetch(base + u); return {s: r.status, t: await r.text()}; };
  const no = await g('/this/does-not-exist'); assert.equal(no.s, 404); assert.match(no.t, /noindex/); assert.match(no.t, /data-nf="1"/);
  const free = get('SELECT id FROM programs WHERE fee=0 AND active=1').id; for (const u of ['/', '/programmes', '/llms.txt']) assert.ok((await g(u)).t.includes('/p/' + free), u);
  assert.match((await g('/p/' + free)).t, /Start the free course/);
  const p = (await g('/p/1')).t; assert.match(p, /"courseSchedule":\{"@type":"Schedule","repeatFrequency":"Daily","repeatCount":21\}/);
  assert.match((await g('/programmes')).t, /"@type":"ItemList"/);
  for (const u of ['/', '/programmes', '/info/about', '/info/faq', '/info/admissions', '/info/for-pastors', '/info/policies']) { const h = (await g(u)).t, t = /<title>([^<]*)/.exec(h)[1]; assert.ok(t.length >= 30 && t.length <= 75, t); assert.match(h, /src="\/track\.js\?v=/); }
  // the broken Google code that was saved is put right as the page is made
  setSetting('google_verify', 'google-site-verificationAbC_12-3'); assert.match((await g('/programmes')).t, /content="AbC_12-3"/); setSetting('google_verify', '');
  assert.match(get("SELECT body FROM pages WHERE slug='privacy'").body, /never what you type in them/);
});
test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
