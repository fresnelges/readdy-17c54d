/**
 * ZIFEK CORE — MÉDIAS DES ÉVÉNEMENTS
 * Source unique : colonnes `events.cover_image` (text), `events.images` (jsonb)
 * et `events.videos` (jsonb). Les anciennes colonnes id_haut / id_milieu / id_bas
 * restent lues en repli pour ne pas casser les événements déjà publiés.
 */

export interface EventImage {
  url: string;
  caption?: string | null;
  thumbnail_url?: string | null;
}

export interface EventVideo {
  url: string;
  title?: string | null;
  thumbnail_url?: string | null;
  mime_type?: string | null;
}

export function isHttpUrl(value: unknown): boolean {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

function cleanUrl(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    const raw = value.trim();
    if (!raw) return [];
    if (raw.startsWith('[') || raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw) as unknown;
        return Array.isArray(parsed) ? parsed : [parsed];
      } catch {
        return [];
      }
    }
    return [raw];
  }
  if (value && typeof value === 'object') return [value];
  return [];
}

/** Normalise une valeur jsonb en galerie d'images propre. */
export function normalizeEventImages(value: unknown): EventImage[] {
  const out: EventImage[] = [];
  const seen = new Set<string>();
  asArray(value).forEach((entry) => {
    if (typeof entry === 'string') {
      const url = cleanUrl(entry);
      if (!isHttpUrl(url) || seen.has(url)) return;
      seen.add(url);
      out.push({ url, caption: null, thumbnail_url: null });
      return;
    }
    if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>;
      const url = cleanUrl(rec.url ?? rec.src ?? rec.path ?? rec.image);
      if (!isHttpUrl(url) || seen.has(url)) return;
      seen.add(url);
      out.push({
        url,
        caption: cleanUrl(rec.caption ?? rec.alt ?? rec.title) || null,
        thumbnail_url: isHttpUrl(rec.thumbnail_url ?? rec.thumbnail) ? cleanUrl(rec.thumbnail_url ?? rec.thumbnail) : null,
      });
    }
  });
  return out;
}

/** Normalise une valeur jsonb en galerie de vidéos propre. */
export function normalizeEventVideos(value: unknown): EventVideo[] {
  const out: EventVideo[] = [];
  const seen = new Set<string>();
  asArray(value).forEach((entry) => {
    if (typeof entry === 'string') {
      const url = cleanUrl(entry);
      if (!isHttpUrl(url) || seen.has(url)) return;
      seen.add(url);
      out.push({ url, title: null, thumbnail_url: null, mime_type: guessVideoMime(url) });
      return;
    }
    if (entry && typeof entry === 'object') {
      const rec = entry as Record<string, unknown>;
      const url = cleanUrl(rec.url ?? rec.src ?? rec.path ?? rec.video);
      if (!isHttpUrl(url) || seen.has(url)) return;
      seen.add(url);
      out.push({
        url,
        title: cleanUrl(rec.title ?? rec.name ?? rec.caption) || null,
        thumbnail_url: isHttpUrl(rec.thumbnail_url ?? rec.thumbnail ?? rec.poster) ? cleanUrl(rec.thumbnail_url ?? rec.thumbnail ?? rec.poster) : null,
        mime_type: cleanUrl(rec.mime_type ?? rec.mimeType) || guessVideoMime(url),
      });
    }
  });
  return out;
}

/** Devine le type MIME d'une vidéo à partir de son extension. */
export function guessVideoMime(url: string): string {
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.webm')) return 'video/webm';
  if (clean.endsWith('.ogv')) return 'video/ogg';
  if (clean.endsWith('.mov')) return 'video/quicktime';
  if (clean.endsWith('.m3u8')) return 'application/x-mpegURL';
  return 'video/mp4';
}

/** Vrai si le fichier semble être une vidéo (type MIME ou extension). */
export function looksLikeVideo(file: File): boolean {
  if (file.type.startsWith('video/')) return true;
  return /\.(mp4|webm|ogv|mov|m4v)$/i.test(file.name);
}

export interface EventMediaSource {
  cover_image?: string | null;
  images?: unknown;
  videos?: unknown;
  id_haut?: string | null;
  id_milieu?: string | null;
  id_bas?: string | null;
  code?: string | null;
}

/** Couverture officielle : cover_image, puis première image, puis anciennes colonnes. */
export function eventCoverImage(event: EventMediaSource | null | undefined): string {
  if (!event) return '';
  const cover = cleanUrl(event.cover_image);
  if (isHttpUrl(cover)) return cover;
  const first = normalizeEventImages(event.images)[0];
  if (first) return first.url;
  const legacy = [event.id_haut, event.id_milieu, event.id_bas, event.code].map(cleanUrl).find(isHttpUrl);
  return legacy || '';
}

/** Galerie complète, dédupliquée, couverture incluse en tête. */
export function eventGalleryImages(event: EventMediaSource | null | undefined): EventImage[] {
  if (!event) return [];
  const cover = eventCoverImage(event);
  const list = normalizeEventImages(event.images);
  if (!cover) return list;
  const withoutCover = list.filter((img) => img.url !== cover);
  return [{ url: cover, caption: list.find((i) => i.url === cover)?.caption ?? null, thumbnail_url: null }, ...withoutCover];
}

export function eventGalleryVideos(event: EventMediaSource | null | undefined): EventVideo[] {
  if (!event) return [];
  return normalizeEventVideos(event.videos);
}