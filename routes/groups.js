// Group sign-up for Pastors, in two ways. The main one is the Church link: the Pastor registers the Church once, shares
// one link, and each worker registers from it. The other is a typed list: a Pastor puts forward a list of workers for one programme. Each worker gets a private
// invitation by email, applies from it (no account needed), and chooses whether the Pastor may follow their progress.
// Admission follows the programme's own settings, the same as any other application. Nothing here takes payment:
// for a paid programme the Pastor can then pay for the same workers from the sponsor page.
import {get, all, run, tx} from '../lib/db.js';
import {bad, v, isEmail, setting, throttle, rid, mailOk, botCheck, Raw, BASE} from '../lib/core.js';
import {qrSvg} from '../lib/qr.js';
import {notify} from '../lib/mail.js';
import {pitchMail} from '../lib/words.js';
import {progressOf} from '../lib/domain.js';
import {paceOf} from './growth.js';
import {logEvent} from '../lib/activity.js';
import {applyPublic, humanCheck} from './admissions.js';
import {isOpen, closedError} from './waitlist.js';
import {churchRegistered} from '../lib/leads.js';

const MAX = 100;
const invite = (pastor, church, prog, m) => notify({email: m.email, name: m.name}, `${pastor.name} has put you forward for ${prog.title}`,
  `${pastor.name}${church ? ' of ' + church : ''} has put you forward for ${prog.title} at Church Workers Academy.${prog.fee > 0 ? '' : ' The course is free.'}\n\nThis is training for the work you do in your Church, or are about to begin. You study online, on your phone or computer.${pitchMail(prog.title)}\n\nTo take your place, apply with the button below. It takes a few minutes. Your name and email are filled in for you.\n\nWhen you apply, you choose whether your Pastor may follow your progress. Your marks and messages always stay private.\n\nIf you do not know this Pastor, ignore this email and nothing more will happen.`,
  {text: 'Apply now', url: BASE + '/#join/' + m.invite_key});

// "Ada Obi, ada@example.org" or "ada@example.org Ada Obi", one worker a line
export function parseWorkers(text) {
  const out = [], seen = new Set(), bads = [];
  for (const line of String(text || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)) {
    const m = line.match(/[^\s,;<>]+@[^\s,;<>]+/), email = m ? m[0].toLowerCase() : '';
    const name = v(line.replace(m ? m[0] : '', '').replace(/[<>,;\t]+/g, ' ').replace(/\s+/g, ' '), 100);
    if (!isEmail(email) || name.length < 2) { bads.push(line.slice(0, 60)); continue; }
    if (!seen.has(email)) { seen.add(email); out.push({name, email}); }
  }
  return {workers: out, bads};
}

export default function (r) {
  r('POST', 'group/start', 'any', c => {
    if (!c.u.email_verified) bad('Please confirm your email first. Check your inbox for the link.', 403);
    throttle('grp:' + c.u.id, 6, 3600e3);
    const prog = get('SELECT * FROM programs WHERE id=? AND active=1', Number(c.b.program_id)); if (!prog) bad('Choose a programme');
    if (!isOpen(prog)) closedError(prog);
    const church = v(c.b.church, 120) || c.u.church || ''; if (church.length < 2) bad('Enter the name of your church');
    const {workers, bads} = parseWorkers(c.b.workers);
    if (bads.length) bad(`Please check this line: "${bads[0]}". Write one worker a line, with their name and email.`);
    if (!workers.length) bad('Add at least one worker, with their name and email');
    if (workers.length > MAX) bad(`You can put forward up to ${MAX} workers at a time`);
    const total = get('SELECT COUNT(*) AS n FROM group_members gm JOIN pastor_groups g ON g.id=gm.group_id WHERE g.pastor_id=? AND gm.created>datetime(\'now\',\'-1 day\')', c.u.id).n;
    if (total + workers.length > 300) bad('That is more than 300 invitations in one day. Please send the rest tomorrow.', 429);
    // a worker already invited to this programme by this Pastor, or already holding a place, is skipped
    const already = [], fresh = [];
    for (const w of workers) {
      const u = get('SELECT id FROM users WHERE email=?', w.email);
      const placed = u && get("SELECT 1 AS ok FROM enrollments WHERE user_id=? AND program_id=? AND status IN ('pending_payment','active','completed')", u.id, prog.id);
      const asked = get("SELECT 1 AS ok FROM group_members gm JOIN pastor_groups g ON g.id=gm.group_id WHERE g.pastor_id=? AND g.program_id=? AND lower(gm.email)=? AND gm.status IN ('invited','applied')", c.u.id, prog.id, w.email);
      (placed || asked ? already : fresh).push(w);
    }
    if (!fresh.length) bad('Every worker on the list already has an invitation or a place in this programme.', 409);
    let gid;
    tx(() => {
      gid = Number(run('INSERT INTO pastor_groups(pastor_id,program_id,church) VALUES(?,?,?)', c.u.id, prog.id, church).lastInsertRowid);
      for (const w of fresh) { w.invite_key = rid(18); run('INSERT INTO group_members(group_id,name,email,invite_key) VALUES(?,?,?,?)', gid, w.name, w.email, w.invite_key); }
    });
    let sent = 0; for (const w of fresh) if (mailOk(w.email)) { invite(c.u, church, prog, w); sent++; }
    if (!c.u.church) run('UPDATE users SET church=? WHERE id=?', church, c.u.id);
    logEvent(c.u, 'group', `${fresh.length} workers put forward for ${prog.title}`, {ref: 'programme:' + prog.id, ip: c.ip});
    return {group_id: gid, invited: fresh.length, sent, skipped: already.map(w => w.email), paid: prog.fee > 0, emails: fresh.map(w => w.email)};
  });

  // the Pastor's own groups and how each worker is doing (progress only for workers who agreed to share it)
  r('GET', 'group/mine', 'any', c => all('SELECT g.id,g.church,g.created,g.link_key,g.link_on,p.title,p.id AS program_id,p.fee FROM pastor_groups g JOIN programs p ON p.id=g.program_id WHERE g.pastor_id=? ORDER BY g.id DESC LIMIT 100', c.u.id).map(g => ({...g, link: g.link_key ? linkUrl(g.link_key) : '',
    members: all('SELECT gm.id,gm.name,gm.email,gm.status,gm.share,gm.created,a.status AS app_status,a.enrollment_id FROM group_members gm LEFT JOIN applications a ON a.id=gm.application_id WHERE gm.group_id=? ORDER BY gm.id', g.id).map(m => {
      const out = {id: m.id, name: m.name, email: m.email, stage: m.status === 'invited' ? 'invited' : m.app_status === 'rejected' ? 'not admitted' : m.app_status === 'submitted' ? 'applied' : 'admitted', shared: !!m.share};
      const e = m.enrollment_id && get('SELECT * FROM enrollments WHERE id=?', m.enrollment_id);
      if (e) out.stage = e.status === 'completed' ? 'completed' : e.status === 'pending_payment' ? 'to pay' : e.status === 'active' ? 'studying' : out.stage;
      if (e && m.share && e.status !== 'pending_payment') { const pr = progressOf(e.id, e.program_id), pc = paceOf(e, pr.total, pr.done); Object.assign(out, {done: pr.done, total: pr.total, pace: pc ? pc.state : null}); }
      return out;
    })})));

  // ---------- the Church link: one link, and each worker registers from it ----------
  const linkUrl = key => BASE + '/#church/' + key;
  r('POST', 'group/link', 'any', c => {
    throttle('gl:' + c.u.id, 20, 3600e3);
    const prog = get('SELECT * FROM programs WHERE id=? AND active=1', Number(c.b.program_id)); if (!prog) bad('Choose a programme');
    if (!isOpen(prog)) closedError(prog);
    const church = v(c.b.church, 120); if (church.length < 2) bad('Enter the name of your church');
    // one link for each programme: asking again gives the same link back
    const old = get('SELECT * FROM pastor_groups WHERE pastor_id=? AND program_id=? AND link_key IS NOT NULL', c.u.id, prog.id);
    let key = old && old.link_key;
    if (old) run('UPDATE pastor_groups SET church=?,link_on=1 WHERE id=?', church, old.id);
    else { key = rid(8); run('INSERT INTO pastor_groups(pastor_id,program_id,church,link_key,link_on) VALUES(?,?,?,?,1)', c.u.id, prog.id, church, key); }
    if (!c.u.church) run('UPDATE users SET church=? WHERE id=?', church, c.u.id);
    if (!old) logEvent(c.u, 'group', `Church link made for ${prog.title}`, {ref: 'programme:' + prog.id, ip: c.ip});
    if (c.b.lead) churchRegistered(c.b.lead, {church, email: c.u.email, groupId: get('SELECT id FROM pastor_groups WHERE link_key=?', key).id}); // they came from a message we sent
    return {key, url: linkUrl(key), church, programme: prog.title};
  });
  // on or off, or a new address (the old one stops working)
  r('POST', 'group/link/:id', 'any', c => {
    throttle('gl:' + c.u.id, 20, 3600e3);
    const g = get('SELECT * FROM pastor_groups WHERE id=? AND pastor_id=? AND link_key IS NOT NULL', Number(c.p[0]), c.u.id); if (!g) bad('Not found', 404);
    if (c.b.renew) run('UPDATE pastor_groups SET link_key=?,link_on=1 WHERE id=?', rid(8), g.id); else run('UPDATE pastor_groups SET link_on=? WHERE id=?', c.b.on ? 1 : 0, g.id);
    return {ok: true};
  });
  // someone who is not this Pastor's worker comes off the list; their own place in the school is not touched
  r('POST', 'group/remove/:id', 'any', c => {
    const m = get('SELECT gm.id FROM group_members gm JOIN pastor_groups g ON g.id=gm.group_id WHERE gm.id=? AND g.pastor_id=?', Number(c.p[0]), c.u.id); if (!m) bad('Not found', 404);
    run('DELETE FROM group_members WHERE id=?', m.id); return {ok: true};
  });
  const byLink = c => {
    throttle('cl:' + c.ip, 600, 3600e3); // a whole Church may register on one Wi-Fi
    const k = String(c.p[0] || ''), g = /^[a-f0-9]{16}$/.test(k) && get('SELECT * FROM pastor_groups WHERE link_key=?', k);
    if (!g || !g.link_on) bad('This Church link is not in use. Ask your Pastor for the newest one.', 404); return g;
  };
  r('GET', 'church-link/:s', null, c => {
    const g = byLink(c), prog = get('SELECT id,title,fee,active,admission FROM programs WHERE id=?', g.program_id), pastor = get('SELECT name FROM users WHERE id=?', g.pastor_id);
    return {church: g.church, pastor: pastor ? pastor.name : '', program_id: prog.id, programme: prog.title, fee: prog.fee, open: !!prog.active && isOpen(prog) && setting('intake_open', '1') === '1'};
  });
  r('GET', 'church-link/:s/qr', null, c => new Raw({type: 'image/svg+xml', body: qrSvg(linkUrl(byLink(c).link_key), {scale: 8}), headers: {'Cache-Control': 'private, max-age=300'}}));
  r('POST', 'church-link/:s', null, async c => {
    const g = byLink(c); throttle('adm:' + c.ip, Number(process.env.REG_PER_IP_HOUR) || 150, 3600e3); botCheck(c, 3000);
    await humanCheck(c);
    const email = c.u ? c.u.email : v(c.b.email, 200).toLowerCase(); throttle('adme:' + email, 6, 3600e3);
    const prog = get('SELECT * FROM programs WHERE id=? AND active=1', g.program_id); if (!prog) bad('This programme is not open right now');
    const pastor = get('SELECT name FROM users WHERE id=?', g.pastor_id);
    return applyPublic({...c.b, email, church: g.church, pastor_name: pastor ? pastor.name : g.church, confirm: c.b.consent}, prog, c.ip, null, g, c.u);
  });

  // send an invitation again (only while the worker has not applied)
  r('POST', 'group/remind/:id', 'any', c => {
    throttle('grr:' + c.u.id, 30, 3600e3);
    const m = get("SELECT gm.*,g.church,g.program_id FROM group_members gm JOIN pastor_groups g ON g.id=gm.group_id WHERE gm.id=? AND g.pastor_id=?", Number(c.p[0]), c.u.id); if (!m) bad('Not found', 404);
    if (m.status !== 'invited') bad('This worker has already applied', 409);
    if (!mailOk(m.email)) bad('We have emailed this worker several times today. Please try again tomorrow.', 429);
    invite(c.u, m.church, get('SELECT * FROM programs WHERE id=?', m.program_id), m); return {ok: true};
  });

  // the worker's invitation (public: the private key in the link is the only way in)
  const member = key => {
    const m = get("SELECT gm.*,g.church,g.program_id,g.pastor_id FROM group_members gm JOIN pastor_groups g ON g.id=gm.group_id WHERE gm.invite_key=?", String(key || '').slice(0, 40));
    if (!m) bad('This invitation link is not valid. Ask your Pastor to send it again.', 404); return m;
  };
  r('GET', 'join/:s', null, c => {
    throttle('jn:' + c.ip, 120, 3600e3);
    const m = member(c.p[0]), prog = get('SELECT id,title,fee,active,admission FROM programs WHERE id=?', m.program_id), pastor = get('SELECT name FROM users WHERE id=?', m.pastor_id);
    return {name: m.name, email: m.email, church: m.church, pastor: pastor ? pastor.name : '', program_id: prog.id, programme: prog.title, fee: prog.fee, open: !!prog.active && isOpen(prog), done: m.status !== 'invited'};
  });
  r('POST', 'join/:s', null, async c => {
    throttle('jn:' + c.ip, 60, 3600e3);
    await humanCheck(c);
    const m = member(c.p[0]); if (m.status !== 'invited') bad('You have already applied with this invitation. Check your email for the next step.', 409);
    const prog = get('SELECT * FROM programs WHERE id=? AND active=1', m.program_id); if (!prog) bad('This programme is not open right now');
    const pastor = get('SELECT name FROM users WHERE id=?', m.pastor_id);
    return applyPublic({...c.b, email: m.email, church: v(c.b.church, 120) || m.church, pastor_name: v(c.b.pastor_name, 100) || (pastor ? pastor.name : '')}, prog, c.ip, m);
  });
}
