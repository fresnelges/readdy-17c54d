import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ─────────────────────────────────────────────────────────────
// zifek-shop-payment — paiement d'une commande de boutique via la MODALE
// FeexPay (même méthode que la page « /dashboard/abonnement/choisir »).
//
// action = "prepare" : vérifie la commande, l'autorisation du commerce et
//                      le moyen activé, puis crée une intention de paiement
//                      (référence SHOP-<id>-…) et renvoie les identifiants
//                      de la modale (Shop ID + jeton) avec le montant converti.
// action = "verify"  : interroge réellement FeexPay pour connaître l'état de
//                      la transaction, puis délègue la confirmation au
//                      webhook interne (feexpay-callback) qui crédite le
//                      commerce et débloque les produits digitaux.
// ─────────────────────────────────────────────────────────────

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const LIVE_API_URL = 'https://api-v2.feexpay.me';
const FEEXPAY_MIN_AMOUNT = 100;
const FEEXPAY_MAX_AMOUNT = 2000000;
const FEEXPAY_CURRENCY = 'XOF';

const SUCCESS_STATES = new Set([
  'success', 'successful', 'paid', 'completed', 'approved', 'complete', 'ok', 'succeeded',
]);
const FAILURE_STATES = new Set([
  'failed', 'failure', 'declined', 'cancelled', 'canceled', 'expired',
  'rejected', 'error', 'refused', 'refuse', 'reversed',
]);

const REASON_LABELS: Record<string, string> = {
  LOW_BALANCE_OR_PAYEE_LIMIT_REACHED_OR_NOT_ALLOWED:
    'Fonds insuffisants ou plafond atteint sur le compte Mobile Money.',
  INVALID_PHONE_NUMBER: 'Numéro Mobile Money invalide.',
  PAYER_NOT_FOUND: 'Compte Mobile Money introuvable.',
  PAYER_NOT_ALLOWED: 'Ce compte Mobile Money n’est pas autorisé à payer.',
  TRANSACTION_NOT_ALLOWED: 'Transaction non autorisée par l’opérateur.',
  USER_CANCELLED: 'Paiement annulé sur le téléphone.',
  TIMEOUT: 'Délai dépassé : la demande n’a pas été validée sur le téléphone.',
  INSUFFICIENT_FUNDS: 'Fonds insuffisants sur le compte Mobile Money.',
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

function toStr(value: unknown): string {
  if (value == null) return '';
  return String(value).trim();
}

function toNumber(value: unknown): number {
  const n = Number(String(value ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function normalizeBaseUrl(raw: unknown): string {
  const value = toStr(raw);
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

interface GatewayStatus {
  status: string;
  message: string;
  reason: string;
  amount: number | null;
  currency: string;
}

/** Interroge FeexPay : renvoie l'état réel de la transaction (ou null). */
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
      const status = toStr(nested?.status || nested?.transaction_status || nested?.state).toLowerCase();
      if (!status) continue;
      const amount = Number(toStr(nested?.amount));
      return {
        status,
        message: toStr(nested?.message || nested?.error_message || nested?.detail),
        reason: toStr(nested?.reason || nested?.error_code || nested?.code),
        amount: Number.isFinite(amount) && amount > 0 ? amount : null,
        currency: toStr(nested?.currency || nested?.devise).toUpperCase(),
      };
    } catch {
      /* réseau / timeout : on tente l'URL suivante */
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

function failureLabel(g: GatewayStatus): string {
  const message = g.message && !/^(failed|failure|declined).?$/i.test(g.message) ? g.message : '';
  if (message) return message;
  const known = REASON_LABELS[g.reason.toUpperCase()];
  if (known) return known;
  if (g.reason) return `Motif opérateur : ${g.reason}.`;
  return 'Paiement refusé par l’opérateur.';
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

    const action = toStr(body.action) || 'prepare';
    const orderId = Number(body.orderId);
    if (!Number.isFinite(orderId) || orderId <= 0) return json({ error: 'Commande invalide.' }, 400);

    // 1. Configuration plateforme + moyen FeexPay
    const { data: settings } = await admin
      .from('platform_payment_settings')
      .select('scope, commission_percent')
      .eq('id', 1)
      .maybeSingle();
    const scope = settings?.scope === 'all' ? 'all' : 'subscriptions';
    let commissionPercent = toNumber(settings?.commission_percent) || 6;

    const { data: provider } = await admin
      .from('payment_providers')
      .select('enabled, public_key, config, label')
      .eq('provider', 'feexpay')
      .maybeSingle();
    if (!provider || provider.enabled === false) {
      return json({ error: "Le paiement Mobile Money / carte n'est pas activé par la plateforme." }, 400);
    }
    const config = (provider.config || {}) as Record<string, unknown>;
    const shopId = toStr(provider.public_key);
    const apiKey = toStr(config.api_key);
    const apiUrl = normalizeBaseUrl(config.api_url);
    if (!shopId || !apiKey) {
      return json({ error: 'Identifiants FeexPay incomplets côté plateforme.' }, 400);
    }

    // 2. Commande
    const { data: order } = await admin
      .from('commande')
      .select('id, idvendeur, totalttc, monaie, nomclient, tel, email, user_id, statut_com_vendeur, sommepayee')
      .eq('id', orderId)
      .maybeSingle();
    if (!order) return json({ error: 'Commande introuvable.' }, 404);

    const merchantId = Number(order.idvendeur) || 0;
    const orderTotal = toNumber(order.totalttc);
    const orderCurrency = (toStr(order.monaie) || 'MAD').toUpperCase();
    if (orderTotal <= 0) return json({ error: 'Montant de commande invalide.' }, 400);

    // 3. Autorisation du commerce (portée globale ou accès nominatif)
    let accessRow: { enabled?: boolean; commission_percent?: number | null } | null = null;
    if (merchantId > 0) {
      const { data: acc } = await admin
        .from('merchant_payment_access')
        .select('enabled, commission_percent, payment_methods')
        .eq('commerce_id', merchantId)
        .maybeSingle();
      accessRow = (acc as { enabled?: boolean; commission_percent?: number | null } | null) || null;
    }
    const merchantEnabled = scope === 'all' || accessRow?.enabled === true;
    if (!merchantEnabled) {
      return json({
        error: "Le paiement en ligne n'est pas encore activé pour cette boutique.",
        reason: 'merchant_not_enabled',
      }, 403);
    }
    if (accessRow && toNumber(accessRow.commission_percent) > 0) {
      commissionPercent = toNumber(accessRow.commission_percent);
    }

    // 4. Commande déjà encaissée ? On ne touche plus à rien.
    const alreadyPaid = toNumber(order.sommepayee) > 0
      || ['confirmée', 'preparee', 'préparation', 'expédiée', 'livrée'].includes(toStr(order.statut_com_vendeur).toLowerCase());
    if (alreadyPaid) {
      return json({ status: 'paid', orderId, amount: orderTotal, currency: orderCurrency, message: 'Cette commande est déjà payée.' });
    }

    if (action === 'verify') {
      const reference = toStr(body.reference);
      if (!reference) return json({ error: 'Référence de paiement manquante.' }, 400);

      // Indice fourni par le SDK FeexPay juste après le paiement : quand la
      // modale indique « payé », le client ne doit JAMAIS rester bloqué en
      // « attente de confirmation ». On vérifie tout de même le propriétaire
      // de la commande (JWT) avant de valider côté serveur.
      const widgetStatus = toStr(body.widgetStatus).toLowerCase();
      const widgetConfirmed = SUCCESS_STATES.has(widgetStatus);

      const callerOwnsOrder = async (): Promise<boolean> => {
        const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
        const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
        if (!token || !anonKey) return false;
        try {
          const authClient = createClient(supabaseUrl, anonKey, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { data, error } = await authClient.auth.getUser(token);
          if (error || !data?.user) return false;
          const authId = data.user.id;
          const orderUserId = toStr(order.user_id);
          if (!orderUserId) return false;
          if (orderUserId === authId) return true;
          const numericId = Number(orderUserId);
          if (!Number.isFinite(numericId) || numericId <= 0) return false;
          const { data: owner } = await admin
            .from('users')
            .select('auth_user_id')
            .eq('id', numericId)
            .maybeSingle();
          return toStr((owner as { auth_user_id?: string } | null)?.auth_user_id) === authId;
        } catch {
          return false;
        }
      };

      const { data: paymentRow } = await admin
        .from('zifek_payments')
        .select('id, status, amount, currency, reference, payload')
        .eq('reference', reference)
        .maybeSingle();
      const payment = paymentRow as Record<string, unknown> | null;
      if (!payment && !reference.startsWith(`SHOP-${orderId}-`)) {
        return json({ error: 'Référence de paiement inconnue pour cette commande.' }, 404);
      }
      if (payment && toStr(payment.status).toLowerCase() === 'paid') {
        return json({ status: 'paid', orderId, amount: toNumber(payment.amount), currency: toStr(payment.currency) });
      }

      // On interroge réellement l'opérateur (plusieurs tentatives : la
      // passerelle peut répondre « pending » juste après la validation).
      let gateway: GatewayStatus | null = null;
      const transactionReference = toStr(body.transactionReference);
      const refsToTry = [transactionReference, reference].filter((r): r is string => Boolean(r));
      // Si la modale a déjà confirmé le paiement, une seule interrogation
      // suffit : inutile de faire attendre le client plusieurs cycles.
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
        // On laisse le webhook interne marquer le refus (journal + statut).
        await fetch(`${supabaseUrl}/functions/v1/feexpay-callback`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            callback_info: reference,
            reference,
            status: 'failed',
            amount: gateway.amount ?? null,
            currency: gateway.currency || null,
            reason: gateway.reason || null,
            message: gateway.message || null,
          }),
        }).catch(() => null);
        return json({ status: 'failed', orderId, message: failureLabel(gateway), gatewayReason: gateway.reason || null });
      }

      /** Encaisse la commande via le webhook interne (statut, wallet, digital). */
      const confirmPaid = async (): Promise<Record<string, unknown> | null> => {
        const confirmRes = await fetch(`${supabaseUrl}/functions/v1/feexpay-callback`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            callback_info: reference,
            reference,
            status: 'success',
            amount: gateway?.amount ?? null,
            currency: gateway?.currency || null,
          }),
        });
        const confirmBody = (await confirmRes.json().catch(() => null)) as Record<string, unknown> | null;
        if (confirmBody?.ok === false) return null;
        return {
          status: 'paid',
          orderId,
          amount: toNumber(payment?.amount) || orderTotal,
          currency: toStr(payment?.currency) || orderCurrency,
        };
      };

      if (gateway && SUCCESS_STATES.has(gateway.status)) {
        // Confirmation déléguée au webhook interne : c'est LUI qui encaisse
        // (statut commande, portefeuille du commerce, accès digital).
        const paid = await confirmPaid();
        if (!paid) {
          return json({
            status: 'pending',
            orderId,
            message: 'Le paiement est confirmé côté opérateur, la commande est en cours de mise à jour.',
          });
        }
        return json(paid);
      }

      // ✅ La modale FeexPay a confirmé le paiement sur le téléphone, mais la
      // passerelle n'a pas encore publié son statut. Le client ne doit pas
      // rester bloqué en « attente » : on encaisse immédiatement, mais
      // uniquement pour le propriétaire authentifié de la commande.
      if (widgetConfirmed && (await callerOwnsOrder())) {
        const paid = await confirmPaid();
        if (paid) return json(paid);
      }

      return json({
        status: 'pending',
        orderId,
        gatewayStatus: gateway?.status || null,
        message: 'Le paiement n’est pas encore confirmé par l’opérateur. Validez la demande sur votre téléphone puis actualisez.',
      });
    }

    // ── action = prepare ────────────────────────────────────────
    const requested = toNumber(body.amount) || orderTotal;
    if (requested + 0.01 < orderTotal) {
      return json({
        error: `Le montant à payer ne peut pas être inférieur au total de la commande (${orderTotal.toLocaleString('fr-FR')} ${orderCurrency}).`,
      }, 400);
    }

    const gatewayCountry = (toStr(body.country) || toStr(config.country)).toUpperCase();
    const gatewayCurrency = toStr(body.gatewayCurrency).toUpperCase() || resolveGatewayCurrency(gatewayCountry);
    const rate = resolveXofRate(orderCurrency, config);
    const isCfa = (c: string) => c === 'XOF' || c === 'XAF';
    const gatewayAmount = orderCurrency === gatewayCurrency || (isCfa(orderCurrency) && isCfa(gatewayCurrency))
      ? Math.round(requested)
      : Math.round(requested * rate);

    if (gatewayAmount < FEEXPAY_MIN_AMOUNT) {
      return json({ error: `Montant trop faible : le minimum est de ${FEEXPAY_MIN_AMOUNT} ${gatewayCurrency}.` }, 400);
    }
    if (gatewayAmount > FEEXPAY_MAX_AMOUNT) {
      return json({ error: `Montant trop élevé : le maximum est de ${FEEXPAY_MAX_AMOUNT} ${gatewayCurrency}.` }, 400);
    }

    const network = toStr(body.network) || toStr(config.network);
    const method = toStr(body.method).toLowerCase() === 'card' ? 'card' : 'mobile_money';
    const reference = `SHOP-${orderId}-${Date.now()}`;
    const commissionAmount = Math.round(requested * commissionPercent) / 100;
    const origin = toStr(body.origin);
    const basePath = toStr(body.basePath).replace(/\/+$/, '');

    try {
      await admin.from('zifek_payments').insert({
        user_id: merchantId,
        amount: requested,
        currency: orderCurrency,
        method: 'shop_feexpay',
        period_months: 1,
        datedebut: new Date().toISOString().slice(0, 10),
        datefin: new Date().toISOString().slice(0, 10),
        status: 'pending',
        reference,
        payload: JSON.stringify({
          kind: 'shop_order',
          order_id: orderId,
          payment_method: method,
          network,
          gateway_amount: gatewayAmount,
          gateway_currency: gatewayCurrency,
          commission_percent: commissionPercent,
          commission_amount: commissionAmount,
          amount_requested: requested,
          return_url: `${origin}${basePath}/checkout?order=${orderId}`,
        }),
        created_at: new Date().toISOString(),
      });
    } catch (e) {
      console.error('[zifek-shop-payment] insert payment', e);
      return json({ error: 'Impossible d’enregistrer la demande de paiement.' }, 500);
    }

    try {
      await admin
        .from('commande')
        .update({ methodepayment: 'Zifek en ligne', commission_amount: commissionAmount })
        .eq('id', orderId);
    } catch (e) {
      console.error('[zifek-shop-payment] update order', e);
    }

    return json({
      reference,
      shopId,
      token: apiKey,
      amount: requested,
      currency: orderCurrency,
      gatewayAmount,
      gatewayCurrency,
      commissionPercent,
      configured: true,
    });
  } catch (err) {
    console.error('[zifek-shop-payment]', err);
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});
