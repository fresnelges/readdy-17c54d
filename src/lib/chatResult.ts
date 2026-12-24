// ─────────────────────────────────────────────────────────────
// ZIFEK — Type de résultat renvoyé par l'assistant IA
// Partagé par le chat client et la fiche commerce (les deux peuvent
// afficher un produit et l'ajouter au panier).
// ─────────────────────────────────────────────────────────────

export interface ChatBoutique {
  id: number;
  name: string;
  user_name: string;
  telephone?: string;
  ville?: string;
  pays?: string;
  image?: string;
  /** Devise du marchand (monnaie du commerce). */
  currency?: string | null;
  url: string;
  /** Marketplace sur laquelle le vendeur est rattaché (là où il vend). */
  marketplace?: { id: number; name: string } | null;
}

export interface ChatSearchResult {
  type: string;
  id: number;
  name: string;
  description?: string;
  price?: number;
  discount_price?: number;
  discount_enabled?: boolean;
  currency?: string | null;
  stock?: number | null;
  stock_tracking_enabled?: boolean;
  product_type?: string | null;
  duration?: number;
  location?: string;
  ville?: string;
  pays?: string;
  image?: string;
  media?: string | Array<{ url?: string } | string> | null;
  videos?: Array<{ url?: string } | string> | string | null;
  category?: string;
  /** Origine du contenu : catalogue classique ou marketplace (table annonce). */
  source?: 'marketplace' | 'classique' | 'zifek_core';
  boutique?: ChatBoutique | null;
  /** Type réel côté Zifek Core (product, accommodation, event…). */
  resource_type?: string;
  /** Lien réel de la fiche, fourni par le backend (jamais fabriqué). */
  href?: string | null;
  /** 🌐 Site partenaire référencé (offre, projet réalisé ou créneau). */
  site_name?: string | null;
  site_url?: string | null;
  external_id?: number | string | null;
  /** Créneau de réservation ouvert chez un site partenaire. */
  slot_id?: number | null;
  slot_date?: string | null;
  slot_time?: string | null;
  resource_title?: string | null;
  /** Capacité maximale vérifiée (hébergements). */
  capacity?: number | null;
  /** Un prix nul n'est pas un prix : il est marqué non configuré. */
  price_available?: boolean;
  price_unit?: string | null;
  image_count?: number;
  video_count?: number;
  availability_checked?: boolean;
  availability?: {
    status?: 'available' | 'unavailable' | 'availability_unknown';
    reliable?: boolean;
    requested?: boolean;
    check_in?: string | null;
    check_out?: string | null;
    nights?: number | null;
    guests?: number | null;
    capacity?: number | null;
    estimated_total?: number | null;
    currency?: string | null;
    reason?: string | null;
  } | null;
}

/**
 * Un produit est en rupture de stock lorsque le suivi de stock est activé,
 * qu'il n'est pas digital et que la quantité restante est nulle ou négative.
 * Dans ce cas, la commande est bloquée dans le chat.
 */
export function isOutOfStock(r: ChatSearchResult | null | undefined): boolean {
  if (!r || r.type !== 'produit') return false;
  if (r.product_type === 'digital') return false;
  if (!r.stock_tracking_enabled) return false;
  return (Number(r.stock ?? 0) || 0) <= 0;
}

/** Prix effectif affiché (promo si activée). */
export function effectivePrice(r: ChatSearchResult): number {
  if (r.discount_enabled && r.discount_price != null) return Number(r.discount_price) || 0;
  return Number(r.price) || 0;
}