import { supabase } from '@/lib/supabase';
import {
  clampNumber,
  normalizeLayout,
  normalizeQuizQuestions,
  type Quiz,
  type QuizAnswer,
} from '@/lib/quizModel';

// ─────────────────────────────────────────────────────────────
// Quiz partagés : lecture publique, envoi d'une tentative et
// consultation des réponses par le créateur.
// Tout passe par la fonction backend `zifek-public-quiz` afin de ne
// jamais exposer la table des comptes aux visiteurs.
// ─────────────────────────────────────────────────────────────

export interface PublicQuizCreator {
  id: number;
  name: string;
  userName: string;
  image: string;
  commerce: string;
}

export interface PublicQuizPayload {
  quiz: Quiz;
  creator: PublicQuizCreator;
}

export interface PublicQuizAttempt {
  id: string;
  userId: number | null;
  participantName: string;
  participantEmail: string;
  score: number;
  total: number;
  elapsedSeconds: number;
  finishedReason: string;
  answers: QuizAnswer[];
  createdAt: string;
}

export interface PublicQuizResults {
  attempts: PublicQuizAttempt[];
  stats: { attempts: number; best: number; average: number };
}

interface QuizRow {
  id: string;
  title: string;
  subject: string | null;
  difficulty: string | null;
  durationSeconds: number | null;
  layout: unknown;
  questions: unknown;
  sourceLabel: string | null;
  createdAt: string | null;
}

function toDifficulty(value: string | null): Quiz['difficulty'] {
  const raw = String(value || '').toLowerCase();
  if (raw.startsWith('fac')) return 'facile';
  if (raw.startsWith('diff')) return 'difficile';
  return 'moyen';
}

function toQuiz(row: QuizRow): Quiz | null {
  const questions = normalizeQuizQuestions(row.questions);
  if (questions.length === 0) return null;
  return {
    id: String(row.id),
    title: row.title || 'Quiz partagé',
    subject: row.subject || 'Quiz',
    difficulty: toDifficulty(row.difficulty),
    durationSeconds: Math.round(clampNumber(row.durationSeconds, 60, 3600, 300)),
    sourceLabel: row.sourceLabel || 'Quiz',
    layout: row.layout ? normalizeLayout(row.layout) : normalizeLayout(null),
    questions,
    createdAt: row.createdAt || new Date().toISOString(),
  };
}

function errorMessage(data: unknown, fallback: string): string {
  if (data && typeof data === 'object' && 'error' in data) {
    const message = String((data as { error?: unknown }).error || '').trim();
    if (message) return message;
  }
  return fallback;
}

export async function fetchPublicQuiz(username: string, quizId: string): Promise<PublicQuizPayload> {
  const { data, error } = await supabase.functions.invoke('zifek-public-quiz', {
    body: { action: 'get', username, quizId },
  });
  if (error) throw new Error('Impossible de charger ce quiz pour le moment.');
  const payload = (data || {}) as { quiz?: QuizRow; creator?: PublicQuizCreator; error?: string };
  if (payload.error) throw new Error(payload.error);
  const quiz = payload.quiz ? toQuiz(payload.quiz) : null;
  if (!quiz || !payload.creator) throw new Error('Ce quiz est introuvable ou a été supprimé.');
  return { quiz, creator: payload.creator };
}

export async function submitPublicAttempt(params: {
  username: string;
  quizId: string;
  participantName: string;
  participantEmail?: string;
  userId?: number | null;
  elapsedSeconds: number;
  finishedReason: 'completed' | 'timeout';
  answers: QuizAnswer[];
}): Promise<{ score: number; total: number; attemptId: string | null }> {
  const { data, error } = await supabase.functions.invoke('zifek-public-quiz', {
    body: {
      action: 'submit',
      username: params.username,
      quizId: params.quizId,
      participantName: params.participantName,
      participantEmail: params.participantEmail || '',
      userId: params.userId ?? null,
      elapsedSeconds: params.elapsedSeconds,
      finishedReason: params.finishedReason,
      answers: params.answers.map((answer) => ({
        questionId: answer.questionId,
        selectedIndex: answer.selectedIndex,
        correct: answer.correct,
      })),
    },
  });
  if (error) throw new Error('Votre participation n’a pas pu être envoyée.');
  const payload = (data || {}) as { score?: number; total?: number; attemptId?: string | null; error?: string };
  if (payload.error) throw new Error(payload.error);
  return {
    score: Number(payload.score || 0),
    total: Number(payload.total || 0),
    attemptId: payload.attemptId || null,
  };
}

export async function fetchQuizResults(quizId: string, callerId: number): Promise<PublicQuizResults> {
  const { data, error } = await supabase.functions.invoke('zifek-public-quiz', {
    body: { action: 'results', quizId, callerId },
  });
  if (error) throw new Error('Impossible de charger les réponses de ce quiz.');
  const payload = (data || {}) as Partial<PublicQuizResults> & { error?: string };
  if (payload.error) throw new Error(payload.error);
  return {
    attempts: Array.isArray(payload.attempts) ? payload.attempts : [],
    stats: payload.stats || { attempts: 0, best: 0, average: 0 },
  };
}

/** Chargement d'un quiz par identifiant (utilisateur connecté). */
export async function findQuizById(quizId: string): Promise<Quiz | null> {
  try {
    const { data, error } = await supabase
      .from('zifek_quizzes')
      .select('id, title, subject, difficulty, duration_seconds, layout, questions, source_label, created_at')
      .eq('id', quizId)
      .maybeSingle();
    if (error || !data) return null;
    return toQuiz({
      id: String((data as Record<string, unknown>).id),
      title: String((data as Record<string, unknown>).title || ''),
      subject: ((data as Record<string, unknown>).subject as string) || null,
      difficulty: ((data as Record<string, unknown>).difficulty as string) || null,
      durationSeconds: Number((data as Record<string, unknown>).duration_seconds || 300),
      layout: (data as Record<string, unknown>).layout,
      questions: (data as Record<string, unknown>).questions,
      sourceLabel: ((data as Record<string, unknown>).source_label as string) || null,
      createdAt: ((data as Record<string, unknown>).created_at as string) || null,
    });
  } catch {
    return null;
  }
}

export function publicQuizPath(username: string, quizId: string): string {
  const user = String(username || '').trim() || 'utilisateur';
  return `/quiz/${encodeURIComponent(user)}/${encodeURIComponent(quizId)}`;
}

export function publicQuizUrl(username: string, quizId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://zifek.fr';
  return `${origin}${publicQuizPath(username, quizId)}`;
}

/** Erreur d'invocation sans message utile → texte lisible. */
export function resultsErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  return 'Une erreur est survenue.';
}