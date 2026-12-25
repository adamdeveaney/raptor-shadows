const CACHE_NAME = 'raptor-shadows-v7';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icon.svg',
  './assets/bg_coastal.jpg?v=5',
  './assets/bg_jungle.jpg?v=5',
  './assets/bg_alien.jpg?v=5',
  './assets/sprites_hd.png?v=6',
  './assets/ui_title_bg.jpg?v=7',
  './assets/ui_hangar_bay.jpg?v=7',
  './assets/ui_metal.jpg?v=7',
  './assets/ui_icons_hd.jpg?v=7',
  './js/main.js?v=7',
  './js/data.js',
  './js/atlas_data.js',
  './js/ui_atlas_data.js',
  './js/sprites.js',
  './js/backdrop.js',
  './js/audio.js',
  './js/input.js',
  './js/game.js',
  './js/ui.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-first strategy: always pull latest updates when online, fall back to cache when offline!
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
