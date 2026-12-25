// ─────────────────────────────────────────────────────────────
// ZIFEK — Référencement des sites partenaires
//
// Un site externe peut exposer son catalogue (produits, services,
// réservations) à l'assistant IA Zifek. Tant que le site n'est pas
// VÉRIFIÉ, aucun de ses contenus n'est référencé.
// ─────────────────────────────────────────────────────────────
import { supabase } from '@/lib/supabase';

// ⚠️ L'URL du Backend peut se terminer par « / » : on la nettoie AVANT de
// coller « /functions/v1/... », sinon l'adresse devient
// « https://…//functions/v1/referencement-api » et la passerelle répond 404.
const BACKEND_BASE = String(import.meta.env.VITE_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');

export const REFERENCEMENT_API_BASE = `${BACKEND_BASE}/functions/v1/referencement-api`;

export type ReferencementStatus =
  | 'pending'
  | 'awaiting_verification'
  | 'code_sent'
  | 'code_submitted'
  | 'verified'
  | 'rejected'
  | 'suspended';

export const STATUS_LABELS: Record<ReferencementStatus, { label: string; tone: string; icon: string }> = {
  pending: { label: 'Brouillon', tone: 'bg-background-100 text-foreground-700', icon: 'ri-draft-line' },
  awaiting_verification: { label: 'Vérification demandée', tone: 'bg-accent-100 text-accent-900', icon: 'ri-time-line' },
  code_sent: { label: 'Code envoyé', tone: 'bg-accent-100 text-accent-900', icon: 'ri-mail-send-line' },
  code_submitted: { label: 'Code soumis — analyse Zifek', tone: 'bg-secondary-100 text-secondary-900', icon: 'ri-search-eye-line' },
  verified: { label: 'Vérifié', tone: 'bg-primary-100 text-primary-800', icon: 'ri-verified-badge-line' },
  rejected: { label: 'Refusé', tone: 'bg-red-50 text-red-700', icon: 'ri-close-circle-line' },
  suspended: { label: 'Suspendu', tone: 'bg-background-200 text-foreground-600', icon: 'ri-pause-circle-line' },
};

export const VERIFICATION_STEPS = [
  'Demande du propriétaire',
  'Code envoyé à l’adresse du site',
  'Code saisi par le propriétaire',
  'Contrôle manuel Zifek',
  'Site vérifié',
];

export interface ReferencementSite {
  id: number;
  user_id: number;
  owner_name: string | null;
  site_name: string;
  site_url: string;
  domain: string | null;
  typecompte_id: number | null;
  type_label: string | null;
  email: string;
  phone: string | null;
  status: ReferencementStatus;
  verification_step: number;
  verified_at: string | null;
  rejection_reason: string | null;
  api_key: string | null;
  webhook_url: string | null;
  categories: string[];
  keywords: string | null;
  description: string | null;
  logo: string | null;
  default_city?: string | null;
  default_country?: string | null;
  default_currency?: string | null;
  /** Mode de partenariat avec Zifek : par lead (défaut) ou par pourcentage. */
  partnership_mode?: PartnershipMode;
  /** Taux de commission appliqué aux commandes (4 % par défaut). */
  commission_percent?: number;
  created_at: string;
  updated_at: string;
}

export type PartnershipMode = 'lead' | 'percentage';

export const DEFAULT_COMMISSION_PERCENT = 4;

export const PARTNERSHIP_MODES: {
  value: PartnershipMode;
  label: string;
  short: string;
  description: string;
  icon: string;
}[] = [
  {
    value: 'lead',
    label: 'Par lead',
    short: 'Lead',
    description:
      "Vous ne payez rien sur les ventes : seuls les clients réellement mis en relation avec votre site sont facturés. C'est le mode par défaut.",
    icon: 'ri-user-received-2-line',
  },
  {
    value: 'percentage',
    label: 'Par pourcentage',
    short: 'Pourcentage',
    description:
      'Un pourcentage du montant de chaque commande reçue via Zifek est reversé à Zifek. Le taux est fixé par Zifek (4 % par défaut).',
    icon: 'ri-percent-line',
  },
];

export function partnershipModeOf(site: { partnership_mode?: string | null } | null | undefined): PartnershipMode {
  return site?.partnership_mode === 'percentage' ? 'percentage' : 'lead';
}

export function commissionPercentOf(
  site: { commission_percent?: number | string | null } | null | undefined,
): number {
  const value = Number(site?.commission_percent);
  if (!Number.isFinite(value) || value < 0) return DEFAULT_COMMISSION_PERCENT;
  return Math.round(value * 100) / 100;
}

export function partnershipSummary(site: {
  partnership_mode?: string | null;
  commission_percent?: number | string | null;
} | null | undefined): string {
  if (partnershipModeOf(site) === 'percentage') {
    return `Par pourcentage · ${commissionPercentOf(site).toLocaleString('fr-FR')} % par commande`;
  }
  return 'Par lead · aucun frais sur les ventes';
}

export interface ReferencementVerification {
  id: number;
  site_id: number;
  email_target: string;
  code: string;
  delivery: 'email' | 'manual' | 'pending';
  status: 'requested' | 'sent' | 'code_submitted' | 'validated' | 'rejected';
  admin_note: string | null;
  requested_at: string;
  code_submitted: string | null;
  code_submitted_at: string | null;
  validated_at: string | null;
}

export interface CatalogItem {
  id: number;
  site_id: number;
  external_id: string;
  kind: 'product' | 'service' | 'reservation' | 'portfolio';
  title: string;
  description: string | null;
  price: number | null;
  currency: string | null;
  stock: number | null;
  image: string | null;
  images: string[];
  video: string | null;
  file_url: string | null;
  category: string | null;
  keywords: string | null;
  url: string | null;
  city: string | null;
  country: string | null;
  source_resource?: string | null;
  active: boolean;
  updated_at: string;
}

export interface ReferencementEvent {
  id: number;
  site_id: number;
  event_type: string;
  payload: Record<string, unknown>;
  status: string;
  created_at: string;
}

export interface SiteTypeOption {
  id: number;
  nom: string;
  referencement_allowed?: boolean;
  actif?: boolean;
  capacites?: string | null;
}

interface CallOptions {
  method?: 'GET' | 'POST';
  body?: Record<string, unknown>;
  query?: Record<string, string | number | undefined>;
}

/** Construit l'adresse d'appel d'une route du service. */
function buildUrl(path: string, options: CallOptions, viaQuery: boolean): URL {
  const url = viaQuery
    ? new URL(REFERENCEMENT_API_BASE)
    : new URL(`${REFERENCEMENT_API_BASE}/${path}`);
  // La route logique voyage soit en sous-chemin, soit dans `?route=`.
  // Certaines passerelles refusent les sous-chemins apres le nom de la
  // fonction : la seconde forme est alors la seule acceptee.
  if (viaQuery) url.searchParams.set('route', path);
  Object.entries(options.query || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  });
  return url;
}

interface CallAttempt {
  ok: boolean;
  status: number;
  payload: Record<string, unknown> | null;
  /** Vrai si l'adresse elle-meme n'a pas ete reconnue (rien a voir avec les donnees). */
  addressRejected: boolean;
}

async function send(path: string, options: CallOptions, viaQuery: boolean): Promise<CallAttempt> {
  const url = buildUrl(path, options, viaQuery);
  const anon = import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY as string;
  const response = await fetch(url.toString(), {
    method: options.method || (options.body ? 'POST' : 'GET'),
    headers: {
      'Content-Type': 'application/json',
      apikey: anon,
      Authorization: `Bearer ${anon}`,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let payload: Record<string, unknown> | null = null;
  try {
    payload = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    payload = null;
  }
  const message = String(payload?.error ?? payload?.message ?? '').trim();
  // Une reponse 404 sans corps lisible = page d'erreur de la passerelle :
  // l'adresse n'a pas ete reconnue, jamais une erreur de donnees.
  const addressRejected =
    (!payload && response.status === 404) || /route inconnue|not found/i.test(message);
  return { ok: response.ok, status: response.status, payload, addressRejected };
}

async function call<T>(path: string, options: CallOptions = {}): Promise<T> {
  const cleanPath = String(path || '').replace(/^\/+/, '');
  let attempt = await send(cleanPath, options, false);
  // Si la passerelle n'accepte pas le sous-chemin, on rejoue une seule fois
  // avec la route en parametre : l'appel aboutit dans les deux cas.
  if (!attempt.ok && attempt.addressRejected) {
    attempt = await send(cleanPath, options, true);
  }

  if (!attempt.ok) {
    const message = String(attempt.payload?.error ?? attempt.payload?.message ?? '').trim();
    if (message && !/route inconnue|not found/i.test(message)) throw new Error(message);
    if (attempt.status === 404) {
      throw new Error(
        'Le service de référencement ne répond pas pour le moment. Réessayez dans un instant ; si cela persiste, contactez le support Zifek.',
      );
    }
    if (attempt.status >= 500) {
      throw new Error('Le service de référencement est momentanément indisponible. Réessayez dans un instant.');
    }
    throw new Error('Le référencement a refusé cette opération. Vérifiez les informations saisies, puis réessayez.');
  }
  if (attempt.payload && attempt.payload.ok === false) {
    throw new Error(String(attempt.payload.error || 'Opération refusée.'));
  }
  return (attempt.payload || {}) as T;
}

// ── Comptes & types ──────────────────────────────────────────
export async function getReferenceurTypeId(): Promise<number> {
  const { data } = await supabase
    .from('typecompte')
    .select('id')
    .eq('page', 'referencement')
    .maybeSingle();
  return Number((data as { id?: number } | null)?.id) || 0;
}

export async function listSiteTypeOptions(): Promise<SiteTypeOption[]> {
  const { data } = await supabase
    .from('typecompte')
    .select('id, nom, referencement_allowed, actif, capacites')
    .eq('referencement_allowed', true)
    .order('ordre');
  return ((data || []) as SiteTypeOption[]).filter((t) => t.actif !== false);
}

export async function listAllTypeOptions(): Promise<SiteTypeOption[]> {
  const { data } = await supabase
    .from('typecompte')
    .select('id, nom, referencement_allowed, actif, capacites')
    .order('ordre');
  return (data || []) as SiteTypeOption[];
}

export async function setTypeReferencementAllowed(id: number, allowed: boolean): Promise<void> {
  const { error } = await supabase.from('typecompte').update({ referencement_allowed: allowed }).eq('id', id);
  if (error) throw new Error(error.message);
}

// ── Inscription ─────────────────────────────────────────────
export interface ReferencementSignupPayload {
  owner_name: string;
  site_name: string;
  site_url: string;
  typecompte_id: number | null;
  type_label: string;
  email: string;
  phone: string;
  password_hash: string;
}

export async function createReferencementAccount(payload: ReferencementSignupPayload): Promise<{
  user_id: number;
  user_name: string;
  site_id: number;
  api_key: string;
}> {
  return call('account', { body: { ...payload } });
}

/** Identifiant de type de compte « Référenceur » (table typecompte). */
export const TYPE_COMPTE_REFERENCEUR_ID = 112;

/** Domaine lisible extrait d'une adresse de site saisie par l'utilisateur. */
export function siteDomainOf(value: string): string {
  const raw = String(value || '').trim().toLowerCase();
  if (!raw) return '';
  const withoutProtocol = raw.replace(/^https?:\/\//, '').replace(/^www\./, '');
  return withoutProtocol.split('/')[0].split('?')[0].trim();
}

function randomApiKey(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return `zref_${Array.from(bytes).map((b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export interface ReferencementSignupInput {
  owner_name: string;
  site_name: string;
  site_url: string;
  typecompte_id: number | null;
  type_label: string;
  email: string;
  phone: string;
  password: string;
}

/**
 * Création d'un compte référenceur sur le MÊME modèle qu'un compte
 * commerçant : le compte est inscrit dans la table des utilisateurs (mot de
 * passe chiffré), puis son site est déclaré. Le type de compte est toujours
 * « Référenceur », ce qui ouvre l'accès à l'espace de référencement.
 */
export async function signupReferenceur(input: ReferencementSignupInput): Promise<{
  userId: number;
  site: ReferencementSite | null;
}> {
  const email = input.email.trim().toLowerCase();
  const siteUrl = input.site_url.trim();
  const domain = siteDomainOf(siteUrl);
  if (!domain) throw new Error('Adresse du site invalide.');

  // 1 · Unicité de l'adresse e-mail.
  const { data: sameEmail } = await supabase
    .from('users')
    .select('id')
    .eq('email', email)
    .limit(1);
  if (sameEmail && sameEmail.length > 0) {
    throw new Error('Cet email est deja utilise.');
  }

  // 2 · Nom d'utilisateur dérivé du domaine, rendu unique si besoin.
  const baseSlug =
    (domain.split('.')[0] || 'site').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 20) || 'site';
  let userName = baseSlug;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const { data: clash } = await supabase
      .from('users')
      .select('id')
      .ilike('user_name', userName)
      .limit(1);
    if (!clash || clash.length === 0) break;
    userName = `${baseSlug}${Math.floor(1000 + Math.random() * 9000)}`;
  }

  // 3 · Type de compte « Référenceur » (jamais un autre type).
  const typeId = (await getReferenceurTypeId()) || TYPE_COMPTE_REFERENCEUR_ID;

  // 4 · Mot de passe chiffré, comme pour un compte commerçant.
  const { default: bcrypt } = await import('bcryptjs');
  const salt = bcrypt.genSaltSync(10);
  const hashedPassword = bcrypt.hashSync(input.password, salt);

  const { data: createdUser, error: userError } = await supabase
    .from('users')
    .insert({
      user_name: userName,
      email,
      password: hashedPassword,
      name: input.owner_name.trim() || input.site_name.trim() || domain,
      nomcommerce: input.site_name.trim() || domain,
      telephone: input.phone.trim() || '',
      type: 'Référenceur',
      typecompte: typeId,
      monaie: 'MAD',
      langue: 'fr',
      active: 1,
      package: 0,
      payant: 1,
      description: '',
    })
    .select('id')
    .maybeSingle();

  if (userError || !createdUser) {
    throw new Error(userError?.message || "Erreur lors de l'inscription. Veuillez réessayer.");
  }
  const userId = Number((createdUser as { id: number }).id);

  // 5 · Déclaration du site (aucun contenu publié avant vérification).
  const sitePayload = {
    user_id: userId,
    owner_name: input.owner_name.trim() || null,
    site_name: input.site_name.trim() || domain,
    site_url: siteUrl.startsWith('http') ? siteUrl : `https://${siteUrl}`,
    domain,
    typecompte_id: input.typecompte_id ?? null,
    type_label: input.type_label || null,
    email,
    phone: input.phone.trim() || null,
    status: 'pending',
    api_key: randomApiKey(),
  };

  const { data: createdSite, error: siteError } = await supabase
    .from('referencement_sites')
    .insert(sitePayload)
    .select('*')
    .maybeSingle();

  if (!siteError && createdSite) {
    return { userId, site: createdSite as ReferencementSite };
  }

  // Repli : le service de référencement enregistre le site pour ce compte.
  try {
    await call('register', {
      body: {
        user_id: userId,
        owner_name: sitePayload.owner_name,
        site_name: sitePayload.site_name,
        site_url: sitePayload.site_url,
        typecompte_id: sitePayload.typecompte_id,
        type_label: sitePayload.type_label,
        email,
        phone: sitePayload.phone,
      },
    });
  } catch {
    /* le compte existe déjà : l'espace référenceur proposera de finaliser */
  }

  return { userId, site: await fetchSiteByUser(userId) };
}

// ── Site ────────────────────────────────────────────────────
export async function fetchSiteByUser(userId: number): Promise<ReferencementSite | null> {
  const { data } = await supabase
    .from('referencement_sites')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  return (data as ReferencementSite) || null;
}

export async function updateSite(siteId: number, patch: Record<string, unknown>): Promise<ReferencementSite> {
  const res = await call<{ site: ReferencementSite }>('site/update', {
    body: { site_id: siteId, ...patch },
  });
  return res.site;
}

export async function regenerateApiKey(siteId: number): Promise<ReferencementSite> {
  return updateSite(siteId, { regenerate_key: true });
}

/** Le partenaire choisit son mode de partenariat (le taux reste piloté par Zifek). */
export async function updatePartnershipMode(siteId: number, mode: PartnershipMode): Promise<ReferencementSite> {
  const res = await call<{ site: ReferencementSite }>('site/update', {
    body: { site_id: siteId, partnership_mode: mode },
  });
  return res.site;
}

/** SuperAdmin : modifie le mode ET le taux de commission d'un site partenaire. */
export async function setSitePartnershipAsSuperAdmin(params: {
  actorId: number;
  siteId: number;
  mode: PartnershipMode;
  percent: number;
}): Promise<ReferencementSite> {
  const res = await call<{ site: ReferencementSite }>('admin/partnership', {
    body: {
      actor_id: params.actorId,
      site_id: params.siteId,
      partnership_mode: params.mode,
      commission_percent: params.percent,
    },
  });
  return res.site;
}

/**
 * Réserve un créneau du calendrier d'un site partenaire, DIRECTEMENT depuis
 * le chat Zifek (le commerçant reçoit aussitôt une notification).
 */
export async function bookPartnerSlot(params: {
  slotId: number;
  userId?: number | null;
  client: { name?: string | null; email?: string | null; phone?: string | null };
  note?: string;
}): Promise<{
  date: string;
  time: string;
  remaining: number | null;
  notified: boolean;
  site: { id: number; name: string; url: string };
}> {
  const res = await call<{
    date: string;
    time: string;
    remaining: number | null;
    notified: boolean;
    site: { id: number; name: string; url: string };
  }>('calendar/book', {
    body: {
      slot_id: params.slotId,
      user_id: params.userId ?? null,
      client: params.client,
      note: params.note ?? null,
    },
  });
  return res;
}

// ── Vérification ────────────────────────────────────────────
export async function requestVerification(siteId: number, email: string, requestedBy?: number): Promise<void> {
  await call('verify/request', { body: { site_id: siteId, email, requested_by: requestedBy ?? null } });
}

export async function submitVerificationCode(siteId: number, code: string): Promise<void> {
  await call('verify/submit', { body: { site_id: siteId, code } });
}

export async function latestVerification(siteId: number): Promise<ReferencementVerification | null> {
  const { data } = await supabase
    .from('referencement_verifications')
    .select('*')
    .eq('site_id', siteId)
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as ReferencementVerification) || null;
}

// ── SuperAdmin ──────────────────────────────────────────────
export async function listAllSites(): Promise<ReferencementSite[]> {
  const { data } = await supabase
    .from('referencement_sites')
    .select('*')
    .order('created_at', { ascending: false });
  return (data || []) as ReferencementSite[];
}

export async function listAllVerifications(): Promise<ReferencementVerification[]> {
  const { data } = await supabase
    .from('referencement_verifications')
    .select('*')
    .order('id', { ascending: false });
  return (data || []) as ReferencementVerification[];
}

export async function sendVerificationCode(verificationId: number, actorId: number): Promise<{
  delivery: 'email' | 'manual';
  detail: string;
  code: string | null;
}> {
  return call('verify/send', { body: { verification_id: verificationId, actor_id: actorId } });
}

export async function validateVerification(verificationId: number, actorId: number, note?: string): Promise<void> {
  await call('verify/validate', { body: { verification_id: verificationId, actor_id: actorId, note } });
}

export async function rejectVerification(verificationId: number, actorId: number, reason: string): Promise<void> {
  await call('verify/reject', { body: { verification_id: verificationId, actor_id: actorId, reason } });
}

// ── Catalogue & événements ──────────────────────────────────
export async function listCatalog(siteId: number): Promise<CatalogItem[]> {
  const { data } = await supabase
    .from('referencement_catalog')
    .select('*')
    .eq('site_id', siteId)
    .order('updated_at', { ascending: false })
    .limit(200);
  return (data || []) as CatalogItem[];
}

export async function listEvents(siteId: number, limit = 60): Promise<ReferencementEvent[]> {
  const { data } = await supabase
    .from('referencement_events')
    .select('*')
    .eq('site_id', siteId)
    .order('id', { ascending: false })
    .limit(limit);
  return (data || []) as ReferencementEvent[];
}

export interface PartnerCalendarSlot {
  id: number;
  site_id: number;
  resource: string;
  resource_title: string | null;
  slot_date: string;
  start_time: string;
  end_time: string | null;
  capacity: number | null;
  booked: number;
  status: string | null;
  note: string | null;
}

/** Créneaux de réservation réellement reçus (synchronisés depuis le site). */
export async function listPartnerSlots(
  apiKey: string,
  params: { from?: string; to?: string; resource?: string } = {},
): Promise<{ slots: PartnerCalendarSlot[]; open: number }> {
  if (!apiKey) return { slots: [], open: 0 };
  const res = await call<{ slots: PartnerCalendarSlot[]; open: number }>('calendar', {
    query: { api_key: apiKey, from: params.from, to: params.to, resource: params.resource },
  });
  return { slots: res.slots || [], open: Number(res.open) || 0 };
}

export interface PartnerReservation {
  event_id: number;
  event_type: string;
  resource_title: string;
  date: string | null;
  time: string | null;
  status: string | null;
  client_name: string | null;
  client_phone: string | null;
  client_email: string | null;
  note: string | null;
  created_at: string;
}

/** Réservations reçues via Zifek (réservations et changements de statut). */
export async function listPartnerReservations(apiKey: string, limit = 40): Promise<PartnerReservation[]> {
  if (!apiKey) return [];
  const res = await call<{ reservations: PartnerReservation[] }>('reservations', {
    query: { api_key: apiKey, limit },
  });
  return res.reservations || [];
}

export interface PartnerCommissionOrder {
  event_id: number;
  reference: string;
  title: string | null;
  amount: number;
  currency: string;
  commission: number;
  status: string | null;
  created_at: string;
}

export interface PartnerAppCommissionRow {
  source_type: string;
  source_id: number;
  amount: number;
  commission: number;
  percent: number;
  currency: string;
  status: string | null;
  created_at: string;
}

export interface PartnerAppCommissions {
  order_count: number;
  total_amount: number;
  total_commission: number;
  commission_percent: number;
  currency: string;
  latest: PartnerAppCommissionRow[];
}

export interface PartnerCommissions {
  site_id: number;
  site_name: string;
  partnership_mode: PartnershipMode;
  commission_percent: number;
  currency: string;
  order_count: number;
  total_amount: number;
  /** Total dû : commandes partenaires (mode pourcentage) + ventes de l'application. */
  total_commission: number;
  /** Commissions issues des commandes et réservations passées dans l'application. */
  app?: PartnerAppCommissions;
  note: string;
  orders: PartnerCommissionOrder[];
}

/** Récapitulatif des commissions dues à Zifek (montant cumulé par commande). */
export async function fetchPartnerCommissions(apiKey: string): Promise<PartnerCommissions | null> {
  if (!apiKey) return null;
  return call<PartnerCommissions>('commissions', { query: { api_key: apiKey } });
}

export async function countSearchLogs(siteId: number): Promise<number> {
  const { count } = await supabase
    .from('referencement_search_logs')
    .select('id', { count: 'exact', head: true })
    .eq('site_id', siteId);
  return count || 0;
}

/** Événement de commande / réservation / visite renvoyé au site partenaire. */
export async function recordEvent(params: {
  apiKey: string;
  eventType: string;
  payload: Record<string, unknown>;
}): Promise<void> {
  await call('events', {
    body: { api_key: params.apiKey, event_type: params.eventType, payload: params.payload },
  });
}

export const EVENT_LABELS: Record<string, string> = {
  search_impression: 'Affichage dans une recherche IA',
  order_created: 'Commande reçue',
  order_status: 'Statut de commande',
  reservation_created: 'Réservation reçue',
  reservation_status: 'Statut de réservation',
  visit: 'Visite du site',
  click: 'Clic sur une fiche',
  keyword_search: 'Mot-clé de recherche',
};

export function eventLabel(type: string): string {
  return EVENT_LABELS[type] || type;
}

// ─────────────────────────────────────────────────────────────
// Modèle universel : chaque site garde sa structure
//
// On ne demande jamais au partenaire de renommer ses tables ou ses
// colonnes. Il décrit seulement une correspondance :
//   champ Zifek  ->  chemin chez lui (ex. title -> nom_produit)
// ─────────────────────────────────────────────────────────────

export interface CanonicalField {
  key: string;
  label: string;
  type: 'text' | 'number' | 'int' | 'bool' | 'images' | 'json' | 'slots';
  required?: boolean;
}

export const CANONICAL_FIELDS: CanonicalField[] = [
  { key: 'external_id', label: 'Identifiant chez vous', type: 'text', required: true },
  { key: 'kind', label: 'Nature (produit / service / réservation)', type: 'text' },
  { key: 'title', label: 'Titre', type: 'text', required: true },
  { key: 'description', label: 'Description', type: 'text' },
  { key: 'details', label: 'Détails libres', type: 'json' },
  { key: 'price', label: 'Prix', type: 'number' },
  { key: 'currency', label: 'Devise', type: 'text' },
  { key: 'stock', label: 'Stock', type: 'int' },
  { key: 'image', label: 'Image principale', type: 'text' },
  { key: 'images', label: 'Galerie d’images', type: 'images' },
  { key: 'video', label: 'Vidéo', type: 'text' },
  { key: 'file_url', label: 'Fichier', type: 'text' },
  { key: 'category', label: 'Catégorie', type: 'text' },
  { key: 'keywords', label: 'Mots-clés', type: 'text' },
  { key: 'url', label: 'Lien de la fiche', type: 'text' },
  { key: 'city', label: 'Ville (facultatif)', type: 'text' },
  { key: 'country', label: 'Pays (facultatif)', type: 'text' },
  { key: 'region', label: 'Région (facultatif)', type: 'text' },
  { key: 'address', label: 'Adresse (facultatif)', type: 'text' },
  { key: 'latitude', label: 'Latitude', type: 'number' },
  { key: 'longitude', label: 'Longitude', type: 'number' },
  { key: 'availability', label: 'Créneaux disponibles', type: 'slots' },
  { key: 'rating', label: 'Note', type: 'number' },
  { key: 'active', label: 'Publié / actif', type: 'bool' },
];

export const KIND_OPTIONS = [
  { value: 'product', label: 'Produits' },
  { value: 'service', label: 'Services' },
  { value: 'reservation', label: 'Réservations' },
];

export interface MappingSuggestion {
  mapping: Record<string, string>;
  unmatched: { path: string; value: unknown }[];
  detected_fields: number;
  confidence: number;
}

export interface UniversalMappingPayload {
  mapping: Record<string, string>;
  constants?: Record<string, unknown>;
  transforms?: Record<string, unknown>;
  defaults?: Record<string, unknown>;
  resource?: string;
  /** true = import de test : rien n'apparaît dans le chat IA tant que ce n'est pas publié. */
  draft?: boolean;
}

export async function suggestMapping(sample: Record<string, unknown>): Promise<MappingSuggestion> {
  return call<MappingSuggestion>('mapping/suggest', { body: { sample } });
}

export async function testMapping(
  apiKey: string,
  sample: Record<string, unknown>,
  payload: UniversalMappingPayload,
): Promise<{ item: Record<string, unknown> | null; warning: string | null }> {
  return call<{ item: Record<string, unknown> | null; warning: string | null }>('mapping/test', {
    body: { api_key: apiKey, sample, ...payload },
  });
}

export async function ingestRawItems(
  apiKey: string,
  items: Record<string, unknown>[],
  payload: UniversalMappingPayload,
): Promise<{ received: number; saved: number; skipped: number; hint?: string | null }> {
  return call<{ received: number; saved: number; skipped: number; hint?: string | null }>('ingest', {
    body: { api_key: apiKey, items, ...payload },
  });
}

/** Publie le catalogue : les fiches en brouillon deviennent visibles dans le chat IA. */
export async function publishCatalog(apiKey: string): Promise<{ published: number }> {
  return call<{ published: number }>('catalog/publish', { body: { api_key: apiKey } });
}

/** Supprime les fiches restées en brouillon (imports de test). */
export async function clearDraftCatalog(apiKey: string): Promise<{ deleted: number }> {
  return call<{ deleted: number }>('catalog/drafts/clear', { body: { api_key: apiKey } });
}

/** Compte les fiches publiées et les brouillons du site. */
export async function catalogCounts(siteId: number): Promise<{ published: number; draft: number }> {
  const [published, draft] = await Promise.all([
    supabase
      .from('referencement_catalog')
      .select('id', { count: 'exact', head: true })
      .eq('site_id', siteId)
      .eq('active', true),
    supabase
      .from('referencement_catalog')
      .select('id', { count: 'exact', head: true })
      .eq('site_id', siteId)
      .like('source_resource', 'draft:%'),
  ]);
  return { published: published.count || 0, draft: draft.count || 0 };
}

export interface ConnectorRecord {
  id: number;
  site_id: number;
  name: string;
  resource: string | null;
  mode: 'push' | 'pull';
  base_url: string | null;
  http_method: string | null;
  items_path: string | null;
  headers: Record<string, string>;
  query_params: Record<string, unknown>;
  pagination: Record<string, unknown>;
  mapping: Record<string, string>;
  constants: Record<string, unknown>;
  transforms: Record<string, unknown>;
  defaults: Record<string, unknown>;
  active: boolean;
  last_sync_at: string | null;
  last_sync_status: string | null;
  last_sync_message: string | null;
  last_item_count: number | null;
}

export interface IngestLog {
  id: number;
  connector_id: number | null;
  mode: string;
  resource: string | null;
  received: number;
  saved: number;
  skipped: number;
  status: string;
  message: string | null;
  duration_ms: number | null;
  created_at: string;
}

export async function listConnectors(apiKey: string): Promise<{
  connectors: ConnectorRecord[];
  logs: IngestLog[];
}> {
  return call<{ connectors: ConnectorRecord[]; logs: IngestLog[] }>('connectors', {
    query: { api_key: apiKey },
  });
}

export async function saveConnector(
  apiKey: string,
  payload: Record<string, unknown>,
): Promise<ConnectorRecord> {
  const res = await call<{ connector: ConnectorRecord }>('connectors/save', {
    body: { api_key: apiKey, ...payload },
  });
  return res.connector;
}

export async function deleteConnector(apiKey: string, id: number): Promise<void> {
  await call('connectors/delete', { body: { api_key: apiKey, id } });
}

export async function previewRemoteSource(
  apiKey: string,
  payload: Record<string, unknown>,
): Promise<{ count: number; sample: Record<string, unknown>[]; suggestion: MappingSuggestion }> {
  return call<{ count: number; sample: Record<string, unknown>[]; suggestion: MappingSuggestion }>(
    'connectors/preview',
    { body: { api_key: apiKey, ...payload } },
  );
}

export async function syncConnectorNow(
  apiKey: string,
  connectorId: number,
): Promise<{ saved: number; received: number; skipped: number }> {
  return call<{ saved: number; received: number; skipped: number }>('connectors/sync', {
    body: { api_key: apiKey, connector_id: connectorId },
  });
}