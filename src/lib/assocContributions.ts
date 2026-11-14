import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Cotisations mensuelles d'une association
//
// Le cycle est mensuel (12 mois de l'année). Pour chaque membre, on indique
// le montant de la cotisation du mois et si elle a été reçue. Une cotisation
// non reçue sur un mois échu est considérée comme un RETARD de paiement.
//
// Les écritures sont stockées dans les finances de l'association
// (assoc_finances) avec :
//   kind       = 'cotisation'
//   label      = nom du membre
//   category   = période « AAAA-MM »
//   validated  = cotisation reçue (true) ou en attente (false)
// ─────────────────────────────────────────────────────────────

export const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

export interface CotisationRow {
  id: number;
  owner_id: number;
  label: string;
  amount: number | null;
  category: string | null;
  entry_date: string | null;
  validated: boolean | null;
  receipt_url: string | null;
  createdAt?: string | null;
}

export interface MemberLite {
  id: number;
  full_name: string;
  email?: string | null;
  role?: string | null;
  member_type?: string | null;
  status?: string | null;
}

export function periodKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

export function periodLabel(period: string): string {
  const [y, m] = period.split('-');
  const index = Math.max(0, Math.min(11, Number(m) - 1));
  return `${MONTHS_FR[index]} ${y}`;
}

function firstDayOfPeriod(period: string): string {
  return `${period}-01`;
}

/** Toutes les cotisations enregistrées par l'association. */
export async function listCotisations(ownerId: number): Promise<CotisationRow[]> {
  const { data, error } = await supabase
    .from('assoc_finances')
    .select('id, owner_id, label, amount, category, entry_date, validated, receipt_url, created_at')
    .eq('owner_id', ownerId)
    .eq('kind', 'cotisation')
    .order('entry_date', { ascending: false })
    .limit(1000);
  if (error) throw error;
  return (data || []) as CotisationRow[];
}

export interface CotisationEntry {
  member: string;
  amount: number;
  paid: boolean;
}

/**
 * Enregistre (ou met à jour) les cotisations d'une période.
 * Une seule ligne existe par membre et par mois.
 */
export async function saveMonthCotisations(
  ownerId: number,
  period: string,
  entries: CotisationEntry[],
): Promise<{ created: number; updated: number }> {
  const existing = await supabase
    .from('assoc_finances')
    .select('id, label, validated, amount')
    .eq('owner_id', ownerId)
    .eq('kind', 'cotisation')
    .eq('category', period);
  if (existing.error) throw existing.error;

  const byLabel = new Map<string, { id: number; validated: boolean | null; amount: number | null }>();
  (existing.data || []).forEach((row) => {
    byLabel.set(String(row.label || '').toLowerCase(), {
      id: Number(row.id),
      validated: row.validated as boolean | null,
      amount: row.amount as number | null,
    });
  });

  let created = 0;
  let updated = 0;
  for (const entry of entries) {
    const key = entry.member.trim().toLowerCase();
    if (!key) continue;
    const payload = {
      owner_id: ownerId,
      kind: 'cotisation',
      label: entry.member.trim(),
      amount: Number.isFinite(entry.amount) ? entry.amount : 0,
      category: period,
      entry_date: firstDayOfPeriod(period),
      validated: entry.paid,
    };
    const found = byLabel.get(key);
    if (found) {
      if (found.validated === payload.validated && Number(found.amount || 0) === payload.amount) continue;
      const { error } = await supabase.from('assoc_finances').update(payload).eq('id', found.id);
      if (error) throw error;
      updated += 1;
    } else {
      const { error } = await supabase.from('assoc_finances').insert(payload);
      if (error) throw error;
      created += 1;
    }
  }
  return { created, updated };
}

export interface LatePayment {
  id: number;
  period: string;
  member: string;
  amount: number;
  entryDate: string | null;
}

/** Cotisations non reçues sur une période échue (retards de paiement). */
export function computeLatePayments(rows: CotisationRow[], today = new Date()): LatePayment[] {
  const currentPeriod = periodKey(today.getFullYear(), today.getMonth());
  return rows
    .filter((r) => r.validated !== true && String(r.category || '') <= currentPeriod)
    .map((r) => ({
      id: Number(r.id),
      period: String(r.category || ''),
      member: String(r.label || 'Membre'),
      amount: Number(r.amount || 0),
      entryDate: r.entry_date,
    }))
    .sort((a, b) => (a.period < b.period ? -1 : a.period > b.period ? 1 : a.member.localeCompare(b.member)));
}

/** Marque un retard comme reçu (paiement tardif encaissé). */
export async function markCotisationPaid(id: number): Promise<void> {
  const { error } = await supabase.from('assoc_finances').update({ validated: true }).eq('id', id);
  if (error) throw error;
}

// ── Paramètres de cotisation de l'association ─────────────────

export interface AssocCotisationSettings {
  defaultCotisation: number | null;
  currency: string | null;
}

/** Montant de cotisation par défaut enregistré par l'association. */
export async function getAssocSettings(ownerId: number): Promise<AssocCotisationSettings> {
  const { data, error } = await supabase
    .from('assoc_settings')
    .select('default_cotisation, currency')
    .eq('owner_id', ownerId)
    .maybeSingle();
  if (error || !data) return { defaultCotisation: null, currency: null };
  return {
    defaultCotisation: data.default_cotisation != null ? Number(data.default_cotisation) : null,
    currency: (data.currency as string | null) ?? null,
  };
}

/** Enregistre (ou met à jour) le montant de cotisation par défaut. */
export async function saveAssocSettings(
  ownerId: number,
  defaultCotisation: number,
  currency: string,
): Promise<void> {
  const { error } = await supabase.from('assoc_settings').upsert(
    {
      owner_id: ownerId,
      default_cotisation: defaultCotisation,
      currency,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'owner_id' },
  );
  if (error) throw error;
}

export interface GeneratedYearResult {
  created: number;
  skipped: number;
}

/**
 * Génère en une fois les cotisations des 12 mois d'une année pour une liste de
 * membres. Les mois déjà générés (même membre, même période) sont ignorés :
 * aucune cotisation existante n'est écrasée ni dupliquée.
 */
export async function generateYearCotisations(
  ownerId: number,
  year: number,
  members: Array<{ full_name: string; email?: string | null }>,
  amount: number,
): Promise<GeneratedYearResult> {
  const periods = MONTHS_FR.map((_, index) => periodKey(year, index));
  const existing = await supabase
    .from('assoc_finances')
    .select('label, category')
    .eq('owner_id', ownerId)
    .eq('kind', 'cotisation')
    .in('category', periods);
  if (existing.error) throw existing.error;

  const taken = new Set<string>();
  (existing.data || []).forEach((row) => {
    taken.add(`${String(row.category || '')}|${String(row.label || '').trim().toLowerCase()}`);
  });

  const rows: Array<Record<string, unknown>> = [];
  let skipped = 0;
  members.forEach((member) => {
    const name = String(member.full_name || '').trim();
    if (!name) return;
    periods.forEach((period) => {
      const key = `${period}|${name.toLowerCase()}`;
      if (taken.has(key)) {
        skipped += 1;
        return;
      }
      taken.add(key);
      rows.push({
        owner_id: ownerId,
        kind: 'cotisation',
        label: name,
        amount,
        category: period,
        entry_date: firstDayOfPeriod(period),
        validated: false,
      });
    });
  });

  if (rows.length === 0) return { created: 0, skipped };

  // Insertion par lots pour rester sous la limite de requête.
  const chunkSize = 400;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from('assoc_finances').insert(chunk);
    if (error) throw error;
  }
  return { created: rows.length, skipped };
}