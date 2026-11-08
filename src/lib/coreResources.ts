import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — RESSOURCES RÉSERVABLES (restaurant · guide · transport)
//
// Source de vérité : core_resource_profiles / core_resource_slots /
// core_resource_closures. Le module ZCalendar (booking_services,
// booking_availabilities, booking_holidays) est alimenté depuis ces
// tables afin que la réservation en ligne et le chat IA partagent
// exactement le même calendrier.
// ─────────────────────────────────────────────────────────────

export type ResourceType = 'restaurant' | 'guide' | 'transport';

export const RESOURCE_TYPES: {
  key: ResourceType;
  label: string;
  plural: string;
  icon: string;
  priceHint: string;
  capacityLabel: string;
}[] = [
  {
    key: 'restaurant',
    label: 'Restaurant',
    plural: 'Restaurants',
    icon: 'ri-restaurant-2-line',
    priceHint: 'Ticket moyen par couvert',
    capacityLabel: 'Couverts par créneau',
  },
  {
    key: 'guide',
    label: 'Guide touristique',
    plural: 'Guides',
    icon: 'ri-user-star-line',
    priceHint: 'Tarif de la prestation',
    capacityLabel: 'Participants par créneau',
  },
  {
    key: 'transport',
    label: 'Transport',
    plural: 'Transports',
    icon: 'ri-car-line',
    priceHint: 'Tarif du trajet',
    capacityLabel: 'Passagers par véhicule',
  },
];

export function resourceTypeMeta(type: string | null | undefined) {
  return RESOURCE_TYPES.find((t) => t.key === type) || RESOURCE_TYPES[0];
}

/** Jours de la semaine, alignés sur `core_resource_slots.day_of_week` (0 = dimanche). */
export const DAY_OPTIONS: { dow: number; key: string; label: string; short: string }[] = [
  { dow: 1, key: 'monday', label: 'Lundi', short: 'Lun' },
  { dow: 2, key: 'tuesday', label: 'Mardi', short: 'Mar' },
  { dow: 3, key: 'wednesday', label: 'Mercredi', short: 'Mer' },
  { dow: 4, key: 'thursday', label: 'Jeudi', short: 'Jeu' },
  { dow: 5, key: 'friday', label: 'Vendredi', short: 'Ven' },
  { dow: 6, key: 'saturday', label: 'Samedi', short: 'Sam' },
  { dow: 0, key: 'sunday', label: 'Dimanche', short: 'Dim' },
];

export function dayKey(dow: number): string {
  return DAY_OPTIONS.find((d) => d.dow === Number(dow))?.key || 'monday';
}

export function dayLabel(dow: number): string {
  return DAY_OPTIONS.find((d) => d.dow === Number(dow))?.label || `Jour ${dow}`;
}

export interface CoreResource {
  id: number;
  tenant_id: number | null;
  organization_id: number | null;
  owner_id: number | null;
  resource_type: ResourceType;
  name: string;
  description: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  address: string | null;
  phone: string | null;
  cuisine: string | null;
  languages: string[] | null;
  vehicle_type: string | null;
  price: number;
  currency: string;
  capacity: number | null;
  slot_minutes: number | null;
  published: boolean;
  status: string | null;
  cover_image: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface ResourceSlot {
  id: number;
  resource_type: string;
  resource_id: number;
  day_of_week: number;
  start_time: string;
  end_time: string;
  capacity: number | null;
}

export interface ResourceClosure {
  id: number;
  resource_type: string;
  resource_id: number;
  date_from: string;
  date_to: string;
  reason: string | null;
}

export interface ResourceDraft {
  resource_type: ResourceType;
  name: string;
  description: string;
  city: string;
  region: string;
  country: string;
  address: string;
  phone: string;
  cuisine: string;
  languages: string;
  vehicle_type: string;
  price: number;
  currency: string;
  capacity: number;
  slot_minutes: number;
  published: boolean;
  cover_image: string;
}

export interface SlotDraft {
  dow: number;
  start_time: string;
  end_time: string;
  capacity: number;
}

export interface ClosureDraft {
  date_from: string;
  date_to: string;
  reason: string;
}

export interface ResourceLink {
  serviceId: number;
  serviceName: string;
  active: boolean;
}

export const CURRENCIES = ['MAD', 'EUR', 'USD', 'GBP', 'CHF', 'CAD'];

export function emptyDraft(type: ResourceType = 'restaurant'): ResourceDraft {
  return {
    resource_type: type,
    name: '',
    description: '',
    city: '',
    region: '',
    country: 'Maroc',
    address: '',
    phone: '',
    cuisine: '',
    languages: '',
    vehicle_type: '',
    price: 0,
    currency: 'MAD',
    capacity: type === 'restaurant' ? 8 : type === 'guide' ? 10 : 4,
    slot_minutes: type === 'restaurant' ? 90 : type === 'guide' ? 180 : 60,
    published: true,
    cover_image: '',
  };
}

export function draftFromResource(r: CoreResource): ResourceDraft {
  return {
    resource_type: r.resource_type,
    name: r.name || '',
    description: r.description || '',
    city: r.city || '',
    region: r.region || '',
    country: r.country || '',
    address: r.address || '',
    phone: r.phone || '',
    cuisine: r.cuisine || '',
    languages: Array.isArray(r.languages) ? r.languages.join(', ') : '',
    vehicle_type: r.vehicle_type || '',
    price: Number(r.price) || 0,
    currency: r.currency || 'MAD',
    capacity: Number(r.capacity) || 1,
    slot_minutes: Number(r.slot_minutes) || 60,
    published: r.published !== false,
    cover_image: r.cover_image || '',
  };
}

const num = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

/* ── Lecture ── */

export async function listOwnedResources(ownerId: number): Promise<CoreResource[]> {
  const { data, error } = await supabase
    .from('core_resource_profiles')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as unknown as CoreResource[];
}

/** Ressources publiées du réseau, en lecture seule (démonstration / inspiration). */
export async function listNetworkResources(ownerId: number, limit = 6): Promise<CoreResource[]> {
  const { data, error } = await supabase
    .from('core_resource_profiles')
    .select('*')
    .eq('published', true)
    .or(`owner_id.is.null,owner_id.neq.${ownerId}`)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data || []) as unknown as CoreResource[];
}

export async function listSlots(type: ResourceType, resourceId: number): Promise<ResourceSlot[]> {
  const { data, error } = await supabase
    .from('core_resource_slots')
    .select('*')
    .eq('resource_type', type)
    .eq('resource_id', resourceId)
    .order('day_of_week')
    .order('start_time');
  if (error) return [];
  return (data || []) as ResourceSlot[];
}

export async function listClosures(type: ResourceType, resourceId: number): Promise<ResourceClosure[]> {
  const { data, error } = await supabase
    .from('core_resource_closures')
    .select('*')
    .eq('resource_type', type)
    .eq('resource_id', resourceId)
    .order('date_from');
  if (error) return [];
  return (data || []) as ResourceClosure[];
}

/** Services ZCalendar déjà reliés à une ressource Core. */
export async function listResourceLinks(ownerId: number): Promise<Record<string, ResourceLink>> {
  const { data, error } = await supabase
    .from('booking_services')
    .select('id, service_name, statut, core_resource_type, core_resource_id')
    .eq('owner', ownerId)
    .not('core_resource_id', 'is', null);
  if (error) return {};
  const map: Record<string, ResourceLink> = {};
  (data || []).forEach((row) => {
    const r = row as Record<string, unknown>;
    const key = `${String(r.core_resource_type)}:${Number(r.core_resource_id)}`;
    map[key] = {
      serviceId: Number(r.id),
      serviceName: String(r.service_name || ''),
      active: Number(r.statut) === 1,
    };
  });
  return map;
}

export function linkKey(type: string, id: number): string {
  return `${type}:${id}`;
}

export interface ResourceSlotDemand {
  time: string;
  count: number;
}

export interface ResourceBookingStat {
  upcoming: number;
  total: number;
  nextDate: string | null;
  topSlots: ResourceSlotDemand[];
}

const INACTIVE_STATUSES = ['cancelled', 'canceled', 'refused', 'expired', 'failed'];

/**
 * Activité réelle d'une ressource : réservations à venir et créneaux les plus demandés.
 * Fusionne deux sources, exactement celles utilisées par la disponibilité :
 *  • core_resource_bookings (réservations prises par le chat IA / l'agent)
 *  • booking_appointments des services ZCalendar reliés à la ressource
 */
export async function listResourceBookingStats(
  resources: CoreResource[],
  links: Record<string, ResourceLink>,
): Promise<Record<string, ResourceBookingStat>> {
  const stats: Record<string, ResourceBookingStat> = {};
  resources.forEach((r) => {
    stats[linkKey(r.resource_type, r.id)] = { upcoming: 0, total: 0, nextDate: null, topSlots: [] };
  });
  if (resources.length === 0) return stats;

  const today = new Date().toISOString().slice(0, 10);
  const ids = resources.map((r) => Number(r.id)).filter((n) => Number.isFinite(n));
  const serviceToKey: Record<number, string> = {};
  Object.entries(links).forEach(([key, link]) => {
    if (link.serviceId > 0) serviceToKey[link.serviceId] = key;
  });
  const serviceIds = Object.keys(serviceToKey).map(Number);

  const [coreRows, apptRows] = await Promise.all([
    (async () => {
      if (ids.length === 0) return [] as Record<string, unknown>[];
      const { data, error } = await supabase
        .from('core_resource_bookings')
        .select('resource_type, resource_id, booking_date, booking_time, status')
        .in('resource_id', ids)
        .limit(2000);
      if (error) return [] as Record<string, unknown>[];
      return (data || []) as Record<string, unknown>[];
    })(),
    (async () => {
      if (serviceIds.length === 0) return [] as Record<string, unknown>[];
      const { data, error } = await supabase
        .from('booking_appointments')
        .select('service_id, date, time, status')
        .in('service_id', serviceIds)
        .limit(2000);
      if (error) return [] as Record<string, unknown>[];
      return (data || []) as Record<string, unknown>[];
    })(),
  ]);

  const slots: Record<string, Record<string, number>> = {};

  const register = (key: string, date: string, time: string) => {
    const stat = stats[key];
    if (!stat) return;
    stat.total += 1;
    if (date && date >= today) {
      stat.upcoming += 1;
      if (!stat.nextDate || date < stat.nextDate) stat.nextDate = date;
    }
    const hhmm = time ? time.slice(0, 5) : '';
    if (!hhmm) return;
    if (!slots[key]) slots[key] = {};
    slots[key][hhmm] = (slots[key][hhmm] || 0) + 1;
  };

  coreRows.forEach((row) => {
    const status = String(row.status || '').toLowerCase();
    if (INACTIVE_STATUSES.includes(status)) return;
    const key = linkKey(String(row.resource_type || ''), Number(row.resource_id));
    register(key, String(row.booking_date || ''), String(row.booking_time || ''));
  });

  apptRows.forEach((row) => {
    const status = String(row.status || '').toLowerCase();
    if (INACTIVE_STATUSES.includes(status)) return;
    const key = serviceToKey[Number(row.service_id)];
    if (!key) return;
    register(key, String(row.date || ''), String(row.time || ''));
  });

  Object.keys(stats).forEach((key) => {
    const bySlot = slots[key] || {};
    stats[key].topSlots = Object.entries(bySlot)
      .map(([time, count]) => ({ time, count }))
      .sort((a, b) => b.count - a.count || a.time.localeCompare(b.time))
      .slice(0, 3);
  });

  return stats;
}

/* ── Écriture ── */

function profilePayload(draft: ResourceDraft, commerceId: number, orgId: number | null, tenantId: number | null) {
  const languages = draft.languages
    .split(',')
    .map((l) => l.trim())
    .filter(Boolean);
  return {
    tenant_id: tenantId,
    organization_id: orgId,
    owner_id: commerceId,
    resource_type: draft.resource_type,
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    city: draft.city.trim() || null,
    region: draft.region.trim() || null,
    country: draft.country.trim() || null,
    address: draft.address.trim() || null,
    phone: draft.phone.trim() || null,
    cuisine: draft.resource_type === 'restaurant' ? draft.cuisine.trim() || null : null,
    languages: draft.resource_type === 'guide' ? languages : [],
    vehicle_type: draft.resource_type === 'transport' ? draft.vehicle_type.trim() || null : null,
    price: num(draft.price),
    currency: draft.currency || 'MAD',
    capacity: Math.max(1, num(draft.capacity)),
    slot_minutes: Math.max(15, num(draft.slot_minutes)),
    published: draft.published,
    status: 'active',
    cover_image: draft.cover_image.trim() || null,
    updated_at: new Date().toISOString(),
  };
}

export async function createResource(
  commerceId: number,
  orgId: number | null,
  tenantId: number | null,
  draft: ResourceDraft,
): Promise<{ ok: boolean; id?: number; error?: string }> {
  if (!str(draft.name)) return { ok: false, error: 'Le nom de la ressource est obligatoire.' };
  const { data, error } = await supabase
    .from('core_resource_profiles')
    .insert(profilePayload(draft, commerceId, orgId, tenantId))
    .select('id')
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  const row = data as { id?: number } | null;
  return { ok: true, id: row?.id ? Number(row.id) : undefined };
}

export async function updateResource(
  id: number,
  commerceId: number,
  orgId: number | null,
  tenantId: number | null,
  draft: ResourceDraft,
): Promise<{ ok: boolean; error?: string }> {
  if (!str(draft.name)) return { ok: false, error: 'Le nom de la ressource est obligatoire.' };
  const { error } = await supabase
    .from('core_resource_profiles')
    .update(profilePayload(draft, commerceId, orgId, tenantId))
    .eq('id', id);
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function saveSlots(
  type: ResourceType,
  resourceId: number,
  slots: SlotDraft[],
): Promise<{ ok: boolean; error?: string }> {
  const { error: delError } = await supabase
    .from('core_resource_slots')
    .delete()
    .eq('resource_type', type)
    .eq('resource_id', resourceId);
  if (delError) return { ok: false, error: delError.message };

  const clean = slots.filter((s) => s.start_time && s.end_time && s.start_time < s.end_time);
  if (clean.length === 0) return { ok: true };

  const { error } = await supabase.from('core_resource_slots').insert(
    clean.map((s) => ({
      resource_type: type,
      resource_id: resourceId,
      day_of_week: s.dow,
      start_time: s.start_time,
      end_time: s.end_time,
      capacity: Math.max(1, num(s.capacity)),
    })),
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function saveClosures(
  type: ResourceType,
  resourceId: number,
  closures: ClosureDraft[],
): Promise<{ ok: boolean; error?: string }> {
  const { error: delError } = await supabase
    .from('core_resource_closures')
    .delete()
    .eq('resource_type', type)
    .eq('resource_id', resourceId);
  if (delError) return { ok: false, error: delError.message };

  const clean = closures.filter((c) => c.date_from);
  if (clean.length === 0) return { ok: true };

  const { error } = await supabase.from('core_resource_closures').insert(
    clean.map((c) => ({
      resource_type: type,
      resource_id: resourceId,
      date_from: c.date_from,
      date_to: c.date_to || c.date_from,
      reason: c.reason.trim() || null,
    })),
  );
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Retire la ressource de la vitrine sans effacer son historique de réservations. */
export async function archiveResource(type: ResourceType, resourceId: number): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('core_resource_profiles')
    .update({ published: false, status: 'archived', updated_at: new Date().toISOString() })
    .eq('id', resourceId)
    .eq('resource_type', type);
  if (error) return { ok: false, error: error.message };
  await supabase
    .from('booking_services')
    .update({ statut: 0 })
    .eq('core_resource_type', type)
    .eq('core_resource_id', resourceId);
  return { ok: true };
}

/* ── Pont ZCalendar ── */

export interface SyncResult {
  ok: boolean;
  serviceId?: number;
  created?: boolean;
  error?: string;
}

/**
 * Crée ou met à jour le service ZCalendar correspondant à la ressource,
 * puis recopie les horaires d'ouverture et les fermetures.
 * La réservation en ligne (booking_appointments) et la disponibilité
 * temps réel (core_resource_bookings) partagent alors le même planning.
 */
export async function syncResourceToZCalendar(params: {
  commerceId: number;
  organizationId: number | null;
  resource: CoreResource;
  slots: SlotDraft[];
  closures: ClosureDraft[];
}): Promise<SyncResult> {
  const { commerceId, organizationId, resource, slots, closures } = params;
  try {
    const { data: existing, error: findError } = await supabase
      .from('booking_services')
      .select('id')
      .eq('core_resource_type', resource.resource_type)
      .eq('core_resource_id', resource.id)
      .maybeSingle();
    if (findError) throw findError;

    const payload = {
      owner: commerceId,
      service_name: resource.name,
      duration: Math.max(15, Number(resource.slot_minutes) || 60),
      location: [resource.address, resource.city].filter(Boolean).join(', ') || null,
      description: resource.description || null,
      price: Number(resource.price) || 0,
      currency: resource.currency || 'MAD',
      statut: resource.status === 'archived' ? 0 : 1,
      core_resource_type: resource.resource_type,
      core_resource_id: resource.id,
      core_organization_id: organizationId,
    };

    let serviceId: number;
    let created = false;
    const existingId = existing ? Number((existing as { id?: number }).id) : 0;
    if (existingId > 0) {
      const { error } = await supabase.from('booking_services').update(payload).eq('id', existingId);
      if (error) throw error;
      serviceId = existingId;
    } else {
      const { data, error } = await supabase
        .from('booking_services')
        .insert(payload)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      serviceId = Number((data as { id?: number } | null)?.id || 0);
      if (!serviceId) throw new Error('Le service ZCalendar n’a pas pu être créé.');
      created = true;
    }

    // Horaires : on repart d'une base propre pour refléter exactement le Core.
    await supabase.from('booking_availabilities').delete().eq('service_id', serviceId);
    const openRows = slots
      .filter((s) => s.start_time && s.end_time && s.start_time < s.end_time)
      .map((s) => ({
        service_id: serviceId,
        day_of_week: dayKey(s.dow),
        start_time: s.start_time,
        end_time: s.end_time,
      }));
    if (openRows.length > 0) {
      const { error } = await supabase.from('booking_availabilities').insert(openRows);
      if (error) throw error;
    }

    // Fermetures : recopiées en congés ZCalendar.
    await supabase.from('booking_holidays').delete().eq('service_id', serviceId);
    const closureRows = closures
      .filter((c) => c.date_from)
      .map((c) => ({
        service_id: serviceId,
        date_from: c.date_from,
        date_to: c.date_to || c.date_from,
        title: c.reason.trim() || 'Fermeture exceptionnelle',
      }));
    if (closureRows.length > 0) {
      const { error } = await supabase.from('booking_holidays').insert(closureRows);
      if (error) throw error;
    }

    return { ok: true, serviceId, created };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Synchronisation impossible.' };
  }
}

export function slotsToDrafts(rows: ResourceSlot[]): SlotDraft[] {
  return rows.map((r) => ({
    dow: Number(r.day_of_week),
    start_time: String(r.start_time || '').slice(0, 5) || '09:00',
    end_time: String(r.end_time || '').slice(0, 5) || '18:00',
    capacity: Number(r.capacity) || 0,
  }));
}

export function closuresToDrafts(rows: ResourceClosure[]): ClosureDraft[] {
  return rows.map((r) => ({
    date_from: String(r.date_from || ''),
    date_to: String(r.date_to || r.date_from || ''),
    reason: r.reason || '',
  }));
}