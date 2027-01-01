// The lead finder: only the admin may use it, only contact details that are really on an opened page are kept, the same Church
// never comes twice, "Do not contact" is respected, and nothing is ever emailed.
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-lead-')); process.env.TRUST_PROXY = '1';
delete process.env.ANTHROPIC_API_KEY; delete process.env.LEADS_MODEL;
const {start} = await import('../server.js'), {get, all, run} = await import('../lib/db.js'), {adminPath, setSetting} = await import('../lib/core.js'), L = await import('../lib/leads.js'), W = await import('../lib/leadfind.js');
// no test goes out to the real internet
const gone = () => Promise.reject(Object.assign(new Error('x'), {code: 'ENOTFOUND'})); Object.assign(W.world, {mx: async h => h === 'dead.cm' ? gone() : [{exchange: 'mx.' + h}], a: gone, page: () => Promise.reject(new Error('off')), fetch: () => Promise.reject(new Error('off'))});
const until = async f => { for (let i = 0; i < 100 && !f(); i++) await new Promise(r => setTimeout(r, 20)); assert.ok(f()); };
const srv = await start(0), base = 'http://127.0.0.1:' + srv.address().port, real = globalThis.fetch;
let ip = 1;
function client() { let cookie = ''; const a = '10.77.0.' + ip++; return async (method, p, body) => { const r = await real(base + '/api/' + p, {method, headers: {'x-cwa': '1', 'x-form-ms': '60000', 'x-forwarded-for': a, 'content-type': 'application/json', ...(cookie ? {cookie} : {})}, body: body === undefined ? undefined : JSON.stringify(body)}); const m = /cwa=([^;]*)/.exec(r.headers.get('set-cookie') || ''); if (m) cookie = 'cwa=' + m[1]; return {s: r.status, j: await r.json()}; }; }
const admin = client(); assert.equal((await admin('POST', `a/${adminPath()}/login`, {email: 'admin@example.org', password: 'ChangeMe123!'})).s, 200);
after(() => { globalThis.fetch = real; srv.close(); setTimeout(() => process.exit(), 300).unref(); });
// the AI service, as it streams: the events are cut in the middle of a line on purpose
function sse(blocks, stop = 'end_turn', usage = {input_tokens: 1000, output_tokens: 500, server_tool_use: {web_search_requests: 2}}) {
  const ev = [{type: 'message_start', message: {usage: {input_tokens: 1000}}}];
  blocks.forEach((b, i) => { ev.push({type: 'content_block_start', index: i, content_block: b.type === 'text' ? {type: 'text', text: ''} : b.type === 'server_tool_use' ? {...b, input: {}} : b});
    if (b.type === 'text') for (const t of b.text.match(/[\s\S]{1,37}/g)) ev.push({type: 'content_block_delta', index: i, delta: {type: 'text_delta', text: t}});
    for (const c of b.citations || []) ev.push({type: 'content_block_delta', index: i, delta: {type: 'citations_delta', citation: c}});
    if (b.type === 'server_tool_use') ev.push({type: 'content_block_delta', index: i, delta: {type: 'input_json_delta', partial_json: JSON.stringify(b.input)}});
    ev.push({type: 'content_block_stop', index: i}); });
  ev.push({type: 'message_delta', delta: {stop_reason: stop}, usage}, {type: 'message_stop'});
  const bytes = new TextEncoder().encode(ev.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('')), cut = []; for (let i = 0; i < bytes.length; i += 101) cut.push(bytes.slice(i, i + 101));
  return new Response(new ReadableStream({start(c) { cut.forEach(x => c.enqueue(x)); c.close(); }}), {status: 200});
}
const page = (url, data) => ({type: 'web_fetch_tool_result', tool_use_id: 'x', content: {type: 'web_fetch_result', url, content: {type: 'document', source: {type: 'text', media_type: 'text/plain', data}}}});
const church = o => ({church: 'Grace church', pastor: 'Pastor Élie', city: 'Douala', country: 'Cameroon', email: '', phone: '', website: '', source_url: 'https://grace.cm/contact', about: '', ...o});
const list = a => ({type: 'text', text: 'Here they are. <leads>' + JSON.stringify(a) + '</leads>'});
const P1 = page('https://grace.cm/contact', 'Write to info@grace.cm or call 6 70 11 22 33. Choir and ushers.'), P2 = page('https://hope.cm/', 'Hope: office [at] hope.cm, +237 699 00 11 22');
const find = async (res, extra) => { const id = L.startSearch({query: 'Churches in Douala', country: 'Cameroon', city: 'Douala', ...extra}, 1), sent = []; let i = 0; process.env.ANTHROPIC_API_KEY = 'k'; try { const out = await L.runSearch(id, {fetchImpl: async (u, o) => { sent.push({u, b: JSON.parse(o.body), h: o.headers}); return res[i++]; }}); return {out, sent, row: get('SELECT * FROM lead_searches WHERE id=?', id)}; } finally { delete process.env.ANTHROPIC_API_KEY; } };

test('only the admin can open the leads', async () => {
  const s = client(); assert.equal((await s('GET', 'admin/leads')).s, 401);
  await s('POST', 'register', {name: 'A Student', email: 'ls@t.org', password: 'password123', consent: true});
  for (const [m, p] of [['GET', 'admin/leads'], ['POST', 'admin/leads/search'], ['GET', 'admin/leads/1'], ['GET', 'admin/leads/find'], ['GET', 'admin/leads/results'], ['GET', 'admin/leads/country'], ['GET', 'admin/leads/today'], ['POST', 'admin/leads/1/skip'], ['POST', 'admin/leads/country'], ['POST', 'admin/leads/1/learn'], ['POST', 'admin/leads/import'], ['POST', 'admin/leads/1/sent'], ['PUT', 'admin/leads/1/status']]) assert.equal((await s(m, p, m === 'GET' ? undefined : {})).s, 403, p);
});
test('a search goes on after a pause, and keeps only details that are on an opened page', async () => {
  const use = {type: 'server_tool_use', id: 'x', name: 'web_fetch', input: {url: 'https://grace.cm/contact'}};
  const {out, sent, row} = await find([sse([use, P1], 'pause_turn'), sse([P2, list([
    church({email: 'info@grace.cm', phone: '+237 6 70 11 22 33', website: 'https://www.grace.cm/', about: 'A church with a choir \u2014 and ushers.'}),
    church({church: 'Hope', email: 'office@hope.cm', phone: '+237 611 11 11 11', website: 'https://hope.cm', source_url: 'https://hope.cm/'}),
    church({church: 'Invented', email: 'hello@invented.cm', city: 'Buea'}), church({church: 'Part', email: 'fo@grace.cm', city: 'Limbe'}),
    church({church: 'No page', email: 'info@grace.cm', source_url: 'https://never-opened.cm/'})])])]);
  assert.equal(out.status, 'done', out.note); assert.equal(row.found, 2); assert.match(row.note, /^3 left out/);
  const [g, h] = all('SELECT * FROM leads ORDER BY id');
  assert.deepEqual([g.church, g.email, g.phone, g.status, g.origin], ['Grace Church', 'info@grace.cm', '+237 6 70 11 22 33', 'new', 'search']); assert.ok(!/\u2014/.test(g.about));
  assert.deepEqual([h.email, h.phone], ['office@hope.cm', ''], 'a phone number that is not on any page is dropped');
  assert.deepEqual(sent[1].b.messages[1].content[0], use, 'the paused answer goes back as it came'); assert.equal(sent[0].b.stream, true);
  assert.ok(L.spent() > 0.04 && L.spent() < 0.1, 'two rounds with two searches each are counted: ' + L.spent());
});
test('the same Church is not added twice, whatever its status, and a student is left out', async () => {
  run("UPDATE leads SET status='dnc' WHERE email='info@grace.cm'"); run("UPDATE leads SET status='removed' WHERE email='office@hope.cm'");
  const P3 = page('https://new.cm/', 'info@grace.cm ls@t.org new@new.cm 6 70 11 22 33');
  const {row} = await find([sse([P1, P2, P3, list([church({email: 'info@grace.cm'}), church({church: 'Other name', city: 'X', phone: '+237670112233'}), church({church: 'HOPE', email: 'new@new.cm', source_url: 'https://new.cm/'}), church({church: 'S', city: 'Y', email: 'ls@t.org', source_url: 'https://new.cm/'})])])]);
  assert.equal(row.found, 0); assert.equal(get('SELECT COUNT(*) n FROM leads').n, 2);
  assert.notEqual(L.siteKey('https://facebook.com/a'), L.siteKey('https://www.facebook.com/b')); assert.equal(L.siteKey('http://www.a.org/x'), L.siteKey('https://a.org'));
});
test('a search that fails says why and can be tried again', async () => {
  assert.match((await find([new Response('{"error":{"message":"Web search is not enabled for this organization"}}', {status: 400})])).row.note, /Console/);
  assert.equal((await find([sse([{type: 'text', text: 'Nothing'}])])).row.status, 'failed');
  assert.equal((await find([sse([list([])], 'refusal')])).row.status, 'failed');
  assert.match((await find([new Response('data: {"type":"message_start","message":{"usage":{}}}\n\n', {status: 200})])).row.note, /cut short/);
  run("INSERT INTO lead_searches(query,status) VALUES('left running','running')"); assert.ok(L.running()); L.tidySearches(); assert.ok(!L.running());
});
test('several cities wait in a queue, with a limit, and need a key only when AI is used', async () => {
  const q = {kind: 'web', what: 'Pentecostal Churches', country: 'KE', cities: 'Nairobi\nKisumu\nNairobi'}, P = 'admin/leads/search'; assert.equal((await admin('POST', P, q)).s, 400);
  process.env.ANTHROPIC_API_KEY = 'k';
  try {
    assert.equal((await admin('PUT', 'admin/leads/cap', {cap: 0})).s, 200); assert.equal((await admin('POST', P, q)).s, 402);
    assert.equal((await admin('PUT', 'admin/leads/cap', {cap: ''})).s, 400); await admin('PUT', 'admin/leads/cap', {cap: 20});
    assert.equal((await admin('POST', P, {...q, country: ''})).s, 400); assert.equal((await admin('POST', P, {...q, cities: ' '})).s, 400);
    let go, calls = 0; globalThis.fetch = () => { calls++; return new Promise(r => { go = r; }); };
    assert.equal((await admin('POST', P, q)).j.queued, 2); assert.equal((await admin('POST', P, q)).j.queued, 0, 'the same search is not put twice');
    const d = (await admin('GET', 'admin/leads/find')).j; assert.ok(d.busy); assert.deepEqual(d.searches.slice(0, 2).map(x => x.status), ['running', 'queued']); assert.equal(d.searches[0].query, 'Pentecostal Churches in Nairobi, Kenya'); assert.equal(d.countries[0][0], 'US'); assert.match(d.warnings.DE, /strict/);
    assert.equal((await admin('POST', 'admin/leads/stop', {})).j.stopped, 1); go(sse([list([])])); await until(() => !L.running()); assert.equal(calls, 1);
  } finally { delete process.env.ANTHROPIC_API_KEY; globalThis.fetch = real; }
});
test('a Pastor on LinkedIn is kept only when the profile is in the results, and never with a private address from it', async () => {
  const res = (url, title) => ({type: 'web_search_result', url, title}), li = s => 'https://www.linkedin.com/in/' + s;
  const hits = {type: 'web_search_tool_result', tool_use_id: 'x', content: [res('https://ke.linkedin.com/in/John-Otieno', 'John Otieno - Senior Pastor at River Church | LinkedIn'), res(li('mary-w'), 'Mary Wanjiru \u2013 Lead Pastor \u2013 Hill Church | LinkedIn'), res(li('sam'), 'Sam Kip - Pastor | LinkedIn')]};
  const site = page('https://river.ke/contact', 'River Church Nairobi. Write to office@river.ke'), lp = page(li('mary-w'), 'Mary mary.w@gmail.com');
  const o = {pastor: '', church: '', city: 'Nairobi', country: 'Kenya', email: '', phone: '', website: '', source_url: ''};
  const {row, sent} = await find([sse([hits, site, lp, list([{...o, pastor: 'Pastor John Otieno', church: 'River Church', profile: li('john-otieno'), email: 'office@river.ke', website: 'https://river.ke', source_url: 'https://river.ke/contact'}, {...o, pastor: 'Mary Wanjiru', church: 'Hill Church', profile: li('mary-w'), email: 'mary.w@gmail.com', source_url: li('mary-w')}, {...o, pastor: 'Wrong Name', church: 'X Church', profile: li('sam')}, {...o, pastor: 'Made Up', church: 'Y Church', profile: li('made-up')}])])], {kind: 'linkedin'});
  assert.equal(row.found, 2, row.note); assert.match(sent[0].b.system, /site:linkedin\.com\/in/); assert.equal(sent[0].b.model, 'claude-sonnet-5-6');
  const [j, m] = all("SELECT * FROM leads WHERE origin='linkedin' ORDER BY id"); assert.deepEqual([j.email, j.role, j.profile], ['office@river.ke', 'Senior Pastor at River Church', li('john-otieno')]); assert.deepEqual([m.email, m.source_url], ['', li('mary-w')]);
  assert.match(L.plainMessage(m).message, /public LinkedIn page/);
});
test('the free map list: contacts from the Church website, English only, known ones left out', async () => {
  const el = (id, tags) => ({type: 'node', id, tags}), en = '<p>' + 'We are a Church and you are welcome to join us in the work of the Lord with your family. '.repeat(5) + '</p>', de = '<p>' + 'Wir sind eine Kirche und das ist die Gemeinde mit der wir zu den Menschen gehen. '.repeat(6) + '</p>';
  const pages = {'https://ok.cm/': '<meta name="description" content="A Church &amp; a family">' + en + '<a href="/contact-us">c</a>', 'https://ok.cm/contact-us': 'mail <a href="mailto:hello@ok.cm">x</a> studio@designer.com <a href="tel:+237 699 88 77 66">t</a>', 'https://de.cm/': de + 'info@de.cm', 'https://closed.cm/': en + 'info@closed.cm', 'https://closed.cm/robots.txt': 'User-agent: *\nDisallow: /\n'}, was = {...W.world}, asked = [];
  W.world.page = async u => { if (pages[u] === undefined) throw new Error('404'); return {url: u, body: pages[u]}; };
  W.world.fetch = async (u, o) => { if (/overpass-api/.test(u)) throw new Error('down'); asked.push(o && o.body); return Response.json(/nominatim/.test(u) ? [{osm_type: 'relation', osm_id: 12, boundingbox: ['4', '4.2', '9.6', '9.9']}] : {elements: [el(1, {name: 'Ok church', website: 'ok.cm'}), el(2, {name: 'Kirche', website: 'https://de.cm'}), el(3, {name: 'Closed', website: 'https://closed.cm'}), el(4, {name: 'Phone church', phone: '+237 611 22 33 44; +1'}), el(5, {name: 'Grace', website: 'https://grace.cm'})]}); };
  try { const {row} = await find([], {kind: 'map'}); assert.equal(row.status, 'done', row.note); assert.equal(row.found, 1); assert.match(row.note, /^4 left out/); } finally { Object.assign(W.world, was); }
  assert.match(decodeURIComponent(asked[1]), /area\(3600000012\)/);
  const l = get("SELECT * FROM leads WHERE church='Ok Church'"); assert.deepEqual([l.email, l.phone, l.about, l.source_url], ['hello@ok.cm', '+237 699 88 77 66', 'A Church & a family', 'https://ok.cm/contact-us']);
});
test('only public addresses are ever opened', async () => {
  for (const ip of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '192.168.1.1', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fe80::1', 'fd00::1', '2002:7f00:1::']) assert.equal(W.isPublic(ip), false, ip);
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.equal(W.isPublic(ip), true, ip);
  for (const u of ['http://127.0.0.1/', 'http://[::1]/', 'http://localhost/', 'file:///etc/passwd', 'http://a.org:8080/', 'http://2130706433/', 'http://localhost.localdomain/']) await assert.rejects(W.safeGet(u), undefined, u);
});
test('an uploaded list: columns, repeats, students, and addresses that cannot receive mail', async () => {
  const csv = '\uFEFFname,title,church_name,country,email,linkedin_bio\r\n"Pastor Obed, Jr",Senior Pastor,Vine Church,USA,obed@vine.cm,"He said ""serve"".\nTwo lines"\r\nObed Again,,Vine 2,USA,OBED@vine.cm,\r\nA Student,,S Church,USA,ls@t.org,\r\n,,,,x@y.cm,\r\nDead Mail,Pastor,Dead Church,UK,a@dead.cm,\r\nFree Mail,Pastor,Free Church,Kenya,free@gmail.com,\r\n';
  assert.equal((await admin('POST', 'admin/leads/import', {csv, source: ''})).s, 400); assert.equal((await admin('POST', 'admin/leads/import', {csv: 'a,b\n1,2', source: 'A conference'})).s, 400);
  const r = await admin('POST', 'admin/leads/import', {csv, source: 'A conference'}); assert.deepEqual([r.j.added, r.j.skipped], [3, 3]);
  await until(() => get("SELECT email_ok FROM leads WHERE email='a@dead.cm'").email_ok === 'bad'); const o = get("SELECT * FROM leads WHERE email='obed@vine.cm'");
  assert.deepEqual([o.pastor, o.country, o.role, o.about, o.email_ok], ['Pastor Obed, Jr', 'United States', 'Senior Pastor', 'He said "serve". Two lines', 'ok']); assert.ok(!/found your/.test(L.plainMessage(o).message));
  assert.equal((await admin('GET', 'admin/leads/' + get("SELECT id FROM leads WHERE email='free@gmail.com'").id)).j.lead.personal, true);
  assert.equal(W.parseCsv('a;b\n1;"x;y"')[1][1], 'x;y');
});
test('first message, one reminder after six days, then a link request only for a warm Church', async () => {
  const id = (await admin('POST', 'admin/leads', {church: 'Cedar Church', pastor: 'Pastor Joy', email: 'joy@cedar.cm', country: 'Canada'})).j.id, G = async () => (await admin('GET', 'admin/leads/' + id)).j, W2 = b => admin('POST', `admin/leads/${id}/write`, b);
  const d = await G(); assert.match(d.programs[0].title, /Introduction to Serving/, 'the free course is offered first'); assert.match(d.lead.warn, /Canada has strict/);
  assert.equal((await W2({stage: 'invite'})).s, 409); await W2({program_id: d.programs[0].id});
  let l = (await G()).lead; assert.match(l.message, /free course/); assert.match(l.message, /It takes 7 days/); assert.match(l.message, /\/go\/[\w-]{8}$/); assert.ok(!/volunteer page/.test(l.message));
  const token = get('SELECT token FROM leads WHERE id=?', id).token, open = ua => real(`${base}/go/${token}`, {redirect: 'manual', headers: {'user-agent': ua, 'x-forwarded-for': '10.9.9.9'}});
  assert.equal((await open('WhatsApp/2.1')).status, 302); assert.equal(get('SELECT clicks FROM leads WHERE id=?', id).clicks, 0, 'a link preview is not a visit');
  const g = await open('Mozilla/5.0 (iPhone)'); assert.equal(g.headers.get('location'), `/?utm_source=cwa_outreach&utm_medium=message&utm_campaign=free_course#pastors/${token}`); assert.equal(get('SELECT clicks FROM leads WHERE id=?', id).clicks, 1);
  assert.equal((await real(`${base}/go/AAAAAAAA`, {redirect: 'manual'})).headers.get('location'), '/');
  assert.equal((await admin('POST', `admin/leads/${id}/sent`, {})).s, 200); l = (await G()).lead; assert.deepEqual([l.status, l.message, l.sent.length], ['contacted', '', 1]); assert.ok(l.follow_on);
  const due = async () => (await admin('GET', 'admin/leads?status=due')).j.leads.some(x => x.id === id); assert.equal(await due(), false);
  run('UPDATE leads SET contacted_at=? WHERE id=?', new Date(Date.now() - 7 * 86400e3).toISOString(), id); assert.equal(await due(), true); assert.match((await G()).lead.message, /short reminder/);
  await admin('PUT', `admin/leads/${id}/status`, {status: 'replied'}); assert.equal((await G()).lead.message, '', 'an answer cancels the reminder'); assert.equal(await due(), false);
  assert.equal((await W2({stage: 'invite'})).s, 200); l = (await G()).lead; assert.match(l.message, /volunteer page/); assert.ok(!/\/go\//.test(l.message));
  run("UPDATE leads SET status='contacted',message='',stage='first' WHERE id=?", id); await due(); await admin('POST', `admin/leads/${id}/sent`, {}); await due(); assert.equal((await G()).lead.message, '', 'only one reminder');
});
test('a worker who registers from a Church marks it Enrolled; the same name alone is only a hint', async () => {
  const s = client(); await s('POST', 'register', {name: 'A Worker', email: 'worker@cedar.cm', password: 'password123', consent: true}); await client()('POST', 'register', {name: 'B Worker', email: 'b@else.org', password: 'password123', consent: true}); run("UPDATE users SET church='Vine church' WHERE email='b@else.org'");
  const x = (await admin('GET', 'admin/leads?status=enrolled')).j.leads; assert.deepEqual(x.map(l => [l.church, l.workers]), [['Cedar Church', 1]]);
  const v = (await admin('GET', 'admin/leads/' + get("SELECT id FROM leads WHERE church='Vine Church'").id)).j.lead; assert.deepEqual([v.status, v.maybe], ['new', true]);
  const all9 = (await admin('GET', 'admin/leads/results?nine=1')).j.results, every = (await admin('GET', 'admin/leads/results')).j.results; assert.ok(every.found > all9.found && all9.enrolled === 1 && all9.opened === 1 && every.bad === 1);
});
test('a whole country: the list is kept apart, and the next few are added with what their website says', async () => {
  const {churchOf} = await import('../lib/churchrow.js'), pl = (o, c = 'christian_place_of_worship') => ({names: {primary: 'Hope Church'}, basic_category: c, taxonomy: {hierarchy: [c]}, confidence: 0.9, addresses: [{country: 'UG', locality: 'Kampala'}], emails: ['Hi@hope.ug'], ...o});
  assert.deepEqual([churchOf(pl(), 'UG').email, churchOf(pl(), 'KE'), churchOf(pl({names: {primary: 'Hope Church School'}}), 'UG'), churchOf(pl({}, 'muslim_place_of_worship'), 'UG'), churchOf(pl({emails: null}), 'UG'), churchOf(pl({operating_status: 'permanently_closed'}), 'UG')], ['hi@hope.ug', null, null, null, null, null]);
  assert.equal(churchOf(pl({names: {primary: 'Mercy Ministries'}}, 'religious_organization'), 'UG').kind, 'Other'); assert.equal(churchOf(pl({names: {primary: 'Kampala Baptist Church'}}), 'UG').kind, 'Baptist');
  const row = (name, o) => ({name, city: 'Kampala', kind: 'Other', email: '', phone: '', website: '', social: '', ...o}), was = {...W.world}, en = 'We are a Church and you are welcome to join us in the work of the Lord with your family. '.repeat(5);
  W.world.country = async (code, on) => { on({rows: [row('Alpha church', {email: 'a@alpha.ug', website: 'https://alpha.ug'}), row('Alpha copy', {email: 'a@alpha.ug'}), row('Dead site', {phone: '+256 700 111 222', website: 'https://dead.ug'}), row('Mail only', {email: 'm@mail.ug', city: 'Gulu'}), row('Page only', {email: 'p@page.ug', social: 'https://www.facebook.com/pageonly'})]}); on({rows: [1, 2, 3, 4].map(i => row('Branch ' + i, {phone: '+256 700 000 00' + i, website: 'https://denomination.org/' + i}))}); };
  W.world.page = async u => { if (u !== 'https://alpha.ug/') throw new Error('404'); return {url: u, body: '<meta name="description" content="A Church with a choir">' + en}; };
  const P = 'admin/leads/country', go = async b => { const r = await admin('POST', P, {country: 'UG', ...b}); if (r.s === 200) await until(() => !L.running() && !L.waiting()); return r.s; };
  try {
    assert.equal(await go({}), 200); let d = (await admin('GET', P + '?country=UG')).j.list; assert.deepEqual([d.total, d.site, d.left, d.social], [8, 2, 2, 1], 'one address is one Church, and a shared website is not its own'); assert.equal(get("SELECT COUNT(*) n FROM leads WHERE origin='list'").n, 0);
    assert.equal(await go({what: 'add', n: 10}), 200); const l = all("SELECT * FROM leads WHERE origin='list'"); assert.deepEqual(l.map(x => [x.church, x.about, x.country]), [['Alpha Church', 'A Church with a choir', 'Uganda']]); assert.match(l[0].page, /welcome to join/); assert.match(L.plainMessage(l[0]).message, /public list of Churches/);
    assert.equal(await go({what: 'add', n: 10}), 400, 'none left with a website'); assert.equal(await go({what: 'add', need: 'email', city: 'Gulu'}), 200); assert.ok(get("SELECT 1 ok FROM leads WHERE email='m@mail.ug'"));
    assert.equal(await go({what: 'add', need: 'social'}), 200); assert.equal(get("SELECT source_url u FROM leads WHERE email='p@page.ug'").u, 'https://www.facebook.com/pageonly');
    // all at once: no website is read, the ones already known are left out, and a website in another language takes its Church away again later
    let read = 0; W.world.page = async u => { read++; if (!/all1/.test(u)) throw new Error('404'); return {url: u, body: '<p>' + 'Wir sind eine Kirche und das ist die Gemeinde mit der wir zu den Menschen gehen. '.repeat(6)}; };
    W.world.country = async (code, on) => on({rows: [...Array(700)].map((_, i) => row('All Church ' + i, {email: `o@all${i}.ug`, website: `https://all${i}.ug`})).concat(row('Alpha church', {email: 'a@alpha.ug', website: 'https://alpha.ug'}), row('No mail', {website: 'https://nomail.ug'}))});
    await go({}); d = (await admin('GET', P + '?country=UG')).j.list; assert.deepEqual([d.left, d.ready], [702, 701]); assert.equal(await go({what: 'add', n: 'all'}), 200); assert.equal(read, 0);
    assert.equal(get("SELECT COUNT(*) n FROM leads WHERE church LIKE 'All Church %' AND email_ok<>''").n, 700); const sr = get('SELECT * FROM lead_searches ORDER BY id DESC LIMIT 1'); assert.deepEqual([sr.status, sr.found, sr.note], ['done', 700, '1 left out: already known.']); assert.equal(await go({what: 'add', n: 'all'}), 400);
    const de = get("SELECT * FROM leads WHERE church='All Church 1'"); assert.equal(await L.learnAbout(de, {auto: true}), 'other'); assert.equal(get('SELECT status s FROM leads WHERE id=?', de.id).s, 'removed'); run("DELETE FROM leads WHERE church LIKE 'All Church %'");
    W.world.country = async () => { throw new Error('The country list could not be read just now'); }; await go({}); assert.ok((await admin('GET', P + '?country=UG')).j.list.total > 0, 'a failed refresh keeps the old list');
  } finally { Object.assign(W.world, was); }
});
test('finding out about a Church: only facts proven on a page about this very Church', async () => {
  const mk = o => get('SELECT * FROM leads WHERE id=?', L.addLead({church: 'River of Joy', city: 'Accra', country: 'Ghana', phone: '+233 20 111 2233', ...o}, 'list')), go = async (l, facts, pages) => { process.env.ANTHROPIC_API_KEY = 'k'; try { return await L.learnAbout(l, {fetchImpl: async () => sse([...pages, {type: 'text', text: '<facts>' + JSON.stringify({pastor: 'Pastor Esi Mensah', facts}) + '</facts>'}])}); } finally { delete process.env.ANTHROPIC_API_KEY; } };
  const good = page('https://news.gh/river', 'River of Joy in Accra, led by Pastor Esi Mensah, has a large youth choir that sings every Sunday.'), other = page('https://x.org/river', 'River of Joy in London runs a food bank for the whole town.'), F = (fact, quote, url) => ({fact, quote, url});
  const a = mk(); assert.equal(await go(a, [F('They have a youth choir.', 'has a large youth choir', 'https://news.gh/river'), F('They run a food bank.', 'runs a food bank for the whole town', 'https://x.org/river'), F('They have a school.', 'has a famous Bible school', 'https://news.gh/river')], [good, other]), 'ai');
  const r = get('SELECT * FROM leads WHERE id=?', a.id); assert.deepEqual([r.about, r.pastor, r.facts_url], ['They have a youth choir.', 'Pastor Esi Mensah', 'https://news.gh/river']);
  const b = mk({church: 'River of Joy', city: 'Kumasi', phone: '+233 20 999 8877'}); assert.equal(await go(b, [F('x', 'has a large youth choir', 'https://news.gh/river')], [good]), 'none', 'the same name in another city is another Church'); assert.equal(get('SELECT about FROM leads WHERE id=?', b.id).about, '');
  assert.equal(await L.learnAbout(b), 'none', 'no key, no search');
});
test('a Church with only a Facebook page: what search results openly show is used, and the page is never opened', async () => {
  const fb = 'https://www.facebook.com/RiverOfJoyKumasi', hit = (url, title) => ({type: 'web_search_tool_result', tool_use_id: 'x', content: [{type: 'web_search_result', url, title}]}), cite = (url, cited_text) => ({type: 'text', text: 'Found. ', citations: [{type: 'web_search_result_location', url, title: 't', cited_text}]}), now = l => get('SELECT * FROM leads WHERE id=?', l.id);
  const mk = o => now({id: L.addLead({church: 'River of Joy', city: 'Kumasi', country: 'Ghana', email: 'joy@river.gh', source_url: fb, ...o}, 'list')}); let sent = [];
  const go = async (l, x, blocks, opt) => { process.env.ANTHROPIC_API_KEY = 'k'; try { return await L.learnAbout(l, {fetchImpl: async (u, o) => { sent.push(JSON.parse(o.body)); return sse([...blocks, {type: 'text', text: '<facts>' + JSON.stringify({pastor: '', facts: [], ...x}) + '</facts>'}]); }, ...opt}); } finally { delete process.env.ANTHROPIC_API_KEY; } };
  const a = mk(); assert.equal(await go(a, {pastor: 'Rev. Esi Mensah', facts: [{fact: 'They hold a youth camp each year.', quote: 'our yearly youth camp', url: fb + '/about'}]}, [hit(fb + '/about', 'River of Joy | Kumasi'), cite(fb + '/about', 'Join Rev. Esi Mensah and the youth at our yearly youth camp')]), 'ai');
  assert.deepEqual([now(a).pastor, now(a).pastor_url, now(a).about, now(a).facts_url], ['Rev. Esi Mensah', fb + '/about', 'They hold a youth camp each year.', fb + '/about']); assert.ok(now(a).looked_at);
  assert.ok(['facebook.com', 'linkedin.com', 'instagram.com'].every(d => sent[0].tools[1].blocked_domains.includes(d)), 'these pages are not opened');
  const li = 'https://gh.linkedin.com/in/kofi-asante', c = mk(); await go(c, {pastor: 'Kofi Asante'}, [hit(li, 'Kofi Asante - Senior Pastor at River of Joy, Kumasi | LinkedIn')]); assert.deepEqual([now(c).pastor, now(c).about], ['Pastor Kofi Asante', '']);
  for (const [who, title] of [['Kofi Asante', 'Kofi Asante - Senior Pastor at River of Joy, London | LinkedIn'], ['Kofi Asante', 'Kofi Asante - Associate Pastor at River of Joy, Kumasi | LinkedIn'], ['Made Up', 'Kofi Asante - Senior Pastor at River of Joy, Kumasi | LinkedIn']]) { const d = mk(); assert.equal(await go(d, {pastor: who, facts: [{fact: 'x', quote: 'words the AI made up', url: li}]}, [hit(li, title)]), 'none'); assert.equal(now(d).pastor, ''); }
  const s = L.spent(), e = mk(); run("INSERT INTO settings(key,value) VALUES('leads_cap',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", String(s * 1.1)); sent = []; assert.equal(await go(e, {}, [], {auto: true}), 'none'); assert.equal(sent.length, 0, 'the last part of the money is kept for the messages'); run("DELETE FROM settings WHERE key='leads_cap'");
});
test('words the admin pastes: only what they really say is kept, and the message is written again', async () => {
  const id = L.addLead({church: 'Paste Chapel', city: 'Accra', country: 'Ghana', email: 'p@paste.gh'}, 'list'), P = `admin/leads/${id}/paste`, real = globalThis.fetch; assert.equal((await admin('POST', P, {words: 'Our Senior Pastor is Yaw Boateng'})).s, 400, 'it needs the AI key');
  process.env.ANTHROPIC_API_KEY = 'k'; globalThis.fetch = async (u, o) => !/anthropic/.test(u) ? real(u, o) : sse([{type: 'text', text: JSON.stringify(/"words"/.test(JSON.parse(o.body).messages[0].content) ? {pastor: 'Pastor Yaw Boateng', facts: [{fact: 'They have a choir.', quote: 'our choir sings'}, {fact: 'They have a school.', quote: 'our big school'}]} : {subject: 'A word for you', message: 'Dear Pastor Yaw Boateng,\n\nHello.'})}]);
  try { const r = await admin('POST', P, {words: 'Our Senior Pastor is Pastor Yaw Boateng and our choir sings on Sunday'}); assert.deepEqual([r.s, r.j.facts, r.j.pastor], [200, 1, true]); } finally { globalThis.fetch = real; delete process.env.ANTHROPIC_API_KEY; }
  const l = get('SELECT * FROM leads WHERE id=?', id); assert.deepEqual([l.pastor, l.about], ['Pastor Yaw Boateng', 'They have a choir.']); assert.match(l.message, /^Dear Pastor Yaw Boateng/);
});
test('details are deleted twelve months after the last message, as the Privacy Policy says', async () => {
  const old = new Date(Date.now() - 370 * 86400e3).toISOString(), mk = (n, set) => { const id = L.addLead({church: n, email: n + '@old.ug'}, 'list'); run(`UPDATE leads SET created=? WHERE id=?`, old, id); if (set) set(id); return id; }, there = id => !!get('SELECT 1 ok FROM leads WHERE id=?', id);
  const a = mk('a'), b = mk('b', id => run("UPDATE leads SET status='contacted',contacted_at=? WHERE id=?", old, id)), c = mk('c', id => run("UPDATE leads SET status='contacted',contacted_at=?,followed_at=? WHERE id=?", old, new Date().toISOString(), id)), d = mk('d', id => run("UPDATE leads SET status='replied' WHERE id=?", id)), e = mk('e', id => run("UPDATE leads SET status='dnc' WHERE id=?", id));
  L.forgetOld(); assert.deepEqual([a, b, c, d, e].map(there), [false, false, true, true, true]);
  const body = get("SELECT body FROM pages WHERE slug='privacy'").body; assert.equal(body.split('## Churches and Pastors we contact').length, 2); assert.ok(body.indexOf('## Churches and Pastors we contact') < body.indexOf('## Who can see it')); assert.match(body, /12 months after our last message/);
});
test('the Pastor’s name: free when it is clear, the AI only when it is not, and never a guess', async () => {
  const was = {...W.world}, en = '<p>' + 'We are a Church and you are welcome to join us in the work of the Lord with your family. '.repeat(5) + '</p>', body = {'https://clear.gh/': '<h3>Rev. Kofi Asante</h3><p>Senior Pastor</p>' + en, 'https://unclear.gh/': '<h3>Ama Owusu</h3><p>Senior Pastor</p>' + en, 'https://rccg-x.gh/': '<h3>Senior Pastor &amp; General Overseer, Global</h3><p>Pastor Big Name</p>' + en};
  W.world.page = async u => { if (!body[u]) throw new Error('404'); return {url: u, body: body[u]}; };
  const mk = (n, o) => get('SELECT * FROM leads WHERE id=?', L.addLead({church: n, country: 'Ghana', email: n + '@x.gh', website: `https://${n}.gh/`, ...o}, 'list')), now = l => get('SELECT * FROM leads WHERE id=?', l.id); let calls = 0;
  const ai = async (l, x) => { process.env.ANTHROPIC_API_KEY = 'k'; try { return await L.learnAbout(l, {fetchImpl: async (u, o) => { calls++; assert.ok(!JSON.parse(o.body).tools); return sse([{type: 'text', text: JSON.stringify(x)}]); }}); } finally { delete process.env.ANTHROPIC_API_KEY; } };
  try {
    const a = mk('clear', {}); run("UPDATE leads SET message='Dear Pastor,\n\nHello' WHERE id=?", a.id); await ai(a, {}); assert.deepEqual([now(a).pastor, now(a).pastor_url, now(a).message, calls], ['Rev. Kofi Asante', 'https://clear.gh/', 'Dear Rev. Kofi Asante,\n\nHello', 0]);
    const b = mk('unclear', {}); await ai(b, {title: 'Rev.', name: 'Ama Owusu', quote: 'Ama Owusu Senior Pastor'}); assert.deepEqual([now(b).pastor, now(b).people, calls], ['Rev. Ama Owusu', '', 1]); const v = (await admin('GET', 'admin/leads/' + b.id)).j.lead; assert.ok(!('people' in v)); assert.equal(v.pastor_url, 'https://unclear.gh/');
    for (const x of [{title: 'Pastor', name: 'Made Up', quote: 'Made Up Senior Pastor'}, {title: 'Pastor', name: 'Big Name', quote: 'We are a Church and you are welcome'}, {title: '', name: '', quote: ''}]) { const c = mk('rccg-x', {}); await ai(c, x); assert.deepEqual([now(c).pastor, now(c).people], ['', '']); }
    const d = mk('clear', {pastor: 'Pastor Typed'}); await ai(d, {}); assert.equal(now(d).pastor, 'Pastor Typed', 'a name you typed stays');
    await admin('PUT', 'admin/leads/' + a.id, {...now(a), pastor: 'Pastor Kofi'}); assert.equal(now(a).pastor_url, '');
  } finally { Object.assign(W.world, was); }
});
test('today: follow-ups first, messages already written, strict countries left out, and the day has an end', async () => {
  run("UPDATE leads SET status='removed' WHERE status IN ('new','contacted')"); const T = 'admin/leads/today?since=' + encodeURIComponent(new Date(Date.now() - 3600e3).toISOString()) + '&goal=', mk = (church, o) => L.addLead({church, country: 'Ghana', email: `office${church.length}@today.gh`, ...o}, 'list');
  const a = mk('Today A'), b = mk('Today Bb', {about: 'They have a choir'}), de = mk('Today Ccc', {country: 'Germany', email: 'x@today.de'}), none = mk('Today Dddd', {email: '', phone: '+233 20 555 0001'}), f = mk('Today Eeeee');
  run("UPDATE leads SET status='contacted',contacted_at=? WHERE id=?", new Date(Date.now() - 8 * 86400e3).toISOString(), f);
  const base0 = (await admin('GET', T + '100')).j.sent, g = base0 + 3; let d = (await admin('GET', T + g)).j; assert.deepEqual([d.lead.id, d.lead.stage, d.left, d.strict, d.no_email], [f, 'follow', 3, 1, 1]); assert.ok(!('token' in d.lead));
  await until(() => get('SELECT message FROM leads WHERE id=?', a).message); await until(() => get('SELECT message FROM leads WHERE id=?', b).message); assert.equal(get('SELECT message FROM leads WHERE id=?', de).message, ''); assert.equal(get('SELECT message FROM leads WHERE id=?', none).message, '');
  assert.match(get('SELECT message FROM leads WHERE id=?', a).message, /See how it works for your Church: \S+\/go\/[\w-]{8}$/);
  await admin('POST', `admin/leads/${f}/sent`); d = (await admin('GET', T + g)).j; assert.deepEqual([d.lead.id, d.sent, d.left], [b, base0 + 1, 2], 'the one we know most about is next');
  await admin('POST', `admin/leads/${b}/skip`); d = (await admin('GET', T + g)).j; assert.deepEqual([d.lead.id, d.left], [a, 1]); await admin('POST', `admin/leads/${a}/sent`);
  d = (await admin('GET', T + (base0 + 2))).j; assert.equal(d.lead, null, 'the goal is reached');
  assert.equal((await admin('GET', 'admin/leads/today?goal=100&since=' + encodeURIComponent(new Date(Date.now() + 1000).toISOString()))).s, 200);
  assert.equal((await client()('GET', T + 5)).s, 401);
});
test('the page for Pastors: only the Church name is public, a registration marks the right Church, and no means no', async () => {
  const mk = (church, o) => get('SELECT * FROM leads WHERE id=?', L.addLead({church, country: 'Ghana', pastor: 'Pastor Yaw', email: 'office@riverside.gh', phone: '+233 20 777 1234', ...o}, 'list')), l = mk('Riverside Chapel'), other = mk('Hilltop Chapel', {email: 'office@hilltop.gh'}), pub = client(), st = x => get('SELECT status,group_id FROM leads WHERE id=?', x.id);
  assert.deepEqual((await pub('GET', 'for-pastors/' + l.token)).j, {church: 'Riverside Chapel', program_id: null}); assert.deepEqual((await pub('GET', 'for-pastors/AAAAAAAA')).j, {church: '', program_id: null});
  const P = client(), pid = L.freeCourse().id; assert.equal((await P('POST', 'register', {name: 'Yaw Boateng', email: 'yaw@gmail.com', password: 'Passw0rd!x', consent: true})).s, 200);
  assert.equal((await P('POST', 'group/link', {program_id: pid, church: 'Riverside Chapel, Accra', lead: other.token})).s, 200); assert.equal(st(other).status, 'new', 'a link that was passed on does not mark the first Church');
  const r = await P('POST', 'group/link', {program_id: pid, church: 'Riverside Chapel, Accra', lead: l.token}); assert.equal(r.s, 200); assert.equal(st(l).status, 'enrolled'); assert.ok(st(l).group_id);
  assert.match(L.plainMessage(get('SELECT * FROM leads WHERE id=?', l.id), null, 'invite').message, /Thank you for registering your Church/); assert.equal((await admin('GET', 'admin/leads/' + l.id)).j.lead.registered, true);
  assert.equal((await pub('POST', `for-pastors/${other.token}/stop`, {})).s, 200); assert.equal(st(other).status, 'dnc'); assert.equal((await pub('GET', 'for-pastors/' + other.token)).j.church, '');
  const x = await real(base + '/pastors', {redirect: 'manual'}); assert.deepEqual([x.status, x.headers.get('location')], [302, '/#pastors']);
});
test('the message: written by AI or the standard one, always with who it is from and a way to say no', async () => {
  const r = await admin('POST', 'admin/leads', {church: 'Zion', pastor: 'Pastor Ada', email: 'z@zion.org', phone: '+234 803 111 2222', website: 'zion.org'}); assert.equal(r.s, 200);
  assert.equal((await admin('POST', 'admin/leads', {church: 'Zion 2', email: 'z@zion.org'})).s, 409); assert.equal((await admin('POST', 'admin/leads', {church: 'Bad', website: 'javascript:alert(1)'})).s, 400);
  const pid = get('SELECT id FROM programs WHERE active=1 ORDER BY pos LIMIT 1').id, before = get('SELECT COUNT(*) n FROM mail_outbox').n;
  assert.equal((await admin('POST', `admin/leads/${r.j.id}/write`, {program_id: pid})).j.source, 'plain');
  let l = (await admin('GET', 'admin/leads/' + r.j.id)).j.lead; assert.match(l.message, /Dear Pastor Ada/); assert.match(l.message, /I will not write again/); assert.match(l.message, /\/go\/[\w-]{8}$/);
  process.env.ANTHROPIC_API_KEY = 'k'; let sent; globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return sse([{type: 'text', text: JSON.stringify({subject: 'Your church', message: 'Dear Pastor Ada,\n\nWe train church workers \u2014 online.'})}]); };
  try { assert.equal((await admin('POST', `admin/leads/${r.j.id}/write`, {program_id: pid})).j.source, 'ai'); } finally { delete process.env.ANTHROPIC_API_KEY; globalThis.fetch = real; }
  l = get('SELECT * FROM leads WHERE id=?', r.j.id); assert.equal(l.subject, 'Your Church'); assert.match(l.message, /Church workers, online/); assert.match(l.message, /I will not write again[\s\S]*Pastor Kevin Ashwe/); assert.ok(!JSON.stringify(sent).includes('z@zion.org'), 'contact details are not sent to the AI');
  await admin('PUT', `admin/leads/${r.j.id}/status`, {status: 'contacted'}); assert.ok(get('SELECT contacted_at FROM leads WHERE id=?', r.j.id).contacted_at);
  await admin('PUT', `admin/leads/${r.j.id}/status`, {status: 'dnc'}); assert.equal((await admin('POST', `admin/leads/${r.j.id}/write`, {})).s, 409); assert.equal(get('SELECT message FROM leads WHERE id=?', r.j.id).message, '');
  assert.equal(get('SELECT COUNT(*) n FROM mail_outbox').n, before, 'the lead finder sends no email');
});
test('people who ask for information join the list, and "Do not contact" stays', async () => {
  const f = {name: 'Pastor Obi', email: 'obi@light.cm', church: 'Light', phone: '0803 111 0000', question: 'How much?', consent: true}; assert.equal((await client()('POST', 'request-info', f)).s, 200);
  const l = (await admin('GET', 'admin/leads')).j.leads[0]; assert.deepEqual([l.pastor, l.origin], ['Pastor Obi', 'form']); assert.ok(!/found your contact/.test(L.plainMessage(l).message));
  await admin('PUT', `admin/leads/${l.id}/status`, {status: 'dnc'}); await client()('POST', 'request-info', f); assert.equal(get('SELECT status FROM leads WHERE id=?', l.id).status, 'dnc');
});
