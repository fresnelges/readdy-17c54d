import { supabase } from '@/lib/supabase';
import { triggerPushForUser } from '@/lib/notifyPush';

// ─────────────────────────────────────────────────────────────
// Points de fidélité (scopés au commerçant).
// - `pointtransactions` : registre des mouvements (source de vérité).
//     Contrainte base : `type` ∈ { 'earn' | 'redeem' | 'transfer' }.
// - `pointfidelite`     : solde agrégé (colonnes NOT NULL obligatoires :
//     nombre, totalttc, iduser, idcommerce, idcommande, typepoint, date, raison).
// - `pointtransfers`    : journal des transferts entre clients, avec
//     `idcommerce` : les points d'un restaurant restent utilisables
//     uniquement chez ce restaurant.
//
// RÈGLE MÉTIER : les points gagnés sur une commande ne sont crédités
// qu'au moment où le commerçant confirme la LIVRAISON (jamais à la
// création de la commande).
// ─────────────────────────────────────────────────────────────

/** Solde de points de fidélité d'un client chez un commerçant (calculé depuis le registre). */
export async function getLoyaltyPoints(merchantId: number, clientUserId: number): Promise<number> {
  const { data, error } = await supabase
    .from('pointtransactions')
    .select('type, points')
    .eq('idcommerce', merchantId)
    .eq('user_id', clientUserId);
  if (error || !data) return 0;
  return (data as { type: string; points: number }[]).reduce((sum, t) => {
    const p = Math.abs(Number(t.points) || 0);
    if (t.type === 'earn') return sum + p;
    if (t.type === 'redeem' || t.type === 'transfer') return sum - p;
    return sum;
  }, 0);
}

/** Met à jour le solde agrégé `pointfidelite` (best-effort, jamais bloquant). */
async function syncLoyaltyCache(
  merchantId: number,
  clientUserId: number,
  total: number,
  raison: string,
): Promise<void> {
  try {
    const { data: existing } = await supabase
      .from('pointfidelite')
      .select('id')
      .eq('idcommerce', merchantId)
      .eq('iduser', clientUserId)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existing?.id) {
      await supabase
        .from('pointfidelite')
        .update({
          nombre: String(Math.max(0, Math.floor(total))),
          date: new Date().toISOString(),
          raison: raison.slice(0, 200),
        })
        .eq('id', existing.id);
    } else {
      await supabase.from('pointfidelite').insert({
        iduser: clientUserId,
        idcommerce: merchantId,
        nombre: String(Math.max(0, Math.floor(total))),
        totalttc: 0,
        idcommande: 0,
        typepoint: 1,
        date: new Date().toISOString(),
        raison: raison.slice(0, 200),
      });
    }
  } catch {
    /* le registre reste la source de vérité */
  }
}

/** Notification interne + push (best-effort). */
async function notifyLoyaltyUser(userId: number, message: string, actorId: number, type = 'loyalty_points') {
  try {
    await supabase.from('notifications').insert({
      user_id: userId,
      sender_id: actorId,
      publication_id: 0,
      type,
      message: message.slice(0, 250),
      is_read: 0,
    });
    void triggerPushForUser(userId, { title: 'Points de fidélité', body: message.slice(0, 120), type });
    if (typeof window !== 'undefined') window.dispatchEvent(new Event('notifications-changed'));
  } catch {
    /* notification best-effort */
  }
}

export interface AddPointsResult {
  success: boolean;
  newTotal?: number;
  error?: string;
}

/**
 * Ajoute (ou retire si négatif) des points de fidélité à un client.
 * Enregistre le mouvement dans `pointtransactions` (registre officiel) puis
 * met à jour le solde agrégé `pointfidelite` (best-effort), et notifie le client.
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
  if (!merchantId || !clientUserId) {
    return { success: false, error: 'Commerce ou client manquant.' };
  }

  const current = await getLoyaltyPoints(merchantId, clientUserId);
  const newTotal = Math.max(0, current + delta);
  const label =
    description ||
    (delta > 0
      ? `Points ajoutés${actorName ? ` par ${actorName}` : ''}`
      : `Points retirés${actorName ? ` par ${actorName}` : ''}`);

  const { error: histErr } = await supabase.from('pointtransactions').insert({
    user_id: clientUserId,
    idcommerce: merchantId,
    type: delta > 0 ? 'earn' : 'redeem',
    points: Math.abs(delta),
    description: label,
  });
  if (histErr) return { success: false, error: histErr.message };

  await syncLoyaltyCache(merchantId, clientUserId, newTotal, label);
  await notifyLoyaltyUser(
    clientUserId,
    delta > 0 ? `+${delta} points de fidélité — ${label}` : `${delta} points de fidélité — ${label}`,
    actorId ?? merchantId,
  );

  return { success: true, newTotal };
}

export interface TransferPointsResult {
  success: boolean;
  error?: string;
  senderBalance?: number;
  receiverBalance?: number;
}

/**
 * Transfère des points d'un client à un autre, DANS LE MÊME COMMERCE.
 * Les points d'un restaurant ne peuvent donc jamais être transférés ni
 * utilisés chez un autre commerce : `idcommerce` est écrit sur les deux
 * mouvements et sur la ligne du journal `pointtransfers`.
 */
export async function transferLoyaltyPoints(input: {
  merchantId: number;
  senderUserId: number;
  receiverUserId: number;
  points: number;
  note?: string;
}): Promise<TransferPointsResult> {
  const merchantId = Number(input.merchantId);
  const senderId = Number(input.senderUserId);
  const receiverId = Number(input.receiverUserId);
  const points = Math.floor(Number(input.points));

  if (!Number.isFinite(merchantId) || merchantId <= 0) {
    return { success: false, error: 'Commerce non précisé : les points ne peuvent pas être transférés.' };
  }
  if (!Number.isFinite(senderId) || !Number.isFinite(receiverId) || senderId <= 0 || receiverId <= 0) {
    return { success: false, error: 'Destinataire invalide.' };
  }
  if (senderId === receiverId) {
    return { success: false, error: 'Vous ne pouvez pas vous transférer des points à vous-même.' };
  }
  if (!Number.isFinite(points) || points <= 0) {
    return { success: false, error: 'Indiquez un nombre de points supérieur à zéro.' };
  }

  const senderBalance = await getLoyaltyPoints(merchantId, senderId);
  if (points > senderBalance) {
    return { success: false, error: `Solde insuffisant chez ce commerce (${senderBalance} point(s) disponible(s)).` };
  }

  const senderName = `Client #${senderId}`;
  const receiverName = `Client #${receiverId}`;

  const { error: outError } = await supabase.from('pointtransactions').insert({
    user_id: senderId,
    idcommerce: merchantId,
    type: 'transfer',
    points,
    description: (input.note || `Transfert de ${points} points vers ${receiverName}`).slice(0, 200),
  });
  if (outError) return { success: false, error: outError.message };

  const { error: inError } = await supabase.from('pointtransactions').insert({
    user_id: receiverId,
    idcommerce: merchantId,
    type: 'earn',
    points,
    description: (input.note || `Transfert reçu de ${senderName}`).slice(0, 200),
  });
  if (inError) {
    // Compensation : on annule le débit pour ne jamais perdre de points.
    await supabase.from('pointtransactions').insert({
      user_id: senderId,
      idcommerce: merchantId,
      type: 'earn',
      points,
      description: 'Annulation : transfert de points impossible',
    });
    return { success: false, error: inError.message };
  }

  // Journal lisible du transfert (avec la portée commerce).
  try {
    await supabase.from('pointtransfers').insert({
      sender_id: senderId,
      receiver_id: receiverId,
      points,
      raison: (input.note || 'Transfert de points de fidélité').slice(0, 180),
      idcommerce: merchantId,
    });
  } catch {
    /* le registre des mouvements suffit */
  }

  const newSender = senderBalance - points;
  const receiverBalance = await getLoyaltyPoints(merchantId, receiverId);
  await syncLoyaltyCache(merchantId, senderId, newSender, `Transfert de ${points} points`);
  await syncLoyaltyCache(merchantId, receiverId, receiverBalance, `Transfert reçu (${points} points)`);

  await notifyLoyaltyUser(receiverId, `${receiverName}, +${points} point(s) de fidélité reçus`, senderId);
  await notifyLoyaltyUser(senderId, `Transfert envoyé : ${points} point(s)`, senderId);

  return { success: true, senderBalance: newSender, receiverBalance };
}

export interface OrderPointsResult {
  success: boolean;
  credited: number;
  error?: string;
}

/**
 * Crédite les points d'une commande lorsque le commerçant confirme la
 * LIVRAISON. Idempotent : un même numéro de commande ne crédite qu'une fois.
 */
export async function creditOrderLoyaltyPoints(
  orderId: number,
  options: { merchantId?: number } = {},
): Promise<OrderPointsResult> {
  const id = Number(orderId);
  if (!Number.isFinite(id) || id <= 0) return { success: false, credited: 0, error: 'Commande invalide.' };

  const { data: orderData } = await supabase
    .from('commande')
    .select('id, totalttc, idvendeur, owner, user_id, pointgagner, statut_com_vendeur')
    .eq('id', id)
    .maybeSingle();
  const order = orderData as Record<string, unknown> | null;
  if (!order) return { success: false, credited: 0, error: 'Commande introuvable.' };

  const clientId = Number(order.user_id);
  if (!Number.isFinite(clientId) || clientId <= 0) {
    return { success: true, credited: 0 };
  }
  const merchantId = Number(options.merchantId || order.idvendeur || order.owner);
  if (!Number.isFinite(merchantId) || merchantId <= 0) {
    return { success: false, credited: 0, error: 'Commerce de la commande introuvable.' };
  }

  // Anti-doublon : un seul crédit de livraison par commande.
  const { data: already } = await supabase
    .from('pointtransactions')
    .select('id')
    .eq('user_id', clientId)
    .eq('idcommerce', merchantId)
    .ilike('description', `%Commande #${id} livrée%`)
    .limit(1)
    .maybeSingle();
  if (already) return { success: true, credited: 0 };

  let points = Math.abs(Math.floor(Number(order.pointgagner) || 0));
  if (points === 0) {
    const total = Number(order.totalttc) || 0;
    const { data: settings } = await supabase
      .from('loyalty_settings')
      .select('enabled, points_per_currency')
      .eq('idcommerce', merchantId)
      .maybeSingle();
    const row = settings as { enabled?: boolean; points_per_currency?: number } | null;
    if (row && row.enabled === false) return { success: true, credited: 0 };
    const rate = Number(row?.points_per_currency);
    const perCurrency = Number.isFinite(rate) && rate > 0 ? rate : 1;
    points = Math.max(0, Math.floor(total * perCurrency));
  }
  if (points <= 0) return { success: true, credited: 0 };

  const { error } = await supabase.from('pointtransactions').insert({
    user_id: clientId,
    idcommerce: merchantId,
    type: 'earn',
    points,
    description: `Commande #${id} livrée`,
  });
  if (error) return { success: false, credited: 0, error: error.message };

  const balance = await getLoyaltyPoints(merchantId, clientId);
  await syncLoyaltyCache(merchantId, clientId, balance, `Commande #${id} livrée`);
  await notifyLoyaltyUser(clientId, `+${points} points de fidélité (commande #${id} livrée)`, merchantId);
  try {
    await supabase.from('commande').update({ pointgagner: '0' }).eq('id', id);
  } catch {
    /* best-effort */
  }

  return { success: true, credited: points };
}