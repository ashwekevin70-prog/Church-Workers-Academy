// Turns one place from Overture Maps into a Church on our list, or null. It has no database, because the reading thread uses it too.
export const STORE = 'https://overturemaps-us-west-2.s3.amazonaws.com/';
const KIND = [[/roman_catholic|catholic_church/, 'Catholic'], [/pentecostal/, 'Pentecostal'], [/baptist/, 'Baptist'], [/anglican|episcopal/, 'Anglican'], [/methodist/, 'Methodist'], [/presbyterian|reformed/, 'Presbyterian'], [/lutheran/, 'Lutheran'], [/adventist/, 'Adventist'], [/orthodox/, 'Orthodox'], [/evangelical/, 'Evangelical']];
const BYNAME = [[/\bcatholic\b/i, 'Catholic'], [/pentecost|redeemed christian church of god|\brccg\b|assembl(y|ies) of god|winners'? chapel|living faith|foursquare|apostolic|mountain of fire|deeper life/i, 'Pentecostal'], [/\bbaptist\b/i, 'Baptist'], [/anglican|episcopal|church of england/i, 'Anglican'], [/methodist/i, 'Methodist'], [/presbyterian/i, 'Presbyterian'], [/lutheran/i, 'Lutheran'], [/adventist/i, 'Adventist'], [/orthodox/i, 'Orthodox']];
export const KINDS_OF = [...KIND.map(x => x[1]), 'Other'];
const CHURCHY = /\b(church|chapel|ministr(y|ies)|assembly|assemblies|parish|cathedral|tabernacle|fellowship|gospel|worship cent(re|er)|christian cent(re|er)|redeemed|deliverance|rccg|pcea|acck?|aic)\b/i;
const NOT = /jehovah|latter.day|mormon|mosque|muslim|islam|hindu|temple of|school|academy|college|nursery|hospital|clinic|cemetery|bookshop|bookstore/i;
const first = a => String((Array.isArray(a) && a.find(Boolean)) || '').trim();
export function churchOf(r, code) {
  const a = (r.addresses || []).find(x => x && x.country === code), name = String(r.names?.primary || '').replace(/\s+/g, ' ').trim().slice(0, 140); if (!a || name.length < 4) return null;
  const c = [r.categories?.primary, r.basic_category, ...(r.taxonomy?.hierarchy || [])].filter(Boolean).join(' ');
  if (NOT.test(name) || NOT.test(c) || /permanently|closed/.test(r.operating_status || '') || (r.confidence ?? 1) < 0.4) return null;
  if (!/christian_place_of_worship|church|cathedral/.test(c) && !(/relig/.test(c) && CHURCHY.test(name))) return null;
  const email = first(r.emails).toLowerCase(), phone = first(r.phones), website = first(r.websites), social = first(r.socials);
  if (!email && !phone && !website) return null;
  return {name, city: String(a.locality || a.region || '').trim().slice(0, 80), kind: (KIND.find(k => k[0].test(c)) || BYNAME.find(k => k[0].test(name)) || [0, 'Other'])[1], email, phone: phone.slice(0, 40), website: website.slice(0, 400), social: social.slice(0, 300)};
}
