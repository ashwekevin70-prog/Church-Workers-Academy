// The lead finder: only the admin may use it, only contact details that are really on an opened page are kept, the same Church
// never comes twice, "Do not contact" is respected, and nothing is ever emailed.
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-lead-')); process.env.TRUST_PROXY = '1';
delete process.env.ANTHROPIC_API_KEY; delete process.env.LEADS_MODEL;
const {start} = await import('../server.js'), {get, all, run} = await import('../lib/db.js'), {adminPath, setSetting} = await import('../lib/core.js'), L = await import('../lib/leads.js');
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
const find = async res => { const id = L.startSearch('Churches in Douala', 1), sent = []; let i = 0; process.env.ANTHROPIC_API_KEY = 'k'; try { const out = await L.runSearch(id, {fetchImpl: async (u, o) => { sent.push({u, b: JSON.parse(o.body), h: o.headers}); return res[i++]; }}); return {out, sent, row: get('SELECT * FROM lead_searches WHERE id=?', id)}; } finally { delete process.env.ANTHROPIC_API_KEY; } };

test('only the admin can open the leads', async () => {
  const s = client(); assert.equal((await s('GET', 'admin/leads')).s, 401);
  await s('POST', 'register', {name: 'A Student', email: 'ls@t.org', password: 'password123', consent: true});
  for (const [m, p] of [['GET', 'admin/leads'], ['POST', 'admin/leads/search'], ['GET', 'admin/leads/1'], ['PUT', 'admin/leads/1/status']]) assert.equal((await s(m, p, m === 'GET' ? undefined : {})).s, 403, p);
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
  L.startSearch('left running', 1); assert.ok(L.running()); L.tidySearches(); assert.ok(!L.running());
});
test('the search button: no key, a limit, one at a time', async () => {
  const q = {query: 'Churches in Buea'}; assert.equal((await admin('POST', 'admin/leads/search', q)).s, 400);
  process.env.ANTHROPIC_API_KEY = 'k';
  try {
    assert.equal((await admin('PUT', 'admin/leads/cap', {cap: 0})).s, 200); assert.equal((await admin('POST', 'admin/leads/search', q)).s, 402);
    assert.equal((await admin('PUT', 'admin/leads/cap', {cap: ''})).s, 400); await admin('PUT', 'admin/leads/cap', {cap: 20});
    let go; globalThis.fetch = () => new Promise(r => { go = r; });
    assert.equal((await admin('POST', 'admin/leads/search', q)).s, 200); assert.equal((await admin('POST', 'admin/leads/search', q)).s, 409);
    assert.equal((await admin('GET', 'admin/leads')).j.running, true); go(sse([list([])])); for (let i = 0; i < 50 && L.running(); i++) await new Promise(r => setTimeout(r, 20));
    assert.equal(L.running(), undefined);
  } finally { delete process.env.ANTHROPIC_API_KEY; globalThis.fetch = real; }
});
test('the message: written by AI or the standard one, always with who it is from and a way to say no', async () => {
  const r = await admin('POST', 'admin/leads', {church: 'Zion', pastor: 'Pastor Ada', email: 'z@zion.org', phone: '+234 803 111 2222', website: 'zion.org'}); assert.equal(r.s, 200);
  assert.equal((await admin('POST', 'admin/leads', {church: 'Zion 2', email: 'z@zion.org'})).s, 409); assert.equal((await admin('POST', 'admin/leads', {church: 'Bad', website: 'javascript:alert(1)'})).s, 400);
  const pid = get('SELECT id FROM programs WHERE active=1 ORDER BY pos LIMIT 1').id, before = get('SELECT COUNT(*) n FROM mail_outbox').n;
  assert.equal((await admin('POST', `admin/leads/${r.j.id}/write`, {program_id: pid})).j.source, 'plain');
  let l = (await admin('GET', 'admin/leads/' + r.j.id)).j.lead; assert.equal(l.wa, '2348031112222'); assert.match(l.message, /Dear Pastor Ada/); assert.match(l.message, /I will not write again/); assert.match(l.message, new RegExp('/p/' + pid + '$'));
  process.env.ANTHROPIC_API_KEY = 'k'; let sent; globalThis.fetch = async (u, o) => { sent = JSON.parse(o.body); return sse([{type: 'text', text: JSON.stringify({subject: 'Your church', message: 'Dear Pastor Ada,\n\nWe train church workers \u2014 online.'})}]); };
  try { assert.equal((await admin('POST', `admin/leads/${r.j.id}/write`, {program_id: pid})).j.source, 'ai'); } finally { delete process.env.ANTHROPIC_API_KEY; globalThis.fetch = real; }
  l = get('SELECT * FROM leads WHERE id=?', r.j.id); assert.equal(l.subject, 'Your Church'); assert.match(l.message, /Church workers, online/); assert.match(l.message, /I will not write again[\s\S]*Pastor Kevin Ashwe/); assert.ok(!JSON.stringify(sent).includes('z@zion.org'), 'contact details are not sent to the AI');
  await admin('PUT', `admin/leads/${r.j.id}/status`, {status: 'contacted'}); assert.ok(get('SELECT contacted_at FROM leads WHERE id=?', r.j.id).contacted_at);
  await admin('PUT', `admin/leads/${r.j.id}/status`, {status: 'dnc'}); assert.equal((await admin('POST', `admin/leads/${r.j.id}/write`, {})).s, 409); assert.equal(get('SELECT message FROM leads WHERE id=?', r.j.id).message, '');
  assert.equal(get('SELECT COUNT(*) n FROM mail_outbox').n, before, 'the lead finder sends no email');
});
test('people who ask for information join the list, and "Do not contact" stays', async () => {
  const f = {name: 'Pastor Obi', email: 'obi@t.org', church: 'Light', phone: '0803 111 0000', question: 'How much?', consent: true}; assert.equal((await client()('POST', 'request-info', f)).s, 200);
  const l = (await admin('GET', 'admin/leads')).j.leads[0]; assert.deepEqual([l.pastor, l.origin, l.wa], ['Pastor Obi', 'form', '']); assert.ok(!/found your contact/.test(L.plainMessage(l).message));
  await admin('PUT', `admin/leads/${l.id}/status`, {status: 'dnc'}); await client()('POST', 'request-info', f); assert.equal(get('SELECT status FROM leads WHERE id=?', l.id).status, 'dnc');
});
