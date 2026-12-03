// Every route must declare who may use it, and the guard must reject careless registrations.
import test from 'node:test';
import assert from 'node:assert/strict';
const {checkRoute} = await import('../lib/core.js');
const h = () => ({});

test('the route guard accepts only explicit role declarations', () => {
  for (const roles of [null, 'any', ['admin'], ['lecturer', 'admin'], ['student', 'lecturer', 'admin']]) assert.doesNotThrow(() => checkRoute('GET', 'x', roles, h), JSON.stringify(roles));
  for (const roles of [undefined, 'admin', 'ADMIN', ['Admin'], [], ['teacher'], 7, true, {}]) assert.throws(() => checkRoute('POST', 'x', roles, h), /roles must be/, 'roles ' + JSON.stringify(roles));
  assert.throws(() => checkRoute('GET', 'x', h, undefined), /handler is missing/, 'a forgotten roles argument');
  assert.throws(() => checkRoute('GET', 'x', null, 'nope'), /handler is missing/);
  assert.throws(() => checkRoute('PATCH', 'x', null, h), /unknown method/);
});

test('every route in the app passed the guard at startup', async () => {
  process.env.DATA_DIR = (await import('node:fs')).mkdtempSync((await import('node:os')).tmpdir() + '/routes-');
  const {start} = await import('../server.js'); const srv = await start(0);
(await import('../lib/core.js')).setSetting('admissions_auto', '1'); // these tests apply as signed-in students and expect the place at once
  const r = await fetch(`http://127.0.0.1:${srv.address().port}/api/config`); assert.equal(r.status, 200);
  srv.close();
});
