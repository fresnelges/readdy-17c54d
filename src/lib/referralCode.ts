import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// Codes de parrainage personnels.
//
// Chaque compte Zifek possède SON code de parrainage :
//   username + 1 à 3 chiffres   (ex. « ahmed » → « ahmed7 »)
// Ce code est unique, court, et permet à un nouveau client de s'inscrire
// en étant parrainé. Le parrain est crédité sur son portefeuille dès que
// le SuperAdmin valide le paiement d'abonnement du filleul.
// ─────────────────────────────────────────────────────────────

/** Pourcentage de commission accordé par défaut à un parrain. */
export const DEFAULT_REFERRAL_PERCENT = 10;

/**
 * Pourcentage de commission GLOBAL, appliqué à tous les codes personnels.
 * Il est réglé par le SuperAdmin et stocké sur la configuration plateforme
 * (zifek.referral_commission_percent).
 */
export async function fetchGlobalReferralPercent(): Promise<number> {
  try {
    const { data } = await supabase
      .from('zifek')
      .select('referral_commission_percent')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();
    const value = Number((data as { referral_commission_percent?: number } | null)?.referral_commission_percent);
    if (Number.isFinite(value) && value >= 0) return value;
    return DEFAULT_REFERRAL_PERCENT;
  } catch {
    return DEFAULT_REFERRAL_PERCENT;
  }
}

/** Enregistre le pourcentage global (SuperAdmin uniquement). */
export async function saveGlobalReferralPercent(percent: number): Promise<void> {
  const value = Math.max(0, Math.min(100, Number(percent) || 0));
  const { data } = await supabase
    .from('zifek')
    .select('id')
    .order('id', { ascending: true })
    .limit(1)
    .maybeSingle();
  const rowId = Number((data as { id?: number } | null)?.id) || 1;
  const { error } = await supabase
    .from('zifek')
    .update({ referral_commission_percent: value })
    .eq('id', rowId);
  if (error) throw error;
}

export type SubscriptionState = 'active' | 'expired' | 'pending' | 'none';

export interface ReferralFilleul {
  id: number;
  name: string;
  email: string;
  userName: string;
  inscription: string | null;
  subscriptionState: SubscriptionState;
  subscriptionLabel: string;
  plan: string;
  montant: number;
  nextBilling: string | null;
}

function subscriptionLabelFor(state: SubscriptionState): string {
  switch (state) {
    case 'active': return 'Abonnement actif';
    case 'expired': return 'Abonnement expiré';
    case 'pending': return 'Paiement en attente';
    default: return 'Sans abonnement';
  }
}

/**
 * Liste complète des filleuls d'un parrain, avec leur date d'inscription
 * et leur statut d'abonnement (dernier abonnement enregistré).
 */
export async function fetchReferralFilleuls(userId: number): Promise<ReferralFilleul[]> {
  if (!userId) return [];
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, name, nomcommerce, email, user_name, datecreation')
      .eq('parrain_id', userId)
      .order('datecreation', { ascending: false })
      .limit(500);
    if (error || !data) return [];
    const rows = data as {
      id: number;
      name: string | null;
      nomcommerce: string | null;
      email: string | null;
      user_name: string | null;
      datecreation: string | null;
    }[];
    if (rows.length === 0) return [];

    const ids = rows.map((r) => Number(r.id)).filter((n) => Number.isFinite(n) && n > 0);
    const subsByUser: Record<number, {
      plan: string | null;
      status: string | null;
      prix: number | null;
      next_billing_date: string | null;
      created_at: string | null;
    }> = {};
    if (ids.length > 0) {
      const { data: subs } = await supabase
        .from('package_subscriptions')
        .select('user_id, plan, status, prix, next_billing_date, created_at')
        .in('user_id', ids)
        .order('created_at', { ascending: false });
      ((subs as Record<string, unknown>[] | null) || []).forEach((row) => {
        const uid = Number(row.user_id);
        if (!Number.isFinite(uid) || subsByUser[uid]) return; // on garde le plus récent
        subsByUser[uid] = {
          plan: (row.plan as string) || null,
          status: (row.status as string) || null,
          prix: row.prix != null ? Number(row.prix) : null,
          next_billing_date: (row.next_billing_date as string) || null,
          created_at: (row.created_at as string) || null,
        };
      });
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return rows.map((r) => {
      const sub = subsByUser[Number(r.id)];
      let state: SubscriptionState = 'none';
      if (sub) {
        const status = String(sub.status || '').toLowerCase();
        const next = sub.next_billing_date ? new Date(sub.next_billing_date) : null;
        if (status === 'paid' || status === 'active') {
          state = !next || next.getTime() >= today.getTime() ? 'active' : 'expired';
        } else if (status === 'pending' || status === 'pending_payment') {
          state = 'pending';
        } else {
          state = 'expired';
        }
      }
      return {
        id: Number(r.id),
        name: r.nomcommerce || r.name || r.user_name || `#${r.id}`,
        email: r.email || '',
        userName: r.user_name || '',
        inscription: r.datecreation || null,
        subscriptionState: state,
        subscriptionLabel: subscriptionLabelFor(state),
        plan: sub?.plan || '',
        montant: Number(sub?.prix) || 0,
        nextBilling: sub?.next_billing_date || null,
      };
    });
  } catch {
    return [];
  }
}

/** Partie « username » d'un code : minuscules, sans caractère spécial. */
export function userHandle(userName: string): string {
  return (userName || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 24);
}

/** Tous les codes déjà pris (users + registre de parrainage). */
async function fetchTakenCodes(): Promise<Set<string>> {
  const taken = new Set<string>();
  try {
    const [usersRes, codesRes] = await Promise.all([
      supabase.from('users').select('referral_code').limit(5000),
      supabase.from('parrainage_codes').select('code').limit(5000),
    ]);
    ((usersRes.data as { referral_code: string | null }[] | null) || []).forEach((row) => {
      const value = String(row.referral_code || '').trim().toLowerCase();
      if (value) taken.add(value);
    });
    ((codesRes.data as { code: string | null }[] | null) || []).forEach((row) => {
      const value = String(row.code || '').trim().toLowerCase();
      if (value) taken.add(value);
    });
  } catch {
    /* en cas d'échec, on tentera quand même un code */
  }
  return taken;
}

/**
 * Génère un code libre de la forme username + 1 à 3 chiffres.
 * On privilégie les suffixes courts (1 chiffre d'abord).
 */
export async function generateUniqueReferralCode(userName: string, userId: number): Promise<string> {
  const base = userHandle(userName) || `zifek${userId}`;
  const taken = await fetchTakenCodes();
  for (let i = 1; i <= 999; i += 1) {
    const candidate = `${base}${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}${String(Date.now()).slice(-3)}`;
}

/** Crée la ligne du registre de parrainage rattachée au compte (best-effort). */
async function ensureRegistryRow(params: {
  code: string;
  userId: number;
  displayName?: string;
}): Promise<void> {
  const { code, userId } = params;
  if (!code || !userId) return;
  try {
    const { data: existing } = await supabase
      .from('parrainage_codes')
      .select('id')
      .or(`owner_id.eq.${userId},code.ilike.${code}`)
      .limit(1);
    if (existing && existing.length > 0) return;
    await supabase.from('parrainage_codes').insert({
      code: code.toUpperCase(),
      type_partenaire: 'commerce',
      owner_id: userId,
      partner_name: (params.displayName || '').slice(0, 120),
      pourcentage: DEFAULT_REFERRAL_PERCENT,
      mois_gratuits: 0,
      actif: true,
      description: 'Code personnel de parrainage',
    });
  } catch {
    /* best-effort : le code reste affiché sur le compte */
  }
}

/**
 * Garantit qu'un compte possède son code personnel.
 * Le code est enregistré sur `users.referral_code` et dans le registre
 * de parrainage (pour que les filleuls puissent l'utiliser).
 */
export async function ensurePersonalCode(params: {
  userId: number;
  userName?: string;
  displayName?: string;
  existingCode?: string;
}): Promise<string | null> {
  const { userId } = params;
  if (!userId) return null;
  try {
    const { data } = await supabase
      .from('users')
      .select('referral_code, user_name, nomcommerce, name')
      .eq('id', userId)
      .maybeSingle();

    const row = (data || {}) as {
      referral_code?: string | null;
      user_name?: string | null;
      nomcommerce?: string | null;
      name?: string | null;
    };
    const displayName = params.displayName
      || row.nomcommerce
      || row.name
      || params.userName
      || '';

    const current = String(row.referral_code || params.existingCode || '').trim();
    if (current) {
      await ensureRegistryRow({ code: current, userId, displayName });
      return current;
    }

    const code = await generateUniqueReferralCode(
      row.user_name || params.userName || '',
      userId,
    );
    const { error } = await supabase
      .from('users')
      .update({ referral_code: code })
      .eq('id', userId);
    if (error) return null;
    await ensureRegistryRow({ code, userId, displayName });
    return code;
  } catch {
    return null;
  }
}

export interface PersonalCodeState {
  code: string;
  actif: boolean;
  registryId: number | null;
}

/** État du code personnel : valeur et activation dans le registre. */
export async function fetchPersonalCodeState(userId: number): Promise<PersonalCodeState> {
  const empty: PersonalCodeState = { code: '', actif: true, registryId: null };
  if (!userId) return empty;
  try {
    const [userRes, codeRes] = await Promise.all([
      supabase.from('users').select('referral_code').eq('id', userId).maybeSingle(),
      supabase
        .from('parrainage_codes')
        .select('id, code, actif')
        .eq('owner_id', userId)
        .order('id', { ascending: true })
        .limit(1),
    ]);
    const row = (codeRes.data as { id: number; code: string; actif: boolean }[] | null)?.[0];
    return {
      code: String((userRes.data as { referral_code?: string } | null)?.referral_code || row?.code || ''),
      actif: row ? row.actif !== false : true,
      registryId: row ? Number(row.id) : null,
    };
  } catch {
    return empty;
  }
}

/**
 * Régénère le code personnel d'un compte.
 *
 * Afin que les filleuls EXISTANTS continuent de générer des commissions,
 * on met aussi à jour le code enregistré sur leur fiche (`code_parrainage`).
 * L'historique des commissions conserve l'ancien code (valeur historique).
 */
export async function regeneratePersonalCode(params: {
  userId: number;
  userName?: string;
  displayName?: string;
}): Promise<string> {
  const { userId } = params;
  if (!userId) throw new Error('Compte introuvable.');

  const { data: userRow } = await supabase
    .from('users')
    .select('user_name, nomcommerce, name')
    .eq('id', userId)
    .maybeSingle();
  const row = (userRow || {}) as {
    user_name?: string | null;
    nomcommerce?: string | null;
    name?: string | null;
  };
  const displayName = params.displayName || row.nomcommerce || row.name || '';

  const code = await generateUniqueReferralCode(row.user_name || params.userName || '', userId);
  const upper = code.toUpperCase();

  const { error: userError } = await supabase
    .from('users')
    .update({ referral_code: code })
    .eq('id', userId);
  if (userError) throw userError;

  // Registre : on renomme la ligne du compte (ou on la crée si absente).
  const { data: existing } = await supabase
    .from('parrainage_codes')
    .select('id')
    .eq('owner_id', userId)
    .order('id', { ascending: true })
    .limit(1);
  const registryId = (existing as { id: number }[] | null)?.[0]?.id;

  if (registryId) {
    const { error } = await supabase
      .from('parrainage_codes')
      .update({ code: upper, actif: true, updated_at: new Date().toISOString() })
      .eq('id', registryId);
    if (error) throw error;
  } else {
    await ensureRegistryRow({ code, userId, displayName });
  }

  // Les filleuls existants basculent sur le nouveau code : leurs commissions
  // continuent d'arriver sur le portefeuille du parrain.
  await supabase
    .from('users')
    .update({ code_parrainage: upper })
    .eq('parrain_id', userId);

  return code;
}

/**
 * Active ou désactive le code personnel.
 * Désactivé : plus aucune nouvelle inscription ne peut l'utiliser, mais les
 * commissions des filleuls déjà rattachés continuent d'être versées.
 */
export async function setPersonalCodeActive(params: {
  userId: number;
  active: boolean;
  userName?: string;
  displayName?: string;
  code?: string;
}): Promise<void> {
  const { userId, active } = params;
  if (!userId) throw new Error('Compte introuvable.');

  const { data: existing } = await supabase
    .from('parrainage_codes')
    .select('id')
    .eq('owner_id', userId)
    .order('id', { ascending: true })
    .limit(1);
  const registryId = (existing as { id: number }[] | null)?.[0]?.id;

  if (registryId) {
    const { error } = await supabase
      .from('parrainage_codes')
      .update({ actif: active, updated_at: new Date().toISOString() })
      .eq('id', registryId);
    if (error) throw error;
    return;
  }

  // Aucune ligne de registre : on la crée pour pouvoir l'activer/désactiver.
  const code = params.code
    || (await ensurePersonalCode({ userId, userName: params.userName, displayName: params.displayName }))
    || '';
  if (!code) throw new Error('Aucun code à mettre à jour.');
  const { data: created } = await supabase
    .from('parrainage_codes')
    .select('id')
    .eq('owner_id', userId)
    .limit(1);
  const createdId = (created as { id: number }[] | null)?.[0]?.id;
  if (createdId) {
    await supabase
      .from('parrainage_codes')
      .update({ actif: active })
      .eq('id', createdId);
  }
}

/**
 * Applique le code de parrainage saisi à l'inscription :
 * enregistre le parrain et les mois gratuits offerts au filleul.
 */
export async function attachReferralCode(userId: number, rawCode: string): Promise<{
  code: string;
  parrainId: number | null;
  moisGratuits: number;
} | null> {
  const entered = (rawCode || '').trim();
  if (!userId || !entered) return null;
  try {
    const { data: found } = await supabase
      .from('parrainage_codes')
      .select('id, code, owner_id, mois_gratuits')
      .ilike('code', entered)
      .eq('actif', true)
      .limit(1);
    const row = (found as {
      id: number;
      code: string;
      owner_id: number | null;
      mois_gratuits: number | null;
    }[] | null)?.[0];
    if (!row) return null;
    const parrainId = row.owner_id != null ? Number(row.owner_id) : null;
    if (parrainId === userId) return null;
    const moisGratuits = Number(row.mois_gratuits) || 0;
    await supabase
      .from('users')
      .update({
        code_parrainage: row.code,
        parrain_id: parrainId,
        parrainage_mois_gratuits: moisGratuits,
      })
      .eq('id', userId);
    return { code: row.code, parrainId, moisGratuits };
  } catch {
    return null;
  }
}

export interface ReferralStat {
  code: string;
  fichuls: number;
  commissions: number;
  total: number;
  recent: {
    id: number;
    filleulName: string;
    plan: string;
    montant: number;
    commission: number;
    at: string | null;
  }[];
}

/** Résumé de parrainage d'un compte (filleuls + gains). */
export async function fetchReferralStat(userId: number, fallbackCode = ''): Promise<ReferralStat> {
  const empty: ReferralStat = { code: fallbackCode, fichuls: 0, commissions: 0, total: 0, recent: [] };
  if (!userId) return empty;
  try {
    const [userRes, countRes, commRes, codeRes] = await Promise.all([
      supabase.from('users').select('referral_code').eq('id', userId).maybeSingle(),
      supabase.from('users').select('id', { count: 'exact', head: true }).eq('parrain_id', userId),
      supabase
        .from('parrainage_commissions')
        .select('id, filleul_name, plan, montant, commission, created_at')
        .eq('parrain_id', userId)
        .order('created_at', { ascending: false })
        .limit(50),
      supabase
        .from('parrainage_codes')
        .select('code')
        .eq('owner_id', userId)
        .limit(1),
    ]);

    const code = String(
      (userRes.data as { referral_code?: string } | null)?.referral_code
      || (codeRes.data as { code?: string }[] | null)?.[0]?.code
      || fallbackCode
      || '',
    );

    const rows = (commRes.data as {
      id: number;
      filleul_name: string | null;
      plan: string | null;
      montant: number | null;
      commission: number | null;
      created_at: string | null;
    }[] | null) || [];

    const total = rows.reduce((sum, row) => sum + (Number(row.commission) || 0), 0);

    return {
      code,
      fichuls: countRes.count || 0,
      commissions: rows.length,
      total: Math.round(total * 100) / 100,
      recent: rows.slice(0, 8).map((row) => ({
        id: Number(row.id),
        filleulName: row.filleul_name || '',
        plan: row.plan || '',
        montant: Number(row.montant) || 0,
        commission: Number(row.commission) || 0,
        at: row.created_at,
      })),
    };
  } catch {
    return empty;
  }
}