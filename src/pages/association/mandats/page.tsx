import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  closeMandate,
  createMandate,
  deleteMandate,
  listMandates,
  mandatePeriod,
  mandateStatusMeta,
  reopenMandate,
  updateMandate,
  type Mandate,
  type MandateBureauMember,
} from '@/lib/assocMandates';

// ─────────────────────────────────────────────────────────────
// /association/mandats
// Les associations travaillent souvent par mandats. On peut :
//  • créer le mandat en cours (dates, président, bureau) ;
//  • clôturer un mandat : un instantané figé (organigramme, bureau,
//    réunions, résolutions, finances) est conservé ;
//  • retrouver à tout moment les éléments d'un mandat passé.
// ─────────────────────────────────────────────────────────────

interface MandateForm {
  title: string;
  start_date: string;
  end_date: string;
  president: string;
  summary: string;
  bureau: MandateBureauMember[];
}

const EMPTY_FORM: MandateForm = {
  title: '',
  start_date: '',
  end_date: '',
  president: '',
  summary: '',
  bureau: [],
};

function money(value: number | undefined, currency: string): string {
  return `${Number(value || 0).toLocaleString('fr-FR')} ${currency}`;
}

export default function AssociationMandatesPage() {
  const { user } = useAuth();
  const ownerId = Number(user?.id || 0);
  const currency = user?.monaie || 'MAD';
  const orgName = user?.nomcommerce || user?.name || 'Mon association';

  const [mandates, setMandates] = useState<Mandate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [form, setForm] = useState<MandateForm | null>(null);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<Mandate | null>(null);
  const [closeTarget, setCloseTarget] = useState<Mandate | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Mandate | null>(null);

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 5000);
  };

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    setError('');
    try {
      setMandates(await listMandates(ownerId));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les mandats.');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const current = useMemo(() => mandates.find((m) => (m.status || 'en_cours') === 'en_cours') || null, [mandates]);
  const past = useMemo(() => mandates.filter((m) => m.id !== current?.id), [mandates, current]);

  const openCreate = () => {
    const year = new Date().getFullYear();
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      title: `Mandat ${year} – ${year + 2}`,
      start_date: new Date().toISOString().slice(0, 10),
      end_date: `${year + 2}-${new Date().toISOString().slice(5, 10)}`,
    });
  };

  const openEdit = (mandate: Mandate) => {
    setEditingId(mandate.id);
    setForm({
      title: mandate.title,
      start_date: mandate.start_date || '',
      end_date: mandate.end_date || '',
      president: mandate.president || '',
      summary: mandate.summary || '',
      bureau: mandate.bureau || [],
    });
  };

  const addBureauRow = () => {
    setForm((prev) => (prev ? { ...prev, bureau: [...prev.bureau, { name: '', role: '' }] } : prev));
  };

  const updateBureauRow = (index: number, patch: Partial<MandateBureauMember>) => {
    setForm((prev) => {
      if (!prev) return prev;
      const bureau = prev.bureau.map((row, i) => (i === index ? { ...row, ...patch } : row));
      return { ...prev, bureau };
    });
  };

  const removeBureauRow = (index: number) => {
    setForm((prev) => (prev ? { ...prev, bureau: prev.bureau.filter((_, i) => i !== index) } : prev));
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !form.title.trim()) return;
    setSaving(true);
    setError('');
    try {
      const payload = { ...form, bureau: form.bureau.filter((row) => row.name.trim() || row.role.trim()) };
      if (editingId) {
        await updateMandate(ownerId, editingId, payload);
        flash('Mandat mis à jour.');
      } else {
        await createMandate(ownerId, payload);
        flash('Mandat créé. Vous pouvez le clôturer une fois le mandat terminé.');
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

  const confirmClose = async () => {
    if (!closeTarget) return;
    try {
      await closeMandate(ownerId, closeTarget, currency);
      setCloseTarget(null);
      flash('Mandat clôturé : un instantané complet a été conservé et reste consultable.');
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'La clôture a échoué.');
      setCloseTarget(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteMandate(ownerId, deleteTarget.id);
      setDeleteTarget(null);
      flash('Mandat supprimé.');
      await load();
    } catch {
      setError('Suppression impossible.');
      setDeleteTarget(null);
    }
  };

  const reopen = async (mandate: Mandate) => {
    try {
      await reopenMandate(ownerId, mandate.id);
      flash('Mandat rouvert.');
      await load();
    } catch {
      setError('Impossible de rouvrir ce mandat.');
    }
  };

  const inputClass =
    'w-full px-3 py-2 box-border rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300';

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-lg md:text-xl font-bold font-heading text-foreground-950">Mandats</h1>
          <p className="text-xs text-foreground-500 mt-0.5">
            Retrouvez l’organisation, le bureau et les décisions de chaque mandat, en cours comme passé.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
        >
          <i className="ri-add-line"></i>
          Nouveau mandat
        </button>
      </div>

      {feedback && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-accent-50 text-accent-900 text-xs font-medium flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>{feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 text-red-700 text-xs font-medium flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError('')} className="cursor-pointer" title="Fermer"><i className="ri-close-line"></i></button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : (
        <div className="space-y-5">
          <section>
            <h2 className="text-xs font-bold uppercase tracking-wider text-foreground-500 mb-2">Mandat en cours</h2>
            {!current ? (
              <div className="bg-background-50 border border-background-200/70 rounded-lg py-10 px-6 text-center">
                <span className="w-12 h-12 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center mx-auto mb-3">
                  <i className="ri-calendar-todo-line text-xl"></i>
                </span>
                <p className="text-sm font-semibold text-foreground-900">Aucun mandat en cours</p>
                <p className="text-xs text-foreground-500 mt-1">Créez le mandat actuel pour suivre son bureau et ses décisions.</p>
                <button
                  type="button"
                  onClick={openCreate}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 cursor-pointer whitespace-nowrap"
                >
                  <i className="ri-add-line"></i>Créer le mandat
                </button>
              </div>
            ) : (
              <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold font-heading text-foreground-950 truncate">{current.title}</h3>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${mandateStatusMeta(current.status).className}`}>
                        {mandateStatusMeta(current.status).label}
                      </span>
                    </div>
                    <p className="text-[11px] text-foreground-500 mt-1">
                      {mandatePeriod(current)} · Président : {current.president || '—'} · {current.bureau.length} membre(s) du bureau
                    </p>
                    {current.summary && <p className="text-xs text-foreground-600 mt-2 max-w-2xl">{current.summary}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button onClick={() => openEdit(current)} className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap">
                      <i className="ri-edit-line"></i>Modifier
                    </button>
                    <button onClick={() => setCloseTarget(current)} className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold hover:bg-secondary-200 cursor-pointer whitespace-nowrap">
                      <i className="ri-lock-line"></i>Clôturer
                    </button>
                  </div>
                </div>

                {current.bureau.length > 0 && (
                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {current.bureau.map((member, index) => (
                      <div key={`${member.name}-${index}`} className="rounded-lg bg-background-100/70 p-2.5 min-w-0">
                        <p className="text-[11px] font-semibold text-foreground-900 truncate">{member.name || 'Membre'}</p>
                        <p className="text-[10px] text-foreground-500 truncate">{member.role || 'Fonction à préciser'}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          <section>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-foreground-500">Mandats passés</h2>
              <span className="text-[11px] text-foreground-500">{past.length}</span>
            </div>
            {past.length === 0 ? (
              <div className="bg-background-50 border border-background-200/70 rounded-lg py-10 text-center px-6">
                <i className="ri-archive-2-line text-2xl text-foreground-300"></i>
                <p className="mt-2 text-[11px] text-foreground-500">
                  Aucun mandat passé. Lorsque vous clôturez le mandat en cours, son organisation est conservée ici.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {past.map((mandate) => {
                  const meta = mandateStatusMeta(mandate.status);
                  return (
                    <div key={mandate.id} className="bg-background-50 border border-background-200/70 rounded-lg p-4 flex flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-bold text-foreground-950 truncate">{mandate.title}</h3>
                          <p className="text-[11px] text-foreground-500 truncate">{mandatePeriod(mandate)}</p>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${meta.className}`}>{meta.label}</span>
                      </div>
                      <p className="text-[11px] text-foreground-500 mt-1.5">
                        Président : {mandate.president || '—'}
                      </p>
                      <p className="text-[11px] text-foreground-500">
                        {mandate.snapshot
                          ? `${mandate.snapshot.organs?.length || 0} organe(s) · ${mandate.snapshot.meetings?.length || 0} réunion(s)`
                          : `${mandate.bureau.length} membre(s) du bureau`}
                      </p>
                      <div className="flex items-center gap-1.5 mt-3">
                        <button
                          type="button"
                          onClick={() => setDetail(mandate)}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold hover:bg-primary-600 cursor-pointer whitespace-nowrap"
                        >
                          <i className="ri-eye-line"></i>Consulter
                        </button>
                        <button onClick={() => openEdit(mandate)} className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-100 cursor-pointer" title="Modifier"><i className="ri-edit-line text-sm"></i></button>
                        <button onClick={() => setDeleteTarget(mandate)} className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 cursor-pointer" title="Supprimer"><i className="ri-delete-bin-line text-sm"></i></button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Formulaire mandat */}
      {form && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (saving ? undefined : setForm(null))}></div>
          <form
            onSubmit={save}
            className="relative w-full sm:max-w-2xl bg-background-50 rounded-t-2xl sm:rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 sticky top-0 bg-background-50 z-10">
              <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
                <i className="ri-calendar-todo-line text-primary-500"></i>
                {editingId ? 'Modifier le mandat' : 'Nouveau mandat'}
              </h3>
              <button type="button" onClick={() => (saving ? undefined : setForm(null))} className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer" title="Fermer">
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Intitulé du mandat *</label>
                <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required placeholder="Ex : Mandat 2026 – 2028" className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Début</label>
                <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className={inputClass} />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Fin</label>
                <input type="date" value={form.end_date} onChange={(e) => setForm({ ...form, end_date: e.target.value })} className={inputClass} />
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Président(e)</label>
                <input value={form.president} onChange={(e) => setForm({ ...form, president: e.target.value })} placeholder="Nom du président" className={inputClass} />
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Résumé / objectifs</label>
                <textarea value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} rows={3} maxLength={1000} placeholder="Principaux objectifs du mandat…" className={`${inputClass} resize-none`} />
              </div>

              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-foreground-600">Bureau du mandat</label>
                  <button type="button" onClick={addBureauRow} className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:text-primary-800 cursor-pointer">
                    <i className="ri-add-line"></i>Ajouter un membre
                  </button>
                </div>
                {form.bureau.length === 0 ? (
                  <p className="text-[11px] text-foreground-400">Aucun membre du bureau renseigné.</p>
                ) : (
                  <div className="space-y-2">
                    {form.bureau.map((row, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <input value={row.name} onChange={(e) => updateBureauRow(index, { name: e.target.value })} placeholder="Nom" className={`${inputClass} flex-1 min-w-0`} />
                        <input value={row.role} onChange={(e) => updateBureauRow(index, { role: e.target.value })} placeholder="Fonction" className={`${inputClass} flex-1 min-w-0`} />
                        <button type="button" onClick={() => removeBureauRow(index)} className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 cursor-pointer flex-shrink-0" title="Retirer"><i className="ri-close-line text-sm"></i></button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 pb-5">
              <button type="submit" disabled={saving || !form.title.trim()} className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2">
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                {editingId ? 'Enregistrer' : 'Créer le mandat'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Détail d'un mandat */}
      {detail && (
        <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/45" onClick={() => setDetail(null)}></div>
          <div className="relative w-full sm:max-w-3xl bg-background-50 rounded-t-2xl sm:rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto">
            <div className="sticky top-0 bg-background-50 border-b border-background-200/70 px-5 py-3 flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-foreground-950 truncate">{detail.title}</h3>
                <p className="text-[10px] text-foreground-500 truncate">{mandatePeriod(detail)} · {detail.president || 'Président non renseigné'}</p>
              </div>
              <button onClick={() => setDetail(null)} className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer flex-shrink-0" title="Fermer">
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>

            <div className="p-5 space-y-4">
              {!detail.snapshot && (
                <div className="px-4 py-2.5 rounded-lg bg-secondary-100 text-secondary-900 text-[11px] font-medium flex items-start gap-2">
                  <i className="ri-information-line mt-0.5"></i>
                  Ce mandat n’a pas encore été clôturé : aucune photo figée n’a été prise. Vous voyez les informations saisies.
                </div>
              )}

              <section>
                <h4 className="text-xs font-bold text-foreground-950 mb-1.5 flex items-center gap-1.5">
                  <i className="ri-shield-user-line text-primary-500"></i>Bureau
                </h4>
                {(detail.snapshot?.bureau || detail.bureau).length === 0 ? (
                  <p className="text-[11px] text-foreground-500">Aucune fonction renseignée.</p>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(detail.snapshot?.bureau || detail.bureau).map((member, index) => (
                      <div key={`${member.name}-${index}`} className="rounded-lg bg-background-100/70 p-2.5 min-w-0">
                        <p className="text-[11px] font-semibold text-foreground-900 truncate">{member.name}</p>
                        <p className="text-[10px] text-foreground-500 truncate">{member.role || '—'}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {detail.snapshot?.organs && detail.snapshot.organs.length > 0 && (
                <section>
                  <h4 className="text-xs font-bold text-foreground-950 mb-1.5 flex items-center gap-1.5">
                    <i className="ri-organization-chart text-primary-500"></i>Organigramme conservé
                  </h4>
                  <ul className="divide-y divide-background-200/70 rounded-lg border border-background-200/70 overflow-hidden">
                    {detail.snapshot.organs.map((organ, index) => (
                      <li key={`${organ.name}-${index}`} className="flex items-center gap-2 px-3 py-2">
                        <i className="ri-node-tree text-xs text-foreground-400"></i>
                        <span className="text-[11px] font-semibold text-foreground-900 truncate flex-1">{organ.name}</span>
                        <span className="text-[10px] text-foreground-500 truncate">{organ.president || '—'}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {detail.snapshot?.meetings && detail.snapshot.meetings.length > 0 && (
                <section>
                  <h4 className="text-xs font-bold text-foreground-950 mb-1.5 flex items-center gap-1.5">
                    <i className="ri-calendar-check-line text-primary-500"></i>Réunions & AG
                  </h4>
                  <ul className="divide-y divide-background-200/70 rounded-lg border border-background-200/70 overflow-hidden max-h-56 overflow-y-auto">
                    {detail.snapshot.meetings.map((meeting, index) => (
                      <li key={`${meeting.title}-${index}`} className="flex items-center gap-2 px-3 py-2">
                        <span className="text-[11px] text-foreground-900 truncate flex-1">{meeting.title}</span>
                        <span className="text-[10px] text-foreground-500 whitespace-nowrap">
                          {meeting.scheduled_at ? new Date(meeting.scheduled_at).toLocaleDateString('fr-FR') : '—'}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {detail.snapshot?.resolutions && detail.snapshot.resolutions.length > 0 && (
                <section>
                  <h4 className="text-xs font-bold text-foreground-950 mb-1.5 flex items-center gap-1.5">
                    <i className="ri-file-shield-2-line text-primary-500"></i>Résolutions
                  </h4>
                  <ul className="divide-y divide-background-200/70 rounded-lg border border-background-200/70 overflow-hidden max-h-56 overflow-y-auto">
                    {detail.snapshot.resolutions.map((resolution, index) => (
                      <li key={`${resolution.title}-${index}`} className="flex items-center gap-2 px-3 py-2">
                        <span className="text-[11px] text-foreground-900 truncate flex-1">{resolution.title}</span>
                        <span className="text-[10px] text-foreground-500 whitespace-nowrap">{resolution.status || '—'}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {detail.snapshot?.finances && (
                <section>
                  <h4 className="text-xs font-bold text-foreground-950 mb-1.5 flex items-center gap-1.5">
                    <i className="ri-wallet-3-line text-primary-500"></i>Synthèse financière du mandat
                  </h4>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-lg bg-background-100/70 p-2.5">
                      <p className="text-[10px] text-foreground-500">Cotisations reçues</p>
                      <p className="text-xs font-bold text-foreground-900">{money(detail.snapshot.finances.cotisationsRecues, currency)}</p>
                    </div>
                    <div className="rounded-lg bg-background-100/70 p-2.5">
                      <p className="text-[10px] text-foreground-500">Dépenses</p>
                      <p className="text-xs font-bold text-foreground-900">{money(detail.snapshot.finances.depenses, currency)}</p>
                    </div>
                    <div className="rounded-lg bg-accent-100 p-2.5">
                      <p className="text-[10px] text-accent-900/80">Solde</p>
                      <p className="text-xs font-bold text-accent-900">{money(detail.snapshot.finances.solde, currency)}</p>
                    </div>
                  </div>
                </section>
              )}

              {detail.summary && (
                <section>
                  <h4 className="text-xs font-bold text-foreground-950 mb-1.5">Résumé du mandat</h4>
                  <p className="text-[11px] text-foreground-600 leading-relaxed whitespace-pre-line">{detail.summary}</p>
                </section>
              )}

              {detail.snapshot?.capturedAt && (
                <p className="text-[10px] text-foreground-400 flex items-center gap-1">
                  <i className="ri-lock-line"></i>
                  Instantané enregistré le {new Date(detail.snapshot.capturedAt).toLocaleString('fr-FR')} pour {orgName}.
                </p>
              )}

              {detail.status !== 'en_cours' && (
                <button
                  type="button"
                  onClick={() => void reopen(detail)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
                >
                  <i className="ri-arrow-go-back-line"></i>Rouvrir ce mandat
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {closeTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/45" onClick={() => setCloseTarget(null)}></div>
          <div className="relative w-full max-w-md bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              <i className="ri-lock-line text-primary-500"></i>
              Clôturer « {closeTarget.title} » ?
            </h3>
            <p className="text-xs text-foreground-600 mt-2 leading-relaxed">
              ZIFEK va enregistrer une photo définitive de ce mandat : organigramme, bureau, réunions, résolutions et
              synthèse financière. Ces éléments resteront consultables dans « Mandats passés ».
            </p>
            <p className="text-[11px] text-foreground-500 mt-2">
              Aucune donnée actuelle n’est supprimée : la clôture conserve une copie.
            </p>
            <div className="flex items-center justify-end gap-2 mt-5">
              <button onClick={() => setCloseTarget(null)} className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer hover:bg-background-200/70 whitespace-nowrap">Annuler</button>
              <button onClick={() => void confirmClose()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 cursor-pointer whitespace-nowrap">
                <i className="ri-check-line"></i>Clôturer et conserver
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/45" onClick={() => setDeleteTarget(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-sm font-semibold text-foreground-950">Supprimer ce mandat ?</h3>
            <p className="text-xs text-foreground-500 mt-1">
              « {deleteTarget.title} » et son instantané seront supprimés. Les données actuelles de l’association ne sont pas touchées.
            </p>
            <div className="flex items-center justify-end gap-2 mt-4">
              <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer hover:bg-background-200/70 whitespace-nowrap">Annuler</button>
              <button onClick={() => void confirmDelete()} className="px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold cursor-pointer hover:bg-red-600 whitespace-nowrap">Supprimer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}