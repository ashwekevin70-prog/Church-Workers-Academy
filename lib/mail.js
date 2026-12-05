import {get, all, run, tx} from './db.js';
import {esc, BASE, setting, unsubLink} from './core.js';

export const mailEnabled = () => !!(process.env.RESEND_API_KEY || process.env.BREVO_API_KEY);
const FROM = process.env.MAIL_FROM || 'Church Workers Academy <no-reply@example.org>';
const NAME = 'Church Workers Academy';

export function layout(title, bodyHtml, button, unsub, why) {
  const btn = button ? `<p style="margin:24px 0"><a href="${esc(button.url)}" style="background:#14284b;color:#fff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600">${esc(button.text)}</a></p>` : '';
  return `<div style="background:#f3efe4;padding:20px;font-family:Arial,sans-serif"><div style="max-width:560px;margin:auto;background:#fff;border-radius:12px;overflow:hidden"><div style="background:#14284b;color:#fff;padding:16px 22px;font-size:18px;font-weight:700">${NAME}</div><div style="padding:22px;color:#1f2937;line-height:1.55"><h2 style="margin:0 0 12px;color:#1e3a8a">${esc(title)}</h2>${bodyHtml}${btn}<p style="color:#6b7280;font-size:12px;margin-top:28px">${why ? `${esc(why)}${unsub ? ` <a href="${esc(unsub)}" style="color:#6b7280">Stop these emails</a>` : ''}` : `You are receiving this because you have an account at ${NAME}. Manage email settings in your profile: ${BASE}/#profile${unsub ? ` | <a href="${esc(unsub)}" style="color:#6b7280">Unsubscribe from announcements</a>` : ''}`}</p></div></div></div>`;
}
const para = t => String(t).split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
export const queueMail = (email, name, subject, html) => run('INSERT INTO mail_outbox(to_email,to_name,subject,html) VALUES(?,?,?,?)', email, name || '', subject, html);
export function notify(user, subject, text, button) { queueMail(user.email, user.name, subject, layout(subject, para(text), button)); }
export function notifyMany(users, subject, text, button) {
  const body = para(text);
  tx(() => { for (const u of users) { const un = unsubLink(u.id); run('INSERT INTO mail_outbox(to_email,to_name,subject,html,unsub) VALUES(?,?,?,?,?)', u.email, u.name || '', subject, layout(subject, body, button, un), un); } });
  return users.length;
}

async function deliver(r) {
  const to = {email: r.to_email, name: r.to_name};
  if (process.env.RESEND_API_KEY) {
    const x = await fetch('https://api.resend.com/emails', {method: 'POST', headers: {Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify({from: FROM, to: [r.to_email], subject: r.subject, html: r.html, ...(r.unsub ? {headers: {'List-Unsubscribe': `<${r.unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'}} : {})}), signal: AbortSignal.timeout(15000)});
    if (!x.ok) throw new Error('Resend ' + x.status + ' ' + (await x.text()).slice(0, 120));
  } else if (process.env.BREVO_API_KEY) {
    const m = /^(.*?)\s*<(.+)>$/.exec(FROM) || [0, NAME, FROM];
    const x = await fetch('https://api.brevo.com/v3/smtp/email', {method: 'POST', headers: {'api-key': process.env.BREVO_API_KEY, 'Content-Type': 'application/json'}, body: JSON.stringify({sender: {name: m[1], email: m[2]}, to: [to], subject: r.subject, htmlContent: r.html, ...(r.unsub ? {headers: {'List-Unsubscribe': `<${r.unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'}} : {})}), signal: AbortSignal.timeout(15000)});
    if (!x.ok) throw new Error('Brevo ' + x.status + ' ' + (await x.text()).slice(0, 120));
  } else return 'skipped';
}
let busy = false;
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
