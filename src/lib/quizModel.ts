import { localId } from '@/lib/appStorage';

// ─────────────────────────────────────────────────────────────
// Modèle de quiz (Zifek Study AI / Flashcards)
// Un quiz est autonome : il porte sa durée (chrono donné par l'IA),
// sa structure d'affichage et ses questions. Les figures sont décrites
// par des données, puis dessinées programmatiquement côté navigateur.
// ─────────────────────────────────────────────────────────────

export type QuizQuestionType = 'mcq' | 'truefalse' | 'numeric';
export type QuizFigureKind = 'graph' | 'numberline' | 'bars' | 'triangle' | 'circle';
export type QuizDifficulty = 'facile' | 'moyen' | 'difficile';

export interface QuizFigure {
  kind: QuizFigureKind;
  /** y = a·x² + b·x + c (a = 0 → droite) */
  a?: number;
  b?: number;
  c?: number;
  xMin?: number;
  xMax?: number;
  /** Droite graduée : positions marquées */
  points?: number[];
  /** Histogramme : hauteurs et étiquettes */
  values?: number[];
  labels?: string[];
  /** Cercle : rayon */
  radius?: number;
  caption?: string;
}

export interface QuizQuestion {
  id: string;
  type: QuizQuestionType;
  prompt: string;
  options: string[];
  correctIndex: number;
  correctValue?: string;
  explanation: string;
  figure: QuizFigure | null;
}

export interface QuizLayout {
  optionColumns: 1 | 2;
  style: 'focus' | 'panel' | 'playful';
  accent: 'primary' | 'accent' | 'secondary';
}

export interface Quiz {
  id: string;
  title: string;
  subject: string;
  difficulty: QuizDifficulty;
  durationSeconds: number;
  sourceLabel: string;
  layout: QuizLayout;
  questions: QuizQuestion[];
  createdAt: string;
}

export interface QuizAnswer {
  questionId: string;
  selectedIndex: number | null;
  correct: boolean;
}

export interface QuizAttemptResult {
  score: number;
  total: number;
  xp: number;
  correctIds: string[];
  wrongIds: string[];
  answers: QuizAnswer[];
  finishedReason: 'completed' | 'timeout';
  elapsedSeconds: number;
}

export const DEFAULT_LAYOUT: QuizLayout = {
  optionColumns: 1,
  style: 'focus',
  accent: 'accent',
};

export const FIGURE_KINDS: QuizFigureKind[] = ['graph', 'numberline', 'bars', 'triangle', 'circle'];

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '').replace(',', '.'));
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : String(item ?? '').trim()))
    .filter((item) => item.length > 0);
}

function toNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => Number(item)).filter((item) => Number.isFinite(item));
}

export function normalizeFigure(raw: unknown): QuizFigure | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;
  const kind = String(row.kind || '').toLowerCase() as QuizFigureKind;
  if (!FIGURE_KINDS.includes(kind)) return null;

  const figure: QuizFigure = { kind };
  const caption = typeof row.caption === 'string' ? row.caption.trim() : '';
  if (caption) figure.caption = caption.slice(0, 180);
  if (row.a != null) figure.a = clampNumber(row.a, -50, 50, 1);
  if (row.b != null) figure.b = clampNumber(row.b, -100, 100, 0);
  if (row.c != null) figure.c = clampNumber(row.c, -100, 100, 0);
  if (row.xMin != null) figure.xMin = clampNumber(row.xMin, -50, 50, -5);
  if (row.xMax != null) figure.xMax = clampNumber(row.xMax, -50, 50, 5);
  if (row.radius != null) figure.radius = clampNumber(row.radius, 0.5, 20, 3);
  const points = toNumberArray(row.points);
  if (points.length > 0) figure.points = points.slice(0, 12);
  const values = toNumberArray(row.values);
  if (values.length > 0) figure.values = values.slice(0, 12);
  const labels = toStringArray(row.labels);
  if (labels.length > 0) figure.labels = labels.slice(0, 12);

  return figure;
}

function normalizeQuestion(raw: unknown): QuizQuestion | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as Record<string, unknown>;

  const prompt = String(row.prompt ?? row.question ?? row.enonce ?? row.statement ?? '').trim();
  if (prompt.length < 3) return null;

  const typeRaw = String(row.type || row.questionType || '').toLowerCase();
  let options = toStringArray(row.options ?? row.choices ?? row.reponses);
  let type: QuizQuestionType = typeRaw === 'truefalse' || typeRaw === 'vrai_faux' || typeRaw === 'vraifaux'
    ? 'truefalse'
    : typeRaw === 'numeric' || typeRaw === 'nombre'
      ? 'numeric'
      : 'mcq';

  if (type === 'truefalse' && options.length === 0) options = ['Vrai', 'Faux'];

  let correctIndex = Number(row.correctIndex ?? row.correct_index ?? row.answerIndex);
  const answerText = String(row.answer ?? row.correctAnswer ?? row.correct_answer ?? '').trim();
  if (!Number.isFinite(correctIndex) && answerText) {
    const found = options.findIndex((option) => option.toLowerCase() === answerText.toLowerCase());
    if (found >= 0) correctIndex = found;
  }
  if (!Number.isFinite(correctIndex) && type === 'truefalse') {
    correctIndex = /^(vrai|true|oui)$/i.test(answerText) ? 0 : 1;
  }

  if (type === 'numeric') {
    const value = answerText || String(row.answerValue ?? '');
    if (!value) return null;
    return {
      id: localId('q'),
      type,
      prompt,
      options: [],
      correctIndex: 0,
      correctValue: value.trim(),
      explanation: String(row.explanation ?? row.correction ?? '').trim(),
      figure: normalizeFigure(row.figure),
    };
  }

  if (options.length < 2) return null;
  if (!Number.isFinite(correctIndex) || correctIndex < 0 || correctIndex >= options.length) {
    // Dernier recours : on cherche la réponse textuelle dans les options.
    const found = options.findIndex((option) => option.toLowerCase() === answerText.toLowerCase());
    if (found < 0) return null;
    correctIndex = found;
  }

  return {
    id: typeof row.id === 'string' && row.id ? row.id : localId('q'),
    type,
    prompt,
    options: options.slice(0, 6),
    correctIndex,
    explanation: String(row.explanation ?? row.correction ?? '').trim(),
    figure: normalizeFigure(row.figure),
  };
}

export function normalizeQuizQuestions(raw: unknown): QuizQuestion[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => normalizeQuestion(item))
    .filter((item): item is QuizQuestion => item !== null)
    .slice(0, 14);
}

function normalizeDifficulty(raw: unknown): QuizDifficulty {
  const value = String(raw || '').toLowerCase();
  if (value.startsWith('fac')) return 'facile';
  if (value.startsWith('diff') || value.startsWith('hard')) return 'difficile';
  return 'moyen';
}

export function normalizeLayout(raw: unknown): QuizLayout {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_LAYOUT };
  const row = raw as Record<string, unknown>;
  const styleRaw = String(row.style || '').toLowerCase();
  const accentRaw = String(row.accent || '').toLowerCase();
  const columns = Number(row.optionColumns ?? row.option_columns);
  return {
    optionColumns: columns === 2 ? 2 : 1,
    style: styleRaw === 'panel' || styleRaw === 'playful' ? (styleRaw as QuizLayout['style']) : 'focus',
    accent: accentRaw === 'primary' || accentRaw === 'secondary' ? (accentRaw as QuizLayout['accent']) : 'accent',
  };
}

export function estimateDuration(questions: QuizQuestion[], difficulty: QuizDifficulty): number {
  const perQuestion = difficulty === 'difficile' ? 75 : difficulty === 'facile' ? 35 : 50;
  const reading = questions.some((question) => question.figure) ? 45 : 25;
  return Math.min(1800, Math.max(90, questions.length * perQuestion + reading));
}

/** Icône cohérente avec la matière du quiz. */
export function subjectIcon(subject: string): string {
  const value = String(subject || '').toLowerCase();
  if (/(math|alg|géom|geom|calcul|dériv|derive|fonction)/.test(value)) return 'ri-function-line';
  if (/(physi|chim|scien|bio|svt)/.test(value)) return 'ri-flask-line';
  if (/(hist|géo|geo|philo|droit|écon|econ|social)/.test(value)) return 'ri-book-2-line';
  if (/(angl|fran|langue|espagn|allem|arabe|italien|lingui)/.test(value)) return 'ri-translate-2';
  if (/(info|program|code|numér|numer)/.test(value)) return 'ri-code-s-slash-line';
  return 'ri-graduation-cap-line';
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export interface QuizFallbackInfo {
  title: string;
  subject: string;
  sourceLabel: string;
}

/** Analyse la réponse de l'IA : structure d'affichage + durée + questions. */
export function parseAiQuiz(raw: string, fallback: QuizFallbackInfo): Quiz | null {
  const cleaned = String(raw || '')
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;

  const root = parsed as Record<string, unknown>;
  const questions = normalizeQuizQuestions(root.questions);
  if (questions.length < 3) return null;

  const difficulty = normalizeDifficulty(root.difficulty);
  const duration = clampNumber(
    root.durationSeconds ?? root.duration_seconds ?? root.duration,
    60,
    3600,
    estimateDuration(questions, difficulty),
  );

  return {
    id: localId('quiz'),
    title: String(root.title || fallback.title).trim().slice(0, 120) || fallback.title,
    subject: String(root.subject || fallback.subject).trim().slice(0, 80) || fallback.subject,
    difficulty,
    durationSeconds: Math.round(duration),
    sourceLabel: fallback.sourceLabel,
    layout: normalizeLayout(root.layout),
    questions,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Révision ciblée : on repart d'un quiz existant en ne gardant que les
 * questions ratées. Le chrono est recalculé au prorata (même rythme).
 */
export function buildTargetedQuiz(quiz: Quiz, wrongIds: string[]): Quiz {
  const wrong = new Set(wrongIds);
  const questions = quiz.questions.filter((question) => wrong.has(question.id));
  const ratio = quiz.questions.length > 0 ? questions.length / quiz.questions.length : 1;
  return {
    id: localId('quiz'),
    title: `${quiz.title} — révision ciblée`,
    subject: quiz.subject,
    difficulty: quiz.difficulty,
    durationSeconds: Math.max(60, Math.round(quiz.durationSeconds * ratio)),
    sourceLabel: quiz.sourceLabel,
    layout: quiz.layout,
    questions,
    createdAt: new Date().toISOString(),
  };
}

/** Quiz fabriqué à partir d'un jeu de cartes existant. */
export function quizFromDeck(deck: {
  id: string;
  name: string;
  subject?: string;
  chapter?: string;
  cards: { id: string; question: string; answer: string; explanation?: string }[];
}): Quiz {
  const cards = deck.cards.filter((card) => card.question.trim() && card.answer.trim()).slice(0, 8);
  const questions: QuizQuestion[] = cards.map((card) => {
    const distractors = deck.cards
      .filter((other) => other.id !== card.id && other.answer.trim())
      .map((other) => other.answer.trim());
    const unique = Array.from(new Set(distractors)).filter((value) => value !== card.answer.trim());
    const picked = unique.sort(() => Math.random() - 0.5).slice(0, 3);
    const options = [card.answer.trim(), ...picked].sort(() => Math.random() - 0.5);
    return {
      id: card.id,
      type: 'mcq' as const,
      prompt: card.question,
      options,
      correctIndex: Math.max(0, options.indexOf(card.answer.trim())),
      explanation: card.explanation || '',
      figure: null,
    };
  });

  return {
    id: localId('quiz'),
    title: deck.name,
    subject: deck.subject || 'Mes cartes',
    difficulty: 'moyen',
    durationSeconds: Math.max(60, questions.length * 45),
    sourceLabel: deck.chapter || 'Mes cartes',
    layout: { ...DEFAULT_LAYOUT },
    questions,
    createdAt: new Date().toISOString(),
  };
}

const STOP_WORDS = new Set([
  'dans', 'avec', 'pour', 'cette', 'cela', 'celui', 'elle', 'nous', 'vous', 'mais', 'donc', 'alors',
  'plus', 'moins', 'entre', 'comme', 'tout', 'tous', 'toute', 'leur', 'leurs', 'sont', 'être', 'avoir',
  'cours', 'donc', 'ainsi', 'peut', 'faire', 'aussi', 'même', 'autre', 'très',
]);

function splitIntoSentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 45 && sentence.length < 320);
}

/**
 * Quiz de secours construit sans IA : texte à trous à partir des phrases
 * du cours. Ce n'est pas un simple copier-coller, chaque question retire
 * un mot-clé et propose des distracteurs issus du même texte.
 */
export function buildLocalQuiz(text: string, title: string, subject: string): Quiz {
  const sentences = splitIntoSentences(text).slice(0, 24);
  const pool = Array.from(new Set(
    (text.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'-]{4,}/g) || [])
      .filter((word) => !STOP_WORDS.has(word.toLowerCase())),
  ));

  const questions: QuizQuestion[] = [];
  sentences.forEach((sentence) => {
    const words = (sentence.match(/[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'-]{4,}/g) || [])
      .filter((word) => !STOP_WORDS.has(word.toLowerCase()));
    if (words.length < 4) return;
    const answer = words.sort((a, b) => b.length - a.length)[0];
    if (!answer) return;
    const distractors = pool
      .filter((word) => word.toLowerCase() !== answer.toLowerCase())
      .sort(() => Math.random() - 0.5)
      .slice(0, 3);
    if (distractors.length < 2) return;
    const masked = sentence.replace(new RegExp(`\\b${answer}\\b`), '______');
    const options = [answer, ...distractors].sort(() => Math.random() - 0.5);
    questions.push({
      id: localId('q'),
      type: 'mcq',
      prompt: `Complétez : « ${masked} »`,
      options,
      correctIndex: Math.max(0, options.indexOf(answer)),
      explanation: `La phrase complète est : « ${sentence} »`,
      figure: null,
    });
  });

  const finalQuestions = questions.slice(0, 8);
  return {
    id: localId('quiz'),
    title,
    subject,
    difficulty: 'moyen',
    durationSeconds: Math.max(90, finalQuestions.length * 50),
    sourceLabel: title,
    layout: { ...DEFAULT_LAYOUT },
    questions: finalQuestions,
    createdAt: new Date().toISOString(),
  };
}