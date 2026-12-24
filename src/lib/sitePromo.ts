import { supabase } from '@/lib/supabase';
import { registerCodeUsage } from '@/lib/parrainage';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Code de réduction / parrainage saisi sur le SITE.
//
// Même registre que l'application mobile (`parrainage_codes`) : un code
// donné fonctionne donc des deux côtés.
//   • code de RÉDUCTION : remise en % appliquée au panier (max 50 %).
//   • code de PARRAINAGE : enregistré sur la commande, sans remise.
// Un code inconnu, expiré ou inactif est refusé avec un message clair.
// L'utilisation réelle (compteur + remise accordée) n'est enregistrée
// qu'une fois la commande créée : `commitSitePromo`.
// ─────────────────────────────────────────────────────────────

const STORAGE_KEY = 'zifek:site-promo';

export interface SitePromo {
  code: string;
  percent: number;
  kind: 'discount' | 'referral';
  message: string;
}

export interface SitePromoResult {
  ok: boolean;
  error?: string;
  promo?: SitePromo;
  discount?: number;
}

export function sitePromoDiscount(subtotal: number, percent: number): number {
  const base = Number(subtotal) || 0;
  const rate = Math.min(Math.max(Number(percent) || 0, 0), 50);
  return Math.round(base * (rate / 100) * 100) / 100;
}

export function readSitePromo(): SitePromo | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SitePromo>;
    const code = String(parsed.code || '').trim();
    if (!code) return null;
    return {
      code,
      percent: Math.min(Math.max(Number(parsed.percent) || 0, 0), 50),
      kind: parsed.kind === 'discount' ? 'discount' : 'referral',
      message: String(parsed.message || ''),
    };
  } catch {
    return null;
  }
}

function saveSitePromo(promo: SitePromo): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(promo));
  } catch {
    /* stockage indisponible : le code reste affiché pour la visite */
  }
}

export function clearSitePromo(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* rien à nettoyer */
  }
}

/**
 * Vérifie un code dans le registre réel et le mémorise pour la commande.
 * Aucune remise n'est décidée par le navigateur : le pourcentage vient de
 * la base. Un code non valide n'est jamais mémorisé.
 */
export async function applySitePromo(rawCode: string, subtotal: number): Promise<SitePromoResult> {
  const code = String(rawCode || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40);
  if (!code) return { ok: false, error: 'Saisissez un code.' };

  try {
    const { data } = await supabase
      .from('parrainage_codes')
      .select('code, pourcentage, actif, code_kind, valid_until')
      .ilike('code', code)
      .limit(1)
      .maybeSingle();

    const row = data as {
      code: string;
      pourcentage: number | null;
      actif: boolean | null;
      code_kind: string | null;
      valid_until: string | null;
    } | null;

    if (!row) {
      return { ok: false, error: 'Ce code est inconnu ou a expiré. Changez de code.' };
    }
    if (row.actif === false) {
      return { ok: false, error: 'Ce code n’est plus actif. Changez de code.' };
    }
    if (row.valid_until && new Date(row.valid_until).getTime() < Date.now()) {
      return { ok: false, error: 'Ce code a expiré. Changez de code pour bénéficier de la remise.' };
    }

    const kind: 'discount' | 'referral' = row.code_kind === 'discount' ? 'discount' : 'referral';
    const resolvedCode = String(row.code || code).toUpperCase();

    if (kind === 'referral') {
      const promo: SitePromo = {
        code: resolvedCode,
        percent: 0,
        kind,
        message: 'Code de parrainage enregistré : il sera rattaché à votre commande, sans remise.',
      };
      saveSitePromo(promo);
      return { ok: true, promo, discount: 0 };
    }

    const percent = Math.min(Math.max(Number(row.pourcentage) || 0, 0), 50);
    if (percent <= 0) {
      return { ok: false, error: 'Ce code ne donne aucune remise. Changez de code.' };
    }

    const promo: SitePromo = {
      code: resolvedCode,
      percent,
      kind,
      message: `Code appliqué : ${percent} % de remise.`,
    };
    saveSitePromo(promo);
    return { ok: true, promo, discount: sitePromoDiscount(subtotal, percent) };
  } catch {
    return { ok: false, error: 'Vérification du code impossible. Réessayez.' };
  }
}

/**
 * Enregistre l'utilisation réelle du code (une fois la commande créée) :
 * compteur d'utilisations + remise totale accordée.
 */
export async function commitSitePromo(discount: number): Promise<void> {
  const promo = readSitePromo();
  if (!promo) return;
  await registerCodeUsage(promo.code, promo.kind === 'discount' ? discount : 0);
  clearSitePromo();
}