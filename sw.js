// Offline support: app files are cached; data is refreshed from the network when online.
const CACHE = 'readr-v1';
const SHELL = ['./', 'index.html', 'styles.css', 'config.js', 'js/text.js', 'js/store.js', 'js/progress.js', 'js/app.js',
  'data/dict.json', 'data/stories.json', 'icon.svg', 'manifest.webmanifest'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase calls go straight to the network
  // Network first, fall back to cache (so updates show up as soon as you're online)
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(CACHE).then(cache => cache.put(e.request, c)); return r; })
    .catch(() => caches.match(e.request)));
});
