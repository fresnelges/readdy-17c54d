import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// realtime — abonnements temps réel SOUS GARDE-FOU.
//
// AUDIT DU 22/11 — CAUSE PROFONDE DES PAGES VIDES :
//
// Chaque écran du tableau de bord ouvrait plusieurs connexions temps réel
// (`supabase.channel(...)`) : cloche de notifications, badge commandes, badge
// stock, notifications PWA, badge PWA… Soit 4 à 6 canaux par page. Quand le
// service temps réel du Backend n'est pas disponible (ou redémarre), chaque
// canal tente de se reconnecter indéfiniment. Ces tentatives occupent les
// connexions du navigateur (limitées par origine) et les épuisent : à partir
// de là, TOUTE requête ordinaire vers le Backend échoue instantanément avec
// `Failed to fetch` / statut 0 — donc toutes les pages restent vides.
//
// LE CORRECTIF :
//   • un seul point d'entrée pour les canaux de fond ;
//   • si un canal n'atteint pas l'état « SUBSCRIBED » en 8 s, ou s'il tombe
//     en erreur, on le ferme (plus de reconnexion folle) ;
//   • après 2 échecs, le temps réel est désactivé pour la session : plus
//     aucune connexion n'est ouverte, les écrans utilisent leur
//     rafraîchissement périodique (déjà en place) ;
//   • le drapeau est mémorisé pour la session, donc les pages suivantes
//     n'ouvrent plus de connexion inutile.
// ─────────────────────────────────────────────────────────────

export interface RealtimeChange {
  eventType: string;
  new: Record<string, unknown>;
  old: Record<string, unknown>;
}

export interface RealtimeWatch {
  table: string;
  event?: 'INSERT' | 'UPDATE' | 'DELETE' | '*';
  schema?: string;
  filter?: string;
  onChange: (change: RealtimeChange) => void;
}

const OFF_KEY = 'zifek-realtime-off';
const MAX_FAILURES = 2;
const SUBSCRIBE_TIMEOUT_MS = 8000;

function readOffFlag(): boolean {
  try {
    return sessionStorage.getItem(OFF_KEY) === '1';
  } catch {
    return false;
  }
}

let failures = 0;
let unavailable = readOffFlag();

/** Le temps réel est-il utilisable sur cette session ? */
export function isRealtimeAvailable(): boolean {
  return !unavailable;
}

/** Désactive le temps réel pour toute la session (après échecs répétés). */
export function disableRealtime(): void {
  unavailable = true;
  try {
    sessionStorage.setItem(OFF_KEY, '1');
  } catch {
    /* stockage indisponible */
  }
}

function noteFailure(): void {
  failures += 1;
  if (failures >= MAX_FAILURES) disableRealtime();
}

/**
 * S'abonne à des changements de table(s) via UN SEUL canal surveillé.
 * Renvoie une fonction de désabonnement (toujours sûre à appeler).
 */
export function subscribeTables(name: string, watches: RealtimeWatch[]): () => void {
  if (watches.length === 0 || unavailable) return () => {};
  if (typeof window === 'undefined') return () => {};

  let channel: ReturnType<typeof supabase.channel> | null = null;
  let disposed = false;
  let timer: number | null = null;

  const cleanup = () => {
    if (timer != null) {
      window.clearTimeout(timer);
      timer = null;
    }
    if (!channel) return;
    const current = channel;
    channel = null;
    try {
      void supabase.removeChannel(current);
    } catch {
      /* canal déjà fermé */
    }
  };

  try {
    channel = supabase.channel(name);
    // Cast local : les signatures génériques de `on` sont très strictes et
    // varient selon les versions du client. On ne passe que des filtres
    // standards Postgres Changes.
    const on = channel.on as unknown as (
      type: 'postgres_changes',
      filter: Record<string, unknown>,
      callback: (payload: unknown) => void,
    ) => ReturnType<typeof supabase.channel>;

    watches.forEach((watch) => {
      const filter: Record<string, unknown> = {
        event: watch.event || '*',
        schema: watch.schema || 'public',
        table: watch.table,
      };
      if (watch.filter) filter.filter = watch.filter;

      on('postgres_changes', filter, (payload: unknown) => {
        const raw = (payload || {}) as {
          eventType?: string;
          new?: Record<string, unknown> | null;
          old?: Record<string, unknown> | null;
        };
        try {
          watch.onChange({
            eventType: raw.eventType || '',
            new: raw.new || {},
            old: raw.old || {},
          });
        } catch {
          /* un abonné défaillant ne doit pas casser les autres */
        }
      });
    });

    channel.subscribe((status) => {
      if (disposed) return;
      if (status === 'SUBSCRIBED') {
        failures = 0;
        if (timer != null) {
          window.clearTimeout(timer);
          timer = null;
        }
        return;
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        noteFailure();
        cleanup();
      }
    });
  } catch {
    noteFailure();
    cleanup();
    return () => {};
  }

  // Garde-fou : si l'abonnement n'aboutit pas (serveur temps réel absent), on
  // ferme le canal au lieu de laisser une connexion pendante.
  timer = window.setTimeout(() => {
    if (disposed) return;
    noteFailure();
    cleanup();
  }, SUBSCRIBE_TIMEOUT_MS);

  return () => {
    disposed = true;
    cleanup();
  };
}