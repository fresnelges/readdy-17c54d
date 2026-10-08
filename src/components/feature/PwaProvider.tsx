import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import {
  registerServiceWorker,
  isStandalone,
  notificationsSupported,
  notificationPermission,
  requestNotificationPermission,
  showLocalNotification,
  onUpdateAvailable,
  applyPwaUpdate,
  repairAppCache,
  hardReload,
  type NotifPermission,
} from '@/lib/pwa';
import { countQueued, syncOfflineQueue } from '@/lib/offlineQueue';
import { appendCurrencyEquivalence, getDisplayCurrency } from '@/lib/currency';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaContextValue {
  online: boolean;
  pending: number;
  syncing: boolean;
  canInstall: boolean;
  installed: boolean;
  notifications: NotifPermission | 'unsupported';
  updateReady: boolean;
  install: () => Promise<void>;
  enableNotifications: () => Promise<void>;
  syncNow: () => Promise<void>;
  applyUpdate: () => Promise<void>;
  forceUpdate: () => Promise<void>;
}

const PwaContext = createContext<PwaContextValue | null>(null);

const DISMISS_KEY = 'zifek-pwa-install-dismissed';

export function PwaProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [notifPerm, setNotifPerm] = useState<NotifPermission | 'unsupported'>(() => notificationPermission());
  const [updateReady, setUpdateReady] = useState(false);
  const lastNotifIdRef = useRef<number | null>(null);

  // ── Enregistrement du service worker + détection d'installation ──
  useEffect(() => {
    registerServiceWorker();
    setInstalled(isStandalone());
    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === '1');
    } catch { /* stockage indisponible */ }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallEvent(null);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  // ── Mises à jour de l'application (nouvelles pages / nouvelle version) ──
  // Dès qu'une nouvelle version est prête, on affiche une bannière « Mettre à
  // jour » (au lieu d'écraser la page en cours). On revérifie aussi au retour
  // sur l'onglet et toutes les 30 minutes.
  useEffect(() => {
    const off = onUpdateAvailable(() => setUpdateReady(true));
    const check = async () => {
      if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
      if (document.visibilityState !== 'visible') return;
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        await reg?.update();
      } catch { /* ignore */ }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    const interval = window.setInterval(check, 30 * 60 * 1000);
    return () => {
      off();
      document.removeEventListener('visibilitychange', onVisible);
      window.clearInterval(interval);
    };
  }, []);

  const applyUpdate = useCallback(async () => {
    setUpdateReady(false);
    await applyPwaUpdate();
  }, []);

  // « Forcer la mise à jour » directement depuis la bannière : vide le cache,
  // récupère la dernière version publiée puis recharge l'application.
  const forceUpdate = useCallback(async () => {
    setUpdateReady(false);
    try {
      await repairAppCache();
    } finally {
      hardReload(400);
    }
  }, []);

  const refreshPending = useCallback(() => {
    countQueued().then(setPending).catch(() => {});
  }, []);

  useEffect(() => {
    refreshPending();
    const handler = () => refreshPending();
    window.addEventListener('zifek-queue-changed', handler);
    return () => window.removeEventListener('zifek-queue-changed', handler);
  }, [refreshPending]);

  const syncNow = useCallback(async () => {
    if (!user?.id) return;
    const n = await countQueued();
    if (n === 0) return;
    setSyncing(true);
    try {
      await syncOfflineQueue(user.id);
      refreshPending();
      window.dispatchEvent(new CustomEvent('zifek-synced'));
    } finally {
      setSyncing(false);
    }
  }, [user, refreshPending]);

  // ── Détection réseau ──
  useEffect(() => {
    const goOnline = () => {
      setOnline(true);
      syncNow();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [syncNow]);

  // ── Notifications de commande (sondage léger tant que l'app tourne) ──
  useEffect(() => {
    if (!user?.id || !notificationsSupported()) return;
    let active = true;

    const tick = async () => {
      if (!active || document.visibilityState === 'visible') {
        return; // pas de notification système quand l'utilisateur est déjà dessus
      }
      try {
        let query = supabase
          .from('notifications')
          .select('id, type, message, created_at')
          .eq('user_id', user.id)
          .eq('is_read', 0)
          .order('id', { ascending: false })
          .limit(5);
        if (lastNotifIdRef.current != null) query = query.gt('id', lastNotifIdRef.current);
        const { data } = await query;
        const rows = data || [];
        if (rows.length > 0) {
          const newestId = Math.max(...rows.map((r: { id: number }) => r.id));
          if (lastNotifIdRef.current != null) {
            const fresh = rows
              .filter((r: { id: number }) => r.id > (lastNotifIdRef.current as number))
              .filter((r: { type: string }) => ['order', 'payment'].includes(r.type));
            for (const n of fresh) {
              const isOrder = (n as { type: string }).type === 'order';
              await showLocalNotification(
                isOrder ? 'Nouvelle commande' : 'Paiement reçu',
                appendCurrencyEquivalence((n as { message: string }).message || '', user?.monaie || 'MAD', getDisplayCurrency()) || 'Vous avez une nouvelle mise à jour.',
                { tag: `zifek-${(n as { id: number }).id}`, url: `${import.meta.env.BASE_URL || '/'}dashboard/orders` },
              );
            }
          }
          lastNotifIdRef.current = newestId;
        }
      } catch { /* ignore */ }
    };

    tick();
    const interval = setInterval(tick, 45000);
    return () => { active = false; clearInterval(interval); };
  }, [user]);

  // ── Déclencheur d'installation depuis n'importe où dans l'app ──
  const install = useCallback(async () => {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
      await installEvent.userChoice;
    } finally {
      setInstallEvent(null);
    }
  }, [installEvent]);

  useEffect(() => {
    const handler = () => { install(); };
    window.addEventListener('zifek-install-prompt', handler);
    return () => window.removeEventListener('zifek-install-prompt', handler);
  }, [install]);

  const enableNotifications = useCallback(async () => {
    const result = await requestNotificationPermission();
    setNotifPerm(result);
  }, []);

  const dismissInstall = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* */ }
  };

  const value = useMemo<PwaContextValue>(() => ({
    online,
    pending,
    syncing,
    canInstall: !!installEvent,
    installed,
    notifications: notifPerm,
    updateReady,
    install,
    enableNotifications,
    syncNow,
    applyUpdate,
    forceUpdate,
  }), [online, pending, syncing, installEvent, installed, notifPerm, updateReady, install, enableNotifications, syncNow, applyUpdate, forceUpdate]);

  const showInstallBanner = !installed && !dismissed && (installEvent != null || isIosSafari());

  return (
    <PwaContext.Provider value={value}>
      {children}

      {/* Bannière de mise à jour de l'application (nouvelles pages / version) */}
      {updateReady && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[95] w-[360px] max-w-[calc(100vw-2rem)] bg-background-50 border border-primary-200/70 rounded-xl p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary-500 text-background-50 flex items-center justify-center flex-shrink-0">
              <i className="ri-download-cloud-2-line text-lg"></i>
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-foreground-950">Mise à jour disponible</h4>
              <p className="text-xs text-foreground-500 mt-0.5 leading-snug">
                Une nouvelle version de l&apos;application est prête, avec les dernières pages et améliorations.
                Mettez à jour pour en profiter.
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <button onClick={applyUpdate} className="h-9 px-4 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer">
                  Mettre à jour
                </button>
                <button onClick={forceUpdate} className="h-9 px-4 rounded-full border border-primary-300 text-primary-700 text-xs font-semibold whitespace-nowrap hover:bg-primary-50 transition-colors cursor-pointer flex items-center gap-1.5">
                  <i className="ri-refresh-line"></i>
                  Forcer la mise à jour
                </button>
                <button onClick={() => setUpdateReady(false)} className="h-9 px-3 rounded-full text-xs font-medium text-foreground-500 hover:text-foreground-800 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap">
                  Plus tard
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bandeau hors-ligne */}
      {!online && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[90] px-4 py-2.5 rounded-full bg-foreground-950 text-background-50 text-xs font-medium flex items-center gap-2 shadow-lg">
          <i className="ri-wifi-off-line"></i>
          Hors ligne — vos modifications sont enregistrées et seront synchronisées.
        </div>
      )}

      {/* Indicateur de synchronisation */}
      {online && (pending > 0 || syncing) && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[90] px-4 py-2.5 rounded-full bg-accent-500 text-background-50 text-xs font-medium flex items-center gap-2 shadow-lg">
          <i className={syncing ? 'ri-loader-4-line animate-spin' : 'ri-cloud-line'}></i>
          {syncing ? 'Synchronisation en cours…' : `${pending} opération(s) à synchroniser`}
        </div>
      )}

      {/* Bandeau d'installation */}
      {showInstallBanner && (
        <div className="fixed bottom-4 right-4 z-[90] w-[300px] max-w-[calc(100vw-2rem)] bg-background-50 border border-background-200/70 rounded-xl p-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-lg bg-primary-500 text-background-50 flex items-center justify-center flex-shrink-0">
              <i className="ri-smartphone-line text-lg"></i>
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-foreground-950">Installer l&apos;application</h4>
              <p className="text-xs text-foreground-500 mt-0.5 leading-snug">
                Utilisez caisse, produits et carnet de crédit même sans internet. Recevez les notifications de commande.
              </p>
              <div className="flex items-center gap-2 mt-3">
                {installEvent ? (
                  <button onClick={install} className="h-9 px-4 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer">
                    Installer
                  </button>
                ) : (
                  <span className="text-[11px] text-foreground-500">
                    Sur iPhone : <strong>Partager</strong> → <strong>Sur l&apos;écran d&apos;accueil</strong>.
                  </span>
                )}
                <button onClick={dismissInstall} className="h-9 px-3 rounded-full text-xs font-medium text-foreground-500 hover:text-foreground-800 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap">
                  Plus tard
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Invitation à activer les notifications */}
      {installed && notificationsSupported() && notifPerm === 'default' && (
        <div className="fixed bottom-4 left-4 z-[90] w-[280px] max-w-[calc(100vw-2rem)] bg-background-50 border border-background-200/70 rounded-xl p-4">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-full bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
              <i className="ri-notification-3-line"></i>
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-foreground-950">Activer les notifications</h4>
              <p className="text-xs text-foreground-500 mt-0.5">Soyez alerté à chaque nouvelle commande.</p>
              <button onClick={enableNotifications} className="mt-2.5 h-9 px-4 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-accent-600 transition-colors cursor-pointer">
                Activer
              </button>
            </div>
          </div>
        </div>
      )}
    </PwaContext.Provider>
  );
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
  const isSafari = /Safari/.test(ua) && !/Chrome|CriOS|FxiOS/.test(ua);
  return isIos && isSafari;
}

export function usePwa(): PwaContextValue {
  const ctx = useContext(PwaContext);
  if (!ctx) throw new Error('usePwa must be used within a PwaProvider');
  return ctx;
}