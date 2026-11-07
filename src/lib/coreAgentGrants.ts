import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — MATRICE D'ACCÈS DES OUTILS IA
//
// Un outil (ex. create_payment_session) est autorisé pour un périmètre
// précis : les « éléments » cochés par l'administrateur. Sans aucune
// configuration, l'outil conserve son comportement historique.
// ─────────────────────────────────────────────────────────────

export interface AgentElement {
  key: string;
  label: string;
  icon: string;
  hint: string;
}

export const AGENT_ELEMENTS: AgentElement[] = [
  { key: 'catalog', label: 'Catalogue & recherche', icon: 'ri-search-line', hint: 'Rechercher commerces, produits et services' },
  { key: 'accommodations', label: 'Hébergements', icon: 'ri-hotel-bed-line', hint: 'Riads, hôtels, appartements' },
  { key: 'restaurants', label: 'Restaurants', icon: 'ri-restaurant-2-line', hint: 'Tables et créneaux' },
  { key: 'guides', label: 'Guides & activités', icon: 'ri-user-star-line', hint: 'Guides touristiques, visites' },
  { key: 'services', label: 'Services & rendez-vous', icon: 'ri-service-line', hint: 'Prestations et disponibilités' },
  { key: 'products', label: 'Produits & stocks', icon: 'ri-shopping-bag-3-line', hint: 'Catalogue, variantes, stock' },
  { key: 'cart', label: 'Panier', icon: 'ri-shopping-cart-2-line', hint: 'Ajouter, modifier, devis' },
  { key: 'orders', label: 'Commandes', icon: 'ri-file-list-3-line', hint: 'Suivi et détail' },
  { key: 'payments', label: 'Paiements & factures', icon: 'ri-secure-payment-line', hint: 'Sessions de paiement, remboursements' },
  { key: 'bookings', label: 'Réservations', icon: 'ri-calendar-check-line', hint: 'Disponibilité, devis, confirmation' },
  { key: 'trips', label: 'Séjours multiples', icon: 'ri-route-line', hint: 'Orchestration de plusieurs prestations' },
  { key: 'transport', label: 'Transport', icon: 'ri-car-line', hint: 'Transferts et chauffeurs' },
  { key: 'events', label: 'Événements & billets', icon: 'ri-ticket-2-line', hint: 'Places et inscriptions' },
  { key: 'account', label: 'Compte utilisateur', icon: 'ri-user-settings-line', hint: 'Profil, favoris, notifications' },
  { key: 'business', label: 'Espace professionnel', icon: 'ri-store-2-line', hint: 'Ventes, stock, calendrier du commerce' },
  { key: 'tourism', label: 'Tourisme & itinéraires', icon: 'ri-map-2-line', hint: 'Destinations, itinéraires, artisans' },
];

export function elementMeta(key: string): AgentElement {
  return AGENT_ELEMENTS.find((e) => e.key === key) || {
    key,
    label: key,
    icon: 'ri-checkbox-blank-circle-line',
    hint: 'Élément personnalisé',
  };
}

export const BLOCKED_ELEMENT = '__blocked__';

export interface ToolGrant {
  toolKey: string;
  elements: string[];
  blocked: boolean;
  updatedAt: string | null;
}

type Row = { tool_key: string; element: string; enabled: boolean | null; updated_at: string | null };

export async function loadToolGrants(organizationId: number): Promise<Record<string, ToolGrant>> {
  const { data, error } = await supabase
    .from('core_agent_tool_grants')
    .select('tool_key, element, enabled, updated_at')
    .eq('organization_id', organizationId)
    .order('tool_key');
  if (error) throw error;

  const map: Record<string, ToolGrant> = {};
  ((data || []) as Row[]).forEach((row) => {
    const key = String(row.tool_key || '');
    if (!key) return;
    if (!map[key]) map[key] = { toolKey: key, elements: [], blocked: false, updatedAt: row.updated_at };
    if (row.element === BLOCKED_ELEMENT) {
      map[key].blocked = true;
    } else if (row.enabled !== false) {
      map[key].elements.push(row.element);
    }
    if (row.updated_at && (!map[key].updatedAt || row.updated_at > map[key].updatedAt)) {
      map[key].updatedAt = row.updated_at;
    }
  });
  return map;
}

export async function saveToolGrant(
  organizationId: number,
  tenantId: number | null,
  userId: number | null,
  toolKey: string,
  elements: string[],
): Promise<{ ok: boolean; error?: string }> {
  const key = toolKey.trim();
  if (!key) return { ok: false, error: 'Clé d’outil obligatoire.' };

  const { error: deleteError } = await supabase
    .from('core_agent_tool_grants')
    .delete()
    .eq('organization_id', organizationId)
    .eq('tool_key', key);
  if (deleteError) return { ok: false, error: deleteError.message };

  const rows = elements.length > 0
    ? elements.map((element) => ({
        tenant_id: tenantId,
        organization_id: organizationId,
        tool_key: key,
        element,
        enabled: true,
        created_by: userId,
        updated_at: new Date().toISOString(),
      }))
    : [{
        tenant_id: tenantId,
        organization_id: organizationId,
        tool_key: key,
        element: BLOCKED_ELEMENT,
        enabled: false,
        created_by: userId,
        updated_at: new Date().toISOString(),
      }];

  const { error } = await supabase.from('core_agent_tool_grants').insert(rows);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function deleteToolGrant(organizationId: number, toolKey: string): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('core_agent_tool_grants')
    .delete()
    .eq('organization_id', organizationId)
    .eq('tool_key', toolKey);
  return error ? { ok: false, error: error.message } : { ok: true };
}