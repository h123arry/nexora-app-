let nexoraMessaging = null;
try {
  importScripts('https://www.gstatic.com/firebasejs/12.15.0/firebase-app-compat.js');
  importScripts('https://www.gstatic.com/firebasejs/12.15.0/firebase-messaging-compat.js');
  firebase.initializeApp({
    projectId: "nexora-prod-voiceharrison",
    appId: "1:128918144717:web:1bf7a574fddb18bc3e0b84",
    apiKey: "AIzaSyA8RyvP6crBpl4Zg_bgjlTqqgZkMA85NT4",
    messagingSenderId: "128918144717"
  });
  nexoraMessaging = firebase.messaging();
  nexoraMessaging.onBackgroundMessage(payload => {
    // FCM displays notification-payload messages automatically.
    if (payload.notification) return;
    const data = payload.data || {};
    const title = data.title || (data.username ? `@${data.username}` : 'NEXORA');
    self.registration.showNotification(title, {
      body: data.body || data.content || 'You have a new NEXORA update.',
      icon: '/nexora-mark.png',
      badge: '/icons/icon-48.png',
      ...(typeof data.senderAvatar === 'string' && /^https:\/\//i.test(data.senderAvatar) ? { image: data.senderAvatar } : {}),
      tag: data.notificationId || `nexora-${data.type || 'update'}-${data.targetId || 'general'}`,
      data,
    });
  });
} catch (error) {
  // Push support must never prevent the core offline app worker from installing.
  console.warn('[NEXORA] Firebase Messaging is unavailable in this browser.', error);
}

const CACHE_NAME = 'nexora-shell-cache-v4';
const MAX_DYNAMIC_ENTRIES = 80;
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/nexora-mark.png',
  '/logo.png',
  '/icons/icon-48.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

async function trimCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_DYNAMIC_ENTRIES) return;
  await Promise.all(keys.slice(0, keys.length - MAX_DYNAMIC_ENTRIES).map((request) => cache.delete(request)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(ASSETS_TO_CACHE.map((url) => cache.add(url).catch(() => undefined))))
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(cacheNames.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

function isCacheableShellRequest(request, url) {
  if (request.method !== 'GET' || url.origin !== self.location.origin) return false;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) return false;
  if (/\.(mp4|webm|mov|mp3|wav|ogg|m4a|pdf|zip)$/i.test(url.pathname)) return false;
  if (url.hostname.includes('firebase') || url.hostname.includes('googleapis.com') || url.hostname.includes('google.com')) return false;
  return request.mode === 'navigate' || /\.(js|css|svg|png|jpg|jpeg|webp|woff2?)$/i.test(url.pathname) || url.pathname === '/manifest.json';
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (!isCacheableShellRequest(request, url)) return;

  // Fetch HTML first: stale HTML can point at removed Vite chunks and prevent startup.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: 'no-store' });
        if (response && response.ok && response.type === 'basic') {
          const cache = await caches.open(CACHE_NAME);
          await cache.put('/index.html', response.clone());
        }
        return response;
      } catch {
        const cached = await caches.match('/index.html') || await caches.match('/');
        return cached || new Response('NEXORA is temporarily offline. Please reconnect and try again.', {
          status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      }
    })());
    return;
  }

  // Vite's production JS/CSS assets are content-hashed and safe to cache by URL.
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone());
      await trimCache(cache);
    }
    return response;
  })());
});


// Keep notification routing in the same root-scoped worker as the PWA shell.
// FCM's automatic click handler is stopped so the existing app window is reused.
self.addEventListener('notificationclick', event => {
  event.stopImmediatePropagation();
  event.notification.close();
  const data = event.notification.data || {};
  const target = new URL(data.url || '/', self.location.origin);
  target.searchParams.set('nxPushType', data.type || 'system');
  if (data.userId) target.searchParams.set('nxPushUser', data.userId);
  if (data.targetId) target.searchParams.set('nxPushTarget', data.targetId);
  if (data.notificationId) target.searchParams.set('nxPushNotification', data.notificationId);
  const targetUrl = target.toString();

  event.waitUntil((async () => {
    const windows = await clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if ('focus' in client) {
        await client.focus();
        client.postMessage({ type: 'NEXORA_PUSH_OPEN', data });
        return;
      }
    }
    await clients.openWindow(targetUrl);
  })());
});
