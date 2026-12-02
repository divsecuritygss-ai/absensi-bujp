const CACHE_NAME = 'bujp-pwa-v2.1'; // Versi dinaikkan agar HP personil otomatis memuat perbaikan baru

const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/css/bootstrap.min.css',
  'https://cdn.jsdelivr.net/npm/bootstrap@5.3.0/dist/js/bootstrap.bundle.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css',
  'https://cdn.jsdelivr.net/npm/sweetalert2@11/dist/sweetalert2.min.css',
  'https://cdn.jsdelivr.net/npm/sweetalert2@11',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/animate.css/4.1.1/animate.min.css',
  'https://cdn.jsdelivr.net/npm/chart.js'
];

const STATIC_CDN_HOSTS = [
  'cdn.jsdelivr.net',
  'cdnjs.cloudflare.com'
];

// 1. Install Event (Non-atomic pre-cache agar 1 CDN lambat tidak menggagalkan seluruh SW)
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        ASSETS_TO_CACHE.map((url) => cache.add(url).catch(() => null))
      );
    })
  );
  self.skipWaiting();
});

// 2. Activate Event (Bersihkan cache versi usang secara otomatis)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            return caches.delete(cache);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// 3. Fetch Event: Cache-First untuk CDN statis, Network-First (timeout 5 detik) untuk App Shell
self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  if (req.method !== 'GET' || !req.url.startsWith('http')) return;

  // Jangan cache tile peta OpenStreetMap & API Google Apps Script
  if (url.hostname.includes('tile.openstreetmap.org') ||
      url.hostname.includes('script.google.com') ||
      url.hostname.includes('script.googleusercontent.com')) {
    return;
  }

  // A. Strategi CACHE-FIRST untuk library CDN berversi tetap (instan di jaringan lapangan)
  if (STATIC_CDN_HOSTS.some((host) => url.hostname.includes(host))) {
    event.respondWith(
      caches.match(req).then((cachedRes) => {
        if (cachedRes) return cachedRes;
        return fetch(req).then((networkRes) => {
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return networkRes;
        });
      })
    );
    return;
  }

  // B. Strategi NETWORK-FIRST dengan Timeout 5 detik untuk index.html & manifest.json
  event.respondWith(
    new Promise((resolve) => {
      let settled = false;
      const fallbackToCache = () => {
        if (settled) return;
        settled = true;
        caches.match(req).then((cached) => {
          resolve(cached || new Response('Offline - gagal memuat halaman.', { status: 503 }));
        });
      };

      const timeoutId = setTimeout(fallbackToCache, 5000);

      fetch(req)
        .then((networkRes) => {
          clearTimeout(timeoutId);
          if (settled) return;
          settled = true;
          if (networkRes && networkRes.status === 200) {
            const clone = networkRes.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          resolve(networkRes);
        })
        .catch(() => {
          clearTimeout(timeoutId);
          fallbackToCache();
        });
    })
  );
});
