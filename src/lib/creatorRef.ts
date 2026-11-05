import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Liens & codes promo des créateurs de contenu
//
// Un créateur partage un lien du type https://zifek.fr/produits?ref=CODE
// (ou un code promo saisi au panier). Chaque visite portant ce paramètre
// est réellement enregistrée : le compteur de clics du créateur se met à
// jour et l'événement est journalisé (date, page d'arrivée, code).
//
// Le comptage est fait côté serveur (fonction dédiée) car un visiteur non
// connecté ne peut pas écrire dans les tables du créateur.
// ─────────────────────────────────────────────────────────────

export const CREATOR_REF_PARAM = 'ref';
const STORAGE_KEY = 'zifek:creator-ref';
const SESSION_PREFIX = 'zifek:creator-ref-sent:';

/** Code promo actif pour cette visite (session en cours). */
export function getActiveCreatorRef(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = (params.get(CREATOR_REF_PARAM) || '').trim();
    if (fromUrl) return fromUrl.toLowerCase();
  } catch {
    /* environnement sans URL */
  }
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Mémorise le code pour les pages suivantes de la même visite. */
export function rememberCreatorRef(code: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, code);
  } catch {
    /* stockage indisponible */
  }
}

/**
 * Enregistre un clic sur un lien créateur, une seule fois par code et par
 * session (recharger la page ne gonfle pas artificiellement le compteur).
 */
export async function trackCreatorRefClick(code: string, page?: string): Promise<void> {
  const clean = (code || '').trim().toLowerCase();
  if (!clean) return;
  let alreadySent = false;
  try {
    alreadySent = sessionStorage.getItem(`${SESSION_PREFIX}${clean}`) === '1';
  } catch {
    alreadySent = false;
  }
  if (alreadySent) return;
  try {
    sessionStorage.setItem(`${SESSION_PREFIX}${clean}`, '1');
  } catch {
    /* on continue : au pire un clic sera compté deux fois */
  }
  try {
    await supabase.functions.invoke('creator-ref-track', {
      body: {
        code: clean,
        page: page || (typeof window !== 'undefined' ? window.location.pathname : '/'),
        referrer: typeof document !== 'undefined' ? document.referrer : '',
      },
    });
  } catch {
    /* le suivi ne doit jamais casser la navigation du visiteur */
  }
}

/**
 * Lit le code depuis l'URL puis le mémorise. Retourne le code actif.
 * Utilisé par le composant <CreatorRefTracker/> présent sur toutes les
 * pages publiques (site Zifek, marketplaces, boutiques, services…).
 */
export function captureCreatorRef(): string | null {
  let fromUrl: string | null = null;
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = (params.get(CREATOR_REF_PARAM) || '').trim();
    if (raw) fromUrl = raw.toLowerCase();
  } catch {
    fromUrl = null;
  }
  if (fromUrl) {
    rememberCreatorRef(fromUrl);
    return fromUrl;
  }
  return getActiveCreatorRef();
}