import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// Marque utilisée dans les exports (PDF investisseurs, présentation,
// CSV). Le logo vient de la page SuperAdmin → Paramètres (table `zifek`).
// Le PDF a besoin d'une image encodée en base64 : on la fabrique ici
// pour éviter les blocages de rendu liés au domaine de l'image.
// ─────────────────────────────────────────────────────────────

export interface ExportBrand {
  name: string;
  logoUrl: string | null;
  /** Logo encodé (PNG) prêt pour jsPDF. null si indisponible. */
  logoDataUrl: string | null;
}

export const DEFAULT_EXPORT_BRAND: ExportBrand = {
  name: 'ZIFEK',
  logoUrl: null,
  logoDataUrl: null,
};

/** Lit le nom et le logo configurés dans les paramètres du site. */
export async function fetchExportBrand(): Promise<Omit<ExportBrand, 'logoDataUrl'>> {
  try {
    const { data } = await supabase
      .from('zifek')
      .select('title, lienimg')
      .limit(1)
      .maybeSingle();
    if (!data) return { name: 'ZIFEK', logoUrl: null };
    const row = data as { title?: string | null; lienimg?: string | null };
    return {
      name: (row.title || 'ZIFEK').trim() || 'ZIFEK',
      logoUrl: row.lienimg && row.lienimg.trim() ? row.lienimg.trim() : null,
    };
  } catch {
    return { name: 'ZIFEK', logoUrl: null };
  }
}

/**
 * Convertit une image distante en PNG base64 via un canvas.
 * Le blob est chargé en objet local : le canvas n'est donc jamais « taint »
 * par une origine externe, ce qui garantit un export PDF fiable.
 */
export async function imageToPngDataUrl(url: string | null): Promise<string | null> {
  if (!url) return null;
  try {
    const response = await fetch(url, { mode: 'cors' });
    if (!response.ok) return null;
    const blob = await response.blob();
    if (!blob.type.startsWith('image/')) return null;
    const objectUrl = URL.createObjectURL(blob);
    try {
      const dataUrl = await new Promise<string | null>((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            const max = 600;
            const ratio = Math.min(1, max / Math.max(img.width, img.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(img.width * ratio));
            canvas.height = Math.max(1, Math.round(img.height * ratio));
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              resolve(null);
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/png'));
          } catch {
            resolve(null);
          }
        };
        img.onerror = () => resolve(null);
        img.src = objectUrl;
      });
      return dataUrl;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  } catch {
    return null;
  }
}

/** Prépare la marque complète pour un export (nom + logo encodé). */
export async function prepareExportBrand(): Promise<ExportBrand> {
  const base = await fetchExportBrand();
  const logoDataUrl = await imageToPngDataUrl(base.logoUrl);
  return { name: base.name, logoUrl: base.logoUrl, logoDataUrl };
}

/** Nettoie le nom pour un nom de fichier. */
export function safeFilePart(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 40) || 'zifek';
}