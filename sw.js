/*
  We Live Here TN: Morning Desk, service worker.
  It keeps only the app shell (the page, the manifest, the icons) so the app can open
  when the connection is poor. It never touches requests to api.github.com or any other
  host, so no brief, mail, draft or token ever lands in a cache.
  Strategy: try the network first so updates show up right away, fall back to the cache.
*/
const CACHE = 'wlh-shell-v4';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // api.github.com and everything else: untouched
  const scope = new URL(self.registration.scope);
  const rel = url.pathname.startsWith(scope.pathname) ? './' + url.pathname.slice(scope.pathname.length) : null;
  if (rel === null || !SHELL.includes(rel)) return; // not part of the shell: untouched
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(rel, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(rel, { ignoreSearch: true }).then((hit) => hit || Response.error()))
  );
});
