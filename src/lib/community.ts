import { supabase } from '@/lib/supabase';
import { triggerPushForUser } from '@/lib/notifyPush';

// ─────────────────────────────────────────────────────────────
// Application « Communauté » — fonctionnement inspiré de Discord.
// Un commerce crée son serveur (public ou privé, gratuit ou payant),
// ouvre des salons, reçoit des demandes d'adhésion et anime les échanges.
// ─────────────────────────────────────────────────────────────

export const SERVERS = 'community_servers';
export const CHANNELS = 'community_channels';
export const MEMBERS = 'community_members';
export const MESSAGES = 'community_messages';

export type CommunityVisibility = 'public' | 'private';
export type CommunityAccess = 'free' | 'paid';

export interface Community {
  id: number;
  owner_id: number;
  name: string;
  slug: string | null;
  description: string | null;
  visibility: string;
  access_type: string;
  price: number | null;
  currency: string | null;
  cover: string | null;
  icon: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export type CommunityChannelKind = 'text' | 'announcement' | 'voice';

export interface CommunityChannel {
  id: number;
  community_id: number;
  name: string;
  kind: string;
  position: number | null;
  created_at: string;
}

export interface CommunityMember {
  id: number;
  community_id: number;
  user_id: number;
  user_name: string | null;
  user_email: string | null;
  user_image: string | null;
  role: string;
  status: string;
  created_at: string;
}

export interface CommunityMessage {
  id: number;
  community_id: number;
  channel_id: number | null;
  author_id: number;
  author_name: string | null;
  author_image: string | null;
  body: string;
  created_at: string;
}

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

/** Communauté du commerce connecté (une par compte). */
export async function getMyCommunity(ownerId: number): Promise<Community | null> {
  const { data, error } = await supabase
    .from(SERVERS)
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as Community) || null;
}

export async function getCommunityBySlug(slug: string): Promise<Community | null> {
  const clean = (slug || '').trim().toLowerCase();
  if (!clean) return null;
  const { data, error } = await supabase.from(SERVERS).select('*').eq('slug', clean).maybeSingle();
  if (error) throw error;
  return (data as Community) || null;
}

export async function getCommunityById(id: number): Promise<Community | null> {
  const { data, error } = await supabase.from(SERVERS).select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return (data as Community) || null;
}

export async function listPublicCommunities(limit = 12): Promise<Community[]> {
  const { data, error } = await supabase
    .from(SERVERS)
    .select('*')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as Community[];
}

export interface CommunityDirectoryItem {
  community: Community;
  memberCount: number;
  channelCount: number;
}

/**
 * Annuaire public : uniquement les communautés PUBLIQUES et actives, avec
 * leur nombre de membres validés et de salons.
 */
export async function listPublicDirectory(limit = 60): Promise<CommunityDirectoryItem[]> {
  const { data, error } = await supabase
    .from(SERVERS)
    .select('*')
    .eq('status', 'active')
    .eq('visibility', 'public')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  const communities = (data || []) as Community[];
  if (communities.length === 0) return [];

  const ids = communities.map((c) => c.id);
  const [memberRows, channelRows] = await Promise.all([
    supabase.from(MEMBERS).select('community_id').in('community_id', ids).eq('status', 'approved'),
    supabase.from(CHANNELS).select('community_id').in('community_id', ids),
  ]);

  const members: Record<number, number> = {};
  ((memberRows.data || []) as { community_id: number }[]).forEach((row) => {
    members[row.community_id] = (members[row.community_id] || 0) + 1;
  });
  const channelCounts: Record<number, number> = {};
  ((channelRows.data || []) as { community_id: number }[]).forEach((row) => {
    channelCounts[row.community_id] = (channelCounts[row.community_id] || 0) + 1;
  });

  return communities.map((community) => ({
    community,
    memberCount: members[community.id] || 0,
    channelCount: channelCounts[community.id] || 0,
  }));
}

/**
 * Recherche depuis l'espace personnel : toutes les communautés actives,
 * publiques comme privées (une demande d'adhésion est alors nécessaire).
 */
export async function listSearchableCommunities(limit = 60): Promise<CommunityDirectoryItem[]> {
  const { data, error } = await supabase
    .from(SERVERS)
    .select('*')
    .eq('status', 'active')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  const communities = (data || []) as Community[];
  if (communities.length === 0) return [];

  const ids = communities.map((community) => community.id);
  const [memberRows, channelRows] = await Promise.all([
    supabase.from(MEMBERS).select('community_id').in('community_id', ids).eq('status', 'approved'),
    supabase.from(CHANNELS).select('community_id').in('community_id', ids),
  ]);

  const members: Record<number, number> = {};
  ((memberRows.data || []) as { community_id: number }[]).forEach((row) => {
    members[row.community_id] = (members[row.community_id] || 0) + 1;
  });
  const channelCounts: Record<number, number> = {};
  ((channelRows.data || []) as { community_id: number }[]).forEach((row) => {
    channelCounts[row.community_id] = (channelCounts[row.community_id] || 0) + 1;
  });

  return communities.map((community) => ({
    community,
    memberCount: members[community.id] || 0,
    channelCount: channelCounts[community.id] || 0,
  }));
}

export interface CommunityInput {
  name: string;
  description: string;
  visibility: CommunityVisibility;
  accessType: CommunityAccess;
  price: number;
  currency: string;
  cover?: string;
  icon?: string;
}

export async function createCommunity(ownerId: number, input: CommunityInput): Promise<Community> {
  const base = slugify(input.name) || `communaute-${ownerId}`;
  const { data, error } = await supabase
    .from(SERVERS)
    .insert({
      owner_id: ownerId,
      name: input.name.trim(),
      slug: `${base}-${Date.now().toString(36).slice(-4)}`,
      description: input.description.trim() || null,
      visibility: input.visibility,
      access_type: input.accessType,
      price: input.accessType === 'paid' ? input.price : 0,
      currency: input.currency || 'MAD',
      cover: input.cover || null,
      icon: input.icon || null,
      status: 'active',
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  if (error) throw error;
  const community = data as Community;

  // Salons de départ : discussions générales + annonces.
  await supabase.from(CHANNELS).insert([
    { community_id: community.id, name: 'général', kind: 'text', position: 0 },
    { community_id: community.id, name: 'annonces', kind: 'announcement', position: 1 },
  ]);

  return community;
}

export async function updateCommunity(id: number, input: Partial<CommunityInput>): Promise<void> {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.description !== undefined) payload.description = input.description.trim() || null;
  if (input.visibility !== undefined) payload.visibility = input.visibility;
  if (input.accessType !== undefined) payload.access_type = input.accessType;
  if (input.price !== undefined) payload.price = input.accessType === 'paid' ? input.price : 0;
  if (input.currency !== undefined) payload.currency = input.currency;
  if (input.cover !== undefined) payload.cover = input.cover || null;
  if (input.icon !== undefined) payload.icon = input.icon || null;
  const { error } = await supabase.from(SERVERS).update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteCommunity(id: number): Promise<void> {
  const { error } = await supabase.from(SERVERS).delete().eq('id', id);
  if (error) throw error;
}

// ── Salons ──────────────────────────────────────────────────

export async function listChannels(communityId: number): Promise<CommunityChannel[]> {
  const { data, error } = await supabase
    .from(CHANNELS)
    .select('*')
    .eq('community_id', communityId)
    .order('position', { ascending: true })
    .order('id', { ascending: true });
  if (error) throw error;
  return (data || []) as CommunityChannel[];
}

export async function createChannel(communityId: number, name: string, kind = 'text'): Promise<CommunityChannel> {
  const clean = name.trim().toLowerCase().replace(/\s+/g, '-').slice(0, 40);
  const { data, error } = await supabase
    .from(CHANNELS)
    .insert({ community_id: communityId, name: clean || 'salon', kind, position: Date.now() % 100000 })
    .select('*')
    .single();
  if (error) throw error;
  return data as CommunityChannel;
}

export async function deleteChannel(id: number): Promise<void> {
  const { error } = await supabase.from(CHANNELS).delete().eq('id', id);
  if (error) throw error;
}

// ── Salons vocaux & visio (réutilise ZCall) ─────────────────

export const VOICE_MEETINGS = 'zcall_meetings';

/** Identifiant de salle ZCall stable pour un salon vocal de communauté. */
export function communityRoomId(communityId: number, channelId: number): string {
  return `community-${communityId}-${channelId}`;
}

/**
 * Garantit qu'une réunion ZCall existe pour un salon vocal de communauté,
 * puis renvoie son identifiant de salle. La réunion est longue (24 h) pour
 * qu'un salon vocal reste utilisable à toute heure.
 */
export async function ensureVoiceRoom(
  community: Community,
  channel: CommunityChannel,
): Promise<string> {
  const roomId = communityRoomId(community.id, channel.id);
  const title = `${community.name} · ${channel.name}`;
  try {
    const { data } = await supabase
      .from(VOICE_MEETINGS)
      .select('id, status')
      .eq('room_id', roomId)
      .maybeSingle();

    if (data?.id) {
      if (data.status === 'ended' || data.status === 'cancelled') {
        await supabase
          .from(VOICE_MEETINGS)
          .update({
            status: 'active',
            scheduled_at: new Date().toISOString(),
            duration_minutes: 1440,
          })
          .eq('id', data.id);
      }
      return roomId;
    }

    await supabase.from(VOICE_MEETINGS).insert({
      user_id: community.owner_id,
      title,
      room_id: roomId,
      slug: null,
      scheduled_at: null,
      duration_minutes: 1440,
      status: 'active',
      kind: 'meeting',
    });
  } catch {
    /* la salle s'ouvrira tout de même : ZCall gère l'absence de réunion */
  }
  return roomId;
}

// ── Membres ─────────────────────────────────────────────────

export async function listMembers(communityId: number): Promise<CommunityMember[]> {
  const { data, error } = await supabase
    .from(MEMBERS)
    .select('*')
    .eq('community_id', communityId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []) as CommunityMember[];
}

export async function getMembership(communityId: number, userId: number): Promise<CommunityMember | null> {
  const { data, error } = await supabase
    .from(MEMBERS)
    .select('*')
    .eq('community_id', communityId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return null;
  return (data as CommunityMember) || null;
}

export interface CommunityActor {
  id: number;
  name?: string | null;
  email?: string | null;
  image?: string | null;
}

/**
 * Rejoint le serveur. Public → membre immédiat. Privé → demande en attente
 * (le propriétaire valide dans son espace de gestion).
 */
export async function joinCommunity(
  community: Community,
  actor: CommunityActor,
): Promise<'joined' | 'requested'> {
  const isPrivate = community.visibility === 'private';
  const { error } = await supabase.from(MEMBERS).insert({
    community_id: community.id,
    user_id: actor.id,
    user_name: actor.name || actor.email || 'Membre',
    user_email: actor.email || null,
    user_image: actor.image || null,
    role: community.owner_id === actor.id ? 'owner' : 'member',
    status: isPrivate && community.owner_id !== actor.id ? 'pending' : 'approved',
  });
  if (error) {
    if (error.code === '23505') {
      throw new Error(isPrivate ? 'Votre demande est déjà enregistrée.' : 'Vous êtes déjà membre.');
    }
    throw error;
  }

  if (isPrivate && community.owner_id !== actor.id) {
    try {
      await supabase.from('notifications').insert({
        user_id: community.owner_id,
        sender_id: actor.id,
        publication_id: 0,
        type: 'system',
        message: `${actor.name || actor.email || 'Un utilisateur'} souhaite rejoindre votre communauté « ${community.name} ».`,
        is_read: 0,
      });
      void triggerPushForUser(community.owner_id, {
        title: 'Demande d’adhésion',
        body: `${actor.name || actor.email || 'Un utilisateur'} souhaite rejoindre votre communauté « ${community.name} ».`,
        type: 'message',
      });
    } catch {
      /* notification facultative */
    }
    return 'requested';
  }
  return 'joined';
}

export async function decideMember(id: number, status: 'approved' | 'rejected'): Promise<void> {
  if (status === 'rejected') {
    const { error } = await supabase.from(MEMBERS).delete().eq('id', id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from(MEMBERS).update({ status: 'approved' }).eq('id', id);
  if (error) throw error;
}

export async function removeMember(id: number): Promise<void> {
  const { error } = await supabase.from(MEMBERS).delete().eq('id', id);
  if (error) throw error;
}

// ── Messages ────────────────────────────────────────────────

export async function listMessages(channelId: number, limit = 80): Promise<CommunityMessage[]> {
  const { data, error } = await supabase
    .from(MESSAGES)
    .select('*')
    .eq('channel_id', channelId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data || []) as CommunityMessage[]).reverse();
}

export async function sendMessage(
  community: Community,
  channelId: number,
  actor: CommunityActor,
  body: string,
): Promise<void> {
  const text = body.trim().slice(0, 2000);
  if (!text) return;
  const { error } = await supabase.from(MESSAGES).insert({
    community_id: community.id,
    channel_id: channelId,
    author_id: actor.id,
    author_name: actor.name || 'Membre',
    author_image: actor.image || null,
    body: text,
  });
  if (error) throw error;
}