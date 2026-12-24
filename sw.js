const CACHE_NAME = 'q05-companion-v9.3';
const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './config.js',
  './app.js',
  './manifest.json'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Stale-While-Revalidate: เสิร์ฟจากแคชทันที (0ms) แล้วอัปเดตไฟล์ใหม่เบื้องหลังอัตโนมัติ
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isFontAsset = url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com');

  if (!isSameOrigin && !isFontAsset) return;

  e.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(e.request);
      const networkFetch = fetch(e.request)
        .then((res) => {
          if (res && (res.status === 200 || res.type === 'opaque')) {
            cache.put(e.request, res.clone()).catch(() => {});
          }
          return res;
        })
        .catch(() => null);

      if (cached) {
        e.waitUntil(networkFetch);
        return cached;
      }

      const timeoutFallback = new Promise((resolve) =>
        setTimeout(() => resolve(cache.match('./index.html')), 3500)
      );
      const fresh = await Promise.race([networkFetch, timeoutFallback]);
      return fresh || cache.match('./index.html');
    })
  );
});
