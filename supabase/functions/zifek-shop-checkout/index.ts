import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// zifek-shop-checkout — paiement en ligne d'une commande de boutique.
// La portée (scope) et l'activation du moyen sont vérifiées côté serveur.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const FEEXPAY_MIN_AMOUNT = 100;
const FEEXPAY_MAX_AMOUNT = 2000000;
const FEEXPAY_CURRENCY = 'XOF';
const LIVE_API_URL = 'https://api-v2.feexpay.me';

/**
 * L'hôte « sandbox-api-v2.feexpay.me » ne résout plus (DNS introuvable).
 * FeexPay n'expose qu'un seul hôte d'API : on normalise toutes les URL.
 */
function normalizeFeexPayBaseUrl(raw: unknown): string {
  const value = safeString(raw);
  if (!value) return LIVE_API_URL;
  return value
    .replace(/sandbox-api-v2\.feexpay\.me/gi, 'api-v2.feexpay.me')
    .replace(/sandbox\.feexpay\.me/gi, 'api-v2.feexpay.me')
    .replace(/\/+$/, '');
}

const CALLING_CODES: Record<string, string> = {
  BJ: '229', TG: '228', CI: '225', SN: '221', BF: '226', CG: '242',
};

/** Devise réellement encaissée par FeexPay selon le pays (XOF Ouest / XAF Centre). */
const COUNTRY_CURRENCIES: Record<string, string> = {
  BJ: 'XOF', TG: 'XOF', CI: 'XOF', SN: 'XOF', BF: 'XOF', CG: 'XAF',
};

function resolveGatewayCurrency(country: string): string {
  return COUNTRY_CURRENCIES[country] || FEEXPAY_CURRENCY;
}

/**
 * Enregistre une tentative de paiement boutique échouée (montant, opérateur,
 * statut HTTP et réponse brute du fournisseur). Best-effort uniquement.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function logFailedAttempt(admin: any, row: Record<string, unknown>): Promise<void> {
  try {
    await admin.from('payment_attempt_logs').insert({
      provider: 'feexpay',
      flow: 'shop_order',
      status: 'failed',
      created_at: new Date().toISOString(),
      ...row,
    });
  } catch (e) {
    console.error('[zifek-shop-checkout] payment attempt log', e);
  }
}

/** Taux de repli vers le XOF (1 unité → XOF) quand aucun taux n'est configuré. */
const DEFAULT_XOF_RATES: Record<string, number> = {
  XOF: 1, XAF: 1, MAD: 61, DHS: 61, EUR: 655.957, USD: 600, GBP: 780, CHF: 740,
  CAD: 440, AUD: 400, DZD: 4.5, TND: 195, EGP: 12, GNF: 0.07, CDF: 0.21, MRU: 15.3,
  AED: 163, SAR: 160, QAR: 165, TRY: 17, NGN: 0.4, GHS: 40, KES: 4.6, ZAR: 33,
  JPY: 4, CNY: 83, INR: 7.2, BRL: 110, MXN: 31,
};

function resolveXofRate(currency: string, config: Record<string, unknown>): number {
  const code = currency.toUpperCase();
  const rates = (config?.xof_rates || {}) as Record<string, unknown>;
  const mapRate = toNumber(rates[code]);
  if (mapRate > 0) return mapRate;
  if (toNumber(config?.xof_rate) > 0) return toNumber(config.xof_rate);
  const fallback = DEFAULT_XOF_RATES[code];
  return Number(fallback) > 0 ? Number(fallback) : 1;
}

/**
 * Appel FeexPay avec repli automatique sur l'hôte live en cas d'échec réseau.
 * Aucun débit en cas d'échec.
 */
async function postFeexPay(
  endpoint: string,
  apiKey: string,
  payload: Record<string, unknown>,
): Promise<{ response: Response; text: string; networkError: string }> {
  const call = async (url: string) => {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(payload),
      });
      return { response, text: await response.text(), networkError: '' };
    } catch (e) {
      return {
        response: new Response('', { status: 599 }),
        text: '',
        networkError: e instanceof Error ? e.message : String(e),
      };
    }
  };

  const first = await call(endpoint);
  if (!first.networkError) return first;
  const liveEndpoint = endpoint.replace(/sandbox-api-v2\.feexpay\.me/gi, 'api-v2.feexpay.me');
  if (liveEndpoint === endpoint) return first;
  const retry = await call(liveEndpoint);
  return retry.networkError ? first : retry;
}

function safeString(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  return String(value).trim();
}

function toNumber(value: unknown): number {
  const n = Number(String(value ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function normalizePhone(raw: unknown, country: string): string {
  let digits = safeString(raw).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  const cc = CALLING_CODES[country] || '';
  if (cc && !digits.startsWith(cc)) digits = `${cc}${digits}`;
  return digits;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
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

    // Contexte de la tentative, journalisé en cas d'échec.
    const attemptLog: Record<string, unknown> = { flow: 'shop_order' };

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'Corps de requête invalide.',
      });
      return json({ error: 'Corps de requête invalide.' }, 400);
    }

    const orderId = Number(body.orderId);
    attemptLog.order_id = Number.isFinite(orderId) && orderId > 0 ? orderId : null;
    attemptLog.operator = safeString(body.network);
    attemptLog.country = safeString(body.country).toUpperCase();
    attemptLog.phone = safeString(body.phone);
    attemptLog.request_payload = {
      method: safeString(body.method, 'mobile_money'),
      network: safeString(body.network),
      country: safeString(body.country),
    };
    if (!Number.isFinite(orderId) || orderId <= 0) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'Commande invalide.',
      });
      return json({ error: 'Commande invalide.' }, 400);
    }

    // 1. Portée du paiement Zifek
    const { data: settings } = await admin
      .from('platform_payment_settings')
      .select('scope, commission_percent, fee_breakdown')
      .eq('id', 1)
      .maybeSingle();

    const scope = settings?.scope === 'all' ? 'all' : 'subscriptions';
    let commissionPercent = toNumber(settings?.commission_percent) || 6;

    // 2. Moyen de paiement activé
    const { data: provider } = await admin
      .from('payment_providers')
      .select('enabled, mode, public_key, config, label')
      .eq('provider', 'feexpay')
      .maybeSingle();

    if (!provider || provider.enabled === false) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: "Le paiement Mobile Money / carte n'est pas activé par la plateforme.",
      });
      return json({ error: "Le paiement Mobile Money / carte n'est pas activé par la plateforme." }, 400);
    }

    const config = (provider.config || {}) as Record<string, unknown>;
    const shopId = safeString(provider.public_key);
    const apiKey = safeString(config.api_key);
    const apiUrl = normalizeFeexPayBaseUrl(config.api_url);
    if (!shopId || !apiKey) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'Identifiants FeexPay incomplets côté plateforme.',
      });
      return json({ error: 'Identifiants FeexPay incomplets côté plateforme.' }, 400);
    }

    // 3. Commande de la boutique
    const { data: order } = await admin
      .from('commande')
      .select('id, idvendeur, totalttc, monaie, nomclient, tel, email, methodepayment, statut_com_vendeur')
      .eq('id', orderId)
      .maybeSingle();

    if (!order) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'Commande introuvable.',
      });
      return json({ error: 'Commande introuvable.' }, 404);
    }

    const orderTotal = toNumber(order.totalttc);
    const merchantId = Number(order.idvendeur) || 0;
    const orderCurrency = safeString(order.monaie, 'MAD') || 'MAD';
    attemptLog.amount = orderTotal;
    attemptLog.currency = orderCurrency.toUpperCase();
    if (merchantId > 0) attemptLog.user_id = String(merchantId);
    if (safeString(order.nomclient)) attemptLog.user_label = safeString(order.nomclient);

    if (orderTotal <= 0) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'Montant de commande invalide.',
      });
      return json({ error: 'Montant de commande invalide.' }, 400);
    }

    // 4. Autorisation du commerce : la portée « toute la plateforme » ouvre
    //    le paiement à tout le monde ; sinon, le SuperAdmin doit avoir
    //    explicitement autorisé CETTE boutique (merchant_payment_access).
    let accessRow: { enabled?: boolean; commission_percent?: number | null } | null = null;
    if (scope !== 'all' && merchantId > 0) {
      const { data: acc } = await admin
        .from('merchant_payment_access')
        .select('enabled, commission_percent')
        .eq('commerce_id', merchantId)
        .maybeSingle();
      accessRow = (acc as { enabled?: boolean; commission_percent?: number | null } | null) || null;
    }
    const merchantEnabled = scope === 'all' || accessRow?.enabled === true;
    if (!merchantEnabled) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: "Le paiement en ligne n'est pas activé pour cette boutique.",
        error_code: 'merchant_not_enabled',
      });
      return json({
        error: "Le paiement en ligne n'est pas encore activé pour cette boutique.",
        reason: 'merchant_not_enabled',
      }, 403);
    }
    if (accessRow && toNumber(accessRow.commission_percent) > 0) {
      commissionPercent = toNumber(accessRow.commission_percent);
    }

    // 4bis. Anti-doublon : réutilise une demande récente en attente
    const referencePrefix = `SHOP-${orderId}-`;
    const { data: pendingRows } = await admin
      .from('zifek_payments')
      .select('id, reference, created_at, payload')
      .eq('user_id', merchantId)
      .eq('method', 'shop_feexpay')
      .eq('status', 'pending')
      .like('reference', `${referencePrefix}%`)
      .order('created_at', { ascending: false })
      .limit(1);

    const pending = pendingRows?.[0];
    if (pending?.reference && pending.created_at) {
      const ageMs = Date.now() - new Date(String(pending.created_at)).getTime();
      if (ageMs < 15 * 60 * 1000) {
        let parsed: Record<string, unknown> = {};
        try { parsed = pending.payload ? JSON.parse(String(pending.payload)) : {}; } catch { parsed = {}; }
        return json({
          url: safeString(parsed.payment_url) || null,
          reference: String(pending.reference),
          status: 'PENDING',
          amount: orderTotal,
          currency: orderCurrency,
          commissionPercent,
          instructions: 'Une demande de paiement est déjà en attente sur ce numéro. Validez-la sur votre téléphone.',
          reused: true,
        });
      }
    }

    // 5. Conversion vers la devise réellement encaissée par FeexPay
    const gatewayCountry = (safeString(body.country) || safeString(config.country)).toUpperCase();
    const gatewayCurrency = resolveGatewayCurrency(gatewayCountry);
    const rate = resolveXofRate(orderCurrency, config);
    const gatewayAmount = orderCurrency.toUpperCase() === gatewayCurrency
      ? Math.round(orderTotal)
      : Math.round(orderTotal * rate);

    if (gatewayAmount < FEEXPAY_MIN_AMOUNT) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        gateway_amount: gatewayAmount,
        gateway_currency: gatewayCurrency,
        error_message: `Montant trop faible : minimum ${FEEXPAY_MIN_AMOUNT} ${gatewayCurrency}.`,
      });
      return json({ error: `Montant trop faible : le minimum est de ${FEEXPAY_MIN_AMOUNT} ${gatewayCurrency}.` }, 400);
    }
    if (gatewayAmount > FEEXPAY_MAX_AMOUNT) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        gateway_amount: gatewayAmount,
        gateway_currency: gatewayCurrency,
        error_message: `Montant trop élevé : maximum ${FEEXPAY_MAX_AMOUNT} ${gatewayCurrency}.`,
      });
      return json({ error: `Montant trop élevé : le maximum est de ${FEEXPAY_MAX_AMOUNT} ${gatewayCurrency}.` }, 400);
    }

    // 6. Demande de paiement FeexPay
    const method = safeString(body.method, 'mobile_money').toLowerCase() === 'card' ? 'card' : 'mobile_money';
    const country = (safeString(body.country) || safeString(config.country)).toUpperCase();
    const network = safeString(body.network) || safeString(config.network);
    const phone = normalizePhone(body.phone || order.tel, country);
    const reference = `${referencePrefix}${Date.now()}`;

    attemptLog.gateway_amount = gatewayAmount;
    attemptLog.gateway_currency = gatewayCurrency;
    attemptLog.operator = network || attemptLog.operator;
    attemptLog.country = country || attemptLog.country;
    attemptLog.phone = phone || attemptLog.phone;
    attemptLog.reference = reference;

    if (method === 'mobile_money') {
      if (!network) {
        await logFailedAttempt(admin, {
          ...attemptLog,
          error_message: 'Aucun opérateur Mobile Money sélectionné.',
        });
        return json({ error: 'Aucun opérateur Mobile Money sélectionné.' }, 400);
      }
      if (!phone || phone.length < 8) {
        await logFailedAttempt(admin, {
          ...attemptLog,
          error_message: 'Numéro Mobile Money invalide.',
        });
        return json({ error: 'Numéro Mobile Money invalide.' }, 400);
      }
    }

    const nameParts = safeString(order.nomclient, 'Client Zifek').split(' ');
    const firstName = nameParts[0] || 'Client';
    const lastName = nameParts.slice(1).join(' ') || 'Zifek';
    const callbackUrl = `${supabaseUrl}/functions/v1/feexpay-callback`;
    const basePath = safeString(body.basePath).replace(/\/+$/, '');
    const origin = safeString(body.origin);

    const payload: Record<string, unknown> = {
      shop: shopId,
      amount: gatewayAmount,
      first_name: firstName,
      last_name: lastName,
      description: `Commande boutique #${orderId}`.slice(0, 120),
      callback_info: reference,
      callback_url: callbackUrl || undefined,
    };
    if (method === 'mobile_money') payload.phoneNumber = phone;

    const cardUrl = safeString(config.card_url);
    const endpoint = method === 'card'
      ? normalizeFeexPayBaseUrl(cardUrl || `${apiUrl}/api/transactions/public/requesttopay/card`)
      : `${apiUrl}/api/transactions/public/requesttopay/${network.replace(/^\/+/, '')}`;

    const attempt = await postFeexPay(endpoint, apiKey, payload);
    const response = attempt.response;
    const text = attempt.text;

    if (attempt.networkError) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        endpoint,
        http_status: 599,
        error_code: 'network_error',
        error_message: `Impossible de joindre FeexPay : ${attempt.networkError}`,
        raw_response: attempt.text || null,
      });
      return json({
        error: `Impossible de joindre FeexPay (${endpoint}). ${attempt.networkError}`,
        endpoint,
      }, 502);
    }
    let parsed: Record<string, unknown> | null = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }

    if (!response.ok) {
      const message = safeString(parsed?.message) || safeString(parsed?.detail) || safeString(parsed?.error) || text
        || 'Échec de la demande de paiement.';
      await logFailedAttempt(admin, {
        ...attemptLog,
        endpoint,
        http_status: response.status,
        error_code: safeString(parsed?.code) || safeString(parsed?.status) || null,
        error_message: message,
        raw_response: text || null,
      });
      return json({ error: message }, 400);
    }

    const nested = (parsed?.data && typeof parsed.data === 'object' ? parsed.data : {}) as Record<string, unknown>;
    const feexReference = safeString(parsed?.reference) || safeString(nested.reference) || reference;
    const status = (safeString(parsed?.status) || safeString(nested.status) || 'PENDING').toUpperCase();
    const paymentUrl =
      safeString(parsed?.payment_url) ||
      safeString(parsed?.url) ||
      safeString(nested.payment_url) ||
      safeString(nested.url) ||
      safeString(parsed?.checkout_url) ||
      '';

    // 7. Enregistrement pour le dashboard des transactions
    const commissionAmount = Math.round(orderTotal * commissionPercent) / 100;
    try {
      await admin.from('zifek_payments').insert({
        user_id: merchantId,
        amount: orderTotal,
        currency: orderCurrency,
        method: 'shop_feexpay',
        period_months: 1,
        datedebut: today(),
        datefin: today(),
        status: 'pending',
        reference: feexReference,
        payload: JSON.stringify({
          kind: 'shop_order',
          order_id: orderId,
          payment_method: method,
          network,
          gateway_amount: gatewayAmount,
          gateway_currency: gatewayCurrency,
          commission_percent: commissionPercent,
          commission_amount: commissionAmount,
          payment_url: paymentUrl,
          return_url: `${origin}${basePath}/commande?order=${orderId}`,
        }),
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.error('[zifek-shop-checkout] insert payment', e);
    }

    try {
      await admin
        .from('commande')
        .update({ methodepayment: 'Zifek en ligne', commission_amount: commissionAmount })
        .eq('id', orderId);
    } catch (e) {
      console.error('[zifek-shop-checkout] update order', e);
    }

    return json({
      url: paymentUrl || null,
      reference: feexReference,
      status,
      amount: orderTotal,
      gatewayAmount,
      gatewayCurrency,
      currency: orderCurrency,
      commissionPercent,
      commissionAmount,
      instructions: method === 'mobile_money'
        ? 'Une demande de paiement a été envoyée sur votre téléphone. Validez-la pour confirmer votre commande.'
        : 'Complétez le paiement par carte sur la page sécurisée.',
    });
  } catch (err) {
    console.error('[zifek-shop-checkout]', err);
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});