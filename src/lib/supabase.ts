import { createClient } from '@supabase/supabase-js';
import { scheduledFetch, isNetworkError, backendQueueStats } from '@/lib/backendFetch';

// ─────────────────────────────────────────────────────────────
// Client Backend (singleton) — client STANDARD + régulation réseau.
//
// Règles issues de l'audit :
//   • aucune surcouche « maison » de délai, de déduplication ou de
//     réécriture des réponses : ces couches ont cassé la connexion ;
//   • AUCUNE session Backend n'est stockée. La connexion des utilisateurs
//     passe par la table `users` applicative. Des jetons périmés restaient
//     auparavant dans le navigateur et provoquaient des refus « 401 » en
//     cascade sur des tables pourtant lisibles.
//
// Deux adaptations minimales et ciblées subsistent :
//   1. le mode HEAD (refusé par la passerelle) devient une lecture normale ;
//   2. les requêtes passent par une file d'attente qui limite le nombre
//      d'appels simultanés et retente les LECTURES. C'est ce qui empêche
//      la rafale de requêtes d'épuiser les connexions du navigateur — la
//      cause réelle des écrans vides et des « Edge Function injoignable ».
// ─────────────────────────────────────────────────────────────

const rawUrl = (import.meta.env.VITE_PUBLIC_SUPABASE_URL as string) || '';
const supabaseUrl = rawUrl.replace(/\/+$/, '');
const supabaseAnonKey = (import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY as string) || '';

export { isNetworkError, backendQueueStats };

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
    fetch: scheduledFetch as unknown as typeof globalThis.fetch,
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