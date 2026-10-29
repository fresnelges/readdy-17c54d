import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import AppShell from '@/pages/client/apps/components/AppShell';
import { useAppData, localId, localSet, formatDateTime, downloadTextFile } from '@/lib/appStorage';
import {
  NOTES_SEED,
  createNote,
  createNotebook,
  summarizeNotes,
  splitSentences,
  type Note,
  type NotesState,
} from './notesUtils';

export default function ZifekNotesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const storage = useAppData<NotesState>('client_notes', NOTES_SEED, {
    scope: 'user',
    userId: user?.id,
  });
  const { data, setData, ready } = storage;

  const [activeNotebookId, setActiveNotebookId] = useState<string>('');
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [onlyFlagged, setOnlyFlagged] = useState<'all' | 'favorite' | 'important' | 'review'>('all');
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedNoteIds, setSelectedNoteIds] = useState<string[]>([]);
  const [showNotebookForm, setShowNotebookForm] = useState(false);
  const [nbName, setNbName] = useState('');
  const [nbYear, setNbYear] = useState('2026–2027');
  const [nbSemester, setNbSemester] = useState('Semestre 1');
  const [nbSubject, setNbSubject] = useState('');
  const [aiPanel, setAiPanel] = useState<{ title: string; points: string[] } | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [showVersions, setShowVersions] = useState(false);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!activeNotebookId && data.notebooks.length > 0) {
      setActiveNotebookId(data.notebooks[0].id);
    }
  }, [data.notebooks, activeNotebookId]);

  const activeNote = useMemo(
    () => data.notes.find((n) => n.id === activeNoteId) || null,
    [data.notes, activeNoteId],
  );

  useEffect(() => {
    if (!activeNote) {
      setDraftTitle('');
      setDraftContent('');
      return;
    }
    setDraftTitle(activeNote.title);
    setDraftContent(activeNote.content);
    setShowVersions(false);
  }, [activeNote?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sauvegarde automatique (locale immédiate, distante après 800 ms d'inactivité).
  useEffect(() => {
    if (!activeNote) return;
    if (draftTitle === activeNote.title && draftContent === activeNote.content) return;
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      setData((prev) => ({
        ...prev,
        notes: prev.notes.map((note) =>
          note.id === activeNote.id
            ? { ...note, title: draftTitle || 'Sans titre', content: draftContent, updatedAt: new Date().toISOString() }
            : note,
        ),
      }));
    }, 800);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [draftTitle, draftContent, activeNote, setData]);

  const notebooks = data.notebooks;
  const activeNotebook = notebooks.find((nb) => nb.id === activeNotebookId);

  const notesOfNotebook = useMemo(() => {
    let list = data.notes.filter((note) => note.notebookId === activeNotebookId);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter((note) => note.title.toLowerCase().includes(q) || note.content.toLowerCase().includes(q));
    }
    if (onlyFlagged === 'favorite') list = list.filter((note) => note.favorite);
    if (onlyFlagged === 'important') list = list.filter((note) => note.important);
    if (onlyFlagged === 'review') list = list.filter((note) => note.toReview);
    return [...list].sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [data.notes, activeNotebookId, search, onlyFlagged]);

  const addNotebook = () => {
    if (!nbName.trim()) return;
    const notebook = createNotebook(nbName.trim(), nbYear.trim(), nbSemester.trim(), nbSubject.trim() || nbName.trim());
    setData((prev) => ({ ...prev, notebooks: [...prev.notebooks, notebook] }));
    setActiveNotebookId(notebook.id);
    setNbName('');
    setNbSubject('');
    setShowNotebookForm(false);
  };

  const removeNotebook = (id: string) => {
    if (!window.confirm('Supprimer ce carnet et toutes ses notes ?')) return;
    setData((prev) => ({
      notebooks: prev.notebooks.filter((nb) => nb.id !== id),
      notes: prev.notes.filter((note) => note.notebookId !== id),
    }));
    if (activeNotebookId === id) setActiveNotebookId('');
    if (activeNote?.notebookId === id) setActiveNoteId(null);
  };

  const addNote = () => {
    if (!activeNotebookId) return;
    const note = createNote(activeNotebookId);
    setData((prev) => ({ ...prev, notes: [note, ...prev.notes] }));
    setActiveNoteId(note.id);
  };

  const updateNote = (patch: Partial<Note>) => {
    if (!activeNote) return;
    setData((prev) => ({
      ...prev,
      notes: prev.notes.map((note) =>
        note.id === activeNote.id ? { ...note, ...patch, updatedAt: new Date().toISOString() } : note,
      ),
    }));
  };

  const duplicateNote = (note: Note) => {
    const copy: Note = {
      ...note,
      id: localId('note'),
      title: `${note.title} (copie)`,
      updatedAt: new Date().toISOString(),
      versions: [],
    };
    setData((prev) => ({ ...prev, notes: [copy, ...prev.notes] }));
    setActiveNoteId(copy.id);
  };

  const deleteNote = (note: Note) => {
    if (!window.confirm(`Supprimer la note « ${note.title} » ?`)) return;
    setData((prev) => ({ ...prev, notes: prev.notes.filter((n) => n.id !== note.id) }));
    if (activeNoteId === note.id) setActiveNoteId(null);
  };

  const saveVersion = () => {
    if (!activeNote) return;
    const version = { at: new Date().toISOString(), content: activeNote.content };
    updateNote({ versions: [version, ...(activeNote.versions || [])].slice(0, 10) });
  };

  const restoreVersion = (content: string) => {
    setDraftContent(content);
    updateNote({ content });
  };

  const exportNote = (note: Note) => {
    downloadTextFile(
      `${note.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'note'}.md`,
      `# ${note.title}\n\n${note.content}\n`,
      'text/markdown;charset=utf-8',
    );
  };

  const runAiSummary = (notes: Note[]) => {
    const points = summarizeNotes(notes);
    setAiPanel({
      title: notes.length === 1 ? notes[0].title : `Synthèse de ${notes.length} notes`,
      points: points.length > 0 ? points : ["Ces notes ne contiennent pas encore assez de texte pour générer un résumé."],
    });
  };

  const prepareQuiz = () => {
    const notes = data.notes.filter((note) => selectedNoteIds.includes(note.id));
    if (notes.length === 0) return;
    const cards = notes.flatMap((note) =>
      splitSentences(note.content)
        .slice(0, 6)
        .map((sentence) => ({ question: `Que retenir de : ${note.title} ?`, answer: sentence })),
    );
    void localSet(`user::${user?.id}::quiz_import`, {
      name: `Révision — ${notes[0].title}`,
      cards,
      createdAt: new Date().toISOString(),
    });
    navigate('/mon-compte/apps/zifek-flashcards');
  };

  const toggleSelected = (id: string) => {
    setSelectedNoteIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <AppShell
      slug="zifek-notes"
      sync={{
        offline: storage.offline,
        syncing: storage.syncing,
        pending: storage.pending,
        syncError: storage.syncError,
        onSync: storage.forceSync,
      }}
      headerExtra={
        <button
          onClick={() => {
            setSelectionMode((v) => !v);
            setSelectedNoteIds([]);
          }}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
            selectionMode ? 'bg-foreground-950 text-background-50' : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
          }`}
        >
          <i className="ri-checkbox-multiple-line"></i>
          Sélection IA
        </button>
      }
    >
      {!ready ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-foreground-400"></i>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[230px_290px_1fr] gap-4 items-start">
          {/* Carnets */}
          <aside className="bg-background-50 border border-background-200/50 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-3 border-b border-background-200/50">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Carnets</span>
              <button
                onClick={() => setShowNotebookForm((v) => !v)}
                className="w-7 h-7 rounded-full bg-background-100 text-foreground-600 hover:bg-background-200/70 flex items-center justify-center cursor-pointer"
                title="Nouveau carnet"
              >
                <i className="ri-add-line text-sm"></i>
              </button>
            </div>

            {showNotebookForm && (
              <div className="p-3 border-b border-background-200/50 space-y-2 bg-background-100/40">
                <input
                  value={nbName}
                  onChange={(e) => setNbName(e.target.value)}
                  placeholder="Nom du carnet"
                  className="w-full px-2.5 py-2 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-900 focus:outline-none focus:border-foreground-300"
                />
                <input
                  value={nbSubject}
                  onChange={(e) => setNbSubject(e.target.value)}
                  placeholder="Matière"
                  className="w-full px-2.5 py-2 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-900 focus:outline-none focus:border-foreground-300"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={nbYear}
                    onChange={(e) => setNbYear(e.target.value)}
                    placeholder="Année"
                    className="w-full px-2.5 py-2 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-900 focus:outline-none focus:border-foreground-300"
                  />
                  <select
                    value={nbSemester}
                    onChange={(e) => setNbSemester(e.target.value)}
                    className="w-full px-2 py-2 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-900 focus:outline-none focus:border-foreground-300 cursor-pointer"
                  >
                    <option>Semestre 1</option>
                    <option>Semestre 2</option>
                    <option>Année complète</option>
                  </select>
                </div>
                <button
                  onClick={addNotebook}
                  className="w-full px-3 py-2 rounded-md bg-foreground-950 text-background-50 text-xs font-medium cursor-pointer hover:bg-foreground-800"
                >
                  Créer le carnet
                </button>
              </div>
            )}

            <div className="max-h-[520px] overflow-y-auto p-2 space-y-1">
              {notebooks.length === 0 && (
                <p className="text-xs text-foreground-400 px-2 py-4">Aucun carnet. Créez-en un pour commencer.</p>
              )}
              {notebooks.map((nb) => {
                const count = data.notes.filter((note) => note.notebookId === nb.id).length;
                return (
                  <div
                    key={nb.id}
                    className={`group flex items-start gap-2 px-2.5 py-2 rounded-lg cursor-pointer transition-colors ${
                      activeNotebookId === nb.id ? 'bg-secondary-100/80 text-secondary-900' : 'hover:bg-background-100 text-foreground-700'
                    }`}
                    onClick={() => {
                      setActiveNotebookId(nb.id);
                      setActiveNoteId(null);
                    }}
                  >
                    <i className="ri-book-2-line text-sm mt-0.5 flex-shrink-0"></i>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold truncate">{nb.name}</p>
                      <p className="text-[10px] text-foreground-500 truncate">
                        {nb.year} · {nb.semester} · {count} note{count !== 1 ? 's' : ''}
                      </p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        removeNotebook(nb.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded flex items-center justify-center text-foreground-400 hover:text-red-600 cursor-pointer"
                      title="Supprimer le carnet"
                    >
                      <i className="ri-delete-bin-line text-[11px]"></i>
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="border-t border-background-200/50 p-3">
              <p className="text-[10px] text-foreground-400 leading-relaxed">
                <i className="ri-hard-drive-3-line mr-1"></i>
                Vos notes sont enregistrées sur cet appareil et synchronisées automatiquement.
              </p>
            </div>
          </aside>

          {/* Liste des notes */}
          <section className="bg-background-50 border border-background-200/50 rounded-xl overflow-hidden">
            <div className="px-3.5 py-3 border-b border-background-200/50">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500 truncate">
                  {activeNotebook ? activeNotebook.subject : 'Notes'}
                </span>
                <button
                  onClick={addNote}
                  disabled={!activeNotebookId}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-foreground-950 text-background-50 text-[11px] font-medium whitespace-nowrap cursor-pointer hover:bg-foreground-800 disabled:opacity-40"
                >
                  <i className="ri-add-line"></i>
                  Note
                </button>
              </div>
              <div className="relative mb-2">
                <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-foreground-400 text-xs"></i>
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Rechercher..."
                  className="w-full pl-8 pr-2.5 py-2 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-900 focus:outline-none focus:border-foreground-300"
                />
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {[
                  { key: 'all', label: 'Toutes' },
                  { key: 'favorite', label: 'Favoris' },
                  { key: 'important', label: 'Importantes' },
                  { key: 'review', label: 'À réviser' },
                ].map((filter) => (
                  <button
                    key={filter.key}
                    onClick={() => setOnlyFlagged(filter.key as typeof onlyFlagged)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      onlyFlagged === filter.key
                        ? 'bg-foreground-950 text-background-50'
                        : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                    }`}
                  >
                    {filter.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-[460px] overflow-y-auto">
              {notesOfNotebook.length === 0 ? (
                <p className="text-xs text-foreground-400 px-3.5 py-6 text-center">
                  {activeNotebookId ? 'Aucune note ici. Créez votre première note.' : 'Sélectionnez un carnet.'}
                </p>
              ) : (
                notesOfNotebook.map((note) => (
                  <div
                    key={note.id}
                    onClick={() => (selectionMode ? toggleSelected(note.id) : setActiveNoteId(note.id))}
                    className={`px-3.5 py-3 border-b border-background-200/40 cursor-pointer transition-colors ${
                      activeNoteId === note.id && !selectionMode ? 'bg-background-100/70' : 'hover:bg-background-100/40'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {selectionMode && (
                        <input
                          type="checkbox"
                          checked={selectedNoteIds.includes(note.id)}
                          onChange={() => toggleSelected(note.id)}
                          onClick={(e) => e.stopPropagation()}
                          className="mt-1 w-3.5 h-3.5 accent-primary-600 cursor-pointer"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-semibold text-foreground-900 truncate flex-1">{note.title}</p>
                          {note.favorite && <i className="ri-star-fill text-[10px] text-accent-500"></i>}
                          {note.important && <i className="ri-error-warning-fill text-[10px] text-primary-600"></i>}
                        </div>
                        <p className="text-[11px] text-foreground-500 line-clamp-2 mt-0.5">{note.content || 'Note vide'}</p>
                        <p className="text-[10px] text-foreground-400 mt-1">{formatDateTime(note.updatedAt)}</p>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {selectionMode && (
              <div className="p-3 border-t border-background-200/50 flex items-center gap-2">
                <span className="text-[11px] text-foreground-500 flex-1">{selectedNoteIds.length} sélectionnée(s)</span>
                <button
                  onClick={() => runAiSummary(data.notes.filter((n) => selectedNoteIds.includes(n.id)))}
                  disabled={selectedNoteIds.length === 0}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-accent-500 text-background-50 text-[11px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  <i className="ri-sparkling-line"></i>
                  Résumer
                </button>
                <button
                  onClick={prepareQuiz}
                  disabled={selectedNoteIds.length === 0}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-medium whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  <i className="ri-stack-line"></i>
                  Quiz
                </button>
              </div>
            )}
          </section>

          {/* Éditeur */}
          <section className="bg-background-50 border border-background-200/50 rounded-xl min-h-[520px] flex flex-col">
            {activeNote ? (
              <>
                <div className="flex flex-wrap items-center gap-1.5 px-3.5 py-2.5 border-b border-background-200/50">
                  <button
                    onClick={() => updateNote({ favorite: !activeNote.favorite })}
                    className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                      activeNote.favorite ? 'bg-accent-100 text-accent-700' : 'text-foreground-400 hover:bg-background-100'
                    }`}
                    title="Favori"
                  >
                    <i className="ri-star-line text-sm"></i>
                  </button>
                  <button
                    onClick={() => updateNote({ important: !activeNote.important })}
                    className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                      activeNote.important ? 'bg-primary-100 text-primary-700' : 'text-foreground-400 hover:bg-background-100'
                    }`}
                    title="Important"
                  >
                    <i className="ri-error-warning-line text-sm"></i>
                  </button>
                  <button
                    onClick={() => updateNote({ toReview: !activeNote.toReview })}
                    className={`w-8 h-8 rounded-full flex items-center justify-center cursor-pointer transition-colors ${
                      activeNote.toReview ? 'bg-secondary-100 text-secondary-900' : 'text-foreground-400 hover:bg-background-100'
                    }`}
                    title="À réviser"
                  >
                    <i className="ri-refresh-line text-sm"></i>
                  </button>
                  <span className="w-px h-5 bg-background-200/70 mx-1"></span>
                  <button
                    onClick={() => runAiSummary([activeNote])}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-medium whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                  >
                    <i className="ri-sparkling-line"></i>
                    Interroger l'IA
                  </button>
                  <button
                    onClick={() => duplicateNote(activeNote)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-400 hover:bg-background-100 cursor-pointer"
                    title="Dupliquer"
                  >
                    <i className="ri-file-copy-line text-sm"></i>
                  </button>
                  <button
                    onClick={() => exportNote(activeNote)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-400 hover:bg-background-100 cursor-pointer"
                    title="Exporter en Markdown"
                  >
                    <i className="ri-download-2-line text-sm"></i>
                  </button>
                  <button
                    onClick={() => setShowVersions((v) => !v)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-400 hover:bg-background-100 cursor-pointer"
                    title="Historique des versions"
                  >
                    <i className="ri-history-line text-sm"></i>
                  </button>
                  <button
                    onClick={() => deleteNote(activeNote)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-400 hover:text-red-600 hover:bg-red-50 cursor-pointer ml-auto"
                    title="Supprimer"
                  >
                    <i className="ri-delete-bin-line text-sm"></i>
                  </button>
                </div>

                {showVersions && (
                  <div className="px-3.5 py-3 border-b border-background-200/50 bg-background-100/40">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[11px] font-semibold text-foreground-700">Versions enregistrées</span>
                      <button
                        onClick={saveVersion}
                        className="px-2.5 py-1 rounded-full bg-background-50 border border-background-200/70 text-[10px] font-medium text-foreground-700 cursor-pointer"
                      >
                        Enregistrer la version actuelle
                      </button>
                    </div>
                    {(activeNote.versions || []).length === 0 ? (
                      <p className="text-[11px] text-foreground-400">Aucune version pour le moment.</p>
                    ) : (
                      <ul className="space-y-1 max-h-32 overflow-y-auto">
                        {activeNote.versions.map((version) => (
                          <li key={version.at} className="flex items-center gap-2 text-[11px]">
                            <span className="text-foreground-500 flex-1">{formatDateTime(version.at)}</span>
                            <button
                              onClick={() => restoreVersion(version.content)}
                              className="text-primary-700 font-medium cursor-pointer whitespace-nowrap"
                            >
                              Restaurer
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <input
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="Titre de la note"
                  className="w-full px-4 pt-4 pb-2 bg-transparent text-lg font-bold font-heading text-foreground-950 placeholder:text-foreground-300 focus:outline-none"
                />
                <textarea
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  placeholder="Commencez à écrire votre cours..."
                  className="flex-1 w-full px-4 pb-4 bg-transparent text-sm leading-relaxed text-foreground-700 placeholder:text-foreground-300 focus:outline-none resize-none min-h-[320px]"
                />
                <div className="px-4 py-2 border-t border-background-200/50 flex items-center justify-between text-[10px] text-foreground-400">
                  <span>{draftContent.trim().split(/\s+/).filter(Boolean).length} mots</span>
                  <span>Enregistrement automatique</span>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center flex-1 text-center px-6 py-16">
                <div className="w-14 h-14 rounded-2xl bg-background-100 flex items-center justify-center mb-4">
                  <i className="ri-sticky-note-line text-xl text-foreground-500"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-800">Sélectionnez une note</h3>
                <p className="text-xs text-foreground-400 mt-1 max-w-xs">
                  Ou créez-en une nouvelle dans le carnet « {activeNotebook?.name || '—'} ».
                </p>
                <button
                  onClick={addNote}
                  disabled={!activeNotebookId}
                  className="mt-4 px-4 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  Nouvelle note
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {aiPanel && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-foreground-950/45" onClick={() => setAiPanel(null)} aria-hidden="true" />
          <div className="relative w-full max-w-lg bg-background-50 rounded-xl p-5 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-accent-100 text-accent-800 flex items-center justify-center">
                  <i className="ri-sparkling-line text-sm"></i>
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-foreground-950">Résumé de révision</h3>
                  <p className="text-[11px] text-foreground-500">{aiPanel.title}</p>
                </div>
              </div>
              <button
                onClick={() => setAiPanel(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-500 hover:bg-background-100 cursor-pointer"
                title="Fermer"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>
            <ul className="space-y-2">
              {aiPanel.points.map((point, index) => (
                <li key={index} className="flex items-start gap-2 text-sm text-foreground-700 leading-relaxed">
                  <span className="w-5 h-5 rounded-full bg-background-100 text-[10px] font-bold text-foreground-600 flex items-center justify-center flex-shrink-0 mt-0.5">
                    {index + 1}
                  </span>
                  {point}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[11px] text-foreground-400 leading-relaxed">
              <i className="ri-information-line mr-1"></i>
              Résumé calculé à partir du texte de vos notes sélectionnées. Aucune donnée n'est envoyée à un service externe.
            </p>
            <div className="flex items-center justify-end gap-2 mt-4">
              <button
                onClick={() => {
                  const notes = data.notes.filter((note) => selectedNoteIds.includes(note.id));
                  if (notes.length > 0) prepareQuiz();
                  setAiPanel(null);
                }}
                className="px-4 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                Créer un quiz
              </button>
              <button
                onClick={() => setAiPanel(null)}
                className="px-4 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-medium whitespace-nowrap cursor-pointer"
              >
                Terminer
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}