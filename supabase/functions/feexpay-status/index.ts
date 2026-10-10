import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ZIFEK — Vérification du statut d'un paiement d'abonnement (bouton « Vérifier le statut »).
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function toStr(value: unknown): string {
  if (value == null) return '';
  return String(value).trim();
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

    const body = (await req.json().catch(() => null)) as { subscriptionId?: number | string; reference?: string } | null;
    const subscriptionId = Number(body?.subscriptionId) || 0;
    const reference = toStr(body?.reference);

    if (!subscriptionId && !reference) {
      return json({ error: 'subscriptionId ou reference requis.' }, 400);
    }

    const COLUMNS = 'id, plan, period, prix, monaie, status, payment_method, last_payment_id, next_billing_date, updated_at';
    let row: Record<string, unknown> | null = null;

    if (reference) {
      const { data } = await admin.from('package_subscriptions').select(COLUMNS).eq('last_payment_id', reference).limit(1).maybeSingle();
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
    const status = rawStatus === 'paid' ? 'paid' : rawStatus === 'failed' ? 'failed' : 'pending';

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
    });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});
