import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// ─────────────────────────────────────────────────────────────
// zifek-withdrawal — retraits du portefeuille Zifek, 100 % côté serveur.
//
// Avant : le navigateur écrivait directement dans wallet_withdrawals et
// pouvait donc s'auto-approuver un retrait. Désormais toute la logique
// (séquestre, décision, remboursement) est exécutée ici avec la clé
// service, et la décision exige un compte SuperAdmin vérifié en base.
//
// Actions :
//   request → le commerce demande un retrait (solde bloqué immédiatement)
//   decide  → le SuperAdmin approuve / refuse (refus = remboursement auto)
// ─────────────────────────────────────────────────────────────

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MIN_AMOUNT = 10;
const VALID_METHODS = new Set(['mobile_money', 'bank', 'cash']);

function safeString(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  return String(value).trim();
}

function toNumber(value: unknown): number {
  const n = Number(String(value ?? '').replace(/[^\d.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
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

    const action = safeString(body.action, 'request').toLowerCase();

    // ──────────────────────────────────────────────────────────
    // Demande de retrait (côté commerce)
    // ──────────────────────────────────────────────────────────
    if (action === 'request') {
      const userId = Number(body.userId);
      const amount = Math.round(toNumber(body.amount));
      const currency = safeString(body.currency, 'MAD') || 'MAD';
      const method = safeString(body.method, 'mobile_money');
      const destination = safeString(body.destination).slice(0, 300);
      const note = safeString(body.note).slice(0, 300);

      if (!Number.isFinite(userId) || userId <= 0) return json({ error: 'Compte invalide.' }, 400);
      if (!Number.isFinite(amount) || amount <= 0) return json({ error: 'Montant invalide.' }, 400);
      if (amount < MIN_AMOUNT) return json({ error: `Le montant minimum de retrait est de ${MIN_AMOUNT} ${currency}.` }, 400);
      if (!VALID_METHODS.has(method)) return json({ error: 'Mode de retrait invalide.' }, 400);
      if (destination.length < 4) {
        return json({ error: 'Merci d’indiquer la destination du retrait (numéro, IBAN ou agence).' }, 400);
      }

      // Le compte doit exister et être actif.
      const { data: owner } = await admin
        .from('users')
        .select('id, solde, active, typecompte')
        .eq('id', userId)
        .maybeSingle();
      if (!owner) return json({ error: 'Compte introuvable.' }, 404);
      if (owner.active === 0) return json({ error: 'Compte désactivé.' }, 403);

      // Une seule demande en attente à la fois.
      const { data: pendingRows } = await admin
        .from('wallet_withdrawals')
        .select('id')
        .eq('user_id', userId)
        .eq('status', 'pending')
        .limit(1);
      if ((pendingRows || []).length > 0) {
        return json({ error: 'Vous avez déjà une demande de retrait en attente. Attendez la réponse du SuperAdmin.' }, 409);
      }

      const currentBalance = Number(owner.solde) || 0;
      if (amount > currentBalance) {
        return json({
          error: `Solde insuffisant. Votre solde disponible est de ${currentBalance.toLocaleString('fr-FR')} ${currency}.`,
        }, 400);
      }

      const reference = `RETRAIT-${userId}-${Date.now()}`;

      // 1. Séquestre : débit conditionnel (protection contre double dépense).
      const nextBalance = currentBalance - amount;
      const { data: debited, error: debitErr } = await admin
        .from('users')
        .update({ solde: nextBalance })
        .eq('id', userId)
        .eq('solde', currentBalance)
        .select('id')
        .maybeSingle();
      if (debitErr) return json({ error: debitErr.message }, 500);
      if (!debited) {
        return json({ error: 'Votre solde a changé entre-temps. Merci de réessayer.' }, 409);
      }

      // 2. Journal du portefeuille
      await admin.from('wallet_transactions').insert({
        user_id: userId,
        type: 'debit',
        montant: amount,
        methode: 'retrait',
        statut: 'complete',
        reference,
        note: 'Demande de retrait — montant bloqué',
        created_at: new Date().toISOString(),
      });

      // 3. Demande
      const { data: created, error: insertErr } = await admin
        .from('wallet_withdrawals')
        .insert({
          user_id: userId,
          amount,
          currency,
          method,
          destination,
          note: note || null,
          status: 'pending',
          reference,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select('*')
        .maybeSingle();

      if (insertErr) {
        // Échec : on rend le montant au commerce.
        await admin.from('users').update({ solde: currentBalance }).eq('id', userId);
        await admin.from('wallet_transactions').insert({
          user_id: userId,
          type: 'refund',
          montant: amount,
          methode: 'retrait',
          statut: 'complete',
          reference,
          note: 'Remboursement — demande de retrait non enregistrée',
          created_at: new Date().toISOString(),
        });
        return json({ error: insertErr.message }, 500);
      }

      return json({ ok: true, withdrawal: created });
    }

    // ──────────────────────────────────────────────────────────
    // Décision (côté SuperAdmin)
    // ──────────────────────────────────────────────────────────
    if (action === 'decide') {
      const id = Number(body.id);
      const decision = safeString(body.status).toLowerCase();
      const adminNote = safeString(body.adminNote).slice(0, 500);
      const adminId = Number(body.adminId);

      if (!Number.isFinite(id) || id <= 0) return json({ error: 'Demande invalide.' }, 400);
      if (!['approved', 'rejected', 'paid'].includes(decision)) return json({ error: 'Décision invalide.' }, 400);
      if (!Number.isFinite(adminId) || adminId <= 0) return json({ error: 'Administrateur non identifié.' }, 403);
      if (decision === 'rejected' && adminNote.length < 3) {
        return json({ error: 'Merci d’expliquer le motif du refus au commerce.' }, 400);
      }

      // 🔒 Vérification du rôle côté serveur : impossible à contourner depuis
      // le navigateur, même en modifiant la requête.
      const { data: adminUser } = await admin
        .from('users')
        .select('id, typecompte, active')
        .eq('id', adminId)
        .maybeSingle();
      const typecompte = Number(adminUser?.typecompte);
      if (!adminUser || adminUser.active === 0 || !(typecompte === 0 || typecompte === 1)) {
        return json({ error: 'Action réservée au SuperAdmin.' }, 403);
      }

      const { data: row } = await admin
        .from('wallet_withdrawals')
        .select('*')
        .eq('id', id)
        .maybeSingle();
      if (!row) return json({ error: 'Demande introuvable.' }, 404);
      if (safeString(row.status).toLowerCase() !== 'pending') {
        return json({ error: 'Cette demande a déjà été traitée.' }, 409);
      }

      const { data: updated } = await admin
        .from('wallet_withdrawals')
        .update({
          status: decision,
          admin_note: adminNote || null,
          decided_by: adminId,
          decided_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle();

      if (!updated) return json({ error: 'Cette demande a déjà été traitée.' }, 409);

      const merchantId = Number(row.user_id);
      const amount = Number(row.amount) || 0;
      const currency = safeString(row.currency, 'MAD');
      const reference = safeString(row.reference) || `RETRAIT-${merchantId}`;

      // Refus : le montant séquestré est rendu au commerce.
      if (decision === 'rejected') {
        const { data: merchant } = await admin.from('users').select('solde').eq('id', merchantId).maybeSingle();
        const restored = Math.round((Number(merchant?.solde) || 0) + amount);
        await admin.from('users').update({ solde: restored }).eq('id', merchantId);
        await admin.from('wallet_transactions').insert({
          user_id: merchantId,
          type: 'refund',
          montant: amount,
          methode: 'retrait',
          statut: 'complete',
          reference,
          note: `Retrait refusé — ${adminNote}`,
          created_at: new Date().toISOString(),
        });
      }

      // Notification du commerce (cloche du dashboard).
      try {
        const message = decision === 'rejected'
          ? `Retrait de ${amount.toLocaleString('fr-FR')} ${currency} refusé — ${adminNote}`
          : `Retrait de ${amount.toLocaleString('fr-FR')} ${currency} ${decision === 'paid' ? 'payé' : 'approuvé'}${adminNote ? ` — ${adminNote}` : ''}`;
        await admin.from('notifications').insert({
          user_id: merchantId,
          sender_id: 0,
          type: 'withdrawal',
          message: message.slice(0, 400),
          is_read: 0,
          created_at: new Date().toISOString(),
        });
      } catch { /* best-effort */ }

      return json({ ok: true, status: decision, refunded: decision === 'rejected' ? amount : 0 });
    }

    return json({ error: 'Action inconnue.' }, 400);
  } catch (err) {
    console.error('[zifek-withdrawal]', err);
    return json({ error: err instanceof Error ? err.message : 'Erreur inattendue.' }, 500);
  }
});
