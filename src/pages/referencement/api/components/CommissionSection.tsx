import { useCallback, useEffect, useState } from 'react';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import {
  fetchPartnerCommissions,
  partnershipSummary,
  type PartnerCommissions,
} from '@/lib/referencement';

function money(value: number, currency: string): string {
  const amount = Number(value) || 0;
  return `${amount.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${currency}`;
}

export default function CommissionSection() {
  const { site } = useReferencementSite();
  const [data, setData] = useState<PartnerCommissions | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!site?.api_key) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      setData(await fetchPartnerCommissions(site.api_key));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Récapitulatif indisponible.');
    } finally {
      setLoading(false);
    }
  }, [site?.api_key]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!site) return null;

  const currency = data?.currency || site.default_currency || 'MAD';
  const app = data?.app;
  const appCurrency = app?.currency || currency;
  const appCommission = Number(app?.total_commission || 0);
  const appCount = Number(app?.order_count || 0);
  const commissionDueValue = Number(data?.total_commission || 0);

  return (
    <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-9 h-9 rounded-md bg-primary-100 flex items-center justify-center flex-shrink-0">
            <i className="ri-percent-line text-primary-700 text-base"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground-950">Commissions dues à Zifek</h3>
            <p className="text-xs text-foreground-600 mt-1">
              Montant cumulé de vos commandes reçues via Zifek et commission correspondante. Les ventes
              passées dans l’application mobile sont commissionnées dans tous les modes.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 h-9 px-3 box-border rounded-full border border-background-200/70 text-foreground-700 text-[11px] font-semibold whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex-shrink-0"
        >
          <i className={loading ? 'ri-loader-4-line animate-spin' : 'ri-refresh-line'}></i>
          Actualiser
        </button>
      </div>

      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg bg-background-100 p-3 min-w-0">
          <p className="text-[11px] text-foreground-500">Commandes reçues</p>
          <p className="text-lg font-heading font-bold text-foreground-950 mt-0.5">
            {data?.order_count ?? 0}
          </p>
        </div>
        <div className="rounded-lg bg-background-100 p-3 min-w-0">
          <p className="text-[11px] text-foreground-500">Montant cumulé</p>
          <p className="text-lg font-heading font-bold text-foreground-950 mt-0.5 truncate">
            {money(data?.total_amount ?? 0, currency)}
          </p>
        </div>
        <div className="rounded-lg bg-secondary-100 p-3 min-w-0">
          <p className="text-[11px] text-secondary-900">
            <i className="ri-smartphone-line mr-1"></i>
            Application ({appCount})
          </p>
          <p className="text-lg font-heading font-bold text-foreground-950 mt-0.5 truncate">
            {money(appCommission, appCurrency)}
          </p>
          <p className="text-[10px] text-secondary-900 mt-0.5 truncate">
            {app?.commission_percent ? `${app.commission_percent} % sur ${money(app.total_amount || 0, appCurrency)}` : 'Aucune vente app'}
          </p>
        </div>
        <div className={`rounded-lg p-3 min-w-0 ${commissionDueValue > 0 ? 'bg-accent-100' : 'bg-background-100'}`}>
          <p className={`text-[11px] ${commissionDueValue > 0 ? 'text-accent-900' : 'text-foreground-500'}`}>
            Total dû (site + app)
          </p>
          <p className="text-lg font-heading font-bold text-foreground-950 mt-0.5 truncate">
            {money(commissionDueValue, currency)}
          </p>
        </div>
      </div>

      <p className="mt-3 text-[11px] text-foreground-600 rounded-lg bg-background-100 px-3 py-2">
        <i className="ri-information-line mr-1"></i>
        {partnershipSummary(site)}
        {data?.note ? ` · ${data.note}` : ''}
      </p>

      {app && app.latest.length > 0 && (
        <div className="mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-foreground-500">
            Dernières ventes via l’application
          </p>
          <div className="mt-2 space-y-1.5">
            {app.latest.slice(0, 8).map((row) => (
              <div
                key={`${row.source_type}-${row.source_id}`}
                className="flex items-center justify-between gap-3 rounded-md border border-background-200/70 px-3 py-2 min-w-0"
              >
                <div className="min-w-0">
                  <p className="text-xs font-medium text-foreground-900 truncate">
                    {row.source_type === 'reservation' ? 'Réservation' : 'Commande'} #{row.source_id}
                    <span className="ml-1.5 text-[10px] font-normal text-foreground-400">
                      {new Date(row.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}
                    </span>
                  </p>
                  <p className="text-[11px] text-foreground-500">
                    {money(row.amount, row.currency)} · {Number(row.percent || 0).toLocaleString('fr-FR')} %
                  </p>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap bg-accent-100 text-accent-900">
                  {money(row.commission, row.currency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-8 flex items-center justify-center text-foreground-400">
          <i className="ri-loader-4-line animate-spin text-xl"></i>
        </div>
      ) : error ? (
        <p className="mt-3 text-[11px] text-red-700">{error}</p>
      ) : data && data.orders.length > 0 ? (
        <div className="mt-3 space-y-2">
          {data.orders.slice(0, 20).map((order) => (
            <div
              key={`${order.event_id}-${order.reference}`}
              className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border border-background-200/70 px-3 py-2.5 min-w-0"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground-900 truncate">
                  {order.title || `Commande ${order.reference}`}
                </p>
                <p className="text-[11px] text-foreground-500">
                  <i className="ri-calendar-line mr-1"></i>
                  {new Date(order.created_at).toLocaleDateString('fr-FR', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                  {order.status ? ` · ${order.status}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3 flex-shrink-0">
                <span className="text-xs font-semibold text-foreground-800 whitespace-nowrap">
                  {money(order.amount, order.currency || currency)}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                    order.commission > 0
                      ? 'bg-accent-100 text-accent-900'
                      : 'bg-background-100 text-foreground-600'
                  }`}
                >
                  {order.commission > 0 ? `+${money(order.commission, order.currency || currency)}` : 'Inclus'}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-[11px] text-foreground-500">
          Aucune commande reçue pour l’instant. Dès qu’un client commande depuis le chat IA, la commande et
          sa commission apparaissent ici.
        </p>
      )}
    </section>
  );
}