import { supabase } from '@/lib/supabase';
import {
  cancelBooking,
  checkAvailability,
  confirmBooking,
  createBookingPreview,
  getBookingQuote,
  holdBooking,
  type BookingActor,
  type BookingResourceType,
  type QuoteResult,
} from '@/lib/coreBookings';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — RÉSERVATIONS MULTIPLES & SÉJOURS
// Une seule demande utilisateur peut contenir plusieurs opérations :
// hébergement + guide + restaurant + produits. Le Core coordonne les
// étapes sans prétendre à une transaction atomique : si une prestation
// échoue, on rapporte précisément ce qui a réussi et ce qui a échoué.
// ─────────────────────────────────────────────────────────────

export type TripStatus =
  | 'draft'
  | 'quoted'
  | 'held'
  | 'partial'
  | 'confirmed'
  | 'cancelled'
  | 'failed';

export interface TripItemInput {
  kind?: string;
  resourceType: BookingResourceType;
  resourceId: number;
  unitId?: number | null;
  date?: string;
  time?: string;
  checkIn?: string;
  checkOut?: string;
  guests?: number;
  quantity?: number;
  label?: string;
}

export interface TripPlanInput {
  title?: string;
  destination: string;
  startDate?: string;
  endDate?: string;
  travelers?: number;
  items: TripItemInput[];
  notes?: string;
  idempotencyKey?: string;
  currency?: string;
}

export interface TripItemRow {
  id: number;
  trip_id: number;
  kind: string | null;
  resource_type: string | null;
  resource_id: number | null;
  intent_id: number | null;
  status: string | null;
  amount: number | null;
  currency: string | null;
  summary: string | null;
  error: string | null;
}

export interface TripRow {
  id: number;
  trip_ref: string;
  title: string | null;
  destination: string | null;
  start_date: string | null;
  end_date: string | null;
  travelers: number | null;
  status: string | null;
  currency: string | null;
  total: number | null;
  notes: string | null;
  user_id: number | null;
  organization_id: number | null;
  tenant_id: number | null;
  created_at: string | null;
}

export interface TripStepResult {
  resourceType: string;
  resourceId: number | null;
  label: string;
  ok: boolean;
  status: string;
  amount: number;
  bookingRef?: string | null;
  intentRef?: string | null;
  error?: string;
}

export interface TripResult {
  ok: boolean;
  tripRef?: string;
  tripId?: number;
  status?: TripStatus;
  total?: number;
  currency?: string;
  steps?: TripStepResult[];
  duplicate?: boolean;
  error?: string;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function tripRefNew(): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    : Math.random().toString(36).slice(2, 14);
  return `trip_${rand}`;
}

async function loadTrip(ref: string): Promise<TripRow | null> {
  const key = str(ref);
  if (!key) return null;
  const { data } = await supabase.from('core_trip_plans').select('*').eq('trip_ref', key).maybeSingle();
  return (data as TripRow) || null;
}

async function loadItems(tripId: number): Promise<TripItemRow[]> {
  const { data } = await supabase
    .from('core_trip_items')
    .select('*')
    .eq('trip_id', tripId)
    .order('id', { ascending: true });
  return (data || []) as TripItemRow[];
}

function ownedBy(trip: TripRow, actor: BookingActor): boolean {
  return Boolean(actor.userId) && Number(trip.user_id) === Number(actor.userId);
}

const TYPE_LABEL: Record<string, string> = {
  accommodation: 'Hébergement',
  room: 'Chambre',
  service: 'Service',
  event: 'Événement',
  restaurant: 'Restaurant',
  guide: 'Guide',
  activity: 'Activité',
  transport: 'Transport',
};

/**
 * Crée un séjour : chaque étape devient une intention de réservation
 * (brouillon) avec son propre devis. Aucune réservation n'est confirmée.
 */
export async function createTripPlan(actor: BookingActor, input: TripPlanInput): Promise<TripResult> {
  if (!actor.userId) return { ok: false, error: 'Authentification requise pour organiser un séjour.' };
  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { ok: false, error: 'Au moins une prestation est requise pour construire un séjour.' };
  }
  const items = input.items.slice(0, 12);

  if (input.idempotencyKey) {
    const { data: existing } = await supabase
      .from('core_trip_plans')
      .select('id, trip_ref, status, total, currency')
      .eq('idempotency_key', input.idempotencyKey)
      .maybeSingle();
    const row = existing as Record<string, unknown> | null;
    if (row) {
      return {
        ok: true,
        duplicate: true,
        tripId: Number(row.id),
        tripRef: String(row.trip_ref),
        status: row.status as TripStatus,
        total: num(row.total),
        currency: String(row.currency || 'MAD'),
      };
    }
  }

  const tripRef = tripRefNew();
  const { data: inserted, error: tripErr } = await supabase
    .from('core_trip_plans')
    .insert({
      tenant_id: actor.tenantId,
      organization_id: actor.organizationId,
      user_id: actor.userId,
      trip_ref: tripRef,
      title: input.title || `Séjour à ${input.destination}`,
      destination: input.destination,
      start_date: input.startDate || null,
      end_date: input.endDate || null,
      travelers: input.travelers || 1,
      status: 'draft',
      currency: input.currency || 'MAD',
      total: 0,
      notes: input.notes || null,
      idempotency_key: input.idempotencyKey || null,
    })
    .select('id')
    .maybeSingle();
  if (tripErr || !inserted) return { ok: false, error: tripErr?.message || 'Création du séjour impossible.' };
  const tripId = Number((inserted as Record<string, unknown>).id);

  const steps: TripStepResult[] = [];
  let total = 0;
  let currency = input.currency || 'MAD';

  for (const item of items) {
    const label = item.label || `${TYPE_LABEL[item.resourceType] || item.resourceType} #${item.resourceId}`;
    const preview = await createBookingPreview(actor, {
      resourceType: item.resourceType,
      resourceId: item.resourceId,
      unitId: item.unitId ?? null,
      checkIn: item.checkIn,
      checkOut: item.checkOut,
      date: item.date,
      time: item.time,
      guests: item.guests,
      partySize: item.guests,
      quantity: item.quantity,
      source: 'zifek_ai_trip',
    });

    if (preview.ok && preview.quote) {
      total += num(preview.quote.total);
      currency = preview.quote.currency || currency;
      await supabase.from('core_trip_items').insert({
        trip_id: tripId,
        kind: item.kind || item.resourceType,
        resource_type: item.resourceType,
        resource_id: item.resourceId,
        intent_id: preview.intentId ?? null,
        status: 'draft',
        amount: preview.quote.total,
        currency: preview.quote.currency,
        summary: label,
      });
      steps.push({
        resourceType: item.resourceType,
        resourceId: item.resourceId,
        label,
        ok: true,
        status: 'quoted',
        amount: preview.quote.total,
        intentRef: preview.intentRef,
      });
    } else {
      await supabase.from('core_trip_items').insert({
        trip_id: tripId,
        kind: item.kind || item.resourceType,
        resource_type: item.resourceType,
        resource_id: item.resourceId,
        intent_id: null,
        status: 'failed',
        amount: 0,
        currency,
        summary: label,
        error: preview.error || 'Prestation indisponible.',
      });
      steps.push({
        resourceType: item.resourceType,
        resourceId: item.resourceId,
        label,
        ok: false,
        status: 'failed',
        amount: 0,
        error: preview.error || 'Prestation indisponible.',
      });
    }
  }

  const status: TripStatus = steps.every((s) => s.ok) ? 'quoted' : steps.some((s) => s.ok) ? 'partial' : 'failed';
  await supabase.from('core_trip_plans').update({
    total: Math.round(total * 100) / 100,
    currency,
    status,
    plan: { steps } as unknown as Record<string, unknown>,
    updated_at: new Date().toISOString(),
  }).eq('id', tripId);

  return {
    ok: status !== 'failed',
    tripId,
    tripRef,
    status,
    total: Math.round(total * 100) / 100,
    currency,
    steps,
    error: status === 'failed' ? 'Aucune prestation n’a pu être préparée.' : undefined,
  };
}

/** Recalcule le budget et l'état de chaque étape (prix revalidés). */
export async function quoteTrip(actor: BookingActor, tripRef: string): Promise<TripResult> {
  const trip = await loadTrip(tripRef);
  if (!trip) return { ok: false, error: 'Séjour introuvable.' };
  if (!ownedBy(trip, actor)) return { ok: false, error: 'Accès refusé.' };

  const rows = await loadItems(trip.id);
  const steps: TripStepResult[] = [];
  let total = 0;

  for (const row of rows) {
    if (row.intent_id == null) {
      steps.push({
        resourceType: String(row.resource_type || ''),
        resourceId: row.resource_id,
        label: String(row.summary || ''),
        ok: false,
        status: 'failed',
        amount: 0,
        error: row.error || 'Prestation non préparée.',
      });
      continue;
    }
    const { data: intent } = await supabase
      .from('core_booking_intents')
      .select('intent_ref, resource_type, resource_id, payload, quote')
      .eq('id', row.intent_id)
      .maybeSingle();
    const it = intent as Record<string, unknown> | null;
    if (!it) {
      steps.push({ resourceType: String(row.resource_type || ''), resourceId: row.resource_id, label: String(row.summary || ''), ok: false, status: 'failed', amount: 0, error: 'Intention introuvable.' });
      continue;
    }
    const payload = (it.payload || {}) as Record<string, unknown>;
    const quote: QuoteResult = await getBookingQuote({
      resourceType: it.resource_type as BookingResourceType,
      resourceId: Number(it.resource_id),
      unitId: payload.unit_id != null ? Number(payload.unit_id) : null,
      checkIn: payload.check_in ? String(payload.check_in) : undefined,
      checkOut: payload.check_out ? String(payload.check_out) : undefined,
      date: payload.date ? String(payload.date) : undefined,
      guests: payload.guests != null ? Number(payload.guests) : undefined,
      partySize: payload.guests != null ? Number(payload.guests) : undefined,
      quantity: payload.quantity != null ? Number(payload.quantity) : undefined,
    });

    const availability = await checkAvailability({
      resourceType: it.resource_type as BookingResourceType,
      resourceId: Number(it.resource_id),
      unitId: payload.unit_id != null ? Number(payload.unit_id) : null,
      checkIn: payload.check_in ? String(payload.check_in) : undefined,
      checkOut: payload.check_out ? String(payload.check_out) : undefined,
      date: payload.date ? String(payload.date) : undefined,
      guests: payload.guests != null ? Number(payload.guests) : undefined,
      partySize: payload.guests != null ? Number(payload.guests) : undefined,
    });

    const ok = quote.ok && availability.available !== false;
    const amount = quote.ok ? quote.total : 0;
    total += amount;

    await supabase.from('core_trip_items').update({
      status: ok ? 'quoted' : 'failed',
      amount,
      currency: quote.currency,
      error: ok ? null : (availability.reason || quote.error || 'Indisponible'),
    }).eq('id', row.id);

    steps.push({
      resourceType: String(row.resource_type || ''),
      resourceId: row.resource_id,
      label: String(row.summary || ''),
      ok,
      status: ok ? 'quoted' : 'failed',
      amount,
      intentRef: it.intent_ref ? String(it.intent_ref) : null,
      error: ok ? undefined : (availability.reason || quote.error || 'Indisponible'),
    });
  }

  const status: TripStatus = steps.every((s) => s.ok) ? 'quoted' : steps.some((s) => s.ok) ? 'partial' : 'failed';
  await supabase.from('core_trip_plans').update({
    total: Math.round(total * 100) / 100,
    status,
    plan: { steps } as unknown as Record<string, unknown>,
    updated_at: new Date().toISOString(),
  }).eq('id', trip.id);

  return { ok: status !== 'failed', tripId: trip.id, tripRef: trip.trip_ref, status, total: Math.round(total * 100) / 100, currency: String(trip.currency || 'MAD'), steps };
}

/** Pose une option sur chaque prestation disponible. */
export async function holdTrip(actor: BookingActor, tripRef: string): Promise<TripResult> {
  const trip = await loadTrip(tripRef);
  if (!trip) return { ok: false, error: 'Séjour introuvable.' };
  if (!ownedBy(trip, actor)) return { ok: false, error: 'Accès refusé.' };

  const rows = await loadItems(trip.id);
  const steps: TripStepResult[] = [];
  let held = 0;

  for (const row of rows) {
    if (row.intent_id == null) {
      steps.push({ resourceType: String(row.resource_type || ''), resourceId: row.resource_id, label: String(row.summary || ''), ok: false, status: 'failed', amount: 0, error: row.error || 'Prestation non préparée.' });
      continue;
    }
    const { data: intent } = await supabase.from('core_booking_intents').select('intent_ref').eq('id', row.intent_id).maybeSingle();
    const ref = (intent as Record<string, unknown> | null)?.intent_ref;
    if (!ref) {
      steps.push({ resourceType: String(row.resource_type || ''), resourceId: row.resource_id, label: String(row.summary || ''), ok: false, status: 'failed', amount: 0, error: 'Référence introuvable.' });
      continue;
    }
    const res = await holdBooking(actor, String(ref));
    if (res.ok) held += 1;
    await supabase.from('core_trip_items').update({
      status: res.ok ? 'held' : 'failed',
      error: res.ok ? null : (res.error || 'Option impossible'),
    }).eq('id', row.id);
    steps.push({
      resourceType: String(row.resource_type || ''),
      resourceId: row.resource_id,
      label: String(row.summary || ''),
      ok: res.ok,
      status: res.ok ? 'held' : 'failed',
      amount: num(row.amount),
      intentRef: String(ref),
      error: res.ok ? undefined : res.error,
    });
  }

  const status: TripStatus = held === 0 ? 'failed' : held === rows.length ? 'held' : 'partial';
  await supabase.from('core_trip_plans').update({ status, plan: { steps } as unknown as Record<string, unknown>, updated_at: new Date().toISOString() }).eq('id', trip.id);
  return { ok: held > 0, tripId: trip.id, tripRef: trip.trip_ref, status, total: num(trip.total), currency: String(trip.currency || 'MAD'), steps };
}

/** Confirme chaque prestation et rapporte les échecs partiels. */
export async function confirmTrip(actor: BookingActor, tripRef: string, opts?: { guestName?: string; email?: string; phone?: string; notes?: string }): Promise<TripResult> {
  const trip = await loadTrip(tripRef);
  if (!trip) return { ok: false, error: 'Séjour introuvable.' };
  if (!ownedBy(trip, actor)) return { ok: false, error: 'Accès refusé.' };

  const rows = await loadItems(trip.id);
  const steps: TripStepResult[] = [];
  let confirmed = 0;
  let total = 0;

  for (const row of rows) {
    if (row.intent_id == null) {
      steps.push({ resourceType: String(row.resource_type || ''), resourceId: row.resource_id, label: String(row.summary || ''), ok: false, status: 'failed', amount: 0, error: row.error || 'Prestation non préparée.' });
      continue;
    }
    const { data: intent } = await supabase.from('core_booking_intents').select('intent_ref').eq('id', row.intent_id).maybeSingle();
    const ref = (intent as Record<string, unknown> | null)?.intent_ref;
    if (!ref) {
      steps.push({ resourceType: String(row.resource_type || ''), resourceId: row.resource_id, label: String(row.summary || ''), ok: false, status: 'failed', amount: 0, error: 'Référence introuvable.' });
      continue;
    }
    const res = await confirmBooking(actor, String(ref), opts);
    if (res.ok) {
      confirmed += 1;
      total += num(res.quote?.total);
    }
    await supabase.from('core_trip_items').update({
      status: res.ok ? (res.status || 'confirmed') : 'failed',
      amount: res.ok ? num(res.quote?.total) : num(row.amount),
      error: res.ok ? null : (res.error || 'Confirmation impossible'),
    }).eq('id', row.id);
    steps.push({
      resourceType: String(row.resource_type || ''),
      resourceId: row.resource_id,
      label: String(row.summary || ''),
      ok: res.ok,
      status: res.status || (res.ok ? 'confirmed' : 'failed'),
      amount: res.ok ? num(res.quote?.total) : num(row.amount),
      intentRef: String(ref),
      bookingRef: res.bookingRef ?? null,
      error: res.ok ? undefined : res.error,
    });
  }

  const status: TripStatus = confirmed === 0 ? 'failed' : confirmed === rows.length ? 'confirmed' : 'partial';
  await supabase.from('core_trip_plans').update({
    status,
    total: Math.round(total * 100) / 100,
    plan: { steps } as unknown as Record<string, unknown>,
    updated_at: new Date().toISOString(),
  }).eq('id', trip.id);

  return { ok: confirmed > 0, tripId: trip.id, tripRef: trip.trip_ref, status, total: Math.round(total * 100) / 100, currency: String(trip.currency || 'MAD'), steps };
}

export async function getTripStatus(actor: BookingActor, tripRef: string): Promise<TripResult> {
  const trip = await loadTrip(tripRef);
  if (!trip) return { ok: false, error: 'Séjour introuvable.' };
  if (!ownedBy(trip, actor)) return { ok: false, error: 'Accès refusé.' };
  const rows = await loadItems(trip.id);
  return {
    ok: true,
    tripId: trip.id,
    tripRef: trip.trip_ref,
    status: (trip.status || 'draft') as TripStatus,
    total: num(trip.total),
    currency: String(trip.currency || 'MAD'),
    steps: rows.map((r) => ({
      resourceType: String(r.resource_type || ''),
      resourceId: r.resource_id,
      label: String(r.summary || ''),
      ok: r.status !== 'failed',
      status: String(r.status || 'draft'),
      amount: num(r.amount),
      error: r.error || undefined,
    })),
  };
}

export async function cancelTrip(actor: BookingActor, tripRef: string): Promise<TripResult> {
  const trip = await loadTrip(tripRef);
  if (!trip) return { ok: false, error: 'Séjour introuvable.' };
  if (!ownedBy(trip, actor)) return { ok: false, error: 'Accès refusé.' };

  const rows = await loadItems(trip.id);
  const steps: TripStepResult[] = [];
  let cancelled = 0;

  for (const row of rows) {
    if (row.intent_id == null) continue;
    const { data: intent } = await supabase.from('core_booking_intents').select('intent_ref, status').eq('id', row.intent_id).maybeSingle();
    const it = intent as Record<string, unknown> | null;
    if (!it?.intent_ref) continue;
    const res = await cancelBooking(actor, String(it.intent_ref), 'Annulation du séjour');
    if (res.ok) cancelled += 1;
    await supabase.from('core_trip_items').update({ status: res.ok ? 'cancelled' : 'failed', error: res.ok ? null : res.error }).eq('id', row.id);
    steps.push({
      resourceType: String(row.resource_type || ''),
      resourceId: row.resource_id,
      label: String(row.summary || ''),
      ok: res.ok,
      status: res.ok ? 'cancelled' : 'failed',
      amount: num(row.amount),
      intentRef: String(it.intent_ref),
      error: res.ok ? undefined : res.error,
    });
  }

  await supabase.from('core_trip_plans').update({ status: 'cancelled', plan: { steps } as unknown as Record<string, unknown>, updated_at: new Date().toISOString() }).eq('id', trip.id);
  return { ok: true, tripId: trip.id, tripRef: trip.trip_ref, status: 'cancelled', total: num(trip.total), currency: String(trip.currency || 'MAD'), steps };
}

export async function listTrips(actor: BookingActor, limit = 30): Promise<TripRow[]> {
  if (!actor.userId) return [];
  const { data } = await supabase
    .from('core_trip_plans')
    .select('*')
    .eq('user_id', actor.userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  return (data || []) as TripRow[];
}

export function tripStatusMeta(status: string | null | undefined): { label: string; className: string } {
  switch (status) {
    case 'confirmed': return { label: 'Confirmé', className: 'bg-primary-100 text-primary-900' };
    case 'quoted': return { label: 'Devis prêt', className: 'bg-secondary-100 text-secondary-900' };
    case 'held': return { label: 'Options posées', className: 'bg-accent-100 text-accent-900' };
    case 'partial': return { label: 'Partiel', className: 'bg-accent-100 text-accent-900' };
    case 'cancelled': return { label: 'Annulé', className: 'bg-red-100 text-red-800' };
    case 'failed': return { label: 'Échoué', className: 'bg-red-100 text-red-800' };
    default: return { label: 'Brouillon', className: 'bg-background-100 text-foreground-600' };
  }
}