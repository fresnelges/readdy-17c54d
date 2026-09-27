import { THEME_TAGS } from '@/lib/themeTags';

// ── Garde-fou des balises de thème ───────────────────────────────────
// Détecte les balises {{...}} inconnues ou mal orthographiées dans le
// contenu d'une page de thème et propose la balise valide la plus proche.

const VALID_NAMES = THEME_TAGS.map((t) => t.name);
const VALID_SET = new Set(VALID_NAMES);

export interface InvalidThemeTag {
  /** Nom saisi, sans accolades */
  name: string;
  /** Nombre d'occurrences dans le contenu */
  count: number;
  /** Balise valide la plus proche, si trouvée */
  suggestion: string | null;
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const row = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[n];
}

/** Balise valide la plus proche (tolérance basée sur la longueur du nom). */
export function closestThemeTag(name: string): string | null {
  let best: string | null = null;
  let bestScore = Infinity;
  for (const candidate of VALID_NAMES) {
    const d = levenshtein(name.toLowerCase(), candidate.toLowerCase());
    if (d < bestScore) {
      bestScore = d;
      best = candidate;
    }
  }
  if (best === null) return null;
  const threshold = Math.max(2, Math.ceil(name.length / 3));
  return bestScore <= threshold ? best : null;
}

/**
 * Analyse un contenu de page et renvoie toutes les balises invalides,
 * agrégées par nom et triées alphabétiquement.
 */
export function findInvalidThemeTags(content: string): InvalidThemeTag[] {
  if (!content) return [];
  const re = /\{\{\s*([a-zA-Z_][\w-]*)/g;
  const map = new Map<string, InvalidThemeTag>();
  let match: RegExpExecArray | null;
  while ((match = re.exec(content)) !== null) {
    const name = match[1];
    if (VALID_SET.has(name)) continue;
    const entry = map.get(name) || { name, count: 0, suggestion: closestThemeTag(name) };
    entry.count += 1;
    map.set(name, entry);
  }
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
}