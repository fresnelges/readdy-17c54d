/**
 * useDisplayCurrency — expose la devise d'affichage choisie par le visiteur
 * et un utilitaire pour calculer l'équivalence des prix.
 *
 * La devise de référence (nativeCurrency) est celle du marchand. Tant que le
 * visiteur n'a rien choisi, l'affichage reste dans la devise du marchand.
 */
import { useEffect, useState } from 'react';
import {
  equivalenceText,
  getDisplayCurrency,
  normalizeCurrency,
  setDisplayCurrency,
  loadExchangeRates,
} from '@/lib/currency';

export function useDisplayCurrency(nativeCurrency = 'MAD') {
  const native = normalizeCurrency(nativeCurrency);
  const [currency, setCurrencyState] = useState(normalizeCurrency(getDisplayCurrency() || native));
  const [, forceRates] = useState(0);

  useEffect(() => {
    // Récupère les taux de change en direct une fois au montage.
    loadExchangeRates();
  }, []);

  useEffect(() => {
    const handler = (e: Event) => {
      const code = (e as CustomEvent<{ currency?: string }>).detail?.currency;
      setCurrencyState(code ? normalizeCurrency(code) : native);
    };
    const onRates = () => forceRates((n) => n + 1);
    window.addEventListener('zifek-currency-changed', handler);
    window.addEventListener('zifek-rates-loaded', onRates);
    return () => {
      window.removeEventListener('zifek-currency-changed', handler);
      window.removeEventListener('zifek-rates-loaded', onRates);
    };
  }, [native]);

  const change = (code: string) => {
    const normalized = normalizeCurrency(code);
    setCurrencyState(normalized);
    setDisplayCurrency(normalized);
  };

  /** Équivalence à afficher (null si identique ou non convertible). */
  const equivalence = (amount: number, from = native): string | null =>
    equivalenceText(amount, from, currency);

  return { currency, change, equivalence, isForeign: currency !== native, native };
}

export default useDisplayCurrency;