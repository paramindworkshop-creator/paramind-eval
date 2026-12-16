const CACHE_NAME = 'paramind-os-v5.1.0';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css?v=5.1.0',
  './config.js?v=5.1.0',
  './manifest.json',
  './icon-512.png',
  './mod_core.js?v=5.1.0'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.url.indexOf('script.google.com') !== -1 || req.url.indexOf('script.googleusercontent.com') !== -1) return;

  const isLocalStatic = req.url.indexOf(self.location.origin) === 0;
  event.respondWith(
    fetch(isLocalStatic ? new Request(req, { cache: 'no-store' }) : req)
      .then((res) => {
        if (res && res.status === 200 && isLocalStatic) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});