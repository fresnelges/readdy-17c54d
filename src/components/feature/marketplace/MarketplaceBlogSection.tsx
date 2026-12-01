import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import {
  articleAuthorName,
  articleCityLabel,
  formatArticleDate,
  listPublishedArticlesForCommerce,
  readingMinutes,
  type BlogArticle,
} from '@/lib/blog';
import { blogCategoryPath, listVisibleBlogCategories, type BlogCategory } from '@/lib/blogCategories';

const FALLBACK_COVER =
  'https://readdy.ai/api/search-image?query=Minimal%20editorial%20flat%20lay%20with%20notebook%2C%20pencil%20and%20coffee%20on%20a%20warm%20beige%20desk%2C%20soft%20natural%20light%2C%20clean%20neutral%20tones%2C%20high%20detail%20product%20photography&width=600&height=420&seq=marketplace-home-blog-cover-2026&orientation=landscape';

/** 3 colonnes × 3 lignes : le bloc reste compact sur l'accueil. */
const SHOWN = 9;

/**
 * Bloc « Blog » de la page d'accueil d'une marketplace native.
 * Seuls les articles publiés par la marketplace elle-même sont affichés :
 * les articles du blog Zifek (superadmin) restent sur zifek.fr.
 */
export default function MarketplaceBlogSection() {
  const { tenant, isTenant } = useTenant();
  const [articles, setArticles] = useState<BlogArticle[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        let rows: BlogArticle[] = [];
        if (isTenant && tenant?.id) {
          rows = await listPublishedArticlesForCommerce(Number(tenant.id), 24).catch(() => [] as BlogArticle[]);
        }
        if (!alive) return;
        setArticles(rows);
        if (rows.length > 0) {
          const cats = await listVisibleBlogCategories().catch(() => [] as BlogCategory[]);
          if (alive) {
            const used = new Set(rows.map((row) => Number(row.category_id || 0)));
            setCategories(cats.filter((cat) => used.has(Number(cat.id))).slice(0, 8));
          }
        }
      } catch {
        /* silencieux */
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [isTenant, tenant?.id]);

  if (loading || articles.length === 0) return null;

  const shown = articles.slice(0, SHOWN);
  const categoryName = (id: number | null): string => {
    if (id == null) return '';
    return categories.find((cat) => Number(cat.id) === Number(id))?.nom || '';
  };

  return (
    <section className="py-10 md:py-14 bg-background-100/50">
      <div className="w-full max-w-7xl mx-auto px-4 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
          <div>
            <h2 className="text-lg md:text-xl font-bold font-heading text-foreground-950 flex flex-wrap items-center gap-2">
              <span className="flex items-center">
                <i className="ri-article-line mr-2 text-primary-500"></i>
                Le blog
              </span>
              <span className="text-[11px] md:text-xs font-bold uppercase tracking-wider text-red-600 whitespace-nowrap">
                Alerte info
              </span>
            </h2>
            <p className="text-xs text-foreground-500 mt-1">
              Conseils, guides et actualités de la maison.
            </p>
          </div>
          <Link
            to="/blog"
            className="text-sm font-medium text-primary-600 hover:text-primary-700 no-underline whitespace-nowrap"
          >
            Tous les articles <i className="ri-arrow-right-line ml-1"></i>
          </Link>
        </div>

        {categories.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={blogCategoryPath(cat)}
                className="px-2.5 py-1 rounded-full bg-background-50 text-foreground-600 border border-background-200/70 text-[10px] font-semibold whitespace-nowrap no-underline hover:bg-background-200/50 transition-colors"
              >
                {cat.nom}
              </Link>
            ))}
          </div>
        )}

        {/* 3 × 3 : petites cartes alignées quelle que soit la largeur. */}
        <div className="grid grid-cols-3 gap-2 md:gap-3">
          {shown.map((a) => (
            <Link
              key={a.id}
              to={`/blog/${a.slug || a.id}`}
              className="group flex flex-col bg-background-50 border border-background-200/70 rounded-lg overflow-hidden no-underline hover:border-primary-200 transition-colors"
            >
              <div className="w-full aspect-[4/3] overflow-hidden bg-background-100">
                <img
                  src={a.cover_image || FALLBACK_COVER}
                  alt={a.title}
                  title={`${a.title} — blog`}
                  className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-500"
                />
              </div>
              <div className="p-2 md:p-2.5 flex-1 flex flex-col">
                {categoryName(a.category_id) && (
                  <span className="inline-flex w-fit max-w-full items-center gap-1 px-1.5 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[9px] font-semibold mb-1 truncate">
                    {categoryName(a.category_id)}
                  </span>
                )}
                <h3 className="text-[11px] md:text-xs font-semibold text-foreground-950 leading-snug line-clamp-2 group-hover:text-primary-700 transition-colors">
                  {a.title}
                </h3>
                <p className="mt-1 text-[9px] md:text-[10px] font-medium text-foreground-600 truncate">
                  Rédigé par {articleAuthorName(a)}
                </p>
                <div className="mt-auto pt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] md:text-[10px] text-foreground-400">
                  <span className="flex items-center gap-1 truncate">
                    <i className="ri-map-pin-line"></i>
                    {articleCityLabel(a)}
                  </span>
                  <span className="hidden sm:flex items-center gap-1">
                    <i className="ri-time-line"></i>
                    {readingMinutes(a.content)} min
                  </span>
                  <span className="hidden md:inline">{formatArticleDate(a.published_at || a.created_at)}</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}