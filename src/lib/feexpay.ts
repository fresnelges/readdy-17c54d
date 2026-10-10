// ─────────────────────────────────────────────────────────────
// ZIFEK — Intégration FeexPay (API v2).
//
// FeexPay est un agrégateur de Mobile Money multi-pays
// (Bénin, Togo, Côte d'Ivoire, Sénégal, Burkina Faso, Congo…).
//
// ⚠️ Point clé de l'API v2 : l'URL dépend de l'OPÉRATEUR.
//   POST https://api-v2.feexpay.me/api/transactions/public/requesttopay/{operateur}
//   Authorization: Bearer <clé API>
//
// Le PAYS est déterminé par le « shop » (boutique FeexPay) configuré côté
// compte ; l'identifiant d'URL, lui, correspond à l'opérateur (mtn, moov,
// celtiis, coris, orange, wave, free, tmoney…). Comme les slugs peuvent
// différer selon les comptes, chaque identifiant est éditable côté superadmin.
//
// C'est un « request to pay » (push USSD) : le client valide sur son
// téléphone, il n'y a pas forcément de page de redirection. Le webhook
// (feexpay-callback) confirme le paiement.
// ─────────────────────────────────────────────────────────────

export const FEEXPAY_DEFAULT_API_URL = 'https://api-v2.feexpay.me';
export const FEEXPAY_DEFAULT_SANDBOX_API_URL = 'https://sandbox-api-v2.feexpay.me';
export const FEEXPAY_MIN_AMOUNT = 100;
export const FEEXPAY_MAX_AMOUNT = 2000000;
export const FEEXPAY_CURRENCY = 'XOF';

export interface FeexPayOperator {
  /** Identifiant utilisé dans l'URL (ex. « mtn »). */
  slug: string;
  label: string;
}

export interface FeexPayCountry {
  code: string;
  label: string;
  currency: string;
  /** Indicatif téléphonique international (sans « + »). */
  callingCode: string;
  operators: FeexPayOperator[];
}

/**
 * Catalogue des pays et opérateurs FeexPay.
 * Les identifiants (slug) sont ceux documentés pour le Bénin (« mtn »…) ;
 * les autres sont des valeurs par défaut éditables dans les réglages.
 */
export const FEEXPAY_COUNTRIES: FeexPayCountry[] = [
  {
    code: 'BJ',
    label: 'Bénin',
    currency: 'XOF',
    callingCode: '229',
    operators: [
      { slug: 'mtn', label: 'MTN Bénin' },
      { slug: 'moov', label: 'Moov Bénin' },
      { slug: 'celtiis', label: 'Celtiis Cash' },
      { slug: 'coris', label: 'Coris Money' },
    ],
  },
  {
    code: 'TG',
    label: 'Togo',
    currency: 'XOF',
    callingCode: '228',
    operators: [
      { slug: 'moov', label: 'Moov Togo' },
      { slug: 'tmoney', label: 'T-Money (Togocom)' },
      { slug: 'flooz', label: 'Flooz' },
    ],
  },
  {
    code: 'CI',
    label: "Côte d'Ivoire",
    currency: 'XOF',
    callingCode: '225',
    operators: [
      { slug: 'mtn', label: 'MTN Côte d’Ivoire' },
      { slug: 'moov', label: 'Moov Côte d’Ivoire' },
      { slug: 'orange', label: 'Orange Côte d’Ivoire' },
      { slug: 'wave', label: 'Wave Côte d’Ivoire' },
    ],
  },
  {
    code: 'SN',
    label: 'Sénégal',
    currency: 'XOF',
    callingCode: '221',
    operators: [
      { slug: 'orange', label: 'Orange Sénégal' },
      { slug: 'wave', label: 'Wave Sénégal' },
      { slug: 'free', label: 'Free Money' },
    ],
  },
  {
    code: 'BF',
    label: 'Burkina Faso',
    currency: 'XOF',
    callingCode: '226',
    operators: [
      { slug: 'moov', label: 'Moov Burkina' },
      { slug: 'orange', label: 'Orange Burkina' },
    ],
  },
  {
    code: 'CG',
    label: 'Congo Brazzaville',
    currency: 'XAF',
    callingCode: '242',
    operators: [
      { slug: 'mtn', label: 'MTN Congo' },
      { slug: 'airtel', label: 'Airtel Congo' },
    ],
  },
];

/** Surcharge de configuration stockée dans `payment_providers.config.networks`. */
export interface FeexPayNetworkOverride {
  country: string;
  slug: string;
  label?: string;
  enabled?: boolean;
}

export interface FeexPayConfig {
  api_key?: string;
  api_url?: string;
  callback_url?: string;
  /** Pays par défaut de la boutique. */
  country?: string;
  /** Identifiant d'opérateur par défaut (slug d'URL). */
  network?: string;
  /** Taux de conversion vers le XOF pour les montants dans une autre devise. */
  xof_rate?: number | string;
  networks?: FeexPayNetworkOverride[];
  /** Le paiement par carte bancaire (Card collection) est-il proposé ? */
  card_enabled?: boolean;
  /** URL complète de collecte carte (facultatif : sinon URL par défaut déduite). */
  card_url?: string;
}

export interface FeexPayNetworkOption extends FeexPayOperator {
  country: string;
  countryLabel: string;
  enabled: boolean;
  /** Vrai si l'entrée provient du catalogue par défaut. */
  fromCatalog: boolean;
}

export function getFeexPayCountry(code: string | undefined | null): FeexPayCountry | undefined {
  if (!code) return undefined;
  return FEEXPAY_COUNTRIES.find((c) => c.code === code);
}

export function getFeexPayCallingCode(code: string | undefined | null): string {
  return getFeexPayCountry(code)?.callingCode || '';
}

/**
 * Liste des opérateurs disponibles.
 * Si le superadmin a enregistré sa propre liste (`config.networks`), elle fait
 * foi — sinon on retombe sur le catalogue par défaut (tous activés).
 */
export function resolveFeexPayNetworks(config?: FeexPayConfig | null): FeexPayNetworkOption[] {
  const stored = Array.isArray(config?.networks)
    ? config!.networks!.filter((o) => o && o.country && o.slug)
    : [];

  if (stored.length > 0) {
    return stored.map((o) => ({
      country: o.country,
      countryLabel: getFeexPayCountry(o.country)?.label || o.country,
      slug: o.slug,
      label: o.label || o.slug,
      enabled: o.enabled !== false,
      fromCatalog: false,
    }));
  }

  const result: FeexPayNetworkOption[] = [];
  FEEXPAY_COUNTRIES.forEach((c) => {
    c.operators.forEach((op) => {
      result.push({
        country: c.code,
        countryLabel: c.label,
        slug: op.slug,
        label: op.label,
        enabled: true,
        fromCatalog: true,
      });
    });
  });
  return result;
}

/** Liste des pays disposant au moins d'un opérateur actif. */
export function getFeexPayActiveCountries(config?: FeexPayConfig | null): FeexPayCountry[] {
  const options = resolveFeexPayNetworks(config).filter((o) => o.enabled);
  const codes = new Set(options.map((o) => o.country));
  return FEEXPAY_COUNTRIES.filter((c) => codes.has(c.code));
}

/** Construit l'URL v2 de « request to pay » pour un opérateur donné. */
export function buildFeexPayUrl(apiUrl: string | undefined, slug: string): string {
  const base = (apiUrl || FEEXPAY_DEFAULT_API_URL).replace(/\/+$/, '');
  const safeSlug = (slug || '').replace(/^\/+/, '');
  return `${base}/api/transactions/public/requesttopay/${safeSlug}`;
}

/**
 * URL de collecte par CARTE BANCAIRE (FeexPay « Card collection »).
 * Si le superadmin a renseigné une URL dédiée (`card_url`), elle fait foi ;
 * sinon on déduit l'endpoint standard v2 (« …/requesttopay/card »).
 */
export function buildFeexPayCardUrl(apiUrl: string | undefined, cardUrl?: string): string {
  const custom = (cardUrl || '').trim();
  if (custom) return custom;
  const base = (apiUrl || FEEXPAY_DEFAULT_API_URL).replace(/\/+$/, '');
  return `${base}/api/transactions/public/requesttopay/card`;
}

/** URL d'API par défaut selon le mode. */
export function defaultFeexPayApiUrl(mode: string | undefined): string {
  return mode === 'live' ? FEEXPAY_DEFAULT_API_URL : FEEXPAY_DEFAULT_SANDBOX_API_URL;
}

/**
 * Normalise un numéro Mobile Money au format attendu par FeexPay
 * (indicatif pays + numéro, sans caractères spéciaux).
 */
export function normalizeFeexPayPhone(raw: string, callingCode: string): string {
  let digits = (raw || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  const cc = (callingCode || '').replace(/\D/g, '');
  if (cc && !digits.startsWith(cc)) digits = `${cc}${digits}`;
  return digits;
}

/** Convertit un montant (devise du plan) en montant XOF pour FeexPay. */
export function computeFeexPayAmount(price: number, rate: number | string | undefined, currency?: string): number {
  const amount = Number(price) || 0;
  if (currency && currency.toUpperCase() === FEEXPAY_CURRENCY) return Math.round(amount);
  const safeRate = Number(rate) > 0 ? Number(rate) : 1;
  return Math.round(amount * safeRate);
}

/** Vérifie que le montant XOF est dans les bornes FeexPay. */
export function isFeexPayAmountValid(amount: number): boolean {
  return Number.isFinite(amount) && amount >= FEEXPAY_MIN_AMOUNT && amount <= FEEXPAY_MAX_AMOUNT;
}