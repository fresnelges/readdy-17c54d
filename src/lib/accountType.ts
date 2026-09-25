// ─────────────────────────────────────────────────────────────
// ZIFEK — Capacités du site public selon le type de compte
// Règle métier :
//   • type « Boutique »            → produits uniquement
//   • type « Services »            → services uniquement
//   • type « Mixte »               → produits ET services
//   • tout autre type              → comportement adaptatif (selon le contenu réel)
// ─────────────────────────────────────────────────────────────

export interface StoreCapabilities {
  /** Le site public peut-il montrer des produits ? */
  products: boolean;
  /** Le site public peut-il montrer des services ? */
  services: boolean;
}

export function getStoreCapabilities(type: string | null | undefined): StoreCapabilities {
  const t = (type || '').trim().toLowerCase();
  const hasMix = t.includes('mix');

  if (hasMix) return { products: true, services: true };

  const hasBoutique = t.includes('boutique');
  const hasService = t.includes('service');

  if (hasBoutique && !hasService) return { products: true, services: false };
  if (hasService && !hasBoutique) return { products: false, services: true };

  // Type inconnu (ou non listé) : on laisse le contenu décider.
  return { products: true, services: true };
}