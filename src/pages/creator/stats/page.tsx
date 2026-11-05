import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  computeCreatorStats,
  fetchCreatorCollaborations,
  fetchCreatorEvents,
  fetchCreatorLinks,
  collabStatusMeta,
  type CreatorCollaboration,
  type CreatorLink,
  type CreatorLinkEvent,
} from '@/lib/creator';

const DAY_LABELS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

export default function CreatorStatsPage() {
  const { user } = useAuth();
  const currency = user?.monaie || 'MAD';
  const [links, setLinks] = useState<CreatorLink[]>([]);
  const [events, setEvents] = useState<CreatorLinkEvent[]>([]);
  const [collabs, setCollabs] = useState<CreatorCollaboration[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const [l, e, c] = await Promise.all([
        fetchCreatorLinks(user.id),
        fetchCreatorEvents(user.id, 300),
        fetchCreatorCollaborations(user.id),
      ]);
      setLinks(l);
      setEvents(e);
      setCollabs(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les statistiques.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => computeCreatorStats(links, events, collabs), [links, events, collabs]);

  const week = useMemo(() => {
    const days: Array<{ label: string; clicks: number; sales: number }> = [];
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const next = new Date(d);
      next.setDate(next.getDate() + 1);
      const rows = events.filter((e) => {
        const at = e.created_at ? new Date(e.created_at) : null;
        return at && at >= d && at < next;
      });
      days.push({
        label: DAY_LABELS[d.getDay()],
        clicks: rows.filter((r) => String(r.kind) === 'click').length,
        sales: rows.filter((r) => String(r.kind) === 'sale').length,
      });
    }
    return days;
  }, [events]);

  const maxClicks = Math.max(1, ...week.map((d) => d.clicks));

  const topLinks = useMemo(
    () => [...links].sort((a, b) => Number(b.clicks || 0) - Number(a.clicks || 0)).slice(0, 5),
    [links],
  );

  const byStatus = useMemo(() => {
    const map = new Map<string, number>();
    collabs.forEach((c) => {
      const key = String(c.status || 'en_attente');
      map.set(key, (map.get(key) || 0) + 1);
    });
    return Array.from(map.entries());
  }, [collabs]);

  const kpis = [
    { icon: 'ri-checkbox-circle-line', label: 'Missions réalisées', value: String(stats.missionsDone), tone: 'bg-accent-100 text-accent-700' },
    { icon: 'ri-money-dollar-circle-line', label: 'Revenus générés', value: `${stats.revenue.toLocaleString('fr-FR')} ${currency}`, tone: 'bg-primary-100 text-primary-700' },
    { icon: 'ri-cursor-line', label: 'Clics sur les liens', value: stats.clicks.toLocaleString('fr-FR'), tone: 'bg-secondary-100 text-secondary-700' },
    { icon: 'ri-eye-line', label: 'Vues vérifiées', value: stats.verifiedViews.toLocaleString('fr-FR'), tone: 'bg-background-200/70 text-foreground-700' },
    { icon: 'ri-percent-line', label: 'Taux de réussite', value: `${stats.successRate} %`, tone: 'bg-primary-50 text-primary-700' },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950">Creator Analytics</h1>
          <p className="text-sm text-foreground-500 mt-1">Comprends tes performances et ce qui fonctionne vraiment.</p>
        </div>
        <Link
          to="/createur/liens"
          className="inline-flex items-center gap-1.5 px-4 h-10 rounded-full bg-background-100 border border-background-200/70 text-xs font-semibold text-foreground-700 whitespace-nowrap hover:bg-background-200/70 transition-colors w-fit"
        >
          <i className="ri-links-line"></i>Liens & gains
        </Link>
      </div>

      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => void load()} className="underline cursor-pointer whitespace-nowrap">Réessayer</button>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3 mb-6">
        {kpis.map((kpi) => (
          <div key={kpi.label} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <span className={`w-9 h-9 rounded-lg flex items-center justify-center mb-3 ${kpi.tone}`}>
              <i className={kpi.icon}></i>
            </span>
            <p className="text-lg md:text-xl font-bold font-heading text-foreground-950 leading-tight">
              {loading ? <span className="inline-block w-14 h-5 rounded bg-background-200/70 animate-pulse"></span> : kpi.value}
            </p>
            <p className="text-[11px] text-foreground-500 mt-1">{kpi.label}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <div className="lg:col-span-2 bg-background-50 border border-background-200/70 rounded-lg p-5">
          <div className="flex items-center justify-between gap-2 mb-5">
            <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              <i className="ri-bar-chart-2-line text-primary-600"></i>Clics des 7 derniers jours
            </h2>
            <span className="text-[11px] text-foreground-500">{stats.clicks.toLocaleString('fr-FR')} clics au total</span>
          </div>
          <div className="flex items-end justify-between gap-2 h-40">
            {week.map((d, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-2 min-w-0">
                <span className="text-[10px] font-semibold text-foreground-600">{d.clicks}</span>
                <div className="w-full max-w-[42px] rounded-t-md bg-primary-500/85 transition-all" style={{ height: `${Math.max(4, (d.clicks / maxClicks) * 110)}px` }}></div>
                <span className="text-[10px] text-foreground-400">{d.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
          <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2 mb-4">
            <i className="ri-pie-chart-2-line text-accent-600"></i>Campagnes par statut
          </h2>
          {byStatus.length === 0 ? (
            <p className="text-xs text-foreground-500 py-6 text-center">Aucune collaboration enregistrée.</p>
          ) : (
            <ul className="space-y-2.5">
              {byStatus.map(([status, count]) => {
                const meta = collabStatusMeta(status);
                const pct = Math.round((count / collabs.length) * 100);
                return (
                  <li key={status}>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${meta.className}`}>{meta.label}</span>
                      <span className="text-[11px] text-foreground-600">{count} · {pct} %</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-background-100 overflow-hidden">
                      <div className="h-full rounded-full bg-accent-500" style={{ width: `${pct}%` }}></div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
          <div className="flex items-center justify-between px-5 h-12 border-b border-background-200/70">
            <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
              <i className="ri-link-m text-secondary-600"></i>Meilleurs liens
            </h2>
            <Link to="/createur/liens" className="text-xs text-foreground-500 hover:text-foreground-800 whitespace-nowrap cursor-pointer">Gérer</Link>
          </div>
          {topLinks.length === 0 ? (
            <p className="text-xs text-foreground-500 py-8 text-center">Aucun lien de campagne pour le moment.</p>
          ) : (
            <ul className="divide-y divide-background-200/70">
              {topLinks.map((l) => (
                <li key={l.id} className="px-5 py-3 flex items-center gap-3">
                  <span className="w-8 h-8 rounded-md bg-background-100 text-foreground-600 flex items-center justify-center flex-shrink-0">
                    <i className="ri-links-line text-sm"></i>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground-900 truncate">{l.label || l.code}</p>
                    <p className="text-[11px] text-foreground-500 truncate">{l.shop_name || 'Boutique'} · {l.code}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-xs font-bold text-foreground-900">{Number(l.clicks || 0).toLocaleString('fr-FR')} clics</p>
                    <p className="text-[10px] text-foreground-500">{Number(l.orders_count || 0)} cmd · {Number(l.commission_total || 0).toLocaleString('fr-FR')} {currency}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
          <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2 mb-3">
            <i className="ri-information-line text-primary-600"></i>À propos des vues vérifiées
          </h2>
          <p className="text-xs text-foreground-600 leading-relaxed">
            Les vues et interactions vérifiées proviennent des campagnes où l&apos;annonceur valide le lien de publication.
            Elles sont comptabilisées lorsque la validation est disponible ; sinon seuls les clics et commandes attribués
            sont affichés.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-background-100 p-3">
              <p className="text-[11px] text-foreground-500">Commandes attribuées</p>
              <p className="text-lg font-bold font-heading text-foreground-950">{stats.orders}</p>
            </div>
            <div className="rounded-lg bg-background-100 p-3">
              <p className="text-[11px] text-foreground-500">Collaborations actives</p>
              <p className="text-lg font-bold font-heading text-foreground-950">{stats.activeCollaborations}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}