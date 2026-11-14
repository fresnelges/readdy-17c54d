import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import OrgChart, { type OrganNode } from '@/pages/association/components/OrgChart';

const KINDS = [
  { value: 'assemblee', label: 'Assemblée' },
  { value: 'bureau', label: 'Bureau' },
  { value: 'conseil', label: 'Conseil' },
  { value: 'commission', label: 'Commission' },
];

interface OrganForm {
  name: string;
  kind: string;
  president: string;
  mandate_start: string;
  mandate_end: string;
  parent_id: string;
  description: string;
}

const EMPTY_FORM: OrganForm = {
  name: '',
  kind: 'bureau',
  president: '',
  mandate_start: '',
  mandate_end: '',
  parent_id: '',
  description: '',
};

export default function AssociationOrganigramPage() {
  const { user } = useAuth();
  const [organs, setOrgans] = useState<OrganNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<OrganForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchError } = await supabase
        .from('assoc_organs')
        .select('id, name, kind, president, mandate_start, mandate_end, description, parent_id')
        .eq('owner_id', user.id)
        .order('id', { ascending: true });
      if (fetchError) throw fetchError;
      setOrgans((data || []) as OrganNode[]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement de l’organigramme.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  // Un organe ne peut pas dépendre de lui-même.
  const parentOptions = useMemo(
    () => organs.filter((o) => o.id !== editingId),
    [organs, editingId],
  );

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setShowForm(true);
    setFeedback(null);
  };

  const openEdit = (organ: OrganNode) => {
    setForm({
      name: organ.name || '',
      kind: (organ.kind || 'bureau').toLowerCase(),
      president: organ.president || '',
      mandate_start: organ.mandate_start || '',
      mandate_end: organ.mandate_end || '',
      parent_id: organ.parent_id ? String(organ.parent_id) : '',
      description: organ.description || '',
    });
    setEditingId(organ.id);
    setShowForm(true);
    setFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !form.name.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const payload = {
        owner_id: user.id,
        name: form.name.trim(),
        kind: form.kind,
        president: form.president.trim() || null,
        mandate_start: form.mandate_start || null,
        mandate_end: form.mandate_end || null,
        parent_id: form.parent_id ? parseInt(form.parent_id, 10) : null,
        description: form.description.trim() || null,
      };

      if (editingId) {
        const { error: updateError } = await supabase
          .from('assoc_organs')
          .update(payload)
          .eq('id', editingId)
          .eq('owner_id', user.id);
        if (updateError) throw updateError;
        setFeedback({ type: 'success', text: 'Organe mis à jour.' });
      } else {
        const { error: insertError } = await supabase.from('assoc_organs').insert(payload);
        if (insertError) throw insertError;
        setFeedback({ type: 'success', text: 'Organe ajouté à l’organigramme.' });
      }

      setShowForm(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      await load();
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Enregistrement impossible.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!user) return;
    try {
      const { error: deleteError } = await supabase
        .from('assoc_organs')
        .delete()
        .eq('id', id)
        .eq('owner_id', user.id);
      if (deleteError) throw deleteError;
      // Les subordonnés deviennent des organes racines (aucune donnée perdue).
      await supabase.from('assoc_organs').update({ parent_id: null }).eq('parent_id', id).eq('owner_id', user.id);
      setDeleteId(null);
      setFeedback({ type: 'success', text: 'Organe supprimé.' });
      await load();
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Suppression impossible.' });
    }
  };

  const publicLink = '/organigramme';

  const copyLink = () => {
    const full = `${typeof window !== 'undefined' ? window.location.origin : ''}${publicLink}`;
    navigator.clipboard.writeText(full).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-lg md:text-xl font-bold font-heading text-foreground-950">Organigramme</h2>
          <p className="text-xs text-foreground-500 mt-0.5">
            Structure hiérarchique de l&apos;association — reprise automatiquement sur votre site public.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-background-50 border border-background-200/70 text-foreground-600 text-xs font-semibold whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer"
          >
            <i className={copied ? 'ri-check-line text-accent-600' : 'ri-link-m'}></i>
            {copied ? 'Lien copié' : 'Lien public'}
          </button>
          <a
            href={publicLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-secondary-100 text-secondary-900 text-xs font-semibold whitespace-nowrap hover:bg-secondary-200/70 transition-colors"
          >
            <i className="ri-external-link-line"></i>
            Voir la page publique
          </a>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <i className="ri-add-line"></i>
            Ajouter un organe
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`mb-4 px-4 py-3 rounded-lg text-sm font-medium ${feedback.type === 'success' ? 'bg-accent-50 text-accent-800' : 'bg-red-50 text-red-600'}`}>
          {feedback.text}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="mb-5 bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              <i className="ri-organization-chart text-primary-600"></i>
              {editingId ? 'Modifier l’organe' : 'Nouvel organe'}
            </h3>
            <button
              type="button"
              onClick={() => { setShowForm(false); setEditingId(null); }}
              className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-background-100 transition-colors cursor-pointer"
              title="Fermer"
            >
              <i className="ri-close-line"></i>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom de l’organe *</label>
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
                placeholder="Ex : Bureau exécutif"
                className="w-full px-3 py-2 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Type</label>
              <select
                value={form.kind}
                onChange={(e) => setForm({ ...form, kind: e.target.value })}
                className="w-full px-3 py-2 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
              >
                {KINDS.map((k) => (<option key={k.value} value={k.value}>{k.label}</option>))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Responsable</label>
              <input
                value={form.president}
                onChange={(e) => setForm({ ...form, president: e.target.value })}
                placeholder="Ex : Aïcha Diallo"
                className="w-full px-3 py-2 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Rattaché à</label>
              <select
                value={form.parent_id}
                onChange={(e) => setForm({ ...form, parent_id: e.target.value })}
                className="w-full px-3 py-2 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
              >
                <option value="">Aucun (niveau supérieur)</option>
                {parentOptions.map((o) => (
                  <option key={o.id} value={String(o.id)}>{o.name || `Organe #${o.id}`}</option>
                ))}
              </select>
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Début du mandat</label>
              <input
                type="date"
                value={form.mandate_start}
                onChange={(e) => setForm({ ...form, mandate_start: e.target.value })}
                className="w-full px-3 py-2 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Fin du mandat</label>
              <input
                type="date"
                value={form.mandate_end}
                onChange={(e) => setForm({ ...form, mandate_end: e.target.value })}
                className="w-full px-3 py-2 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
              />
            </div>
            <div className="min-w-0 sm:col-span-2">
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Missions et attributions</label>
              <textarea
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                rows={3}
                placeholder="Rôle de cet organe…"
                className="w-full px-3 py-2 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 resize-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 mt-4">
            <button
              type="submit"
              disabled={saving || !form.name.trim()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <i className={saving ? 'ri-loader-4-line animate-spin' : 'ri-check-line'}></i>
              {editingId ? 'Enregistrer' : 'Ajouter'}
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
          <button onClick={() => void load()} className="px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold cursor-pointer hover:bg-primary-600 transition-colors">
            Réessayer
          </button>
        </div>
      ) : (
        <>
          <OrgChart
            organs={organs}
            renderActions={(organ) => (
              <>
                <button
                  type="button"
                  onClick={() => openEdit(organ)}
                  className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:text-primary-600 hover:bg-primary-50 transition-colors cursor-pointer"
                  title="Modifier cet organe"
                >
                  <i className="ri-edit-line text-xs"></i>
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteId(organ.id)}
                  className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                  title="Supprimer cet organe"
                >
                  <i className="ri-delete-bin-line text-xs"></i>
                </button>
              </>
            )}
          />

          {organs.length > 0 && (
            <div className="mt-6 bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-background-200/70 bg-background-100">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground-500">Gérer les organes</h3>
              </div>
              <ul className="divide-y divide-background-200/70">
                {organs.map((organ) => (
                  <li key={organ.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground-900 truncate">{organ.name || `Organe #${organ.id}`}</p>
                      <p className="text-[11px] text-foreground-500 truncate">
                        {KINDS.find((k) => k.value === (organ.kind || '').toLowerCase())?.label || 'Organe'}
                        {organ.president ? ` · ${organ.president}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEdit(organ)}
                      className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:text-primary-600 hover:bg-primary-50 transition-colors cursor-pointer flex-shrink-0"
                      title="Modifier"
                    >
                      <i className="ri-edit-line text-sm"></i>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteId(organ.id)}
                      className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer flex-shrink-0"
                      title="Supprimer"
                    >
                      <i className="ri-delete-bin-line text-sm"></i>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {deleteId !== null && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleteId(null)}></div>
          <div className="relative bg-background-50 rounded-xl p-5 w-full max-w-sm border border-background-200/70">
            <h3 className="text-sm font-bold text-foreground-950 mb-2">Supprimer cet organe ?</h3>
            <p className="text-xs text-foreground-600 mb-2 font-medium truncate">
              {organs.find((o) => o.id === deleteId)?.name || 'Organe sélectionné'}
            </p>
            <p className="text-xs text-foreground-500 mb-4 leading-relaxed">
              Cette action est définitive. Les organes qui en dépendent remonteront au niveau supérieur et les membres
              ne sont pas supprimés.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setDeleteId(null)} className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer hover:bg-background-200/70 transition-colors">
                Annuler
              </button>
              <button onClick={() => void handleDelete(deleteId)} className="px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold cursor-pointer hover:bg-red-600 transition-colors">
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}