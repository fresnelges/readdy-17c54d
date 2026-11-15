import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  GAME_META,
  TARGET_MULTIPLIERS,
  WINDOWS,
  addRoundsBatch,
  buildInterpretation,
  chiSquareTest,
  clearRounds,
  deleteRound,
  describeStats,
  formatPercent,
  getSettings,
  listRounds,
  monteCarlo,
  parseMultipliers,
  probabilityTable,
  saveAnalysis,
  theoreticalProbability,
  type GameType,
  type GkRound,
  type GkSettings,
  type MonteCarloResult,
} from '@/lib/gkSimulator';
import GkHeader from './components/GkHeader';

function gkBasePath(pathname: string): string {
  return pathname.startsWith('/association') ? '/association/gksimulator' : '/dashboard/gksimulator';
}

export default function GkGamePage() {
  const { user } = useAuth();
  const location = useLocation();
  const params = useParams();
  const base = gkBasePath(location.pathname);
  const ownerId = Number(user?.id || 0);
  const game: GameType = params.game === 'crash' ? 'crash' : 'aviator';
  const meta = GAME_META[game];

  const [settings, setSettings] = useState<GkSettings | null>(null);
  const [rounds, setRounds] = useState<GkRound[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState('');
  const [windowSize, setWindowSize] = useState<number>(100);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const [cashout, setCashout] = useState('2');
  const [stake, setStake] = useState('10');
  const [simRounds, setSimRounds] = useState(10000);
  const [simulation, setSimulation] = useState<MonteCarloResult | null>(null);

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 4000);
  };

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    try {
      const [settingsRow, roundList] = await Promise.all([getSettings(ownerId), listRounds(ownerId, game, 1000)]);
      setSettings(settingsRow);
      setRounds(roundList);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [ownerId, game]);

  useEffect(() => {
    void load();
  }, [load]);

  const rtp = game === 'aviator' ? Number(settings?.aviator_rtp ?? 0.97) : Number(settings?.crash_rtp ?? 0.99);

  const values = useMemo(() => rounds.map((r) => Number(r.multiplier)).filter((v) => Number.isFinite(v)), [rounds]);
  const selected = useMemo(() => (windowSize > 0 ? values.slice(0, windowSize) : values), [values, windowSize]);

  const stats = useMemo(() => describeStats(selected), [selected]);
  const chi = useMemo(() => chiSquareTest(selected, rtp), [selected, rtp]);
  const probabilities = useMemo(() => probabilityTable(rtp), [rtp]);
  const interpretation = useMemo(() => buildInterpretation(stats, chi, rtp), [stats, chi, rtp]);

  const submitBatch = async () => {
    const parsed = parseMultipliers(input);
    if (parsed.length === 0) {
      setError('Saisissez au moins un multiplicateur valide (ex : 1.24, 2.10, 5.60).');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const added = await addRoundsBatch(ownerId, game, parsed, Number(user?.id || 0));
      setInput('');
      flash(`${added} tour(s) ajouté(s) à l’historique ${meta.label}.`);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "L'ajout a échoué.");
    } finally {
      setBusy(false);
    }
  };

  const removeRound = async (id: number) => {
    try {
      await deleteRound(id);
      setRounds((prev) => prev.filter((r) => r.id !== id));
    } catch {
      setError('Suppression impossible.');
    }
  };

  const clearAll = async () => {
    setBusy(true);
    try {
      await clearRounds(ownerId, game);
      setRounds([]);
      flash('Historique vidé pour ce jeu.');
    } catch {
      setError('Suppression impossible.');
    } finally {
      setBusy(false);
    }
  };

  const runSimulation = () => {
    const target = Number(cashout.replace(',', '.'));
    const amount = Number(stake.replace(',', '.'));
    if (!(target > 1) || !(amount > 0)) {
      setError('Indiquez un objectif supérieur à 1x et une mise positive.');
      return;
    }
    setError('');
    setSimulation(monteCarlo({ rtp, rounds: simRounds, stake: amount, cashout: target }));
  };

  const persistAnalysis = async () => {
    setBusy(true);
    try {
      await saveAnalysis(ownerId, {
        game,
        mode: settings?.ai_enabled ? 'ai' : 'math',
        windowSize: selected.length,
        stats: {
          count: stats.count,
          mean: stats.mean,
          median: stats.median,
          min: stats.min,
          max: stats.max,
          std: stats.std,
          below120: stats.below120,
          above2: stats.above2,
          above5: stats.above5,
          above10: stats.above10,
          chi2: chi.chi2,
          significant: chi.significant,
        },
        probabilities,
        interpretation,
        userId: Number(user?.id || 0),
      });
      flash('Analyse enregistrée dans l’historique.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "L'enregistrement a échoué.");
    } finally {
      setBusy(false);
    }
  };

  const target = Number(cashout.replace(',', '.'));
  const observedFrequency = Number.isFinite(target)
    ? selected.filter((v) => v >= target).length / (selected.length || 1)
    : 0;
  const theoretical = Number.isFinite(target) ? theoreticalProbability(rtp, target) : 0;

  const card = 'bg-background-50 border border-background-200/70 rounded-lg';
  const statCard = 'bg-background-50 border border-background-200/70 rounded-lg p-3.5';

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <GkHeader
        base={base}
        active={game}
        spaceName={settings?.space_name || ''}
        mode={settings?.mode || 'math'}
        aiEnabled={!!settings?.ai_enabled}
      />

      {feedback && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-accent-100 text-accent-900 text-xs font-medium flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>{feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 text-red-700 text-xs font-medium flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError('')} className="cursor-pointer" type="button"><i className="ri-close-line"></i></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <div className={card}>
            <div className="px-4 py-3 border-b border-background-200/70 flex items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
                <i className={`${meta.icon} text-primary-600`}></i>Historique {meta.label}
              </h2>
              <span className="text-[10px] text-foreground-500">{values.length} tour(s) enregistré(s)</span>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-foreground-500 mb-1.5">
                  Ajouter des tours (séparés par une virgule, un espace ou une ligne)
                </label>
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  rows={3}
                  placeholder="1.24, 1.05, 2.40, 7.80, 1.10…"
                  className="w-full px-3 py-2 box-border rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 resize-none"
                />
                <div className="flex flex-wrap items-center gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => void submitBatch()}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-bold hover:bg-primary-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    {busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-add-line"></i>}
                    Ajouter les tours
                  </button>
                  {rounds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void clearAll()}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-full bg-background-100 text-foreground-600 text-[11px] font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
                    >
                      <i className="ri-delete-bin-line"></i>Vider l’historique
                    </button>
                  )}
                  <span className="text-[10px] text-foreground-400">Les tours sont saisis manuellement depuis vos relevés.</span>
                </div>
              </div>

              {rounds.length > 0 && (
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
                  {rounds.slice(0, 60).map((round) => (
                    <span key={round.id} className="group inline-flex items-center gap-1 px-2 py-1 rounded-md bg-background-100 text-[10px] font-semibold text-foreground-700">
                      {Number(round.multiplier).toFixed(2)}x
                      <button
                        type="button"
                        onClick={() => void removeRound(round.id)}
                        className="text-foreground-400 hover:text-red-600 cursor-pointer"
                        title="Retirer"
                      >
                        <i className="ri-close-line"></i>
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-wide text-foreground-500 mb-1.5">
                  Fenêtre d’analyse
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {[{ value: 0, label: 'Tout' }, ...WINDOWS.map((w) => ({ value: w, label: `${w}` }))].map((item) => (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => setWindowSize(item.value)}
                      className={`px-3 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
                        windowSize === item.value
                          ? 'bg-primary-500 text-background-50'
                          : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {[
              { label: 'Tours analysés', value: `${stats.count}`, icon: 'ri-database-2-line' },
              { label: 'Moyenne', value: `${stats.mean.toFixed(2)}x`, icon: 'ri-line-chart-line' },
              { label: 'Médiane', value: `${stats.median.toFixed(2)}x`, icon: 'ri-bar-chart-line' },
              { label: 'Maximum', value: `${stats.max.toFixed(2)}x`, icon: 'ri-arrow-up-line' },
              { label: 'Écart-type', value: stats.std.toFixed(2), icon: 'ri-bubble-chart-line' },
              { label: 'Sous 1,20x', value: formatPercent(stats.below120, 1), icon: 'ri-arrow-down-line' },
              { label: 'Au-delà de 2x', value: formatPercent(stats.above2, 1), icon: 'ri-arrow-up-double-line' },
              { label: 'Séries < 1,20x', value: `${stats.longestLossStreak}`, icon: 'ri-restart-line' },
            ].map((item) => (
              <div key={item.label} className={statCard}>
                <div className="flex items-center justify-between">
                  <p className="text-[10px] text-foreground-500">{item.label}</p>
                  <i className={`${item.icon} text-[11px] text-primary-500`}></i>
                </div>
                <p className="text-base font-bold font-heading text-foreground-950 mt-1">{item.value}</p>
              </div>
            ))}
          </div>

          <div className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h2 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-percent-line text-primary-600"></i>Probabilités : théorique vs observé
              </h2>
            </div>
            <div className="p-4 space-y-2">
              {probabilities.map((row) => {
                const observed = stats.observed.find((o) => o.x === row.x)?.frequency ?? 0;
                return (
                  <div key={row.x} className="grid grid-cols-[52px_1fr_64px_64px] items-center gap-2">
                    <span className="text-[11px] font-bold text-foreground-800">{row.x}x</span>
                    <div className="h-2 rounded-full bg-background-100 overflow-hidden relative">
                      <div
                        className="absolute inset-y-0 left-0 bg-primary-400"
                        style={{ width: `${Math.min(100, row.probability * 100)}%` }}
                      ></div>
                      <div
                        className="absolute inset-y-0 left-0 bg-accent-500/80"
                        style={{ width: `${Math.min(100, observed * 100)}%`, top: '60%', bottom: 0 }}
                      ></div>
                    </div>
                    <span className="text-[10px] text-foreground-500 text-right">{formatPercent(row.probability, 1)}</span>
                    <span className="text-[10px] font-semibold text-foreground-800 text-right">{formatPercent(observed, 1)}</span>
                  </div>
                );
              })}
              <p className="text-[10px] text-foreground-400 pt-1">
                Bleu = probabilité théorique · Orange = fréquence observée sur la fenêtre sélectionnée.
              </p>
            </div>
          </div>

          <div className="bg-foreground-950 rounded-xl p-4 md:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2 mb-2">
              <h2 className="text-xs font-bold text-background-50 flex items-center gap-1.5">
                <i className="ri-shield-check-line text-accent-400"></i>Analyse GK
              </h2>
              <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold ${
                stats.count < 30
                  ? 'bg-background-50/10 text-background-50/70'
                  : chi.significant
                    ? 'bg-accent-500 text-foreground-950'
                    : 'bg-background-50/15 text-background-50'
              }`}>
                {stats.count < 30 ? 'Données insuffisantes' : chi.significant ? 'Écart statistique détecté' : 'Conforme au modèle'}
              </span>
            </div>
            <p className="text-[11px] text-background-50/75 whitespace-pre-line leading-relaxed">{interpretation}</p>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              <button
                type="button"
                onClick={() => void persistAnalysis()}
                disabled={busy || stats.count === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-accent-500 text-foreground-950 text-[11px] font-bold hover:bg-accent-600 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <i className="ri-save-line"></i>Enregistrer l’analyse
              </button>
              <span className="text-[10px] text-background-50/50">
                χ² = {chi.chi2.toFixed(2)} (seuil {chi.threshold.toFixed(2)} à p = 0,05)
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h2 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-focus-3-line text-primary-600"></i>Scénario de retrait
              </h2>
            </div>
            <div className="p-4 space-y-2.5">
              <div>
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Objectif (multiplicateur)</label>
                <input
                  value={cashout}
                  onChange={(e) => setCashout(e.target.value)}
                  placeholder="2"
                  className="w-full px-2.5 py-1.5 box-border rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-900 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Mise simulée</label>
                <input
                  value={stake}
                  onChange={(e) => setStake(e.target.value)}
                  placeholder="10"
                  className="w-full px-2.5 py-1.5 box-border rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-900 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div className="rounded-md bg-background-100 p-2">
                  <p className="text-[9px] text-foreground-500">Théorique</p>
                  <p className="text-xs font-bold text-foreground-900">{formatPercent(theoretical, 2)}</p>
                </div>
                <div className="rounded-md bg-background-100 p-2">
                  <p className="text-[9px] text-foreground-500">Observé</p>
                  <p className="text-xs font-bold text-foreground-900">{formatPercent(observedFrequency, 2)}</p>
                </div>
                <div className="rounded-md bg-background-100 p-2">
                  <p className="text-[9px] text-foreground-500">Espérance / tour</p>
                  <p className="text-xs font-bold text-foreground-900">
                    {((theoretical * (Number(cashout.replace(',', '.')) || 1) - 1) * (Number(stake.replace(',', '.')) || 0)).toFixed(2)}
                  </p>
                </div>
                <div className="rounded-md bg-background-100 p-2">
                  <p className="text-[9px] text-foreground-500">Risque de perte</p>
                  <p className="text-xs font-bold text-foreground-900">{formatPercent(1 - theoretical, 1)}</p>
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-foreground-500 mb-1">Simulation Monte-Carlo</label>
                <select
                  value={simRounds}
                  onChange={(e) => setSimRounds(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-900 focus:outline-none cursor-pointer"
                >
                  {[1000, 5000, 10000, 50000, 100000].map((n) => (
                    <option key={n} value={n}>{n.toLocaleString('fr-FR')} parties</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={runSimulation}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-full bg-secondary-500 text-background-50 text-[11px] font-bold hover:bg-secondary-600 cursor-pointer whitespace-nowrap"
              >
                <i className="ri-play-circle-line"></i>Lancer la simulation
              </button>
            </div>
          </div>

          {simulation && (
            <div className="bg-foreground-950 rounded-lg p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-[11px] font-bold text-background-50">Simulation virtuelle</h3>
                <span className="text-[9px] px-2 py-0.5 rounded-full bg-background-50/10 text-background-50/70">Non réel</span>
              </div>
              <dl className="space-y-1.5 text-[11px]">
                {[
                  ['Parties', simulation.rounds.toLocaleString('fr-FR')],
                  ['Gains / pertes', `${simulation.wins} / ${simulation.losses}`],
                  ['Taux de gain observé', formatPercent(simulation.observedWinRate, 1)],
                  ['Taux théorique', formatPercent(simulation.theoreticalWinRate, 1)],
                  ['Résultat simulé', simulation.profit.toFixed(2)],
                  ['ROI simulé', `${simulation.roi.toFixed(1)} %`],
                  ['Drawdown max', simulation.maxDrawdown.toFixed(2)],
                  ['Série de pertes max', String(simulation.longestLossStreak)],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between gap-2">
                    <dt className="text-background-50/55">{label}</dt>
                    <dd className="font-semibold text-background-50">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          <div className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h3 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-information-line text-primary-600"></i>Seuils de référence
              </h3>
            </div>
            <ul className="divide-y divide-background-200/70 text-[11px]">
              {TARGET_MULTIPLIERS.slice(0, 8).map((x) => (
                <li key={x} className="flex items-center justify-between px-4 py-1.5">
                  <span className="text-foreground-600">Atteindre {x}x</span>
                  <span className="font-semibold text-foreground-900">{formatPercent(theoreticalProbability(rtp, x), 2)}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center py-6">
          <i className="ri-loader-4-line animate-spin text-lg text-primary-500"></i>
        </div>
      )}
    </div>
  );
}