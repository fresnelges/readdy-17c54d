// ─────────────────────────────────────────────────────────────
// ZIFEK — Capacités du site public selon le type de compte
// Règle métier :
//   • type « Boutique »            → produits uniquement
//   • type « Services »            → services uniquement
//   • type « Mixte »               → produits ET services
//   • type « Restauration »        → menu (produits) + affichage resto
//   • type « Marketplace … »       → agrège les contenus des vendeurs
//   • tout autre type              → comportement adaptatif (selon le contenu réel)
// ─────────────────────────────────────────────────────────────

/** Id de la ligne « Restauration » dans la table typecompte. */
export const RESTAURANT_TYPE_COMPTE = 2;

export interface StoreCapabilities {
  /** Le site public peut-il montrer des produits ? */
  products: boolean;
  /** Le site public peut-il montrer des services ? */
  services: boolean;
  /** S'agit-il d'un commerce de restauration (menu + horaires) ? */
  restaurant: boolean;
  /** S'agit-il d'un compte marchand de type marketplace (multi-vendeurs) ? */
  marketplace: boolean;
}

export function getStoreCapabilities(
  type: string | null | undefined,
  typecompte?: number | null,
): StoreCapabilities {
  const t = (type || '').trim().toLowerCase();

  // Marketplace : identifié par l'id de type de compte OU par le libellé.
  const marketplace = t.includes('marketplace') || t.includes('market place');

  // Restauration : identifié par l'id de type de compte OU par le libellé.
  const isRestaurant =
    Number(typecompte) === RESTAURANT_TYPE_COMPTE ||
    t.includes('restaur') ||
    t.includes('resto');
  if (isRestaurant) {
    return { products: true, services: false, restaurant: true, marketplace };
  }

  const hasMix = t.includes('mix');
  if (hasMix) return { products: true, services: true, restaurant: false, marketplace };

  const hasBoutique = t.includes('boutique');
  const hasService = t.includes('service');

  if (hasBoutique && !hasService) {
    return { products: true, services: false, restaurant: false, marketplace };
  }
  if (hasService && !hasBoutique) {
    return { products: false, services: true, restaurant: false, marketplace };
  }

  // Type inconnu (ou non listé) : on laisse le contenu décider.
  return { products: true, services: true, restaurant: false, marketplace };
}