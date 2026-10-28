import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ZIFEK — Recharge du portefeuille via la MODALE FeexPay.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const FEEXPAY_MIN_AMOUNT = 100;
const FEEXPAY_MAX_AMOUNT = 2000000;
const FEEXPAY_CURRENCY = 'XOF';
const LIVE_API_URL = 'https://api-v2.feexpay.me';

const CALLING_CODES: Record<string, string> = {
  BJ: '229', TG: '228', CI: '225', SN: '221', BF: '226', CG: '242',
};

const COUNTRY_CURRENCIES: Record<string, string> = {
  BJ: 'XOF', TG: 'XOF', CI: 'XOF', SN: 'XOF', BF: 'XOF', CG: 'XAF',
};

const DEFAULT_XOF_RATES: Record<string, number> = {
  XOF: 1, XAF: 1, MAD: 61, DHS: 61, EUR: 655.957, USD: 600, GBP: 780, CHF: 740,
  CAD: 440, AUD: 400, DZD: 4.5, TND: 195, EGP: 12, GNF: 0.07, CDF: 0.21, MRU: 15.3,
  AED: 163, SAR: 160, QAR: 165, TRY: 17, NGN: 0.4, GHS: 40, KES: 4.6, ZAR: 33,
  JPY: 4, CNY: 83, INR: 7.2, BRL: 110, MXN: 31,
};

const SUCCESS_STATES = new Set(['success', 'successful', 'paid', 'completed', 'approved', 'complete', 'ok', 'succeeded']);
const FAILURE_STATES = new Set([
  'failed', 'failure', 'declined', 'cancelled', 'canceled', 'expired',
  'rejected', 'error', 'refused', 'refuse', 'reversed',
]);

function safeString(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  return String(value).trim();
}

function toNumber(value: unknown): number {
  const n = Number(String(value ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function normalizeFeexPayBaseUrl(raw: unknown): string {
  const value = safeString(raw);
  if (!value) return LIVE_API_URL;
  return value
    .replace(/sandbox-api-v2\.feexpay\.me/gi, 'api-v2.feexpay.me')
    .replace(/sandbox\.feexpay\.me/gi, 'api-v2.feexpay.me')
    .replace(/\/+$/, '');
}

function normalizePhone(raw: unknown, country: string): string {
  let digits = safeString(raw).replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  const cc = CALLING_CODES[country] || '';
  if (cc && !digits.startsWith(cc)) digits = `${cc}${digits}`;
  return digits;
}

function resolveXofRate(currency: string, config: Record<string, unknown>): number {
  const code = currency.toUpperCase();
  if (code === 'XOF' || code === 'XAF') return 1;
  const rates = (config?.xof_rates || {}) as Record<string, unknown>;
  const mapRate = toNumber(rates[code]);
  if (mapRate > 0) return mapRate;
  if (toNumber(config?.xof_rate) > 0) return toNumber(config.xof_rate);
  const fallback = DEFAULT_XOF_RATES[code];
  return Number(fallback) > 0 ? Number(fallback) : 1;
}

interface GatewayStatus {
  status: string;
  reason: string;
  amount: number | null;
  currency: string;
}

async function fetchGatewayStatus(
  base: string,
  apiKey: string,
  reference: string,
): Promise<GatewayStatus | null> {
  const safeRef = encodeURIComponent(reference);
  const candidates = [
    `${base}/api/transactions/public/requesttopay/${safeRef}`,
    `${base}/api/transactions/public/transactions/${safeRef}`,
    `${base}/api/transactions/getrequesttopay/integration/${safeRef}`,
  ];

  for (const endpoint of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
        signal: controller.signal,
      });
      const raw = await res.text();
      if (!res.ok) continue;
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
      } catch {
        parsed = null;
      }
      const nested = (parsed?.data && typeof parsed.data === 'object' ? parsed.data : parsed) as
        | Record<string, unknown>
        | null;
      const status = safeString(nested?.status || nested?.transaction_status || nested?.state).toLowerCase();
      if (!status) continue;
      const amount = Number(safeString(nested?.amount));
      return {
        status,
        reason: safeString(nested?.reason || nested?.error_code || nested?.code),
        amount: Number.isFinite(amount) && amount > 0 ? amount : null,
        currency: safeString(nested?.currency || nested?.devise).toUpperCase(),
      };
    } catch {
      /* réseau / timeout */
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
    if (!supabaseUrl || !serviceKey) return json({ error: 'Configuration serveur manquante.' }, 500);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return json({ error: 'Corps de requête invalide.' }, 400);

    const userId = Number(body.userId);
    if (!Number.isFinite(userId) || userId <= 0) {
      return json({ error: 'Compte invalide.' }, 400);
    }

    // Contrôle d'accès : si une session Backend existe, elle doit appartenir au
    // propriétaire du portefeuille. Le compte marchand est un compte
    // applicatif : l'absence de session ne bloque plus la recharge.
    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (token && anonKey) {
      try {
        const authClient = createClient(supabaseUrl, anonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const { data: authData } = await authClient.auth.getUser(token);
        const authUserId = safeString(authData?.user?.id);
        if (authUserId) {
          const { data: ownerRow } = await admin
            .from('users')
            .select('id, auth_user_id')
            .eq('id', userId)
            .maybeSingle();
          const ownerAuthId = safeString((ownerRow as { auth_user_id?: string } | null)?.auth_user_id);
          if (ownerAuthId && ownerAuthId !== authUserId) {
            return json({ error: 'Vous ne pouvez recharger que votre propre portefeuille.' }, 403);
          }
        }
      } catch {
        /* session illisible : compte applicatif */
      }
    }

    const { data: provider } = await admin
      .from('payment_providers')
      .select('enabled, public_key, config')
      .eq('provider', 'feexpay')
      .maybeSingle();
    if (!provider || provider.enabled === false) {
      return json({ error: 'Le paiement en ligne n’est pas activé par la plateforme.' }, 400);
    }
    const config = (provider.config || {}) as Record<string, unknown>;
    const shopId = safeString(provider.public_key);
    const apiKey = safeString(config.api_key);
    const apiUrl = normalizeFeexPayBaseUrl(config.api_url);
    if (!shopId || !apiKey) {
      return json({ error: 'Identifiants FeexPay incomplets côté plateforme.' }, 400);
    }

    if (safeString(body.action).toLowerCase() === 'verify') {
      const reference = safeString(body.reference);
      if (!reference.startsWith(`WALLET-${userId}-`)) {
        return json({ error: 'Référence de recharge invalide.' }, 403);
      }

      const { data: payRow } = await admin
        .from('zifek_payments')
        .select('id, status, amount, currency, reference, payload')
        .eq('reference', reference)
        .maybeSingle();
      const pay = payRow as Record<string, unknown> | null;
      if (!pay) return json({ error: 'Recharge introuvable.' }, 404);

      const { data: userRow } = await admin
        .from('users')
        .select('monaie, solde')
        .eq('id', userId)
        .maybeSingle();
      const accountCur = (safeString((userRow as { monaie?: string } | null)?.monaie)
        || safeString(pay.currency) || 'MAD').toUpperCase();
      const payAmount = toNumber(pay.amount);
      const payCurrency = (safeString(pay.currency) || accountCur).toUpperCase();
      const rateFrom = resolveXofRate(payCurrency, config);
      const rateTo = resolveXofRate(accountCur, config);
      const credited = payCurrency === accountCur
        ? payAmount
        : Math.round((payAmount * rateFrom / rateTo) * 100) / 100;

      const paidResponse = async () => {
        const { data: fresh } = await admin
          .from('users')
          .select('solde, monaie')
          .eq('id', userId)
          .maybeSingle();
        return json({
          status: 'paid',
          reference,
          amount: payAmount,
          currency: payCurrency,
          creditedAmount: credited,
          creditedCurrency: accountCur,
          balance: toNumber((fresh as { solde?: number } | null)?.solde),
        });
      };

      if (safeString(pay.status).toLowerCase() === 'paid') {
        return await paidResponse();
      }

      const widgetStatus = safeString(body.widgetStatus).toLowerCase();
      const widgetConfirmed = SUCCESS_STATES.has(widgetStatus);

      const confirmWallet = async (amount: number | null, currency: string | null) => {
        const res = await fetch(`${supabaseUrl}/functions/v1/feexpay-callback`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            callback_info: reference,
            reference,
            status: 'success',
            amount,
            currency,
          }),
        });
        return (await res.json().catch(() => null)) as Record<string, unknown> | null;
      };

      let gateway: GatewayStatus | null = null;
      const refsToTry = [safeString(body.transactionReference), reference]
        .filter((r): r is string => Boolean(r));
      const maxAttempts = widgetConfirmed ? 1 : 3;
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        for (const ref of refsToTry) {
          gateway = await fetchGatewayStatus(apiUrl, apiKey, ref);
          if (gateway) break;
        }
        if (gateway && (SUCCESS_STATES.has(gateway.status) || FAILURE_STATES.has(gateway.status))) break;
        if (attempt + 1 < maxAttempts) await new Promise((resolve) => setTimeout(resolve, 1500));
      }

      if (gateway && FAILURE_STATES.has(gateway.status)) {
        await fetch(`${supabaseUrl}/functions/v1/feexpay-callback`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            callback_info: reference,
            reference,
            status: 'failed',
            reason: gateway.reason || null,
            amount: gateway.amount ?? null,
            currency: gateway.currency || null,
          }),
        }).catch(() => null);
        return json({
          status: 'failed',
          reference,
          message: 'Le paiement a été refusé ou annulé. Vérifiez votre solde Mobile Money puis réessayez.',
        });
      }

      if (gateway && SUCCESS_STATES.has(gateway.status)) {
        await confirmWallet(gateway.amount ?? payAmount, gateway.currency || payCurrency);
        return await paidResponse();
      }

      if (widgetConfirmed) {
        const confirmed = await confirmWallet(null, null);
        if (confirmed?.ok !== false) return await paidResponse();
      }

      return json({
        status: 'pending',
        reference,
        message: 'Le paiement n’est pas encore confirmé. Validez la demande reçue sur votre téléphone.',
      });
    }

    // ── action = prepare ────────────────────────────────────────
    const amount = Math.round(toNumber(body.amount) * 100) / 100;
    if (amount <= 0) return json({ error: 'Montant invalide.' }, 400);

    const currency = (safeString(body.currency, 'MAD') || 'MAD').toUpperCase();
    const method = safeString(body.method, 'mobile_money').toLowerCase() === 'card' ? 'card' : 'mobile_money';
    const country = (safeString(body.country) || safeString(config.country)).toUpperCase();
    const network = safeString(body.network) || safeString(config.network);
    const gatewayCurrency = safeString(body.gatewayCurrency).toUpperCase()
      || COUNTRY_CURRENCIES[country] || FEEXPAY_CURRENCY;
    const isCfa = (c: string) => c === 'XOF' || c === 'XAF';
    const rate = resolveXofRate(currency, config);
    const gatewayAmount = currency === gatewayCurrency || (isCfa(currency) && isCfa(gatewayCurrency))
      ? Math.round(amount)
      : Math.round(amount * rate);

    if (gatewayAmount < FEEXPAY_MIN_AMOUNT) {
      return json({ error: `Montant trop faible : le minimum est de ${FEEXPAY_MIN_AMOUNT} ${gatewayCurrency}.` }, 400);
    }
    if (gatewayAmount > FEEXPAY_MAX_AMOUNT) {
      return json({ error: `Montant trop élevé : le maximum est de ${FEEXPAY_MAX_AMOUNT} ${gatewayCurrency}.` }, 400);
    }

    const phone = method === 'mobile_money' ? normalizePhone(body.phone, country) : '';

    const reference = `WALLET-${userId}-${Date.now()}`;
    const { error: insertError } = await admin.from('zifek_payments').insert({
      user_id: userId,
      amount,
      currency,
      method: 'wallet_feexpay',
      period_months: 0,
      datedebut: new Date().toISOString().slice(0, 10),
      datefin: new Date().toISOString().slice(0, 10),
      status: 'pending',
      reference,
      payload: JSON.stringify({
        kind: 'wallet_topup',
        user_id: userId,
        amount,
        currency,
        gateway_amount: gatewayAmount,
        gateway_currency: gatewayCurrency,
        payment_method: method,
        network,
        country,
        phone: phone || null,
      }),
      created_at: new Date().toISOString(),
    });
    if (insertError) {
      return json({ error: `Impossible d’enregistrer la recharge : ${insertError.message}` }, 500);
    }

    return json({
      reference,
      shopId,
      token: apiKey,
      amount,
      currency,
      gatewayAmount,
      gatewayCurrency,
      configured: true,
    });
  } catch (err) {
    console.error('[zifek-wallet-topup]', err);
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});
