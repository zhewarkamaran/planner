/* Planner service worker: offline app shell + update flow. Bump VERSION on every release. */
const VERSION = '1.0.0-2';
const CACHE = 'planner-' + VERSION;
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/config.js', 'js/calc.js', 'js/import.js', 'js/i18n.js', 'js/core.js', 'js/export.js', 'js/demo.js',
  'js/views-main.js', 'js/views-ops.js', 'js/views-admin.js', 'js/backup.js', 'js/app.js',
  'vendor/firebase.js', 'vendor/chart.umd.js',
  'fonts/Sarchia_Asiacell.ttf', 'fonts/plex-latin-400.woff2', 'fonts/plex-latin-600.woff2', 'fonts/plex-latin-700.woff2', 'fonts/plex-arabic-400.woff2',
  'img/logo.png', 'img/icons/icon-192.png', 'img/icons/icon-512.png', 'img/icons/favicon-32.png', 'img/icons/apple-touch-icon.png',
];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE))); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('planner-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => { if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;       // Firebase & other hosts go straight to the network
  if (url.pathname.endsWith('/sw.js') || url.pathname.includes('/download/')) return;
  if (req.mode === 'navigate') {                                                   // pages: network first, cached shell offline
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put('index.html', copy)); return r; }).catch(() => caches.match('index.html')));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(r => {     // assets: cache first
    if (r.ok && r.type === 'basic') { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return r;
  })));
});
