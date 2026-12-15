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
  conversation_key?: string | null;
}

interface Ctx {
  admin: any;
  token: AgentTokenRow;
  organizationId: number | null;
  tenantId: number | null;
  userId: number | null;
  /**
   * Jeton emis par l administrateur (scope « platform »). Il couvre TOUT
   * le systeme Zifek : produits, services, annonces et reservations de
   * n importe quel vendeur, sans filtrage par organisation.
   */
  globalAccess?: boolean;
  /** Conversation (chat AnythingLLM) qui porte le panier quand aucun user_id n'est fourni. */
  chatId?: string | null;
  /** Session navigateur/agent qui porte le panier quand ni user_id ni chat_id ne sont fournis. */
  sessionId?: string | null;
  origin?: string;
}

const scopesOf = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);
const hasScope = (scopes: string[], needed: string): boolean => scopes.includes('*') || scopes.includes(needed);

const WRITE_TOOLS = new Set([
  'add_to_cart', 'add_multiple_to_cart', 'update_cart_item', 'remove_from_cart', 'clear_cart',
  'add_annonce_to_cart', 'add_marketplace_to_cart',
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
  'update_my_preferences', 'create_support_ticket', 'update_product_stock', 'add_product_to_cart',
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

/* ------------------------------------------------------------------
   TARIFICATION REELLE DES HEBERGEMENTS
   Un prix stocke a 0 n'est jamais interprete comme « gratuit ». On lit
   la valeur reelle (bien, puis unite/chambre) et on declare le tarif
   indisponible quand aucun montant exploitable n'existe.
------------------------------------------------------------------ */

interface AccommodationPricing {
  price_available: boolean;
  price_per_night: number | null;
  raw_price: number | null;
  price_source: string | null;
  currency: string;
  reason: string | null;
}

const usablePrice = (v: number | null): v is number => v != null && Number.isFinite(v) && v > 0;

async function resolveAccommodationPricing(admin: any, propertyId: number, unitId: number | null): Promise<AccommodationPricing> {
  const { data: prop } = await admin.from('hebergement_properties')
    .select('id, price, currency').eq('id', propertyId).maybeSingle();
  const currency = prop && prop.currency ? String(prop.currency) : 'MAD';
  const propertyPrice = prop && prop.price != null ? Number(prop.price) : null;

  let unitPrice: number | null = null;
  if (unitId) {
    const { data: unit } = await admin.from('hebergement_units')
      .select('id, price').eq('id', unitId).eq('property_id', propertyId).maybeSingle();
    if (unit && unit.price != null) unitPrice = Number(unit.price);
  }

  if (usablePrice(unitPrice)) {
    return { price_available: true, price_per_night: unitPrice, raw_price: unitPrice, price_source: 'unit', currency, reason: null };
  }
  if (usablePrice(propertyPrice)) {
    return {
      price_available: true,
      price_per_night: propertyPrice,
      raw_price: propertyPrice,
      price_source: unitId ? 'property_fallback' : 'property',
      currency,
      reason: null,
    };
  }
  return {
    price_available: false,
    price_per_night: null,
    raw_price: unitPrice != null ? unitPrice : propertyPrice,
    price_source: null,
    currency,
    reason: 'price_not_configured',
  };
}

interface AccommodationCapacity {
  capacity: number | null;
  source: string | null;
}

async function resolveAccommodationCapacity(admin: any, propertyId: number, unitId: number | null): Promise<AccommodationCapacity> {
  if (unitId) {
    const { data: unit } = await admin.from('hebergement_units')
      .select('id, capacity').eq('id', unitId).eq('property_id', propertyId).maybeSingle();
    if (unit && unit.capacity != null) return { capacity: Number(unit.capacity), source: 'unit' };
  }
  const { data: prop } = await admin.from('hebergement_properties')
    .select('id, capacity').eq('id', propertyId).maybeSingle();
  if (prop && prop.capacity != null) return { capacity: Number(prop.capacity), source: 'property' };
  return { capacity: null, source: null };
}

async function accommodationConditions(admin: any, propertyId: number) {
  const { data } = await admin.from('hebergement_cancellation_policies')
    .select('name, description, free_cancel_days, penalty_percent')
    .eq('property_id', propertyId).limit(10);
  const rows = (data || []) as Record<string, unknown>[];
  if (rows.length === 0) {
    return {
      source: 'default_policy',
      conditions: [
        'Aucune politique specifique n est enregistree pour cet hebergement.',
        'Annulation gratuite jusqu a 48 h avant l arrivee.',
        'Entre 48 h et 24 h avant l arrivee : 50 % du montant retenus.',
        'Moins de 24 h avant l arrivee : la premiere nuit est due.',
      ],
    };
  }
  return {
    source: 'hebergement_cancellation_policies',
    conditions: rows.map((r) => {
      const parts: string[] = [str(r.name) || 'Politique d annulation'];
      const freeDays = num(r.free_cancel_days);
      const penalty = num(r.penalty_percent);
      if (freeDays != null) parts.push(`gratuit jusqu a ${freeDays} jour(s) avant l arrivee`);
      if (penalty != null) parts.push(`penalite ${penalty} %`);
      if (str(r.description)) parts.push(str(r.description));
      return parts.join(' · ');
    }),
  };
}

async function accommodationQuote(admin: any, params: Record<string, unknown>) {
  const bad = (status: number, code: string, error: string) => ({ ok: false as const, status, code, error });

  const propertyId = n0(params.accommodation_id || params.property_id || params.resource_id);
  const checkIn = str(params.check_in || params.checkIn);
  const checkOut = str(params.check_out || params.checkOut);
  const unitId = num(params.unit_id || params.room_id);

  if (!propertyId) return bad(422, 'accommodation_id_required', 'Validation : accommodation_id est requis.');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkIn) || !/^\d{4}-\d{2}-\d{2}$/.test(checkOut)) {
    return bad(422, 'invalid_dates', 'check_in et check_out sont obligatoires au format YYYY-MM-DD.');
  }
  const nights = nightsBetween(checkIn, checkOut);
  if (nights <= 0) return bad(422, 'invalid_range', 'La date de depart doit suivre la date d arrivee.');

  const guestsRaw = num(params.guests ?? params.travelers ?? params.party_size ?? params.voyageurs);
  if (guestsRaw == null || guestsRaw <= 0) {
    return bad(422, 'invalid_guests', 'Validation : guests est requis et doit etre superieur a 0.');
  }
  const guests = Math.floor(guestsRaw);

  const { data: prop } = await admin.from('hebergement_properties')
    .select('id, name, city, region, country, currency, published, booking_mode')
    .eq('id', propertyId).maybeSingle();
  if (!prop || prop.published !== true) {
    return bad(404, 'accommodation_not_found', `Aucun hebergement publie avec l identifiant ${propertyId}.`);
  }

  const pricing = await resolveAccommodationPricing(admin, propertyId, unitId);
  const capacityInfo = await resolveAccommodationCapacity(admin, propertyId, unitId);
  const conditions = await accommodationConditions(admin, propertyId);
  const availability = await checkAvailability(admin, {
    resource_type: unitId ? 'room' : 'accommodation',
    resource_id: unitId || propertyId,
    accommodation_id: propertyId,
    check_in: checkIn, check_out: checkOut, guests,
  });

  const capacityOk = capacityInfo.capacity == null ? null : guests <= capacityInfo.capacity;
  const subtotal = pricing.price_available ? round2((pricing.price_per_night as number) * nights) : null;
  const fees = 0;
  const taxes = 0;
  const discount = 0;
  const estimated = subtotal == null ? null : round2(subtotal + fees + taxes - discount);

  const blockers: string[] = [];
  if (!pricing.price_available) blockers.push('price_not_configured');
  if (capacityOk === false) blockers.push('capacity_exceeded');
  if (availability.available !== true) blockers.push(availability.reliable ? 'not_available' : 'availability_unverified');

  return {
    ok: true as const,
    quote: {
      accommodation_id: propertyId,
      accommodation_name: str(prop.name),
      city: prop.city || null,
      unit_id: unitId,
      booking_mode: prop.booking_mode || null,
      check_in: checkIn,
      check_out: checkOut,
      nights,
      guests,
      capacity: capacityInfo.capacity,
      capacity_source: capacityInfo.source,
      capacity_ok: capacityOk,
      price_available: pricing.price_available,
      price_per_night: pricing.price_per_night,
      raw_price: pricing.raw_price,
      price_source: pricing.price_source,
      price_reason: pricing.reason,
      currency: pricing.currency,
      subtotal,
      fees,
      taxes,
      discount,
      estimated_total: estimated,
      fees_note: 'Aucun bareme de taxes ni de frais n est configure pour cet hebergement : ces montants restent a 0 et ne sont pas inventes.',
      pricing_note: 'Sources verifiees dans cet ordre : hebergement_units.price puis hebergement_properties.price. Le schema Zifek ne contient aucune table de saison, d option ou de taxe : ces montants ne sont jamais inventes.',
      quotable: blockers.length === 0,
      blockers,
      conditions: conditions.conditions,
      policy_source: conditions.source,
      availability: {
        available: availability.available,
        reliable: availability.reliable,
        source: availability.source,
        reason: availability.reason || null,
        conflicts: availability.details ? availability.details.conflicts ?? null : null,
      },
      generated_at: new Date().toISOString(),
    },
  };
}

async function accommodationPreview(admin: any, ctx: Ctx, params: Record<string, unknown>) {
  if (!ctx.userId) {
    return { ok: false as const, status: 401, code: 'auth_required', error: 'Authentification requise pour preparer une reservation.' };
  }
  const result = await accommodationQuote(admin, params);
  if (!result.ok) return { ok: false as const, status: result.status, code: result.code, error: result.error };
  const quote = result.quote;

  if (!quote.price_available) {
    return {
      ok: true as const,
      preview: {
        preview_ready: false,
        intent_ref: null,
        blockers: quote.blockers,
        reason: 'price_not_configured',
        message: `Aucun tarif exploitable n est enregistre : le prix stocke est ${quote.raw_price == null ? 'absent' : String(quote.raw_price) + ' ' + quote.currency}, il n est pas interprete comme gratuit. Le devis ne peut pas devenir payable tant qu un tarif reel n est pas configure par le prestataire.`,
        quote,
      },
    };
  }

  if (quote.blockers.length > 0) {
    return {
      ok: true as const,
      preview: {
        preview_ready: false,
        intent_ref: null,
        blockers: quote.blockers,
        message: 'Apercu refuse : ' + quote.blockers.join(', ') + '. Aucune reservation n a ete creee.',
        quote,
      },
    };
  }

  const created = await createIntent(admin, ctx, {
    resource_type: quote.unit_id ? 'room' : 'accommodation',
    resource_id: quote.unit_id || quote.accommodation_id,
    accommodation_id: quote.accommodation_id,
    unit_id: quote.unit_id,
    check_in: quote.check_in,
    check_out: quote.check_out,
    guests: quote.guests,
    source: 'zifek_ai_preview',
  });
  if (!created.ok) {
    return { ok: false as const, status: 422, code: 'preview_failed', error: errOf(created) || 'Preparation impossible.' };
  }

  return {
    ok: true as const,
    preview: {
      preview_ready: true,
      intent_ref: created.intentRef,
      intent_id: created.intentId,
      status: 'draft',
      blockers: [] as string[],
      summary: {
        provider: quote.accommodation_name,
        resource: (quote.unit_id ? 'Unite ' : 'Hebergement ') + quote.accommodation_id,
        city: quote.city,
        check_in: quote.check_in,
        check_out: quote.check_out,
        nights: quote.nights,
        guests: quote.guests,
        price_per_night: quote.price_per_night,
        subtotal: quote.subtotal,
        fees: quote.fees,
        taxes: quote.taxes,
        total: created.quote.total,
        currency: quote.currency,
      },
      conditions: quote.conditions,
      policy_source: quote.policy_source,
      availability: quote.availability,
      hold_minutes: 15,
      note: 'Aucune reservation definitive n a ete creee. La confirmation explicite (create_booking avec confirmed=true) reste obligatoire.',
    },
  };
}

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
      const nights = nightsBetween(checkIn, checkOut);
      if (nights <= 0) return { ok: true, available: false, reliable: true, source: 'hebergement_reservations', reason: 'La date de depart doit suivre l arrivee.' };

      const unitId = type === 'room'
        ? id
        : num(params.unit_id || params.room_id);
      const propertyId = type === 'room' ? Number(resource.propertyId) : id;
      const pricing = await resolveAccommodationPricing(admin, propertyId, unitId);
      const capacityInfo = await resolveAccommodationCapacity(admin, propertyId, unitId);

      let query = admin.from('hebergement_reservations')
        .select('id, status')
        .eq('property_id', propertyId)
        .lt('check_in', checkOut).gt('check_out', checkIn);
      if (type === 'room') query = query.eq('unit_id', id);
      const { data: booked } = await query;
      const active = ((booked || []) as Record<string, unknown>[]).filter((b) => {
        const s = String(b.status || '').toLowerCase();
        return !['cancelled', 'canceled', 'refused', 'expired'].includes(s);
      });

      const guests = num(params.guests ?? params.party_size ?? params.travelers ?? params.voyageurs);
      const guestsOk = guests == null || guests <= 0
        ? null
        : capacityInfo.capacity == null ? null : guests <= capacityInfo.capacity;
      const available = active.length === 0 && guestsOk !== false;
      const reason = guestsOk === false
        ? `Capacite maximale : ${capacityInfo.capacity} voyageur(s) — ${guests} demande(s).`
        : active.length > 0
          ? 'Deja reserve sur cette plage.'
          : 'Disponible sur cette plage.';

      return {
        ok: true, available, reliable: true, source: 'hebergement_reservations', reason,
        details: {
          accommodation_id: propertyId,
          unit_id: unitId,
          check_in: checkIn,
          check_out: checkOut,
          nights,
          guests: guests == null ? null : guests,
          capacity: capacityInfo.capacity,
          capacity_source: capacityInfo.source,
          guests_ok: guestsOk,
          conflicts: active.length,
          price_available: pricing.price_available,
          price_per_night: pricing.price_per_night,
          raw_price: pricing.raw_price,
          price_source: pricing.price_source,
          estimated_total: pricing.price_available ? round2((pricing.price_per_night as number) * nights) : null,
          currency: pricing.currency,
          price_reason: pricing.reason,
        },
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
      const unitId = payload.unit_id != null ? Number(payload.unit_id) : (type === 'room' ? ids : null);
      const stayIn = String(payload.check_in || '');
      const stayOut = String(payload.check_out || '');
      const guests = n0(payload.guests) || 1;
      const stayNights = nightsBetween(stayIn, stayOut);
      if (stayNights <= 0) {
        return { ok: false as const, error: 'Dates invalides : la date de depart doit suivre la date d arrivee.' };
      }

      // 1. Tarif reel : jamais 0 interprete comme gratuit.
      const pricing = await resolveAccommodationPricing(admin, propertyId, unitId);
      if (!pricing.price_available) {
        await admin.from('core_booking_intents')
          .update({ status: 'blocked', error: 'price_not_configured', updated_at: new Date().toISOString() })
          .eq('id', intent.id);
        return { ok: false as const, error: 'Tarif non configure (price_not_configured) : la reservation ne peut pas etre confirmee ni rendue payable.' };
      }

      // 2. Capacite reelle.
      const capacityInfo = await resolveAccommodationCapacity(admin, propertyId, unitId);
      if (capacityInfo.capacity != null && guests > capacityInfo.capacity) {
        return { ok: false as const, error: `Capacite maximale de ${capacityInfo.capacity} voyageur(s) — ${guests} demande(s).` };
      }

      // 3. Detection de reservation en double pour cet utilisateur.
      const { data: existingRows } = await admin.from('hebergement_reservations')
        .select('id, status, customer_id')
        .eq('property_id', propertyId)
        .eq('customer_id', ctx.userId)
        .lt('check_in', stayOut)
        .gt('check_out', stayIn);
      const duplicate = ((existingRows || []) as Record<string, unknown>[]).find((r) => {
        const s = String(r.status || '').toLowerCase();
        return !['cancelled', 'canceled', 'refused', 'expired'].includes(s);
      });
      if (duplicate) {
        await admin.from('core_booking_intents')
          .update({ status: 'confirmed', confirmed_entity_id: String(duplicate.id), updated_at: new Date().toISOString() })
          .eq('id', intent.id);
        return { ok: true as const, intentRef: ref, status: 'confirmed', bookingRef: String(duplicate.id), duplicate: true };
      }

      // 4. Revalidation du prix avant confirmation.
      const revalidatedTotal = round2((pricing.price_per_night as number) * stayNights);
      const previousTotal = n0(intent.total);
      if (!(previousTotal > 0) || Math.abs(revalidatedTotal - previousTotal) > 0.01) {
        await admin.from('core_booking_intents')
          .update({ status: 'draft', error: `price_changed:${revalidatedTotal}`, updated_at: new Date().toISOString() })
          .eq('id', intent.id);
        return {
          ok: false as const,
          error: `Tarif revalide : ${revalidatedTotal} ${pricing.currency} au lieu de ${previousTotal} ${pricing.currency}. Le devis doit etre relance et confirme a nouveau.`,
        };
      }

      const { data, error } = await admin.rpc('hebergement_create_reservation', {
        p_merchant_id: intent.provider_id ?? null,
        p_property_id: propertyId,
        p_unit_id: unitId,
        p_customer_id: ctx.userId,
        p_guest_name: guestName,
        p_guest_email: email,
        p_guest_phone: phone,
        p_check_in: stayIn,
        p_check_out: stayOut,
        p_guests: guests,
        p_price_per_night: pricing.price_per_night,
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

interface CartOwner {
  userId: number | null;
  chatId: string | null;
  sessionId: string | null;
}

/** Priorité d'identité du panier : user_id, puis conversation (chat), puis session. */
function cartOwnerOf(ctx: Ctx): CartOwner {
  return {
    userId: ctx.userId == null ? null : Number(ctx.userId),
    chatId: str(ctx.chatId) || null,
    sessionId: str(ctx.sessionId) || null,
  };
}

function hasCartOwner(ctx: Ctx): boolean {
  const owner = cartOwnerOf(ctx);
  return owner.userId != null || Boolean(owner.chatId) || Boolean(owner.sessionId);
}

/**
 * Panier de l'agent, rattaché à un user_id, à défaut à un chat_id, à
 * défaut à un session_id. Un index unique par identifiant garantit un
 * seul panier actif ; en cas de course, on relit la ligne existante.
 */
async function ensureCart(admin: any, ctx: Ctx): Promise<Record<string, unknown> | null> {
  const owner = cartOwnerOf(ctx);
  if (owner.userId == null && !owner.chatId && !owner.sessionId) return null;

  const selectExisting = async () => {
    let q = admin.from('core_carts').select('id, currency, coupon_code, user_id, chat_id, session_id');
    if (owner.userId != null) q = q.eq('user_id', owner.userId);
    else if (owner.chatId) q = q.eq('chat_id', owner.chatId);
    else q = q.eq('session_id', owner.sessionId);
    const { data } = await q.maybeSingle();
    return (data || null) as Record<string, unknown> | null;
  };

  const existing = await selectExisting();
  if (existing) return existing;

  const { data } = await admin.from('core_carts')
    .insert({
      tenant_id: ctx.tenantId,
      organization_id: ctx.organizationId,
      user_id: owner.userId,
      chat_id: owner.chatId,
      session_id: owner.sessionId,
      currency: 'MAD',
    })
    .select('id, currency, coupon_code, user_id, chat_id, session_id')
    .maybeSingle();
  if (data) return data as Record<string, unknown>;
  // Course concurrente : l'index unique a créé la ligne, on la relit.
  return selectExisting();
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
    reservations_pending: items.filter((i) => i.item_kind && i.item_kind !== 'product' && i.item_kind !== 'annonce').length,
  };
}

async function addProduct(admin: any, ctx: Ctx, params: Record<string, unknown>): Promise<CartViewResult> {
  const productId = n0(params.product_id);
  const quantity = Math.max(1, n0(params.quantity) || 1);
  const missing = (msg: string): CartViewResult => ({ ok: false, items: [], subtotal: 0, total: 0, currency: 'MAD', reservations_pending: 0, error: msg });
  if (!productId) return missing('Validation : product_id est requis.');
  const { data: product } = await admin.from('product_items')
    .select('id, name, price, currency, stock, media, discount_enabled, discount_price, status, idcommerce, owner, product_type')
    .eq('id', productId).maybeSingle();
  if (!product) return missing('Produit introuvable.');
  if (String(product.status || 'active') !== 'active') return missing('Produit non publie.');
  const price = product.discount_enabled && product.discount_price != null ? n0(product.discount_price) : n0(product.price);
  // Un produit digital (formation, ebook, abonnement...) n a pas de stock
  // physique : le controle de stock ne doit jamais bloquer son achat.
  const isDigital = ['digital', 'formation', 'cours', 'ebook', 'abonnement', 'service_numerique'].includes(
    String(product.product_type || '').toLowerCase(),
  );
  if (!isDigital && product.stock != null && Number(product.stock) < quantity) {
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

/**
 * Ajout au panier d une annonce de la marketplace.
 *
 * Les annonces (produits de vente ET services proposes) ne vivent pas
 * dans `product_items` mais dans `annonce`. Sans ce chemin dedie,
 * l agent ne pouvait ni les ajouter au panier ni les commander. Le
 * prix stocke est un texte : on le convertit ; une annonce sans prix
 * exploitable est refusee (jamais interpretee comme gratuite). Une
 * annonce indisponible est refusee. Aucune notion de stock physique.
 */
async function addAnnonce(admin: any, ctx: Ctx, params: Record<string, unknown>): Promise<CartViewResult> {
  const annonceId = n0(params.annonce_id || params.listing_id || params.resource_id || params.product_id || params.id);
  const quantity = Math.max(1, n0(params.quantity) || 1);
  const missing = (msg: string): CartViewResult => ({ ok: false, items: [], subtotal: 0, total: 0, currency: 'MAD', reservations_pending: 0, error: msg });
  if (!annonceId) return missing('Validation : annonce_id est requis.');
  const { data: annonce } = await admin.from('annonce')
    .select('id, titre, type, description, prix, ville, pays, image, disponible, idvendeur')
    .eq('id', annonceId).maybeSingle();
  if (!annonce) return missing('Annonce introuvable.');
  if (annonce.disponible === false) return missing('Cette annonce n est plus disponible.');
  const rawPrice = annonce.prix == null || annonce.prix === '' ? null : Number(annonce.prix);
  if (rawPrice == null || !Number.isFinite(rawPrice) || rawPrice <= 0) {
    return missing('Aucun prix exploitable sur cette annonce : elle ne peut pas etre commandee.');
  }
  const cart = await ensureCart(admin, ctx);
  if (!cart) return missing('Panier indisponible.');
  const cartId = Number(cart.id);

  // Idempotence : une meme annonce n apparait qu une fois (quantite cumulee).
  const { data: existing } = await admin.from('core_cart_items')
    .select('id, quantity').eq('cart_id', cartId).eq('item_kind', 'annonce').eq('ref_id', annonceId).maybeSingle();
  if (existing) {
    await admin.from('core_cart_items')
      .update({ quantity: n0(existing.quantity) + quantity, unit_price: rawPrice })
      .eq('id', existing.id);
  } else {
    await admin.from('core_cart_items').insert({
      cart_id: cartId,
      product_id: null,
      name: String(annonce.titre || `Annonce #${annonceId}`),
      unit_price: rawPrice,
      quantity,
      currency: 'MAD',
      merchant_id: annonce.idvendeur ?? null,
      image_url: annonce.image ? String(annonce.image) : null,
      item_kind: 'annonce',
      ref_type: 'annonce',
      ref_id: annonceId,
      metadata: { listing_type: annonce.type ? String(annonce.type) : null, city: annonce.ville || null },
    });
  }
  return cartView(admin, ctx);
}

async function addMixed(admin: any, ctx: Ctx, params: Record<string, unknown>): Promise<CartViewResult & { added: number; rejected: Record<string, unknown>[]; note?: string }> {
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
    if (kind === 'annonce') {
      const res = await addAnnonce(admin, ctx, item);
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
  if (!hasCartOwner(ctx)) return { ok: false as const, error: 'Aucun identifiant de panier (user, chat ou session).' };
  const summary = await checkoutSummary(admin, ctx);
  const amount = summary.total;
  if (!(amount > 0)) return { ok: false as const, error: 'Aucun montant a payer : le panier est vide.' };
  const sessionRef = randomRef('pay');
  const cart = await ensureCart(admin, ctx);
  const { data, error } = await admin.from('core_payment_sessions').insert({
    tenant_id: ctx.tenantId, organization_id: ctx.organizationId, user_id: ctx.userId ?? null,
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

/* Types d annonce marketplace : l agent raisonne en vente / location /
   service, la base stocke « produits » / « services ». On accepte les
   deux vocabulaires et on ne filtre que les annonces. */
const ANNONCE_TYPE_ALIASES: Record<string, string[]> = {
  vente: ['produits', 'produit', 'vente', 'vente_produit', 'achat'],
  produits: ['produits', 'produit', 'vente', 'vente_produit', 'achat'],
  produit: ['produits', 'produit', 'vente', 'vente_produit', 'achat'],
  achat: ['produits', 'produit', 'vente', 'vente_produit', 'achat'],
  location: ['location', 'location_produit', 'louer', 'location_immobiliere'],
  louer: ['location', 'location_produit', 'louer', 'location_immobiliere'],
  service: ['services', 'service', 'prestation', 'prestations'],
  services: ['services', 'service', 'prestation', 'prestations'],
  prestation: ['services', 'service', 'prestation', 'prestations'],
};

function gwAnnonceTypes(raw: unknown): string[] {
  const key = foldKey(raw);
  if (!key) return [];
  return ANNONCE_TYPE_ALIASES[key] || [key];
}

const GW_TRUTHY = new Set(['1', 'true', 'yes', 'oui', 'vrai']);

function gwTruthy(value: unknown): boolean {
  if (value === true) return true;
  return GW_TRUTHY.has(str(value).toLowerCase());
}

/** Jours candidats pour une date : numéro (0-6) et nom anglais. */
function gwWeekdays(date: string): string[] {
  const d = new Date(`${date}T12:00:00Z`);
  const dow = d.getUTCDay();
  const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  return [String(dow), names[dow]].filter(Boolean);
}

/**
 * Réservabilité réelle d'annonces marketplace.
 *
 * Une annonce n'est réservable que si son vendeur expose une prestation
 * active (`booking_services.statut = 1`). Une date fournie exige un
 * créneau d'ouverture ce jour-là ; une heure fournie exige qu'aucun
 * rendez-vous confirmé ne l'occupe déjà. Rien n'est supposé : en
 * l'absence de calendrier réel, `reservable` vaut false.
 */
async function annotateAnnonceReservability(
  admin: any,
  rows: Record<string, unknown>[],
  date: string,
  time: string,
): Promise<Record<string, unknown>[]> {
  if (rows.length === 0) return rows;

  const sellerIds = [...new Set(
    rows.map((r) => Number(r.idvendeur)).filter((n) => Number.isFinite(n) && n > 0),
  )];
  const serviceByOwner = new Map<number, { id: number; duration: number | null }[]>();

  if (sellerIds.length > 0) {
    const { data: services } = await admin.from('booking_services')
      .select('id, owner, duration').in('owner', sellerIds).eq('statut', 1);
    ((services || []) as Record<string, unknown>[]).forEach((s) => {
      const owner = Number(s.owner);
      if (!Number.isFinite(owner)) return;
      const list = serviceByOwner.get(owner) || [];
      list.push({ id: Number(s.id), duration: s.duration == null ? null : Number(s.duration) });
      serviceByOwner.set(owner, list);
    });
  }

  const allServiceIds = [...serviceByOwner.values()].flat().map((s) => s.id);
  const windowsByService = new Map<number, { start: string; end: string }[]>();
  const busyKeys = new Set<string>();

  if (date && allServiceIds.length > 0) {
    const candidates = new Set(gwWeekdays(date).map((c) => c.toLowerCase()));
    const { data: wins } = await admin.from('booking_availabilities')
      .select('service_id, day_of_week, start_time, end_time').in('service_id', allServiceIds);
    ((wins || []) as Record<string, unknown>[]).forEach((w) => {
      const day = str(w.day_of_week).toLowerCase();
      if (!candidates.has(day)) return;
      const list = windowsByService.get(Number(w.service_id)) || [];
      list.push({ start: str(w.start_time).slice(0, 5), end: str(w.end_time).slice(0, 5) });
      windowsByService.set(Number(w.service_id), list);
    });

    if (time) {
      const { data: appts } = await admin.from('booking_appointments')
        .select('service_id, time, status').in('service_id', allServiceIds).eq('date', date);
      ((appts || []) as Record<string, unknown>[]).forEach((a) => {
        const status = str(a.status).toLowerCase();
        if (['cancelled', 'canceled', 'refused', 'expired'].includes(status)) return;
        if (str(a.time).slice(0, 5) !== time) return;
        busyKeys.add(`${Number(a.service_id)}|${time}`);
      });
    }
  }

  const wantedTime = time ? hhmmToMinutes(time) : null;

  return rows.map((r) => {
    const sellerId = Number(r.idvendeur);
    const services = Number.isFinite(sellerId) ? serviceByOwner.get(sellerId) || [] : [];
    if (services.length === 0) {
      return { ...r, reservable: false, booking_service_id: null, booking_note: 'Aucune prestation reservable publiee par ce vendeur.' };
    }
    if (!date) {
      return { ...r, reservable: true, booking_service_id: services[0].id, booking_note: null };
    }
    const openServices = services.filter((s) => (windowsByService.get(s.id) || []).length > 0);
    if (openServices.length === 0) {
      return { ...r, reservable: false, booking_service_id: null, booking_note: 'Ferme ce jour-la.' };
    }
    if (wantedTime == null) {
      return { ...r, reservable: true, booking_service_id: openServices[0].id, booking_note: null };
    }
    const freeService = openServices.find((s) => {
      const windows = windowsByService.get(s.id) || [];
      const inWindow = windows.some((w) => {
        const start = hhmmToMinutes(w.start);
        const end = hhmmToMinutes(w.end);
        return start >= 0 && end > start && wantedTime >= start && wantedTime < end;
      });
      return inWindow && !busyKeys.has(`${s.id}|${time}`);
    });
    return {
      ...r,
      reservable: Boolean(freeService),
      booking_service_id: freeService ? freeService.id : null,
      booking_note: freeService ? null : 'Creneau non disponible.',
    };
  });
}

async function searchAnnonces(admin: any, params: Record<string, unknown>) {
  const q = str(params.q || params.query || params.search);
  const city = str(params.city || params.ville);
  const wantedTypes = gwAnnonceTypes(params.annonce_type || params.type_annonce || params.listing_type || params.annonce_kind);
  const wantsReservable = gwTruthy(params.reservable ?? params.with_booking ?? params.bookable ?? params.booking_enabled);
  const bookingDate = str(params.date || params.booking_date);
  const bookingTime = str(params.time || params.booking_time).slice(0, 5);

  let query = admin.from('annonce')
    .select('id, titre, type, description, prix, ville, pays, image, disponible, idvendeur')
    .order('id', { ascending: false })
    .limit(Math.min(n0(params.limit) || 20, 50));
  if (q) query = query.or(`titre.ilike.%${q}%,description.ilike.%${q}%`);
  if (city) query = query.ilike('ville', `%${city}%`);
  const { data, error } = await query;
  if (error) throw error;

  const base = ((data || []) as Record<string, unknown>[])
    .filter((r) => r.disponible !== false)
    .filter((r) => wantedTypes.length === 0 || wantedTypes.includes(foldKey(r.type)))
    .map((r) => ({
      id: Number(r.id),
      titre: r.titre ? String(r.titre) : null,
      name: r.titre ? String(r.titre) : null,
      type: r.type ? String(r.type) : null,
      description: r.description ? String(r.description) : null,
      prix: r.prix == null || r.prix === '' ? null : Number(r.prix),
      price: r.prix == null || r.prix === '' ? null : Number(r.prix),
      ville: r.ville ? String(r.ville) : null,
      city: r.ville ? String(r.ville) : null,
      image: r.image ? String(r.image) : null,
      disponible: r.disponible !== false,
      idvendeur: r.idvendeur == null ? null : Number(r.idvendeur),
    }));

  if (!wantsReservable) return base;

  // Seules les annonces de type « service » portent une réservation.
  const serviceRows = base.filter((r) => foldKey((r as Record<string, unknown>).type) === 'services');
  const annotated = await annotateAnnonceReservability(admin, serviceRows, bookingDate, bookingTime);
  return annotated.filter((r) => r.reservable === true);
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
  return ((data || []) as Record<string, unknown>[]).map((r) => {
    const stored = r.price == null ? null : Number(r.price);
    const available = stored != null && Number.isFinite(stored) && stored > 0;
    return {
      ...r,
      price: stored,
      price_available: available,
      price_per_night: available ? stored : null,
      price_note: available ? null : 'price_not_configured',
    };
  });
}

async function searchEvents(admin: any, params: Record<string, unknown>) {
  const q = str(params.q || params.query);
  let query = admin.from('events')
    .select('id, title, description, start_datetime, end_datetime, capacity, price, currency, location, status, registration_open, id_user, cover_image, images, videos')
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

async function searchAll(admin: any, params: Record<string, unknown>, origin = '') {
  const [businesses, products, services, accommodations, events, restaurants, guides, annonces] = await Promise.all([
    searchBusinesses(admin, { ...params, limit: 10 }).catch(() => []),
    searchProducts(admin, { ...params, limit: 10 }).catch(() => []),
    searchServices(admin, { ...params, limit: 10 }).catch(() => []),
    searchAccommodations(admin, { ...params, limit: 10 }).catch(() => []),
    searchEvents(admin, { ...params, limit: 10 }).catch(() => []),
    searchResources(admin, 'restaurant', { ...params, limit: 10 }).catch(() => []),
    searchResources(admin, 'guide', { ...params, limit: 10 }).catch(() => []),
    searchAnnonces(admin, { ...params, limit: 10 }).catch(() => []),
  ]);

  // Chaque resultat est enrichi (vendeur + images) avant d etre renvoye.
  const attach = async (type: string, rows: unknown) => gwAttachVendor(admin, type, rows, origin);
  return [
    ...(await attach('business', businesses)).map((r) => ({ type: 'business', ...r })),
    ...(await attach('product', products)).map((r) => ({ type: 'product', ...r })),
    ...(await attach('service', services)).map((r) => ({ type: 'service', ...r })),
    ...(await attach('accommodation', accommodations)).map((r) => ({ type: 'accommodation', ...r })),
    ...(await attach('event', events)).map((r) => ({ type: 'event', ...r })),
    ...(await attach('restaurant', restaurants)).map((r) => ({ type: 'restaurant', ...r })),
    ...(await attach('guide', guides)).map((r) => ({ type: 'guide', ...r })),
    ...(await attach('annonce', annonces)).map((r) => ({ type: 'annonce', ...r })),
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

/* ------------------------------------------------------------------
   MEDIAS UNIFIES & ZCALENDAR — outils transversaux
   Toutes les donnees proviennent de colonnes/tables reellement
   existantes. Aucun media, prix ou creneau n'est invente.
------------------------------------------------------------------ */

const MEDIA_TYPE_ALIASES: Record<string, string> = {
  product: 'product', products: 'product', produit: 'product', produits: 'product',
  service: 'service', services: 'service',
  accommodation: 'accommodation', accommodations: 'accommodation', hebergement: 'accommodation', hebergements: 'accommodation', hotel: 'accommodation', lodging: 'accommodation',
  event: 'event', events: 'event', evenement: 'event', evenements: 'event',
  business: 'business', businesses: 'business', commerce: 'business', commerces: 'business',
  restaurant: 'restaurant', restaurants: 'restaurant',
  guide: 'guide', guides: 'guide',
  transport: 'transport', transports: 'transport',
  activity: 'activity', activities: 'activity', activite: 'activity',
  annonce: 'annonce', annonces: 'annonce',
};

const MEDIA_DETAIL_PATH: Record<string, string> = {
  product: '/produit/', service: '/service/', accommodation: '/hebergement/', event: '/events/', annonce: '/annonce/',
};

function foldKey(value: unknown): string {
  return String(value == null ? '' : value)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z_]/g, '');
}

function mediaTypeOf(value: unknown): string {
  return MEDIA_TYPE_ALIASES[foldKey(value)] || '';
}

function mediaUrl(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    return mediaUrl(rec.url ?? rec.src ?? rec.path ?? rec.href ?? rec.file ?? null);
  }
  return null;
}

interface GwMediaItem { url: string; type: 'image' | 'video'; title: string | null; thumbnail: string | null; caption: string | null; sort: number }

const GW_MEDIA_KEYS = ['images', 'image', 'photos', 'photo', 'gallery', 'galerie', 'videos', 'video', 'media', 'medias', 'items', 'pictures', 'files'];

function gwDedupe(raw: GwMediaItem[]): GwMediaItem[] {
  const seen = new Set<string>();
  return raw.filter((m) => {
    const key = m.type + '|' + m.url;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function gwPublicOrigin(url: URL): string {
  const host = url.host || '';
  const internal = /(supabase\.local|localhost|127\.0\.0\.1|:8080)/.test(host) || !host.includes('.');
  if (!internal) return url.protocol + '//' + host;
  const configured = Deno.env.get('PUBLIC_APP_URL') || Deno.env.get('SITE_URL') || Deno.env.get('APP_URL') || '';
  return (configured || 'https://zifek.fr').replace(/\/+$/, '');
}

function collectMedia(value: unknown, kind: 'image' | 'video', out: GwMediaItem[]): void {
  if (value == null) return;
  if (typeof value === 'string') {
    const t = value.trim();
    if (!t) return;
    if (t.startsWith('[') || t.startsWith('{')) {
      try {
        collectMedia(JSON.parse(t), kind, out);
        return;
      } catch {
        return;
      }
    }
    const url = mediaUrl(t);
    if (url) out.push({ url, type: kind, title: null, thumbnail: null, caption: null, sort: out.length });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v) => collectMedia(v, kind, out));
    return;
  }
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const declared = String(rec.type || rec.kind || rec.media_type || rec.mime_type || '').toLowerCase();
    const itemKind: 'image' | 'video' = declared.includes('video') ? 'video' : (declared.includes('image') || declared.includes('photo')) ? 'image' : kind;
    const url = mediaUrl(rec.url ?? rec.src ?? rec.path ?? rec.href ?? rec.file ?? null);
    if (url) {
      out.push({
        url,
        type: itemKind,
        title: str(rec.title) || str(rec.name) || null,
        thumbnail: mediaUrl(rec.thumbnail_url ?? rec.thumbnail ?? rec.poster ?? rec.preview ?? null),
        caption: str(rec.caption) || str(rec.alt) || null,
        sort: num(rec.sort_order) ?? out.length,
      });
      return;
    }
    Object.entries(rec).forEach(([k, v]) => {
      if (!GW_MEDIA_KEYS.includes(k.toLowerCase())) return;
      collectMedia(v, k.toLowerCase().includes('video') ? 'video' : kind, out);
    });
  }
}

interface GwMediaSource {
  title: string;
  raw: GwMediaItem[];
  cover: string | null;
  source: string;
  href: string | null;
  note: string | null;
  record: Record<string, unknown> | null;
}

async function gwMediaSource(admin: any, type: string, id: number): Promise<GwMediaSource | null> {
  if (!type || !id) return null;

  if (type === 'product') {
    const { data } = await admin.from('product_items')
      .select('id, name, description, price, currency, stock, media, videos, status, ville, idcommerce, owner, discount_enabled, discount_price, product_type')
      .eq('id', id).maybeSingle();
    if (!data) return null;
    const raw: GwMediaItem[] = [];
    collectMedia(data.media, 'image', raw);
    collectMedia(data.videos, 'video', raw);
    return {
      title: String(data.name || 'Produit'), raw,
      cover: (raw.find((m) => m.type === 'image') || {}).url || null,
      source: 'product_items.media + product_items.videos',
      href: '/produit/' + String(id), note: null, record: data as Record<string, unknown>,
    };
  }

  if (type === 'accommodation') {
    const { data } = await admin.from('hebergement_properties')
      .select('id, name, description, type, city, region, country, address, capacity, price, currency, cover_image, published, booking_mode')
      .eq('id', id).maybeSingle();
    if (!data) return null;
    const raw: GwMediaItem[] = [];
    if (data.cover_image) collectMedia(data.cover_image, 'image', raw);
    const { data: rows } = await admin.from('hebergement_media')
      .select('id, url, type, caption, sort_order, is_cover, unit_id')
      .eq('property_id', id).order('sort_order', { ascending: true });
    const gallery = (rows || []) as Record<string, unknown>[];
    const { data: units } = await admin.from('hebergement_units').select('id, name, capacity, price').eq('property_id', id);
    const unitIds = ((units || []) as Record<string, unknown>[]).map((u) => Number(u.id)).filter((n) => Number.isFinite(n));
    let unitGallery: Record<string, unknown>[] = [];
    if (unitIds.length > 0) {
      const { data: um } = await admin.from('hebergement_media')
        .select('id, url, type, caption, sort_order, is_cover, unit_id')
        .in('unit_id', unitIds).order('sort_order', { ascending: true });
      unitGallery = (um || []) as Record<string, unknown>[];
    }
    [...gallery, ...unitGallery].forEach((row) => {
      const url = mediaUrl(row.url);
      if (!url) return;
      raw.push({
        url,
        type: String(row.type || '').toLowerCase().includes('video') ? 'video' : 'image',
        title: null, thumbnail: null, caption: str(row.caption) || null,
        sort: num(row.sort_order) ?? raw.length,
      });
    });
    return {
      title: String(data.name || 'Hebergement'), raw,
      cover: data.cover_image ? String(data.cover_image) : null,
      source: 'hebergement_properties.cover_image + hebergement_media',
      href: '/hebergement/' + String(id),
      note: raw.length === 0 ? 'Aucun media enregistre pour cet hebergement.' : null,
      record: { ...(data as Record<string, unknown>), units: units || [] },
    };
  }

  if (type === 'service') {
    const { data } = await admin.from('services')
      .select('id, titre, description, detailssup, product_image, video, prix, ville, idvendeur, categorieservices, slug')
      .eq('id', id).maybeSingle();
    if (!data) return null;
    const raw: GwMediaItem[] = [];
    if (data.product_image) collectMedia(data.product_image, 'image', raw);
    if (data.video) collectMedia(data.video, 'video', raw);
    return {
      title: String(data.titre || 'Service'), raw,
      cover: (raw.find((m) => m.type === 'image') || {}).url || null,
      source: 'services.product_image + services.video',
      href: '/service/' + String(id),
      note: raw.length === 0 ? 'Ce service n a aucune image ni video enregistree.' : null,
      record: data as Record<string, unknown>,
    };
  }

  if (type === 'business') {
    const { data } = await admin.from('core_business_profiles')
      .select('id, name, slug, logo, cover, description, short_description, category, city, country, address, phone, website, hours, services, products, photos, videos, is_public, rating, review_count')
      .eq('id', id).maybeSingle();
    if (!data) return null;
    const raw: GwMediaItem[] = [];
    if (data.logo) collectMedia(data.logo, 'image', raw);
    if (data.cover) collectMedia(data.cover, 'image', raw);
    collectMedia(data.photos, 'image', raw);
    collectMedia(data.videos, 'video', raw);
    return {
      title: String(data.name || 'Commerce'), raw,
      cover: data.cover ? String(data.cover) : (data.logo ? String(data.logo) : null),
      source: 'core_business_profiles (logo, cover, photos, videos)',
      href: null,
      note: 'Vitrine marchande servie par le domaine du tenant : pas de route publique globale.',
      record: data as Record<string, unknown>,
    };
  }

  if (type === 'event') {
    const { data } = await admin.from('events')
      .select('id, title, description, start_datetime, end_datetime, capacity, price, currency, location, status, registration_open, id_user, cover_image, images, videos')
      .eq('id', id).maybeSingle();
    if (!data) return null;
    const raw: GwMediaItem[] = [];
    if (data.cover_image) collectMedia(data.cover_image, 'image', raw);
    collectMedia(data.images, 'image', raw);
    collectMedia(data.videos, 'video', raw);
    return {
      title: String(data.title || 'Evenement'), raw,
      cover: data.cover_image ? String(data.cover_image) : ((raw.find((m) => m.type === 'image') || {}).url || null),
      source: 'events.cover_image + events.images + events.videos',
      href: '/events/' + String(id),
      note: raw.length === 0 ? 'Cet evenement n a aucune affiche, photo ou video enregistree : les colonnes existent, la valeur est vide.' : null,
      record: data as Record<string, unknown>,
    };
  }

  if (type === 'annonce') {
    const { data } = await admin.from('annonce')
      .select('id, titre, type, description, prix, ville, pays, image, video, disponible, idvendeur')
      .eq('id', id).maybeSingle();
    if (!data) return null;
    const raw: GwMediaItem[] = [];
    if (data.image) collectMedia(data.image, 'image', raw);
    if (data.video) collectMedia(data.video, 'video', raw);
    const { data: extra } = await admin.from('annonces_images').select('id, image').eq('idannonce', id);
    ((extra || []) as Record<string, unknown>[]).forEach((row) => {
      const url = mediaUrl(row.image);
      if (url) raw.push({ url, type: 'image', title: null, thumbnail: null, caption: null, sort: raw.length });
    });
    return {
      title: String(data.titre || 'Annonce'), raw,
      cover: data.image ? String(data.image) : null,
      source: 'annonce.image/video + annonces_images',
      href: '/annonce/' + String(id), note: null, record: data as Record<string, unknown>,
    };
  }

  if (['restaurant', 'guide', 'transport', 'activity'].includes(type)) {
    const { data } = await admin.from('core_resource_profiles')
      .select('id, resource_type, name, description, city, region, country, address, latitude, longitude, phone, cuisine, languages, vehicle_type, price, currency, capacity, slot_minutes, published, cover_image, metadata')
      .eq('id', id).eq('resource_type', type).maybeSingle();
    if (!data) return null;
    const raw: GwMediaItem[] = [];
    if (data.cover_image) collectMedia(data.cover_image, 'image', raw);
    collectMedia(data.metadata, 'image', raw);
    return {
      title: String(data.name || type + ' ' + String(id)), raw,
      cover: data.cover_image ? String(data.cover_image) : null,
      source: 'core_resource_profiles.cover_image + metadata',
      href: null,
      note: 'Ressource Core sans page publique dediee.',
      record: data as Record<string, unknown>,
    };
  }

  return null;
}

function gwMediaBundle(source: GwMediaSource, type: string, id: number, params: Record<string, unknown>, origin: string) {
  const images = gwDedupe(source.raw).filter((m) => m.type === 'image');
  const videos = gwDedupe(source.raw).filter((m) => m.type === 'video');
  const kind = str(params.kind || params.media_type).toLowerCase();
  const withImages = params.include_images !== false && (!kind || kind.includes('image') || kind.includes('photo'));
  const withVideos = params.include_videos !== false && (!kind || kind.includes('video'));
  const limit = Math.min(Math.max(n0(params.limit) || 50, 1), 200);
  const offset = Math.max(n0(params.offset) || 0, 0);

  const mapItem = (m: GwMediaItem, i: number) => ({
    id: source.source + '-' + String(m.sort) + '-' + String(i),
    url: m.url,
    thumbnail_url: m.thumbnail || (m.type === 'image' ? m.url : null),
    alt: m.caption || m.title || source.title,
    caption: m.caption,
    title: m.title,
    type: m.type,
    sort_order: m.sort,
    source: source.source,
  });

  const pageImages = withImages ? images.slice(offset, offset + limit).map(mapItem) : [];
  const pageVideos = withVideos ? videos.slice(offset, offset + limit).map(mapItem) : [];
  const cover = source.cover || (images[0] ? images[0].url : null);
  const hasMore = (withImages && offset + pageImages.length < images.length) || (withVideos && offset + pageVideos.length < videos.length);

  return {
    resource_type: type,
    resource_id: id,
    title: source.title,
    cover_image: params.include_cover === false ? null : cover,
    media: {
      cover: cover && params.include_cover !== false
        ? { id: 'cover-' + String(id), url: cover, thumbnail_url: cover, alt: source.title, type: 'image', source: source.source }
        : null,
      images: pageImages,
      videos: pageVideos,
      image_count: images.length,
      video_count: videos.length,
    },
    gallery: {
      offset, limit,
      total_images: images.length,
      total_videos: videos.length,
      has_more: hasMore,
      next_offset: hasMore ? offset + limit : null,
    },
    zifek_url: source.href ? origin + source.href : null,
    source: source.source,
    note: source.note,
    markdown: [
      cover ? `![${source.title}](${cover})` : '',
      `**${source.title}**`,
      images.length > 1 ? `Galerie : ${images.length} photo(s)` : '',
      videos.length > 0 ? `Videos : ${videos.length}` : '',
      source.href ? `[Ouvrir sur Zifek](${origin}${source.href})` : '',
    ].filter(Boolean).join('\n'),
  };
}

async function gwMediaSummary(admin: any, type: string, ids: number[]) {
  const map = new Map<number, Record<string, unknown>>();
  if (ids.length === 0) return map;

  if (type === 'product') {
    const { data } = await admin.from('product_items').select('id, media, videos').in('id', ids);
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: GwMediaItem[] = [];
      collectMedia(row.media, 'image', raw);
      collectMedia(row.videos, 'video', raw);
      const imgs = raw.filter((m) => m.type === 'image');
      map.set(Number(row.id), { cover: imgs[0]?.url || null, image_count: imgs.length, video_count: raw.filter((m) => m.type === 'video').length, preview: imgs.slice(0, 3).map((m) => m.url) });
    });
    return map;
  }

  if (type === 'accommodation') {
    const { data: props } = await admin.from('hebergement_properties').select('id, cover_image').in('id', ids);
    const { data: rows } = await admin.from('hebergement_media').select('property_id, url, type').in('property_id', ids);
    const grouped = new Map<number, GwMediaItem[]>();
    ((rows || []) as Record<string, unknown>[]).forEach((row) => {
      const pid = Number(row.property_id);
      const url = mediaUrl(row.url);
      if (!url) return;
      const list = grouped.get(pid) || [];
      list.push({ url, type: String(row.type || '').toLowerCase().includes('video') ? 'video' : 'image', title: null, thumbnail: null, caption: null, sort: list.length });
      grouped.set(pid, list);
    });
    const covers = new Map<number, string>();
    ((props || []) as Record<string, unknown>[]).forEach((p) => { if (p.cover_image) covers.set(Number(p.id), String(p.cover_image)); });
    ids.forEach((id) => {
      const raw = grouped.get(id) || [];
      const imgs = raw.filter((m) => m.type === 'image');
      map.set(id, { cover: covers.get(id) || imgs[0]?.url || null, image_count: imgs.length, video_count: raw.filter((m) => m.type === 'video').length, preview: imgs.slice(0, 3).map((m) => m.url) });
    });
    return map;
  }

  if (type === 'service') {
    const { data } = await admin.from('services').select('id, product_image, video').in('id', ids);
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: GwMediaItem[] = [];
      if (row.product_image) collectMedia(row.product_image, 'image', raw);
      if (row.video) collectMedia(row.video, 'video', raw);
      const imgs = raw.filter((m) => m.type === 'image');
      map.set(Number(row.id), { cover: imgs[0]?.url || null, image_count: imgs.length, video_count: raw.filter((m) => m.type === 'video').length, preview: imgs.slice(0, 3).map((m) => m.url) });
    });
    return map;
  }

  if (type === 'business') {
    const { data } = await admin.from('core_business_profiles').select('id, logo, cover, photos, videos').in('id', ids);
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: GwMediaItem[] = [];
      if (row.logo) collectMedia(row.logo, 'image', raw);
      if (row.cover) collectMedia(row.cover, 'image', raw);
      collectMedia(row.photos, 'image', raw);
      collectMedia(row.videos, 'video', raw);
      const imgs = raw.filter((m) => m.type === 'image');
      map.set(Number(row.id), { cover: row.cover ? String(row.cover) : (imgs[0]?.url || null), image_count: imgs.length, video_count: raw.filter((m) => m.type === 'video').length, preview: imgs.slice(0, 3).map((m) => m.url) });
    });
    return map;
  }

  if (['restaurant', 'guide', 'transport', 'activity'].includes(type)) {
    const { data } = await admin.from('core_resource_profiles').select('id, cover_image, metadata').in('id', ids);
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: GwMediaItem[] = [];
      if (row.cover_image) collectMedia(row.cover_image, 'image', raw);
      collectMedia(row.metadata, 'image', raw);
      const imgs = raw.filter((m) => m.type === 'image');
      map.set(Number(row.id), { cover: row.cover_image ? String(row.cover_image) : (imgs[0]?.url || null), image_count: imgs.length, video_count: raw.filter((m) => m.type === 'video').length, preview: imgs.slice(0, 3).map((m) => m.url) });
    });
    return map;
  }

  if (type === 'event') {
    const { data } = await admin.from('events').select('id, cover_image, images, videos').in('id', ids);
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: GwMediaItem[] = [];
      if (row.cover_image) collectMedia(row.cover_image, 'image', raw);
      collectMedia(row.images, 'image', raw);
      collectMedia(row.videos, 'video', raw);
      const imgs = raw.filter((m) => m.type === 'image');
      map.set(Number(row.id), {
        cover: row.cover_image ? String(row.cover_image) : (imgs[0]?.url || null),
        image_count: imgs.length,
        video_count: raw.filter((m) => m.type === 'video').length,
        preview: imgs.slice(0, 3).map((m) => m.url),
        source: 'events.cover_image + events.images + events.videos',
      });
    });
    return map;
  }

  if (type === 'annonce') {
    const { data } = await admin.from('annonce').select('id, image, video').in('id', ids);
    const grouped = new Map<number, GwMediaItem[]>();
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: GwMediaItem[] = [];
      if (row.image) collectMedia(row.image, 'image', raw);
      if (row.video) collectMedia(row.video, 'video', raw);
      grouped.set(Number(row.id), raw);
    });
    try {
      const { data: extra } = await admin.from('annonces_images').select('idannonce, image').in('idannonce', ids);
      ((extra || []) as Record<string, unknown>[]).forEach((row) => {
        const url = mediaUrl(row.image);
        if (!url) return;
        const list = grouped.get(Number(row.idannonce)) || [];
        list.push({ url, type: 'image', title: null, thumbnail: null, caption: null, sort: list.length });
        grouped.set(Number(row.idannonce), list);
      });
    } catch { /* galerie optionnelle */ }
    ids.forEach((id) => {
      const raw = grouped.get(id) || [];
      const imgs = raw.filter((m) => m.type === 'image');
      map.set(id, {
        cover: imgs[0]?.url || null,
        image_count: imgs.length,
        video_count: raw.filter((m) => m.type === 'video').length,
        preview: imgs.slice(0, 3).map((m) => m.url),
        source: 'annonce.image/video + annonces_images',
      });
    });
    return map;
  }

  return map;
}

/* ── Recherche unifiee toutes ressources ── */

/* ------------------------------------------------------------------
   SITE REEL DU VENDEUR

   Un produit / service / annonce appartient au site qui le vend, pas a
   la plateforme. Les liens renvoyes a l agent doivent donc utiliser :
     - le domaine personnalise verifie du vendeur (websitedomain) ;
     - sinon son sous-domaine <user_name>.zifek.fr ;
     - sinon l origine de la requete (repli inchange).
   Aucun domaine n est invente : les deux sources sont lues en base.
------------------------------------------------------------------ */

const GW_TENANT_BASE_DOMAIN = (Deno.env.get('TENANT_BASE_DOMAIN') || 'zifek.fr')
  .replace(/^https?:\/\//, '')
  .replace(/\/+$/, '');

function gwCleanHost(value: unknown): string {
  return str(value)
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\s+/g, '');
}

/** Proprietaire d une ressource : utilisateur ou commerce. */
function gwOwnerId(row: Record<string, unknown>): number | null {
  const candidates = [row.owner, row.idcommerce, row.idvendeur, row.merchant_id, row.id_user, row.owner_id];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

/** Table identifiant (utilisateur ou commerce) -> origine du site du vendeur. */
async function gwSellerOrigins(admin: any, ownerIds: Array<number | null | undefined>): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  const ids = [...new Set(ownerIds.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0))];
  if (ids.length === 0) return map;

  let sites: Record<string, unknown>[] = [];
  try {
    const byUser = await admin
      .from('userwebsite')
      .select('iduser, idcommerce, user_name, statut')
      .in('iduser', ids);
    sites = (byUser.data || []) as Record<string, unknown>[];
    if (sites.length < ids.length) {
      const byCommerce = await admin
        .from('userwebsite')
        .select('iduser, idcommerce, user_name, statut')
        .in('idcommerce', ids);
      const seen = new Set(sites.map((s) => `${s.iduser}-${s.idcommerce}`));
      ((byCommerce.data || []) as Record<string, unknown>[]).forEach((s) => {
        const key = `${s.iduser}-${s.idcommerce}`;
        if (seen.has(key)) return;
        seen.add(key);
        sites.push(s);
      });
    }
  } catch {
    sites = [];
  }

  const userIds = [...new Set(sites.map((s) => Number(s.iduser)).filter((n) => Number.isFinite(n) && n > 0))];
  const domainByUser = new Map<number, string>();
  if (userIds.length > 0) {
    try {
      const { data: domains } = await admin.from('websitedomain')
        .select('user_id, domaine, verified, is_active, hostname_status')
        .in('user_id', userIds);
      ((domains || []) as Record<string, unknown>[]).forEach((d) => {
        const uid = Number(d.user_id);
        const host = gwCleanHost(d.domaine);
        if (!uid || !host || d.is_active === false) return;
        const status = str(d.hostname_status).toLowerCase();
        const ready = d.verified === true || ['active', 'verified', 'ready', 'valid'].includes(status);
        if (!ready) return;
        domainByUser.set(uid, host);
      });
    } catch { /* domaine personnalise optionnel */ }
  }

  /* ── Repli et arbitrage du domaine public ──────────────────
   * 1. Un domaine personnalisé vérifié prime toujours.
   * 2. Un contenu publié DANS une marketplace appartient au site de la
   *    marketplace (son vendeur n y possède pas de site propre) : le lien
   *    pointe donc vers la marketplace, jamais vers zifek.fr.
   * 3. Sinon, sous-domaine réel du propriétaire (<user_name>.domaine) lu
   *    dans `users` — même quand `userwebsite` n a aucune ligne. C était la
   *    cause réelle des liens « zifek.fr/produit/ID » renvoyés à l agent.
   */
  const usersById = new Map<number, Record<string, unknown>>();
  const loadUsers = async (wanted: number[]) => {
    const missing = [...new Set(wanted)].filter((id) => Number.isFinite(id) && id > 0 && !usersById.has(id));
    if (missing.length === 0) return;
    try {
      const { data } = await admin.from('users').select('id, user_name, idcommerce, typecompte').in('id', missing);
      ((data || []) as Record<string, unknown>[]).forEach((u) => usersById.set(Number(u.id), u));
    } catch {
      /* repli indisponible : on garde l origine de la requete */
    }
  };

  const marketplaceOf = new Map<number, number>();
  sites.forEach((s) => {
    const uid = Number(s.iduser);
    const cid = Number(s.idcommerce);
    if (uid > 0 && cid > 0 && cid !== uid) marketplaceOf.set(uid, cid);
  });

  await loadUsers([...ids, ...marketplaceOf.values()]);
  ids.forEach((id) => {
    const user = usersById.get(id);
    const commerce = user ? Number(user.idcommerce) : 0;
    if (commerce > 0 && commerce !== id && !marketplaceOf.has(id)) marketplaceOf.set(id, commerce);
  });
  await loadUsers([...ids, ...marketplaceOf.values()]);

  const customOrigins = new Map<number, string>();
  const wantedDomains = [...new Set([...ids, ...marketplaceOf.values()])];
  if (wantedDomains.length > 0) {
    try {
      const { data: extraDomains } = await admin.from('websitedomain')
        .select('user_id, domaine, verified, is_active, hostname_status')
        .in('user_id', wantedDomains);
      ((extraDomains || []) as Record<string, unknown>[]).forEach((d) => {
        const uid = Number(d.user_id);
        const host = gwCleanHost(d.domaine);
        if (!uid || !host || d.is_active === false) return;
        const status = str(d.hostname_status).toLowerCase();
        const ready = d.verified === true || ['active', 'verified', 'ready', 'valid'].includes(status);
        if (ready) customOrigins.set(uid, host);
      });
    } catch { /* domaine optionnel */ }
  }

  const siteOf = (id: number): string => {
    const custom = customOrigins.get(id) || domainByUser.get(id) || '';
    if (custom) return /^https?:/i.test(custom) ? custom : 'https://' + custom;
    const site = sites.find((s) => Number(s.iduser) === id);
    const user = usersById.get(id);
    const raw = str(site && site.user_name) || str(user && user.user_name);
    const slug = raw.toLowerCase().replace(/[^a-z0-9-]/g, '');
    return slug ? 'https://' + slug + '.' + GW_TENANT_BASE_DOMAIN : '';
  };

  ids.forEach((id) => {
    const market = marketplaceOf.get(id);
    const origin = (market ? siteOf(market) : '') || siteOf(id);
    if (origin) map.set(id, origin);
  });

  return map;
}

/** Origine du site pour un proprietaire unique (ou null s il n en a pas). */
async function gwSellerOrigin(admin: any, ownerId: number | null): Promise<string | null> {
  if (ownerId == null) return null;
  const map = await gwSellerOrigins(admin, [ownerId]);
  return map.get(ownerId) || null;
}

/* ------------------------------------------------------------------
   IDENTITE DU VENDEUR

   Chaque ressource renvoyee a l agent doit porter l identite de son
   vendeur (identifiant, nom, contact, site) en plus de ses images.
   Aucune valeur n est inventee : on lit `users` et `userwebsite`, et
   ce qui est absent reste null.
------------------------------------------------------------------ */

async function gwVendorProfiles(admin: any, ownerIds: Array<number | null | undefined>): Promise<Map<number, Record<string, unknown>>> {
  const map = new Map<number, Record<string, unknown>>();
  const ids = [...new Set(ownerIds.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0))];
  if (ids.length === 0) return map;

  const origins = await gwSellerOrigins(admin, ids);

  const usersById = new Map<number, Record<string, unknown>>();
  try {
    const { data } = await admin.from('users').select('*').in('id', ids);
    ((data || []) as Record<string, unknown>[]).forEach((u) => usersById.set(Number(u.id), u));
  } catch { /* profil utilisateur optionnel */ }

  const siteByOwner = new Map<number, Record<string, unknown>>();
  try {
    const { data } = await admin.from('userwebsite').select('iduser, idcommerce, user_name').in('iduser', ids);
    ((data || []) as Record<string, unknown>[]).forEach((s) => {
      const uid = Number(s.iduser);
      const cid = Number(s.idcommerce);
      if (Number.isFinite(uid) && uid > 0) siteByOwner.set(uid, s);
      if (Number.isFinite(cid) && cid > 0) siteByOwner.set(cid, s);
    });
  } catch { /* site vendeur optionnel */ }

  ids.forEach((id) => {
    const u = usersById.get(id) || {};
    const site = siteByOwner.get(id) || null;
    const origin = origins.get(id) || null;
    const name = str(u.full_name) || str(u.name) || str(u.nom) || str(u.username) || str(u.user_name)
      || (site ? str(site.user_name) : '') || null;
    map.set(id, {
      seller_id: id,
      name,
      email: str(u.email) || null,
      phone: str(u.phone) || str(u.telephone) || str(u.tel) || str(u.whatsapp) || null,
      city: str(u.ville) || str(u.city) || null,
      website_slug: site ? (str(site.user_name) || null) : null,
      site_origin: origin,
      shop_url: origin,
    });
  });

  return map;
}

/**
 * Ajoute a chaque ligne : type et identifiant de la ressource, identite
 * complete du vendeur, images (couverture + apercu) et lien vers le site
 * du vendeur. Utilise par tous les outils de recherche.
 */
async function gwAttachVendor(
  admin: any,
  type: string,
  rows: unknown,
  origin: string,
): Promise<Record<string, unknown>[]> {
  const list = Array.isArray(rows) ? (rows as Record<string, unknown>[]) : [];
  if (list.length === 0) return list;

  const ids = list.map((r) => Number(r.id)).filter((n) => Number.isFinite(n));
  const [media, vendors] = await Promise.all([
    gwMediaSummary(admin, type, ids),
    gwVendorProfiles(admin, list.map((r) => gwOwnerId(r))),
  ]);
  const path = MEDIA_DETAIL_PATH[type] || null;

  return list.map((row) => {
    const id = Number(row.id);
    const ownerId = gwOwnerId(row);
    const vendor = ownerId != null ? vendors.get(ownerId) || null : null;
    const summary = (media.get(id) || { cover: null, image_count: 0, video_count: 0, preview: [] }) as Record<string, unknown>;
    const sellerOrigin = vendor && vendor.site_origin ? String(vendor.site_origin) : '';
    const base = sellerOrigin || origin || '';
    const explicitHref = row.href ? String(row.href) : null;
    const url = path
      ? base + path + String(id)
      : (explicitHref ? (/^https?:/i.test(explicitHref) ? explicitHref : base + explicitHref) : null);
    return {
      ...row,
      resource_type: type,
      resource_id: Number.isFinite(id) ? id : null,
      cover_image: summary.cover ?? null,
      images: Array.isArray(summary.preview) ? summary.preview : [],
      image_count: n0(summary.image_count),
      video_count: n0(summary.video_count),
      seller: vendor,
      seller_id: ownerId,
      seller_name: vendor ? vendor.name : null,
      seller_site: sellerOrigin || null,
      zifek_url: url,
    };
  });
}

async function searchZifekResources(admin: any, params: Record<string, unknown>, origin: string) {
  const rawType = str(params.resource_type || params.type || params.types);
  const types = rawType
    ? rawType.split(',').map((t) => mediaTypeOf(t)).filter(Boolean)
    : ['product', 'service', 'accommodation', 'event', 'business', 'restaurant', 'guide', 'transport', 'annonce'];
  const limit = Math.min(n0(params.limit) || 12, 50);

  const buckets: Record<string, Record<string, unknown>[]> = {};
  for (const type of types) {
    try {
      if (type === 'product') buckets[type] = await searchProducts(admin, { ...params, limit });
      else if (type === 'service') buckets[type] = await searchServices(admin, { ...params, limit });
      else if (type === 'accommodation') buckets[type] = await searchAccommodations(admin, { ...params, limit });
      else if (type === 'event') buckets[type] = await searchEvents(admin, { ...params, limit });
      else if (type === 'business') buckets[type] = await searchBusinesses(admin, { ...params, limit });
      else if (['restaurant', 'guide', 'transport', 'activity'].includes(type)) buckets[type] = await searchResources(admin, type, { ...params, limit });
      else if (type === 'annonce') buckets[type] = await searchAnnonces(admin, { ...params, limit });
    } catch { buckets[type] = []; }
  }

  const out: Record<string, unknown>[] = [];
  for (const type of Object.keys(buckets)) {
    const rows = buckets[type] as Record<string, unknown>[];
    // Chaque ressource porte son vendeur (identifiant, nom, contact, site)
    // et ses images, quel que soit le vendeur concerne.
    const enriched = await gwAttachVendor(admin, type, rows, origin);
    enriched.forEach((row) => {
      out.push({
        resource_type: type,
        resource_id: row.resource_id,
        title: String(row.name || row.title || row.titre || type + ' ' + String(row.resource_id)),
        description: row.description ? String(row.description) : (row.detailssup ? String(row.detailssup) : null),
        city: row.city ? String(row.city) : (row.ville ? String(row.ville) : (row.location ? String(row.location) : null)),
        price: num(row.price ?? row.prix),
        currency: row.currency ? String(row.currency) : null,
        cover_image: row.cover_image ?? null,
        images: row.images ?? [],
        image_count: row.image_count ?? 0,
        video_count: row.video_count ?? 0,
        seller: row.seller ?? null,
        seller_id: row.seller_id ?? null,
        seller_name: row.seller_name ?? null,
        media: {
          cover: row.cover_image ?? null,
          image_count: row.image_count ?? 0,
          video_count: row.video_count ?? 0,
          preview: row.images ?? [],
        },
        zifek_url: row.zifek_url ?? null,
        seller_site: row.seller_site ?? null,
        availability_checked: false,
        ...(row.reservable === true
          ? { reservable: true, booking_service_id: row.booking_service_id ?? null }
          : {}),
      });
    });
  }

  return out;
}

/* ── ZCalendar : lecture reelle (aucun calendrier parallele) ── */

async function zcalBookings(admin: any, type: string, id: number, date: string) {
  if (type === 'service') {
    const { data } = await admin.from('booking_appointments')
      .select('id, service_id, date, time, status, fullname')
      .eq('service_id', id).eq('date', date);
    return ((data || []) as Record<string, unknown>[])
      .filter((a) => !['cancelled', 'canceled', 'refused'].includes(String(a.status || '').toLowerCase()))
      .map((a) => ({ source: 'booking_appointments', time: String(a.time || '').slice(0, 5), party_size: 1, status: a.status }));
  }
  const { data } = await admin.from('core_resource_bookings')
    .select('booking_ref, booking_time, party_size, status, source')
    .eq('resource_type', type).eq('resource_id', id).eq('booking_date', date);
  return ((data || []) as Record<string, unknown>[])
    .filter((b) => !['cancelled', 'canceled', 'refused', 'expired'].includes(String(b.status || '').toLowerCase()))
    .map((b) => ({ source: String(b.source || 'zcalendar'), time: String(b.booking_time || '').slice(0, 5), party_size: n0(b.party_size) || 1, status: b.status, ref: b.booking_ref }));
}

async function zcalWindows(admin: any, type: string, id: number, date: string, slotMinutes: number) {
  if (type === 'service') {
    const { data } = await admin.from('booking_availabilities')
      .select('day_of_week, start_time, end_time').eq('service_id', id);
    const dow = new Date(date + 'T12:00:00Z').getUTCDay();
    const forDay = ((data || []) as Record<string, unknown>[]).filter((r) => Number(r.day_of_week) === dow);
    if (forDay.length === 0) return { ok: true, windows: [] as string[], reason: 'Aucune plage d ouverture declaree pour ce service ce jour.' };
    const step = slotMinutes > 0 ? slotMinutes : 30;
    const out: string[] = [];
    forDay.forEach((r) => {
      const s = hhmmToMinutes(String(r.start_time || ''));
      const e = hhmmToMinutes(String(r.end_time || ''));
      if (s < 0 || e < 0 || e <= s) return;
      for (let m = s; m + step <= e; m += step) out.push(minutesToHhmm(m));
    });
    return { ok: true, windows: out, reason: '' };
  }
  return calendarWindows(admin, type, id, date, slotMinutes);
}

async function zcalAvailableSlots(admin: any, type: string, id: number, from: string, to: string, party: number) {
  const resource = await loadResource(admin, type, id);
  if (!resource) return { ok: false, reason: unsupported(type), days: [] as Record<string, unknown>[] };
  const days: Record<string, unknown>[] = [];
  const start = new Date(from + 'T00:00:00Z').getTime();
  const end = new Date(to + 'T00:00:00Z').getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) {
    return { ok: false, reason: 'Plage de dates invalide (from/to YYYY-MM-DD).', days: [] as Record<string, unknown>[] };
  }
  const span = Math.min(Math.round((end - start) / 86400000), 30);
  for (let i = 0; i <= span; i += 1) {
    const date = new Date(start + i * 86400000).toISOString().slice(0, 10);
    const cal = await zcalWindows(admin, type, id, date, resource.slotMinutes);
    if (!cal.ok || cal.windows.length === 0) continue;
    const used = await zcalBookings(admin, type, id, date);
    const capacity = resource.capacity || 1;
    const free = cal.windows.filter((w) => {
      const load = used.filter((b) => b.time === w).reduce((s, b) => s + (n0(b.party_size) || 1), 0);
      return load + party <= capacity;
    });
    if (free.length > 0) days.push({ date, available_slots: free, capacity, bookings: used.length });
  }
  return { ok: true, reason: '', days };
}

async function zcalResourceList(admin: any, params: Record<string, unknown>) {
  const q = str(params.query || params.q);
  const city = str(params.city);
  const type = mediaTypeOf(params.resource_type || params.type);

  const out: Record<string, unknown>[] = [];
  if (!type || ['restaurant', 'guide', 'transport'].includes(type)) {
    let query = admin.from('core_resource_profiles')
      .select('id, resource_type, name, description, city, price, currency, capacity, slot_minutes, published, owner_id')
      .eq('published', true).limit(Math.min(n0(params.limit) || 30, 100));
    if (type) query = query.eq('resource_type', type);
    if (city) query = query.ilike('city', `%${city}%`);
    if (q) query = query.or(`name.ilike.%${q}%,description.ilike.%${q}%`);
    const { data } = await query;
    ((data || []) as Record<string, unknown>[]).forEach((r) => out.push({
      zcalendar_resource_type: String(r.resource_type), resource_id: Number(r.id),
      title: r.name, city: r.city, price: r.price, currency: r.currency,
      capacity: r.capacity, slot_minutes: r.slot_minutes,
      origin: 'zifek_core', calendar: 'core_resource_slots', calendar_id: `${r.resource_type}:${r.id}`,
    }));
  }

  if (!type || type === 'service') {
    let query = admin.from('booking_services')
      .select('id, service_name, description, location, price, currency, duration, image, statut, owner, core_resource_type, core_resource_id')
      .limit(Math.min(n0(params.limit) || 30, 100));
    if (city) query = query.ilike('location', `%${city}%`);
    if (q) query = query.or(`service_name.ilike.%${q}%,description.ilike.%${q}%`);
    const { data } = await query;
    ((data || []) as Record<string, unknown>[]).forEach((r) => out.push({
      zcalendar_resource_type: 'service', resource_id: Number(r.id),
      title: r.service_name, description: r.description, city: r.location,
      price: r.price, currency: r.currency || 'MAD', duration: r.duration,
      image: r.image, active: Number(r.statut) === 1 || r.statut == null,
      origin: r.core_resource_type ? 'zifek_core' : 'zcalendar',
      core_link: r.core_resource_type ? { resource_type: r.core_resource_type, resource_id: r.core_resource_id } : null,
      calendar: 'booking_availabilities', calendar_id: 'service:' + String(r.id),
    }));
  }

  return out.slice(0, Math.min(n0(params.limit) || 30, 100));
}

async function zcalResourceDetail(admin: any, params: Record<string, unknown>) {
  const type = mediaTypeOf(params.resource_type || params.type);
  const id = n0(params.resource_id || params.id || params.service_id);
  if (!type || !id) return { ok: false as const, error: 'Validation : resource_type et resource_id sont requis.' };

  const resource = await loadResource(admin, type, id);
  if (!resource) return { ok: false as const, error: 'Ressource de calendrier introuvable.' };
  const windows = type === 'service'
    ? (((await admin.from('booking_availabilities').select('day_of_week, start_time, end_time').eq('service_id', id)).data) || [])
    : await loadWindows(admin, type, id);

  let coreLink: Record<string, unknown> | null = null;
  if (type === 'service') {
    const { data } = await admin.from('booking_services')
      .select('id, service_name, duration, price, currency, location, statut, core_resource_type, core_resource_id, core_organization_id')
      .eq('id', id).maybeSingle();
    if (data && data.core_resource_type) {
      coreLink = { resource_type: data.core_resource_type, resource_id: data.core_resource_id, organization_id: data.core_organization_id };
    }
    return {
      ok: true as const,
      data: [{
        zcalendar_resource_type: 'service', resource_id: id, title: resource.title,
        price: resource.price, currency: resource.currency, duration_minutes: resource.slotMinutes,
        city: resource.city, opening_hours: windows,
        origin: coreLink ? 'zifek_core' : 'zcalendar', core_link: coreLink,
        calendar: 'booking_availabilities',
      }],
    };
  }

  return {
    ok: true as const,
    data: [{
      zcalendar_resource_type: type, resource_id: id, title: resource.title,
      price: resource.price, currency: resource.currency, capacity: resource.capacity,
      slot_minutes: resource.slotMinutes, city: resource.city,
      opening_hours: windows, origin: 'zifek_core', calendar: 'core_resource_slots',
    }],
  };
}

/* ------------------------------------------------------------------
   MEDIAS PRIVES — droits reels + URLs signees temporaires

   Regles appliquees :
     - l identite vient du jeton verifie (jamais du modele) ;
     - la propriete de la ressource est verifiee en base avant toute
       delivrance ;
     - aucune URL permanente n est renvoyee : on produit un lien proxy
       signe (HMAC) avec expiration, verifie par zifek-core-api ;
     - aucune cle de stockage n est transmise au modele.
------------------------------------------------------------------ */

const PRIVATE_MEDIA_MAX_TTL = 3600;

async function mediaProxySignature(payload: string): Promise<string> {
  const secret = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || 'zifek-dev') + '|zifek-media-proxy-v1';
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function signedMediaUrl(origin: string, rawUrl: string, ttl: number): Promise<string | null> {
  if (!rawUrl || !/^https:\/\//i.test(rawUrl)) return null;
  const exp = Math.floor(Date.now() / 1000) + ttl;
  const sig = await mediaProxySignature(rawUrl + '|' + String(exp));
  const base = (origin || '').replace(/\/+$/, '');
  if (!base) return null;
  return `${base}/functions/v1/zifek-core-api?route=media-proxy&u=${encodeURIComponent(rawUrl)}&exp=${exp}&sig=${sig}`;
}

interface PrivateAccess {
  allowed: boolean;
  reason: string;
  scope: string | null;
  record: Record<string, unknown> | null;
}

function denyAccess(reason: string): PrivateAccess {
  return { allowed: false, reason, scope: null, record: null };
}

function allowAccess(scope: string, record: Record<string, unknown> | null): PrivateAccess {
  return { allowed: true, reason: '', scope, record };
}

async function privateMediaAccess(admin: any, ctx: Ctx, type: string, id: number): Promise<PrivateAccess> {
  const uid = ctx.userId == null ? null : Number(ctx.userId);
  const orgId = ctx.organizationId == null ? null : Number(ctx.organizationId);
  if (!uid) return denyAccess('Authentification requise : le jeton n est lie a aucun utilisateur.');

  // Jeton administrateur : acces a toutes les ressources, tous vendeurs.
  // La ressource doit exister, mais l appartenance n est pas exigee.
  if (ctx.globalAccess) {
    if (type === 'document') {
      const { data } = await admin.from('documents')
        .select('id, name, doc_type, visibility, category, entity_type, entity_id, file_id, owner, user_id, updated_at')
        .eq('id', id).maybeSingle();
      if (!data) return denyAccess('Document introuvable.');
      return allowAccess('platform', data as Record<string, unknown>);
    }
    const source = await gwMediaSource(admin, type, id);
    if (!source) return denyAccess('Ressource introuvable pour ce type et cet identifiant.');
    return allowAccess('platform', source.record);
  }

  if (type === 'product') {
    const { data } = await admin.from('product_items').select('id, name, owner, idcommerce, status').eq('id', id).maybeSingle();
    if (!data) return denyAccess('Produit introuvable.');
    const owner = Number(data.owner ?? data.idcommerce ?? 0);
    if (owner && owner === uid) return allowAccess('owner', data as Record<string, unknown>);
    return denyAccess('Acces refuse : ce produit appartient a un autre compte.');
  }

  if (type === 'service') {
    const { data } = await admin.from('services').select('id, titre, owner, idvendeur').eq('id', id).maybeSingle();
    if (!data) return denyAccess('Service introuvable.');
    const owners = [Number(data.owner ?? 0), Number(data.idvendeur ?? 0)].filter((n) => n > 0);
    if (owners.includes(uid)) return allowAccess('owner', data as Record<string, unknown>);
    return denyAccess('Acces refuse : ce service est gere par un autre prestataire.');
  }

  if (type === 'event') {
    const { data } = await admin.from('events').select('id, title, id_user').eq('id', id).maybeSingle();
    if (!data) return denyAccess('Evenement introuvable.');
    if (data.id_user != null && Number(data.id_user) === uid) return allowAccess('owner', data as Record<string, unknown>);
    return denyAccess('Acces refuse : cet evenement est gere par un autre organisateur.');
  }

  if (type === 'accommodation') {
    const { data } = await admin.from('hebergement_properties').select('id, name, owner_id, merchant_id').eq('id', id).maybeSingle();
    if (!data) return denyAccess('Hebergement introuvable.');
    const owners = [Number(data.owner_id ?? 0), Number(data.merchant_id ?? 0)].filter((n) => n > 0);
    if (owners.includes(uid)) return allowAccess('owner', data as Record<string, unknown>);
    return denyAccess('Acces refuse : cet hebergement appartient a un autre compte.');
  }

  if (type === 'business') {
    const { data } = await admin.from('core_business_profiles')
      .select('id, name, organization_id, is_public, photos, videos, logo, cover').eq('id', id).maybeSingle();
    if (!data) return denyAccess('Commerce introuvable.');
    if (orgId != null && Number(data.organization_id) === orgId) return allowAccess('organization', data as Record<string, unknown>);
    return denyAccess('Acces refuse : ce commerce appartient a une autre organisation.');
  }

  if (type === 'annonce') {
    const { data } = await admin.from('annonce').select('id, titre, owner, idvendeur').eq('id', id).maybeSingle();
    if (!data) return denyAccess('Annonce introuvable.');
    const owners = [Number(data.owner ?? 0), Number(data.idvendeur ?? 0)].filter((n) => n > 0);
    if (owners.includes(uid)) return allowAccess('owner', data as Record<string, unknown>);
    return denyAccess('Acces refuse : cette annonce appartient a un autre compte.');
  }

  if (['restaurant', 'guide', 'transport', 'activity'].includes(type)) {
    const { data } = await admin.from('core_resource_profiles')
      .select('id, name, owner_id, organization_id, cover_image, metadata')
      .eq('id', id).eq('resource_type', type).maybeSingle();
    if (!data) return denyAccess('Ressource introuvable.');
    if (data.owner_id != null && Number(data.owner_id) === uid) return allowAccess('owner', data as Record<string, unknown>);
    if (orgId != null && data.organization_id != null && Number(data.organization_id) === orgId) return allowAccess('organization', data as Record<string, unknown>);
    return denyAccess('Acces refuse : cette ressource appartient a un autre compte.');
  }

  if (type === 'document') {
    const { data } = await admin.from('documents')
      .select('id, name, doc_type, visibility, category, entity_type, entity_id, file_id, owner, user_id, updated_at')
      .eq('id', id).maybeSingle();
    if (!data) return denyAccess('Document introuvable.');
    const owners = [Number(data.owner ?? 0), Number(data.user_id ?? 0)].filter((n) => n > 0);
    if (owners.includes(uid)) return allowAccess('owner', data as Record<string, unknown>);
    return denyAccess('Acces refuse : ce document appartient a un autre utilisateur.');
  }

  return denyAccess('Type de ressource non pris en charge pour les medias prives.');
}

async function privateMediaBundle(admin: any, ctx: Ctx, params: Record<string, unknown>) {
  const rawType = foldKey(params.resource_type || params.type);
  const id = n0(params.resource_id || params.id || params.document_id);
  if (!rawType) return { ok: false as const, error: 'Validation : resource_type est requis.' };
  if (!id) return { ok: false as const, error: 'Validation : resource_id est requis.' };
  const type = ['document', 'documents'].includes(rawType) ? 'document' : mediaTypeOf(rawType);
  if (!type) {
    return { ok: false as const, error: 'Validation : resource_type doit etre product, service, accommodation, event, business, restaurant, guide, transport, activity, annonce ou document.' };
  }

  const access = await privateMediaAccess(admin, ctx, type, id);
  if (!access.allowed) return { ok: false as const, error: access.reason };

  const ttl = Math.min(Math.max(n0(params.expires_in) || 900, 60), PRIVATE_MEDIA_MAX_TTL);
  const expEpoch = Math.floor(Date.now() / 1000) + ttl;
  const expiresAt = new Date(expEpoch * 1000).toISOString();
  const origin = ctx.origin || '';

  if (type === 'document') {
    const rec = access.record || {};
    return {
      ok: true as const,
      bundle: {
        resource_type: 'document',
        resource_id: id,
        title: str(rec.name) || `Document #${id}`,
        authorized: true,
        access_scope: access.scope,
        delivery: 'metadata_only',
        document: {
          id,
          name: rec.name || null,
          doc_type: rec.doc_type || null,
          visibility: rec.visibility || null,
          category: rec.category || null,
          entity_type: rec.entity_type || null,
          entity_id: rec.entity_id || null,
          file_id: rec.file_id || null,
          updated_at: rec.updated_at || null,
        },
        cover: null,
        images: [],
        videos: [],
        image_count: 0,
        video_count: 0,
        expires_at: expiresAt,
        note: 'Aucun fichier binaire n est reference pour ce document (file_id absent) : seul son dossier est renvoye, sans aucune URL de stockage.',
      },
    };
  }

  const source = await gwMediaSource(admin, type, id);
  if (!source) return { ok: false as const, error: 'Ressource introuvable pour ce type et cet identifiant.' };

  const items = gwDedupe(source.raw);
  const images = items.filter((m) => m.type === 'image');
  const videos = items.filter((m) => m.type === 'video');
  const wantImages = params.include_images !== false;
  const wantVideos = params.include_videos !== false;
  const wantCover = params.include_cover !== false;
  const limit = Math.min(Math.max(n0(params.limit) || 50, 1), 100);
  const offset = Math.max(n0(params.offset) || 0, 0);

  const signList = async (list: GwMediaItem[]) => {
    const out: Record<string, unknown>[] = [];
    for (let i = 0; i < list.length; i += 1) {
      const m = list[i];
      const signed = await signedMediaUrl(origin, m.url, ttl);
      const thumb = m.thumbnail ? await signedMediaUrl(origin, m.thumbnail, ttl) : (m.type === 'image' ? signed : null);
      out.push({
        id: `${type}-${id}-${m.type}-${i}`,
        url: signed,
        thumbnail_url: thumb,
        alt: m.caption || m.title || source.title,
        caption: m.caption,
        title: m.title,
        type: m.type,
        sort_order: m.sort,
        delivery: signed ? 'signed_temporary' : 'unavailable',
        ...(signed ? {} : { unavailable_reason: 'media_url_not_https' }),
        expires_at: expiresAt,
      });
    }
    return out;
  };

  const pageImages = wantImages ? await signList(images.slice(offset, offset + limit)) : [];
  const pageVideos = wantVideos ? await signList(videos.slice(offset, offset + limit)) : [];
  const coverSource = source.cover || (images[0] ? images[0].url : null);
  const signedCover = wantCover && coverSource ? await signedMediaUrl(origin, coverSource, ttl) : null;
  const hasMore = (wantImages && offset + pageImages.length < images.length)
    || (wantVideos && offset + pageVideos.length < videos.length);

  return {
    ok: true as const,
    bundle: {
      resource_type: type,
      resource_id: id,
      title: source.title,
      authorized: true,
      access_scope: access.scope,
      identity: { user_id: ctx.userId, organization_id: ctx.organizationId },
      delivery: 'signed_temporary',
      expires_in_seconds: ttl,
      expires_at: expiresAt,
      cover_image: signedCover,
      media: {
        cover: signedCover ? { id: `cover-${id}`, url: signedCover, thumbnail_url: signedCover, alt: source.title, type: 'image', delivery: 'signed_temporary', expires_at: expiresAt } : null,
        images: pageImages,
        videos: pageVideos,
        image_count: images.length,
        video_count: videos.length,
      },
      gallery: {
        offset,
        limit,
        total_images: images.length,
        total_videos: videos.length,
        has_more: hasMore,
        next_offset: hasMore ? offset + limit : null,
      },
      source: source.source,
      zifek_url: source.href && origin ? origin + source.href : null,
      note: 'URLs signees et temporaires : elles expirent a la date indiquee et ne doivent pas etre republiees. Aucune cle de stockage n est transmise. La propriete de la ressource a ete verifiee en base pour cet utilisateur.',
    },
  };
}

/* Commandes produits (physiques ET digitaux) */

async function confirmOrder(admin: any, ctx: Ctx, params: Record<string, unknown>) {
  if (!hasCartOwner(ctx)) return { ok: false as const, error: 'Aucun identifiant de panier (user, chat ou session) pour confirmer une commande.' };
  const view = await cartView(admin, ctx);
  // Produits du catalogue ET annonces marketplace sont commandables
  // (un panier peut contenir les deux).
  const productItems = view.items.filter((i) => {
    const kind = String(i.kind || 'product');
    return (kind === 'product' && i.product_id != null) || kind === 'annonce';
  });
  if (productItems.length === 0) {
    return { ok: false as const, error: 'Le panier ne contient aucun produit ni annonce a commander.' };
  }
  const subtotal = round2(productItems.reduce((s, i) => s + n0(i.unit_price) * (n0(i.quantity) || 1), 0));
  if (!(subtotal > 0)) return { ok: false as const, error: 'Montant de commande invalide (0) : impossible de confirmer.' };
  const currency = String(productItems[0]?.currency || view.currency || 'MAD');
  const recipientRaw = params.recipient && typeof params.recipient === 'object' ? (params.recipient as Record<string, unknown>) : {};
  const recipient: Record<string, unknown> = {
    name: str(recipientRaw.name || params.guest_name || params.fullname || params.name) || null,
    email: str(recipientRaw.email || params.email) || null,
    phone: str(recipientRaw.phone || params.phone) || null,
    country: str(recipientRaw.country || params.country) || null,
    city: str(recipientRaw.city || params.city) || null,
    address: str(recipientRaw.address || params.address) || null,
    zip: str(recipientRaw.zip || params.zip) || null,
  };
  const paymentProvider = str(params.payment_provider) || 'zifek_wallet';
  const idempotencyKey = str(params.idempotency_key) || null;

  // Idempotence : une commande deja creee pour cette cle n est pas dupliquee.
  // Un panier chat/session n a pas de customer_id : la cle suffit alors a l idempotence.
  if (idempotencyKey) {
    let idemQuery = admin.from('order_headers')
      .select('id, status, currency, subtotal_items')
      .eq('checkout_session_id', `idem:${idempotencyKey}`);
    if (ctx.userId != null) idemQuery = idemQuery.eq('customer_id', String(ctx.userId));
    const { data: existing } = await idemQuery.maybeSingle();
    if (existing) {
      return { ok: true as const, duplicate: true, order: existing, note: 'Commande deja enregistree pour cette cle (idempotence).' };
    }
  }

  // 1) En-tete de commande.
  const { data: header, error: headerErr } = await admin.from('order_headers').insert({
    customer_id: ctx.userId != null ? String(ctx.userId) : null,
    status: 'pending_payment',
    currency,
    payment_provider: paymentProvider,
    subtotal_items: subtotal,
    shipping_total: 0,
    tax_total: 0,
    discount_price: 0,
    recipient,
    customer_notes: str(params.notes) || null,
    checkout_session_id: idempotencyKey ? `idem:${idempotencyKey}` : null,
  }).select('id, status, currency, subtotal_items').maybeSingle();
  if (headerErr || !header) return { ok: false as const, error: headerErr?.message || 'Creation de la commande impossible.' };
  const orderId = Number(header.id);

  // 2) Lignes de commande + detection des produits digitaux.
  const productIds = productItems
    .filter((i) => String(i.kind || 'product') === 'product' && i.product_id != null)
    .map((i) => Number(i.product_id))
    .filter((n) => Number.isFinite(n));
  const { data: products } = await admin.from('product_items')
    .select('id, product_type').in('id', productIds.length > 0 ? productIds : [-1]);
  const digitalSet = new Set(
    ((products || []) as Record<string, unknown>[])
      .filter((p) => ['digital', 'formation', 'cours', 'ebook', 'abonnement', 'service_numerique'].includes(String(p.product_type || '').toLowerCase()))
      .map((p) => Number(p.id)),
  );

  const lines = productItems.map((i) => {
    const unit = n0(i.unit_price);
    const qty = n0(i.quantity) || 1;
    const isAnnonce = String(i.kind || 'product') === 'annonce';
    const refId = isAnnonce ? i.ref_id : i.product_id;
    return {
      order_id: orderId,
      product_id: isAnnonce ? `annonce:${String(refId)}` : String(i.product_id),
      product_name: String(i.name || (isAnnonce ? `Annonce #${refId}` : `Produit #${i.product_id}`)),
      sku_id: i.variant_id != null ? String(i.variant_id) : null,
      sku_label: null,
      quantity: qty,
      unit_price: unit,
      final_price: unit,
      subtotal: round2(unit * qty),
    };
  });
  if (lines.length > 0) {
    const { error: itemsErr } = await admin.from('order_items').insert(lines);
    if (itemsErr) {
      // Pas de commande vide derriere nous en cas d echec.
      await admin.from('order_headers').delete().eq('id', orderId);
      return { ok: false as const, error: itemsErr.message || 'Insertion des lignes impossible.' };
    }
  }

  // 3) Acces aux produits digitaux (livraison immediate, best-effort).
  // Sans user_id (panier chat/session), aucun acces ne peut etre rattache.
  for (const i of (ctx.userId != null ? productItems : [])) {
    if (String(i.kind || 'product') !== 'product' || i.product_id == null) continue;
    const pid = Number(i.product_id);
    if (!digitalSet.has(pid)) continue;
    try {
      await admin.from('digital_product_access').upsert(
        { user_id: ctx.userId, product_id: pid, order_id: orderId, granted_at: new Date().toISOString() },
        { onConflict: 'user_id,product_id' },
      );
    } catch { /* best-effort : l acces pourra etre regenere au paiement */ }
  }

  // 4) On vide les lignes produit du panier (les reservations restent gerees separement).
  try {
    for (const i of productItems) {
      if (i.id != null) await admin.from('core_cart_items').delete().eq('id', Number(i.id));
    }
  } catch { /* le panier sera nettoye au paiement */ }

  return {
    ok: true as const,
    order: { id: orderId, status: 'pending_payment', currency, subtotal, items: lines.length, digital_items: digitalSet.size },
    note: 'Commande enregistree (statut pending_payment). Le reglement se finalise via une session de paiement ; les produits digitaux sont deja livres.',
  };
}

/* ------------------------------------------------------------------
   LECTURE / SUIVI DES COMMANDES (produits physiques ET digitaux)

   Idempotent, cloisonne par client : une commande n est jamais lue ni
   modifiee par un autre utilisateur. Les demandes d annulation / retour
   sont tracees dans zifek_tickets et sur l en-tete, sans jamais changer
   un montant ni inventer un paiement.
------------------------------------------------------------------ */

function recipientOf(order: Record<string, unknown>): Record<string, unknown> {
  return (order.recipient && typeof order.recipient === 'object'
    ? (order.recipient as Record<string, unknown>)
    : {});
}

async function getOrderForUser(admin: any, userId: number | null, orderId: number) {
  if (!userId) return { ok: false as const, error: 'Authentification requise.' };
  if (!orderId) return { ok: false as const, error: 'Validation : order_id est requis.' };
  const { data: header } = await admin.from('order_headers').select('*').eq('id', orderId).maybeSingle();
  if (!header) return { ok: false as const, error: 'Commande introuvable.' };
  if (String(header.customer_id ?? '') !== String(userId)) {
    return { ok: false as const, error: 'Acces refuse : cette commande appartient a un autre client.' };
  }
  const { data: items, error: itemsErr } = await admin.from('order_items')
    .select('id, order_id, product_id, product_name, sku_id, sku_label, quantity, unit_price, final_price, subtotal')
    .eq('order_id', orderId).order('id', { ascending: true });
  if (itemsErr) return { ok: false as const, error: itemsErr.message };
  return { ok: true as const, order: { ...(header as Record<string, unknown>), items: items || [] } };
}

async function listUserOrders(admin: any, userId: number | null, params: Record<string, unknown>) {
  if (!userId) return { ok: false as const, error: 'Authentification requise.' };
  let query = admin.from('order_headers')
    .select('id, status, currency, subtotal_items, shipping_total, tax_total, discount_price, payment_provider, checkout_session_id, tracking_number, recipient, customer_notes, created_at, updated_at')
    .eq('customer_id', String(userId))
    .order('created_at', { ascending: false })
    .limit(Math.min(n0(params.limit) || 50, 100));
  if (str(params.status)) query = query.eq('status', str(params.status));
  const { data, error } = await query;
  if (error) return { ok: false as const, error: error.message };
  return { ok: true as const, orders: data || [] };
}

async function orderPreview(admin: any, ctx: Ctx, params: Record<string, unknown>) {
  if (!hasCartOwner(ctx)) return { ok: false as const, error: 'Aucun identifiant de panier (user, chat ou session) pour preparer une commande.' };
  const view = await cartView(admin, ctx);
  const productItems = view.items.filter((i) => {
    const kind = String(i.kind || 'product');
    return (kind === 'product' && i.product_id != null) || kind === 'annonce';
  });
  if (productItems.length === 0) return { ok: false as const, error: 'Le panier ne contient aucun produit ni annonce a commander.' };
  const subtotal = round2(productItems.reduce((s, i) => s + n0(i.unit_price) * (n0(i.quantity) || 1), 0));
  const currency = String(productItems[0]?.currency || view.currency || 'MAD');
  const recipientRaw = params.recipient && typeof params.recipient === 'object' ? (params.recipient as Record<string, unknown>) : {};
  const recipient = {
    name: str(recipientRaw.name || params.guest_name || params.fullname || params.name) || null,
    email: str(recipientRaw.email || params.email) || null,
    phone: str(recipientRaw.phone || params.phone) || null,
    country: str(recipientRaw.country || params.country) || null,
    city: str(recipientRaw.city || params.city) || null,
    address: str(recipientRaw.address || params.address) || null,
    zip: str(recipientRaw.zip || params.zip) || null,
  };
  return {
    ok: true as const,
    preview: {
      preview_ready: subtotal > 0,
      currency,
      subtotal,
      shipping_total: 0,
      tax_total: 0,
      discount_price: 0,
      total: subtotal,
      item_count: productItems.length,
      items: productItems.map((i) => ({
        product_id: i.product_id,
        annonce_id: String(i.kind || 'product') === 'annonce' ? i.ref_id : null,
        name: i.name, quantity: n0(i.quantity) || 1,
        unit_price: n0(i.unit_price), subtotal: round2(n0(i.unit_price) * (n0(i.quantity) || 1)),
      })),
      recipient,
      shipping_code: str(params.shipping_code) || 'pickup',
      note: 'Apercu uniquement : aucune commande n est creee. Appelez confirm_order avec confirmed=true pour enregistrer la commande.',
    },
  };
}

async function requestOrderAction(
  admin: any, userId: number | null, params: Record<string, unknown>, category: 'cancellation' | 'return',
) {
  const check = await getOrderForUser(admin, userId, n0(params.order_id));
  if (!check.ok) return check;
  const order = check.order as Record<string, unknown>;
  const orderId = Number(order.id);
  const status = String(order.status || '').toLowerCase();
  if (category === 'cancellation' && ['cancelled', 'canceled', 'refunded', 'delivered'].includes(status)) {
    return { ok: false as const, error: `Commande en statut « ${status} » : annulation impossible.` };
  }
  if (category === 'return' && !['delivered', 'shipped'].includes(status)) {
    return { ok: false as const, error: `Commande en statut « ${status} » : un retour n est possible qu apres livraison.` };
  }
  const label = category === 'cancellation' ? 'Annulation' : 'Retour';
  const recipient = recipientOf(order);
  const { data, error } = await admin.from('zifek_tickets').insert({
    user_id: userId,
    user_name: str(params.guest_name) || str(recipient.name) || 'Client Zifek',
    user_email: str(params.email) || str(recipient.email) || null,
    subject: `${label} commande #${orderId}`,
    category,
    message: str(params.reason) || `Demande de ${label.toLowerCase()} commande #${orderId}`,
    status: 'open',
    priority: 'high',
  }).select('id, status').maybeSingle();
  if (error) return { ok: false as const, error: error.message };
  try {
    const note = `[${label} demande ${new Date().toISOString()}] ${str(params.reason) || ''}`.trim();
    const existingNotes = str(order.admin_notes);
    await admin.from('order_headers')
      .update({ admin_notes: existingNotes ? `${existingNotes}\n${note}` : note, updated_at: new Date().toISOString() })
      .eq('id', orderId);
  } catch { /* trace best-effort : la demande reste enregistree dans zifek_tickets */ }
  return {
    ok: true as const,
    request: { ticket_id: data?.id ?? null, status: data?.status || 'open', order_id: orderId, type: category, current_order_status: order.status },
  };
}

/* Dispatch */

async function dispatch(ctx: Ctx, tool: string, params: Record<string, unknown>): Promise<{ ok: boolean; data: unknown[]; error?: string; status?: string }> {
  const { admin } = ctx;
  const ok = (data: unknown[]) => ({ ok: true as boolean, data });
  const fail = (error: string) => ({ ok: false as boolean, data: [] as unknown[], error });

  try {
    const origin = ctx.origin || '';
    // Enrichissement systematique : chaque ressource renvoyee porte son
    // vendeur (identifiant, nom, contact, site) et ses images.
    const withVendor = (type: string, rows: unknown) => gwAttachVendor(ctx.admin, type, rows, origin);
    switch (tool) {
      case 'search_all': return ok(await searchAll(admin, params, origin));
      case 'search_businesses': return ok(await withVendor('business', await searchBusinesses(admin, params)));
      case 'search_products':
      case 'search_local_products': return ok(await withVendor('product', await searchProducts(admin, params)));
      case 'search_services': return ok(await withVendor('service', await searchServices(admin, params)));
      case 'search_accommodations': return ok(await withVendor('accommodation', await searchAccommodations(admin, params)));
      case 'search_events': return ok(await withVendor('event', await searchEvents(admin, params)));
      case 'search_restaurants': return ok(await withVendor('restaurant', await searchResources(admin, 'restaurant', params)));
      case 'search_tour_guides':
      case 'search_experiences':
      case 'get_local_experiences': return ok(await withVendor('guide', await searchResources(admin, 'guide', params)));
      case 'search_transport': return ok(await withVendor('transport', await searchResources(admin, 'transport', params)));
      case 'search_artisans': return ok(await withVendor('business', await searchBusinesses(admin, { ...params, category: 'artisanat' })));
      case 'search_tourist_attractions': return ok([
        ...(await withVendor('guide', await searchResources(admin, 'guide', params))),
        ...(await withVendor('event', await searchEvents(admin, params))),
      ]);
      case 'search_annonces':
      case 'search_marketplace': return ok(await withVendor('annonce', await searchAnnonces(admin, params)));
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
        if (tool === 'get_accommodation_quote') {
          const res = await accommodationQuote(admin, params);
          return res.ok ? ok([res.quote]) : fail(res.error);
        }
        if (tool === 'get_booking_quote') {
          const type = str(params.resource_type || params.resourceType) || 'accommodation';
          if (type === 'accommodation' || type === 'room') {
            const res = await accommodationQuote(admin, params);
            return res.ok ? ok([res.quote]) : fail(res.error);
          }
        }
        if (tool === 'get_restaurant_booking_quote') return ok([await quoteResource(admin, { ...params, resource_type: 'restaurant', resource_id: params.restaurant_id })]);
        if (tool === 'get_guide_quote') return ok([await quoteResource(admin, { ...params, resource_type: 'guide', resource_id: params.guide_id })]);
        if (tool === 'get_transport_quote') return ok([await quoteResource(admin, { ...params, resource_type: 'transport', resource_id: params.transport_id })]);
        if (tool === 'get_event_quote') return ok([await quoteResource(admin, { ...params, resource_type: 'event', resource_id: params.event_id })]);
        if (tool === 'get_service_quote') return ok([await quoteResource(admin, { ...params, resource_type: 'service', resource_id: params.service_id })]);
        return ok([await quoteResource(admin, params)]);
      }

      case 'create_booking_preview': {
        const type = str(params.resource_type || params.resourceType);
        const isAccommodation = !type || type === 'accommodation' || type === 'room' || params.accommodation_id != null;
        if (isAccommodation) {
          const res = await accommodationPreview(admin, ctx, params);
          return res.ok ? ok([res.preview]) : fail(res.error);
        }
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
        if (type === 'accommodation' || type === 'room') {
          // Pre-controle : on refuse tot et avec un motif precis (tarif, capacite, dispo)
          const precheck = await accommodationQuote(admin, {
            ...params,
            accommodation_id: params.accommodation_id || params.resource_id,
          });
          if (precheck.ok && !precheck.quote.quotable) {
            const blockers = precheck.quote.blockers as string[];
            if (blockers.includes('price_not_configured')) {
              return fail(`price_not_configured : aucun tarif exploitable enregistre (prix stocke ${precheck.quote.raw_price == null ? 'absent' : String(precheck.quote.raw_price) + ' ' + precheck.quote.currency}). La reservation ne peut pas etre confirmee ni rendue payable.`);
            }
            return fail(`Reservation refusee : ${blockers.join(', ')}. Aucune reservation n a ete creee.`);
          }
        }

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
      case 'add_annonce_to_cart':
      case 'add_marketplace_to_cart': return ok([await addAnnonce(admin, ctx, params)]);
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

      case 'confirm_order': {
        const res = await confirmOrder(admin, ctx, params);
        return res.ok ? { ok: true, data: [res], status: 'pending_payment' } : fail(String(res.error || 'Commande impossible.'));
      }
      case 'create_order_preview': {
        const res = await orderPreview(admin, ctx, params);
        return res.ok ? ok([res.preview]) : fail(String(res.error || 'Apercu impossible.'));
      }
      case 'get_order_details': {
        const res = await getOrderForUser(admin, ctx.userId, n0(params.order_id));
        return res.ok ? ok([res.order]) : fail(String(res.error || 'Commande introuvable.'));
      }
      case 'list_user_orders': {
        const res = await listUserOrders(admin, ctx.userId, params);
        return res.ok ? ok(res.orders) : fail(String(res.error || 'Commandes introuvables.'));
      }
      case 'track_order': {
        const res = await getOrderForUser(admin, ctx.userId, n0(params.order_id));
        if (!res.ok) return fail(String(res.error || 'Commande introuvable.'));
        const order = res.order as Record<string, unknown>;
        const recipient = recipientOf(order);
        return ok([{
          order_id: order.id,
          status: order.status,
          tracking_number: order.tracking_number ?? null,
          payment_provider: order.payment_provider ?? null,
          recipient_city: recipient.city ?? null,
          recipient_name: recipient.name ?? null,
          created_at: order.created_at ?? null,
          updated_at: order.updated_at ?? null,
          items_count: Array.isArray(order.items) ? order.items.length : 0,
          note: order.tracking_number
            ? 'Numero de suivi disponible.'
            : 'Aucun numero de suivi n est encore renseigne pour cette commande.',
        }]);
      }
      case 'request_order_cancellation': {
        const res = await requestOrderAction(admin, ctx.userId, params, 'cancellation');
        return res.ok ? { ok: true, data: [res.request], status: 'pending' } : fail(String(res.error || 'Demande impossible.'));
      }
      case 'request_order_return': {
        const res = await requestOrderAction(admin, ctx.userId, params, 'return');
        return res.ok ? { ok: true, data: [res.request], status: 'pending' } : fail(String(res.error || 'Demande impossible.'));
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

      /* ── Ressources transversales & medias ── */
      case 'search_zifek_resources': {
        return ok(await searchZifekResources(admin, params, ctx.origin || ''));
      }
      case 'get_zifek_resource_details': {
        const type = mediaTypeOf(params.resource_type || params.type);
        const id = n0(params.resource_id || params.id);
        if (!type) return fail('Validation : resource_type est requis (product, service, accommodation, event, business, restaurant, guide, transport, activity, annonce).');
        if (!id) return fail('Validation : resource_id est requis.');
        const source = await gwMediaSource(admin, type, id);
        if (!source) return fail('Ressource introuvable pour ce type et cet identifiant.');
        const detailOrigin = (await gwSellerOrigin(admin, gwOwnerId(source.record || {}))) || ctx.origin || '';
        return ok([{
          resource_type: type,
          resource_id: id,
          title: source.title,
          details: source.record,
          media: gwMediaBundle(source, type, id, { limit: Math.min(n0(params.limit) || 12, 50) }, detailOrigin),
          source: source.source,
        }]);
      }
      case 'get_zifek_resource_media':
      case 'get_zifek_resource_images':
      case 'get_zifek_resource_videos':
      case 'get_product_media':
      case 'get_service_media':
      case 'get_event_media': {
        const forced = tool === 'get_product_media' ? 'product'
          : tool === 'get_service_media' ? 'service'
            : tool === 'get_event_media' ? 'event' : '';
        const type = mediaTypeOf(forced || params.resource_type || params.type);
        const id = n0(params.resource_id || params.id || params.product_id || params.service_id || params.event_id);
        if (!type) return fail('Validation : resource_type est requis (product, service, accommodation, event, business, restaurant, guide, transport, activity, annonce).');
        if (!id) return fail('Validation : resource_id est requis.');
        const source = await gwMediaSource(admin, type, id);
        if (!source) return fail('Ressource introuvable pour ce type et cet identifiant.');
        const scoped: Record<string, unknown> = { ...params };
        if (tool === 'get_zifek_resource_images') { scoped.kind = 'images'; scoped.include_videos = false; }
        if (tool === 'get_zifek_resource_videos') { scoped.kind = 'videos'; scoped.include_images = false; }
        const bundleOrigin = (await gwSellerOrigin(admin, gwOwnerId(source.record || {}))) || ctx.origin || '';
        return ok([gwMediaBundle(source, type, id, scoped, bundleOrigin)]);
      }
      case 'get_zifek_private_media': {
        const res = await privateMediaBundle(admin, ctx, params);
        return res.ok ? ok([res.bundle]) : fail(res.error);
      }
      case 'get_zifek_resource_availability': {
        const type = mediaTypeOf(params.resource_type || params.type) || 'accommodation';
        const id = params.resource_id || params.id;
        if (!id) return fail('Validation : resource_id est requis.');
        const res = await checkAvailability(admin, { ...params, resource_type: type, resource_id: id });
        if (!res.ok) return fail(res.reason || 'Verification impossible.');
        return ok([{ resource_type: type, resource_id: n0(id), ...res }]);
      }
      case 'get_zifek_resource_pricing': {
        const type = mediaTypeOf(params.resource_type || params.type) || 'accommodation';
        if (type === 'product') {
          const id = n0(params.resource_id || params.id || params.product_id);
          if (!id) return fail('Validation : resource_id est requis.');
          const { data } = await admin.from('product_items').select('id, name, price, currency, discount_enabled, discount_price, stock').eq('id', id).maybeSingle();
          if (!data) return fail('Produit introuvable.');
          const final = data.discount_enabled && data.discount_price != null ? n0(data.discount_price) : n0(data.price);
          return ok([{ resource_type: type, resource_id: id, name: data.name, price: final, raw_price: data.price, currency: data.currency || 'MAD', discount_applied: Boolean(data.discount_enabled && data.discount_price != null), stock: data.stock }]);
        }
        const quote = await quoteResource(admin, { ...params, resource_type: type });
        return quote.ok ? ok([quote]) : fail(errOf(quote) || 'Tarif indisponible.');
      }

      /* ── ZCalendar (lecture reelle) ── */
      case 'search_zcalendar_resources': {
        return ok(await zcalResourceList(admin, params));
      }
      case 'get_zcalendar_resource': {
        const res = await zcalResourceDetail(admin, params);
        return res.ok ? ok(res.data) : fail(res.error);
      }
      case 'get_zcalendar_availability':
      case 'get_zcalendar_available_slots': {
        const type = mediaTypeOf(params.resource_type || params.type);
        const id = n0(params.resource_id || params.id || params.service_id);
        if (!type) return fail('Validation : resource_type est requis (service, restaurant, guide, transport).');
        if (!id) return fail('Validation : resource_id est requis.');
        const resource = await loadResource(admin, type, id);
        if (!resource) return fail('Ressource de calendrier introuvable.');
        const party = n0(params.party_size || params.guests || params.participants) || 1;

        if (tool === 'get_zcalendar_available_slots') {
          const from = str(params.date_from || params.from || params.date);
          const to = str(params.date_to || params.to || params.date || from);
          if (!/^\d{4}-\d{2}-\d{2}$/.test(from)) return fail('Validation : date_from (YYYY-MM-DD) est requis.');
          const res = await zcalAvailableSlots(admin, type, id, from, to, party);
          return res.ok
            ? ok([{ resource_type: type, resource_id: id, title: resource.title, origin: type === 'service' ? 'zcalendar_or_core' : 'zifek_core', from, to, party_size: party, calendar: type === 'service' ? 'booking_availabilities' : 'core_resource_slots', days: res.days }])
            : fail(res.reason);
        }

        const date = str(params.date);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Validation : date (YYYY-MM-DD) est requis.');
        if (resource.capacity && party > resource.capacity) {
          return ok([{ resource_type: type, resource_id: id, title: resource.title, date, available: false, reason: `Capacite maximale : ${resource.capacity} personne(s).`, capacity: resource.capacity }]);
        }
        const cal = await zcalWindows(admin, type, id, date, resource.slotMinutes);
        const used = await zcalBookings(admin, type, id, date);
        const capacity = resource.capacity || 1;
        const free = cal.windows.filter((w) => {
          const load = used.filter((b) => b.time === w).reduce((s, b) => s + (n0(b.party_size) || 1), 0);
          return load + party <= capacity;
        });
        return ok([{
          resource_type: type, resource_id: id, title: resource.title, date,
          available: free.length > 0, reliable: cal.ok,
          source: type === 'service' ? 'booking_availabilities + booking_appointments' : 'core_resource_slots + core_resource_bookings',
          origin: type === 'service' ? 'zcalendar' : 'zifek_core',
          capacity, party_size: party,
          available_slots: free, booked_slots: used.map((b) => ({ time: b.time, source: b.source })),
          reason: cal.reason || (free.length > 0 ? `${free.length} creneau(x) disponible(s).` : 'Aucun creneau disponible ce jour.'),
        }]);
      }
      case 'get_zcalendar_schedule': {
        const type = mediaTypeOf(params.resource_type || params.type);
        const id = n0(params.resource_id || params.id || params.service_id);
        if (!type) return fail('Validation : resource_type est requis.');
        if (!id) return fail('Validation : resource_id est requis.');
        const resource = await loadResource(admin, type, id);
        if (!resource) return fail('Ressource de calendrier introuvable.');
        const windows = type === 'service'
          ? (((await admin.from('booking_availabilities').select('day_of_week, start_time, end_time').eq('service_id', id)).data) || [])
          : await loadWindows(admin, type, id);
        const closures = type === 'service'
          ? (((await admin.from('booking_holidays').select('*').eq('service_id', id)).data) || [])
          : (((await admin.from('core_resource_closures').select('date_from, date_to, reason').eq('resource_type', type).eq('resource_id', id)).data) || []);
        return ok([{ resource_type: type, resource_id: id, title: resource.title, slot_minutes: resource.slotMinutes, opening_hours: windows, closures }]);
      }
      case 'get_zcalendar_booking_rules': {
        const type = mediaTypeOf(params.resource_type || params.type);
        const id = n0(params.resource_id || params.id || params.service_id);
        if (!type) return fail('Validation : resource_type est requis.');
        if (!id) return fail('Validation : resource_id est requis.');
        const resource = await loadResource(admin, type, id);
        if (!resource) return fail('Ressource de calendrier introuvable.');
        const policy = type === 'restaurant'
          ? ['Annulation gratuite jusqu a 3 h avant.', 'Table maintenue 15 minutes.']
          : type === 'transport'
            ? ['Annulation gratuite jusqu a 24 h avant la prestation.']
            : ['Annulation gratuite jusqu a 24 h avant la prestation.'];
        return ok([{
          resource_type: type, resource_id: id, title: resource.title,
          slot_minutes: resource.slotMinutes, capacity: resource.capacity,
          currency: resource.currency, price: resource.price,
          writes_require_confirmation: true,
          policy_source: 'core_booking_rules', conditions: policy,
          note: 'Toute creation de reservation passe par la passerelle securisee et une confirmation explicite.',
        }]);
      }
      case 'get_zcalendar_booking_quote': {
        const type = mediaTypeOf(params.resource_type || params.type);
        if (!type) return fail('Validation : resource_type est requis.');
        const quote = await quoteResource(admin, { ...params, resource_type: type });
        return quote.ok ? ok([quote]) : fail(errOf(quote) || 'Devis impossible.');
      }
      case 'create_zcalendar_booking_preview':
      case 'create_service_booking_preview':
      case 'create_event_booking_preview': {
        const forced = tool === 'create_service_booking_preview' ? 'service'
          : tool === 'create_event_booking_preview' ? 'event' : '';
        const res = await createIntent(admin, ctx, { ...params, resource_type: forced || mediaTypeOf(params.resource_type || params.type) || 'restaurant' });
        return res.ok ? ok([{ intent_ref: res.intentRef, intent_id: res.intentId, status: 'draft', quote: res.quote, note: 'Aucune reservation definitive : la confirmation explicite reste obligatoire.' }]) : fail(errOf(res) || 'Preparation impossible.');
      }
      case 'get_zcalendar_booking_status': {
        const ref = str(params.booking_ref || params.booking_id || params.intent_ref);
        if (!ref) return fail('Validation : booking_ref est requis.');
        const intent = await loadIntent(admin, ref);
        if (intent) return ok([{ booking_ref: ref, status: intent.status, resource_type: intent.resource_type, resource_id: intent.resource_id, confirmed_entity_id: intent.confirmed_entity_id, total: intent.total, currency: intent.currency }]);
        const { data } = await admin.from('core_resource_bookings')
          .select('booking_ref, resource_type, resource_id, booking_date, booking_time, party_size, status, amount, currency, source')
          .eq('booking_ref', ref).maybeSingle();
        return data ? ok([data]) : fail('Reservation introuvable.');
      }

      /* ── Produits, services, evenements : complements ── */
      case 'add_product_to_cart': {
        return ok([await addProduct(admin, ctx, params)]);
      }
      case 'get_service_prices': {
        const id = n0(params.service_id || params.resource_id);
        if (!id) return fail('Validation : service_id est requis.');
        const { data } = await admin.from('booking_services').select('id, service_name, price, currency, duration, statut').eq('id', id).maybeSingle();
        if (!data) return fail('Service introuvable.');
        return ok([{ service_id: id, price: num(data.price), currency: data.currency || 'MAD', duration_minutes: data.duration, source: 'booking_services' }]);
      }
      case 'get_service_duration': {
        const id = n0(params.service_id || params.resource_id);
        if (!id) return fail('Validation : service_id est requis.');
        const { data } = await admin.from('booking_services').select('id, service_name, duration').eq('id', id).maybeSingle();
        if (!data) return fail('Service introuvable.');
        return ok([{ service_id: id, title: data.service_name, duration_minutes: data.duration, slot_minutes: num(data.duration) || 30, source: 'booking_services' }]);
      }
      case 'get_service_available_slots': {
        const id = n0(params.service_id || params.resource_id);
        const date = str(params.date || params.date_from);
        if (!id) return fail('Validation : service_id est requis.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Validation : date (YYYY-MM-DD) est requise.');
        const resource = await loadResource(admin, 'service', id);
        if (!resource) return fail('Service introuvable.');
        const res = await zcalAvailableSlots(admin, 'service', id, date, date, n0(params.party_size || params.guests) || 1);
        return res.ok ? ok([{ service_id: id, title: resource.title, date, days: res.days }]) : fail(res.reason);
      }
      case 'get_event_sessions': {
        const id = n0(params.event_id || params.resource_id);
        if (!id) return fail('Validation : event_id est requis.');
        const { data } = await admin.from('events').select('id, title, start_datetime, end_datetime, capacity, price, currency, registration_open').eq('id', id).maybeSingle();
        if (!data) return fail('Evenement introuvable.');
        const { data: regs } = await admin.from('event_registrations').select('seats, status').eq('event_id', id);
        const taken = ((regs || []) as Record<string, unknown>[])
          .filter((r) => !['cancelled', 'canceled', 'refused'].includes(String(r.status || '').toLowerCase()))
          .reduce((s, r) => s + (num(r.seats) || 1), 0);
        const capacity = num(data.capacity);
        return ok([{
          event_id: id, title: data.title,
          sessions: [{ start_datetime: data.start_datetime, end_datetime: data.end_datetime }],
          capacity, seats_taken: taken,
          seats_remaining: capacity != null && capacity > 0 ? Math.max(0, capacity - taken) : null,
          price: data.price, currency: data.currency || 'MAD',
          registration_open: data.registration_open, source: 'events + event_registrations',
        }]);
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

  // Collections : une route sans identifiant renvoie la recherche correspondante.
  if (!at(1)) {
    const collections: Record<string, string> = {
      accommodations: 'search_accommodations', products: 'search_products',
      services: 'search_services', restaurants: 'search_restaurants',
      guides: 'search_tour_guides', events: 'search_events',
      businesses: 'search_businesses', transport: 'search_transport',
    };
    if (collections[at(0)]) return { tool: collections[at(0)], params: body };
  }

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
  const origin = gwPublicOrigin(url);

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

  if (!rawToken) {
    return json({
      ok: false,
      code: 'token_missing',
      error: 'Jeton d agent manquant : ajoutez l en-tete « x-zifek-agent-token » avec un jeton emis par Zifek Core.',
    }, 401);
  }

  const { data: tokenRow, error: tokenErr } = await admin.from('core_ai_agent_tokens')
    .select('id, tenant_id, organization_id, user_id, scopes, status, expires_at')
    .eq('token_hash', lightHash(rawToken)).maybeSingle();

  const token = tokenRow as AgentTokenRow | null;
  if (tokenErr || !token) {
    return json({
      ok: false,
      code: 'token_invalid',
      error: 'Jeton d agent invalide : il ne correspond a aucun jeton emis par Zifek Core.',
      remediation: 'Generez un jeton dans Zifek Core → Socle → Agent IA → Jetons d agent.',
    }, 401);
  }
  if (token.status === 'revoked') {
    return json({
      ok: false,
      code: 'token_revoked',
      error: 'Jeton d agent revoque : il n autorise plus aucune action.',
      remediation: 'Generez un nouveau jeton dans Zifek Core → Socle → Agent IA → Jetons d agent.',
    }, 403);
  }
  if (token.status !== 'active') {
    return json({
      ok: false,
      code: 'token_inactive',
      status: token.status,
      error: `Jeton d agent inactif (statut « ${token.status || 'inconnu'} »).`,
      remediation: 'Generez un nouveau jeton dans Zifek Core → Socle → Agent IA → Jetons d agent.',
    }, 403);
  }

  const expiresAtMs = token.expires_at ? new Date(token.expires_at).getTime() : null;
  if (expiresAtMs != null && Number.isFinite(expiresAtMs) && expiresAtMs <= Date.now()) {
    // Le statut est aligne pour que l interface affiche la verite (jeton expire)
    // et propose un renouvellement, au lieu d un « actif » trompeur.
    await admin.from('core_ai_agent_tokens')
      .update({ status: 'expired' })
      .eq('id', token.id)
      .eq('status', 'active');
    return json({
      ok: false,
      code: 'token_expired',
      expires_at: token.expires_at,
      error: `Jeton d agent expire le ${token.expires_at} : aucune action ne peut etre executee.`,
      remediation: 'Renouvelez le jeton dans Zifek Core → Socle → Agent IA → Jetons d agent, puis mettez a jour la configuration AnythingLLM.',
    }, 403);
  }

  if (!token.user_id) {
    return json({
      ok: false,
      code: 'token_unlinked',
      error: 'Jeton non lie a un utilisateur : aucune action ne peut etre executee en son nom.',
      remediation: 'Reverez le jeton depuis un compte utilisateur rattache a une organisation.',
    }, 403);
  }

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
    // Un jeton emis par l administrateur porte le scope « platform » :
    // il agit sur tout le systeme Zifek, sans filtrage par vendeur.
    globalAccess: scopesOf(token.scopes).includes('platform') || scopesOf(token.scopes).includes('*'),
    // Panier : identité user, sinon conversation (jeton), sinon session client.
    chatId: str((token as AgentTokenRow).conversation_key) || null,
    sessionId:
      str(req.headers.get('x-zifek-session-id'))
      || str(req.headers.get('x-session-id'))
      || str(params.session_id)
      || null,
    origin,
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

  // ── Identite : elle vient du jeton verifie, jamais du modele ──
  const claimedUserId = num(params.user_id ?? params.userId);
  if (claimedUserId != null) {
    if (Number(claimedUserId) !== Number(token.user_id)) {
      await logCall({ status: 'forbidden', authorized: false, count: 0, error: 'Identite fournie par le modele refusee', stage: 'identity' });
      return json({
        ok: false,
        tool,
        error: 'Identite refusee : l identifiant utilisateur ne peut pas etre fourni par le modele. L identite est celle du jeton d agent verifie.',
      }, 403);
    }
    delete params.user_id;
    delete params.userId;
  }

  const { data: toolDef } = await admin.from('core_ai_tools')
    .select('tool_key, required_permission, is_active, requires_confirmation, risk_level, domain')
    .eq('tool_key', tool).maybeSingle();
  if (!toolDef) {
    await logCall({ status: 'unknown_tool', authorized: false, count: 0, error: 'Outil inconnu', stage: 'validation' });
    return json({ ok: false, code: 'unknown_tool', error: 'Outil inconnu.', tool }, 404);
  }
  if (toolDef.is_active === false) {
    await logCall({ status: 'disabled', authorized: false, count: 0, error: 'Outil desactive', stage: 'validation' });
    return json({ ok: false, code: 'tool_disabled', error: 'Outil desactive.' }, 403);
  }

  // ── Matrice d acces (core_agent_tool_grants) ──
  // Configuration explicite par organisation : si l administrateur a coche des
  // elements pour cet outil, l appel doit correspondre a au moins un element
  // autorise. Tout decoche (element « bloquee ») refuse l execution.
  const { data: grantRows } = await admin.from('core_agent_tool_grants')
    .select('element, enabled')
    .eq('organization_id', token.organization_id)
    .eq('tool_key', tool);
  const grants = (grantRows || []) as Record<string, unknown>[];
  if (grants.length > 0) {
    const allowedElements = grants
      .filter((g) => g.enabled !== false && String(g.element || '') !== '__blocked__')
      .map((g) => String(g.element || ''));
    if (allowedElements.length === 0) {
      await logCall({ status: 'blocked_by_matrix', authorized: false, count: 0, error: 'Outil bloque par la matrice d acces', stage: 'access_matrix' });
      return json({
        ok: false,
        code: 'tool_blocked',
        tool,
        blocked: true,
        error: 'Outil bloque par la matrice d acces Zifek Core.',
        reason: 'Aucun element autorise pour cet outil dans cette organisation.',
        domain: toolDef.domain || null,
      }, 403);
    }
  }

  if (!token.organization_id && !ctx.globalAccess) {
    await logCall({ status: 'forbidden', authorized: false, count: 0, error: 'Isolation tenant', stage: 'tenant_isolation' });
    return json({ ok: false, code: 'tenant_isolation', error: 'Jeton sans organisation : isolation impossible.' }, 403);
  }

  const scopes = scopesOf(token.scopes);
  const needed = WRITE_TOOLS.has(tool) ? 'write' : 'read';
  if (!hasScope(scopes, needed)) {
    await logCall({ status: 'forbidden', authorized: false, count: 0, error: `Scope ${needed} requis`, stage: 'authorization' });
    return json({
      ok: false,
      code: 'scope_required',
      needed_scope: needed,
      granted_scopes: scopes,
      error: `Autorisation refusee : scope « ${needed} » requis pour l outil ${tool}.`,
    }, 403);
  }

  if (CONFIRM_TOOLS.has(tool) && params.confirmed !== true) {
    await logCall({ status: 'confirmation_required', authorized: true, count: 0, stage: 'confirmation' });
    return json({
      ok: false,
      code: 'confirmation_required',
      tool,
      confirmation_required: true,
      error: 'Confirmation explicite de l utilisateur requise avant execution de cette action : renvoyez l appel avec params.confirmed = true apres accord.',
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
    identity: {
      user_id: token.user_id,
      organization_id: token.organization_id,
      access_scope: ctx.globalAccess ? 'platform' : 'organization',
      covers_all_sellers: Boolean(ctx.globalAccess),
    },
  });
});
