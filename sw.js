const CACHE_NAME = 'sublite-pwa-v41';
const NETWORK_TIMEOUT_MS = 4000;
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './core/study-store.js',
  './core/rpg-level.js',
  './core/cloud-sync.js',
  './core/notifier.js',
  './core/gemini-protocol.js',
  './core/subtitle-parser.js',
  './core/tokenizer.js',
  './core/playback-controller.js',
  './icons/icon128.png',
  './icons/icon192.png',
  './icons/icon512.png',
];

function shouldBypassCache(pathname) {
  return (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/job/') ||
    pathname === '/health' ||
    pathname.startsWith('/health/') ||
    pathname === '/transcribe' ||
    pathname.startsWith('/transcribe/') ||
    pathname.startsWith('/cancel/')
  );
}

function fetchWithTimeout(req, timeoutMs = NETWORK_TIMEOUT_MS) {
  // Fetch Standard forbids passing a non-empty RequestInit when req.mode === 'navigate'
  if (req.mode === 'navigate' || typeof AbortController === 'undefined') {
    let timer;
    return Promise.race([
      fetch(req),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Network timeout')), timeoutMs);
      }),
    ]).finally(() => clearTimeout(timer));
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  return fetch(req, { signal: ctrl.signal, cache: 'no-cache' }).finally(() => clearTimeout(timer));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_SHELL.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => cache.add(url))
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (shouldBypassCache(url.pathname)) return;

  // Network-first with 4s timeout so MRT/blackhole connections fall back to cache quickly!
  event.respondWith(
    fetchWithTimeout(req, NETWORK_TIMEOUT_MS)
      .then((resp) => {
        if (resp && resp.ok) {
          const clone = resp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return resp;
      })
      .catch(async () => {
        const cached = await caches.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const shell = await caches.match('./index.html');
          if (shell) return shell;
        }
        return new Response('Offline', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
  );
});
