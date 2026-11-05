import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  applyToMission,
  collabStatusMeta,
  COLLAB_STATUSES,
  deleteCreatorCollaboration,
  fetchCreatorCollaborations,
  fetchOpenMissions,
  saveCreatorCollaboration,
  type CreatorCollaboration,
  type OpenMission,
} from '@/lib/creator';

type Tab = 'opportunites' | 'collaborations';

const EMPTY_COLLAB = {
  id: null as number | null,
  title: '',
  shop_name: '',
  description: '',
  deliverable: '',
  amount: '',
  currency: 'MAD',
  due_date: '',
  status: 'en_attente',
};

export default function CreatorMissionsPage() {
  const { user } = useAuth();
  const currency = user?.monaie || 'MAD';
  const [tab, setTab] = useState<Tab>('opportunites');
  const [missions, setMissions] = useState<OpenMission[]>([]);
  const [collabs, setCollabs] = useState<CreatorCollaboration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [applied, setApplied] = useState<Set<number>>(new Set());
  const [search, setSearch] = useState('');
  const [apply, setApply] = useState<{ mission: OpenMission; message: string; busy: boolean } | null>(null);
  const [form, setForm] = useState<typeof EMPTY_COLLAB | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleting, setDeleting] = useState<CreatorCollaboration | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [m, c] = await Promise.all([fetchOpenMissions(40), fetchCreatorCollaborations(user.id)]);
      setMissions(m);
      setCollabs(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les missions.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredMissions = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return missions;
    return missions.filter((m) =>
      [m.titre, m.description, m.auteur_nom, m.ville, m.pays, m.type_contenu]
        .map((v) => String(v || '').toLowerCase())
        .some((v) => v.includes(q)),
    );
  }, [missions, search]);

  const activeCount = collabs.filter((c) => ['acceptee', 'en_cours', 'en_attente'].includes(String(c.status))).length;
  const earned = collabs.filter((c) => String(c.status) === 'validee').reduce((s, c) => s + Number(c.amount || 0), 0);

  const submitApplication = async () => {
    if (!apply || !user) return;
    setApply({ ...apply, busy: true });
    try {
      await applyToMission(apply.mission, { id: user.id, name: user.name }, apply.message);
      setApplied((prev) => new Set(prev).add(apply.mission.id));
      setApply(null);
      setFeedback('Candidature envoyée. Tu recevras une réponse de l’annonceur.');
      window.setTimeout(() => setFeedback(''), 3600);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'La candidature n’a pas pu être envoyée.');
      setApply({ ...apply, busy: false });
    }
  };

  const openCreate = () => {
    setFormError('');
    setForm({ ...EMPTY_COLLAB, currency });
  };

  const openEdit = (c: CreatorCollaboration) => {
    setFormError('');
    setForm({
      id: c.id,
      title: c.title,
      shop_name: c.shop_name || '',
      description: c.description || '',
      deliverable: c.deliverable || '',
      amount: c.amount != null ? String(c.amount) : '',
      currency: c.currency || currency,
      due_date: c.due_date ? String(c.due_date).slice(0, 10) : '',
      status: String(c.status || 'en_attente'),
    });
  };

  const saveCollab = async () => {
    if (!form || !user) return;
    if (!form.title.trim()) {
      setFormError('Indique la campagne ou la marque concernée.');
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      await saveCreatorCollaboration(user.id, {
        id: form.id ?? undefined,
        title: form.title.trim(),
        shop_name: form.shop_name.trim() || null,
        description: form.description.trim() || null,
        deliverable: form.deliverable.trim() || null,
        amount: form.amount ? Number(form.amount) : 0,
        currency: form.currency,
        due_date: form.due_date || null,
        status: form.status,
      });
      setForm(null);
      setFeedback(form.id ? 'Collaboration mise à jour.' : 'Collaboration ajoutée.');
      window.setTimeout(() => setFeedback(''), 3200);
      await load();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "L'enregistrement a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const quickStatus = async (collab: CreatorCollaboration, status: string) => {
    if (!user) return;
    try {
      await saveCreatorCollaboration(user.id, { ...collab, title: collab.title, status });
      setCollabs((prev) => prev.map((c) => (c.id === collab.id ? { ...c, status } : c)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    try {
      await deleteCreatorCollaboration(deleting.id);
      setCollabs((prev) => prev.filter((c) => c.id !== deleting.id));
      setDeleting(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
      setDeleting(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950">Missions & collaborations</h1>
          <p className="text-sm text-foreground-500 mt-1">
            {activeCount} collaboration{activeCount > 1 ? 's' : ''} active{activeCount > 1 ? 's' : ''} ·{' '}
            {earned.toLocaleString('fr-FR')} {currency} déjà gagnés
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/createur/professionnels"
            className="flex items-center gap-1.5 px-4 h-10 rounded-full bg-background-100 border border-background-200/70 text-xs font-semibold text-foreground-700 whitespace-nowrap hover:bg-background-200/70 transition-colors"
          >
            <i className="ri-store-3-line"></i>Boutiques partenaires
          </Link>
          <button
            onClick={openCreate}
            className="flex items-center gap-1.5 px-4 h-10 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <i className="ri-add-line"></i>Nouvelle collaboration
          </button>
        </div>
      </div>

      <div className="flex items-center gap-1 p-1 bg-background-100 rounded-full w-fit mb-5">
        {[
          { key: 'opportunites' as Tab, label: 'Opportunités', count: missions.length },
          { key: 'collaborations' as Tab, label: 'Mes collaborations', count: collabs.length },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              tab === t.key ? 'bg-background-50 text-foreground-950' : 'text-foreground-500 hover:text-foreground-800'
            }`}
          >
            {t.label}
            <span className="px-1.5 rounded-full bg-background-200/70 text-foreground-600 text-[10px]">{t.count}</span>
          </button>
        ))}
      </div>

      {feedback && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-accent-50 border border-accent-200/70 text-xs text-accent-800 flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>{feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError('')} className="cursor-pointer"><i className="ri-close-line"></i></button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : tab === 'opportunites' ? (
        <>
          <div className="relative mb-4 max-w-md">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm pointer-events-none"></i>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une campagne, une marque, une ville…"
              className="w-full pl-9 pr-3 h-10 rounded-full bg-background-50 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:ring-2 focus:ring-primary-300"
            />
          </div>

          {filteredMissions.length === 0 ? (
            <div className="bg-background-50 border border-background-200/70 rounded-lg py-14 px-6 text-center">
              <span className="w-14 h-14 rounded-2xl bg-background-100 text-foreground-400 flex items-center justify-center mx-auto mb-4">
                <i className="ri-megaphone-line text-2xl"></i>
              </span>
              <h3 className="text-sm font-semibold text-foreground-800">Aucune opportunité disponible</h3>
              <p className="text-xs text-foreground-500 mt-1 max-w-md mx-auto">
                Les campagnes des commerçants apparaîtront ici. Tu peux aussi proposer tes services directement aux boutiques.
              </p>
              <Link
                to="/createur/professionnels"
                className="inline-flex items-center gap-1.5 mt-4 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors"
              >
                <i className="ri-store-3-line"></i>Voir les boutiques
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredMissions.map((m) => (
                <div key={m.id} className="bg-background-50 border border-background-200/70 rounded-lg p-4 flex flex-col">
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <span className="inline-flex px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold whitespace-nowrap">
                      {m.type_contenu || 'Contenu'}
                    </span>
                    {m.date_limite && (
                      <span className="text-[10px] text-foreground-400 whitespace-nowrap">
                        <i className="ri-time-line mr-1"></i>{new Date(m.date_limite).toLocaleDateString('fr-FR')}
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-foreground-900 line-clamp-2">{m.titre || 'Campagne'}</h3>
                  <p className="text-[11px] text-foreground-500 mt-1 truncate">{m.auteur_nom || 'Annonceur Zifek'}</p>
                  {m.description && <p className="text-xs text-foreground-600 mt-2 line-clamp-3">{m.description}</p>}
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {(m.plateformes || []).slice(0, 3).map((p) => (
                      <span key={p} className="px-2 py-0.5 rounded-full bg-background-100 text-foreground-600 text-[10px] font-medium">{p}</span>
                    ))}
                    {m.vues_cibles ? (
                      <span className="px-2 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[10px] font-semibold">
                        {Number(m.vues_cibles).toLocaleString('fr-FR')} vues ciblées
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-auto pt-4 flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-primary-700">
                      {Number(m.tarif_1000_vues) > 0
                        ? `${Number(m.tarif_1000_vues).toLocaleString('fr-FR')} ${m.monaie || currency}`
                        : 'À négocier'}
                    </span>
                    <button
                      onClick={() => setApply({ mission: m, message: '', busy: false })}
                      disabled={applied.has(m.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                        applied.has(m.id)
                          ? 'bg-background-200/70 text-foreground-500 cursor-default'
                          : 'bg-primary-500 text-background-50 hover:bg-primary-600'
                      }`}
                    >
                      {applied.has(m.id) ? 'Candidature envoyée' : 'Postuler'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : collabs.length === 0 ? (
        <div className="bg-background-50 border border-background-200/70 rounded-lg py-14 px-6 text-center">
          <span className="w-14 h-14 rounded-2xl bg-background-100 text-foreground-400 flex items-center justify-center mx-auto mb-4">
            <i className="ri-team-line text-2xl"></i>
          </span>
          <h3 className="text-sm font-semibold text-foreground-800">Aucune collaboration</h3>
          <p className="text-xs text-foreground-500 mt-1 max-w-md mx-auto">
            Ajoute une collaboration pour suivre tes livrables, tes échéances et tes paiements au même endroit.
          </p>
          <button
            onClick={openCreate}
            className="mt-4 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            Créer une collaboration
          </button>
        </div>
      ) : (
        <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="bg-background-100/70 text-left">
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500">Campagne</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500">Marque</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500">Montant</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500">Échéance</th>
                  <th className="px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-foreground-500">Statut</th>
                  <th className="px-4 py-2.5 w-28"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-background-200/70">
                {collabs.map((c) => {
                  const meta = collabStatusMeta(c.status);
                  return (
                    <tr key={c.id} className="hover:bg-background-100/50 transition-colors">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-foreground-900">{c.title}</p>
                        {c.deliverable && (
                          <a href={c.deliverable} target="_blank" rel="nofollow noopener noreferrer" className="text-[11px] text-primary-700 underline underline-offset-2">
                            Voir le livrable
                          </a>
                        )}
                      </td>
                      <td className="px-4 py-3 text-foreground-600">{c.shop_name || '—'}</td>
                      <td className="px-4 py-3 font-semibold text-foreground-800 whitespace-nowrap">
                        {Number(c.amount || 0).toLocaleString('fr-FR')} {c.currency || currency}
                      </td>
                      <td className="px-4 py-3 text-foreground-600 whitespace-nowrap">
                        {c.due_date ? new Date(c.due_date).toLocaleDateString('fr-FR') : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={String(c.status || 'en_attente')}
                          onChange={(e) => void quickStatus(c, e.target.value)}
                          className={`h-8 px-2 rounded-full text-[11px] font-semibold border-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary-300 ${meta.className}`}
                        >
                          {Object.entries(COLLAB_STATUSES).map(([value, m]) => (
                            <option key={value} value={value}>{m.label}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1 justify-end">
                          <button onClick={() => openEdit(c)} className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 hover:text-foreground-900 transition-colors cursor-pointer" title="Modifier">
                            <i className="ri-edit-line text-sm"></i>
                          </button>
                          <button onClick={() => setDeleting(c)} className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer" title="Supprimer">
                            <i className="ri-delete-bin-line text-sm"></i>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Postuler */}
      {apply && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (apply.busy ? undefined : setApply(null))}></div>
          <div className="relative w-full max-w-md bg-background-50 rounded-xl border border-background-200/70">
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70">
              <h3 className="text-sm font-bold text-foreground-950">Postuler — {apply.mission.titre || 'Campagne'}</h3>
              <button onClick={() => (apply.busy ? undefined : setApply(null))} className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer">
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Message à l&apos;annonceur</label>
                <textarea
                  value={apply.message}
                  onChange={(e) => setApply({ ...apply, message: e.target.value })}
                  rows={4}
                  maxLength={800}
                  placeholder="Présente ton audience, ton idée de contenu et tes disponibilités…"
                  className="w-full px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 resize-none"
                />
              </div>
              <p className="text-[11px] text-foreground-500">
                Ta candidature sera transmise avec ton profil créateur. Tu seras notifié de la réponse.
              </p>
              <button
                onClick={() => void submitApplication()}
                disabled={apply.busy}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {apply.busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-send-plane-line"></i>}
                Envoyer ma candidature
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collaboration form */}
      {form && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (saving ? undefined : setForm(null))}></div>
          <div className="relative w-full max-w-lg bg-background-50 rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 sticky top-0 bg-background-50">
              <h3 className="text-sm font-bold text-foreground-950">{form.id ? 'Modifier la collaboration' : 'Nouvelle collaboration'}</h3>
              <button onClick={() => (saving ? undefined : setForm(null))} className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer">
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Campagne / objet *</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ex : Lancement collection été"
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Marque / boutique</label>
                <input
                  value={form.shop_name}
                  onChange={(e) => setForm({ ...form, shop_name: e.target.value })}
                  placeholder="Ex : Boutique A"
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Échéance</label>
                <input
                  type="date"
                  value={form.due_date}
                  onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Montant</label>
                <input
                  type="number"
                  min={0}
                  value={form.amount}
                  onChange={(e) => setForm({ ...form, amount: e.target.value })}
                  placeholder="300"
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Statut</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 cursor-pointer"
                >
                  {Object.entries(COLLAB_STATUSES).map(([value, m]) => (
                    <option key={value} value={value}>{m.label}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Lien du livrable</label>
                <input
                  type="url"
                  value={form.deliverable}
                  onChange={(e) => setForm({ ...form, deliverable: e.target.value })}
                  placeholder="https://instagram.com/p/…"
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Notes</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  rows={3}
                  maxLength={800}
                  className="w-full px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 resize-none"
                />
              </div>
              {formError && <p className="sm:col-span-2 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{formError}</p>}
            </div>
            <div className="px-5 pb-5">
              <button
                onClick={() => void saveCollab()}
                disabled={saving}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {deleting && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleting(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-sm font-semibold text-foreground-950 mb-1">Supprimer cette collaboration ?</h3>
            <p className="text-xs text-foreground-500 mb-4">« {deleting.title} » sera définitivement retirée.</p>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setDeleting(null)} className="px-4 py-2 rounded-full text-sm text-foreground-600 hover:bg-background-100 cursor-pointer whitespace-nowrap">Annuler</button>
              <button onClick={() => void confirmDelete()} className="px-5 py-2 rounded-full text-sm font-semibold bg-red-500 text-white hover:bg-red-600 cursor-pointer whitespace-nowrap">Supprimer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}