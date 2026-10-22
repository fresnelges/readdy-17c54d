import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ZIFEK — Lecture / réconciliation du statut d'un paiement d'abonnement.
// 1) On lit l'état en base (mis à jour par le webhook FeexPay).
// 2) Si l'abonnement est encore « en attente », on interroge directement
//    FeexPay avec la référence de la transaction : le paiement est confirmé
//    même si le webhook n'a jamais été reçu.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const LIVE_API_URL = 'https://api-v2.feexpay.me';
const SUCCESS_STATES = new Set(['success', 'successful', 'paid', 'completed', 'approved', 'complete', 'ok', 'succeeded']);

function toStr(value: unknown): string {
  if (value == null) return '';
  return String(value).trim();
}

function normalizeBaseUrl(raw: unknown): string {
  const value = toStr(raw);
  if (!value) return LIVE_API_URL;
  return value
    .replace(/sandbox-api-v2\.feexpay\.me/gi, 'api-v2.feexpay.me')
    .replace(/sandbox\.feexpay\.me/gi, 'api-v2.feexpay.me')
    .replace(/\/+$/, '');
}

function addMonths(date: Date, months: number): Date {
  const d = new Date(date);
  d.setMonth(d.getMonth() + months);
  return d;
}

interface GatewayResult {
  status: string;
  raw: string;
  endpoint: string;
}

/**
 * Interroge FeexPay pour connaître l'état réel d'une transaction.
 * Plusieurs formes d'URL sont tentées : la première qui répond un JSON
 * exploitable gagne.
 */
async function fetchGatewayStatus(
  base: string,
  apiKey: string,
  reference: string,
): Promise<GatewayResult | null> {
  const safeRef = encodeURIComponent(reference);
  const candidates = [
    `${base}/api/transactions/public/requesttopay/${safeRef}`,
    `${base}/api/transactions/public/transactions/${safeRef}`,
    `${base}/api/transactions/getrequesttopay/integration/${safeRef}`,
  ];

  for (const endpoint of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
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
      return { status, raw: raw.slice(0, 2000), endpoint };
    } catch {
      /* réseau / timeout : on tente le candidat suivant */
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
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

    const body = (await req.json().catch(() => null)) as
      | { subscriptionId?: number | string; reference?: string }
      | null;
    const subscriptionId = Number(body?.subscriptionId) || 0;
    const reference = toStr(body?.reference);

    if (!subscriptionId && !reference) {
      return json({ error: 'subscriptionId ou reference requis.' }, 400);
    }

    const COLUMNS =
      'id, plan, period, prix, monaie, status, payment_method, last_payment_id, next_billing_date, updated_at';
    let row: Record<string, unknown> | null = null;

    if (reference) {
      const { data } = await admin
        .from('package_subscriptions')
        .select(COLUMNS)
        .eq('last_payment_id', reference)
        .limit(1)
        .maybeSingle();
      row = (data as Record<string, unknown> | null) || null;
    }
    if (!row && subscriptionId) {
      const { data } = await admin.from('package_subscriptions').select(COLUMNS).eq('id', subscriptionId).maybeSingle();
      row = (data as Record<string, unknown> | null) || null;
    }
    if (!row && reference) {
      const match = reference.match(/ZIFSUB-(\d+)/i);
      const subId = match ? Number(match[1]) : 0;
      if (subId) {
        const { data } = await admin.from('package_subscriptions').select(COLUMNS).eq('id', subId).maybeSingle();
        row = (data as Record<string, unknown> | null) || null;
      }
    }

    if (!row) {
      return json({ status: 'not_found', found: false });
    }

    const rawStatus = toStr(row.status).toLowerCase();
    let status = rawStatus === 'paid' ? 'paid' : rawStatus === 'failed' ? 'failed' : 'pending';
    let gateway: GatewayResult | null = null;

    if (status === 'pending') {
      const storedReference = reference || toStr(row.last_payment_id);
      const { data: provider } = await admin
        .from('payment_providers')
        .select('config, public_key')
        .eq('provider', 'feexpay')
        .maybeSingle();
      const config = (provider?.config || {}) as Record<string, unknown>;
      const apiKey = toStr(config.api_key);

      if (apiKey && storedReference) {
        gateway = await fetchGatewayStatus(normalizeBaseUrl(config.api_url), apiKey, storedReference);
      }

      if (gateway && SUCCESS_STATES.has(gateway.status)) {
        const period = toStr(row.period) || 'monthly';
        const today = new Date();
        const next = addMonths(today, period === 'yearly' ? 12 : 1);
        const fmt = (d: Date) => d.toISOString().split('T')[0];
        const { error: upErr } = await admin
          .from('package_subscriptions')
          .update({
            status: 'paid',
            start_date: fmt(today),
            next_billing_date: fmt(next),
            updated_at: new Date().toISOString(),
          })
          .eq('id', row.id);
        if (!upErr) {
          status = 'paid';
          row.next_billing_date = fmt(next);
          try {
            await admin.from('payment_attempt_logs').insert({
              provider: 'feexpay',
              flow: 'subscription',
              status: 'confirmed',
              subscription_id: Number(row.id) || null,
              amount: Number(row.prix) || null,
              currency: toStr(row.monaie) || null,
              reference: storedReference || null,
              http_status: 200,
              endpoint: gateway.endpoint,
              error_message: null,
              raw_response: gateway.raw,
              created_at: new Date().toISOString(),
            });
          } catch {
            /* journal best-effort */
          }
        }
      } else if (
        gateway &&
        ['failed', 'cancelled', 'canceled', 'declined', 'expired', 'rejected'].includes(gateway.status)
      ) {
        status = 'failed';
      }
    }

    return json({
      found: true,
      status,
      subscriptionId: Number(row.id) || subscriptionId,
      reference: toStr(row.last_payment_id) || reference,
      plan: toStr(row.plan),
      period: toStr(row.period),
      amount: Number(row.prix) || 0,
      currency: toStr(row.monaie) || 'MAD',
      paymentMethod: toStr(row.payment_method),
      nextBillingDate: toStr(row.next_billing_date) || null,
      gatewayStatus: gateway?.status || null,
      gatewayEndpoint: gateway?.endpoint || null,
    });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});
