import { createClient } from '@supabase/supabase-js';

// ─────────────────────────────────────────────────────────────
// Client Backend (singleton) — client STANDARD.
//
// Règles issues de l'audit du 22/11 :
//   • aucune surcouche réseau « maison » (délai, limiteur, déduplication,
//     nouvelles tentatives annulées…) : ces couches successives ont cassé
//     la connexion au Backend à plusieurs reprises ;
//   • AUCUNE session Backend n'est stockée. La connexion des utilisateurs
//     passe par la table `users` applicative. Des jetons périmés restaient
//     auparavant dans le navigateur et provoquaient des refus « 401 » en
//     cascade sur des tables pourtant lisibles.
//
// Seule adaptation conservée, minimale et ciblée : le mode HEAD est refusé
// par la passerelle du Backend (503 constatés). On le transforme en lecture
// normale au moment de l'envoi ; le total renvoyé par le serveur est
// identique (en-tête `Content-Range`).
// ─────────────────────────────────────────────────────────────

const rawUrl = (import.meta.env.VITE_PUBLIC_SUPABASE_URL as string) || '';
const supabaseUrl = rawUrl.replace(/\/+$/, '');
const supabaseAnonKey = (import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY as string) || '';

/** Vrai si l'erreur traduit une coupure réseau (et non un refus du serveur). */
export function isNetworkError(error: unknown): boolean {
  if (!error) return false;
  const err = error as { name?: string; message?: string };
  const text = `${err.name || ''} ${err.message || String(error)}`.toLowerCase();
  return (
    text.includes('failed to fetch') ||
    text.includes('networkerror') ||
    text.includes('network request failed') ||
    text.includes('load failed') ||
    text.includes('fetch failed') ||
    text.includes('insufficient_resources') ||
    (err.name === 'TypeError' && text.includes('fetch'))
  );
}

/**
 * Nettoyage unique : supprime les jetons de session Backend laissés par
 * d'anciennes versions (source des « 401 » en cascade).
 */
function purgeStaleBackendSession(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('sb-') && key.includes('auth-token')) keys.push(key);
    }
    keys.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    /* stockage indisponible : sans conséquence */
  }
}

purgeStaleBackendSession();

function isHeadRequest(input: unknown, init?: { method?: unknown }): boolean {
  if (init && typeof init.method === 'string') {
    return init.method.toUpperCase() === 'HEAD';
  }
  if (input && typeof input === 'object' && 'method' in (input as Record<string, unknown>)) {
    const value = (input as Record<string, unknown>).method;
    if (typeof value === 'string') return value.toUpperCase() === 'HEAD';
  }
  return false;
}

/**
 * Réseau du client Backend : seule adaptation, HEAD → GET.
 * Toute autre requête passe telle quelle, sans aucune modification.
 */
const clientFetch = ((input: unknown, init?: Record<string, unknown>): Promise<unknown> => {
  // On lit `fetch` au moment de l'appel : si l'environnement le remplace,
  // on utilise toujours la version courante (jamais une référence figée).
  const nativeFetch = globalThis.fetch as unknown as (
    a: unknown,
    b?: unknown,
  ) => Promise<unknown>;

  try {
    if (isHeadRequest(input, init)) {
      const RequestCtor = (globalThis as unknown as {
        Request?: new (i: unknown, o: unknown) => unknown;
      }).Request;
      if (RequestCtor && input instanceof RequestCtor) {
        return nativeFetch(new RequestCtor(input, { ...(init || {}), method: 'GET' }));
      }
      return nativeFetch(input, { ...(init || {}), method: 'GET' });
    }
  } catch {
    /* si la conversion échoue, on laisse la requête d'origine partir */
  }
  return nativeFetch(input, init);
}) as unknown as typeof globalThis.fetch;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    // Connexion gérée par l'application (table `users`).
    // Aucune session Backend n'est stockée ni transmise.
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
  db: {
    schema: 'public',
  },
  global: {
    fetch: clientFetch,
  },
  realtime: {
    // Pas de reconnexion agressive : les abonnements de fond passent par
    // src/lib/realtime.ts, qui ferme le canal s'il ne répond pas.
    params: { eventsPerSecond: 5 },
  },
});

/**
 * Conservé pour compatibilité : ces horodatages ne servaient qu'au diagnostic
 * d'une ancienne surcouche réseau. Ils ne sont plus mesurés.
 */
export function backendNetworkTimestamps(): { lastFailureAt: number; lastSuccessAt: number } {
  return { lastFailureAt: 0, lastSuccessAt: 0 };
}

export default supabase;