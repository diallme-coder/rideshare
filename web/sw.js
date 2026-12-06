/* Offline shell cache for the web apps: the UI loads instantly on repeat visits and on flaky 2G/3G.
   API calls are never cached (always network). */
const CACHE = 'conakrygo-v2';
const SHELL = ['/app/', '/app/app.js', '/driver/', '/driver/driver.js', '/shared/styles.css', '/shared/core.js', '/shared/demo.js', '/shared/icon.svg', '/manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io') || url.pathname === '/config.js' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; }).catch(() => caches.match(e.request)));
});
