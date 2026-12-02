import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// Blog Zifek — lecture publique, compteurs de visites et CRUD admin.
// Les articles publiés alimentent /blog ; les compteurs sont stockés
// dans `blog_visits` (une ligne par ouverture de page ou d'article).
// ─────────────────────────────────────────────────────────────

/**
 * Média de la galerie d'un article : une photo ou une vidéo.
 * Stocké dans la colonne JSONB `media` de `blog_articles`.
 */
export interface BlogArticleMedia {
  url: string;
  type: 'image' | 'video';
  caption?: string | null;
}

export interface BlogArticle {
  id: number;
  title: string;
  slug: string | null;
  excerpt: string | null;
  content: string | null;
  cover_image: string | null;
  tags: string | null;
  status: string | null;
  published_at: string | null;
  created_at: string | null;
  updated_at: string | null;
  category_id: number | null;
  /** Commerce propriétaire de l'article (blog du marchand). */
  idcommerce?: number | null;
  author_id?: number | null;
  /** Ville concernée par l'article (null = article global, toutes villes). */
  ville?: string | null;
  /** Nom de la personne / du site qui a rédigé l'article. */
  author_name?: string | null;
  /** Galerie de photos et vidéos de l'article. */
  media?: BlogArticleMedia[] | null;
}

/** Colonnes utilisées partout pour lire un article. */
export const ARTICLE_COLUMNS =
  'id, title, slug, excerpt, content, cover_image, tags, status, published_at, created_at, updated_at, category_id, idcommerce, author_id, ville, author_name, media';

/**
 * Normalise la galerie média d'un article : ne garde que les entrées valides
 * et devine le type (photo / vidéo) quand il manque.
 */
export function articleMediaList(media: BlogArticle['media']): BlogArticleMedia[] {
  if (!Array.isArray(media)) return [];
  const out: BlogArticleMedia[] = [];
  media.forEach((raw) => {
    if (!raw) return;
    const item = typeof raw === 'string' ? { url: raw } : (raw as Partial<BlogArticleMedia>);
    const url = String(item.url || '').trim();
    if (!url) return;
    const explicit = String(item.type || '').toLowerCase();
    const looksVideo =
      /\.(mp4|webm|ogv|mov|m4v|mkv)$/i.test(url.split('?')[0]) ||
      /youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com/i.test(url);
    const type: 'image' | 'video' =
      explicit === 'video' || explicit === 'image' ? (explicit as 'image' | 'video') : looksVideo ? 'video' : 'image';
    out.push({ url, type, caption: item.caption ? String(item.caption) : null });
  });
  return out;
}

/** Vrai si l'URL pointe vers un fichier vidéo lisible directement. */
export function isDirectVideoUrl(url: string): boolean {
  return /\.(mp4|webm|ogv|mov|m4v)$/i.test(String(url || '').split('?')[0].toLowerCase());
}

/** Vrai si l'URL est une vidéo hébergée sur une plateforme externe. */
export function isExternalVideoUrl(url: string): boolean {
  return /youtube\.com|youtu\.be|vimeo\.com|dailymotion\.com/i.test(String(url || ''));
}

export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 90);
}

export async function listPublishedArticles(limit = 60): Promise<BlogArticle[]> {
  const { data, error } = await supabase
    .from('blog_articles')
    .select(ARTICLE_COLUMNS)
    .eq('status', 'published')
    // Blog public Zifek : uniquement les articles de la plateforme.
    // Les articles des commerces restent sur le site de leur boutique.
    .is('idcommerce', null)
    .order('published_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as BlogArticle[];
}

/** Articles publiés d'une catégorie (page publique /blog/categorie/...). */
export async function listPublishedArticlesByCategory(categoryId: number, limit = 60): Promise<BlogArticle[]> {
  const { data, error } = await supabase
    .from('blog_articles')
    .select(ARTICLE_COLUMNS)
    .eq('status', 'published')
    .is('idcommerce', null)
    .eq('category_id', categoryId)
    .order('published_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as BlogArticle[];
}

/** Articles publiés d'un commerce (blog de sa boutique). */
export async function listPublishedArticlesForCommerce(commerceId: number, limit = 60): Promise<BlogArticle[]> {
  const { data, error } = await supabase
    .from('blog_articles')
    .select(ARTICLE_COLUMNS)
    .eq('status', 'published')
    .eq('idcommerce', commerceId)
    .order('published_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as BlogArticle[];
}

/** Articles d'un commerce, brouillons compris (espace marchand). */
export async function listArticlesForCommerce(commerceId: number): Promise<BlogArticle[]> {
  const { data, error } = await supabase
    .from('blog_articles')
    .select('*')
    .eq('idcommerce', commerceId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as BlogArticle[];
}

export async function listAllArticles(): Promise<BlogArticle[]> {
  const { data, error } = await supabase
    .from('blog_articles')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []) as BlogArticle[];
}

export async function getArticleBySlug(slug: string): Promise<BlogArticle | null> {
  const { data, error } = await supabase
    .from('blog_articles')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw error;
  if (data) return data as BlogArticle;
  // Les liens peuvent utiliser l'identifiant quand le slug est absent.
  const numeric = Number(slug);
  if (Number.isFinite(numeric) && numeric > 0) {
    const { data: byId, error: idError } = await supabase
      .from('blog_articles')
      .select('*')
      .eq('id', numeric)
      .maybeSingle();
    if (idError) throw idError;
    return (byId as BlogArticle) || null;
  }
  return null;
}

/**
 * Enregistre une consultation (article précis ou page liste).
 * Renvoie l'identifiant de la ligne créée afin de pouvoir y ajouter ensuite
 * le temps de lecture réel.
 */
export async function recordBlogVisit(articleId: number | null, path: string): Promise<number | null> {
  try {
    const { data, error } = await supabase
      .from('blog_visits')
      .insert({ article_id: articleId, path })
      .select('id')
      .maybeSingle();
    if (error) return null;
    const row = data as { id?: number } | null;
    const id = Number(row?.id || 0);
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    /* les compteurs ne doivent jamais bloquer la lecture */
    return null;
  }
}

/** Met à jour le temps de lecture (en secondes) d'une consultation. */
export async function updateBlogVisitDuration(visitId: number, seconds: number): Promise<void> {
  if (!visitId || seconds <= 0) return;
  try {
    await supabase
      .from('blog_visits')
      .update({ duration_seconds: Math.min(seconds, 3 * 60 * 60) })
      .eq('id', visitId);
  } catch {
    /* best-effort */
  }
}

/**
 * Suit une lecture d'article : enregistre la vue puis le temps passé sur la
 * page lorsque le visiteur la quitte (ou passe l'onglet en arrière-plan).
 * Renvoie une fonction de nettoyage à appeler au démontage.
 */
export function trackArticleReading(articleId: number, path: string): () => void {
  const startedAt = Date.now();
  let visitId: number | null = null;
  let flushed = false;

  void recordBlogVisit(articleId, path).then((id) => { visitId = id; });

  const flush = () => {
    if (flushed) return;
    flushed = true;
    const seconds = Math.round((Date.now() - startedAt) / 1000);
    if (visitId && seconds >= 3) void updateBlogVisitDuration(visitId, seconds);
  };

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') flush();
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', flush);

  return () => {
    flush();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', flush);
  };
}

export interface ArticleStat {
  views: number;
  avgSeconds: number;
}

export interface BlogDailyView {
  /** Jour au format AAAA-MM-JJ. */
  date: string;
  /** Nombre de lectures ce jour-là. */
  views: number;
}

export interface CommerceBlogStats {
  articles: number;
  views: number;
  avgSeconds: number;
  byArticle: Record<number, ArticleStat>;
  /** Série des lectures jour par jour (14 derniers jours). */
  daily: BlogDailyView[];
}

/** Construit la série des n derniers jours (aujourd'hui inclus). */
function buildDailySeries(dayViews: Record<string, number>, days = 14): BlogDailyView[] {
  const out: BlogDailyView[] = [];
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  for (let i = days - 1; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    out.push({ date: key, views: dayViews[key] || 0 });
  }
  return out;
}

/**
 * Statistiques du blog d'un commerce : nombre de vues et temps moyen de
 * lecture par article (à partir de `blog_visits`).
 */
export async function getCommerceBlogStats(commerceId: number): Promise<CommerceBlogStats> {
  const empty: CommerceBlogStats = { articles: 0, views: 0, avgSeconds: 0, byArticle: {}, daily: buildDailySeries({}) };
  if (!commerceId) return empty;
  try {
    const { data: mine } = await supabase
      .from('blog_articles')
      .select('id')
      .eq('idcommerce', commerceId);
    const ids = ((mine || []) as { id: number }[]).map((row) => Number(row.id)).filter((id) => id > 0);
    if (ids.length === 0) return empty;

    const byArticle: Record<number, ArticleStat> = {};
    ids.forEach((id) => { byArticle[id] = { views: 0, avgSeconds: 0 }; });
    const durationSum: Record<number, number> = {};
    const durationCount: Record<number, number> = {};
    const dayViews: Record<string, number> = {};
    let totalDuration = 0;
    let totalWithDuration = 0;

    const chunkSize = 150;
    for (let i = 0; i < ids.length; i += chunkSize) {
      const slice = ids.slice(i, i + chunkSize);
      const { data, error } = await supabase
        .from('blog_visits')
        .select('article_id, duration_seconds, created_at')
        .in('article_id', slice)
        .limit(5000);

      if (error) {
        // Repli si la colonne de durée n'existe pas encore.
        const { data: fallback } = await supabase
          .from('blog_visits')
          .select('article_id')
          .in('article_id', slice)
          .limit(5000);
        ((fallback || []) as { article_id: number | null }[]).forEach((row) => {
          if (row.article_id == null) return;
          const key = Number(row.article_id);
          if (byArticle[key]) byArticle[key].views += 1;
        });
        continue;
      }

      ((data || []) as { article_id: number | null; duration_seconds: number | null; created_at: string | null }[]).forEach((row) => {
        if (row.created_at) {
          const d = new Date(row.created_at);
          if (!Number.isNaN(d.getTime())) {
            const dayKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
            dayViews[dayKey] = (dayViews[dayKey] || 0) + 1;
          }
        }
        if (row.article_id == null) return;
        const key = Number(row.article_id);
        if (!byArticle[key]) return;
        byArticle[key].views += 1;
        const seconds = Number(row.duration_seconds || 0);
        if (seconds > 0) {
          durationSum[key] = (durationSum[key] || 0) + seconds;
          durationCount[key] = (durationCount[key] || 0) + 1;
          totalDuration += seconds;
          totalWithDuration += 1;
        }
      });
    }

    Object.keys(byArticle).forEach((rawKey) => {
      const key = Number(rawKey);
      const count = durationCount[key] || 0;
      byArticle[key].avgSeconds = count > 0 ? Math.round((durationSum[key] || 0) / count) : 0;
    });

    const views = Object.values(byArticle).reduce((sum, item) => sum + item.views, 0);
    return {
      articles: ids.length,
      views,
      avgSeconds: totalWithDuration > 0 ? Math.round(totalDuration / totalWithDuration) : 0,
      byArticle,
      daily: buildDailySeries(dayViews),
    };
  } catch {
    return empty;
  }
}

/** Formate une durée en secondes (« 2 min 15 s »). */
export function formatReadDuration(seconds: number): string {
  const value = Math.max(0, Math.round(seconds));
  if (value < 60) return `${value} s`;
  const min = Math.floor(value / 60);
  const sec = value % 60;
  return sec > 0 ? `${min} min ${sec} s` : `${min} min`;
}

export interface VisitCounts {
  total: number;
  byArticle: Record<number, number>;
}

export async function getVisitCounts(): Promise<VisitCounts> {
  const byArticle: Record<number, number> = {};
  let total = 0;
  try {
    const { data } = await supabase.from('blog_visits').select('article_id');
    (data || []).forEach((row: { article_id: number | null }) => {
      total += 1;
      if (row.article_id != null) {
        byArticle[row.article_id] = (byArticle[row.article_id] || 0) + 1;
      }
    });
  } catch {
    return { total: 0, byArticle };
  }
  return { total, byArticle };
}

/** Villes proposées à la rédaction (table `ville`). */
export async function listBlogCities(): Promise<string[]> {
  try {
    const { data, error } = await supabase
      .from('ville')
      .select('nom_ville')
      .order('nom_ville', { ascending: true })
      .limit(300);
    if (error) throw error;
    const seen = new Set<string>();
    const out: string[] = [];
    (data || []).forEach((row: { nom_ville: string | null }) => {
      const name = String(row.nom_ville || '').trim();
      if (!name) return;
      const key = name.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(name);
    });
    return out;
  } catch {
    return [];
  }
}

/** Nom affiché de l'auteur : « Rédigé par … ». */
export function articleAuthorName(
  article: Pick<BlogArticle, 'author_name' | 'idcommerce' | 'author_id'>,
): string {
  const stored = String(article.author_name || '').trim();
  if (stored) return stored;
  return article.idcommerce ? 'La boutique' : 'Équipe Zifek';
}

/** Ville affichée d'un article (null = article global). */
export function articleCityLabel(article: Pick<BlogArticle, 'ville'>): string {
  const city = String(article.ville || '').trim();
  return city || 'Toutes les villes';
}

/**
 * Filtre par ville : un article « global » (sans ville) concerne toutes les
 * villes, il reste donc visible quel que soit le filtre choisi.
 */
export function matchesCity(article: Pick<BlogArticle, 'ville'>, city: string): boolean {
  const wanted = String(city || '').trim().toLowerCase();
  if (!wanted) return true;
  const value = String(article.ville || '').trim().toLowerCase();
  return !value || value === wanted;
}

export function tagList(tags: string | null): string[] {
  return String(tags || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

/** Rendu simple : titres, listes, gras et paragraphes. */
export function articleParagraphs(content: string | null): { type: 'h2' | 'h3' | 'p' | 'li' | 'quote'; text: string }[] {
  return String(content || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      if (line.startsWith('### ')) return { type: 'h3' as const, text: line.slice(4) };
      if (line.startsWith('## ')) return { type: 'h2' as const, text: line.slice(3) };
      if (line.startsWith('# ')) return { type: 'h2' as const, text: line.slice(2) };
      if (line.startsWith('> ')) return { type: 'quote' as const, text: line.slice(2) };
      if (line.startsWith('- ') || line.startsWith('* ')) return { type: 'li' as const, text: line.slice(2) };
      return { type: 'p' as const, text: line };
    });
}

export function readingMinutes(content: string | null): number {
  const words = String(content || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 200));
}

export function formatArticleDate(value: string | null): string {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}