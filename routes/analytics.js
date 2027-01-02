// The analytics page (Admin > Site > Analytics) and the address the pages report to.
import {audit, bad, hit} from '../lib/core.js';
import {get} from '../lib/db.js';
import {record, report, visitSteps} from '../lib/analytics.js';
import {searchReport, saveKey, dailySearch} from '../lib/searchdata.js';

const ADMIN = ['admin'];
export default function (r, paths) {
  // the last message of a page goes as a beacon, which cannot carry our usual header, so other websites are turned away here instead
  r('POST', 'see', null, c => { if (!/^(cross-site|same-site)$/.test(String(c.req.headers['sec-fetch-site'] || ''))) record(c.req, c.b, !!c.u); return {}; }, {noCsrf: true});
  r('GET', 'admin/analytics', ADMIN, c => { const q = k => String(c.q[k] || '').slice(0, 120), o = report({days: c.q.days, chan: q('chan'), country: q('country'), dev: q('dev'), page: q('page')}); return {...o, search: searchReport(o.days)}; });
  r('GET', 'admin/analytics/visit/:id', ADMIN, c => { const id = Number(c.p[0]); if (!get('SELECT id FROM an_visits WHERE id=?', id)) bad('Not found', 404); return {steps: visitSteps(id)}; });
  r('PUT', 'admin/analytics/key', ADMIN, async c => {
    const kind = c.b.kind === 'bing' ? 'bing' : 'google'; if (!hit('skey:' + c.u.id, 20, 3600e3)) bad('Please wait a little and try again.', 429);
    const out = await saveKey(kind, c.b.value); audit(c.u.id, 'search-key', kind); return out;
  });
  r('POST', 'admin/analytics/refresh', ADMIN, async c => { if (!hit('sref:' + c.u.id, 6, 3600e3)) bad('Please wait a little and try again.', 429); await dailySearch(paths); return {ok: true}; });
}
