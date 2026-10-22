import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Callback FeexPay (webhook).
// FeexPay rappelle cette fonction après un « request to pay ». Elle :
//   1) retrouve l'abonnement correspondant (référence interne placée dans
//      `callback_info`, retrouvée via `callback_info` / `reference`) ;
//   2) le passe en « payé » et recalcule la prochaine échéance ;
//   3) crédite la commission du parrain (portefeuille + journal).
// Fonction PUBLIQUE (webhook) : verify_jwt = false.
// ─────────────────────────────────────────────────────────────

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

const SUCCESS_STATES = new Set(['success', 'successful', 'paid', 'completed', 'approved', 'complete', 'ok', 'succeeded']);
/** Statuts qui signifient réellement « le client n'a pas payé ». */
const FAILURE_STATES = new Set([
  'failed', 'failure', 'declined', 'cancelled', 'canceled', 'expired',
  'rejected', 'error', 'refused', 'refuse', 'reversed',
]);

/** Motifs opérateur connus → explication lisible pour le marchand. */
const REASON_LABELS: Record<string, string> = {
  LOW_BALANCE_OR_PAYEE_LIMIT_REACHED_OR_NOT_ALLOWED:
    'Fonds insuffisants ou plafond atteint sur le compte Mobile Money.',
  INVALID_PHONE_NUMBER: 'Numéro Mobile Money invalide.',
  PAYER_NOT_FOUND: 'Compte Mobile Money introuvable.',
  PAYER_NOT_ALLOWED: 'Ce compte Mobile Money n’est pas autorisé à payer.',
  TRANSACTION_NOT_ALLOWED: 'Transaction non autorisée par l’opérateur.',
  USER_CANCELLED: 'Paiement annulé sur le téléphone du client.',
  TIMEOUT: 'Délai dépassé : la demande n’a pas été validée sur le téléphone.',
  INSUFFICIENT_FUNDS: 'Fonds insuffisants sur le compte Mobile Money.',
};

function toStr(value: unknown): string {
  if (value == null) return '';
  return String(value).trim();
}

function pickString(obj: Record<string, unknown>, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (v != null && toStr(v) !== '') return toStr(v);
  }
  return '';
}

/**
 * FeexPay renvoie parfois notre `callback_info` comme une CHAÎNE JSON.
 * On déplie ces références pour retrouver la vraie référence interne
 * (`ZIFSUB-…` / `SHOP-…`) et la placer en tête de liste : c'est elle qui
 * sert d'identifiant d'appariement et de `last_payment_id`.
 */
function normalizeCandidates(raw: string[]): string[] {
  const out: string[] = [];
  const add = (value: string) => {
    const clean = value.trim();
    if (clean && !out.includes(clean)) out.push(clean);
  };

  raw.forEach((candidate) => {
    add(candidate);
    const trimmed = candidate.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('"')) {
      try {
        const parsed = JSON.parse(trimmed) as Record<string, unknown>;
        if (parsed.reference) add(toStr(parsed.reference));
      } catch {
        /* pas du JSON : on garde la valeur brute */
      }
    }
  });

  const internal = out.filter((c) => /^(ZIFSUB|SHOP)-\d+/i.test(c));
  const rest = out.filter((c) => !internal.includes(c));
  return [...internal, ...rest];
}

/** Explication lisible d'un refus (message opérateur prioritaire). */
function declineLabel(payload: Record<string, unknown>): string {
  const reason = pickString(payload, ['reason', 'error_code', 'code']);
  const message = pickString(payload, ['message', 'error_message', 'errorMessage', 'detail']);
  const cleanMessage = message && !/^(failed|failure|declined).?$/i.test(message) ? message : '';
  if (cleanMessage) return cleanMessage;
  const known = REASON_LABELS[reason.toUpperCase()];
  if (known) return known;
  if (reason) return `Motif opérateur : ${reason}.`;
  return 'Paiement refusé par l’opérateur.';
}

function maskPhone(raw: unknown): string | null {
  const digits = toStr(raw).replace(/\D/g, '');
  if (!digits) return null;
  if (digits.length <= 3) return digits;
  return `${'•'.repeat(Math.min(digits.length - 3, 9))}${digits.slice(-3)}`;
}

/** Faits utiles au diagnostic, lus dans la charge utile FeexPay. */
function gatewayFacts(payload: Record<string, unknown>): Record<string, unknown> {
  const amount = Number(pickString(payload, ['amount', 'montant']));
  return {
    gateway_amount: Number.isFinite(amount) && amount > 0 ? amount : null,
    gateway_currency: pickString(payload, ['currency', 'devise']).toUpperCase() || null,
    operator: pickString(payload, ['reseau', 'operator', 'network', 'method']) || null,
    country: pickString(payload, ['country', 'pays']) || null,
    phone: maskPhone(pickString(payload, ['phoneNumber', 'phone', 'customer_phone', 'numero'])),
  };
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

/**
 * Journalise un paiement refusé/échoué reçu par le webhook FeexPay.
 * On conserve la réponse brute du fournisseur pour le diagnostic.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function logDeclinedPayment(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  row: Record<string, unknown>,
  gateway?: Record<string, unknown>,
): Promise<void> {
  const reference = toStr(row.reference);

  // FeexPay relivre souvent le même événement : on évite d'empiler
  // plusieurs lignes identiques dans le journal des paiements.
  try {
    if (reference) {
      const since = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const { data: duplicate } = await admin
        .from('payment_attempt_logs')
        .select('id')
        .eq('provider', 'feexpay')
        .eq('status', 'declined')
        .eq('reference', reference)
        .gte('created_at', since)
        .limit(1)
        .maybeSingle();
      if (duplicate) return;
    }
  } catch {
    /* dédoublonnage best-effort */
  }

  try {
    await admin.from('payment_attempt_logs').insert({
      provider: 'feexpay',
      status: 'declined',
      created_at: new Date().toISOString(),
      ...(gateway || {}),
      ...row,
    });
  } catch (e) {
    console.error('[feexpay-callback] payment attempt log', e);
  }
}

/**
 * Journalise un webhook FeexPay qui n'a pu être apparié à aucune ligne.
 * C'est souvent le signe d'une référence perdue ou d'un shop mal configuré.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function logUnmatchedCallback(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  reason: string,
  payload: Record<string, unknown>,
  candidates: string[],
): Promise<void> {
  try {
    await admin.from('payment_attempt_logs').insert({
      provider: 'feexpay',
      flow: 'subscription',
      status: 'unmatched',
      http_status: 200,
      reference: candidates[0] || null,
      error_message: `Webhook FeexPay non apparié — ${reason}.`,
      raw_response: JSON.stringify({ reason, candidates, payload }).slice(0, 4000),
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    console.error('[feexpay-callback] unmatched log', e);
  }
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

    const url = new URL(req.url);
    let payload: Record<string, unknown> = {};
    if (req.method === 'POST') {
      const text = await req.text();
      if (text) {
        try { payload = JSON.parse(text) as Record<string, unknown>; } catch {
          const params = new URLSearchParams(text);
          payload = Object.fromEntries(params.entries());
        }
      }
    }
    url.searchParams.forEach((v, k) => { if (!(k in payload)) payload[k] = v; });

    const nested = (payload.data && typeof payload.data === 'object' ? payload.data : {}) as Record<string, unknown>;
    const merged: Record<string, unknown> = { ...nested, ...payload };

    // FeexPay renvoie son propre `reference` ET notre `callback_info`.
    // On collecte toutes les références possibles pour apparier l'abonnement.
    const refKeys = [
      'callback_info', 'reference', 'merchant_reference', 'external_reference',
      'transaction_reference', 'payment_reference', 'ref', 'order_id', 'orderId',
    ];
    const rawCandidates: string[] = [];
    for (const k of refKeys) {
      const v = pickString(merged, [k]);
      if (v && !rawCandidates.includes(v)) rawCandidates.push(v);
    }
    const candidates = normalizeCandidates(rawCandidates);
    const status = pickString(merged, ['status', 'payment_status', 'transaction_status', 'state', 'statut']).toLowerCase();

    if (candidates.length === 0) {
      await logUnmatchedCallback(admin, 'reference_manquante', payload, []);
      return json({ ok: false, reason: 'reference_manquante' });
    }

    // ── Paiement d'une commande de BOUTIQUE (référence « SHOP-<id>-… »).
    // On confirme la commande, on marque la transaction payée et on prévient
    // le marchand : jusqu'ici, seuls les abonnements étaient traités.
    const shopRef = candidates.find((c) => /^SHOP-\d+-/i.test(c));
    if (shopRef) {
      const shopResult = await confirmShopPayment(admin, shopRef, candidates, status, merged);
      return json(shopResult);
    }

    let subRow: Record<string, unknown> | null = null;

    const { data: byRef } = await admin
      .from('package_subscriptions')
      .select('id, user_id, plan, period, monaie, prix, status')
      .in('last_payment_id', candidates)
      .limit(1)
      .maybeSingle();
    subRow = (byRef as Record<string, unknown> | null) || null;

    if (!subRow) {
      const match = candidates.map((c) => c.match(/ZIFSUB-(\d+)/i)).find(Boolean);
      const subId = match ? Number(match[1]) : 0;
      if (subId) {
        const { data: byId } = await admin
          .from('package_subscriptions')
          .select('id, user_id, plan, period, monaie, prix, status')
          .eq('id', subId)
          .maybeSingle();
        subRow = (byId as Record<string, unknown> | null) || null;
      }
    }

    if (!subRow) {
      // Aucun abonnement ne correspond : on conserve quand même la trace brute
      // du webhook pour pouvoir diagnostiquer une confirmation perdue.
      await logUnmatchedCallback(admin, 'abonnement_introuvable', payload, candidates);
      return json({ ok: false, reason: 'abonnement_introuvable', candidates });
    }

    // Un abonnement déjà réglé ne doit JAMAIS repasser en échec : FeexPay
    // peut renvoyer un webhook tardif ou un doublon négatif.
    if (toStr(subRow.status).toLowerCase() === 'paid') {
      return json({ ok: true, already: true, subscriptionId: subRow.id });
    }

    // Statut intermédiaire (en attente, en cours…) : on ne touche à rien.
    if (status && !SUCCESS_STATES.has(status) && !FAILURE_STATES.has(status)) {
      return json({ ok: true, pending: true, subscriptionId: subRow.id, status });
    }

    if (FAILURE_STATES.has(status)) {
      const detail = declineLabel(merged);
      await logDeclinedPayment(admin, {
        flow: 'subscription',
        subscription_id: Number(subRow.id) || null,
        user_id: subRow.user_id != null ? String(subRow.user_id) : null,
        amount: Number(subRow.prix) || null,
        currency: toStr(subRow.monaie) || null,
        reference: candidates[0] || null,
        error_code: pickString(merged, ['reason', 'error_code', 'code']) || null,
        error_message: `Paiement refusé — ${detail}`,
        http_status: 200,
        raw_response: JSON.stringify(payload).slice(0, 4000),
      }, gatewayFacts(merged));
      await admin
        .from('package_subscriptions')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', subRow.id);
      return json({ ok: false, reason: 'paiement_non_reussi', status, detail });
    }

    const userId = Number(subRow.user_id) || 0;
    const period = toStr(subRow.period) || 'monthly';

    let freeMonths = 0;
    if (userId) {
      const { data: u } = await admin
        .from('users')
        .select('parrainage_mois_gratuits')
        .eq('id', userId)
        .maybeSingle();
      freeMonths = Number((u as { parrainage_mois_gratuits?: number } | null)?.parrainage_mois_gratuits) || 0;
    }

    const today = new Date();
    const months = (period === 'yearly' ? 12 : 1) + freeMonths;
    const next = addMonths(today, months);
    const fmt = (d: Date) => d.toISOString().split('T')[0];

    const { error: upErr } = await admin
      .from('package_subscriptions')
      .update({
        status: 'paid',
        start_date: fmt(today),
        next_billing_date: fmt(next),
        last_payment_id: candidates[0],
        updated_at: new Date().toISOString(),
      })
      .eq('id', subRow.id);
    if (upErr) return json({ ok: false, reason: upErr.message }, 500);

    try {
      const montant = Number(subRow.prix) || 0;
      await creditReferralCommission(admin, {
        filleulId: userId,
        plan: toStr(subRow.plan),
        montant,
      });
    } catch { /* best-effort */ }

    return json({ ok: true, subscriptionId: subRow.id, reference: candidates[0] });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});

/**
 * Confirme le paiement d'une commande de boutique :
 *  • marque la transaction `zifek_payments` comme payée ;
 *  • passe la commande en « Confirmée » avec le montant encaissé ;
 *  • notifie le marchand (cloche du dashboard + notification du socle).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function confirmShopPayment(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  internalReference: string,
  candidates: string[],
  status: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const orderMatch = internalReference.match(/^SHOP-(\d+)-/i);
  let orderId = orderMatch ? Number(orderMatch[1]) : 0;

  let payment: Record<string, unknown> | null = null;
  const { data: byReference } = await admin
    .from('zifek_payments')
    .select('id, user_id, amount, currency, status, reference, payload')
    .in('reference', candidates)
    .limit(1)
    .maybeSingle();
  payment = (byReference as Record<string, unknown> | null) || null;

  if (!payment && orderId) {
    const { data: byPayload } = await admin
      .from('zifek_payments')
      .select('id, user_id, amount, currency, status, reference, payload')
      .eq('method', 'shop_feexpay')
      .like('payload', `%"order_id":${orderId}%`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    payment = (byPayload as Record<string, unknown> | null) || null;
  }

  if (!payment) {
    return { ok: false, reason: 'paiement_boutique_introuvable', orderId, candidates };
  }

  let paymentPayload: Record<string, unknown> = {};
  try {
    paymentPayload = payment.payload ? JSON.parse(String(payment.payload)) : {};
  } catch {
    paymentPayload = {};
  }
  orderId = Number(paymentPayload.order_id) || orderId;

  const paymentId = Number(payment.id) || 0;
  const merchantId = Number(payment.user_id) || 0;

  if (toStr(payment.status).toLowerCase() === 'paid') {
    return { ok: true, already: true, kind: 'shop_order', orderId };
  }

  // Statut intermédiaire : aucune modification métier.
  if (status && !SUCCESS_STATES.has(status) && !FAILURE_STATES.has(status)) {
    return { ok: true, pending: true, kind: 'shop_order', orderId, status };
  }

  if (FAILURE_STATES.has(status)) {
    const detail = declineLabel(payload);
    await logDeclinedPayment(admin, {
      flow: 'shop_order',
      order_id: orderId || null,
      user_id: merchantId > 0 ? String(merchantId) : null,
      amount: Number(payment.amount) || null,
      currency: toStr(payment.currency) || null,
      reference: internalReference || candidates[0] || null,
      error_code: pickString(payload, ['reason', 'error_code', 'code']) || null,
      error_message: `Paiement boutique refusé — ${detail}`,
      http_status: 200,
      raw_response: JSON.stringify({ internalReference, candidates, status, payload }).slice(0, 4000),
    }, gatewayFacts(payload));
    await admin
      .from('zifek_payments')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('id', paymentId);
    return { ok: false, reason: 'paiement_non_reussi', orderId, status, detail };
  }

  const amount = Number(payment.amount) || 0;
  const currency = toStr(payment.currency) || 'MAD';
  const now = new Date().toISOString();

  await admin
    .from('zifek_payments')
    .update({
      status: 'paid',
      updated_at: now,
      payload: JSON.stringify({ ...paymentPayload, paid_at: now, gateway_status: status || 'success' }),
    })
    .eq('id', paymentId);

  if (!orderId) {
    return { ok: true, kind: 'shop_order', orderId: 0, paymentId, amount, currency };
  }

  const { data: order } = await admin
    .from('commande')
    .select('id, idvendeur, totalttc, monaie, nomclient')
    .eq('id', orderId)
    .maybeSingle();

  const total = Number(order?.totalttc) || amount;
  const orderCurrency = toStr(order?.monaie) || currency;

  await admin
    .from('commande')
    .update({ statut_com_vendeur: 'Confirmée', sommepayee: String(total), restant: '0' })
    .eq('id', orderId);

  const ownerId = Number(order?.idvendeur) || merchantId;
  const message = `Paiement reçu — commande #${orderId} — ${total.toLocaleString('fr-FR')} ${orderCurrency}`;

  if (ownerId > 0) {
    try {
      await admin.from('notifications').insert({
        user_id: ownerId,
        sender_id: 0,
        type: 'order_payment',
        message,
        is_read: 0,
        created_at: now,
      });
    } catch { /* best-effort */ }

    try {
      await admin.from('core_notifications').insert({
        recipient_user_id: ownerId,
        channel: 'in_app',
        type: 'order_payment',
        title: 'Paiement reçu',
        body: message,
        entity_type: 'order',
        entity_id: String(orderId),
        status: 'pending',
        metadata: { order_id: orderId, amount: total, currency: orderCurrency, payment_id: paymentId },
        created_at: now,
      });
    } catch { /* best-effort */ }
  }

  return { ok: true, kind: 'shop_order', orderId, paymentId, amount: total, currency: orderCurrency };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function creditReferralCommission(
  admin: any,
  params: { filleulId: number; plan?: string; montant: number },
): Promise<void> {
  const { filleulId, montant } = params;
  if (!filleulId || !Number.isFinite(montant) || montant <= 0) return;

  const { data: user } = await admin
    .from('users')
    .select('id, code_parrainage, parrain_id, nomcommerce, name')
    .eq('id', filleulId)
    .maybeSingle();
  const code = toStr(user?.code_parrainage);
  const parrainId = user?.parrain_id != null ? Number(user.parrain_id) : null;
  if (!code || !parrainId) return;

  const { data: codeRow } = await admin
    .from('parrainage_codes')
    .select('id, code, partner_name, pourcentage, mois_gratuits')
    .ilike('code', code)
    .eq('actif', true)
    .maybeSingle();
  if (!codeRow) return;

  const pourcentage = Number(codeRow.pourcentage) || 0;
  const commission = Math.round(montant * (pourcentage / 100) * 100) / 100;

  let parrainName = toStr(codeRow.partner_name);
  if (!parrainName) {
    const { data: parrain } = await admin
      .from('users')
      .select('nomcommerce, name')
      .eq('id', parrainId)
      .maybeSingle();
    parrainName = toStr(parrain?.nomcommerce) || toStr(parrain?.name);
  }

  await admin.from('parrainage_commissions').insert({
    code,
    code_id: codeRow.id,
    parrain_id: parrainId,
    parrain_name: parrainName,
    filleul_id: filleulId,
    filleul_name: toStr(user?.nomcommerce) || toStr(user?.name),
    plan: params.plan || '',
    montant,
    pourcentage,
    commission,
    mois_gratuits: Number(codeRow.mois_gratuits) || 0,
    statut: 'creditee',
  });

  if (commission > 0) {
    const { data: p } = await admin.from('users').select('solde').eq('id', parrainId).maybeSingle();
    const newSolde = (Number(p?.solde) || 0) + commission;
    await admin.from('users').update({ solde: newSolde }).eq('id', parrainId);
    await admin.from('wallet_transactions').insert({
      user_id: parrainId,
      type: 'recharge',
      montant: commission,
      methode: 'parrainage',
      statut: 'complete',
      reference: code,
      note: `Commission parrainage — code ${code}`,
    });
  }
}
