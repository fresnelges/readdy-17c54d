/* Zifek Service Worker — PWA du tableau de bord commerçant.
 * Objectif : permettre d'utiliser l'app (caisse, produits, services, carnet
 * de crédit) même hors ligne, en mettant en cache l'app-shell et les ressources
 * statiques. Les données métier hors-ligne sont gérées côté application
 * (IndexedDB) puis synchronisées au retour du réseau.
 *
 * Sécurité : on ne met JAMAIS en cache les réponses d'API (Backend/Edge
 * Functions), ni les requêtes non-GET. Les écritures ne sont jamais rejouées
 * ici : c'est le client qui valide puis envoie.
 *
 * Robustesse : sur certains appareils l'API CacheStorage peut lever une
 * « Unexpected internal error ». TOUS les accès au cache sont donc isolés et
 * le handler fetch ne rejette JAMAIS : en cas de panne du cache on retombe
 * sur le réseau (ou une réponse d'erreur explicite), jamais sur une promesse
 * rejetée qui rendrait le site inaccessible.
 */

const SW_VERSION = 'zifek-pwa-v3';
const SCOPE = self.registration.scope;
const BASE = SCOPE.endsWith('/') ? SCOPE : `${SCOPE}/`;
const START_URL = `${BASE}index.html`;

// ── Accès au cache toujours protégés ──────────────────────────────
async function openCache() {
  try {
    return await caches.open(SW_VERSION);
  } catch (e) {
    return null;
  }
}

async function cacheMatch(request) {
  try {
    const cache = await caches.open(SW_VERSION);
    return await cache.match(request);
  } catch (e) {
    return null;
  }
}

async function cachePut(request, response) {
  try {
    const cache = await caches.open(SW_VERSION);
    await cache.put(request, response);
    return true;
  } catch (e) {
    return false;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await openCache();
        if (cache) {
          await cache.add(new Request(START_URL, { cache: 'reload' }));
        }
      } catch (e) {
        /* le précache initial peut échouer : jamais bloquant */
      }
      // ⚠️ On n'active PAS immédiatement : la nouvelle version reste « en
      // attente » pour que l'app puisse proposer « Mettre à jour » au client.
      // L'activation se fait via le message SKIP_WAITING (voir plus bas).
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const keys = await caches.keys();
        await Promise.all(
          keys.filter((k) => k !== SW_VERSION).map((k) => caches.delete(k).catch(() => false)),
        );
      } catch (e) {
        /* CacheStorage indisponible : on continue quand même */
      }
      await self.clients.claim();
    })(),
  );
});

function isCacheableRequest(request) {
  if (request.method !== 'GET') return false;
  let url;
  try {
    url = new URL(request.url);
  } catch (e) {
    return false;
  }
  if (url.origin !== self.location.origin) return false;
  // Ne jamais mettre en cache les API / fonctions Backend / storage
  if (url.pathname.includes('/functions/')) return false;
  if (url.pathname.includes('/storage/')) return false;
  if (url.pathname.includes('/rest/v1/')) return false;
  if (url.pathname.includes('/auth/v1/')) return false;
  return true;
}

function offlineFallbackResponse() {
  const html = '<!doctype html><html lang="fr"><head><meta charset="utf-8">'
    + '<meta name="viewport" content="width=device-width, initial-scale=1">'
    + '<title>Zifek — Hors ligne</title></head><body '
    + 'style="font-family:system-ui,sans-serif;display:flex;align-items:center;'
    + 'justify-content:center;min-height:100vh;margin:0;background:#faf8f5;color:#141414">'
    + '<div style="text-align:center;max-width:320px;padding:24px">'
    + '<h1 style="font-size:18px;margin:0 0 8px">Vous êtes hors ligne</h1>'
    + '<p style="font-size:14px;color:#555;margin:0 0 16px">'
    + 'Impossible de charger la page. Vérifiez votre connexion puis réessayez.</p>'
    + '<button onclick="location.reload()" style="padding:10px 20px;border:0;'
    + 'border-radius:9999px;background:#141414;color:#fff;font-size:14px;cursor:pointer">'
    + 'Réessayer</button></div></body></html>';
  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

async function handleNavigate(request) {
  // Navigation : réseau d'abord, puis cache de l'app-shell, jamais d'échec sec.
  try {
    const fresh = await fetch(request);
    if (fresh && fresh.ok) {
      await cachePut(START_URL, fresh.clone());
    }
    return fresh;
  } catch (e) {
    const cached =
      (await cacheMatch(START_URL)) ||
      (await cacheMatch(BASE)) ||
      (await cacheMatch(request));
    if (cached) return cached;
    return offlineFallbackResponse();
  }
}

async function handleAsset(request) {
  // Ressources statiques : cache d'abord puis mise à jour en arrière-plan.
  const cached = await cacheMatch(request);
  if (cached) {
    fetch(request)
      .then((response) => {
        if (response && response.ok) return cachePut(request, response.clone());
        return null;
      })
      .catch(() => {});
    return cached;
  }

  try {
    const response = await fetch(request);
    if (response && response.ok && response.type !== 'opaque') {
      await cachePut(request, response.clone());
    }
    return response;
  } catch (e) {
    // Dernier recours : réponse explicite, on ne rejette jamais la promesse.
    return new Response('', { status: 504, statusText: 'Gateway Timeout' });
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!isCacheableRequest(request)) return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigate(request));
    return;
  }

  event.respondWith(handleAsset(request));
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'CLEAR_CACHE') {
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k).catch(() => false))))
      .catch(() => {});
  }
  if (data.type === 'SHOW_NOTIFICATION') {
    const { title, body, tag, url } = data;
    try {
      self.registration.showNotification(title || 'Zifek', {
        body: body || '',
        tag: tag || 'zifek',
        icon: data.icon || undefined,
        badge: data.icon || undefined,
        data: { url: url || BASE },
        vibrate: [80, 40, 80],
      });
    } catch (e) {
      /* notifications indisponibles */
    }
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