import { supabase } from '@/lib/supabase';
import { triggerPushForUser } from '@/lib/notifyPush';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Affiliation entre comptes
// Un compte (commerce ou compte simple) peut demander à s'affilier à un
// commerce. Le commerce destinataire valide ou refuse la demande. Une fois
// validé, l'affilié apparaît dans la liste des membres/clients du commerce.
// ─────────────────────────────────────────────────────────────

export const AFFILIATION_TABLE = 'merchant_affiliations';

export type AffiliationStatus = 'pending' | 'approved' | 'rejected';

export interface CommerceSearchResult {
  id: number;
  nomcommerce: string | null;
  name: string | null;
  user_name: string | null;
  Ville: string | null;
  Pays: string | null;
  image: string | null;
  typecompte: number | null;
}

export interface AffiliationRow {
  id: number;
  requester_id: number;
  requester_name: string | null;
  requester_email: string | null;
  requester_user_name: string | null;
  requester_image: string | null;
  requester_typecompte: number | null;
  commerce_id: number;
  commerce_name: string | null;
  status: string;
  message: string | null;
  created_at: string;
  decided_at: string | null;
}

export interface AffiliationActor {
  id: number;
  name?: string | null;
  email?: string | null;
  user_name?: string | null;
  image?: string | null;
  typecompte?: number | null;
}

/** Recherche un commerce par son nom (ou son identifiant public). */
export async function searchCommerces(
  term: string,
  excludeId: number,
): Promise<CommerceSearchResult[]> {
  const q = term.trim();
  if (q.length < 2) return [];
  const { data, error } = await supabase
    .from('users')
    .select('id, nomcommerce, name, user_name, "Ville", "Pays", image, typecompte')
    .eq('active', 1)
    .or(`nomcommerce.ilike.%${q}%,user_name.ilike.%${q}%,name.ilike.%${q}%`)
    .neq('id', excludeId)
    .order('nomcommerce', { ascending: true })
    .limit(12);
  if (error) throw error;
  return (data || []) as CommerceSearchResult[];
}

/** Toutes les affiliations où je suis demandeur OU commerce destinataire. */
export async function fetchAffiliations(userId: number): Promise<{
  received: AffiliationRow[];
  sent: AffiliationRow[];
}> {
  const [receivedRes, sentRes] = await Promise.all([
    supabase
      .from(AFFILIATION_TABLE)
      .select('*')
      .eq('commerce_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from(AFFILIATION_TABLE)
      .select('*')
      .eq('requester_id', userId)
      .order('created_at', { ascending: false }),
  ]);
  if (receivedRes.error) throw receivedRes.error;
  if (sentRes.error) throw sentRes.error;
  return {
    received: (receivedRes.data || []) as AffiliationRow[],
    sent: (sentRes.data || []) as AffiliationRow[],
  };
}

/** Envoie une demande d'affiliation à un commerce. */
export async function requestAffiliation(
  actor: AffiliationActor,
  commerce: { id: number; nomcommerce?: string | null; name?: string | null },
  message: string,
): Promise<void> {
  const { error } = await supabase.from(AFFILIATION_TABLE).insert({
    requester_id: actor.id,
    requester_name: actor.name || actor.email || 'Compte',
    requester_email: actor.email || null,
    requester_user_name: actor.user_name || null,
    requester_image: actor.image || null,
    requester_typecompte: actor.typecompte ?? null,
    commerce_id: commerce.id,
    commerce_name: commerce.nomcommerce || commerce.name || null,
    status: 'pending',
    message: message.trim() || null,
    updated_at: new Date().toISOString(),
  });
  if (error) {
    // 23505 = demande déjà existante (contrainte unique)
    if (error.code === '23505') {
      throw new Error('Vous avez déjà une demande (ou une affiliation) avec ce commerce.');
    }
    throw error;
  }

  // Notifie le commerce destinataire (best-effort : ne bloque jamais la demande).
  try {
    await supabase.from('notifications').insert({
      user_id: commerce.id,
      sender_id: actor.id,
      publication_id: 0,
      type: 'affiliation',
      message: `${actor.name || actor.email || 'Un compte'} souhaite s'affilier à votre commerce.`,
      is_read: 0,
    });
    // 📲 Alerte système (site + application) en plus de la cloche.
    void triggerPushForUser(commerce.id, {
      title: 'Nouvelle demande d’affiliation',
      body: `${actor.name || actor.email || 'Un compte'} souhaite s’affilier à votre commerce.`,
      type: 'affiliation',
    });
  } catch {
    /* notification facultative */
  }
}

/** Valide ou refuse une demande reçue. */
export async function decideAffiliation(
  id: number,
  status: Exclude<AffiliationStatus, 'pending'>,
): Promise<void> {
  const { data, error } = await supabase
    .from(AFFILIATION_TABLE)
    .update({ status, decided_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('requester_id, commerce_name')
    .maybeSingle();
  if (error) throw error;

  // Prévient le demandeur de la décision (best-effort).
  const requesterId = (data as { requester_id?: number } | null)?.requester_id;
  const commerceName = (data as { commerce_name?: string } | null)?.commerce_name || 'le commerce';
  if (requesterId) {
    try {
      await supabase.from('notifications').insert({
        user_id: requesterId,
        sender_id: requesterId,
        publication_id: 0,
        type: 'affiliation',
        message: status === 'approved'
          ? `Votre demande d'affiliation à ${commerceName} a été validée.`
          : `Votre demande d'affiliation à ${commerceName} a été refusée.`,
        is_read: 0,
      });
      void triggerPushForUser(requesterId, {
        title: status === 'approved' ? 'Affiliation validée' : 'Affiliation refusée',
        body: status === 'approved'
          ? `Votre demande d'affiliation à ${commerceName} a été validée.`
          : `Votre demande d'affiliation à ${commerceName} a été refusée.`,
        type: 'affiliation',
      });
    } catch {
      /* notification facultative */
    }
  }
}

/** Supprime une affiliation (annulation côté demandeur ou retrait côté commerce). */
export async function removeAffiliation(id: number): Promise<void> {
  const { error } = await supabase.from(AFFILIATION_TABLE).delete().eq('id', id);
  if (error) throw error;
}

/**
 * Retrouve l'identifiant du compte commerce à partir de son slug public
 * (ou de son nom) — utilisé par le bouton « S'affilier » des pages publiques.
 */
export async function resolveCommerceId(slug: string | null, name: string): Promise<number | null> {
  const cleanSlug = (slug || '').trim();
  const cleanName = (name || '').trim();
  if (!cleanSlug && !cleanName) return null;
  try {
    if (cleanSlug) {
      const { data } = await supabase
        .from('users')
        .select('id')
        .ilike('user_name', cleanSlug)
        .maybeSingle();
      if (data?.id) return Number(data.id);
    }
    if (cleanName) {
      const { data } = await supabase
        .from('users')
        .select('id')
        .ilike('nomcommerce', cleanName)
        .maybeSingle();
      if (data?.id) return Number(data.id);
    }
  } catch {
    return null;
  }
  return null;
}

/** Nombre d'affiliés validés d'un commerce (badge). */
export async function countApprovedAffiliates(commerceId: number): Promise<number> {
  const { count, error } = await supabase
    .from(AFFILIATION_TABLE)
    .select('id', { count: 'exact', head: true })
    .eq('commerce_id', commerceId)
    .eq('status', 'approved');
  if (error) return 0;
  return count || 0;
}