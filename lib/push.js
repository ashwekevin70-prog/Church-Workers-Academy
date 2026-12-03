import crypto from 'node:crypto';
import {get, all, run} from './db.js';
import {setting, setSetting} from './core.js';

// Web Push with VAPID. Messages carry no payload: the browser shows a generic
// "new announcement" notice, and tapping it opens the board.
let KEYS;
function keys() {
  if (KEYS) return KEYS;
  let pub = setting('vapid_pub'), priv = setting('vapid_priv');
  if (!pub || !priv) {
    const k = crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
    const j = k.publicKey.export({format: 'jwk'});
    pub = Buffer.concat([Buffer.from([4]), Buffer.from(j.x, 'base64url'), Buffer.from(j.y, 'base64url')]).toString('base64url');
    priv = k.privateKey.export({type: 'pkcs8', format: 'pem'});
    setSetting('vapid_pub', pub); setSetting('vapid_priv', priv);
  }
  return (KEYS = {pub, priv: crypto.createPrivateKey(priv)});
}
export const vapidPublic = () => keys().pub;
export function vapidJwt(aud) {
  const h = Buffer.from(JSON.stringify({typ: 'JWT', alg: 'ES256'})).toString('base64url');
  const p = Buffer.from(JSON.stringify({aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'mailto:' + (process.env.CONTACT_EMAIL || 'admin@example.org')})).toString('base64url');
  const sig = crypto.sign('sha256', Buffer.from(h + '.' + p), {key: keys().priv, dsaEncoding: 'ieee-p1363'});
  return h + '.' + p + '.' + sig.toString('base64url');
}
async function one(s) {
  try {
    const u = new URL(s.endpoint);
    const r = await fetch(s.endpoint, {method: 'POST', headers: {TTL: '86400', Urgency: 'normal', Authorization: `vapid t=${vapidJwt(u.origin)}, k=${keys().pub}`, 'Content-Length': '0'}, signal: AbortSignal.timeout(10000)});
    if (r.status === 404 || r.status === 410) run('DELETE FROM push_subs WHERE id=?', s.id);
  } catch {}
}
export async function pushTo(userIds) {
  const subs = userIds ? all(`SELECT * FROM push_subs WHERE user_id IN (${userIds.map(Number).join(',') || 0})`) : all('SELECT * FROM push_subs');
  let i = 0;
  await Promise.all(Array.from({length: 20}, async () => { while (i < subs.length) await one(subs[i++]); }));
  return subs.length;
}
