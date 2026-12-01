import { useEffect, useState } from 'react';
import { useTenant } from '@/hooks/useTenant';
import {
  applyTenantManifest,
  fetchTenantPwaSettings,
  subscribeTenantPush,
  type TenantPwaSettings,
} from '@/lib/tenantPwa';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/**
 * Application installable du commerce (site public).
 *
 * - applique le nom, le logo et les couleurs du commerce au manifeste ;
 * - propose l'installation de l'application ;
 * - permet au visiteur d'accepter les notifications du commerce, afin de
 *   recevoir ses messages de diffusion même application fermée.
 */
export default function TenantPwaBridge() {
  const { tenant, isTenant } = useTenant();
  const merchantId = Number(tenant?.id || 0);
  const storeName = String(tenant?.nomcommerce || tenant?.name || '').trim();

  const [settings, setSettings] = useState<TenantPwaSettings | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const storageKey = `zifek-tenant-pwa-${merchantId}`;

  useEffect(() => {
    if (typeof localStorage === 'undefined' || !merchantId) return;
    try {
      setDismissed(localStorage.getItem(storageKey) === '1');
    } catch {
      /* stockage indisponible */
    }
  }, [merchantId, storageKey]);

  useEffect(() => {
    if (!isTenant || !merchantId) return;
    let active = true;
    (async () => {
      const cfg = await fetchTenantPwaSettings(merchantId);
      if (!active || !cfg.enabled) return;
      setSettings(cfg);
      applyTenantManifest(cfg, storeName);
    })();
    return () => { active = false; };
  }, [isTenant, merchantId, storeName]);

  // Capture de l'invitation d'installation du navigateur.
  useEffect(() => {
    if (!settings?.enabled) return;
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, [settings?.enabled]);

  if (!isTenant || !merchantId || !settings?.enabled || dismissed) return null;

  const notificationsAvailable =
    typeof window !== 'undefined' && 'Notification' in window && 'serviceWorker' in navigator;
  const notificationsGranted =
    notificationsAvailable && Notification.permission === 'granted';

  const close = () => {
    setDismissed(true);
    try { localStorage.setItem(storageKey, '1'); } catch { /* ignore */ }
  };

  const install = async () => {
    if (!installEvent) return;
    setBusy(true);
    try {
      await installEvent.prompt();
      await installEvent.userChoice;
      setInstallEvent(null);
    } finally {
      setBusy(false);
    }
  };

  const enableNotifications = async () => {
    setBusy(true);
    setMessage('');
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setMessage('Notifications refusées. Vous pouvez les autoriser dans les réglages du navigateur.');
        return;
      }
      const ok = await subscribeTenantPush(merchantId, null);
      if (ok) {
        setSubscribed(true);
        setMessage('Merci ! Vous recevrez les nouveautés de la boutique.');
      } else {
        setMessage('Impossible d’activer les notifications pour le moment.');
      }
    } catch {
      setMessage('Impossible d’activer les notifications pour le moment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed bottom-4 left-4 z-[80] w-[290px] max-w-[calc(100vw-2rem)] bg-background-50 border border-background-200/70 rounded-xl p-3.5">
      <div className="flex items-start gap-3">
        <div
          className="w-10 h-10 rounded-lg overflow-hidden flex items-center justify-center flex-shrink-0"
          style={{ backgroundColor: settings.backgroundColor }}
        >
          {settings.logoUrl ? (
            <img src={settings.logoUrl} alt={storeName} className="w-full h-full object-cover object-top" />
          ) : (
            <i className="ri-store-2-line text-lg" style={{ color: settings.themeColor }}></i>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1">
            <h4 className="text-sm font-bold font-heading text-foreground-950 leading-snug">
              Application {storeName}
            </h4>
            <button
              type="button"
              onClick={close}
              className="w-6 h-6 flex items-center justify-center rounded-full text-foreground-400 hover:text-foreground-800 hover:bg-background-100 transition-colors cursor-pointer flex-shrink-0"
              aria-label="Fermer"
            >
              <i className="ri-close-line text-sm"></i>
            </button>
          </div>
          <p className="text-[11px] text-foreground-500 mt-0.5 leading-relaxed">
            Installez la boutique et recevez ses nouveautés directement sur votre téléphone.
          </p>

          <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
            {installEvent ? (
              <button
                type="button"
                onClick={() => void install()}
                disabled={busy}
                className="h-8 px-3 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50"
              >
                Installer
              </button>
            ) : null}
            {notificationsAvailable && !notificationsGranted && !subscribed ? (
              <button
                type="button"
                onClick={() => void enableNotifications()}
                disabled={busy}
                className="h-8 px-3 rounded-full border border-accent-300 text-accent-700 text-[11px] font-semibold whitespace-nowrap hover:bg-accent-50 transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-1"
              >
                <i className="ri-notification-3-line"></i>
                Recevoir les alertes
              </button>
            ) : null}
            {subscribed || notificationsGranted ? (
              <span className="h-8 px-2.5 inline-flex items-center gap-1 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold whitespace-nowrap">
                <i className="ri-check-line"></i>Alertes activées
              </span>
            ) : null}
          </div>

          {message && (
            <p className="text-[10px] text-foreground-500 mt-1.5 leading-snug">{message}</p>
          )}
        </div>
      </div>
    </div>
  );
}