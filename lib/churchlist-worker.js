// Reads the Churches of one country from Overture Maps: a free, open list of places (licence CDLA Permissive 2.0, overturemaps.org)
// kept as Parquet files in a public Amazon store. Only the parts of the files that cover the country are read. It runs in its own
// thread, because a large country is a lot of work and the site must stay quick. Each part is sent back as soon as it is read.
import {parentPort, workerData} from 'node:worker_threads';
import zlib from 'node:zlib';
import {parquetMetadataAsync, parquetReadObjects} from './vendor/hyparquet/index.js';
import {STORE, churchOf} from './churchrow.js';

const {code, boxes} = workerData, COLS = ['names', 'categories', 'basic_category', 'taxonomy', 'websites', 'socials', 'emails', 'phones', 'addresses', 'confidence', 'operating_status'];
const compressors = {ZSTD: b => new Uint8Array(zlib.zstdDecompressSync(b)), GZIP: b => new Uint8Array(zlib.gunzipSync(b))};
async function get(url, headers, kind) {
  for (let i = 0; ; i++) try {
    const r = await fetch(url, {headers, signal: AbortSignal.timeout(120e3)}); if (!r.ok) throw new Error('status ' + r.status);
    return await r[kind]();
  } catch (e) { if (i >= 3) throw e; await new Promise(t => setTimeout(t, 1500 * (i + 1))); }
}
const keys = xml => [...xml.matchAll(/<Key>([^<]+)<\/Key>[\s\S]*?<Size>(\d+)<\/Size>/g)].map(m => ({url: STORE + m[1], byteLength: Number(m[2])}));
const last = [...(await get(STORE + '?list-type=2&prefix=release/&delimiter=/', {}, 'text')).matchAll(/<Prefix>(release\/\d{4}-[^<]+)<\/Prefix>/g)].map(m => m[1]).sort().at(-1);
if (!last) throw new Error('no list');
const files = keys(await get(`${STORE}?list-type=2&prefix=${last}theme=places/type=place/`, {}, 'text')).filter(f => f.url.endsWith('.parquet')), parts = [];
if (!files.length) throw new Error('no files');
for (const f of files) {
  f.slice = (a, b = f.byteLength) => get(f.url, {range: `bytes=${a < 0 ? f.byteLength + a : a}-${b - 1}`}, 'arrayBuffer');
  const metadata = await parquetMetadataAsync(f); let row = 0;
  const have = new Set(metadata.row_groups[0].columns.map(c => c.meta_data.path_in_schema[0])), columns = COLS.filter(c => have.has(c));
  for (const g of metadata.row_groups) {
    const n = Number(g.num_rows), stat = (p, k) => { const c = g.columns.find(x => x.meta_data.path_in_schema.join('.') === p); return Number(c?.meta_data.statistics?.[k + '_value'] ?? (k === 'min' ? -999 : 999)); };
    const b = [stat('bbox.xmin', 'min'), stat('bbox.ymin', 'min'), stat('bbox.xmax', 'max'), stat('bbox.ymax', 'max')];
    if (boxes.some(x => b[0] <= x[2] && b[2] >= x[0] && b[1] <= x[3] && b[3] >= x[1])) parts.push({file: f, metadata, columns, rowStart: row, rowEnd: row + n});
    row += n;
  }
}
let done = 0;
const work = async () => { for (let p; (p = parts.shift());) { const rows = (await parquetReadObjects({...p, compressors})).map(r => churchOf(r, code)).filter(Boolean); parentPort.postMessage({rows, done: ++done, left: parts.length}); } };
await work(); // one part at a time, to keep memory low
