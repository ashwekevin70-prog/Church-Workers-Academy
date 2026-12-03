// The Academy's mini store: books for sale (digital, printed, or a link to buy elsewhere).
import fs from 'node:fs';
import path from 'node:path';
import {get, all, run, tx, ROOT} from '../lib/db.js';
import {bad, v, isEmail, isUrl, intOr, now, money, BASE, throttle, saveStream, sniff, rid, Raw, setting, audit, callName} from '../lib/core.js';
import {notify} from '../lib/mail.js';
import {newPayment, initPay, paystackOn, devPay, hooks, settle} from '../lib/domain.js';
import {logEvent} from '../lib/activity.js';

const ADMIN = ['admin'], COVERS = path.join(ROOT, 'storage', 'store', 'covers'), FILES = path.join(ROOT, 'storage', 'store', 'files');
const publicProduct = p => ({id: p.id, title: p.title, author: p.author, description: p.description, price: p.price, kind: p.kind, link: p.kind === 'external' ? p.link : '', cover: !!p.cover, available: p.kind !== 'physical' || p.stock !== 0, left: p.kind === 'physical' && p.stock >= 0 && p.stock <= 5 ? p.stock : null});
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'book';

function orderView(o, withLinks) {
  const items = all('SELECT id,product_id,title,price,qty,kind FROM order_items WHERE order_id=?', o.id);
  const paid = o.status === 'paid' || o.status === 'shipped';
  return {id: o.id, status: o.status, name: o.name, email: o.email, phone: o.phone, address: o.address, subtotal: o.subtotal, shipping: o.shipping, total: o.total, created: o.created, paid_at: o.paid_at, shipped_at: o.shipped_at, note: o.note,
    items: items.map(i => ({...i, download: withLinks && paid && i.kind === 'digital' ? `/api/store/download/${o.token}/${i.id}` : null}))};
}
export default function (r) {
  // ---- shoppers ----
  r('GET', 'store/products', null, () => all('SELECT * FROM products WHERE active=1 ORDER BY pos,id').map(publicProduct));
  r('GET', 'store/products/:id', null, c => { const p = get('SELECT * FROM products WHERE id=? AND active=1', Number(c.p[0])); if (!p) bad('Not found', 404); return publicProduct(p); });
  r('GET', 'store/cover/:id', null, c => {
    const p = get('SELECT cover FROM products WHERE id=?', Number(c.p[0])), f = p && p.cover && path.join(COVERS, path.basename(p.cover)); if (!f || !fs.existsSync(f)) bad('Not found', 404);
    return new Raw({type: p.cover.endsWith('.png') ? 'image/png' : 'image/jpeg', stream: fs.createReadStream(f), headers: {'Cache-Control': 'public, max-age=3600'}});
  });
  r('POST', 'store/checkout', null, async c => {
    throttle('co:' + c.ip, 12, 3600e3);
    const b = c.b, email = v(b.email, 200).toLowerCase(), name = v(b.name, 100);
    if (!name || !isEmail(email)) bad('Please enter your name and a valid email');
    const want = new Map(); for (const it of Array.isArray(b.items) ? b.items.slice(0, 20) : []) { const id = Number(it && it.id), q = Math.max(1, Math.min(10, Math.round(Number(it && it.qty) || 1))); if (id) want.set(id, Math.min(10, (want.get(id) || 0) + q)); }
    if (!want.size) bad('Your basket is empty');
    const lines = []; let physical = false;
    for (const [id, qty] of want) {
      const p = get('SELECT * FROM products WHERE id=? AND active=1', id); if (!p) bad('One of the books is no longer available');
      if (p.kind === 'external') bad(`"${p.title}" is bought from its own link, not from this basket`);
      if (p.kind === 'digital' && !p.file) bad(`"${p.title}" is not ready for download yet`);
      const q = p.kind === 'digital' ? 1 : qty; if (p.kind === 'physical') { physical = true; if (p.stock >= 0 && q > p.stock) bad(p.stock ? `Only ${p.stock} copies of "${p.title}" are left` : `"${p.title}" is out of stock`); }
      lines.push({p, qty: q});
    }
    const address = v(b.address, 400), phone = v(b.phone, 40);
    if (physical && (address.length < 10 || phone.length < 6)) bad('Printed books need your delivery address and a phone number');
    const subtotal = lines.reduce((t, l) => t + l.p.price * l.qty, 0), shipping = physical ? intOr(setting('store_shipping', '0'), 0, 0, 1e4) : 0, total = subtotal + shipping;
    const pay = total > 0, ref = pay ? newPayment({kind: 'store', user_id: c.u ? c.u.id : null, name, email, purpose: 'Book order', amount: total, provider: paystackOn() ? 'paystack' : 'dev'}) : 'FREE' + rid(7).toUpperCase(), token = rid(14);
    if (pay && !paystackOn() && !devPay()) bad('The store is not taking payment yet. Please contact the school.', 503);
    const orderId = tx(() => {
      const id = Number(run('INSERT INTO orders(ref,user_id,name,email,phone,address,note,subtotal,shipping,total,token) VALUES(?,?,?,?,?,?,?,?,?,?,?)', ref, c.u ? c.u.id : 0, name, email, phone, address, v(b.note, 300), subtotal, shipping, total, token).lastInsertRowid);
      for (const l of lines) run('INSERT INTO order_items(order_id,product_id,title,price,qty,kind) VALUES(?,?,?,?,?,?)', id, l.p.id, l.p.title, l.p.price, l.qty, l.p.kind);
      return id;
    });
    if (c.u) logEvent(c.u, 'order_placed', `${money(total)} (${lines.length} item${lines.length > 1 ? 's' : ''})`, {ref, ip: c.ip});
    if (!pay) { run("UPDATE orders SET status='paid',paid_at=? WHERE id=?", now(), orderId); hooks.storePaid && hooks.storePaid(ref); return {ref, token, free: true}; }
    return paystackOn() ? {ref, token, url: await initPay(email, total, ref, {store: token})} : {ref, token, dev: true};
  });
  r('GET', 'store/order/:s', null, c => {
    throttle('so:' + c.ip, 60, 3600e3);
    const o = get('SELECT * FROM orders WHERE token=?', String(c.p[0])); if (!o) bad('We could not find that order', 404);
    return orderView(o, true);
  });
  r('GET', 'store/download/:s/:id', null, c => {
    throttle('dl:' + c.ip, 60, 3600e3);
    const o = get('SELECT * FROM orders WHERE token=?', String(c.p[0])); if (!o || !['paid', 'shipped'].includes(o.status)) bad('This download is not available', 404);
    const it = get("SELECT * FROM order_items WHERE id=? AND order_id=? AND kind='digital'", Number(c.p[1]), o.id); if (!it) bad('Not found', 404);
    const p = get('SELECT file,title FROM products WHERE id=?', it.product_id), f = p && p.file && path.join(FILES, path.basename(p.file)); if (!f || !fs.existsSync(f)) bad('The file is not available. Please contact the school.', 404);
    if (o.user_id) logEvent({id: o.user_id}, 'book_download', p.title, {ref: 'order:' + o.id, ip: c.ip});
    return new Raw({type: 'application/pdf', stream: fs.createReadStream(f), headers: {'Content-Disposition': `attachment; filename="${slug(p.title)}.pdf"`, 'Cache-Control': 'private, no-store'}});
  });
  r('GET', 'me/orders', 'any', c => all('SELECT * FROM orders WHERE (user_id=? OR lower(email)=?) AND status<>\'pending\' ORDER BY id DESC LIMIT 50', c.u.id, c.u.email.toLowerCase()).map(o => orderView(o, true)));

  // the receipt goes out when the payment is confirmed
  hooks.storePaid = ref => {
    const o = get('SELECT * FROM orders WHERE ref=?', ref); if (!o) return;
    const items = all('SELECT title,qty,price,kind FROM order_items WHERE order_id=?', o.id), digital = items.some(i => i.kind === 'digital'), physical = items.some(i => i.kind === 'physical');
    const lines = items.map(i => `${i.title} x ${i.qty}: ${money(i.price * i.qty)}`).join('\n');
    notify({name: o.name, email: o.email}, 'Your book order is confirmed', `Thank you, ${callName(o)}. We received your order.\n\n${lines}${o.shipping ? '\nDelivery: ' + money(o.shipping) : ''}\nTotal: ${money(o.total)}\n\n${digital ? 'Your digital books are ready to download from the link below. Keep this email, the link is your proof of purchase.\n' : ''}${physical ? 'Your printed books will be posted to: ' + o.address + '. We will email you when they are on the way.' : ''}`, {text: digital ? 'Download my books' : 'View my order', url: BASE + '/#order/' + o.token});
  };

  // ---- admin ----
  const prod = c => { const p = get('SELECT * FROM products WHERE id=?', Number(c.p[0])); if (!p) bad('Not found', 404); return p; };
  const fields = b => {
    const kind = ['digital', 'physical', 'external'].includes(b.kind) ? b.kind : 'digital', title = v(b.title, 160); if (title.length < 2) bad('Give the book a title');
    const price = Number(b.price); if (!Number.isInteger(price) || price < 0 || price > 1e5) bad('The price must be a whole number of dollars');
    const link = v(b.link, 500); if (kind === 'external' && !isUrl(link)) bad('A link to buy the book must start with https://');
    if (kind !== 'external' && price < 1 && price !== 0) bad('A price must be 1 dollar or more, or 0 for a free book');
    const stock = kind === 'physical' && b.stock !== '' && b.stock != null ? Number(b.stock) : -1; if (kind === 'physical' && stock !== -1 && (!Number.isInteger(stock) || stock < 0 || stock > 1e6)) bad('Stock must be a whole number, or empty for no limit');
    return {kind, title, author: v(b.author, 120), description: v(b.description, 2000), price: kind === 'external' && !price ? 0 : price, link: kind === 'external' ? link : '', stock, active: b.active === false || b.active === 0 ? 0 : 1};
  };
  r('GET', 'admin/products', ADMIN, () => all('SELECT * FROM products ORDER BY pos,id').map(p => ({...p, cover: !!p.cover, has_file: !!p.file, file: undefined, sold: get("SELECT COALESCE(SUM(i.qty),0) AS n FROM order_items i JOIN orders o ON o.id=i.order_id WHERE i.product_id=? AND o.status IN ('paid','shipped')", p.id).n})));
  r('POST', 'admin/products', ADMIN, c => { const f = fields(c.b); const id = Number(run('INSERT INTO products(title,author,description,price,kind,link,stock,active,pos) VALUES(?,?,?,?,?,?,?,?,(SELECT COALESCE(MAX(pos),0)+1 FROM products))', f.title, f.author, f.description, f.price, f.kind, f.link, f.stock, f.active).lastInsertRowid); audit(c.u.id, 'product-add', 'product:' + id, f.title); return {id}; });
  r('PUT', 'admin/products/:id', ADMIN, c => { const p = prod(c), f = fields(c.b); run('UPDATE products SET title=?,author=?,description=?,price=?,kind=?,link=?,stock=?,active=? WHERE id=?', f.title, f.author, f.description, f.price, f.kind, f.link, f.stock, f.active, p.id); audit(c.u.id, 'product-edit', 'product:' + p.id, f.title); return {ok: true}; });
  r('DELETE', 'admin/products/:id', ADMIN, c => {
    const p = prod(c);
    if (get('SELECT 1 AS ok FROM order_items WHERE product_id=? LIMIT 1', p.id)) { run('UPDATE products SET active=0 WHERE id=?', p.id); audit(c.u.id, 'product-hide', 'product:' + p.id); return {hidden: true}; }
    for (const [dir, f] of [[COVERS, p.cover], [FILES, p.file]]) if (f) fs.unlink(path.join(dir, path.basename(f)), () => {});
    run('DELETE FROM products WHERE id=?', p.id); audit(c.u.id, 'product-delete', 'product:' + p.id); return {deleted: true};
  });
  r('PUT', 'admin/products/:id/cover', ADMIN, async c => {
    const p = prod(c), tmp = path.join(COVERS, `p${p.id}-${rid(4)}`); await saveStream(c.req, tmp, 1024 * 1024);
    const t = sniff(tmp); if (t !== 'png' && t !== 'jpg') { fs.unlinkSync(tmp); bad('Please upload a PNG or JPG cover under 1 MB'); }
    const name = `p${p.id}-${rid(4)}.${t === 'png' ? 'png' : 'jpg'}`; fs.renameSync(tmp, path.join(COVERS, name));
    if (p.cover) fs.unlink(path.join(COVERS, path.basename(p.cover)), () => {}); run('UPDATE products SET cover=? WHERE id=?', name, p.id); return {ok: true};
  }, {raw: true});
  r('PUT', 'admin/products/:id/file', ADMIN, async c => {
    const p = prod(c), name = `p${p.id}-${rid(5)}.pdf`, dest = path.join(FILES, name); await saveStream(c.req, dest, 60 * 1024 * 1024);
    if (sniff(dest) !== 'pdf') { fs.unlinkSync(dest); bad('Please upload the book as a PDF file'); }
    if (p.file) fs.unlink(path.join(FILES, path.basename(p.file)), () => {}); run('UPDATE products SET file=? WHERE id=?', name, p.id); audit(c.u.id, 'product-file', 'product:' + p.id); return {ok: true};
  }, {raw: true});
  r('GET', 'admin/orders', ADMIN, c => {
    const where = c.q.status === 'toship' ? "o.status='paid' AND EXISTS(SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.kind='physical')" : "o.status<>'pending'";
    return all(`SELECT o.* FROM orders o WHERE ${where} ORDER BY o.id DESC LIMIT 300`).map(o => orderView(o, false));
  });
  r('POST', 'admin/orders/:id/ship', ADMIN, c => {
    const o = get('SELECT * FROM orders WHERE id=?', Number(c.p[0])); if (!o || o.status !== 'paid') bad('Only a paid order can be marked as posted', 400);
    run("UPDATE orders SET status='shipped',shipped_at=? WHERE id=?", now(), o.id);
    notify({name: o.name, email: o.email}, 'Your books are on the way', `Good news, ${callName(o)}. Your printed books have been posted to ${o.address}.${c.b.note ? '\n\n' + v(c.b.note, 300) : ''}`, {text: 'View my order', url: BASE + '/#order/' + o.token});
    audit(c.u.id, 'order-shipped', 'order:' + o.id); return {ok: true};
  });
}
