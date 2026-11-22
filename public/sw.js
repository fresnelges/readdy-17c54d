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

const SW_VERSION = 'zifek-pwa-v14';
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
          const shell = await fetch(new Request(START_URL, { cache: 'reload' }));
          if (shell && shell.ok) {
            await cache.put(START_URL, shell.clone());
            // Pré-cache des ressources du bundle (JS/CSS) référencées par
            // l'app-shell : l'app fonctionne hors ligne dès la première
            // installation, sans devoir visiter chaque page.
            try {
              const html = await shell.clone().text();
              const urls = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g))
                .map((m) => m[1])
                .filter((u) => u.startsWith('/') || u.startsWith(BASE))
                .filter((u) => !u.includes('/functions/') && !u.includes('/rest/v1/'))
                .slice(0, 20);
              await Promise.all(urls.map((u) => cache.add(new Request(new URL(u, self.location.origin).toString())).catch(() => false)));
            } catch (e) {
              /* pré-cache optionnel */
            }
          }
        }
      } catch (e) {
        /* le précache initial peut échouer : jamais bloquant */
      }
      // La nouvelle version prend le contrôle dès l'installation : ainsi, la
      // version corrigée de l'application remplace immédiatement une ancienne
      // version figée, sans attendre un clic de l'utilisateur. Le rechargement
      // unique est déclenché côté page (voir pwa.ts).
      try {
        await self.skipWaiting();
      } catch (e) {
        /* ignore */
      }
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
    showNotificationFrom(data);
  }
});

// ── Notifications PUSH (Web Push) : reçues MÊME application fermée ──
// Le navigateur réveille le service worker à la réception d'un message
// poussé par le serveur (fonction `send-push`). La notification système est
// alors affichée (avec vibration) même si aucun onglet n'est ouvert.
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    try {
      payload = { body: event.data ? event.data.text() : '' };
    } catch (_) {
      payload = {};
    }
  }
  event.waitUntil((async () => {
    try {
      await showNotificationFrom({
        title: payload.title,
        body: payload.body || payload.message,
        tag: payload.tag,
        url: payload.url,
        icon: payload.icon,
      });
    } catch (e) {
      /* notifications indisponibles */
    }
  })());
});

// Le navigateur invalide parfois l'abonnement push : on demande au client de
// se ré-abonner auprès du serveur.
self.addEventListener('pushsubscriptionchange', () => {
  self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((all) => all.forEach((c) => {
      try { c.postMessage({ type: 'PUSH_RESUBSCRIBE' }); } catch (e) { /* ignore */ }
    }))
    .catch(() => {});
});

// Synchronisation périodique en arrière-plan (Android / Chrome) : l'app
// installée est réveillée périodiquement pour vérifier les nouveautés.
self.addEventListener('periodicsync', (event) => {
  if (event.tag !== 'zifek-refresh') return;
  event.waitUntil((async () => {
    try {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      all.forEach((c) => {
        try { c.postMessage({ type: 'PERIODIC_CHECK' }); } catch (e) { /* ignore */ }
      });
    } catch (e) {
      /* ignore */
    }
  })());
});

// Affiche une notification système à partir d'un contenu simple.
async function showNotificationFrom(data) {
  const title = (data && data.title) || 'Zifek';
  const body = (data && data.body) || '';
  const tag = (data && data.tag) || 'zifek';
  const icon = (data && data.icon) || undefined;
  const url = (data && data.url) || BASE;
  try {
    await self.registration.showNotification(title, {
      body,
      tag,
      icon,
      badge: icon,
      data: { url },
      vibrate: [120, 60, 120],
      renotify: true,
    });
  } catch (e) {
    /* notifications indisponibles */
  }
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.url) || BASE;

  // On privilégie TOUJOURS une navigation sur l'origine du service worker
  // (celle du PWA installé). Ainsi, si l'application est installée, le clic
  // ouvre la page DANS le PWA plutôt que dans un nouvel onglet navigateur.
  // ⚠️ On ne conserve QUE le chemin interne (pathname + query + hash). Si la
  // notification pointe vers le domaine personnalisé du commerce alors que
  // l'app installée vit sur un autre sous-domaine, ouvrir l'URL absolue
  // sortait du PWA et lançait une page séparée dans le navigateur. En
  // naviguant toujours sur l'origine du service worker, le clic reste DANS
  // l'application installée.
  let targetPath = raw;
  try {
    const u = new URL(raw, self.location.origin);
    targetPath = `${u.pathname}${u.search}${u.hash}` || BASE;
  } catch (e) {
    targetPath = raw;
  }

  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });

      // 1) Fenêtre de la MÊME origine (le PWA installé) : on la focalise et on
      //    y navigue directement vers la page concernée.
      for (const client of all) {
        let sameOrigin = false;
        try { sameOrigin = new URL(client.url).origin === self.location.origin; } catch (e) { sameOrigin = false; }
        if (sameOrigin && 'focus' in client) {
          await client.focus();
          if (targetPath.startsWith('/') && 'navigate' in client) {
            try { await client.navigate(targetPath); } catch (e) { /* ignore */ }
          } else if ('navigate' in client) {
            try { await client.navigate(targetPath); } catch (e) { /* ignore */ }
          }
          return;
        }
      }

      // 2) Une autre fenêtre ouverte : on la focalise.
      if (all.length > 0 && 'focus' in all[0]) {
        await all[0].focus();
        return;
      }

      // 3) Aucune fenêtre ouverte : on ouvre la cible (PWA si installée, sinon
      //    le navigateur où la notification a été activée).
      if (self.clients.openWindow) {
        await self.clients.openWindow(
          targetPath.startsWith('/') ? `${self.location.origin}${targetPath}` : targetPath,
        );
      }
    })(),
  );
});