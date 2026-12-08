import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useAppsT } from '@/lib/appsI18n';
import AppShell from '@/pages/client/apps/components/AppShell';
import { localGet, localSet, localId, useAppData } from '@/lib/appStorage';
import { loadNotesState } from '@/lib/studySources';
import { fetchDocumentsLite, type DocDocument } from '@/lib/documents';
import type { Notebook } from '@/pages/client/apps/notes/notesUtils';
import DeckCard from './components/DeckCard';
import GeneratorModal from './components/GeneratorModal';
import QuizRunner from './components/QuizRunner';
import QuizShareModal from './components/QuizShareModal';
import QuizResultsPanel from './components/QuizResultsPanel';
import SubjectProgress from './components/SubjectProgress';
import {
  EMPTY_CARDS_STATE,
  INTERVALS,
  levelFromXp,
  makeCard,
  nextStreak,
  todayIso,
  type Deck,
  type FlashcardsState,
} from './types';
import { buildTargetedQuiz, formatClock, quizFromDeck, subjectIcon, type Quiz, type QuizAttemptResult } from '@/lib/quizModel';
import { loadQuizParticipantCounts, loadQuizzesRemote, saveAttemptRemote, saveQuizRemote } from '@/lib/quizStore';
import { exportQuizToPdf } from '@/lib/quizPdf';
import { findQuizById } from '@/lib/publicQuiz';

const STORAGE_KEY = 'client_flashcards_v2';

export default function ZifekFlashcardsPage() {
  const { user } = useAuth();
  const { t, isRtl } = useAppsT();
  const storage = useAppData<FlashcardsState>(STORAGE_KEY, EMPTY_CARDS_STATE, { scope: 'user', userId: user?.id });
  const { data, setData, ready } = storage;

  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [activeQuiz, setActiveQuiz] = useState<Quiz | null>(null);
  const [mode, setMode] = useState<'home' | 'deck' | 'quiz'>('home');
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [creatingDeck, setCreatingDeck] = useState(false);
  const [creatingCard, setCreatingCard] = useState(false);
  const [generatorOpen, setGeneratorOpen] = useState(false);
  // Source à ouvrir dans le générateur : notes, ou document importé.
  const [generatorSource, setGeneratorSource] = useState<{ tab: 'notes' | 'doc'; docId: number | null }>({
    tab: 'notes',
    docId: null,
  });
  // Documents importés dans Zifek Documents, utilisables pour un quiz.
  const [libraryDocs, setLibraryDocs] = useState<DocDocument[]>([]);
  const [libraryDocsLoading, setLibraryDocsLoading] = useState(false);
  const [selectedDocForDeck, setSelectedDocForDeck] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [deckDraft, setDeckDraft] = useState({ name: '', subject: '', chapter: '' });
  const [cardDraft, setCardDraft] = useState({ question: '', answer: '', explanation: '' });
  // Carnets de Zifek Notes : la matière d'un nouveau jeu vient d'ici.
  const [notebooks, setNotebooks] = useState<Notebook[]>([]);
  const [notebooksLoading, setNotebooksLoading] = useState(false);
  const [selectedNotebookId, setSelectedNotebookId] = useState('');
  // Quiz ouvert depuis un lien partagé (/quiz/<utilisateur>/<id>).
  const [searchParams, setSearchParams] = useSearchParams();
  const [shareQuiz, setShareQuiz] = useState<Quiz | null>(null);
  const [resultsQuiz, setResultsQuiz] = useState<Quiz | null>(null);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [participantCounts, setParticipantCounts] = useState<Record<string, { attempts: number; participants: number }>>({});

  const activeDeck = data.decks.find((deck) => deck.id === activeDeckId) || null;
  const quizzes = data.quizzes || [];
  const level = levelFromXp(data.xp);
  const totalCards = data.decks.reduce((sum, deck) => sum + deck.cards.length, 0);
  const dueTotal = data.decks.reduce(
    (sum, deck) => sum + deck.cards.filter((card) => card.nextReview <= todayIso()).length,
    0,
  );
  const accuracy = useMemo(() => {
    const totals = data.results.reduce(
      (acc, result) => ({ score: acc.score + result.score, total: acc.total + result.total }),
      { score: 0, total: 0 },
    );
    return totals.total > 0 ? Math.round((totals.score / totals.total) * 100) : 0;
  }, [data.results]);

  // Nombre de personnes ayant répondu à chaque quiz (calcul backend).
  const quizIdsKey = useMemo(() => quizzes.map((quiz) => quiz.id).sort().join('|'), [quizzes]);
  useEffect(() => {
    if (!ready || !user || !quizIdsKey) return undefined;
    let cancelled = false;
    loadQuizParticipantCounts(user.id)
      .then((counts) => {
        if (!cancelled) setParticipantCounts(counts);
      })
      .catch(() => {
        /* compteurs non bloquants */
      });
    return () => {
      cancelled = true;
    };
  }, [ready, user, quizIdsKey]);

  // Brouillon de quiz préparé depuis Zifek Notes (ou Study AI).
  useEffect(() => {
    if (!ready || !user) return;
    const pull = async () => {
      const pending = await localGet<{ name: string; cards: { question: string; answer: string }[] }>(
        `user::${user.id}::quiz_import`,
      );
      if (!pending || !pending.cards?.length) return;
      const deck: Deck = {
        id: localId('deck'),
        name: pending.name || 'Nouveau jeu',
        subject: 'Depuis mes notes',
        chapter: 'Brouillon à valider',
        origin: 'notes',
        cards: pending.cards.map((card) => makeCard(card.question, card.answer)),
      };
      setData((prev) => ({ ...prev, decks: [deck, ...prev.decks] }));
      await localSet(`user::${user.id}::quiz_import`, null);
      setNotice(`${deck.cards.length} carte(s) importée(s) depuis vos notes. Vérifiez-les avant de réviser.`);
    };
    pull();
  }, [ready, user, setData]);

  const selectedNotebook = useMemo(
    () => notebooks.find((nb) => nb.id === selectedNotebookId) || null,
    [notebooks, selectedNotebookId],
  );

  // ── Quiz reçu par lien (membre connecté) ─────────────────────
  // Le lien public redirige ici quand la session Zifek est ouverte :
  // le quiz s'ouvre directement, sans repasser par la page publique.
  useEffect(() => {
    if (!ready || !user) return;
    const sharedId = (searchParams.get('quiz') || '').trim();
    if (!sharedId) return;
    let cancelled = false;
    setSharedLoading(true);
    findQuizById(sharedId)
      .then((found) => {
        if (cancelled) return;
        if (found) {
          setActiveDeckId(null);
          setActiveQuiz(found);
          setMode('quiz');
          setNotice(`Quiz partagé « ${found.title} » · ${found.questions.length} questions.`);
        } else {
          setNotice('Ce quiz partagé est introuvable ou a été supprimé.');
        }
        const next = new URLSearchParams(searchParams);
        next.delete('quiz');
        next.delete('u');
        next.delete('start');
        setSearchParams(next, { replace: true });
      })
      .finally(() => {
        if (!cancelled) setSharedLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, user, searchParams, setSearchParams]);

  // Récupération des quiz enregistrés dans le Backend (autre appareil,
  // autre navigateur). On complète la liste locale sans rien écraser.
  useEffect(() => {
    if (!ready || !user) return undefined;
    let cancelled = false;
    loadQuizzesRemote(user.id)
      .then((remote) => {
        if (cancelled || remote.length === 0) return;
        setData((prev) => {
          const existing = prev.quizzes || [];
          const known = new Set(existing.map((item) => item.id));
          const merged = [...existing, ...remote.filter((item) => !known.has(item.id))];
          merged.sort((left, right) => right.createdAt.localeCompare(left.createdAt));
          return { ...prev, quizzes: merged.slice(0, 60) };
        });
      })
      .catch(() => {
        /* hors ligne : la liste locale suffit */
      });
    return () => {
      cancelled = true;
    };
  }, [ready, user, setData]);

  // À l'ouverture du formulaire, on charge les carnets de Zifek Notes
  // (appareil d'abord, puis Backend si besoin).
  useEffect(() => {
    if (!creatingDeck || !user) return;
    let cancelled = false;
    setNotebooksLoading(true);
    loadNotesState(user.id)
      .then((state) => {
        if (cancelled) return;
        setNotebooks(state.notebooks.filter((nb) => !nb.closed));
      })
      .catch(() => {
        if (!cancelled) setNotebooks([]);
      })
      .finally(() => {
        if (!cancelled) setNotebooksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [creatingDeck, user]);

  // Documents importés : rechargés à chaque ouverture du formulaire, pour
  // qu'un fichier tout juste importé soit immédiatement sélectionnable.
  useEffect(() => {
    if (!creatingDeck || !user) return undefined;
    let cancelled = false;
    setLibraryDocsLoading(true);
    fetchDocumentsLite(user.id)
      .then((docs) => {
        if (!cancelled) setLibraryDocs(docs);
      })
      .catch(() => {
        if (!cancelled) setLibraryDocs([]);
      })
      .finally(() => {
        if (!cancelled) setLibraryDocsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [creatingDeck, user]);

  /** Ouvre le générateur IA, éventuellement pré-réglé sur un document importé. */
  const openGenerator = (tab: 'notes' | 'doc' = 'notes', docId: number | null = null) => {
    setGeneratorSource({ tab, docId });
    setGeneratorOpen(true);
  };

  const pickNotebook = (notebook: Notebook) => {    setSelectedNotebookId(notebook.id);
    setDeckDraft((prev) => ({
      ...prev,
      name: prev.name.trim() ? prev.name : notebook.name,
      subject: notebook.subject || notebook.name,
      chapter: notebook.name,
    }));
  };

  const createDeck = () => {
    if (!deckDraft.name.trim() || !selectedNotebook) return;
    const deck: Deck = {
      id: localId('deck'),
      name: deckDraft.name.trim(),
      subject: selectedNotebook.subject || selectedNotebook.name,
      chapter: selectedNotebook.name,
      origin: 'notes',
      cards: [],
    };
    setData((prev) => ({ ...prev, decks: [deck, ...prev.decks] }));
    setDeckDraft({ name: '', subject: '', chapter: '' });
    setSelectedNotebookId('');
    setCreatingDeck(false);
    setActiveDeckId(deck.id);
    setMode('deck');
  };

  const addCard = () => {
    if (!activeDeck || !cardDraft.question.trim() || !cardDraft.answer.trim()) return;
    const card = makeCard(cardDraft.question.trim(), cardDraft.answer.trim(), cardDraft.explanation.trim());
    setData((prev) => ({
      ...prev,
      decks: prev.decks.map((deck) => (deck.id === activeDeck.id ? { ...deck, cards: [...deck.cards, card] } : deck)),
    }));
    setCardDraft({ question: '', answer: '', explanation: '' });
    setCreatingCard(false);
  };

  const deleteCard = (cardId: string) => {
    if (!activeDeck) return;
    setData((prev) => ({
      ...prev,
      decks: prev.decks.map((deck) =>
        deck.id === activeDeck.id ? { ...deck, cards: deck.cards.filter((card) => card.id !== cardId) } : deck,
      ),
    }));
  };

  const deleteDeck = (deck: Deck) => {
    if (!window.confirm(t('cards.deleteDeck') + ' ?')) return;
    setData((prev) => ({ ...prev, decks: prev.decks.filter((item) => item.id !== deck.id) }));
    if (activeDeckId === deck.id) {
      setActiveDeckId(null);
      setMode('home');
    }
  };

  const startQuiz = (deck: Deck) => {
    if (deck.cards.length < 2) return;
    setActiveDeckId(deck.id);
    setActiveQuiz(quizFromDeck(deck));
    setMode('quiz');
  };

  const persistQuiz = (quiz: Quiz) => {
    setData((prev) => {
      const list = prev.quizzes || [];
      const next = list.some((item) => item.id === quiz.id)
        ? list.map((item) => (item.id === quiz.id ? quiz : item))
        : [quiz, ...list];
      return { ...prev, quizzes: next.slice(0, 60) };
    });
    if (user) void saveQuizRemote(quiz, user.id);
  };

  const launchQuiz = (quiz: Quiz) => {
    persistQuiz(quiz);
    setActiveDeckId(null);
    setActiveQuiz(quiz);
    setGeneratorOpen(false);
    setMode('quiz');
    setNotice(
      `${quiz.questions.length} questions · chrono de ${formatClock(quiz.durationSeconds)}. Bonne chance !`,
    );
  };

  const saveQuizOnly = (quiz: Quiz) => {
    persistQuiz(quiz);
    setGeneratorOpen(false);
    setNotice('Quiz enregistré. Ouvrez-le quand vous êtes prêt à le lancer.');
  };

  const deleteQuiz = (quiz: Quiz) => {
    if (!window.confirm(t('cards.deleteDeck') + ' ?')) return;
    setData((prev) => ({ ...prev, quizzes: (prev.quizzes || []).filter((item) => item.id !== quiz.id) }));
    if (activeQuiz?.id === quiz.id) {
      setActiveQuiz(null);
      setMode('home');
    }
  };

  const completeQuiz = (payload: QuizAttemptResult) => {
    const today = todayIso();
    const deck = activeDeck;
    const quiz = activeQuiz;

    setData((prev) => ({
      ...prev,
      xp: prev.xp + payload.xp,
      streak: nextStreak(prev.lastPlayed, prev.streak),
      lastPlayed: today,
      results: [
        {
          id: localId('res'),
          deckId: quiz?.id || '',
          deckName: quiz?.title || 'Quiz',
          mode: 'quiz',
          score: payload.score,
          total: payload.total,
          at: new Date().toISOString(),
          subject: quiz?.subject,
          elapsedSeconds: payload.elapsedSeconds,
        },
        ...prev.results,
      ].slice(0, 40),
      decks: deck
        ? prev.decks.map((item) => {
            if (item.id !== deck.id) return item;
            return {
              ...item,
              cards: item.cards.map((card) => {
                if (payload.correctIds.includes(card.id)) {
                  const nextLevel = Math.min(card.level + 1, INTERVALS.length);
                  const date = new Date();
                  date.setDate(date.getDate() + INTERVALS[Math.max(0, nextLevel - 1)]);
                  return {
                    ...card,
                    level: nextLevel,
                    nextReview: date.toISOString().slice(0, 10),
                    right: card.right + 1,
                  };
                }
                if (payload.wrongIds.includes(card.id)) {
                  return { ...card, level: 0, nextReview: today, wrong: card.wrong + 1 };
                }
                return card;
              }),
            };
          })
        : prev.decks,
    }));

    if (user && quiz) {
      void saveAttemptRemote({
        id: localId('att'),
        quizId: quiz.id,
        userId: user.id,
        score: payload.score,
        total: payload.total,
        durationSeconds: quiz.durationSeconds,
        elapsedSeconds: payload.elapsedSeconds,
        finishedReason: payload.finishedReason,
        answers: payload.answers,
      }).then(() => loadQuizParticipantCounts(user.id))
        .then((counts) => setParticipantCounts(counts))
        .catch(() => {
          /* les compteurs se rafraîchiront au prochain chargement */
        });
    }
  };

  // Révision ciblée : on relance uniquement les questions ratées.
  const startTargetedRevision = (wrongIds: string[]) => {
    if (!activeQuiz || wrongIds.length === 0) return;
    const targeted = buildTargetedQuiz(activeQuiz, wrongIds);
    if (targeted.questions.length === 0) return;
    persistQuiz(targeted);
    setActiveQuiz(targeted);
    setMode('quiz');
    setNotice(
      `Révision ciblée : ${targeted.questions.length} question(s) ratée(s), chrono de ${formatClock(
        targeted.durationSeconds,
      )}.`,
    );
  };

  const dueDecks = useMemo(
    () => data.decks.filter((deck) => deck.cards.some((card) => card.nextReview <= todayIso()) && deck.cards.length > 1),
    [data.decks],
  );
  const nextDeck = dueDecks[0] || data.decks.find((deck) => deck.cards.length > 1) || null;

  return (
    <AppShell
      slug="zifek-flashcards"
      sync={{
        offline: storage.offline,
        syncing: storage.syncing,
        pending: storage.pending,
        syncError: storage.syncError,
        onSync: storage.forceSync,
      }}
      headerExtra={
        <button
          onClick={() => openGenerator()}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent-500 text-background-50 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-accent-600"
        >
          <i className="ri-sparkling-line"></i>
          {t('cards.generate')}
        </button>
      }
    >
      {!ready ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-foreground-400"></i>
        </div>
      ) : (
        <div className={`space-y-5 ${isRtl ? 'text-right' : ''}`}>
          {notice && (
            <div className="flex items-start gap-2 px-4 py-2.5 rounded-lg bg-accent-100/80 text-accent-900 text-xs">
              <i className="ri-information-line mt-0.5"></i>
              <span className="flex-1">{notice}</span>
              <button onClick={() => setNotice(null)} className="cursor-pointer" title={t('app.close')}>
                <i className="ri-close-line"></i>
              </button>
            </div>
          )}

          {/* Tableau de bord gamifié */}
          <div className="bg-background-50 border border-background-200/50 rounded-2xl p-4 md:p-5">
            <div className="flex flex-wrap items-center gap-3 md:gap-5">
              <div className="relative w-14 h-14 rounded-full bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
                <span className="text-lg font-bold font-heading">{level.level}</span>
                <span className="absolute -bottom-1 text-[8px] font-bold uppercase tracking-wide text-secondary-800 bg-background-50 px-1 rounded">
                  {t('cards.level')}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-foreground-600 mb-1">
                  <span>{data.xp} {t('cards.xp')}</span>
                  <span className="text-foreground-400">{level.current}/{level.next}</span>
                </div>
                <div className="h-2.5 rounded-full bg-background-100 overflow-hidden">
                  <div className="h-full rounded-full bg-accent-500 transition-all" style={{ width: `${level.progress}%` }}></div>
                </div>
                <p className="text-[11px] text-foreground-400 mt-1">
                  Encore {level.next - level.current} XP pour le niveau {level.level + 1}.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-4">
              {[
                { icon: 'ri-fire-fill', label: t('cards.streak'), value: `${data.streak} j`, tone: 'bg-accent-100 text-accent-800' },
                { icon: 'ri-stack-line', label: t('cards.decks'), value: data.decks.length, tone: 'bg-secondary-100 text-secondary-900' },
                { icon: 'ri-time-line', label: t('cards.due'), value: dueTotal, tone: 'bg-primary-100 text-primary-800' },
                { icon: 'ri-focus-3-line', label: t('cards.accuracy'), value: `${accuracy}%`, tone: 'bg-background-200/70 text-foreground-700' },
              ].map((stat) => (
                <div key={stat.label} className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-background-200/50">
                  <span className={`w-7 h-7 rounded-md flex items-center justify-center flex-shrink-0 ${stat.tone}`}>
                    <i className={`${stat.icon} text-xs`}></i>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-foreground-900 leading-none">{stat.value}</span>
                    <span className="block text-[10px] text-foreground-500 mt-0.5 truncate">{stat.label}</span>
                  </span>
                </div>
              ))}
            </div>
          </div>

          {mode === 'quiz' && activeQuiz ? (
            <QuizRunner
              quiz={activeQuiz}
              t={t}
              onComplete={completeQuiz}
              onTargetedRetry={(wrongIds) => startTargetedRevision(wrongIds)}
              onExportPdf={() => exportQuizToPdf(activeQuiz)}
              onExit={() => {
                setMode(activeDeck ? 'deck' : 'home');
                if (!activeDeck) setActiveQuiz(null);
              }}
            />
          ) : mode === 'deck' && activeDeck ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => {
                    setMode('home');
                    setActiveDeckId(null);
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-600 text-xs font-medium whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                >
                  <i className={isRtl ? 'ri-arrow-right-line' : 'ri-arrow-left-line'}></i>
                  {t('cards.decks')}
                </button>
                <h2 className="text-sm font-bold font-heading text-foreground-950 truncate">{activeDeck.name}</h2>
                <span className="text-[11px] text-foreground-400 truncate">
                  {activeDeck.subject}{activeDeck.chapter ? ` · ${activeDeck.chapter}` : ''}
                </span>
                <div className="flex items-center gap-2 ms-auto">
                  <button
                    onClick={() => setCreatingCard((value) => !value)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                  >
                    <i className="ri-add-line"></i>
                    {t('cards.addCard')}
                  </button>
                  <button
                    onClick={() => startQuiz(activeDeck)}
                    disabled={activeDeck.cards.length < 2}
                    className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-foreground-950 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-foreground-800 disabled:opacity-40"
                  >
                    <i className="ri-play-fill"></i>
                    {t('cards.quiz')}
                  </button>
                </div>
              </div>

              {creatingCard && (
                <div className="bg-background-50 border border-background-200/60 rounded-xl p-4 space-y-3">
                  <input
                    value={cardDraft.question}
                    onChange={(event) => setCardDraft({ ...cardDraft, question: event.target.value })}
                    placeholder={t('cards.questionLabel')}
                    className="w-full px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
                  />
                  <input
                    value={cardDraft.answer}
                    onChange={(event) => setCardDraft({ ...cardDraft, answer: event.target.value })}
                    placeholder={t('cards.answerLabel')}
                    className="w-full px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
                  />
                  <input
                    value={cardDraft.explanation}
                    onChange={(event) => setCardDraft({ ...cardDraft, explanation: event.target.value })}
                    placeholder={t('cards.explanationLabel')}
                    className="w-full px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
                  />
                  <div className="flex justify-end">
                    <button
                      onClick={addCard}
                      className="px-4 py-2 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-accent-600"
                    >
                      {t('cards.addCard')}
                    </button>
                  </div>
                </div>
              )}

              {activeDeck.cards.length === 0 ? (
                <div className="text-center py-14 border border-dashed border-background-300/70 rounded-xl">
                  <i className="ri-stack-line text-2xl text-foreground-300 mb-2 block"></i>
                  <p className="text-sm text-foreground-500">{t('cards.emptyDeck')}</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {activeDeck.cards.map((card) => (
                    <div
                      key={card.id}
                      className="zf-flip-card bg-background-50 border border-background-200/50 rounded-xl p-3 flex flex-col min-h-[120px]"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[9px] font-bold whitespace-nowrap">
                          {t('cards.level')} {card.level}
                        </span>
                        <button
                          onClick={() => deleteCard(card.id)}
                          className="w-6 h-6 rounded flex items-center justify-center text-foreground-300 hover:text-red-600 cursor-pointer"
                          title={t('app.delete')}
                        >
                          <i className="ri-close-line text-xs"></i>
                        </button>
                      </div>
                      <button
                        onClick={() => setFlipped((prev) => ({ ...prev, [card.id]: !prev[card.id] }))}
                        className="flex-1 text-left cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-foreground-900 leading-snug">{card.question}</p>
                        <p className={`text-xs mt-2 leading-relaxed ${flipped[card.id] ? 'text-foreground-700' : 'text-foreground-400'}`}>
                          {flipped[card.id] ? card.answer : t('cards.flip')}
                        </p>
                      </button>
                      <p className="text-[10px] text-foreground-400 mt-2">
                        <i className="ri-check-line text-accent-600"></i> {card.right}
                        <i className="ri-close-line text-red-400 ms-2"></i> {card.wrong}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Parcours : leçon du jour */}
              {nextDeck && (
                <div className="relative overflow-hidden rounded-2xl bg-foreground-950 text-background-50 p-5">
                  <div className="absolute -right-8 -top-8 w-32 h-32 rounded-full bg-accent-500/20"></div>
                  <div className="relative flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="w-12 h-12 rounded-2xl bg-accent-500 flex items-center justify-center flex-shrink-0 zf-pulse">
                      <i className="ri-flashlight-fill text-xl"></i>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-background-50/60">
                        {dueTotal > 0 ? 'Objectif du jour' : 'Prochaine leçon'}
                      </p>
                      <h2 className="text-base font-bold font-heading truncate">{nextDeck.name}</h2>
                      <p className="text-xs text-background-50/70 mt-0.5">
                        {dueTotal > 0
                          ? `${dueTotal} carte(s) à réviser · ne perdez pas votre série de ${data.streak} jour(s)`
                          : 'Tout est à jour. Une partie rapide pour garder le rythme ?'}
                      </p>
                    </div>
                    <button
                      onClick={() => startQuiz(nextDeck)}
                      className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-background-50 text-foreground-950 text-sm font-bold whitespace-nowrap cursor-pointer hover:bg-background-100 flex-shrink-0"
                    >
                      <i className="ri-play-fill"></i>
                      {t('cards.start')}
                    </button>
                  </div>
                </div>
              )}

              <SubjectProgress results={data.results} quizzes={quizzes} />

              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm font-bold font-heading text-foreground-950">{t('cards.decks')}</h2>
                <span className="text-[11px] text-foreground-400">
                  {data.decks.length} · {totalCards} {t('cards.cards').toLowerCase()}
                </span>
                <div className="flex items-center gap-2 ms-auto">
                  <button
                    onClick={() => openGenerator()}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                  >
                    <i className="ri-sparkling-line"></i>
                    {t('cards.generate')}
                  </button>
                  <button
                    onClick={() => setCreatingDeck((value) => !value)}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-foreground-800"
                  >
                    <i className="ri-add-line"></i>
                    {t('cards.newDeck')}
                  </button>
                </div>
              </div>

              {creatingDeck && (
                <div className="bg-background-50 border border-background-200/60 rounded-xl p-4 space-y-3">
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-1">
                      Nom du jeu
                    </label>
                    <input
                      value={deckDraft.name}
                      onChange={(event) => setDeckDraft({ ...deckDraft, name: event.target.value })}
                      placeholder={t('cards.newDeck')}
                      className="w-full px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                        Matière — choisissez un carnet de Zifek Notes
                      </label>
                      <a
                        href="/mon-compte/apps/zifek-notes"
                        className="text-[10px] text-accent-700 font-semibold whitespace-nowrap hover:underline"
                      >
                        Gérer mes carnets
                      </a>
                    </div>

                    {notebooksLoading ? (
                      <div className="flex items-center justify-center py-8">
                        <i className="ri-loader-4-line animate-spin text-lg text-foreground-400"></i>
                      </div>
                    ) : notebooks.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-background-300/70 px-4 py-6 text-center">
                        <i className="ri-book-open-line text-xl text-foreground-300 mb-1.5 block"></i>
                        <p className="text-xs font-medium text-foreground-600">Aucun carnet dans Zifek Notes</p>
                        <p className="text-[11px] text-foreground-400 mt-0.5">
                          Créez d’abord un carnet et ses notes, la matière apparaîtra ici automatiquement.
                        </p>
                        <a
                          href="/mon-compte/apps/zifek-notes"
                          className="inline-flex items-center gap-1.5 mt-3 px-3.5 py-2 rounded-full bg-foreground-950 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-foreground-800"
                        >
                          <i className="ri-add-line"></i>
                          Ouvrir Zifek Notes
                        </a>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
                        {notebooks.map((notebook) => {
                          const active = notebook.id === selectedNotebookId;
                          return (
                            <button
                              key={notebook.id}
                              type="button"
                              onClick={() => pickNotebook(notebook)}
                              className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                                active
                                  ? 'border-accent-400 bg-accent-50/70'
                                  : 'border-background-200/60 bg-background-50 hover:bg-background-100/60'
                              }`}
                            >
                              <div className="flex items-start gap-2">
                                <span className={`w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0 ${notebook.color || 'bg-secondary-100 text-secondary-900'}`}>
                                  <i className="ri-book-2-line text-sm"></i>
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-xs font-semibold text-foreground-900 truncate">
                                    {notebook.name}
                                  </span>
                                  <span className="block text-[10px] text-foreground-500 truncate">
                                    {notebook.subject || 'Sans matière'}
                                    {notebook.periodLabel ? ` · ${notebook.periodLabel}` : ''}
                                  </span>
                                </span>
                                {active && <i className="ri-checkbox-circle-fill text-accent-600 text-sm"></i>}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                        Ou générez depuis un document importé
                      </label>
                      <a
                        href="/mon-compte/apps/zifek-documents"
                        className="text-[10px] text-accent-700 font-semibold whitespace-nowrap hover:underline"
                      >
                        Importer un document
                      </a>
                    </div>

                    {libraryDocsLoading ? (
                      <div className="flex items-center justify-center py-6">
                        <i className="ri-loader-4-line animate-spin text-lg text-foreground-400"></i>
                      </div>
                    ) : libraryDocs.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-background-300/70 px-4 py-4 text-center">
                        <p className="text-[11px] text-foreground-500">
                          Aucun document importé pour le moment. Importez un fichier Word, Excel, PowerPoint ou PDF
                          dans Zifek Documents.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                        {libraryDocs.map((doc) => {
                          const active = doc.id === selectedDocForDeck;
                          return (
                            <button
                              key={doc.id}
                              type="button"
                              onClick={() => setSelectedDocForDeck(active ? null : doc.id)}
                              className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                                active
                                  ? 'border-accent-400 bg-accent-50/70'
                                  : 'border-background-200/60 bg-background-50 hover:bg-background-100/60'
                              }`}
                            >
                              <div className="flex items-center gap-2">
                                <span className="w-8 h-8 rounded-md bg-background-100 text-foreground-600 flex items-center justify-center flex-shrink-0">
                                  <i className="ri-file-text-line text-sm"></i>
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-xs font-semibold text-foreground-900 truncate">
                                    {doc.name}
                                  </span>
                                  <span className="block text-[10px] text-foreground-500 uppercase truncate">
                                    {doc.doc_type}
                                  </span>
                                </span>
                                {active && <i className="ri-checkbox-circle-fill text-accent-600 text-sm"></i>}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => openGenerator('doc', selectedDocForDeck)}
                      disabled={!selectedDocForDeck}
                      className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-accent-500 text-background-50 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-accent-600 disabled:opacity-50"
                    >
                      <i className="ri-sparkling-line"></i>
                      Créer le quiz avec l’IA depuis ce document
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <p className="text-[11px] text-foreground-400 flex-1">
                      {selectedNotebook
                        ? `Matière : ${selectedNotebook.subject || selectedNotebook.name}`
                        : 'Sélectionnez un carnet pour définir la matière.'}
                    </p>
                    <button
                      onClick={createDeck}
                      disabled={!selectedNotebook || !deckDraft.name.trim()}
                      className="px-4 py-2 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-accent-600 disabled:opacity-50"
                    >
                      {t('app.create')}
                    </button>
                  </div>
                </div>
              )}

              {data.decks.length === 0 ? (
                <div className="text-center py-14 border border-dashed border-background-300/70 rounded-xl px-6">
                  <div className="w-14 h-14 rounded-2xl bg-accent-100 text-accent-700 flex items-center justify-center mx-auto mb-3">
                    <i className="ri-stack-line text-xl"></i>
                  </div>
                  <h3 className="text-sm font-bold font-heading text-foreground-900">Aucun jeu de cartes</h3>
                  <p className="text-xs text-foreground-500 mt-1 max-w-sm mx-auto">
                    Créez un jeu à la main, ou laissez l’IA préparer un quiz à partir de vos notes ou d’un document
                    (Word, Excel, PDF).
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
                    <button
                      onClick={() => openGenerator()}
                      className="px-4 py-2 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-accent-600"
                    >
                      <i className="ri-sparkling-line mr-1"></i>
                      {t('cards.generate')}
                    </button>
                    <button
                      onClick={() => setCreatingDeck(true)}
                      className="px-4 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                    >
                      {t('cards.newDeck')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {data.decks.map((deck) => (
                    <DeckCard
                      key={deck.id}
                      deck={deck}
                      due={deck.cards.filter((card) => card.nextReview <= todayIso()).length}
                      t={t}
                      onOpen={() => {
                        setActiveDeckId(deck.id);
                        setMode('deck');
                        setFlipped({});
                      }}
                      onQuiz={() => startQuiz(deck)}
                      onDelete={() => deleteDeck(deck)}
                    />
                  ))}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold font-heading text-foreground-950">{t('quiz.section')}</h2>
                  <span className="text-[11px] text-foreground-400">{quizzes.length}</span>
                  <button
                    onClick={() => openGenerator()}
                    className="ms-auto flex items-center gap-1.5 rounded-full bg-background-100 px-3 py-1.5 text-[11px] font-semibold text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                  >
                    <i className="ri-add-line"></i>
                    {t('quiz.newQuiz')}
                  </button>
                </div>

                {quizzes.length === 0 ? (
                  <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-background-300/70 px-4 py-4 sm:flex-row sm:items-center">
                    <p className="flex-1 text-[11px] leading-relaxed text-foreground-500">
                      L’IA construit les questions à partir de vos notes, choisit le temps du chrono et la mise en page
                      adaptée à la matière (mathématiques, sciences, langues…).
                    </p>
                    <button
                      onClick={() => openGenerator()}
                      className="flex items-center gap-1.5 rounded-full bg-accent-500 px-3.5 py-2 text-[11px] font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-accent-600"
                    >
                      <i className="ri-sparkling-line"></i>
                      {t('quiz.newQuiz')}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {quizzes.map((quiz) => (
                      <div
                        key={quiz.id}
                        className="flex flex-col rounded-xl border border-background-200/60 bg-background-50 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="flex max-w-[70%] items-center gap-1 truncate rounded-full bg-accent-100 px-2 py-0.5 text-[9px] font-bold text-accent-800">
                            <i className={`${subjectIcon(quiz.subject)} text-[10px]`}></i>
                            <span className="truncate">{quiz.subject}</span>
                          </span>
                          <button
                            onClick={() => deleteQuiz(quiz)}
                            className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded text-foreground-300 cursor-pointer hover:text-red-600"
                            title={t('app.delete')}
                          >
                            <i className="ri-close-line text-xs"></i>
                          </button>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-xs font-bold text-foreground-900">{quiz.title}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[10px] text-foreground-500">
                          <span>
                            <i className="ri-question-line mr-0.5"></i>
                            {quiz.questions.length}
                          </span>
                          <span className="text-foreground-300">/</span>
                          <span>
                            <i className="ri-timer-line mr-0.5"></i>
                            {formatClock(quiz.durationSeconds)}
                          </span>
                          <span className="text-foreground-300">/</span>
                          <span className="capitalize">{quiz.difficulty}</span>
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${(participantCounts[quiz.id]?.participants || 0) > 0 ? 'bg-accent-100 text-accent-900' : 'bg-background-100 text-foreground-500'}`}
                            title="Nombre de personnes ayant répondu à ce quiz"
                          >
                            <i className="ri-group-line text-[11px]"></i>
                            {participantCounts[quiz.id]?.participants || 0}
                            <span className="font-medium">
                              {(participantCounts[quiz.id]?.participants || 0) > 1 ? 'participants' : 'participant'}
                            </span>
                          </span>
                          {(participantCounts[quiz.id]?.attempts || 0) > (participantCounts[quiz.id]?.participants || 0) && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-background-100 px-2 py-0.5 text-[10px] text-foreground-500">
                              <i className="ri-refresh-line text-[10px]"></i>
                              {participantCounts[quiz.id]?.attempts} réponses
                            </span>
                          )}
                        </div>
                        {(participantCounts[quiz.id]?.top?.length || 0) > 0 && (
                          <div className="mt-2 rounded-lg border border-background-200/50 bg-background-100/40 px-2 py-1.5">
                            <p className="mb-1 flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-foreground-400">
                              <i className="ri-trophy-line text-[10px] text-accent-600"></i>
                              Top 3 des participants
                            </p>
                            <ul className="space-y-0.5">
                              {(participantCounts[quiz.id]?.top || []).slice(0, 3).map((entry, index) => {
                                const medal = ['text-accent-600', 'text-foreground-500', 'text-secondary-700'][index] || 'text-foreground-400';
                                const rowTone = [
                                  'bg-accent-100/70',
                                  'bg-background-200/40',
                                  'bg-secondary-100/50',
                                ][index] || 'bg-background-100';
                                return (
                                  <li key={`${entry.name}-${index}`} className={`flex items-center gap-1.5 rounded px-1.5 py-0.5 ${rowTone}`}>
                                    <i className={`${index === 0 ? 'ri-medal-fill' : 'ri-medal-line'} text-[10px] ${medal}`}></i>
                                    <span className="min-w-0 flex-1 truncate text-[10px] font-semibold text-foreground-800">
                                      {index + 1}. {entry.name}
                                    </span>
                                    <span className="whitespace-nowrap text-[10px] font-bold text-foreground-950">
                                      {entry.score}/{entry.total}
                                    </span>
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}
                        <div className="mt-2.5 flex items-center gap-1.5">
                          <button
                            onClick={() => {
                              setActiveDeckId(null);
                              setActiveQuiz(quiz);
                              setMode('quiz');
                            }}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-foreground-950 px-3 py-2 text-[11px] font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-foreground-800"
                          >
                            <i className="ri-play-fill"></i>
                            {t('quiz.launch')}
                          </button>
                          <button
                            onClick={() => setShareQuiz(quiz)}
                            title="Partager le quiz"
                            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-accent-300/70 bg-accent-50 text-accent-800 cursor-pointer hover:bg-accent-100"
                          >
                            <i className="ri-share-line text-[13px]"></i>
                          </button>
                          <button
                            onClick={() => setResultsQuiz(quiz)}
                            title="Réponses reçues"
                            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-secondary-300/70 bg-secondary-50 text-secondary-800 cursor-pointer hover:bg-secondary-100"
                          >
                            <i className="ri-bar-chart-box-line text-[13px]"></i>
                          </button>
                          <button
                            onClick={() => exportQuizToPdf(quiz)}
                            title="Exporter en PDF"
                            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full border border-background-300/70 text-foreground-600 cursor-pointer hover:bg-background-100"
                          >
                            <i className="ri-file-pdf-2-line text-[13px]"></i>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {data.results.length > 0 && (
                <div className="bg-background-50 border border-background-200/50 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-background-200/50">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500">
                      Derniers résultats
                    </h3>
                  </div>
                  <ul className="divide-y divide-background-200/40">
                    {data.results.slice(0, 5).map((result) => (
                      <li key={result.id} className="flex items-center gap-3 px-4 py-2.5">
                        <i className="ri-trophy-line text-foreground-400 text-sm"></i>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-foreground-800 truncate">{result.deckName}</p>
                          <p className="text-[10px] text-foreground-400">
                            {new Date(result.at).toLocaleDateString('fr-FR')}
                          </p>
                        </div>
                        <span className={`text-xs font-bold ${result.score / Math.max(1, result.total) >= 0.7 ? 'text-accent-700' : 'text-primary-700'}`}>
                          {result.score}/{result.total}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {sharedLoading && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[65] flex items-center gap-2 px-4 py-2.5 rounded-full bg-foreground-950 text-background-50 text-[11px] font-medium">
          <i className="ri-loader-4-line animate-spin"></i>
          Ouverture du quiz partagé…
        </div>
      )}

      {shareQuiz && user && (
        <QuizShareModal
          quiz={shareQuiz}
          username={user.user_name || ''}
          creatorName={user.name || ''}
          onClose={() => setShareQuiz(null)}
        />
      )}

      {resultsQuiz && user && (
        <QuizResultsPanel
          quiz={resultsQuiz}
          ownerId={user.id}
          onClose={() => setResultsQuiz(null)}
        />
      )}

      {generatorOpen && user && (
        <GeneratorModal
          key={`${generatorSource.tab}-${generatorSource.docId ?? 0}`}
          userId={user.id}
          t={t}
          initialTab={generatorSource.tab}
          initialDocId={generatorSource.docId}
          onClose={() => setGeneratorOpen(false)}
          onLaunch={launchQuiz}
          onSave={saveQuizOnly}
        />
      )}
    </AppShell>
  );
}