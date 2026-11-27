import { useMemo } from 'react';
import { formatClock, subjectIcon, type Quiz } from '@/lib/quizModel';
import type { QuizResult } from '@/pages/client/apps/flashcards/types';

interface Props {
  results: QuizResult[];
  quizzes: Quiz[];
}

interface SubjectRow {
  subject: string;
  attempts: number;
  successRate: number;
  avgSeconds: number;
}

/**
 * Tableau de progression par matière : réussite moyenne et temps moyen par
 * quiz. Les tentatives sont regroupées par matière du quiz d'origine.
 */
export default function SubjectProgress({ results, quizzes }: Props) {
  const rows = useMemo<SubjectRow[]>(() => {
    const byId = new Map(quizzes.map((quiz) => [quiz.id, quiz]));
    const groups = new Map<string, { score: number; total: number; seconds: number; timeCount: number; attempts: number }>();

    results.forEach((result) => {
      const quiz = byId.get(result.deckId);
      const subject = (result.subject || quiz?.subject || 'Autre').trim() || 'Autre';
      const entry = groups.get(subject) || { score: 0, total: 0, seconds: 0, timeCount: 0, attempts: 0 };
      entry.score += result.score;
      entry.total += result.total;
      entry.attempts += 1;
      const seconds = typeof result.elapsedSeconds === 'number' ? result.elapsedSeconds : quiz?.durationSeconds;
      if (typeof seconds === 'number' && seconds > 0) {
        entry.seconds += seconds;
        entry.timeCount += 1;
      }
      groups.set(subject, entry);
    });

    return Array.from(groups.entries())
      .map(([subject, value]) => ({
        subject,
        attempts: value.attempts,
        successRate: value.total > 0 ? Math.round((value.score / value.total) * 100) : 0,
        avgSeconds: value.timeCount > 0 ? Math.round(value.seconds / value.timeCount) : 0,
      }))
      .sort((left, right) => right.attempts - left.attempts);
  }, [results, quizzes]);

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-background-300/70 bg-background-50 px-4 py-5 text-center">
        <span className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-secondary-100 text-secondary-900">
          <i className="ri-bar-chart-box-line text-lg"></i>
        </span>
        <p className="text-xs font-semibold text-foreground-700">Pas encore de progression</p>
        <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-foreground-400">
          Terminez un premier quiz : votre réussite moyenne et votre temps moyen apparaîtront ici, matière par matière.
        </p>
      </div>
    );
  }

  const globalRate = Math.round(
    (rows.reduce((sum, row) => sum + row.successRate * row.attempts, 0) /
      Math.max(1, rows.reduce((sum, row) => sum + row.attempts, 0))) || 0,
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-background-200/50 bg-background-50">
      <div className="flex flex-wrap items-center gap-2 border-b border-background-200/50 px-4 py-3">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-secondary-100 text-secondary-900">
          <i className="ri-bar-chart-box-line"></i>
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-bold font-heading text-foreground-950">Progression par matière</h2>
          <p className="text-[11px] text-foreground-400">Réussite moyenne et temps moyen par quiz</p>
        </div>
        <span className="rounded-full bg-background-100 px-3 py-1 text-[11px] font-bold text-foreground-700">
          Moyenne générale {globalRate}%
        </span>
      </div>

      <div className="divide-y divide-background-200/40">
        {rows.map((row) => {
          const tone =
            row.successRate >= 75
              ? 'bg-accent-500'
              : row.successRate >= 50
                ? 'bg-secondary-500'
                : 'bg-primary-500';
          return (
            <div key={row.subject} className="px-4 py-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-background-100 text-foreground-600">
                  <i className={`${subjectIcon(row.subject)} text-xs`}></i>
                </span>
                <span className="min-w-0 flex-1 truncate text-xs font-semibold text-foreground-900">
                  {row.subject}
                </span>
                <span className="text-[11px] text-foreground-400">
                  {row.attempts} quiz
                </span>
                <span className="flex items-center gap-1 rounded-full bg-background-100 px-2 py-0.5 text-[10px] font-medium text-foreground-600">
                  <i className="ri-timer-line"></i>
                  {row.avgSeconds > 0 ? formatClock(row.avgSeconds) : '—'}
                </span>
                <span className="w-11 text-right text-xs font-bold tabular-nums text-foreground-900">
                  {row.successRate}%
                </span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-background-100">
                <div
                  className={`h-full rounded-full transition-all ${tone}`}
                  style={{ width: `${row.successRate}%` }}
                ></div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}