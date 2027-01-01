/* T-SQL service worker.
   Works in both homes without editing paths:
   - beside index.html at the site root (plain-file hosting such as
     Cloudflare Pages — this is the copy that controls the app), and
   - under assets/ (the Muse artifact, where its scope is assets/).

   Update path: navigation/HTML is network-first, so a new version
   appears on the next open with no reinstall; the cached shell is
   only a fallback when offline. The shell is cached under the
   canonical root URL ("./" at the root, "../" from assets/), never
   under index.html — the server redirects /index.html to /, and
   caching that redirecting address is what broke the installed app
   ("This site can't be reached ... /index.html"). */
const CACHE = 't-sql-v82-search-verification';
const IN_ASSETS = self.location.pathname.endsWith('/assets/sw.js');
const ROOT = IN_ASSETS ? '../' : './';
const PREFIX = IN_ASSETS ? '' : 'assets/';
const SHELL = new URL(ROOT, self.location.href).href;
const ASSETS = [ROOT, PREFIX + 'manifest.json', PREFIX + 'icon-v4-192.png',
  PREFIX + 'icon-v4-512.png', PREFIX + 'icon-v4-maskable-192.png',
  PREFIX + 'icon-v4-maskable-512.png', PREFIX + 'favicon-v4-32.png'];

self.addEventListener('install', e => {
  /* Precache each asset on its own: one missing or redirecting
     asset must never fail the whole install. */
  e.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.all(ASSETS.map(url =>
        cache.add(url).catch(() => {}))))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return; /* fonts etc.: browser handles */

  const isNavigation = req.mode === 'navigate' ||
    (req.headers.get('accept') || '').includes('text/html');

  if (isNavigation) {
    /* Network-first: fresh HTML on every open when online, so
       updates land silently on the next open. Cache the shell
       under the canonical root URL only; offline, serve it. */
    e.respondWith(
      fetch(req).then(res => {
        if (res.ok && new URL(req.url).pathname === new URL(SHELL).pathname) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(SHELL, copy)).catch(() => {});
        }
        return res;
      }).catch(() =>
        caches.match(SHELL).then(cached => cached || caches.match(req)))
    );
    return;
  }

  /* Other same-origin files (icons, manifest): cache-first with a
     background refresh. Never cache a redirected response under
     the address that redirected. */
  e.respondWith(
    caches.match(req).then(cached => {
      const network = fetch(req).then(res => {
        if (res.ok && !res.redirected) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
