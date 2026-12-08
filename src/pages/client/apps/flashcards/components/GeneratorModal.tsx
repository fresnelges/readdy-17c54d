import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { fetchDocuments, type DocDocument } from '@/lib/documents';
import { docHasText, extractDocText } from '@/lib/docText';
import { loadNotesState } from '@/lib/studySources';
import MathText, { inlineHtml } from '@/components/feature/MathText';
import FigureCanvas from '@/components/feature/FigureCanvas';
import { formatClock, parseAiQuiz, buildLocalQuiz, type Quiz } from '@/lib/quizModel';

interface Props {
  userId: number;
  t: (key: string) => string;
  onClose: () => void;
  /** Le quiz est enregistré puis lancé immédiatement. */
  onLaunch: (quiz: Quiz) => void;
  /** Le quiz est enregistré sans être lancé. */
  onSave: (quiz: Quiz) => void;
  /** Onglet ouvert au démarrage. */
  initialTab?: 'notes' | 'doc';
  /** Document importé présélectionné (venant de « Nouveau jeu »). */
  initialDocId?: number | null;
}

interface SourceNote {
  id: string;
  title: string;
  notebook: string;
  notebookId: string;
  subject: string;
  text: string;
}

interface NotebookOption {
  id: string;
  name: string;
  subject: string;
}

/**
 * Création d'un quiz par IA à partir :
 *  • des notes de l'utilisateur (Zifek Notes), ou
 *  • d'un document personnel (Word, Excel, PowerPoint, PDF texte).
 * L'IA renvoie la durée du chrono, la structure d'affichage et les questions.
 */
export default function GeneratorModal({ userId, t, onClose, onLaunch, onSave, initialTab = 'notes', initialDocId = null }: Props) {
  const [tab, setTab] = useState<'notes' | 'doc'>(initialTab);
  const [notes, setNotes] = useState<SourceNote[]>([]);
  const [notebooks, setNotebooks] = useState<NotebookOption[]>([]);
  const [selectedNotebook, setSelectedNotebook] = useState<string>('');
  const [docs, setDocs] = useState<DocDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedNotes, setSelectedNotes] = useState<string[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<number | null>(initialDocId);
  const [generating, setGenerating] = useState(false);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [usedFallback, setUsedFallback] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const state = await loadNotesState(userId);
      if (state) {
        const notebookName = (id: string) => state.notebooks.find((nb) => nb.id === id)?.name || '';
        const notebookSubject = (id: string) => state.notebooks.find((nb) => nb.id === id)?.subject || '';
        setNotebooks(state.notebooks.map((nb) => ({ id: nb.id, name: nb.name, subject: nb.subject || '' })));
        setNotes(
          state.notes
            .filter((note) => note.content.trim().length > 30)
            .map((note) => ({
              id: note.id,
              title: note.title || t('notes.untitled'),
              notebook: notebookName(note.notebookId),
              notebookId: note.notebookId,
              subject: notebookSubject(note.notebookId),
              text: `${note.title}\n${note.content}`,
            })),
        );
      }
      const documents = await fetchDocuments(userId);
      // On garde TOUS les documents importés : un fichier fraîchement importé
      // doit toujours être sélectionnable. Ceux dont le texte est trop court
      // sont simplement signalés, et bloquent la génération avec un message.
      setDocs(documents);
    } catch {
      setError('Impossible de charger vos sources.');
    } finally {
      setLoading(false);
    }
  }, [userId, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const visibleNotes = useMemo(
    () => (selectedNotebook ? notes.filter((note) => note.notebookId === selectedNotebook) : notes),
    [notes, selectedNotebook],
  );

  const pickNotebook = (notebookId: string) => {
    setSelectedNotebook(notebookId);
    setQuiz(null);
    setError(null);
    setUsedFallback(false);
    if (!notebookId) return;
    setSelectedNotes(notes.filter((note) => note.notebookId === notebookId).map((note) => note.id));
  };

  const selectedNotebookOption = notebooks.find((nb) => nb.id === selectedNotebook) || null;

  const { sourceText, currentLabel, currentSubject } = useMemo(() => {
    if (tab === 'notes') {
      const picked = notes.filter((note) => selectedNotes.includes(note.id));
      const notebookName = picked.length > 0 ? picked[0].notebook : '';
      const subject = picked.length > 0 && picked[0].subject ? picked[0].subject : (selectedNotebookOption?.subject || '');
      const label = picked.length === 1
        ? picked[0].title
        : picked.length > 1
          ? (notebookName || `${picked.length} notes`)
          : '';
      return {
        sourceText: picked.map((note) => note.text).join('\n\n').slice(0, 6000),
        currentLabel: label,
        currentSubject: subject || notebookName || 'Mes notes',
      };
    }
    const doc = docs.find((item) => item.id === selectedDoc);
    return {
      sourceText: doc ? extractDocText(doc).slice(0, 6000) : '',
      currentLabel: doc ? doc.name : '',
      currentSubject: 'Document',
    };
  }, [tab, notes, docs, selectedNotes, selectedDoc, selectedNotebookOption]);

  const generate = async () => {
    if (tab === 'doc') {
      const picked = docs.find((item) => item.id === selectedDoc);
      if (!picked) {
        setError('Sélectionnez un document importé dans Zifek Documents.');
        return;
      }
      if (!sourceText.trim()) {
        setError(
          `Le document « ${picked.name} » ne contient pas assez de texte pour créer un quiz. Ouvrez-le dans Zifek Documents, ajoutez du contenu puis enregistrez.`,
        );
        return;
      }
    }
    if (!sourceText.trim()) {
      setError('Choisissez au moins une source avec du contenu.');
      return;
    }
    setGenerating(true);
    setError(null);
    setUsedFallback(false);
    setQuiz(null);

    const labelValue = currentLabel || 'Mes cours';
    const subjectValue = currentSubject || selectedNotebookOption?.name || 'Mes notes';

    const prompt = `SUJET DU QUIZ : ${subjectValue}
TYPE DE SOURCE : ${tab === 'doc' ? 'document personnel' : 'notes de cours de l’élève'}
TITRE DE LA SOURCE : ${labelValue}

CONTENU DU COURS :
---
${sourceText}
---

Construis un quiz d'entraînement sur ce contenu précis. Les questions doivent porter sur les notions réellement présentes (définitions, formules, propriétés, application). Écris toutes les mathématiques en LaTeX. Renseigne durationSeconds selon la difficulté réelle du quiz et, si un schéma aide à comprendre, décris la figure dans le champ "figure". Réponds uniquement par l'objet JSON demandé.`;

    // La passerelle peut couper une requête trop longue : on retente une fois.
    const callQuizAi = async (): Promise<{ reply?: string | null; error?: string } | null> => {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const { data, error: fnError } = await supabase.functions.invoke('zifek-study-ai', {
            body: { mode: 'quiz', message: prompt, subject: subjectValue },
          });
          if (!fnError) return (data as { reply?: string | null; error?: string } | null) || null;
        } catch {
          /* on retente une fois */
        }
        if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 900));
      }
      return null;
    };

    try {
      const payload = await callQuizAi();
      if (!payload?.reply) throw new Error(payload?.error || 'Le service IA n’a pas répondu à temps.');

      const parsed = parseAiQuiz(payload.reply, {
        title: labelValue,
        subject: subjectValue,
        sourceLabel: labelValue,
      });
      if (parsed) {
        setQuiz(parsed);
      } else {
        const fallback = buildLocalQuiz(sourceText, labelValue, subjectValue);
        if (fallback.questions.length === 0) throw new Error('Le contenu est trop court pour créer un quiz.');
        setQuiz(fallback);
        setUsedFallback(true);
      }
    } catch (err: unknown) {
      const fallback = buildLocalQuiz(sourceText, labelValue, subjectValue);
      if (fallback.questions.length > 0) {
        setQuiz(fallback);
        setUsedFallback(true);
        setError(
          err instanceof Error && err.message
            ? `${err.message} Un quiz a été préparé à partir de votre texte : relisez-le avant de le lancer.`
            : 'L’IA n’a pas répondu. Un quiz a été préparé à partir de votre texte.',
        );
      } else {
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Impossible de générer un quiz pour le moment. Réessayez dans un instant.',
        );
      }
    } finally {
      setGenerating(false);
    }
  };

  const removeQuestion = (questionId: string) => {
    setQuiz((prev) => (prev ? { ...prev, questions: prev.questions.filter((item) => item.id !== questionId) } : prev));
  };

  const canLaunch = Boolean(quiz && quiz.questions.length >= 2);

  // Fermer l'aperçu conserve le quiz sur la page (section « Mes quiz »).
  const handleClose = () => {
    if (quiz && quiz.questions.length >= 2) onSave(quiz);
    else onClose();
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-foreground-950/50" onClick={handleClose} aria-hidden="true" />
      <div className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-background-50 p-4 sm:max-w-2xl sm:rounded-2xl sm:p-5">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-accent-100 text-accent-800">
              <i className="ri-sparkling-line"></i>
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold font-heading text-foreground-950">{t('cards.generateTitle')}</h3>
              <p className="text-[11px] text-foreground-500">{t('cards.subtitle')}</p>
            </div>
          </div>
          <button
            onClick={handleClose}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-foreground-500 hover:bg-background-100 cursor-pointer"
            title={t('app.close')}
          >
            <i className="ri-close-line"></i>
          </button>
        </div>

        {!quiz ? (
          <>
            <div className="mb-3 flex w-fit items-center gap-0.5 rounded-full bg-background-100 p-1">
              <button
                onClick={() => {
                  setTab('notes');
                  setQuiz(null);
                }}
                className={`rounded-full px-3 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  tab === 'notes' ? 'bg-background-50 text-foreground-900' : 'text-foreground-500'
                }`}
              >
                <i className="ri-sticky-note-line mr-1"></i>
                {t('cards.sourceNotes')}
              </button>
              <button
                onClick={() => {
                  setTab('doc');
                  setQuiz(null);
                }}
                className={`rounded-full px-3 py-1.5 text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  tab === 'doc' ? 'bg-background-50 text-foreground-900' : 'text-foreground-500'
                }`}
              >
                <i className="ri-file-text-line mr-1"></i>
                {t('cards.sourceDocs')}
              </button>
            </div>

            {loading ? (
              <div className="flex items-center justify-center py-10">
                <i className="ri-loader-4-line animate-spin text-xl text-foreground-400"></i>
              </div>
            ) : tab === 'notes' ? (
              <div className="space-y-2">
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                    {t('notes.carnet') || 'Carnet'} — matière du quiz
                  </label>
                  <div className="grid max-h-44 grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => pickNotebook('')}
                      className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                        !selectedNotebook
                          ? 'border-accent-400 bg-accent-50/70'
                          : 'border-background-200/60 bg-background-50 hover:bg-background-100/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-background-200/70 text-foreground-700">
                          <i className="ri-stack-line text-sm"></i>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-semibold text-foreground-900">
                            Tous mes carnets
                          </span>
                          <span className="block text-[10px] text-foreground-500">
                            {notes.length} note(s) exploitable(s)
                          </span>
                        </span>
                        {!selectedNotebook && <i className="ri-checkbox-circle-fill text-sm text-accent-600"></i>}
                      </div>
                    </button>

                    {notebooks.map((notebook) => {
                      const active = notebook.id === selectedNotebook;
                      const count = notes.filter((note) => note.notebookId === notebook.id).length;
                      return (
                        <button
                          key={notebook.id}
                          type="button"
                          onClick={() => pickNotebook(notebook.id)}
                          className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                            active
                              ? 'border-accent-400 bg-accent-50/70'
                              : 'border-background-200/60 bg-background-50 hover:bg-background-100/60'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-secondary-100 text-secondary-900">
                              <i className="ri-book-2-line text-sm"></i>
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-[11px] font-semibold text-foreground-900">
                                {notebook.name}
                              </span>
                              <span className="block truncate text-[10px] text-foreground-500">
                                {notebook.subject || 'Sans matière'} · {count} note(s)
                              </span>
                            </span>
                            {active && <i className="ri-checkbox-circle-fill text-sm text-accent-600"></i>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[10px] text-foreground-400">
                    Choisissez un carnet : toutes ses notes serviront à construire le quiz. Vous pouvez ensuite
                    décocher certaines notes.
                  </p>
                </div>

                <div className="max-h-44 divide-y divide-background-200/40 overflow-y-auto rounded-lg border border-background-200/60">
                  {visibleNotes.length === 0 && (
                    <p className="px-3 py-4 text-[11px] text-foreground-400">
                      Aucune note exploitable dans ce carnet. Créez des notes dans Zifek Notes.
                    </p>
                  )}
                  {visibleNotes.map((note) => (
                    <label
                      key={note.id}
                      className={`flex cursor-pointer items-start gap-2 px-3 py-2.5 ${
                        selectedNotes.includes(note.id) ? 'bg-accent-50/70' : 'hover:bg-background-100/60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={selectedNotes.includes(note.id)}
                        onChange={() =>
                          setSelectedNotes((prev) =>
                            prev.includes(note.id) ? prev.filter((value) => value !== note.id) : [...prev, note.id],
                          )
                        }
                        className="mt-0.5 h-3.5 w-3.5 cursor-pointer accent-accent-600"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[11px] font-medium text-foreground-800">{note.title}</span>
                        <span className="block truncate text-[10px] text-foreground-400">{note.notebook}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ) : (
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                    Documents importés — {docs.length}
                  </p>
                  <button
                    type="button"
                    onClick={() => void load()}
                    className="inline-flex items-center gap-1 rounded-full bg-background-100 px-2.5 py-1 text-[10px] font-semibold text-foreground-600 whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                    title="Recharger la liste des documents"
                  >
                    <i className="ri-refresh-line"></i>
                    Actualiser
                  </button>
                </div>
                <div className="max-h-56 divide-y divide-background-200/40 overflow-y-auto rounded-lg border border-background-200/60">
                  {docs.length === 0 && (
                    <p className="px-3 py-4 text-[11px] text-foreground-400">
                      Aucun document importé. Importez un fichier Word, Excel, PowerPoint ou PDF dans Zifek Documents.
                    </p>
                  )}
                  {docs.map((doc) => {
                    const usable = docHasText(doc);
                    return (
                      <label
                        key={doc.id}
                        className={`flex cursor-pointer items-center gap-2 px-3 py-2.5 ${
                          selectedDoc === doc.id ? 'bg-accent-50/70' : 'hover:bg-background-100/60'
                        }`}
                      >
                        <input
                          type="radio"
                          name="doc-source"
                          checked={selectedDoc === doc.id}
                          onChange={() => setSelectedDoc(doc.id)}
                          className="h-3.5 w-3.5 cursor-pointer accent-accent-600"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-medium text-foreground-800">{doc.name}</span>
                          <span className="block text-[10px] uppercase text-foreground-400">
                            {doc.doc_type}
                            {!usable && (
                              <span className="ml-1.5 rounded-full bg-accent-100 px-1.5 py-0.5 text-[9px] font-bold normal-case tracking-normal text-accent-900">
                                texte insuffisant
                              </span>
                            )}
                          </span>
                        </span>
                        <i className="ri-file-text-line text-sm text-foreground-400"></i>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {error && (
              <p className="mt-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
                {error}
              </p>
            )}

            <div className="mt-4 flex items-center gap-2">
              <button
                onClick={onClose}
                className="rounded-full px-4 py-2.5 text-xs font-medium text-foreground-600 whitespace-nowrap cursor-pointer hover:bg-background-100"
              >
                {t('app.cancel')}
              </button>
              <div className="flex-1"></div>
              <button
                onClick={generate}
                disabled={generating || !sourceText.trim()}
                className="flex items-center gap-2 rounded-full bg-foreground-950 px-4 py-2.5 text-xs font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-foreground-800 disabled:opacity-50"
              >
                {generating ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-sparkling-line"></i>}
                {generating ? t('quiz.generating') : t('cards.generate')}
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Aperçu du quiz construit par l'IA */}
            <div className="rounded-xl border border-background-200/60 bg-background-50 p-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-accent-700">
                    {quiz.subject}
                  </p>
                  <h4 className="truncate text-base font-bold font-heading text-foreground-950">{quiz.title}</h4>
                  <p className="mt-0.5 text-[11px] text-foreground-500">
                    {quiz.questions.length} {t('quiz.questions')} · {quiz.difficulty}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="flex items-center gap-1 rounded-full bg-secondary-100 px-2.5 py-1 text-[11px] font-bold text-secondary-900">
                    <i className="ri-timer-line"></i>
                    {formatClock(quiz.durationSeconds)}
                  </span>
                  <span className="flex items-center gap-1 rounded-full bg-background-100 px-2.5 py-1 text-[11px] font-medium text-foreground-600">
                    <i className="ri-layout-masonry-line"></i>
                    {quiz.layout.style === 'focus'
                      ? 'Focus maths'
                      : quiz.layout.style === 'panel'
                        ? 'Panneau latéral'
                        : 'Cartes ludiques'}
                  </span>
                </div>
              </div>

              <div className="mt-2.5 divide-y divide-background-200/40 rounded-lg border border-background-200/50">
                {quiz.questions.map((item, position) => (
                  <div key={item.id} className="relative px-3 py-2.5">
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-background-100 text-[10px] font-bold text-foreground-600">
                        {position + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <MathText content={item.prompt} className="[&_p]:text-[12px] [&_p]:font-medium" />
                        {item.figure ? <FigureCanvas figure={item.figure} className="my-2" /> : null}
                        <div className="mt-1.5 space-y-1">
                          {item.type === 'numeric' ? (
                            <p className="text-[11px] text-accent-800">
                              <i className="ri-check-line"></i> {item.correctValue}
                            </p>
                          ) : (
                            item.options.map((option, optionIndex) => (
                              <div
                                key={optionIndex}
                                className={`text-[11px] ${
                                  optionIndex === item.correctIndex
                                    ? 'font-semibold text-accent-800'
                                    : 'text-foreground-500'
                                }`}
                              >
                                <span className="mr-1 font-bold">{String.fromCharCode(65 + optionIndex)}.</span>
                                <span dangerouslySetInnerHTML={{ __html: inlineHtml(option) }} />
                              </div>
                            ))
                          )}
                        </div>
                        {item.explanation ? (
                          <p className="mt-1 text-[10px] text-foreground-400">{item.explanation}</p>
                        ) : null}
                      </div>
                      <button
                        onClick={() => removeQuestion(item.id)}
                        className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-foreground-300 cursor-pointer hover:text-red-600"
                        title={t('app.delete')}
                      >
                        <i className="ri-close-line text-[11px]"></i>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {usedFallback && (
              <p className="mt-2 rounded-md bg-accent-100/70 px-3 py-2 text-[11px] text-accent-900">
                Quiz préparé localement à partir de votre texte (l’IA n’a pas répondu). Relisez les questions avant de
                le lancer.
              </p>
            )}
            {error && (
              <p className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11px] text-red-700">
                {error}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                onClick={() => {
                  setQuiz(null);
                  setError(null);
                  setUsedFallback(false);
                }}
                className="rounded-full px-3 py-2 text-xs font-medium text-foreground-600 whitespace-nowrap cursor-pointer hover:bg-background-100"
              >
                <i className="ri-arrow-left-line mr-1"></i>
                Changer de source
              </button>
              <button
                onClick={generate}
                disabled={generating}
                className="rounded-full bg-background-100 px-3.5 py-2 text-xs font-semibold text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-200/70 disabled:opacity-50"
              >
                <i className="ri-refresh-line mr-1"></i>
                Régénérer
              </button>
              <div className="flex-1"></div>
              <button
                onClick={() => quiz && onSave(quiz)}
                disabled={!canLaunch}
                className="rounded-full border border-background-300/70 px-3.5 py-2 text-xs font-semibold text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-100 disabled:opacity-40"
              >
                {t('quiz.save')}
              </button>
              <button
                onClick={() => quiz && onLaunch(quiz)}
                disabled={!canLaunch}
                className="flex items-center gap-1.5 rounded-full bg-accent-500 px-4 py-2.5 text-xs font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-accent-600 disabled:opacity-40"
              >
                <i className="ri-play-fill"></i>
                {t('quiz.launch')}
              </button>
            </div>
            {quiz.questions.length < 2 && (
              <p className="mt-2 text-[11px] text-red-600">
                Il faut au moins 2 questions pour lancer le quiz. Régénérez à partir d’une source plus riche.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}