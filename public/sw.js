const CACHE = 'cwa-v4';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k); await clients.claim(); })()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then(m => m || caches.match('/index.html'))));
});
self.addEventListener('push', e => e.waitUntil(self.registration.showNotification('Church Workers Academy', {body: 'You have a new announcement. Tap to read it.', icon: '/icon-192.png', badge: '/icon-192.png', tag: 'cwa-board', data: {url: '/#board'}})));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const all = await clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const c of all) { if ('focus' in c) { await c.focus(); if (c.navigate) c.navigate('/#board'); return; } }
    return clients.openWindow('/#board');
  })());
});
