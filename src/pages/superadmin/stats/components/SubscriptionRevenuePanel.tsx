import type { SubscriptionKpis } from '@/hooks/useSuperStats';
import KpiCard from './KpiCard';

interface SubscriptionRevenuePanelProps {
  data: SubscriptionKpis;
  loading: boolean;
}

function money(value: number): string {
  return `${value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MAD`;
}

/**
 * Revenus d'abonnement : comptes payants, comptes en période d'essai et MRR.
 * Un compte est « payant » dès qu'un paiement d'abonnement est marqué payé
 * dans Mes abonnements ; tous les autres comptes marchands sont en essai.
 */
export default function SubscriptionRevenuePanel({ data, loading }: SubscriptionRevenuePanelProps) {
  const total = data.payingAccounts + data.trialAccounts;
  const payingRate = total > 0 ? (data.payingAccounts / total) * 100 : 0;

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-5 md:mb-6">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-[86px] rounded-lg bg-background-100 animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="mb-5 md:mb-6">
      <div className="flex items-center gap-2 mb-2.5">
        <span className="w-6 h-6 rounded-md bg-accent-100 text-accent-700 flex items-center justify-center">
          <i className="ri-refund-2-line text-xs"></i>
        </span>
        <h3 className="text-sm font-bold font-heading text-foreground-950">Revenus d&apos;abonnement</h3>
        <span className="text-[11px] text-foreground-400 hidden sm:inline">
          Basé sur Mes abonnements — un compte non payé est en essai
        </span>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <KpiCard
          icon="ri-user-star-line"
          label="Comptes payants"
          value={data.payingAccounts.toLocaleString('fr-FR')}
          iconClass="bg-accent-100 text-accent-700"
          sub={`${payingRate.toFixed(0)} % des comptes marchands`}
        />
        <KpiCard
          icon="ri-hourglass-line"
          label="Comptes en période d'essai"
          value={data.trialAccounts.toLocaleString('fr-FR')}
          iconClass="bg-secondary-100 text-secondary-700"
          sub={`${data.trialRate.toFixed(0)} % à convertir`}
        />
        <KpiCard
          icon="ri-money-dollar-circle-line"
          label="MRR (revenu récurrent mensuel)"
          value={money(data.mrrMad)}
          iconClass="bg-primary-100 text-primary-700"
          sub="Abonnements actifs normalisés sur 1 mois"
        />
        <KpiCard
          icon="ri-exchange-dollar-line"
          label="Devises facturées"
          value={data.payingCurrencies.length > 0 ? data.payingCurrencies.join(' · ') : '—'}
          iconClass="bg-background-200/70 text-foreground-700"
          sub="Conversion au taux FeexPay"
        />
      </div>
    </div>
  );
}