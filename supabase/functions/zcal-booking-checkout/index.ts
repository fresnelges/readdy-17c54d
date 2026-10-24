import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// zcal-booking-checkout — paiement Mobile Money d'un rendez-vous ZCalendar.
// Le créneau n'est BLOQUÉ qu'après encaissement : le rendez-vous reste en
// « pending_payment » et n'est confirmé que par le webhook feexpay-callback.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const FEEXPAY_MIN_AMOUNT = 100;
const FEEXPAY_MAX_AMOUNT = 2000000;
const FEEXPAY_CURRENCY = 'XOF';
const LIVE_API_URL = 'https://api-v2.feexpay.me';
const HOLD_MINUTES = 15;

const CALLING_CODES: Record<string, string> = { BJ: '229', TG: '228', CI: '225', SN: '221', BF: '226', CG: '242' };
const COUNTRY_CURRENCIES: Record<string, string> = { BJ: 'XOF', TG: 'XOF', CI: 'XOF', SN: 'XOF', BF: 'XOF', CG: 'XAF' };

const DEFAULT_XOF_RATES: Record<string, number> = {
  XOF: 1, XAF: 1, MAD: 61, DHS: 61, EUR: 655.957, USD: 600, GBP: 780, CHF: 740,
  CAD: 440, AUD: 400, DZD: 4.5, TND: 195, EGP: 12, GNF: 0.07, CDF: 0.21, MRU: 15.3,
  AED: 163, SAR: 160, QAR: 165, TRY: 17, NGN: 0.4, GHS: 40, KES: 4.6, ZAR: 33,
  JPY: 4, CNY: 83, INR: 7.2, BRL: 110, MXN: 31,
};

function safeString(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  return String(value).trim();
}

function toNumber(value: unknown): number {
  const n = Number(String(value ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function normalizeBaseUrl(raw: unknown): string {
  const value = safeString(raw);
  if (!value) return LIVE_API_URL;
  return value
    .replace(/sandbox-api-v2\.feexpay\.me/gi, 'api-v2.feexpay.me')
    .replace(/sandbox\.feexpay\.me/gi, 'api-v2.feexpay.me')
    .replace(/\/+$/, '');
}

function resolveGatewayCurrency(country: string): string {
  return COUNTRY_CURRENCIES[country] || FEEXPAY_CURRENCY;
}

function resolveXofRate(currency: string, config: Record<string, unknown>): number {
  const code = currency.toUpperCase();
  const rates = (config?.xof_rates || {}) as Record<string, unknown>;
  const mapRate = toNumber(rates[code]);
  if (mapRate > 0) return mapRate;
  if (toNumber(config?.xof_rate) > 0) return toNumber(config.xof_rate);
  const fallback = DEFAULT_XOF_RATES[code];
  return Number(fallback) > 0 ? Number(fallback) : 1;
}

function normalizePhone(raw: unknown, country: string): string {
  let digits = safeString(raw).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  const cc = CALLING_CODES[country] || '';
  if (cc && !digits.startsWith(cc)) digits = `${cc}${digits}`;
  return digits;
}

function toTime(value: unknown): string {
  const raw = safeString(value);
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

function overlaps(aStart: string, aDuration: number, bStart: string, bDuration: number): boolean {
  const toMin = (t: string) => {
    const parts = String(t).split(':');
    const h = Number(parts[0]) || 0;
    const m = Number(parts[1]) || 0;
    return h * 60 + m;
  };
  const a1 = toMin(aStart);
  const a2 = a1 + aDuration;
  const b1 = toMin(bStart);
  const b2 = b1 + bDuration;
  return a1 < b2 && a2 > b1;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceKey) return json({ error: 'Configuration serveur manquante.' }, 500);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return json({ error: 'Corps de requête invalide.' }, 400);

    const serviceId = Number(body.serviceId);
    const date = safeString(body.date);
    const time = toTime(body.time);
    const fullname = safeString(body.fullname).slice(0, 150);
    const email = safeString(body.email).slice(0, 150);
    const phone = safeString(body.phone).slice(0, 40);
    const message = safeString(body.message).slice(0, 500);

    if (!Number.isFinite(serviceId) || serviceId <= 0) return json({ error: 'Service invalide.' }, 400);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ error: 'Date invalide.' }, 400);
    if (!time) return json({ error: 'Créneau invalide.' }, 400);
    if (!fullname) return json({ error: 'Le nom est requis.' }, 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Email invalide.' }, 400);
    if (date < new Date().toISOString().slice(0, 10)) return json({ error: 'Cette date est déjà passée.' }, 400);

    const { data: service } = await admin
      .from('booking_services')
      .select('id, owner, service_name, duration, statut, price, currency')
      .eq('id', serviceId)
      .maybeSingle();

    if (!service || Number(service.statut) !== 1) {
      return json({ error: 'Service introuvable ou désactivé.' }, 404);
    }

    const ownerId = Number(service.owner) || 0;
    const duration = Number(service.duration) || 30;
    if (ownerId <= 0) return json({ error: 'Prestataire introuvable.' }, 404);

    const { data: owner } = await admin
      .from('users')
      .select('monaie, nomcommerce, name, email')
      .eq('id', ownerId)
      .maybeSingle();
    const ownerCurrency = safeString((owner as Record<string, unknown> | null)?.monaie, 'MAD') || 'MAD';
    const price = toNumber(service.price);
    const appointmentCurrency = safeString(service.currency) || ownerCurrency;

    const { data: sameDay } = await admin
      .from('booking_appointments')
      .select('id, time, status, payment_status, created_at')
      .eq('service_id', serviceId)
      .eq('date', date);

    const holdLimit = Date.now() - HOLD_MINUTES * 60 * 1000;
    const conflict = ((sameDay || []) as Record<string, unknown>[]).some((row) => {
      const status = safeString(row.status).toLowerCase();
      if (status === 'cancelled') return false;
      const paymentStatus = safeString(row.payment_status).toLowerCase();
      const isUnpaid = paymentStatus === 'unpaid' || paymentStatus === 'pending';
      if (isUnpaid) {
        const created = new Date(safeString(row.created_at)).getTime();
        if (!created || created < holdLimit) return false;
      }
      return overlaps(time, duration, toTime(row.time), duration);
    });
    if (conflict) {
      return json({ error: 'Ce créneau vient d’être réservé. Merci d’en choisir un autre.', reason: 'slot_taken' }, 409);
    }

    if (price <= 0) {
      const { data: created, error: createErr } = await admin
        .from('booking_appointments')
        .insert({
          service_id: serviceId,
          fullname,
          email,
          phone,
          message,
          date,
          time,
          status: 'confirmed',
          amount: 0,
          currency: appointmentCurrency,
          payment_status: 'not_required',
          created_at: new Date().toISOString(),
        })
        .select('id')
        .maybeSingle();
      if (createErr) return json({ error: createErr.message }, 500);
      return json({ free: true, appointmentId: Number(created?.id) || 0, amount: 0, currency: appointmentCurrency });
    }

    const { data: provider } = await admin
      .from('payment_providers')
      .select('enabled, public_key, config')
      .eq('provider', 'feexpay')
      .maybeSingle();

    if (!provider || provider.enabled === false) {
      return json({ error: "Le paiement Mobile Money n'est pas activé par la plateforme." }, 400);
    }

    const config = (provider.config || {}) as Record<string, unknown>;
    const shopId = safeString(provider.public_key);
    const apiKey = safeString(config.api_key);
    const apiUrl = normalizeBaseUrl(config.api_url);
    if (!shopId || !apiKey) {
      return json({ error: 'Identifiants FeexPay incomplets côté plateforme.' }, 400);
    }

    const { data: settings } = await admin
      .from('platform_payment_settings')
      .select('scope, commission_percent')
      .eq('id', 1)
      .maybeSingle();
    const scope = settings?.scope === 'all' ? 'all' : 'subscriptions';

    let commissionPercent = toNumber(settings?.commission_percent) || 6;
    let merchantEnabled = scope === 'all';
    if (scope !== 'all') {
      const { data: access } = await admin
        .from('merchant_payment_access')
        .select('enabled, commission_percent')
        .eq('commerce_id', ownerId)
        .maybeSingle();
      merchantEnabled = access?.enabled === true;
      if (merchantEnabled && toNumber(access?.commission_percent) > 0) {
        commissionPercent = toNumber((access as Record<string, unknown>).commission_percent);
      }
    }
    if (!merchantEnabled) {
      // Le commerce n'encaisse pas encore en ligne : on n'empêche PAS la
      // réservation. Le créneau est confirmé normalement et le règlement se
      // fait sur place, exactement comme avant l'arrivée du paiement.
      const { data: offline, error: offlineErr } = await admin
        .from('booking_appointments')
        .insert({
          service_id: serviceId,
          fullname,
          email,
          phone,
          message,
          date,
          time,
          status: 'confirmed',
          amount: price,
          currency: appointmentCurrency,
          payment_status: 'unpaid',
          created_at: new Date().toISOString(),
        })
        .select('id')
        .maybeSingle();
      if (offlineErr) return json({ error: offlineErr.message }, 500);
      return json({
        free: true,
        offlinePayment: true,
        appointmentId: Number(offline?.id) || 0,
        amount: price,
        currency: appointmentCurrency,
      });
    }

    const { data: appt, error: apptErr } = await admin
      .from('booking_appointments')
      .insert({
        service_id: serviceId,
        fullname,
        email,
        phone,
        message,
        date,
        time,
        status: 'pending_payment',
        amount: price,
        currency: appointmentCurrency,
        payment_status: 'pending',
        created_at: new Date().toISOString(),
      })
      .select('id')
      .maybeSingle();
    if (apptErr) return json({ error: apptErr.message }, 500);
    const appointmentId = Number(appt?.id) || 0;
    if (!appointmentId) return json({ error: 'Réservation non enregistrée.' }, 500);

    const country = safeString(body.country).toUpperCase() || safeString(config.country).toUpperCase();
    const gatewayCurrency = resolveGatewayCurrency(country);
    const rate = resolveXofRate(appointmentCurrency, config);
    const gatewayAmount = appointmentCurrency.toUpperCase() === gatewayCurrency
      ? Math.round(price)
      : Math.round(price * rate);

    if (gatewayAmount < FEEXPAY_MIN_AMOUNT) {
      await admin.from('booking_appointments').delete().eq('id', appointmentId);
      return json({ error: `Montant trop faible : minimum ${FEEXPAY_MIN_AMOUNT} ${gatewayCurrency}.` }, 400);
    }
    if (gatewayAmount > FEEXPAY_MAX_AMOUNT) {
      await admin.from('booking_appointments').delete().eq('id', appointmentId);
      return json({ error: `Montant trop élevé : maximum ${FEEXPAY_MAX_AMOUNT} ${gatewayCurrency}.` }, 400);
    }

    const network = safeString(body.network) || safeString(config.network);
    const mobilePhone = normalizePhone(body.phoneNumber || phone, country);
    if (!network) {
      await admin.from('booking_appointments').delete().eq('id', appointmentId);
      return json({ error: 'Choisissez votre opérateur Mobile Money.' }, 400);
    }
    if (mobilePhone.length < 8) {
      await admin.from('booking_appointments').delete().eq('id', appointmentId);
      return json({ error: 'Numéro Mobile Money invalide.' }, 400);
    }

    const reference = `BOOK-${appointmentId}-${Date.now()}`;
    const callbackUrl = `${supabaseUrl}/functions/v1/feexpay-callback`;
    const nameParts = fullname.split(' ');
    const firstName = nameParts[0] || 'Client';
    const lastName = nameParts.slice(1).join(' ') || 'Zifek';

    const payload = {
      shop: shopId,
      amount: gatewayAmount,
      first_name: firstName,
      last_name: lastName,
      description: `Réservation ${safeString(service.service_name, 'ZCalendar')} — ${date} ${time}`.slice(0, 120),
      callback_info: reference,
      callback_url: callbackUrl,
      phoneNumber: mobilePhone,
    };

    const endpoint = `${apiUrl}/api/transactions/public/requesttopay/${network.replace(/^\/+/, '')}`;

    let response: Response;
    let text = '';
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(payload),
      });
      text = await response.text();
    } catch (e) {
      await admin.from('booking_appointments').delete().eq('id', appointmentId);
      return json({ error: `Impossible de joindre FeexPay. ${e instanceof Error ? e.message : ''}`.trim() }, 502);
    }

    let parsed: Record<string, unknown> | null = null;
    try { parsed = text ? JSON.parse(text) as Record<string, unknown> : null; } catch { parsed = null; }

    if (!response.ok) {
      const detail = safeString(parsed?.message) || safeString(parsed?.detail) || text || 'Échec de la demande de paiement.';
      await admin.from('booking_appointments').delete().eq('id', appointmentId);
      try {
        await admin.from('payment_attempt_logs').insert({
          provider: 'feexpay',
          flow: 'booking',
          status: 'failed',
          amount: price,
          currency: appointmentCurrency,
          gateway_amount: gatewayAmount,
          gateway_currency: gatewayCurrency,
          operator: network,
          country,
          http_status: response.status,
          endpoint,
          reference,
          error_message: detail.slice(0, 1200),
          raw_response: text.slice(0, 4000),
          created_at: new Date().toISOString(),
        });
      } catch { /* journal best-effort */ }
      return json({ error: detail }, 400);
    }

    const nested = (parsed?.data && typeof parsed.data === 'object' ? parsed.data : {}) as Record<string, unknown>;
    const feexReference = safeString(parsed?.reference) || safeString(nested.reference) || reference;
    const commissionAmount = Math.round(price * commissionPercent) / 100;
    const today = new Date().toISOString().slice(0, 10);

    try {
      await admin.from('zifek_payments').insert({
        user_id: ownerId,
        amount: price,
        currency: appointmentCurrency,
        method: 'booking_feexpay',
        period_months: 1,
        datedebut: today,
        datefin: today,
        status: 'pending',
        reference: feexReference,
        payload: JSON.stringify({
          kind: 'booking',
          appointment_id: appointmentId,
          service_id: serviceId,
          customer_name: fullname,
          customer_email: email,
          gateway_amount: gatewayAmount,
          gateway_currency: gatewayCurrency,
          commission_percent: commissionPercent,
          commission_amount: commissionAmount,
          network,
          country,
        }),
        created_at: new Date().toISOString(),
      });
      await admin.from('booking_appointments').update({ payment_reference: feexReference }).eq('id', appointmentId);
    } catch (e) {
      console.error('[zcal-booking-checkout] insert payment', e);
    }

    return json({
      pending: true,
      appointmentId,
      reference: feexReference,
      amount: price,
      currency: appointmentCurrency,
      gatewayAmount,
      gatewayCurrency,
      instructions: 'Une demande de paiement a été envoyée sur votre téléphone. Validez-la pour bloquer votre créneau.',
    });
  } catch (err) {
    console.error('[zcal-booking-checkout]', err);
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});
