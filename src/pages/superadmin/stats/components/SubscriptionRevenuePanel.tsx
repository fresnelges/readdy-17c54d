import type { SubscriptionKpis } from '@/hooks/useSuperStats';
import KpiCard from './KpiCard';

interface SubscriptionRevenuePanelProps {
  data: SubscriptionKpis;
  loading: boolean;
}

function money(value: number): string {
  return `${value.toLocaleString('fr-FR', { maximumFractionDigits: 0 })} DH`;
}

/**
 * Revenus d'abonnement — calcul direct et vérifiable.
 *
 * Un abonnement coûte 300 MAD par an. Le revenu annuel est donc
 * « nombre d'abonnements payés × 300 », et le MRR vaut ce revenu annuel
 * divisé par 12. Aucune conversion de devise ne vient fausser le résultat.
 */
export default function SubscriptionRevenuePanel({ data, loading }: SubscriptionRevenuePanelProps) {
  const total = data.payingAccounts + data.trialAccounts;
  const payingRate = total > 0 ? (data.payingAccounts / total) * 100 : 0;
  const annualPrice = data.annualPriceMad || 300;

  if (loading) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 mb-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[74px] rounded-lg bg-background-100 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <section className="mb-4">
      <div className="flex items-center gap-2 mb-2 flex-wrap">
        <span className="w-5 h-5 rounded-md bg-accent-100 text-accent-700 flex items-center justify-center">
          <i className="ri-refund-2-line text-[11px]"></i>
        </span>
        <h3 className="text-sm font-bold font-heading text-foreground-950">Revenus d&apos;abonnement</h3>
        <span className="text-[11px] text-foreground-400">
          {annualPrice} DH / an par abonnement · revenu annuel = abonnements payés × {annualPrice} DH
        </span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
        <KpiCard
          icon="ri-user-star-line"
          label="Comptes payants"
          value={data.payingAccounts.toLocaleString('fr-FR')}
          iconClass="bg-accent-100 text-accent-700"
          sub={`${payingRate.toFixed(0)} % des comptes marchands`}
        />
        <KpiCard
          icon="ri-wallet-3-line"
          label="Revenu annuel encaissé"
          value={money(data.annualMad)}
          iconClass="bg-primary-100 text-primary-700"
          sub={`${data.payingAccounts} × ${annualPrice} DH`}
        />
        <KpiCard
          icon="ri-money-dollar-circle-line"
          label="MRR (revenu récurrent mensuel)"
          value={money(data.mrrMad)}
          iconClass="bg-secondary-100 text-secondary-700"
          sub="Revenu annuel ÷ 12 mois"
        />
        <KpiCard
          icon="ri-hourglass-line"
          label="Comptes en période d'essai"
          value={data.trialAccounts.toLocaleString('fr-FR')}
          iconClass="bg-secondary-100 text-secondary-700"
          sub={`${data.trialRate.toFixed(0)} % à convertir`}
        />
        <KpiCard
          icon="ri-exchange-dollar-line"
          label="Devises facturées"
          value={data.payingCurrencies.length > 0 ? data.payingCurrencies.join(' · ') : '—'}
          iconClass="bg-background-200/70 text-foreground-700"
          sub="Information seulement"
        />
        <KpiCard
          icon="ri-percent-line"
          label="Taux de conversion payant"
          value={`${payingRate.toFixed(0)} %`}
          iconClass="bg-accent-100 text-accent-700"
          sub="Payants / comptes marchands"
        />
      </div>
    </section>
  );
}