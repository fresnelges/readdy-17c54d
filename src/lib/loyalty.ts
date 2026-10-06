import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// Points de fidélité (scopés au commerçant).
// - `pointfidelite`   : solde agrégé par client (iduser + idcommerce)
// - `pointtransactions`: historique des mouvements
// ─────────────────────────────────────────────────────────────

/** Solde de points de fidélité d'un client chez un commerçant. */
export async function getLoyaltyPoints(merchantId: number, clientUserId: number): Promise<number> {
  const { data, error } = await supabase
    .from('pointfidelite')
    .select('nombre')
    .eq('idcommerce', merchantId)
    .eq('iduser', clientUserId)
    .maybeSingle();
  if (error) return 0;
  return Number(data?.nombre || 0) || 0;
}

export interface AddPointsResult {
  success: boolean;
  newTotal?: number;
  error?: string;
}

/**
 * Ajoute (ou retire si négatif) des points de fidélité à un client.
 * Met à jour à la fois l'historique et le solde agrégé, puis notifie le client.
 */
export async function addLoyaltyPoints(input: {
  merchantId: number;
  clientUserId: number;
  points: number;
  description?: string;
  actorId?: number | null;
  actorName?: string;
}): Promise<AddPointsResult> {
  const { merchantId, clientUserId, points, description, actorId, actorName } = input;
  const delta = Math.trunc(Number(points));
  if (!Number.isFinite(delta) || delta === 0) {
    return { success: false, error: 'Nombre de points invalide.' };
  }

  // 1. Historique des mouvements
  const { error: histErr } = await supabase.from('pointtransactions').insert({
    user_id: clientUserId,
    idcommerce: merchantId,
    type: delta > 0 ? 'gain' : 'utilisation',
    points: Math.abs(delta),
    description:
      description ||
      (delta > 0 ? `Points ajoutés${actorName ? ` par ${actorName}` : ''}` : `Points retirés${actorName ? ` par ${actorName}` : ''}`),
  });
  if (histErr) return { success: false, error: histErr.message };

  // 2. Solde agrégé
  const { data: existing } = await supabase
    .from('pointfidelite')
    .select('id, nombre')
    .eq('idcommerce', merchantId)
    .eq('iduser', clientUserId)
    .maybeSingle();

  const current = Number(existing?.nombre || 0) || 0;
  const newTotal = Math.max(0, current + delta);

  if (existing?.id) {
    const { error: updErr } = await supabase
      .from('pointfidelite')
      .update({ nombre: String(newTotal), date: new Date().toISOString() })
      .eq('id', existing.id);
    if (updErr) return { success: false, error: updErr.message };
  } else {
    const { error: insErr } = await supabase.from('pointfidelite').insert({
      iduser: clientUserId,
      idcommerce: merchantId,
      nombre: String(newTotal),
      typepoint: delta > 0 ? 1 : 2,
      date: new Date().toISOString(),
      raison: description || null,
    });
    if (insErr) return { success: false, error: insErr.message };
  }

  // 3. Notification du client (best-effort)
  supabase
    .from('notifications')
    .insert({
      user_id: clientUserId,
      sender_id: actorId ?? merchantId,
      publication_id: 0,
      type: 'loyalty_points',
      message: delta > 0 ? `+${delta} points de fidélité` : `${delta} points de fidélité`,
      is_read: 0,
    })
    .then(
      () => {},
      () => {}
    );

  return { success: true, newTotal };
}