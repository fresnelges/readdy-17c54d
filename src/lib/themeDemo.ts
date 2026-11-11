import type JSZip from 'jszip';

// ============================================================
// Démo d'un thème importé.
//
// Un thème peut être livré dans un ZIP contenant un dossier `demo/`
// avec des pages HTML de démonstration (parfois `demo/index.html`,
// parfois `mon-theme/demo/index.html`). On conserve ces fichiers dans
// le thème afin que le marchand puisse voir la démo depuis la boutique
// de thèmes, dans une iframe isolée.
// ============================================================

export interface ThemeDemoBundle {
  /** Chemin relatif (dans demo/) de la page à afficher. */
  entry: string;
  /** Chemin relatif -> contenu texte, ou URL data: pour les images. */
  files: Record<string, string>;
  /** Nombre de fichiers conservés. */
  count: number;
  /** Poids approximatif du bundle (octets). */
  bytes: number;
}

const TEXT_EXTENSIONS = ['html', 'htm', 'css', 'js', 'mjs', 'json', 'svg', 'txt'];
const IMAGE_EXTENSIONS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'avif'];
const FONT_EXTENSIONS = ['woff', 'woff2', 'ttf', 'otf'];

/** Budget total pour éviter de stocker des démos trop lourdes en base. */
const MAX_TOTAL_BYTES = 4_500_000;
/** Un fichier image au-delà de cette taille est ignoré. */
const MAX_FILE_BYTES = 1_200_000;

function extensionOf(path: string): string {
  const match = path.toLowerCase().match(/\.([a-z0-9]+)$/);
  return match ? match[1] : '';
}

function mimeOf(ext: string): string {
  switch (ext) {
    case 'png': return 'image/png';
    case 'jpg':
    case 'jpeg': return 'image/jpeg';
    case 'webp': return 'image/webp';
    case 'gif': return 'image/gif';
    case 'avif': return 'image/avif';
    case 'svg': return 'image/svg+xml';
    case 'woff': return 'font/woff';
    case 'woff2': return 'font/woff2';
    case 'ttf': return 'font/ttf';
    case 'otf': return 'font/otf';
    default: return 'application/octet-stream';
  }
}

/** Vrai si le thème contient un dossier `demo/` exploitable. */
export function hasDemoFolder(zip: JSZip): boolean {
  return Object.keys(zip.files).some((p) => /(^|\/)demo\//i.test(p) && !zip.files[p].dir);
}

/**
 * Extrait le dossier `demo/` d'un ZIP de thème.
 * Les chemins sont normalisés relativement au dossier demo.
 */
export async function extractDemoBundle(zip: JSZip): Promise<ThemeDemoBundle | null> {
  const demoPaths = Object.keys(zip.files).filter((p) => {
    const f = zip.files[p];
    return !f.dir && /(^|\/)demo\//i.test(p);
  });
  if (demoPaths.length === 0) return null;

  const files: Record<string, string> = {};
  let bytes = 0;
  let count = 0;

  for (const path of demoPaths) {
    const marker = path.toLowerCase().indexOf('demo/');
    const rel = path.slice(marker + 'demo/'.length);
    if (!rel) continue;

    const ext = extensionOf(rel);
    const isText = TEXT_EXTENSIONS.includes(ext);
    const isImage = IMAGE_EXTENSIONS.includes(ext);
    const isFont = FONT_EXTENSIONS.includes(ext);
    if (!isText && !isImage && !isFont) continue;

    const file = zip.files[path];
    try {
      if (isText) {
        // eslint-disable-next-line no-await-in-loop
        const text = await file.async('string');
        files[rel] = text;
        bytes += text.length;
        count += 1;
      } else {
        // eslint-disable-next-line no-await-in-loop
        const base64 = await file.async('base64');
        const approx = Math.floor((base64.length * 3) / 4);
        if (approx > MAX_FILE_BYTES) continue;
        if (bytes + approx > MAX_TOTAL_BYTES) continue;
        files[rel] = `data:${mimeOf(ext)};base64,${base64}`;
        bytes += approx;
        count += 1;
      }
    } catch {
      // Un fichier illisible ne doit pas bloquer l'import.
    }

    if (bytes > MAX_TOTAL_BYTES) break;
  }

  if (count === 0) return null;

  const htmlFiles = Object.keys(files).filter((p) => /\.html?$/i.test(p));
  const entry = htmlFiles.find((p) => /(^|\/)index\.html?$/i.test(p))
    || htmlFiles.find((p) => /(^|\/)home\.html?$/i.test(p))
    || htmlFiles
      .slice()
      .sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b))[0];

  if (!entry) return null;

  return { entry, files, count, bytes };
}

/** Retrouve un fichier du bundle à partir d'une référence relative. */
function resolveAsset(bundle: ThemeDemoBundle, ref: string): string | undefined {
  const value = (ref || '').trim();
  if (!value) return undefined;
  if (/^(https?:|data:|blob:|mailto:|tel:|#|\/\/)/i.test(value)) return undefined;

  const clean = value.split('#')[0].split('?')[0].replace(/^\.\//, '').replace(/^\//, '');
  if (!clean) return undefined;

  const entryDir = bundle.entry.includes('/')
    ? bundle.entry.slice(0, bundle.entry.lastIndexOf('/') + 1)
    : '';

  const candidates = [entryDir + clean, clean];
  // Remonte d'un cran si la démo utilise ../styles/...
  if (clean.startsWith('../')) candidates.push(clean.replace(/^(\.\.\/)+/, ''));

  for (const candidate of candidates) {
    if (bundle.files[candidate] != null) return bundle.files[candidate];
  }
  return undefined;
}

/**
 * Construit un document HTML autonome (CSS, JS et images intégrés)
 * prêt à être injecté dans une iframe `srcdoc`.
 */
export function buildDemoDocument(bundle: ThemeDemoBundle): string {
  const source = bundle.files[bundle.entry];
  if (!source) return '';

  let doc: Document;
  try {
    doc = new DOMParser().parseFromString(source, 'text/html');
  } catch {
    return source;
  }

  // ── Feuilles de style externes -> <style> ──
  doc.querySelectorAll('link[rel="stylesheet"]').forEach((node) => {
    const href = node.getAttribute('href') || '';
    const css = resolveAsset(bundle, href);
    if (css == null) return;
    const style = doc.createElement('style');
    style.textContent = css.replace(/url\((['"]?)([^'")]+)\1\)/g, (match, quote, ref) => {
      const asset = resolveAsset(bundle, ref);
      return asset && asset.startsWith('data:') ? `url(${quote}${asset}${quote})` : match;
    });
    node.replaceWith(style);
  });

  // ── Scripts externes -> <script> inline ──
  doc.querySelectorAll('script[src]').forEach((node) => {
    const src = node.getAttribute('src') || '';
    const js = resolveAsset(bundle, src);
    if (js == null) {
      node.remove();
      return;
    }
    const inline = doc.createElement('script');
    inline.textContent = js;
    node.replaceWith(inline);
  });

  // ── Images, vidéos, sources ──
  const mediaAttrs: Array<[string, string]> = [
    ['img', 'src'],
    ['source', 'src'],
    ['video', 'src'],
    ['video', 'poster'],
    ['audio', 'src'],
    ['link[rel="icon"]', 'href'],
  ];
  mediaAttrs.forEach(([selector, attribute]) => {
    doc.querySelectorAll(selector).forEach((node) => {
      const ref = node.getAttribute(attribute) || '';
      const asset = resolveAsset(bundle, ref);
      if (asset != null) node.setAttribute(attribute, asset);
    });
  });

  // ── Styles inline : url(...) ──
  doc.querySelectorAll('[style]').forEach((node) => {
    const style = node.getAttribute('style') || '';
    if (!style.includes('url(')) return;
    node.setAttribute('style', style.replace(/url\((['"]?)([^'")]+)\1\)/g, (match, quote, ref) => {
      const asset = resolveAsset(bundle, ref);
      return asset && asset.startsWith('data:') ? `url(${quote}${asset}${quote})` : match;
    }));
  });

  // ── Liens internes : évite de casser l'iframe de prévisualisation ──
  doc.querySelectorAll('a[href]').forEach((node) => {
    const href = node.getAttribute('href') || '';
    if (/^(https?:|mailto:|tel:|#)/i.test(href)) return;
    const target = resolveAsset(bundle, href);
    if (target == null) {
      node.setAttribute('href', '#');
    }
  });

  // ── Viewport de secours ──
  if (!doc.querySelector('meta[name="viewport"]')) {
    const meta = doc.createElement('meta');
    meta.setAttribute('name', 'viewport');
    meta.setAttribute('content', 'width=device-width, initial-scale=1');
    doc.head?.prepend(meta);
  }

  return `<!DOCTYPE html>${doc.documentElement.outerHTML}`;
}

/** Normalise une valeur JSONB éventuellement partielle. */
export function normalizeDemoBundle(raw: unknown): ThemeDemoBundle | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Partial<ThemeDemoBundle>;
  if (!value.entry || !value.files || typeof value.files !== 'object') return null;
  const files = value.files as Record<string, string>;
  if (!files[value.entry]) return null;
  return {
    entry: value.entry,
    files,
    count: value.count ?? Object.keys(files).length,
    bytes: value.bytes ?? 0,
  };
}