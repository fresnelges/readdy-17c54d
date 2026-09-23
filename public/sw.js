/* Zifek Service Worker — PWA du tableau de bord commerçant.
 * Objectif : permettre d'utiliser l'app (caisse, produits, services, carnet
 * de crédit) même hors ligne, en mettant en cache l'app-shell et les ressources
 * statiques. Les données métier hors-ligne sont gérées côté application
 * (IndexedDB) puis synchronisées au retour du réseau.
 *
 * Sécurité : on ne met JAMAIS en cache les réponses d'API (Backend/Edge
 * Functions), ni les requêtes non-GET. Les écritures ne sont jamais rejouées
 * ici : c'est le client qui valide puis envoie.
 */

const SW_VERSION = 'zifek-pwa-v1';
const SCOPE = self.registration.scope;
const BASE = SCOPE.endsWith('/') ? SCOPE : `${SCOPE}/`;
const START_URL = `${BASE}index.html`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SW_VERSION);
      try {
        await cache.add(new Request(START_URL, { cache: 'reload' }));
      } catch (e) {
        /* le précache initial peut échouer hors ligne : on ignorera */
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== SW_VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

function isCacheableRequest(request) {
  if (request.method !== 'GET') return false;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return false;
  // Ne jamais mettre en cache les API / fonctions Backend / storage
  if (url.pathname.includes('/functions/')) return false;
  if (url.pathname.includes('/storage/')) return false;
  if (url.pathname.includes('/rest/v1/')) return false;
  if (url.pathname.includes('/auth/v1/')) return false;
  return true;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!isCacheableRequest(request)) return;

  const url = new URL(request.url);

  // Navigation : réseau d'abord, puis cache de l'app-shell
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const fresh = await fetch(request);
          const cache = await caches.open(SW_VERSION);
          cache.put(START_URL, fresh.clone());
          return fresh;
        } catch (e) {
          const cache = await caches.open(SW_VERSION);
          const cached = (await cache.match(START_URL)) || (await cache.match(BASE));
          if (cached) return cached;
          return new Response('Hors ligne', { status: 503, headers: { 'Content-Type': 'text/plain' } });
        }
      })(),
    );
    return;
  }

  // Ressources statiques : cache d'abord puis mise à jour en arrière-plan
  event.respondWith(
    (async () => {
      const cache = await caches.open(SW_VERSION);
      const cached = await cache.match(request);
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) cache.put(request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'SHOW_NOTIFICATION') {
    const { title, body, tag, url } = data;
    self.registration.showNotification(title || 'Zifek', {
      body: body || '',
      tag: tag || 'zifek',
      icon: data.icon || undefined,
      badge: data.icon || undefined,
      data: { url: url || BASE },
      vibrate: [80, 40, 80],
    });
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || BASE;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const client of all) {
        if (client.url.startsWith(SCOPE) && 'focus' in client) {
          client.focus();
          if ('navigate' in client) client.navigate(targetUrl);
          return;
        }
      }
      if (self.clients.openWindow) await self.clients.openWindow(targetUrl);
    })(),
  );
});