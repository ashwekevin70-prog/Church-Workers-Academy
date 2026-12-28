// What the Academy can change without a developer: the name, the home page, social media links,
// the donation page and the wording of the certificate. (Logo, signature and certificate background are uploaded in routes/extras.js.)
import {get, all} from '../lib/db.js';
import {bad, v, setting, setSetting, audit, intOr} from '../lib/core.js';

const ADMIN = ['admin'];
export const DEFAULT_HOME = {
  statement: 'Trained workers. Strong leaders. Healthy Churches.',
  headline: 'Equipping those who serve the local Church',
  sub: 'You love God. Now learn to serve well.\nPractical biblical education and professional ministry training, online, for Church workers, ministry leaders and Pastors.', // a new line starts a new paragraph
  about: 'Church Workers Academy is the flagship online campus of The School of the Local Church, an institution that equips workers, leaders and Pastors for effective service in the local Church. A Church is only as well served as its people are trained. Our students are the people who keep the local Church running week after week. We give them sound biblical teaching, practical skill and a marked record of what they have learned. You study online, on your phone or computer, inside a 21-day intake, and every programme ends in assessed work and a certificate anyone can check.',
  tracks: [
    {level: 'Level 100', title: 'Church Workers', text: 'Training for faithful, productive and effective Church workers. Certificate in Ministry Operations, Diploma in Specialized Ministry, Advanced Diploma in Ministry Practice.', who: 'For new converts, volunteers and department heads.'},
    {level: 'Level 200', title: 'Church Leaders', text: 'Training for departmental, branch and ministry leaders. Certificate in Christian Leadership Foundations, Diploma in Strategic Ministry Leadership, Advanced Diploma in Organizational Leadership.', who: 'For cell leaders, elders, deacons, administrators and branch leaders.'},
    {level: 'Level 300', title: 'Pastors', text: 'Training for pastoral ministry, leadership and care. Certificate in Pastoral Ministry Foundations, Diploma in Pastoral Leadership and Care, Advanced Diploma in Pastoral Administration.', who: 'For Pastors, assistant Pastors, ordained clergy and Church planters.'},
    {level: 'Level 400', title: 'Executive Leadership', text: 'One programme: the Executive Diploma in Pastoral Governance. Legal and spiritual oversight, finance, succession and vision.', who: 'For senior Pastors and overseers.'},
    {level: 'Level 500', title: 'Church Growth', text: 'One programme: the Executive Diploma in Church Growth. Soul winning and the practical issues of growing a healthy Church.', who: 'For Pastors and leaders who carry the growth of a Church.'}
  ],
  steps: [
    {t: 'Choose', d: 'Pick the programme for your level of service.'},
    {t: 'Apply', d: 'Fill in one application form. Our prospectus comes to your email straight away.'},
    {t: 'Be admitted and pay', d: 'When you are admitted, pay your tuition from the private link we send you. Your login details follow at once.'},
    {t: 'Study', d: 'Your lessons open on the first day of your 21-day intake. Take each exam when you are ready and see the result straight after it.'}
  ],
  features: [
    {t: 'Lecture notes', d: 'Read every handout online, on any device. Handouts are view-only.'},
    {t: 'Video and audio lectures', d: 'Stream lectures on any device. They play on the course page and are not offered for download.'},
    {t: 'Announcements', d: 'Get notices on your phone, laptop and email.'},
    {t: 'Alumni forum', d: 'After you graduate you keep your materials and join the alumni community.'}
  ]
};
// the first wording of the headline and introduction: a school that saved it unchanged gets the new wording above
const EARLIER_SUBS = ['Practical biblical education and professional ministry training for Church workers, ministry leaders and Pastors.',
  'Your workers love God. Now train them to serve well. Practical biblical education and professional ministry training, online, for Church workers, ministry leaders and Pastors.',
  'You love God. Now learn to serve well. Practical biblical education and professional ministry training, online, for Church workers, ministry leaders and Pastors.']; // also lines the school wrote, not edits
const FIRST_HOME = {headline: 'Equipping those who serve the local church.', sub: 'Practical biblical education and professional ministry training for church workers, ministry leaders and pastors.'};
export const SOCIALS = [
  ['facebook', 'Facebook', 'https://facebook.com/'], ['instagram', 'Instagram', 'https://instagram.com/'], ['youtube', 'YouTube', 'https://youtube.com/@'],
  ['x', 'X (Twitter)', 'https://x.com/'], ['tiktok', 'TikTok', 'https://tiktok.com/@'], ['telegram', 'Telegram', 'https://t.me/'],
  ['linkedin', 'LinkedIn', 'https://linkedin.com/company/'], ['whatsapp', 'WhatsApp channel or group', ''], ['website', 'Website', '']
];
const DEFAULT_PURPOSES = ['Scholarship fund', 'General support', 'Teaching materials'];
const DEFAULT_AMOUNTS = [10, 25, 50, 100, 250];
const clip = (s, n) => String(s ?? '').trim().slice(0, n);
const json = (key, fallback) => { try { const j = JSON.parse(setting(key, '')); return j && typeof j === 'object' ? j : fallback; } catch { return fallback; } };

export function homeContent() {
  const saved = json('home_json', {}), out = {};
  for (const k of ['statement', 'headline', 'sub', 'about']) out[k] = typeof saved[k] === 'string' && saved[k].trim() && saved[k].trim() !== FIRST_HOME[k] && !EARLIER_SUBS.includes(saved[k].trim()) ? saved[k] : DEFAULT_HOME[k];
  for (const k of ['tracks', 'steps', 'features']) out[k] = DEFAULT_HOME[k].map((d, i) => { const s = Array.isArray(saved[k]) && saved[k][i] && typeof saved[k][i] === 'object' ? saved[k][i] : {}; return Object.fromEntries(Object.keys(d).map(f => [f, typeof s[f] === 'string' && s[f].trim() ? s[f] : d[f]])); });
  return out;
}
// a handle such as "@gracedale" or a full https address becomes a safe link; anything else is refused
export function socialUrl(key, val) {
  const s = String(val || '').trim(); if (!s) return '';
  const def = SOCIALS.find(x => x[0] === key); if (!def) return '';
  if (/^https:\/\//i.test(s)) { try { const u = new URL(s); if (u.protocol !== 'https:' || !u.hostname.includes('.')) return null; return u.toString(); } catch { return null; } }
  if (!def[2]) return null;
  const h = s.replace(/^@/, ''); return /^[A-Za-z0-9._-]{2,60}$/.test(h) ? def[2] + h : null;
}
export const socialsOut = () => { const saved = json('socials', {}); return SOCIALS.map(([k, label]) => ({key: k, label, url: socialUrl(k, saved[k]) || ''})).filter(x => x.url); };
export const donatePurposes = () => { const l = setting('donate_purposes', '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 8); return l.length ? l : DEFAULT_PURPOSES; };
export const donateAmounts = () => { const l = setting('donate_amounts', '').split(/[,\s]+/).map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 1e5).slice(0, 8); return l.length ? l : DEFAULT_AMOUNTS; };
function donateInfo() {
  const bank = {name: setting('bank_name', ''), account_name: setting('bank_account_name', ''), account_number: setting('bank_account_number', '')};
  const raised = get("SELECT COALESCE(SUM(amount),0) AS n,COUNT(DISTINCT lower(email)) AS donors FROM payments WHERE kind='gift' AND status='paid' AND purpose=?", donatePurposes()[0]);
  const all_ = get("SELECT COALESCE(SUM(amount),0) AS n,COUNT(DISTINCT lower(email)) AS donors FROM payments WHERE kind='gift' AND status='paid'");
  const places = get("SELECT COUNT(*) AS n FROM vouchers WHERE label='Scholarship' AND status IN ('used','unused')").n + get('SELECT COUNT(*) AS n FROM intake_award_uses').n;
  return {intro: (setting('donate_intro', '').trim() || 'Your gift helps train a Church worker who is willing to serve but cannot afford tuition. One trained worker strengthens a whole Church. Every dollar is accounted for.'), thanks: (setting('donate_thanks', '').trim() || 'Thank you. Your gift is already at work.'), purposes: donatePurposes(), amounts: donateAmounts(), bank: bank.account_number ? bank : null, impact: {scholarship_raised: raised.n, total_raised: all_.n, donors: all_.donors, places_funded: places}};
}
// the Academy's postal address and email, shown on the Contact page, in the footer and to search engines
export const contactInfo = () => ({address: setting('contact_address', '24 Henry Nwachukwu Street, Bwari Extension, Bwari, Abuja, Nigeria'), email: setting('contact_email', 'admin@churchworkersacademy.com')});
// Home page figures. Each number is counted from the records, never typed in, and only shown once it is big enough
// to mean something, so the page never boasts about small numbers. The admin can hide the row.
export const FIGURE_MIN = {students: 50, countries: 3, graduates: 10};
let figCache = {t: 0, v: null};
export function homeFigures(fresh = false) {
  if (!fresh && setting('show_figures', '1') !== '1') return [];
  if (fresh || !figCache.v || Date.now() - figCache.t > 600e3) {
    figCache = {t: Date.now(), v: {
      students: get("SELECT COUNT(DISTINCT e.user_id) AS n FROM enrollments e JOIN users u ON u.id=e.user_id WHERE e.status IN ('active','completed') AND u.role='student' AND u.preview_of IS NULL AND u.removed_at IS NULL").n,
      countries: get("SELECT COUNT(DISTINCT lower(trim(u.country))) AS n FROM enrollments e JOIN users u ON u.id=e.user_id WHERE e.status IN ('active','completed') AND u.role='student' AND u.preview_of IS NULL AND u.removed_at IS NULL AND trim(COALESCE(u.country,''))<>''").n,
      graduates: get("SELECT COUNT(DISTINCT user_id) AS n FROM certificates WHERE status='valid'").n}};
  }
  const v = figCache.v, label = {students: 'students enrolled', countries: 'countries', graduates: 'graduates with a certificate'};
  return ['students', 'countries', 'graduates'].filter(k => v[k] >= FIGURE_MIN[k]).map(k => ({key: k, n: v[k], label: label[k]}));
}
export function siteInfo() {
  const free = get('SELECT id,title,about,duration,fee,admission,closed_note FROM programs WHERE active=1 AND fee=0 ORDER BY pos,id LIMIT 1') || null;
  return {name: setting('site_name', 'Church Workers Academy'), home: homeContent(), figures: homeFigures(), socials: socialsOut(), contact: contactInfo(), donate: donateInfo(), free, cert: {footer: setting('cert_footer', '')}};
}

export default function (r, bust = () => {}) {
  r('GET', 'admin/site', ADMIN, () => {
    const saved = json('socials', {});
    homeFigures(true); const fv = figCache.v || {students: 0, countries: 0, graduates: 0};
    return {name: setting('site_name', 'Church Workers Academy'), home: homeContent(), show_figures: setting('show_figures', '1') === '1', figure_counts: fv, figure_min: FIGURE_MIN, defaults: DEFAULT_HOME, socials: Object.fromEntries(SOCIALS.map(([k]) => [k, saved[k] || ''])), social_labels: SOCIALS.map(([k, l, base]) => ({key: k, label: l, handle: !!base})),
      donate: {intro: setting('donate_intro', ''), thanks: (setting('donate_thanks', '').trim() || ''), purposes: donatePurposes().join('\n'), amounts: donateAmounts().join(', '), bank_name: setting('bank_name', ''), bank_account_name: setting('bank_account_name', ''), bank_account_number: setting('bank_account_number', '')},
      cert: {footer: setting('cert_footer', '')}, contact: contactInfo(),
      uploads: {logo: !!setting('brand_logo', ''), signature: !!setting('brand_signature', ''), hero: !!setting('brand_hero', '')}};
  });
  r('PUT', 'admin/site', ADMIN, c => {
    const b = c.b || {};
    // check everything first so a refused save changes nothing
    const socials = {}; for (const [k, label] of SOCIALS) { const val = clip(b.socials && b.socials[k], 200), u = val ? socialUrl(k, val) : ''; if (val && u === null) bad(`${label}: enter a handle such as @gracedale or a full link starting with https://`); socials[k] = val; }
    const home = {}, h = b.home || {};
    for (const k of ['statement', 'headline', 'sub', 'about']) home[k] = clip(h[k], k === 'about' ? 900 : k === 'sub' ? 500 : k === 'statement' ? 90 : 220);
    const shape = {tracks: ['level', 'title', 'text', 'who'], steps: ['t', 'd'], features: ['t', 'd']};
    for (const [k, fields] of Object.entries(shape)) home[k] = DEFAULT_HOME[k].map((_, i) => Object.fromEntries(fields.map(f => [f, clip(h[k] && h[k][i] && h[k][i][f], f === 'text' || f === 'd' ? 300 : 120)])));
    const d = b.donate || {}, amounts = String(d.amounts || '').split(/[,\s]+/).filter(Boolean).map(Number);
    if (amounts.some(n => !Number.isInteger(n) || n < 1 || n > 1e5)) bad('Suggested donation amounts must be whole dollars between 1 and 100,000');
    const purposes = String(d.purposes || '').split('\n').map(x => x.trim()).filter(Boolean);
    if (purposes.length > 8 || purposes.some(x => x.length > 60)) bad('Give up to 8 donation purposes, each under 60 characters');
    const ct = b.contact || {}, cemail = clip(ct.email, 120);
    if (cemail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cemail)) bad('Enter a valid contact email address');
    const acct = clip(d.bank_account_number, 20); if (acct && !/^[0-9 -]{6,20}$/.test(acct)) bad('The account number should contain only digits');
    if (b.show_figures !== undefined) setSetting('show_figures', b.show_figures ? '1' : '0');
    setSetting('site_name', clip(b.name, 60) || 'Church Workers Academy'); setSetting('home_json', JSON.stringify(home)); setSetting('socials', JSON.stringify(socials));
    setSetting('donate_intro', clip(d.intro, 600)); setSetting('donate_thanks', clip(d.thanks, 300)); setSetting('donate_purposes', purposes.join('\n')); setSetting('donate_amounts', amounts.join(','));
    setSetting('bank_name', clip(d.bank_name, 80)); setSetting('bank_account_name', clip(d.bank_account_name, 120)); setSetting('bank_account_number', acct);
    if (b.contact) { setSetting('contact_address', clip(ct.address, 200)); setSetting('contact_email', cemail); }
    setSetting('cert_footer', clip(b.cert && b.cert.footer, 200));
    bust(); audit(c.u.id, 'site-edit', ''); return {ok: true};
  });
  r('GET', 'admin/donations', ADMIN, () => ({
    by_purpose: all("SELECT purpose,COUNT(*) AS gifts,SUM(amount) AS total FROM payments WHERE kind='gift' AND status='paid' GROUP BY purpose ORDER BY total DESC"),
    recent: all("SELECT name,email,purpose,amount,note,paid_at,created FROM payments WHERE kind='gift' AND status='paid' ORDER BY id DESC LIMIT 100")
  }));
}
