import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Mandats de l'association
//
// Une association fonctionne souvent par mandats (bureau élu pour 2 ou 3 ans).
// Pour retrouver « les choses du mandat passé », on conserve un INSTANTANÉ
// complet au moment de la clôture : organigramme, bureau, réunions,
// résolutions, membres et synthèse financière. Les données d'origine ne sont
// jamais supprimées : l'instantané reste consultable même après une nouvelle
// élection.
// ─────────────────────────────────────────────────────────────

export interface MandateBureauMember {
  name: string;
  role: string;
  email?: string | null;
}

export interface MandateSnapshot {
  organs?: Array<{ name: string; kind: string | null; president: string | null; parent_id: number | null }>;
  bureau?: MandateBureauMember[];
  meetings?: Array<{ title: string; scheduled_at: string | null; status: string | null; type: string | null }>;
  resolutions?: Array<{ title: string; status: string | null; decided_at: string | null }>;
  membersCount?: number;
  finances?: { cotisationsRecues: number; depenses: number; solde: number; currency: string };
  capturedAt?: string;
}

export interface Mandate {
  id: number;
  owner_id: number;
  title: string;
  start_date: string | null;
  end_date: string | null;
  president: string | null;
  bureau: MandateBureauMember[];
  status: string | null;
  summary: string | null;
  snapshot: MandateSnapshot | null;
  created_at?: string | null;
}

export function mandateStatusMeta(value: string | null | undefined) {
  if (value === 'cloture') return { label: 'Clôturé', className: 'bg-background-200/70 text-foreground-700' };
  if (value === 'archive') return { label: 'Passé', className: 'bg-secondary-100 text-secondary-900' };
  return { label: 'En cours', className: 'bg-accent-100 text-accent-900' };
}

export function mandatePeriod(mandate: Mandate): string {
  const fmt = (value: string | null) =>
    value ? new Date(value).toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' }) : '—';
  return `${fmt(mandate.start_date)} → ${fmt(mandate.end_date)}`;
}

export async function listMandates(ownerId: number): Promise<Mandate[]> {
  const { data, error } = await supabase
    .from('assoc_mandates')
    .select('*')
    .eq('owner_id', ownerId)
    .order('start_date', { ascending: false, nullsFirst: false })
    .order('id', { ascending: false });
  if (error) throw error;
  return ((data || []) as Mandate[]).map((row) => ({
    ...row,
    bureau: Array.isArray(row.bureau) ? row.bureau : [],
  }));
}

export async function createMandate(
  ownerId: number,
  input: {
    title: string;
    start_date: string;
    end_date: string;
    president: string;
    summary: string;
    bureau: MandateBureauMember[];
  },
): Promise<void> {
  const { error } = await supabase.from('assoc_mandates').insert({
    owner_id: ownerId,
    title: input.title.trim(),
    start_date: input.start_date || null,
    end_date: input.end_date || null,
    president: input.president.trim() || null,
    summary: input.summary.trim() || null,
    bureau: input.bureau,
    status: 'en_cours',
  });
  if (error) throw error;
}

export async function updateMandate(
  ownerId: number,
  id: number,
  input: {
    title: string;
    start_date: string;
    end_date: string;
    president: string;
    summary: string;
    bureau: MandateBureauMember[];
  },
): Promise<void> {
  const { error } = await supabase
    .from('assoc_mandates')
    .update({
      title: input.title.trim(),
      start_date: input.start_date || null,
      end_date: input.end_date || null,
      president: input.president.trim() || null,
      summary: input.summary.trim() || null,
      bureau: input.bureau,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

export async function deleteMandate(ownerId: number, id: number): Promise<void> {
  const { error } = await supabase.from('assoc_mandates').delete().eq('id', id).eq('owner_id', ownerId);
  if (error) throw error;
}

/** Relève l'état actuel de l'association (organigramme, bureau, réunions…). */
export async function buildMandateSnapshot(ownerId: number, currency: string): Promise<MandateSnapshot> {
  const [organs, members, meetings, resolutions, finances] = await Promise.all([
    supabase
      .from('assoc_organs')
      .select('name, kind, president, parent_id')
      .eq('owner_id', ownerId),
    supabase
      .from('assoc_members')
      .select('full_name, role, email, status')
      .eq('owner_id', ownerId),
    supabase
      .from('assoc_meetings')
      .select('title, scheduled_at, status, meeting_type')
      .eq('owner_id', ownerId)
      .order('scheduled_at', { ascending: false })
      .limit(200),
    supabase
      .from('assoc_resolutions')
      .select('title, status, decided_at')
      .eq('owner_id', ownerId),
    supabase
      .from('assoc_finances')
      .select('kind, amount, validated')
      .eq('owner_id', ownerId),
  ]);

  const bureau = ((members.data || []) as Array<Record<string, unknown>>)
    .filter((m) => !!m.role)
    .map((m) => ({
      name: String(m.full_name || 'Membre'),
      role: String(m.role || ''),
      email: (m.email as string | null) ?? null,
    }));

  let cotisationsRecues = 0;
  let depenses = 0;
  ((finances.data || []) as Array<Record<string, unknown>>).forEach((row) => {
    const amount = Number(row.amount || 0);
    if (row.kind === 'depense') depenses += amount;
    else if (row.validated === true) cotisationsRecues += amount;
  });

  return {
    organs: ((organs.data || []) as Array<Record<string, unknown>>).map((o) => ({
      name: String(o.name || 'Organe'),
      kind: (o.kind as string | null) ?? null,
      president: (o.president as string | null) ?? null,
      parent_id: o.parent_id != null ? Number(o.parent_id) : null,
    })),
    bureau,
    meetings: ((meetings.data || []) as Array<Record<string, unknown>>).map((m) => ({
      title: String(m.title || 'Réunion'),
      scheduled_at: (m.scheduled_at as string | null) ?? null,
      status: (m.status as string | null) ?? null,
      type: (m.meeting_type as string | null) ?? null,
    })),
    resolutions: ((resolutions.data || []) as Array<Record<string, unknown>>).map((r) => ({
      title: String(r.title || 'Résolution'),
      status: (r.status as string | null) ?? null,
      decided_at: (r.decided_at as string | null) ?? null,
    })),
    membersCount: (members.data || []).length,
    finances: {
      cotisationsRecues,
      depenses,
      solde: cotisationsRecues - depenses,
      currency,
    },
    capturedAt: new Date().toISOString(),
  };
}

/** Clôture un mandat : instantané figé + statut clôturé. */
export async function closeMandate(
  ownerId: number,
  mandate: Mandate,
  currency: string,
  endDate?: string,
): Promise<void> {
  const snapshot = await buildMandateSnapshot(ownerId, currency);
  const { error } = await supabase
    .from('assoc_mandates')
    .update({
      status: 'cloture',
      snapshot,
      end_date: endDate || mandate.end_date || new Date().toISOString().slice(0, 10),
      updated_at: new Date().toISOString(),
    })
    .eq('id', mandate.id)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

export async function reopenMandate(ownerId: number, id: number): Promise<void> {
  const { error } = await supabase
    .from('assoc_mandates')
    .update({ status: 'en_cours', updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

/** Réinitialise l'organigramme pour le nouveau mandat (les anciens organes restent dans l'instantané). */
export async function clearCurrentOrgans(ownerId: number): Promise<void> {
  const { error } = await supabase.from('assoc_organs').delete().eq('owner_id', ownerId);
  if (error) throw error;
}