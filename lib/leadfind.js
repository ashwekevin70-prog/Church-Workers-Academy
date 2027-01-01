// The free half of the lead finder: the OpenStreetMap list of Churches, reading a Church's own public website, checking that an
// email address can receive mail, countries, and reading an uploaded CSV. No AI and no cost here.
import {findPastor, pageLines} from './pastorname.js';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import dns from 'node:dns';

// ---------- countries ----------
export const NINE = ['US', 'GB', 'CA', 'AU', 'ZA', 'PH', 'DE', 'KE', 'NG'];
const CODES = 'AD AE AF AG AI AL AM AO AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'.split(' ');
const names = new Intl.DisplayNames(['en'], {type: 'region'});
const flat = s => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z]+/g, '');
const ALIAS = {usa: 'US', us: 'US', unitedstatesofamerica: 'US', uk: 'GB', greatbritain: 'GB', england: 'GB', scotland: 'GB', wales: 'GB', northernireland: 'GB', ivorycoast: 'CI', drcongo: 'CD', swaziland: 'SZ', holland: 'NL', myanmar: 'MM', turkey: 'TR', capeverde: 'CV', burma: 'MM'};
export const COUNTRIES = CODES.map(c => [c, names.of(c)]).sort((a, b) => a[1].localeCompare(b[1], 'en'));
const BY = new Map(COUNTRIES.map(([c, n]) => [flat(n), c]));
export const countryCode = s => { const k = flat(s); return BY.get(k) || ALIAS[k] || (/^[A-Za-z]{2}$/.test(String(s || '').trim()) && CODES.includes(String(s).trim().toUpperCase()) ? String(s).trim().toUpperCase() : ''); };
export const countryName = s => { const c = countryCode(s); return c ? names.of(c) : String(s || '').trim().slice(0, 60); };
// Places where a message to someone who did not ask for it needs care. A reminder to get advice, not legal advice.
const STRICT = new Set('DE CA AU AT BE BG HR CY CZ DK EE ES FI FR GR HU IE IT LT LU LV MT NL PL PT RO SE SI SK NO IS LI CH'.split(' '));
export const isStrict = country => STRICT.has(countryCode(country));
export const warning = country => {
  const c = countryCode(country), n = c && names.of(c);
  if (STRICT.has(c)) return `${n} has strict rules about messages to people who did not ask for them. Please get local advice before you write.`;
  if (c === 'US') return 'For email, the United States asks you to show a real postal address and an easy way to say no. The way to say no is already in the message. Please add your postal address.';
  return ['GB', 'ZA', 'KE', 'NG', 'PH'].includes(c) ? `${n} has privacy rules about using people's contact details. Write only to contacts a Church publishes, and stop when asked.` : '';
};

// ---------- email ----------
export const FREE_MAIL = /^(gmail|googlemail|yahoo|ymail|rocketmail|outlook|hotmail|live|msn|icloud|me|mac|aol|proton|protonmail|gmx|mail|zoho|yandex|web|t-online)\.[a-z.]+$/i;
export const hostOf = e => String(e || '').split('@')[1]?.toLowerCase() || '';
// the outside world, in one place so that the tests can stand in for it
const resolver = new dns.promises.Resolver({timeout: 4000, tries: 2});
export const world = {mx: h => resolver.resolveMx(h), a: h => resolver.resolve4(h), fetch: (...a) => globalThis.fetch(...a), page: safeGet, wait: ms => new Promise(r => setTimeout(r, ms))};
// 'ok' can receive mail, 'bad' cannot, '' could not be checked just now
export async function mailWorks(host) {
  const none = e => /ENOTFOUND|ENODATA/.test(e && e.code);
  try { const m = await world.mx(host); return m.some(x => x.exchange && x.exchange !== '.') ? 'ok' : 'bad'; } catch (e) { if (!none(e)) return ''; }
  try { return (await world.a(host)).length ? 'ok' : 'bad'; } catch (e) { return none(e) ? 'bad' : ''; } // no mail record: mail goes to the address itself
}
export async function each(list, n, fn) { const q = [...list]; await Promise.all(Array.from({length: Math.min(n, q.length)}, async () => { while (q.length) await fn(q.shift()); })); }

// ---------- reading a public page ----------
// A website address on a public map can be written by anyone, so a page is only opened when its name leads to a public address.
const closed = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]]) closed.addSubnet(a, p, 'ipv4');
closed.addSubnet('2000::', 3, 'ipv6'); // for IPv6 the list is turned round: only 2000::/3 is public
export const isPublic = ip => net.isIPv4(ip) ? !closed.check(ip, 'ipv4') : net.isIPv6(ip) && closed.check(ip, 'ipv6') && !/^(::|2002|2001:0{0,4}:|2001:db8)/i.test(ip);
const lookup = (host, o, cb) => dns.lookup(host, {all: true}, (e, list) => {
  if (e) return cb(e); const ok = list.filter(x => isPublic(x.address)); if (!ok.length || ok.length !== list.length) return cb(new Error('not a public address'));
  return o.all ? cb(null, ok) : cb(null, ok[0].address, ok[0].family);
});
export function safeGet(url, left = 4) {
  return new Promise((done, fail) => {
    let u; try { u = new URL(url); } catch { return fail(new Error('address')); }
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!/^https?:$/.test(u.protocol) || u.port || u.username || net.isIP(host) || !host.includes('.')) return fail(new Error('address'));
    const rq = (u.protocol === 'https:' ? https : http).get(u, {lookup, agent: false, headers: {'user-agent': 'ChurchWorkersAcademy/1.0 (+https://churchworkersacademy.com)', accept: 'text/html,text/plain', 'accept-encoding': 'identity'}}, rs => {
      if (rs.statusCode >= 300 && rs.statusCode < 400 && rs.headers.location) { rs.destroy(); return left ? safeGet(new URL(rs.headers.location, u).href, left - 1).then(done, fail) : fail(new Error('redirects')); }
      if (rs.statusCode !== 200 || !/text\/(html|plain)/i.test(rs.headers['content-type'] || '')) { rs.destroy(); return fail(Object.assign(new Error('status ' + rs.statusCode), {status: rs.statusCode})); }
      const parts = []; let n = 0; const end = () => done({url: u.href, body: Buffer.concat(parts).toString('utf8')});
      rs.on('data', b => { parts.push(b); if ((n += b.length) > 1.5e6) { rs.destroy(); end(); } }); rs.on('end', end); rs.on('error', fail);
    });
    const t = setTimeout(() => rq.destroy(new Error('too slow')), 12e3); rq.on('close', () => clearTimeout(t)); rq.on('error', fail);
  });
}
const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', ndash: '-', mdash: ', ', hellip: '...'};
const decode = s => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e) => { if (e[0] !== '#') return ENT[e.toLowerCase()] ?? ' '; const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' '; });
export const pageText = h => decode(h.replace(/<!--[\s\S]*?-->|<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const LANG = {en: 'the and of our you we with your are this that is from will', fr: 'le les des et une est nous vous dans pour notre avec sur', de: 'der die und das wir ist mit ein eine zu den unsere', es: 'el los las y una es nuestra para con por que del', pt: 'o os uma nossa para com por que do da e em', other: 'yang dan di het een van og som och det na wa ya katika'};
// true when a page reads as English, or is too short to tell
export function isEnglish(text) {
  const w = String(text || '').toLowerCase().match(/\p{L}+/gu) || []; if (w.length < 40) return true;
  const score = Object.fromEntries(Object.entries(LANG).map(([k, s]) => { const set = new Set(s.split(' ')); return [k, w.filter(x => set.has(x)).length]; }));
  return score.en / w.length > 0.04 && score.en >= Math.max(...Object.entries(score).filter(([k]) => k !== 'en').map(x => x[1]));
}
const MAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi, ROLE = /^(office|info|pastor|admin|hello|contact|church|secretary|enquir|inquir|mail|connect)/i;
export function bestEmail(html, text, host) {
  const list = [...new Set([...(decode(html).match(/mailto:[^"'?>\s]+/gi) || []).map(x => { try { return decodeURIComponent(x.slice(7)); } catch { return ''; } }), ...(text.match(MAIL) || [])].map(x => x.trim().toLowerCase()))]
    .filter(x => x.length < 120 && /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(x) && !/\.(png|jpe?g|gif|webp|svg|css|js)$|@(example|domain|email|yourdomain|sentry|wixpress)\./.test(x));
  const rank = x => (hostOf(x) === host ? 0 : FREE_MAIL.test(hostOf(x)) ? 1 : 5) + (ROLE.test(x) ? 0 : 0.5); // another organisation's address (a web designer, say) is not the Church's
  return list.filter(x => rank(x) < 5).sort((a, b) => rank(a) - rank(b))[0] || '';
}
// the front page and up to four pages about the Church. Returns what the Church publishes there, or null when it cannot be read.
export async function readSite(site, church = '') {
  const first = await world.page(site).catch(() => null); if (!first) return null;
  const base = new URL(first.url), host = base.hostname.replace(/^www\./, '');
  const robots = await world.page(base.origin + '/robots.txt').then(r => r.body, () => '');
  if (/user-agent:\s*\*[^\n]*\n(?:(?!\s*user-agent:)[^\n]*\n)*?\s*disallow:\s*\/\s*(?:\n|#|$)/i.test(robots + '\n')) return null; // the Church asks robots to stay away
  const links = [...new Set((first.body.match(/href\s*=\s*["'][^"'#]+/gi) || []).map(h => { try { const u = new URL(decode(h.replace(/^href\s*=\s*["']/i, '')), base); u.hash = ''; return u.hostname.replace(/^www\./, '') === host ? u.href : ''; } catch { return ''; } }).filter(h => h && h !== first.url && !/\.(pdf|jpe?g|png|mp3|mp4|zip)$/i.test(h)))];
  const more = [/contact|connect/i, /leader|pastor|staff|team|clergy/i, /about|who-we-are/i, /ministr|serve|volunteer/i].map(re => links.find(h => re.test(new URL(h).pathname))).filter((h, i, a) => h && a.indexOf(h) === i);
  const pages = [first]; for (const h of more) { const p = await world.page(h).catch(() => null); if (p) pages.push(p); }
  const html = pages.map(p => p.body).join('\n'), texts = pages.map(p => pageText(p.body)), text = texts.join(' ');
  const where = x => (pages.find((p, i) => x && (p.body.toLowerCase().includes(x) || texts[i].toLowerCase().includes(x))) || first).url;
  const d = /<meta[^>]+name=["']description["'][^>]*>/i.exec(first.body), email = bestEmail(html, text, host), tel = /href\s*=\s*["']tel:([^"']+)/i.exec(html);
  const who = findPastor(pages.map(p => ({url: p.url, lines: pageLines(p.body, decode)})), church);
  return {pastor: who.pastor, pastor_url: who.url, people: who.people, english: isEnglish(text), email, phone: tel ? decode(decodeURI(tel[1].replace(/%(?![0-9a-f]{2})/gi, ''))).trim().slice(0, 40) : '', source_url: where(email), about: d ? decode((/content=(["'])([\s\S]*?)\1/i.exec(d[0]) || [])[2] || '').trim().slice(0, 500) : '', text: [...texts.slice(1), texts[0]].map(t => t.slice(0, 1200)).join(' ').slice(0, 3500)};
}

// ---------- the free map list ----------
const UA = {'user-agent': 'ChurchWorkersAcademy/1.0 (https://churchworkersacademy.com)'};
const MAPS = ['overpass-api.de', 'overpass.private.coffee'];
export async function mapChurches(city, code) {
  const ask = async (u, o) => { const r = await world.fetch(u, {...o, signal: AbortSignal.timeout(90e3)}).catch(() => null); if (!r || !r.ok) throw new Error('The free map list is busy. Please try again later'); return r.json(); };
  const [p] = await ask('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({q: city, countrycodes: code.toLowerCase(), format: 'jsonv2', limit: '1'}), {headers: UA});
  if (!p) throw new Error('We could not find this city on the map. Check the spelling and the country');
  const [s, n, w, e] = p.boundingbox.map(Number);
  if (![s, n, w, e].every(Number.isFinite) || n - s > 3 || e - w > 3) throw new Error('This place is too large. Write one city');
  const area = p.osm_type === 'relation' ? [`area(${3600000000 + Number(p.osm_id)})->.a;`, '(area.a)'] : ['', `(${s},${w},${n},${e})`];
  const q = `[out:json][timeout:60];${area[0]}nwr["amenity"="place_of_worship"]["religion"="christian"]["name"][~"^(contact:)?(website|email|phone|mobile)$"~"."]${area[1]};out tags 500;`;
  let j; // two public servers hold the same map: the second is asked when the first is busy or down, and a busy one asks for a short wait
  for (let i = 0; i < 4 && !j; i++) { if (i) await world.wait(i * 12e3); for (const h of MAPS) try { j = await ask(`https://${h}/api/interpreter`, {method: 'POST', headers: {...UA, 'content-type': 'application/x-www-form-urlencoded'}, body: new URLSearchParams({data: q}).toString()}); break; } catch (e) { console.error('map list', h, e.message); } }
  if (!j) throw new Error('The free map list is busy. Please try again later');
  const first = (...a) => String(a.find(Boolean) || '').split(';')[0].trim();
  return (j.elements || []).map(({type, id, tags: t = {}}) => ({church: first(t['name:en'], t.name), city: first(t['addr:city']) || city, email: first(t['contact:email'], t.email).toLowerCase(), phone: first(t['contact:phone'], t.phone, t['contact:mobile'], t.mobile), website: first(t['contact:website'], t.website), source_url: `https://www.openstreetmap.org/${type}/${id}`}));
}

// ---------- CSV ----------
export function parseCsv(text) {
  const s = String(text || '').replace(/^\uFEFF/, ''), head = s.slice(0, (s + '\n').indexOf('\n')), sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"' && !cell) q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(x => x.trim()));
}
const COLS = {pastor: ['name', 'fullname', 'pastor', 'pastorname'], role: ['title', 'role', 'position', 'jobtitle', 'headline'], church: ['churchname', 'church', 'company', 'companyname', 'organization', 'organisation'], country: ['country'], city: ['city', 'town', 'location'], email: ['email', 'emailaddress'], about: ['linkedinbio', 'bio', 'about', 'summary'], profile: ['linkedin', 'linkedinurl', 'profileurl', 'linkedinprofile', 'url'], phone: ['phone', 'phonenumber', 'mobile', 'whatsapp'], website: ['website', 'churchwebsite']};
export function csvLeads(text) {
  const [head, ...rows] = parseCsv(text); if (!head) return null;
  const at = {}; head.forEach((h, i) => { const k = flat(h); for (const [f, a] of Object.entries(COLS)) if (at[f] === undefined && a.includes(k)) at[f] = i; });
  const fi = head.map(flat).indexOf('firstname'), la = head.map(flat).indexOf('lastname');
  if (at.pastor === undefined && at.church === undefined && fi < 0) return null;
  return rows.map(r => { const o = Object.fromEntries(Object.entries(at).map(([f, i]) => [f, r[i] || ''])); if (!o.pastor && fi >= 0) o.pastor = `${r[fi] || ''} ${la >= 0 ? r[la] || '' : ''}`; return o; });
}
