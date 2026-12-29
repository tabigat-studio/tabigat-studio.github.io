// Tabi moved. Drop the old offline copy and remove this service worker.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(
  caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => /^tabi-v\d+$/.test(key)).map((key) => caches.delete(key))))
    .then(() => self.registration.unregister())
));
