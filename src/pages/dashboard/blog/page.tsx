import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import {
  articleAuthorName,
  articleCityLabel,
  formatArticleDate,
  formatReadDuration,
  getCommerceBlogStats,
  listArticlesForCommerce,
  type BlogArticle,
  type CommerceBlogStats,
} from '@/lib/blog';
import { listBlogCategories, type BlogCategory } from '@/lib/blogCategories';
import BlogViewsChart from './components/BlogViewsChart';

// ─────────────────────────────────────────────────────────────
// Blog du marchand — liste des articles.
// La rédaction se fait désormais dans une page dédiée
// (/dashboard/blog/new et /dashboard/blog/<id>/edit), et les
// catégories se gèrent dans /dashboard/blog/categories.
// ─────────────────────────────────────────────────────────────

export default function MerchantBlogPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const commerceId = Number(user?.id || 0);

  const [articles, setArticles] = useState<BlogArticle[]>([]);
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [stats, setStats] = useState<CommerceBlogStats>({ articles: 0, views: 0, avgSeconds: 0, byArticle: {}, daily: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'none' | number>('all');
  const [notice, setNotice] = useState('');
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [notionBusy, setNotionBusy] = useState<number | null>(null);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkNotion, setBulkNotion] = useState<{ done: number; total: number } | null>(null);

  const load = useCallback(async () => {
    if (!commerceId) {
      setArticles([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [list, cats, blogStats] = await Promise.all([
        listArticlesForCommerce(commerceId),
        listBlogCategories(commerceId).catch(() => [] as BlogCategory[]),
        getCommerceBlogStats(commerceId).catch(() => ({ articles: 0, views: 0, avgSeconds: 0, byArticle: {}, daily: [] })),
      ]);
      setArticles(list);
      setCategories(cats);
      setStats(blogStats);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger les articles.');
    } finally {
      setLoading(false);
    }
  }, [commerceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return articles.filter((article) => {
      if (filter === 'published' && article.status !== 'published') return false;
      if (filter === 'draft' && article.status !== 'draft') return false;
      if (categoryFilter === 'none' && article.category_id != null) return false;
      if (typeof categoryFilter === 'number' && Number(article.category_id || 0) !== categoryFilter) return false;
      if (!q) return true;
      return `${article.title} ${article.excerpt || ''} ${article.tags || ''}`.toLowerCase().includes(q);
    });
  }, [articles, search, filter, categoryFilter]);

  const toast = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 4500);
  };

  const categoryName = (id: number | null): string => {
    if (id == null) return '';
    return categories.find((category) => category.id === Number(id))?.nom || '';
  };

  const togglePublish = async (article: BlogArticle) => {
    const publish = article.status !== 'published';
    try {
      const { error: updateError } = await supabase
        .from('blog_articles')
        .update({
          status: publish ? 'published' : 'draft',
          published_at: publish ? new Date().toISOString() : null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', article.id);
      if (updateError) throw updateError;
      await load();
      toast(publish ? 'Article publié.' : 'Article repassé en brouillon.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Changement de statut impossible.');
    }
  };

  const sendToNotion = async (article: BlogArticle) => {
    setNotionBusy(article.id);
    try {
      const articleUrl = `${window.location.origin}/blog/${article.slug || article.id}`;
      const { data, error: fnError } = await supabase.functions.invoke('notion-connect', {
        body: {
          action: 'push-article',
          title: article.title,
          excerpt: article.excerpt || '',
          content: article.content || '',
          tags: article.tags || '',
          url: articleUrl,
          coverImage: article.cover_image || '',
        },
      });
      if (fnError) throw new Error(fnError.message || 'Envoi impossible');
      const payload = (data || {}) as { ok?: boolean; error?: string };
      if (payload.ok !== true) throw new Error(payload.error || 'Notion n’a pas accepté l’article.');
      toast('Article envoyé dans votre base Notion.');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Envoi vers Notion impossible.');
    } finally {
      setNotionBusy(null);
    }
  };

  const toggleSelected = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const sendBulkToNotion = async () => {
    const targets = articles.filter((article) => selectedIds.includes(article.id));
    if (targets.length === 0) return;
    setBulkNotion({ done: 0, total: targets.length });
    let ok = 0;
    let failed = 0;
    for (const article of targets) {
      try {
        const articleUrl = `${window.location.origin}/blog/${article.slug || article.id}`;
        const { data, error: fnError } = await supabase.functions.invoke('notion-connect', {
          body: {
            action: 'push-article',
            title: article.title,
            excerpt: article.excerpt || '',
            content: article.content || '',
            tags: article.tags || '',
            url: articleUrl,
            coverImage: article.cover_image || '',
          },
        });
        if (fnError) throw new Error(fnError.message || 'Envoi impossible');
        const payload = (data || {}) as { ok?: boolean; error?: string };
        if (payload.ok !== true) throw new Error(payload.error || 'Notion a refusé l’article.');
        ok += 1;
      } catch {
        failed += 1;
      }
      setBulkNotion({ done: ok + failed, total: targets.length });
    }
    setBulkNotion(null);
    setSelectedIds([]);
    toast(
      `${ok} article${ok > 1 ? 's' : ''} envoyé${ok > 1 ? 's' : ''} vers Notion${failed > 0 ? ` · ${failed} échec${failed > 1 ? 's' : ''}` : ''}.`,
    );
  };

  const remove = async (id: number) => {
    try {
      const { error: deleteError } = await supabase.from('blog_articles').delete().eq('id', id);
      if (deleteError) throw deleteError;
      setDeleteId(null);
      await load();
    } catch {
      toast('Suppression impossible.');
    }
  };

  const publishedCount = articles.filter((article) => article.status === 'published').length;

  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div>
          <h1 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">Blog</h1>
          <p className="text-sm text-foreground-500 mt-1">
            Rédigez vos articles dans un espace dédié et publiez-les sur votre site.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-3 py-1.5 rounded-full bg-accent-100 text-accent-800 text-xs font-semibold whitespace-nowrap">
            {publishedCount} en ligne
          </span>
          <Link
            to="/dashboard/blog/categories"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-background-100 text-foreground-700 text-sm font-semibold whitespace-nowrap no-underline hover:bg-background-200/70"
          >
            <i className="ri-price-tag-3-line"></i>Catégories
          </Link>
          <Link
            to="/dashboard/blog/new"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap no-underline hover:bg-primary-600"
          >
            <i className="ri-add-line"></i>Nouvel article
          </Link>
        </div>
      </div>

      {/* Vues et temps de lecture du blog du site */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 md:gap-3 mb-5" data-blog-stats>
        <div className="rounded-lg border border-background-200/70 bg-background-50 p-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-foreground-500 flex items-center gap-1">
            <i className="ri-article-line"></i>Articles
          </span>
          <p className="mt-1 text-lg font-bold font-heading text-foreground-950">{stats.articles}</p>
        </div>
        <div className="rounded-lg border border-background-200/70 bg-background-50 p-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-foreground-500 flex items-center gap-1">
            <i className="ri-eye-line"></i>Vues totales
          </span>
          <p className="mt-1 text-lg font-bold font-heading text-foreground-950">{stats.views.toLocaleString('fr-FR')}</p>
        </div>
        <div className="rounded-lg border border-background-200/70 bg-background-50 p-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-foreground-500 flex items-center gap-1">
            <i className="ri-timer-line"></i>Temps moyen
          </span>
          <p className="mt-1 text-lg font-bold font-heading text-foreground-950">{formatReadDuration(stats.avgSeconds)}</p>
        </div>
        <div className="rounded-lg border border-background-200/70 bg-background-50 p-3">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-foreground-500 flex items-center gap-1">
            <i className="ri-bar-chart-line"></i>Vues / article
          </span>
          <p className="mt-1 text-lg font-bold font-heading text-foreground-950">
            {stats.articles > 0 ? Math.round(stats.views / stats.articles).toLocaleString('fr-FR') : 0}
          </p>
        </div>
      </div>

      <BlogViewsChart daily={stats.daily} />

      <div className="flex flex-col sm:flex-row gap-2.5 mb-5">
        <div className="relative flex-1 max-w-md">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Rechercher un article…"
            className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 box-border"
          />
        </div>

        <select
          value={String(categoryFilter)}
          onChange={(event) => {
            const value = event.target.value;
            setCategoryFilter(value === 'all' || value === 'none' ? value : Number(value));
          }}
          className="px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-700 cursor-pointer focus:outline-none max-w-full"
        >
          <option value="all">Toutes les catégories</option>
          <option value="none">Sans catégorie</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>{category.nom}</option>
          ))}
        </select>

        <div className="flex items-center gap-0.5 bg-background-100 rounded-full p-1 w-fit">
          {[
            { key: 'all' as const, label: 'Tous' },
            { key: 'published' as const, label: 'Publiés' },
            { key: 'draft' as const, label: 'Brouillons' },
          ].map((item) => (
            <button
              key={item.key}
              onClick={() => setFilter(item.key)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                filter === item.key
                  ? 'bg-background-50 text-foreground-950'
                  : 'text-foreground-500 hover:text-foreground-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-2 rounded-lg border border-secondary-200/70 bg-secondary-50 px-3 py-2.5">
          <span className="text-xs font-semibold text-secondary-900 flex items-center gap-1.5">
            <i className="ri-checkbox-multiple-line"></i>
            {selectedIds.length} article{selectedIds.length > 1 ? 's' : ''} sélectionné{selectedIds.length > 1 ? 's' : ''}
          </span>
          {bulkNotion && (
            <span className="text-[11px] text-foreground-500">Envoi {bulkNotion.done} / {bulkNotion.total}…</span>
          )}
          <div className="flex items-center gap-1.5 sm:ml-auto">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 rounded-full bg-background-50 text-foreground-600 text-[11px] font-medium whitespace-nowrap cursor-pointer hover:bg-background-100"
            >
              Tout désélectionner
            </button>
            <button
              type="button"
              onClick={() => void sendBulkToNotion()}
              disabled={bulkNotion !== null}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-secondary-600 text-background-50 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-secondary-700 disabled:opacity-60"
            >
              {bulkNotion ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-sticky-note-2-line"></i>}
              Envoyer vers Notion
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="mb-4 flex items-start gap-2 px-4 py-2.5 rounded-lg bg-secondary-100 text-secondary-900 text-xs">
          <i className="ri-information-line mt-0.5"></i>
          <span className="flex-1">{notice}</span>
        </div>
      )}

      {error && (
        <div className="mb-4 flex items-center gap-2 px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => void load()} className="underline font-medium cursor-pointer whitespace-nowrap">Réessayer</button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 bg-background-50 border border-background-200/60 rounded-xl px-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-background-100 flex items-center justify-center mb-3">
            <i className="ri-article-line text-2xl text-foreground-400"></i>
          </div>
          <p className="text-sm font-semibold text-foreground-800">Aucun article</p>
          <p className="text-xs text-foreground-500 mt-1 max-w-sm">
            Écrivez votre premier article : il apparaîtra dans la section Blog de votre site.
          </p>
          <Link
            to="/dashboard/blog/new"
            className="mt-4 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap no-underline hover:bg-primary-600"
          >
            <i className="ri-add-line"></i>Écrire un article
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 md:gap-4">
          {filtered.map((article) => (
            <div
              key={article.id}
              className="group flex flex-col rounded-xl border border-background-200/70 bg-background-50 overflow-hidden hover:border-primary-300/80 transition-colors"
            >
              <div className="relative aspect-[4/3] bg-background-100 overflow-hidden">
                {article.cover_image ? (
                  <img src={article.cover_image} alt={article.title} title={article.title} className="w-full h-full object-cover object-top" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <i className="ri-image-line text-2xl text-foreground-300"></i>
                  </div>
                )}
                <span
                  className={`absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    article.status === 'published'
                      ? 'bg-accent-500 text-background-50'
                      : 'bg-background-50/95 text-foreground-700'
                  }`}
                >
                  {article.status === 'published' ? 'Publié' : 'Brouillon'}
                </span>
                <button
                  type="button"
                  onClick={() => toggleSelected(article.id)}
                  className={`absolute top-2 right-2 w-6 h-6 rounded-md flex items-center justify-center cursor-pointer transition-colors ${
                    selectedIds.includes(article.id)
                      ? 'bg-primary-500 text-background-50'
                      : 'bg-background-50/90 text-foreground-500 hover:text-foreground-800'
                  }`}
                  title={selectedIds.includes(article.id) ? 'Retirer de la sélection' : 'Sélectionner pour Notion'}
                >
                  <i className={`text-xs ${selectedIds.includes(article.id) ? 'ri-check-line' : 'ri-checkbox-blank-line'}`}></i>
                </button>
              </div>

              <div className="p-3 flex flex-col flex-1">
                {article.category_id != null && categoryName(article.category_id) && (
                  <span className="inline-flex w-fit max-w-full items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[9px] font-semibold mb-1 truncate">
                    <i className="ri-price-tag-3-line"></i>
                    {categoryName(article.category_id)}
                  </span>
                )}
                <h2 className="text-sm font-semibold text-foreground-900 line-clamp-2">{article.title}</h2>
                <p className="text-[11px] text-foreground-500 mt-1 line-clamp-2 flex-1">{article.excerpt || 'Sans résumé'}</p>
                <p className="text-[10px] font-medium text-foreground-600 mt-1.5 truncate">
                  Rédigé par {articleAuthorName(article)}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-foreground-400">
                  <span className="flex items-center gap-1">
                    <i className="ri-map-pin-line"></i>
                    {articleCityLabel(article)}
                  </span>
                  <span>{formatArticleDate(article.published_at || article.created_at)}</span>
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] font-medium text-foreground-600">
                  <span className="flex items-center gap-1">
                    <i className="ri-eye-line text-accent-600"></i>
                    {(stats.byArticle[article.id]?.views || 0).toLocaleString('fr-FR')} vues
                  </span>
                  <span className="flex items-center gap-1">
                    <i className="ri-timer-line text-accent-600"></i>
                    {formatReadDuration(stats.byArticle[article.id]?.avgSeconds || 0)} de lecture
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => navigate(`/dashboard/blog/${article.id}/edit`)}
                    className="flex-1 min-w-[90px] py-2 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70 transition-colors"
                  >
                    <i className="ri-edit-line mr-1"></i>Modifier
                  </button>
                  <button
                    onClick={() => void togglePublish(article)}
                    className="py-2 px-2.5 rounded-full bg-accent-50 text-accent-700 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-accent-100 transition-colors"
                    title={article.status === 'published' ? 'Dépublier' : 'Publier'}
                  >
                    <i className={article.status === 'published' ? 'ri-eye-off-line' : 'ri-send-plane-line'}></i>
                  </button>
                  <button
                    onClick={() => void sendToNotion(article)}
                    disabled={notionBusy === article.id}
                    className="py-2 px-2.5 rounded-full bg-background-100 text-foreground-600 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70 transition-colors disabled:opacity-50"
                    title="Envoyer vers Notion"
                  >
                    <i className={notionBusy === article.id ? 'ri-loader-4-line animate-spin' : 'ri-sticky-note-2-line'}></i>
                  </button>
                  <button
                    onClick={() => setDeleteId(article.id)}
                    className="py-2 px-2.5 rounded-full bg-background-100 text-red-500 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-red-50 transition-colors"
                    title="Supprimer"
                  >
                    <i className="ri-delete-bin-line"></i>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {deleteId != null && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setDeleteId(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-base font-bold font-heading text-foreground-950 mb-1">Supprimer cet article ?</h3>
            <p className="text-sm text-foreground-500 mb-4">Cette action est définitive.</p>
            <div className="flex items-center justify-end gap-2">
              <button
                onClick={() => setDeleteId(null)}
                className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-sm font-medium cursor-pointer hover:bg-background-200/70"
              >
                Annuler
              </button>
              <button
                onClick={() => void remove(deleteId)}
                className="px-4 py-2 rounded-full bg-red-500 text-white text-sm font-semibold cursor-pointer hover:bg-red-600"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}