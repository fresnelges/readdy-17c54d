import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/pages/home/components/Navbar';
import Footer from '@/pages/home/components/Footer';
import { listPublishedArticles, slugify, type BlogArticle } from '@/lib/blog';
import {
  blogCategoryPath,
  listVisibleBlogCategories,
  type BlogCategory,
} from '@/lib/blogCategories';

// ─────────────────────────────────────────────────────────────
// Plan du site public : /plan-du-site
// Objectif référencement : une page HTML qui rassemble tous les liens
// importants (catégories d'articles, articles, pages publiques) pour que
// les moteurs de recherche explorent rapidement le site. Un export
// `sitemap.xml` est aussi généré depuis cette page.
// ─────────────────────────────────────────────────────────────

interface StaticPage {
  label: string;
  path: string;
  hint: string;
  icon: string;
}

const STATIC_PAGES: StaticPage[] = [
  { label: 'Accueil', path: '/', hint: 'La plateforme Zifek', icon: 'ri-home-5-line' },
  { label: 'Blog', path: '/blog', hint: 'Guides et conseils', icon: 'ri-article-line' },
  { label: 'Produits', path: '/produits', hint: 'Catalogue public', icon: 'ri-shopping-bag-3-line' },
  { label: 'Services', path: '/services', hint: 'Prestations des professionnels', icon: 'ri-briefcase-4-line' },
  { label: 'Événements', path: '/evenements', hint: 'Agenda public', icon: 'ri-calendar-event-line' },
  { label: 'Hébergements', path: '/hebergements', hint: 'Locations et séjours', icon: 'ri-hotel-line' },
  { label: 'Partenaires', path: '/partenaires', hint: 'Réseau de partenaires', icon: 'ri-hand-heart-line' },
  { label: 'Missions', path: '/missions', hint: 'Missions et campagnes', icon: 'ri-flag-2-line' },
  { label: 'Sport teams', path: '/sportteam', hint: 'Équipes et compositions', icon: 'ri-football-line' },
  { label: 'Communautés', path: '/communautes', hint: 'Annuaire des communautés', icon: 'ri-group-line' },
  { label: 'Témoignages', path: '/temoignages', hint: 'Avis des utilisateurs', icon: 'ri-chat-quote-line' },
  { label: 'Documentation', path: '/documentation', hint: 'Centre d’aide', icon: 'ri-book-open-line' },
  { label: 'API', path: '/api', hint: 'Documentation technique', icon: 'ri-code-s-slash-line' },
  { label: 'Statut du service', path: '/status', hint: 'Disponibilité de la plateforme', icon: 'ri-heart-pulse-line' },
  { label: 'Confidentialité', path: '/confidentialite', hint: 'Données personnelles', icon: 'ri-shield-check-line' },
  { label: 'Conditions d’utilisation', path: '/conditions-utilisation', hint: 'Règles de la plateforme', icon: 'ri-file-paper-2-line' },
];

function baseUrl(): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://zifek.fr';
  const base = typeof __BASE_PATH__ === 'string' ? __BASE_PATH__ : '/';
  return `${origin}${base.replace(/\/$/, '')}`;
}

function absolute(path: string): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  return `${baseUrl()}${clean}`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export default function SiteMapPage() {
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [articles, setArticles] = useState<BlogArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloaded, setDownloaded] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [cats, list] = await Promise.all([
          listVisibleBlogCategories().catch(() => [] as BlogCategory[]),
          listPublishedArticles().catch(() => [] as BlogArticle[]),
        ]);
        if (!alive) return;
        setCategories(cats);
        setArticles(list);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Nombre d'articles par catégorie (pour guider l'exploration).
  const countByCategory = useMemo(() => {
    const map: Record<number, number> = {};
    articles.forEach((article) => {
      const id = Number(article.category_id);
      if (!Number.isFinite(id)) return;
      map[id] = (map[id] || 0) + 1;
    });
    return map;
  }, [articles]);

  const totalUrls = STATIC_PAGES.length + categories.length + articles.length + 1;

  const downloadSitemap = () => {
    const urls: { loc: string; lastmod?: string; priority: string }[] = [
      { loc: absolute('/'), priority: '1.0' },
      { loc: absolute('/plan-du-site'), priority: '0.6' },
      ...STATIC_PAGES.filter((page) => page.path !== '/').map((page) => ({
        loc: absolute(page.path),
        priority: '0.7',
      })),
      ...categories.map((category) => ({
        loc: absolute(blogCategoryPath(category)),
        priority: '0.8',
      })),
      ...articles.map((article) => ({
        loc: absolute(`/blog/${article.slug || article.id}`),
        lastmod: (article.published_at || article.updated_at || article.created_at || '').slice(0, 10) || undefined,
        priority: '0.7',
      })),
    ];

    const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
      .map(
        (entry) =>
          `  <url>\n    <loc>${escapeXml(entry.loc)}</loc>${
            entry.lastmod ? `\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>` : ''
          }\n    <changefreq>weekly</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`,
      )
      .join('\n')}\n</urlset>\n`;

    const blob = new Blob([body], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'sitemap.xml';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 3000);
  };

  return (
    <div className="min-h-screen bg-background-50">
      <Navbar forceScrolled />

      <header className="pt-24 md:pt-32 pb-10 md:pb-14 px-4 md:px-6 lg:px-10 bg-background-100">
        <div className="max-w-6xl mx-auto">
          <nav aria-label="Fil d'ariane" className="flex flex-wrap items-center gap-1.5 text-[11px] text-foreground-500">
            <Link to="/" className="hover:text-primary-700 no-underline">Accueil</Link>
            <i className="ri-arrow-right-s-line text-foreground-300"></i>
            <span className="text-foreground-700 font-semibold">Plan du site</span>
          </nav>

          <span className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-secondary-100 text-secondary-900 text-xs font-semibold">
            <i className="ri-map-2-line"></i>
            Plan du site
          </span>

          <h1 className="mt-3 text-3xl md:text-5xl font-bold font-heading text-foreground-950 leading-tight max-w-3xl">
            Toutes les pages de Zifek, au même endroit
          </h1>
          <p className="mt-3 text-sm md:text-base text-foreground-600 max-w-2xl leading-relaxed">
            Ce plan du site rassemble les catégories d’articles, les derniers articles publiés et les pages
            principales. Il aide les visiteurs à trouver leur chemin et facilite l’exploration par Google.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3 md:gap-6 text-sm text-foreground-600">
            <span className="flex items-center gap-2">
              <i className="ri-price-tag-3-line text-primary-500"></i>
              <strong className="text-foreground-950">{categories.length}</strong> catégories
            </span>
            <span className="flex items-center gap-2">
              <i className="ri-article-line text-accent-600"></i>
              <strong className="text-foreground-950">{articles.length}</strong> articles
            </span>
            <span className="flex items-center gap-2">
              <i className="ri-links-line text-secondary-600"></i>
              <strong className="text-foreground-950">{totalUrls}</strong> adresses
            </span>
          </div>

          <div className="mt-6 flex flex-col sm:flex-row sm:items-center gap-3">
            <button
              type="button"
              onClick={downloadSitemap}
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 transition-colors disabled:opacity-50"
            >
              <i className={downloaded ? 'ri-check-line' : 'ri-download-2-line'}></i>
              {downloaded ? 'Sitemap téléchargé' : 'Télécharger le sitemap XML'}
            </button>
            <p className="text-[11px] text-foreground-500 leading-relaxed">
              Le fichier <code className="rounded bg-background-50 px-1.5 py-0.5">sitemap.xml</code> contient toutes les
              adresses ci-dessous. Déposez-le à la racine de votre domaine puis déclarez-le dans la Search Console.
            </p>
          </div>
        </div>
      </header>

      <main className="px-4 md:px-6 lg:px-10 py-10 md:py-14">
        <div className="max-w-6xl mx-auto space-y-10 md:space-y-14">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
            </div>
          ) : (
            <>
              {/* Catégories d'articles */}
              <section aria-labelledby="sitemap-categories">
                <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
                  <div>
                    <h2 id="sitemap-categories" className="text-xl md:text-2xl font-bold font-heading text-foreground-950">
                      Catégories d’articles
                    </h2>
                    <p className="text-sm text-foreground-500 mt-1">
                      Chaque catégorie possède sa propre page, pensée pour le référencement.
                    </p>
                  </div>
                  <Link
                    to="/blog"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700 no-underline hover:text-primary-800 whitespace-nowrap"
                  >
                    Voir le blog
                    <i className="ri-arrow-right-line"></i>
                  </Link>
                </div>

                {categories.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-background-300/70 px-5 py-8 text-center">
                    <i className="ri-price-tag-3-line text-2xl text-foreground-300"></i>
                    <p className="mt-2 text-sm text-foreground-600">Aucune catégorie publique pour le moment.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {categories.map((category) => (
                      <Link
                        key={category.id}
                        to={blogCategoryPath(category)}
                        className="group flex items-start gap-3 rounded-lg border border-background-200/70 bg-background-50 p-3.5 no-underline hover:border-primary-200 transition-colors"
                      >
                        <span className="w-9 h-9 flex-shrink-0 rounded-lg bg-accent-100 text-accent-900 flex items-center justify-center">
                          <i className="ri-price-tag-3-line"></i>
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-foreground-950 truncate group-hover:text-primary-700 transition-colors">
                            {category.nom}
                          </span>
                          <span className="block text-[11px] text-foreground-500 line-clamp-2">
                            {category.description || `Tous les articles de la catégorie ${category.nom}.`}
                          </span>
                          <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-secondary-800">
                            <i className="ri-file-text-line"></i>
                            {countByCategory[category.id] || 0} article(s)
                          </span>
                        </span>
                        <i className="ri-arrow-right-up-line text-foreground-300 group-hover:text-primary-500 transition-colors"></i>
                      </Link>
                    ))}
                  </div>
                )}
              </section>

              {/* Articles */}
              <section aria-labelledby="sitemap-articles">
                <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
                  <div>
                    <h2 id="sitemap-articles" className="text-xl md:text-2xl font-bold font-heading text-foreground-950">
                      Derniers articles
                    </h2>
                    <p className="text-sm text-foreground-500 mt-1">
                      {articles.length} article(s) publié(s), classés du plus récent au plus ancien.
                    </p>
                  </div>
                </div>

                {articles.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-background-300/70 px-5 py-8 text-center">
                    <i className="ri-article-line text-2xl text-foreground-300"></i>
                    <p className="mt-2 text-sm text-foreground-600">Aucun article publié pour le moment.</p>
                  </div>
                ) : (
                  <div className="rounded-lg border border-background-200/70 overflow-hidden">
                    <ul className="divide-y divide-background-200/60">
                      {articles.slice(0, 60).map((article) => (
                        <li key={article.id}>
                          <Link
                            to={`/blog/${article.slug || article.id}`}
                            className="flex items-center gap-3 px-4 py-3 no-underline hover:bg-background-100/60 transition-colors"
                          >
                            <i className="ri-article-line text-foreground-400"></i>
                            <span className="min-w-0 flex-1">
                              <span className="block text-sm font-medium text-foreground-900 truncate">
                                {article.title}
                              </span>
                              <span className="block text-[11px] text-foreground-400 truncate">
                                /blog/{article.slug || article.id}
                              </span>
                            </span>
                            <i className="ri-arrow-right-s-line text-foreground-300"></i>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              {/* Pages principales */}
              <section aria-labelledby="sitemap-pages">
                <h2 id="sitemap-pages" className="text-xl md:text-2xl font-bold font-heading text-foreground-950 mb-4">
                  Pages principales
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {STATIC_PAGES.map((page) => (
                    <Link
                      key={page.path}
                      to={page.path}
                      className="group flex items-center gap-3 rounded-lg border border-background-200/70 bg-background-50 p-3 no-underline hover:border-primary-200 transition-colors"
                    >
                      <span className="w-8 h-8 flex-shrink-0 rounded-lg bg-background-100 text-foreground-600 flex items-center justify-center">
                        <i className={`${page.icon} text-sm`}></i>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium text-foreground-900 truncate group-hover:text-primary-700 transition-colors">
                          {page.label}
                        </span>
                        <span className="block text-[11px] text-foreground-400 truncate">{page.hint}</span>
                      </span>
                      <span className="text-[10px] text-foreground-300 font-mono truncate max-w-[110px]">{page.path}</span>
                    </Link>
                  ))}
                </div>
              </section>
            </>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}