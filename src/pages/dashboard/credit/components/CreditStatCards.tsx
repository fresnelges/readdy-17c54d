import { formatMoney, type CreditStats } from '@/lib/credit';

interface Props {
  stats: CreditStats;
  currency: string;
}

export default function CreditStatCards({ stats, currency }: Props) {
  const cards = [
    { key: 'outstanding', label: 'Crédit total en cours', value: formatMoney(stats.totalOutstanding, currency), icon: 'ri-hand-coin-line', cls: 'bg-primary-100 text-primary-700' },
    { key: 'customers', label: 'Clients avec crédit', value: String(stats.customersWithCredit), icon: 'ri-group-line', cls: 'bg-secondary-100 text-secondary-700' },
    { key: 'credits', label: 'Crédits ce mois', value: formatMoney(stats.creditsThisMonth, currency), icon: 'ri-arrow-down-line', cls: 'bg-accent-100 text-accent-700' },
    { key: 'payments', label: 'Paiements reçus ce mois', value: formatMoney(stats.paymentsThisMonth, currency), icon: 'ri-arrow-up-line', cls: 'bg-accent-100 text-accent-700' },
    { key: 'attention', label: 'Clients à surveiller', value: String(stats.needingAttention), icon: 'ri-alert-line', cls: 'bg-secondary-100 text-secondary-700' },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4">
      {cards.map((c) => (
        <div key={c.key} className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
          <div className={`w-9 h-9 rounded-lg ${c.cls} flex items-center justify-center mb-3`}>
            <i className={`${c.icon} text-lg`}></i>
          </div>
          <div className="text-lg md:text-xl font-bold font-heading text-foreground-950 break-words">{c.value}</div>
          <div className="text-xs text-foreground-500 mt-0.5">{c.label}</div>
        </div>
      ))}
    </div>
  );
}