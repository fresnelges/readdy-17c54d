import { supabase } from '@/lib/supabase';
import { triggerPushForUser } from '@/lib/notifyPush';
import { notificationTitle, notificationTargetUrl } from '@/lib/pushDevices';

// ─────────────────────────────────────────────────────────────
// Notifications de la cloche d'en-tête (table `notifications`).
// Centralise l'émission des événements métier côté marchand :
// nouveau message, nouvelle commande, nouvelle réservation,
// nouvelle demande de contact... Tout est BEST-EFFORT : l'échec
// d'une notification ne doit jamais faire échouer l'action métier.
// ─────────────────────────────────────────────────────────────

export type NotificationType =
  | 'order'
  | 'message'
  | 'contact'
  | 'booking'
  | 'payment'
  | 'vendor'
  | 'stock'
  | 'form'
  | 'system';

export interface PushNotificationInput {
  /** Destinataire de la notification (le marchand). */
  userId: number | null | undefined;
  /** Émetteur (client, visiteur...). 0 si inconnu. */
  senderId?: number | null;
  /** Publication / entité liée (produit, annonce...). 0 si aucune. */
  publicationId?: number | null;
  type: NotificationType | string;
  message: string;
}

function toInt(value: number | null | undefined): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
}

/**
 * Insère une notification pour la cloche d'en-tête. Best-effort :
 * silencieux en cas d'erreur (l'action métier reste valide).
 */
export async function pushNotification(input: PushNotificationInput): Promise<void> {
  const userId = toInt(input.userId);
  const message = (input.message || '').trim();
  if (!userId || !message) return;
  try {
    await supabase.from('notifications').insert({
      user_id: userId,
      sender_id: toInt(input.senderId),
      publication_id: toInt(input.publicationId),
      type: input.type,
      message: message.slice(0, 240),
      is_read: 0,
    });
    // 📲 Notification PWA (Web Push) : atteint le téléphone MÊME app fermée.
    // On transmet explicitement le titre, le contenu ET la cible : cliquer sur
    // la notification ouvre directement la page concernée (commande, message,
    // réservation…) au lieu de retomber sur le tableau de bord.
    void triggerPushForUser(userId, {
      title: notificationTitle(input.type),
      body: message.slice(0, 180),
      tag: `zifek-${Date.now()}`,
      url: notificationTargetUrl(input.type, { publicationId: input.publicationId }),
    });
  } catch {
    /* best-effort : on ignore les erreurs de notification */
  }
}

export interface LowStockItem {
  name: string;
  stock: number;
}

/**
 * Alerte de stock faible/rupture : une seule notification listant les noms
 * précis des produits concernés (affichée dans la cloche ET en notification
 * système PWA, avec le son d'alerte). Best-effort.
 */
export async function notifyLowStockAlert(
  userId: number | null | undefined,
  items: LowStockItem[],
): Promise<void> {
  const valid = (items || []).filter((i) => i && i.name);
  if (valid.length === 0) return;
  const shown = valid.slice(0, 6).map((i) => `${i.name} (${Math.max(0, Math.trunc(i.stock)) || 0})`);
  const more = valid.length > 6 ? ` et ${valid.length - 6} autre(s) produit(s)` : '';
  const label = valid.length === 1 ? 'Alerte stock' : 'Alerte stock faible';
  await pushNotification({
    userId,
    type: 'stock',
    message: `${label} : ${shown.join(', ')}${more}. Pensez à réapprovisionner.`,
  });
}