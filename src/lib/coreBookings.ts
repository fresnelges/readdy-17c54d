import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — COUCHE DE RÉSERVATION UNIFIÉE
// Un seul contrat pour : hébergement · chambre · service · événement ·
// restaurant · guide · activité · transport.
//
// RÈGLE : le Core ne remplace AUCUN moteur existant. Il délègue au module
// concerné (hebergement_create_reservation, booking_appointments,
// event_registrations…). Quand aucune source de disponibilité fiable n'est
// connectée, le Core refuse explicitement au lieu d'inventer.
// ─────────────────────────────────────────────────────────────

export type BookingResourceType =
  | 'accommodation'
  | 'room'
  | 'service'
  | 'event'
  | 'restaurant'
  | 'guide'
  | 'activity'
  | 'transport';

export type BookingStatus =
  | 'draft'
  | 'held'
  | 'pending_confirmation'
  | 'pending_payment'
  | 'confirmed'
  | 'failed'
  | 'cancelled'
  | 'expired';

export const BOOKING_STATUSES: { key: BookingStatus; label: string; className: string }[] = [
  { key: 'draft', label: 'Brouillon', className: 'bg-background-100 text-foreground-600' },
  { key: 'held', label: 'Option posée', className: 'bg-accent-100 text-accent-900' },
  { key: 'pending_confirmation', label: 'À confirmer', className: 'bg-accent-100 text-accent-900' },
  { key: 'pending_payment', label: 'Attente paiement', className: 'bg-secondary-100 text-secondary-900' },
  { key: 'confirmed', label: 'Confirmée', className: 'bg-primary-100 text-primary-900' },
  { key: 'failed', label: 'Échouée', className: 'bg-red-100 text-red-800' },
  { key: 'cancelled', label: 'Annulée', className: 'bg-red-100 text-red-800' },
  { key: 'expired', label: 'Expirée', className: 'bg-background-100 text-foreground-500' },
];

export function bookingStatusMeta(status: string | null | undefined) {
  return BOOKING_STATUSES.find((s) => s.key === status) || BOOKING_STATUSES[0];
}

const isCalendarType = (t: BookingResourceType | string | null | undefined): boolean =>
  t === 'restaurant' || t === 'guide' || t === 'transport';

function hhmmToMinutes(v: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(v || '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : -1;
}

function minutesToHhmm(m: number): string {
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export const RESERVABLE_TYPES: { key: BookingResourceType; label: string; source: string }[] = [
  { key: 'accommodation', label: 'Hébergement', source: 'hebergement_reservations' },
  { key: 'room', label: 'Chambre / unité', source: 'hebergement_reservations' },
  { key: 'service', label: 'Service', source: 'booking_appointments' },
  { key: 'event', label: 'Événement', source: 'event_registrations' },
  { key: 'activity', label: 'Activité', source: 'booking_appointments' },
  { key: 'restaurant', label: 'Restaurant', source: 'core_resource_slots' },
  { key: 'guide', label: 'Guide', source: 'core_resource_slots' },
  { key: 'transport', label: 'Transport', source: 'core_resource_slots' },
];

export interface BookingActor {
  tenantId: number | null;
  organizationId: number | null;
  userId: number | null;
}

export interface ResourceInfo {
  type: BookingResourceType;
  id: number;
  title: string;
  price: number;
  currency: string;
  providerId: number | null;
  capacity: number | null;
  city: string | null;
  propertyId: number | null;
  raw: Record<string, unknown>;
}

export interface AvailabilityInput {
  resourceType: BookingResourceType;
  resourceId: number;
  unitId?: number | null;
  checkIn?: string;
  checkOut?: string;
  date?: string;
  time?: string;
  guests?: number;
  partySize?: number;
}

export interface AvailabilityResult {
  ok: boolean;
  available: boolean | null;
  reliable: boolean;
  source: string;
  reason?: string;
  details?: Record<string, unknown>;
  error?: string;
}

export interface QuoteLine {
  label: string;
  amount: number;
}

export interface QuoteResult {
  ok: boolean;
  reliable: boolean;
  currency: string;
  total: number;
  nights?: number;
  lines: QuoteLine[];
  conditions: string[];
  resource?: ResourceInfo;
  error?: string;
}

export interface IntentResult {
  ok: boolean;
  intentId?: number;
  intentRef?: string;
  status?: BookingStatus;
  quote?: QuoteResult;
  holdExpiresAt?: string | null;
  bookingRef?: string | null;
  duplicate?: boolean;
  error?: string;
}

/* ── Utilitaires ── */

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function randomRef(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${rand}`;
}

function nightsBetween(checkIn: string, checkOut: string): number {
  const a = new Date(checkIn).getTime();
  const b = new Date(checkOut).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) return 0;
  return Math.round((b - a) / 86400000);
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Charge la ressource réelle. Renvoie null si le type n'a pas de source vérifiée. */
export async function loadResource(
  type: BookingResourceType,
  id: number,
): Promise<ResourceInfo | null> {
  if (!id) return null;

  if (type === 'accommodation') {
    const { data } = await supabase
      .from('hebergement_properties')
      .select('id, merchant_id, name, type, city, price, currency, capacity, booking_mode, status, published')
      .eq('id', id)
      .maybeSingle();
    if (!data) return null;
    const r = data as Record<string, unknown>;
    return {
      type,
      id,
      title: String(r.name || `Hébergement #${id}`),
      price: num(r.price),
      currency: String(r.currency || 'MAD'),
      providerId: r.merchant_id != null ? Number(r.merchant_id) : null,
      capacity: r.capacity != null ? Number(r.capacity) : null,
      city: r.city != null ? String(r.city) : null,
      propertyId: id,
      raw: r,
    };
  }

  if (type === 'room') {
    const { data } = await supabase
      .from('hebergement_units')
      .select('id, property_id, merchant_id, name, type, capacity, price, status, published')
      .eq('id', id)
      .maybeSingle();
    if (!data) return null;
    const r = data as Record<string, unknown>;
    const propertyId = r.property_id != null ? Number(r.property_id) : null;
    let currency = 'MAD';
    let city: string | null = null;
    let basePrice = num(r.price);
    if (propertyId) {
      const { data: prop } = await supabase
        .from('hebergement_properties')
        .select('price, currency, city, name')
        .eq('id', propertyId)
        .maybeSingle();
      const p = prop as Record<string, unknown> | null;
      if (p) {
        currency = String(p.currency || 'MAD');
        city = p.city != null ? String(p.city) : null;
        if (!basePrice) basePrice = num(p.price);
      }
    }
    return {
      type,
      id,
      title: String(r.name || `Chambre #${id}`),
      price: basePrice,
      currency,
      providerId: r.merchant_id != null ? Number(r.merchant_id) : null,
      capacity: r.capacity != null ? Number(r.capacity) : null,
      city,
      propertyId,
      raw: r,
    };
  }

  if (type === 'service' || type === 'activity') {
    const { data } = await supabase
      .from('services')
      .select('id, titre, prix, idvendeur, ville, description')
      .eq('id', id)
      .maybeSingle();
    if (!data) return null;
    const r = data as Record<string, unknown>;
    return {
      type,
      id,
      title: String(r.titre || `Service #${id}`),
      price: num(r.prix),
      currency: 'MAD',
      providerId: r.idvendeur != null ? Number(r.idvendeur) : null,
      capacity: null,
      city: r.ville != null ? String(r.ville) : null,
      propertyId: null,
      raw: r,
    };
  }

  if (type === 'event') {
    const { data } = await supabase
      .from('events')
      .select('id, title, price, currency, capacity, id_user, location, start_datetime, end_datetime, status, registration_open')
      .eq('id', id)
      .maybeSingle();
    if (!data) return null;
    const r = data as Record<string, unknown>;
    return {
      type,
      id,
      title: String(r.title || `Événement #${id}`),
      price: num(r.price),
      currency: String(r.currency || 'MAD'),
      providerId: r.id_user != null ? Number(r.id_user) : null,
      capacity: r.capacity != null ? Number(r.capacity) : null,
      city: r.location != null ? String(r.location) : null,
      propertyId: null,
      raw: r,
    };
  }

  if (isCalendarType(type)) {
    const { data } = await supabase
      .from('core_resource_profiles')
      .select('id, resource_type, name, city, price, currency, capacity, slot_minutes, owner_id, published')
      .eq('id', id)
      .eq('resource_type', type)
      .maybeSingle();
    if (!data) return null;
    const r = data as Record<string, unknown>;
    return {
      type,
      id,
      title: String(r.name || `${type} #${id}`),
      price: num(r.price),
      currency: String(r.currency || 'MAD'),
      providerId: r.owner_id != null ? Number(r.owner_id) : null,
      capacity: r.capacity != null ? Number(r.capacity) : null,
      city: r.city != null ? String(r.city) : null,
      propertyId: null,
      raw: r,
    };
  }

  return null;
}

function unsupportedReason(type: BookingResourceType): string {
  return `Aucune source de disponibilité ou de réservation vérifiée n'est connectée pour « ${type} ». ` +
    'Le Core refuse de confirmer une disponibilité non vérifiée.';
}

/* ── Disponibilité ── */

export async function checkAvailability(input: AvailabilityInput): Promise<AvailabilityResult> {
  const resource = await loadResource(input.resourceType, input.resourceId);
  if (!resource) {
    return { ok: false, available: null, reliable: false, source: 'aucune', reason: unsupportedReason(input.resourceType), error: unsupportedReason(input.resourceType) };
  }

  try {
    if (input.resourceType === 'accommodation' || input.resourceType === 'room') {
      const checkIn = str(input.checkIn);
      const checkOut = str(input.checkOut);
      if (!checkIn || !checkOut) {
        return { ok: true, available: null, reliable: false, source: 'hebergement_reservations', reason: 'Dates d’arrivée et de départ requises.' };
      }
      if (nightsBetween(checkIn, checkOut) <= 0) {
        return { ok: true, available: false, reliable: true, source: 'hebergement_reservations', reason: 'La date de départ doit suivre la date d’arrivée.' };
      }
      const propertyId = resource.propertyId || input.resourceId;
      let query = supabase
        .from('hebergement_reservations')
        .select('id, check_in, check_out, unit_id, status')
        .eq('property_id', propertyId)
        .lt('check_in', checkOut)
        .gt('check_out', checkIn);
      if (input.resourceType === 'room') query = query.eq('unit_id', input.resourceId);
      const { data: booked, error } = await query;
      if (error) throw error;
      const active = (booked || []).filter((b) => {
        const s = String((b as Record<string, unknown>).status || '');
        return !['cancelled', 'canceled', 'refused', 'expired'].includes(s.toLowerCase());
      });
      const { data: held } = await supabase
        .from('core_booking_intents')
        .select('id, intent_ref, hold_expires_at')
        .eq('resource_type', input.resourceType)
        .eq('resource_id', input.resourceId)
        .eq('status', 'held')
        .gt('hold_expires_at', new Date().toISOString());
      const capacityOk = !resource.capacity || !input.guests || input.guests <= resource.capacity;
      const available = active.length === 0 && capacityOk;
      return {
        ok: true,
        available,
        reliable: true,
        source: 'hebergement_reservations',
        reason: available
          ? 'Disponible sur cette plage.'
          : capacityOk
            ? 'Déjà réservé sur cette plage.'
            : `Capacité maximale : ${resource.capacity} personne(s).`,
        details: { conflicts: active.length, holds: (held || []).length, capacity: resource.capacity, nights: nightsBetween(checkIn, checkOut) },
      };
    }

    if (input.resourceType === 'service' || input.resourceType === 'activity') {
      let svcIds: number[] = [];
      if (input.resourceType === 'service') {
        svcIds = [input.resourceId];
      } else {
        const { data: acts } = await supabase
          .from('booking_services')
          .select('id')
          .eq('owner', resource.providerId || 0);
        svcIds = (acts || []).map((a) => Number((a as Record<string, unknown>).id));
      }
      if (svcIds.length === 0) {
        return { ok: true, available: null, reliable: false, source: 'booking_appointments', reason: 'Aucun calendrier de service connecté.' };
      }
      const { data: windows } = await supabase
        .from('booking_availabilities')
        .select('id, day_of_week, start_time, end_time')
        .in('service_id', svcIds);
      let bookedCount = 0;
      if (input.date) {
        const { data: appts } = await supabase
          .from('booking_appointments')
          .select('id, time, status')
          .in('service_id', svcIds)
          .eq('date', input.date);
        bookedCount = (appts || []).filter((a) => {
          const st = String((a as Record<string, unknown>).status || '');
          return !['cancelled', 'canceled', 'refused'].includes(st.toLowerCase());
        }).length;
      }
      const open = (windows || []).length > 0;
      return {
        ok: true,
        available: open,
        reliable: open,
        source: 'booking_availabilities',
        reason: open ? 'Créneaux d’ouverture disponibles.' : 'Aucun créneau d’ouverture déclaré pour ce service.',
        details: { windows: windows || [], booked: bookedCount, date: input.date || null },
      };
    }

    if (input.resourceType === 'event') {
      const seats = num(input.partySize || input.guests || 1);
      const { data: regs } = await supabase
        .from('event_registrations')
        .select('id, seats, status')
        .eq('event_id', input.resourceId);
      const taken = (regs || []).reduce((sum, r) => {
        const row = r as Record<string, unknown>;
        const st = String(row.status || '').toLowerCase();
        if (['cancelled', 'canceled', 'refused'].includes(st)) return sum;
        return sum + num(row.seats || 1);
      }, 0);
      const capacity = resource.capacity || 0;
      const remaining = capacity > 0 ? Math.max(0, capacity - taken) : null;
      return {
        ok: true,
        available: remaining == null ? null : remaining >= seats,
        reliable: remaining != null,
        source: 'event_registrations',
        reason: remaining == null
          ? 'Capacité non déclarée pour cet événement.'
          : remaining >= seats
            ? `${remaining} place(s) restante(s).`
            : `Places insuffisantes (${remaining} restante(s)).`,
        details: { capacity: capacity || null, taken, remaining, requested: seats },
      };
    }

    if (isCalendarType(input.resourceType)) {
      const date = str(input.date);
      if (!date) return { ok: true, available: null, reliable: false, source: 'core_resource_slots', reason: 'Date requise pour vérifier ce créneau.' };
      const party = num(input.partySize || input.guests) || 1;
      if (resource.capacity && party > resource.capacity) {
        return { ok: true, available: false, reliable: true, source: 'core_resource_slots', reason: `Capacité maximale : ${resource.capacity} personne(s).` };
      }
      const { data: closures } = await supabase
        .from('core_resource_closures')
        .select('date_from, date_to')
        .eq('resource_type', input.resourceType)
        .eq('resource_id', input.resourceId);
      const closed = ((closures || []) as Record<string, unknown>[]).some((c) => {
        const from = String(c.date_from || '');
        const to = String(c.date_to || c.date_from || '');
        return date >= from && date <= to;
      });
      if (closed) {
        return { ok: true, available: false, reliable: true, source: 'core_resource_slots', reason: 'Fermeture exceptionnelle ce jour.' };
      }
      const dow = new Date(`${date}T12:00:00Z`).getUTCDay();
      const { data: slots } = await supabase
        .from('core_resource_slots')
        .select('day_of_week, start_time, end_time, capacity')
        .eq('resource_type', input.resourceType)
        .eq('resource_id', input.resourceId)
        .eq('day_of_week', dow);
      const rows = (slots || []) as Record<string, unknown>[];
      if (rows.length === 0) {
        return { ok: true, available: false, reliable: true, source: 'core_resource_slots', reason: 'Aucun créneau d’ouverture déclaré pour ce jour.' };
      }
      const step = Number(resource.raw.slot_minutes || 60) || 60;
      const windows: string[] = [];
      rows.forEach((r) => {
        const start = hhmmToMinutes(String(r.start_time || ''));
        const end = hhmmToMinutes(String(r.end_time || ''));
        if (start < 0 || end < 0 || end <= start) return;
        for (let m = start; m + step <= end; m += step) windows.push(minutesToHhmm(m));
      });
      const { data: existing } = await supabase
        .from('core_resource_bookings')
        .select('booking_time, party_size, status')
        .eq('resource_type', input.resourceType)
        .eq('resource_id', input.resourceId)
        .eq('booking_date', date);
      const used = ((existing || []) as Record<string, unknown>[]).filter((b) => {
        const s = String(b.status || '').toLowerCase();
        return !['cancelled', 'canceled', 'refused', 'expired'].includes(s);
      });

      // Unification avec ZCalendar : un rendez-vous pris en ligne
      // (booking_appointments) bloque aussi le créneau côté agent IA.
      const { data: zcalService } = await supabase
        .from('booking_services')
        .select('id')
        .eq('core_resource_type', input.resourceType)
        .eq('core_resource_id', input.resourceId)
        .maybeSingle();
      if (zcalService) {
        const { data: onlineAppts } = await supabase
          .from('booking_appointments')
          .select('time, status')
          .eq('service_id', Number((zcalService as { id?: number }).id))
          .eq('date', date);
        ((onlineAppts || []) as Record<string, unknown>[]).forEach((a) => {
          const s = String(a.status || '').toLowerCase();
          if (['cancelled', 'canceled', 'refused'].includes(s)) return;
          used.push({ booking_time: a.time, party_size: 1, status: 'confirmed' });
        });
      }
      const capacity = resource.capacity || 1;
      const free = windows.filter((w) => {
        const load = used
          .filter((b) => String(b.booking_time || '').slice(0, 5) === w)
          .reduce((sum, b) => sum + (num(b.party_size) ?? 1), 0);
        return load + party <= capacity;
      });
      const wanted = str(input.time).slice(0, 5);
      if (wanted) {
        const ok = free.includes(wanted);
        return {
          ok: true,
          available: ok,
          reliable: true,
          source: 'core_resource_slots',
          reason: ok ? `Créneau ${wanted} disponible.` : `Créneau ${wanted} indisponible.`,
          details: { date, time: wanted, available_slots: free, capacity },
        };
      }
      return {
        ok: true,
        available: free.length > 0,
        reliable: true,
        source: 'core_resource_slots',
        reason: free.length > 0 ? `${free.length} créneau(x) disponible(s).` : 'Plus aucun créneau disponible ce jour.',
        details: { date, available_slots: free, capacity },
      };
    }

    return { ok: false, available: null, reliable: false, source: 'aucune', reason: unsupportedReason(input.resourceType), error: unsupportedReason(input.resourceType) };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Vérification impossible.';
    return { ok: false, available: null, reliable: false, source: 'erreur', error: message };
  }
}

/* ── Devis ── */

export interface QuoteInput extends AvailabilityInput {
  quantity?: number;
  fees?: number;
  taxRate?: number;
}

export async function getBookingQuote(input: QuoteInput): Promise<QuoteResult> {
  const empty: QuoteResult = { ok: false, reliable: false, currency: 'MAD', total: 0, lines: [], conditions: [] };
  const resource = await loadResource(input.resourceType, input.resourceId);
  if (!resource) return { ...empty, error: unsupportedReason(input.resourceType) };
  if (!(resource.price > 0)) {
    return { ...empty, currency: resource.currency, error: 'Aucun tarif publié pour cette ressource : devis impossible.' };
  }

  const conditions = cancellationConditions(input.resourceType);
  const lines: QuoteLine[] = [];

  if (input.resourceType === 'accommodation' || input.resourceType === 'room') {
    const nights = nightsBetween(str(input.checkIn), str(input.checkOut));
    if (nights <= 0) return { ...empty, currency: resource.currency, error: 'Dates invalides : la date de départ doit suivre l’arrivée.' };
    lines.push({ label: `${resource.title} · ${nights} nuit(s) × ${resource.price} ${resource.currency}`, amount: round2(resource.price * nights) });
    const subtotal = round2(resource.price * nights);
    const fees = round2(num(input.fees));
    if (fees > 0) lines.push({ label: 'Frais de service', amount: fees });
    const tax = input.taxRate ? round2((subtotal + fees) * input.taxRate) : 0;
    if (tax > 0) lines.push({ label: 'Taxes', amount: tax });
    return {
      ok: true,
      reliable: true,
      currency: resource.currency,
      nights,
      total: round2(subtotal + fees + tax),
      lines,
      conditions,
      resource,
    };
  }

  if (input.resourceType === 'event') {
    const seats = num(input.partySize || input.guests || input.quantity || 1);
    lines.push({ label: `${resource.title} · ${seats} place(s) × ${resource.price} ${resource.currency}`, amount: round2(resource.price * seats) });
    return { ok: true, reliable: true, currency: resource.currency, total: round2(resource.price * seats), lines, conditions, resource };
  }

  if (isCalendarType(input.resourceType)) {
    if (input.resourceType === 'restaurant') {
      const party = num(input.partySize || input.guests) || 2;
      lines.push({ label: `${resource.title} · ${party} couvert(s) × ${resource.price} ${resource.currency} (menu indicatif)`, amount: round2(resource.price * party) });
      return { ok: true, reliable: true, currency: resource.currency, total: round2(resource.price * party), lines, conditions, resource };
    }
    const qty = num(input.quantity || input.partySize || input.guests) || 1;
    lines.push({ label: `${resource.title} × ${qty}`, amount: round2(resource.price * qty) });
    return { ok: true, reliable: true, currency: resource.currency, total: round2(resource.price * qty), lines, conditions, resource };
  }

  const qty = num(input.quantity || 1) || 1;
  lines.push({ label: `${resource.title} × ${qty}`, amount: round2(resource.price * qty) });
  return { ok: true, reliable: true, currency: resource.currency, total: round2(resource.price * qty), lines, conditions, resource };
}

export function cancellationConditions(type: BookingResourceType): string[] {
  switch (type) {
    case 'accommodation':
    case 'room':
      return [
        'Annulation gratuite jusqu’à 48 h avant l’arrivée.',
        'Entre 48 h et 24 h : 50 % du montant est retenu.',
        'Moins de 24 h avant l’arrivée : la première nuit est due.',
      ];
    case 'service':
    case 'activity':
      return [
        'Annulation gratuite jusqu’à 24 h avant le rendez-vous.',
        'Moins de 24 h : le prestataire peut facturer la prestation.',
      ];
    case 'event':
      return [
        'Annulation gratuite jusqu’à 72 h avant l’événement.',
        'Après ce délai, les places ne sont plus remboursables.',
      ];
    default:
      if (isCalendarType(type)) {
        return ['Annulation gratuite jusqu’à 24 h avant la prestation.', 'Au-delà, le prestataire peut facturer tout ou partie.'];
      }
      return ['Conditions d’annulation non disponibles : aucun prestataire connecté.'];
  }
}

/* ── Intentions de réservation ── */

export interface PreviewInput extends QuoteInput {
  details?: Record<string, unknown>;
  idempotencyKey?: string;
  source?: string;
}

export async function createBookingPreview(actor: BookingActor, input: PreviewInput): Promise<IntentResult> {
  if (!actor.userId) return { ok: false, error: 'Authentification requise pour préparer une réservation.' };
  const quote = await getBookingQuote(input);
  if (!quote.ok || !quote.resource) return { ok: false, error: quote.error || 'Devis impossible.' };

  if (input.idempotencyKey) {
    const { data: existing } = await supabase
      .from('core_booking_intents')
      .select('id, intent_ref, status, quote, total, currency')
      .eq('idempotency_key', input.idempotencyKey)
      .maybeSingle();
    if (existing) {
      const row = existing as Record<string, unknown>;
      return {
        ok: true,
        duplicate: true,
        intentId: Number(row.id),
        intentRef: String(row.intent_ref),
        status: row.status as BookingStatus,
        quote,
      };
    }
  }

  const intentRef = randomRef('bk');
  const payload = {
    tenant_id: actor.tenantId,
    organization_id: actor.organizationId,
    user_id: actor.userId,
    intent_ref: intentRef,
    resource_type: input.resourceType,
    resource_id: input.resourceId,
    provider_id: quote.resource.providerId,
    status: 'draft' as BookingStatus,
    currency: quote.currency,
    total: quote.total,
    quote: quote as unknown as Record<string, unknown>,
    conditions: { cancellation: quote.conditions },
    payload: {
      unit_id: input.unitId ?? null,
      check_in: str(input.checkIn) || null,
      check_out: str(input.checkOut) || null,
      date: str(input.date) || null,
      time: str(input.time) || null,
      guests: input.guests ?? input.partySize ?? null,
      quantity: input.quantity ?? null,
      ...(input.details || {}),
    },
    idempotency_key: input.idempotencyKey || null,
    source: input.source || 'zifek_ai',
  };

  const { data, error } = await supabase
    .from('core_booking_intents')
    .insert(payload)
    .select('id, intent_ref, status')
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  const row = data as Record<string, unknown> | null;
  return { ok: true, intentId: row?.id != null ? Number(row.id) : undefined, intentRef, status: 'draft', quote };
}

interface IntentRow {
  id: number;
  intent_ref: string;
  user_id: number | null;
  organization_id: number | null;
  tenant_id: number | null;
  resource_type: BookingResourceType;
  resource_id: number | null;
  provider_id: number | null;
  status: BookingStatus;
  currency: string;
  total: number;
  quote: QuoteResult | null;
  payload: Record<string, unknown> | null;
  conditions: Record<string, unknown> | null;
  hold_expires_at: string | null;
  confirmed_entity_id: string | null;
  idempotency_key: string | null;
  source: string | null;
  created_at: string | null;
}

async function loadIntent(ref: string): Promise<IntentRow | null> {
  const key = str(ref);
  if (!key) return null;
  const { data } = await supabase
    .from('core_booking_intents')
    .select('*')
    .or(`intent_ref.eq.${key},confirmed_entity_id.eq.${key}`)
    .maybeSingle();
  return (data as IntentRow) || null;
}

function ownedBy(intent: IntentRow, actor: BookingActor): boolean {
  if (!actor.userId) return false;
  return Number(intent.user_id) === Number(actor.userId);
}

export async function holdBooking(actor: BookingActor, intentRef: string): Promise<IntentResult> {
  const intent = await loadIntent(intentRef);
  if (!intent) return { ok: false, error: 'Intention de réservation introuvable.' };
  if (!ownedBy(intent, actor)) return { ok: false, error: 'Accès refusé : cette réservation appartient à un autre utilisateur.' };
  if (intent.status === 'confirmed') return { ok: true, intentId: intent.id, intentRef: intent.intent_ref, status: 'confirmed', bookingRef: intent.confirmed_entity_id };
  if (intent.status === 'cancelled' || intent.status === 'expired') return { ok: false, error: 'Cette intention n’est plus active.' };

  const payload = intent.payload || {};
  const availability = await checkAvailability({
    resourceType: intent.resource_type,
    resourceId: Number(intent.resource_id),
    unitId: payload.unit_id != null ? Number(payload.unit_id) : null,
    checkIn: payload.check_in ? String(payload.check_in) : undefined,
    checkOut: payload.check_out ? String(payload.check_out) : undefined,
    date: payload.date ? String(payload.date) : undefined,
    guests: payload.guests != null ? Number(payload.guests) : undefined,
    partySize: payload.guests != null ? Number(payload.guests) : undefined,
  });
  if (!availability.reliable) return { ok: false, error: availability.reason || availability.error || 'Disponibilité invérifiable.' };
  if (availability.available === false) return { ok: false, error: availability.reason || 'Ressource indisponible sur cette période.' };

  const holdExpires = new Date(Date.now() + 15 * 60000).toISOString();
  const { error } = await supabase
    .from('core_booking_intents')
    .update({ status: 'held', hold_expires_at: holdExpires, error: null, updated_at: new Date().toISOString() })
    .eq('id', intent.id);
  if (error) return { ok: false, error: error.message };
  return { ok: true, intentId: intent.id, intentRef: intent.intent_ref, status: 'held', holdExpiresAt: holdExpires, quote: intent.quote || undefined };
}

export interface ConfirmOptions {
  idempotencyKey?: string;
  guestName?: string;
  email?: string;
  phone?: string;
  notes?: string;
}

export async function confirmBooking(actor: BookingActor, intentRef: string, opts?: ConfirmOptions): Promise<IntentResult> {
  const intent = await loadIntent(intentRef);
  if (!intent) return { ok: false, error: 'Intention de réservation introuvable.' };
  if (!ownedBy(intent, actor)) return { ok: false, error: 'Accès refusé : cette réservation appartient à un autre utilisateur.' };
  if (intent.status === 'confirmed') {
    return { ok: true, duplicate: true, intentId: intent.id, intentRef: intent.intent_ref, status: 'confirmed', bookingRef: intent.confirmed_entity_id };
  }
  if (intent.status === 'cancelled') return { ok: false, error: 'Cette réservation a été annulée.' };
  if (intent.status === 'held' && intent.hold_expires_at && new Date(intent.hold_expires_at).getTime() < Date.now()) {
    await supabase.from('core_booking_intents').update({ status: 'expired' }).eq('id', intent.id);
    return { ok: false, error: 'L’option a expiré. Relancez une préparation de réservation.' };
  }

  const payload = intent.payload || {};
  const guestName = str(opts?.guestName) || str(payload.guest_name) || str(payload.fullname) || 'Client Zifek';
  const email = str(opts?.email) || str(payload.email) || null;
  const phone = str(opts?.phone) || str(payload.phone) || null;

  try {
    if (intent.resource_type === 'accommodation' || intent.resource_type === 'room') {
      const availability = await checkAvailability({
        resourceType: intent.resource_type,
        resourceId: Number(intent.resource_id),
        unitId: payload.unit_id != null ? Number(payload.unit_id) : null,
        checkIn: String(payload.check_in || ''),
        checkOut: String(payload.check_out || ''),
        guests: payload.guests != null ? Number(payload.guests) : undefined,
      });
      if (availability.available === false || !availability.reliable) {
        return { ok: false, error: availability.reason || 'Disponibilité non vérifiable : réservation refusée.' };
      }
      const propertyId = intent.resource_type === 'room'
        ? Number(payload.property_id || (await loadResource('room', Number(intent.resource_id)))?.propertyId)
        : Number(intent.resource_id);
      const { data, error } = await supabase.rpc('hebergement_create_reservation', {
        p_merchant_id: intent.provider_id,
        p_property_id: propertyId,
        p_unit_id: payload.unit_id != null ? Number(payload.unit_id) : null,
        p_customer_id: actor.userId,
        p_guest_name: guestName,
        p_guest_email: email,
        p_guest_phone: phone,
        p_check_in: String(payload.check_in || ''),
        p_check_out: String(payload.check_out || ''),
        p_guests: payload.guests != null ? Number(payload.guests) : 1,
        p_price_per_night: intent.quote?.resource?.price || 0,
        p_discount: 0,
        p_fees: 0,
        p_currency: intent.currency,
        p_source: 'zifek_ai',
        p_notes: str(opts?.notes) || null,
      });
      if (error) throw error;
      const bookingId = data != null ? String(data) : null;
      await supabase.from('core_booking_intents').update({
        status: 'confirmed',
        confirmed_entity_id: bookingId,
        updated_at: new Date().toISOString(),
      }).eq('id', intent.id);
      return { ok: true, intentId: intent.id, intentRef: intent.intent_ref, status: 'confirmed', bookingRef: bookingId, quote: intent.quote || undefined };
    }

    if (intent.resource_type === 'event') {
      const seats = num(payload.guests || payload.quantity || 1) || 1;
      const availability = await checkAvailability({
        resourceType: 'event',
        resourceId: Number(intent.resource_id),
        partySize: seats,
      });
      if (availability.available === false) return { ok: false, error: availability.reason || 'Places insuffisantes.' };
      const { data, error } = await supabase
        .from('event_registrations')
        .insert({
          event_id: Number(intent.resource_id),
          merchant_id: intent.provider_id != null ? String(intent.provider_id) : null,
          fullname: guestName,
          email,
          phone,
          seats,
          note: str(opts?.notes) || null,
          status: 'pending',
        })
        .select('id')
        .maybeSingle();
      if (error) throw error;
      const bookingId = data?.id != null ? String(data.id) : null;
      await supabase.from('core_booking_intents').update({
        status: 'pending_payment',
        confirmed_entity_id: bookingId,
        updated_at: new Date().toISOString(),
      }).eq('id', intent.id);
      return { ok: true, intentId: intent.id, intentRef: intent.intent_ref, status: 'pending_payment', bookingRef: bookingId, quote: intent.quote || undefined };
    }

    if (intent.resource_type === 'service' || intent.resource_type === 'activity') {
      const date = str(payload.date);
      const time = str(payload.time);
      if (!date || !time) return { ok: false, error: 'Date et heure sont requises pour confirmer ce rendez-vous.' };
      const { data, error } = await supabase
        .from('booking_appointments')
        .insert({
          service_id: Number(intent.resource_id),
          fullname: guestName,
          email,
          phone,
          date,
          time,
          message: str(opts?.notes) || null,
          status: 'pending',
        })
        .select('id')
        .maybeSingle();
      if (error) throw error;
      const bookingId = data?.id != null ? String(data.id) : null;
      await supabase.from('core_booking_intents').update({
        status: 'pending_confirmation',
        confirmed_entity_id: bookingId,
        updated_at: new Date().toISOString(),
      }).eq('id', intent.id);
      return { ok: true, intentId: intent.id, intentRef: intent.intent_ref, status: 'pending_confirmation', bookingRef: bookingId, quote: intent.quote || undefined };
    }

    if (isCalendarType(intent.resource_type)) {
      const bookingRef = randomRef('res');
      const { data, error } = await supabase
        .from('core_resource_bookings')
        .insert({
          tenant_id: actor.tenantId,
          organization_id: actor.organizationId,
          user_id: actor.userId,
          resource_type: intent.resource_type,
          resource_id: Number(intent.resource_id),
          booking_ref: bookingRef,
          booking_date: str(payload.date),
          booking_time: str(payload.time) || null,
          party_size: num(payload.guests) || 1,
          guest_name: guestName,
          guest_email: email,
          guest_phone: phone,
          status: 'confirmed',
          amount: num(intent.total) || 0,
          currency: intent.currency || 'MAD',
          notes: str(opts?.notes) || null,
          source: 'zifek_ai',
        })
        .select('booking_ref')
        .maybeSingle();
      if (error) throw error;
      const ref = data?.booking_ref ? String(data.booking_ref) : bookingRef;
      await supabase.from('core_booking_intents').update({
        status: 'confirmed',
        confirmed_entity_id: ref,
        updated_at: new Date().toISOString(),
      }).eq('id', intent.id);
      return { ok: true, intentId: intent.id, intentRef: intent.intent_ref, status: 'confirmed', bookingRef: ref, quote: intent.quote || undefined };
    }

    return { ok: false, error: unsupportedReason(intent.resource_type) };
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Confirmation impossible.';
    await supabase.from('core_booking_intents').update({
      status: 'failed',
      error: message,
      updated_at: new Date().toISOString(),
    }).eq('id', intent.id);
    return { ok: false, error: message };
  }
}

export async function getBooking(actor: BookingActor, ref: string): Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }> {
  const intent = await loadIntent(ref);
  if (!intent) return { ok: false, error: 'Réservation introuvable.' };
  if (!ownedBy(intent, actor)) return { ok: false, error: 'Accès refusé.' };
  return { ok: true, data: intent as unknown as Record<string, unknown> };
}

export async function listBookings(
  actor: BookingActor,
  filter?: { status?: string; resourceType?: string; limit?: number },
): Promise<{ ok: boolean; data: IntentRow[]; error?: string }> {
  if (!actor.userId) return { ok: false, data: [], error: 'Authentification requise.' };
  try {
    let query = supabase
      .from('core_booking_intents')
      .select('*')
      .eq('user_id', actor.userId)
      .order('created_at', { ascending: false })
      .limit(filter?.limit ?? 50);
    if (filter?.status) query = query.eq('status', filter.status);
    if (filter?.resourceType) query = query.eq('resource_type', filter.resourceType);
    const { data, error } = await query;
    if (error) throw error;
    return { ok: true, data: (data || []) as IntentRow[] };
  } catch (e) {
    return { ok: false, data: [], error: e instanceof Error ? e.message : 'Chargement impossible.' };
  }
}

export async function cancelBooking(actor: BookingActor, ref: string, reason?: string): Promise<IntentResult> {
  const intent = await loadIntent(ref);
  if (!intent) return { ok: false, error: 'Réservation introuvable.' };
  if (!ownedBy(intent, actor)) return { ok: false, error: 'Accès refusé.' };
  if (intent.status === 'cancelled') return { ok: true, duplicate: true, intentId: intent.id, intentRef: intent.intent_ref, status: 'cancelled' };

  try {
    if (intent.confirmed_entity_id) {
      const id = Number(intent.confirmed_entity_id);
      if (Number.isFinite(id)) {
        if (intent.resource_type === 'accommodation' || intent.resource_type === 'room') {
          await supabase.from('hebergement_reservations').update({ status: 'cancelled', notes: reason || null }).eq('id', id);
        } else if (intent.resource_type === 'event') {
          await supabase.from('event_registrations').update({ status: 'cancelled', note: reason || null }).eq('id', id);
        } else if (intent.resource_type === 'service' || intent.resource_type === 'activity') {
          await supabase.from('booking_appointments').update({ status: 'cancelled', message: reason || null }).eq('id', id);
        }
      }
      if (isCalendarType(intent.resource_type)) {
        await supabase.from('core_resource_bookings').update({ status: 'cancelled' }).eq('booking_ref', String(intent.confirmed_entity_id));
      }
    }
    await supabase.from('core_booking_intents').update({
      status: 'cancelled',
      error: reason || null,
      updated_at: new Date().toISOString(),
    }).eq('id', intent.id);
    return { ok: true, intentId: intent.id, intentRef: intent.intent_ref, status: 'cancelled', bookingRef: intent.confirmed_entity_id };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Annulation impossible.' };
  }
}

export async function getBookingStatus(actor: BookingActor, ref: string): Promise<{ ok: boolean; status?: BookingStatus; holdExpiresAt?: string | null; error?: string }> {
  const intent = await loadIntent(ref);
  if (!intent) return { ok: false, error: 'Réservation introuvable.' };
  if (!ownedBy(intent, actor)) return { ok: false, error: 'Accès refusé.' };
  if (intent.status === 'held' && intent.hold_expires_at && new Date(intent.hold_expires_at).getTime() < Date.now()) {
    await supabase.from('core_booking_intents').update({ status: 'expired' }).eq('id', intent.id);
    return { ok: true, status: 'expired', holdExpiresAt: intent.hold_expires_at };
  }
  return { ok: true, status: intent.status, holdExpiresAt: intent.hold_expires_at };
}

export function getCancellationPolicy(type: BookingResourceType): { policy: string[]; source: string; reliable: boolean } {
  const supported = type === 'accommodation' || type === 'room' || type === 'service' || type === 'activity' || type === 'event' || isCalendarType(type);
  return {
    policy: cancellationConditions(type),
    source: supported ? 'core_default' : 'none',
    reliable: supported,
  };
}