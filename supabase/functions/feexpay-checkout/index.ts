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
const SANDBOX_API_URL = 'https://sandbox-api-v2.feexpay.me';

/** Indicatifs téléphoniques par pays FeexPay. */
const CALLING_CODES: Record<string, string> = {
  BJ: '229', TG: '228', CI: '225', SN: '221', BF: '226', CG: '242',
};

interface CheckoutBody {
  amount?: number | string;
  currency?: string;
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

    const { data: provider } = await admin
      .from('payment_providers')
      .select('enabled, mode, public_key, config')
      .eq('provider', 'feexpay')
      .maybeSingle();

    if (!provider || provider.enabled === false) {
      return json({ error: 'FeexPay n’est pas activé.' }, 400);
    }

    const config = (provider.config || {}) as Record<string, unknown>;
    const shopId = safeString(provider.public_key);
    const apiKey = safeString(config.api_key);
    const mode = safeString(provider.mode, 'sandbox');
    const apiUrl = safeString(config.api_url) || (mode === 'live' ? LIVE_API_URL : SANDBOX_API_URL);

    if (!shopId || !apiKey) {
      return json({ error: 'Identifiants FeexPay incomplets (Shop ID / clé API).' }, 400);
    }

    const body = (await req.json().catch(() => null)) as CheckoutBody | null;
    if (!body) return json({ error: 'Corps de requête invalide.' }, 400);

    // Moyen : « mobile_money » (push USSD) ou « card » (collection carte).
    const method = safeString(body.method, 'mobile_money').toLowerCase();
    const isCard = method === 'card';

    // Opérateur : requis uniquement pour le Mobile Money.
    const network = safeString(body.network) || safeString(config.network);
    if (!isCard && !network) {
      return json({ error: 'Aucun opérateur Mobile Money sélectionné.' }, 400);
    }

    const country = (safeString(body.country) || safeString(config.country)).toUpperCase();
    const phone = isCard ? '' : normalizePhone(body.phone, country);
    if (!isCard && (!phone || phone.length < 8)) {
      return json({ error: 'Numéro Mobile Money invalide.' }, 400);
    }

    // Montant : FeexPay encaisse en XOF. Conversion si le plan est dans une autre devise.
    const rawAmount = Number(body.amount);
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      return json({ error: 'Montant invalide.' }, 400);
    }
    const currency = safeString(body.currency, 'MAD').toUpperCase();
    const rate = Number(body.rate) > 0 ? Number(body.rate) : (Number(config.xof_rate) > 0 ? Number(config.xof_rate) : 1);
    const amount = currency === FEEXPAY_CURRENCY ? Math.round(rawAmount) : Math.round(rawAmount * rate);

    if (amount < FEEXPAY_MIN_AMOUNT) {
      return json({ error: `Montant trop faible : le minimum FeexPay est de ${FEEXPAY_MIN_AMOUNT} ${FEEXPAY_CURRENCY}.` }, 400);
    }
    if (amount > FEEXPAY_MAX_AMOUNT) {
      return json({ error: `Montant trop élevé : le maximum FeexPay est de ${FEEXPAY_MAX_AMOUNT} ${FEEXPAY_CURRENCY}.` }, 400);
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
      ? (cardUrl || `${apiUrl.replace(/\/+$/, '')}/api/transactions/public/requesttopay/card`)
      : `${apiUrl.replace(/\/+$/, '')}/api/transactions/public/requesttopay/${network.replace(/^\/+/, '')}`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    });

    const text = await response.text();
    let parsed: Record<string, unknown> | null = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = null; }

    if (!response.ok) {
      const message = safeString(parsed?.message) || safeString(parsed?.detail) || safeString(parsed?.error) || text || 'Échec de l’initialisation FeexPay.';
      return json({ error: message }, 400);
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

    return json({
      url: url || null,
      status,
      reference: feexReference,
      internalReference: reference,
      amount,
      currency: FEEXPAY_CURRENCY,
      subscriptionId,
      raw: parsed,
    });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});
