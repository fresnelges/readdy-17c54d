import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MathText, { inlineHtml } from '@/components/feature/MathText';
import FigureCanvas from '@/components/feature/FigureCanvas';
import { formatClock, subjectIcon, type Quiz, type QuizAnswer, type QuizAttemptResult } from '@/lib/quizModel';

interface Props {
  quiz: Quiz;
  t: (key: string) => string;
  /** Appelé une seule fois, à la fin de la partie. */
  onComplete: (payload: QuizAttemptResult) => void;
  onExit: () => void;
  /** Relance immédiatement les seules questions ratées. */
  onTargetedRetry?: (wrongIds: string[]) => void;
  /** Exporte le quiz en PDF (feuille imprimable). */
  onExportPdf?: () => void;
}

const ACCENTS = {
  primary: {
    badge: 'bg-primary-100 text-primary-800',
    button: 'bg-primary-500 text-background-50 hover:bg-primary-600',
    solid: 'bg-primary-500',
    soft: 'bg-primary-50',
    text: 'text-primary-700',
  },
  accent: {
    badge: 'bg-accent-100 text-accent-800',
    button: 'bg-accent-500 text-background-50 hover:bg-accent-600',
    solid: 'bg-accent-500',
    soft: 'bg-accent-50',
    text: 'text-accent-700',
  },
  secondary: {
    badge: 'bg-secondary-100 text-secondary-900',
    button: 'bg-secondary-500 text-background-50 hover:bg-secondary-600',
    solid: 'bg-secondary-500',
    soft: 'bg-secondary-50',
    text: 'text-secondary-800',
  },
} as const;

function normalizeNumber(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '').replace(',', '.').replace(/^\+/, '');
}

export default function QuizRunner({ quiz, t, onComplete, onExit, onTargetedRetry, onExportPdf }: Props) {
  const questions = quiz.questions;
  const total = questions.length;
  const accent = ACCENTS[quiz.layout.accent] || ACCENTS.accent;

  const [index, setIndex] = useState(0);
  const [choices, setChoices] = useState<Record<string, number>>({});
  const [numericAnswers, setNumericAnswers] = useState<Record<string, string>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [numericDraft, setNumericDraft] = useState('');
  const [finished, setFinished] = useState<'completed' | 'timeout' | null>(null);
  const [remaining, setRemaining] = useState(quiz.durationSeconds);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const startedAtRef = useRef(Date.now());
  const finishedRef = useRef(false);
  const reportedRef = useRef(false);
  const finalizeRef = useRef<(reason: 'completed' | 'timeout') => void>(() => {});

  const question = questions[index];
  const questionRevealed = question ? Boolean(revealed[question.id]) : false;
  const selectedChoice = question ? choices[question.id] : undefined;
  const isLast = index + 1 >= total;

  const isAnswerCorrect = useCallback(
    (questionId: string) => {
      const target = questions.find((item) => item.id === questionId);
      if (!target) return false;
      if (target.type === 'numeric') {
        const given = normalizeNumber(numericAnswers[questionId] || '');
        const expected = normalizeNumber(target.correctValue || '');
        if (!given || !expected) return false;
        return given === expected || Number(given) === Number(expected);
      }
      return choices[questionId] === target.correctIndex;
    },
    [questions, choices, numericAnswers],
  );

  const finalize = useCallback(
    (reason: 'completed' | 'timeout') => {
      if (finishedRef.current) return;
      finishedRef.current = true;

      const answers: QuizAnswer[] = questions.map((item) => ({
        questionId: item.id,
        selectedIndex: choices[item.id] ?? null,
        correct: isAnswerCorrect(item.id),
      }));
      const correctIds = answers.filter((answer) => answer.correct).map((answer) => answer.questionId);
      const wrongIds = answers.filter((answer) => !answer.correct).map((answer) => answer.questionId);
      const elapsed = Math.min(quiz.durationSeconds, Math.round((Date.now() - startedAtRef.current) / 1000));
      const xp = correctIds.length * 10 + (wrongIds.length === 0 && reason === 'completed' ? 15 : 0);

      setElapsedSeconds(elapsed);
      setFinished(reason);
      if (!reportedRef.current) {
        reportedRef.current = true;
        onComplete({
          score: correctIds.length,
          total,
          xp,
          correctIds,
          wrongIds,
          answers,
          finishedReason: reason,
          elapsedSeconds: elapsed,
        });
      }
    },
    [questions, choices, isAnswerCorrect, quiz.durationSeconds, total, onComplete],
  );

  finalizeRef.current = finalize;

  // Chrono : calculé depuis l'heure de départ (résiste aux onglets en veille).
  useEffect(() => {
    if (finished) return undefined;
    const tick = () => {
      const elapsed = Math.floor((Date.now() - startedAtRef.current) / 1000);
      const left = Math.max(0, quiz.durationSeconds - elapsed);
      setRemaining(left);
      if (left <= 0) finalizeRef.current('timeout');
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [finished, quiz.durationSeconds]);

  useEffect(() => {
    setNumericDraft('');
  }, [index]);

  const revealCurrent = () => {
    if (!question) return;
    setRevealed((prev) => ({ ...prev, [question.id]: true }));
  };

  const pickOption = (optionIndex: number) => {
    if (!question || questionRevealed || finished) return;
    setChoices((prev) => ({ ...prev, [question.id]: optionIndex }));
    revealCurrent();
  };

  const submitNumeric = () => {
    if (!question || questionRevealed || finished) return;
    if (!numericDraft.trim()) return;
    setNumericAnswers((prev) => ({ ...prev, [question.id]: numericDraft.trim() }));
    revealCurrent();
  };

  const next = () => {
    if (isLast) {
      finalize('completed');
      return;
    }
    setIndex((value) => Math.min(total - 1, value + 1));
  };

  const restart = () => {
    setChoices({});
    setNumericAnswers({});
    setRevealed({});
    setIndex(0);
    setNumericDraft('');
    setFinished(null);
    finishedRef.current = false;
    reportedRef.current = false;
    startedAtRef.current = Date.now();
    setRemaining(quiz.durationSeconds);
    setElapsedSeconds(0);
  };

  const scoreCount = useMemo(
    () => questions.filter((item) => isAnswerCorrect(item.id)).length,
    [questions, isAnswerCorrect],
  );

  if (total === 0) {
    return (
      <div className="rounded-2xl border border-background-200/60 bg-background-50 p-8 text-center">
        <p className="text-sm text-foreground-500">Ce quiz ne contient aucune question.</p>
        <button onClick={onExit} className="mt-4 text-sm font-medium text-primary-700 cursor-pointer">
          Retour
        </button>
      </div>
    );
  }

  if (finished) {
    const percent = total > 0 ? Math.round((scoreCount / total) * 100) : 0;
    const wrongIds = questions.filter((item) => !isAnswerCorrect(item.id)).map((item) => item.id);
    const success = percent >= 60;
    const xp = scoreCount * 10 + (finished === 'completed' && scoreCount === total ? 15 : 0);
    return (
      <div className="rounded-2xl border border-background-200/50 bg-background-50 p-5 md:p-7">
        <div className="text-center">
          <div className="relative mx-auto h-28 w-28">
            <div
              className="h-full w-full rounded-full"
              style={{
                background: `conic-gradient(oklch(var(${success ? '--accent-500' : '--secondary-500'})) ${
                  percent * 3.6
                }deg, oklch(var(--background-200)) 0deg)`,
              }}
            ></div>
            <div className="absolute inset-[10px] flex flex-col items-center justify-center rounded-full bg-background-50">
              <span className="text-2xl font-bold font-heading text-foreground-950">{percent}%</span>
              <span className="text-[10px] text-foreground-500">
                {scoreCount}/{total}
              </span>
            </div>
          </div>

          <h3 className="mt-4 text-lg font-bold font-heading text-foreground-950">
            {finished === 'timeout'
              ? t('quiz.finished')
              : success
                ? t('cards.result')
                : t('cards.wrong')}
          </h3>

          {finished === 'timeout' ? (
            <div className="mx-auto mt-2 flex max-w-md items-start gap-2 rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-left text-[11px] text-primary-900">
              <i className="ri-lock-2-line mt-0.5 flex-shrink-0"></i>
              <span>{t('quiz.timeoutNote')}</span>
            </div>
          ) : (
            <p className="mx-auto mt-1.5 max-w-md text-xs text-foreground-500">
              {success
                ? 'Belle maîtrise du sujet. Gardez ce rythme, les révisions suivantes seront plus faciles.'
                : 'Relisez la correction ci-dessous, puis relancez le quiz : le chrono vous aidera à gagner en rapidité.'}
            </p>
          )}

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <span className="rounded-full bg-background-100 px-3 py-1 text-xs font-bold text-foreground-900">
              {scoreCount}/{total}
            </span>
            <span className="rounded-full bg-accent-100 px-3 py-1 text-xs font-bold text-accent-800">
              +{xp} XP
            </span>
            <span className="rounded-full bg-secondary-100 px-3 py-1 text-xs font-bold text-secondary-900">
              {t('quiz.duration')} {formatClock(quiz.durationSeconds)}
            </span>
            <span className="rounded-full bg-background-100 px-3 py-1 text-xs font-bold text-foreground-700">
              <i className="ri-timer-line mr-1"></i>
              {formatClock(elapsedSeconds)}
            </span>
          </div>
        </div>

        <div className="mt-5">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-foreground-400">
            {t('quiz.review')}
          </p>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {questions.map((item, position) => {
              const ok = isAnswerCorrect(item.id);
              const givenIndex = choices[item.id];
              const givenText =
                item.type === 'numeric'
                  ? numericAnswers[item.id] || '—'
                  : givenIndex != null
                    ? item.options[givenIndex] || '—'
                    : '—';
              return (
                <div
                  key={item.id}
                  className={`rounded-xl border p-3 ${
                    ok ? 'border-accent-200 bg-accent-50/60' : 'border-background-200/70 bg-background-50'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <span
                      className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                        ok ? 'bg-accent-500 text-background-50' : 'bg-background-200 text-foreground-700'
                      }`}
                    >
                      {position + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <MathText content={item.prompt} className="text-foreground-900" />
                      {item.figure ? <FigureCanvas figure={item.figure} className="my-2" /> : null}
                      <div className="mt-1.5 space-y-1 text-[11px]">
                        <div className={ok ? 'text-accent-800' : 'text-red-700'}>
                          <i className={ok ? 'ri-checkbox-circle-fill' : 'ri-close-circle-fill'}></i>{' '}
                          <span className="font-semibold">{t('quiz.yourAnswer')} :</span>{' '}
                          <span dangerouslySetInnerHTML={{ __html: inlineHtml(givenText) }} />
                        </div>
                        {!ok && (
                          <div className="text-foreground-700">
                            <i className="ri-lightbulb-line"></i>{' '}
                            <span className="font-semibold">{t('quiz.correctAnswer')} :</span>{' '}
                            <span
                              dangerouslySetInnerHTML={{
                                __html: inlineHtml(
                                  item.type === 'numeric'
                                    ? item.correctValue || '—'
                                    : item.options[item.correctIndex] || '—',
                                ),
                              }}
                            />
                          </div>
                        )}
                        {item.explanation ? (
                          <div className="rounded-md bg-background-100/70 px-2 py-1.5 text-foreground-600">
                            <MathText content={item.explanation} />
                          </div>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {onTargetedRetry && wrongIds.length > 0 ? (
            <button
              onClick={() => onTargetedRetry(wrongIds)}
              className="flex items-center gap-1.5 rounded-full bg-accent-500 px-5 py-2.5 text-sm font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-accent-600"
            >
              <i className="ri-focus-3-line"></i>
              Révision ciblée ({wrongIds.length})
            </button>
          ) : null}
          <button
            onClick={restart}
            className="flex items-center gap-1.5 rounded-full bg-foreground-950 px-5 py-2.5 text-sm font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-foreground-800"
          >
            <i className="ri-restart-line"></i>
            {t('cards.restart')}
          </button>
          {onExportPdf ? (
            <button
              onClick={onExportPdf}
              className="flex items-center gap-1.5 rounded-full border border-background-300/70 px-5 py-2.5 text-sm font-semibold text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-100"
            >
              <i className="ri-file-pdf-2-line"></i>
              Exporter en PDF
            </button>
          ) : null}
          <button
            onClick={onExit}
            className="rounded-full bg-background-100 px-5 py-2.5 text-sm font-medium text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-200/70"
          >
            {t('cards.backToDeck')}
          </button>
        </div>
      </div>
    );
  }

  if (!question) return null;

  const displayCorrect = question.type === 'numeric'
    ? normalizeNumber(numericAnswers[question.id] || '') === normalizeNumber(question.correctValue || '')
    : selectedChoice === question.correctIndex;
  const isPanel = quiz.layout.style === 'panel';
  const progress = ((index + (questionRevealed ? 1 : 0)) / total) * 100;

  return (
    <div className="overflow-hidden rounded-2xl border border-background-200/50 bg-background-50">
      {/* En-tête : progression + chrono */}
      <div className="border-b border-background-200/50 px-4 py-3 md:px-6">
        <div className="flex items-center gap-2.5">
          <button
            onClick={onExit}
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-foreground-400 hover:bg-background-100 cursor-pointer"
            title={t('cards.backToDeck')}
          >
            <i className="ri-close-line"></i>
          </button>

          <div className="min-w-0 flex-1">
            <div className="mb-1 flex items-center gap-2">
              <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold whitespace-nowrap ${accent.badge}`}>
                <i className={`${subjectIcon(quiz.subject)} text-[11px]`}></i>
                {quiz.subject}
              </span>
              <span className="truncate text-[11px] font-semibold text-foreground-700">{quiz.title}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-background-100">
              <div
                className={`h-full rounded-full transition-all duration-300 ${accent.solid}`}
                style={{ width: `${progress}%` }}
              ></div>
            </div>
          </div>

          <div
            className={`flex flex-shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs font-bold tabular-nums ${
              remaining <= 30
                ? 'bg-red-100 text-red-700'
                : remaining <= 90
                  ? 'bg-accent-100 text-accent-800'
                  : 'bg-background-100 text-foreground-700'
            }`}
          >
            <i className={`${remaining <= 30 ? 'ri-alarm-warning-line' : 'ri-timer-line'} text-sm`}></i>
            {formatClock(remaining)}
          </div>

          <span className="flex-shrink-0 text-[11px] font-bold tabular-nums text-foreground-500">
            {index + 1}/{total}
          </span>
        </div>
      </div>

      <div className="p-4 md:p-6">
        <div className={isPanel ? 'lg:grid lg:grid-cols-[1fr_210px] lg:gap-6' : ''}>
          <div className="min-w-0">
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
              {t('quiz.question')} {index + 1}
            </p>
            <MathText
              content={question.prompt}
              className="[&_p]:text-base [&_p]:font-semibold [&_p]:leading-relaxed [&_p]:text-foreground-950 md:[&_p]:text-lg"
            />

            {question.figure ? <FigureCanvas figure={question.figure} className="mt-3" /> : null}

            {question.type === 'numeric' ? (
              <div className="mt-4">
                <label className="mb-1 block text-[11px] font-medium text-foreground-500">
                  {t('quiz.yourAnswer')}
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={numericDraft}
                    onChange={(event) => setNumericDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') submitNumeric();
                    }}
                    disabled={questionRevealed}
                    inputMode="decimal"
                    placeholder="Votre résultat"
                    className="w-full min-w-0 box-border rounded-lg border border-background-200/70 bg-background-50 px-3 py-2.5 text-sm text-foreground-900 focus:border-foreground-300 focus:outline-none disabled:opacity-60"
                  />
                  <button
                    onClick={submitNumeric}
                    disabled={questionRevealed || !numericDraft.trim()}
                    className={`rounded-full px-4 py-2.5 text-sm font-semibold whitespace-nowrap cursor-pointer disabled:opacity-40 ${accent.button}`}
                  >
                    Valider
                  </button>
                </div>
              </div>
            ) : (
              <div
                className={`mt-4 grid gap-2.5 ${
                  quiz.layout.optionColumns === 2 ? 'sm:grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {question.options.map((option, optionIndex) => {
                  const picked = selectedChoice === optionIndex;
                  const isRight = optionIndex === question.correctIndex;
                  let tone =
                    'border-background-200/70 bg-background-50 text-foreground-800 hover:border-foreground-300 hover:bg-background-100/60';
                  if (questionRevealed && isRight) tone = 'border-accent-400 bg-accent-50 text-accent-900';
                  else if (questionRevealed && picked && !isRight) tone = 'border-red-400 bg-red-50 text-red-800';

                  return (
                    <button
                      key={optionIndex}
                      type="button"
                      onClick={() => pickOption(optionIndex)}
                      disabled={questionRevealed}
                      className={`flex items-start gap-2.5 rounded-xl border-2 px-3.5 py-3 text-left transition-colors cursor-pointer disabled:cursor-default ${tone}`}
                    >
                      <span className="mt-0.5 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md bg-background-100 text-[11px] font-bold text-foreground-600">
                        {String.fromCharCode(65 + optionIndex)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <MathText content={option} className="[&_p]:text-sm [&_p]:leading-snug" />
                      </span>
                      {questionRevealed && isRight ? (
                        <i className="ri-check-line mt-0.5 flex-shrink-0 text-accent-600"></i>
                      ) : null}
                      {questionRevealed && picked && !isRight ? (
                        <i className="ri-close-line mt-0.5 flex-shrink-0 text-red-500"></i>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            )}

            {questionRevealed ? (
              <div
                className={`mt-4 flex items-start gap-2.5 rounded-xl px-3.5 py-3 ${
                  displayCorrect
                    ? 'border border-accent-200 bg-accent-50 text-accent-900'
                    : 'border border-red-200 bg-red-50 text-red-800'
                }`}
              >
                <i
                  className={`mt-0.5 flex-shrink-0 ${
                    displayCorrect ? 'ri-emotion-happy-line' : 'ri-emotion-sad-line'
                  } text-lg`}
                ></i>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">
                    {displayCorrect ? t('cards.correct') : t('cards.wrong')}
                  </p>
                  {!displayCorrect ? (
                    <div className="mt-1 text-xs">
                      <span className="font-semibold">{t('quiz.correctAnswer')} : </span>
                      <span
                        dangerouslySetInnerHTML={{
                          __html: inlineHtml(
                            question.type === 'numeric'
                              ? question.correctValue || '—'
                              : question.options[question.correctIndex] || '—',
                          ),
                        }}
                      />
                    </div>
                  ) : null}
                  {question.explanation ? (
                    <div className="mt-1.5 text-xs opacity-90">
                      <MathText content={question.explanation} className="[&_p]:text-xs" />
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}

            <div className="mt-4 flex flex-wrap items-center gap-2">
              {questionRevealed ? (
                <button
                  onClick={next}
                  className={`flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold whitespace-nowrap cursor-pointer ${accent.button}`}
                >
                  {isLast ? t('quiz.finish') : t('quiz.next')}
                  <i className={isLast ? 'ri-flag-line' : 'ri-arrow-right-line'}></i>
                </button>
              ) : (
                <button
                  onClick={revealCurrent}
                  className="rounded-full bg-background-100 px-4 py-2 text-xs font-medium text-foreground-600 whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                >
                  {t('quiz.skip')}
                </button>
              )}
              {!isLast ? (
                <button
                  onClick={() => finalize('completed')}
                  className="ml-auto rounded-full px-3 py-2 text-[11px] font-medium text-foreground-400 whitespace-nowrap cursor-pointer hover:text-foreground-700"
                >
                  {t('quiz.endNow')}
                </button>
              ) : null}
            </div>
          </div>

          {isPanel ? (
            <aside className="mt-5 space-y-3 border-t border-background-200/50 pt-4 lg:mt-0 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <div className={`rounded-xl px-3 py-2.5 ${accent.soft}`}>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-foreground-500">
                  {t('quiz.timeLeft')}
                </p>
                <p className="text-xl font-bold font-heading tabular-nums text-foreground-950">
                  {formatClock(remaining)}
                </p>
              </div>
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                  {t('quiz.progress')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {questions.map((item, position) => {
                    const done = Boolean(revealed[item.id]);
                    const ok = done && isAnswerCorrect(item.id);
                    return (
                      <span
                        key={item.id}
                        className={`flex h-6 w-6 items-center justify-center rounded-md text-[10px] font-bold ${
                          position === index
                            ? `${accent.solid} text-background-50`
                            : ok
                              ? 'bg-accent-100 text-accent-800'
                              : done
                                ? 'bg-red-100 text-red-700'
                                : 'bg-background-100 text-foreground-400'
                        }`}
                      >
                        {position + 1}
                      </span>
                    );
                  })}
                </div>
              </div>
              <p className="text-[10px] leading-relaxed text-foreground-400">
                {quiz.difficulty} · {total} {t('quiz.questions')}
              </p>
            </aside>
          ) : null}
        </div>
      </div>
    </div>
  );
}