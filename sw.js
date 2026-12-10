/* خدمتي — Service Worker (عمل بدون نت + تحديث تلقائي) */
const V = 'khedmaty-v4';
const SHELL = ['./', './index.html', './style.css', './script.js', './christmas.css', './christmas.js', './manifest.json', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
/* إشعارات التليفون (Firebase) — بتظهر حتى لو البرنامج مقفول */
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { data: { body: e.data ? e.data.text() : '' } }; }
  const n = d.notification || {}, dt = d.data || {};
  e.waitUntil(self.registration.showNotification(n.title || dt.title || 'خدمتي', {
    body: n.body || dt.body || '', icon: 'icon-192.png', badge: 'icon-192.png',
    dir: 'rtl', lang: 'ar', tag: dt.id || undefined, data: { url: dt.url || './' }
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if ('focus' in w) return w.focus();
    return self.clients.openWindow(url);
  }));
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;   // طلبات جوجل شيت وغيرها تعدّي عادي
  if (u.pathname.includes('/bible-data/')) {                         // الإنجيل: من الكاش أولاً
    e.respondWith(caches.match(r, {ignoreSearch: true}).then(m => m || fetch(r).then(res => {
      if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res; })));
    return;
  }
  // باقي الملفات: الأحدث من النت، ولو مفيش نت من الكاش
  e.respondWith(fetch(r).then(res => {
    if (res.ok) { const cp = res.clone(); caches.open(V).then(c => c.put(r, cp)); } return res;
  }).catch(() => caches.match(r, {ignoreSearch: true}).then(m => m || (r.mode === 'navigate' ? caches.match('./index.html') : undefined))));
});