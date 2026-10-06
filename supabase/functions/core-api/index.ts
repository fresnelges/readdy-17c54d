// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — 38. API-FIRST (Edge Function protégée par clé d'API)
// authentication (clé d'API) · authorization (scopes) · validation ·
// rate limiting (compteur réel par minute) · logging.
// Auth par clé d'API (PAS de JWT) → verify_jwt = false.
// Client service-role uniquement (aucun appel auth.getUser ici).
// ─────────────────────────────────────────────────────────────

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-api-key, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

/** Hachage léger identique à celui du frontend (coreApi.ts). */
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

function extractApiKey(req: Request): string | null {
  const direct = req.headers.get('x-api-key');
  if (direct && direct.trim()) return direct.trim();
  const auth = req.headers.get('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return null;
}

async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const parsed = await req.json();
    return (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  } catch {
    return {};
  }
}

interface ApiKeyRow {
  id: number;
  tenant_id: number | null;
  organization_id: number | null;
  name: string;
  scopes: unknown;
  rate_limit_per_min: number | null;
  status: string;
  expires_at: string | null;
}

function scopesOf(scope: unknown): string[] {
  return Array.isArray(scope) ? (scope as string[]) : [];
}

function hasScope(scopes: string[], needed: string): boolean {
  return scopes.includes('*') || scopes.includes(needed);
}

// ── Function-calling multi-étapes : résolution des références {{alias.chemin}} ──
function resolveReference(store: Record<string, unknown>, expr: string): unknown {
  const [alias, ...rest] = expr.split('.').map((s) => s.trim());
  let cur: unknown = store[alias];
  for (const seg of rest) {
    if (cur == null) return undefined;
    if (Array.isArray(cur)) {
      if (/^\d+$/.test(seg)) cur = cur[Number(seg)];
      else cur = (cur[0] as Record<string, unknown> | undefined)?.[seg];
    } else if (typeof cur === 'object') {
      cur = (cur as Record<string, unknown>)[seg];
    } else {
      return undefined;
    }
  }
  return cur;
}

function resolveParams(value: unknown, store: Record<string, unknown>): unknown {
  if (typeof value === 'string') {
    const full = value.match(/^\{\{\s*([^}]+?)\s*\}\}$/);
    if (full) {
      const resolved = resolveReference(store, full[1]);
      return resolved === undefined ? null : resolved;
    }
    return value.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_m, expr: string) => {
      const resolved = resolveReference(store, expr);
      return resolved === undefined || resolved === null ? '' : String(resolved);
    });
  }
  if (Array.isArray(value)) return value.map((v) => resolveParams(v, store));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => { out[k] = resolveParams(v, store); });
    return out;
  }
  return value;
}

// deno-lint-ignore no-explicit-any
async function executeCoreTool(
  admin: any,
  toolKey: string,
  params: Record<string, unknown>,
  orgId: number,
  commerceId: number | null,
): Promise<{ rows: unknown[]; error?: string }> {
  const q = String(params.q || params.query || '').trim();
  const customerId = params.customer_id != null ? Number(params.customer_id) : null;
  try {
    let rows: unknown[] = [];
    if (toolKey === 'search_customers') {
      let query = admin.from('core_customers').select('id, display_name, email, phone, company_name, customer_type, status').eq('organization_id', orgId).limit(25);
      if (q) query = query.or(`display_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);
      rows = ((await query).data || []);
    } else if (toolKey === 'search_services') {
      let query = admin.from('services').select('id, titre, description, prix').eq('idvendeur', commerceId).limit(25);
      if (q) query = query.ilike('titre', `%${q}%`);
      rows = ((await query).data || []);
    } else if (toolKey === 'search_products') {
      let query = admin.from('product').select('product_id, product_name, product_price, prix, status').eq('owner', commerceId).limit(25);
      if (q) query = query.ilike('product_name', `%${q}%`);
      rows = ((await query).data || []);
    } else if (toolKey === 'search_accommodations') {
      let query = admin.from('hebergement_properties').select('id, name, city, price, currency, status').eq('merchant_id', commerceId).limit(25);
      if (q) query = query.ilike('name', `%${q}%`);
      rows = ((await query).data || []);
    } else if (toolKey === 'search_activities') {
      let query = admin.from('booking_services').select('id, service_name, duration, location, statut').eq('owner', commerceId).limit(25);
      if (q) query = query.ilike('service_name', `%${q}%`);
      rows = ((await query).data || []);
    } else if (toolKey === 'search_businesses') {
      let query = admin.from('core_locations').select('id, name, phone, is_primary, status').eq('organization_id', orgId).limit(25);
      if (q) query = query.ilike('name', `%${q}%`);
      rows = ((await query).data || []);
    } else if (toolKey === 'search_professionals') {
      let query = admin.from('core_professionals').select('id, display_name, profession, specialties, experience_years, languages, verification_status').eq('public_profile', true).eq('status', 'active').limit(25);
      if (q) query = query.or(`display_name.ilike.%${q}%,profession.ilike.%${q}%,specialties.ilike.%${q}%`);
      rows = ((await query).data || []);
    } else if (toolKey === 'check_availability') {
      const serviceId = params.service_id != null ? Number(params.service_id) : null;
      const date = String(params.date || '').trim();
      if (!serviceId) return { rows: [], error: 'Validation : service_id est requis.' };
      const { data: avail } = await admin.from('booking_availabilities').select('id, day_of_week, start_time, end_time').eq('service_id', serviceId);
      const windows = (avail || []).map((r: Record<string, unknown>) => ({ type: 'window', day_of_week: r.day_of_week, start_time: r.start_time, end_time: r.end_time }));
      if (date) {
        const { data: booked } = await admin.from('booking_appointments').select('id').eq('service_id', serviceId).eq('date', date);
        rows = [{ type: 'day', date, booked_count: (booked || []).length }, ...windows];
      } else {
        rows = windows;
      }
    } else if (toolKey === 'get_reviews') {
      const entityType = String(params.entity_type || '').trim();
      const entityId = params.entity_id != null ? String(params.entity_id) : '';
      let query = admin.from('core_reviews').select('id, author_name, entity_type, entity_id, rating, title, comment, is_verified, created_at').eq('status', 'published').order('created_at', { ascending: false }).limit(50);
      if (entityType) query = query.eq('entity_type', entityType);
      if (entityId) query = query.eq('entity_id', entityId);
      if (!entityType && !entityId) query = query.eq('organization_id', orgId);
      rows = ((await query).data || []);
    } else if (toolKey === 'get_customer_orders') {
      if (!customerId) return { rows: [], error: 'Validation : customer_id est requis.' };
      const { data } = await admin.from('commande').select('id, nomclient, nom, totalttc, monaie, statut, created_at').eq('idvendeur', commerceId).eq('core_customer_id', customerId).order('created_at', { ascending: false }).limit(50);
      rows = (data || []);
    } else if (toolKey === 'get_customer_bookings') {
      if (!customerId) return { rows: [], error: 'Validation : customer_id est requis.' };
      const { data } = await admin.from('hebergement_reservations').select('id, guest_name, guest_email, check_in, check_out, nights, status').eq('merchant_id', commerceId).eq('customer_id', customerId).order('check_in', { ascending: false }).limit(50);
      rows = (data || []);
    } else if (toolKey === 'get_customer_appointments') {
      if (!customerId) return { rows: [], error: 'Validation : customer_id est requis.' };
      const { data: cust } = await admin.from('core_customers').select('display_name, email, phone').eq('id', customerId).maybeSingle();
      if (cust) {
        let query = admin.from('booking_appointments').select('id, fullname, email, phone, date, time, status').limit(50);
        if (cust.email) query = query.ilike('email', String(cust.email));
        else if (cust.phone) query = query.eq('phone', String(cust.phone));
        else if (cust.display_name) query = query.ilike('fullname', `%${cust.display_name}%`);
        rows = ((await query).data || []);
      }
    } else {
      return { rows: [], error: 'Outil inconnu.' };
    }
    return { rows };
  } catch (e) {
    return { rows: [], error: e instanceof Error ? e.message : 'Erreur d execution.' };
  }
}

// ─────────────────────────────────────────────────────────────
// 74/76/79. ÉCRITURES DU CORE EXPOSÉES À L'IA (côté serveur)
// create_appointment · create_booking · create_invoice passent par le même
// contrat que l'Action Layer du front : autorisation (scopes) → idempotence
// (core_idempotency_keys) → écriture réelle → journalisation (core_actions).
// Le modèle IA n'exécute jamais un INSERT brut sans ce passage obligé.
// ─────────────────────────────────────────────────────────────
const CORE_WRITE_TOOLS = ['create_appointment', 'create_booking', 'create_invoice'];

interface CoreWriteContext {
  tenantId: number | null;
  organizationId: number;
  commerceId: number | null;
}

// deno-lint-ignore no-explicit-any
async function executeCoreWriteTool(
  admin: any,
  toolKey: string,
  params: Record<string, unknown>,
  ctx: CoreWriteContext,
): Promise<{ rows: unknown[]; error?: string; status: string }> {
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const num = (v: unknown) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);

  const scopeMap: Record<string, string> = {
    create_appointment: 'appointments',
    create_booking: 'reservations',
    create_invoice: 'invoices',
  };
  const scope = scopeMap[toolKey] || 'actions';
  const idempotencyKey = str(params.idempotency_key) || null;
  const actionId = 'act_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const started = Date.now();

  const resourceType = toolKey === 'create_booking' ? 'reservation' : toolKey === 'create_invoice' ? 'invoice' : 'appointment';
  const permission = toolKey === 'create_appointment' ? 'appointment.create' : toolKey === 'create_booking' ? 'products.write' : 'finance.write';

  const logAction = async (opts: { entityId: string | null; status: string; result: unknown; error?: string | null }) => {
    await admin.from('core_actions').insert({
      action_id: actionId,
      tenant_id: ctx.tenantId,
      organization_id: ctx.organizationId,
      actor_name: 'Zifek AI',
      action_key: toolKey,
      resource_type: resourceType,
      resource_id: opts.entityId,
      permission,
      parameters: params,
      status: opts.status,
      result: (opts.result ?? null) as Record<string, unknown> | null,
      error: opts.error ?? null,
      idempotency_key: idempotencyKey,
      duration_ms: Date.now() - started,
      source: 'api_ai_write',
    });
  };

  // Idempotence : un rejeu renvoie la réponse mémorisée (aucune 2e écriture).
  if (idempotencyKey) {
    const { data: existing } = await admin
      .from('core_idempotency_keys')
      .select('status, response, entity_id')
      .eq('organization_id', ctx.organizationId)
      .eq('scope', scope)
      .eq('idempotency_key', idempotencyKey)
      .maybeSingle();
    if (existing && (existing.status === 'completed' || existing.status === 'in_progress')) {
      await logAction({ entityId: existing.entity_id as string | null, status: 'duplicate', result: existing.response });
      return { rows: [{ duplicate: true, action_id: actionId, entity_id: existing.entity_id, result: existing.response }], status: 'duplicate' };
    }
    if (!existing) {
      await admin.from('core_idempotency_keys').insert({
        tenant_id: ctx.tenantId, organization_id: ctx.organizationId, scope,
        idempotency_key: idempotencyKey, status: 'in_progress', request_hash: toolKey,
      });
    }
  }

  const completeIdem = async (entityId: string | null, result: unknown) => {
    if (!idempotencyKey) return;
    await admin.from('core_idempotency_keys')
      .update({ status: 'completed', response: (result ?? null) as Record<string, unknown>, entity_id: entityId })
      .eq('organization_id', ctx.organizationId).eq('scope', scope).eq('idempotency_key', idempotencyKey);
  };
  const failIdem = async () => {
    if (!idempotencyKey) return;
    await admin.from('core_idempotency_keys').update({ status: 'failed' })
      .eq('organization_id', ctx.organizationId).eq('scope', scope).eq('idempotency_key', idempotencyKey);
  };

  try {
    if (toolKey === 'create_appointment') {
      const fullname = str(params.fullname || params.name);
      const date = str(params.date);
      const time = str(params.time);
      const missing: string[] = [];
      if (!fullname) missing.push('fullname');
      if (!date) missing.push('date');
      if (!time) missing.push('time');
      if (missing.length) {
        await failIdem();
        await logAction({ entityId: null, status: 'failed', result: null, error: `Champs requis : ${missing.join(', ')}` });
        return { rows: [], error: `Validation : ${missing.join(', ')} sont requis.`, status: 'validation_error' };
      }
      const professionalId = num(params.professional_id);
      if (professionalId != null) {
        const { data: prof } = await admin.from('core_professionals').select('id, deleted_at').eq('id', professionalId).maybeSingle();
        if (!prof || prof.deleted_at != null) {
          await failIdem();
          await logAction({ entityId: null, status: 'failed', result: null, error: 'professional_id inexistant' });
          return { rows: [], error: 'Validation : professional_id inexistant.', status: 'validation_error' };
        }
      }
      const { data, error } = await admin.from('booking_appointments').insert({
        service_id: num(params.service_id),
        fullname,
        email: str(params.email) || null,
        phone: str(params.phone) || null,
        date,
        time,
        message: str(params.message || params.notes) || null,
        status: 'pending',
      }).select('id, fullname, date, time, status').single();
      if (error) throw error;
      const entityId = String(data.id);
      await completeIdem(entityId, data);
      await logAction({ entityId, status: 'success', result: data });
      return { rows: [{ action_id: actionId, action_status: 'success', entity_id: entityId, appointment: data }], status: 'success' };
    }

    if (toolKey === 'create_booking') {
      const propertyId = num(params.property_id);
      const guestName = str(params.guest_name || params.fullname || params.name);
      const checkIn = str(params.check_in);
      const checkOut = str(params.check_out);
      const missing: string[] = [];
      if (!propertyId) missing.push('property_id');
      if (!guestName) missing.push('guest_name');
      if (!checkIn) missing.push('check_in');
      if (!checkOut) missing.push('check_out');
      if (missing.length) {
        await failIdem();
        await logAction({ entityId: null, status: 'failed', result: null, error: `Champs requis : ${missing.join(', ')}` });
        return { rows: [], error: `Validation : ${missing.join(', ')} sont requis.`, status: 'validation_error' };
      }
      if (checkOut <= checkIn) {
        await failIdem();
        await logAction({ entityId: null, status: 'failed', result: null, error: 'dates invalides' });
        return { rows: [], error: 'Validation : la date de depart doit suivre l arrivee.', status: 'validation_error' };
      }
      const { data: prop } = await admin.from('hebergement_properties').select('id, price, currency, merchant_id').eq('id', propertyId).maybeSingle();
      if (!prop || (ctx.commerceId != null && Number(prop.merchant_id) !== ctx.commerceId)) {
        await failIdem();
        await logAction({ entityId: null, status: 'failed', result: null, error: 'property_id inexistant' });
        return { rows: [], error: 'Validation : property_id inexistant.', status: 'validation_error' };
      }
      const unitId = num(params.unit_id);
      let pricePerNight = Number(prop.price) || 0;
      if (unitId != null) {
        const { data: unit } = await admin.from('hebergement_units').select('id, price, property_id').eq('id', unitId).maybeSingle();
        if (!unit || Number(unit.property_id) !== propertyId) {
          await failIdem();
          await logAction({ entityId: null, status: 'failed', result: null, error: 'unit_id inexistant' });
          return { rows: [], error: 'Validation : unit_id inexistant pour ce bien.', status: 'validation_error' };
        }
        pricePerNight = Number(unit.price) || pricePerNight;
      }
      const { data: resaId, error: rpcErr } = await admin.rpc('hebergement_create_reservation', {
        p_merchant_id: ctx.commerceId,
        p_property_id: propertyId,
        p_unit_id: unitId ?? null,
        p_customer_id: num(params.customer_id),
        p_guest_name: guestName,
        p_guest_email: str(params.email) || null,
        p_guest_phone: str(params.phone) || null,
        p_check_in: checkIn,
        p_check_out: checkOut,
        p_guests: num(params.guests) ?? 1,
        p_price_per_night: pricePerNight,
        p_discount: num(params.discount) ?? 0,
        p_fees: num(params.fees) ?? 0,
        p_currency: String(prop.currency || 'MAD'),
        p_source: 'ai_assistant',
        p_notes: str(params.notes) || null,
      });
      if (rpcErr) throw rpcErr;
      const entityId = resaId != null ? String(resaId) : null;
      const result = { reservation_id: resaId, property_id: propertyId, unit_id: unitId };
      await completeIdem(entityId, result);
      await logAction({ entityId, status: 'success', result });
      return { rows: [{ action_id: actionId, action_status: 'success', entity_id: entityId, reservation: result }], status: 'success' };
    }

    if (toolKey === 'create_invoice') {
      const customerName = str(params.customer_name || params.customer || params.name);
      const amount = num(params.amount) ?? num(params.total);
      const missing: string[] = [];
      if (!customerName) missing.push('customer_name');
      if (amount == null) missing.push('amount');
      if (missing.length) {
        await failIdem();
        await logAction({ entityId: null, status: 'failed', result: null, error: `Champs requis : ${missing.join(', ')}` });
        return { rows: [], error: `Validation : ${missing.join(', ')} sont requis.`, status: 'validation_error' };
      }
      const today = new Date().toISOString().slice(0, 10);
      const invoiceNumber = `FAC-${today.replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
      const { data, error } = await admin.from('finance_invoices').insert({
        merchant_id: ctx.commerceId,
        number: invoiceNumber,
        customer_name: customerName,
        customer_email: str(params.email) || null,
        customer_phone: str(params.phone) || null,
        status: 'draft',
        issue_date: today,
        due_date: str(params.due_date) || null,
        currency: str(params.currency) || 'MAD',
        subtotal: amount,
        total: amount,
        notes: str(params.notes) || null,
      }).select('id, number, status, total, currency').single();
      if (error) throw error;
      const entityId = String(data.id);
      await completeIdem(entityId, data);
      await logAction({ entityId, status: 'success', result: data });
      return { rows: [{ action_id: actionId, action_status: 'success', entity_id: entityId, invoice: data }], status: 'success' };
    }

    return { rows: [], error: 'Outil d ecriture inconnu.', status: 'unknown_tool' };
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Erreur d execution.';
    await failIdem();
    await logAction({ entityId: null, status: 'failed', result: null, error: msg });
    return { rows: [], error: msg, status: 'error' };
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return json({ error: 'Backend non configuré.' }, 500);
  }
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  // ── Authentication ──
  const rawKey = extractApiKey(req);
  if (!rawKey) {
    return json({ error: 'Clé d API manquante (header x-api-key).' }, 401);
  }

  const { data: keyRow, error: keyErr } = await admin
    .from('core_api_keys')
    .select('id, tenant_id, organization_id, name, scopes, rate_limit_per_min, status, expires_at')
    .eq('key_hash', lightHash(rawKey))
    .maybeSingle();

  if (keyErr || !keyRow) {
    return json({ error: 'Clé d API invalide.' }, 401);
  }

  const key = keyRow as ApiKeyRow;
  if (key.status !== 'active') {
    return json({ error: 'Clé d API révoquée.' }, 403);
  }
  if (key.expires_at && new Date(key.expires_at).getTime() < Date.now()) {
    return json({ error: 'Clé d API expirée.' }, 403);
  }

  // ── Routage ──
  const url = new URL(req.url);
  const segments = url.pathname.split('/').filter(Boolean);
  const idx = segments.indexOf('core-api');
  let resource = (idx >= 0 ? segments[idx + 1] : segments[segments.length - 1]) || 'ping';
  let sub = idx >= 0 ? segments[idx + 2] : undefined;
  // ── 63. API VERSIONING : /core-api/v1/... , /core-api/v2/... ──
  let apiVersion = 'unversioned';
  if (/^v\d+$/i.test(resource)) {
    apiVersion = resource.toLowerCase();
    resource = sub || 'ping';
    sub = idx >= 0 ? segments[idx + 3] : undefined;
  }
  const clientIp = req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown';

  // ── Rate limiting (compteur réel en base sur la dernière minute) ──
  const limit = key.rate_limit_per_min ?? 60;
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin
    .from('core_api_request_log')
    .select('id', { count: 'exact', head: true })
    .eq('api_key_id', key.id)
    .gte('created_at', since);

  const usedInWindow = count ?? 0;
  if (usedInWindow >= limit) {
    await admin.from('core_api_request_log').insert({
      api_key_id: key.id,
      organization_id: key.organization_id,
      method: req.method,
      path: resource,
      status_code: 429,
      client_ip: clientIp,
    });
    return json(
      { error: 'Trop de requetes (rate limit depasse).', limit, window_seconds: 60 },
      429,
    );
  }

  const logCall = async (statusCode: number) => {
    await admin.from('core_api_request_log').insert({
      api_key_id: key.id,
      organization_id: key.organization_id,
      method: req.method,
      path: resource,
      status_code: statusCode,
      client_ip: clientIp,
    });
    await admin.from('core_api_keys').update({ last_used_at: new Date().toISOString() }).eq('id', key.id);
  };

  const orgId = key.organization_id;

  try {
    // ── GET ping ── santé de l API
    if (resource === 'ping') {
      await logCall(200);
      return json({
        ok: true,
        service: 'zifek-core-api',
        api_version: apiVersion,
        key: key.name,
        organization_id: orgId,
        scopes: scopesOf(key.scopes),
        rate_limit_per_min: limit,
        used_in_window: usedInWindow + 1,
      });
    }

    if (!orgId) {
      await logCall(403);
      return json({ error: 'Clé d API sans organisation associée.' }, 403);
    }

    // ── GET customers → liste des clients (scope read) ──
    if (resource === 'customers' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_customers')
        .select('id, display_name, email, phone, customer_type, status, created_at')
        .eq('organization_id', orgId)
        .order('id', { ascending: false })
        .limit(100);
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length });
    }

    // ── POST customers → création d'un client (scope write) ──
    if (resource === 'customers' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const displayName = String(body.display_name || body.name || '').trim();
      if (!displayName) {
        await logCall(422);
        return json({ error: 'Validation : display_name est requis.' }, 422);
      }
      const { data, error } = await admin
        .from('core_customers')
        .insert({
          tenant_id: key.tenant_id,
          organization_id: orgId,
          display_name: displayName,
          email: body.email ? String(body.email) : null,
          phone: body.phone ? String(body.phone) : null,
          customer_type: body.customer_type ? String(body.customer_type) : 'individual',
          status: 'active',
        })
        .select('id, display_name, email, phone, status, created_at')
        .single();
      if (error) throw error;
      await logCall(201);
      return json({ data }, 201);
    }

    // ── GET timeline → interactions d'une entité (scope read) ──
    if (resource === 'timeline' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const entityType = url.searchParams.get('entity_type');
      const entityId = url.searchParams.get('entity_id');
      let query = admin
        .from('core_activity_timeline')
        .select('id, entity_type, entity_id, event_type, title, description, amount, currency, occurred_at, actor_name')
        .eq('organization_id', orgId)
        .order('occurred_at', { ascending: false })
        .limit(100);
      if (entityType) query = query.eq('entity_type', entityType);
      if (entityId) query = query.eq('entity_id', entityId);
      const { data, error } = await query;
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length });
    }

    // ── GET events → journal des événements (scope read) ──
    if (resource === 'events' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_event_log')
        .select('id, event_key, entity_type, entity_id, payload, source, processed, created_at')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length });
    }

    // ── POST events → émettre un événement dans l Event Bus (scope events) ──
    if (resource === 'events' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'events')) {
        await logCall(403);
        return json({ error: 'Scope events requis.' }, 403);
      }
      const body = await readJson(req);
      const eventKey = String(body.event_key || '').trim();
      if (!eventKey) {
        await logCall(422);
        return json({ error: 'Validation : event_key est requis.' }, 422);
      }
      const { data, error } = await admin
        .from('core_event_log')
        .insert({
          tenant_id: key.tenant_id,
          organization_id: orgId,
          event_key: eventKey,
          entity_type: body.entity_type ? String(body.entity_type) : null,
          entity_id: body.entity_id != null ? String(body.entity_id) : null,
          payload: (body.payload && typeof body.payload === 'object') ? body.payload : null,
          source: 'api',
          processed: false,
        })
        .select('id, event_key, created_at')
        .single();
      if (error) throw error;
      await logCall(201);
      return json({ data }, 201);
    }

    // ── POST notes → note interne liée à une entité (scope write) ──
    if (resource === 'notes' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const noteBody = String(body.body || '').trim();
      if (!noteBody) {
        await logCall(422);
        return json({ error: 'Validation : body est requis.' }, 422);
      }
      const visibility = body.visibility === 'private' ? 'private' : 'internal';
      const { data, error } = await admin
        .from('core_notes')
        .insert({
          tenant_id: key.tenant_id,
          organization_id: orgId,
          entity_type: body.entity_type ? String(body.entity_type) : null,
          entity_id: body.entity_id != null ? String(body.entity_id) : null,
          title: body.title ? String(body.title) : null,
          body: noteBody,
          visibility,
          is_private: visibility === 'private',
          author_name: body.author_name ? String(body.author_name) : 'API',
          pinned: false,
        })
        .select('id, body, visibility, created_at')
        .single();
      if (error) throw error;
      await logCall(201);
      return json({ data }, 201);
    }

    // ── GET ai/tools → catalogue des outils exposés à l'IA (scope read) ──
    if (resource === 'ai' && sub === 'tools' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_ai_tools')
        .select('tool_key, label, description, category, required_permission, entity_type, returns, is_active')
        .eq('is_active', true)
        .order('tool_key', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length });
    }

    // ── POST ai/invoke → exécution via la passerelle (authorization + validation + log) ──
    if (resource === 'ai' && sub === 'invoke' && req.method === 'POST') {
      const body = await readJson(req);
      const toolKey = String(body.tool || body.tool_key || '').trim();
      const params = (body.params && typeof body.params === 'object' ? body.params : {}) as Record<string, unknown>;
      const started = Date.now();

      const logTool = async (opts: { authorized: boolean; status: string; count: number; error?: string }) => {
        await admin.from('core_ai_tool_calls').insert({
          tenant_id: key.tenant_id,
          organization_id: orgId,
          tool_key: toolKey || 'unknown',
          input: params,
          result_count: opts.count,
          status: opts.status,
          authorized: opts.authorized,
          source: 'api',
          error: opts.error || null,
          duration_ms: Date.now() - started,
        });
      };

      if (!toolKey) {
        await logTool({ authorized: false, status: 'validation_error', count: 0, error: 'tool requis' });
        await logCall(422);
        return json({ error: 'Validation : tool est requis.' }, 422);
      }

      const { data: toolDef } = await admin
        .from('core_ai_tools')
        .select('tool_key, required_permission, is_active')
        .eq('tool_key', toolKey)
        .maybeSingle();
      if (!toolDef) {
        await logTool({ authorized: false, status: 'unknown_tool', count: 0, error: 'Outil inconnu' });
        await logCall(404);
        return json({ error: 'Outil inconnu.' }, 404);
      }
      if (toolDef.is_active === false) {
        await logTool({ authorized: false, status: 'disabled', count: 0, error: 'Outil désactivé' });
        await logCall(403);
        return json({ error: 'Outil désactivé.' }, 403);
      }

      // Authorization : la permission requise doit être couverte par les scopes de la clé.
      const required = toolDef.required_permission as string | null;
      const neededScope = required && required.endsWith('.read') ? 'read' : 'write';
      if (required && !hasScope(scopesOf(key.scopes), neededScope)) {
        await logTool({ authorized: false, status: 'forbidden', count: 0, error: `Scope ${neededScope} requis` });
        await logCall(403);
        return json({ error: `Autorisation refusée : scope « ${neededScope} » requis.` }, 403);
      }

      // Résolution du commerce (legacy_user_id) pour les outils qui en dépendent.
      const { data: orgRow } = await admin
        .from('core_organizations')
        .select('legacy_user_id')
        .eq('id', orgId)
        .maybeSingle();
      const commerceId = (orgRow?.legacy_user_id as number) ?? null;

      // ── Écritures du Core : passent par l'enveloppe Action Layer serveur ──
      if (CORE_WRITE_TOOLS.includes(toolKey)) {
        const w = await executeCoreWriteTool(admin, toolKey, params, { tenantId: key.tenant_id, organizationId: orgId, commerceId });
        if (w.error) {
          const code = w.status === 'validation_error' ? 422 : w.status === 'unknown_tool' ? 404 : 400;
          await logTool({ authorized: true, status: w.status === 'validation_error' ? 'validation_error' : w.status, count: 0, error: w.error });
          await logCall(code);
          return json({ error: w.error }, code);
        }
        await logTool({ authorized: true, status: 'ok', count: w.rows.length });
        await logCall(200);
        return json({ ok: true, tool: toolKey, data: w.rows, count: w.rows.length, duplicate: w.status === 'duplicate' });
      }

      const q = String(params.q || params.query || '').trim();
      const customerId = params.customer_id != null ? Number(params.customer_id) : null;
      let rows: unknown[] = [];

      try {
        if (toolKey === 'search_customers') {
          let query = admin
            .from('core_customers')
            .select('id, display_name, email, phone, company_name, customer_type, status')
            .eq('organization_id', orgId)
            .limit(25);
          if (q) query = query.or(`display_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%`);
          rows = ((await query).data || []);
        } else if (toolKey === 'search_services') {
          let query = admin.from('services').select('id, titre, description, prix').eq('idvendeur', commerceId).limit(25);
          if (q) query = query.ilike('titre', `%${q}%`);
          rows = ((await query).data || []);
        } else if (toolKey === 'search_products') {
          let query = admin.from('product').select('product_id, product_name, product_price, prix, status').eq('owner', commerceId).limit(25);
          if (q) query = query.ilike('product_name', `%${q}%`);
          rows = ((await query).data || []);
        } else if (toolKey === 'search_accommodations') {
          let query = admin.from('hebergement_properties').select('id, name, city, price, currency, status').eq('merchant_id', commerceId).limit(25);
          if (q) query = query.ilike('name', `%${q}%`);
          rows = ((await query).data || []);
        } else if (toolKey === 'search_activities') {
          let query = admin.from('booking_services').select('id, service_name, duration, location, statut').eq('owner', commerceId).limit(25);
          if (q) query = query.ilike('service_name', `%${q}%`);
          rows = ((await query).data || []);
        } else if (toolKey === 'search_businesses') {
          let query = admin.from('core_locations').select('id, name, phone, is_primary, status').eq('organization_id', orgId).limit(25);
          if (q) query = query.ilike('name', `%${q}%`);
          rows = ((await query).data || []);
        } else if (toolKey === 'search_professionals') {
          let query = admin.from('core_professionals').select('id, display_name, profession, specialties, experience_years, languages, verification_status').eq('public_profile', true).eq('status', 'active').limit(25);
          if (q) query = query.or(`display_name.ilike.%${q}%,profession.ilike.%${q}%,specialties.ilike.%${q}%`);
          rows = ((await query).data || []);
        } else if (toolKey === 'check_availability') {
          const serviceId = params.service_id != null ? Number(params.service_id) : null;
          const date = String(params.date || '').trim();
          if (!serviceId) {
            await logTool({ authorized: true, status: 'validation_error', count: 0, error: 'service_id requis' });
            await logCall(422);
            return json({ error: 'Validation : service_id est requis.' }, 422);
          }
          const { data: avail } = await admin.from('booking_availabilities').select('id, day_of_week, start_time, end_time').eq('service_id', serviceId);
          const windows = (avail || []).map((r: Record<string, unknown>) => ({ type: 'window', day_of_week: r.day_of_week, start_time: r.start_time, end_time: r.end_time }));
          if (date) {
            const { data: booked } = await admin.from('booking_appointments').select('id').eq('service_id', serviceId).eq('date', date);
            rows = [{ type: 'day', date, booked_count: (booked || []).length }, ...windows];
          } else {
            rows = windows;
          }
        } else if (toolKey === 'get_reviews') {
          const entityType = String(params.entity_type || '').trim();
          const entityId = params.entity_id != null ? String(params.entity_id) : '';
          let query = admin.from('core_reviews').select('id, author_name, entity_type, entity_id, rating, title, comment, is_verified, created_at').eq('status', 'published').order('created_at', { ascending: false }).limit(50);
          if (entityType) query = query.eq('entity_type', entityType);
          if (entityId) query = query.eq('entity_id', entityId);
          if (!entityType && !entityId) query = query.eq('organization_id', orgId);
          rows = ((await query).data || []);
        } else if (toolKey === 'get_customer_orders') {
          if (!customerId) {
            await logTool({ authorized: true, status: 'validation_error', count: 0, error: 'customer_id requis' });
            await logCall(422);
            return json({ error: 'Validation : customer_id est requis.' }, 422);
          }
          const { data } = await admin
            .from('commande')
            .select('id, nomclient, nom, totalttc, monaie, statut, created_at')
            .eq('idvendeur', commerceId)
            .eq('core_customer_id', customerId)
            .order('created_at', { ascending: false })
            .limit(50);
          rows = (data || []);
        } else if (toolKey === 'get_customer_bookings') {
          if (!customerId) {
            await logTool({ authorized: true, status: 'validation_error', count: 0, error: 'customer_id requis' });
            await logCall(422);
            return json({ error: 'Validation : customer_id est requis.' }, 422);
          }
          const { data } = await admin
            .from('hebergement_reservations')
            .select('id, guest_name, guest_email, check_in, check_out, nights, status')
            .eq('merchant_id', commerceId)
            .eq('customer_id', customerId)
            .order('check_in', { ascending: false })
            .limit(50);
          rows = (data || []);
        } else if (toolKey === 'get_customer_appointments') {
          if (!customerId) {
            await logTool({ authorized: true, status: 'validation_error', count: 0, error: 'customer_id requis' });
            await logCall(422);
            return json({ error: 'Validation : customer_id est requis.' }, 422);
          }
          const { data: cust } = await admin
            .from('core_customers')
            .select('display_name, email, phone')
            .eq('id', customerId)
            .maybeSingle();
          if (cust) {
            let query = admin.from('booking_appointments').select('id, fullname, email, phone, date, time, status').limit(50);
            if (cust.email) query = query.ilike('email', String(cust.email));
            else if (cust.phone) query = query.eq('phone', String(cust.phone));
            else if (cust.display_name) query = query.ilike('fullname', `%${cust.display_name}%`);
            rows = ((await query).data || []);
          }
        } else {
          await logTool({ authorized: false, status: 'unknown_tool', count: 0, error: 'Outil inconnu' });
          await logCall(404);
          return json({ error: 'Outil inconnu.' }, 404);
        }

        await logTool({ authorized: true, status: 'ok', count: rows.length });
        await logCall(200);
        return json({ ok: true, tool: toolKey, data: rows, count: rows.length });
      } catch (toolErr) {
        const msg = toolErr instanceof Error ? toolErr.message : 'Erreur d execution.';
        await logTool({ authorized: true, status: 'error', count: 0, error: msg });
        await logCall(500);
        return json({ error: msg }, 500);
      }
    }

    // ── POST ai/chain → function-calling multi-étapes (le Zifek AI enchaîne des outils) ──
    if (resource === 'ai' && sub === 'chain' && req.method === 'POST') {
      const body = await readJson(req);
      const rawSteps = Array.isArray(body.steps) ? (body.steps as Record<string, unknown>[]) : [];
      if (rawSteps.length === 0) {
        await logCall(422);
        return json({ error: 'Validation : steps est requis (au moins une étape).' }, 422);
      }
      const steps = rawSteps.slice(0, 25);

      // Définitions d'outils (permissions + activation) pour le contrôle par étape.
      const { data: defs } = await admin.from('core_ai_tools').select('tool_key, required_permission, is_active');
      const defMap = new Map<string, { required_permission: string | null; is_active: boolean | null }>();
      (defs || []).forEach((d: Record<string, unknown>) => {
        defMap.set(String(d.tool_key), { required_permission: (d.required_permission as string) ?? null, is_active: (d.is_active as boolean) ?? true });
      });

      const { data: orgRow } = await admin.from('core_organizations').select('legacy_user_id').eq('id', orgId).maybeSingle();
      const commerceId = (orgRow?.legacy_user_id as number) ?? null;

      const store: Record<string, unknown> = {};
      const results: unknown[] = [];
      let prevCount = 0;

      for (let i = 0; i < steps.length; i += 1) {
        const step = steps[i];
        const toolKey = String(step.tool || step.tool_key || '').trim();
        const alias = String(step.alias || `step_${i}`).trim() || `step_${i}`;
        const cond = String(step.if_previous || step.ifPrevious || 'always');

        if (i > 0 && ((cond === 'has_results' && prevCount === 0) || (cond === 'no_results' && prevCount > 0))) {
          results.push({ index: i, tool: toolKey, alias, ok: false, authorized: false, count: 0, error: 'Étape ignorée (condition non remplie).', data: [] });
          continue;
        }

        const startedStep = Date.now();
        const logTool = async (opts: { authorized: boolean; status: string; count: number; error?: string }, params: Record<string, unknown>) => {
          await admin.from('core_ai_tool_calls').insert({
            tenant_id: key.tenant_id,
            organization_id: orgId,
            tool_key: toolKey || 'unknown',
            input: params,
            result_count: opts.count,
            status: opts.status,
            authorized: opts.authorized,
            source: 'api_chain',
            error: opts.error || null,
            duration_ms: Date.now() - startedStep,
          });
        };

        const def = defMap.get(toolKey);
        if (!toolKey || !def) {
          await logTool({ authorized: false, status: 'unknown_tool', count: 0, error: 'Outil inconnu' }, {});
          results.push({ index: i, tool: toolKey, alias, ok: false, authorized: false, count: 0, error: 'Outil inconnu.', data: [] });
          await logCall(404);
          return json({ error: 'Outil inconnu.', steps: results, stopped_at: i }, 404);
        }
        if (def.is_active === false) {
          await logTool({ authorized: false, status: 'disabled', count: 0, error: 'Outil désactivé' }, {});
          results.push({ index: i, tool: toolKey, alias, ok: false, authorized: false, count: 0, error: 'Outil désactivé.', data: [] });
          await logCall(403);
          return json({ error: 'Outil désactivé.', steps: results, stopped_at: i }, 403);
        }

        const required = def.required_permission;
        const neededScope = required && required.endsWith('.read') ? 'read' : 'write';
        if (required && !hasScope(scopesOf(key.scopes), neededScope)) {
          await logTool({ authorized: false, status: 'forbidden', count: 0, error: `Scope ${neededScope} requis` }, {});
          results.push({ index: i, tool: toolKey, alias, ok: false, authorized: false, count: 0, error: `Scope ${neededScope} requis.`, data: [] });
          await logCall(403);
          return json({ error: `Autorisation refusée : scope « ${neededScope} » requis.`, steps: results, stopped_at: i }, 403);
        }

        const params = (resolveParams(step.params || {}, store) || {}) as Record<string, unknown>;

        // Les écritures du Core empruntent l'enveloppe Action Layer serveur.
        let rows: unknown[] = [];
        let execError: string | undefined;
        if (CORE_WRITE_TOOLS.includes(toolKey)) {
          const w = await executeCoreWriteTool(admin, toolKey, params, { tenantId: key.tenant_id, organizationId: orgId, commerceId });
          rows = w.rows;
          execError = w.error;
        } else {
          const exec = await executeCoreTool(admin, toolKey, params, orgId, commerceId);
          rows = exec.rows;
          execError = exec.error;
        }

        store[alias] = rows;
        store[`step_${i}`] = rows;
        store.$prev = rows;
        store.$last = rows;
        prevCount = rows.length;

        await logTool({ authorized: true, status: execError ? 'error' : 'ok', count: rows.length, error: execError }, params);
        results.push({ index: i, tool: toolKey, alias, ok: !execError, authorized: true, count: rows.length, error: execError, data: rows });
      }

      await logCall(200);
      return json({ ok: true, steps: results, count: results.length });
    }

    // ── 46. ACTION LAYER — GET /actions → journal des actions (scope read) ──
    if (resource === 'actions' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_actions')
        .select('id, action_id, action_key, actor_name, resource_type, resource_id, permission, status, error, duration_ms, created_at')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length });
    }

    // ── 46/47/48. ACTION LAYER — POST /actions → exécute une action (scope write) ──
    // Enveloppe générique : permission → (idempotence) → exécution → journalisation.
    // Deux actions ont un effet réel côté serveur : create_customer et reserve_resource
    // (cette dernière réalise la vérification de conflit AU MOMENT DE L'ACTION).
    if (resource === 'actions' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const actionKey = String(body.action_key || body.actionKey || '').trim();
      if (!actionKey) {
        await logCall(422);
        return json({ error: 'Validation : action_key est requis.' }, 422);
      }
      const parameters = (body.parameters && typeof body.parameters === 'object' ? body.parameters : {}) as Record<string, unknown>;
      const idempotencyKey = body.idempotency_key ? String(body.idempotency_key) : null;
      const started = Date.now();
      const actionId = 'act_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

      const insertAction = async (opts: { entityId: string | null; status: string; result: unknown; error?: string | null }) => {
        await admin.from('core_actions').insert({
          action_id: actionId,
          tenant_id: key.tenant_id,
          organization_id: orgId,
          actor_name: body.actor_name ? String(body.actor_name) : 'api',
          action_key: actionKey,
          resource_type: body.resource_type ? String(body.resource_type) : null,
          resource_id: body.resource_id != null ? String(body.resource_id) : opts.entityId,
          permission: body.permission ? String(body.permission) : null,
          parameters,
          status: opts.status,
          result: (opts.result ?? null) as Record<string, unknown> | null,
          error: opts.error ?? null,
          idempotency_key: idempotencyKey,
          duration_ms: Date.now() - started,
          source: 'api',
        });
      };

      // Idempotence : un rejeu renvoie la réponse mémorisée.
      if (idempotencyKey) {
        const { data: existing } = await admin
          .from('core_idempotency_keys')
          .select('status, response, entity_id')
          .eq('organization_id', orgId)
          .eq('scope', 'actions')
          .eq('idempotency_key', idempotencyKey)
          .maybeSingle();
        if (existing) {
          await insertAction({ entityId: existing.entity_id as string | null, status: 'duplicate', result: existing.response });
          await logCall(200);
          return json({ ok: true, duplicate: true, action_id: actionId, entity_id: existing.entity_id, result: existing.response });
        }
        await admin.from('core_idempotency_keys').insert({
          tenant_id: key.tenant_id, organization_id: orgId, scope: 'actions',
          idempotency_key: idempotencyKey, status: 'in_progress', request_hash: String(actionKey),
        });
      }

      try {
        let result: unknown = { simulated: true };
        let entityId: string | null = null;

        if (actionKey === 'create_customer') {
          const displayName = String(parameters.display_name || parameters.name || '').trim();
          if (!displayName) {
            await insertAction({ entityId: null, status: 'failed', result: null, error: 'display_name requis' });
            await logCall(422);
            return json({ error: 'Validation : parameters.display_name est requis.' }, 422);
          }
          const { data, error } = await admin.from('core_customers').insert({
            tenant_id: key.tenant_id, organization_id: orgId, display_name: displayName,
            email: parameters.email ? String(parameters.email) : null,
            phone: parameters.phone ? String(parameters.phone) : null,
            customer_type: parameters.customer_type ? String(parameters.customer_type) : 'individual',
            status: 'active',
          }).select('id').single();
          if (error) throw error;
          entityId = String(data.id);
          result = data;
        } else if (actionKey === 'reserve_resource') {
          const resourceType = String(parameters.resource_type || body.resource_type || 'resource');
          const resourceId = String(parameters.resource_id || body.resource_id || '');
          const startAt = parameters.start_at ? String(parameters.start_at) : null;
          const endAt = parameters.end_at ? String(parameters.end_at) : null;
          if (!resourceId || !startAt || !endAt) {
            await insertAction({ entityId: null, status: 'failed', result: null, error: 'resource_id, start_at, end_at requis' });
            await logCall(422);
            return json({ error: 'Validation : resource_id, start_at et end_at sont requis.' }, 422);
          }
          // Vérification finale de conflit, côté serveur.
          const { data: locks } = await admin
            .from('core_resource_locks')
            .select('id, start_at, end_at, holder_name, status, exclusive')
            .eq('organization_id', orgId)
            .eq('resource_type', resourceType)
            .eq('resource_id', resourceId)
            .eq('status', 'active');
          const s1 = new Date(startAt).getTime();
          const e1 = new Date(endAt).getTime();
          const conflict = (locks || []).find((l: Record<string, unknown>) => {
            if (l.exclusive === false) return false;
            const s2 = new Date(String(l.start_at)).getTime();
            const e2 = new Date(String(l.end_at)).getTime();
            return s1 < e2 && s2 < e1;
          });
          if (conflict) {
            await insertAction({ entityId: null, status: 'failed', result: { conflict: conflict.id }, error: 'Ressource déjà réservée sur cette plage' });
            await logCall(409);
            return json({ error: 'Conflit : ressource déjà réservée sur cette plage.', conflict }, 409);
          }
          const { data, error } = await admin.from('core_resource_locks').insert({
            tenant_id: key.tenant_id, organization_id: orgId,
            resource_type: resourceType, resource_id: resourceId,
            label: parameters.label ? String(parameters.label) : null,
            holder_name: body.actor_name ? String(body.actor_name) : 'api',
            start_at: startAt, end_at: endAt, status: 'active', exclusive: true,
          }).select('id').single();
          if (error) throw error;
          entityId = String(data.id);
          result = data;
        }

        if (idempotencyKey) {
          await admin.from('core_idempotency_keys').update({
            status: 'completed', response: (result ?? null) as Record<string, unknown>, entity_id: entityId,
          }).eq('organization_id', orgId).eq('scope', 'actions').eq('idempotency_key', idempotencyKey);
        }
        await insertAction({ entityId, status: 'success', result });
        await logCall(201);
        return json({ ok: true, action_id: actionId, entity_id: entityId, result }, 201);
      } catch (actionErr) {
        const msg = actionErr instanceof Error ? actionErr.message : 'Erreur d execution.';
        if (idempotencyKey) {
          await admin.from('core_idempotency_keys').update({ status: 'failed' }).eq('organization_id', orgId).eq('scope', 'actions').eq('idempotency_key', idempotencyKey);
        }
        await insertAction({ entityId: null, status: 'failed', result: null, error: msg });
        await logCall(500);
        return json({ error: msg }, 500);
      }
    }

    // ── 47. IDEMPOTENCE — GET /idempotency → clés mémorisées (scope read) ──
    if (resource === 'idempotency' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_idempotency_keys')
        .select('id, scope, idempotency_key, status, entity_type, entity_id, created_at')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length });
    }

    // ── 49. FILE STORAGE — GET /storage → fournisseurs de stockage (scope read) ──
    if (resource === 'storage' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_storage_providers')
        .select('id, provider_key, label, kind, is_default, is_active, priority')
        .or(`organization_id.is.null,organization_id.eq.${orgId}`)
        .order('priority', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length });
    }

    // ── 50. SETTINGS — GET /settings → paramètres effectifs résolus (scope read) ──
    if (resource === 'settings' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_settings')
        .select('level, scope_ref, setting_key, value')
        .or(`organization_id.is.null,organization_id.eq.${orgId}`);
      if (error) throw error;
      const resolved: Record<string, unknown> = {};
      const order = ['platform', 'country', 'business', 'branch', 'user'];
      (data || [])
        .slice()
        .sort((a: Record<string, unknown>, b: Record<string, unknown>) => order.indexOf(String(a.level)) - order.indexOf(String(b.level)))
        .forEach((r: Record<string, unknown>) => { resolved[String(r.setting_key)] = r.value; });
      await logCall(200);
      return json({ data: resolved, levels: order });
    }

    // ── 52. BUSINESS PROFILE — GET /profile → profil public (scope read) ──
    if (resource === 'profile' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_business_profiles')
        .select('name, slug, logo, description, short_description, category, address, city, country, hours, phone, whatsapp, website, socials, languages, rating, review_count, verification_level, is_public, seo_title, seo_description')
        .eq('organization_id', orgId)
        .maybeSingle();
      if (error) throw error;
      await logCall(200);
      return json({ data: data || null });
    }

    // ── 53. VERIFICATION — GET /verifications → demandes (scope read) ──
    if (resource === 'verifications' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_verifications')
        .select('id, entity_type, entity_id, level, status, criteria, requested_at, verified_at, created_at')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length });
    }

    // ── 53. VERIFICATION — POST /verifications → demander une vérification (scope write) ──
    if (resource === 'verifications' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const level = String(body.level || 'basic');
      if (!['basic', 'business', 'professional'].includes(level)) {
        await logCall(422);
        return json({ error: 'Validation : level doit être basic, business ou professional.' }, 422);
      }
      const entityType = body.entity_type ? String(body.entity_type) : 'business';
      const entityId = body.entity_id != null ? String(body.entity_id) : String(orgId);
      const { data, error } = await admin
        .from('core_verifications')
        .insert({
          tenant_id: key.tenant_id, organization_id: orgId,
          entity_type: entityType, entity_id: entityId, level,
          status: 'pending', criteria: Array.isArray(body.criteria) ? body.criteria : [],
          documents: Array.isArray(body.documents) ? body.documents : [],
          notes: body.notes ? String(body.notes) : null,
          requested_at: new Date().toISOString(),
        })
        .select('id, level, status, requested_at')
        .single();
      if (error) throw error;
      await logCall(201);
      return json({ data }, 201);
    }

    // ── 54. REVIEWS — GET /reviews → liste des avis (scope read) ──
    if (resource === 'reviews' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      let query = admin
        .from('core_reviews')
        .select('id, author_name, entity_type, entity_id, rating, title, comment, status, is_verified, is_factual, reply_body, created_at')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      const status = url.searchParams.get('status');
      if (status) query = query.eq('status', status);
      const { data, error } = await query;
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 54. REVIEWS — POST /reviews → créer un avis (scope write) ──
    if (resource === 'reviews' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const entityType = String(body.entity_type || '').trim();
      const rating = Number(body.rating || 0);
      if (!entityType || rating < 1 || rating > 5) {
        await logCall(422);
        return json({ error: 'Validation : entity_type et rating (1-5) requis.' }, 422);
      }
      const { data, error } = await admin
        .from('core_reviews')
        .insert({
          tenant_id: key.tenant_id,
          organization_id: orgId,
          author_user_id: body.author_user_id != null ? Number(body.author_user_id) : null,
          author_name: body.author_name ? String(body.author_name) : 'API',
          entity_type: entityType,
          entity_id: body.entity_id != null ? String(body.entity_id) : null,
          rating,
          title: body.title ? String(body.title) : null,
          comment: body.comment ? String(body.comment) : null,
          status: 'pending',
          is_verified: !!body.is_verified,
          is_factual: !!body.is_factual,
        })
        .select('id, status, created_at')
        .single();
      if (error) throw error;
      await logCall(201);
      return json({ data, api_version: apiVersion }, 201);
    }

    // ── 55. FAVORITES — GET /favorites?user_id=… (scope read) ──
    if (resource === 'favorites' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const userId = Number(url.searchParams.get('user_id') || 0);
      if (!userId) {
        await logCall(422);
        return json({ error: 'Validation : user_id requis.' }, 422);
      }
      const { data, error } = await admin
        .from('core_favorites')
        .select('id, entity_type, entity_id, label, metadata, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 55. FAVORITES — POST /favorites → ajouter un favori (scope write, idempotent) ──
    if (resource === 'favorites' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const userId = Number(body.user_id || 0);
      const entityType = String(body.entity_type || '').trim();
      const entityId = body.entity_id != null ? String(body.entity_id) : '';
      if (!userId || !entityType || !entityId) {
        await logCall(422);
        return json({ error: 'Validation : user_id, entity_type et entity_id requis.' }, 422);
      }
      const { data: existing } = await admin
        .from('core_favorites')
        .select('id')
        .eq('user_id', userId)
        .eq('entity_type', entityType)
        .eq('entity_id', entityId)
        .maybeSingle();
      if (existing) {
        await logCall(200);
        return json({ ok: true, id: existing.id, duplicate: true, api_version: apiVersion });
      }
      const { data, error } = await admin
        .from('core_favorites')
        .insert({
          tenant_id: key.tenant_id,
          organization_id: orgId,
          user_id: userId,
          entity_type: entityType,
          entity_id: entityId,
          label: body.label ? String(body.label) : null,
        })
        .select('id, created_at')
        .single();
      if (error) throw error;
      await logCall(201);
      return json({ data, api_version: apiVersion }, 201);
    }

    // ── 56. CONSENTS — GET /consents?user_id=… (scope read) ──
    if (resource === 'consents' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const userId = Number(url.searchParams.get('user_id') || 0);
      if (!userId) {
        await logCall(422);
        return json({ error: 'Validation : user_id requis.' }, 422);
      }
      const { data, error } = await admin
        .from('core_consents')
        .select('id, purpose, channel, granted, source, granted_at, revoked_at, updated_at')
        .eq('user_id', userId)
        .order('purpose', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 56. CONSENTS — POST /consents → définir un consentement (scope write) ──
    if (resource === 'consents' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const userId = Number(body.user_id || 0);
      const purpose = String(body.purpose || '').trim();
      if (!userId || !purpose || typeof body.granted !== 'boolean') {
        await logCall(422);
        return json({ error: 'Validation : user_id, purpose et granted (booléen) requis.' }, 422);
      }
      const now = new Date().toISOString();
      const payload = {
        tenant_id: key.tenant_id,
        organization_id: orgId,
        user_id: userId,
        subject_type: body.subject_type ? String(body.subject_type) : 'user',
        subject_id: String(userId),
        purpose,
        channel: body.channel ? String(body.channel) : null,
        granted: body.granted,
        source: 'api',
        granted_at: body.granted ? now : null,
        revoked_at: body.granted ? null : now,
        updated_at: now,
      };
      const { data: existing } = await admin
        .from('core_consents')
        .select('id')
        .eq('user_id', userId)
        .eq('purpose', purpose)
        .maybeSingle();
      let consentId: number | null = (existing?.id as number) ?? null;
      if (consentId) {
        await admin.from('core_consents').update(payload).eq('id', consentId);
      } else {
        const ins = await admin.from('core_consents').insert(payload).select('id').single();
        consentId = ins.data?.id ?? null;
      }
      await admin.from('core_consent_log').insert({
        consent_id: consentId,
        organization_id: orgId,
        user_id: userId,
        purpose,
        action: body.granted ? 'granted' : 'revoked',
        channel: body.channel ? String(body.channel) : null,
        source: 'api',
      });
      await logCall(200);
      return json({ ok: true, id: consentId, granted: body.granted, api_version: apiVersion });
    }

    // ── 57. PRIVACY — GET /privacy → demandes de confidentialité (scope read) ──
    if (resource === 'privacy' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_privacy_requests')
        .select('id, request_type, subject_type, subject_id, requester_name, status, reason, created_at')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 57. PRIVACY — POST /privacy → créer une demande (scope write) ──
    if (resource === 'privacy' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const requestType = String(body.request_type || '').trim();
      if (!['access', 'export', 'rectification', 'deletion'].includes(requestType)) {
        await logCall(422);
        return json({ error: 'Validation : request_type invalide.' }, 422);
      }
      const { data, error } = await admin
        .from('core_privacy_requests')
        .insert({
          tenant_id: key.tenant_id,
          organization_id: orgId,
          request_type: requestType,
          subject_type: body.subject_type ? String(body.subject_type) : 'user',
          subject_id: body.subject_id != null ? String(body.subject_id) : null,
          requester_name: body.requester_name ? String(body.requester_name) : null,
          requester_email: body.requester_email ? String(body.requester_email) : null,
          status: 'pending',
          reason: body.reason ? String(body.reason) : null,
        })
        .select('id, status, created_at')
        .single();
      if (error) throw error;
      await logCall(201);
      return json({ data, api_version: apiVersion }, 201);
    }

    // ── 61. MODULE REGISTRY — GET /modules → registre fusionné (scope read) ──
    if (resource === 'modules' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_modules')
        .select('id, module_key, name, category, version, status, is_core, permissions, tools, entities, events, pages')
        .or(`organization_id.is.null,organization_id.eq.${orgId}`)
        .order('module_key', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 61. MODULE REGISTRY — POST /modules → activer/désactiver (scope write) ──
    if (resource === 'modules' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const moduleKey = String(body.module_key || '').trim();
      const status = body.status === 'enabled' ? 'enabled' : 'disabled';
      if (!moduleKey) {
        await logCall(422);
        return json({ error: 'Validation : module_key requis.' }, 422);
      }
      const { data: existing } = await admin
        .from('core_modules')
        .select('id')
        .eq('organization_id', orgId)
        .eq('module_key', moduleKey)
        .maybeSingle();
      if (existing?.id) {
        await admin.from('core_modules').update({ status, updated_at: new Date().toISOString() }).eq('id', existing.id);
      } else {
        await admin.from('core_modules').insert({
          tenant_id: key.tenant_id,
          organization_id: orgId,
          module_key: moduleKey,
          name: body.name ? String(body.name) : moduleKey,
          category: body.category ? String(body.category) : 'Autre',
          version: body.version ? String(body.version) : '1.0',
          status,
          is_core: false,
          is_optional: true,
          permissions: Array.isArray(body.permissions) ? body.permissions : [],
          tools: Array.isArray(body.tools) ? body.tools : [],
          entities: Array.isArray(body.entities) ? body.entities : [],
          events: Array.isArray(body.events) ? body.events : [],
          pages: Array.isArray(body.pages) ? body.pages : [],
          workflows: [],
          settings: [],
          installed_at: new Date().toISOString(),
        });
      }
      await logCall(200);
      return json({ ok: true, module_key: moduleKey, status, api_version: apiVersion });
    }

    // ── 62. FEATURE FLAGS — GET /flags → flags (scope read) ──
    if (resource === 'flags' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_feature_flags')
        .select('id, flag_key, label, description, enabled, rollout_percentage, scope')
        .or(`organization_id.is.null,organization_id.eq.${orgId}`)
        .order('flag_key', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 62. FEATURE FLAGS — POST /flags → activer/configurer (scope write) ──
    if (resource === 'flags' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const flagKey = String(body.flag_key || '').trim();
      if (!flagKey) {
        await logCall(422);
        return json({ error: 'Validation : flag_key requis.' }, 422);
      }
      const enabled = body.enabled !== undefined ? !!body.enabled : true;
      const rollout = Number.isFinite(Number(body.rollout_percentage)) ? Number(body.rollout_percentage) : 100;
      const { data: existing } = await admin
        .from('core_feature_flags')
        .select('id')
        .eq('organization_id', orgId)
        .eq('flag_key', flagKey)
        .maybeSingle();
      const payload = {
        tenant_id: key.tenant_id,
        organization_id: orgId,
        flag_key: flagKey,
        label: body.label ? String(body.label) : flagKey,
        description: body.description ? String(body.description) : null,
        enabled,
        rollout_percentage: rollout,
        scope: 'organization',
        updated_at: new Date().toISOString(),
      };
      if (existing?.id) {
        await admin.from('core_feature_flags').update(payload).eq('id', existing.id);
      } else {
        await admin.from('core_feature_flags').insert(payload);
      }
      await logCall(200);
      return json({ ok: true, flag_key: flagKey, enabled, api_version: apiVersion });
    }

    // ── 63. API VERSIONING — GET /versions → versions publiées (scope read) ──
    if (resource === 'versions' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_api_versions')
        .select('id, version, label, status, release_notes, is_default, deprecated_at, sunset_at, created_at')
        .order('version', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 64. RATE LIMITING — GET /rate-limits → politiques fusionnées (scope read) ──
    if (resource === 'rate-limits' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_rate_limit_policies')
        .select('id, scope, subject_type, subject_key, label, limit_per_min, window_seconds, burst, is_default, enabled, organization_id')
        .or(`organization_id.is.null,organization_id.eq.${orgId}`)
        .order('scope', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 64. RATE LIMITING — POST /rate-limits → définir une politique (scope write) ──
    if (resource === 'rate-limits' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const scope = String(body.scope || '').trim();
      const subjectType = String(body.subject_type || '').trim();
      const limitPerMin = Number(body.limit_per_min || 0);
      if (!scope || !subjectType || !(limitPerMin > 0)) {
        await logCall(422);
        return json({ error: 'Validation : scope, subject_type et limit_per_min (> 0) sont requis.' }, 422);
      }
      const { data: existing } = await admin
        .from('core_rate_limit_policies')
        .select('id')
        .eq('organization_id', orgId)
        .eq('scope', scope)
        .eq('subject_type', subjectType)
        .maybeSingle();
      const payload = {
        tenant_id: key.tenant_id,
        organization_id: orgId,
        scope,
        subject_type: subjectType,
        label: body.label ? String(body.label) : `${scope} · ${subjectType}`,
        limit_per_min: limitPerMin,
        window_seconds: body.window_seconds ? Number(body.window_seconds) : 60,
        burst: body.burst ? Number(body.burst) : 0,
        is_default: false,
        enabled: true,
        updated_at: new Date().toISOString(),
      };
      if (existing?.id) {
        const { error } = await admin.from('core_rate_limit_policies').update(payload).eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await admin.from('core_rate_limit_policies').insert(payload);
        if (error) throw error;
      }
      await logCall(200);
      return json({ ok: true, scope, subject_type: subjectType, limit_per_min: limitPerMin, api_version: apiVersion });
    }

    // ── 65. CACHE — GET /cache → entrées tenant-aware (scope read) ──
    if (resource === 'cache' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_cache_entries')
        .select('id, cache_key, scope, ttl_seconds, expires_at, tags, is_private, hit_count')
        .eq('organization_id', orgId)
        .order('updated_at', { ascending: false })
        .limit(100);
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 65. CACHE — POST /cache → écrire une entrée (scope write, refus des scopes interdits) ──
    if (resource === 'cache' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const rawKey = String(body.key || body.cache_key || '').trim();
      const scope = String(body.scope || 'catalog');
      if (!rawKey) {
        await logCall(422);
        return json({ error: 'Validation : key est requis.' }, 422);
      }
      const forbidden = ['availability', 'permissions', 'private_sensitive'];
      if (forbidden.includes(scope)) {
        await logCall(422);
        return json({ error: `Le scope « ${scope} » ne doit jamais être mis en cache.` }, 422);
      }
      const ttl = Number(body.ttl_seconds || 300);
      const fullKey = `org:${orgId}:${rawKey}`;
      const { data: existing } = await admin
        .from('core_cache_entries')
        .select('id')
        .eq('organization_id', orgId)
        .eq('cache_key', fullKey)
        .maybeSingle();
      const payload = {
        tenant_id: key.tenant_id,
        organization_id: orgId,
        cache_key: fullKey,
        scope,
        value: (body.value && typeof body.value === 'object') ? body.value : null,
        ttl_seconds: ttl,
        expires_at: new Date(Date.now() + ttl * 1000).toISOString(),
        tags: Array.isArray(body.tags) ? body.tags : [],
        is_private: !!body.is_private,
        cacheable: true,
        updated_at: new Date().toISOString(),
      };
      if (existing?.id) {
        const { error } = await admin.from('core_cache_entries').update(payload).eq('id', existing.id);
        if (error) throw error;
      } else {
        const { error } = await admin.from('core_cache_entries').insert(payload);
        if (error) throw error;
      }
      await logCall(200);
      return json({ ok: true, cache_key: fullKey, scope, ttl_seconds: ttl, api_version: apiVersion });
    }

    // ── 66. PERFORMANCE — GET /performance → cibles de montée en charge (scope read) ──
    if (resource === 'performance' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_performance_targets')
        .select('metric_key, label, category, unit, target_value, horizon, notes')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 67. OBSERVABILITY — GET /observability → métriques + traces (scope read) ──
    if (resource === 'observability' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data: metrics } = await admin
        .from('core_observability_metrics')
        .select('metric_key, label, category, scope, value, unit, severity, recorded_at')
        .eq('organization_id', orgId)
        .order('category', { ascending: true });
      const { data: traces } = await admin
        .from('core_traces')
        .select('trace_id, name, kind, status, duration_ms, span_count, error, started_at')
        .eq('organization_id', orgId)
        .order('started_at', { ascending: false })
        .limit(50);
      const list = (traces || []) as Record<string, unknown>[];
      await logCall(200);
      return json({
        metrics: metrics || [],
        traces: list,
        error_traces: list.filter((t) => t.status === 'error').length,
        api_version: apiVersion,
      });
    }

    // ── 67. OBSERVABILITY — POST /observability → enregistrer une métrique (scope write) ──
    if (resource === 'observability' && req.method === 'POST') {
      if (!hasScope(scopesOf(key.scopes), 'write')) {
        await logCall(403);
        return json({ error: 'Scope write requis.' }, 403);
      }
      const body = await readJson(req);
      const metricKey = String(body.metric_key || '').trim();
      if (!metricKey) {
        await logCall(422);
        return json({ error: 'Validation : metric_key est requis.' }, 422);
      }
      const { data, error } = await admin
        .from('core_observability_metrics')
        .insert({
          tenant_id: key.tenant_id,
          organization_id: orgId,
          metric_key: metricKey,
          label: body.label ? String(body.label) : metricKey,
          category: body.category ? String(body.category) : 'Système',
          scope: body.scope ? String(body.scope) : null,
          value: Number(body.value || 0),
          unit: body.unit ? String(body.unit) : null,
          severity: body.severity ? String(body.severity) : 'info',
        })
        .select('id, metric_key, value')
        .single();
      if (error) throw error;
      await logCall(201);
      return json({ data, api_version: apiVersion }, 201);
    }

    // ── 68. BACKUP — GET /backups → historique des sauvegardes (scope read) ──
    if (resource === 'backups' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_backups')
        .select('backup_key, kind, scope, status, size_bytes, tables_count, restore_point, started_at, finished_at')
        .eq('organization_id', orgId)
        .order('started_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 69. INTEGRITY — GET /integrity → contrôles d'intégrité (scope read) ──
    if (resource === 'integrity' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_integrity_checks')
        .select('check_key, label, category, target_table, rule_type, severity, status, message, last_run_at')
        .order('check_key', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 70. TRANSACTIONS — GET /transactions → journal des transactions (scope read) ──
    if (resource === 'transactions' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_transaction_log')
        .select('tx_id, name, steps, step_count, status, error, duration_ms, started_at, finished_at')
        .eq('organization_id', orgId)
        .order('started_at', { ascending: false })
        .limit(50);
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 71. MIGRATIONS — GET /migrations → schéma versionné (scope read) ──
    if (resource === 'migrations' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_migrations')
        .select('version, name, checksum, status, description, applied_at, applied_by')
        .order('version', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 72. SEED — GET /seed → données par défaut du socle (scope read) ──
    if (resource === 'seed' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_seed_registry')
        .select('seed_key, category, label, description, status, item_count, version, applied_at')
        .order('category', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 73. SCHEMA — GET /schema → architecture des tables (scope read) ──
    if (resource === 'schema' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_schema_registry')
        .select('entity_key, table_name, module, is_core, description, columns, relations')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 74. BOUNDARIES — GET /boundaries → frontières Core / modules (scope read) ──
    if (resource === 'boundaries' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_boundaries')
        .select('capability, area, ownership, module_key, description, rationale, is_core_foundation')
        .order('ownership', { ascending: true })
        .order('sort_order', { ascending: true });
      if (error) throw error;
      const list = (data || []) as Record<string, unknown>[];
      await logCall(200);
      return json({
        data: list,
        count: list.length,
        core_foundations: list.filter((b) => b.ownership === 'core').length,
        module_domains: list.filter((b) => b.ownership === 'module').length,
        api_version: apiVersion,
      });
    }

    // ── 76/77. SCENARIOS — GET /scenarios → scénarios entrepreneur / client (scope read) ──
    if (resource === 'scenarios' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const side = url.searchParams.get('side');
      let query = admin
        .from('core_scenarios')
        .select('scenario_key, side, label, business_type, summary, core_foundation, modules, example_questions, tool_chain')
        .order('sort_order', { ascending: true });
      if (side) query = query.eq('side', side);
      const { data, error } = await query;
      if (error) throw error;
      await logCall(200);
      return json({ data: data || [], count: (data || []).length, api_version: apiVersion });
    }

    // ── 78/79. AI SECURITY — GET /ai/security → politiques + décisions (scope read) ──
    if (resource === 'ai' && sub === 'security' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data: policies } = await admin
        .from('core_ai_gateway_policies')
        .select('policy_key, label, stage, kind, enforced, description')
        .order('stage', { ascending: true })
        .order('sort_order', { ascending: true });
      const { data: events } = await admin
        .from('core_ai_security_events')
        .select('id, tool_key, decision, reason, stage, created_at')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false })
        .limit(100);
      const list = (events || []) as Record<string, unknown>[];
      await logCall(200);
      return json({
        policies: policies || [],
        events: list,
        allowed: list.filter((e) => e.decision === 'allow').length,
        denied: list.filter((e) => e.decision === 'deny').length,
        api_version: apiVersion,
      });
    }

    // ── 80. FOUNDATION — GET /foundation → systèmes fondamentaux + état réel (scope read) ──
    if (resource === 'foundation' && req.method === 'GET') {
      if (!hasScope(scopesOf(key.scopes), 'read')) {
        await logCall(403);
        return json({ error: 'Scope read requis.' }, 403);
      }
      const { data, error } = await admin
        .from('core_foundation_registry')
        .select('foundation_key, label, category, icon, source_table, description, status')
        .order('sort_order', { ascending: true });
      if (error) throw error;
      const foundations = (data || []) as Record<string, unknown>[];
      let healthy = 0;
      for (const f of foundations) {
        const table = f.source_table ? String(f.source_table) : null;
        if (!table) continue;
        try {
          const { error: cntErr } = await admin.from(table).select('*', { count: 'exact', head: true });
          if (!cntErr) { f.healthy = true; healthy += 1; } else { f.healthy = false; }
        } catch {
          f.healthy = false;
        }
      }
      await logCall(200);
      return json({ data: foundations, count: foundations.length, healthy, api_version: apiVersion });
    }

    await logCall(404);
    return json({ error: `Ressource inconnue : ${resource}` }, 404);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur serveur.';
    try {
      await logCall(500);
    } catch {
      /* ignore */
    }
    return json({ error: message }, 500);
  }
});
