import { MONTHS_FR, periodKey } from '@/lib/assocContributions';

interface ContributionControlsProps {
  year: number;
  years: number[];
  onYearChange: (year: number) => void;
  monthIndex: number;
  onMonthChange: (index: number) => void;
  monthTotals: Record<string, number>;
  currency: string;
  defaultAmount: string;
  onDefaultChange: (value: string) => void;
  onSaveDefault: () => void;
  savingDefault: boolean;
  onApplyAll: () => void;
  onMarkAllPaid: () => void;
  onGenerateYear: () => void;
  generating: boolean;
}

// Bandeau de pilotage : période, montant par défaut, génération annuelle.
export default function ContributionControls({
  year,
  years,
  onYearChange,
  monthIndex,
  onMonthChange,
  monthTotals,
  currency,
  defaultAmount,
  onDefaultChange,
  onSaveDefault,
  savingDefault,
  onApplyAll,
  onMarkAllPaid,
  onGenerateYear,
  generating,
}: ContributionControlsProps) {
  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 mb-4">
      <div className="flex flex-wrap items-center gap-2 justify-between mb-3">
        <div className="flex items-center gap-2">
          <i className="ri-calendar-line text-primary-600"></i>
          <span className="text-sm font-semibold text-foreground-900">Période</span>
          <select
            value={year}
            onChange={(e) => onYearChange(Number(e.target.value))}
            className="px-2.5 py-1.5 rounded-md bg-background-100 border border-background-200/70 text-xs font-semibold text-foreground-800 cursor-pointer focus:outline-none"
          >
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <input
              type="number"
              min={0}
              value={defaultAmount}
              onChange={(e) => onDefaultChange(e.target.value)}
              placeholder={`Cotisation par défaut (${currency})`}
              className="w-56 h-9 px-3 box-border rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
            />
          </div>
          <button
            type="button"
            onClick={onSaveDefault}
            disabled={savingDefault}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 transition-colors cursor-pointer"
            title="Mémoriser ce montant pour les prochains mois et pour la génération annuelle"
          >
            <i className={savingDefault ? 'ri-loader-4-line animate-spin' : 'ri-save-line'}></i>
            Enregistrer le défaut
          </button>
          <button
            type="button"
            onClick={onApplyAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer"
          >
            <i className="ri-price-tag-3-line"></i>Appliquer au mois
          </button>
          <button
            type="button"
            onClick={onMarkAllPaid}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-accent-600 transition-colors cursor-pointer"
          >
            <i className="ri-check-double-line"></i>Tout reçu
          </button>
          <button
            type="button"
            onClick={onGenerateYear}
            disabled={generating}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-foreground-800 disabled:opacity-60 transition-colors cursor-pointer"
            title="Crée les cotisations des 12 mois de l’année pour tous les membres actifs"
          >
            <i className={generating ? 'ri-loader-4-line animate-spin' : 'ri-magic-line'}></i>
            Générer l’année {year}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-1.5">
        {MONTHS_FR.map((month, index) => {
          const key = periodKey(year, index);
          const monthTotal = monthTotals[key] || 0;
          return (
            <button
              key={month}
              type="button"
              onClick={() => onMonthChange(index)}
              className={`relative px-2.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                monthIndex === index
                  ? 'bg-primary-500 text-background-50'
                  : 'bg-background-100 text-foreground-700 hover:bg-background-200/70'
              }`}
            >
              {month}
              {monthTotal > 0 && (
                <span
                  className={`block text-[10px] font-normal mt-0.5 ${
                    monthIndex === index ? 'text-background-50/80' : 'text-foreground-400'
                  }`}
                >
                  {monthTotal.toLocaleString('fr-FR')} {currency}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}