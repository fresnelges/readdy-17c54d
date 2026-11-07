// @ts-nocheck
// ZIFEK CORE — PASSERELLE API UNIFIÉE (core-ai-gateway)
// Sert /api/v1/... et /functions/v1/core-ai-gateway/...
// L'identité vient du JETON vérifié côté serveur, jamais des paramètres.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-zifek-agent-token, x-api-key, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function lightHash(value: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

function randomRef(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const num = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const n0 = (v: unknown): number => num(v) ?? 0;
const round2 = (v: number): number => Math.round(v * 100) / 100;
const errOf = (v: unknown): string | undefined => {
  const rec = v as Record<string, unknown>;
  return rec && typeof rec.error === 'string' ? rec.error : undefined;
};

async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await req.json();
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

interface AgentTokenRow {
  id: number;
  tenant_id: number | null;
  organization_id: number | null;
  user_id: number | null;
  scopes: unknown;
  status: string | null;
  expires_at: string | null;
}

interface Ctx {
  admin: any;
  token: AgentTokenRow;
  organizationId: number | null;
  tenantId: number | null;
  userId: number | null;
}

const scopesOf = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);
const hasScope = (scopes: string[], needed: string): boolean => scopes.includes('*') || scopes.includes(needed);

const WRITE_TOOLS = new Set([
  'add_to_cart', 'add_multiple_to_cart', 'update_cart_item', 'remove_from_cart', 'clear_cart',
  'add_mixed_items_to_cart', 'remove_mixed_cart_item', 'checkout_mixed_cart',
  'apply_coupon', 'create_order_preview', 'confirm_order',
  'create_booking_preview', 'hold_booking', 'create_booking', 'cancel_booking', 'update_booking',
  'create_accommodation_booking', 'hold_accommodation',
  'create_restaurant_booking', 'modify_restaurant_booking', 'cancel_restaurant_booking',
  'create_guide_booking', 'modify_guide_booking', 'cancel_guide_booking',
  'book_tourist_activity', 'create_service_booking', 'reschedule_service_booking',
  'cancel_service_booking', 'reserve_event_tickets', 'cancel_event_booking',
  'create_transport_booking', 'modify_transport_booking', 'cancel_transport_booking',
  'create_trip_plan', 'create_tourist_itinerary', 'hold_multi_booking', 'confirm_multi_booking', 'cancel_trip',
  'create_appointment', 'create_invoice', 'request_order_cancellation', 'request_order_return',
  'create_payment_session', 'request_refund', 'add_to_favorites', 'remove_from_favorites',
  'update_my_preferences', 'create_support_ticket', 'update_product_stock',
  'update_service_availability', 'manage_booking_request', 'run_agent_self_test',
]);

const CONFIRM_TOOLS = new Set([
  'create_booking', 'confirm_order', 'create_accommodation_booking', 'create_restaurant_booking',
  'create_guide_booking', 'book_tourist_activity', 'create_service_booking', 'reserve_event_tickets',
  'create_transport_booking', 'confirm_multi_booking', 'create_appointment', 'create_invoice',
  'cancel_booking', 'cancel_trip', 'cancel_event_booking', 'clear_cart', 'checkout_mixed_cart',
  'create_payment_session', 'request_refund', 'hold_multi_booking', 'cancel_restaurant_booking',
  'cancel_guide_booking', 'cancel_transport_booking', 'manage_booking_request',
]);

const CALENDAR_TYPES = new Set(['restaurant', 'guide', 'transport']);

/* Ressources & calendrier */

interface ResourceInfo {
  type: string; id: number; title: string; price: number; currency: string;
  providerId: number | null; capacity: number | null; city: string | null;
  propertyId: number | null; slotMinutes: number; raw: Record<string, unknown>;
}

interface CartViewResult {
  ok: boolean;
  cart_id?: number;
  currency: string;
  coupon_code?: string | null;
  items: Record<string, unknown>[];
  subtotal: number;
  total: number;
  reservations_pending: number;
  error?: string;
}

function nightsBetween(a: string, b: string): number {
  const t1 = new Date(a).getTime();
  const t2 = new Date(b).getTime();
  if (!Number.isFinite(t1) || !Number.isFinite(t2) || t2 <= t1) return 0;
  return Math.round((t2 - t1) / 86400000);
}

function hhmmToMinutes(v: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(v || '');
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

const minutesToHhmm = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

async function loadResource(admin: any, type: string, id: number): Promise<ResourceInfo | null> {
  if (!id) return null;

  if (type === 'accommodation') {
    const { data } = await admin.from('hebergement_properties')
      .select('id, merchant_id, name, city, price, currency, capacity')
      .eq('id', id).maybeSingle();
    if (!data) return null;
    return {
      type, id, title: String(data.name || `Hebergement #${id}`),
      price: n0(data.price), currency: String(data.currency || 'MAD'),
      providerId: data.merchant_id != null ? Number(data.merchant_id) : null,
      capacity: data.capacity != null ? Number(data.capacity) : null,
      city: data.city ? String(data.city) : null, propertyId: id, slotMinutes: 1440, raw: data,
    };
  }

  if (type === 'room') {
    const { data } = await admin.from('hebergement_units')
      .select('id, property_id, merchant_id, name, capacity, price').eq('id', id).maybeSingle();
    if (!data) return null;
    const propertyId = data.property_id != null ? Number(data.property_id) : null;
    let currency = 'MAD';
    let city: string | null = null;
    let price = n0(data.price);
    if (propertyId) {
      const { data: prop } = await admin.from('hebergement_properties').select('price, currency, city').eq('id', propertyId).maybeSingle();
      if (prop) {
        currency = String(prop.currency || 'MAD');
        city = prop.city ? String(prop.city) : null;
        if (!price) price = n0(prop.price);
      }
    }
    return {
      type, id, title: String(data.name || `Chambre #${id}`), price, currency,
      providerId: data.merchant_id != null ? Number(data.merchant_id) : null,
      capacity: data.capacity != null ? Number(data.capacity) : null,
      city, propertyId, slotMinutes: 1440, raw: data,
    };
  }

  if (type === 'service' || type === 'activity') {
    const { data } = await admin.from('services').select('id, titre, prix, idvendeur, ville, description').eq('id', id).maybeSingle();
    if (!data) return null;
    return {
      type, id, title: String(data.titre || `Service #${id}`), price: n0(data.prix), currency: 'MAD',
      providerId: data.idvendeur != null ? Number(data.idvendeur) : null,
      capacity: null, city: data.ville ? String(data.ville) : null, propertyId: null,
      slotMinutes: 60, raw: data,
    };
  }

  if (type === 'event') {
    const { data } = await admin.from('events')
      .select('id, title, price, currency, capacity, id_user, location, start_datetime, status')
      .eq('id', id).maybeSingle();
    if (!data) return null;
    return {
      type, id, title: String(data.title || `Evenement #${id}`), price: n0(data.price),
      currency: String(data.currency || 'MAD'),
      providerId: data.id_user != null ? Number(data.id_user) : null,
      capacity: data.capacity != null ? Number(data.capacity) : null,
      city: data.location ? String(data.location) : null, propertyId: null,
      slotMinutes: 1440, raw: data,
    };
  }

  if (CALENDAR_TYPES.has(type)) {
    const { data } = await admin.from('core_resource_profiles').select('*').eq('id', id).eq('resource_type', type).maybeSingle();
    if (!data) return null;
    return {
      type, id, title: String(data.name || `${type} #${id}`), price: n0(data.price),
      currency: String(data.currency || 'MAD'),
      providerId: data.owner_id != null ? Number(data.owner_id) : null,
      capacity: data.capacity != null ? Number(data.capacity) : null,
      city: data.city ? String(data.city) : null, propertyId: null,
      slotMinutes: data.slot_minutes != null ? Number(data.slot_minutes) : 60, raw: data,
    };
  }

  return null;
}

const unsupported = (type: string): string => `Aucune source de disponibilite verifiee n'est connectee pour « ${type} ».`;

async function loadWindows(admin: any, type: string, id: number) {
  const { data } = await admin.from('core_resource_slots')
    .select('day_of_week, start_time, end_time, capacity')
    .eq('resource_type', type).eq('resource_id', id)
    .order('day_of_week', { ascending: true });
  return (data || []) as Record<string, unknown>[];
}

async function isClosed(admin: any, type: string, id: number, date: string): Promise<boolean> {
  const { data } = await admin.from('core_resource_closures')
    .select('date_from, date_to').eq('resource_type', type).eq('resource_id', id);
  return ((data || []) as Record<string, unknown>[]).some((c) => {
    const from = String(c.date_from || '');
    const to = String(c.date_to || c.date_from || '');
    return date >= from && date <= to;
  });
}

async function calendarWindows(admin: any, type: string, id: number, date: string, slotMinutes: number) {
  const resource = await loadResource(admin, type, id);
  if (!resource) return { ok: false, reason: unsupported(type), windows: [] as string[] };
  if (await isClosed(admin, type, id, date)) return { ok: true, windows: [] as string[], reason: 'Fermeture exceptionnelle ce jour.' };
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
  const forDay = (await loadWindows(admin, type, id)).filter((r) => Number(r.day_of_week) === dow);
  if (forDay.length === 0) return { ok: true, windows: [] as string[], reason: 'Aucun creneau d ouverture declare pour ce jour.' };
  const step = slotMinutes > 0 ? slotMinutes : 60;
  const out: string[] = [];
  forDay.forEach((r) => {
    const start = hhmmToMinutes(String(r.start_time || ''));
    const end = hhmmToMinutes(String(r.end_time || ''));
    if (start < 0 || end < 0 || end <= start) return;
    for (let m = start; m + step <= end; m += step) out.push(minutesToHhmm(m));
  });
  return { ok: true, windows: out, reason: '' };
}

interface AvailabilityResult {
  ok: boolean; available: boolean | null; reliable: boolean; source: string;
  reason?: string; details?: Record<string, unknown>;
}

async function checkAvailability(admin: any, params: Record<string, unknown>): Promise<AvailabilityResult> {
  const type = str(params.resource_type || params.resourceType) || 'accommodation';
  const id = n0(params.resource_id || params.accommodation_id || params.restaurant_id || params.guide_id || params.transport_id);
  const resource = await loadResource(admin, type, id);
  if (!resource) return { ok: false, available: null, reliable: false, source: 'aucune', reason: unsupported(type) };

  try {
    if (type === 'accommodation' || type === 'room') {
      const checkIn = str(params.check_in || params.checkIn);
      const checkOut = str(params.check_out || params.checkOut);
      if (!checkIn || !checkOut) return { ok: true, available: null, reliable: false, source: 'hebergement_reservations', reason: 'Dates d arrivee et de depart requises.' };
      if (nightsBetween(checkIn, checkOut) <= 0) return { ok: true, available: false, reliable: true, source: 'hebergement_reservations', reason: 'La date de depart doit suivre l arrivee.' };
      let query = admin.from('hebergement_reservations')
        .select('id, status')
        .eq('property_id', resource.propertyId || id)
        .lt('check_in', checkOut).gt('check_out', checkIn);
      if (type === 'room') query = query.eq('unit_id', id);
      const { data: booked } = await query;
      const active = ((booked || []) as Record<string, unknown>[]).filter((b) => {
        const s = String(b.status || '').toLowerCase();
        return !['cancelled', 'canceled', 'refused', 'expired'].includes(s);
      });
      const guests = num(params.guests || params.party_size);
      const capacityOk = !resource.capacity || !guests || guests <= resource.capacity;
      const available = active.length === 0 && capacityOk;
      return {
        ok: true, available, reliable: true, source: 'hebergement_reservations',
        reason: available ? 'Disponible sur cette plage.' : capacityOk ? 'Deja reserve sur cette plage.' : `Capacite maximale : ${resource.capacity}.`,
        details: { conflicts: active.length, nights: nightsBetween(checkIn, checkOut), capacity: resource.capacity },
      };
    }

    if (type === 'service' || type === 'activity') {
      let serviceIds: number[] = [id];
      if (type === 'activity') {
        const { data: acts } = await admin.from('booking_services').select('id').eq('owner', resource.providerId || 0);
        serviceIds = ((acts || []) as Record<string, unknown>[]).map((a) => Number(a.id));
      }
      if (serviceIds.length === 0) return { ok: true, available: null, reliable: false, source: 'booking_availabilities', reason: 'Aucun calendrier de service connecte.' };
      const { data: windows } = await admin.from('booking_availabilities')
        .select('id, day_of_week, start_time, end_time').in('service_id', serviceIds);
      const date = str(params.date);
      let bookedCount = 0;
      if (date) {
        const { data: appts } = await admin.from('booking_appointments').select('id, status').in('service_id', serviceIds).eq('date', date);
        bookedCount = ((appts || []) as Record<string, unknown>[]).filter((a) => {
          const s = String(a.status || '').toLowerCase();
          return !['cancelled', 'canceled', 'refused'].includes(s);
        }).length;
      }
      const open = (windows || []).length > 0;
      return {
        ok: true, available: open, reliable: open, source: 'booking_availabilities',
        reason: open ? 'Creneaux d ouverture disponibles.' : 'Aucun creneau d ouverture declare pour ce service.',
        details: { booked: bookedCount, date: date || null },
      };
    }

    if (type === 'event') {
      const seats = n0(params.party_size || params.guests || params.seats || params.quantity) || 1;
      const { data: regs } = await admin.from('event_registrations').select('id, seats, status').eq('event_id', id);
      const taken = ((regs || []) as Record<string, unknown>[]).reduce((sum, r) => {
        const s = String(r.status || '').toLowerCase();
        if (['cancelled', 'canceled', 'refused'].includes(s)) return sum;
        return sum + (num(r.seats) ?? 1);
      }, 0);
      const capacity = resource.capacity || 0;
      const remaining = capacity > 0 ? Math.max(0, capacity - taken) : null;
      return {
        ok: true, available: remaining == null ? null : remaining >= seats, reliable: remaining != null,
        source: 'event_registrations',
        reason: remaining == null ? 'Capacite non declaree.' : remaining >= seats ? `${remaining} place(s) restante(s).` : `Places insuffisantes (${remaining}).`,
        details: { capacity: capacity || null, taken, remaining, requested: seats },
      };
    }

    if (CALENDAR_TYPES.has(type)) {
      const date = str(params.date);
      if (!date) return { ok: true, available: null, reliable: false, source: 'core_resource_slots', reason: 'Date requise.' };
      const party = n0(params.party_size || params.guests || params.participants) || 1;
      if (resource.capacity && party > resource.capacity) {
        return { ok: true, available: false, reliable: true, source: 'core_resource_slots', reason: `Capacite maximale : ${resource.capacity} personne(s).` };
      }
      const cal = await calendarWindows(admin, type, id, date, resource.slotMinutes);
      if (!cal.ok || cal.windows.length === 0) {
        return { ok: true, available: false, reliable: !!cal.ok, source: 'core_resource_slots', reason: cal.reason || 'Ferme ce jour.' };
      }
      const { data: existing } = await admin.from('core_resource_bookings')
        .select('booking_time, party_size, status')
        .eq('resource_type', type).eq('resource_id', id).eq('booking_date', date);
      const used = ((existing || []) as Record<string, unknown>[]).filter((b) => {
        const s = String(b.status || '').toLowerCase();
        return !['cancelled', 'canceled', 'refused', 'expired'].includes(s);
      });
      const capacity = resource.capacity || 1;
      const free = cal.windows.filter((w) => {
        const load = used.filter((b) => String(b.booking_time || '').slice(0, 5) === w).reduce((s, b) => s + (num(b.party_size) ?? 1), 0);
        return load + party <= capacity;
      });
      const wanted = str(params.time).slice(0, 5);
      if (wanted) {
        const ok = free.includes(wanted);
        return {
          ok: true, available: ok, reliable: true, source: 'core_resource_slots',
          reason: ok ? `Creneau ${wanted} disponible.` : `Creneau ${wanted} indisponible.`,
          details: { date, time: wanted, available_slots: free, capacity },
        };
      }
      return {
        ok: true, available: free.length > 0, reliable: true, source: 'core_resource_slots',
        reason: free.length > 0 ? `${free.length} creneau(x) disponible(s).` : 'Plus aucun creneau disponible ce jour.',
        details: { date, available_slots: free, capacity },
      };
    }

    return { ok: false, available: null, reliable: false, source: 'aucune', reason: unsupported(type) };
  } catch (e) {
    return { ok: false, available: null, reliable: false, source: 'erreur', reason: e instanceof Error ? e.message : 'Verification impossible.' };
  }
}

async function quoteResource(admin: any, params: Record<string, unknown>) {
  const type = str(params.resource_type || params.resourceType) || 'accommodation';
  const id = n0(params.resource_id || params.accommodation_id || params.restaurant_id || params.guide_id || params.transport_id || params.event_id);
  const resource = await loadResource(admin, type, id);
  if (!resource) return { ok: false as const, error: unsupported(type) };
  if (!(resource.price > 0)) return { ok: false as const, error: 'Aucun tarif publie pour cette ressource : devis impossible.' };

  const lines: { label: string; amount: number }[] = [];
  const conditions: string[] = [];

  if (type === 'accommodation' || type === 'room') {
    const nights = nightsBetween(str(params.check_in), str(params.check_out));
    if (nights <= 0) return { ok: false as const, error: 'Dates invalides : la date de depart doit suivre l arrivee.' };
    const subtotal = round2(resource.price * nights);
    lines.push({ label: `${resource.title} · ${nights} nuit(s) x ${resource.price} ${resource.currency}`, amount: subtotal });
    const fees = round2(n0(params.fees));
    if (fees > 0) lines.push({ label: 'Frais de service', amount: fees });
    conditions.push('Annulation gratuite jusqu a 48 h avant l arrivee.', 'Entre 48 h et 24 h : 50 % retenus.', 'Moins de 24 h : premiere nuit due.');
    return { ok: true as const, reliable: true, currency: resource.currency, nights, total: round2(subtotal + fees), lines, conditions, resource };
  }

  if (type === 'event') {
    const seats = n0(params.party_size || params.seats || params.guests || params.quantity) || 1;
    lines.push({ label: `${resource.title} · ${seats} place(s) x ${resource.price} ${resource.currency}`, amount: round2(resource.price * seats) });
    conditions.push('Annulation gratuite jusqu a 72 h avant l evenement.');
    return { ok: true as const, reliable: true, currency: resource.currency, total: round2(resource.price * seats), lines, conditions, resource };
  }

  if (type === 'restaurant') {
    const party = n0(params.party_size || params.guests) || 2;
    lines.push({ label: `${resource.title} · ${party} couvert(s) x ${resource.price} ${resource.currency} (menu indicatif)`, amount: round2(resource.price * party) });
    conditions.push('Table maintenue 15 minutes apres l heure reservee.', 'Annulation gratuite jusqu a 3 h avant.');
    return { ok: true as const, reliable: true, currency: resource.currency, total: round2(resource.price * party), lines, conditions, resource };
  }

  if (type === 'guide' || type === 'transport') {
    const qty = n0(params.quantity) || 1;
    lines.push({ label: `${resource.title} x ${qty}`, amount: round2(resource.price * qty) });
    conditions.push('Annulation gratuite jusqu a 24 h avant la prestation.');
    return { ok: true as const, reliable: true, currency: resource.currency, total: round2(resource.price * qty), lines, conditions, resource };
  }

  const qty = n0(params.quantity) || 1;
  lines.push({ label: `${resource.title} x ${qty}`, amount: round2(resource.price * qty) });
  conditions.push('Conditions d annulation a confirmer avec le prestataire.');
  return { ok: true as const, reliable: true, currency: resource.currency, total: round2(resource.price * qty), lines, conditions, resource };
}

/* Intentions de reservation */

async function createIntent(admin: any, ctx: Ctx, params: Record<string, unknown>) {
  if (!ctx.userId) return { ok: false as const, error: 'Authentification requise.' };
  const type = str(params.resource_type || params.resourceType) || 'accommodation';
  const quote = await quoteResource(admin, params);
  if (!quote.ok) return { ok: false as const, error: quote.error };
  const id = n0(params.resource_id || params.accommodation_id || params.restaurant_id || params.guide_id || params.transport_id || params.event_id);
  const ref = randomRef('bk');
  const { data, error } = await admin.from('core_booking_intents').insert({
    tenant_id: ctx.tenantId,
    organization_id: ctx.organizationId,
    user_id: ctx.userId,
    intent_ref: ref,
    resource_type: type,
    resource_id: id,
    provider_id: quote.resource.providerId,
    status: 'draft',
    currency: quote.currency,
    total: quote.total,
    quote,
    conditions: { cancellation: quote.conditions },
    payload: {
      unit_id: num(params.unit_id),
      check_in: str(params.check_in) || null,
      check_out: str(params.check_out) || null,
      date: str(params.date) || null,
      time: str(params.time) || null,
      guests: num(params.guests || params.party_size || params.participants),
      quantity: num(params.quantity),
      ...(params.details && typeof params.details === 'object' ? (params.details as Record<string, unknown>) : {}),
    },
    source: str(params.source) || 'zifek_ai',
  }).select('id').maybeSingle();
  if (error) return { ok: false as const, error: error.message };
  return { ok: true as const, intentRef: ref, intentId: data?.id != null ? Number(data.id) : null, quote };
}

async function loadIntent(admin: any, ref: string) {
  if (!ref) return null;
  const { data } = await admin.from('core_booking_intents').select('*')
    .or(`intent_ref.eq.${ref},confirmed_entity_id.eq.${ref}`).maybeSingle();
  return (data || null) as Record<string, unknown> | null;
}

async function confirmIntent(admin: any, ctx: Ctx, ref: string, opts: Record<string, unknown>) {
  const intent = await loadIntent(admin, ref);
  if (!intent) return { ok: false as const, error: 'Intention de reservation introuvable.' };
  if (Number(intent.user_id) !== Number(ctx.userId)) return { ok: false as const, error: 'Acces refuse.' };
  if (intent.status === 'confirmed') return { ok: true as const, duplicate: true, intentRef: ref, status: 'confirmed', bookingRef: intent.confirmed_entity_id };
  if (intent.status === 'cancelled') return { ok: false as const, error: 'Reservation annulee.' };

  const type = String(intent.resource_type || '');
  const ids = n0(intent.resource_id);
  const payload = (intent.payload || {}) as Record<string, unknown>;
  const quote = (intent.quote || {}) as Record<string, unknown>;
  const guestName = str(opts.guest_name || opts.guestName || opts.fullname) || str(payload.guest_name) || 'Client Zifek';
  const email = str(opts.email) || null;
  const phone = str(opts.phone) || null;

  const availability = await checkAvailability(admin, {
    resource_type: type, resource_id: ids,
    date: payload.date, time: payload.time,
    party_size: payload.guests, guests: payload.guests,
    check_in: payload.check_in, check_out: payload.check_out,
  });
  if (availability.available === false || availability.reliable === false) {
    return { ok: false as const, error: availability.reason || 'Disponibilite non verifiable : reservation refusee.' };
  }

  try {
    if (type === 'accommodation' || type === 'room') {
      const resource = await loadResource(admin, type, ids);
      const propertyId = type === 'room' ? Number(resource?.propertyId) : ids;
      const { data, error } = await admin.rpc('hebergement_create_reservation', {
        p_merchant_id: intent.provider_id ?? null,
        p_property_id: propertyId,
        p_unit_id: payload.unit_id != null ? Number(payload.unit_id) : null,
        p_customer_id: ctx.userId,
        p_guest_name: guestName,
        p_guest_email: email,
        p_guest_phone: phone,
        p_check_in: String(payload.check_in || ''),
        p_check_out: String(payload.check_out || ''),
        p_guests: n0(payload.guests) || 1,
        p_price_per_night: n0((quote.resource as Record<string, unknown> | undefined)?.price) || resource?.price || 0,
        p_discount: 0,
        p_fees: 0,
        p_currency: String(intent.currency || 'MAD'),
        p_source: 'zifek_ai',
        p_notes: str(opts.notes) || null,
      });
      if (error) throw error;
      const bookingRef = data != null ? String(data) : null;
      await admin.from('core_booking_intents').update({ status: 'confirmed', confirmed_entity_id: bookingRef, updated_at: new Date().toISOString() }).eq('id', intent.id);
      return { ok: true as const, intentRef: ref, status: 'confirmed', bookingRef };
    }

    if (type === 'event') {
      const seats = n0(payload.guests || payload.quantity) || 1;
      const { data, error } = await admin.from('event_registrations')
        .insert({ event_id: ids, merchant_id: intent.provider_id ?? null, fullname: guestName, email, phone, seats, note: str(opts.notes) || null, status: 'pending' })
        .select('id').maybeSingle();
      if (error) throw error;
      const bookingRef = data?.id != null ? String(data.id) : null;
      await admin.from('core_booking_intents').update({ status: 'pending_payment', confirmed_entity_id: bookingRef, updated_at: new Date().toISOString() }).eq('id', intent.id);
      return { ok: true as const, intentRef: ref, status: 'pending_payment', bookingRef };
    }

    if (type === 'service' || type === 'activity') {
      const { data, error } = await admin.from('booking_appointments')
        .insert({
          service_id: ids, fullname: guestName, email, phone,
          date: str(payload.date), time: str(payload.time),
          message: str(opts.notes) || null, status: 'pending',
        }).select('id').maybeSingle();
      if (error) throw error;
      const bookingRef = data?.id != null ? String(data.id) : null;
      await admin.from('core_booking_intents').update({ status: 'pending_confirmation', confirmed_entity_id: bookingRef, updated_at: new Date().toISOString() }).eq('id', intent.id);
      return { ok: true as const, intentRef: ref, status: 'pending_confirmation', bookingRef };
    }

    if (CALENDAR_TYPES.has(type)) {
      const resource = await loadResource(admin, type, ids);
      const bookingRef = randomRef('res');
      const { error } = await admin.from('core_resource_bookings').insert({
        tenant_id: ctx.tenantId, organization_id: ctx.organizationId, user_id: ctx.userId,
        resource_type: type, resource_id: ids, booking_ref: bookingRef,
        booking_date: str(payload.date), booking_time: str(payload.time) || null,
        party_size: n0(payload.guests) || 1,
        duration_minutes: resource?.slotMinutes ?? 60,
        guest_name: guestName, guest_email: email, guest_phone: phone,
        status: 'confirmed', amount: n0(intent.total),
        currency: String(intent.currency || 'MAD'),
        notes: str(opts.notes) || null, source: 'zifek_ai',
      });
      if (error) throw error;
      await admin.from('core_booking_intents').update({ status: 'confirmed', confirmed_entity_id: bookingRef, updated_at: new Date().toISOString() }).eq('id', intent.id);
      return { ok: true as const, intentRef: ref, status: 'confirmed', bookingRef };
    }

    return { ok: false as const, error: unsupported(type) };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Confirmation impossible.';
    await admin.from('core_booking_intents').update({ status: 'failed', error: message, updated_at: new Date().toISOString() }).eq('id', intent.id);
    return { ok: false as const, error: message };
  }
}

/* Sejours multiples */

const TYPE_LABEL: Record<string, string> = {
  accommodation: 'Hebergement', room: 'Chambre', service: 'Service', event: 'Evenement',
  restaurant: 'Restaurant', guide: 'Guide', activity: 'Activite', transport: 'Transport',
};

async function createTrip(admin: any, ctx: Ctx, params: Record<string, unknown>) {
  if (!ctx.userId) return { ok: false as const, error: 'Authentification requise pour organiser un sejour.', tripId: 0, tripRef: '', status: 'failed', total: 0, currency: 'MAD', steps: [] as Record<string, unknown>[] };
  const items = Array.isArray(params.items) ? (params.items as Record<string, unknown>[]).slice(0, 12) : [];
  if (items.length === 0) return { ok: false as const, error: 'Au moins une prestation est requise.', tripId: 0, tripRef: '', status: 'failed', total: 0, currency: 'MAD', steps: [] as Record<string, unknown>[] };
  const destination = str(params.destination) || 'Zifek';
  const idem = str(params.idempotency_key);
  if (idem) {
    const { data: existing } = await admin.from('core_trip_plans').select('id, trip_ref, status, total, currency').eq('idempotency_key', idem).maybeSingle();
    if (existing) {
      return { ok: true as const, duplicate: true, tripId: Number(existing.id), tripRef: String(existing.trip_ref), status: String(existing.status), total: n0(existing.total), currency: String(existing.currency || 'MAD'), steps: [] as Record<string, unknown>[], error: undefined };
    }
  }
  const tripRef = randomRef('trip');
  const { data: inserted, error: tripErr } = await admin.from('core_trip_plans').insert({
    tenant_id: ctx.tenantId, organization_id: ctx.organizationId, user_id: ctx.userId,
    trip_ref: tripRef, title: str(params.title) || `Sejour a ${destination}`,
    destination, start_date: str(params.start_date) || null, end_date: str(params.end_date) || null,
    travelers: n0(params.travelers) || 1, status: 'draft', currency: str(params.currency) || 'MAD',
    total: 0, notes: str(params.notes) || null, idempotency_key: idem || null,
  }).select('id').maybeSingle();
  if (tripErr || !inserted) return { ok: false as const, error: tripErr?.message || 'Creation du sejour impossible.', tripId: 0, tripRef: '', status: 'failed', total: 0, currency: 'MAD', steps: [] as Record<string, unknown>[] };
  const tripId = Number(inserted.id);

  const steps: Record<string, unknown>[] = [];
  let total = 0;
  let currency = str(params.currency) || 'MAD';

  for (const raw of items) {
    const type = str(raw.resource_type || raw.resourceType) || 'accommodation';
    const label = str(raw.label) || `${TYPE_LABEL[type] || type} #${n0(raw.resource_id || raw.resourceId)}`;
    const candidate = await createIntent(admin, ctx, {
      resource_type: type,
      resource_id: raw.resource_id ?? raw.resourceId,
      unit_id: raw.unit_id,
      check_in: raw.check_in, check_out: raw.check_out,
      date: raw.date, time: raw.time,
      guests: raw.guests ?? raw.quantity, quantity: raw.quantity,
      party_size: raw.guests,
      source: 'zifek_ai_trip',
    });
    const amount = candidate.ok ? candidate.quote.total : 0;
    if (candidate.ok) total += amount;
    await admin.from('core_trip_items').insert({
      trip_id: tripId, kind: type, resource_type: type,
      resource_id: n0(raw.resource_id ?? raw.resourceId),
      intent_id: candidate.ok ? candidate.intentId : null,
      status: candidate.ok ? 'draft' : 'failed', amount,
      currency: candidate.ok ? candidate.quote.currency : currency,
      summary: label, error: candidate.ok ? null : errOf(candidate),
    });
    steps.push({
      resource_type: type, resource_id: n0(raw.resource_id ?? raw.resourceId), label,
      ok: candidate.ok, status: candidate.ok ? 'quoted' : 'failed', amount,
      intent_ref: candidate.ok ? candidate.intentRef : null,
      error: candidate.ok ? undefined : errOf(candidate),
    });
    if (candidate.ok) currency = candidate.quote.currency;
  }

  const okCount = steps.filter((s) => s.ok).length;
  const status = okCount === steps.length ? 'quoted' : okCount > 0 ? 'partial' : 'failed';
  await admin.from('core_trip_plans').update({ total: round2(total), currency, status, plan: { steps }, updated_at: new Date().toISOString() }).eq('id', tripId);
  return {
    ok: status !== 'failed', tripId, tripRef, status, total: round2(total), currency, steps,
    error: status === 'failed' ? 'Aucune prestation n a pu etre preparee.' : undefined,
  };
}

async function loadTrip(admin: any, ctx: Ctx, ref: string) {
  const { data } = await admin.from('core_trip_plans').select('*').eq('trip_ref', ref).maybeSingle();
  if (!data) return null;
  if (Number(data.user_id) !== Number(ctx.userId)) return null;
  return data as Record<string, unknown>;
}

async function tripQuote(admin: any, ctx: Ctx, ref: string) {
  const trip = await loadTrip(admin, ctx, ref);
  if (!trip) return { ok: false as const, error: 'Sejour introuvable.', steps: [] as Record<string, unknown>[], total: 0, status: 'failed' };
  const { data: rows } = await admin.from('core_trip_items').select('*').eq('trip_id', trip.id).order('id', { ascending: true });
  const steps: Record<string, unknown>[] = [];
  let total = 0;
  for (const row of (rows || []) as Record<string, unknown>[]) {
    if (row.intent_id == null) {
      steps.push({ resource_type: row.resource_type, label: row.summary, ok: false, status: 'failed', amount: 0, error: row.error || 'Prestation non preparee.' });
      continue;
    }
    const { data: intent } = await admin.from('core_booking_intents').select('*').eq('id', row.intent_id).maybeSingle();
    if (!intent) {
      steps.push({ resource_type: row.resource_type, label: row.summary, ok: false, status: 'failed', amount: 0, error: 'Intention introuvable.' });
      continue;
    }
    const payload = (intent.payload || {}) as Record<string, unknown>;
    const quote = await quoteResource(admin, {
      resource_type: intent.resource_type, resource_id: intent.resource_id,
      check_in: payload.check_in, check_out: payload.check_out,
      date: payload.date, quantity: payload.quantity,
      party_size: payload.guests, guests: payload.guests,
    });
    const amount = quote.ok ? quote.total : 0;
    if (quote.ok) total += amount;
    await admin.from('core_trip_items').update({
      status: quote.ok ? 'quoted' : 'failed', amount,
      currency: quote.ok ? quote.currency : null,
      error: quote.ok ? null : (errOf(quote) || null),
    }).eq('id', row.id);
    steps.push({
      resource_type: intent.resource_type, resource_id: intent.resource_id, label: row.summary,
      ok: quote.ok, status: quote.ok ? 'quoted' : 'failed', amount,
      intent_ref: intent.intent_ref, error: quote.ok ? undefined : errOf(quote),
    });
  }
  const okCount = steps.filter((s) => s.ok).length;
  const status = okCount === steps.length ? 'quoted' : okCount > 0 ? 'partial' : 'failed';
  await admin.from('core_trip_plans').update({ total: round2(total), status, plan: { steps }, updated_at: new Date().toISOString() }).eq('id', trip.id);
  return { ok: okCount > 0, tripRef: ref, status, total: round2(total), currency: String(trip.currency || 'MAD'), steps, error: undefined };
}

async function tripHold(admin: any, ctx: Ctx, ref: string) {
  const trip = await loadTrip(admin, ctx, ref);
  if (!trip) return { ok: false as const, error: 'Sejour introuvable.', steps: [] as Record<string, unknown>[], status: 'failed' };
  const { data: rows } = await admin.from('core_trip_items').select('*').eq('trip_id', trip.id).order('id', { ascending: true });
  const steps: Record<string, unknown>[] = [];
  let held = 0;
  for (const row of (rows || []) as Record<string, unknown>[]) {
    if (row.intent_id == null) {
      steps.push({ label: row.summary, ok: false, status: 'failed', error: row.error || 'Non prepare.' });
      continue;
    }
    const { data: it } = await admin.from('core_booking_intents').select('*').eq('id', row.intent_id).maybeSingle();
    const payload = ((it?.payload || {}) as Record<string, unknown>);
    const availability = await checkAvailability(admin, {
      resource_type: it?.resource_type, resource_id: it?.resource_id,
      date: payload.date, time: payload.time,
      party_size: payload.guests, guests: payload.guests,
      check_in: payload.check_in, check_out: payload.check_out,
    });
    const expires = new Date(Date.now() + 15 * 60000).toISOString();
    const ok = availability.reliable && availability.available !== false;
    if (ok) {
      held += 1;
      await admin.from('core_booking_intents').update({ status: 'held', hold_expires_at: expires, updated_at: new Date().toISOString() }).eq('id', row.intent_id);
    }
    await admin.from('core_trip_items').update({ status: ok ? 'held' : 'failed', error: ok ? null : (availability.reason || null) }).eq('id', row.id);
    steps.push({ label: row.summary, ok, status: ok ? 'held' : 'failed', hold_expires_at: ok ? expires : null, error: ok ? undefined : availability.reason });
  }
  const total = (rows || []).length;
  const status = held === 0 ? 'failed' : held === total ? 'held' : 'partial';
  await admin.from('core_trip_plans').update({ status, plan: { steps }, updated_at: new Date().toISOString() }).eq('id', trip.id);
  return { ok: held > 0, tripRef: ref, status, steps, error: undefined };
}

async function tripConfirm(admin: any, ctx: Ctx, ref: string, opts: Record<string, unknown>) {
  const trip = await loadTrip(admin, ctx, ref);
  if (!trip) return { ok: false as const, error: 'Sejour introuvable.', steps: [] as Record<string, unknown>[], status: 'failed', total: 0, succeeded: [] as string[], failed: [] as string[], pending: [] as string[] };
  const { data: rows } = await admin.from('core_trip_items').select('*').eq('trip_id', trip.id).order('id', { ascending: true });
  const steps: Record<string, unknown>[] = [];
  let confirmed = 0;
  let total = 0;
  const succeeded: string[] = [];
  const failed: string[] = [];
  const pending: string[] = [];

  for (const row of (rows || []) as Record<string, unknown>[]) {
    if (row.intent_id == null) {
      failed.push(String(row.summary || ''));
      steps.push({ label: row.summary, ok: false, status: 'failed', error: row.error || 'Non prepare.' });
      continue;
    }
    const { data: intent } = await admin.from('core_booking_intents').select('intent_ref, total').eq('id', row.intent_id).maybeSingle();
    if (!intent?.intent_ref) {
      failed.push(String(row.summary || ''));
      steps.push({ label: row.summary, ok: false, status: 'failed', error: 'Reference introuvable.' });
      continue;
    }
    const res = await confirmIntent(admin, ctx, String(intent.intent_ref), opts);
    if (res.ok) {
      confirmed += 1;
      total += n0(intent.total);
      if (res.status === 'confirmed') succeeded.push(String(row.summary || ''));
      else pending.push(String(row.summary || ''));
    } else {
      failed.push(String(row.summary || ''));
    }
    await admin.from('core_trip_items').update({ status: res.ok ? String(res.status || 'confirmed') : 'failed', error: res.ok ? null : errOf(res) }).eq('id', row.id);
    steps.push({ label: row.summary, ok: res.ok, status: res.ok ? res.status : 'failed', booking_ref: res.ok ? res.bookingRef : null, error: res.ok ? undefined : errOf(res) });
  }

  const totalItems = (rows || []).length;
  const status = confirmed === 0 ? 'failed' : confirmed === totalItems ? 'confirmed' : 'partial';
  await admin.from('core_trip_plans').update({ status, total: round2(total), plan: { steps }, updated_at: new Date().toISOString() }).eq('id', trip.id);
  return {
    ok: confirmed > 0, tripRef: ref, status, total: round2(total), currency: String(trip.currency || 'MAD'),
    steps, succeeded, failed, pending, error: undefined,
    note: confirmed === totalItems ? 'Toutes les prestations sont traitees.' : 'Echec partiel : certaines prestations necessitent une action.',
  };
}

async function tripStatus(admin: any, ctx: Ctx, ref: string) {
  const trip = await loadTrip(admin, ctx, ref);
  if (!trip) return { ok: false as const, error: 'Sejour introuvable.', steps: [] as Record<string, unknown>[] };
  const { data: rows } = await admin.from('core_trip_items').select('*').eq('trip_id', trip.id).order('id', { ascending: true });
  return {
    ok: true, tripId: trip.id, tripRef: trip.trip_ref, status: trip.status,
    total: n0(trip.total), currency: String(trip.currency || 'MAD'), error: undefined,
    steps: ((rows || []) as Record<string, unknown>[]).map((r) => ({
      resource_type: r.resource_type, label: r.summary, status: r.status,
      amount: n0(r.amount), ok: r.status !== 'failed', error: r.error,
    })),
  };
}

async function tripCancel(admin: any, ctx: Ctx, ref: string) {
  const trip = await loadTrip(admin, ctx, ref);
  if (!trip) return { ok: false as const, error: 'Sejour introuvable.', steps: [] as Record<string, unknown>[] };
  const { data: rows } = await admin.from('core_trip_items').select('*').eq('trip_id', trip.id).order('id', { ascending: true });
  const steps: Record<string, unknown>[] = [];
  for (const row of (rows || []) as Record<string, unknown>[]) {
    if (row.intent_id == null) continue;
    const { data: intent } = await admin.from('core_booking_intents').select('*').eq('id', row.intent_id).maybeSingle();
    if (!intent) continue;
    if (intent.confirmed_entity_id) {
      const entityId = Number(intent.confirmed_entity_id);
      if (Number.isFinite(entityId)) {
        if (intent.resource_type === 'accommodation' || intent.resource_type === 'room') {
          await admin.from('hebergement_reservations').update({ status: 'cancelled' }).eq('id', entityId);
        } else if (intent.resource_type === 'event') {
          await admin.from('event_registrations').update({ status: 'cancelled' }).eq('id', entityId);
        } else if (intent.resource_type === 'service' || intent.resource_type === 'activity') {
          await admin.from('booking_appointments').update({ status: 'cancelled' }).eq('id', entityId);
        }
      }
      if (CALENDAR_TYPES.has(String(intent.resource_type))) {
        await admin.from('core_resource_bookings').update({ status: 'cancelled' }).eq('booking_ref', String(intent.confirmed_entity_id));
      }
    }
    await admin.from('core_booking_intents').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', intent.id);
    await admin.from('core_trip_items').update({ status: 'cancelled' }).eq('id', row.id);
    steps.push({ label: row.summary, ok: true, status: 'cancelled' });
  }
  await admin.from('core_trip_plans').update({ status: 'cancelled', plan: { steps }, updated_at: new Date().toISOString() }).eq('id', trip.id);
  return { ok: true, tripRef: ref, status: 'cancelled', steps, error: undefined };
}

/* Panier */

async function ensureCart(admin: any, ctx: Ctx) {
  if (!ctx.userId) return null;
  const { data: existing } = await admin.from('core_carts').select('id, currency, coupon_code').eq('user_id', ctx.userId).maybeSingle();
  if (existing) return existing as Record<string, unknown>;
  const { data } = await admin.from('core_carts')
    .insert({ tenant_id: ctx.tenantId, organization_id: ctx.organizationId, user_id: ctx.userId, currency: 'MAD' })
    .select('id, currency, coupon_code').maybeSingle();
  return (data || null) as Record<string, unknown> | null;
}

async function cartView(admin: any, ctx: Ctx): Promise<CartViewResult> {
  const empty: CartViewResult = { ok: false, items: [], subtotal: 0, total: 0, currency: 'MAD', reservations_pending: 0, error: 'Panier indisponible.' };
  const cart = await ensureCart(admin, ctx);
  if (!cart) return empty;
  const cartId = Number(cart.id);
  const { data } = await admin.from('core_cart_items').select('*').eq('cart_id', cartId).order('id', { ascending: true });
  const items = (data || []) as Record<string, unknown>[];
  const subtotal = round2(items.reduce((s, i) => s + n0(i.unit_price) * (n0(i.quantity) || 1), 0));
  return {
    ok: true,
    cart_id: cartId,
    currency: String(items[0]?.currency || cart.currency || 'MAD'),
    coupon_code: cart.coupon_code ? String(cart.coupon_code) : null,
    items: items.map((i) => ({
      id: i.id, kind: i.item_kind || 'product', product_id: i.product_id,
      ref_type: i.ref_type, ref_id: i.ref_id, name: i.name,
      unit_price: n0(i.unit_price), quantity: n0(i.quantity) || 1,
      currency: i.currency, booking_intent_id: i.booking_intent_id, metadata: i.metadata,
    })),
    subtotal,
    total: subtotal,
    reservations_pending: items.filter((i) => i.item_kind && i.item_kind !== 'product').length,
  };
}

async function addProduct(admin: any, ctx: Ctx, params: Record<string, unknown>): Promise<CartViewResult> {
  const productId = n0(params.product_id);
  const quantity = Math.max(1, n0(params.quantity) || 1);
  const missing = (msg: string): CartViewResult => ({ ok: false, items: [], subtotal: 0, total: 0, currency: 'MAD', reservations_pending: 0, error: msg });
  if (!productId) return missing('Validation : product_id est requis.');
  const { data: product } = await admin.from('product_items')
    .select('id, name, price, currency, stock, media, discount_enabled, discount_price, status, idcommerce, owner')
    .eq('id', productId).maybeSingle();
  if (!product) return missing('Produit introuvable.');
  if (String(product.status || 'active') !== 'active') return missing('Produit non publie.');
  const price = product.discount_enabled && product.discount_price != null ? n0(product.discount_price) : n0(product.price);
  if (product.stock != null && Number(product.stock) < quantity) {
    return missing(`Stock insuffisant (${product.stock} disponible(s)).`);
  }
  const cart = await ensureCart(admin, ctx);
  if (!cart) return missing('Panier indisponible.');
  const cartId = Number(cart.id);
  const variantId = num(params.variant_id);
  let q = admin.from('core_cart_items').select('id, quantity').eq('cart_id', cartId).eq('product_id', productId);
  q = variantId ? q.eq('variant_id', variantId) : q.is('variant_id', null);
  const { data: existing } = await q.maybeSingle();
  if (existing) {
    await admin.from('core_cart_items').update({ quantity: n0(existing.quantity) + quantity, unit_price: price }).eq('id', existing.id);
  } else {
    const media = Array.isArray(product.media) && product.media.length > 0 ? product.media[0] : null;
    await admin.from('core_cart_items').insert({
      cart_id: cartId, product_id: productId, variant_id: variantId,
      name: product.name, unit_price: price, quantity, currency: product.currency || 'MAD',
      merchant_id: product.idcommerce ?? product.owner ?? null,
      image_url: media && typeof media.url === 'string' ? media.url : null,
      item_kind: 'product',
    });
  }
  return cartView(admin, ctx);
}

async function addMixed(admin: any, ctx: Ctx, params: Record<string, unknown>): Promise<CartViewResult & { added: number; rejected: Record<string, unknown>[]; note?: string }> {
  if (!ctx.userId) return { ok: false, items: [], subtotal: 0, total: 0, currency: 'MAD', reservations_pending: 0, added: 0, rejected: [], error: 'Authentification requise.' };
  const items = Array.isArray(params.items) ? (params.items as Record<string, unknown>[]).slice(0, 20) : [];
  if (items.length === 0) return { ok: false, items: [], subtotal: 0, total: 0, currency: 'MAD', reservations_pending: 0, added: 0, rejected: [], error: 'Validation : items est requis.' };
  const cart = await ensureCart(admin, ctx);
  if (!cart) return { ok: false, items: [], subtotal: 0, total: 0, currency: 'MAD', reservations_pending: 0, added: 0, rejected: [], error: 'Panier indisponible.' };
  const cartId = Number(cart.id);

  const rejected: Record<string, unknown>[] = [];
  let added = 0;

  for (const item of items) {
    const kind = str(item.kind) || 'product';
    if (kind === 'product') {
      const res = await addProduct(admin, ctx, item);
      if (res.ok) added += 1; else rejected.push({ item, error: res.error });
      continue;
    }
    const candidate = await createIntent(admin, ctx, {
      resource_type: item.resource_type || kind,
      resource_id: item.resource_id,
      date: item.date, time: item.time,
      check_in: item.check_in, check_out: item.check_out,
      party_size: item.party_size || item.guests,
      guests: item.guests, quantity: item.quantity,
      source: 'zifek_ai_cart',
    });
    if (!candidate.ok) { rejected.push({ item, error: candidate.error }); continue; }

    await admin.from('core_cart_items').insert({
      cart_id: cartId,
      product_id: null,
      name: str(item.label) || `${TYPE_LABEL[String(item.resource_type)] || item.resource_type} #${n0(item.resource_id)}`,
      unit_price: candidate.quote.total,
      quantity: 1,
      currency: candidate.quote.currency,
      item_kind: kind === 'reservation' ? 'reservation' : kind,
      ref_type: str(item.resource_type) || null,
      ref_id: n0(item.resource_id),
      booking_intent_id: candidate.intentId,
      metadata: { date: item.date || null, time: item.time || null, intent_ref: candidate.intentRef },
    });
    added += 1;
  }

  const view = await cartView(admin, ctx);
  return { ...view, added, rejected, note: 'L ajout au panier n est pas une reservation confirmee : la confirmation est demandee separement.' };
}

async function removeMixed(admin: any, ctx: Ctx, params: Record<string, unknown>): Promise<CartViewResult> {
  const itemId = n0(params.item_id);
  const base: CartViewResult = { ok: false, items: [], subtotal: 0, total: 0, currency: 'MAD', reservations_pending: 0 };
  if (!itemId) return { ...base, error: 'Validation : item_id est requis.' };
  const cart = await ensureCart(admin, ctx);
  if (!cart) return { ...base, error: 'Panier indisponible.' };
  const cartId = Number(cart.id);
  const { data: row } = await admin.from('core_cart_items').select('id, booking_intent_id').eq('id', itemId).eq('cart_id', cartId).maybeSingle();
  if (!row) return { ...base, error: 'Ligne introuvable.' };
  if (row.booking_intent_id) {
    await admin.from('core_booking_intents').update({ status: 'cancelled', updated_at: new Date().toISOString() }).eq('id', row.booking_intent_id).eq('status', 'draft');
  }
  await admin.from('core_cart_items').delete().eq('id', itemId);
  return cartView(admin, ctx);
}

/* Paiements */

async function checkoutSummary(admin: any, ctx: Ctx) {
  const view = await cartView(admin, ctx);
  return {
    ok: view.ok, currency: view.currency,
    subtotal: view.subtotal, total: view.total, items: view.items,
    reservations_pending: view.reservations_pending,
    shipping: 0, fee: 0,
    note: 'Aucun transporteur externe connecte : retrait / prestation sur place, sans frais.',
  };
}

async function createPaymentSession(admin: any, ctx: Ctx, params: Record<string, unknown>) {
  if (!ctx.userId) return { ok: false as const, error: 'Authentification requise.' };
  const summary = await checkoutSummary(admin, ctx);
  const amount = summary.total;
  if (!(amount > 0)) return { ok: false as const, error: 'Aucun montant a payer : le panier est vide.' };
  const sessionRef = randomRef('pay');
  const cart = await ensureCart(admin, ctx);
  const { data, error } = await admin.from('core_payment_sessions').insert({
    tenant_id: ctx.tenantId, organization_id: ctx.organizationId, user_id: ctx.userId,
    session_ref: sessionRef, purpose: str(params.purpose) || 'cart',
    cart_id: cart ? Number(cart.id) : null,
    trip_ref: str(params.trip_ref) || null,
    amount, currency: summary.currency,
    provider: str(params.provider) || 'zifek_wallet',
    status: 'pending',
    summary: { lines: summary.items.map((i) => ({ label: i.name, amount: round2(n0(i.unit_price) * n0(i.quantity)) })) },
  }).select('id, session_ref, amount, currency, status, provider').maybeSingle();
  if (error) return { ok: false as const, error: error.message };
  return {
    ok: true as const, ...data,
    note: 'Session de paiement creee. Aucune donnee bancaire ne transite par l agent : le reglement se fait dans le systeme de paiement securise Zifek.',
  };
}

async function paymentStatus(admin: any, ctx: Ctx, ref: string) {
  if (!ref) return { ok: false as const, error: 'session_ref requis.' };
  const { data } = await admin.from('core_payment_sessions').select('*').eq('session_ref', ref).eq('user_id', ctx.userId || 0).maybeSingle();
  if (!data) return { ok: false as const, error: 'Session introuvable.' };
  return { ok: true as const, ...data };
}

/* Recherche */

async function searchBusinesses(admin: any, params: Record<string, unknown>) {
  const q = str(params.q || params.query);
  const city = str(params.city);
  let query = admin.from('core_business_profiles')
    .select('id, name, slug, logo, description, category, city, country, phone, whatsapp, website, rating, review_count, verification_level')
    .eq('is_public', true)
    .limit(Math.min(n0(params.limit) || 20, 50));
  if (q) query = query.or(`name.ilike.%${q}%,description.ilike.%${q}%,category.ilike.%${q}%`);
  if (city) query = query.ilike('city', `%${city}%`);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function searchProducts(admin: any, params: Record<string, unknown>) {
  const q = str(params.q || params.query);
  const city = str(params.city);
  let query = admin.from('product_items')
    .select('id, name, description, price, currency, stock, media, ville, category_id, idcommerce, discount_enabled, discount_price, product_type')
    .eq('status', 'active')
    .limit(Math.min(n0(params.limit) || 20, 50));
  if (q) query = query.or(`name.ilike.%${q}%,description.ilike.%${q}%`);
  if (city) query = query.ilike('ville', `%${city}%`);
  const category = num(params.category);
  if (category) query = query.eq('category_id', category);
  const min = num(params.min_price);
  const max = num(params.max_price);
  if (min != null) query = query.gte('price', min);
  if (max != null) query = query.lte('price', max);
  if (params.in_stock === true) query = query.gt('stock', 0);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function searchServices(admin: any, params: Record<string, unknown>) {
  const q = str(params.q || params.query);
  const city = str(params.city);
  let query = admin.from('services')
    .select('id, titre, description, prix, ville, product_image, idvendeur, categorieservices')
    .limit(Math.min(n0(params.limit) || 20, 50));
  if (q) query = query.or(`titre.ilike.%${q}%,description.ilike.%${q}%`);
  if (city) query = query.ilike('ville', `%${city}%`);
  const max = num(params.max_price);
  if (max != null) query = query.lte('prix', max);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function searchAccommodations(admin: any, params: Record<string, unknown>) {
  const q = str(params.q || params.query);
  const city = str(params.city);
  let query = admin.from('hebergement_properties')
    .select('id, merchant_id, name, type, description, city, region, country, capacity, price, currency, cover_image, status, published, latitude, longitude')
    .eq('published', true)
    .limit(Math.min(n0(params.limit) || 20, 50));
  if (q) query = query.or(`name.ilike.%${q}%,description.ilike.%${q}%,city.ilike.%${q}%`);
  if (city) query = query.ilike('city', `%${city}%`);
  const guests = num(params.guests);
  if (guests != null) query = query.gte('capacity', guests);
  const max = num(params.max_price);
  if (max != null) query = query.lte('price', max);
  const type = str(params.type);
  if (type) query = query.eq('type', type);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function searchEvents(admin: any, params: Record<string, unknown>) {
  const q = str(params.q || params.query);
  let query = admin.from('events')
    .select('id, title, description, start_datetime, end_datetime, capacity, price, currency, location, status, registration_open, id_user')
    .limit(Math.min(n0(params.limit) || 20, 50));
  if (q) query = query.or(`title.ilike.%${q}%,description.ilike.%${q}%,location.ilike.%${q}%`);
  const city = str(params.city);
  if (city) query = query.ilike('location', `%${city}%`);
  const from = str(params.date_from || params.date);
  if (from) query = query.gte('start_datetime', from);
  const to = str(params.date_to);
  if (to) query = query.lte('start_datetime', to);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function searchResources(admin: any, type: string, params: Record<string, unknown>) {
  const q = str(params.q || params.query);
  const city = str(params.city);
  let query = admin.from('core_resource_profiles')
    .select('id, resource_type, name, description, city, region, country, address, latitude, longitude, phone, cuisine, languages, vehicle_type, price, currency, capacity, slot_minutes, cover_image')
    .eq('resource_type', type)
    .eq('published', true)
    .limit(Math.min(n0(params.limit) || 20, 50));
  if (q) query = query.or(`name.ilike.%${q}%,description.ilike.%${q}%,city.ilike.%${q}%`);
  if (city) query = query.ilike('city', `%${city}%`);
  const max = num(params.max_price);
  if (max != null) query = query.lte('price', max);
  if (type === 'restaurant' && str(params.cuisine)) query = query.ilike('cuisine', `%${str(params.cuisine)}%`);
  if (type === 'guide' && str(params.destination)) query = query.ilike('city', `%${str(params.destination)}%`);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

async function searchAll(admin: any, params: Record<string, unknown>) {
  const [businesses, products, services, accommodations, events, restaurants, guides] = await Promise.all([
    searchBusinesses(admin, { ...params, limit: 10 }).catch(() => []),
    searchProducts(admin, { ...params, limit: 10 }).catch(() => []),
    searchServices(admin, { ...params, limit: 10 }).catch(() => []),
    searchAccommodations(admin, { ...params, limit: 10 }).catch(() => []),
    searchEvents(admin, { ...params, limit: 10 }).catch(() => []),
    searchResources(admin, 'restaurant', { ...params, limit: 10 }).catch(() => []),
    searchResources(admin, 'guide', { ...params, limit: 10 }).catch(() => []),
  ]);
  return [
    ...(businesses as Record<string, unknown>[]).map((r) => ({ type: 'business', ...r })),
    ...(products as Record<string, unknown>[]).map((r) => ({ type: 'product', ...r })),
    ...(services as Record<string, unknown>[]).map((r) => ({ type: 'service', ...r })),
    ...(accommodations as Record<string, unknown>[]).map((r) => ({ type: 'accommodation', ...r })),
    ...(events as Record<string, unknown>[]).map((r) => ({ type: 'event', ...r })),
    ...(restaurants as Record<string, unknown>[]).map((r) => ({ type: 'restaurant', ...r })),
    ...(guides as Record<string, unknown>[]).map((r) => ({ type: 'guide', ...r })),
  ];
}

function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function searchNearby(admin: any, params: Record<string, unknown>) {
  const lat = num(params.latitude);
  const lon = num(params.longitude);
  if (lat == null || lon == null) throw new Error('Validation : latitude et longitude sont requis.');
  const radius = num(params.radius_km) ?? 10;
  const type = str(params.type);
  const limit = Math.min(n0(params.limit) || 20, 50);
  const results: Record<string, unknown>[] = [];

  if (!type || type === 'accommodation') {
    const { data } = await admin.from('hebergement_properties')
      .select('id, name, city, price, currency, latitude, longitude, cover_image, capacity')
      .eq('published', true)
      .not('latitude', 'is', null).not('longitude', 'is', null).limit(200);
    ((data || []) as Record<string, unknown>[]).forEach((r) => {
      const d = distanceKm(lat, lon, n0(r.latitude), n0(r.longitude));
      if (d <= radius) results.push({ type: 'accommodation', distance_km: round2(d), ...r });
    });
  }

  const resourceTypes = type && type !== 'accommodation' ? [type] : ['restaurant', 'guide', 'transport'];
  const { data: profiles } = await admin.from('core_resource_profiles')
    .select('id, resource_type, name, city, price, currency, latitude, longitude, cover_image, capacity')
    .eq('published', true).in('resource_type', resourceTypes)
    .not('latitude', 'is', null).not('longitude', 'is', null).limit(300);
  ((profiles || []) as Record<string, unknown>[]).forEach((r) => {
    const d = distanceKm(lat, lon, n0(r.latitude), n0(r.longitude));
    if (d <= radius) results.push({ type: String(r.resource_type), distance_km: round2(d), ...r });
  });

  results.sort((a, b) => n0(a.distance_km) - n0(b.distance_km));
  return results.slice(0, limit);
}

async function recommendations(admin: any, ctx: Ctx, params: Record<string, unknown>) {
  if (!ctx.userId) return [];
  const { data: favs } = await admin.from('core_favorites').select('entity_type, entity_id, label, metadata').eq('user_id', ctx.userId).limit(100);
  const list = (favs || []) as Record<string, unknown>[];
  const favKeys = new Set(list.map((f) => `${f.entity_type}:${f.entity_id}`));
  const limit = Math.min(n0(params.limit) || 12, 30);
  const cities = new Set<string>();
  list.forEach((f) => {
    const meta = (f.metadata || {}) as Record<string, unknown>;
    if (meta.city) cities.add(String(meta.city));
  });

  const wantedCity = str(params.city) || [...cities][0] || '';
  const wantedType = str(params.type);
  const out: Record<string, unknown>[] = [];
  const pushAll = (rows: Record<string, unknown>[], type: string) => {
    rows.forEach((r) => {
      if (favKeys.has(`${type}:${r.id}`)) return;
      out.push({ type, reason: list.length > 0 ? 'Base sur vos favoris et votre ville' : `Populaire${wantedCity ? ` a ${wantedCity}` : ''}`, ...r });
    });
  };

  if (!wantedType || wantedType === 'accommodation') pushAll((await searchAccommodations(admin, { city: wantedCity, limit: 12 }).catch(() => [])) as Record<string, unknown>[], 'accommodation');
  if (!wantedType || wantedType === 'restaurant') pushAll((await searchResources(admin, 'restaurant', { city: wantedCity, limit: 10 }).catch(() => [])) as Record<string, unknown>[], 'restaurant');
  if (!wantedType || wantedType === 'guide') pushAll((await searchResources(admin, 'guide', { city: wantedCity, limit: 8 }).catch(() => [])) as Record<string, unknown>[], 'guide');
  if (!wantedType || wantedType === 'event') pushAll((await searchEvents(admin, { city: wantedCity, limit: 8 }).catch(() => [])) as Record<string, unknown>[], 'event');
  if (!wantedType || wantedType === 'product') pushAll((await searchProducts(admin, { city: wantedCity, limit: 10 }).catch(() => [])) as Record<string, unknown>[], 'product');

  return out.slice(0, limit);
}

/* Dispatch */

async function dispatch(ctx: Ctx, tool: string, params: Record<string, unknown>): Promise<{ ok: boolean; data: unknown[]; error?: string; status?: string }> {
  const { admin } = ctx;
  const ok = (data: unknown[]) => ({ ok: true as boolean, data });
  const fail = (error: string) => ({ ok: false as boolean, data: [] as unknown[], error });

  try {
    switch (tool) {
      case 'search_all': return ok(await searchAll(admin, params));
      case 'search_businesses': return ok(await searchBusinesses(admin, params));
      case 'search_products':
      case 'search_local_products': return ok(await searchProducts(admin, params));
      case 'search_services': return ok(await searchServices(admin, params));
      case 'search_accommodations': return ok(await searchAccommodations(admin, params));
      case 'search_events': return ok(await searchEvents(admin, params));
      case 'search_restaurants': return ok(await searchResources(admin, 'restaurant', params));
      case 'search_tour_guides':
      case 'search_experiences':
      case 'get_local_experiences': return ok(await searchResources(admin, 'guide', params));
      case 'search_transport': return ok(await searchResources(admin, 'transport', params));
      case 'search_artisans': return ok(await searchBusinesses(admin, { ...params, category: 'artisanat' }));
      case 'search_tourist_attractions': return ok([...(await searchResources(admin, 'guide', params)), ...(await searchEvents(admin, params))]);
      case 'search_nearby':
      case 'get_nearby_places': return ok(await searchNearby(admin, params));
      case 'get_recommendations':
      case 'get_tourist_recommendations': return ok(await recommendations(admin, ctx, params));
      case 'get_categories': {
        const { data } = await admin.from('product_categories').select('id, name, sort_order').order('sort_order', { ascending: true }).limit(200);
        return ok(data || []);
      }

      case 'get_business_details': {
        const id = n0(params.business_id || params.id);
        if (!id) return fail('Validation : business_id est requis.');
        const { data } = await admin.from('core_business_profiles').select('*').eq('id', id).maybeSingle();
        return data ? ok([data]) : fail('Commerce introuvable.');
      }
      case 'get_product_details': {
        const id = n0(params.product_id);
        if (!id) return fail('Validation : product_id est requis.');
        const { data } = await admin.from('product_items').select('*').eq('id', id).maybeSingle();
        return data ? ok([data]) : fail('Produit introuvable.');
      }
      case 'get_product_variants': {
        const id = n0(params.product_id);
        if (!id) return fail('Validation : product_id est requis.');
        const [{ data: variants }, { data: skus }] = await Promise.all([
          admin.from('product_variants').select('id, name, options, sort_order').eq('product_id', id),
          admin.from('product_skus').select('id, label, options, price, stock, discount_enabled, discount_price').eq('product_id', id),
        ]);
        return ok([{ variants: variants || [], skus: skus || [] }]);
      }
      case 'check_product_stock': {
        const id = n0(params.product_id);
        if (!id) return fail('Validation : product_id est requis.');
        const { data } = await admin.from('product_items').select('id, name, stock, status').eq('id', id).maybeSingle();
        if (!data) return fail('Produit introuvable.');
        const want = n0(params.quantity) || 1;
        return ok([{ ...data, requested: want, available: data.stock == null ? null : Number(data.stock) >= want }]);
      }
      case 'get_product_price': {
        const id = n0(params.product_id);
        if (!id) return fail('Validation : product_id est requis.');
        const { data } = await admin.from('product_items').select('id, name, price, currency, discount_enabled, discount_price').eq('id', id).maybeSingle();
        if (!data) return fail('Produit introuvable.');
        const price = data.discount_enabled && data.discount_price != null ? n0(data.discount_price) : n0(data.price);
        return ok([{ product_id: id, price, currency: data.currency || 'MAD' }]);
      }
      case 'get_product_reviews':
      case 'get_reviews': {
        let query = admin.from('core_reviews').select('id, author_name, entity_type, entity_id, rating, title, comment, created_at')
          .eq('status', 'published').order('created_at', { ascending: false }).limit(50);
        if (params.product_id) query = query.eq('entity_type', 'product').eq('entity_id', String(params.product_id));
        else if (params.entity_type) query = query.eq('entity_type', str(params.entity_type)).eq('entity_id', String(params.entity_id ?? ''));
        else query = query.eq('organization_id', ctx.organizationId ?? 0);
        const { data } = await query;
        return ok(data || []);
      }
      case 'get_related_products': {
        const id = n0(params.product_id);
        const { data: p } = await admin.from('product_items').select('id, category_id').eq('id', id).maybeSingle();
        if (!p) return fail('Produit introuvable.');
        let query = admin.from('product_items').select('id, name, price, currency, media').eq('status', 'active').neq('id', id).limit(8);
        if (p.category_id) query = query.eq('category_id', p.category_id);
        const { data } = await query;
        return ok(data || []);
      }

      case 'get_accommodation_details': {
        const id = n0(params.accommodation_id);
        if (!id) return fail('Validation : accommodation_id est requis.');
        const { data } = await admin.from('hebergement_properties').select('*').eq('id', id).maybeSingle();
        return data ? ok([data]) : fail('Hebergement introuvable.');
      }
      case 'get_accommodation_rooms': {
        const id = n0(params.accommodation_id);
        if (!id) return fail('Validation : accommodation_id est requis.');
        const { data } = await admin.from('hebergement_units').select('id, name, type, capacity, price, status, published').eq('property_id', id);
        return ok(data || []);
      }
      case 'get_accommodation_amenities': {
        const id = n0(params.accommodation_id);
        if (!id) return fail('Validation : accommodation_id est requis.');
        const { data } = await admin.from('hebergement_amenities').select('*').eq('property_id', id);
        return ok(data || []);
      }

      case 'get_event_details': {
        const id = n0(params.event_id);
        if (!id) return fail('Validation : event_id est requis.');
        const { data } = await admin.from('events').select('*').eq('id', id).maybeSingle();
        return data ? ok([data]) : fail('Evenement introuvable.');
      }
      case 'get_service_details': {
        const id = n0(params.service_id);
        if (!id) return fail('Validation : service_id est requis.');
        const { data } = await admin.from('services').select('*').eq('id', id).maybeSingle();
        return data ? ok([data]) : fail('Service introuvable.');
      }

      case 'get_restaurant_details':
      case 'get_guide_details':
      case 'get_guide_languages':
      case 'get_transport_options': {
        const type = tool.includes('restaurant') ? 'restaurant' : tool.includes('guide') ? 'guide' : 'transport';
        const id = n0(params.restaurant_id || params.guide_id || params.transport_id);
        if (!id) return ok(await searchResources(admin, type, params));
        const resource = await loadResource(admin, type, id);
        if (!resource) return fail('Ressource introuvable.');
        return ok([{ ...resource.raw, opening_hours: await loadWindows(admin, type, id) }]);
      }
      case 'get_restaurant_menu': {
        const { data } = await admin.from('product_items').select('id, name, description, price, currency').eq('status', 'active').eq('menu_role', 'menu').limit(100);
        return ok(data || []);
      }
      case 'get_place_opening_hours': {
        const type = str(params.resource_type) || 'restaurant';
        const id = n0(params.resource_id || params.restaurant_id || params.guide_id);
        if (!id) return fail('Validation : resource_id est requis.');
        return ok([{ resource_type: type, resource_id: id, opening_hours: await loadWindows(admin, type, id) }]);
      }

      case 'check_availability':
      case 'check_accommodation_availability':
      case 'check_table_availability':
      case 'check_guide_availability':
      case 'check_transport_availability':
      case 'check_event_availability':
      case 'check_service_availability':
      case 'check_activity_availability':
      case 'check_experience_availability': {
        if (tool === 'check_table_availability') return ok([await checkAvailability(admin, { ...params, resource_type: 'restaurant', resource_id: params.restaurant_id })]);
        if (tool === 'check_guide_availability') return ok([await checkAvailability(admin, { ...params, resource_type: 'guide', resource_id: params.guide_id })]);
        if (tool === 'check_transport_availability') return ok([await checkAvailability(admin, { ...params, resource_type: 'transport', resource_id: params.transport_id })]);
        if (tool === 'check_event_availability') return ok([await checkAvailability(admin, { ...params, resource_type: 'event', resource_id: params.event_id })]);
        if (tool === 'check_service_availability') return ok([await checkAvailability(admin, { ...params, resource_type: 'service', resource_id: params.service_id })]);
        if (tool === 'check_activity_availability' || tool === 'check_experience_availability') return ok([await checkAvailability(admin, { ...params, resource_type: 'activity', resource_id: params.activity_id || params.experience_id })]);
        return ok([await checkAvailability(admin, params)]);
      }

      case 'get_booking_quote':
      case 'get_accommodation_quote':
      case 'get_restaurant_booking_quote':
      case 'get_guide_quote':
      case 'get_transport_quote':
      case 'get_event_quote':
      case 'get_service_quote': {
        if (tool === 'get_restaurant_booking_quote') return ok([await quoteResource(admin, { ...params, resource_type: 'restaurant', resource_id: params.restaurant_id })]);
        if (tool === 'get_guide_quote') return ok([await quoteResource(admin, { ...params, resource_type: 'guide', resource_id: params.guide_id })]);
        if (tool === 'get_transport_quote') return ok([await quoteResource(admin, { ...params, resource_type: 'transport', resource_id: params.transport_id })]);
        if (tool === 'get_event_quote') return ok([await quoteResource(admin, { ...params, resource_type: 'event', resource_id: params.event_id })]);
        if (tool === 'get_service_quote') return ok([await quoteResource(admin, { ...params, resource_type: 'service', resource_id: params.service_id })]);
        return ok([await quoteResource(admin, params)]);
      }

      case 'create_booking_preview': {
        const res = await createIntent(admin, ctx, params);
        return res.ok ? ok([{ intent_ref: res.intentRef, intent_id: res.intentId, status: 'draft', quote: res.quote }]) : fail(errOf(res) || 'Preparation impossible.');
      }
      case 'hold_booking':
      case 'hold_accommodation': {
        const ref = str(params.intent_ref);
        if (!ref) return fail('Validation : intent_ref est requis.');
        const intent = await loadIntent(admin, ref);
        if (!intent) return fail('Intention introuvable.');
        if (Number(intent.user_id) !== Number(ctx.userId)) return fail('Acces refuse.');
        const payload = (intent.payload || {}) as Record<string, unknown>;
        const availability = await checkAvailability(admin, {
          resource_type: intent.resource_type, resource_id: intent.resource_id,
          date: payload.date, time: payload.time, party_size: payload.guests, guests: payload.guests,
          check_in: payload.check_in, check_out: payload.check_out,
        });
        if (!availability.reliable || availability.available === false) return fail(availability.reason || 'Disponibilite non verifiable.');
        const expires = new Date(Date.now() + 15 * 60000).toISOString();
        await admin.from('core_booking_intents').update({ status: 'held', hold_expires_at: expires, updated_at: new Date().toISOString() }).eq('id', intent.id);
        return { ok: true, data: [{ intent_ref: ref, status: 'held', hold_expires_at: expires }], status: 'held' };
      }
      case 'create_booking':
      case 'create_accommodation_booking':
      case 'create_restaurant_booking':
      case 'create_guide_booking':
      case 'create_transport_booking':
      case 'book_tourist_activity':
      case 'create_service_booking':
      case 'reserve_event_tickets': {
        const ref = str(params.intent_ref);
        if (ref) {
          const res = await confirmIntent(admin, ctx, ref, params);
          return res.ok ? { ok: true, data: [res], status: res.status } : fail(errOf(res) || 'Confirmation impossible.');
        }
        const type = tool === 'create_restaurant_booking' ? 'restaurant'
          : tool === 'create_guide_booking' ? 'guide'
            : tool === 'create_transport_booking' ? 'transport'
              : tool === 'reserve_event_tickets' ? 'event'
                : tool === 'create_service_booking' ? 'service'
                  : tool === 'book_tourist_activity' ? 'activity' : 'accommodation';
        const created = await createIntent(admin, ctx, {
          ...params,
          resource_type: type,
          resource_id: params.resource_id || params.accommodation_id || params.restaurant_id || params.guide_id || params.transport_id || params.event_id || params.service_id || params.activity_id,
        });
        if (!created.ok) return fail(errOf(created) || 'Preparation impossible.');
        const res = await confirmIntent(admin, ctx, String(created.intentRef), params);
        return res.ok ? { ok: true, data: [res], status: res.status } : fail(errOf(res) || 'Confirmation impossible.');
      }
      case 'get_booking': {
        const ref = str(params.booking_id);
        if (!ref) return fail('Validation : booking_id est requis.');
        const intent = await loadIntent(admin, ref);
        if (!intent) return fail('Reservation introuvable.');
        if (Number(intent.user_id) !== Number(ctx.userId)) return fail('Acces refuse.');
        return ok([intent]);
      }
      case 'get_booking_status':
      case 'get_restaurant_booking_status':
      case 'get_accommodation_booking_status': {
        const ref = str(params.booking_id);
        if (!ref) return fail('Validation : booking_id est requis.');
        const intent = await loadIntent(admin, ref);
        if (intent && Number(intent.user_id) === Number(ctx.userId)) {
          return ok([{ booking_id: ref, status: intent.status, hold_expires_at: intent.hold_expires_at }]);
        }
        const { data } = await admin.from('core_resource_bookings').select('booking_ref, status, booking_date, booking_time, amount, currency').eq('booking_ref', ref).maybeSingle();
        return data ? ok([data]) : fail('Reservation introuvable.');
      }
      case 'cancel_booking':
      case 'cancel_restaurant_booking':
      case 'cancel_guide_booking':
      case 'cancel_transport_booking':
      case 'cancel_event_booking':
      case 'cancel_service_booking':
      case 'cancel_accommodation_booking': {
        const ref = str(params.booking_id);
        if (!ref) return fail('Validation : booking_id est requis.');
        const intent = await loadIntent(admin, ref);
        if (intent && Number(intent.user_id) === Number(ctx.userId)) {
          const entityId = intent.confirmed_entity_id ? Number(intent.confirmed_entity_id) : null;
          if (entityId != null && Number.isFinite(entityId)) {
            if (intent.resource_type === 'accommodation' || intent.resource_type === 'room') await admin.from('hebergement_reservations').update({ status: 'cancelled' }).eq('id', entityId);
            else if (intent.resource_type === 'event') await admin.from('event_registrations').update({ status: 'cancelled' }).eq('id', entityId);
            else if (intent.resource_type === 'service' || intent.resource_type === 'activity') await admin.from('booking_appointments').update({ status: 'cancelled' }).eq('id', entityId);
          }
          if (CALENDAR_TYPES.has(String(intent.resource_type)) && intent.confirmed_entity_id) {
            await admin.from('core_resource_bookings').update({ status: 'cancelled' }).eq('booking_ref', String(intent.confirmed_entity_id));
          }
          await admin.from('core_booking_intents').update({ status: 'cancelled', error: str(params.reason) || null, updated_at: new Date().toISOString() }).eq('id', intent.id);
          return { ok: true, data: [{ booking_id: ref, status: 'cancelled' }], status: 'cancelled' };
        }
        const { data } = await admin.from('core_resource_bookings').update({ status: 'cancelled' }).eq('booking_ref', ref).select('booking_ref, status').maybeSingle();
        return data ? { ok: true, data: [data], status: 'cancelled' } : fail('Reservation introuvable.');
      }
      case 'list_bookings':
      case 'get_my_bookings':
      case 'get_user_service_bookings':
      case 'get_user_tickets': {
        if (!ctx.userId) return fail('Authentification requise.');
        let query = admin.from('core_booking_intents')
          .select('id, intent_ref, resource_type, resource_id, status, currency, total, hold_expires_at, confirmed_entity_id, created_at')
          .eq('user_id', ctx.userId).order('created_at', { ascending: false }).limit(60);
        if (params.status) query = query.eq('status', str(params.status));
        if (params.resource_type) query = query.eq('resource_type', str(params.resource_type));
        const { data } = await query;
        const { data: manual } = await admin.from('core_resource_bookings')
          .select('booking_ref, resource_type, resource_id, status, booking_date, booking_time, party_size, amount, currency')
          .eq('user_id', ctx.userId).order('created_at', { ascending: false }).limit(60);
        return ok([...(data || []), ...(manual || [])]);
      }
      case 'get_cancellation_policy': {
        const type = str(params.resource_type) || 'accommodation';
        const policy = type === 'restaurant'
          ? ['Annulation gratuite jusqu a 3 h avant.', 'Table maintenue 15 minutes.']
          : type === 'event'
            ? ['Annulation gratuite jusqu a 72 h avant.']
            : ['Annulation gratuite jusqu a 48 h avant.', 'Entre 48 h et 24 h : 50 % retenus.'];
        return ok([{ resource_type: type, policy }]);
      }

      case 'create_trip_plan':
      case 'create_tourist_itinerary': {
        const res = await createTrip(admin, ctx, params);
        return res.ok ? ok([res]) : fail(String(res.error || 'Sejour impossible.'));
      }
      case 'search_trip_options': {
        const destination = str(params.destination);
        const [acc, rest, guides, acts] = await Promise.all([
          searchAccommodations(admin, { city: destination, guests: params.travelers, limit: 6 }).catch(() => []),
          searchResources(admin, 'restaurant', { city: destination, limit: 6 }).catch(() => []),
          searchResources(admin, 'guide', { city: destination, limit: 6 }).catch(() => []),
          searchEvents(admin, { city: destination, limit: 6 }).catch(() => []),
        ]);
        return ok([{ destination, accommodation: acc, restaurants: rest, guides, activities: acts }]);
      }
      case 'quote_multi_booking': {
        const ref = str(params.trip_ref);
        if (!ref) return fail('Validation : trip_ref est requis.');
        const res = await tripQuote(admin, ctx, ref);
        return res.ok ? ok([res]) : fail(String(res.error || 'Devis impossible.'));
      }
      case 'optimize_trip_schedule': {
        const ref = str(params.trip_ref || params.trip_id);
        if (!ref) return ok([{ note: 'Fournissez trip_ref pour ordonner un sejour existant.' }]);
        const status = await tripStatus(admin, ctx, ref);
        return status.ok ? ok([{ ...status, ordered: true }]) : fail(String(status.error || 'Sejour introuvable.'));
      }
      case 'hold_multi_booking': {
        const ref = str(params.trip_ref);
        if (!ref) return fail('Validation : trip_ref est requis.');
        const res = await tripHold(admin, ctx, ref);
        return res.ok ? { ok: true, data: [res], status: String(res.status) } : fail(String(res.error || 'Option impossible.'));
      }
      case 'confirm_multi_booking': {
        const ref = str(params.trip_ref);
        if (!ref) return fail('Validation : trip_ref est requis.');
        const res = await tripConfirm(admin, ctx, ref, params);
        return res.ok ? { ok: true, data: [res], status: String(res.status) } : fail(String(res.error || 'Confirmation impossible.'));
      }
      case 'get_trip_status': {
        const ref = str(params.trip_id || params.trip_ref);
        if (!ref) return fail('Validation : trip_id est requis.');
        const res = await tripStatus(admin, ctx, ref);
        return res.ok ? ok([res]) : fail(String(res.error || 'Sejour introuvable.'));
      }
      case 'cancel_trip': {
        const ref = str(params.trip_id || params.trip_ref);
        if (!ref) return fail('Validation : trip_id est requis.');
        const res = await tripCancel(admin, ctx, ref);
        return res.ok ? { ok: true, data: [res], status: 'cancelled' } : fail(String(res.error || 'Annulation impossible.'));
      }

      case 'get_cart':
      case 'get_mixed_cart':
      case 'get_my_cart': return ok([await cartView(admin, ctx)]);
      case 'get_cart_total':
      case 'quote_mixed_cart': return ok([await checkoutSummary(admin, ctx)]);
      case 'add_to_cart': return ok([await addProduct(admin, ctx, params)]);
      case 'add_multiple_to_cart': {
        const items = Array.isArray(params.items) ? (params.items as Record<string, unknown>[]) : [];
        if (items.length === 0) return fail('Validation : items est requis.');
        const rejected: unknown[] = [];
        let added = 0;
        for (const item of items.slice(0, 20)) {
          const res = await addProduct(admin, ctx, item);
          if (res.ok) added += 1; else rejected.push({ product_id: item.product_id, error: res.error });
        }
        const view = await cartView(admin, ctx);
        return { ok: added > 0, data: [{ ...view, added, rejected }], error: added === 0 ? 'Aucun produit ajoute.' : undefined };
      }
      case 'add_mixed_items_to_cart': {
        const res = await addMixed(admin, ctx, params);
        return { ok: res.ok !== false, data: [res], error: res.error };
      }
      case 'update_cart_item': {
        const itemId = n0(params.item_id);
        const quantity = num(params.quantity);
        if (!itemId || quantity == null) return fail('Validation : item_id et quantity sont requis.');
        const cart = await ensureCart(admin, ctx);
        if (!cart) return fail('Panier indisponible.');
        const cartId = Number(cart.id);
        if (quantity <= 0) await admin.from('core_cart_items').delete().eq('id', itemId).eq('cart_id', cartId);
        else await admin.from('core_cart_items').update({ quantity }).eq('id', itemId).eq('cart_id', cartId);
        return ok([await cartView(admin, ctx)]);
      }
      case 'remove_from_cart':
      case 'remove_mixed_cart_item': {
        const res = await removeMixed(admin, ctx, params);
        return res.ok ? ok([res]) : fail(String(res.error || 'Retrait impossible.'));
      }
      case 'clear_cart': {
        const cart = await ensureCart(admin, ctx);
        if (!cart) return fail('Panier indisponible.');
        await admin.from('core_cart_items').delete().eq('cart_id', Number(cart.id));
        return { ok: true, data: [await cartView(admin, ctx)], status: 'cleared' };
      }
      case 'apply_coupon':
        return fail('Aucun moteur de remise chiffre n est connecte : le code sera applique au paiement.');
      case 'get_shipping_options':
        return ok([{ code: 'pickup', label: 'Retrait / prestation sur place', price: 0 }]);
      case 'checkout_mixed_cart': {
        const session = await createPaymentSession(admin, ctx, params);
        return session.ok ? { ok: true, data: [session], status: 'pending_payment' } : fail(String(session.error || 'Paiement impossible.'));
      }

      case 'get_checkout_summary': return ok([await checkoutSummary(admin, ctx)]);
      case 'create_payment_session': {
        const res = await createPaymentSession(admin, ctx, params);
        return res.ok ? { ok: true, data: [res], status: 'pending_payment' } : fail(String(res.error || 'Paiement impossible.'));
      }
      case 'get_payment_status': {
        const res = await paymentStatus(admin, ctx, str(params.session_ref));
        return res.ok ? ok([res]) : fail(String(res.error || 'Session introuvable.'));
      }
      case 'get_user_invoices': {
        if (!ctx.userId) return fail('Authentification requise.');
        const { data } = await admin.from('factures').select('id, numero, objet, statut, montant_ttc').eq('idcommerce', ctx.userId).order('id', { ascending: false }).limit(50);
        return ok(data || []);
      }
      case 'request_refund': {
        if (!ctx.userId) return fail('Authentification requise.');
        const orderId = n0(params.order_id);
        const { data: order } = await admin.from('commande').select('id, user_id, totalttc, monaie').eq('id', orderId).maybeSingle();
        if (!order || Number(order.user_id) !== Number(ctx.userId)) return fail('Commande introuvable pour cet utilisateur.');
        const { data, error } = await admin.from('zifek_tickets').insert({
          user_id: ctx.userId,
          user_name: str(params.guest_name) || 'Client Zifek',
          user_email: str(params.email) || null,
          subject: `Remboursement commande #${orderId}`,
          category: 'refund',
          message: str(params.reason) || 'Demande de remboursement',
          status: 'open',
          priority: 'high',
        }).select('id, status').maybeSingle();
        if (error) return fail(error.message);
        return { ok: true, data: [{ refund_ticket_id: data?.id, status: data?.status, order_id: orderId, amount: n0(order.totalttc), currency: order.monaie }], status: 'pending' };
      }
      case 'get_refund_status': {
        let query = admin.from('zifek_tickets').select('id, subject, status, category, created_at, updated_at').eq('category', 'refund').limit(20);
        if (ctx.userId) query = query.eq('user_id', ctx.userId);
        if (params.ticket_id) query = query.eq('id', n0(params.ticket_id));
        const { data } = await query;
        return ok(data || []);
      }

      case 'get_my_profile': {
        if (!ctx.userId) return fail('Authentification requise.');
        const { data } = await admin.from('users')
          .select('id, user_name, name, email, telephone, Ville, Pays, Quartier, image, langue, monaie, typecompte, nomcommerce')
          .eq('id', ctx.userId).maybeSingle();
        if (!data) return fail('Profil introuvable.');
        const { data: w } = await admin.from('wallet').select('solde').eq('id_user', ctx.userId).maybeSingle();
        return ok([{ ...data, wallet_balance: n0(w?.solde) }]);
      }
      case 'update_my_preferences': {
        if (!ctx.userId) return fail('Authentification requise.');
        const patch: Record<string, unknown> = {};
        if (params.langue) patch.langue = str(params.langue);
        if (params.monaie) patch.monaie = str(params.monaie);
        if (params.timezone) patch.timezone = str(params.timezone);
        if (params.ville) patch.Ville = str(params.ville);
        if (Object.keys(patch).length === 0) return fail('Aucune preference a modifier.');
        const { error } = await admin.from('users').update(patch).eq('id', ctx.userId);
        if (error) return fail(error.message);
        return { ok: true, data: [{ updated: Object.keys(patch) }], status: 'updated' };
      }
      case 'get_my_orders': {
        if (!ctx.userId) return fail('Authentification requise.');
        const { data } = await admin.from('commande')
          .select('id, titre, totalttc, monaie, statut_com_client, date_time, idvendeur')
          .eq('user_id', ctx.userId).order('id', { ascending: false }).limit(50);
        return ok(data || []);
      }
      case 'get_my_favorites': {
        if (!ctx.userId) return fail('Authentification requise.');
        const { data } = await admin.from('core_favorites')
          .select('id, entity_type, entity_id, label, metadata, created_at')
          .eq('user_id', ctx.userId).order('created_at', { ascending: false }).limit(100);
        return ok(data || []);
      }
      case 'add_to_favorites': {
        if (!ctx.userId) return fail('Authentification requise.');
        const entityType = str(params.entity_type);
        const entityId = str(params.entity_id);
        if (!entityType || !entityId) return fail('Validation : entity_type et entity_id sont requis.');
        const { data: existing } = await admin.from('core_favorites').select('id').eq('user_id', ctx.userId).eq('entity_type', entityType).eq('entity_id', entityId).maybeSingle();
        if (existing) return { ok: true, data: [{ id: existing.id, duplicate: true }], status: 'exists' };
        const { data, error } = await admin.from('core_favorites').insert({
          tenant_id: ctx.tenantId, organization_id: ctx.organizationId, user_id: ctx.userId,
          entity_type: entityType, entity_id: entityId,
          label: str(params.label) || null,
          metadata: params.metadata && typeof params.metadata === 'object' ? params.metadata : null,
        }).select('id').maybeSingle();
        if (error) return fail(error.message);
        return { ok: true, data: [{ id: data?.id }], status: 'created' };
      }
      case 'remove_from_favorites': {
        if (!ctx.userId) return fail('Authentification requise.');
        const entityType = str(params.entity_type);
        const entityId = str(params.entity_id);
        if (!entityType || !entityId) return fail('Validation : entity_type et entity_id sont requis.');
        await admin.from('core_favorites').delete().eq('user_id', ctx.userId).eq('entity_type', entityType).eq('entity_id', entityId);
        return { ok: true, data: [{ removed: true }], status: 'removed' };
      }
      case 'get_my_notifications': {
        if (!ctx.userId) return fail('Authentification requise.');
        const { data } = await admin.from('notifications')
          .select('id, type, message, is_read, created_at')
          .eq('user_id', ctx.userId).order('created_at', { ascending: false }).limit(30);
        return ok(data || []);
      }
      case 'create_support_ticket': {
        if (!ctx.userId) return fail('Authentification requise.');
        const subject = str(params.subject);
        if (!subject) return fail('Validation : subject est requis.');
        const { data, error } = await admin.from('zifek_tickets').insert({
          user_id: ctx.userId,
          user_name: str(params.user_name) || 'Client Zifek',
          user_email: str(params.email) || null,
          subject,
          category: str(params.category) || 'general',
          message: str(params.message) || subject,
          status: 'open',
          priority: str(params.priority) || 'normal',
        }).select('id, status, subject').maybeSingle();
        if (error) return fail(error.message);
        return { ok: true, data: [data], status: 'created' };
      }
      case 'get_support_ticket_status': {
        if (!ctx.userId) return fail('Authentification requise.');
        let query = admin.from('zifek_tickets').select('id, subject, status, category, priority, created_at').eq('user_id', ctx.userId).order('created_at', { ascending: false }).limit(30);
        if (params.ticket_id) query = query.eq('id', n0(params.ticket_id));
        const { data } = await query;
        return ok(data || []);
      }
      case 'get_account_capabilities': {
        const { data } = await admin.from('users').select('typecompte, type, active, package').eq('id', ctx.userId || 0).maybeSingle();
        return ok([{ account: data || null, tools: 'catalogue Zifek Core v1' }]);
      }

      case 'get_my_business': {
        if (!ctx.userId) return fail('Authentification requise.');
        const { data } = await admin.from('users').select('id, nomcommerce, user_name, email, telephone, Ville, Pays, adresse, description, monaie').eq('id', ctx.userId).maybeSingle();
        if (!data) return fail('Commerce introuvable.');
        const { data: profile } = await admin.from('core_business_profiles').select('*').eq('organization_id', ctx.organizationId ?? 0).maybeSingle();
        return ok([{ ...data, public_profile: profile || null }]);
      }
      case 'get_business_dashboard':
      case 'get_business_analytics': {
        if (!ctx.userId) return fail('Authentification requise.');
        const since = new Date(Date.now() - 30 * 86400000).toISOString();
        const [{ data: orders }, { data: products }, { data: stays }, { data: manual }] = await Promise.all([
          admin.from('commande').select('id, totalttc').eq('idvendeur', ctx.userId).gte('date_time', since).limit(500),
          admin.from('product_items').select('id, stock').eq('idcommerce', ctx.userId).limit(500),
          admin.from('hebergement_reservations').select('id, total').eq('merchant_id', ctx.userId).limit(500),
          admin.from('core_resource_bookings').select('id, amount').eq('organization_id', ctx.organizationId ?? 0).limit(500),
        ]);
        const revenue = (orders || []).reduce((s: number, o: Record<string, unknown>) => s + n0(o.totalttc), 0)
          + (stays || []).reduce((s: number, o: Record<string, unknown>) => s + n0(o.total), 0)
          + (manual || []).reduce((s: number, o: Record<string, unknown>) => s + n0(o.amount), 0);
        return ok([{
          period_days: 30,
          orders: (orders || []).length,
          reservations: (stays || []).length + (manual || []).length,
          revenue: round2(revenue),
          low_stock: ((products || []) as Record<string, unknown>[]).filter((p) => n0(p.stock) <= 5).length,
          products: (products || []).length,
        }]);
      }
      case 'get_business_sales': {
        if (!ctx.userId) return fail('Authentification requise.');
        const from = str(params.date_from) || new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
        const { data } = await admin.from('commande').select('id, totalttc, monaie, date_time').eq('idvendeur', ctx.userId).gte('date_time', from).limit(500);
        const total = (data || []).reduce((s: number, o: Record<string, unknown>) => s + n0(o.totalttc), 0);
        return ok([{ from, currency: (data || [])[0]?.monaie || 'MAD', total: round2(total), orders: (data || []).length, details: data || [] }]);
      }
      case 'get_business_orders': {
        if (!ctx.userId) return fail('Authentification requise.');
        const { data } = await admin.from('commande').select('id, nomclient, totalttc, monaie, statut_com_vendeur, date_time').eq('idvendeur', ctx.userId).order('id', { ascending: false }).limit(50);
        return ok(data || []);
      }
      case 'get_business_bookings': {
        if (!ctx.userId) return fail('Authentification requise.');
        const [{ data: stays }, { data: manual }] = await Promise.all([
          admin.from('hebergement_reservations').select('id, guest_name, check_in, check_out, status, total, currency').eq('merchant_id', ctx.userId).order('check_in', { ascending: false }).limit(50),
          admin.from('core_resource_bookings').select('booking_ref, guest_name, booking_date, booking_time, party_size, status, amount, currency').eq('organization_id', ctx.organizationId ?? 0).order('booking_date', { ascending: false }).limit(50),
        ]);
        return ok([...(stays || []), ...(manual || [])]);
      }
      case 'get_business_inventory': {
        if (!ctx.userId) return fail('Authentification requise.');
        const threshold = n0(params.threshold) || 5;
        const { data } = await admin.from('product_items').select('id, name, price, currency, stock').eq('idcommerce', ctx.userId).limit(200);
        const rows = (data || []) as Record<string, unknown>[];
        return ok(params.low_only === true ? rows.filter((p) => n0(p.stock) <= threshold) : rows);
      }
      case 'update_product_stock': {
        if (!ctx.userId) return fail('Authentification requise.');
        const id = n0(params.product_id);
        const stock = num(params.stock);
        if (!id || stock == null) return fail('Validation : product_id et stock sont requis.');
        const { data: product } = await admin.from('product_items').select('id, idcommerce, owner, stock').eq('id', id).maybeSingle();
        if (!product) return fail('Produit introuvable.');
        if (Number(product.idcommerce ?? product.owner ?? 0) !== Number(ctx.userId)) return fail('Vous ne possedez pas ce produit.');
        const { error } = await admin.from('product_items').update({ stock }).eq('id', id);
        if (error) return fail(error.message);
        return { ok: true, data: [{ product_id: id, stock, previous: product.stock }], status: 'updated' };
      }
      case 'update_service_availability': {
        if (!ctx.userId) return fail('Authentification requise.');
        const type = str(params.resource_type);
        const id = n0(params.resource_id);
        const day = num(params.day_of_week);
        if (!CALENDAR_TYPES.has(type) || !id || day == null) return fail('Validation : resource_type (restaurant/guide/transport), resource_id et day_of_week sont requis.');
        const { data: profile } = await admin.from('core_resource_profiles').select('id, owner_id').eq('id', id).eq('resource_type', type).maybeSingle();
        if (!profile) return fail('Ressource introuvable.');
        if (profile.owner_id != null && Number(profile.owner_id) !== Number(ctx.userId)) return fail('Vous ne gerez pas cette ressource.');
        await admin.from('core_resource_slots').delete().eq('resource_type', type).eq('resource_id', id).eq('day_of_week', day);
        const { error } = await admin.from('core_resource_slots').insert({
          resource_type: type, resource_id: id, day_of_week: day,
          start_time: str(params.start_time) || '09:00',
          end_time: str(params.end_time) || '18:00',
          capacity: num(params.capacity),
        });
        if (error) return fail(error.message);
        return { ok: true, data: [{ resource_type: type, resource_id: id, day_of_week: day }], status: 'updated' };
      }
      case 'manage_booking_request': {
        if (!ctx.userId) return fail('Authentification requise.');
        const ref = str(params.booking_ref || params.booking_id);
        const action = str(params.action) || 'confirm';
        if (!ref) return fail('Validation : booking_ref est requis.');
        const nextStatus = action === 'cancel' ? 'cancelled' : 'confirmed';
        const { data } = await admin.from('core_resource_bookings').update({ status: nextStatus }).eq('booking_ref', ref).select('booking_ref, status').maybeSingle();
        return data ? { ok: true, data: [data], status: nextStatus } : fail('Reservation introuvable.');
      }

      case 'get_destination_information': {
        const city = str(params.city || params.destination);
        if (!city) return fail('Validation : city est requis.');
        const [acc, rest, guides, events] = await Promise.all([
          searchAccommodations(admin, { city, limit: 10 }).catch(() => []),
          searchResources(admin, 'restaurant', { city, limit: 10 }).catch(() => []),
          searchResources(admin, 'guide', { city, limit: 10 }).catch(() => []),
          searchEvents(admin, { city, limit: 10 }).catch(() => []),
        ]);
        return ok([{ city, accommodations: acc, restaurants: rest, guides, events, note: 'Donnees reelles Zifek pour cette destination.' }]);
      }

      case 'run_agent_self_test': {
        const runRef = randomRef('test');
        const started = Date.now();
        const checks: Record<string, unknown>[] = [];
        const record = async (scenario: string, fn: () => Promise<{ ok: boolean; detail?: unknown; error?: string }>) => {
          const t0 = Date.now();
          const res = await fn().catch((e) => ({ ok: false, error: e instanceof Error ? e.message : 'Erreur' }));
          checks.push({ scenario, ok: res.ok, detail: res.detail ?? null, error: res.error ?? null, duration_ms: Date.now() - t0 });
        };

        await record('recherche_produits', async () => {
          const rows = await searchProducts(admin, { limit: 5 });
          return { ok: Array.isArray(rows), detail: { count: rows.length } };
        });
        await record('recherche_hebergements', async () => {
          const rows = await searchAccommodations(admin, { limit: 5 });
          return { ok: Array.isArray(rows), detail: { count: rows.length } };
        });
        await record('calendrier_restaurant', async () => {
          const rows = await searchResources(admin, 'restaurant', { limit: 1 });
          if (rows.length === 0) return { ok: false, error: 'Aucun restaurant configure.' };
          const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
          const res = await checkAvailability(admin, { resource_type: 'restaurant', resource_id: rows[0].id, date, party_size: 2 });
          return { ok: res.reliable === true, detail: res };
        });
        await record('calendrier_guide', async () => {
          const rows = await searchResources(admin, 'guide', { limit: 1 });
          if (rows.length === 0) return { ok: false, error: 'Aucun guide configure.' };
          const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
          const res = await checkAvailability(admin, { resource_type: 'guide', resource_id: rows[0].id, date });
          return { ok: res.reliable === true, detail: res };
        });
        await record('calendrier_transport', async () => {
          const rows = await searchResources(admin, 'transport', { limit: 1 });
          if (rows.length === 0) return { ok: false, error: 'Aucun transport configure.' };
          const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
          const res = await checkAvailability(admin, { resource_type: 'transport', resource_id: rows[0].id, date });
          return { ok: res.reliable === true, detail: res };
        });
        await record('proximite_et_recommandations', async () => {
          const near = await searchNearby(admin, { latitude: 34.033, longitude: -5.0, radius_km: 400 });
          const reco = await recommendations(admin, ctx, { limit: 5 });
          return { ok: Array.isArray(near) && Array.isArray(reco), detail: { nearby: near.length, recommendations: reco.length } };
        });
        await record('panier_utilisateur', async () => {
          const view = await cartView(admin, ctx);
          return { ok: view.ok === true, detail: { items: view.items.length, total: view.total } };
        });
        await record('favoris_utilisateur', async () => {
          const { data } = await admin.from('core_favorites').select('id').eq('user_id', ctx.userId ?? 0);
          return { ok: Array.isArray(data), detail: { count: (data || []).length } };
        });
        await record('reservations_utilisateur', async () => {
          const { data } = await admin.from('core_booking_intents').select('id').eq('user_id', ctx.userId ?? 0);
          return { ok: Array.isArray(data), detail: { count: (data || []).length } };
        });

        const passed = checks.filter((c) => c.ok).length;
        const status = passed === checks.length ? 'passed' : passed === 0 ? 'failed' : 'partial';
        await admin.from('core_agent_test_runs').insert({
          organization_id: ctx.organizationId, user_id: ctx.userId, run_ref: runRef,
          scenario: 'self_test', status, duration_ms: Date.now() - started,
          detail: { checks, passed, total: checks.length },
        });
        return { ok: status !== 'failed', data: [{ run_ref: runRef, status, passed, total: checks.length, checks }], status };
      }

      default:
        return fail(`Outil « ${tool} » non expose par la passerelle serveur dans cette version.`);
    }
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'Erreur d execution.');
  }
}

/* OpenAPI */

async function buildOpenApi(admin: any, origin: string) {
  const { data } = await admin.from('core_ai_tools')
    .select('tool_key, label, description, domain, http_method, endpoint, required_permission, risk_level, requires_confirmation, input_schema, output_schema')
    .eq('is_active', true).order('tool_key', { ascending: true });
  const rows = (data || []) as Record<string, unknown>[];
  const paths: Record<string, Record<string, unknown>> = {};
  rows.forEach((r) => {
    const endpoint = String(r.endpoint || `/api/v1/${r.tool_key}`);
    const key = endpoint.replace('/api/v1', '');
    if (!paths[key]) paths[key] = {};
    const method = String(r.http_method || 'GET').toLowerCase();
    paths[key][method] = {
      operationId: r.tool_key,
      summary: r.label,
      description: r.description,
      tags: [r.domain || 'core'],
      security: [{ agentToken: [] }],
      requestBody: method === 'get' ? undefined : {
        required: false,
        content: { 'application/json': { schema: r.input_schema || { type: 'object' } } },
      },
      responses: {
        200: { description: 'Resultat normalise', content: { 'application/json': { schema: r.output_schema || { type: 'object' } } } },
        401: { description: 'Jeton invalide' },
        403: { description: 'Permission manquante' },
        422: { description: 'Parametres invalides' },
      },
      'x-zifek-permission': r.required_permission,
      'x-zifek-risk': r.risk_level || 'low',
      'x-zifek-requires-confirmation': Boolean(r.requires_confirmation),
    };
  });
  return {
    openapi: '3.1.0',
    info: {
      title: 'Zifek Core API',
      version: '1.0.0',
      description: 'API unifiee de Zifek Core pour les agents IA. Identite verifiee cote serveur depuis le jeton d agent ; isolation tenant, controle de permission, validation, idempotence et journalisation a chaque appel.',
    },
    servers: [
      { url: `${origin}/functions/v1/core-ai-gateway`, description: 'Passerelle Zifek Core (deployee)' },
      { url: 'https://zifek.fr/api/v1', description: 'API publique Zifek Core (v1)' },
    ],
    components: {
      securitySchemes: {
        agentToken: { type: 'apiKey', in: 'header', name: 'x-zifek-agent-token', description: 'Jeton d agent lie a un utilisateur Zifek.' },
      },
    },
    paths,
    'x-zifek-tool-count': rows.length,
  };
}

/* Routage REST /api/v1 */

function resolveRoute(method: string, segs: string[], body: Record<string, unknown>): { tool: string; params: Record<string, unknown> } | null {
  const at = (i: number): string => segs[i] || '';
  if (segs.length === 0) return null;

  if (at(0) === 'tools' && at(1)) return { tool: at(1), params: body };

  if (at(0) === 'ai' && at(1) === 'trips') {
    const sub = at(2);
    if (!sub) return null;
    const map: Record<string, string> = {
      plan: 'create_trip_plan', options: 'search_trip_options',
      quote: 'quote_multi_booking', hold: 'hold_multi_booking', confirm: 'confirm_multi_booking',
    };
    if (map[sub]) return { tool: map[sub], params: body };
    if (at(3) === 'status') return { tool: 'get_trip_status', params: { ...body, trip_id: sub } };
    if (at(3) === 'cancel') return { tool: 'cancel_trip', params: { ...body, trip_id: sub } };
    return { tool: 'get_trip_status', params: { ...body, trip_id: sub } };
  }

  if (at(0) === 'bookings') {
    const sub = at(1);
    if (!sub) return method === 'GET' ? { tool: 'list_bookings', params: body } : null;
    if (sub === 'availability') return { tool: 'check_availability', params: body };
    if (sub === 'quote') return { tool: 'get_booking_quote', params: body };
    if (sub === 'preview') return { tool: 'create_booking_preview', params: body };
    if (sub === 'holds') return { tool: 'hold_booking', params: body };
    if (sub === 'confirm') return { tool: 'create_booking', params: body };
    if (at(2) === 'cancel') return { tool: 'cancel_booking', params: { ...body, booking_id: sub } };
    if (at(2) === 'status') return { tool: 'get_booking_status', params: { ...body, booking_id: sub } };
    if (at(2) === 'cancellation-policy') return { tool: 'get_cancellation_policy', params: { ...body, booking_id: sub } };
    return { tool: 'get_booking', params: { ...body, booking_id: sub } };
  }

  if (at(0) === 'cart') {
    const sub = at(1);
    if (!sub) return { tool: 'get_cart', params: body };
    if (sub === 'quote') return { tool: 'get_cart_total', params: body };
    if (sub === 'coupon') return { tool: 'apply_coupon', params: body };
    if (sub === 'shipping-options') return { tool: 'get_shipping_options', params: body };
    if (sub === 'checkout') return { tool: 'checkout_mixed_cart', params: body };
    if (sub === 'mixed') return { tool: 'add_mixed_items_to_cart', params: body };
    if (sub === 'items') {
      if (!at(2)) return method === 'POST' ? { tool: 'add_to_cart', params: body } : method === 'DELETE' ? { tool: 'clear_cart', params: body } : { tool: 'get_cart', params: body };
      if (at(2) === 'bulk') return { tool: 'add_multiple_to_cart', params: body };
      if (at(2) === 'mixed') return { tool: 'add_mixed_items_to_cart', params: body };
      if (method === 'DELETE') return { tool: 'remove_from_cart', params: { ...body, item_id: at(2) } };
      if (method === 'PATCH') return { tool: 'update_cart_item', params: { ...body, item_id: at(2) } };
    }
    return { tool: 'get_cart', params: body };
  }

  if (at(0) === 'search') {
    const sub = at(1);
    const map: Record<string, string> = {
      businesses: 'search_businesses', products: 'search_products', services: 'search_services',
      accommodations: 'search_accommodations', restaurants: 'search_restaurants',
      guides: 'search_tour_guides', events: 'search_events', experiences: 'search_experiences',
      nearby: 'search_nearby',
    };
    if (sub && map[sub]) return { tool: map[sub], params: body };
    return { tool: 'search_all', params: body };
  }
  if (at(0) === 'recommendations') return { tool: 'get_recommendations', params: body };
  if (at(0) === 'categories') return { tool: 'get_categories', params: body };

  if (at(0) === 'accommodations' && at(1)) {
    const id = at(1);
    if (at(2) === 'availability') return { tool: 'check_accommodation_availability', params: { ...body, accommodation_id: id } };
    if (at(2) === 'quote') return { tool: 'get_accommodation_quote', params: { ...body, accommodation_id: id } };
    if (at(2) === 'rooms') return { tool: 'get_accommodation_rooms', params: { ...body, accommodation_id: id } };
    if (at(2) === 'amenities') return { tool: 'get_accommodation_amenities', params: { ...body, accommodation_id: id } };
    return { tool: 'get_accommodation_details', params: { ...body, accommodation_id: id } };
  }
  if (at(0) === 'restaurants' && at(1)) {
    const id = at(1);
    if (id === 'bookings') return { tool: 'create_restaurant_booking', params: body };
    if (at(2) === 'availability') return { tool: 'check_table_availability', params: { ...body, restaurant_id: id } };
    if (at(2) === 'menu') return { tool: 'get_restaurant_menu', params: { ...body, restaurant_id: id } };
    return { tool: 'get_restaurant_details', params: { ...body, restaurant_id: id } };
  }
  if (at(0) === 'guides' && at(1)) {
    const id = at(1);
    if (id === 'bookings') return { tool: 'create_guide_booking', params: body };
    if (at(2) === 'availability') return { tool: 'check_guide_availability', params: { ...body, guide_id: id } };
    return { tool: 'get_guide_details', params: { ...body, guide_id: id } };
  }
  if (at(0) === 'transport' && at(1)) {
    const id = at(1);
    if (id === 'bookings') return { tool: 'create_transport_booking', params: body };
    if (at(2) === 'availability') return { tool: 'check_transport_availability', params: { ...body, transport_id: id } };
    if (at(2) === 'quote') return { tool: 'get_transport_quote', params: { ...body, transport_id: id } };
    return { tool: 'get_restaurant_details', params: { ...body, transport_id: id } };
  }
  if (at(0) === 'products' && at(1)) {
    const id = at(1);
    if (at(2) === 'stock') return { tool: 'check_product_stock', params: { ...body, product_id: id } };
    if (at(2) === 'variants') return { tool: 'get_product_variants', params: { ...body, product_id: id } };
    if (at(2) === 'price') return { tool: 'get_product_price', params: { ...body, product_id: id } };
    if (at(2) === 'related') return { tool: 'get_related_products', params: { ...body, product_id: id } };
    return { tool: 'get_product_details', params: { ...body, product_id: id } };
  }
  if (at(0) === 'events' && at(1)) {
    const id = at(1);
    if (at(2) === 'availability') return { tool: 'check_event_availability', params: { ...body, event_id: id } };
    return { tool: 'get_event_details', params: { ...body, event_id: id } };
  }
  if (at(0) === 'services' && at(1)) {
    const id = at(1);
    if (at(2) === 'availability') return { tool: 'check_service_availability', params: { ...body, service_id: id } };
    return { tool: 'get_service_details', params: { ...body, service_id: id } };
  }

  return { tool: segs.join('/').replace(/\//g, '_'), params: body };
}

function routeSegments(url: URL): string[] {
  const segs = url.pathname.split('/').filter(Boolean);
  const gateway = segs.indexOf('core-ai-gateway');
  if (gateway >= 0) return segs.slice(gateway + 1);
  const apiIdx = segs.findIndex((s, i) => s === 'api' && segs[i + 1] === 'v1');
  if (apiIdx >= 0) return segs.slice(apiIdx + 2);
  const v1Idx = segs.indexOf('v1');
  if (v1Idx >= 0) return segs.slice(v1Idx + 1);
  return segs;
}

/* Entree */

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) return json({ error: 'Backend non configure.' }, 500);

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const url = new URL(req.url);
  const segs = routeSegments(url);
  const origin = `${url.protocol}//${url.host}`;

  if (req.method === 'GET' && segs[0] === 'openapi.json') return json(await buildOpenApi(admin, origin));
  if (req.method === 'GET' && segs[0] === 'tools' && !segs[1]) {
    const { data } = await admin.from('core_ai_tools')
      .select('tool_key, label, description, domain, http_method, endpoint, required_permission, risk_level, requires_confirmation, input_schema, output_schema')
      .eq('is_active', true).order('tool_key', { ascending: true });
    return json({ ok: true, count: (data || []).length, data: data || [] });
  }

  const authHeader = str(req.headers.get('authorization'));
  const rawToken = str(req.headers.get('x-zifek-agent-token')) || str(req.headers.get('x-api-key'))
    || (authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '');

  if (!rawToken) return json({ error: 'Jeton d agent manquant (header x-zifek-agent-token).' }, 401);

  const { data: tokenRow, error: tokenErr } = await admin.from('core_ai_agent_tokens')
    .select('id, tenant_id, organization_id, user_id, scopes, status, expires_at')
    .eq('token_hash', lightHash(rawToken)).maybeSingle();

  const token = tokenRow as AgentTokenRow | null;
  if (tokenErr || !token) return json({ error: 'Jeton d agent invalide.' }, 401);
  if (token.status !== 'active') return json({ error: 'Jeton revoque.' }, 403);
  if (token.expires_at && new Date(token.expires_at).getTime() < Date.now()) return json({ error: 'Jeton expire.' }, 403);
  if (!token.user_id) return json({ error: 'Jeton non lie a un utilisateur : aucune action possible.' }, 403);

  await admin.from('core_ai_agent_tokens').update({ last_used_at: new Date().toISOString() }).eq('id', token.id);

  const body = req.method === 'GET' ? {} : await readJson(req);
  const getParams: Record<string, unknown> = {};
  url.searchParams.forEach((v, k) => { getParams[k] = v; });

  let tool = str(body.tool || body.tool_key || url.searchParams.get('tool'));
  let params = (body.params && typeof body.params === 'object' ? body.params : {}) as Record<string, unknown>;

  if (!tool) {
    const resolved = resolveRoute(req.method, segs, { ...getParams, ...body });
    if (resolved) {
      tool = resolved.tool;
      params = { ...resolved.params, ...params };
    }
  }
  if (!tool) return json({ error: 'Validation : route ou « tool » requise.' }, 422);

  const ctx: Ctx = {
    admin, token,
    organizationId: token.organization_id,
    tenantId: token.tenant_id,
    userId: token.user_id,
  };

  const started = Date.now();
  const logCall = async (opts: { status: string; authorized: boolean; count: number; error?: string; stage: string }) => {
    try {
      await admin.from('core_ai_tool_calls').insert({
        tenant_id: token.tenant_id,
        organization_id: token.organization_id,
        tool_key: tool,
        input: params,
        result_count: opts.count,
        status: opts.status,
        authorized: opts.authorized,
        actor_user_id: token.user_id,
        source: 'gateway_api_v1',
        error: opts.error || null,
        duration_ms: Date.now() - started,
      });
      await admin.from('core_ai_security_events').insert({
        tenant_id: token.tenant_id,
        organization_id: token.organization_id,
        actor_user_id: token.user_id,
        tool_key: tool,
        decision: opts.authorized ? 'allow' : 'deny',
        reason: opts.error || `Etape ${opts.stage} validee`,
        stage: opts.stage,
        path: `api_v1->${tool}->${opts.stage}`,
        metadata: params,
      });
    } catch {
      /* la journalisation ne bloque jamais */
    }
  };

  const { data: toolDef } = await admin.from('core_ai_tools')
    .select('tool_key, required_permission, is_active, requires_confirmation, risk_level')
    .eq('tool_key', tool).maybeSingle();
  if (!toolDef) {
    await logCall({ status: 'unknown_tool', authorized: false, count: 0, error: 'Outil inconnu', stage: 'validation' });
    return json({ error: 'Outil inconnu.', tool }, 404);
  }
  if (toolDef.is_active === false) {
    await logCall({ status: 'disabled', authorized: false, count: 0, error: 'Outil desactive', stage: 'validation' });
    return json({ error: 'Outil desactive.' }, 403);
  }
  if (!token.organization_id) {
    await logCall({ status: 'forbidden', authorized: false, count: 0, error: 'Isolation tenant', stage: 'tenant_isolation' });
    return json({ error: 'Jeton sans organisation : isolation impossible.' }, 403);
  }

  const scopes = scopesOf(token.scopes);
  const needed = WRITE_TOOLS.has(tool) ? 'write' : 'read';
  if (!hasScope(scopes, needed)) {
    await logCall({ status: 'forbidden', authorized: false, count: 0, error: `Scope ${needed} requis`, stage: 'authorization' });
    return json({ error: `Autorisation refusee : scope « ${needed} » requis.` }, 403);
  }

  if (CONFIRM_TOOLS.has(tool) && params.confirmed !== true) {
    await logCall({ status: 'confirmation_required', authorized: true, count: 0, stage: 'confirmation' });
    return json({
      ok: false,
      tool,
      confirmation_required: true,
      error: 'Confirmation explicite de l utilisateur requise avant execution de cette action.',
    }, 409);
  }

  const result = await dispatch(ctx, tool, params);

  if (!result.ok) {
    await logCall({ status: 'error', authorized: true, count: 0, error: result.error, stage: 'execution' });
    return json({ ok: false, tool, error: result.error, data: [], count: 0, status: result.status }, 200);
  }

  await logCall({ status: 'ok', authorized: true, count: result.data.length, stage: 'execution' });
  return json({
    ok: true,
    tool,
    count: result.data.length,
    data: result.data,
    status: result.status || 'success',
    identity: { user_id: token.user_id, organization_id: token.organization_id },
  });
});
