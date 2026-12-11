/* Field Tool Kit service worker: keeps the app on the device so it opens with no internet.
   Workbook data is not cached here — the app keeps it in IndexedDB and uploads it itself. */
const VERSION = '__VERSION__';
const CACHE = 'ftk-' + VERSION;
const FILES = __FILES__;
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (let i = 0; i < FILES.length; i += 40) await c.addAll(FILES.slice(i, i + 40).map(f => new Request(f, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('ftk-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin || u.pathname.startsWith('/api/') || u.pathname === '/healthz') return;
  if (r.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 4000);
        const res = await fetch(r, { signal: ctl.signal }); clearTimeout(t);
        if (res.ok && (u.pathname === '/' || u.pathname.endsWith('index.html'))) (await caches.open(CACHE)).put('index.html', res.clone());
        return res;
      } catch (err) { return (await caches.match(u.pathname === '/download.html' ? 'download.html' : 'index.html')) || Response.error(); }
    })());
    return;
  }
  e.respondWith((async () => {
    const hit = await caches.match(r, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(r);
    if (res.ok) (await caches.open(CACHE)).put(r, res.clone());
    return res;
  })());
});

/* push notifications (for example: a supervisor has not opened a workbook for 24 hours) */
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (x) { d = { title: 'Field Tool Kit', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Field Tool Kit', { body: d.body || '', tag: d.tag || undefined, data: { url: d.url || '/' }, icon: 'icons/icon-192.png', badge: 'icons/favicon-32.png' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/', self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of wins) if (new URL(w.url).origin === new URL(url).origin) { await w.focus(); w.postMessage({ type: 'open', url }); return; }
    await clients.openWindow(url);
  })());
});
