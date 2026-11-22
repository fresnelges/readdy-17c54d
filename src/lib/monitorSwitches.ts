import { useCallback, useEffect, useState } from 'react';

// ─────────────────────────────────────────────────────────────
// Interrupteurs de surveillance (back-office)
//
// Chaque source automatique du back-office possède un interrupteur
// persistant, stocké dans le navigateur. Il permet de suspendre une
// source aujourd'hui et de la rallumer plus tard SANS toucher au code.
//
//   • platform_error_logs  → écriture du journal d'erreurs + écran
//                            « Erreurs plateforme » + lecture dans
//                            « Santé de la plateforme »
//   • payment_attempt_logs → écran « Paiements échoués » (surveillance)
//   • domain_monitor       → vérification périodique des domaines
//
// Les valeurs par défaut sont « suspendu » : au premier chargement, aucune
// de ces sources n'émet de requête. Les écritures de paiement réelles
// (comptabilité d'une transaction) ne sont pas concernées.
// ─────────────────────────────────────────────────────────────

export type MonitorKey = 'platform_error_logs' | 'payment_attempt_logs' | 'domain_monitor';

export interface MonitorMeta {
  key: MonitorKey;
  label: string;
  table: string;
  description: string;
}

export const MONITOR_META: MonitorMeta[] = [
  {
    key: 'platform_error_logs',
    label: 'Journal des erreurs',
    table: 'platform_error_logs',
    description:
      'Écriture des erreurs JavaScript, lecture de l’onglet « Erreurs plateforme » et indicateur de « Santé de la plateforme ».',
  },
  {
    key: 'payment_attempt_logs',
    label: 'Paiements échoués',
    table: 'payment_attempt_logs',
    description:
      'Écran de diagnostic des tentatives refusées. Les écritures d’un vrai paiement restent actives même quand la surveillance est suspendue.',
  },
  {
    key: 'domain_monitor',
    label: 'Surveillance des domaines',
    table: 'cloudflare-domain',
    description:
      'Vérification automatique et périodique des certificats SSL et des domaines personnalisés depuis le back-office.',
  },
];

type Switches = Record<MonitorKey, boolean>;

const STORAGE_KEY = 'zifek:monitor-switches';
const EVENT = 'zifek:monitor-switches-changed';

const DEFAULTS: Switches = {
  platform_error_logs: false,
  payment_attempt_logs: false,
  domain_monitor: false,
};

let cache: Switches | null = null;

function readAll(): Switches {
  if (cache) return cache;
  if (typeof window === 'undefined') {
    cache = { ...DEFAULTS };
    return cache;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Switches>) : null;
    cache = { ...DEFAULTS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    cache = { ...DEFAULTS };
  }
  return cache;
}

/** La source est-elle active ? Lecture synchrone (utilisable hors React). */
export function isMonitorEnabled(key: MonitorKey): boolean {
  return readAll()[key] === true;
}

/** Active ou suspend une source et prévient les écrans ouverts. */
export function setMonitorEnabled(key: MonitorKey, enabled: boolean): void {
  const next: Switches = { ...readAll(), [key]: enabled };
  cache = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* stockage indisponible : l'état reste en mémoire */
  }
  try {
    window.dispatchEvent(new CustomEvent(EVENT, { detail: { key, enabled } }));
  } catch {
    /* ignore */
  }
}

/** Hook React : état de l'interrupteur + fonction de bascule. */
export function useMonitorSwitch(key: MonitorKey) {
  const [enabled, setEnabled] = useState<boolean>(() => isMonitorEnabled(key));

  useEffect(() => {
    const sync = () => setEnabled(isMonitorEnabled(key));
    sync();
    window.addEventListener(EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, [key]);

  const toggle = useCallback(
    (value?: boolean) => {
      setMonitorEnabled(key, typeof value === 'boolean' ? value : !isMonitorEnabled(key));
    },
    [key],
  );

  return { enabled, toggle };
}

export default useMonitorSwitch;