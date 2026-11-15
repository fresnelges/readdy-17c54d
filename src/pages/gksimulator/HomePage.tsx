import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  GAME_META,
  formatPercent,
  getSettings,
  listAnalyses,
  listRounds,
  type GkAnalysis,
  type GkSettings,
} from '@/lib/gkSimulator';
import GkHeader from './components/GkHeader';

function gkBasePath(pathname: string): string {
  return pathname.startsWith('/association') ? '/association/gksimulator' : '/dashboard/gksimulator';
}

export default function GkHomePage() {
  const { user } = useAuth();
  const location = useLocation();
  const base = gkBasePath(location.pathname);
  const ownerId = Number(user?.id || 0);

  const [settings, setSettings] = useState<GkSettings | null>(null);
  const [analyses, setAnalyses] = useState<GkAnalysis[]>([]);
  const [counts, setCounts] = useState<{ aviator: number; crash: number }>({ aviator: 0, crash: 0 });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    try {
      const [settingsRow, analysisList, aviatorRounds, crashRounds] = await Promise.all([
        getSettings(ownerId),
        listAnalyses(ownerId, 5),
        listRounds(ownerId, 'aviator', 1000),
        listRounds(ownerId, 'crash', 1000),
      ]);
      setSettings(settingsRow);
      setAnalyses(analysisList);
      setCounts({ aviator: aviatorRounds.length, crash: crashRounds.length });
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const last = analyses[0];
  const lastStats = (last?.statistical_results || {}) as { count?: number; mean?: number };

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <GkHeader
        base={base}
        active="home"
        spaceName={settings?.space_name || ''}
        mode={settings?.mode || 'math'}
        aiEnabled={!!settings?.ai_enabled}
      />

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            {(['aviator', 'crash'] as const).map((game) => {
              const meta = GAME_META[game];
              const enabled = game === 'aviator' ? settings?.aviator_enabled !== false : settings?.crash_enabled !== false;
              const rtp = game === 'aviator' ? Number(settings?.aviator_rtp ?? 0.97) : Number(settings?.crash_rtp ?? 0.99);
              return (
                <div key={game} className="bg-foreground-950 rounded-xl p-5 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <span className="w-11 h-11 rounded-lg bg-background-50/10 text-accent-400 flex items-center justify-center">
                      <i className={`${meta.icon} text-lg`}></i>
                    </span>
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold ${enabled ? 'bg-accent-500 text-foreground-950' : 'bg-background-50/10 text-background-50/60'}`}>
                      {enabled ? 'Activé' : 'Désactivé'}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold font-heading text-background-50 mt-3">{meta.label}</h2>
                  <p className="text-[11px] text-background-50/60 mt-1 flex-1">{meta.description}</p>
                  <div className="flex items-center gap-3 text-[11px] text-background-50/70 mt-3">
                    <span className="inline-flex items-center gap-1"><i className="ri-database-2-line"></i>{counts[game]} tour(s)</span>
                    <span className="inline-flex items-center gap-1"><i className="ri-percent-line"></i>RTP {formatPercent(rtp, 0)}</span>
                  </div>
                  <Link
                    to={`${base}/${game}`}
                    className="mt-4 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-accent-500 text-foreground-950 text-xs font-bold no-underline hover:bg-accent-600 transition-colors whitespace-nowrap"
                  >
                    <i className="ri-play-line"></i>Ouvrir le simulateur
                  </Link>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-background-200/70 flex items-center justify-between">
                <h2 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
                  <i className="ri-history-line text-primary-500"></i>Dernières analyses
                </h2>
                <Link to={`${base}/historique`} className="text-[11px] font-semibold text-primary-700 no-underline hover:text-primary-800">
                  Tout voir
                </Link>
              </div>
              {analyses.length === 0 ? (
                <p className="px-4 py-12 text-center text-[11px] text-foreground-500">
                  Aucune analyse enregistrée. Saisissez vos premiers tours dans le simulateur.
                </p>
              ) : (
                <ul className="divide-y divide-background-200/70">
                  {analyses.map((analysis) => {
                    const stats = (analysis.statistical_results || {}) as { count?: number; mean?: number };
                    const meta = GAME_META[(analysis.game_type as 'aviator' | 'crash')] || GAME_META.aviator;
                    return (
                      <li key={analysis.id} className="flex items-center gap-3 px-4 py-2.5">
                        <span className="w-8 h-8 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
                          <i className={`${meta.icon} text-sm`}></i>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[11px] font-semibold text-foreground-900 truncate">
                            {meta.label} · fenêtre {analysis.window_size} tours
                          </p>
                          <p className="text-[10px] text-foreground-500 truncate">
                            {stats.count || 0} tours analysés
                            {typeof stats.mean === 'number' ? ` · moyenne ${stats.mean.toFixed(2)}x` : ''}
                            {' · '}
                            {new Date(analysis.created_at).toLocaleDateString('fr-FR')}
                          </p>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 font-semibold whitespace-nowrap">
                          {analysis.analysis_mode === 'ai' ? 'Math + IA' : 'Math'}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="space-y-4">
              <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
                <h3 className="text-xs font-bold text-foreground-950 mb-2 flex items-center gap-1.5">
                  <i className="ri-information-line text-primary-500"></i>Votre accès
                </h3>
                <p className="text-[11px] text-foreground-600">
                  {settings?.free_access
                    ? 'Accès libre pour vos utilisateurs.'
                    : 'Accès réservé aux utilisateurs ayant un abonnement actif.'}
                </p>
                <p className="text-[11px] text-foreground-500 mt-1">
                  Limite : {settings?.daily_limit || 20} analyse(s) par jour.
                </p>
                <Link
                  to={`${base}/configuration`}
                  className="inline-flex items-center gap-1 mt-3 text-[11px] font-semibold text-primary-700 no-underline hover:text-primary-800"
                >
                  Gérer les offres et l’accès <i className="ri-arrow-right-line"></i>
                </Link>
              </div>

              <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
                <h3 className="text-xs font-bold text-foreground-950 mb-2 flex items-center gap-1.5">
                  <i className="ri-lightbulb-line text-accent-600"></i>Comment lire les résultats
                </h3>
                <ul className="space-y-1.5 text-[11px] text-foreground-600">
                  <li className="flex gap-1.5"><i className="ri-check-line text-accent-600 mt-0.5"></i>Les probabilités théoriques décrivent le long terme.</li>
                  <li className="flex gap-1.5"><i className="ri-check-line text-accent-600 mt-0.5"></i>Un écart détecté est un signal à examiner, pas une preuve.</li>
                  <li className="flex gap-1.5"><i className="ri-check-line text-accent-600 mt-0.5"></i>Les simulations sont virtuelles et clairement séparées du réel.</li>
                </ul>
              </div>

              {last && (
                <div className="bg-foreground-950 rounded-lg p-4">
                  <p className="text-[10px] uppercase tracking-widest text-background-50/50 font-semibold mb-1">Dernière analyse</p>
                  <p className="text-sm font-bold text-background-50">
                    {GAME_META[(last.game_type as 'aviator' | 'crash')]?.label || 'Jeu'}
                  </p>
                  <p className="text-[11px] text-background-50/60 mt-0.5">
                    {lastStats.count || 0} tours · moyenne {typeof lastStats.mean === 'number' ? `${lastStats.mean.toFixed(2)}x` : '—'}
                  </p>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}