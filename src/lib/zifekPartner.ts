import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZIFEK PARTENAIRE — accès aux données du programme partenaire.
//   • réglages du programme (titre, description, paliers de commission)
//   • demandes d'adhésion (une par compte, validées par le SuperAdmin)
//   • tutoriels vidéo publiés par le SuperAdmin
// ─────────────────────────────────────────────────────────────

export type PartnerRequestStatus = 'pending' | 'approved' | 'rejected';

export interface PartnerLevel {
  label: string;
  min: string;
  percent: number;
}

export interface PartnerSettings {
  id: number;
  title: string;
  description: string;
  commissionPercent: number;
  levels: PartnerLevel[];
  isOpen: boolean;
}

export interface PartnerRequest {
  id: number;
  userId: number;
  status: PartnerRequestStatus;
  activity: string;
  phone: string;
  motivation: string;
  audience: number;
  adminNote: string;
  createdAt: string | null;
  reviewedAt: string | null;
}

export interface PartnerTutorial {
  id: number;
  title: string;
  description: string;
  coverUrl: string;
  videoUrl: string;
  sortOrder: number;
  published: boolean;
  createdAt: string | null;
}

const DEFAULT_LEVELS: PartnerLevel[] = [
  { label: 'Partenaire', min: '0 filleul', percent: 10 },
  { label: 'Partenaire confirmé', min: '10 filleuls', percent: 15 },
  { label: 'Ambassadeur', min: '50 filleuls', percent: 20 },
];

function normalizeLevels(raw: unknown): PartnerLevel[] {
  if (!Array.isArray(raw)) return DEFAULT_LEVELS;
  const levels = raw
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const row = item as Record<string, unknown>;
      const label = String(row.label ?? '').trim();
      if (!label) return null;
      return {
        label,
        min: String(row.min ?? '').trim(),
        percent: Number(row.percent) || 0,
      } as PartnerLevel;
    })
    .filter((item): item is PartnerLevel => item !== null);
  return levels.length > 0 ? levels : DEFAULT_LEVELS;
}

export async function fetchPartnerSettings(): Promise<PartnerSettings> {
  const fallback: PartnerSettings = {
    id: 1,
    title: 'Programme ZIFEK Partenaire',
    description:
      'Présentez Zifek autour de vous, suivez vos filleuls et touchez une commission sur chaque abonnement.',
    commissionPercent: 10,
    levels: DEFAULT_LEVELS,
    isOpen: true,
  };
  try {
    const { data, error } = await supabase
      .from('zifek_partner_settings')
      .select('id, title, description, commission_percent, levels, is_open')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();
    if (error || !data) return fallback;
    const row = data as Record<string, unknown>;
    return {
      id: Number(row.id) || 1,
      title: String(row.title || fallback.title),
      description: String(row.description || fallback.description),
      commissionPercent: Number(row.commission_percent) || 0,
      levels: normalizeLevels(row.levels),
      isOpen: row.is_open !== false,
    };
  } catch {
    return fallback;
  }
}

export async function savePartnerSettings(patch: Partial<PartnerSettings>): Promise<void> {
  const settings = await fetchPartnerSettings();
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.title !== undefined) row.title = patch.title.trim();
  if (patch.description !== undefined) row.description = patch.description.trim();
  if (patch.commissionPercent !== undefined) row.commission_percent = Number(patch.commissionPercent) || 0;
  if (patch.levels !== undefined) row.levels = patch.levels;
  if (patch.isOpen !== undefined) row.is_open = patch.isOpen;
  const { error } = await supabase.from('zifek_partner_settings').update(row).eq('id', settings.id);
  if (error) throw error;
}

function mapRequest(row: Record<string, unknown>): PartnerRequest {
  const status = String(row.status || 'pending');
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    status: status === 'approved' || status === 'rejected' ? status : 'pending',
    activity: String(row.activity || ''),
    phone: String(row.phone || ''),
    motivation: String(row.motivation || ''),
    audience: Number(row.audience) || 0,
    adminNote: String(row.admin_note || ''),
    createdAt: (row.created_at as string) || null,
    reviewedAt: (row.reviewed_at as string) || null,
  };
}

const REQUEST_COLUMNS = 'id, user_id, status, activity, phone, motivation, audience, admin_note, created_at, reviewed_at';

export async function fetchMyPartnerRequest(userId: number): Promise<PartnerRequest | null> {
  if (!userId) return null;
  try {
    const { data, error } = await supabase
      .from('zifek_partner_requests')
      .select(REQUEST_COLUMNS)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return mapRequest(data as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function submitPartnerRequest(params: {
  userId: number;
  activity: string;
  phone: string;
  motivation: string;
  audience: number;
}): Promise<void> {
  const { error } = await supabase.from('zifek_partner_requests').insert({
    user_id: params.userId,
    status: 'pending',
    activity: params.activity.trim().slice(0, 200),
    phone: params.phone.trim().slice(0, 40),
    motivation: params.motivation.trim().slice(0, 1000),
    audience: Math.max(0, Math.round(params.audience) || 0),
  });
  if (error) throw error;
}

export async function listPartnerRequests(): Promise<PartnerRequest[]> {
  try {
    const { data, error } = await supabase
      .from('zifek_partner_requests')
      .select(REQUEST_COLUMNS)
      .order('created_at', { ascending: false })
      .limit(300);
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(mapRequest);
  } catch {
    return [];
  }
}

export async function updatePartnerRequest(params: {
  id: number;
  status: PartnerRequestStatus;
  adminNote?: string;
}): Promise<void> {
  const { error } = await supabase
    .from('zifek_partner_requests')
    .update({
      status: params.status,
      admin_note: (params.adminNote ?? '').slice(0, 500),
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', params.id);
  if (error) throw error;
}

function mapTutorial(row: Record<string, unknown>): PartnerTutorial {
  return {
    id: Number(row.id),
    title: String(row.title || ''),
    description: String(row.description || ''),
    coverUrl: String(row.cover_url || ''),
    videoUrl: String(row.video_url || ''),
    sortOrder: Number(row.sort_order) || 0,
    published: row.published !== false,
    createdAt: (row.created_at as string) || null,
  };
}

const TUTORIAL_COLUMNS = 'id, title, description, cover_url, video_url, sort_order, published, created_at';

export async function listTutorials(options?: { publishedOnly?: boolean }): Promise<PartnerTutorial[]> {
  try {
    let query = supabase.from('zifek_partner_tutorials').select(TUTORIAL_COLUMNS);
    if (options?.publishedOnly) query = query.eq('published', true);
    const { data, error } = await query.order('sort_order', { ascending: true }).order('created_at', {
      ascending: false,
    });
    if (error || !data) return [];
    return (data as Record<string, unknown>[]).map(mapTutorial);
  } catch {
    return [];
  }
}

export async function saveTutorial(params: {
  id?: number;
  title: string;
  description: string;
  coverUrl: string;
  videoUrl: string;
  sortOrder: number;
  published: boolean;
}): Promise<void> {
  const row = {
    title: params.title.trim().slice(0, 200),
    description: params.description.trim().slice(0, 1000),
    cover_url: params.coverUrl.trim(),
    video_url: params.videoUrl.trim(),
    sort_order: Math.round(params.sortOrder) || 0,
    published: params.published,
  };
  if (params.id) {
    const { error } = await supabase.from('zifek_partner_tutorials').update(row).eq('id', params.id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from('zifek_partner_tutorials').insert(row);
  if (error) throw error;
}

export async function deleteTutorial(id: number): Promise<void> {
  const { error } = await supabase.from('zifek_partner_tutorials').delete().eq('id', id);
  if (error) throw error;
}

export function partnerStatusLabel(status: PartnerRequestStatus | 'none'): string {
  switch (status) {
    case 'approved':
      return 'Demande acceptée';
    case 'pending':
      return 'Demande en attente';
    case 'rejected':
      return 'Demande refusée';
    default:
      return 'Pas encore inscrit';
  }
}