import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { avatarOr } from '@/lib/defaultImages';
import { resolveUserIdByEmail } from '@/lib/assocMembers';

// ─────────────────────────────────────────────────────────────
// Gestion d'utilisateurs de l'association.
// L'association crée ses propres rôles (Président, Trésorier, Secrétaire,
// Responsable communication…) puis les attribue à ses membres. Les rôles
// sont enregistrés dans assoc_roles et le rôle du membre dans assoc_members.
// ─────────────────────────────────────────────────────────────

interface AssocRole {
  id: number;
  owner_id: number;
  name: string;
  description: string | null;
  permissions: string[] | null;
  created_at: string;
}

interface AssocMember {
  id: number;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role: string | null;
  status: string | null;
  city: string | null;
}

const PERMISSION_OPTIONS = [
  { key: 'gouvernance', label: 'Gouvernance', icon: 'ri-government-line' },
  { key: 'organigramme', label: 'Organigramme', icon: 'ri-organization-chart' },
  { key: 'membres', label: 'Membres', icon: 'ri-team-line' },
  { key: 'administration', label: 'Administration', icon: 'ri-survey-line' },
  { key: 'communication', label: 'Communication', icon: 'ri-megaphone-line' },
  { key: 'archives', label: 'Archives', icon: 'ri-archive-2-line' },
  { key: 'projets', label: 'Projets', icon: 'ri-projector-line' },
  { key: 'finances', label: 'Finances', icon: 'ri-funds-line' },
  { key: 'conformite', label: 'Conformité', icon: 'ri-shield-check-line' },
  { key: 'acces', label: 'Accès & sécurité', icon: 'ri-lock-2-line' },
];

const DEFAULT_ROLES = [
  { name: 'Président', description: 'Représente l’association et valide les décisions.' },
  { name: 'Secrétaire', description: 'Rédige les procès-verbaux et gère les archives.' },
  { name: 'Trésorier', description: 'Suit les cotisations, les dépenses et la trésorerie.' },
  { name: 'Responsable communication', description: 'Publie les annonces et anime la communication.' },
  { name: 'Membre du bureau', description: 'Participe aux décisions du bureau.' },
  { name: 'Bénévole', description: 'Participe aux activités sans accès administratif.' },
];

const STATUS_META: Record<string, { label: string; className: string }> = {
  actif: { label: 'Actif', className: 'bg-accent-100 text-accent-900' },
  en_attente: { label: 'En attente', className: 'bg-secondary-100 text-secondary-900' },
  suspendu: { label: 'Suspendu', className: 'bg-red-100 text-red-700' },
  expire: { label: 'Expiré', className: 'bg-background-200/70 text-foreground-700' },
};

interface RoleForm {
  name: string;
  description: string;
  permissions: string[];
}

const EMPTY_FORM: RoleForm = { name: '', description: '', permissions: [] };

export default function AssociationUsersPage() {
  const { user } = useAuth();
  const [roles, setRoles] = useState<AssocRole[]>([]);
  const [members, setMembers] = useState<AssocMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<RoleForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [memberSearch, setMemberSearch] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [rolesRes, membersRes] = await Promise.all([
        supabase
          .from('assoc_roles')
          .select('id, owner_id, name, description, permissions, created_at')
          .eq('owner_id', user.id)
          .order('created_at', { ascending: true }),
        supabase
          .from('assoc_members')
          .select('id, full_name, email, phone, role, status, city')
          .eq('owner_id', user.id)
          .order('full_name', { ascending: true }),
      ]);
      if (rolesRes.error) throw rolesRes.error;
      setRoles((rolesRes.data || []) as AssocRole[]);
      if (!membersRes.error) setMembers((membersRes.data || []) as AssocMember[]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les rôles.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const roleNames = useMemo(() => {
    const names = roles.map((r) => r.name);
    DEFAULT_ROLES.forEach((r) => {
      if (!names.some((n) => n.toLowerCase() === r.name.toLowerCase())) names.push(r.name);
    });
    return names;
  }, [roles]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) =>
      `${m.full_name || ''} ${m.email || ''} ${m.role || ''}`.toLowerCase().includes(q),
    );
  }, [members, memberSearch]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(true);
    setFeedback(null);
  };

  const openEdit = (role: AssocRole) => {
    setForm({
      name: role.name,
      description: role.description || '',
      permissions: Array.isArray(role.permissions) ? role.permissions : [],
    });
    setEditingId(role.id);
    setShowForm(true);
    setFeedback(null);
  };

  const togglePermission = (key: string) => {
    setForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(key)
        ? prev.permissions.filter((p) => p !== key)
        : [...prev.permissions, key],
    }));
  };

  const saveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !form.name.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        owner_id: user.id,
        name: form.name.trim(),
        description: form.description.trim() || null,
        permissions: form.permissions,
      };
      if (editingId) {
        const { error: updateError } = await supabase
          .from('assoc_roles')
          .update(payload)
          .eq('id', editingId)
          .eq('owner_id', user.id);
        if (updateError) throw updateError;
        setFeedback({ type: 'success', text: 'Rôle mis à jour.' });
      } else {
        const { error: insertError } = await supabase.from('assoc_roles').insert(payload);
        if (insertError) throw insertError;
        setFeedback({ type: 'success', text: 'Rôle créé pour votre association.' });
      }
      setShowForm(false);
      setForm(EMPTY_FORM);
      setEditingId(null);
      await load();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Enregistrement impossible.';
      setFeedback({
        type: 'error',
        text: message.includes('duplicate') || message.includes('unique')
          ? 'Un rôle porte déjà ce nom.'
          : message,
      });
    } finally {
      setSaving(false);
    }
  };

  const deleteRole = async (id: number) => {
    if (!user) return;
    try {
      const { error: deleteError } = await supabase
        .from('assoc_roles')
        .delete()
        .eq('id', id)
        .eq('owner_id', user.id);
      if (deleteError) throw deleteError;
      setDeleteId(null);
      setFeedback({ type: 'success', text: 'Rôle supprimé. Les membres concernés sont conservés.' });
      await load();
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Suppression impossible.' });
    }
  };

  const assignRole = async (memberId: number, roleName: string) => {
    if (!user) return;
    const target = members.find((m) => m.id === memberId);
    setMembers((prev) => prev.map((m) => (m.id === memberId ? { ...m, role: roleName } : m)));
    try {
      const { error: updateError } = await supabase
        .from('assoc_members')
        .update({ role: roleName || null })
        .eq('id', memberId)
        .eq('owner_id', user.id);
      if (updateError) throw updateError;

      // ── Notification automatique du membre ──────────────────
      // Le membre reçoit la nouvelle de son rôle dans sa cloche (et en push
      // s'il a activé les notifications) dès qu'un rôle lui est attribué.
      if (roleName) {
        try {
          const targetUserId = await resolveUserIdByEmail(target?.email);
          if (targetUserId) {
            await supabase.from('notifications').insert({
              user_id: targetUserId,
              sender_id: user.id,
              publication_id: 0,
              type: 'system',
              message: `Vous avez reçu le rôle « ${roleName} » dans ${user.nomcommerce || 'votre association'}.`,
              is_read: 0,
            });
          }
          setFeedback({
            type: 'success',
            text: targetUserId
              ? `Rôle « ${roleName} » attribué. Le membre a été notifié.`
              : `Rôle « ${roleName} » attribué. Aucun compte Zifek n’est associé à cet e-mail : aucune notification envoyée.`,
          });
        } catch {
          /* la notification ne doit jamais bloquer l'attribution */
        }
      } else {
        setFeedback({ type: 'success', text: 'Rôle retiré.' });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Le rôle du membre n’a pas pu être enregistré.' });
      await load();
    }
  };

  const permissionLabels = (keys: string[] | null) =>
    (keys || []).map((k) => PERMISSION_OPTIONS.find((p) => p.key === k)?.label || k);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div>
          <h2 className="text-lg md:text-xl font-bold font-heading text-foreground-950">Gestion d&apos;utilisateurs</h2>
          <p className="text-xs text-foreground-500 mt-0.5">
            Créez les rôles propres à votre association, puis attribuez-les à vos membres.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
        >
          <i className="ri-add-line"></i>
          Nouveau rôle
        </button>
      </div>

      {feedback && (
        <div
          className={`mb-4 px-4 py-3 rounded-lg text-sm font-medium ${
            feedback.type === 'success' ? 'bg-accent-50 text-accent-800' : 'bg-red-50 text-red-600'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {showForm && (
        <form onSubmit={saveRole} className="mb-5 bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              <i className="ri-shield-user-line text-primary-600"></i>
              {editingId ? 'Modifier le rôle' : 'Nouveau rôle'}
            </h3>
            <button
              type="button"
              onClick={() => { setShowForm(false); setEditingId(null); }}
              className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-background-100 cursor-pointer"
              title="Fermer"
            >
              <i className="ri-close-line"></i>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom du rôle *</label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                list="assoc-role-suggestions"
                placeholder="Ex : Coordinateur régional"
                className="w-full px-3 py-2 box-border bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
              <datalist id="assoc-role-suggestions">
                {DEFAULT_ROLES.map((r) => (
                  <option key={r.name} value={r.name} />
                ))}
              </datalist>
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Description</label>
              <input
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="À quoi sert ce rôle ?"
                className="w-full px-3 py-2 box-border bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>
          </div>

          <div className="mt-4">
            <p className="text-xs font-semibold text-foreground-600 mb-2">Modules accessibles</p>
            <div className="flex flex-wrap gap-2">
              {PERMISSION_OPTIONS.map((perm) => {
                const on = form.permissions.includes(perm.key);
                return (
                  <button
                    key={perm.key}
                    type="button"
                    onClick={() => togglePermission(perm.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      on
                        ? 'bg-primary-500 text-background-50'
                        : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                    }`}
                  >
                    <i className={on ? 'ri-check-line' : perm.icon}></i>
                    {perm.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center gap-2 mt-4">
            <button
              type="submit"
              disabled={saving || !form.name.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <i className={saving ? 'ri-loader-4-line animate-spin' : 'ri-check-line'}></i>
              {editingId ? 'Enregistrer' : 'Créer le rôle'}
            </button>
            <button
              type="button"
              onClick={() => { setShowForm(false); setEditingId(null); }}
              className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer"
            >
              Annuler
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center py-16 bg-background-50 border border-background-200/70 rounded-lg">
          <i className="ri-error-warning-line text-3xl text-foreground-400 mb-3"></i>
          <p className="text-sm text-foreground-600 mb-3 text-center px-4">{error}</p>
          <button
            onClick={() => void load()}
            className="px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold cursor-pointer hover:bg-primary-600 transition-colors whitespace-nowrap"
          >
            Réessayer
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {/* Rôles */}
          <section className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-background-200/70 bg-background-100 flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground-500">Rôles de l&apos;association</h3>
              <span className="text-[11px] text-foreground-500">{roles.length}</span>
            </div>
            {roles.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <i className="ri-shield-user-line text-2xl text-foreground-300"></i>
                <p className="mt-2 text-sm text-foreground-600">Aucun rôle personnalisé</p>
                <p className="mt-1 text-xs text-foreground-400">
                  Créez vos rôles (Président, Trésorier, Secrétaire, Coordinateur…).
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {DEFAULT_ROLES.slice(0, 3).map((r) => (
                    <button
                      key={r.name}
                      type="button"
                      onClick={() => {
                        setForm({ name: r.name, description: r.description, permissions: [] });
                        setEditingId(null);
                        setShowForm(true);
                      }}
                      className="px-3 py-1.5 rounded-full bg-background-100 text-foreground-600 text-[11px] font-semibold hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      + {r.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <ul className="divide-y divide-background-200/70">
                {roles.map((role) => (
                  <li key={role.id} className="px-4 py-3">
                    <div className="flex items-start gap-3">
                      <span className="w-8 h-8 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
                        <i className="ri-shield-user-line text-sm"></i>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground-900 truncate">{role.name}</p>
                        {role.description && (
                          <p className="text-[11px] text-foreground-500 leading-relaxed line-clamp-2">{role.description}</p>
                        )}
                        {(role.permissions || []).length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {permissionLabels(role.permissions).map((label) => (
                              <span key={label} className="px-1.5 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-medium">
                                {label}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openEdit(role)}
                        className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:text-primary-600 hover:bg-primary-50 transition-colors cursor-pointer flex-shrink-0"
                        title="Modifier"
                      >
                        <i className="ri-edit-line text-sm"></i>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteId(role.id)}
                        className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer flex-shrink-0"
                        title="Supprimer"
                      >
                        <i className="ri-delete-bin-line text-sm"></i>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Membres & rôles */}
          <section className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-background-200/70 bg-background-100">
              <div className="flex items-center justify-between gap-2 mb-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground-500">Rôles des membres</h3>
                <span className="text-[11px] text-foreground-500">{members.length} membre(s)</span>
              </div>
              <div className="relative">
                <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm pointer-events-none"></i>
                <input
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Rechercher un membre…"
                  className="w-full pl-9 pr-3 py-2 box-border rounded-md text-sm bg-background-50 border border-background-200/70 text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                />
              </div>
            </div>

            {filteredMembers.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <i className="ri-team-line text-2xl text-foreground-300"></i>
                <p className="mt-2 text-sm text-foreground-600">Aucun membre à afficher</p>
                <p className="mt-1 text-xs text-foreground-400">
                  Ajoutez des membres depuis la page « Membres ».
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-background-200/70 max-h-[560px] overflow-y-auto">
                {filteredMembers.map((member) => {
                  const status = STATUS_META[member.status || 'actif'] || STATUS_META.actif;
                  return (
                    <li key={member.id} className="px-4 py-3 flex items-center gap-3">
                      <span className="w-8 h-8 rounded-full overflow-hidden bg-background-200 flex items-center justify-center flex-shrink-0">
                        <img src={avatarOr(null)} alt="" className="w-full h-full object-cover" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-foreground-900 truncate">
                          {member.full_name || 'Membre'}
                        </p>
                        <p className="text-[11px] text-foreground-500 truncate">
                          {member.email || member.phone || member.city || '—'}
                        </p>
                      </div>
                      <span className={`hidden sm:inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${status.className}`}>
                        {status.label}
                      </span>
                      <select
                        value={member.role || ''}
                        onChange={(e) => void assignRole(member.id, e.target.value)}
                        className="max-w-[150px] px-2 py-1.5 rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-800 focus:outline-none focus:border-primary-300 cursor-pointer"
                        title="Rôle du membre"
                      >
                        <option value="">Sans rôle</option>
                        {roleNames.map((name) => (
                          <option key={name} value={name}>{name}</option>
                        ))}
                        {member.role && !roleNames.includes(member.role) && (
                          <option value={member.role}>{member.role}</option>
                        )}
                      </select>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      )}

      {deleteId !== null && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleteId(null)} />
          <div className="relative bg-background-50 rounded-xl p-5 w-full max-w-sm border border-background-200/70">
            <h3 className="text-sm font-bold text-foreground-950 mb-2">Supprimer ce rôle ?</h3>
            <p className="text-xs text-foreground-500 mb-4 leading-relaxed">
              Les membres qui portent ce rôle restent enregistrés, mais leur rôle deviendra « Sans rôle ».
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setDeleteId(null)}
                className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer hover:bg-background-200/70 transition-colors whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                onClick={() => void deleteRole(deleteId)}
                className="px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold cursor-pointer hover:bg-red-600 transition-colors whitespace-nowrap"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}