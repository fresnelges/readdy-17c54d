import { supabase } from '@/lib/supabase';

/**
 * Intégration Zifek ↔ WORLD LIFE 3D.
 * Zifek reste la source officielle : le jeu lit uniquement les données
 * publiques des boutiques qui ont explicitement accepté la participation.
 */

const SUPABASE_BASE = (import.meta.env.VITE_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');

/**
 * Base réelle de l'API partenaire déployée sur le Backend.
 *
 * ⚠️ L'adresse d'une fonction serveur n'accepte pas de sous-chemin :
 * `/functions/v1/world-life-api/v1/health` est rejeté par la passerelle.
 * La route logique voyage donc dans le paramètre `route` (voir `wl3dUrl`).
 */
export const WL3D_API_BASE = SUPABASE_BASE
  ? `${SUPABASE_BASE}/functions/v1/world-life-api`
  : '';

/** Construit une adresse d'appel valide pour l'API partenaire. */
export function wl3dUrl(route: string): string {
  if (!WL3D_API_BASE) return '';
  const clean = route.startsWith('/') ? route : `/${route}`;
  return `${WL3D_API_BASE}?route=${clean}`;
}

/** Chemin à saisir dans la configuration du jeu (boutiques / produits). */
export const WL3D_PATHS = {
  stores: '?route=/stores',
  products: '?route=/stores/{store_id}/products',
  services: '?route=/stores/{store_id}/services',
} as const;

/** Version des conditions acceptées par le commerçant. */
export const WL3D_TERMS_VERSION = '2026-11-01';

export type PartnershipStatus =
  | 'not_registered'
  | 'pending'
  | 'accepted'
  | 'active'
  | 'suspended'
  | 'disabled';

export interface PartnershipPermissions {
  share_logo: boolean;
  share_products: boolean;
  share_services: boolean;
  share_address: boolean;
  share_phone: boolean;
}

export interface WorldLifePartnership extends PartnershipPermissions {
  id: number;
  owner_id: number;
  status: PartnershipStatus;
  consent_at: string | null;
  revoked_at: string | null;
  terms_version: string | null;
  suspended_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface WorldLifeStats {
  products: number;
  services: number;
  events: number;
  vendors: number;
}

export const ACCOUNT_TYPE_MAPPING: { zifek: string; worldLife: string; note: string }[] = [
  { zifek: 'Boutique', worldLife: 'store', note: 'Commerce individuel avec catalogue de produits.' },
  { zifek: 'Services', worldLife: 'service', note: 'Prestataire : catalogue de services.' },
  { zifek: 'Mixte (Produit + Service)', worldLife: 'mixed', note: 'Boutique et services dans la même enseigne.' },
  { zifek: 'Restauration', worldLife: 'restaurant', note: 'Enseigne de restauration.' },
  { zifek: 'Marketplace (toutes variantes)', worldLife: 'marketplace', note: 'Centre commercial virtuel : le jeu récupère ses vendeurs réels.' },
  { zifek: 'Salon de coiffure / Beauté', worldLife: 'service', note: 'Prestations de service.' },
  { zifek: 'Association', worldLife: 'association', note: 'Structure associative publique.' },
  { zifek: 'Vendeur', worldLife: 'vendor', note: 'Rattaché à une marketplace, jamais seul.' },
  { zifek: 'Autre / Client', worldLife: 'other', note: 'Type transmis tel quel dans account_type_raw.' },
];

export const WL3D_ROUTES: { method: string; path: string; desc: string }[] = [
  { method: 'GET', path: '/stores', desc: 'Boutiques consentantes, pagination et filtres.' },
  { method: 'GET', path: '/stores/{id}', desc: 'Détail public d’une boutique.' },
  { method: 'GET', path: '/stores/{id}/products', desc: 'Produits publiés et autorisés.' },
  { method: 'GET', path: '/stores/{id}/services', desc: 'Services publiés et autorisés.' },
  { method: 'GET', path: '/stores/{id}/eligibility', desc: 'Éligibilité et raisons.' },
  { method: 'GET', path: '/marketplaces/{id}/vendors', desc: 'Vendeurs réels de la marketplace.' },
  { method: 'GET', path: '/vendors/{id}', desc: 'Fiche d’un vendeur.' },
  { method: 'GET', path: '/vendors/{id}/products', desc: 'Catalogue public d’un vendeur.' },
  { method: 'GET', path: '/sync', desc: 'Synchronisation incrémentale + curseur.' },
  { method: 'GET', path: '/openapi.json', desc: 'Contrat OpenAPI 3.1.' },
  { method: 'POST', path: '/webhooks/dispatch', desc: 'Livraison signée des événements.' },
];

export const WL3D_EVENTS: string[] = [
  'store.created', 'store.updated', 'store.deleted', 'store.published', 'store.suspended',
  'partnership.activated', 'partnership.revoked',
  'product.created', 'product.updated', 'product.deleted', 'product.stock_updated',
  'service.created', 'service.updated', 'service.deleted',
  'vendor.created', 'vendor.updated', 'vendor.deleted',
];

export function partnershipStatusMeta(status: PartnershipStatus | string) {
  switch (status) {
    case 'active':
      return { label: 'Actif', icon: 'ri-checkbox-circle-line', className: 'bg-primary-100 text-primary-900' };
    case 'accepted':
      return { label: 'Accepté', icon: 'ri-check-double-line', className: 'bg-secondary-100 text-secondary-900' };
    case 'pending':
      return { label: 'En attente', icon: 'ri-time-line', className: 'bg-accent-100 text-accent-900' };
    case 'suspended':
      return { label: 'Suspendu', icon: 'ri-pause-circle-line', className: 'bg-accent-100 text-accent-900' };
    case 'disabled':
      return { label: 'Désactivé', icon: 'ri-forbid-line', className: 'bg-background-200 text-foreground-700' };
    default:
      return { label: 'Non inscrit', icon: 'ri-question-line', className: 'bg-background-200 text-foreground-600' };
  }
}

export async function getPartnership(ownerId: number): Promise<WorldLifePartnership | null> {
  if (!ownerId) return null;
  const { data, error } = await supabase
    .from('wl3d_partnerships')
    .select('*')
    .eq('owner_id', ownerId)
    .order('id', { ascending: false })
    .limit(1);
  if (error) throw new Error('Impossible de charger votre participation.');
  const row = (data && data[0]) || null;
  return (row as WorldLifePartnership) || null;
}

export async function activatePartnership(
  ownerId: number,
  permissions: PartnershipPermissions,
): Promise<void> {
  const payload = {
    owner_id: ownerId,
    status: 'active' as PartnershipStatus,
    consent_at: new Date().toISOString(),
    revoked_at: null,
    suspended_reason: null,
    terms_version: WL3D_TERMS_VERSION,
    ...permissions,
  };
  const existing = await getPartnership(ownerId);
  if (existing) {
    const { error } = await supabase
      .from('wl3d_partnerships')
      .update(payload)
      .eq('id', existing.id);
    if (error) throw new Error('L’activation a échoué. Réessayez.');
    return;
  }
  const { error } = await supabase.from('wl3d_partnerships').insert(payload);
  if (error) throw new Error('L’activation a échoué. Réessayez.');
}

export async function updatePartnership(
  ownerId: number,
  patch: Partial<PartnershipPermissions>,
): Promise<void> {
  const { error } = await supabase
    .from('wl3d_partnerships')
    .update(patch)
    .eq('owner_id', ownerId);
  if (error) throw new Error('La mise à jour des autorisations a échoué.');
}

export async function revokePartnership(ownerId: number): Promise<void> {
  const { error } = await supabase
    .from('wl3d_partnerships')
    .update({ status: 'disabled', revoked_at: new Date().toISOString() })
    .eq('owner_id', ownerId);
  if (error) throw new Error('Le retrait a échoué.');
}

export interface Wl3dHealthCheck {
  label: string;
  url: string;
  status: number;
  ok: boolean;
  duration_ms: number;
  sample?: unknown;
  error?: string;
}

export interface Wl3dHealth {
  ok: boolean;
  verdict: 'ready' | 'key_missing' | 'key_rejected' | 'unreachable' | 'empty' | string;
  key_configured: boolean;
  api_base: string;
  active_partnerships: number;
  checked_at: string;
  health: Record<string, unknown> | null;
  checks: Wl3dHealthCheck[];
  recommended_config: {
    api_url: string;
    stores_path: string;
    products_path: string;
    services_path: string;
    auth_header: string;
    secret_name: string;
    public_key: string;
  };
  note: string;
}

export interface Wl3dStats {
  store_id: number;
  window_days: number;
  total_calls: number;
  last_7_days: number;
  today: number;
  avg_duration_ms: number;
  by_status: { ok: number; client_error: number; server_error: number; other: number };
  daily: { date: string; calls: number }[];
  top_paths: { path: string; calls: number }[];
  last_requests: {
    method: string | null;
    path: string | null;
    status_code: number | null;
    duration_ms: number | null;
    created_at: string | null;
  }[];
  partnership: Record<string, unknown> | null;
}

export interface Wl3dDemoProduct {
  product_id: string;
  name: string;
  description: string | null;
  image: string | null;
  price: number | null;
  currency: string;
  stock_status: string;
}

export interface Wl3dDemoService {
  service_id: string;
  name: string;
  description: string | null;
  image: string | null;
  price: number | null;
  currency: string;
  availability: string;
}

export interface Wl3dDemoStore {
  store_id: string;
  name: string;
  slug: string;
  account_type: string;
  account_type_raw: string | null;
  logo_url: string | null;
  description: string | null;
  city: string | null;
  country: string | null;
  website: string | null;
  products_count: number;
  services_count: number;
  shares: { logo: boolean; products: boolean; services: boolean };
  consent_at: string | null;
  products: Wl3dDemoProduct[];
  services: Wl3dDemoService[];
}

export interface Wl3dDemoResponse {
  ok: boolean;
  environment: string;
  generated_at: string;
  total: number;
  stores: Wl3dDemoStore[];
}

/** Teste réellement la connexion à l'API partenaire (appels serveur à serveur). */
export async function testWorldLifeApi(): Promise<Wl3dHealth> {
  const { data, error } = await supabase.functions.invoke('world-life-console', {
    body: { action: 'health' },
  });
  if (error) throw new Error('Le test de connexion est injoignable. Réessayez dans un instant.');
  if (data && (data as { error?: string }).error) {
    throw new Error(String((data as { message?: string }).message || 'Le test a échoué.'));
  }
  return data as Wl3dHealth;
}

/** Statistiques d'appels API reçues par la boutique. */
export async function fetchWorldLifeApiStats(storeId: number): Promise<Wl3dStats> {
  const { data, error } = await supabase.functions.invoke('world-life-console', {
    body: { action: 'stats', store_id: storeId },
  });
  if (error) throw new Error('Les statistiques sont momentanément indisponibles.');
  if (data && (data as { error?: string }).error) {
    throw new Error(String((data as { message?: string }).message || 'Statistiques indisponibles.'));
  }
  return data as Wl3dStats;
}

/** Vitrine publique : boutiques éligibles et leurs catalogues. */
export async function fetchWorldLifeDemo(): Promise<Wl3dDemoResponse> {
  const { data, error } = await supabase.functions.invoke('world-life-demo', { body: {} });
  if (error) throw new Error('La vitrine de démonstration est momentanément indisponible.');
  if (data && (data as { error?: string }).error) {
    throw new Error(String((data as { message?: string }).message || 'Vitrine indisponible.'));
  }
  return data as Wl3dDemoResponse;
}

export async function getWorldLifeStats(ownerId: number): Promise<WorldLifeStats> {
  if (!ownerId) return { products: 0, services: 0, events: 0, vendors: 0 };
  const [products, services, events, vendors] = await Promise.all([
    supabase.from('product_items').select('id').eq('owner', ownerId).eq('status', 'active'),
    supabase.from('services').select('id').eq('owner', ownerId),
    supabase.from('wl3d_webhook_events').select('id').eq('store_id', ownerId),
    supabase.from('appvendeur_acces').select('id').eq('idcommerce', ownerId),
  ]);
  return {
    products: products.data?.length || 0,
    services: services.data?.length || 0,
    events: events.data?.length || 0,
    vendors: vendors.data?.length || 0,
  };
}