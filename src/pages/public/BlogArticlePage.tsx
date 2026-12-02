import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '@/pages/home/components/Navbar';
import Footer from '@/pages/home/components/Footer';
import ArticleContent from '@/components/feature/ArticleContent';
import BlogMediaCarousel from '@/components/feature/BlogMediaCarousel';
import {
  articleAuthorName,
  articleMediaList,
  articleCityLabel,
  formatArticleDate,
  getArticleBySlug,
  getVisitCounts,
  listPublishedArticles,
  readingMinutes,
  tagList,
  trackArticleReading,
  type BlogArticle,
} from '@/lib/blog';
import { blogCategoryPath, listVisibleBlogCategories } from '@/lib/blogCategories';

const FALLBACK_COVER =
  'https://readdy.ai/api/search-image?query=Soft%20editorial%20still%20life%20of%20a%20desk%20with%20paper%20documents%20and%20warm%20beige%20tones%2C%20minimal%20modern%20photography%2C%20subtle%20shadows&width=1200&height=600&seq=blog-article-hero-2026&orientation=landscape';

export default function BlogArticlePage() {
  const { slug } = useParams<{ slug: string }>();
  const [article, setArticle] = useState<BlogArticle | null>(null);
  const [related, setRelated] = useState<BlogArticle[]>([]);
  const [views, setViews] = useState(0);
  const [categoryLink, setCategoryLink] = useState<{ name: string; to: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const stopReadingRef = useRef<(() => void) | null>(null);

  // Enregistre le temps de lecture au moment de quitter la page.
  useEffect(() => () => {
    stopReadingRef.current?.();
    stopReadingRef.current = null;
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!slug) return;
      setLoading(true);
      setCategoryLink(null);
      try {
        const found = await getArticleBySlug(slug);
        if (!alive) return;
        // Le blog public Zifek n'expose QUE les articles de la plateforme.
        // Un article de commerce reste sur le site de sa boutique.
        const visible = found && found.idcommerce == null ? found : null;
        setArticle(visible);
        if (visible) {
          try {
            const dedupeKey = `zifek-blog-view-${visible.id}`;
            const alreadySeen = sessionStorage.getItem(dedupeKey);
            if (!alreadySeen) {
              sessionStorage.setItem(dedupeKey, '1');
              stopReadingRef.current?.();
              stopReadingRef.current = trackArticleReading(visible.id, `/blog/${slug}`);
            }
          } catch {
            stopReadingRef.current?.();
            stopReadingRef.current = trackArticleReading(visible.id, `/blog/${slug}`);
          }
          const counts = await getVisitCounts();
          if (alive) setViews(counts.byArticle[visible.id] || 0);
          if (visible.category_id != null) {
            const categories = await listVisibleBlogCategories().catch(() => []);
            const cat = categories.find((item) => Number(item.id) === Number(visible.category_id));
            if (alive && cat) setCategoryLink({ name: cat.nom, to: blogCategoryPath(cat) });
          }
          const all = await listPublishedArticles(10);
          if (alive) setRelated(all.filter((a) => a.id !== visible.id).slice(0, 6));
        }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Impossible de charger cet article.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [slug]);

  return (
    <div className="min-h-screen bg-background-50">
      <Navbar forceScrolled />

      <main className="pt-20 md:pt-24">
        {loading ? (
          <div className="flex items-center justify-center py-32">
            <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
          </div>
        ) : error ? (
          <div className="max-w-3xl mx-auto px-4 py-24 text-center">
            <i className="ri-error-warning-line text-3xl text-accent-600"></i>
            <p className="mt-3 text-sm text-foreground-600">{error}</p>
          </div>
        ) : !article ? (
          <div className="max-w-3xl mx-auto px-4 py-24 text-center">
            <i className="ri-file-search-line text-3xl text-foreground-300"></i>
            <h1 className="mt-4 text-xl font-bold font-heading text-foreground-950">Article introuvable</h1>
            <p className="mt-2 text-sm text-foreground-600">Cet article n’existe pas ou n’est plus publié.</p>
            <Link
              to="/blog"
              className="inline-flex items-center gap-1.5 mt-5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600 transition-colors"
            >
              <i className="ri-arrow-left-line"></i>Retour au blog
            </Link>
          </div>
        ) : (
          <>
            <div className="w-full h-[260px] md:h-[380px] overflow-hidden bg-background-100">
              <img
                src={article.cover_image || FALLBACK_COVER}
                alt={article.title}
                title={`${article.title} — blog Zifek`}
                className="w-full h-full object-cover object-top"
              />
            </div>

            <article className="max-w-3xl mx-auto px-4 md:px-6 -mt-16 md:-mt-24 relative">
              <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-9">
                <Link to="/blog" className="inline-flex items-center gap-1.5 text-xs text-foreground-500 hover:text-foreground-800 no-underline mb-4">
                  <i className="ri-arrow-left-line"></i>Blog
                </Link>

                <div className="flex flex-wrap gap-1.5 mb-3">
                  {tagList(article.tags).map((t) => (
                    <span key={t} className="px-2.5 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold">
                      {t}
                    </span>
                  ))}
                </div>

                <h1 className="text-2xl md:text-4xl font-bold font-heading text-foreground-950 leading-tight">
                  {article.title}
                </h1>

                {article.excerpt && (
                  <p className="mt-3 text-sm md:text-base text-foreground-600 leading-relaxed">{article.excerpt}</p>
                )}

                <div className="mt-5 pb-5 border-b border-background-200/70 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-foreground-500">
                  {categoryLink && (
                    <Link
                      to={categoryLink.to}
                      className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-accent-100 text-accent-900 font-semibold no-underline hover:bg-accent-200/70 transition-colors"
                    >
                      <i className="ri-price-tag-3-line"></i>
                      {categoryLink.name}
                    </Link>
                  )}
                  <span className="flex items-center gap-1 font-medium text-foreground-700">
                    <i className="ri-user-3-line"></i>
                    Rédigé par {articleAuthorName(article)}
                  </span>
                  <span className="flex items-center gap-1">
                    <i className="ri-map-pin-line"></i>
                    {articleCityLabel(article)}
                  </span>
                  <span className="flex items-center gap-1">
                    <i className="ri-calendar-line"></i>
                    {formatArticleDate(article.published_at || article.created_at)}
                  </span>
                  <span className="flex items-center gap-1">
                    <i className="ri-time-line"></i>
                    {readingMinutes(article.content)} min de lecture
                  </span>
                  <span className="flex items-center gap-1">
                    <i className="ri-eye-line text-accent-600"></i>
                    {views.toLocaleString('fr-FR')} lectures
                  </span>
                </div>

                <div className="mt-6">
                  <ArticleContent content={article.content} />
                </div>

                <BlogMediaCarousel media={articleMediaList(article.media)} title={article.title} />
              </div>
            </article>

            {related.length > 0 && (
              <section className="border-t border-background-200/70 bg-background-100/60">
                <div className="max-w-5xl mx-auto px-4 md:px-6 py-12 md:py-16">
                  <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-secondary-700 mb-1">
                        Continuer la lecture
                      </p>
                      <h2 className="text-lg md:text-xl font-bold font-heading text-foreground-950">
                        Articles suggérés sur ce blog
                      </h2>
                    </div>
                    <Link
                      to="/blog"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-background-50 border border-background-200/70 text-foreground-700 text-xs font-semibold whitespace-nowrap no-underline hover:border-primary-300 hover:text-primary-700 transition-colors"
                    >
                      <i className="ri-article-line"></i>Tous les articles
                    </Link>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {related.map((a) => (
                      <Link
                        key={a.id}
                        to={`/blog/${a.slug || a.id}`}
                        className="group bg-background-50 border border-background-200/70 rounded-lg overflow-hidden no-underline hover:border-primary-300 transition-colors"
                      >
                        <div className="w-full h-36 overflow-hidden bg-background-100">
                          <img
                            src={a.cover_image || FALLBACK_COVER}
                            alt={a.title}
                            title={`${a.title} — blog Zifek`}
                            className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                          />
                        </div>
                        <div className="p-4">
                          <h3 className="text-sm font-semibold text-foreground-950 leading-snug group-hover:text-primary-700 transition-colors line-clamp-2">
                            {a.title}
                          </h3>
                          {a.excerpt && (
                            <p className="mt-1.5 text-[11px] text-foreground-500 leading-snug line-clamp-2">{a.excerpt}</p>
                          )}
                          <div className="mt-2.5 flex items-center justify-between gap-2 text-[10px] text-foreground-400">
                            <span className="flex items-center gap-1 min-w-0 truncate">
                              <i className="ri-user-3-line"></i>
                              {articleAuthorName(a)}
                            </span>
                            <span className="flex items-center gap-1 whitespace-nowrap">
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
            )}
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}