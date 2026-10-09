import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// notifyPush — déclenche l'envoi d'une notification Web Push vers tous
// les appareils d'un utilisateur. Appelé juste après la création d'une
// notification, pour que l'alerte atteigne le téléphone même application
// fermée.
//
// BEST-EFFORT : l'échec du push ne doit jamais faire échouer l'action
// métier (commande, message, mouvement de stock…).
// ─────────────────────────────────────────────────────────────

export async function triggerPushForUser(
  userId: number | string | null | undefined,
): Promise<void> {
  const uid = Number(userId);
  if (!Number.isFinite(uid) || uid <= 0) return;
  try {
    await supabase.functions.invoke('send-push', {
      body: { action: 'notify', userId: uid },
    });
  } catch {
    /* best-effort */
  }
}