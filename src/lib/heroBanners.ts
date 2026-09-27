// ── Bannières hero d'une boutique ─────────────────────────────────────
// On réutilise la table existante `accueil_bannieres` (zone = "hero").
// Chaque bannière = une image, un titre, un petit paragraphe, une
// description, et un bouton optionnel. Une ou plusieurs bannières
// forment le slider de la page d'accueil du site public.

export interface HeroBanner {
  id: number;
  idcommerce: number;
  title: string;
  subtitle: string;
  description: string;
  ctaLabel: string;
  ctaUrl: string;
  image: string;
  order: number;
  active: boolean;
}

/** Bannière prête à l'affichage dans le slider public. */
export interface HeroBannerItem {
  id: number;
  image: string;
  title: string;
  subtitle: string;
  description: string;
  ctaLabel: string;
  ctaUrl: string;
}

export const HERO_ZONE = 'hero';

export interface HeroBannerInput {
  title: string;
  subtitle: string;
  description: string;
  ctaLabel: string;
  ctaUrl: string;
  image: string;
  active: boolean;
}

export function mapHeroBannerRow(row: Record<string, unknown>): HeroBanner {
  return {
    id: Number(row.id),
    idcommerce: Number(row.idcommerce),
    title: (row.titre as string) || '',
    subtitle: (row.sous_titre as string) || '',
    description: (row.description as string) || '',
    ctaLabel: (row.bouton_texte as string) || '',
    ctaUrl: (row.bouton_lien as string) || '',
    image: (row.image as string) || '',
    order: row.ordre != null ? Number(row.ordre) : 0,
    active: Number(row.statut) === 1,
  };
}

export function heroBannerToItem(banner: HeroBanner): HeroBannerItem {
  return {
    id: banner.id,
    image: banner.image,
    title: banner.title,
    subtitle: banner.subtitle,
    description: banner.description,
    ctaLabel: banner.ctaLabel,
    ctaUrl: banner.ctaUrl,
  };
}

/** Une bannière est affichable dès qu'elle a une image ou un titre. */
export function isBannerVisible(banner: HeroBanner): boolean {
  return banner.active && Boolean(banner.image.trim() || banner.title.trim());
}