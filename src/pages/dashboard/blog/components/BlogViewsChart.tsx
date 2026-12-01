import { useMemo } from 'react';
import type { BlogDailyView } from '@/lib/blog';

// ─────────────────────────────────────────────────────────────
// Graphique simple des lectures d'articles jour par jour.
// Barres verticales en CSS (aucune librairie externe, aucun SVG)
// pour rester léger et instantané sur mobile.
// ─────────────────────────────────────────────────────────────

interface BlogViewsChartProps {
  daily: BlogDailyView[];
}

function dayLabel(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}

function longLabel(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function BlogViewsChart({ daily }: BlogViewsChartProps) {
  const { total, peak } = useMemo(() => {
    const sum = daily.reduce((acc, item) => acc + item.views, 0);
    const max = daily.reduce((acc, item) => Math.max(acc, item.views), 0);
    return { total: sum, peak: max };
  }, [daily]);

  const max = Math.max(peak, 1);

  return (
    <div className="rounded-lg border border-background-200/70 bg-background-50 p-3 md:p-4 mb-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <h2 className="text-xs font-bold font-heading text-foreground-900 flex items-center gap-1.5">
            <i className="ri-line-chart-line text-primary-500"></i>
            Vues par jour
          </h2>
          <p className="text-[10px] text-foreground-400 mt-0.5">14 derniers jours · lectures d’articles</p>
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="text-foreground-500">
            Total <strong className="text-foreground-950">{total.toLocaleString('fr-FR')}</strong>
          </span>
          <span className="text-foreground-500">
            Pic <strong className="text-foreground-950">{peak.toLocaleString('fr-FR')}</strong>
          </span>
        </div>
      </div>

      <div className="flex items-end gap-[3px] sm:gap-1.5 h-28 md:h-32" role="img" aria-label="Vues des articles par jour">
        {daily.map((item, index) => {
          const height = item.views > 0 ? Math.max(6, Math.round((item.views / max) * 100)) : 2;
          const isToday = index === daily.length - 1;
          const showLabel = daily.length <= 8 || index % 2 === 0 || isToday;
          return (
            <div key={item.date} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full group relative">
              <span className="absolute -top-1 left-1/2 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md bg-foreground-950 px-1.5 py-0.5 text-[9px] font-medium text-background-50 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                {longLabel(item.date)} · {item.views}
              </span>
              <div
                className={`w-full rounded-t-[3px] transition-colors ${
                  item.views > 0
                    ? isToday
                      ? 'bg-accent-500 group-hover:bg-accent-600'
                      : 'bg-primary-500/80 group-hover:bg-primary-500'
                    : 'bg-background-200/70'
                }`}
                style={{ height: `${height}%` }}
              ></div>
              <span className={`mt-1 text-[8px] md:text-[9px] leading-none ${showLabel ? 'text-foreground-400' : 'text-transparent'}`}>
                {dayLabel(item.date)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}