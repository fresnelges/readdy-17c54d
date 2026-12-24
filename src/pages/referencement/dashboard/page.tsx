import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import {
  countSearchLogs,
  eventLabel,
  fetchPartnerCommissions,
  listCatalog,
  listEvents,
  STATUS_LABELS,
  VERIFICATION_STEPS,
  type CatalogItem,
  type PartnerCommissions,
  type ReferencementEvent,
} from '@/lib/referencement';

export default function ReferencementDashboardPage() {
  const { site } = useReferencementSite();
  const [items, setItems] = useState<CatalogItem[]>([]);
  const [events, setEvents] = useState<ReferencementEvent[]>([]);
  const [searches, setSearches] = useState(0);
  const [commissions, setCommissions] = useState<PartnerCommissions | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!site) return;
    let alive = true;
    setLoading(true);
    Promise.all([
      listCatalog(site.id),
      listEvents(site.id, 25),
      countSearchLogs(site.id),
    ])
      .then(([catalog, evts, count]) => {
        if (!alive) return;
        setItems(catalog);
        setEvents(evts);
        setSearches(count);
      })
      .catch(() => {
        if (!alive) return;
        setItems([]);
        setEvents([]);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => { alive = false; };
  }, [site]);

  // Récapitulatif réel des commissions dues (lu depuis la passerelle partenaire).
  useEffect(() => {
    if (!site?.api_key) {
      setCommissions(null);
      return;
    }
    let alive = true;
    fetchPartnerCommissions(site.api_key)
      .then((data) => { if (alive) setCommissions(data); })
      .catch(() => { if (alive) setCommissions(null); });
    return () => { alive = false; };
  }, [site?.api_key]);

  const impressions = useMemo(
    () => events.filter((e) => e.event_type === 'search_impression').length,
    [events],
  );
  const clicks = useMemo(() => events.filter((e) => e.event_type === 'click').length, [events]);
  const orders = useMemo(
    () => events.filter((e) => e.event_type.startsWith('order_') || e.event_type.startsWith('reservation_')).length,
    [events],
  );
  const drafts = useMemo(
    () => items.filter((item) => String(item.source_resource || '').startsWith('draft:')).length,
    [items],
  );

  if (!site) return null;

  const status = STATUS_LABELS[site.status];
  const verified = site.status === 'verified';
  const step = Math.max(0, Math.min(site.verification_step, VERIFICATION_STEPS.length - 1));
  const commissionCurrency = commissions?.currency || site.default_currency || 'MAD';
  const appCommissions = commissions?.app;
  const appCommissionCurrency = appCommissions?.currency || commissionCurrency;
  const appCommissionTotal = Number(appCommissions?.total_commission || 0);
  const appCommissionCount = Number(appCommissions?.order_count || 0);
  const commissionDue = Number(commissions?.total_commission || 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-heading font-bold text-foreground-950">
            Tableau de bord
          </h1>
          <p className="text-sm text-foreground-600 mt-1">
            {verified
              ? 'Votre site est vérifié : vos fiches peuvent apparaître dans l’assistant IA.'
              : 'Vos fiches ne seront pas référencées tant que la vérification n’est pas terminée.'}
          </p>
        </div>
        <Link
          to="/referencement/parametres"
          className="inline-flex items-center justify-center gap-2 h-10 px-5 rounded-full bg-primary-500 text-white text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors"
        >
          <i className={verified ? 'ri-settings-3-line' : 'ri-shield-check-line'}></i>
          {verified ? 'Gérer mon site' : 'Continuer la vérification'}
        </Link>
      </div>

      {/* Badge commissions dues */}
      <div className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${commissionDue > 0 ? 'bg-accent-100 border-accent-200' : 'bg-background-100 border-background-200/70'}`}>
        <div className="flex items-start gap-3 min-w-0">
          <span className={`w-9 h-9 rounded-md flex items-center justify-center flex-shrink-0 ${commissionDue > 0 ? 'bg-background-50' : 'bg-background-50'}`}>
            <i className="ri-percent-line text-foreground-800 text-base"></i>
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-foreground-950 flex items-center gap-2">
              Commissions dues à Zifek
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${commissionDue > 0 ? 'bg-accent-500 text-background-50' : 'bg-secondary-100 text-secondary-900'}`}>
                <i className={commissionDue > 0 ? 'ri-alert-line' : 'ri-checkbox-circle-line'}></i>
                {commissions?.partnership_mode === 'percentage' ? `${commissions.commission_percent} %` : 'Par lead'}
              </span>
            </p>
            <p className="text-xs text-foreground-600 mt-0.5">
              {commissions
                ? `${commissions.order_count} commande(s) partenaire · montant cumulé ${Number(commissions.total_amount || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${commissionCurrency}`
                : 'Récapitulatif indisponible pour le moment.'}
            </p>
            <p className="text-[11px] text-foreground-500 mt-1">
              <i className="ri-smartphone-line mr-1"></i>
              Application : {appCommissionCount} commande(s) ·{' '}
              <span className="font-semibold text-foreground-800">
                {Number(appCommissionTotal || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} {appCommissionCurrency}
              </span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0 sm:text-right">
          <div>
            <p className="text-[11px] text-foreground-500">Total dû (site + app)</p>
            <p className="text-lg font-heading font-bold text-foreground-950 whitespace-nowrap">
              {Number(commissionDue || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} {commissionCurrency}
            </p>
          </div>
          <Link
            to="/referencement/api"
            className="inline-flex items-center gap-1.5 h-9 px-3 box-border rounded-full bg-background-50 border border-background-200/70 text-foreground-700 text-[11px] font-semibold whitespace-nowrap hover:bg-background-100 transition-colors"
          >
            Détail
            <i className="ri-arrow-right-line"></i>
          </Link>
        </div>
      </div>

      {/* Statut & progression */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-background-100/70 border border-background-200/60 rounded-lg p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-foreground-500">Statut du référencement</p>
              <p className="mt-1 flex items-center gap-2 text-base font-semibold text-foreground-950">
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${status.tone}`}>
                  <i className={`${status.icon} text-xs`}></i>
                  {status.label}
                </span>
                {verified && <i className="ri-verified-badge-fill text-primary-500"></i>}
              </p>
              <p className="text-xs text-foreground-600 mt-2">
                {site.site_url} · {site.type_label || 'Type non précisé'}
              </p>
            </div>
            <span className="w-11 h-11 rounded-lg bg-background-50 flex items-center justify-center flex-shrink-0">
              <i className="ri-global-line text-primary-700 text-lg"></i>
            </span>
          </div>

          <ol className="mt-5 space-y-2.5">
            {VERIFICATION_STEPS.map((label, index) => {
              const done = index < step;
              const current = index === step && !verified;
              return (
                <li key={label} className="flex items-start gap-2.5">
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 text-[10px] ${
                      done
                        ? 'bg-primary-500 text-white'
                        : current
                          ? 'bg-accent-500 text-white'
                          : 'bg-background-200 text-foreground-500'
                    }`}
                  >
                    {done ? <i className="ri-check-line"></i> : index + 1}
                  </span>
                  <span className={`text-xs ${done || current ? 'text-foreground-800' : 'text-foreground-500'}`}>
                    {label}
                  </span>
                </li>
              );
            })}
          </ol>

          {site.rejection_reason && (
            <p className="mt-4 text-xs text-red-700 bg-red-50 border border-red-100 rounded-md p-2.5">
              <i className="ri-error-warning-line mr-1"></i>
              {site.rejection_reason}
            </p>
          )}
        </div>

        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
          <p className="text-xs text-foreground-500">Catalogue référencé</p>
          <p className="text-3xl font-heading font-bold text-foreground-950 mt-1">{items.length}</p>
          <p className="text-xs text-foreground-500 mt-1">fiche(s) reçue(s) par Zifek</p>
          <div className="mt-4 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-foreground-600">Actives</span>
              <span className="font-semibold text-foreground-900">{items.filter((i) => i.active).length}</span>
            </div>
            {drafts > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-foreground-600">Brouillons (non publiés)</span>
                <span className="font-semibold text-accent-800">{drafts}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-foreground-600">Recherches IA</span>
              <span className="font-semibold text-foreground-900">{searches}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-foreground-600">Affichages</span>
              <span className="font-semibold text-foreground-900">{impressions}</span>
            </div>
          </div>
          <Link
            to="/referencement/api"
            className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:text-primary-800"
          >
            Brancher mon site (tables et page API)
            <i className="ri-arrow-right-line"></i>
          </Link>
        </div>
      </div>

      {/* KPI secondaires */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Clics vers mon site', value: clicks, icon: 'ri-cursor-line' },
          { label: 'Commandes & réservations', value: orders, icon: 'ri-shopping-bag-3-line' },
          { label: 'Recherches IA', value: searches, icon: 'ri-search-line' },
          { label: 'Fiches actives', value: items.filter((i) => i.active).length, icon: 'ri-price-tag-3-line' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <span className="w-8 h-8 rounded-md bg-background-100 flex items-center justify-center mb-2">
              <i className={`${kpi.icon} text-foreground-600 text-sm`}></i>
            </span>
            <p className="text-lg font-heading font-bold text-foreground-950">{kpi.value}</p>
            <p className="text-[11px] text-foreground-500">{kpi.label}</p>
          </div>
        ))}
      </div>

      {/* Activité récente */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg">
        <div className="px-5 py-4 border-b border-background-200/60 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground-900">Activité reçue de Zifek</h2>
          <Link to="/referencement/commandes" className="text-xs text-primary-700 hover:text-primary-800 font-medium">
            Tout voir
          </Link>
        </div>
        {loading ? (
          <div className="py-10 flex items-center justify-center text-foreground-400">
            <i className="ri-loader-4-line animate-spin text-xl"></i>
          </div>
        ) : events.length === 0 ? (
          <div className="py-10 px-5 text-center">
            <p className="text-sm text-foreground-600">Aucune activité pour le moment.</p>
            <p className="text-xs text-foreground-400 mt-1">
              Les affichages, clics et mots-clés apparaîtront ici dès qu’une recherche IA touchera vos fiches.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-background-200/60">
            {events.slice(0, 8).map((event) => (
              <li key={event.id} className="px-5 py-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-foreground-800 font-medium">{eventLabel(event.event_type)}</p>
                  <p className="text-[11px] text-foreground-500 truncate">
                    {String(event.payload?.query || event.payload?.title || event.payload?.order_ref || '—')}
                  </p>
                </div>
                <span className="text-[11px] text-foreground-400 whitespace-nowrap">
                  {new Date(event.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}