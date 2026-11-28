import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import {
  formatArticleDate,
  listPublishedArticles,
  listPublishedArticlesForCommerce,
  readingMinutes,
  tagList,
  type BlogArticle,
} from '@/lib/blog';
import { blogCategoryPath, listVisibleBlogCategories, type BlogCategory } from '@/lib/blogCategories';

const FALLBACK_COVER =
  'https://readdy.ai/api/search-image?query=Minimal%20editorial%20flat%20lay%20with%20notebook%2C%20pencil%20and%20coffee%20on%20a%20warm%20beige%20desk%2C%20soft%20natural%20light%2C%20clean%20neutral%20tones%2C%20high%20detail%20product%20photography&width=900&height=560&seq=marketplace-home-blog-cover-2026&orientation=landscape';

const SHOWN = 3;

/**
 * Bloc « Blog » de la page d'accueil d'une marketplace native.
 * Priorité aux articles publiés par la marketplace elle-même ; à défaut,
 * les derniers articles publics du blog Zifek sont proposés pour que la
 * page d'accueil ne reste jamais vide sur ce bloc.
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
          rows = await listPublishedArticlesForCommerce(Number(tenant.id), 30).catch(() => [] as BlogArticle[]);
        }
        if (rows.length === 0) {
          rows = await listPublishedArticles(30).catch(() => [] as BlogArticle[]);
        }
        if (!alive) return;
        setArticles(rows);
        if (rows.length > 0) {
          const cats = await listVisibleBlogCategories().catch(() => [] as BlogCategory[]);
          if (alive) {
            const used = new Set(rows.map((row) => Number(row.category_id || 0)));
            setCategories(cats.filter((cat) => used.has(Number(cat.id))).slice(0, 6));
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
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="text-lg md:text-xl font-bold font-heading text-foreground-950 flex items-center">
              <i className="ri-article-line mr-2 text-primary-500"></i>
              Le blog
            </h2>
            <p className="text-xs text-foreground-500 mt-1">
              Conseils, guides et actualités pour mieux vendre et gérer votre activité.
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
          <div className="mb-5 flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => (
              <Link
                key={cat.id}
                to={blogCategoryPath(cat)}
                className="px-3 py-1.5 rounded-full bg-background-50 text-foreground-700 border border-background-200/70 text-[11px] font-semibold whitespace-nowrap no-underline hover:bg-background-200/50 transition-colors"
              >
                {cat.nom}
              </Link>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-5">
          {shown.map((a) => (
            <Link
              key={a.id}
              to={`/blog/${a.slug || a.id}`}
              className="group flex flex-col bg-background-50 border border-background-200/70 rounded-lg overflow-hidden no-underline hover:border-primary-200 transition-colors"
            >
              <div className="w-full aspect-[16/10] overflow-hidden bg-background-100">
                <img
                  src={a.cover_image || FALLBACK_COVER}
                  alt={a.title}
                  title={`${a.title} — blog`}
                  className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-500"
                />
              </div>
              <div className="p-3.5 md:p-4 flex-1 flex flex-col">
                <div className="flex flex-wrap gap-1 mb-1.5">
                  {categoryName(a.category_id) && (
                    <span className="px-2 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[10px] font-semibold whitespace-nowrap">
                      {categoryName(a.category_id)}
                    </span>
                  )}
                  {tagList(a.tags).slice(0, 2).map((t) => (
                    <span
                      key={t}
                      className="px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold whitespace-nowrap"
                    >
                      {t}
                    </span>
                  ))}
                </div>
                <h3 className="text-sm font-semibold text-foreground-950 leading-snug line-clamp-2 group-hover:text-primary-700 transition-colors">
                  {a.title}
                </h3>
                {a.excerpt && (
                  <p className="mt-1.5 text-[11px] md:text-xs text-foreground-500 line-clamp-2 flex-1">{a.excerpt}</p>
                )}
                <div className="mt-3 pt-2.5 border-t border-background-200/60 flex items-center justify-between text-[10px] text-foreground-500">
                  <span>{formatArticleDate(a.published_at || a.created_at)}</span>
                  <span className="flex items-center gap-1">
                    <i className="ri-time-line"></i>
                    {readingMinutes(a.content)} min
                  </span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}