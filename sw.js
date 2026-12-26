const CACHE_NAME = 'dbens-exam-pro-v9.3.4-pro.5';
const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './styles.css?v=9.3.4-pro.5',
  './app.js',
  './app.js?v=9.3.4-pro.5',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-512-maskable.png',
  './screenshot-wide.png',
  './screenshot-narrow.png'
];
const OPTIONAL_CDN_ASSETS = [
  'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(CORE_ASSETS);
      await Promise.allSettled(OPTIONAL_CDN_ASSETS.map((u) => cache.add(u)));
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function fetchWithTimeout(request, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    fetch(request)
      .then((res) => { clearTimeout(timer); resolve(res); })
      .catch((err) => { clearTimeout(timer); reject(err); });
  });
}

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  // Never cache Firebase, AI APIs, or real-time cloud broker endpoints
  if (
    url.protocol === 'ws:' ||
    url.protocol === 'wss:' ||
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('firebase.googleapis.com') ||
    url.hostname.includes('firebasestorage.googleapis.com') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('generativelanguage.googleapis.com') ||
    url.hostname.includes('api.openai.com') ||
    url.hostname.includes('api.groq.com') ||
    url.hostname.includes('emqx.io') ||
    url.hostname.includes('hivemq.com') ||
    url.hostname.includes('mosquitto.org') ||
    url.hostname.includes('commons.wikimedia.org') ||
    url.hostname.includes('wikipedia.org') ||
    url.hostname.includes('tinyurl.com')
  ) {
    return;
  }

  if (url.origin === self.location.origin) {
    const isHtmlNav =
      event.request.mode === 'navigate' ||
      url.pathname.endsWith('/') ||
      url.pathname.endsWith('.html');
    const isCoreCodeAsset =
      url.pathname.endsWith('/app.js') ||
      url.pathname.endsWith('/styles.css');

    // v9.1.5: Navigasi HTML + app.js + styles.css pakai Network-First (timeout 2,2 detik) agar pembaruan versi langsung diterima siswa
    if (isHtmlNav || isCoreCodeAsset) {
      event.respondWith(
        fetchWithTimeout(event.request, 2200)
          .then((response) => {
            if (response && response.ok) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            }
            return response;
          })
          .catch(() =>
            caches.match(event.request, { ignoreSearch: false }).then((res) =>
              res || caches.match(event.request, { ignoreSearch: true }).then((res2) =>
                res2 || (isHtmlNav ? caches.match('./index.html') : undefined)
              )
            )
          )
      );
      return;
    }

    // v8.5.7: Aset statis lokal (app.js, styles.css, ikon) pakai Stale-While-Revalidate -> refresh instan!
    event.respondWith(
      caches.match(event.request, { ignoreSearch: false }).then((cachedExact) => {
        const netPromise = fetch(event.request)
          .then((response) => {
            if (response && response.ok) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            }
            return response;
          })
          .catch(() => cachedExact || caches.match(event.request, { ignoreSearch: true }));
        return cachedExact || netPromise;
      })
    );
    return;
  }

  // v9.2.1: Batasi Cache-First hanya pada CDN library inti; tema eksternal (.json/.css) & wallpaper selalu lewat jaringan langsung
  const TRUSTED_CDN_HOSTS = [
    'cdn.tailwindcss.com',
    'fonts.googleapis.com',
    'fonts.gstatic.com',
    'cdnjs.cloudflare.com',
    'www.gstatic.com',
    'unpkg.com',
    'cdn.jsdelivr.net'
  ];
  const isTrustedCdn = TRUSTED_CDN_HOSTS.some(
    (h) => url.hostname === h || url.hostname.endsWith('.' + h)
  );
  const isDynamicThemeAsset =
    url.pathname.toLowerCase().endsWith('.json') ||
    (url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('/gh/'));

  if (!isTrustedCdn || isDynamicThemeAsset) {
    return;
  }

  // Cache-first for core CDN libraries so tablet works faster
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => cached);
    })
  );
});
