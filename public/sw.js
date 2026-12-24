// Service Worker for system notifications and outside-the-app lesson alerts
//
// Plus (2026-12-23) a cache-first store for CONTENT-HASHED build assets
// only (/assets/<name>-<hash>.js|css). Why: Capacitor's local server
// serves every bundled/OTA file with `Cache-Control: no-cache` and no
// validators, so the WebView kept no reusable HTTP/code cache and the
// first entry into each lazy tab re-fetched + re-parsed its chunk
// (215 KB–1.5 MB) on every app launch. Hashed filenames are immutable
// by construction — a new build is a new URL — so cache-first can
// never serve a stale/mismatched chunk. index.html, sw.js, the
// manifest, API calls and everything non-hashed are NEVER intercepted.
// The cache name carries a per-build stamp (vite.config.ts replaces
// __GLUCK_BUILD__ in dist/sw.js); activate purges older asset caches
// so storage stays bounded to roughly one build's assets instead of
// growing by ~24 MB per OTA. Where service workers do not control
// the page (e.g. Electron file://) this is a silent no-op and the
// idle tab prefetch (src/shared/idleTabPrefetch.ts) still helps.
const ASSET_CACHE = 'gluck-assets-__GLUCK_BUILD__';
const HASHED_ASSET_PATH_RE = /^\/assets\/[^/]+-[A-Za-z0-9_-]{8,}\.(?:js|css)$/;

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const names = await caches.keys();
        // Hang/reload hunt 2026-12-24: skipWaiting+clients.claim make
        // this SW control a page still running the PREVIOUS build
        // (OTA applied while the app was backgrounded). Purging the
        // previous build's cache instantly meant that page's next
        // lazy tab chunk 404'd -> vite:preloadError -> full reload
        // mid-navigation / on resume. Keep the most recent previous
        // cache as a read-only fallback (fetch handler below); the
        // next activation purges it. Bounded: at most two builds'
        // actually-fetched chunks.
        const previous = names.filter(
          (name) => name.startsWith('gluck-assets-') && name !== ASSET_CACHE,
        );
        const keepPrevious = previous.length ? previous[previous.length - 1] : null;
        await Promise.all(
          previous
            .filter((name) => name !== keepPrevious)
            .map((name) => caches.delete(name)),
        );
      } catch {
        // Cache purge is best-effort; never block activation on it.
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (!HASHED_ASSET_PATH_RE.test(url.pathname)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(ASSET_CACHE);
      const cached = await cache.match(request);
      if (cached) return withImmutableHeader(cached);
      // Previous-build fallback (see activate): an old page's hashed
      // chunk is immutable, so serving it from the kept previous
      // cache is exact — and avoids the 404 -> full-reload path.
      try {
        const names = await caches.keys();
        for (const name of names) {
          if (!name.startsWith('gluck-assets-') || name === ASSET_CACHE) continue;
          const old = await (await caches.open(name)).match(request);
          if (old) return withImmutableHeader(old);
        }
      } catch { /* fall through to network */ }
      const response = await fetch(request);
      if (response && response.ok) {
        // Store the original; Cache Storage matching is ours, so the
        // stored no-cache header is irrelevant. The response handed
        // to the page gets an immutable header so the WebView HTTP /
        // V8 code cache may also retain the parsed chunk.
        cache.put(request, response.clone()).catch(() => {});
        return withImmutableHeader(response);
      }
      return response;
    })(),
  );
});

async function withImmutableHeader(response) {
  try {
    const headers = new Headers(response.headers);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    // Hang hunt 2026-12-24: this used to await a cloned blob body,
    // materialising the WHOLE chunk (0.5–1.5 MB tab chunks, ~5.5 MB
    // entry) in the SW before the page saw a byte — every cached
    // chunk load on tab entry / app resume paid a full copy + delay.
    // Stream the body through instead; bytes are identical.
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return response;
  }
}

// Handle notification click from outside the app (phone home screen, lockscreen, or desktop)
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const action = event.action;
  const data = event.notification.data || {};
  const urlToOpen = data.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      // If a window is already open, focus it and dispatch action message
      for (const client of windowClients) {
        if ('focus' in client) {
          return client.focus().then(() => {
            client.postMessage({
              type: 'NOTIFICATION_ACTION',
              action: action || 'tap',
              lessonId: data.lessonId,
              extra: data
            });
          });
        }
      }
      // If no window is open, open a new window with the app
      if (self.clients.openWindow) {
        return self.clients.openWindow(urlToOpen);
      }
    })
  );
});

// Handle push events if push manager is configured
self.addEventListener('push', (event) => {
  if (!event.data) return;
  try {
    const payload = event.data.json();
    const title = payload.title || '⏰ تذكير موعد الحصة';
    const options = {
      body: payload.body || '',
      icon: '/icon.png',
      badge: '/notification-badge.png',
      tag: payload.tag || 'lesson_alarm',
      requireInteraction: true,
      vibrate: [500, 200, 500, 200, 500],
      data: payload.data || {},
      actions: [
        { action: 'start', title: '▶️ بدء الحصة' },
        { action: 'snooze', title: '⏰ غفوة 5 دقائق' },
        { action: 'dismiss', title: '✖️ إيقاف' }
      ]
    };
    event.waitUntil(self.registration.showNotification(title, options));
  } catch {
    // Plain text fallback
    event.waitUntil(
      self.registration.showNotification('⏰ تنبيه الحصة', {
        body: event.data.text(),
        icon: '/icon.png',
        badge: '/notification-badge.png',
        requireInteraction: true
      })
    );
  }
});
