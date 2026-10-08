import { supabase } from '@/lib/supabase';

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
  } catch {
    /* best-effort : on ignore les erreurs de notification */
  }
}