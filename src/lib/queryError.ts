import { isNetworkError } from '@/lib/supabase';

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