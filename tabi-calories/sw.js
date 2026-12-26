const C = 'tabi-calories-v3';
const ASSETS = ['./', './index.html', './app.js', './style.css', './manifest.webmanifest', './tabi-logo.webp'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(C).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || e.request.url.includes('/api/')) return;
  const url = new URL(e.request.url);
  const networkFirst = e.request.mode === 'navigate' || /\.(html|js|css)$/.test(url.pathname) || url.pathname.endsWith('/');
  if (networkFirst) {
    e.respondWith(fetch(e.request).then((r) => {
      if (r.ok) { const x = r.clone(); caches.open(C).then((c) => c.put(e.request, x)); }
      return r;
    }).catch(() => caches.match(e.request).then((m) => m || caches.match('./index.html'))));
    return;
  }
  e.respondWith(caches.match(e.request).then((m) => m || fetch(e.request).then((r) => {
    if (r.ok) { const x = r.clone(); caches.open(C).then((c) => c.put(e.request, x)); }
    return r;
  })));
});
