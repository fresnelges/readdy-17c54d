import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatMoney, type CreditCustomer } from '@/lib/credit';

interface Props {
  customers: CreditCustomer[];
  balances: Record<number, number>;
  currency: string;
  search: string;
  onNewCredit: (c: CreditCustomer) => void;
  onPayment: (c: CreditCustomer) => void;
  onQr: (c: CreditCustomer) => void;
  onAddCustomer: () => void;
}

export default function CarnetView({
  customers, balances, currency, search, onNewCredit, onPayment, onQr, onAddCustomer,
}: Props) {
  const { t } = useTranslation();
  const query = search.trim().toLowerCase();
  const nameOf = (c: CreditCustomer) => c.full_name || 'Client';
  const filtered = customers.filter((c) => !query || nameOf(c).toLowerCase().includes(query) || (c.phone || '').includes(query));
  const withCredit = filtered.filter((c) => (balances[c.id] || 0) > 0);
  const sorted = [...withCredit.sort((a, b) => (balances[b.id] || 0) - (balances[a.id] || 0)), ...filtered.filter((c) => (balances[c.id] || 0) <= 0)];

  if (customers.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 bg-background-50 border border-background-200/70 rounded-lg text-center px-6">
        <div className="w-16 h-16 rounded-full bg-primary-100 flex items-center justify-center mb-4">
          <i className="ri-book-2-line text-2xl text-primary-600"></i>
        </div>
        <h3 className="text-lg font-semibold text-foreground-800 mb-1">{t('crf.ledger_empty_title', { defaultValue: 'Votre carnet est vide' })}</h3>
        <p className="text-sm text-foreground-500 mb-5 max-w-sm">
          {t('crf.ledger_empty_desc', { defaultValue: 'Ajoutez un client puis enregistrez un crédit en quelques secondes — comme sur un carnet, mais sans le papier.' })}
        </p>
        <button
          onClick={onAddCustomer}
          className="px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer flex items-center gap-2"
        >
          <i className="ri-user-add-line"></i>{t('crf.add_customer', { defaultValue: 'Ajouter un client' })}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-semibold text-foreground-500 uppercase tracking-wider">{t('credit.carnet', { defaultValue: 'Carnet' })} — {filtered.length} {t('crf.col_client', { defaultValue: 'client' })}</span>
      </div>

      <div className="bg-background-50 border border-background-200/70 rounded-lg divide-y divide-background-200/70 overflow-hidden">
        {sorted.length === 0 && (
          <div className="py-12 text-center">
            <i className="ri-search-eye-line text-2xl text-foreground-300"></i>
            <p className="mt-2 text-sm text-foreground-500">{t('crf.no_client_found', { defaultValue: 'Aucun client trouvé' })}</p>
          </div>
        )}
        {sorted.map((c) => {
          const bal = balances[c.id] || 0;
          const overLimit = c.credit_limit != null && c.credit_limit > 0 && bal >= c.credit_limit;
          return (
            <div key={c.id} className="flex items-center gap-3 px-3 md:px-4 py-3 hover:bg-background-50/60 transition-colors">
              <Link to={`/dashboard/credit/customer/${c.id}`} className="flex items-center gap-3 min-w-0 flex-1 no-underline">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0 text-sm font-bold ${bal > 0 ? 'bg-primary-100 text-primary-700' : 'bg-accent-100 text-accent-700'}`}>
                  {nameOf(c).charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-foreground-900 truncate">{nameOf(c)}</span>
                    {overLimit && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-secondary-100 text-secondary-700 flex-shrink-0">
                        <i className="ri-alert-line text-[10px]"></i>{t('crf.limit_badge', { defaultValue: 'Plafond' })}
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-foreground-400 truncate">
                    {c.phone || t('crf.no_phone', { defaultValue: 'Sans téléphone' })}
                  </div>
                </div>
                <div className="text-right flex-shrink-0">
                  <div className={`text-sm font-bold ${bal > 0 ? 'text-primary-700' : 'text-accent-600'}`}>
                    {formatMoney(bal, currency)}
                  </div>
                  <div className="text-[10px] text-foreground-400">{bal > 0 ? t('crf.to_pay', { defaultValue: 'à payer' }) : t('crf.up_to_date', { defaultValue: 'à jour' })}</div>
                </div>
              </Link>
              <div className="flex items-center gap-1 flex-shrink-0">
                <button
                  onClick={() => onNewCredit(c)}
                  title={t('crf.tooltip_add_credit', { defaultValue: 'Ajouter un crédit' })}
                  className="w-8 h-8 rounded-full bg-primary-50 text-primary-700 flex items-center justify-center hover:bg-primary-100 transition-colors cursor-pointer"
                >
                  <i className="ri-add-line"></i>
                </button>
                <button
                  onClick={() => onPayment(c)}
                  title={t('crf.tooltip_payment', { defaultValue: 'Enregistrer un paiement' })}
                  className="w-8 h-8 rounded-full bg-accent-50 text-accent-700 flex items-center justify-center hover:bg-accent-100 transition-colors cursor-pointer"
                >
                  <i className="ri-hand-coin-line"></i>
                </button>
                <button
                  onClick={() => onQr(c)}
                  title={t('crf.qr_client', { defaultValue: 'QR client' })}
                  className="hidden sm:flex w-8 h-8 rounded-full bg-background-100 text-foreground-600 items-center justify-center hover:bg-background-200/70 transition-colors cursor-pointer"
                >
                  <i className="ri-qr-code-line"></i>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}