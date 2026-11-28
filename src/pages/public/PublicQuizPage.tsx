import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import FigureCanvas from '@/components/feature/FigureCanvas';
import { formatClock, subjectIcon, type Quiz, type QuizAnswer, type QuizQuestion } from '@/lib/quizModel';
import {
  fetchPublicQuiz,
  submitPublicAttempt,
  type PublicQuizCreator,
} from '@/lib/publicQuiz';

// ─────────────────────────────────────────────────────────────
// Page PUBLIQUE d'un quiz partagé : /quiz/<utilisateur>/<id>
// • Un visiteur non inscrit saisit son nom puis répond.
// • Un membre connecté est invité à ouvrir le quiz dans son espace.
// • Le créateur retrouve ces réponses dans Zifek Flashcards.
// ─────────────────────────────────────────────────────────────

type Phase = 'intro' | 'playing' | 'done';

const STORAGE_NAME = 'zifek-quiz-guest-name';

function normalize(value: string): string {
  return value.replace(',', '.').trim().toLowerCase();
}

function isAnswerCorrect(question: QuizQuestion, value: number | null, numeric: string): boolean {
  if (question.type === 'numeric') {
    const expected = normalize(String(question.correctValue || ''));
    return expected.length > 0 && normalize(numeric) === expected;
  }
  return value !== null && value === question.correctIndex;
}

export default function PublicQuizPage() {
  const { username = '', quizId = '' } = useParams<{ username: string; quizId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [creator, setCreator] = useState<PublicQuizCreator | null>(null);

  const [phase, setPhase] = useState<Phase>('intro');
  const [guestName, setGuestName] = useState('');
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<Record<string, number | null>>({});
  const [numericValues, setNumericValues] = useState<Record<string, string>>({});
  const [remaining, setRemaining] = useState(0);
  const [startedAt, setStartedAt] = useState<number>(0);
  const [result, setResult] = useState<{ score: number; total: number; answers: QuizAnswer[] } | null>(null);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const submittedRef = useRef(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_NAME);
      if (saved) setGuestName(saved);
    } catch {
      /* stockage indisponible */
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true);
      try {
        const payload = await fetchPublicQuiz(username, quizId);
        if (!alive) return;
        setQuiz(payload.quiz);
        setCreator(payload.creator);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Quiz introuvable.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [username, quizId]);

  const questions = quiz?.questions || [];
  const current = questions[index];

  const finish = useCallback(async (reason: 'completed' | 'timeout') => {
    if (!quiz || submittedRef.current) return;
    submittedRef.current = true;
    const elapsed = startedAt ? Math.round((Date.now() - startedAt) / 1000) : 0;

    const answers: QuizAnswer[] = quiz.questions.map((question) => {
      const value = selected[question.id] ?? null;
      return {
        questionId: question.id,
        selectedIndex: value,
        correct: isAnswerCorrect(question, value, numericValues[question.id] || ''),
      };
    });

    const localScore = answers.filter((answer) => answer.correct).length;
    setResult({ score: localScore, total: quiz.questions.length, answers });
    setPhase('done');
    setSending(true);
    setSendError('');

    try {
      const stored = await submitPublicAttempt({
        username,
        quizId: quiz.id,
        participantName: guestName.trim() || user?.name || 'Visiteur',
        participantEmail: user?.email || '',
        userId: user?.id ?? null,
        elapsedSeconds: elapsed,
        finishedReason: reason,
        answers,
      });
      setResult({ score: stored.score, total: stored.total, answers });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Envoi impossible.');
    } finally {
      setSending(false);
    }
  }, [quiz, selected, numericValues, startedAt, guestName, username, quizId, user]);

  useEffect(() => {
    if (phase !== 'playing') return undefined;
    const timer = window.setInterval(() => {
      setRemaining((value) => {
        if (value <= 1) {
          window.clearInterval(timer);
          void finish('timeout');
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, finish]);

  const start = () => {
    if (!quiz) return;
    if (!guestName.trim() && !user) return;
    try {
      if (guestName.trim()) localStorage.setItem(STORAGE_NAME, guestName.trim());
    } catch {
      /* stockage indisponible */
    }
    submittedRef.current = false;
    setSelected({});
    setNumericValues({});
    setIndex(0);
    setResult(null);
    setSendError('');
    setRemaining(quiz.durationSeconds);
    setStartedAt(Date.now());
    setPhase('playing');
  };

  const answeredCount = useMemo(
    () => questions.filter((question) => {
      if (question.type === 'numeric') return Boolean((numericValues[question.id] || '').trim());
      return selected[question.id] != null;
    }).length,
    [questions, numericValues, selected],
  );

  const progress = questions.length > 0 ? Math.round((answeredCount / questions.length) * 100) : 0;

  const cardWhite = 'bg-background-50 border border-background-200/60 rounded-2xl';

  return (
    <div className="min-h-screen bg-background-100 flex flex-col">
      <header className="px-4 md:px-8 py-4 flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2 no-underline">
          <span className="w-9 h-9 rounded-xl bg-primary-500 text-background-50 flex items-center justify-center font-bold">
            Z
          </span>
          <span className="text-sm font-bold font-heading text-foreground-950 tracking-tight">Zifek · Quiz</span>
        </Link>
        {user ? (
          <button
            type="button"
            onClick={() => navigate(`/mon-compte/apps/zifek-flashcards?quiz=${encodeURIComponent(quizId)}&u=${encodeURIComponent(username)}&start=1`)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-background-50 border border-background-200/70 text-xs font-semibold text-foreground-800 whitespace-nowrap cursor-pointer hover:bg-background-200/40"
          >
            <i className="ri-flashlight-line"></i>
            Ouvrir dans mon espace
          </button>
        ) : (
          <Link
            to="/register-client"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-background-50 border border-background-200/70 text-xs font-semibold text-foreground-800 whitespace-nowrap no-underline hover:bg-background-200/40"
          >
            <i className="ri-user-add-line"></i>
            Créer un compte
          </Link>
        )}
      </header>

      <main className="flex-1 px-4 md:px-6 pb-16">
        <div className="max-w-3xl mx-auto">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-32 gap-3">
              <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
              <p className="text-xs text-foreground-500">Ouverture du quiz…</p>
            </div>
          ) : error || !quiz || !creator ? (
            <div className={`${cardWhite} p-8 text-center mt-10`}>
              <div className="w-14 h-14 rounded-2xl bg-accent-100 text-accent-700 flex items-center justify-center mx-auto mb-3">
                <i className="ri-link-unlink text-2xl"></i>
              </div>
              <h1 className="text-lg font-bold font-heading text-foreground-950">Quiz indisponible</h1>
              <p className="mt-1.5 text-sm text-foreground-600">{error || 'Ce lien ne correspond à aucun quiz.'}</p>
              <Link
                to="/"
                className="inline-flex items-center gap-1.5 mt-5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600"
              >
                <i className="ri-arrow-left-line"></i>Retour à l’accueil
              </Link>
            </div>
          ) : (
            <>
              {/* En-tête du quiz */}
              <section className="mt-2 mb-5">
                <div className="flex items-center gap-2 mb-3">
                  <span className="w-9 h-9 rounded-full overflow-hidden bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
                    {creator.image ? (
                      <img src={creator.image} alt={creator.name} className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xs font-bold">{creator.name.charAt(0).toUpperCase()}</span>
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] uppercase tracking-[0.14em] text-foreground-400 font-semibold">Quiz de</p>
                    <p className="text-sm font-semibold text-foreground-900 truncate">
                      {creator.name}
                      {creator.commerce ? <span className="text-foreground-400 font-normal"> · {creator.commerce}</span> : null}
                    </p>
                  </div>
                </div>

                <h1 className="text-2xl md:text-4xl font-bold font-heading text-foreground-950 leading-tight">
                  {quiz.title}
                </h1>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold">
                    <i className={`${subjectIcon(quiz.subject)} text-xs`}></i>
                    {quiz.subject}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold capitalize">
                    <i className="ri-bar-chart-line text-xs"></i>
                    {quiz.difficulty}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background-50 border border-background-200/70 text-foreground-700 text-[11px] font-semibold">
                    <i className="ri-question-line text-xs"></i>
                    {questions.length} questions
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background-50 border border-background-200/70 text-foreground-700 text-[11px] font-semibold">
                    <i className="ri-timer-line text-xs"></i>
                    {formatClock(quiz.durationSeconds)}
                  </span>
                </div>
              </section>

              {phase === 'intro' && (
                <section className={`${cardWhite} p-5 md:p-7`}>
                  <h2 className="text-base font-bold font-heading text-foreground-950">Prêt à jouer ?</h2>
                  <p className="text-xs text-foreground-500 mt-1">
                    Indiquez votre nom pour que {creator.name.split(' ')[0]} puisse voir votre score.
                    Aucun compte n’est nécessaire.
                  </p>

                  {user ? (
                    <div className="mt-4 flex items-start gap-2 rounded-xl bg-secondary-50 border border-secondary-200/70 px-3.5 py-3">
                      <i className="ri-user-3-line text-secondary-700 mt-0.5"></i>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-secondary-900">
                          Vous êtes connecté en tant que {user.name}
                        </p>
                        <p className="text-[11px] text-foreground-500 mt-0.5">
                          Votre score sera enregistré sur votre compte. Vous pouvez aussi ouvrir ce quiz dans votre
                          espace Zifek Flashcards.
                        </p>
                      </div>
                    </div>
                  ) : null}

                  {!user && (
                    <div className="mt-4">
                      <label className="block text-[11px] font-semibold text-foreground-600 mb-1.5">
                        Votre nom <span className="text-accent-600">*</span>
                      </label>
                      <div className="relative">
                        <i className="ri-user-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
                        <input
                          value={guestName}
                          onChange={(event) => setGuestName(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && guestName.trim()) start();
                          }}
                          maxLength={60}
                          placeholder="Ex. Aïcha M."
                          className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 box-border"
                        />
                      </div>
                    </div>
                  )}

                  <div className="mt-5 flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <button
                      type="button"
                      onClick={start}
                      disabled={!user && !guestName.trim()}
                      className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-50"
                    >
                      <i className="ri-play-fill"></i>
                      Commencer le quiz
                    </button>
                    <p className="text-[11px] text-foreground-400">
                      {questions.length} questions · chrono de {formatClock(quiz.durationSeconds)} · retour immédiat
                    </p>
                  </div>
                </section>
              )}

              {phase === 'playing' && current && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-foreground-600">
                      Question {index + 1} / {questions.length}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold ${
                        remaining <= 30
                          ? 'bg-accent-100 text-accent-900'
                          : 'bg-background-50 border border-background-200/70 text-foreground-700'
                      }`}
                    >
                      <i className="ri-timer-line"></i>
                      {formatClock(remaining)}
                    </span>
                  </div>

                  <div className="h-1.5 rounded-full bg-background-200/70 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary-500 transition-all duration-300"
                      style={{ width: `${Math.round(((index + 1) / questions.length) * 100)}%` }}
                    ></div>
                  </div>

                  <div className={`${cardWhite} p-5 md:p-6`}>
                    <p className="text-sm md:text-base font-semibold text-foreground-950 leading-relaxed whitespace-pre-line">
                      {current.prompt}
                    </p>

                    {current.figure && (
                      <div className="mt-4">
                        <FigureCanvas figure={current.figure} />
                      </div>
                    )}

                    {current.type === 'numeric' ? (
                      <div className="mt-4">
                        <label className="block text-[11px] font-semibold text-foreground-600 mb-1.5">
                          Votre réponse
                        </label>
                        <input
                          value={numericValues[current.id] || ''}
                          onChange={(event) => setNumericValues((prev) => ({ ...prev, [current.id]: event.target.value }))}
                          inputMode="decimal"
                          placeholder="Saisissez un nombre"
                          className="w-full max-w-xs px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 box-border"
                        />
                      </div>
                    ) : (
                      <div className={`mt-4 grid gap-2 ${quiz.layout.optionColumns === 2 ? 'sm:grid-cols-2' : 'grid-cols-1'}`}>
                        {current.options.map((option, optionIndex) => {
                          const active = selected[current.id] === optionIndex;
                          return (
                            <button
                              key={`${current.id}-${optionIndex}`}
                              type="button"
                              onClick={() => setSelected((prev) => ({ ...prev, [current.id]: optionIndex }))}
                              className={`flex items-start gap-3 text-left px-3.5 py-3 rounded-xl border transition-colors cursor-pointer ${
                                active
                                  ? 'border-primary-400 bg-primary-100/70 text-foreground-950'
                                  : 'border-background-200/70 bg-background-50 text-foreground-800 hover:bg-background-100/70'
                              }`}
                            >
                              <span
                                className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold flex-shrink-0 ${
                                  active ? 'bg-primary-500 text-background-50' : 'bg-background-200/70 text-foreground-600'
                                }`}
                              >
                                {String.fromCharCode(65 + optionIndex)}
                              </span>
                              <span className="text-sm leading-relaxed flex-1 min-w-0">{option}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setIndex((value) => Math.max(0, value - 1))}
                      disabled={index === 0}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-background-50 border border-background-200/70 text-xs font-semibold text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-200/40 disabled:opacity-40"
                    >
                      <i className="ri-arrow-left-line"></i>Précédent
                    </button>

                    {index === questions.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => void finish('completed')}
                        disabled={sending}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-accent-500 text-background-50 text-sm font-bold whitespace-nowrap cursor-pointer hover:bg-accent-600 disabled:opacity-60"
                      >
                        <i className="ri-flag-2-line"></i>
                        Terminer
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setIndex((value) => Math.min(questions.length - 1, value + 1))}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-foreground-950 text-background-50 text-sm font-semibold whitespace-nowrap cursor-pointer hover:bg-foreground-800"
                      >
                        Suivant<i className="ri-arrow-right-line"></i>
                      </button>
                    )}
                  </div>

                  <p className="text-center text-[11px] text-foreground-400">
                    {answeredCount} / {questions.length} répondue(s) · {progress} %
                  </p>
                </section>
              )}

              {phase === 'done' && result && (
                <section className="space-y-4">
                  <div className={`${cardWhite} p-6 text-center`}>
                    <div className="relative w-28 h-28 mx-auto mb-3">
                      <div
                        className="w-28 h-28 rounded-full"
                        style={{
                          background: `conic-gradient(oklch(var(--accent-500)) ${Math.round(
                            (result.score / Math.max(1, result.total)) * 100,
                          )}%, oklch(var(--background-200)) 0)`,
                        }}
                      ></div>
                      <div className="absolute inset-2 rounded-full bg-background-50 flex flex-col items-center justify-center">
                        <span className="text-2xl font-bold font-heading text-foreground-950">
                          {result.score}/{result.total}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider text-foreground-400 font-semibold">
                          score
                        </span>
                      </div>
                    </div>

                    <h2 className="text-lg font-bold font-heading text-foreground-950">
                      {Math.round((result.score / Math.max(1, result.total)) * 100) >= 70
                        ? 'Bravo, beau score !'
                        : 'Quiz terminé !'}
                    </h2>
                    <p className="text-xs text-foreground-500 mt-1">
                      {sending
                        ? 'Envoi de votre participation au créateur…'
                        : sendError
                          ? sendError
                          : `Votre participation a été transmise à ${creator.name}.`}
                    </p>

                    <div className="mt-4 flex flex-col sm:flex-row items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          submittedRef.current = false;
                          start();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                      >
                        <i className="ri-refresh-line"></i>Rejouer
                      </button>
                      {!user && (
                        <Link
                          to="/register-client"
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap no-underline hover:bg-primary-600"
                        >
                          <i className="ri-sparkling-line"></i>
                          Créer mes propres quiz
                        </Link>
                      )}
                    </div>
                  </div>

                  <div className={`${cardWhite} overflow-hidden`}>
                    <div className="px-4 py-3 border-b border-background-200/60 flex items-center justify-between gap-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-foreground-500">Correction</h3>
                      <span className="text-[11px] text-foreground-400">
                        {result.answers.filter((answer) => answer.correct).length} bonne(s) réponse(s)
                      </span>
                    </div>
                    <ul className="divide-y divide-background-200/50">
                      {quiz.questions.map((question, questionIndex) => {
                        const answer = result.answers.find((item) => item.questionId === question.id);
                        const correct = answer?.correct === true;
                        return (
                          <li key={question.id} className="px-4 py-3">
                            <div className="flex items-start gap-2.5">
                              <span
                                className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${
                                  correct ? 'bg-accent-100 text-accent-800' : 'bg-background-200/70 text-foreground-600'
                                }`}
                              >
                                <i className={`text-[11px] ${correct ? 'ri-check-line' : 'ri-close-line'}`}></i>
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-semibold text-foreground-900">
                                  {questionIndex + 1}. {question.prompt}
                                </p>
                                <p className="text-[11px] mt-1 text-foreground-600">
                                  {question.type === 'numeric'
                                    ? `Votre réponse : ${numericValues[question.id] || '—'} · Réponse attendue : ${question.correctValue || '—'}`
                                    : `Votre réponse : ${selected[question.id] != null ? question.options[selected[question.id] as number] : '—'} · Bonne réponse : ${question.options[question.correctIndex] || '—'}`}
                                </p>
                                {question.explanation ? (
                                  <p className="text-[11px] text-foreground-500 mt-1 leading-relaxed">{question.explanation}</p>
                                ) : null}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>

                  <p className="text-center text-[11px] text-foreground-400">
                    Quiz proposé par {creator.name} sur Zifek.
                  </p>
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}