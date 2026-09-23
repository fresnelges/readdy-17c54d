// ─────────────────────────────────────────────────────────────
// ZIFEK — Multidevise
// Permet à un visiteur d'afficher l'équivalence des prix dans SA monnaie.
// Les taux sont approximatifs (indicatifs) et servent uniquement à donner
// un ordre de grandeur ; le prix de référence reste celui du marchand.
// ─────────────────────────────────────────────────────────────

export interface Currency {
  code: string;
  label: string;
  symbol: string;
  flag: string;
}

export const CURRENCIES: Currency[] = [
  { code: 'MAD', label: 'Dirham marocain', symbol: 'DH', flag: '🇲🇦' },
  { code: 'EUR', label: 'Euro', symbol: '€', flag: '🇪🇺' },
  { code: 'USD', label: 'Dollar américain', symbol: '$', flag: '🇺🇸' },
  { code: 'GBP', label: 'Livre sterling', symbol: '£', flag: '🇬🇧' },
  { code: 'CHF', label: 'Franc suisse', symbol: 'CHF', flag: '🇨🇭' },
  { code: 'CAD', label: 'Dollar canadien', symbol: 'CA$', flag: '🇨🇦' },
  { code: 'DZD', label: 'Dinar algérien', symbol: 'DA', flag: '🇩🇿' },
  { code: 'TND', label: 'Dinar tunisien', symbol: 'DT', flag: '🇹🇳' },
  { code: 'EGP', label: 'Livre égyptienne', symbol: 'E£', flag: '🇪🇬' },
  { code: 'XOF', label: 'Franc CFA (UEMOA)', symbol: 'CFA', flag: '🌍' },
  { code: 'XAF', label: 'Franc CFA (CEMAC)', symbol: 'FCFA', flag: '🌍' },
  { code: 'GNF', label: 'Franc guinéen', symbol: 'FG', flag: '🇬🇳' },
  { code: 'MRU', label: 'Ouguiya', symbol: 'UM', flag: '🇲🇷' },
  { code: 'AED', label: 'Dirham des Émirats', symbol: 'AED', flag: '🇦🇪' },
  { code: 'SAR', label: 'Riyal saoudien', symbol: 'SR', flag: '🇸🇦' },
  { code: 'QAR', label: 'Riyal qatari', symbol: 'QR', flag: '🇶🇦' },
  { code: 'TRY', label: 'Livre turque', symbol: '₺', flag: '🇹🇷' },
  { code: 'NGN', label: 'Naira', symbol: '₦', flag: '🇳🇬' },
  { code: 'GHS', label: 'Cedi', symbol: 'GH₵', flag: '🇬🇭' },
  { code: 'KES', label: 'Shilling kényan', symbol: 'KSh', flag: '🇰🇪' },
  { code: 'ZAR', label: 'Rand', symbol: 'R', flag: '🇿🇦' },
  { code: 'JPY', label: 'Yen', symbol: '¥', flag: '🇯🇵' },
  { code: 'CNY', label: 'Yuan', symbol: '¥', flag: '🇨🇳' },
  { code: 'INR', label: 'Roupie indienne', symbol: '₹', flag: '🇮🇳' },
  { code: 'BRL', label: 'Réal', symbol: 'R$', flag: '🇧🇷' },
  { code: 'MXN', label: 'Peso mexicain', symbol: 'MX$', flag: '🇲🇽' },
];

// Taux approximatifs : nombre d'unités de la devise pour 1 EUR.
const PER_EUR: Record<string, number> = {
  EUR: 1,
  USD: 1.08,
  MAD: 10.8,
  GBP: 0.85,
  CHF: 0.95,
  CAD: 1.48,
  DZD: 145,
  TND: 3.4,
  EGP: 53,
  XOF: 655.96,
  XAF: 655.96,
  GNF: 9300,
  MRU: 43,
  AED: 3.97,
  SAR: 4.05,
  QAR: 3.93,
  TRY: 37,
  NGN: 1700,
  GHS: 16.5,
  KES: 140,
  ZAR: 19.5,
  JPY: 168,
  CNY: 7.8,
  INR: 90,
  BRL: 6.1,
  MXN: 21,
};

const STORAGE_KEY = 'zifek_currency';

/** Devise d'affichage choisie par le visiteur ('' = monnaie du marchand). */
export function getDisplayCurrency(): string {
  try {
    return localStorage.getItem(STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

/** Change la devise d'affichage et prévient l'interface. */
export function setDisplayCurrency(code: string): void {
  try {
    if (code) localStorage.setItem(STORAGE_KEY, code);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* stockage indisponible */
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('zifek-currency-changed', { detail: { currency: code } }));
  }
}

export function currencyInfo(code: string): Currency {
  return (
    CURRENCIES.find((c) => c.code === code) || {
      code,
      label: code,
      symbol: code,
      flag: '🏳️',
    }
  );
}

/**
 * Convertit un montant d'une devise vers une autre.
 * Renvoie null si la conversion est impossible (devise inconnue).
 */
export function convertAmount(amount: number, from: string, to: string): number | null {
  if (!Number.isFinite(amount)) return null;
  if (!from || !to) return null;
  if (from === to) return amount;
  const fromRate = PER_EUR[from];
  const toRate = PER_EUR[to];
  if (!fromRate || !toRate) return null;
  return (amount / fromRate) * toRate;
}

/** Formate un montant dans une devise donnée. */
export function formatMoney(amount: number, code: string): string {
  const info = currencyInfo(code);
  const value = Number.isFinite(amount) ? amount : 0;
  const decimals = ['JPY', 'XOF', 'XAF', 'GNF', 'KES', 'NGN'].includes(code) ? 0 : 2;
  const formatted = value.toLocaleString('fr-FR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: decimals,
  });
  return `${formatted} ${info.symbol}`;
}

/**
 * Renvoie le texte d'équivalence (« ≈ 45,30 € ») entre la devise du marchand
 * et la devise d'affichage choisie. Renvoie null s'il n'y a rien à afficher.
 */
export function equivalenceText(amount: number, from: string, to: string): string | null {
  if (!to || !from || from === to) return null;
  const converted = convertAmount(amount, from, to);
  if (converted == null) return null;
  return `≈ ${formatMoney(converted, to)}`;
}