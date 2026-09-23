/**
 * pwa.ts — utilitaires d'installation et de notifications du tableau de bord.
 *
 * L'app est un site classique (SPA Vite) ; ce module enregistre le service
 * worker (voir public/sw.js) et expose l'installation + les notifications.
 * Le chemin du service worker suit le base path de l'app.
 */

export function isPwaSupported(): boolean {
  return typeof navigator !== 'undefined' && 'serviceWorker' in navigator;
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    // iOS Safari
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

let registrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!isPwaSupported()) return Promise.resolve(null);
  if (registrationPromise) return registrationPromise;

  const base = import.meta.env.BASE_URL || '/';
  const swUrl = `${base}sw.js`;

  registrationPromise = navigator.serviceWorker
    .register(swUrl, { scope: base })
    .then((reg) => {
      // Active immédiatement une nouvelle version en attente
      if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      reg.addEventListener('updatefound', () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener('statechange', () => {
          if (sw.state === 'installed' && navigator.serviceWorker.controller) {
            sw.postMessage({ type: 'SKIP_WAITING' });
          }
        });
      });
      return reg;
    })
    .catch(() => null);

  return registrationPromise;
}

export function getServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!isPwaSupported()) return Promise.resolve(null);
  return navigator.serviceWorker.ready.catch(() => null);
}

export type NotifPermission = 'default' | 'granted' | 'denied' | 'unsupported';

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notificationPermission(): NotifPermission {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.permission as NotifPermission;
}

export async function requestNotificationPermission(): Promise<NotifPermission> {
  if (!notificationsSupported()) return 'unsupported';
  try {
    return (await Notification.requestPermission()) as NotifPermission;
  } catch {
    return 'denied';
  }
}

/**
 * Affiche une notification. Passe par le service worker si disponible
 * (pour un rendu système complet), sinon utilise l'API Notification directe.
 */
export async function showLocalNotification(
  title: string,
  body: string,
  opts: { tag?: string; url?: string } = {},
): Promise<void> {
  if (!notificationsSupported() || Notification.permission !== 'granted') return;
  const base = import.meta.env.BASE_URL || '/';
  const url = opts.url || base;

  try {
    const reg = await getServiceWorkerRegistration();
    if (reg) {
      reg.active?.postMessage({
        type: 'SHOW_NOTIFICATION',
        title,
        body,
        tag: opts.tag,
        url,
      });
      return;
    }
  } catch {
    /* fallback ci-dessous */
  }

  try {
    const n = new Notification(title, { body, tag: opts.tag });
    n.onclick = () => {
      window.focus();
      n.close();
    };
  } catch {
    /* notifications indisponibles */
  }
}