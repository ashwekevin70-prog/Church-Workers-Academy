// Finds the name of a Church's own Pastor in the words of its own website. A wrong name is worse than no name, so a name counts only when
// it stands right beside a title such as Senior Pastor or Resident Pastor, and only one person has it. Anything less clear is kept as a
// short extract, and the AI may look at that (see askPastor in lib/leads.js).
const TITLE = /\b(?:senior|lead|head|resident|parish)\s+(?:pastor|minister)\b|\b(?:pastor|priest|minister|vicar)[\s-]+in[\s-]+charge\b|\bparish\s+priest\b|\b(?:vicar|rector)\b/giu;
const HON = {pastor: 'Pastor', pst: 'Pastor', ps: 'Pastor', rev: 'Rev.', revd: 'Rev.', reverend: 'Rev.', bishop: 'Bishop', archbishop: 'Archbishop', apostle: 'Apostle', prophet: 'Prophet', evangelist: 'Evangelist', evang: 'Evangelist', canon: 'Canon', ven: 'Ven.', venerable: 'Ven.', fr: 'Father', father: 'Father', dr: 'Dr.'};
// words that begin with a capital letter on a web page and are not a person's name
const STOP = new Set(('a about all an and anglican apostolic assembly associate assistant asst at baptist bible board book branch by call campus cathedral catholic chapel children choir christ christian church clergy college community conference congregation contact council deacon department director elder email english event events executive faith family fellowship follow founder from general give global god gospel grace\'s head history holy home hope\'s house in international is jesus jp kids lead leader leaders leadership learn life\'s live lord meet member men methodist minister ministers ministries ministry mission more mr mrs ms music national news of office on our overseer parish pastoral pastors pentecostal phd prayer presbyterian president priest programs read rector region redeemed resident saturday school secretary senior sermon sermons service services staff st sunday teacher team temple the this to trustees us vicar video view vision visit watch we wednesday welcome wife with women word zone world worship worldwide you your youth ba bsc ma mba dd').split(' '));
const FORMER = /\b(former|formerly|late|past|retired|emeritus|previous|previously|first|guest|visiting|served|was|until|before|became|become|associate|assistant|asst|deputy|youth|wife|husband)\b/i, BROAD = /general overseer|\bglobal\b|worldwide|\bnational\b|\bprovinc|\bdioces|presiding/i;
const plain = s => String(s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ''), bare = w => w.toLowerCase().replace(/[^\p{L}]/gu, '');
const isName = w => /^\p{Lu}[\p{L}'’-]*[.,]?$/u.test(w) && (/^\p{Lu}\.$/u.test(w) || !STOP.has(bare(w)) && !HON[bare(w)]), cased = w => w.length > 2 && w === w.toUpperCase() && !w.includes('.') ? w.toLowerCase().replace(/(^|[-'’])\p{L}/gu, c => c.toUpperCase()) : w;
// reads "Rev. Dr. John A. Smith" from the start of some words, or from their end
function person(text, end) {
  const w = text.trim().split(/\s+/).filter(Boolean), name = [], hon = []; if (end) w.reverse();
  let i = 0; const honor = () => { while (i < w.length && HON[bare(w[i])]) hon.push(HON[bare(w[i++])]); };
  if (!end) { if (/^(asst|assistant)\.?$/i.test(w[0] || '') && /^bishop$/i.test(w[1] || '')) i++; honor(); }
  while (i < w.length && name.length < 5 && isName(w[i])) { const stop = /,$/.test(w[i]) && (end ? name.length > 0 : true); if (stop && end) break; name.push(cased(w[i++].replace(/,$/, ''))); if (stop) break; }
  if (end) { honor(); name.reverse(); hon.reverse(); }
  if (name.length < 2 || !name.some(x => x.replace(/\W/g, '').length > 2) || name.at(-1).replace(/\W/g, '').length < 2) return null;
  const rest = w.slice(i); return {name: name.join(' '), hon: hon.find(h => h !== 'Dr.') || hon[0] || '', rest: (end ? rest.reverse() : rest).join(' ')};
}
const whole = line => { const p = line && line.length < 90 && person(line, false); return p && !p.rest.split(' ').some(w => w && !/^(phd|jp|ma|ba|bsc|mba|dd|mdiv|dmin|th\.?[bmd]\.?)[.,]?$/i.test(w)) ? p : null; };
// a page as lines, one for each block, so that a name and the title under it stay apart
export const pageLines = (html, decode) => decode(html.replace(/<!--[\s\S]*?-->|<(script|style|noscript|svg|template|nav)\b[\s\S]*?<\/\1>/gi, '\n').replace(/\s+/g, ' ').replace(/<\/?(?:p|div|h[1-6]|li|ul|ol|br|tr|td|th|section|article|header|footer|figure|figcaption|main|blockquote|dt|dd|a|button)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, ' ')).split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
const GENERIC = /^(church|chapel|international|ministr(y|ies)|christian|centre|center|parish|assembly|baptist|methodist|anglican|catholic|presbyterian|redeemed|saint|fellowship|nigeria|kenya|ghana|worship|gospel|house)$/;
// "Senior Pastor of X": X must be this Church
const ours = (after, church) => { const m = /^\s*(?:,|of|at|for)\s+(?:the\s+)?(\p{Lu}.{0,70})/u.exec(after); if (!m || !church) return true; const words = String(church).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2 && !GENERIC.test(w)), t = m[1].toLowerCase(); return words.some(w => t.includes(w)); };
export function findPastor(pages, church = '') {
  const found = new Map(), near = []; let unsure = false;
  for (const {url, lines} of pages) lines.forEach((line, n) => {
    if (/\b(pastor|rev|revd|reverend|bishop|priest|vicar|rector|apostle|overseer)\b/i.test(line)) for (const k of [n - 1, n, n + 1]) if (lines[k] && !near.includes(lines[k])) near.push(lines[k]);
    for (const m of line.matchAll(TITLE)) {
      const before = line.slice(0, m.index), after = line.slice(m.index + m[0].length), around = before.slice(-45) + ' ' + after.slice(0, 45);
      if (/^['’]s\b/.test(after)) continue; if (FORMER.test(before.slice(-45)) || BROAD.test(around)) { unsure = true; continue; }
      // a name with its own title (Rev. John Smith) is clear. Without one it must be joined by words that only fit a person: a place or a menu can look like a name
      const inChurch = x => x && x.name.split(' ').some(w => w.length > 3 && plain(church).includes(plain(w)) && !x.hon), LINK = /\s*(?:[,:|(–-]|\bis|\bserves as|\bhas been)?\s*(?:\b(?:the|our))?\s*(?:\bfounder\s*(?:and|&))?\s*$/i;
      const b0 = person(before.replace(LINK, ''), true), a0 = person(after.replace(/^\s*(?:[,:|)–-]|is\b)?\s*/i, ''), false);
      const b = b0 && !inChurch(b0) && (b0.hon || /(?:,|\bis|\bserves as|\bhas been)\s*(?:the|our)?\s*(?:founder\s*(?:and|&))?\s*$/i.test(before)) ? b0 : null, a = a0 && !inChurch(a0) && (a0.hon || /^\s*(?::|is\b)/i.test(after)) ? a0 : null;
      let p = b && a && plain(b.name) !== plain(a.name) ? (unsure = true, null) : b || (a && !/^\s*(of|at|for)\b/i.test(after) ? a : null);
      if (!p && !b && !a && !before.trim()) { // the title stands on its own line: the name is on the line above or below, and not on both
        const titled = x => x && x.hon ? x : null, up = titled(whole(lines[n - 1])), down = /^\s*(?:(?:&|and)\s+\w+)?\s*$/i.test(after) ? titled(whole(lines[n + 1])) : null; if (up && down && plain(up.name) !== plain(down.name)) unsure = true; else p = up || down;
      }
      if (!p) continue; if (!ours(after, church)) { unsure = true; continue; }
      const k = plain(p.name); if (!found.has(k)) found.set(k, {p, url, title: m[0]}); else if (!found.get(k).p.hon) found.get(k).p.hon = p.hon;
    }
  });
  const list = [...found.values()], people = near.map(x => x.slice(0, 300)).join('\n').slice(0, 3000);
  if (list.length !== 1) return {pastor: '', url: '', people};
  const {p, url, title} = list[0]; return {pastor: `${p.hon || (/priest/i.test(title) ? 'Father' : /vicar|rector/i.test(title) ? 'Rev.' : 'Pastor')} ${p.name}`.slice(0, 100), url, people: ''};
}
