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

/** Taux de conversion vers le franc CFA (base commune des conversion Zifek). */
const DEFAULT_XOF_RATES: Record<string, number> = {
  XOF: 1, XAF: 1, MAD: 61, DHS: 61, EUR: 655.957, USD: 600, GBP: 780, CHF: 740,
  CAD: 440, AUD: 400, DZD: 4.5, TND: 195, EGP: 12, GNF: 0.07, CDF: 0.21, MRU: 15.3,
  AED: 163, SAR: 160, QAR: 165, TRY: 17, NGN: 0.4, GHS: 40, KES: 4.6, ZAR: 33,
  JPY: 4, CNY: 83, INR: 7.2, BRL: 110, MXN: 31,
};

function resolveXofRate(currency: string, config: Record<string, unknown>): number {
  const code = currency.toUpperCase();
  const rates = (config?.xof_rates || {}) as Record<string, unknown>;
  const mapRate = Number(String(rates[code] ?? '').replace(/[^\d.-]/g, ''));
  if (Number.isFinite(mapRate) && mapRate > 0) return mapRate;
  const globalRate = Number(String(config?.xof_rate ?? '').replace(/[^\d.-]/g, ''));
  if (Number.isFinite(globalRate) && globalRate > 0) return globalRate;
  const fallback = DEFAULT_XOF_RATES[code];
  return Number(fallback) > 0 ? Number(fallback) : 1;
}

/**
 * Convertit un montant encaissé dans la devise du compte du bénéficiaire
 * (commerçant ou client). Le portefeuille Zifek est toujours tenu dans la
 * devise du compte : on ne crédite jamais un montant en devise étrangère.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function toAccountAmount(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  userId: number,
  amount: number,
  fromCurrency: string,
): Promise<{ amount: number; currency: string }> {
  if (!userId || !(amount > 0)) return { amount: 0, currency: fromCurrency };
  try {
    const { data: user } = await admin.from('users').select('monaie').eq('id', userId).maybeSingle();
    const target = toStr((user as { monaie?: string } | null)?.monaie).toUpperCase() || fromCurrency.toUpperCase();
    const source = fromCurrency.toUpperCase();
    if (!target || target === source) return { amount, currency: target || source };

    const { data: provider } = await admin
      .from('payment_providers')
      .select('config')
      .eq('provider', 'feexpay')
      .maybeSingle();
    const config = ((provider?.config || {}) as Record<string, unknown>);
    const fromRate = resolveXofRate(source, config);
    const toRate = resolveXofRate(target, config);
    const converted = Math.round((amount * fromRate / toRate) * 100) / 100;
    return { amount: converted > 0 ? converted : amount, currency: target };
  } catch {
    return { amount, currency: fromCurrency };
  }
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

  const internal = out.filter((c) => /^(ZIFSUB|SHOP|BOOK|WALLET)-\d+/i.test(c));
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

/**
 * Confirme le paiement d'une inscription à un événement (référence « EVT-<id>-… »).
 * La place est confirmée uniquement ici, et le commerce est crédité du net.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function confirmEventPayment(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  internalReference: string,
  candidates: string[],
  status: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const match = internalReference.match(/^EVT-(\d+)-/i);
  let registrationId = match ? Number(match[1]) : 0;

  const { data: paymentRow } = await admin
    .from('zifek_payments')
    .select('id, user_id, amount, currency, status, reference, payload')
    .in('reference', candidates)
    .limit(1)
    .maybeSingle();

  const payment = paymentRow as Record<string, unknown> | null;
  if (!payment) {
    return { ok: false, reason: 'paiement_inscription_evenement_introuvable', registrationId, candidates };
  }

  let paymentPayload: Record<string, unknown> = {};
  try {
    paymentPayload = payment.payload ? JSON.parse(String(payment.payload)) : {};
  } catch {
    paymentPayload = {};
  }
  registrationId = Number(paymentPayload.registration_id) || registrationId;
  const paymentId = Number(payment.id) || 0;
  const merchantId = Number(payment.user_id) || 0;

  if (toStr(payment.status).toLowerCase() === 'paid') {
    return { ok: true, already: true, kind: 'event_registration', registrationId };
  }

  if (status && !SUCCESS_STATES.has(status) && !FAILURE_STATES.has(status)) {
    return { ok: true, pending: true, kind: 'event_registration', registrationId, status };
  }

  if (FAILURE_STATES.has(status)) {
    const detail = declineLabel(payload);
    await logDeclinedPayment(admin, {
      flow: 'event',
      user_id: merchantId > 0 ? String(merchantId) : null,
      amount: Number(payment.amount) || null,
      currency: toStr(payment.currency) || null,
      reference: internalReference || candidates[0] || null,
      error_code: pickString(payload, ['reason', 'error_code', 'code']) || null,
      error_message: `Paiement inscription refusé — ${detail}`,
      http_status: 200,
      raw_response: JSON.stringify({ internalReference, candidates, status, payload }).slice(0, 4000),
    }, gatewayFacts(payload));

    await admin
      .from('zifek_payments')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('id', paymentId);

    if (registrationId) {
      await admin
        .from('event_registrations')
        .update({ status: 'cancelled', payment_status: 'failed' })
        .eq('id', registrationId);
    }
    return { ok: false, reason: 'paiement_non_reussi', kind: 'event_registration', registrationId, status, detail };
  }

  const amount = Number(payment.amount) || 0;
  const currency = toStr(payment.currency) || 'EUR';
  const now = new Date().toISOString();

  await admin
    .from('zifek_payments')
    .update({
      status: 'paid',
      updated_at: now,
      payload: JSON.stringify({ ...paymentPayload, paid_at: now, gateway_status: status || 'success' }),
    })
    .eq('id', paymentId);

  if (!registrationId) {
    return { ok: true, kind: 'event_registration', registrationId: 0, paymentId, amount, currency };
  }

  // 🔒 La place est confirmée MAINTENANT (paiement encaissé).
  await admin
    .from('event_registrations')
    .update({
      status: 'confirmed',
      payment_status: 'paid',
      paid_at: now,
      payment_reference: internalReference || candidates[0] || null,
    })
    .eq('id', registrationId);

  const commissionAmount = Number(paymentPayload.commission_amount)
    || Math.round(amount * (Number(paymentPayload.commission_percent) || 0)) / 100;
  const netAmount = Math.max(0, Math.round((amount - commissionAmount) * 100) / 100);

  if (merchantId > 0 && netAmount > 0) {
    try {
      const { data: existing } = await admin
        .from('wallet_transactions')
        .select('id')
        .eq('user_id', merchantId)
        .eq('methode', 'vente_evenement')
        .like('note', `%inscription #${registrationId}%`)
        .limit(1)
        .maybeSingle();
      if (!existing) {
        const { data: owner } = await admin.from('users').select('solde').eq('id', merchantId).maybeSingle();
        const credited = await toAccountAmount(admin, merchantId, netAmount, currency);
        if (credited.amount > 0) {
          const next = Math.round((Number(owner?.solde) || 0) + credited.amount);
          await admin.from('users').update({ solde: next }).eq('id', merchantId);
          await admin.from('wallet_transactions').insert({
            user_id: merchantId,
            type: 'recharge',
            montant: credited.amount,
            methode: 'vente_evenement',
            statut: 'complete',
            reference: internalReference || candidates[0] || null,
            note: `Événement payé en ligne — inscription #${registrationId} (net de ${commissionAmount.toLocaleString('fr-FR')} ${currency} de frais)`,
            created_at: now,
          });
        }
      }
    } catch (e) {
      console.error('[feexpay-callback] credit event wallet', e);
    }
  }

  const message = `Inscription payée — événement — ${amount.toLocaleString('fr-FR')} ${currency}`;
  if (merchantId > 0) {
    try {
      await admin.from('notifications').insert({
        user_id: merchantId,
        sender_id: 0,
        type: 'event',
        message,
        is_read: 0,
        created_at: now,
      });
    } catch { /* best-effort */ }
  }

  return { ok: true, kind: 'event_registration', registrationId, paymentId, amount, currency };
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

    // ── Paiement d'une RÉSERVATION ZCalendar (référence « BOOK-<id>-… »).
    // Le créneau n'est bloqué qu'ici, après encaissement réel.
    const bookingRef = candidates.find((c) => /^BOOK-\d+-/i.test(c));
    if (bookingRef) {
      const bookingResult = await confirmBookingPayment(admin, bookingRef, candidates, status, merged);
      return json(bookingResult);
    }

    // ── Paiement d'une INSCRIPTION À UN ÉVÉNEMENT (référence « EVT-<id>-… »).
    // La place n'est confirmée qu'après encaissement réel.
    const eventRef = candidates.find((c) => /^EVT-\d+-/i.test(c));
    if (eventRef) {
      const eventResult = await confirmEventPayment(admin, eventRef, candidates, status, merged);
      return json(eventResult);
    }

    // ── Paiement d'une commande de BOUTIQUE (référence « SHOP-<id>-… »).
    // On confirme la commande, on marque la transaction payée et on prévient
    // le marchand : jusqu'ici, seuls les abonnements étaient traités.
    const shopRef = candidates.find((c) => /^SHOP-\d+-/i.test(c));
    if (shopRef) {
      const shopResult = await confirmShopPayment(admin, shopRef, candidates, status, merged);
      return json(shopResult);
    }

    // ── Recharge de portefeuille Zifek (référence « WALLET-<userId>-… »).
    // Le crédit du solde se fait UNIQUEMENT ici, côté serveur, après
    // confirmation réelle de l'opérateur : impossible à déclencher depuis
    // le navigateur.
    const walletRef = candidates.find((c) => /^WALLET-\d+-/i.test(c));
    if (walletRef) {
      const walletResult = await confirmWalletTopup(admin, walletRef, candidates, status, merged);
      return json(walletResult);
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
    .select('id, idvendeur, totalttc, monaie, nomclient, user_id, items_json')
    .eq('id', orderId)
    .maybeSingle();

  const total = Number(order?.totalttc) || amount;
  const orderCurrency = toStr(order?.monaie) || currency;

  await admin
    .from('commande')
    .update({ statut_com_vendeur: 'Confirmée', sommepayee: String(total), restant: '0' })
    .eq('id', orderId);

  const ownerId = Number(order?.idvendeur) || merchantId;

  // 💰 Crédit immédiat du portefeuille Zifek du marchand : le montant net
  // (après commission plateforme) devient disponible pour un retrait.
  // Le crédit n'a lieu qu'une seule fois (la fonction sort plus haut si la
  // transaction était déjà payée).
  const commissionAmount = Number(paymentPayload.commission_amount)
    || Math.round(total * (Number(paymentPayload.commission_percent) || 0)) / 100;
  const netAmount = Math.max(0, Math.round((total - commissionAmount) * 100) / 100);
  if (ownerId > 0 && netAmount > 0) {
    await creditMerchantWallet(admin, {
      merchantId: ownerId,
      amount: netAmount,
      currency: orderCurrency,
      orderId,
      commission: commissionAmount,
      reference: internalReference || candidates[0] || '',
    });
  }

  // 🎓 Produits digitaux : l'accès est accordé AU MOMENT du paiement confirmé
  // (jamais avant). Le client retrouve ses fichiers dans son espace.
  await grantDigitalAccessForOrder(admin, orderId, order);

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

/**
 * Accorde l'accès aux produits digitaux d'une commande payée.
 * Ligne insérée dans `digital_product_access` + journal d'audit.
 * Best-effort : un échec ne remet pas en cause le paiement.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function grantDigitalAccessForOrder(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  orderId: number,
  order: Record<string, unknown> | null,
): Promise<void> {
  if (!orderId) return;
  const buyerId = Number(order?.user_id);
  const merchantId = Number(order?.idvendeur) || 0;
  if (!Number.isFinite(buyerId) || buyerId <= 0) return;

  let items: { id?: number | string; name?: string }[] = [];
  try {
    const raw = order?.items_json;
    if (Array.isArray(raw)) items = raw as { id?: number | string; name?: string }[];
    else if (typeof raw === 'string') items = JSON.parse(raw);
  } catch {
    items = [];
  }
  if (!Array.isArray(items) || items.length === 0) return;

  const productIds = items
    .map((i) => Number(i?.id))
    .filter((id) => Number.isFinite(id) && id > 0);
  if (productIds.length === 0) return;

  try {
    const { data: products } = await admin
      .from('product_items')
      .select('id, name, product_type')
      .in('id', productIds);

    const digital = ((products || []) as { id: number; name: string | null; product_type: string | null }[])
      .filter((p) => ['digital', 'formation', 'cours', 'ebook'].includes(String(p.product_type || '').toLowerCase()));

    for (const product of digital) {
      const { error } = await admin.from('digital_product_access').upsert(
        {
          product_id: Number(product.id),
          product_name: product.name || null,
          user_id: buyerId,
          merchant_id: merchantId || null,
          order_id: orderId,
          source: 'payment',
          status: 'active',
          granted_at: new Date().toISOString(),
        },
        { onConflict: 'product_id,user_id' },
      );
      if (error) {
        console.error('[feexpay-callback] grant digital access', error.message);
        continue;
      }
      try {
        await admin.from('digital_access_audit').insert({
          merchant_id: merchantId || null,
          product_id: Number(product.id),
          product_name: product.name || null,
          user_id: buyerId,
          order_id: orderId,
          action: 'grant',
          source: 'payment',
          created_at: new Date().toISOString(),
        });
      } catch { /* audit best-effort */ }
    }
  } catch (e) {
    console.error('[feexpay-callback] grant digital access', e);
  }
}

/**
 * Confirme le paiement d'une RÉSERVATION ZCalendar (référence « BOOK-<id>-… »).
 * Jusqu'ici le rendez-vous reste en « pending_payment » : le créneau n'est
 * bloqué qu'à partir de cet instant, et le commerce est crédité du net.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function confirmBookingPayment(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  internalReference: string,
  candidates: string[],
  status: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const match = internalReference.match(/^BOOK-(\d+)-/i);
  let appointmentId = match ? Number(match[1]) : 0;

  const { data: paymentRow } = await admin
    .from('zifek_payments')
    .select('id, user_id, amount, currency, status, reference, payload')
    .in('reference', candidates)
    .limit(1)
    .maybeSingle();

  const payment = paymentRow as Record<string, unknown> | null;
  if (!payment) {
    return { ok: false, reason: 'paiement_reservation_introuvable', appointmentId, candidates };
  }

  let paymentPayload: Record<string, unknown> = {};
  try {
    paymentPayload = payment.payload ? JSON.parse(String(payment.payload)) : {};
  } catch {
    paymentPayload = {};
  }
  appointmentId = Number(paymentPayload.appointment_id) || appointmentId;
  const paymentId = Number(payment.id) || 0;
  const merchantId = Number(payment.user_id) || 0;

  if (toStr(payment.status).toLowerCase() === 'paid') {
    return { ok: true, already: true, kind: 'booking', appointmentId };
  }

  if (status && !SUCCESS_STATES.has(status) && !FAILURE_STATES.has(status)) {
    return { ok: true, pending: true, kind: 'booking', appointmentId, status };
  }

  if (FAILURE_STATES.has(status)) {
    const detail = declineLabel(payload);
    await logDeclinedPayment(admin, {
      flow: 'booking',
      user_id: merchantId > 0 ? String(merchantId) : null,
      amount: Number(payment.amount) || null,
      currency: toStr(payment.currency) || null,
      reference: internalReference || candidates[0] || null,
      error_code: pickString(payload, ['reason', 'error_code', 'code']) || null,
      error_message: `Paiement réservation refusé — ${detail}`,
      http_status: 200,
      raw_response: JSON.stringify({ internalReference, candidates, status, payload }).slice(0, 4000),
    }, gatewayFacts(payload));

    await admin
      .from('zifek_payments')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('id', paymentId);

    // Le créneau est libéré : la réservation non payée est annulée.
    if (appointmentId) {
      await admin
        .from('booking_appointments')
        .update({ status: 'cancelled', payment_status: 'failed' })
        .eq('id', appointmentId);
    }
    return { ok: false, reason: 'paiement_non_reussi', kind: 'booking', appointmentId, status, detail };
  }

  const amount = Number(payment.amount) || 0;
  const currency = toStr(payment.currency) || 'MAD';
  const now = new Date().toISOString();

  const { error: payErr } = await admin
    .from('zifek_payments')
    .update({
      status: 'paid',
      updated_at: now,
      payload: JSON.stringify({ ...paymentPayload, paid_at: now, gateway_status: status || 'success' }),
    })
    .eq('id', paymentId)
    .eq('status', 'pending');
  if (payErr && !String(payErr.message || '').includes('0 rows')) {
    return { ok: false, reason: payErr.message };
  }

  if (!appointmentId) {
    return { ok: true, kind: 'booking', appointmentId: 0, paymentId, amount, currency };
  }

  // 🔒 Le créneau devient bloqué MAINTENANT (paiement encaissé).
  await admin
    .from('booking_appointments')
    .update({
      status: 'confirmed',
      payment_status: 'paid',
      paid_at: now,
      payment_reference: internalReference || candidates[0] || null,
    })
    .eq('id', appointmentId);

  const commissionAmount = Number(paymentPayload.commission_amount)
    || Math.round(amount * (Number(paymentPayload.commission_percent) || 0)) / 100;
  const netAmount = Math.max(0, Math.round((amount - commissionAmount) * 100) / 100);

  if (merchantId > 0 && netAmount > 0) {
    await creditMerchantBooking(admin, {
      merchantId,
      amount: netAmount,
      currency,
      appointmentId,
      commission: commissionAmount,
      reference: internalReference || candidates[0] || '',
    });
  }

  const message = `Réservation payée — #${appointmentId} — ${amount.toLocaleString('fr-FR')} ${currency}`;
  if (merchantId > 0) {
    try {
      await admin.from('notifications').insert({
        user_id: merchantId,
        sender_id: 0,
        type: 'booking',
        message,
        is_read: 0,
        created_at: now,
      });
    } catch { /* best-effort */ }
  }

  // 📧 Email de confirmation au client (best-effort) : uniquement après
  // encaissement réel, donc jamais envoyé pour une réservation non payée.
  void sendBookingPaidEmail(admin, appointmentId, amount, currency, internalReference || candidates[0] || '');

  return { ok: true, kind: 'booking', appointmentId, paymentId, amount, currency };
}

/**
 * Envoie au client l'email de confirmation d'une réservation payée.
 * Utilise Resend avec RESEND_API_KEY / RESEND_FROM_DOMAIN (secrets Backend).
 * Best-effort : un échec d'email ne remet jamais en cause le paiement.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function sendBookingPaidEmail(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  appointmentId: number,
  amount: number,
  currency: string,
  reference: string,
): Promise<void> {
  if (!appointmentId) return;
  const apiKey = Deno.env.get('RESEND_API_KEY') || '';
  const fromDomain = Deno.env.get('RESEND_FROM_DOMAIN') || '';
  if (!apiKey || !fromDomain) return;

  try {
    const { data: appt } = await admin
      .from('booking_appointments')
      .select('id, service_id, fullname, email, emailwebsite, phone, date, time, message')
      .eq('id', appointmentId)
      .maybeSingle();
    if (!appt) return;

    const to = toStr(appt.email) || toStr(appt.emailwebsite);
    if (!to || !to.includes('@')) return;

    const { data: service } = await admin
      .from('booking_services')
      .select('service_name, duration, location, owner')
      .eq('id', Number(appt.service_id) || 0)
      .maybeSingle();

    const ownerId = Number(service?.owner) || 0;
    let merchantName = 'votre prestataire';
    if (ownerId) {
      const { data: merchant } = await admin
        .from('users')
        .select('nomcommerce, name')
        .eq('id', ownerId)
        .maybeSingle();
      merchantName = toStr(merchant?.nomcommerce) || toStr(merchant?.name) || merchantName;
    }

    const dateFr = appt.date
      ? new Date(`${toStr(appt.date)}T00:00:00`).toLocaleDateString('fr-FR', {
        weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
      })
      : '';
    const serviceName = toStr(service?.service_name) || 'Réservation';
    const amountLabel = `${Number(amount).toLocaleString('fr-FR')} ${currency}`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e5e7eb;">
        <div style="background: #1f3a2e; padding: 24px; text-align: center;">
          <h2 style="color: #ffffff; margin: 0; font-size: 20px;">Réservation confirmée et payée</h2>
        </div>
        <div style="padding: 24px;">
          <p style="color: #374151; font-size: 14px; margin: 0 0 16px;">Bonjour ${toStr(appt.fullname) || 'cher client'},</p>
          <p style="color: #374151; font-size: 14px; margin: 0 0 20px;">
            Votre paiement a bien été encaissé et votre créneau est définitivement réservé chez <strong>${merchantName}</strong>.
          </p>
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
            <tr><td style="padding: 8px 12px; color: #6b7280; font-size: 13px; border-bottom: 1px solid #f3f4f6;">Service</td><td style="padding: 8px 12px; color: #111827; font-size: 13px; font-weight: 500; border-bottom: 1px solid #f3f4f6;">${serviceName}</td></tr>
            <tr><td style="padding: 8px 12px; color: #6b7280; font-size: 13px; border-bottom: 1px solid #f3f4f6;">Date</td><td style="padding: 8px 12px; color: #111827; font-size: 13px; font-weight: 600; border-bottom: 1px solid #f3f4f6;">${dateFr}</td></tr>
            <tr><td style="padding: 8px 12px; color: #6b7280; font-size: 13px; border-bottom: 1px solid #f3f4f6;">Heure</td><td style="padding: 8px 12px; color: #111827; font-size: 13px; font-weight: 600; border-bottom: 1px solid #f3f4f6;">${toStr(appt.time).slice(0, 5)}</td></tr>
            ${service?.duration ? `<tr><td style="padding: 8px 12px; color: #6b7280; font-size: 13px; border-bottom: 1px solid #f3f4f6;">Durée</td><td style="padding: 8px 12px; color: #111827; font-size: 13px; border-bottom: 1px solid #f3f4f6;">${Number(service.duration)} minutes</td></tr>` : ''}
            ${service?.location ? `<tr><td style="padding: 8px 12px; color: #6b7280; font-size: 13px; border-bottom: 1px solid #f3f4f6;">Lieu</td><td style="padding: 8px 12px; color: #111827; font-size: 13px; border-bottom: 1px solid #f3f4f6;">${toStr(service.location)}</td></tr>` : ''}
            <tr><td style="padding: 8px 12px; color: #6b7280; font-size: 13px; border-bottom: 1px solid #f3f4f6;">Montant payé</td><td style="padding: 8px 12px; color: #111827; font-size: 13px; font-weight: 700; border-bottom: 1px solid #f3f4f6;">${amountLabel}</td></tr>
            ${reference ? `<tr><td style="padding: 8px 12px; color: #6b7280; font-size: 13px;">Référence</td><td style="padding: 8px 12px; color: #111827; font-size: 12px; font-family: monospace;">${reference}</td></tr>` : ''}
          </table>
          <div style="background: #f9fafb; padding: 12px 16px; border-radius: 8px; margin-bottom: 20px;">
            <p style="color: #374151; font-size: 13px; margin: 0;">Conservez cet email : il fait office de confirmation de paiement. En cas d'empêchement, contactez directement ${merchantName}.</p>
          </div>
          <p style="color: #9ca3af; font-size: 12px; margin: 0; text-align: center;">Email envoyé automatiquement par Zifek — ZCalendar</p>
        </div>
      </div>
    `;

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: `Zifek <noreply@${fromDomain}>`,
        to: [to],
        subject: `Réservation payée — ${serviceName} — ${dateFr}`,
        html,
      }),
    });

    if (!res.ok) {
      console.error('[feexpay-callback] resend booking email', res.status, await res.text());
    }
  } catch (e) {
    console.error('[feexpay-callback] booking email', e);
  }
}

/**
 * Crédite le portefeuille du commerce après une réservation payée.
 * Montant NET de la commission plateforme, avec anti-doublon.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function creditMerchantBooking(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  params: { merchantId: number; amount: number; currency: string; appointmentId: number; commission: number; reference: string },
): Promise<void> {
  const { merchantId, amount, currency, appointmentId, commission, reference } = params;
  if (!merchantId || !(amount > 0)) return;
  try {
    const { data: existing } = await admin
      .from('wallet_transactions')
      .select('id')
      .eq('user_id', merchantId)
      .eq('methode', 'vente_reservation')
      .like('note', `%réservation #${appointmentId}%`)
      .limit(1)
      .maybeSingle();
    if (existing) return;

    const { data: owner } = await admin.from('users').select('solde').eq('id', merchantId).maybeSingle();
    const next = Math.round((Number(owner?.solde) || 0) + amount);
    await admin.from('users').update({ solde: next }).eq('id', merchantId);

    await admin.from('wallet_transactions').insert({
      user_id: merchantId,
      type: 'recharge',
      montant: amount,
      methode: 'vente_reservation',
      statut: 'complete',
      reference: reference || null,
      note: `Réservation payée en ligne — réservation #${appointmentId} (net de ${commission.toLocaleString('fr-FR')} ${currency} de frais)`,
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    console.error('[feexpay-callback] credit booking wallet', e);
  }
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

/**
 * Crédite le portefeuille Zifek d'un marchand après une vente payée en ligne.
 * Le montant crédité est NET de la commission plateforme.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function creditMerchantWallet(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  params: {
    merchantId: number;
    amount: number;
    currency: string;
    orderId: number;
    commission: number;
    reference: string;
  },
): Promise<void> {
  const { merchantId, amount, currency, orderId, commission, reference } = params;
  if (!merchantId || !(amount > 0)) return;

  try {
    // Anti-doublon : si une écriture existe déjà pour cette commande, on
    // ne crédite pas une seconde fois.
    const { data: existing } = await admin
      .from('wallet_transactions')
      .select('id')
      .eq('user_id', merchantId)
      .eq('methode', 'vente_boutique')
      .like('note', `%commande #${orderId}%`)
      .limit(1)
      .maybeSingle();
    if (existing) return;

    const { data: owner } = await admin
      .from('users')
      .select('solde')
      .eq('id', merchantId)
      .maybeSingle();
    const current = Number(owner?.solde) || 0;

    // 💱 Le portefeuille est tenu dans la devise du compte marchand : le net
    // encaissé est converti avant crédit.
    const credited = await toAccountAmount(admin, merchantId, amount, currency);
    if (!(credited.amount > 0)) return;
    const next = Math.round(current + credited.amount);

    const { error: balanceError } = await admin
      .from('users')
      .update({ solde: next })
      .eq('id', merchantId);
    if (balanceError) throw balanceError;

    await admin.from('wallet_transactions').insert({
      user_id: merchantId,
      type: 'recharge',
      montant: credited.amount,
      methode: 'vente_boutique',
      statut: 'complete',
      reference: reference || null,
      note: `Vente payée en ligne — commande #${orderId} (net de ${commission.toLocaleString('fr-FR')} ${currency} de frais)`,
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    console.error('[feexpay-callback] credit merchant wallet', e);
  }
}

/**
 * Confirme une recharge de portefeuille (référence « WALLET-<userId>-… »).
 * Le solde n'est crédité qu'après confirmation réelle du paiement.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function confirmWalletTopup(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  admin: any,
  internalReference: string,
  candidates: string[],
  status: string,
  payload: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const match = internalReference.match(/^WALLET-(\d+)-/i);
  let userId = match ? Number(match[1]) : 0;

  const { data: paymentRow } = await admin
    .from('zifek_payments')
    .select('id, user_id, amount, currency, status, reference, payload')
    .in('reference', candidates)
    .limit(1)
    .maybeSingle();

  const payment = paymentRow as Record<string, unknown> | null;
  if (!payment) {
    return { ok: false, reason: 'recharge_introuvable', userId, candidates };
  }

  let paymentPayload: Record<string, unknown> = {};
  try {
    paymentPayload = payment.payload ? JSON.parse(String(payment.payload)) : {};
  } catch {
    paymentPayload = {};
  }
  userId = Number(paymentPayload.user_id) || Number(payment.user_id) || userId;
  const paymentId = Number(payment.id) || 0;

  if (toStr(payment.status).toLowerCase() === 'paid') {
    return { ok: true, already: true, kind: 'wallet_topup', userId };
  }

  if (status && !SUCCESS_STATES.has(status) && !FAILURE_STATES.has(status)) {
    return { ok: true, pending: true, kind: 'wallet_topup', userId, status };
  }

  if (FAILURE_STATES.has(status)) {
    const detail = declineLabel(payload);
    await logDeclinedPayment(admin, {
      flow: 'wallet_topup',
      user_id: userId > 0 ? String(userId) : null,
      amount: Number(payment.amount) || null,
      currency: toStr(payment.currency) || null,
      reference: internalReference || candidates[0] || null,
      error_code: pickString(payload, ['reason', 'error_code', 'code']) || null,
      error_message: `Recharge refusée — ${detail}`,
      http_status: 200,
      raw_response: JSON.stringify({ internalReference, candidates, status, payload }).slice(0, 4000),
    }, gatewayFacts(payload));
    await admin
      .from('zifek_payments')
      .update({ status: 'failed', updated_at: new Date().toISOString() })
      .eq('id', paymentId);
    return { ok: false, reason: 'paiement_non_reussi', kind: 'wallet_topup', userId, detail };
  }

  const amount = Number(paymentPayload.amount) || Number(payment.amount) || 0;
  const currency = toStr(payment.currency) || 'MAD';
  const now = new Date().toISOString();

  // 1. Marque la transaction comme payée (idempotent : condition sur pending).
  const { error: payError } = await admin
    .from('zifek_payments')
    .update({
      status: 'paid',
      updated_at: now,
      payload: JSON.stringify({ ...paymentPayload, paid_at: now, gateway_status: status || 'success' }),
    })
    .eq('id', paymentId)
    .eq('status', 'pending');
  if (payError) return { ok: false, reason: payError.message };

  if (userId > 0 && amount > 0) {
    try {
      const { data: owner } = await admin.from('users').select('solde').eq('id', userId).maybeSingle();
      const current = Number(owner?.solde) || 0;
      const credited = await toAccountAmount(admin, userId, amount, currency);
      if (!(credited.amount > 0)) return { ok: true, kind: 'wallet_topup', userId, amount, currency };
      const next = Math.round(current + credited.amount);
      await admin.from('users').update({ solde: next }).eq('id', userId);
      await admin.from('wallet_transactions').insert({
        user_id: userId,
        type: 'recharge',
        montant: credited.amount,
        methode: 'feexpay',
        statut: 'complete',
        reference: internalReference || candidates[0] || null,
        note: `Recharge du portefeuille via FeexPay (${amount.toLocaleString('fr-FR')} ${currency})`,
        created_at: now,
      });
      return { ok: true, kind: 'wallet_topup', userId, amount: credited.amount, currency: credited.currency };
    } catch (e) {
      console.error('[feexpay-callback] credit wallet', e);
      return { ok: false, reason: 'credit_impossible', userId, amount };
    }
  }

  return { ok: true, kind: 'wallet_topup', userId, amount, currency };
}
