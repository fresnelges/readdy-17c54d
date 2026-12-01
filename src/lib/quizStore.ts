import { supabase } from '@/lib/supabase';
import {
  DEFAULT_LAYOUT,
  clampNumber,
  normalizeLayout,
  normalizeQuizQuestions,
  type Quiz,
  type QuizAnswer,
} from '@/lib/quizModel';

// ─────────────────────────────────────────────────────────────
// Persistance des quiz dans le Backend.
// Les données locales (IndexedDB + core_settings) restent la référence
// immédiate ; ces tables structurées permettent de retrouver les quiz et
// les tentatives depuis n'importe quel appareil.
// ─────────────────────────────────────────────────────────────

interface QuizRow {
  id: string;
  title: string;
  subject: string | null;
  difficulty: string | null;
  duration_seconds: number | null;
  layout: unknown;
  questions: unknown;
  source_label: string | null;
  created_at: string | null;
}

function normalizeDifficulty(value: string | null): Quiz['difficulty'] {
  const raw = String(value || '').toLowerCase();
  if (raw.startsWith('fac')) return 'facile';
  if (raw.startsWith('diff')) return 'difficile';
  return 'moyen';
}

export async function saveQuizRemote(quiz: Quiz, userId?: number): Promise<void> {
  if (!userId) return;
  try {
    await supabase.from('zifek_quizzes').upsert(
      {
        id: quiz.id,
        user_id: userId,
        title: quiz.title.slice(0, 200),
        subject: quiz.subject.slice(0, 120),
        difficulty: quiz.difficulty,
        duration_seconds: Math.round(quiz.durationSeconds),
        layout: quiz.layout,
        questions: quiz.questions,
        source_label: quiz.sourceLabel.slice(0, 200),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' },
    );
  } catch {
    /* la copie locale reste disponible */
  }
}

export async function saveAttemptRemote(params: {
  id: string;
  quizId: string;
  userId?: number;
  score: number;
  total: number;
  durationSeconds: number;
  elapsedSeconds: number;
  finishedReason: 'completed' | 'timeout';
  answers: QuizAnswer[];
}): Promise<void> {
  if (!params.userId) return;
  try {
    await supabase.from('zifek_quiz_attempts').insert({
      id: params.id,
      quiz_id: params.quizId,
      user_id: params.userId,
      score: params.score,
      total: params.total,
      duration_seconds: Math.round(params.durationSeconds),
      elapsed_seconds: Math.round(params.elapsedSeconds),
      finished_reason: params.finishedReason,
      answers: params.answers,
    });
  } catch {
    /* la tentative locale reste enregistrée dans l'app */
  }
}

export interface QuizTopParticipant {
  name: string;
  score: number;
  total: number;
  elapsedSeconds: number;
}

export interface QuizParticipantStats {
  attempts: number;
  participants: number;
  /** Les 3 meilleurs scores enregistrés sur ce quiz. */
  top?: QuizTopParticipant[];
}

/**
 * Nombre de personnes ayant répondu à chaque quiz du créateur, ainsi que
 * le classement des 3 meilleurs participants. Le calcul est fait côté backend
 * (les visiteurs non inscrits n'ont pas accès en lecture à la table des tentatives).
 */
export async function loadQuizParticipantCounts(
  userId?: number,
): Promise<Record<string, QuizParticipantStats>> {
  if (!userId) return {};
  try {
    const { data, error } = await supabase.functions.invoke('zifek-public-quiz', {
      body: { action: 'counts', callerId: userId },
    });
    if (error) return {};
    const payload = (data || {}) as { counts?: Record<string, QuizParticipantStats> };
    return payload.counts || {};
  } catch {
    return {};
  }
}

export async function loadQuizzesRemote(userId?: number): Promise<Quiz[]> {
  if (!userId) return [];
  try {
    const { data, error } = await supabase
      .from('zifek_quizzes')
      .select('id, title, subject, difficulty, duration_seconds, layout, questions, source_label, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(40);
    if (error || !Array.isArray(data)) return [];
    return (data as QuizRow[])
      .map((row) => {
        const questions = normalizeQuizQuestions(row.questions);
        if (questions.length === 0) return null;
        return {
          id: row.id,
          title: row.title || 'Quiz',
          subject: row.subject || 'Mes notes',
          difficulty: normalizeDifficulty(row.difficulty),
          durationSeconds: Math.round(clampNumber(row.duration_seconds, 60, 3600, 300)),
          sourceLabel: row.source_label || 'Mes notes',
          layout: row.layout ? normalizeLayout(row.layout) : { ...DEFAULT_LAYOUT },
          questions,
          createdAt: row.created_at || new Date().toISOString(),
        } as Quiz;
      })
      .filter((item): item is Quiz => item !== null);
  } catch {
    return [];
  }
}