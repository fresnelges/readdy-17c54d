import { supabase } from '@/lib/supabase';
import { DEFAULT_THEME_PAGES, buildPageDef, type ThemePageDef } from '@/lib/themePageDefs';

// ============================================================
// Fichiers de référence de thèmes (bibliothèque autonome).
// Chaque fichier de référence porte un titre, une description et
// un contenu (les instructions transmises à l'IA + éventuellement
// la liste des pages attendues).
// ============================================================

export interface ThemeReferenceFileRecord {
  id: number;
  titre: string;
  description: string;
  contenu: string;
  created_at: string;
}

export async function fetchThemeReferenceFiles(): Promise<ThemeReferenceFileRecord[]> {
  const { data, error } = await supabase
    .from('theme_reference_files')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []) as ThemeReferenceFileRecord[];
}

export async function fetchThemeReferenceFile(id: number): Promise<ThemeReferenceFileRecord | null> {
  const { data, error } = await supabase
    .from('theme_reference_files')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ThemeReferenceFileRecord) || null;
}

export async function createThemeReferenceFile(input: {
  titre: string;
  description: string;
  contenu: string;
}): Promise<ThemeReferenceFileRecord> {
  const titre = input.titre.trim();
  if (!titre) throw new Error('Le titre du fichier de référence est obligatoire.');
  const { data, error } = await supabase
    .from('theme_reference_files')
    .insert({
      titre,
      description: input.description.trim(),
      contenu: input.contenu,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data as ThemeReferenceFileRecord;
}

export async function updateThemeReferenceFile(
  id: number,
  input: { titre: string; description: string; contenu: string },
): Promise<void> {
  const titre = input.titre.trim();
  if (!titre) throw new Error('Le titre du fichier de référence est obligatoire.');
  const { error } = await supabase
    .from('theme_reference_files')
    .update({ titre, description: input.description.trim(), contenu: input.contenu })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteThemeReferenceFile(id: number): Promise<void> {
  const { error } = await supabase.from('theme_reference_files').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/**
 * Extrait la liste des pages attendues depuis le contenu du fichier de
 * référence. Format attendu : une section « Pages » (titre commençant par
 * « Pages » ou « PAGES: ») contenant une ligne par page au format
 * `- clé : Libellé` (ou `clé - Libellé`).
 */
export function parseReferencePages(contenu: string): { key: string; label: string }[] {
  const pages: { key: string; label: string }[] = [];
  const seen = new Set<string>();
  const lines = (contenu || '').split('\n');
  let inPages = false;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;

    // Titre markdown : « ## Pages » active/désactive la section
    const heading = line.match(/^#{1,6}\s*(.+)$/);
    if (heading) {
      inPages = /page/i.test(heading[1]);
      continue;
    }
    // Marqueur texte « PAGES: »
    if (/^pages?\s*:?\s*$/i.test(line)) {
      inPages = true;
      continue;
    }
    if (!inPages) continue;

    const m = line.match(/^[-*•\d.]*\s*([a-zA-Z0-9][a-zA-Z0-9_-]{1,40})\s*[:\-–]\s*(.+)$/);
    if (m) {
      const key = m[1].toLowerCase();
      const label = m[2].trim();
      if (label && !seen.has(key)) {
        seen.add(key);
        pages.push({ key, label });
      }
    }
  }
  return pages;
}

/**
 * Retourne les définitions de pages d'un fichier de référence.
 * Si le contenu ne définit aucune page, on retombe sur la liste complète
 * par défaut pour ne jamais laisser un thème sans pages.
 */
export function getReferencePages(contenu: string): ThemePageDef[] {
  const parsed = parseReferencePages(contenu);
  if (parsed.length === 0) return DEFAULT_THEME_PAGES;
  return parsed.map((p) => buildPageDef(p.key, p.label));
}