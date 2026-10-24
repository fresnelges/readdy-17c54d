import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// zifek-wallet-pay — paiement de commandes avec le solde du portefeuille.
// Le montant n'est jamais fourni par le navigateur : le serveur relit les
// commandes, vérifie qu'elles appartiennent au client, recalcule le total,
// contrôle le solde puis débite et crédite les marchands.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function toNumber(value: unknown): number {
  const n = Number(String(value ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function toStr(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  return String(value).trim();
}

const PAID_STATUSES = new Set(['confirmée', 'confirmee', 'confirmé', 'confirme', 'paid', 'payée', 'payee']);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function creditMerchant(admin: any, params: {
  merchantId: number;
  amount: number;
  currency: string;
  orderId: number;
  commission: number;
}): Promise<void> {
  const { merchantId, amount, currency, orderId, commission } = params;
  if (!merchantId || amount <= 0) return;
  try {
    const { data: existing } = await admin
      .from('wallet_transactions')
      .select('id')
      .eq('user_id', merchantId)
      .eq('methode', 'vente_boutique')
      .like('note', `%commande #${orderId}%`)
      .limit(1)
      .maybeSingle();
    if (existing) return;

    const { data: merchant } = await admin.from('users').select('solde').eq('id', merchantId).maybeSingle();
    const next = Math.round((Number(merchant?.solde) || 0) + amount);
    await admin.from('users').update({ solde: next }).eq('id', merchantId);
    await admin.from('wallet_transactions').insert({
      user_id: merchantId,
      type: 'recharge',
      montant: amount,
      methode: 'vente_boutique',
      statut: 'complete',
      reference: `WALLETPAY-${orderId}`,
      note: `Vente payée avec le solde Zifek — commande #${orderId} (net de ${commission.toLocaleString('fr-FR')} ${currency} de frais)`,
      created_at: new Date().toISOString(),
    });
  } catch (e) {
    console.error('[zifek-wallet-pay] credit merchant', e);
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function grantDigitalAccess(admin: any, orderId: number, order: Record<string, unknown>): Promise<void> {
  const buyerId = Number(order.user_id);
  const merchantId = Number(order.idvendeur) || 0;
  if (!Number.isFinite(buyerId) || buyerId <= 0) return;

  let items: { id?: number | string; name?: string }[] = [];
  try {
    const raw = order.items_json;
    if (Array.isArray(raw)) items = raw as { id?: number | string; name?: string }[];
    else if (typeof raw === 'string') items = JSON.parse(raw);
  } catch {
    items = [];
  }
  const productIds = items.map((i) => Number(i?.id)).filter((id) => Number.isFinite(id) && id > 0);
  if (productIds.length === 0) return;

  try {
    const { data: products } = await admin
      .from('product_items')
      .select('id, name, product_type')
      .in('id', productIds);
    const digital = ((products || []) as { id: number; name: string | null; product_type: string | null }[])
      .filter((p) => ['digital', 'formation', 'cours', 'ebook'].includes(String(p.product_type || '').toLowerCase()));
    for (const product of digital) {
      await admin.from('digital_product_access').upsert(
        {
          product_id: Number(product.id),
          product_name: product.name || null,
          user_id: buyerId,
          merchant_id: merchantId || null,
          order_id: orderId,
          source: 'wallet',
          status: 'active',
          granted_at: new Date().toISOString(),
        },
        { onConflict: 'product_id,user_id' },
      );
    }
  } catch (e) {
    console.error('[zifek-wallet-pay] digital access', e);
  }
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

    const userId = Number(body.userId);
    const rawIds = Array.isArray(body.orderIds) ? body.orderIds : [];
    const orderIds = [...new Set(rawIds.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0))].slice(0, 30);

    if (!Number.isFinite(userId) || userId <= 0) return json({ error: 'Client non identifié.' }, 401);
    if (orderIds.length === 0) return json({ error: 'Aucune commande à payer.' }, 400);

    const { data: buyer } = await admin
      .from('users')
      .select('id, solde, monaie')
      .eq('id', userId)
      .maybeSingle();
    if (!buyer) return json({ error: 'Compte introuvable.' }, 404);

    const walletCurrency = toStr((buyer as Record<string, unknown>).monaie, 'MAD').toUpperCase() || 'MAD';
    const balance = Math.round(Number((buyer as Record<string, unknown>).solde) || 0);

    const { data: ordersData } = await admin
      .from('commande')
      .select('id, idvendeur, totalttc, monaie, user_id, statut_com_vendeur, sommepayee, items_json')
      .in('id', orderIds);

    const orders = (ordersData || []) as Record<string, unknown>[];
    if (orders.length !== orderIds.length) {
      return json({ error: 'Certaines commandes sont introuvables.' }, 404);
    }

    const notMine = orders.filter((o) => toStr(o.user_id) !== String(userId));
    if (notMine.length > 0) {
      return json({ error: "Vous ne pouvez pas payer une commande qui n'est pas la vôtre." }, 403);
    }

    const unpaid = orders.filter((o) => {
      const status = toStr(o.statut_com_vendeur).toLowerCase();
      const paid = PAID_STATUSES.has(status) || toNumber(o.sommepayee) > 0;
      return !paid;
    });

    if (unpaid.length === 0) {
      return json({ ok: true, already: true, orderIds, total: 0, currency: walletCurrency });
    }

    const currencies = [...new Set(unpaid.map((o) => toStr(o.monaie, walletCurrency).toUpperCase() || walletCurrency))];
    if (currencies.length > 1 || currencies[0] !== walletCurrency) {
      return json({
        error: `Le paiement par solde nécessite la même devise que votre portefeuille (${walletCurrency}). Réglez cette commande en Mobile Money.`,
        reason: 'currency_mismatch',
        currency: walletCurrency,
        orderCurrencies: currencies,
      }, 400);
    }

    const total = Math.round(unpaid.reduce((sum, o) => sum + toNumber(o.totalttc), 0) * 100) / 100;
    if (total <= 0) return json({ error: 'Montant de commande invalide.' }, 400);

    if (balance < total) {
      return json({
        error: `Solde insuffisant : ${total.toLocaleString('fr-FR')} ${walletCurrency} nécessaires, ${balance.toLocaleString('fr-FR')} ${walletCurrency} disponibles.`,
        reason: 'insufficient_funds',
        total,
        balance,
        currency: walletCurrency,
      }, 402);
    }

    const nextBalance = balance - total;
    const { data: debited } = await admin
      .from('users')
      .update({ solde: nextBalance })
      .eq('id', userId)
      .gte('solde', total)
      .select('id');

    if (!debited || debited.length === 0) {
      return json({ error: 'Votre solde a changé. Rechargez la page puis réessayez.', reason: 'balance_changed' }, 409);
    }

    const paidIds = unpaid.map((o) => Number(o.id)).filter(Boolean);
    const reference = `WALLETPAY-${userId}-${Date.now()}`;

    await admin.from('wallet_transactions').insert({
      user_id: userId,
      type: 'debit',
      montant: total,
      methode: 'wallet',
      statut: 'complete',
      reference,
      note: `Paiement de ${paidIds.length} commande${paidIds.length > 1 ? 's' : ''} avec le solde Zifek — #${paidIds.join(', #')}`,
      created_at: new Date().toISOString(),
    });

    const { data: settings } = await admin
      .from('platform_payment_settings')
      .select('commission_percent')
      .eq('id', 1)
      .maybeSingle();
    const defaultCommission = toNumber((settings as Record<string, unknown> | null)?.commission_percent) || 0;

    const now = new Date().toISOString();

    for (const order of unpaid) {
      const orderId = Number(order.id);
      const merchantId = Number(order.idvendeur) || 0;
      const orderTotal = toNumber(order.totalttc);
      const commissionAmount = Math.round(orderTotal * defaultCommission) / 100;
      const net = Math.max(0, Math.round((orderTotal - commissionAmount) * 100) / 100);

      await admin
        .from('commande')
        .update({
          statut_com_vendeur: 'Confirmée',
          sommepayee: String(orderTotal),
          restant: '0',
          methodepayment: 'Solde Zifek',
        })
        .eq('id', orderId);

      await creditMerchant(admin, {
        merchantId,
        amount: net,
        currency: walletCurrency,
        orderId,
        commission: commissionAmount,
      });

      await grantDigitalAccess(admin, orderId, order);

      if (merchantId > 0) {
        try {
          await admin.from('notifications').insert({
            user_id: merchantId,
            sender_id: 0,
            type: 'order_payment',
            message: `Paiement reçu — commande #${orderId} — ${orderTotal.toLocaleString('fr-FR')} ${walletCurrency}`,
            is_read: 0,
            created_at: now,
          });
        } catch { /* best-effort */ }
      }
    }

    return json({
      ok: true,
      total,
      currency: walletCurrency,
      newBalance: nextBalance,
      orderIds: paidIds,
      reference,
    });
  } catch (err) {
    console.error('[zifek-wallet-pay]', err);
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});
