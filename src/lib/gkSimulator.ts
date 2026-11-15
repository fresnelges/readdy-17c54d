import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZIFEK — GK SIMULATOR
// Moteur mathématique (probabilités, statistiques, détection d'écarts,
// Monte-Carlo) + accès aux données du commerce.
//
// ⚠️ Outil d'analyse et de simulation : aucun résultat futur n'est garanti.
// Le modèle théorique utilisé est P(C >= x) = RTP / x, pour x >= 1.
// ─────────────────────────────────────────────────────────────

export type GameType = 'aviator' | 'crash';

export const GAME_META: Record<GameType, { label: string; icon: string; description: string; defaultRtp: number }> = {
  aviator: {
    label: 'Aviator',
    icon: 'ri-plane-line',
    description: 'Analyse statistique et probabiliste des tours Aviator.',
    defaultRtp: 0.97,
  },
  crash: {
    label: 'Crash',
    icon: 'ri-rocket-2-line',
    description: 'Analyse statistique et probabiliste des jeux Crash.',
    defaultRtp: 0.99,
  },
};

export const TARGET_MULTIPLIERS = [1.1, 1.2, 1.3, 1.5, 1.8, 2, 3, 5, 10, 20, 50, 100, 500, 1000];

export const WINDOWS = [20, 50, 100, 250, 500, 1000];

export interface GkSettings {
  id?: number;
  owner_id: number;
  space_name: string | null;
  mode: string;
  ai_enabled: boolean;
  free_access: boolean;
  currency: string;
  daily_limit: number;
  aviator_enabled: boolean;
  crash_enabled: boolean;
  aviator_rtp: number;
  crash_rtp: number;
}

export interface GkPlan {
  id: number;
  owner_id: number;
  name: string;
  price: number;
  duration_days: number;
  daily_analysis_limit: number;
  ai_enabled: boolean;
  is_active: boolean;
}

export interface GkRound {
  id: number;
  owner_id: number;
  game_type: string;
  provider: string | null;
  multiplier: number;
  occurred_at: string;
}

export interface GkAnalysis {
  id: number;
  owner_id: number;
  game_type: string;
  analysis_mode: string;
  window_size: number;
  statistical_results: Record<string, unknown>;
  theoretical_probabilities: { x: number; probability: number }[];
  created_at: string;
}

export interface GkSubscription {
  id: number;
  owner_id: number;
  user_id: number;
  plan_id: number | null;
  user_label: string | null;
  starts_at: string;
  ends_at: string | null;
  status: string;
}

// ── Paramètres ──────────────────────────────────────────────

export async function getSettings(ownerId: number): Promise<GkSettings> {
  const { data } = await supabase.from('gk_settings').select('*').eq('owner_id', ownerId).maybeSingle();
  if (data) return data as GkSettings;
  const defaults: GkSettings = {
    owner_id: ownerId,
    space_name: null,
    mode: 'math',
    ai_enabled: false,
    free_access: true,
    currency: 'MAD',
    daily_limit: 20,
    aviator_enabled: true,
    crash_enabled: true,
    aviator_rtp: 0.97,
    crash_rtp: 0.99,
  };
  const { data: inserted } = await supabase.from('gk_settings').insert(defaults).select('*').single();
  return (inserted as GkSettings) || defaults;
}

export async function saveSettings(ownerId: number, patch: Partial<GkSettings>): Promise<void> {
  const { error } = await supabase
    .from('gk_settings')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('owner_id', ownerId);
  if (error) throw error;
}

// ── Historique des multiplicateurs ──────────────────────────

export async function listRounds(ownerId: number, game: GameType, limit = 1000): Promise<GkRound[]> {
  const { data, error } = await supabase
    .from('gk_rounds')
    .select('*')
    .eq('owner_id', ownerId)
    .eq('game_type', game)
    .order('occurred_at', { ascending: false })
    .limit(limit);
  if (error) return [];
  return ((data || []) as GkRound[]).map((row) => ({ ...row, multiplier: Number(row.multiplier) }));
}

export async function addRound(
  ownerId: number,
  game: GameType,
  multiplier: number,
  userId?: number | null,
): Promise<void> {
  const { error } = await supabase.from('gk_rounds').insert({
    owner_id: ownerId,
    user_id: userId ?? null,
    game_type: game,
    multiplier,
  });
  if (error) throw error;
}

/** Saisie en lot : « 1.24, 2.10 5.6 » ou une valeur par ligne. */
export function parseMultipliers(raw: string): number[] {
  return raw
    .split(/[\s,;\n\r\t]+/)
    .map((chunk) => chunk.replace(',', '.').trim())
    .map((chunk) => Number(chunk))
    .filter((value) => Number.isFinite(value) && value >= 1 && value <= 100000);
}

export async function addRoundsBatch(
  ownerId: number,
  game: GameType,
  values: number[],
  userId?: number | null,
): Promise<number> {
  if (values.length === 0) return 0;
  const rows = values.map((multiplier) => ({
    owner_id: ownerId,
    user_id: userId ?? null,
    game_type: game,
    multiplier,
  }));
  const { error } = await supabase.from('gk_rounds').insert(rows);
  if (error) throw error;
  return rows.length;
}

export async function deleteRound(id: number): Promise<void> {
  const { error } = await supabase.from('gk_rounds').delete().eq('id', id);
  if (error) throw error;
}

export async function clearRounds(ownerId: number, game: GameType): Promise<void> {
  const { error } = await supabase.from('gk_rounds').delete().eq('owner_id', ownerId).eq('game_type', game);
  if (error) throw error;
}

// ── Analyses enregistrées ───────────────────────────────────

export async function listAnalyses(ownerId: number, limit = 30): Promise<GkAnalysis[]> {
  const { data, error } = await supabase
    .from('gk_analyses')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) return [];
  return (data || []) as GkAnalysis[];
}

export async function saveAnalysis(
  ownerId: number,
  input: {
    game: GameType;
    mode: string;
    windowSize: number;
    stats: Record<string, unknown>;
    probabilities: { x: number; probability: number }[];
    interpretation: string;
    userId?: number | null;
  },
): Promise<void> {
  const { error } = await supabase.from('gk_analyses').insert({
    owner_id: ownerId,
    user_id: input.userId ?? null,
    game_type: input.game,
    analysis_mode: input.mode,
    window_size: input.windowSize,
    statistical_results: input.stats,
    theoretical_probabilities: input.probabilities,
    ai_interpretation: input.interpretation,
  });
  if (error) throw error;
}

// ── Offres & abonnements ────────────────────────────────────

export async function listPlans(ownerId: number): Promise<GkPlan[]> {
  const { data, error } = await supabase
    .from('gk_plans')
    .select('*')
    .eq('owner_id', ownerId)
    .order('price', { ascending: true });
  if (error) return [];
  return ((data || []) as GkPlan[]).map((row) => ({
    ...row,
    price: Number(row.price),
    duration_days: Number(row.duration_days),
    daily_analysis_limit: Number(row.daily_analysis_limit),
  }));
}

export async function createPlan(
  ownerId: number,
  input: { name: string; price: number; duration_days: number; daily_analysis_limit: number; ai_enabled: boolean },
): Promise<void> {
  const { error } = await supabase.from('gk_plans').insert({ owner_id: ownerId, ...input });
  if (error) throw error;
}

export async function deletePlan(id: number): Promise<void> {
  const { error } = await supabase.from('gk_plans').delete().eq('id', id);
  if (error) throw error;
}

export async function listSubscriptions(ownerId: number): Promise<GkSubscription[]> {
  const { data, error } = await supabase
    .from('gk_subscriptions')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data || []) as GkSubscription[];
}

export async function addSubscription(
  ownerId: number,
  input: { userId: number; planId: number | null; label: string; days: number },
): Promise<void> {
  const end = new Date();
  end.setDate(end.getDate() + Math.max(0, input.days));
  const { error } = await supabase.from('gk_subscriptions').insert({
    owner_id: ownerId,
    user_id: input.userId,
    plan_id: input.planId,
    user_label: input.label.trim() || null,
    ends_at: end.toISOString(),
    status: 'active',
  });
  if (error) throw error;
}

export async function closeSubscription(id: number): Promise<void> {
  const { error } = await supabase.from('gk_subscriptions').update({ status: 'expired' }).eq('id', id);
  if (error) throw error;
}

// ─────────────────────────────────────────────────────────────
// MOTEUR MATHÉMATIQUE (100 % local, aucune dépendance externe)
// ─────────────────────────────────────────────────────────────

/** P(C >= x) = RTP / x (modèle géométrique des jeux Crash / Aviator). */
export function theoreticalProbability(rtp: number, x: number): number {
  if (x <= 1) return 1;
  return Math.min(1, rtp / x);
}

export function probabilityTable(rtp: number): { x: number; probability: number }[] {
  return TARGET_MULTIPLIERS.map((x) => ({ x, probability: theoreticalProbability(rtp, x) }));
}

export interface DescriptiveStats {
  count: number;
  mean: number;
  median: number;
  min: number;
  max: number;
  std: number;
  below120: number;
  above2: number;
  above5: number;
  above10: number;
  longestLossStreak: number;
  observed: { x: number; frequency: number }[];
}

export function describeStats(values: number[]): DescriptiveStats {
  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  if (count === 0) {
    return {
      count: 0,
      mean: 0,
      median: 0,
      min: 0,
      max: 0,
      std: 0,
      below120: 0,
      above2: 0,
      above5: 0,
      above10: 0,
      longestLossStreak: 0,
      observed: TARGET_MULTIPLIERS.map((x) => ({ x, frequency: 0 })),
    };
  }
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / count;
  const variance = sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / count;
  const median =
    count % 2 === 0 ? (sorted[count / 2 - 1] + sorted[count / 2]) / 2 : sorted[(count - 1) / 2];

  let streak = 0;
  let longest = 0;
  sorted.forEach((v) => {
    if (v < 1.2) {
      streak += 1;
      longest = Math.max(longest, streak);
    } else {
      streak = 0;
    }
  });

  const ratio = (threshold: number) => sorted.filter((v) => v >= threshold).length / count;

  return {
    count,
    mean,
    median,
    min: sorted[0],
    max: sorted[count - 1],
    std: Math.sqrt(variance),
    below120: sorted.filter((v) => v < 1.2).length / count,
    above2: ratio(2),
    above5: ratio(5),
    above10: ratio(10),
    longestLossStreak: longest,
    observed: TARGET_MULTIPLIERS.map((x) => ({ x, frequency: ratio(x) })),
  };
}

/** Test du Chi-deux : compare les fréquences observées au modèle théorique. */
export function chiSquareTest(values: number[], rtp: number): { chi2: number; threshold: number; significant: boolean } {
  const count = values.length;
  if (count < 30) return { chi2: 0, threshold: 0, significant: false };
  const buckets = [1.2, 1.5, 2, 5, 10, Infinity];
  let chi2 = 0;
  let previous = 1;
  buckets.forEach((upper) => {
    const observed = values.filter((v) => v >= previous && v < upper).length;
    const expectedProb =
      upper === Infinity ? theoreticalProbability(rtp, previous) : theoreticalProbability(rtp, previous) - theoreticalProbability(rtp, upper);
    const expected = expectedProb * count;
    if (expected > 5) chi2 += (observed - expected) ** 2 / expected;
    previous = upper;
  });
  // 6 catégories → 5 degrés de liberté, seuil approx. 11.07 (p = 0.05).
  const threshold = 11.07;
  return { chi2, threshold, significant: chi2 > threshold };
}

export interface MonteCarloResult {
  rounds: number;
  stake: number;
  cashout: number;
  wins: number;
  losses: number;
  profit: number;
  maxDrawdown: number;
  longestLossStreak: number;
  observedWinRate: number;
  theoreticalWinRate: number;
  roi: number;
}

/** Simulation Monte-Carlo d'une stratégie de retrait à un multiplicateur donné. */
export function monteCarlo(input: {
  rtp: number;
  rounds: number;
  stake: number;
  cashout: number;
}): MonteCarloResult {
  const { rtp, rounds, stake, cashout } = input;
  const winProbability = theoreticalProbability(rtp, cashout);
  let balance = 0;
  let peak = 0;
  let maxDrawdown = 0;
  let streak = 0;
  let longestLossStreak = 0;
  let wins = 0;
  const total = Math.min(Math.max(rounds, 1), 1000000);
  for (let i = 0; i < total; i += 1) {
    const u = Math.random();
    const multiplier = u <= 0 ? 1 : Math.max(1, rtp / u);
    if (multiplier >= cashout) {
      wins += 1;
      streak = 0;
      balance += stake * (cashout - 1);
    } else {
      balance -= stake;
      streak += 1;
      longestLossStreak = Math.max(longestLossStreak, streak);
    }
    peak = Math.max(peak, balance);
    maxDrawdown = Math.max(maxDrawdown, peak - balance);
  }
  return {
    rounds: total,
    stake,
    cashout,
    wins,
    losses: total - wins,
    profit: balance,
    maxDrawdown,
    longestLossStreak,
    observedWinRate: wins / total,
    theoreticalWinRate: winProbability,
    roi: (balance / (stake * total)) * 100,
  };
}

/** Explication pédagogique générée à partir des indicateurs calculés. */
export function buildInterpretation(
  stats: DescriptiveStats,
  chi: { chi2: number; significant: boolean },
  rtp: number,
): string {
  if (stats.count < 30) {
    return "Données insuffisantes : au moins 30 tours sont nécessaires pour une lecture statistique sérieuse. Les probabilités théoriques restent affichées à titre indicatif.";
  }
  const lines: string[] = [];
  lines.push(
    `Sur ${stats.count} tours, la moyenne observée est de ${stats.mean.toFixed(2)}x (médiane ${stats.median.toFixed(2)}x), pour un RTP de modèle de ${(rtp * 100).toFixed(0)} %.`,
  );
  lines.push(
    `${(stats.below120 * 100).toFixed(1)} % des tours sont restés sous 1,20x ; ${(stats.above2 * 100).toFixed(1)} % ont dépassé 2x et ${(stats.above10 * 100).toFixed(2)} % ont dépassé 10x.`,
  );
  if (chi.significant) {
    lines.push(
      "Un écart statistiquement significatif est détecté entre la distribution observée et le modèle théorique. C'est un signal à examiner : il ne prouve pas de manipulation et ne permet pas de prévoir le prochain tour.",
    );
  } else {
    lines.push(
      "La distribution observée est compatible avec le modèle théorique aux seuils usuels : aucun écart significatif n'est détecté.",
    );
  }
  lines.push(
    "Rappel : chaque tour est indépendant. Les probabilités affichées décrivent une tendance de long terme, elles ne constituent ni une prédiction ni une garantie de gain.",
  );
  return lines.join('\n\n');
}

export function formatPercent(value: number, digits = 2): string {
  return `${(value * 100).toFixed(digits)} %`;
}