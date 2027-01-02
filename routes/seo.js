// Search engines and AI assistants: site verification codes, IndexNow (new and changed pages are announced at once to
// Bing, Yandex, Seznam and others, and through Bing to the AI assistants that search with it), and the facts about the
// school that every page describes in structured data.
import crypto from 'node:crypto';
import {BASE, setting, setSetting, v, audit} from '../lib/core.js';
import {socialsOut, contactInfo} from './site.js';
import {bust} from './auth.js';

const ADMIN = ['admin'];
// a whole pasted tag, or the DNS form google-site-verification=CODE, is reduced to the code
const code = s => String(s || '').trim().replace(/^.*content=["']?([^"'\s>]+).*$/s, '$1').replace(/^google-site-verification\s*[=:]?\s*/i, '').replace(/[^A-Za-z0-9_\-:.]/g, '').slice(0, 120);
export const verifyMeta = () => {
  const g = code(setting('google_verify', '')), b = setting('bing_verify', '');
  return (g ? `<meta name="google-site-verification" content="${g}">` : '') + (b ? `<meta name="msvalidate.01" content="${b}">` : '');
};
export const DESCRIPTION = 'Church Workers Academy trains the people who serve the local Church: Church workers, ministry leaders and Pastors. It is the flagship online campus of The School of the Local Church. The training covers ministry operations, Christian leadership, pastoral ministry, Church administration and governance, in 21-day programmes that are biblical, practical and assessed. New students can begin with a free 7-day course.';
export const org = () => {
  const same = socialsOut().map(s => s.url).filter(Boolean);
  return {'@type': 'EducationalOrganization', '@id': BASE + '/#org', name: 'Church Workers Academy', alternateName: 'CWA', url: BASE + '/', logo: {'@type': 'ImageObject', url: BASE + '/icon-512.png', width: 512, height: 512},
    ...(() => { const c = contactInfo(); return {...(c.email ? {email: c.email} : {}), ...(c.address ? {address: {'@type': 'PostalAddress', streetAddress: c.address.split(',')[0], addressLocality: 'Bwari, Abuja', addressCountry: 'NG'}} : {})}; })(),
    description: DESCRIPTION, parentOrganization: {'@type': 'EducationalOrganization', name: 'The School of the Local Church'}, ...(same.length ? {sameAs: same} : {})};
};
export const website = () => ({'@type': 'WebSite', '@id': BASE + '/#site', url: BASE + '/', name: 'Church Workers Academy', description: DESCRIPTION, inLanguage: 'en', publisher: {'@id': BASE + '/#org'}});

// ---------- IndexNow ----------
export function indexNowKey() {
  let k = setting('indexnow_key', ''); if (!/^[a-f0-9]{32}$/.test(k)) { k = crypto.randomBytes(16).toString('hex'); setSetting('indexnow_key', k); } return k;
}
const live = () => /^https:\/\//.test(BASE) && !/localhost|127\.0\.0\.1/.test(BASE) && process.env.NODE_ENV !== 'test' && !process.env.SEED_SAMPLE;
export function announce(paths) {
  if (!live() || !paths.length) return;
  const key = indexNowKey(), host = new URL(BASE).host;
  fetch('https://api.indexnow.org/indexnow', {method: 'POST', headers: {'content-type': 'application/json; charset=utf-8'}, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({host, key, keyLocation: `${BASE}/${key}.txt`, urlList: paths.map(p => BASE + p)})})
    .then(r => setSetting('indexnow_last', `${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC: ${r.status}`)).catch(() => {});
}

export default function (r) {
  r('GET', 'admin/seo', ADMIN, () => ({google_verify: setting('google_verify', ''), bing_verify: setting('bing_verify', ''), sitemap: BASE + '/sitemap.xml', rss: BASE + '/blog/rss.xml', llms: BASE + '/llms.txt', indexnow_last: setting('indexnow_last', ''), live: live()}));
  r('PUT', 'admin/seo', ADMIN, c => {
    setSetting('google_verify', code(v(c.b.google_verify, 400))); setSetting('bing_verify', code(v(c.b.bing_verify, 400)));
    audit(c.u.id, 'seo-settings', 'settings'); bust(); return {ok: true, google_verify: setting('google_verify', ''), bing_verify: setting('bing_verify', '')};
  });
}
