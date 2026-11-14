import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/lib/supabase';
import {
  docTypeMeta,
  fetchDocumentsLite,
  type DocDocument,
  type DocType,
} from '@/lib/documents';

// ─────────────────────────────────────────────────────────────
// /association/archives
//
// Les archives de l'association sont alimentées par les DOCUMENTS Zifek
// (Documents → fichiers Word, Excel, PowerPoint, PDF). Un document archivé
// apparaît dans la liste des archives avec son classement (thème, organe,
// date, niveau d'accès) et reste consultable d'un clic.
// ─────────────────────────────────────────────────────────────

interface ArchiveRow {
  id: number;
  owner_id: number;
  title: string;
  category: string | null;
  organ: string | null;
  doc_date: string | null;
  access_level: string | null;
  file_url: string | null;
  notes: string | null;
  created_at: string | null;
  document_id: number | null;
}

interface ArchiveForm {
  title: string;
  category: string;
  organ: string;
  doc_date: string;
  access_level: string;
  notes: string;
  file_url: string;
  document_id: number | null;
}

const ACCESS_META: Record<string, { label: string; className: string }> = {
  public: { label: 'Public', className: 'bg-accent-100 text-accent-900' },
  interne: { label: 'Interne', className: 'bg-secondary-100 text-secondary-900' },
  restreint: { label: 'Restreint', className: 'bg-red-100 text-red-700' },
};

/** Récupère l'identifiant du document depuis un lien interne. */
function documentIdFromUrl(url: string | null): number | null {
  if (!url) return null;
  const match = url.match(/\/documents\/(\d+)/);
  return match ? Number(match[1]) : null;
}

export default function AssociationArchivesPage() {
  const { user } = useAuth();
  const ownerId = Number(user?.id || 0);

  const [documents, setDocuments] = useState<DocDocument[]>([]);
  const [archives, setArchives] = useState<ArchiveRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [tab, setTab] = useState<'documents' | 'archives'>('documents');
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<ArchiveForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ArchiveRow | null>(null);

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 4500);
  };

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    setError('');
    try {
      const [docs, archiveRes] = await Promise.all([
        fetchDocumentsLite(ownerId),
        supabase
          .from('assoc_archives')
          .select('id, owner_id, title, category, organ, doc_date, access_level, file_url, notes, created_at')
          .eq('owner_id', ownerId)
          .order('doc_date', { ascending: false }),
      ]);
      setDocuments(docs);
      if (archiveRes.error) throw archiveRes.error;
      setArchives(
        ((archiveRes.data || []) as Omit<ArchiveRow, 'document_id'>[]).map((row) => ({
          ...row,
          document_id: documentIdFromUrl(row.file_url),
        })),
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les archives.');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const archivedDocIds = useMemo(
    () => new Set(archives.map((a) => a.document_id).filter((id): id is number => !!id)),
    [archives],
  );

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((doc) => doc.name.toLowerCase().includes(q));
  }, [documents, search]);

  const filteredArchives = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return archives;
    return archives.filter((row) =>
      `${row.title} ${row.category || ''} ${row.organ || ''} ${row.notes || ''}`.toLowerCase().includes(q),
    );
  }, [archives, search]);

  const openArchive = (doc: DocDocument) => {
    setForm({
      title: doc.name,
      category: '',
      organ: '',
      doc_date: (doc.updated_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
      access_level: 'interne',
      notes: '',
      file_url: `/dashboard/documents/${doc.id}`,
      document_id: doc.id,
    });
    setFeedback('');
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !form.title.trim()) return;
    setSaving(true);
    setError('');
    try {
      const { error: insertError } = await supabase.from('assoc_archives').insert({
        owner_id: ownerId,
        title: form.title.trim(),
        category: form.category.trim() || null,
        organ: form.organ.trim() || null,
        doc_date: form.doc_date || null,
        access_level: form.access_level,
        file_url: form.file_url || null,
        notes: form.notes.trim() || null,
      });
      if (insertError) throw insertError;
      setForm(null);
      await load();
      setTab('archives');
      flash('Document archivé.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "L'archivage a échoué.");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      const { error: deleteError } = await supabase
        .from('assoc_archives')
        .delete()
        .eq('id', deleteTarget.id)
        .eq('owner_id', ownerId);
      if (deleteError) throw deleteError;
      setDeleteTarget(null);
      flash('Archive retirée. Le document reste dans vos Documents.');
      await load();
    } catch {
      setError('Suppression impossible.');
      setDeleteTarget(null);
    }
  };

  const inputClass =
    'w-full px-3 py-2 box-border rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300';

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="min-w-0">
          <h1 className="text-lg md:text-xl font-bold font-heading text-foreground-950">Archives de l&apos;association</h1>
          <p className="text-xs text-foreground-500 mt-0.5">
            Statuts, règlements, procès-verbaux et pièces justificatives issus de vos documents Zifek.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to="/dashboard/documents"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-200/70 transition-colors no-underline"
          >
            <i className="ri-file-text-line"></i>Mes documents
          </Link>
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

      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 mb-5">
        {[
          { label: 'Documents disponibles', value: documents.length, icon: 'ri-file-text-line', tone: 'bg-primary-100 text-primary-700' },
          { label: 'Documents archivés', value: archives.length, icon: 'ri-archive-2-line', tone: 'bg-accent-100 text-accent-900' },
          {
            label: 'Accès restreint',
            value: archives.filter((a) => a.access_level === 'restreint').length,
            icon: 'ri-lock-2-line',
            tone: 'bg-secondary-100 text-secondary-900',
          },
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
        <div className="px-4 py-3 border-b border-background-200/70 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-background-100 rounded-full p-1">
            {[
              { key: 'documents' as const, label: 'Documents Zifek', icon: 'ri-file-text-line' },
              { key: 'archives' as const, label: 'Archives', icon: 'ri-archive-2-line' },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  tab === item.key ? 'bg-background-50 text-foreground-950' : 'text-foreground-500 hover:text-foreground-800'
                }`}
              >
                <i className={item.icon}></i>
                {item.label}
              </button>
            ))}
          </div>
          <div className="relative">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm pointer-events-none"></i>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher…"
              className="w-52 pl-9 pr-3 py-2 box-border rounded-full text-sm bg-background-100 border border-background-200/70 text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-16">
            <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
          </div>
        ) : tab === 'documents' ? (
          filteredDocs.length === 0 ? (
            <div className="py-14 px-6 text-center">
              <span className="w-12 h-12 rounded-full bg-background-100 text-foreground-400 flex items-center justify-center mx-auto mb-3">
                <i className="ri-file-text-line text-xl"></i>
              </span>
              <p className="text-sm text-foreground-600">Aucun document Zifek.</p>
              <Link
                to="/dashboard/documents"
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold no-underline hover:bg-primary-600 whitespace-nowrap"
              >
                <i className="ri-add-line"></i>Créer un document
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-background-200/70">
              {filteredDocs.map((doc) => {
                const meta = docTypeMeta[(doc.doc_type || 'word') as DocType] || docTypeMeta.word;
                const archived = archivedDocIds.has(doc.id);
                return (
                  <li key={doc.id} className="px-4 py-3 flex items-center gap-3 hover:bg-background-100/50 transition-colors">
                    <span className="w-9 h-9 rounded-lg bg-background-100 text-foreground-700 flex items-center justify-center flex-shrink-0">
                      <i className={meta.icon}></i>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground-950 truncate">{doc.name}</p>
                      <p className="text-[11px] text-foreground-500">
                        {meta.label} · modifié le{' '}
                        {doc.updated_at
                          ? new Date(doc.updated_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
                          : '—'}
                      </p>
                    </div>
                    {archived && (
                      <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[10px] font-semibold whitespace-nowrap">
                        Archivé
                      </span>
                    )}
                    <Link
                      to={`/dashboard/documents/${doc.id}`}
                      className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 hover:text-foreground-900 transition-colors no-underline"
                      title="Ouvrir le document"
                    >
                      <i className="ri-external-link-line text-sm"></i>
                    </Link>
                    <button
                      type="button"
                      onClick={() => openArchive(doc)}
                      disabled={archived}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      title="Archiver ce document"
                    >
                      <i className="ri-archive-2-line"></i>Archiver
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        ) : filteredArchives.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <span className="w-12 h-12 rounded-full bg-background-100 text-foreground-400 flex items-center justify-center mx-auto mb-3">
              <i className="ri-archive-2-line text-xl"></i>
            </span>
            <p className="text-sm text-foreground-600">Aucune archive pour le moment.</p>
            <p className="text-xs text-foreground-400 mt-1">
              Ouvrez l&apos;onglet « Documents Zifek » et archivez un document.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="bg-background-100/70 text-left">
                  {['Document', 'Thème', 'Organe', 'Date', 'Accès', ''].map((label, i) => (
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
                {filteredArchives.map((row) => {
                  const access = ACCESS_META[row.access_level || 'interne'] || ACCESS_META.interne;
                  return (
                    <tr key={row.id} className="hover:bg-background-100/50 transition-colors">
                      <td className="px-4 py-2.5">
                        <p className="text-sm font-semibold text-foreground-900 truncate max-w-[240px]">{row.title}</p>
                        {row.notes && <p className="text-[11px] text-foreground-500 truncate max-w-[240px]">{row.notes}</p>}
                      </td>
                      <td className="px-4 py-2.5 text-xs text-foreground-700">{row.category || '—'}</td>
                      <td className="px-4 py-2.5 text-xs text-foreground-700">{row.organ || '—'}</td>
                      <td className="px-4 py-2.5 text-xs text-foreground-600 whitespace-nowrap">
                        {row.doc_date
                          ? new Date(row.doc_date).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${access.className}`}>
                          {access.label}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1 justify-end">
                          {row.file_url && (
                            <Link
                              to={row.file_url}
                              className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 hover:text-foreground-900 transition-colors no-underline"
                              title="Ouvrir"
                            >
                              <i className="ri-external-link-line text-sm"></i>
                            </Link>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(row)}
                            className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                            title="Retirer l'archive"
                          >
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
        )}
      </div>

      <p className="text-[11px] text-foreground-400 mt-4 flex items-start gap-1.5">
        <i className="ri-information-line mt-0.5"></i>
        Archiver un document ne le supprime pas : il reste disponible et modifiable dans Documents, et l&apos;archive conserve son classement.
      </p>

      {form && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (saving ? undefined : setForm(null))}></div>
          <form
            onSubmit={save}
            className="relative w-full sm:max-w-xl bg-background-50 rounded-t-2xl sm:rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 sticky top-0 bg-background-50 z-10">
              <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
                <i className="ri-archive-2-line text-primary-500"></i>
                Archiver le document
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
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Titre du document *</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  required
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Thème / secteur</label>
                <input
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  placeholder="Ex : Statuts, Finances"
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Organe concerné</label>
                <input
                  value={form.organ}
                  onChange={(e) => setForm({ ...form, organ: e.target.value })}
                  placeholder="Bureau, AG…"
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Date du document</label>
                <input
                  type="date"
                  value={form.doc_date}
                  onChange={(e) => setForm({ ...form, doc_date: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Niveau d&apos;accès</label>
                <select
                  value={form.access_level}
                  onChange={(e) => setForm({ ...form, access_level: e.target.value })}
                  className={`${inputClass} cursor-pointer`}
                >
                  <option value="public">Public</option>
                  <option value="interne">Interne</option>
                  <option value="restreint">Restreint</option>
                </select>
              </div>
              <div className="sm:col-span-2 min-w-0">
                <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Notes</label>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  maxLength={2000}
                  placeholder="Précisions sur le classement…"
                  className={`${inputClass} resize-none`}
                />
              </div>
            </div>

            <div className="px-5 pb-5">
              <button
                type="submit"
                disabled={saving || !form.title.trim()}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-archive-2-line"></i>}
                Archiver ce document
              </button>
            </div>
          </form>
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleteTarget(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <div className="flex items-start gap-3 mb-4">
              <span className="w-10 h-10 rounded-full bg-red-50 text-red-500 flex items-center justify-center flex-shrink-0">
                <i className="ri-error-warning-line"></i>
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground-950">Retirer cette archive ?</h3>
                <p className="text-xs text-foreground-500 mt-0.5">
                  « {deleteTarget.title} » quittera les archives. Le document d&apos;origine n&apos;est pas supprimé.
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