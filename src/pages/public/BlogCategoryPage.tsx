import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '@/pages/home/components/Navbar';
import Footer from '@/pages/home/components/Footer';
import {
  articleAuthorName,
  articleCityLabel,
  formatArticleDate,
  getVisitCounts,
  listPublishedArticlesByCategory,
  readingMinutes,
  recordBlogVisit,
  tagList,
  type BlogArticle,
  type VisitCounts,
} from '@/lib/blog';
import {
  BLOG_CATEGORY_FALLBACK_COVER,
  blogCategoryPath,
  findBlogCategoryBySlug,
  listVisibleBlogCategories,
  type BlogCategory,
} from '@/lib/blogCategories';

// ─────────────────────────────────────────────────────────────
// Page publique d'une catégorie d'articles : /blog/categorie/<slug>
// Objectif SEO : une URL propre et stable par catégorie, un titre H1
// explicite, une description, un maillage interne vers les articles et
// les autres catégories.
// ─────────────────────────────────────────────────────────────

const FALLBACK_COVER =
  'https://readdy.ai/api/search-image?query=Minimal%20editorial%20desk%20scene%20with%20notebook%2C%20warm%20neutral%20tones%2C%20soft%20daylight%2C%20clean%20modern%20composition&width=800&height=500&seq=blog-category-article-cover-2026&orientation=landscape';

function setMeta(name: string, content: string): void {
  let el = document.head.querySelector(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export default function BlogCategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  const [category, setCategory] = useState<BlogCategory | null>(null);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [articles, setArticles] = useState<BlogArticle[]>([]);
  const [counts, setCounts] = useState<VisitCounts>({ total: 0, byArticle: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!slug) {
        setError('Catégorie introuvable.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const [found, allCategories] = await Promise.all([
          findBlogCategoryBySlug(slug),
          listVisibleBlogCategories().catch(() => [] as BlogCategory[]),
        ]);
        if (!alive) return;
        setCategories(allCategories);
        setCategory(found);
        if (!found) {
          setArticles([]);
          return;
        }
        const [list, visits] = await Promise.all([
          listPublishedArticlesByCategory(found.id),
          getVisitCounts().catch(() => ({ total: 0, byArticle: {} }) as VisitCounts),
        ]);
        if (!alive) return;
        setArticles(list);
        setCounts(visits);
        void recordBlogVisit(null, `/blog/categorie/${slug}`);
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Impossible de charger cette catégorie.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [slug]);

  // Métadonnées de référencement (titre, description, URL canonique).
  useEffect(() => {
    if (!category) return undefined;
    const previousTitle = document.title;
    const description = (category.description || '').trim()
      || `Tous les articles de la catégorie ${category.nom} sur le blog Zifek : conseils, guides et nouveautés pour développer votre commerce.`;
    document.title = `${category.nom} — articles du blog Zifek`;
    setMeta('description', description.slice(0, 158));
    setMeta('keywords', `${category.nom}, blog zifek, articles ${category.nom}, conseils commerce`);

    let canonical = document.head.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    const path = `/blog/categorie/${slug}`;
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://zifek.fr';
    canonical.setAttribute('href', `${base}${path}`);
    return () => {
      document.title = previousTitle;
    };
  }, [category, slug]);

  const otherCategories = useMemo(
    () => categories.filter((item) => !category || item.id !== category.id).slice(0, 8),
    [categories, category],
  );

  const featured = articles[0];
  const rest = articles.slice(1);

  return (
    <div className="min-h-screen bg-background-50">
      <Navbar forceScrolled />

      <header className="pt-24 md:pt-32 pb-10 md:pb-14 px-4 md:px-6 lg:px-10 bg-background-100">
        <div className="max-w-6xl mx-auto">
          <nav aria-label="Fil d'ariane" className="flex flex-wrap items-center gap-1.5 text-[11px] text-foreground-500">
            <Link to="/" className="hover:text-primary-700 no-underline">Accueil</Link>
            <i className="ri-arrow-right-s-line text-foreground-300"></i>
            <Link to="/blog" className="hover:text-primary-700 no-underline">Blog</Link>
            <i className="ri-arrow-right-s-line text-foreground-300"></i>
            <span className="text-foreground-700 font-semibold truncate max-w-[220px]">
              {category ? category.nom : 'Catégorie'}
            </span>
          </nav>

          <span className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-100 text-accent-900 text-xs font-semibold">
            <i className="ri-price-tag-3-line"></i>
            Catégorie
          </span>

          <h1 className="mt-3 text-3xl md:text-5xl font-bold font-heading text-foreground-950 leading-tight max-w-3xl">
            {category ? category.nom : loading ? 'Chargement…' : 'Catégorie introuvable'}
          </h1>

          {category?.description && (
            <p className="mt-3 text-sm md:text-base text-foreground-600 max-w-2xl leading-relaxed">
              {category.description}
            </p>
          )}

          <div className="mt-5 flex flex-wrap items-center gap-3 md:gap-6 text-sm text-foreground-600">
            <span className="flex items-center gap-2">
              <i className="ri-file-text-line text-primary-500"></i>
              <strong className="text-foreground-950">{articles.length}</strong> articles
            </span>
            {counts.total > 0 && (
              <span className="flex items-center gap-2">
                <i className="ri-eye-line text-accent-600"></i>
                <strong className="text-foreground-950">{counts.total.toLocaleString('fr-FR')}</strong> lectures
              </span>
            )}
            <Link
              to="/blog"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700 no-underline hover:text-primary-800"
            >
              <i className="ri-arrow-left-line"></i>
              Tout le blog
            </Link>
          </div>

          {otherCategories.length > 0 && (
            <div className="mt-5 flex flex-wrap items-center gap-1.5">
              {otherCategories.map((item) => (
                <Link
                  key={item.id}
                  to={blogCategoryPath(item)}
                  className="px-3 py-1.5 rounded-full bg-background-50 text-foreground-700 border border-background-200/70 text-[11px] font-semibold whitespace-nowrap no-underline hover:bg-background-200/40 transition-colors"
                >
                  {item.nom}
                </Link>
              ))}
            </div>
          )}
        </div>
      </header>

      <main className="px-4 md:px-6 lg:px-10 py-10 md:py-14">
        <div className="max-w-6xl mx-auto">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
            </div>
          ) : error ? (
            <div className="py-16 text-center">
              <i className="ri-error-warning-line text-3xl text-accent-600"></i>
              <p className="mt-3 text-sm text-foreground-600">{error}</p>
            </div>
          ) : !category ? (
            <div className="py-20 text-center bg-background-50 border border-background-200/70 rounded-lg">
              <i className="ri-folder-unknow-line text-3xl text-foreground-300"></i>
              <h2 className="mt-3 text-base font-bold text-foreground-900">Cette catégorie n’existe pas</h2>
              <p className="mt-1 text-sm text-foreground-600">Elle a peut-être été renommée ou masquée.</p>
              <Link
                to="/blog"
                className="inline-flex items-center gap-1.5 mt-5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600 transition-colors"
              >
                <i className="ri-arrow-left-line"></i>
                Retour au blog
              </Link>
            </div>
          ) : articles.length === 0 ? (
            <div className="py-20 text-center bg-background-50 border border-background-200/70 rounded-lg px-6">
              <i className="ri-article-line text-3xl text-foreground-300"></i>
              <h2 className="mt-3 text-base font-bold text-foreground-900">Aucun article publié dans cette catégorie</h2>
              <p className="mt-1 text-sm text-foreground-600">
                Les prochains articles de « {category.nom} » apparaîtront ici dès leur publication.
              </p>
              <Link
                to="/blog"
                className="inline-flex items-center gap-1.5 mt-5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600 transition-colors"
              >
                Voir tous les articles
              </Link>
            </div>
          ) : (
            <>
              {featured && (
                <Link
                  to={`/blog/${featured.slug || featured.id}`}
                  className="group grid grid-cols-1 lg:grid-cols-2 gap-6 md:gap-8 items-stretch bg-background-100 rounded-lg overflow-hidden no-underline mb-10"
                >
                  <div className="w-full h-56 lg:h-full min-h-[220px] overflow-hidden">
                    <img
                      src={featured.cover_image || FALLBACK_COVER}
                      alt={featured.title}
                      title={`${featured.title} — ${category.nom} — blog Zifek`}
                      className="w-full h-full object-cover object-top group-hover:scale-[1.02] transition-transform duration-500"
                    />
                  </div>
                  <div className="p-5 md:p-8 flex flex-col justify-center">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-accent-700">
                      À la une · {category.nom}
                    </span>
                    <h2 className="mt-2 text-xl md:text-3xl font-bold font-heading text-foreground-950 leading-snug group-hover:text-primary-700 transition-colors">
                      {featured.title}
                    </h2>
                    {featured.excerpt && (
                      <p className="mt-3 text-sm text-foreground-600 leading-relaxed line-clamp-3">{featured.excerpt}</p>
                    )}
                    <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-foreground-500">
                      <span className="flex items-center gap-1 font-medium text-foreground-700">
                        <i className="ri-user-3-line"></i>
                        Rédigé par {articleAuthorName(featured)}
                      </span>
                      <span className="flex items-center gap-1">
                        <i className="ri-map-pin-line"></i>
                        {articleCityLabel(featured)}
                      </span>
                      <span className="flex items-center gap-1">
                        <i className="ri-calendar-line"></i>
                        {formatArticleDate(featured.published_at || featured.created_at)}
                      </span>
                      <span className="flex items-center gap-1">
                        <i className="ri-time-line"></i>
                        {readingMinutes(featured.content)} min de lecture
                      </span>
                      <span className="flex items-center gap-1">
                        <i className="ri-eye-line text-accent-600"></i>
                        {(counts.byArticle[featured.id] || 0).toLocaleString('fr-FR')} vues
                      </span>
                    </div>
                  </div>
                </Link>
              )}

              <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-5">
                {rest.map((article) => (
                  <Link
                    key={article.id}
                    to={`/blog/${article.slug || article.id}`}
                    className="group flex flex-col bg-background-50 border border-background-200/70 rounded-lg overflow-hidden no-underline hover:border-primary-200 transition-colors"
                  >
                    <div className="w-full h-40 overflow-hidden bg-background-100">
                      <img
                        src={article.cover_image || FALLBACK_COVER}
                        alt={article.title}
                        title={`${article.title} — ${category.nom} — blog Zifek`}
                        className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-500"
                      />
                    </div>
                    <div className="p-4 md:p-5 flex-1 flex flex-col">
                      <div className="flex flex-wrap gap-1.5 mb-2">
                        {tagList(article.tags).slice(0, 2).map((tag) => (
                          <span
                            key={tag}
                            className="px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                      <h3 className="text-base font-semibold text-foreground-950 leading-snug group-hover:text-primary-700 transition-colors">
                        {article.title}
                      </h3>
                      {article.excerpt && (
                        <p className="mt-2 text-xs text-foreground-600 line-clamp-3 flex-1">{article.excerpt}</p>
                      )}
                      <p className="mt-2 text-[11px] font-medium text-foreground-700 flex items-center gap-1 truncate">
                        <i className="ri-user-3-line"></i>
                        Rédigé par {articleAuthorName(article)}
                      </p>
                      <div className="mt-2 pt-3 border-t border-background-200/70 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-foreground-500">
                        <span className="flex items-center gap-1">
                          <i className="ri-map-pin-line"></i>
                          {articleCityLabel(article)}
                        </span>
                        <span>{formatArticleDate(article.published_at || article.created_at)}</span>
                        <span className="flex items-center gap-1">
                          <i className="ri-eye-line"></i>
                          {(counts.byArticle[article.id] || 0).toLocaleString('fr-FR')}
                        </span>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>

              <div className="mt-12 rounded-lg overflow-hidden bg-background-100 border border-background-200/70 grid grid-cols-1 md:grid-cols-2 items-center">
                <div className="w-full h-40 md:h-52 overflow-hidden">
                  <img
                    src={category.image_couverture || BLOG_CATEGORY_FALLBACK_COVER}
                    alt={`Catégorie ${category.nom}`}
                    title={`${category.nom} — blog Zifek`}
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="p-5 md:p-8">
                  <h2 className="text-lg md:text-xl font-bold font-heading text-foreground-950">
                    Explorer la catégorie {category.nom}
                  </h2>
                  <p className="mt-2 text-sm text-foreground-600 leading-relaxed">
                    Retrouvez tous les conseils de cette catégorie, et parcourez les autres sujets du blog pour aller
                    plus loin dans la gestion de votre commerce.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Link
                      to="/blog"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
                    >
                      <i className="ri-article-line"></i>
                      Tous les articles
                    </Link>
                    <Link
                      to="/blog"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-background-50 text-foreground-700 border border-background-200/70 text-sm font-semibold no-underline hover:bg-background-200/40 transition-colors whitespace-nowrap"
                    >
                      <i className="ri-search-line"></i>
                      Rechercher un sujet
                    </Link>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}