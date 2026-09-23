import type { TenantTheme } from '@/hooks/useTenant';

/** typecompte réservé aux comptes vendeurs de marketplace. */
export const TYPE_COMPTE_VENDEUR = 7;

/**
 * Détecte si un thème est de type « marketplace ».
 * Un thème marketplace permet à plusieurs vendeurs de proposer leurs
 * annonces/produits sur le site, et à des clients de commander.
 */
export function isMarketplaceTheme(theme?: Partial<TenantTheme> | null): boolean {
  if (!theme) return false;
  const type = (theme.typetheme || '').toLowerCase();
  if (type.includes('marketplace') || type.includes('market place') || type.includes('marche')) {
    return true;
  }
  // Certains thèmes marketplace exposent une page dédiée 'marketplace'
  const pages = theme.visiblePages || [];
  return pages.includes('marketplace');
}