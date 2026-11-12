import { supabase } from '@/lib/supabase';

// ============================================================
// Statistiques réelles d'un commerce, réutilisables dans les pages
// publiques des thèmes (balise {{stats}} et compteurs individuels).
//
// Les comptages viennent des données réellement créées par le commerçant
// dans son tableau de bord :
//   • produits   → product_items (produits actifs)
//   • services   → nospartenairesservices
//   • projets    → projet (GestionPro)
//   • portfolio  → portfolio
//   • partenaires, équipe, témoignages, clients (compléments)
//
// Un cache mémoire de 60 s évite de relancer 8 requêtes pour chaque
// compteur affiché sur une même page.
// ============================================================

export type CommerceStatKey =
  | 'products'
  | 'services'
  | 'projects'
  | 'portfolio'
  | 'partners'
  | 'team'
  | 'testimonials'
  | 'clients';

export type CommerceCounts = Record<CommerceStatKey, number>;

const EMPTY_COUNTS: CommerceCounts = {
  products: 0,
  services: 0,
  projects: 0,
  portfolio: 0,
  partners: 0,
  team: 0,
  testimonials: 0,
  clients: 0,
};

interface ExtraFilter {
  column: string;
  value: string | number | boolean;
}

/** Compte les lignes d'une table sans requête HEAD (certaines passerelles la refusent). */
async function countRows(
  table: string,
  ownerColumn?: string,
  ownerId?: number | null,
  extra: ExtraFilter[] = [],
): Promise<number> {
  try {
    let query = supabase.from(table).select('id', { count: 'exact' }).limit(1);
    if (ownerColumn && ownerId && ownerId > 0) query = query.eq(ownerColumn, ownerId);
    extra.forEach((filter) => { query = query.eq(filter.column, filter.value); });
    const { count, error } = await query;
    if (error) return 0;
    return count ?? 0;
  } catch {
    return 0;
  }
}

const CACHE_TTL = 60_000;
const cache = new Map<string, { at: number; value: CommerceCounts }>();
const inflight = new Map<string, Promise<CommerceCounts>>();

function cacheKey(commerceId: number | null): string {
  return commerceId && commerceId > 0 ? `c${commerceId}` : 'all';
}

/**
 * Compteurs réels du commerce.
 * `commerceId` = identifiant du commerce (null = toutes les données visibles).
 */
export function getCommerceCounts(commerceId: number | null, force = false): Promise<CommerceCounts> {
  const key = cacheKey(commerceId);
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < CACHE_TTL) return Promise.resolve(hit.value);
  if (!force && inflight.has(key)) return inflight.get(key) as Promise<CommerceCounts>;

  const owner = commerceId && commerceId > 0 ? commerceId : null;

  const promise = Promise.all([
    countRows('product_items', 'idcommerce', owner, [{ column: 'status', value: 'active' }]),
    countRows('nospartenairesservices', 'idcommerce', owner),
    countRows('projet', 'owner', owner),
    countRows('portfolio', 'idcommerce', owner),
    countRows('partenaires', 'idcommerce', owner),
    countRows('equipe', 'idcommerce', owner),
    countRows('temoignage', 'idcommerce', owner),
    countRows('mesclients', 'idshop', owner),
  ])
    .then(([products, services, projects, portfolio, partners, team, testimonials, clients]) => {
      const value: CommerceCounts = {
        products,
        services,
        projects,
        portfolio,
        partners,
        team,
        testimonials,
        clients,
      };
      cache.set(key, { at: Date.now(), value });
      return value;
    })
    .catch(() => ({ ...EMPTY_COUNTS }))
    .finally(() => { inflight.delete(key); });

  inflight.set(key, promise);
  return promise;
}

/** Libellé et icône par défaut de chaque compteur. */
export const COMMERCE_STAT_META: Record<CommerceStatKey, { label: string; icon: string }> = {
  products: { label: 'Produits', icon: 'ri-shopping-bag-line' },
  services: { label: 'Services', icon: 'ri-briefcase-line' },
  projects: { label: 'Projets', icon: 'ri-projector-line' },
  portfolio: { label: 'Réalisations', icon: 'ri-gallery-line' },
  partners: { label: 'Partenaires', icon: 'ri-shake-hands-line' },
  team: { label: 'Équipe', icon: 'ri-team-line' },
  testimonials: { label: 'Témoignages', icon: 'ri-chat-quote-line' },
  clients: { label: 'Clients', icon: 'ri-user-heart-line' },
};