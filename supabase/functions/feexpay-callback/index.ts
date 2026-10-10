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

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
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
    const candidates: string[] = [];
    for (const k of refKeys) {
      const v = pickString(merged, [k]);
      if (v && !candidates.includes(v)) candidates.push(v);
    }
    const status = pickString(merged, ['status', 'payment_status', 'transaction_status', 'state', 'statut']).toLowerCase();

    if (candidates.length === 0) {
      return json({ ok: false, reason: 'reference_manquante' });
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
      return json({ ok: false, reason: 'abonnement_introuvable', candidates });
    }

    if (status && !SUCCESS_STATES.has(status)) {
      await admin
        .from('package_subscriptions')
        .update({ status: 'failed', updated_at: new Date().toISOString() })
        .eq('id', subRow.id);
      return json({ ok: false, reason: 'paiement_non_reussi', status });
    }

    if (toStr(subRow.status) === 'paid') {
      return json({ ok: true, already: true, subscriptionId: subRow.id });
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
