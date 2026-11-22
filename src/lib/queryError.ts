import { isNetworkError } from '@/lib/supabase';

/**
 * États possibles d'un écran qui lit des données.
 * Objectif : ne JAMAIS afficher « aucune donnée » quand la requête a échoué.
 */
export type QueryState =
  | 'loading'   // 1 — récupération en cours
  | 'success'   // 2 — données réelles affichées
  | 'empty'     // 3 — réussite, aucune ligne ne correspond
  | 'offline'   // 4 — serveur injoignable / CORS
  | 'throttled' // 5 — limitation de débit (HTTP 429)
  | 'forbidden' // 6 — autorisation refusée
  | 'error';    // autre erreur serveur

/** Classe une erreur de requête dans l'un des états d'échec. */
export function classifyQueryError(error: unknown): QueryState {
  if (!error) return 'success';
  if (isNetworkError(error)) return 'offline';

  const row = (typeof error === 'object' ? error : {}) as {
    status?: number;
    code?: string;
    message?: string;
    details?: string;
    hint?: string;
  };
  const text = `${row.message || ''} ${row.details || ''} ${row.hint || ''}`.toLowerCase();

  if (row.status === 429 || /429|too many requests|rate limit/.test(text)) return 'throttled';
  if (row.status === 401 || row.status === 403 || /401|403|jwt|unauthorized|permission denied|row-level security/.test(text)) {
    return 'forbidden';
  }
  if (row.status === 0 && /cors|failed to fetch/.test(text)) return 'offline';
  return 'error';
}

/** Message court expliquant l'état d'échec (jamais « aucun résultat »). */
export function queryStateLabel(state: QueryState): string {
  switch (state) {
    case 'loading':
      return 'Chargement en cours…';
    case 'empty':
      return 'Aucun résultat';
    case 'offline':
      return 'Serveur injoignable pour le moment';
    case 'throttled':
      return 'Serveur momentanément limité';
    case 'forbidden':
      return 'Accès non autorisé';
    case 'error':
      return 'Erreur du serveur';
    default:
      return '';
  }
}

/**
 * L'erreur justifie-t-elle une nouvelle tentative automatique ?
 * Un refus d'autorisation ou une limitation de débit ne se règle pas en
 * réessayant immédiatement.
 */
export function isRetryableError(error: unknown): boolean {
  const state = classifyQueryError(error);
  return state === 'offline' || state === 'error';
}

/**
 * Traduit une erreur renvoyée par le Backend en message lisible.
 *
 * ⚠️ Les erreurs du Backend (PostgREST) ne sont PAS des instances d'Error :
 * ce sont des objets `{ message, details, hint, code }`. Comparer seulement
 * avec `instanceof Error` affichait donc toujours le message générique
 * (« Impossible de charger les utilisateurs ») et masquait la vraie cause.
 */
export function describeQueryError(error: unknown, fallback: string): string {
  if (!error) return fallback;

  if (isNetworkError(error)) {
    // Formulation volontairement neutre : on décrit ce qui se passe sans
    // alarmer l'utilisateur, et l'interface retente d'elle-même.
    return 'Connexion momentanément interrompue. Nouvelle tentative en cours…';
  }

  if (error instanceof Error && error.message) return error.message;

  if (typeof error === 'object') {
    const row = error as {
      message?: string;
      details?: string;
      hint?: string;
      code?: string;
      status?: number;
      error_description?: string;
    };
    const parts = [row.message, row.details, row.hint, row.error_description].filter(
      (value): value is string => typeof value === 'string' && value.trim().length > 0,
    );
    if (parts.length > 0) {
      const code = row.code ? ` (${row.code})` : row.status ? ` (HTTP ${row.status})` : '';
      const text = `${parts.join(' — ')}${code}`;
      // Refus d'authentification de la passerelle : parlant pour l'utilisateur.
      if (/401|jwt|api key|unauthorized|invalid claim/i.test(text)) {
        return 'Accès refusé par le serveur. Rechargez la page ou reconnectez-vous.';
      }
      return text;
    }
  }

  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}