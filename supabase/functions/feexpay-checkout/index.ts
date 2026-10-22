import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Initiation d'un paiement FeexPay (API v2).
//
// L'API v2 expose une URL PAR OPÉRATEUR :
//   POST {apiUrl}/api/transactions/public/requesttopay/{operateur}
//   Authorization: Bearer <clé API>
// Le pays est porté par le « shop », l'opérateur (mtn, moov, celtiis,
// coris, orange, wave, free, tmoney…) est dans l'URL.
// C'est un « request to pay » : le client valide sur son téléphone, la
// confirmation arrive via le webhook (feexpay-callback).
// ─────────────────────────────────────────────────────────────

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
 * L'hôte « sandbox-api-v2.feexpay.me » ne résout plus en DNS (erreur
 * « Name or service not known »). FeexPay n'expose plus qu'un seul hôte
 * d'API : on ramène systématiquement toute URL vers api-v2.feexpay.me.
 */
function normalizeFeexPayBaseUrl(raw: unknown): string {
  const value = safeString(raw);
  if (!value) return LIVE_API_URL;
  return value
    .replace(/sandbox-api-v2\.feexpay\.me/gi, 'api-v2.feexpay.me')
    .replace(/sandbox\.feexpay\.me/gi, 'api-v2.feexpay.me')
    .replace(/\/+$/, '');
}

/**
 * Enregistre une tentative FeexPay échouée dans le journal des paiements.
 * Best-effort : le tunnel de paiement ne doit jamais être bloqué par un log.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function logFailedAttempt(admin: any, row: Record<string, unknown>): Promise<void> {
  try {
    await admin.from('payment_attempt_logs').insert({
      provider: 'feexpay',
      status: 'failed',
      created_at: new Date().toISOString(),
      ...row,
    });
  } catch (e) {
    console.error('[feexpay-checkout] payment attempt log', e);
  }
}

/** Indicatifs téléphoniques par pays FeexPay. */
const CALLING_CODES: Record<string, string> = {
  BJ: '229', TG: '228', CI: '225', SN: '221', BF: '226', CG: '242',
};

/**
 * Devise réellement encaissée par FeexPay selon le pays du shop :
 * Afrique de l'Ouest → XOF, Afrique centrale (Congo…) → XAF.
 * Parité fixe 1 XAF = 1 XOF, donc seul l'affichage / le journal change.
 */
const COUNTRY_CURRENCIES: Record<string, string> = {
  BJ: 'XOF', TG: 'XOF', CI: 'XOF', SN: 'XOF', BF: 'XOF', CG: 'XAF',
};

/** Devise de la passerelle déduite du pays (repli : XOF). */
function resolveGatewayCurrency(country: string, requested: unknown): string {
  const explicit = safeString(requested).toUpperCase();
  if (explicit) return explicit;
  return COUNTRY_CURRENCIES[country] || FEEXPAY_CURRENCY;
}

/**
 * Taux de conversion par défaut vers le XOF.
 * Sans ce repli, un abonnement à 50 DHS partait à FeexPay comme 50 XOF
 * et était refusé (montant sous le minimum de 100 XOF).
 */
const DEFAULT_XOF_RATES: Record<string, number> = {
  XOF: 1, XAF: 1, MAD: 61, DHS: 61, EUR: 655.957, USD: 600, GBP: 780, CHF: 740,
  CAD: 440, AUD: 400, DZD: 4.5, TND: 195, EGP: 12, GNF: 0.07, CDF: 0.21, MRU: 15.3,
  AED: 163, SAR: 160, QAR: 165, TRY: 17, NGN: 0.4, GHS: 40, KES: 4.6, ZAR: 33,
  JPY: 4, CNY: 83, INR: 7.2, BRL: 110, MXN: 31,
};

interface CheckoutBody {
  amount?: number | string;
  currency?: string;
  gatewayCurrency?: string;
  country?: string;
  network?: string;
  method?: string;
  email?: string;
  name?: string;
  phone?: string;
  plan?: string;
  period?: string;
  callbackUrl?: string;
  subscriptionId?: number | string;
  reference?: string;
  rate?: number | string;
}

function safeString(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  return String(value).trim();
}

function normalizePhone(raw: unknown, country: string): string {
  let digits = safeString(raw).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  const cc = CALLING_CODES[country] || '';
  if (cc && !digits.startsWith(cc)) digits = `${cc}${digits}`;
  return digits;
}

function resolveXofRate(currency: string, bodyRate: unknown, config: Record<string, unknown>): number {
  const code = currency.toUpperCase();
  // Le XOF (et le XAF, à parité fixe) ne se convertissent pas.
  if (code === 'XOF' || code === 'XAF') return 1;
  const rates = (config?.xof_rates || {}) as Record<string, unknown>;
  const mapRate = Number(rates[code]);
  // Priorité au taux spécifique à la devise configuré par le SuperAdmin,
  // puis au taux envoyé par la page, puis au taux par défaut global.
  const explicit = mapRate > 0
    ? mapRate
    : Number(bodyRate) > 0
      ? Number(bodyRate)
      : (Number(config?.xof_rate) > 0 ? Number(config.xof_rate) : 0);
  if (explicit > 0) return explicit;
  const fallback = DEFAULT_XOF_RATES[code];
  return Number(fallback) > 0 ? Number(fallback) : 1;
}

/**
 * Appelle FeexPay. En cas d'échec réseau (DNS, TLS, timeout), on retente une
 * fois sur l'hôte live api-v2 avant de remonter l'erreur réelle.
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
      const text = await response.text();
      return { response, text, networkError: '' };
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceKey) return json({ error: 'Configuration serveur manquante.' }, 500);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    // Contexte de la tentative, complété au fil des validations : il est
    // journalisé tel quel en cas d'échec (montant, opérateur, réponse brute).
    const attemptLog: Record<string, unknown> = { flow: 'subscription' };

    const { data: provider } = await admin
      .from('payment_providers')
      .select('enabled, mode, public_key, config')
      .eq('provider', 'feexpay')
      .maybeSingle();

    if (!provider || provider.enabled === false) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'FeexPay n’est pas activé sur la plateforme.',
      });
      return json({ error: 'FeexPay n’est pas activé.' }, 400);
    }

    const config = (provider.config || {}) as Record<string, unknown>;
    const shopId = safeString(provider.public_key);
    const apiKey = safeString(config.api_key);
    // Plus de mode « sandbox » : FeexPay n'a qu'un hôte d'API exploitable.
    const apiUrl = normalizeFeexPayBaseUrl(config.api_url);

    if (!shopId || !apiKey) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'Identifiants FeexPay incomplets (Shop ID / clé API).',
      });
      return json({ error: 'Identifiants FeexPay incomplets (Shop ID / clé API).' }, 400);
    }

    const body = (await req.json().catch(() => null)) as CheckoutBody | null;
    if (!body) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'Corps de requête invalide.',
      });
      return json({ error: 'Corps de requête invalide.' }, 400);
    }

    // Contexte enrichi dès que la requête est lisible.
    attemptLog.currency = safeString(body.currency, 'MAD').toUpperCase();
    attemptLog.amount = Number(body.amount) || null;
    attemptLog.country = (safeString(body.country) || safeString(config.country)).toUpperCase();
    attemptLog.operator = safeString(body.network) || safeString(config.network);
    attemptLog.phone = safeString(body.phone);
    attemptLog.reference = safeString(body.reference);
    attemptLog.subscription_id = Number(body.subscriptionId) || null;
    attemptLog.request_payload = {
      method: safeString(body.method, 'mobile_money'),
      plan: safeString(body.plan),
      period: safeString(body.period),
      country: attemptLog.country,
      operator: attemptLog.operator,
    };
    const subscriptionOwner = Number(body.subscriptionId) || 0;
    if (subscriptionOwner) {
      try {
        const { data: subOwner } = await admin
          .from('package_subscriptions')
          .select('user_id')
          .eq('id', subscriptionOwner)
          .maybeSingle();
        if (subOwner?.user_id != null) attemptLog.user_id = String(subOwner.user_id);
      } catch {
        /* simple contexte */
      }
    }
    if (safeString(body.email)) attemptLog.user_label = safeString(body.email);

    // Moyen : « mobile_money » (push USSD) ou « card » (collection carte).
    const method = safeString(body.method, 'mobile_money').toLowerCase();
    const isCard = method === 'card';

    // Opérateur : requis uniquement pour le Mobile Money.
    const network = safeString(body.network) || safeString(config.network);
    if (!isCard && !network) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'Aucun opérateur Mobile Money sélectionné.',
      });
      return json({ error: 'Aucun opérateur Mobile Money sélectionné.' }, 400);
    }

    const country = (safeString(body.country) || safeString(config.country)).toUpperCase();
    const phone = isCard ? '' : normalizePhone(body.phone, country);
    if (!isCard && (!phone || phone.length < 8)) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'Numéro Mobile Money invalide.',
      });
      return json({ error: 'Numéro Mobile Money invalide.' }, 400);
    }

    // Montant : FeexPay encaisse en XOF. Conversion si le plan est dans une autre devise.
    const rawAmount = Number(body.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: 'Montant invalide.',
      });
      return json({ error: 'Montant invalide.' }, 400);
    }
    const currency = safeString(body.currency, 'MAD').toUpperCase();
    const rate = resolveXofRate(currency, body.rate, config);
    // Devise réellement encaissée (XOF à l'Ouest, XAF au centre).
    const gatewayCurrency = resolveGatewayCurrency(country, body.gatewayCurrency);
    const amount = currency === 'XOF' || currency === 'XAF'
      ? Math.round(rawAmount)
      : Math.round(rawAmount * rate);

    attemptLog.gateway_amount = amount;
    attemptLog.gateway_currency = gatewayCurrency;

    if (amount < FEEXPAY_MIN_AMOUNT) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: `Montant trop faible : minimum ${FEEXPAY_MIN_AMOUNT} ${gatewayCurrency}.`,
      });
      return json({ error: `Montant trop faible : le minimum FeexPay est de ${FEEXPAY_MIN_AMOUNT} ${gatewayCurrency}.` }, 400);
    }
    if (amount > FEEXPAY_MAX_AMOUNT) {
      await logFailedAttempt(admin, {
        ...attemptLog,
        error_message: `Montant trop élevé : maximum ${FEEXPAY_MAX_AMOUNT} ${gatewayCurrency}.`,
      });
      return json({ error: `Montant trop élevé : le maximum FeexPay est de ${FEEXPAY_MAX_AMOUNT} ${gatewayCurrency}.` }, 400);
    }

    const [firstName, ...rest] = safeString(body.name, 'Client Zifek').split(' ');
    const lastName = rest.join(' ') || 'Zifek';
    const subscriptionId = Number(body.subscriptionId) || 0;
    const reference = safeString(body.reference) || (subscriptionId ? `ZIFSUB-${subscriptionId}-${Date.now()}` : '');

    // callback_info est renvoyé par le webhook : on y place notre référence
    // interne pour pouvoir apparier le retour FeexPay.
    const callbackUrl = safeString(body.callbackUrl) || safeString(config.callback_url) ||
      `${supabaseUrl}/functions/v1/feexpay-callback`;

    const payload: Record<string, unknown> = {
      shop: shopId,
      amount,
      first_name: firstName || 'Client',
      last_name: lastName,
      description: `Abonnement Zifek ${safeString(body.plan)} (${safeString(body.period)})`.slice(0, 120),
      callback_info: reference || undefined,
      callback_url: callbackUrl || undefined,
    };
    // Le numéro n'est requis que pour le Mobile Money.
    if (!isCard) payload.phoneNumber = phone;

    // URL par opérateur (Mobile Money) ou URL de collecte carte.
    const cardUrl = safeString(config.card_url);
    const endpoint = isCard
      ? normalizeFeexPayBaseUrl(cardUrl || `${apiUrl}/api/transactions/public/requesttopay/card`)
      : `${apiUrl}/api/transactions/public/requesttopay/${network.replace(/^\/+/, '')}`;
    const attempt = await postFeexPay(endpoint, apiKey, payload);
    const response = attempt.response;
    const text = attempt.text;

    if (attempt.networkError) {
      await logFailedAttempt(admin, {
        ...attemptContextWith(attemptLog, endpoint),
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
      const errorBag = (parsed?.errors || parsed?.error) as unknown;
      const bagMessage = (() => {
        if (!errorBag) return '';
        if (typeof errorBag === 'string') return errorBag;
        try {
          return JSON.stringify(errorBag);
        } catch {
          return '';
        }
      })();
      const message =
        safeString(parsed?.message) ||
        safeString(parsed?.data && typeof parsed.data === 'object'
          ? (parsed.data as Record<string, unknown>).message
          : '') ||
        safeString(parsed?.detail) ||
        safeString(parsed?.error) ||
        bagMessage ||
        text ||
        'Échec de l’initialisation FeexPay.';
      await logFailedAttempt(admin, {
        ...attemptContextWith(attemptLog, endpoint),
        http_status: response.status,
        error_code: safeString(parsed?.code) || safeString(parsed?.status) || null,
        error_message: message,
        raw_response: text || null,
      });
      return json({ error: message, status: response.status, endpoint, amount, currency: gatewayCurrency }, 400);
    }

    const nested = (parsed?.data && typeof parsed.data === 'object' ? parsed.data : {}) as Record<string, unknown>;
    const feexReference = safeString(parsed?.reference) || safeString(nested.reference) || reference;
    const status = (safeString(parsed?.status) || safeString(nested.status) || 'PENDING').toUpperCase();
    // Certains flux renvoient une page de paiement ; le push USSD n'en a pas.
    const url =
      safeString(parsed?.payment_url) ||
      safeString(parsed?.url) ||
      safeString(nested.payment_url) ||
      safeString(nested.url) ||
      safeString(parsed?.checkout_url) ||
      '';

    // ── Traçabilité : on journalise AUSSI les initiations réussies, avec la
    // référence renvoyée par FeexPay et sa réponse brute. C'est ce qui permet
    // de retrouver une transaction qui n'apparaît pas dans le tableau de bord.
    try {
      await admin.from('payment_attempt_logs').insert({
        provider: 'feexpay',
        flow: 'subscription',
        status: 'initiated',
        user_id: attemptLog.user_id ?? null,
        user_label: attemptLog.user_label ?? null,
        subscription_id: subscriptionId || null,
        amount: Number(body.amount) || null,
        currency: attemptLog.currency ?? null,
        gateway_amount: amount,
        gateway_currency: gatewayCurrency,
        operator: attemptLog.operator ?? null,
        country: attemptLog.country ?? null,
        phone: attemptLog.phone ?? null,
        http_status: response.status,
        endpoint,
        reference: feexReference,
        error_message: null,
        raw_response: text ? text.slice(0, 4000) : null,
        request_payload: attemptLog.request_payload ?? null,
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.error('[feexpay-checkout] initiation log', e);
    }

    // La référence FeexPay est enregistrée sur l'abonnement : c'est elle que
    // renvoie le webhook et que la page « Vérifier le statut » interroge.
    if (subscriptionId && feexReference && feexReference !== reference) {
      try {
        await admin
          .from('package_subscriptions')
          .update({ last_payment_id: feexReference, updated_at: new Date().toISOString() })
          .eq('id', subscriptionId);
      } catch {
        /* simple confort de suivi */
      }
    }

    return json({
      url: url || null,
      status,
      reference: feexReference,
      internalReference: reference,
      amount,
      currency: gatewayCurrency,
      subscriptionId,
      // Une valeur de shop hors format 24 hex signifie presque toujours que
      // le mauvais identifiant a été collé dans les réglages.
      shopFormatWarning: /^[a-f0-9]{24}$/i.test(shopId) ? null : shopId,
      raw: parsed,
    });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});

/** Contexte d'échec complet, avec l'endpoint réellement appelé. */
function attemptContextWith(attempt: Record<string, unknown>, endpoint: string): Record<string, unknown> {
  return { ...attempt, endpoint };
}
