/**
 * useDisplayCurrency — expose la devise d'affichage choisie par le visiteur
 * et un utilitaire pour calculer l'équivalence des prix.
 */
import { useEffect, useState } from 'react';
import { equivalenceText, getDisplayCurrency, setDisplayCurrency } from '@/lib/currency';

export function useDisplayCurrency(nativeCurrency = 'MAD') {
  const [currency, setCurrencyState] = useState(getDisplayCurrency() || nativeCurrency);

  useEffect(() => {
    const handler = (e: Event) => {
      const code = (e as CustomEvent<{ currency?: string }>).detail?.currency;
      if (code) setCurrencyState(code);
    };
    window.addEventListener('zifek-currency-changed', handler);
    return () => window.removeEventListener('zifek-currency-changed', handler);
  }, []);

  const change = (code: string) => {
    setCurrencyState(code);
    setDisplayCurrency(code);
  };

  /** Équivalence à afficher (null si identique ou non convertible). */
  const equivalence = (amount: number, from = nativeCurrency): string | null =>
    equivalenceText(amount, from, currency);

  return { currency, change, equivalence, isForeign: currency !== nativeCurrency };
}

export default useDisplayCurrency;