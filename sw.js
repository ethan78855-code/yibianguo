// Offline: precache the shell and every data file listed in data/index.json, then stale-while-revalidate.
const VERSION = 'ybg-v4';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/app.js', 'js/ui.js', 'js/store.js', 'js/sync.js', 'js/content.js', 'js/tts.js', 'js/stats.js', 'js/plan.js', 'js/charts.js', 'js/review.js', 'js/listen.js', 'js/read.js', 'js/vocab.js', 'js/lesson.js', 'js/session.js', 'js/views1.js', 'js/views2.js'];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    // cache: 'reload' skips the browser's HTTP cache (Pages sends max-age=600), so a new VERSION never stores the previous deploy's files.
    await c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })));
    try {
      const r = await fetch('data/index.json', { cache: 'no-store' }); const idx = await r.clone().json(); await c.put('data/index.json', r);
      await Promise.all(Object.values(idx.files || {}).flat().map(f => c.add(new Request('data/' + f, { cache: 'reload' })).catch(() => {})));
    } catch (err) { /* data is cached on first use instead */ }
    self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => { for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k); await self.clients.claim(); })());
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;      // never touch api.github.com
  e.respondWith((async () => {
    const c = await caches.open(VERSION), hit = await c.match(e.request, { ignoreSearch: url.pathname.endsWith('/') || url.pathname.endsWith('index.html') });
    const net = fetch(e.request).then(async r => {
      if (r && r.ok) {
        if (url.pathname.endsWith('data/index.json') && hit) { const a = await hit.clone().text(), b = await r.clone().text(); if (a !== b) (await self.clients.matchAll()).forEach(cl => cl.postMessage({ type: 'content-updated' })); }
        c.put(e.request, r.clone());
      }
      return r;
    }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || new Response('離線中，而且這個檔案還沒被快取。', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  })());
});
