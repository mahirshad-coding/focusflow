const CACHE_NAME = 'focusflow-v72';
const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './app.js',
  './gamification.js',
  './firebaseSetup.js',
  './styles.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  'https://www.gstatic.com/firebasejs/10.8.1/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.8.1/firebase-auth-compat.js',
  'https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore-compat.js',
  'https://cdn.jsdelivr.net/npm/chart.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      // Use addAll for local, but for cross-origin we do it carefully
      return Promise.all(ASSETS_TO_CACHE.map(async url => {
        try {
          const request = new Request(url, { mode: url.startsWith('http') ? 'no-cors' : 'cors' });
          const response = await fetch(request);
          await cache.put(request, response);
        } catch (e) {
          console.warn('SW failed to cache:', url);
        }
      }));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name !== CACHE_NAME) {
            return caches.delete(name);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  // Only intercept GET requests
  if (event.request.method !== 'GET') return;
  // Ignore API calls if any
  if (event.request.url.includes('googleapis.com') || event.request.url.includes('firestore')) return;

  // Network-First Strategy for rapid updates
  event.respondWith(
    fetch(event.request)
      .then((networkResponse) => {
        const clonedResponse = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, clonedResponse);
        });
        return networkResponse;
      })
      .catch(async () => {
        const cached = await caches.match(event.request, { ignoreSearch: true });
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
        return Response.error();
      })
  );
});

// Background Sync: notify open clients to sync pending changes when connectivity returns
self.addEventListener('sync', (event) => {
  if (event.tag === 'focusflow-sync') {
    event.waitUntil(
      self.clients.matchAll({ includeUncontrolled: true, type: 'window' }).then((clients) => {
        clients.forEach((client) => client.postMessage({ type: 'BACKGROUND_SYNC' }));
      })
    );
  }
});

// Periodic Sync: keep core shell fresh in the background
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'focusflow-refresh') {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        Promise.all(
          ['./index.html', './manifest.json'].map((url) =>
            fetch(url).then((res) => (res.ok ? cache.put(url, res) : null)).catch(() => null)
          )
        )
      )
    );
  }
});

// Push Notifications: display incoming reminders/updates and open app on tap
self.addEventListener('push', (event) => {
  let payload = { title: 'FocusFlow', body: 'Time to check in on your focus goals!' };
  if (event.data) {
    try {
      payload = { ...payload, ...event.data.json() };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: './icon-192.png',
      badge: './icon-192.png',
      data: { url: './index.html' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || './index.html';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
    })
  );
});

// Widgets: handle widget install events on supported platforms (Windows 11)
self.addEventListener('widgetinstall', (event) => {
  event.waitUntil(
    self.widgets.updateByTag(event.widget.definition.tag, {
      template: JSON.stringify({
        type: 'AdaptiveCard',
        version: '1.5',
        body: [
          { type: 'TextBlock', text: 'FocusFlow', weight: 'Bolder', size: 'Medium' },
          { type: 'TextBlock', text: 'Ready to lock in and protect your streak.', wrap: true }
        ]
      })
    }).catch(() => null)
  );
});
