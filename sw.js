// Nyxa — service worker : fonctionne hors ligne, ne met en cache que les fichiers du site
const V = 'nyxa-v1';
const SHELL = ['./', 'index.html', 'css/app.css', 'assets/logo.svg', 'manifest.webmanifest', 'fonts/inter-latin-wght-normal.woff2', 'fonts/space-grotesk-latin-wght-normal.woff2', 'fonts/jetbrains-mono-latin-wght-normal.woff2',
  'js/app.js', 'js/shell.js', 'js/ui.js', 'js/crypto.js', 'js/store.js', 'js/net.js', 'js/sync.js', 'js/comm.js', 'js/words.js',
  'js/graph.js', 'js/eye.js', 'js/license.js', 'js/enrich.js', 'js/views/brain.js', 'js/views/home.js', 'js/views/community.js', 'js/views/cases.js', 'js/views/tools.js', 'js/views/ai.js', 'js/views/learn.js',
  'js/views/profile.js', 'js/views/settings.js', 'js/views/scan.js', 'vendor/trystero.js', 'vendor/qrcode.js', 'vendor/jsqr.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // réseau d'abord (mises à jour), cache si hors ligne
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(V).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request).then(r => r || caches.match('index.html'))));
});
