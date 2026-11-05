import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import {
  formatArticleDate,
  listPublishedArticlesForCommerce,
  readingMinutes,
  tagList,
  type BlogArticle,
} from '@/lib/blog';

const FALLBACK_COVER =
  'https://readdy.ai/api/search-image?query=Minimal%20editorial%20flat%20lay%20with%20notebook%2C%20pencil%20and%20coffee%20on%20a%20warm%20beige%20desk%2C%20soft%20natural%20light%2C%20clean%20neutral%20tones%2C%20high%20detail%20product%20photography&width=900&height=560&seq=marketplace-home-blog-cover-2026&orientation=landscape';

/**
 * Bloc « Blog » de la page d'accueil d'une marketplace native.
 * Affiche les 3 derniers articles publiés par le marchand ; le reste est
 * accessible depuis la page /blog (bouton « Tous les articles »).
 * Si aucun article n'est publié, le bloc n'est pas affiché.
 */
export default function MarketplaceBlogSection() {
  const { tenant, isTenant } = useTenant();
  const [articles, setArticles] = useState<BlogArticle[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        if (!isTenant || !tenant?.id) return;
        const rows = await listPublishedArticlesForCommerce(Number(tenant.id), 30);
        if (alive) setArticles(rows);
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

  const shown = articles.slice(0, 3);

  return (
    <section className="py-10 md:py-14 bg-background-100/50">
      <div className="w-full max-w-7xl mx-auto px-4 md:px-6">
        <div className="flex items-end justify-between gap-3 mb-6">
          <h2 className="text-lg md:text-xl font-bold font-heading text-foreground-950 flex items-center">
            <i className="ri-article-line mr-2 text-primary-500"></i>
            Le blog
          </h2>
          <Link
            to="/blog"
            className="text-sm font-medium text-primary-600 hover:text-primary-700 no-underline whitespace-nowrap"
          >
            Tous les articles <i className="ri-arrow-right-line ml-1"></i>
          </Link>
        </div>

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
                {tagList(a.tags).length > 0 && (
                  <div className="flex flex-wrap gap-1 mb-1.5">
                    {tagList(a.tags).slice(0, 2).map((t) => (
                      <span
                        key={t}
                        className="px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold whitespace-nowrap"
                      >
                        {t}
                      </span>
                    ))}
                  </div>
                )}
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