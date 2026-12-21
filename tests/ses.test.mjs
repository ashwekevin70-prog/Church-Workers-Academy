// Amazon SES: emails go through SES when its settings are present, signed with AWS Signature V4, and Brevo sends
// anything SES refuses. The AWS signer is checked against AWS's own published examples.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'cwa-ses-'));
Object.assign(process.env, {SES_REGION: 'eu-west-1', SES_ACCESS_KEY_ID: 'AKIDTEST', SES_SECRET_ACCESS_KEY: 'secret/with+chars', BREVO_API_KEY: 'brevo-test', MAIL_FROM: 'Church Workers Academy <no-reply@churchworkersacademy.com>'});
const {signV4} = await import('../lib/aws.js');
const {queueMail, mailTick, mailVia, sesTest, sesLastError} = await import('../lib/mail.js');
const {get, run} = await import('../lib/db.js');

const sent = []; let sesAnswer = 200;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  const u = String(url);
  if (u.includes('amazonaws.com') || u.includes('brevo.com')) { sent.push({url: u, headers: o.headers, body: JSON.parse(o.body)}); const st = u.includes('amazonaws') ? sesAnswer : 201; return new Response(st < 300 ? '{}' : '{"message":"Email address is not verified."}', {status: st}); }
  return realFetch(url, o);
};
const flush = async () => { for (let i = 0; i < 3; i++) await mailTick(); };

test('the AWS signer matches AWS\'s published examples', () => {
  const base = {region: 'us-east-1', service: 'service', key: 'AKIDEXAMPLE', secret: 'wJalrXUtnFEMI/K7MDENG+bPxRfiCYEXAMPLEKEY', date: new Date('2015-08-30T12:36:00Z')};
  assert.match(signV4({...base, url: 'https://example.amazonaws.com/'}).authorization, /Signature=5fa00fa31553b73ebf1942676e86291e8372ff2a2260956d9b8aae1d763fbf31$/);
  assert.match(signV4({...base, url: 'https://example.amazonaws.com/?Param1=value1'}).authorization, /Signature=a67d582fa61cc504c4bae71f336f98b97f1ea3c7a6bfe1b6e45aec72011b9aeb$/);
  assert.match(signV4({...base, method: 'POST', url: 'https://example.amazonaws.com/'}).authorization, /Signature=5da7c1a2acd57cee7505fc6676e4e544621c30862966e37dddb68e92efbe5d6b$/);
});

test('emails go through Amazon SES, signed, with names written safely', async () => {
  assert.equal(mailVia(), 'Amazon SES, with Brevo as backup');
  run('DELETE FROM mail_outbox'); sent.length = 0;
  queueMail('ade@example.org', 'Adéọlá "Ade" Ọ̀ṣun', 'Welcome', '<p>Hello</p>'); await flush();
  assert.equal(sent.length, 1); const x = sent[0];
  assert.equal(x.url, 'https://email.eu-west-1.amazonaws.com/v2/email/outbound-emails');
  assert.match(x.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIDTEST\/\d{8}\/eu-west-1\/ses\/aws4_request, SignedHeaders=content-type;host;x-amz-date, Signature=[0-9a-f]{64}$/);
  assert.equal(x.body.FromEmailAddress, '"Church Workers Academy" <no-reply@churchworkersacademy.com>');
  assert.match(x.body.Destination.ToAddresses[0], /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <ade@example\.org>$/);
  assert.equal(Buffer.from(/B\?(.+)\?=/.exec(x.body.Destination.ToAddresses[0])[1], 'base64').toString(), 'Adéọlá Ade Ọ̀ṣun');
  assert.equal(x.body.Content.Simple.Subject.Data, 'Welcome'); assert.equal(x.body.Content.Simple.Body.Html.Data, '<p>Hello</p>');
  assert.equal(get('SELECT status FROM mail_outbox').status, 'sent');
});

test('if SES refuses an email, Brevo sends it and the admin is shown why', async () => {
  run('DELETE FROM mail_outbox'); sent.length = 0; sesAnswer = 400;
  queueMail('new@example.org', 'New Student', 'Your offer', '<p>Hi</p>'); await flush();
  assert.deepEqual(sent.map(s => new URL(s.url).host), ['email.eu-west-1.amazonaws.com', 'api.brevo.com']);
  assert.equal(get('SELECT status FROM mail_outbox').status, 'sent');
  assert.match(sesLastError(), /SES 400 .*not verified/);
  const t = await sesTest({email: 'admin@example.org', name: 'Admin'}); assert.equal(t.ok, false); assert.match(t.error, /not verified/);
  sesAnswer = 200; assert.deepEqual(await sesTest({email: 'admin@example.org', name: 'Admin'}), {ok: true}); assert.equal(sesLastError(), '');
});

test('shutdown', () => { setTimeout(() => process.exit(0), 100); });
