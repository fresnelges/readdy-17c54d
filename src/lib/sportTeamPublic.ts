import { supabase } from '@/lib/supabase';
import type { PlayerAction, Sport, SportTeam, TeamPlayer, TeamPosition } from '@/lib/sportTeam';

// ─────────────────────────────────────────────────────────────
// ZIFEK — SPORT TEAM, lecture publique
// Ces fonctions servent au site public du commerce (/sportteam) et aux
// balises de thème. Elles ne filtrent que sur le propriétaire (le commerce).
// ─────────────────────────────────────────────────────────────

export interface PlayerMedia {
  id: number;
  owner_id: number;
  team_id: number;
  player_id: number;
  url: string;
  media_type: string;
  title: string | null;
  created_at?: string | null;
}

export async function listPublicSports(ownerId: number): Promise<Sport[]> {
  if (!ownerId) return [];
  const { data, error } = await supabase
    .from('sport_team_sports')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true });
  if (error) return [];
  return (data || []) as Sport[];
}

export async function listPublicTeams(ownerId: number): Promise<SportTeam[]> {
  if (!ownerId) return [];
  const { data, error } = await supabase
    .from('sport_team_teams')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: true });
  if (error) return [];
  return (data || []) as SportTeam[];
}

export async function getPublicTeam(teamId: number): Promise<SportTeam | null> {
  const { data, error } = await supabase
    .from('sport_team_teams')
    .select('*')
    .eq('id', teamId)
    .maybeSingle();
  if (error) return null;
  return (data as SportTeam) || null;
}

export async function getPublicSport(sportId: number): Promise<Sport | null> {
  const { data, error } = await supabase
    .from('sport_team_sports')
    .select('*')
    .eq('id', sportId)
    .maybeSingle();
  if (error) return null;
  return (data as Sport) || null;
}

export async function getPublicPlayer(playerId: number): Promise<TeamPlayer | null> {
  const { data, error } = await supabase
    .from('sport_team_players')
    .select('*')
    .eq('id', playerId)
    .maybeSingle();
  if (error) return null;
  return (data as TeamPlayer) || null;
}

export async function listPublicPlayers(ownerId: number): Promise<TeamPlayer[]> {
  if (!ownerId) return [];
  const { data, error } = await supabase
    .from('sport_team_players')
    .select('*')
    .eq('owner_id', ownerId)
    .order('jersey_number', { ascending: true, nullsFirst: false });
  if (error) return [];
  return (data || []) as TeamPlayer[];
}

export async function listTeamPlayersPublic(teamId: number): Promise<TeamPlayer[]> {
  const { data, error } = await supabase
    .from('sport_team_players')
    .select('*')
    .eq('team_id', teamId)
    .order('jersey_number', { ascending: true, nullsFirst: false });
  if (error) return [];
  return (data || []) as TeamPlayer[];
}

export async function listPublicPositions(teamId: number): Promise<TeamPosition[]> {
  const { data, error } = await supabase
    .from('sport_team_positions')
    .select('*')
    .eq('team_id', teamId)
    .order('sort_order', { ascending: true });
  if (error) return [];
  return (data || []) as TeamPosition[];
}

export async function listPlayerActionsPublic(playerId: number): Promise<PlayerAction[]> {
  const { data, error } = await supabase
    .from('sport_team_actions')
    .select('*')
    .eq('player_id', playerId)
    .order('match_date', { ascending: false })
    .order('id', { ascending: false });
  if (error) return [];
  return (data || []) as PlayerAction[];
}

// ── Photos & vidéos du joueur ───────────────────────────────

export async function listPlayerMedia(playerId: number): Promise<PlayerMedia[]> {
  const { data, error } = await supabase
    .from('sport_team_media')
    .select('*')
    .eq('player_id', playerId)
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data || []) as PlayerMedia[];
}

export async function addPlayerMedia(
  ownerId: number,
  teamId: number,
  playerId: number,
  input: { url: string; media_type: 'image' | 'video'; title: string },
): Promise<void> {
  const { error } = await supabase.from('sport_team_media').insert({
    owner_id: ownerId,
    team_id: teamId,
    player_id: playerId,
    url: input.url,
    media_type: input.media_type,
    title: input.title.trim() || null,
  });
  if (error) throw error;
}

export async function deletePlayerMedia(mediaId: number): Promise<void> {
  const { error } = await supabase.from('sport_team_media').delete().eq('id', mediaId);
  if (error) throw error;
}

/** L'adresse publique d'une fiche joueur. */
export function playerPublicPath(playerId: number): string {
  return `/sportteam/joueur/${playerId}`;
}

/** L'adresse publique d'une équipe. */
export function teamPublicPath(teamId: number): string {
  return `/sportteam/equipe/${teamId}`;
}