import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import {
  MEMBER_STATUSES,
  MEMBER_STATUS_META,
  MEMBER_TYPES,
  MEMBER_TYPE_META,
  createAssociationMember,
  deleteAssociationMember,
  exportMembersExcel,
  exportMembersPdf,
  listApprovedAffiliations,
  listAssociationMembers,
  memberStatusMeta,
  memberTypeMeta,
  updateAssociationMember,
  type AssocMemberRow,
  type MemberExportRow,
} from '@/lib/assocMembers';
import {
  getMemberCotisationHistory,
  type MemberCotisationHistory,
  type MemberMonthState,
} from '@/lib/assocContributions';

// ─────────────────────────────────────────────────────────────
// /association/membres
// Répertoire des membres ET des affiliés de l'association.
//
// • Un visiteur qui crée son compte sur le site public de l'association est
//   affilié automatiquement : il apparaît ici sans aucune action.
// • L'association peut aussi ajouter un membre manuellement (utile pour les
//   cotisations mensuelles dans Zifek Finances).
// • Chaque membre peut recevoir un rôle (bureau, trésorier…).
// • Export PDF et Excel de la liste avec les rôles.
// ─────────────────────────────────────────────────────────────

interface RoleOption {
  id: number;
  name: string;
}

interface DisplayRow {
  key: string;
  memberId: number | null;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: string | null;
  status: string;
  memberType: string;
  city: string | null;
  joinedAt: string | null;
  automatic: boolean;
}

interface MemberForm {
  full_name: string;
  email: string;
  phone: string;
  member_type: string;
  role: string;
  status: string;
  joined_at: string;
  renewal_date: string;
  city: string;
  notes: string;
}

const EMPTY_FORM: MemberForm = {
  full_name: '',
  email: '',
  phone: '',
  member_type: 'membre',
  role: '',
  status: 'actif',
  joined_at: new Date().toISOString().slice(0, 10),
  renewal_date: '',
  city: '',
  notes: '',
};

type Filter = 'tous' | 'membres' | 'affilies' | 'bureau';

export default function AssociationMembersPage() {
  const { user } = useAuth();
  const ownerId = Number(user?.id || 0);
  const orgName = user?.nomcommerce || user?.name || 'Mon association';
  const currency = user?.monaie || 'MAD';

  const [members, setMembers] = useState<AssocMemberRow[]>([]);
  const [autoRows, setAutoRows] = useState<DisplayRow[]>([]);
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('tous');
  const [form, setForm] = useState<MemberForm | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DisplayRow | null>(null);
  const [exporting, setExporting] = useState<'pdf' | 'excel' | null>(null);
  const [detailRow, setDetailRow] = useState<DisplayRow | null>(null);
  const [history, setHistory] = useState<MemberCotisationHistory | null>(null);
  const [historyYear, setHistoryYear] = useState(new Date().getFullYear());
  const [historyLoading, setHistoryLoading] = useState(false);

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 4500);
  };

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    setError('');
    try {
      const [memberList, affiliations, roleRes] = await Promise.all([
        listAssociationMembers(ownerId),
        listApprovedAffiliations(ownerId),
        supabase.from('assoc_roles').select('id, name').eq('owner_id', ownerId).order('name'),
      ]);
      setMembers(memberList);
      setRoles((roleRes.data || []) as RoleOption[]);

      // Affiliés validés qui ne figurent pas encore dans le répertoire.
      const emails = new Set(
        memberList.map((m) => (m.email || '').trim().toLowerCase()).filter(Boolean),
      );
      const names = new Set(memberList.map((m) => m.full_name.trim().toLowerCase()));
      const extra: DisplayRow[] = affiliations
        .filter((a) => {
          const email = (a.requester_email || '').trim().toLowerCase();
          const name = (a.requester_name || '').trim().toLowerCase();
          if (email && emails.has(email)) return false;
          if (name && names.has(name)) return false;
          return true;
        })
        .map((a) => ({
          key: `aff-${a.id}`,
          memberId: null,
          fullName: a.requester_name || a.requester_user_name || a.requester_email || 'Affilié',
          email: a.requester_email,
          phone: null,
          role: null,
          status: 'actif',
          memberType: 'affilie',
          city: null,
          joinedAt: a.created_at ? a.created_at.slice(0, 10) : null,
          automatic: true,
        }));
      setAutoRows(extra);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les membres.');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const roleNames = useMemo(() => roles.map((r) => r.name), [roles]);

  const allRows: DisplayRow[] = useMemo(
    () => [
      ...members.map((m) => ({
        key: `m-${m.id}`,
        memberId: m.id,
        fullName: m.full_name,
        email: m.email,
        phone: m.phone,
        role: m.role,
        status: m.status || 'actif',
        memberType: m.member_type || 'membre',
        city: m.city,
        joinedAt: m.joined_at,
        automatic: false,
      })),
      ...autoRows,
    ],
    [members, autoRows],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((row) => {
      if (filter === 'membres' && row.memberType === 'affilie') return false;
      if (filter === 'affilies' && row.memberType !== 'affilie') return false;
      if (filter === 'bureau' && !row.role) return false;
      if (!q) return true;
      return `${row.fullName} ${row.email || ''} ${row.phone || ''} ${row.role || ''} ${row.city || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [allRows, filter, search]);

  const stats = useMemo(
    () => ({
      total: allRows.length,
      actifs: allRows.filter((r) => r.status === 'actif').length,
      affilies: allRows.filter((r) => r.memberType === 'affilie').length,
      bureau: allRows.filter((r) => !!r.role).length,
    }),
    [allRows],
  );

  const loadHistory = useCallback(
    async (row: DisplayRow, year: number) => {
      if (!ownerId) return;
      setHistoryLoading(true);
      setHistory(null);
      try {
        const data = await getMemberCotisationHistory(ownerId, row.fullName, year);
        setHistory(data);
      } catch {
        setHistory(null);
      } finally {
        setHistoryLoading(false);
      }
    },
    [ownerId],
  );

  const openDetail = (row: DisplayRow) => {
    setDetailRow(row);
    void loadHistory(row, historyYear);
  };

  const closeDetail = () => {
    setDetailRow(null);
    setHistory(null);
  };

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM });
  };

  const openEdit = (row: DisplayRow) => {
    const member = members.find((m) => m.id === row.memberId);
    if (!member) return;
    setEditingId(member.id);
    setForm({
      full_name: member.full_name,
      email: member.email || '',
      phone: member.phone || '',
      member_type: member.member_type || 'membre',
      role: member.role || '',
      status: member.status || 'actif',
      joined_at: member.joined_at || '',
      renewal_date: member.renewal_date || '',
      city: member.city || '',
      notes: member.notes || '',
    });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !form || !form.full_name.trim()) return;
    setSaving(true);
    setError('');
    try {
      if (editingId) {
        await updateAssociationMember(ownerId, editingId, {
          full_name: form.full_name,
          email: form.email,
          phone: form.phone,
          member_type: form.member_type,
          role: form.role,
          status: form.status,
          joined_at: form.joined_at,
          renewal_date: form.renewal_date,
          city: form.city,
          notes: form.notes,
        });
        flash('Membre mis à jour.');
      } else {
        await createAssociationMember(ownerId, {
          full_name: form.full_name,
          email: form.email,
          phone: form.phone,
          member_type: form.member_type,
          role: form.role,
          status: form.status,
          joined_at: form.joined_at,
          renewal_date: form.renewal_date,
          city: form.city,
          notes: form.notes,
        });
        flash('Membre ajouté. Il est disponible pour les cotisations mensuelles.');
      }
      setForm(null);
      setEditingId(null);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "L'enregistrement a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const quickUpdate = async (memberId: number, patch: { role?: string; status?: string }) => {
    if (!user) return;
    try {
      await updateAssociationMember(ownerId, memberId, patch);
      setMembers((prev) =>
        prev.map((m) => (m.id === memberId ? { ...m, ...patch } : m)),
      );
      if (patch.role) {
        flash(
          patch.role
            ? `Rôle « ${patch.role} » enregistré. Le membre recevra une notification.`
            : 'Rôle retiré.',
        );
        // Notification du membre (best-effort côté base).
        const target = members.find((m) => m.id === memberId);
        if (target?.email) {
          try {
            const { data } = await supabase
              .from('users')
              .select('id')
              .ilike('email', target.email)
              .limit(1)
              .maybeSingle();
            if (data?.id) {
              await supabase.from('notifications').insert({
                user_id: Number(data.id),
                sender_id: ownerId,
                publication_id: 0,
                type: 'system',
                message: `Vous avez reçu le rôle « ${patch.role} » dans ${orgName}.`,
                is_read: 0,
              });
            }
          } catch {
            /* notification facultative */
          }
        }
      }
    } catch {
      setError("Le rôle n'a pas pu être enregistré.");
      await load();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget?.memberId) return;
    try {
      await deleteAssociationMember(ownerId, deleteTarget.memberId);
      setDeleteTarget(null);
      flash('Membre supprimé.');
      await load();
    } catch {
      setError('Suppression impossible.');
      setDeleteTarget(null);
    }
  };

  const addToRepertoire = async (row: DisplayRow) => {
    try {
      await createAssociationMember(ownerId, {
        full_name: row.fullName,
        email: row.email,
        member_type: 'affilie',
        status: 'actif',
        joined_at: row.joinedAt,
        notes: 'Affilié automatiquement via le site public.',
      });
      flash('Affilié ajouté au répertoire.');
      await load();
    } catch {
      setError("L'affilié n'a pas pu être ajouté au répertoire.");
    }
  };

  const exportRows: MemberExportRow[] = filtered.map((r) => ({
    fullName: r.fullName,
    email: r.email || '',
    phone: r.phone || '',
    type: r.memberType,
    role: r.role || '',
    status: r.status,
    joinedAt: r.joinedAt || '',
    city: r.city || '',
  }));

  const doExport = async (kind: 'pdf' | 'excel') => {
    if (exporting) return;
    setExporting(kind);
    try {
      if (kind === 'pdf') exportMembersPdf(exportRows, { orgName, userName: user?.name });
      else await exportMembersExcel(ownerId, exportRows, { orgName, userName: user?.name });
      flash(kind === 'pdf' ? 'Document PDF généré.' : 'Fichier Excel créé dans vos Documents.');
    } catch {
      setError("L'export a échoué. Réessayez.");
    } finally {
      setExporting(null);
    }
  };

  const tabs: { key: Filter; label: string; count: number }[] = [
    { key: 'tous', label: 'Tous', count: stats.total },
    { key: 'membres', label: 'Membres', count: stats.total - stats.affilies },
    { key: 'affilies', label: 'Affiliés', count: stats.affilies },
    { key: 'bureau', label: 'Bureau', count: stats.bureau },
  ];

  const inputClass =
    'w-full px-3 py-2 box-border rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300';

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-lg md:text-xl font-bold font-heading text-foreground-950">Membres de l&apos;association</h1>
          <p className="text-xs text-foreground-500 mt-0.5">
            Membres, affiliés automatiques et rôles. Ces membres alimentent les cotisations mensuelles.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void doExport('pdf')}
            disabled={exporting !== null || filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-200/70 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <i className={exporting === 'pdf' ? 'ri-loader-4-line animate-spin' : 'ri-file-pdf-2-line'}></i>
            PDF
          </button>
          <button
            type="button"
            onClick={() => void doExport('excel')}
            disabled={exporting !== null || filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-200/70 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <i className={exporting === 'excel' ? 'ri-loader-4-line animate-spin' : 'ri-file-excel-2-line'}></i>
            Excel
          </button>
          <Link
            to="/association/finance"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-secondary-100 text-secondary-900 text-xs font-semibold whitespace-nowrap hover:bg-secondary-200 transition-colors no-underline"
          >
            <i className="ri-wallet-3-line"></i>
            Cotisations
          </Link>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <i className="ri-user-add-line"></i>
            Ajouter un membre
          </button>
        </div>
      </div>

      {feedback && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-accent-50 text-accent-900 text-xs font-medium flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>
          {feedback}
        </div>
      )}

      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 text-red-700 text-xs font-medium flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError('')} className="cursor-pointer" title="Fermer">
            <i className="ri-close-line"></i>
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
        {[
          { label: 'Membres & affiliés', value: stats.total, icon: 'ri-team-line', tone: 'bg-primary-100 text-primary-700' },
          { label: 'Actifs', value: stats.actifs, icon: 'ri-checkbox-circle-line', tone: 'bg-accent-100 text-accent-900' },
          { label: 'Affiliés automatiques', value: stats.affilies, icon: 'ri-user-follow-line', tone: 'bg-secondary-100 text-secondary-900' },
          { label: 'Membres du bureau', value: stats.bureau, icon: 'ri-shield-user-line', tone: 'bg-background-200/70 text-foreground-700' },
        ].map((card) => (
          <div key={card.label} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <span className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2.5 ${card.tone}`}>
              <i className={`${card.icon} text-sm`}></i>
            </span>
            <p className="text-lg font-bold font-heading text-foreground-950 leading-tight">{card.value}</p>
            <p className="text-[11px] text-foreground-500 mt-0.5">{card.label}</p>
          </div>
        ))}
      </div>

      <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-background-200/70 flex flex-wrap items-center gap-2 justify-between">
          <div className="flex items-center gap-1 bg-background-100 rounded-full p-1">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  filter === tab.key ? 'bg-background-50 text-foreground-950' : 'text-foreground-500 hover:text-foreground-800'
                }`}
              >
                {tab.label}
                <span className="text-[10px] text-foreground-400">{tab.count}</span>
              </button>
            ))}
          </div>
          <div className="relative">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm pointer-events-none"></i>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un membre…"
              className="w-56 pl-9 pr-3 py-2 box-border rounded-full text-sm bg-background-100 border border-background-200/70 text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <span className="w-12 h-12 rounded-full bg-background-100 text-foreground-400 flex items-center justify-center mx-auto mb-3">
              <i className="ri-team-line text-xl"></i>
            </span>
            <p className="text-sm text-foreground-600">
              {allRows.length === 0 ? 'Aucun membre pour le moment.' : 'Aucun résultat pour ce filtre.'}
            </p>
            <p className="text-xs text-foreground-400 mt-1 max-w-md mx-auto">
              Les personnes qui créent un compte sur votre site public apparaissent ici automatiquement.
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 cursor-pointer whitespace-nowrap"
            >
              <i className="ri-add-line"></i>Ajouter un membre
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[820px]">
              <thead>
                <tr className="bg-background-100/70 text-left">
                  {['Membre', 'Catégorie', 'Rôle', 'Statut', 'Ville', 'Adhésion', ''].map((label, i) => (
                    <th
                      key={label || `col-${i}`}
                      className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500 whitespace-nowrap"
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-background-200/70">
                {filtered.map((row) => {
                  const typeMeta = memberTypeMeta(row.memberType);
                  const statusMeta = memberStatusMeta(row.status);
                  return (
                    <tr key={row.key} className="hover:bg-background-100/50 transition-colors">
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
                            {row.fullName.charAt(0).toUpperCase()}
                          </span>
                          <button
                            type="button"
                            onClick={() => openDetail(row)}
                            className="min-w-0 text-left cursor-pointer"
                            title="Voir la fiche et l’historique des cotisations"
                          >
                            <p className="text-sm font-semibold text-foreground-900 truncate max-w-[180px] hover:text-primary-700">{row.fullName}</p>
                            <p className="text-[11px] text-foreground-500 truncate max-w-[180px]">
                              {row.email || row.phone || '—'}
                            </p>
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${typeMeta.className}`}>
                          {typeMeta.label}
                        </span>
                        {row.automatic && (
                          <p className="text-[10px] text-foreground-400 mt-1 flex items-center gap-1">
                            <i className="ri-flashlight-line"></i>Inscription site
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {row.memberId ? (
                          <select
                            value={row.role || ''}
                            onChange={(e) => void quickUpdate(row.memberId as number, { role: e.target.value })}
                            className="max-w-[170px] px-2 py-1.5 rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-800 focus:outline-none focus:border-primary-300 cursor-pointer"
                            title="Rôle du membre"
                          >
                            <option value="">Sans rôle</option>
                            {roleNames.map((name) => (
                              <option key={name} value={name}>{name}</option>
                            ))}
                            {row.role && !roleNames.includes(row.role) && (
                              <option value={row.role}>{row.role}</option>
                            )}
                          </select>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void addToRepertoire(row)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
                          >
                            <i className="ri-add-line"></i>Répertoire
                          </button>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        {row.memberId ? (
                          <select
                            value={row.status}
                            onChange={(e) => void quickUpdate(row.memberId as number, { status: e.target.value })}
                            className="px-2 py-1.5 rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-800 focus:outline-none focus:border-primary-300 cursor-pointer"
                            title="Statut"
                          >
                            {MEMBER_STATUSES.map((status) => (
                              <option key={status} value={status}>{MEMBER_STATUS_META[status].label}</option>
                            ))}
                          </select>
                        ) : (
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${statusMeta.className}`}>
                            {statusMeta.label}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-foreground-700 text-xs">{row.city || '—'}</td>
                      <td className="px-4 py-2.5 text-foreground-600 text-xs whitespace-nowrap">
                        {row.joinedAt
                          ? new Date(row.joinedAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1 justify-end">
                          <button
                            type="button"
                            onClick={() => openDetail(row)}
                            className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 hover:text-foreground-900 transition-colors cursor-pointer"
                            title="Fiche & historique de cotisations"
                          >
                            <i className="ri-eye-line text-sm"></i>
                          </button>
                          {row.memberId && (
                            <>
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 hover:text-foreground-900 transition-colors cursor-pointer"
                              title="Modifier"
                            >
                              <i className="ri-edit-line text-sm"></i>
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(row)}
                              className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                              title="Supprimer"
                            >
                              <i className="ri-delete-bin-line text-sm"></i>
                            </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-[11px] text-foreground-400 mt-4 flex items-start gap-1.5">
        <i className="ri-information-line mt-0.5"></i>
        Ces membres sont utilisés par <Link to="/association/finance" className="text-primary-600 no-underline">les cotisations mensuelles</Link> et
        peuvent recevoir des notifications (AG, réunions, rôles). Devise du compte : {currency}.
      </p>

      {/* Formulaire membre */}
      {form && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (saving ? undefined : setForm(null))}></div>
          <form
            onSubmit={save}
            className="relative w-full sm:max-w-2xl bg-background-50 rounded-t-2xl sm:rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 sticky top-0 bg-background-50 z-10">
              <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
                <i className="ri-user-settings-line text-primary-500"></i>
                {editingId ? 'Modifier le membre' : 'Ajouter un membre'}
              </h3>
              <button
                type="button"
                onClick={() => (saving ? undefined : setForm(null))}
                className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer"
                title="Fermer"
              >
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom complet *</label>
                <input
                  value={form.full_name}
                  onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                  required
                  placeholder="Nom et prénom, ou organisation"
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">E-mail</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="membre@exemple.com"
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Téléphone</label>
                <input
                  type="tel"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+212 6XX XXX XXX"
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Catégorie</label>
                <select
                  value={form.member_type}
                  onChange={(e) => setForm({ ...form, member_type: e.target.value })}
                  className={`${inputClass} cursor-pointer`}
                >
                  {MEMBER_TYPES.map((type) => (
                    <option key={type} value={type}>{MEMBER_TYPE_META[type].label}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Rôle / fonction</label>
                <input
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  list="assoc-member-roles"
                  placeholder="Ex : Trésorier"
                  className={inputClass}
                />
                <datalist id="assoc-member-roles">
                  {roleNames.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Statut</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className={`${inputClass} cursor-pointer`}
                >
                  {MEMBER_STATUSES.map((status) => (
                    <option key={status} value={status}>{MEMBER_STATUS_META[status].label}</option>
                  ))}
                </select>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Ville</label>
                <input
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  placeholder="Casablanca"
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Adhésion le</label>
                <input
                  type="date"
                  value={form.joined_at}
                  onChange={(e) => setForm({ ...form, joined_at: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Renouvellement le</label>
                <input
                  type="date"
                  value={form.renewal_date}
                  onChange={(e) => setForm({ ...form, renewal_date: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  maxLength={2000}
                  className={`${inputClass} resize-none`}
                />
              </div>
            </div>

            <div className="px-5 pb-5">
              <button
                type="submit"
                disabled={saving || !form.full_name.trim()}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                {editingId ? 'Enregistrer' : 'Ajouter le membre'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Fiche du membre : historique annuel de cotisations */}
      {detailRow && (
        <div className="fixed inset-0 z-[72] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/45" onClick={closeDetail}></div>
          <div className="relative w-full sm:max-w-2xl bg-background-50 rounded-t-2xl sm:rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 z-10 bg-background-50 border-b border-background-200/70 px-5 py-3 flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-10 h-10 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-sm font-bold flex-shrink-0">
                  {detailRow.fullName.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-foreground-950 truncate">{detailRow.fullName}</p>
                  <p className="text-[10px] text-foreground-500 truncate">
                    {[detailRow.role, detailRow.email || detailRow.phone].filter(Boolean).join(' · ') || 'Membre de l’association'}
                  </p>
                </div>
              </div>
              <button onClick={closeDetail} className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer flex-shrink-0" title="Fermer">
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
                  <i className="ri-calendar-check-line text-primary-500"></i>
                  Historique annuel des cotisations
                </h4>
                <select
                  value={historyYear}
                  onChange={(e) => {
                    const year = Number(e.target.value);
                    setHistoryYear(year);
                    void loadHistory(detailRow, year);
                  }}
                  className="px-2.5 py-1.5 rounded-md bg-background-100 border border-background-200/70 text-[11px] text-foreground-800 focus:outline-none cursor-pointer"
                >
                  {[0, 1, 2].map((offset) => {
                    const year = new Date().getFullYear() - offset;
                    return <option key={year} value={year}>{year}</option>;
                  })}
                </select>
              </div>

              {historyLoading ? (
                <div className="flex items-center justify-center py-10">
                  <i className="ri-loader-4-line animate-spin text-primary-500"></i>
                </div>
              ) : !history ? (
                <p className="text-[11px] text-foreground-500 py-6 text-center">
                  Impossible de charger l’historique de ce membre.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-lg bg-accent-100 p-3">
                      <p className="text-[10px] text-accent-900/80">Mois payés</p>
                      <p className="text-base font-bold font-heading text-accent-900">{history.paidCount} / 12</p>
                    </div>
                    <div className="rounded-lg bg-red-50 p-3">
                      <p className="text-[10px] text-red-700/80">Mois en retard</p>
                      <p className="text-base font-bold font-heading text-red-700">{history.lateCount}</p>
                    </div>
                    <div className="rounded-lg bg-background-100 p-3">
                      <p className="text-[10px] text-foreground-500">Total reçu</p>
                      <p className="text-base font-bold font-heading text-foreground-900">
                        {history.totalPaid.toLocaleString('fr-FR')} {currency}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {history.months.map((month: MemberMonthState) => {
                      const tone =
                        month.state === 'paye'
                          ? 'bg-accent-100 text-accent-900'
                          : month.state === 'retard'
                            ? 'bg-red-100 text-red-700'
                            : month.state === 'attente'
                              ? 'bg-secondary-100 text-secondary-900'
                              : 'bg-background-100 text-foreground-400';
                      const label =
                        month.state === 'paye'
                          ? 'Payé'
                          : month.state === 'retard'
                            ? 'En retard'
                            : month.state === 'attente'
                              ? 'À venir'
                              : 'Non généré';
                      return (
                        <div key={month.period} className={`rounded-lg p-2.5 ${tone}`}>
                          <div className="flex items-center justify-between gap-1">
                            <p className="text-[11px] font-semibold truncate">{month.monthLabel}</p>
                            <i
                              className={
                                month.state === 'paye'
                                  ? 'ri-checkbox-circle-fill text-[11px]'
                                  : month.state === 'retard'
                                    ? 'ri-alarm-warning-line text-[11px]'
                                    : month.state === 'attente'
                                      ? 'ri-time-line text-[11px]'
                                      : 'ri-subtract-line text-[11px]'
                              }
                            ></i>
                          </div>
                          <p className="text-[10px] mt-0.5 opacity-80">
                            {month.amount != null ? `${month.amount.toLocaleString('fr-FR')} ${currency}` : label}
                          </p>
                          <p className="text-[9px] uppercase tracking-wide mt-0.5 opacity-70">{label}</p>
                        </div>
                      );
                    })}
                  </div>

                  {history.totalDue > 0 && (
                    <div className="px-3 py-2.5 rounded-lg bg-secondary-50 text-secondary-900 text-[11px] font-medium flex items-center gap-2">
                      <i className="ri-information-line"></i>
                      Reste à régulariser : {history.totalDue.toLocaleString('fr-FR')} {currency}
                    </div>
                  )}

                  <div className="flex items-center gap-2 flex-wrap">
                    <Link
                      to="/association/finance"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold hover:bg-primary-600 no-underline whitespace-nowrap"
                    >
                      <i className="ri-wallet-3-line"></i>
                      Gérer les cotisations
                    </Link>
                    {detailRow.memberId && (
                      <button
                        type="button"
                        onClick={() => { closeDetail(); openEdit(detailRow); }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
                      >
                        <i className="ri-edit-line"></i>
                        Modifier la fiche
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Suppression */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleteTarget(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <div className="flex items-start gap-3 mb-4">
              <span className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                <i className="ri-error-warning-line"></i>
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground-950">Retirer ce membre ?</h3>
                <p className="text-xs text-foreground-500 mt-0.5">
                  « {deleteTarget.fullName} » sera retiré du répertoire. Les cotisations déjà enregistrées sont conservées.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer hover:bg-background-200/70 whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                onClick={() => void confirmDelete()}
                className="px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold cursor-pointer hover:bg-red-600 whitespace-nowrap"
              >
                Retirer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}