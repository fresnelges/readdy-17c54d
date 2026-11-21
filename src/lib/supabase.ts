import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_PUBLIC_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY as string;

// ─────────────────────────────────────────────────────────────
// Client Backend (singleton).
//
// ⚠️ Historique d'incident : ce client rejouait chaque requête jusqu'à
// 3 fois avec un délai d'attente de 10 minutes. Comme plusieurs écrans
// interrogent le back-office en boucle (notifications, messages, alertes),
// une simple coupure réseau se transformait en rafale de requêtes dont les
// minuteurs restaient actifs. Le navigateur finissait par épuiser ses
// connexions HTTP/2 : TOUTES les requêtes échouaient (« Failed to fetch »),
// d'où les pages vides et « Failed to send a request to the Edge Function ».
//
// Règle désormais appliquée :
//   • une seule tentative (pas de rejeu),
//   • délai d'attente court (45 s) pour libérer vite la connexion,
//   • minuteur toujours nettoyé,
//   • déduplication des lectures simultanées identiques (GET/HEAD).
// ─────────────────────────────────────────────────────────────

const REQUEST_TIMEOUT_MS = 45 * 1000;

/** Durée pendant laquelle deux lectures identiques partagent la même requête. */
const DEDUPE_WINDOW_MS = 1500;

interface InFlightEntry {
  promise: Promise<Response>;
  startedAt: number;
}

const inFlight = new Map<string, InFlightEntry>();

function requestKey(
  input: Parameters<typeof fetch>[0],
  init?: Parameters<typeof fetch>[1],
): string | null {
  const method = (init?.method || 'GET').toUpperCase();
  // On ne déduplique que les lectures : jamais les écritures.
  if (method !== 'GET' && method !== 'HEAD') return null;
  const url = typeof input === 'string'
    ? input
    : String((input as { url?: string }).url || input);
  return `${method} ${url}`;
}

const fetchWithTimeout: typeof fetch = async (input, init) => {
  const key = requestKey(input, init);

  if (key) {
    const existing = inFlight.get(key);
    if (existing && Date.now() - existing.startedAt < DEDUPE_WINDOW_MS) {
      return existing.promise;
    }
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  const promise = (async () => {
    try {
      return await fetch(input, { ...init, signal: controller.signal });
    } finally {
      clearTimeout(timeoutId);
    }
  })();

  if (key) {
    inFlight.set(key, { promise, startedAt: Date.now() });
    // Nettoyage systématique : aucune entrée ne doit rester en mémoire.
    void promise
      .catch(() => undefined)
      .finally(() => {
        const current = inFlight.get(key);
        if (current && current.promise === promise) inFlight.delete(key);
      });
  }

  return promise;
};

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
  global: {
    headers: {
      'X-Client-Info': 'zifek-platform',
    },
    fetch: fetchWithTimeout,
  },
});