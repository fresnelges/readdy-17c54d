import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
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

interface AnalysisStats {
  count?: number;
  mean?: number;
  median?: number;
  max?: number;
  below120?: number;
  above2?: number;
  significant?: boolean;
}

export default function GkHistoryPage() {
  const { user } = useAuth();
  const location = useLocation();
  const base = gkBasePath(location.pathname);
  const ownerId = Number(user?.id || 0);

  const [settings, setSettings] = useState<GkSettings | null>(null);
  const [analyses, setAnalyses] = useState<GkAnalysis[]>([]);
  const [counts, setCounts] = useState({ aviator: 0, crash: 0 });
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<number | null>(null);
  const [filter, setFilter] = useState<'all' | 'aviator' | 'crash'>('all');

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    try {
      const [settingsRow, analysisList, aviatorRounds, crashRounds] = await Promise.all([
        getSettings(ownerId),
        listAnalyses(ownerId, 60),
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

  const shown = filter === 'all' ? analyses : analyses.filter((a) => a.game_type === filter);

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto">
      <GkHeader
        base={base}
        active="history"
        spaceName={settings?.space_name || ''}
        mode={settings?.mode || 'math'}
        aiEnabled={!!settings?.ai_enabled}
      />

      <div className="grid grid-cols-2 gap-3 mb-4">
        {(['aviator', 'crash'] as const).map((game) => (
          <div key={game} className="bg-background-50 border border-background-200/70 rounded-lg p-4 flex items-center gap-3">
            <span className="w-9 h-9 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center">
              <i className={`${GAME_META[game].icon} text-sm`}></i>
            </span>
            <div>
              <p className="text-base font-bold font-heading text-foreground-950 leading-tight">{counts[game]}</p>
              <p className="text-[10px] text-foreground-500">tours {GAME_META[game].label} enregistrés</p>
            </div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-1.5 mb-4">
        {([
          { key: 'all', label: 'Toutes' },
          { key: 'aviator', label: 'Aviator' },
          { key: 'crash', label: 'Crash' },
        ] as Array<{ key: 'all' | 'aviator' | 'crash'; label: string }>).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setFilter(item.key)}
            className={`px-3.5 py-1.5 rounded-full text-[11px] font-semibold cursor-pointer transition-colors ${
              filter === item.key ? 'bg-primary-500 text-background-50' : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : shown.length === 0 ? (
        <div className="bg-background-50 border border-background-200/70 rounded-lg py-16 text-center">
          <i className="ri-history-line text-2xl text-foreground-300 mb-2"></i>
          <p className="text-sm text-foreground-600">Aucune analyse enregistrée pour l’instant.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {shown.map((analysis) => {
            const stats = (analysis.statistical_results || {}) as AnalysisStats;
            const meta = GAME_META[(analysis.game_type as 'aviator' | 'crash')] || GAME_META.aviator;
            const open = openId === analysis.id;
            return (
              <div key={analysis.id} className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : analysis.id)}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left cursor-pointer hover:bg-background-100/50 transition-colors"
                >
                  <span className="w-8 h-8 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
                    <i className={`${meta.icon} text-sm`}></i>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-foreground-950 truncate">
                      {meta.label} · {stats.count || 0} tours
                    </p>
                    <p className="text-[10px] text-foreground-500 truncate">
                      {new Date(analysis.created_at).toLocaleString('fr-FR')} · fenêtre {analysis.window_size}
                    </p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${
                    stats.significant ? 'bg-accent-100 text-accent-900' : 'bg-secondary-100 text-secondary-900'
                  }`}>
                    {stats.significant ? 'Écart détecté' : 'Conforme'}
                  </span>
                  <i className={`ri-arrow-down-s-line text-foreground-400 transition-transform ${open ? 'rotate-180' : ''}`}></i>
                </button>
                {open && (
                  <div className="px-4 pb-4 border-t border-background-200/70 pt-3 space-y-3">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {[
                        ['Moyenne', `${(stats.mean || 0).toFixed(2)}x`],
                        ['Médiane', `${(stats.median || 0).toFixed(2)}x`],
                        ['Maximum', `${(stats.max || 0).toFixed(2)}x`],
                        ['Sous 1,20x', formatPercent(stats.below120 || 0, 1)],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-md bg-background-100 p-2">
                          <p className="text-[9px] text-foreground-500">{label}</p>
                          <p className="text-xs font-bold text-foreground-900">{value}</p>
                        </div>
                      ))}
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold text-foreground-500 mb-1">Probabilités théoriques</p>
                      <div className="flex flex-wrap gap-1.5">
                        {(analysis.theoretical_probabilities || []).slice(0, 10).map((row) => (
                          <span key={row.x} className="px-2 py-0.5 rounded-md bg-background-100 text-[10px] font-semibold text-foreground-700">
                            {row.x}x · {formatPercent(row.probability, 1)}
                          </span>
                        ))}
                      </div>
                    </div>
                    {analysis.ai_interpretation && (
                      <div className="rounded-md bg-background-100 p-3">
                        <p className="text-[10px] font-semibold text-foreground-500 uppercase tracking-wide mb-1">
                          Interprétation
                        </p>
                        <p className="text-[11px] text-foreground-700 whitespace-pre-line leading-relaxed">
                          {analysis.ai_interpretation}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}