import { supabase } from '@/lib/supabase';
import { triggerPushForUser } from '@/lib/notifyPush';
import { buildExcelDocument } from '@/lib/excelExport';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Membres d'une association
//
// • Répertoire des membres (assoc_members) : ajout manuel, rôles, statuts.
// • Affiliation automatique : un visiteur qui crée son compte sur le site
//   public d'une association devient affilié à cette association (il garde
//   son compte Zifek universel, mais apparaît dans la liste des membres).
// • Exports PDF et Excel de la liste avec les rôles.
// ─────────────────────────────────────────────────────────────

export interface AssocMemberRow {
  id: number;
  owner_id: number;
  full_name: string;
  email: string | null;
  phone: string | null;
  member_type: string | null;
  role: string | null;
  status: string | null;
  joined_at: string | null;
  renewal_date: string | null;
  city: string | null;
  notes: string | null;
  created_at?: string | null;
}

export interface AssocMemberInput {
  full_name: string;
  email?: string | null;
  phone?: string | null;
  member_type?: string | null;
  role?: string | null;
  status?: string | null;
  joined_at?: string | null;
  renewal_date?: string | null;
  city?: string | null;
  notes?: string | null;
}

export interface AssocAffiliationRow {
  id: number;
  requester_id: number;
  requester_name: string | null;
  requester_email: string | null;
  requester_user_name: string | null;
  requester_image: string | null;
  status: string;
  created_at: string;
}

export const MEMBER_TYPES = ['membre', 'affilie', 'organisation', 'honoraire'] as const;
export const MEMBER_STATUSES = ['actif', 'en_attente', 'suspendu', 'expire'] as const;

export const MEMBER_TYPE_META: Record<string, { label: string; className: string }> = {
  membre: { label: 'Membre', className: 'bg-primary-100 text-primary-800' },
  affilie: { label: 'Affilié', className: 'bg-accent-100 text-accent-900' },
  organisation: { label: 'Organisation', className: 'bg-secondary-100 text-secondary-900' },
  honoraire: { label: 'Honoraire', className: 'bg-background-200/70 text-foreground-700' },
};

export const MEMBER_STATUS_META: Record<string, { label: string; className: string }> = {
  actif: { label: 'Actif', className: 'bg-accent-100 text-accent-900' },
  en_attente: { label: 'En attente', className: 'bg-secondary-100 text-secondary-900' },
  suspendu: { label: 'Suspendu', className: 'bg-red-100 text-red-700' },
  expire: { label: 'Expiré', className: 'bg-background-200/70 text-foreground-700' },
};

export function memberTypeMeta(value: string | null | undefined) {
  return MEMBER_TYPE_META[String(value || 'membre')] || MEMBER_TYPE_META.membre;
}

export function memberStatusMeta(value: string | null | undefined) {
  return MEMBER_STATUS_META[String(value || 'actif')] || MEMBER_STATUS_META.actif;
}

/** Répertoire des membres de l'association. */
export async function listAssociationMembers(ownerId: number): Promise<AssocMemberRow[]> {
  const { data, error } = await supabase
    .from('assoc_members')
    .select('*')
    .eq('owner_id', ownerId)
    .order('full_name', { ascending: true });
  if (error) throw error;
  return (data || []) as AssocMemberRow[];
}

/** Demandes d'affiliation validées (elles alimentent aussi la liste des membres). */
export async function listApprovedAffiliations(ownerId: number): Promise<AssocAffiliationRow[]> {
  const { data, error } = await supabase
    .from('merchant_affiliations')
    .select('id, requester_id, requester_name, requester_email, requester_user_name, requester_image, status, created_at')
    .eq('commerce_id', ownerId)
    .eq('status', 'approved')
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data || []) as AssocAffiliationRow[];
}

export async function createAssociationMember(
  ownerId: number,
  input: AssocMemberInput,
): Promise<void> {
  const { error } = await supabase.from('assoc_members').insert({
    owner_id: ownerId,
    full_name: input.full_name.trim(),
    email: input.email?.trim() || null,
    phone: input.phone?.trim() || null,
    member_type: input.member_type || 'membre',
    role: input.role?.trim() || null,
    status: input.status || 'actif',
    joined_at: input.joined_at || new Date().toISOString().slice(0, 10),
    renewal_date: input.renewal_date || null,
    city: input.city?.trim() || null,
    notes: input.notes?.trim() || null,
  });
  if (error) throw error;
}

export async function updateAssociationMember(
  ownerId: number,
  id: number,
  patch: Partial<AssocMemberInput>,
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (patch.full_name !== undefined) payload.full_name = patch.full_name.trim();
  if (patch.email !== undefined) payload.email = patch.email?.trim() || null;
  if (patch.phone !== undefined) payload.phone = patch.phone?.trim() || null;
  if (patch.member_type !== undefined) payload.member_type = patch.member_type;
  if (patch.role !== undefined) payload.role = patch.role?.trim() || null;
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.joined_at !== undefined) payload.joined_at = patch.joined_at || null;
  if (patch.renewal_date !== undefined) payload.renewal_date = patch.renewal_date || null;
  if (patch.city !== undefined) payload.city = patch.city?.trim() || null;
  if (patch.notes !== undefined) payload.notes = patch.notes?.trim() || null;
  const { error } = await supabase
    .from('assoc_members')
    .update(payload)
    .eq('id', id)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

export async function deleteAssociationMember(ownerId: number, id: number): Promise<void> {
  const { error } = await supabase
    .from('assoc_members')
    .delete()
    .eq('id', id)
    .eq('owner_id', ownerId);
  if (error) throw error;
}

/** Retrouve le compte utilisateur correspondant à une adresse e-mail. */
export async function resolveUserIdByEmail(email: string | null | undefined): Promise<number | null> {
  const clean = (email || '').trim();
  if (!clean) return null;
  const { data } = await supabase
    .from('users')
    .select('id')
    .ilike('email', clean)
    .limit(1)
    .maybeSingle();
  return data?.id ? Number(data.id) : null;
}

export interface NewSiteAccount {
  id: number;
  name?: string | null;
  email?: string | null;
  user_name?: string | null;
  image?: string | null;
  typecompte?: number | null;
}

/**
 * Affilie automatiquement un nouveau compte créé sur le site public d'une
 * association :
 *   1. l'affiliation est enregistrée comme VALIDÉE (aucune demande à traiter) ;
 *   2. le membre est ajouté au répertoire de l'association s'il n'y est pas.
 * Le compte reste un compte Zifek universel utilisable partout.
 */
export async function affiliateUserToAssociation(
  commerce: { id: number; nomcommerce?: string | null; name?: string | null },
  account: NewSiteAccount,
): Promise<void> {
  const commerceId = Number(commerce.id);
  if (!commerceId || !account?.id) return;
  const displayName = account.name || account.user_name || account.email || 'Membre';
  const commerceName = commerce.nomcommerce || commerce.name || null;
  const nowIso = new Date().toISOString();

  // 1) Affiliation validée (doublon ignoré silencieusement).
  try {
    const { error } = await supabase.from('merchant_affiliations').insert({
      requester_id: account.id,
      requester_name: displayName,
      requester_email: account.email || null,
      requester_user_name: account.user_name || null,
      requester_image: account.image || null,
      requester_typecompte: account.typecompte ?? null,
      commerce_id: commerceId,
      commerce_name: commerceName,
      status: 'approved',
      message: 'Affiliation automatique à la création du compte sur le site de l’association.',
      decided_at: nowIso,
      updated_at: nowIso,
    });
    if (error && error.code !== '23505') throw error;
  } catch {
    /* l'affiliation ne doit jamais bloquer la création du compte */
  }

  // 2) Ajout au répertoire des membres (si absent).
  try {
    let alreadyMember = false;
    if (account.email) {
      const { data } = await supabase
        .from('assoc_members')
        .select('id')
        .eq('owner_id', commerceId)
        .ilike('email', account.email)
        .limit(1);
      alreadyMember = !!(data && data.length > 0);
    }
    if (!alreadyMember) {
      const { data } = await supabase
        .from('assoc_members')
        .select('id')
        .eq('owner_id', commerceId)
        .ilike('full_name', displayName)
        .limit(1);
      alreadyMember = !!(data && data.length > 0);
    }
    if (alreadyMember) return;

    await supabase.from('assoc_members').insert({
      owner_id: commerceId,
      full_name: displayName,
      email: account.email || null,
      member_type: 'affilie',
      status: 'actif',
      joined_at: nowIso.slice(0, 10),
      notes: 'Compte créé sur le site public de l’association.',
    });

    // Prévient l'association (best-effort).
    await supabase.from('notifications').insert({
      user_id: commerceId,
      sender_id: account.id,
      publication_id: 0,
      type: 'affiliation',
      message: `${displayName} a rejoint votre association en créant son compte.`,
      is_read: 0,
    });
    void triggerPushForUser(commerceId, {
      title: 'Nouveau membre',
      body: `${displayName} a rejoint votre association en créant son compte.`,
      type: 'affiliation',
    });
  } catch {
    /* best-effort */
  }
}

// ── Exports ─────────────────────────────────────────────────

export interface MemberExportRow {
  fullName: string;
  email: string;
  phone: string;
  type: string;
  role: string;
  status: string;
  joinedAt: string;
  city: string;
}

export interface MemberExportMeta {
  orgName: string;
  userName?: string | null;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(value: string): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Liste des membres avec leurs rôles, prête à imprimer / enregistrer en PDF. */
export function exportMembersPdf(rows: MemberExportRow[], meta: MemberExportMeta): void {
  const win = window.open('', '_blank');
  if (!win) {
    // eslint-disable-next-line no-alert
    window.alert("Votre navigateur a bloqué l'ouverture du document. Autorisez les fenêtres pop-up pour exporter en PDF.");
    return;
  }
  const now = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const body = rows
    .map(
      (r, i) => `<tr>
        <td>${i + 1}</td>
        <td><strong>${escapeHtml(r.fullName)}</strong></td>
        <td>${escapeHtml(r.role || '—')}</td>
        <td>${escapeHtml(MEMBER_TYPE_META[r.type]?.label || r.type || '—')}</td>
        <td>${escapeHtml(MEMBER_STATUS_META[r.status]?.label || r.status || '—')}</td>
        <td>${escapeHtml(r.email || '—')}<br /><span class="muted">${escapeHtml(r.phone || '')}</span></td>
        <td>${escapeHtml(r.city || '—')}</td>
        <td>${escapeHtml(formatDate(r.joinedAt))}</td>
      </tr>`,
    )
    .join('');

  win.document.open();
  win.document.write(`<!doctype html>
<html lang="fr"><head><meta charset="utf-8" />
<title>Liste des membres</title>
<style>
  * { box-sizing: border-box; }
  body { margin:0; padding:28px 32px 40px; font-family:"Inter","Helvetica Neue",Arial,sans-serif; font-size:11px; color:#1f2937; }
  header { display:flex; justify-content:space-between; align-items:flex-start; gap:18px; border-bottom:2px solid #b45309; padding-bottom:12px; margin-bottom:16px; }
  .brand { font-size:10px; letter-spacing:.18em; text-transform:uppercase; color:#b45309; font-weight:700; }
  h1 { font-size:17px; margin:4px 0 2px; }
  .sub, .meta { font-size:10px; color:#6b7280; }
  .meta { text-align:right; }
  .kpis { display:flex; gap:8px; margin-bottom:16px; }
  .kpi { flex:1; border:1px solid #e5e7eb; border-radius:8px; padding:8px 10px; }
  .kpi span { display:block; font-size:9px; text-transform:uppercase; letter-spacing:.06em; color:#6b7280; }
  .kpi strong { font-size:14px; }
  table { width:100%; border-collapse:collapse; }
  thead th { text-align:left; font-size:9px; text-transform:uppercase; letter-spacing:.05em; color:#6b7280; border-bottom:1px solid #e5e7eb; padding:6px 7px; }
  tbody td { padding:6px 7px; border-bottom:1px solid #f3f4f6; vertical-align:top; }
  tbody tr:nth-child(even) { background:#fcfbf9; }
  .muted { color:#9ca3af; }
  footer { margin-top:22px; border-top:1px solid #e5e7eb; padding-top:8px; font-size:9px; color:#9ca3af; }
  @media print { body { padding:10mm 12mm; } }
</style></head>
<body>
<header>
  <div>
    <div class="brand">Zifek · Espace association</div>
    <h1>Liste des membres</h1>
    <div class="sub">Membres, affiliés et rôles de l’association</div>
  </div>
  <div class="meta">${escapeHtml(meta.orgName || 'Mon association')}<br />Édité le ${escapeHtml(now)}${meta.userName ? `<br />par ${escapeHtml(meta.userName)}` : ''}</div>
</header>
<div class="kpis">
  <div class="kpi"><span>Total</span><strong>${rows.length}</strong></div>
  <div class="kpi"><span>Actifs</span><strong>${rows.filter((r) => r.status === 'actif').length}</strong></div>
  <div class="kpi"><span>Affiliés</span><strong>${rows.filter((r) => r.type === 'affilie').length}</strong></div>
  <div class="kpi"><span>Avec un rôle</span><strong>${rows.filter((r) => !!r.role).length}</strong></div>
</div>
<table>
  <thead><tr><th>#</th><th>Membre</th><th>Rôle</th><th>Catégorie</th><th>Statut</th><th>Contact</th><th>Ville</th><th>Adhésion</th></tr></thead>
  <tbody>${body || '<tr><td colspan="8">Aucun membre enregistré.</td></tr>'}</tbody>
</table>
<footer>Document généré automatiquement depuis l’espace de gestion de l’association.</footer>
<script>window.onload=function(){window.focus();setTimeout(function(){window.print();},250);};</script>
</body></html>`);
  win.document.close();
}

/** Exporte la liste des membres dans un fichier Excel (Documents Zifek). */
export async function exportMembersExcel(
  userId: number,
  rows: MemberExportRow[],
  meta: MemberExportMeta,
): Promise<void> {
  const headers = ['Nom', 'Rôle', 'Catégorie', 'Statut', 'E-mail', 'Téléphone', 'Ville', 'Adhésion'];
  const data = rows.map((r) => [
    r.fullName,
    r.role || '',
    MEMBER_TYPE_META[r.type]?.label || r.type || '',
    MEMBER_STATUS_META[r.status]?.label || r.status || '',
    r.email || '',
    r.phone || '',
    r.city || '',
    r.joinedAt || '',
  ]);
  await buildExcelDocument(userId, `Membres — ${meta.orgName || 'Association'}`, headers, data, {
    sheetName: 'Membres',
  });
}