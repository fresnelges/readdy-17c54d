/**
 * CurrencySwitcher — sélecteur de devise d'affichage.
 * Permet au visiteur de voir l'équivalence des prix dans SA monnaie.
 * Peut être utilisé partout : navbar du site marchand, page d'accueil, dashboard.
 */
import { useEffect, useRef, useState } from 'react';
import {
  CURRENCIES,
  currencyInfo,
  getDisplayCurrency,
  setDisplayCurrency,
  type Currency,
} from '@/lib/currency';

interface Props {
  /** Devise de référence du marchand (affichée comme option « natif »). */
  nativeCurrency?: string;
  compact?: boolean;
  dark?: boolean;
  className?: string;
}

export default function CurrencySwitcher({
  nativeCurrency = 'MAD',
  compact = false,
  dark = false,
  className = '',
}: Props) {
  const [current, setCurrent] = useState(getDisplayCurrency() || nativeCurrency);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: Event) => {
      const code = (e as CustomEvent<{ currency?: string }>).detail?.currency;
      if (code) setCurrent(code);
    };
    window.addEventListener('zifek-currency-changed', handler);
    return () => window.removeEventListener('zifek-currency-changed', handler);
  }, []);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  // Liste : devise du marchand en tête, puis les devises courantes.
  const nativeInfo = currencyInfo(nativeCurrency);
  const others = CURRENCIES.filter((c) => c.code !== nativeCurrency);
  const list: Currency[] = [nativeInfo, ...others].slice(0, 20);

  const select = (code: string) => {
    setCurrent(code);
    setDisplayCurrency(code);
    setOpen(false);
  };

  const shown = currencyInfo(current);

  return (
    <div className={`relative ${className}`} ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${
          dark
            ? 'text-white/70 hover:text-white hover:bg-white/10'
            : 'text-foreground-600 hover:text-foreground-900 hover:bg-background-100 border border-background-200/70'
        }`}
        title="Changer de devise"
      >
        <i className="ri-money-dollar-circle-line text-base leading-none"></i>
        {!compact && <span>{shown.code}</span>}
        {compact && <span className="text-xs">{shown.code}</span>}
        <i className={`ri-arrow-down-s-line text-xs transition-transform ${open ? 'rotate-180' : ''}`}></i>
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1.5 min-w-[220px] max-h-[320px] overflow-y-auto bg-background-50 border border-background-200/70 rounded-lg shadow-lg py-1 z-50">
          {list.map((c) => (
            <button
              key={c.code}
              onClick={() => select(c.code)}
              className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm text-left transition-colors cursor-pointer ${
                c.code === current
                  ? 'bg-primary-50 text-primary-700 font-semibold'
                  : 'text-foreground-700 hover:bg-background-100'
              }`}
            >
              <span className="text-base">{c.flag}</span>
              <span className="truncate">{c.code}</span>
              <span className="text-xs text-foreground-400 truncate">{c.label}</span>
              {c.code === current && <i className="ri-check-line ml-auto text-primary-500 text-sm"></i>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}