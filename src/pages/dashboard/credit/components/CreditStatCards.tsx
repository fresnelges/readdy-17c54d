import { useTranslation } from 'react-i18next';
import { formatMoney, type CreditStats } from '@/lib/credit';

interface Props {
  stats: CreditStats;
  currency: string;
}

export default function CreditStatCards({ stats, currency }: Props) {
  const { t } = useTranslation();
  const cards = [
    { key: 'outstanding', labelKey: 'crf.stat_outstanding', value: formatMoney(stats.totalOutstanding, currency), icon: 'ri-hand-coin-line', cls: 'bg-primary-100 text-primary-700' },
    { key: 'customers', labelKey: 'crf.stat_with_credit', value: String(stats.customersWithCredit), icon: 'ri-group-line', cls: 'bg-secondary-100 text-secondary-700' },
    { key: 'credits', labelKey: 'crf.stat_credits_month', value: formatMoney(stats.creditsThisMonth, currency), icon: 'ri-arrow-down-line', cls: 'bg-accent-100 text-accent-700' },
    { key: 'payments', labelKey: 'crf.stat_payments_month', value: formatMoney(stats.paymentsThisMonth, currency), icon: 'ri-arrow-up-line', cls: 'bg-accent-100 text-accent-700' },
    { key: 'deposits', labelKey: 'crf.stat_deposits', value: formatMoney(stats.totalDeposits, currency), icon: 'ri-wallet-3-line', cls: 'bg-secondary-100 text-secondary-700' },
    { key: 'attention', labelKey: 'crf.stat_attention', value: String(stats.needingAttention), icon: 'ri-alert-line', cls: 'bg-secondary-100 text-secondary-700' },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 md:gap-4">
      {cards.map((c) => (
        <div key={c.key} className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
          <div className={`w-9 h-9 rounded-lg ${c.cls} flex items-center justify-center mb-3`}>
            <i className={`${c.icon} text-lg`}></i>
          </div>
          <div className="text-lg md:text-xl font-bold font-heading text-foreground-950 break-words">{c.value}</div>
          <div className="text-xs text-foreground-500 mt-0.5">{t(c.labelKey, { defaultValue: c.labelKey })}</div>
        </div>
      ))}
    </div>
  );
}