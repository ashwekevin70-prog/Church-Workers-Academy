// AWS Signature Version 4, used to send email through Amazon SES without any outside package.
// Checked in the tests against AWS's own published example (the "get-vanilla" test case).
import crypto from 'node:crypto';

const hmac = (k, s) => crypto.createHmac('sha256', k).update(s).digest();
const hex = s => crypto.createHash('sha256').update(s).digest('hex');
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());

export function signV4({method = 'GET', url, headers = {}, body = '', region, service, key, secret, date = new Date()}) {
  const u = new URL(url), amz = date.toISOString().replace(/[-:]|\.\d{3}/g, ''), day = amz.slice(0, 8);
  const h = {...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v).trim()])), host: u.host, 'x-amz-date': amz};
  const names = Object.keys(h).sort();
  const query = [...u.searchParams].map(([k, v]) => [enc(k), enc(v)]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1)).map(x => x.join('=')).join('&');
  const path = u.pathname.split('/').map(p => enc(decodeURIComponent(p))).join('/') || '/';
  const canon = [method, path, query, names.map(n => n + ':' + h[n] + '\n').join(''), names.join(';'), hex(body)].join('\n');
  const scope = `${day}/${region}/${service}/aws4_request`;
  const toSign = ['AWS4-HMAC-SHA256', amz, scope, hex(canon)].join('\n');
  const sig = crypto.createHmac('sha256', hmac(hmac(hmac(hmac('AWS4' + secret, day), region), service), 'aws4_request')).update(toSign).digest('hex');
  return {...h, authorization: `AWS4-HMAC-SHA256 Credential=${key}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}`};
}
