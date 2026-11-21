import { useMemo, useState } from 'react';
import type { CommissionParrainage } from '@/lib/parrainage';

// ─────────────────────────────────────────────────────────────
// Historique des commissions de parrainage.
// Filtres : parrain, code, période (du / au).
// Affiche le total des commissions versées SUR LA SÉLECTION.
// ─────────────────────────────────────────────────────────────

interface Props {
  commissions: CommissionParrainage[];
  ownerNames: Record<number, string>;
}

type Period = 'all' | '30d' | '90d' | 'year' | 'custom';

const PERIODS: { key: Period; label: string }[] = [
  { key: 'all', label: 'Tout' },
  { key: '30d', label: '30 jours' },
  { key: '90d', label: '90 jours' },
  { key: 'year', label: 'Cette année' },
  { key: 'custom', label: 'Personnalisée' },
];

function formatDate(value: string | null): string {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '—';
  }
}

function startOfPeriod(period: Period): Date | null {
  const now = new Date();
  if (period === '30d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 30);
    return d;
  }
  if (period === '90d') {
    const d = new Date(now);
    d.setDate(d.getDate() - 90);
    return d;
  }
  if (period === 'year') return new Date(now.getFullYear(), 0, 1);
  return null;
}

export default function CommissionsHistory({ commissions, ownerNames }: Props) {
  const [parrainQuery, setParrainQuery] = useState('');
  const [codeFilter, setCodeFilter] = useState('all');
  const [period, setPeriod] = useState<Period>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const perPage = 20;

  const parrainNameOf = (c: CommissionParrainage): string =>
    c.parrainName || (c.parrainId ? ownerNames[c.parrainId] : '') || (c.parrainId ? `#${c.parrainId}` : '—');

  const availableCodes = useMemo(() => {
    const set = new Set<string>();
    commissions.forEach((c) => {
      if (c.code) set.add(c.code.toUpperCase());
    });
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [commissions]);

  const filtered = useMemo(() => {
    const q = parrainQuery.trim().toLowerCase();
    const startDate = period === 'custom' ? (from ? new Date(from) : null) : startOfPeriod(period);
    if (startDate) startDate.setHours(0, 0, 0, 0);
    const endDate = period === 'custom' && to ? new Date(to) : null;
    if (endDate) endDate.setHours(23, 59, 59, 999);

    return commissions.filter((c) => {
      if (q) {
        const haystack = `${parrainNameOf(c)} ${c.parrainName} ${c.parrainId ?? ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      if (codeFilter !== 'all' && c.code.toUpperCase() !== codeFilter) return false;
      if (startDate || endDate) {
        const at = c.createdAt ? new Date(c.createdAt) : null;
        if (!at) return false;
        if (startDate && at.getTime() < startDate.getTime()) return false;
        if (endDate && at.getTime() > endDate.getTime()) return false;
      }
      return true;
    });
  }, [commissions, parrainQuery, codeFilter, period, from, to, ownerNames]);

  const totals = useMemo(() => {
    const sum = filtered.reduce((acc, c) => acc + (Number(c.commission) || 0), 0);
    const volume = filtered.reduce((acc, c) => acc + (Number(c.montant) || 0), 0);
    const parrains = new Set(filtered.map((c) => c.parrainId).filter((v): v is number => !!v));
    return {
      count: filtered.length,
      sum: Math.round(sum * 100) / 100,
      volume: Math.round(volume * 100) / 100,
      parrains: parrains.size,
    };
  }, [filtered]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const safePage = Math.min(page, totalPages);
  const rows = filtered.slice((safePage - 1) * perPage, safePage * perPage);

  const resetFilters = () => {
    setParrainQuery('');
    setCodeFilter('all');
    setPeriod('all');
    setFrom('');
    setTo('');
    setPage(1);
  };

  const activeFilters =
    parrainQuery.trim() !== '' || codeFilter !== 'all' || period !== 'all' || from !== '' || to !== '';

  return (
    <div className="mt-10">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
        <h3 className="text-base font-semibold text-foreground-950 flex items-center gap-2">
          <i className="ri-history-line text-foreground-500"></i>
          Historique des commissions
        </h3>
        <span className="text-xs text-foreground-500">
          {commissions.length} commission(s) au total
        </span>
      </div>

      {/* Filtres */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 mb-4">
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Parrain</label>
            <div className="relative">
              <i className="ri-user-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
              <input
                type="text"
                value={parrainQuery}
                onChange={(e) => { setParrainQuery(e.target.value); setPage(1); }}
                placeholder="Nom ou identifiant…"
                className="w-full h-10 pl-9 pr-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>
          </div>

          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Code de parrainage</label>
            <select
              value={codeFilter}
              onChange={(e) => { setCodeFilter(e.target.value); setPage(1); }}
              className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
            >
              <option value="all">Tous les codes</option>
              {availableCodes.map((code) => (
                <option key={code} value={code}>{code}</option>
              ))}
            </select>
          </div>

          <div className="min-w-0 lg:col-span-2">
            <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Période</label>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-0.5 bg-background-100 rounded-full p-0.5">
                {PERIODS.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => { setPeriod(p.key); setPage(1); }}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                      period === p.key
                        ? 'bg-background-50 text-foreground-900 shadow-sm'
                        : 'text-foreground-500 hover:text-foreground-700'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {period === 'custom' && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={from}
                    onChange={(e) => { setFrom(e.target.value); setPage(1); }}
                    className="h-9 px-2 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-900 focus:outline-none focus:border-primary-300"
                  />
                  <span className="text-[11px] text-foreground-400">→</span>
                  <input
                    type="date"
                    value={to}
                    onChange={(e) => { setTo(e.target.value); setPage(1); }}
                    className="h-9 px-2 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-900 focus:outline-none focus:border-primary-300"
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-3">
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-primary-100 text-primary-900">
            <i className="ri-hand-coin-line"></i>
            Total versé : {totals.sum.toLocaleString('fr-FR')}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-secondary-100 text-secondary-900">
            <i className="ri-receipt-line"></i>
            Volume facturé : {totals.volume.toLocaleString('fr-FR')}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-accent-100 text-accent-900">
            <i className="ri-list-check-2"></i>
            {totals.count} ligne(s) · {totals.parrains} parrain(s)
          </span>
          {activeFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium bg-background-100 text-foreground-600 hover:bg-background-200/70 transition-colors cursor-pointer"
            >
              <i className="ri-close-line"></i>
              Réinitialiser
            </button>
          )}
        </div>
      </div>

      {/* Tableau */}
      {filtered.length === 0 ? (
        <p className="text-sm text-foreground-500 py-8 text-center bg-background-50 border border-background-200/70 rounded-lg">
          {commissions.length === 0
            ? 'Aucune commission enregistrée pour le moment.'
            : 'Aucune commission ne correspond à ces filtres.'}
        </p>
      ) : (
        <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-foreground-500 border-b border-background-200/70 bg-background-100/50">
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Date</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Parrain</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Filleul</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap">Code</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap text-right">Montant</th>
                  <th className="px-4 py-3 font-medium whitespace-nowrap text-right">Commission</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-b border-background-100 last:border-0 hover:bg-background-100/40">
                    <td className="px-4 py-3 text-foreground-500 whitespace-nowrap">{formatDate(c.createdAt)}</td>
                    <td className="px-4 py-3 text-foreground-800 truncate max-w-[180px]">{parrainNameOf(c)}</td>
                    <td className="px-4 py-3 text-foreground-600 truncate max-w-[160px]">
                      {c.filleulName || (c.filleulId ? `#${c.filleulId}` : '—')}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-foreground-500 whitespace-nowrap">{c.code}</td>
                    <td className="px-4 py-3 text-right text-foreground-600 whitespace-nowrap">
                      {c.montant.toLocaleString('fr-FR')}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-primary-600 whitespace-nowrap">
                      {c.commission.toLocaleString('fr-FR')}{' '}
                      <span className="text-[10px] text-foreground-400">({c.pourcentage}%)</span>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-background-100/70 border-t border-background-200/70">
                  <td colSpan={5} className="px-4 py-3 text-right text-xs font-semibold text-foreground-700">
                    Total des commissions affichées
                  </td>
                  <td className="px-4 py-3 text-right text-sm font-bold text-primary-700 whitespace-nowrap">
                    {totals.sum.toLocaleString('fr-FR')}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between px-4 py-3 border-t border-background-200/70">
              <span className="text-[11px] text-foreground-400">Page {safePage} sur {totalPages}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPage(Math.max(1, safePage - 1))}
                  disabled={safePage === 1}
                  className="w-8 h-8 flex items-center justify-center rounded-md border border-background-200/70 text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <i className="ri-arrow-left-s-line"></i>
                </button>
                <button
                  type="button"
                  onClick={() => setPage(Math.min(totalPages, safePage + 1))}
                  disabled={safePage === totalPages}
                  className="w-8 h-8 flex items-center justify-center rounded-md border border-background-200/70 text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <i className="ri-arrow-right-s-line"></i>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}