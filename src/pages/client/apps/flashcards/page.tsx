import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import AppShell from '@/pages/client/apps/components/AppShell';
import { useAppData, localGet, localSet, localId, formatShortDate } from '@/lib/appStorage';
import type { NotesState } from '@/pages/client/apps/notes/notesUtils';

interface Card {
  id: string;
  question: string;
  answer: string;
  explanation: string;
  level: number;
  nextReview: string;
  right: number;
  wrong: number;
}

interface Deck {
  id: string;
  name: string;
  subject: string;
  chapter: string;
  cards: Card[];
}

interface QuizResult {
  id: string;
  deckId: string;
  deckName: string;
  mode: 'quiz' | 'exam';
  score: number;
  total: number;
  at: string;
}

interface FlashcardsState {
  decks: Deck[];
  results: QuizResult[];
}

interface QuizQuestion {
  cardId: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

const INTERVALS = [1, 2, 4, 7, 15, 30];
const todayIso = () => new Date().toISOString().slice(0, 10);

const makeCard = (question: string, answer: string, explanation = ''): Card => ({
  id: localId('card'),
  question,
  answer,
  explanation,
  level: 0,
  nextReview: todayIso(),
  right: 0,
  wrong: 0,
});

const SEED: FlashcardsState = {
  decks: [
    {
      id: 'deck_math',
      name: 'Analyse — dérivées',
      subject: 'Mathématiques',
      chapter: 'Chapitre 2',
      cards: [
        makeCard('Que mesure la dérivée en un point ?', 'La pente de la tangente à la courbe en ce point.', "f'(a) correspond au taux de variation instantané."),
        makeCard('Dérivée de u·v ?', "u'v + uv'", 'Règle du produit.'),
        makeCard('Que signifie une dérivée nulle ?', 'Un extremum local ou un point stationnaire.', 'Il faut étudier le signe de la dérivée autour du point.'),
      ],
    },
    {
      id: 'deck_phy',
      name: 'Mécanique — lois de Newton',
      subject: 'Physique',
      chapter: 'Chapitre 1',
      cards: [
        makeCard('Énoncez la deuxième loi de Newton.', 'La somme des forces appliquées égale la masse fois l’accélération (ΣF = m·a).'),
        makeCard('Que dit la troisième loi ?', 'Toute action entraîne une réaction opposée de même intensité.'),
      ],
    },
  ],
  results: [],
};

function shuffle<T>(array: T[]): T[] {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function buildQuiz(deck: Deck, limit: number): QuizQuestion[] {
  const cards = shuffle(deck.cards).slice(0, limit);
  return cards.map((card) => {
    const others = deck.cards.filter((c) => c.id !== card.id).map((c) => c.answer);
    const distractors = shuffle(others).slice(0, 3);
    const options = shuffle([card.answer, ...distractors]);
    return {
      cardId: card.id,
      question: card.question,
      options,
      correctIndex: options.indexOf(card.answer),
      explanation: card.explanation || card.answer,
    };
  });
}

export default function ZifekFlashcardsPage() {
  const { user } = useAuth();
  const storage = useAppData<FlashcardsState>('client_flashcards', SEED, { scope: 'user', userId: user?.id });
  const { data, setData, ready } = storage;

  const [activeDeckId, setActiveDeckId] = useState<string | null>(null);
  const [mode, setMode] = useState<'browse' | 'quiz' | 'exam'>('browse');
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [creatingDeck, setCreatingDeck] = useState(false);
  const [creatingCard, setCreatingCard] = useState(false);
  const [deckDraft, setDeckDraft] = useState({ name: '', subject: '', chapter: '' });
  const [cardDraft, setCardDraft] = useState({ question: '', answer: '', explanation: '' });
  const [importNotice, setImportNotice] = useState<string | null>(null);

  const [quiz, setQuiz] = useState<QuizQuestion[]>([]);
  const [quizIndex, setQuizIndex] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [finished, setFinished] = useState(false);
  const [remaining, setRemaining] = useState(600);

  const activeDeck = data.decks.find((deck) => deck.id === activeDeckId) || null;

  // Récupère un jeu préparé depuis Zifek Notes (brouillon à valider).
  useEffect(() => {
    if (!ready || !user) return;
    const pull = async () => {
      const pending = await localGet<{ name: string; cards: { question: string; answer: string }[]; createdAt: string }>(
        `user::${user.id}::quiz_import`,
      );
      if (!pending || pending.cards.length === 0) return;
      const deck: Deck = {
        id: localId('deck'),
        name: pending.name || 'Nouveau jeu',
        subject: 'Depuis mes notes',
        chapter: 'Brouillon à valider',
        cards: pending.cards.map((card) => makeCard(card.question, card.answer)),
      };
      setData((prev) => ({ ...prev, decks: [deck, ...prev.decks] }));
      await localSet(`user::${user.id}::quiz_import`, null);
      setImportNotice(`Un brouillon de ${deck.cards.length} carte(s) a été importé depuis vos notes. Vérifiez et corrigez-le avant utilisation.`);
      setActiveDeckId(deck.id);
    };
    pull();
  }, [ready, user, setData]);

  // Compte à rebours du mode examen.
  useEffect(() => {
    if (mode !== 'exam' || finished || quiz.length === 0) return;
    if (remaining <= 0) {
      setFinished(true);
      return;
    }
    const timer = window.setTimeout(() => setRemaining((r) => r - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [mode, finished, remaining, quiz.length]);

  const deckCards = activeDeck?.cards || [];
  const dueCards = useMemo(
    () => deckCards.filter((card) => card.nextReview <= todayIso()),
    [deckCards],
  );

  const resultSummary = useMemo(() => {
    const totals = data.results.reduce(
      (acc, result) => ({ score: acc.score + result.score, total: acc.total + result.total }),
      { score: 0, total: 0 },
    );
    return {
      ...totals,
      accuracy: totals.total > 0 ? Math.round((totals.score / totals.total) * 100) : 0,
    };
  }, [data.results]);

  const createDeck = () => {
    if (!deckDraft.name.trim()) return;
    const deck: Deck = {
      id: localId('deck'),
      name: deckDraft.name.trim(),
      subject: deckDraft.subject.trim() || 'Général',
      chapter: deckDraft.chapter.trim(),
      cards: [],
    };
    setData((prev) => ({ ...prev, decks: [deck, ...prev.decks] }));
    setDeckDraft({ name: '', subject: '', chapter: '' });
    setCreatingDeck(false);
    setActiveDeckId(deck.id);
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

  const deleteDeck = (deckId: string) => {
    if (!window.confirm('Supprimer ce jeu et ses cartes ?')) return;
    setData((prev) => ({ ...prev, decks: prev.decks.filter((deck) => deck.id !== deckId) }));
    if (activeDeckId === deckId) setActiveDeckId(null);
  };

  const startQuiz = (targetMode: 'quiz' | 'exam') => {
    if (!activeDeck || activeDeck.cards.length === 0) return;
    const limit = targetMode === 'exam' ? Math.min(10, activeDeck.cards.length) : Math.min(8, activeDeck.cards.length);
    setQuiz(buildQuiz(activeDeck, limit));
    setQuizIndex(0);
    setAnswers([]);
    setFinished(false);
    setRemaining(targetMode === 'exam' ? 600 : 0);
    setMode(targetMode);
  };

  const answerQuestion = (optionIndex: number) => {
    if (!activeDeck) return;
    const question = quiz[quizIndex];
    const isCorrect = optionIndex === question.correctIndex;
    setAnswers((prev) => [...prev, optionIndex]);

    // Répétition espacée : le score est calculé par l'application, pas par l'IA.
    setData((prev) => ({
      ...prev,
      decks: prev.decks.map((deck) =>
        deck.id === activeDeck.id
          ? {
              ...deck,
              cards: deck.cards.map((card) => {
                if (card.id !== question.cardId) return card;
                const level = isCorrect ? Math.min(card.level + 1, INTERVALS.length) : 0;
                const nextReview = new Date();
                nextReview.setDate(nextReview.getDate() + INTERVALS[Math.max(0, level - 1)]);
                return {
                  ...card,
                  level,
                  nextReview: nextReview.toISOString().slice(0, 10),
                  right: card.right + (isCorrect ? 1 : 0),
                  wrong: card.wrong + (isCorrect ? 0 : 1),
                };
              }),
            }
          : deck,
      ),
    }));

    if (quizIndex + 1 >= quiz.length) {
      const score = answers.reduce((acc, answer, index) => acc + (answer === quiz[index].correctIndex ? 1 : 0), 0)
        + (isCorrect ? 1 : 0);
      setData((prev) => ({
        ...prev,
        results: [
          {
            id: localId('res'),
            deckId: activeDeck.id,
            deckName: activeDeck.name,
            mode: mode === 'exam' ? 'exam' : 'quiz',
            score,
            total: quiz.length,
            at: new Date().toISOString(),
          },
          ...prev.results,
        ].slice(0, 40),
      }));
      setFinished(true);
    } else {
      setQuizIndex((index) => index + 1);
    }
  };

  const resetQuiz = () => {
    setQuiz([]);
    setQuizIndex(0);
    setAnswers([]);
    setFinished(false);
    setMode('browse');
  };

  const score = answers.reduce((acc, answer, index) => acc + (answer === quiz[index]?.correctIndex ? 1 : 0), 0);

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
    >
      {!ready ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-foreground-400"></i>
        </div>
      ) : (
        <div className="space-y-5">
          {importNotice && (
            <div className="flex items-start gap-2 px-4 py-2.5 rounded-lg bg-accent-100/80 text-accent-900 text-xs">
              <i className="ri-information-line mt-0.5"></i>
              <span className="flex-1">{importNotice}</span>
              <button onClick={() => setImportNotice(null)} className="cursor-pointer" title="Fermer">
                <i className="ri-close-line"></i>
              </button>
            </div>
          )}

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Jeux de cartes', value: data.decks.length, icon: 'ri-stack-line' },
              { label: 'Cartes', value: data.decks.reduce((n, deck) => n + deck.cards.length, 0), icon: 'ri-file-copy-2-line' },
              { label: 'À réviser', value: data.decks.reduce((n, deck) => n + deck.cards.filter((c) => c.nextReview <= todayIso()).length, 0), icon: 'ri-refresh-line' },
              { label: 'Précision', value: `${resultSummary.accuracy}%`, icon: 'ri-trophy-line' },
            ].map((stat) => (
              <div key={stat.label} className="bg-background-50 border border-background-200/50 rounded-lg p-3.5">
                <div className="w-8 h-8 rounded-lg bg-secondary-100 text-secondary-900 flex items-center justify-center mb-2">
                  <i className={`${stat.icon} text-sm`}></i>
                </div>
                <p className="text-lg font-bold text-foreground-950 leading-none">{stat.value}</p>
                <p className="text-[11px] text-foreground-500 mt-1">{stat.label}</p>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2">
              {activeDeck && (
                <button
                  onClick={() => {
                    setActiveDeckId(null);
                    resetQuiz();
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-600 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  <i className="ri-arrow-left-line"></i>
                  Tous les jeux
                </button>
              )}
              <h2 className="text-sm font-semibold text-foreground-900">
                {activeDeck ? activeDeck.name : 'Mes jeux de cartes'}
              </h2>
              {activeDeck && (
                <span className="text-[11px] text-foreground-400 whitespace-nowrap">
                  {activeDeck.subject}{activeDeck.chapter ? ` · ${activeDeck.chapter}` : ''}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setCreatingDeck((v) => !v)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-medium whitespace-nowrap cursor-pointer hover:bg-foreground-800"
              >
                <i className="ri-add-line"></i>
                Nouveau jeu
              </button>
              {activeDeck && (
                <button
                  onClick={() => setCreatingCard((v) => !v)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-medium whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                >
                  <i className="ri-add-circle-line"></i>
                  Carte
                </button>
              )}
            </div>
          </div>

          {creatingDeck && (
            <div className="bg-background-50 border border-background-200/60 rounded-xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                value={deckDraft.name}
                onChange={(e) => setDeckDraft({ ...deckDraft, name: e.target.value })}
                placeholder="Nom du jeu"
                className="md:col-span-2 px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <input
                value={deckDraft.subject}
                onChange={(e) => setDeckDraft({ ...deckDraft, subject: e.target.value })}
                placeholder="Matière"
                className="px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <div className="flex items-center gap-2">
                <input
                  value={deckDraft.chapter}
                  onChange={(e) => setDeckDraft({ ...deckDraft, chapter: e.target.value })}
                  placeholder="Chapitre"
                  className="flex-1 px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
                />
                <button onClick={createDeck} className="px-3 py-2 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer">
                  Créer
                </button>
              </div>
            </div>
          )}

          {creatingCard && activeDeck && (
            <div className="bg-background-50 border border-background-200/60 rounded-xl p-4 space-y-3">
              <input
                value={cardDraft.question}
                onChange={(e) => setCardDraft({ ...cardDraft, question: e.target.value })}
                placeholder="Question"
                className="w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <input
                value={cardDraft.answer}
                onChange={(e) => setCardDraft({ ...cardDraft, answer: e.target.value })}
                placeholder="Réponse attendue"
                className="w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <input
                value={cardDraft.explanation}
                onChange={(e) => setCardDraft({ ...cardDraft, explanation: e.target.value })}
                placeholder="Explication (facultatif)"
                className="w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-foreground-300"
              />
              <div className="flex justify-end">
                <button onClick={addCard} className="px-4 py-2 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer">
                  Ajouter la carte
                </button>
              </div>
            </div>
          )}

          {/* Contenu */}
          {!activeDeck ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {data.decks.length === 0 && (
                <p className="text-sm text-foreground-400 col-span-full text-center py-10">
                  Aucun jeu pour le moment. Créez-en un ou générez-en depuis vos notes.
                </p>
              )}
              {data.decks.map((deck) => {
                const due = deck.cards.filter((card) => card.nextReview <= todayIso()).length;
                return (
                  <article key={deck.id} className="bg-background-50 border border-background-200/50 rounded-xl p-4 flex flex-col">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-foreground-900 truncate">{deck.name}</h3>
                        <p className="text-[11px] text-foreground-500 truncate">
                          {deck.subject}{deck.chapter ? ` · ${deck.chapter}` : ''}
                        </p>
                      </div>
                      <button
                        onClick={() => deleteDeck(deck.id)}
                        className="w-7 h-7 rounded flex items-center justify-center text-foreground-400 hover:text-red-600 cursor-pointer flex-shrink-0"
                        title="Supprimer le jeu"
                      >
                        <i className="ri-delete-bin-line text-xs"></i>
                      </button>
                    </div>
                    <div className="flex items-center gap-2 mt-3 mb-3">
                      <span className="px-2 py-0.5 rounded-full bg-background-100 text-foreground-600 text-[10px] font-medium">
                        {deck.cards.length} carte{deck.cards.length !== 1 ? 's' : ''}
                      </span>
                      {due > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[10px] font-bold">
                          {due} à réviser
                        </span>
                      )}
                    </div>
                    <div className="mt-auto flex items-center gap-2">
                      <button
                        onClick={() => {
                          setActiveDeckId(deck.id);
                          setMode('browse');
                          setFlipped({});
                        }}
                        className="flex-1 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-medium whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                      >
                        Ouvrir
                      </button>
                      <button
                        onClick={() => {
                          setActiveDeckId(deck.id);
                          setQuiz(buildQuiz(deck, Math.min(8, deck.cards.length)));
                          setQuizIndex(0);
                          setAnswers([]);
                          setFinished(false);
                          setMode('quiz');
                        }}
                        disabled={deck.cards.length < 2}
                        className="flex-1 px-3 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40"
                      >
                        Quiz
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : mode === 'browse' ? (
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <button
                  onClick={() => startQuiz('quiz')}
                  disabled={deckCards.length < 2}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  <i className="ri-question-line"></i>
                  Mode quiz
                </button>
                <button
                  onClick={() => startQuiz('exam')}
                  disabled={deckCards.length < 2}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-medium whitespace-nowrap cursor-pointer disabled:opacity-40"
                >
                  <i className="ri-timer-line"></i>
                  Examen chronométré
                </button>
                <span className="text-[11px] text-foreground-400 ml-auto">{dueCards.length} carte(s) à réviser aujourd’hui</span>
              </div>

              {deckCards.length === 0 ? (
                <div className="text-center py-14 border border-dashed border-background-300/70 rounded-xl">
                  <i className="ri-stack-line text-2xl text-foreground-300 mb-2 block"></i>
                  <p className="text-sm text-foreground-500">Ce jeu est vide. Ajoutez vos premières cartes.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {deckCards.map((card) => (
                    <div key={card.id} className="bg-background-50 border border-background-200/50 rounded-xl p-4 flex flex-col min-h-[150px]">
                      <div className="flex items-center justify-between mb-2">
                        <span className="px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[9px] font-semibold whitespace-nowrap">
                          Niveau {card.level}
                        </span>
                        <button
                          onClick={() => deleteCard(card.id)}
                          className="w-6 h-6 rounded flex items-center justify-center text-foreground-400 hover:text-red-600 cursor-pointer"
                          title="Supprimer la carte"
                        >
                          <i className="ri-close-line text-xs"></i>
                        </button>
                      </div>
                      <button
                        onClick={() => setFlipped((prev) => ({ ...prev, [card.id]: !prev[card.id] }))}
                        className="flex-1 text-left cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-foreground-900">{card.question}</p>
                        <p className={`text-xs mt-2 leading-relaxed ${flipped[card.id] ? 'text-foreground-700' : 'text-foreground-400'}`}>
                          {flipped[card.id] ? card.answer : 'Cliquer pour révéler la réponse'}
                        </p>
                      </button>
                      <p className="text-[10px] text-foreground-400 mt-2">
                        Révision {formatShortDate(card.nextReview)} · ✓{card.right} ✗{card.wrong}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {data.results.length > 0 && (
                <div className="mt-6 bg-background-50 border border-background-200/50 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-background-200/50">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Derniers résultats</h3>
                  </div>
                  <ul className="divide-y divide-background-200/40">
                    {data.results.slice(0, 6).map((result) => (
                      <li key={result.id} className="flex items-center gap-3 px-4 py-2.5">
                        <i className={`${result.mode === 'exam' ? 'ri-timer-line' : 'ri-question-line'} text-foreground-400 text-sm`}></i>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-foreground-800 truncate">{result.deckName}</p>
                          <p className="text-[10px] text-foreground-400">
                            {new Date(result.at).toLocaleDateString('fr-FR')} · {result.mode === 'exam' ? 'Examen' : 'Quiz'}
                          </p>
                        </div>
                        <span className={`text-xs font-bold ${result.score / result.total >= 0.7 ? 'text-accent-700' : 'text-primary-700'}`}>
                          {result.score}/{result.total}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-background-50 border border-background-200/50 rounded-xl p-5">
              {quiz.length === 0 ? (
                <p className="text-sm text-foreground-500">Ce jeu ne contient pas assez de cartes.</p>
              ) : finished ? (
                <div className="text-center py-6">
                  <div className="w-16 h-16 rounded-full bg-accent-100 text-accent-800 flex items-center justify-center mx-auto mb-3">
                    <i className="ri-trophy-line text-2xl"></i>
                  </div>
                  <h3 className="text-lg font-bold font-heading text-foreground-950">Résultat</h3>
                  <p className="text-3xl font-bold text-foreground-900 mt-1">
                    {score}/{quiz.length}
                  </p>
                  <p className="text-sm text-foreground-500 mt-1">
                    {Math.round((score / quiz.length) * 100)}% de réponses correctes
                    {mode === 'exam' ? ` · temps restant ${Math.floor(Math.max(remaining, 0) / 60)}m${Math.max(remaining, 0) % 60}s` : ''}
                  </p>
                  <div className="max-h-56 overflow-y-auto mt-4 text-left space-y-2">
                    {quiz.map((question, index) => (
                      <div key={question.cardId} className="p-2.5 rounded-lg bg-background-100/60">
                        <p className="text-xs font-medium text-foreground-800">{index + 1}. {question.question}</p>
                        <p className="text-[11px] text-foreground-600 mt-0.5">
                          <i className={answers[index] === question.correctIndex ? 'ri-checkbox-circle-line text-accent-600' : 'ri-close-circle-line text-red-500'}></i>{' '}
                          {question.options[question.correctIndex]}
                        </p>
                        {question.explanation && question.explanation !== question.options[question.correctIndex] && (
                          <p className="text-[10px] text-foreground-400 mt-0.5">{question.explanation}</p>
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="flex items-center justify-center gap-2 mt-4">
                    <button onClick={() => startQuiz(mode === 'exam' ? 'exam' : 'quiz')} className="px-4 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-medium whitespace-nowrap cursor-pointer">
                      Recommencer
                    </button>
                    <button onClick={resetQuiz} className="px-4 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-medium whitespace-nowrap cursor-pointer">
                      Retour au jeu
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <span className="text-xs text-foreground-500">
                      Question {quizIndex + 1} / {quiz.length}
                    </span>
                    {mode === 'exam' && (
                      <span className="px-2.5 py-1 rounded-full bg-primary-100 text-primary-800 text-xs font-bold">
                        <i className="ri-timer-line mr-1"></i>
                        {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}
                      </span>
                    )}
                  </div>
                  <div className="w-full h-1.5 bg-background-100 rounded-full mb-5 overflow-hidden">
                    <div
                      className="h-full bg-accent-500 transition-all"
                      style={{ width: `${((quizIndex + 1) / quiz.length) * 100}%` }}
                    ></div>
                  </div>
                  <h3 className="text-base font-semibold text-foreground-950 mb-4">{quiz[quizIndex].question}</h3>
                  <div className="space-y-2">
                    {quiz[quizIndex].options.map((option, optionIndex) => (
                      <button
                        key={optionIndex}
                        onClick={() => answerQuestion(optionIndex)}
                        className="w-full text-left px-4 py-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-800 hover:border-foreground-300 hover:bg-background-100/60 transition-colors cursor-pointer"
                      >
                        <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-background-100 text-[10px] font-bold text-foreground-600 mr-2">
                          {String.fromCharCode(65 + optionIndex)}
                        </span>
                        {option}
                      </button>
                    ))}
                  </div>
                  <button onClick={resetQuiz} className="mt-4 text-xs text-foreground-400 hover:text-foreground-700 cursor-pointer">
                    Quitter le test
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}