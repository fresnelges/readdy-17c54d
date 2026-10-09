import { useState } from 'react';
import { usePwa } from '@/components/feature/PwaProvider';

interface Props {
  /** Contexte d'affichage (adapte le texte). */
  variant?: 'client' | 'merchant';
  className?: string;
}

function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Mac') && 'ontouchend' in document);
  const isSafari = /Safari/.test(ua) && !/Chrome|CriOS|FxiOS/.test(ua);
  return isIos && isSafari;
}

/**
 * Carte « Installer l'application » affichée dans les espaces (compte client
 * et dashboard commerçant). Elle installe le PWA, enregistre l'appareil
 * (code unique) et permet d'activer les notifications, avec les instructions
 * iPhone quand le prompt natif n'est pas disponible.
 */
export default function InstallAppCard({ variant = 'merchant', className = '' }: Props) {
  const { installed, canInstall, install, notifications, enableNotifications, testNotification, badgeCount, deviceRegistered } = usePwa();
  const [showIos, setShowIos] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState<string | null>(null);

  const iosMode = isIosSafari();
  const notifGranted = notifications === 'granted';

  const handleTest = async () => {
    setTesting(true);
    setTestMsg(null);
    try {
      await testNotification();
      setTestMsg('Notification de test envoyée — regardez votre écran.');
    } catch {
      setTestMsg('Impossible d\u2019envoyer la notification pour le moment.');
    } finally {
      setTesting(false);
      setTimeout(() => setTestMsg(null), 5000);
    }
  };

  const handleInstall = async () => {
    if (canInstall) {
      await install();
    } else {
      setShowIos(true);
    }
  };

  const subtitle = variant === 'client'
    ? 'Retrouvez votre compte comme une vraie application et recevez vos alertes.'
    : 'Gérez votre commerce comme une vraie application, même hors connexion.';

  return (
    <div className={`bg-background-50 border border-background-200/50 rounded-xl p-5 ${className}`}>
      <div className="flex items-start gap-4">
        <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${installed ? 'bg-secondary-100 text-secondary-700' : 'bg-primary-100 text-primary-700'}`}>
          <i className={`text-xl ${installed ? 'ri-checkbox-circle-line' : 'ri-smartphone-line'}`}></i>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className="text-sm font-bold font-heading text-foreground-950">
              {installed ? 'Application installée' : 'Installer l\u2019application'}
            </h3>
            {installed && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-secondary-100 text-secondary-700">
                <i className="ri-check-line"></i>Active
              </span>
            )}
            {badgeCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary-500 text-background-50">
                <i className="ri-notification-3-line"></i>{badgeCount} non lue{badgeCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
          <p className="text-xs text-foreground-500 mt-1 leading-snug">{subtitle}</p>

          <div className="flex flex-wrap items-center gap-2 mt-3">
            {!installed && (
              <button
                onClick={handleInstall}
                className="h-9 px-4 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <i className={iosMode ? 'ri-apple-line' : 'ri-download-2-line'}></i>
                {iosMode ? 'Installer sur iPhone' : 'Installer maintenant'}
              </button>
            )}

            {!notifGranted && notifications !== 'unsupported' && (
              <button
                onClick={enableNotifications}
                className="h-9 px-4 rounded-full border border-accent-300 text-accent-700 text-xs font-semibold whitespace-nowrap hover:bg-accent-50 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <i className="ri-notification-3-line"></i>
                Activer les notifications
              </button>
            )}

            {notifGranted && (
              <button
                onClick={handleTest}
                disabled={testing}
                className="h-9 px-4 rounded-full border border-secondary-300 text-secondary-700 text-xs font-semibold whitespace-nowrap hover:bg-secondary-50 disabled:opacity-50 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <i className={testing ? 'ri-loader-4-line animate-spin' : 'ri-notification-badge-line'}></i>
                Tester la notification
              </button>
            )}

            {deviceRegistered && (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-foreground-400">
                <i className="ri-device-line"></i>
                Appareil enregistré
              </span>
            )}
          </div>

          {testMsg && (
            <p className="mt-2.5 text-[11px] text-secondary-700 flex items-center gap-1.5">
              <i className="ri-checkbox-circle-line"></i>
              {testMsg}
            </p>
          )}

          {!installed && !iosMode && (
            <button
              onClick={() => setShowIos(true)}
              className="mt-2.5 text-[11px] text-foreground-400 hover:text-primary-600 transition-colors cursor-pointer underline underline-offset-2"
            >
              Vous êtes sur iPhone ? Voir la procédure
            </button>
          )}
        </div>
      </div>

      {showIos && (
        <>
          <div className="fixed inset-0 bg-black/40 z-[70]" onClick={() => setShowIos(false)} />
          <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[70] w-[calc(100vw-2rem)] max-w-sm bg-background-50 rounded-2xl border border-background-200/70 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-11 h-11 rounded-xl bg-primary-100 text-primary-600 flex items-center justify-center flex-shrink-0">
                <i className="ri-smartphone-line text-xl"></i>
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground-950">Installer l&apos;application</h3>
                <p className="text-xs text-foreground-500 mt-0.5">Ajoutez-la à votre écran d&apos;accueil.</p>
              </div>
            </div>
            <div className="space-y-3 text-sm text-foreground-700">
              <div className="flex items-start gap-2.5">
                <i className="ri-apple-line text-lg text-accent-600 mt-0.5"></i>
                <p><strong>iPhone (Safari) :</strong> appuyez sur <strong>Partager</strong> <i className="ri-share-forward-line"></i> puis <strong>« Sur l&apos;écran d&apos;accueil »</strong>.</p>
              </div>
              <div className="flex items-start gap-2.5">
                <i className="ri-android-line text-lg text-accent-600 mt-0.5"></i>
                <p><strong>Android :</strong> ouvrez le menu du navigateur (⋮) puis <strong>« Installer l&apos;application »</strong>.</p>
              </div>
            </div>
            <button
              onClick={() => setShowIos(false)}
              className="mt-5 w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
            >
              Compris
            </button>
          </div>
        </>
      )}
    </div>
  );
}