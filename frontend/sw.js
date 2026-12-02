// SpeakBook AI service worker: app shell works offline (network-first, cache fallback). API calls are never cached.
const CACHE = 'speakbook-v8';
const SHELL = ['/', '/index.html', '/styles.css', '/app.js', '/voice.js', '/parser.js', '/lexicon.js', '/i18n.js', '/templates.js', '/engine.js',
  '/calc.js', '/dialogue.js', '/icons.js', '/manifest.json', '/icon.svg'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  e.respondWith(fetch(e.request).then((res) => {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
    return res;
  }).catch(() => caches.match(e.request).then((r) => r || caches.match('/index.html'))));
});
