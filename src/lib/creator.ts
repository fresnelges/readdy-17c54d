import { supabase } from '@/lib/supabase';
import { buildSubdomain } from '@/lib/domain';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Espace « Createur de contenu » (typecompte = 79)
// Tout passe par l'ID de type de compte : le libellé peut changer,
// jamais l'identifiant.
// ─────────────────────────────────────────────────────────────

export interface CreatorLink {
  id: number;
  creator_id: number;
  code: string;
  label: string | null;
  shop_id: number | null;
  shop_name: string | null;
  target_type: string | null;
  target_id: number | null;
  destination_url: string | null;
  commission_rate: number | null;
  clicks: number | null;
  orders_count: number | null;
  commission_total: number | null;
  status: string | null;
  created_at: string | null;
}

export interface CreatorLinkEvent {
  id: number;
  link_id: number | null;
  creator_id: number;
  kind: string | null;
  label: string | null;
  amount: number | null;
  commission: number | null;
  created_at: string | null;
}

export interface CreatorCollaboration {
  id: number;
  creator_id: number;
  mission_id: number | null;
  shop_id: number | null;
  shop_name: string | null;
  title: string;
  description: string | null;
  deliverable: string | null;
  amount: number | null;
  currency: string | null;
  due_date: string | null;
  status: string | null;
  created_at: string | null;
}

export interface OpenMission {
  id: number;
  titre: string | null;
  description: string | null;
  auteur_nom: string | null;
  plateformes: string[] | null;
  type_contenu: string | null;
  tarif_1000_vues: number | null;
  monaie: string | null;
  vues_cibles: number | null;
  ville: string | null;
  pays: string | null;
  date_limite: string | null;
  statut: string | null;
  media: unknown;
}

export const COLLAB_STATUSES: Record<string, { label: string; className: string }> = {
  en_attente: { label: 'En attente', className: 'bg-secondary-100 text-secondary-900' },
  acceptee: { label: 'Acceptée', className: 'bg-accent-100 text-accent-900' },
  en_cours: { label: 'En cours', className: 'bg-primary-100 text-primary-800' },
  livree: { label: 'Livrée', className: 'bg-background-200/70 text-foreground-800' },
  validee: { label: 'Validée', className: 'bg-accent-500 text-background-50' },
  refusee: { label: 'Refusée', className: 'bg-red-100 text-red-700' },
};

export function collabStatusMeta(status: string | null | undefined) {
  return COLLAB_STATUSES[String(status || 'en_attente')] || COLLAB_STATUSES.en_attente;
}

/** Lien public de suivi d'une campagne créateur. */
export function creatorTrackingUrl(userName: string, code: string): string {
  return `${buildSubdomain(userName).replace(/\/+$/, '')}/?ref=${encodeURIComponent(code)}`;
}

/** Génère un code promo lisible à partir du pseudo et d'un suffixe aléatoire. */
export function generatePromoCode(userName: string): string {
  const base = (userName || 'CREA')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'CREA';
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `${base}-${suffix}`;
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export async function fetchCreatorLinks(creatorId: number): Promise<CreatorLink[]> {
  const { data, error } = await supabase
    .from('creator_links')
    .select('*')
    .eq('creator_id', creatorId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as CreatorLink[];
}

export async function createCreatorLink(
  creatorId: number,
  input: Omit<CreatorLink, 'id' | 'creator_id' | 'created_at' | 'clicks' | 'orders_count' | 'commission_total'>,
): Promise<CreatorLink> {
  const { data, error } = await supabase
    .from('creator_links')
    .insert({ ...input, creator_id: creatorId, clicks: 0, orders_count: 0, commission_total: 0 })
    .select('*')
    .single();
  if (error) throw error;
  return data as CreatorLink;
}

export async function updateCreatorLink(id: number, patch: Partial<CreatorLink>): Promise<void> {
  const { error } = await supabase.from('creator_links').update(patch).eq('id', id);
  if (error) throw error;
}

export async function deleteCreatorLink(id: number): Promise<void> {
  await supabase.from('creator_link_events').delete().eq('link_id', id);
  const { error } = await supabase.from('creator_links').delete().eq('id', id);
  if (error) throw error;
}

/** Enregistre un clic réel sur un lien de campagne et historise l'événement. */
export async function recordLinkClick(link: CreatorLink): Promise<void> {
  await supabase
    .from('creator_links')
    .update({ clicks: num(link.clicks) + 1 })
    .eq('id', link.id);
  await supabase.from('creator_link_events').insert({
    link_id: link.id,
    creator_id: link.creator_id,
    kind: 'click',
    label: `Clic — ${link.label || link.code}`,
    amount: 0,
    commission: 0,
  });
}

/** Enregistre une vente attribuée à un lien (commission calculée). */
export async function recordLinkSale(link: CreatorLink, amount: number): Promise<void> {
  const rate = num(link.commission_rate) || 0;
  const commission = Math.round(amount * rate) / 100;
  await supabase
    .from('creator_links')
    .update({
      orders_count: num(link.orders_count) + 1,
      commission_total: num(link.commission_total) + commission,
    })
    .eq('id', link.id);
  await supabase.from('creator_link_events').insert({
    link_id: link.id,
    creator_id: link.creator_id,
    kind: 'sale',
    label: `Vente — ${link.label || link.code}`,
    amount,
    commission,
  });
}

export async function fetchCreatorEvents(creatorId: number, limit = 60): Promise<CreatorLinkEvent[]> {
  const { data, error } = await supabase
    .from('creator_link_events')
    .select('*')
    .eq('creator_id', creatorId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as CreatorLinkEvent[];
}

export async function fetchCreatorCollaborations(creatorId: number): Promise<CreatorCollaboration[]> {
  const { data, error } = await supabase
    .from('creator_collaborations')
    .select('*')
    .eq('creator_id', creatorId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as CreatorCollaboration[];
}

export async function saveCreatorCollaboration(
  creatorId: number,
  input: Partial<CreatorCollaboration> & { title: string },
): Promise<void> {
  const payload = {
    mission_id: input.mission_id ?? null,
    shop_id: input.shop_id ?? null,
    shop_name: input.shop_name ?? null,
    title: input.title,
    description: input.description ?? null,
    deliverable: input.deliverable ?? null,
    amount: input.amount ?? 0,
    currency: input.currency ?? 'MAD',
    due_date: input.due_date || null,
    status: input.status || 'en_attente',
  };
  if (input.id) {
    const { error } = await supabase.from('creator_collaborations').update(payload).eq('id', input.id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from('creator_collaborations')
    .insert({ ...payload, creator_id: creatorId });
  if (error) throw error;
}

export async function deleteCreatorCollaboration(id: number): Promise<void> {
  const { error } = await supabase.from('creator_collaborations').delete().eq('id', id);
  if (error) throw error;
}

export async function fetchOpenMissions(limit = 30): Promise<OpenMission[]> {
  const { data, error } = await supabase
    .from('missions')
    .select('*')
    .neq('statut', 'fermee')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as OpenMission[];
}

export async function applyToMission(
  mission: OpenMission,
  creator: { id: number; name: string },
  message: string,
): Promise<void> {
  const { error } = await supabase.from('mission_candidatures').insert({
    mission_id: mission.id,
    user_id: creator.id,
    auteur_nom: creator.name,
    message,
    statut: 'en_attente',
    vues_declarees: 0,
    vues_validees: 0,
    montant_du: 0,
  });
  if (error) throw error;
}

export interface CreatorStats {
  revenue: number;
  activeCollaborations: number;
  clicks: number;
  orders: number;
  missionsDone: number;
  verifiedViews: number;
  successRate: number;
}

export function computeCreatorStats(
  links: CreatorLink[],
  events: CreatorLinkEvent[],
  collabs: CreatorCollaboration[],
): CreatorStats {
  const commissions = links.reduce((sum, l) => sum + num(l.commission_total), 0);
  const collabRevenue = collabs
    .filter((c) => String(c.status) === 'validee')
    .reduce((sum, c) => sum + num(c.amount), 0);
  const clicks = links.reduce((sum, l) => sum + num(l.clicks), 0);
  const orders = links.reduce((sum, l) => sum + num(l.orders_count), 0);
  const done = collabs.filter((c) => String(c.status) === 'validee').length;
  const decided = collabs.filter((c) =>
    ['validee', 'refusee'].includes(String(c.status || '')),
  ).length;
  const verifiedViews = events
    .filter((e) => String(e.kind) === 'view')
    .reduce((sum, e) => sum + num(e.amount), 0);
  return {
    revenue: Math.round((commissions + collabRevenue) * 100) / 100,
    activeCollaborations: collabs.filter((c) =>
      ['acceptee', 'en_cours', 'en_attente'].includes(String(c.status || '')),
    ).length,
    clicks,
    orders,
    missionsDone: done,
    verifiedViews,
    successRate: decided > 0 ? Math.round((done / decided) * 100) : 0,
  };
}

// ── Boutiques Zifek (page « Professionnels ») ─────────────────
export interface ProShop {
  id: number;
  user_name: string;
  nomcommerce: string | null;
  image: string | null;
  typecompte: number | null;
  Ville: string | null;
  Pays: string | null;
  description: string | null;
  monaie: string | null;
  products: Array<{ id: number; name: string; price: number | null; currency: string | null }>;
  services: Array<{ id: number; titre: string; prix: number | null }>;
}

const SHOP_TYPE_IDS = [2, 3, 4, 5, 7, 10, 11, 12, 13, 14, 15];

export async function fetchProShops(limit = 48): Promise<ProShop[]> {
  const { data, error } = await supabase
    .from('users')
    .select('id, user_name, nomcommerce, image, typecompte, "Ville", "Pays", description, monaie, active')
    .in('typecompte', SHOP_TYPE_IDS)
    .eq('active', 1)
    .limit(limit);
  if (error) throw error;
  const shops = (data || []) as unknown as ProShop[];
  if (shops.length === 0) return [];
  const ids = shops.map((s) => s.id);

  const [productsRes, servicesRes] = await Promise.all([
    supabase
      .from('product_items')
      .select('id, name, price, idcommerce')
      .in('idcommerce', ids)
      .limit(600),
    supabase
      .from('nospartenairesservices')
      .select('id, titre, prix, owner')
      .in('owner', ids)
      .limit(400),
  ]);

  const products = (productsRes.data || []) as Array<{ id: number; name: string; price: number | null; idcommerce: number | null }>;
  const services = (servicesRes.data || []) as Array<{ id: number; titre: string; prix: number | null; owner: number | null }>;

  return shops.map((shop) => ({
    ...shop,
    products: products
      .filter((p) => Number(p.idcommerce) === Number(shop.id))
      .slice(0, 4)
      .map((p) => ({ id: p.id, name: p.name, price: p.price, currency: shop.monaie })),
    services: services
      .filter((s) => Number(s.owner) === Number(shop.id))
      .slice(0, 4)
      .map((s) => ({ id: s.id, titre: s.titre, prix: s.prix })),
  }));
}