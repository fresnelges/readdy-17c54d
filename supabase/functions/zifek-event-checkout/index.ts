import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// zifek-event-checkout — inscription à un événement d'un commerce.
// Réservation sans paiement, ou paiement Mobile Money confirmé par le webhook
// FeexPay (références « EVT-<id>-… »).

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const FEEXPAY_MIN_AMOUNT = 100;
const FEEXPAY_MAX_AMOUNT = 2000000;
const LIVE_API_URL = 'https://api-v2.feexpay.me';

const CALLING_CODES = { BJ: '229', TG: '228', CI: '225', SN: '221', BF: '226', CG: '242' };
const COUNTRY_CURRENCIES = { BJ: 'XOF', TG: 'XOF', CI: 'XOF', SN: 'XOF', BF: 'XOF', CG: 'XAF' };

const DEFAULT_XOF_RATES = {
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
  return (COUNTRY_CURRENCIES as Record<string, string>)[country] || 'XOF';
}

function resolveXofRate(currency: string, config: Record<string, unknown>): number {
  const code = currency.toUpperCase();
  const rates = (config?.xof_rates || {}) as Record<string, unknown>;
  const mapRate = toNumber(rates[code]);
  if (mapRate > 0) return mapRate;
  if (toNumber(config?.xof_rate) > 0) return toNumber(config.xof_rate);
  const fallback = (DEFAULT_XOF_RATES as Record<string, number>)[code];
  return Number(fallback) > 0 ? Number(fallback) : 1;
}

function normalizePhone(raw: unknown, country: string): string {
  let digits = safeString(raw).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  const cc = (CALLING_CODES as Record<string, string>)[country] || '';
  if (cc && !digits.startsWith(cc)) digits = `${cc}${digits}`;
  return digits;
}

interface RegistrationRow {
  seats: number | null;
  status: string | null;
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

    const eventId = Number(body.eventId);
    const fullname = safeString(body.fullname).slice(0, 150);
    const email = safeString(body.email).slice(0, 150);
    const phone = safeString(body.phone).slice(0, 40);
    const note = safeString(body.note).slice(0, 500);
    const seats = Math.max(1, Math.min(20, Number(body.seats) || 1));
    const payOnline = body.payOnline === true;

    if (!Number.isFinite(eventId) || eventId <= 0) return json({ error: 'Événement invalide.' }, 400);
    if (!fullname) return json({ error: 'Le nom est requis.' }, 400);
    if (!email && !phone) return json({ error: 'Un email ou un téléphone est nécessaire.' }, 400);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Email invalide.' }, 400);

    const { data: event } = await admin
      .from('events')
      .select('id, title, id_user, status, capacity, registration_open, price, currency, start_datetime')
      .eq('id', eventId)
      .maybeSingle();

    if (!event) return json({ error: 'Événement introuvable.' }, 404);
    if (event.status != null && Number(event.status) !== 1) {
      return json({ error: "Cet événement n'est pas publié." }, 400);
    }
    if (event.registration_open === false) {
      return json({ error: 'Les inscriptions à cet événement sont fermées.' }, 400);
    }

    const merchantId = Number(event.id_user) || 0;
    const currency = safeString(event.currency, 'EUR') || 'EUR';
    const unitPrice = toNumber(event.price);
    const total = unitPrice > 0 ? Math.round(unitPrice * seats * 100) / 100 : 0;

    if (event.capacity != null) {
      const { data: rows } = await admin
        .from('event_registrations')
        .select('seats, status')
        .eq('event_id', eventId);
      const booked = ((rows || []) as RegistrationRow[])
        .filter((r) => safeString(r.status || 'confirmed').toLowerCase() !== 'cancelled')
        .reduce((sum: number, r: RegistrationRow) => sum + (Number(r.seats) || 1), 0);
      if (booked + seats > Number(event.capacity)) {
        const left = Math.max(0, Number(event.capacity) - booked);
        return json({
          error: left > 0
            ? `Il ne reste que ${left} place${left > 1 ? 's' : ''} disponible${left > 1 ? 's' : ''}.`
            : 'Cet événement est complet.',
        }, 409);
      }
    }

    const baseRegistration = {
      event_id: eventId,
      merchant_id: merchantId ? String(merchantId) : null,
      fullname,
      email: email || null,
      phone: phone || null,
      seats,
      note: note || null,
    };

    if (!payOnline || total <= 0) {
      const { data: created, error: insertErr } = await admin
        .from('event_registrations')
        .insert({
          ...baseRegistration,
          status: 'confirmed',
          amount: total > 0 ? total : 0,
          currency,
          payment_status: total > 0 ? 'unpaid' : 'free',
        })
        .select('id')
        .maybeSingle();
      if (insertErr) return json({ error: insertErr.message }, 500);
      return json({
        ok: true,
        free: total <= 0,
        offline: total > 0,
        registrationId: Number(created?.id) || 0,
        amount: total,
        currency,
      });
    }

    const { data: provider } = await admin
      .from('payment_providers')
      .select('enabled, public_key, config')
      .eq('provider', 'feexpay')
      .maybeSingle();

    const fallbackOffline = async (): Promise<Response> => {
      const { data: created, error: insertErr } = await admin
        .from('event_registrations')
        .insert({
          ...baseRegistration,
          status: 'confirmed',
          amount: total,
          currency,
          payment_status: 'unpaid',
        })
        .select('id')
        .maybeSingle();
      if (insertErr) return json({ error: insertErr.message }, 500);
      return json({
        ok: true,
        offline: true,
        registrationId: Number(created?.id) || 0,
        amount: total,
        currency,
        instructions: 'Inscription confirmée — le paiement se fait sur place.',
      });
    };

    if (!provider || provider.enabled === false) return await fallbackOffline();

    const { data: settings } = await admin
      .from('platform_payment_settings')
      .select('scope, commission_percent')
      .eq('id', 1)
      .maybeSingle();
    const scopeAll = settings?.scope === 'all';

    let commissionPercent = toNumber(settings?.commission_percent) || 6;
    let allowed = scopeAll;
    if (!scopeAll && merchantId > 0) {
      const { data: access } = await admin
        .from('merchant_payment_access')
        .select('enabled, commission_percent, payment_methods')
        .eq('commerce_id', merchantId)
        .maybeSingle();
      allowed = access?.enabled === true;
      if (allowed && toNumber(access?.commission_percent) > 0) {
        commissionPercent = toNumber((access as Record<string, unknown>).commission_percent);
      }
      const methods = (access as Record<string, unknown> | null)?.payment_methods;
      if (allowed && Array.isArray(methods)) {
        const list = methods.map((m) => String(m));
        if (list.length > 0 && !list.includes('feexpay')) allowed = false;
      }
    }
    if (!allowed) return await fallbackOffline();

    const config = ((provider.config || {}) as Record<string, unknown>);
    const shopId = safeString(provider.public_key);
    const apiKey = safeString(config.api_key);
    const apiUrl = normalizeBaseUrl(config.api_url);
    if (!shopId || !apiKey) return await fallbackOffline();

    const country = safeString(body.country).toUpperCase() || safeString(config.country).toUpperCase();
    const gatewayCurrency = resolveGatewayCurrency(country);
    const rate = resolveXofRate(currency, config);
    const gatewayAmount = currency.toUpperCase() === gatewayCurrency
      ? Math.round(total)
      : Math.round(total * rate);

    const network = safeString(body.network) || safeString(config.network);
    const mobilePhone = normalizePhone(body.phoneNumber || phone, country);

    if (gatewayAmount < FEEXPAY_MIN_AMOUNT) {
      return json({ error: `Montant trop faible pour un paiement en ligne : minimum ${FEEXPAY_MIN_AMOUNT} ${gatewayCurrency}. Réservez sans payer.` }, 400);
    }
    if (gatewayAmount > FEEXPAY_MAX_AMOUNT) {
      return json({ error: `Montant trop élevé pour un paiement en ligne : maximum ${FEEXPAY_MAX_AMOUNT} ${gatewayCurrency}.` }, 400);
    }
    if (!network) return json({ error: 'Choisissez votre opérateur Mobile Money.' }, 400);
    if (mobilePhone.length < 8) return json({ error: 'Numéro Mobile Money invalide.' }, 400);

    const { data: created, error: insertErr } = await admin
      .from('event_registrations')
      .insert({
        ...baseRegistration,
        status: 'pending_payment',
        amount: total,
        currency,
        payment_status: 'pending',
      })
      .select('id')
      .maybeSingle();
    if (insertErr) return json({ error: insertErr.message }, 500);
    const registrationId = Number(created?.id) || 0;
    if (!registrationId) return json({ error: 'Inscription non enregistrée.' }, 500);

    const reference = `EVT-${registrationId}-${Date.now()}`;
    const callbackUrl = `${supabaseUrl}/functions/v1/feexpay-callback`;
    const nameParts = fullname.split(' ');
    const firstName = nameParts[0] || 'Client';
    const lastName = nameParts.slice(1).join(' ') || 'Zifek';

    const payload = {
      shop: shopId,
      amount: gatewayAmount,
      first_name: firstName,
      last_name: lastName,
      description: `Inscription ${safeString(event.title, 'Événement')}`.slice(0, 120),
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
      await admin.from('event_registrations').delete().eq('id', registrationId);
      return json({ error: `Impossible de joindre le service de paiement. ${e instanceof Error ? e.message : ''}`.trim() }, 502);
    }

    let parsed: Record<string, unknown> | null = null;
    try { parsed = text ? JSON.parse(text) as Record<string, unknown> : null; } catch { parsed = null; }

    if (!response.ok) {
      const detail = safeString(parsed?.message) || safeString(parsed?.detail) || text || 'Échec de la demande de paiement.';
      await admin.from('event_registrations').delete().eq('id', registrationId);
      try {
        await admin.from('payment_attempt_logs').insert({
          provider: 'feexpay',
          flow: 'event',
          status: 'failed',
          amount: total,
          currency,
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
    const gatewayReference = safeString(parsed?.reference) || safeString(nested.reference) || reference;
    const commissionAmount = Math.round(total * commissionPercent) / 100;
    const today = new Date().toISOString().slice(0, 10);

    try {
      await admin.from('zifek_payments').insert({
        user_id: merchantId || null,
        amount: total,
        currency,
        method: 'event_feexpay',
        period_months: 1,
        datedebut: today,
        datefin: today,
        status: 'pending',
        reference: gatewayReference,
        payload: JSON.stringify({
          kind: 'event',
          registration_id: registrationId,
          event_id: eventId,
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
      await admin
        .from('event_registrations')
        .update({ payment_provider: 'feexpay', payment_reference: gatewayReference })
        .eq('id', registrationId);
    } catch (e) {
      console.error('[zifek-event-checkout] insert payment', e);
    }

    return json({
      ok: true,
      pending: true,
      registrationId,
      reference: gatewayReference,
      amount: total,
      currency,
      instructions: 'Une demande de paiement a été envoyée sur votre téléphone. Validez-la pour confirmer votre place.',
    });
  } catch (err) {
    console.error('[zifek-event-checkout]', err);
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});
