import { useCallback, useEffect, useState } from 'react';
import { formatClock, type Quiz } from '@/lib/quizModel';
import { fetchQuizResults, type PublicQuizAttempt } from '@/lib/publicQuiz';

interface Props {
  quiz: Quiz;
  ownerId: number;
  onClose: () => void;
}

// ─────────────────────────────────────────────────────────────
// Réponses reçues d'un quiz partagé : qui a répondu, quel score,
// le classement des meilleures réponses et le détail question par
// question de chaque participant.
// ─────────────────────────────────────────────────────────────

function medal(index: number): string {
  if (index === 0) return 'ri-medal-fill text-accent-600';
  if (index === 1) return 'ri-medal-fill text-secondary-500';
  if (index === 2) return 'ri-medal-fill text-foreground-400';
  return 'ri-user-3-line text-foreground-300';
}

export default function QuizResultsPanel({ quiz, ownerId, onClose }: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempts, setAttempts] = useState<PublicQuizAttempt[]>([]);
  const [stats, setStats] = useState({ attempts: 0, best: 0, average: 0 });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await fetchQuizResults(quiz.id, ownerId);
      setAttempts(payload.attempts);
      setStats(payload.stats);
      setSelectedId(payload.attempts[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les réponses.');
    } finally {
      setLoading(false);
    }
  }, [quiz.id, ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const selected = attempts.find((attempt) => attempt.id === selectedId) || null;
  const percent = selected && selected.total > 0 ? Math.round((selected.score / selected.total) * 100) : 0;

  return (
    <div className="fixed inset-0 z-[70] flex items-stretch md:items-center justify-center md:p-4">
      <div className="absolute inset-0 bg-foreground-950/45" onClick={onClose}></div>
      <div className="relative w-full max-w-5xl bg-background-50 md:rounded-2xl border border-background-200/70 overflow-hidden flex flex-col h-full md:h-auto md:max-h-[88vh]">
        <div className="flex items-start justify-between gap-3 px-4 md:px-5 py-3.5 border-b border-background-200/60 flex-shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm md:text-base font-bold font-heading text-foreground-950 truncate">
              Réponses reçues
            </h3>
            <p className="text-[11px] text-foreground-500 mt-0.5 truncate">{quiz.title}</p>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={() => void load()}
              className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-500 hover:bg-background-100 cursor-pointer"
              aria-label="Actualiser"
            >
              <i className={`ri-refresh-line ${loading ? 'animate-spin' : ''}`}></i>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-500 hover:bg-background-100 cursor-pointer"
              aria-label="Fermer"
            >
              <i className="ri-close-line"></i>
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <i className="ri-loader-4-line animate-spin text-2xl text-foreground-400"></i>
            </div>
          ) : error ? (
            <div className="px-5 py-16 text-center">
              <i className="ri-error-warning-line text-2xl text-accent-600"></i>
              <p className="mt-2 text-xs text-foreground-600">{error}</p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-3 px-3.5 py-2 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold cursor-pointer"
              >
                Réessayer
              </button>
            </div>
          ) : attempts.length === 0 ? (
            <div className="px-5 py-16 text-center">
              <div className="w-14 h-14 rounded-2xl bg-accent-100 text-accent-700 flex items-center justify-center mx-auto mb-3">
                <i className="ri-mail-open-line text-xl"></i>
              </div>
              <p className="text-sm font-semibold text-foreground-800">Aucune réponse pour le moment</p>
              <p className="text-xs text-foreground-500 mt-1 max-w-sm mx-auto">
                Partagez le lien du quiz : les réponses et le classement apparaîtront ici automatiquement.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr]">
              {/* Classement */}
              <div className="border-b lg:border-b-0 lg:border-r border-background-200/60">
                <div className="grid grid-cols-3 gap-2 p-3">
                  {[
                    { label: 'Réponses', value: stats.attempts, icon: 'ri-group-line' },
                    { label: 'Meilleur', value: `${stats.best}/${quiz.questions.length}`, icon: 'ri-trophy-line' },
                    { label: 'Moyenne', value: stats.average.toFixed(1), icon: 'ri-bar-chart-line' },
                  ].map((item) => (
                    <div key={item.label} className="rounded-lg bg-background-100/70 px-2 py-2 text-center">
                      <i className={`${item.icon} text-xs text-foreground-500`}></i>
                      <p className="text-sm font-bold text-foreground-900 leading-tight mt-0.5">{item.value}</p>
                      <p className="text-[9px] uppercase tracking-wide text-foreground-400">{item.label}</p>
                    </div>
                  ))}
                </div>

                <ul className="divide-y divide-background-200/50 max-h-[52vh] overflow-y-auto">
                  {attempts.map((attempt, index) => {
                    const ratio = attempt.total > 0 ? Math.round((attempt.score / attempt.total) * 100) : 0;
                    const active = attempt.id === selectedId;
                    return (
                      <li key={attempt.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(attempt.id)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left cursor-pointer transition-colors ${
                            active ? 'bg-secondary-50' : 'hover:bg-background-100/70'
                          }`}
                        >
                          <span className="w-5 text-center flex-shrink-0">
                            <i className={`${medal(index)} text-sm`}></i>
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-semibold text-foreground-900 truncate">
                              {attempt.participantName}
                            </span>
                            <span className="block text-[10px] text-foreground-400">
                              {new Date(attempt.createdAt).toLocaleDateString('fr-FR')} ·{' '}
                              {formatClock(attempt.elapsedSeconds)}
                              {attempt.userId ? ' · membre' : ' · visiteur'}
                            </span>
                          </span>
                          <span
                            className={`text-xs font-bold flex-shrink-0 ${
                              ratio >= 70 ? 'text-accent-700' : ratio >= 40 ? 'text-secondary-700' : 'text-foreground-500'
                            }`}
                          >
                            {attempt.score}/{attempt.total}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* Détail du participant sélectionné */}
              <div className="min-w-0">
                {selected ? (
                  <div>
                    <div className="px-4 py-3 border-b border-background-200/60 flex flex-wrap items-center gap-2">
                      <div className="w-9 h-9 rounded-full bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
                        <span className="text-xs font-bold">
                          {selected.participantName.charAt(0).toUpperCase()}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-foreground-900 truncate">{selected.participantName}</p>
                        <p className="text-[10px] text-foreground-400 truncate">
                          {selected.participantEmail || (selected.userId ? 'Membre Zifek' : 'Visiteur non inscrit')}
                          {selected.finishedReason === 'timeout' ? ' · temps écoulé' : ''}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-accent-100 text-accent-900 text-[11px] font-bold">
                        {percent} %
                      </span>
                    </div>

                    <ul className="divide-y divide-background-200/50">
                      {quiz.questions.map((question, questionIndex) => {
                        const answer = selected.answers.find((item) => item.questionId === question.id);
                        const correct = answer?.correct === true;
                        const chosen = answer?.selectedIndex != null ? question.options[answer.selectedIndex] : null;
                        return (
                          <li key={question.id} className="px-4 py-3">
                            <div className="flex items-start gap-2.5">
                              <span
                                className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5 ${
                                  correct ? 'bg-accent-100 text-accent-800' : 'bg-background-200/70 text-foreground-600'
                                }`}
                              >
                                <i className={`text-[10px] ${correct ? 'ri-check-line' : 'ri-close-line'}`}></i>
                              </span>
                              <div className="min-w-0 flex-1">
                                <p className="text-[11px] font-semibold text-foreground-900 leading-snug">
                                  {questionIndex + 1}. {question.prompt}
                                </p>
                                <p className="text-[10px] text-foreground-600 mt-1">
                                  Réponse du participant :{' '}
                                  <strong className="font-semibold">
                                    {question.type === 'numeric'
                                      ? 'réponse chiffrée'
                                      : chosen || 'aucune réponse'}
                                  </strong>
                                  {!correct && question.type !== 'numeric' && (
                                    <span className="text-foreground-500">
                                      {' '}· attendu : {question.options[question.correctIndex]}
                                    </span>
                                  )}
                                </p>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <div className="px-5 py-16 text-center text-xs text-foreground-500">
                    Sélectionnez un participant pour voir ses réponses.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}