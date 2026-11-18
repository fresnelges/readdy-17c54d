import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchWorldLifeApiStats, type Wl3dStats } from '@/lib/worldLife';

function shortDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
}

function formatMoment(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function codeTone(code: number | null): string {
  const value = Number(code || 0);
  if (value >= 200 && value < 300) return 'bg-primary-100 text-primary-900';
  if (value >= 400 && value < 500) return 'bg-accent-100 text-accent-900';
  if (value >= 500) return 'bg-red-50 text-red-700';
  return 'bg-background-200/70 text-foreground-700';
}

export default function WorldLifeApiStatsCard({ storeId }: { storeId: number }) {
  const [stats, setStats] = useState<Wl3dStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!storeId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setStats(await fetchWorldLifeApiStats(storeId));
    } catch (err: unknown) {
      setStats(null);
      setError(err instanceof Error ? err.message : 'Statistiques indisponibles.');
    } finally {
      setLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const maxDaily = useMemo(
    () => Math.max(1, ...(stats?.daily || []).map((d) => d.calls)),
    [stats],
  );

  return (
    <section className="bg-background-50 border border-background-200/70 rounded-lg">
      <div className="px-5 pt-5 pb-4 border-b border-background-200/70 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-9 h-9 rounded-md bg-secondary-100 flex items-center justify-center flex-shrink-0">
            <i className="ri-line-chart-line text-secondary-900 text-base"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground-950">Appels reçus par l’API</h3>
            <p className="text-xs text-foreground-500 mt-1 leading-relaxed">
              Volume, codes de retour et dernières requêtes envoyées par le jeu pour votre boutique.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-background-200/70 text-foreground-600 text-xs font-medium hover:text-foreground-900 hover:border-background-300/60 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
        >
          {loading ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-refresh-line"></i>}
          Actualiser
        </button>
      </div>

      <div className="p-5 space-y-4">
        {error && (
          <div className="rounded-md bg-red-50 px-3 py-2">
            <p className="text-[11px] text-red-700 flex items-start gap-1">
              <i className="ri-error-warning-line mt-0.5"></i><span>{error}</span>
            </p>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-2 text-[11px] font-semibold text-red-700 underline cursor-pointer"
            >
              Réessayer
            </button>
          </div>
        )}

        {loading && !stats && (
          <div className="py-8 flex items-center justify-center">
            <i className="ri-loader-4-line animate-spin text-lg text-primary-500"></i>
          </div>
        )}

        {stats && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {[
                { label: 'Appels (30 j)', value: stats.total_calls },
                { label: '7 derniers jours', value: stats.last_7_days },
                { label: 'Aujourd’hui', value: stats.today },
                { label: 'Latence moyenne', value: `${stats.avg_duration_ms} ms` },
              ].map((item) => (
                <div key={item.label} className="rounded-md bg-background-100/70 p-2.5">
                  <p className="text-[10px] text-foreground-500">{item.label}</p>
                  <p className="text-sm font-bold text-foreground-950 mt-1">{item.value}</p>
                </div>
              ))}
            </div>

            {stats.total_calls === 0 ? (
              <div className="rounded-md bg-background-100/70 p-3">
                <p className="text-[11px] text-foreground-600 leading-relaxed">
                  Aucun appel enregistré pour l’instant. Dès que le jeu interroge votre boutique
                  (via son serveur d’intégration), les requêtes apparaissent ici.
                </p>
              </div>
            ) : (
              <>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-foreground-500 mb-2">Volume des 7 derniers jours</p>
                  <div className="flex items-end gap-1.5 h-24">
                    {stats.daily.map((day) => (
                      <div key={day.date} className="flex-1 flex flex-col items-center justify-end gap-1 min-w-0">
                        <span className="text-[9px] text-foreground-500">{day.calls}</span>
                        <div
                          className="w-full rounded-t bg-primary-500/80"
                          style={{ height: `${Math.max(4, Math.round((day.calls / maxDaily) * 64))}px` }}
                        ></div>
                        <span className="text-[9px] text-foreground-400 capitalize">{shortDay(day.date)}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-foreground-500 mb-2">Codes de retour</p>
                    <ul className="space-y-1.5">
                      {[
                        { label: 'Réussis (2xx)', value: stats.by_status.ok, tone: 'bg-primary-500' },
                        { label: 'Refus client (4xx)', value: stats.by_status.client_error, tone: 'bg-accent-500' },
                        { label: 'Erreurs serveur (5xx)', value: stats.by_status.server_error, tone: 'bg-red-400' },
                      ].map((row) => (
                        <li key={row.label} className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${row.tone} flex-shrink-0`}></span>
                          <span className="text-[11px] text-foreground-700 flex-1 min-w-0">{row.label}</span>
                          <span className="text-[11px] font-semibold text-foreground-950">{row.value}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wide text-foreground-500 mb-2">Routes les plus appelées</p>
                    {stats.top_paths.length === 0 ? (
                      <p className="text-[11px] text-foreground-500">—</p>
                    ) : (
                      <ul className="space-y-1">
                        {stats.top_paths.slice(0, 4).map((row) => (
                          <li key={row.path} className="flex items-center gap-2">
                            <code className="text-[10px] text-foreground-700 truncate flex-1 min-w-0">{row.path}</code>
                            <span className="text-[10px] font-semibold text-foreground-900">{row.calls}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-[10px] uppercase tracking-wide text-foreground-500 mb-2">Dernières requêtes</p>
                  <div className="border border-background-200/70 rounded-md overflow-hidden">
                    <div className="hidden sm:grid grid-cols-[56px_1fr_64px_64px] gap-2 px-3 py-1.5 bg-background-100 text-[9px] font-semibold uppercase tracking-wide text-foreground-500">
                      <span>Méthode</span>
                      <span>Route</span>
                      <span className="text-right">Code</span>
                      <span className="text-right">Date</span>
                    </div>
                    <ul className="divide-y divide-background-200/70">
                      {stats.last_requests.slice(0, 10).map((row, index) => (
                        <li
                          key={`${row.created_at}-${index}`}
                          className="grid grid-cols-[56px_1fr] sm:grid-cols-[56px_1fr_64px_64px] gap-2 px-3 py-1.5 items-center"
                        >
                          <span className="text-[10px] font-bold text-foreground-700">{row.method || '—'}</span>
                          <code className="text-[10px] text-foreground-800 truncate min-w-0">{row.path || '—'}</code>
                          <span className="col-span-2 sm:col-span-1 flex items-center gap-2 sm:justify-end">
                            <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${codeTone(row.status_code)}`}>
                              {row.status_code ?? '—'}
                            </span>
                            <span className="text-[9px] text-foreground-400 ml-auto sm:ml-0">{formatMoment(row.created_at)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </>
            )}

            <p className="text-[10px] text-foreground-400 leading-relaxed">
              Seuls les appels concernant votre boutique sont comptés. Les adresses IP et les clés ne sont jamais affichées.
            </p>
          </>
        )}
      </div>
    </section>
  );
}