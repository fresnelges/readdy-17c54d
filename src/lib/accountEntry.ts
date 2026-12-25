import {
  TYPE_COMPTE_CLIENT,
  TYPE_COMPTE_CREATEUR,
  TYPE_COMPTE_ASSOCIATION,
  TYPE_COMPTE_DEVELOPPEUR,
  TYPE_COMPTE_REFERENCEUR,
} from '@/lib/accountType';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Entrée du compte après connexion
//
// Une seule règle, partagée par les deux pages de connexion (/login et
// /login-client). Le type de compte est toujours lu par son ID (table
// `typecompte`), jamais par son libellé qui peut être renommé.
//
// Le cas du compte VENDEUR (marketplace) est traité à part par l'appelant :
// il faut vérifier que le vendeur est bien rattaché au site courant
// (table userwebsite) avant de l'envoyer vers son espace vendeur.
// ─────────────────────────────────────────────────────────────

export const TYPE_COMPTE_VENDEUR_ID = 9;

/** Chemin d'accueil d'un compte, selon son type. */
export function accountEntryPath(typecompte: number | null | undefined): string {
  const id = Number(typecompte);

  // Super administrateur (0 / 1)
  if (id === 0 || id === 1) return '/superadmin';

  switch (id) {
    case TYPE_COMPTE_CLIENT:
      return '/mon-compte';
    case TYPE_COMPTE_DEVELOPPEUR:
      return '/developpeur';
    case TYPE_COMPTE_CREATEUR:
      return '/createur';
    case TYPE_COMPTE_ASSOCIATION:
      return '/association';
    case TYPE_COMPTE_REFERENCEUR:
      // Compte référenceur : son espace est dédié, jamais le tableau de bord marchand.
      return '/referencement/tableau-de-bord';
    default:
      // Revendeur, marchand, mixte, marketplace… : /dashboard choisit lui-même
      // l'accueil adapté (DashboardHome).
      return '/dashboard';
  }
}

/** Vrai si le compte est un vendeur de marketplace (typecompte 9). */
export function isVendorAccount(typecompte: number | null | undefined): boolean {
  return Number(typecompte) === TYPE_COMPTE_VENDEUR_ID;
}