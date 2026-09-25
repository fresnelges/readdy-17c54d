// ─────────────────────────────────────────────────────────────
// ZIFEK — Détection de la devise du visiteur
// Utilise une API de géolocalisation IP gratuite (ipwho.is) pour proposer
// la devise locale du visiteur. La devise du marchand reste la référence ;
// la devise détectée sert seulement de suggestion rapide.
// ─────────────────────────────────────────────────────────────

import { normalizeCurrency, isKnownCurrency } from '@/lib/currency';

const CACHE_KEY = 'zifek_geo_currency';
const TTL_MS = 6 * 60 * 60 * 1000; // 6 h

let detectionPromise: Promise<string | null> | null = null;

interface GeoCache {
  ts: number;
  currency: string | null;
}

/** Devise détectée précédemment (cache session, synchrone). */
export function getCachedGeoCurrency(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GeoCache;
    if (!parsed || Date.now() - parsed.ts > TTL_MS) return null;
    return parsed.currency || null;
  } catch {
    return null;
  }
}

/**
 * Détecte la devise locale du visiteur à partir de son IP.
 * Renvoie un code devise supporté, ou null. Ne rejette jamais.
 */
export function detectVisitorCurrency(): Promise<string | null> {
  if (typeof fetch === 'undefined') return Promise.resolve(null);
  const cached = getCachedGeoCurrency();
  if (cached) return Promise.resolve(cached);
  if (detectionPromise) return detectionPromise;

  detectionPromise = fetch('https://ipwho.is/')
    .then((res) => (res.ok ? res.json() : null))
    .then((json) => {
      const rawCode = json?.currency?.code as string | undefined;
      const code = rawCode ? normalizeCurrency(rawCode) : null;
      const result = code && isKnownCurrency(code) ? code : null;
      try {
        sessionStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), currency: result }));
      } catch {
        /* stockage indisponible */
      }
      return result;
    })
    .catch(() => null);

  return detectionPromise;
}