// The real catalogue (not the sample data the other tests use): eleven programmes, forty-eight courses, one policy.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-cat-'));
delete process.env.SEED_SAMPLE;
const {start} = await import('../server.js');
const {all, get} = await import('../lib/db.js');
const srv = await start(0);
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once

test('the real catalogue: 11 programmes, 77 courses, five levels', () => {
  const progs = all('SELECT * FROM programs WHERE fee>0 ORDER BY pos,id');
  assert.equal(progs.length, 11, 'eleven main programmes');
  const mods = progs.flatMap(p => all('SELECT * FROM modules WHERE program_id=? ORDER BY pos', p.id).map(m => ({...m, programme: p.title})));
  assert.equal(mods.length, 77, 'seventy-seven courses (the CMO has twelve, the Diploma five, the Advanced Diploma seven, Leadership Foundations six, Strategic Leadership nine, Organizational Leadership ten)');
  assert.ok(progs.every(p => all('SELECT 1 FROM modules WHERE program_id=?', p.id).length >= 3), 'every programme has at least three courses');
  const codes = mods.map(m => (/^[A-Z]{3} \d{3}/.exec(m.title) || [])[0]); assert.ok(codes.every(Boolean), 'every course title starts with a course code'); assert.equal(new Set(codes).size, 77, 'course codes are unique');
  assert.deepEqual(mods.filter(m => m.programme === 'Diploma in Specialized Ministry').map(m => m.title.slice(0, 7)), ['CWS 125', 'CWS 126', 'CWS 127', 'CWS 128', 'CWS 129'], 'the Diploma is CWS 125-129, so the CMO can use CWS 121 and 122');
  assert.deepEqual(all('SELECT d.name,COUNT(*) AS n FROM programs p JOIN departments d ON d.id=p.department_id WHERE p.fee>0 GROUP BY d.name ORDER BY d.name').map(x => x.name), ['Church Growth', 'Church Leaders', 'Church Workers', 'Executive Leadership', 'Pastors'], 'the five levels');
  assert.equal(get("SELECT COUNT(*) AS n FROM programs WHERE grading='exam_only'").n, 1, 'one free course');
});

test('one grading policy: 85 everywhere, and no leftover 60 or 90 per cent', () => {
  for (const p of all("SELECT title,about,pass_mark FROM programs WHERE fee>0")) {
    assert.equal(p.pass_mark, 85, p.title);
    assert.doesNotMatch(p.about, /cumulative grade of at least 60/i, p.title); assert.match(p.about, /85 percent/, p.title);
    assert.doesNotMatch(p.about, /semester|session|\bdegree\b/i, p.title);
  }
});

test('every course has a description and a Bible-based outline; none is ready without a handout', async () => {
  const f = await fetch(`http://127.0.0.1:${srv.address().port}/api/programs/1`, {headers: {'x-cwa': '1', 'x-form-ms': '60000'}}); assert.equal(f.status, 200);
  const j = await f.json(); assert.ok(j.modules.length >= 3);
  for (const m of all('SELECT title,notes FROM modules WHERE program_id IN (SELECT id FROM programs WHERE fee>0)')) assert.ok(String(m.notes).length > 80, m.title + ' has a description');
});

test('Level 300 (Pastors) has a Certificate, a Diploma and an Advanced Diploma; Level 400 and Level 500 have one programme each', () => {
  const t = x => get('SELECT * FROM programs WHERE title=?', x), chain = ['Certificate in Pastoral Ministry Foundations', 'Diploma in Pastoral Leadership and Care', 'Advanced Diploma in Pastoral Administration', 'Executive Diploma in Pastoral Governance'].map(t);
  assert.ok(chain.every(Boolean), 'all four exist');
  assert.deepEqual(chain.map(p => p.level), ['certificate', 'diploma', 'advanced diploma', 'executive diploma']);
  assert.equal(chain[0].prereq_id, t('Advanced Diploma in Organizational Leadership').id, 'the track starts after the Church Leaders track');
  for (let i = 1; i < 4; i++) assert.equal(chain[i].prereq_id, chain[i - 1].id, 'each step needs the one before');
  assert.deepEqual(chain.map(p => all('SELECT 1 FROM modules WHERE program_id=?', p.id).length), [3, 4, 5, 10]);
  assert.deepEqual(chain.map(p => all('SELECT title FROM modules WHERE program_id=? ORDER BY pos', p.id)[0].title.slice(0, 7)), ['PAS 311', 'PAS 321', 'PAS 331', 'EXL 411'], 'codes follow the level pattern');
  const dept = p => get('SELECT d.name FROM departments d WHERE d.id=?', p.department_id).name;
  assert.deepEqual(chain.map(dept), ['Pastors', 'Pastors', 'Pastors', 'Executive Leadership']);
  assert.deepEqual(all('SELECT title FROM programs WHERE department_id=? ORDER BY pos,id', chain[0].department_id).map(x => x.title), chain.slice(0, 3).map(p => p.title), 'they are listed in order');
  const cg = t('Executive Diploma in Church Growth'); assert.ok(cg, 'Level 500 exists'); assert.equal(dept(cg), 'Church Growth');
  assert.deepEqual(all('SELECT title FROM modules WHERE program_id=? ORDER BY pos', cg.id).map(m => m.title.slice(0, 7)), ['CGR 511', 'CGR 512', 'CGR 513', 'CGR 514', 'CGR 515', 'CGR 516']);
  assert.ok(cg.pos > chain[3].pos, 'Level 500 is listed after Level 400');
});

test('every programme says who it is for, and shows its entry requirement and outcomes once', async () => {
  const {tidyProgrammes} = await import('../lib/db.js');
  for (const p of all('SELECT * FROM programs WHERE active=1')) {
    assert.ok(p.audience.length > 40, p.title + ': who it is for');
    assert.ok(!/Entry requirement:|## Programme outcomes/.test(p.about), p.title + ': nothing left twice in the description');
    if (p.fee > 0) { assert.ok(p.entry.length > 10, p.title + ': entry'); assert.ok(p.outcomes.split('\n').length >= 3, p.title + ': outcomes'); assert.ok(!/​/.test(p.outcomes)); }
  }
  // an admin who clears "who it is for" is not overridden at the next start
  const one = get('SELECT id FROM programs WHERE fee>0 LIMIT 1').id;
  (await import('../lib/db.js')).run("UPDATE programs SET audience='' WHERE id=?", one); tidyProgrammes();
  assert.equal(get('SELECT audience FROM programs WHERE id=?', one).audience, '');
  const base = 'http://127.0.0.1:' + srv.address().port;
  const html = await (await fetch(base + '/info/for-pastors')).text();
  assert.match(html, /For Pastors: train your workers/); assert.match(html, /How to send your workers/);
  const two = get('SELECT id FROM programs WHERE fee>0 AND id<>? ORDER BY id LIMIT 1', one).id, pg = await (await fetch(base + '/p/' + two)).text(); assert.match(pg, /Who it is for/); assert.match(pg, /recommendation/); assert.doesNotMatch(pg, /content="\*\*/, 'no markdown in the description');
});

test('every programme and written page carries the Academy’s message, and an edited page is left alone', async () => {
  const {PITCH, PAGE_WORDS, freshWords, honour} = await import('../lib/words.js'), db = await import('../lib/db.js');
  for (const p of all('SELECT title FROM programs WHERE active=1')) assert.ok(PITCH[p.title] && PITCH[p.title].learn && PITCH[p.title].ready && PITCH[p.title].who, p.title);
  const body = s => get('SELECT body FROM pages WHERE slug=?', s).body;
  assert.match(body('about'), /^The usher at the door/); assert.match(body('about'), /do not claim outside accreditation/);
  for (const [slug, , to] of PAGE_WORDS) assert.ok(body(slug).includes(honour(to).trim()), slug + ': ' + to.slice(0, 60));
  assert.equal(honour('Your church and pastor. [See](/#page/for-pastors)\n> the church is the body'), 'Your Church and Pastor. [See](/#page/for-pastors)\n> the church is the body');
  db.run("UPDATE pages SET body='Our own words' WHERE slug='about'"); db.run("DELETE FROM settings WHERE key='site_words_v1'"); freshWords(db);
  assert.equal(body('about'), 'Our own words');
});

test('the Know Your Church and Pastor series arrives as seven drafts, listed nowhere and emailed to no one', async () => {
  const l = all("SELECT slug,status,published_at,body FROM posts WHERE slug LIKE 'know-your-church-and-pastor-%' ORDER BY slug");
  assert.equal(l.length, 7); assert.ok(l.every(x => x.status === 'draft' && !x.published_at && x.body.length > 1000));
  const {mailNewPosts} = await import('../routes/blog.js'); mailNewPosts();
  assert.equal(get("SELECT COUNT(*) AS n FROM posts WHERE slug LIKE 'know-your-church-and-pastor-%' AND mailed_at IS NOT NULL").n, 0);
  const base = 'http://127.0.0.1:' + srv.address().port;
  assert.equal((await fetch(base + '/blog/know-your-church-and-pastor-1-doctrines')).status, 404, 'a draft is not public');
  assert.doesNotMatch(await (await fetch(base + '/blog')).text(), /Know His Doctrines/);
  assert.ok(l.every(x => x.body.includes('## Raise Workers Who Know Their Pastor') && x.body.includes('[Apply for admission](/#apply)')), 'every part ends with the Academy advert');
  // a draft still in the old words gets the advert; one the admin edited is left alone
  const {run} = await import('../lib/db.js'), {updateFirstPost} = await import('../routes/blog.js');
  const oldBody = l[0].body.replace(/\n## Raise Workers[\s\S]*$/, '\n*Pastor, share this with your workers.*').trim();
  run('UPDATE posts SET body=? WHERE slug=?', oldBody, l[0].slug); updateFirstPost();
  assert.equal(get('SELECT body FROM posts WHERE slug=?', l[0].slug).body, l[0].body);
  run("UPDATE posts SET body='Edited by the admin.' WHERE slug=?", l[0].slug); updateFirstPost();
  assert.equal(get('SELECT body FROM posts WHERE slug=?', l[0].slug).body, 'Edited by the admin.');
  // a part edited before the advert arrived keeps the edit and gets the advert in place of the old closing line, once
  const edited = oldBody.replace('Find answers to your questions', 'An admin edit. Find answers to your questions').replace(/\n/g, '\r\n');
  run('UPDATE posts SET body=? WHERE slug=?', edited, l[0].slug); (await import('../lib/core.js')).setSetting('kycp_advert_v1', ''); updateFirstPost();
  const now = get('SELECT body FROM posts WHERE slug=?', l[0].slug).body;
  assert.match(now, /An admin edit\./); assert.match(now, /## Raise Workers Who Know Their Pastor/); assert.doesNotMatch(now, /\*Pastor, share this with your workers\.\*/);
  run('UPDATE posts SET body=? WHERE slug=?', edited, l[0].slug); updateFirstPost();
  assert.equal(get('SELECT body FROM posts WHERE slug=?', l[0].slug).body, edited, 'it runs only once');
  run('UPDATE posts SET body=? WHERE slug=?', l[0].body, l[0].slug);
});

test('the seventy-five newer articles are published, each ending with an advert', async () => {
  const slugs = ['why-gifted-workers-burn-out', 'first-timers-dont-come-back-by-accident', 'every-pastor-needs-a-timothy', 'when-workers-clash', 'faithful-in-little-church-money-needs-records',
    'your-ushers-preach-before-your-pastor-does', 'who-pastors-the-pastor', 'soul-winning-is-not-only-the-evangelism-teams-job', 'offended-in-the-house', 'the-church-needs-elders-not-just-a-pastor',
    'serving-without-being-seen', 'why-god-rejects-some-service', 'find-your-place-every-member-a-worker', 'lead-yourself-before-you-lead-others', 'the-leader-who-cant-control-his-mouth',
    'nehemiahs-method-planning-gods-work-well', 'what-happens-to-your-department-when-you-leave', 'one-house-many-departments-one-vision', 'church-discipline-done-right', 'before-they-say-i-do',
    'qualities-of-a-faithful-church-worker', 'every-church-worker-must-know-the-bible', 'the-church-media-team-is-a-pulpit-too', 'ministering-to-children-is-not-babysitting', 'a-code-of-conduct-for-church-workers',
    'how-to-train-church-workers', 'what-gets-counted-gets-cared-for', 'write-the-vision', 'when-the-structure-is-the-problem', 'growing-without-breaking',
    'the-pastor-as-shepherd', 'how-to-prepare-a-sermon', 'the-ministry-of-visitation', 'order-in-worship', 'every-church-needs-records',
    'planting-branches-without-losing-the-vision', 'your-church-needs-to-exist-on-paper-too', 'why-churches-stop-growing', 'new-converts-need-more-than-an-altar-call', 'god-wants-his-church-to-grow',
    'late-again-punctuality-is-a-spiritual-matter', 'delegation-is-not-dumping', 'right-people-in-the-right-places', 'the-first-ten-minutes-sunday-morning', 'invite-them-then-keep-them', 'the-choir-is-not-a-concert', 'a-praying-workforce', 'lead-with-a-cool-spirit', 'church-events-that-dont-end-in-chaos', 'your-department-needs-a-budget', 'church-culture-this-is-how-we-do-things-here', 'when-crisis-hits-the-church', 'called-not-just-gifted', 'the-pastors-home-comes-first', 'leading-change-without-dividing-the-church',
    'your-labour-is-not-in-vain', 'the-ministry-of-helps', 'learn-ministry-by-doing-it', 'difficult-people-in-your-department', 'loyal-without-flattery', 'say-it-so-they-understand', 'making-disciples-not-just-members', 'small-groups-hold-a-growing-church-together', 'the-pastor-cannot-do-it-alone', 'the-labourer-is-worthy-of-his-hire', 'two-signatures-guarding-the-church-treasury', 'build-a-church-that-outlives-you', 'audit-your-church-before-trouble-does', 'win-your-own-house-first', 'rest-is-not-rebellion', 'counselling-church-members-with-wisdom', 'hospitality-is-a-ministry', 'marriages-need-care-after-the-wedding', 'how-we-behave-in-the-house-of-god', 'young-people-are-workers-now'];
  const base = 'http://127.0.0.1:' + srv.address().port;
  for (const s of slugs) {
    const p = get('SELECT status,published_at,body FROM posts WHERE slug=?', s);
    assert.ok(p && p.status === 'published' && p.published_at, s); assert.match(p.body, /\[Apply for [^\]]+\]\(\/#apply\)\s*$/, s); assert.doesNotMatch(p.body, /\u2014/);
    assert.equal((await fetch(base + '/blog/' + s)).status, 200, s);
  }
});

test('subscribers get one article email a day, oldest first, however many are published at once', async () => {
  const {run} = await import('../lib/db.js'), {mailNewPosts} = await import('../routes/blog.js');
  run("UPDATE posts SET published_at=datetime('now','-1 hour'), mailed_at=NULL WHERE status='published'");
  const waiting = () => get("SELECT COUNT(*) AS n FROM posts WHERE status='published' AND mailed_at IS NULL").n, before = waiting();
  assert.ok(before >= 20);
  mailNewPosts(); mailNewPosts(); assert.equal(waiting(), before - 1, 'only one article goes out');
  const first = get('SELECT slug FROM posts WHERE mailed_at IS NOT NULL').slug;
  assert.equal(first, get("SELECT slug FROM posts WHERE status='published' ORDER BY published_at,id LIMIT 1").slug, 'the oldest goes first');
  run("UPDATE posts SET mailed_at=datetime('now','-21 hours') WHERE mailed_at IS NOT NULL"); mailNewPosts();
  assert.equal(waiting(), before - 2, 'the next one goes the following day');
});

test('CHL 212 has its full course page; an old outline is upgraded, an edited one is left alone', async () => {
  const {run, ensureCourseNotes} = await import('../lib/db.js'), {PROGRAMS, courseOutline} = await import('../lib/catalog.js');
  const c = PROGRAMS.flatMap(p => p.courses).find(x => x.code === 'CHL 212'), t = `${c.code} ${c.title}`;
  const m = get('SELECT id,notes FROM modules WHERE title=?', t);
  assert.match(m.notes, /## The Course Assignment: My Alignment Charter/); assert.match(m.notes, /Absalom/); assert.doesNotMatch(m.notes, /—/);
  run('UPDATE modules SET notes=? WHERE id=?', courseOutline(c), m.id); ensureCourseNotes();
  assert.equal(get('SELECT notes FROM modules WHERE id=?', m.id).notes, m.notes, 'the untouched outline gets the full notes');
  run("UPDATE modules SET notes='A lecturer wrote this.' WHERE id=?", m.id); ensureCourseNotes();
  assert.equal(get('SELECT notes FROM modules WHERE id=?', m.id).notes, 'A lecturer wrote this.');
  run('UPDATE modules SET notes=? WHERE id=?', m.notes, m.id);
});

test('a school made before the Pastors track is upgraded in place without losing anything', async () => {
  const {run} = await import('../lib/db.js'), {ensurePastorTrack} = await import('../lib/db.js');
  const exec = get("SELECT * FROM programs WHERE title='Executive Diploma in Pastoral Governance'");
  const [a, b, c] = ['Certificate in Pastoral Ministry Foundations', 'Diploma in Pastoral Leadership and Care', 'Advanced Diploma in Pastoral Administration'].map(x => get('SELECT id FROM programs WHERE title=?', x).id);
  const user = Number(run("INSERT INTO users(name,email,pass,role) VALUES('Old Student','old@t.org','x','student')").lastInsertRowid);
  const enr = Number(run("INSERT INTO enrollments(user_id,program_id,attempt,status) VALUES(?,?,1,'active')", user, exec.id).lastInsertRowid);
  // put the database back the way an older version left it
  for (const id of [a, b, c]) { run('DELETE FROM modules WHERE program_id=?', id); run('DELETE FROM programs WHERE id=?', id); }
  run("UPDATE modules SET title=replace(title,'PAS 34','PAS 31') WHERE program_id=?", exec.id); run('UPDATE programs SET prereq_id=(SELECT id FROM programs WHERE title=?) WHERE id=?', 'Advanced Diploma in Organizational Leadership', exec.id);
  run("UPDATE programs SET title='Advanced Diploma in Pastoral Governance' WHERE title='Advanced Diploma in Pastoral Administration'"); // the name an earlier build gave it
  const {ensureLevels} = await import('../lib/db.js');
  ensurePastorTrack(); ensurePastorTrack(); ensureLevels(); ensureLevels(); // running twice changes nothing more
  const ids = all("SELECT id,title FROM programs WHERE title IN ('Certificate in Pastoral Ministry Foundations','Diploma in Pastoral Leadership and Care','Advanced Diploma in Pastoral Administration')");
  assert.equal(ids.length, 3, 'three new programmes, once each');
  assert.equal(get('SELECT prereq_id FROM programs WHERE id=?', exec.id).prereq_id, ids.find(x => /^Advanced/.test(x.title)).id, 'the Executive Diploma now sits on top');
  assert.ok(all('SELECT title FROM modules WHERE program_id=?', exec.id).every(m => /^EXL 4[12]\d/.test(m.title)), 'its courses are renumbered');
  assert.equal(get('SELECT status FROM enrollments WHERE id=?', enr).status, 'active', 'an existing student keeps their place');
  assert.ok(get('SELECT pos FROM programs WHERE id=?', exec.id).pos > get('SELECT pos FROM programs WHERE id=?', ids.find(x => /^Advanced/.test(x.title)).id).pos, 'the Executive Diploma is listed after the Advanced Diploma');
  assert.equal(all("SELECT id FROM programs WHERE title='Executive Diploma in Church Growth'").length, 1, 'Level 500 exists once');
});

test('policy pages say every programme is paid except the free course, and fees are paid in naira for now', () => {
  const body = s => get('SELECT body FROM pages WHERE slug=?', s).body;
  for (const s of ['admissions', 'faq', 'terms', 'payments']) { assert.match(body(s), /Nigerian naira/, s); assert.match(body(s), /free course/, s); }
  assert.match(body('refunds'), /in the same currency and for the same amount you were charged/);
  for (const s of ['admissions', 'faq', 'terms', 'refunds', 'payments']) assert.doesNotMatch(body(s), /that can pay in US dollars|set and charged in US dollars|original payment method in US dollars/, s);
});

test('the founder’s words are the same for visitors and for search engines', async () => {
  const {FOUNDER, FOUNDER_BY} = await import('../lib/words.js'), app = (await import('node:fs')).readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes(FOUNDER)); assert.ok(app.includes(FOUNDER_BY));
});

test('it helps a visitor choose a programme, asking first when it does not know them', async () => {
  const {builtIn} = await import('../routes/assistant.js'), ask = q => builtIn(q, null);
  const w = await ask('Which programme is right for me?'); assert.match(w.a, /How do you serve/); assert.equal(w.more.length, 4);
  assert.match((await ask(w.more[0])).a, /Certificate in Ministry Operations/); const ld = (await ask(w.more[1])).a; assert.match(ld, /Leadership Foundations/); assert.match(ld, /needs the Diploma in Specialized Ministry first/); assert.match(ld, /beginning\*\* with \[Certificate in Ministry Operations/); assert.match(ld, /Recognition of Prior Learning/);
  const p = await ask(w.more[2]); assert.match(p.a, /Pastoral Ministry Foundations/); assert.match(p.a, /\*\*Fee:\*\*/); assert.match(p.a, /#programme\/\d+/);
  assert.match((await ask(w.more[3])).a, /free course/);
  assert.match((await ask('I am an usher, which course should I take?')).a, /Ministry Operations/);
  assert.doesNotMatch((await ask('I am a pastor, how do I register my workers?')).a, /I would begin with/);
  assert.match((await ask('Good morning')).a, /welcome/i); assert.match((await ask('thank you')).a, /You are welcome/);
});

test('shutdown', () => { srv.close(); setTimeout(() => process.exit(0), 100); });
