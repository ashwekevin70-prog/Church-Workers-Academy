import {signV4} from './aws.js';
import {get, all, run, tx} from './db.js';
import {esc, BASE, setting, unsubLink} from './core.js';

// Amazon SES is used when its three settings are present; Brevo (or Resend) stays as the fallback.
const SES = () => { const e = process.env; return e.SES_REGION && e.SES_ACCESS_KEY_ID && e.SES_SECRET_ACCESS_KEY ? {region: e.SES_REGION, key: e.SES_ACCESS_KEY_ID, secret: e.SES_SECRET_ACCESS_KEY} : null; };
export const sesOn = () => !!SES();
export const mailEnabled = () => !!(SES() || process.env.RESEND_API_KEY || process.env.BREVO_API_KEY);
const FROM = process.env.MAIL_FROM || 'Church Workers Academy <no-reply@example.org>';
const NAME = 'Church Workers Academy';

export function layout(title, bodyHtml, button, unsub, why) {
  const btn = button ? `<p style="margin:24px 0"><a href="${esc(button.url)}" style="background:#14284b;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">${esc(button.text)}</a></p>` : '';
  return `<div style="background:#f3efe4;padding:20px;font-family:Arial,sans-serif"><div style="max-width:560px;margin:auto;background:#fff;border-radius:12px;overflow:hidden"><div style="background:#14284b;color:#fff;padding:14px 22px;font-size:18px;font-weight:700"><img src="${BASE}/icon-192.png" width="40" height="40" alt="" style="vertical-align:middle;margin-right:10px;border:0">${NAME}</div><div style="padding:22px;color:#1f2937;line-height:1.55;word-break:break-word;overflow-wrap:anywhere"><h2 style="margin:0 0 12px;color:#1e3a8a">${esc(title)}</h2>${bodyHtml}${btn}<p style="color:#6b7280;font-size:12px;margin-top:28px">${why ? `${esc(why)}${unsub ? ` <a href="${esc(unsub)}" style="color:#6b7280">Stop these emails</a>` : ''}` : `You are receiving this because you have an account at ${NAME}. Manage email settings in your profile: ${BASE}/#profile${unsub ? ` | <a href="${esc(unsub)}" style="color:#6b7280">Unsubscribe from announcements</a>` : ''}`}</p></div></div></div>`;
}
const para = t => String(t).split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
export const PREVIEW_MAIL = '@preview.invalid';
export const queueMail = (email, name, subject, html) => String(email).endsWith(PREVIEW_MAIL) ? null : run('INSERT INTO mail_outbox(to_email,to_name,subject,html) VALUES(?,?,?,?)', email, name || '', subject, html);
export function notify(user, subject, text, button) { queueMail(user.email, user.name, subject, layout(subject, para(text), button)); }
export function notifyMany(users, subject, text, button) {
  const body = para(text);
  users = users.filter(u => !String(u.email).endsWith(PREVIEW_MAIL));
  tx(() => { for (const u of users) { const un = unsubLink(u.id); run('INSERT INTO mail_outbox(to_email,to_name,subject,html,unsub) VALUES(?,?,?,?,?)', u.email, u.name || '', subject, layout(subject, body, button, un), un); } });
  return users.length;
}

// A name in an email header is written as a MIME "encoded word" when it has letters outside plain ASCII (Adéọlá, Ọ̀ṣun)
const addr = (name, email) => { const n = String(name || '').replace(/["\r\n<>]/g, '').trim(); if (!n) return email; return (/^[\x20-\x7e]*$/.test(n) ? `"${n}"` : `=?UTF-8?B?${Buffer.from(n).toString('base64')}?=`) + ` <${email}>`; };
async function sendSes(r, c) {
  const m = /^(.*?)\s*<(.+)>$/.exec(FROM) || [0, '', FROM];
  const body = JSON.stringify({FromEmailAddress: addr(m[1], m[2]), Destination: {ToAddresses: [addr(r.to_name, r.to_email)]},
    Content: {Simple: {Subject: {Data: r.subject, Charset: 'UTF-8'}, Body: {Html: {Data: r.html, Charset: 'UTF-8'}},
      ...(r.unsub ? {Headers: [{Name: 'List-Unsubscribe', Value: `<${r.unsub}>`}, {Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click'}]} : {})}},
    ...(process.env.SES_CONFIG_SET ? {ConfigurationSetName: process.env.SES_CONFIG_SET} : {})});
  const url = `https://email.${c.region}.amazonaws.com/v2/email/outbound-emails`;
  const headers = signV4({method: 'POST', url, headers: {'content-type': 'application/json'}, body, region: c.region, service: 'ses', key: c.key, secret: c.secret});
  const x = await fetch(url, {method: 'POST', headers, body, signal: AbortSignal.timeout(20000)});
  if (!x.ok) throw new Error('SES ' + x.status + ' ' + (await x.text()).slice(0, 160));
}
async function deliver(r) {
  const to = {email: r.to_email, name: r.to_name}, ses = SES();
  if (ses) {
    try { await sendSes(r, ses); return 'sent'; }
    catch (e) { if (!process.env.BREVO_API_KEY) throw e; lastSesError = String(e.message).slice(0, 200); } // Brevo sends it instead, so nothing is lost while SES is being set up
  }
  if (process.env.RESEND_API_KEY) {
    const x = await fetch('https://api.resend.com/emails', {method: 'POST', headers: {Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify({from: FROM, to: [r.to_email], subject: r.subject, html: r.html, ...(r.unsub ? {headers: {'List-Unsubscribe': `<${r.unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'}} : {})}), signal: AbortSignal.timeout(15000)});
    if (!x.ok) throw new Error('Resend ' + x.status + ' ' + (await x.text()).slice(0, 120));
  } else if (process.env.BREVO_API_KEY) {
    const m = /^(.*?)\s*<(.+)>$/.exec(FROM) || [0, NAME, FROM];
    const x = await fetch('https://api.brevo.com/v3/smtp/email', {method: 'POST', headers: {'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify({sender: {name: m[1], email: m[2]}, to: [to], subject: r.subject, htmlContent: r.html, ...(r.unsub ? {headers: {'List-Unsubscribe': `<${r.unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'}} : {})}), signal: AbortSignal.timeout(15000)});
    if (!x.ok) throw new Error('Brevo ' + x.status + ' ' + (await x.text()).slice(0, 120));
  } else return 'skipped';
}
let busy = false, lastSesError = '';
export const sesLastError = () => lastSesError;
export const mailVia = () => SES() ? 'Amazon SES' + (process.env.BREVO_API_KEY ? ', with Brevo as backup' : '') : process.env.RESEND_API_KEY ? 'Resend' : process.env.BREVO_API_KEY ? 'Brevo' : '';
// the admin's test: straight through SES with no backup, so a setup problem shows its real message
export async function sesTest(to) {
  const c = SES(); if (!c) return {ok: false, error: 'Amazon SES is not set up yet: SES_REGION, SES_ACCESS_KEY_ID and SES_SECRET_ACCESS_KEY are missing.'};
  try { await sendSes({to_email: to.email, to_name: to.name, subject: 'Test email from Church Workers Academy', html: layout('Amazon SES is working', '<p>This test email was sent through Amazon SES.</p>')}, c); lastSesError = ''; return {ok: true}; }
  catch (e) { return {ok: false, error: String(e.message).slice(0, 300)}; }
}
async function tick() {
  if (busy) return; busy = true;
  try {
    const per = Number(process.env.MAIL_PER_SEC || 2);
    const rows = all("SELECT * FROM mail_outbox WHERE status='pending' AND next_at<=? ORDER BY id LIMIT ?", Date.now(), mailEnabled() ? per : 200);
    await Promise.all(rows.map(async r => {
      try { const s = await deliver(r); run('UPDATE mail_outbox SET status=?,err=? WHERE id=?', s || 'sent', '', r.id); }
      catch (e) {
        const t = r.tries + 1, msg = String(e.message).slice(0, 200);
        if (t >= 5) run("UPDATE mail_outbox SET status='failed',tries=?,err=? WHERE id=?", t, msg, r.id);
        else run('UPDATE mail_outbox SET tries=?,next_at=?,err=? WHERE id=?', t, Date.now() + t * 60000, msg, r.id);
      }
    }));
  } catch (e) { console.error('mail worker', e.message); } // e.g. the database is busy for a moment: try again on the next tick
  finally { busy = false; }
}
export const startMailWorker = () => { setInterval(tick, 1000).unref(); };
export const mailTick = tick;
