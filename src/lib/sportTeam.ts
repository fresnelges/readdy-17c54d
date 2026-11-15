import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZIFEK — SPORT TEAM
// Gestion d'une équipe sportive quelle que soit la discipline :
//   sports → équipes → postes → joueurs → compositions → actions
// Les joueurs sont choisis dans la liste des membres du compte
// (membres de l'association, ou clients du commerce).
// ─────────────────────────────────────────────────────────────

export interface Sport {
  id: number;
  owner_id: number;
  title: string;
  image_url: string | null;
  description: string | null;
  created_at?: string | null;
}

export interface SportTeam {
  id: number;
  owner_id: number;
  sport_id: number;
  name: string;
  category: string | null;
  season: string | null;
  coach: string | null;
  description: string | null;
  created_at?: string | null;
}

export interface TeamPosition {
  id: number;
  owner_id: number;
  team_id: number;
  name: string;
  code: string | null;
  sort_order: number | null;
}

export interface TeamPlayer {
  id: number;
  owner_id: number;
  team_id: number;
  position_id: number | null;
  member_id: number | null;
  full_name: string;
  email: string | null;
  phone: string | null;
  jersey_number: number | null;
  is_captain: boolean | null;
  status: string | null;
  notes: string | null;
  photo_url?: string | null;
  bio?: string | null;
}

export interface LineupSlot {
  /** Identifiant du poste occupé (facultatif). */
  position: string;
  /** Identifiant du joueur placé dans ce poste. */
  playerId: number | null;
}

export interface Lineup {
  id: number;
  owner_id: number;
  team_id: number;
  name: string;
  formation: string | null;
  slots: LineupSlot[];
  is_default: boolean | null;
}

export interface PlayerAction {
  id: number;
  owner_id: number;
  team_id: number;
  player_id: number;
  action_type: string;
  minute: number | null;
  match_label: string | null;
  match_date: string | null;
  notes: string | null;
  created_at?: string | null;
}

export interface MemberCandidate {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  role: string | null;
}

export const ACTION_TYPES = [
  { value: 'but', label: 'But', icon: 'ri-football-line' },
  { value: 'passe', label: 'Passe décisive', icon: 'ri-share-forward-line' },
  { value: 'carton_jaune', label: 'Carton jaune', icon: 'ri-square-line' },
  { value: 'carton_rouge', label: 'Carton rouge', icon: 'ri-square-fill' },
  { value: 'blessure', label: 'Blessure', icon: 'ri-heart-pulse-line' },
  { value: 'arret', label: 'Arrêt décisif', icon: 'ri-hand-heart-line' },
  { value: 'mvp', label: 'Homme du match', icon: 'ri-award-line' },
  { value: 'note', label: 'Observation', icon: 'ri-sticky-note-line' },
];

export const FORMATIONS = [
  '4-4-2',
  '4-3-3',
  '3-5-2',
  '3-4-3',
  '4-2-3-1',
  '5-3-2',
  '4-1-4-1',
  '2-3-5',
];

export const PLAYER_STATUSES = [
  { value: 'actif', label: 'Actif', className: 'bg-accent-100 text-accent-900' },
  { value: 'blesse', label: 'Blessé', className: 'bg-secondary-100 text-secondary-900' },
  { value: 'suspendu', label: 'Suspendu', className: 'bg-red-100 text-red-700' },
  { value: 'inactif', label: 'Inactif', className: 'bg-background-200/70 text-foreground-700' },
];

export function playerStatusMeta(value: string | null | undefined) {
  return PLAYER_STATUSES.find((s) => s.value === (value || 'actif')) || PLAYER_STATUSES[0];
}

export function actionMeta(value: string) {
  return ACTION_TYPES.find((a) => a.value === value) || { value, label: value, icon: 'ri-flashlight-line' };
}

// ── Sports ──────────────────────────────────────────────────

export async function listSports(ownerId: number): Promise<Sport[]> {
  const { data, error } = await supabase
    .from('sport_team_sports')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as Sport[];
}

export async function createSport(
  ownerId: number,
  input: { title: string; image_url: string | null; description: string | null },
): Promise<void> {
  const { error } = await supabase.from('sport_team_sports').insert({
    owner_id: ownerId,
    title: input.title.trim(),
    image_url: input.image_url,
    description: input.description?.trim() || null,
  });
  if (error) throw error;
}

export async function updateSport(
  ownerId: number,
  id: number,
  input: { title: string; image_url: string | null; description: string | null },
): Promise<void> {
  const { error } = await supabase
    .from('sport_team_sports')
    .update({
      title: input.title.trim(),
      image_url: input.image_url,
      description: input.description?.trim() || null,
    })
    .eq('id', id)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

export async function deleteSport(ownerId: number, id: number): Promise<void> {
  const teams = await listTeams(id, ownerId);
  for (const team of teams) {
    await deleteTeam(ownerId, team.id);
  }
  const { error } = await supabase.from('sport_team_sports').delete().eq('id', id).eq('owner_id', ownerId);
  if (error) throw error;
}

// ── Équipes ─────────────────────────────────────────────────

export async function listTeams(sportId: number, ownerId: number): Promise<SportTeam[]> {
  const { data, error } = await supabase
    .from('sport_team_teams')
    .select('*')
    .eq('sport_id', sportId)
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as SportTeam[];
}

export async function listAllTeams(ownerId: number): Promise<SportTeam[]> {
  const { data, error } = await supabase
    .from('sport_team_teams')
    .select('*')
    .eq('owner_id', ownerId);
  if (error) throw error;
  return (data || []) as SportTeam[];
}

export async function getTeam(teamId: number, ownerId: number): Promise<SportTeam | null> {
  const { data, error } = await supabase
    .from('sport_team_teams')
    .select('*')
    .eq('id', teamId)
    .eq('owner_id', ownerId)
    .maybeSingle();
  if (error) return null;
  return (data as SportTeam) || null;
}

export async function createTeam(
  ownerId: number,
  sportId: number,
  input: { name: string; category: string; season: string; coach: string; description: string },
): Promise<number> {
  const { data, error } = await supabase
    .from('sport_team_teams')
    .insert({
      owner_id: ownerId,
      sport_id: sportId,
      name: input.name.trim(),
      category: input.category.trim() || null,
      season: input.season.trim() || null,
      coach: input.coach.trim() || null,
      description: input.description.trim() || null,
    })
    .select('id')
    .single();
  if (error) throw error;
  return Number((data as { id: number }).id);
}

export async function updateTeam(
  ownerId: number,
  teamId: number,
  patch: Partial<{ name: string; category: string; season: string; coach: string; description: string }>,
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name.trim();
  if (patch.category !== undefined) payload.category = patch.category.trim() || null;
  if (patch.season !== undefined) payload.season = patch.season.trim() || null;
  if (patch.coach !== undefined) payload.coach = patch.coach.trim() || null;
  if (patch.description !== undefined) payload.description = patch.description.trim() || null;
  const { error } = await supabase
    .from('sport_team_teams')
    .update(payload)
    .eq('id', teamId)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

export async function deleteTeam(ownerId: number, teamId: number): Promise<void> {
  await supabase.from('sport_team_actions').delete().eq('team_id', teamId).eq('owner_id', ownerId);
  await supabase.from('sport_team_lineups').delete().eq('team_id', teamId).eq('owner_id', ownerId);
  await supabase.from('sport_team_players').delete().eq('team_id', teamId).eq('owner_id', ownerId);
  await supabase.from('sport_team_positions').delete().eq('team_id', teamId).eq('owner_id', ownerId);
  const { error } = await supabase
    .from('sport_team_teams')
    .delete()
    .eq('id', teamId)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

// ── Postes ──────────────────────────────────────────────────

export async function listPositions(teamId: number, ownerId: number): Promise<TeamPosition[]> {
  const { data, error } = await supabase
    .from('sport_team_positions')
    .select('*')
    .eq('team_id', teamId)
    .eq('owner_id', ownerId)
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true });
  if (error) throw error;
  return (data || []) as TeamPosition[];
}

export async function createPosition(
  ownerId: number,
  teamId: number,
  input: { name: string; code: string },
): Promise<void> {
  const existing = await listPositions(teamId, ownerId);
  const { error } = await supabase.from('sport_team_positions').insert({
    owner_id: ownerId,
    team_id: teamId,
    name: input.name.trim(),
    code: input.code.trim() || null,
    sort_order: existing.length,
  });
  if (error) throw error;
}

export async function deletePosition(ownerId: number, positionId: number): Promise<void> {
  await supabase
    .from('sport_team_players')
    .update({ position_id: null })
    .eq('position_id', positionId)
    .eq('owner_id', ownerId);
  const { error } = await supabase
    .from('sport_team_positions')
    .delete()
    .eq('id', positionId)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

// ── Joueurs ─────────────────────────────────────────────────

export async function listPlayers(teamId: number, ownerId: number): Promise<TeamPlayer[]> {
  const { data, error } = await supabase
    .from('sport_team_players')
    .select('*')
    .eq('team_id', teamId)
    .eq('owner_id', ownerId)
    .order('jersey_number', { ascending: true, nullsFirst: false });
  if (error) throw error;
  return (data || []) as TeamPlayer[];
}

export async function createPlayer(
  ownerId: number,
  teamId: number,
  input: {
    full_name: string;
    email?: string | null;
    phone?: string | null;
    member_id?: number | null;
    position_id?: number | null;
    jersey_number?: number | null;
    is_captain?: boolean;
    status?: string;
    notes?: string | null;
  },
): Promise<void> {
  const { error } = await supabase.from('sport_team_players').insert({
    owner_id: ownerId,
    team_id: teamId,
    full_name: input.full_name.trim(),
    email: input.email?.trim() || null,
    phone: input.phone?.trim() || null,
    member_id: input.member_id ?? null,
    position_id: input.position_id ?? null,
    jersey_number: input.jersey_number ?? null,
    is_captain: !!input.is_captain,
    status: input.status || 'actif',
    notes: input.notes?.trim() || null,
  });
  if (error) throw error;
}

export async function updatePlayer(
  ownerId: number,
  playerId: number,
  patch: Partial<{
    full_name: string;
    position_id: number | null;
    jersey_number: number | null;
    is_captain: boolean;
    status: string;
    notes: string;
    email: string;
    phone: string;
    photo_url: string | null;
    bio: string;
  }>,
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (patch.full_name !== undefined) payload.full_name = patch.full_name.trim();
  if (patch.position_id !== undefined) payload.position_id = patch.position_id;
  if (patch.jersey_number !== undefined) payload.jersey_number = patch.jersey_number;
  if (patch.is_captain !== undefined) payload.is_captain = patch.is_captain;
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.notes !== undefined) payload.notes = patch.notes.trim() || null;
  if (patch.email !== undefined) payload.email = patch.email.trim() || null;
  if (patch.phone !== undefined) payload.phone = patch.phone.trim() || null;
  if (patch.photo_url !== undefined) payload.photo_url = patch.photo_url;
  if (patch.bio !== undefined) payload.bio = patch.bio.trim() || null;
  const { error } = await supabase
    .from('sport_team_players')
    .update(payload)
    .eq('id', playerId)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

export async function deletePlayer(ownerId: number, playerId: number): Promise<void> {
  await supabase.from('sport_team_actions').delete().eq('player_id', playerId).eq('owner_id', ownerId);
  const { error } = await supabase
    .from('sport_team_players')
    .delete()
    .eq('id', playerId)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

// ── Compositions ────────────────────────────────────────────

export async function listLineups(teamId: number, ownerId: number): Promise<Lineup[]> {
  const { data, error } = await supabase
    .from('sport_team_lineups')
    .select('*')
    .eq('team_id', teamId)
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((row) => ({
    ...(row as Lineup),
    slots: Array.isArray((row as Lineup).slots) ? (row as Lineup).slots : [],
  }));
}

export async function createLineup(
  ownerId: number,
  teamId: number,
  input: { name: string; formation: string; slots: LineupSlot[]; is_default: boolean },
): Promise<void> {
  if (input.is_default) {
    await supabase
      .from('sport_team_lineups')
      .update({ is_default: false })
      .eq('team_id', teamId)
      .eq('owner_id', ownerId);
  }
  const { error } = await supabase.from('sport_team_lineups').insert({
    owner_id: ownerId,
    team_id: teamId,
    name: input.name.trim(),
    formation: input.formation,
    slots: input.slots,
    is_default: input.is_default,
  });
  if (error) throw error;
}

export async function updateLineup(
  ownerId: number,
  lineupId: number,
  input: { name: string; formation: string; slots: LineupSlot[]; is_default: boolean },
): Promise<void> {
  if (input.is_default) {
    const { data } = await supabase
      .from('sport_team_lineups')
      .select('team_id')
      .eq('id', lineupId)
      .maybeSingle();
    const teamId = (data as { team_id: number } | null)?.team_id;
    if (teamId) {
      await supabase
        .from('sport_team_lineups')
        .update({ is_default: false })
        .eq('team_id', teamId)
        .eq('owner_id', ownerId);
    }
  }
  const { error } = await supabase
    .from('sport_team_lineups')
    .update({
      name: input.name.trim(),
      formation: input.formation,
      slots: input.slots,
      is_default: input.is_default,
    })
    .eq('id', lineupId)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

export async function deleteLineup(ownerId: number, lineupId: number): Promise<void> {
  const { error } = await supabase
    .from('sport_team_lineups')
    .delete()
    .eq('id', lineupId)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

// ── Actions des joueurs ─────────────────────────────────────

export async function listTeamActions(teamId: number, ownerId: number): Promise<PlayerAction[]> {
  const { data, error } = await supabase
    .from('sport_team_actions')
    .select('*')
    .eq('team_id', teamId)
    .eq('owner_id', ownerId)
    .order('match_date', { ascending: false })
    .order('id', { ascending: false });
  if (error) throw error;
  return (data || []) as PlayerAction[];
}

export async function createAction(
  ownerId: number,
  teamId: number,
  playerId: number,
  input: { action_type: string; minute: string; match_label: string; match_date: string; notes: string },
): Promise<void> {
  const { error } = await supabase.from('sport_team_actions').insert({
    owner_id: ownerId,
    team_id: teamId,
    player_id: playerId,
    action_type: input.action_type,
    minute: input.minute ? Number(input.minute) : null,
    match_label: input.match_label.trim() || null,
    match_date: input.match_date || null,
    notes: input.notes.trim() || null,
  });
  if (error) throw error;
}

export async function deleteAction(ownerId: number, actionId: number): Promise<void> {
  const { error } = await supabase
    .from('sport_team_actions')
    .delete()
    .eq('id', actionId)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

// ── Membres disponibles comme joueurs ───────────────────────

export async function listMemberCandidates(
  ownerId: number,
  isAssociation: boolean,
): Promise<MemberCandidate[]> {
  if (!ownerId) return [];
  if (isAssociation) {
    const { data, error } = await supabase
      .from('assoc_members')
      .select('id, full_name, email, phone, role')
      .eq('owner_id', ownerId)
      .order('full_name', { ascending: true });
    if (error) return [];
    return ((data || []) as Array<Record<string, unknown>>).map((row) => ({
      id: Number(row.id),
      name: String(row.full_name || 'Membre'),
      email: (row.email as string | null) ?? null,
      phone: (row.phone as string | null) ?? null,
      role: (row.role as string | null) ?? null,
    }));
  }
  const { data, error } = await supabase
    .from('core_customers')
    .select('id, display_name, company_name, email, phone')
    .eq('tenant_id', ownerId)
    .order('display_name', { ascending: true })
    .limit(500);
  if (error) return [];
  return ((data || []) as Array<Record<string, unknown>>).map((row) => ({
    id: Number(row.id),
    name: String(row.display_name || row.company_name || 'Client'),
    email: (row.email as string | null) ?? null,
    phone: (row.phone as string | null) ?? null,
    role: null,
  }));
}

/** Libellé d'une action, prêt à afficher. */
export function actionSummary(action: PlayerAction): string {
  const meta = actionMeta(action.action_type);
  const minute = action.minute != null ? `${action.minute}'` : '';
  return [meta.label, minute].filter(Boolean).join(' · ');
}