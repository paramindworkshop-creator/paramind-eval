const CACHE_NAME = 'paramind-os-v4.2';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './config.js',
  './signatures.js',
  './manifest.json',
  './icon-512.png',
  './mod_core.js',
  './mod_auth_profile.js',
  './mod_workshops_q.js',
  './mod_evals.js',
  './mod_reports_ai.js',
  './mod_member_leader_evals.js',
  './mod_points_warnings.js',
  './mod_invites.js',
  './mod_certs_drive.js',
  './mod_admin_hr.js'
];

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(ASSETS.map((url) => cache.add(url).catch(() => null)))
    )
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith('http')) return;
  if (e.request.url.indexOf('script.google.com') !== -1 || e.request.url.indexOf('googleapis.com') !== -1) return;

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.status === 200) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(e.request, clone));
        }
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});