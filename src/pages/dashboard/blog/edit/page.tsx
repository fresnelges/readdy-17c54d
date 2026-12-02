import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { articleMediaList, listBlogCities, slugify, type BlogArticle, type BlogArticleMedia } from '@/lib/blog';
import { listBlogCategories, type BlogCategory } from '@/lib/blogCategories';
import ImagePicker from '@/components/feature/ImagePicker';
import BlogRichEditor from '@/components/feature/BlogRichEditor';
import BlogMediaEditor from '@/components/feature/BlogMediaEditor';
import { runDocumentAi } from '@/lib/documentAi';
import { uploadMediaFile } from '@/hooks/useUpload';

// ─────────────────────────────────────────────────────────────
// Rédaction d'un article — page dédiée (/dashboard/blog/new et
// /dashboard/blog/<id>/edit). Le contenu riche accepte les images
// insérées là où le curseur se trouve, alignées comme souhaité.
// ─────────────────────────────────────────────────────────────

const FALLBACK_COVERS = [
  'https://readdy.ai/api/search-image?query=Editorial%20magazine%20photograph%20of%20a%20bright%20warm%20workspace%20with%20natural%20light%2C%20soft%20neutral%20tones%2C%20minimal%20composition%2C%20professional%20blog%20illustration&width=1200&height=800&seq=blog-cover-default&orientation=landscape',
  'https://readdy.ai/api/search-image?query=Hands%20writing%20in%20a%20notebook%20on%20a%20warm%20wooden%20table%20with%20coffee%20cup%2C%20cream%20and%20terracotta%20tones%2C%20soft%20morning%20light%2C%20editorial%20lifestyle%20photography&width=1200&height=800&seq=blog-cover-writing&orientation=landscape',
  'https://readdy.ai/api/search-image?query=Small%20artisan%20shop%20interior%20with%20handmade%20products%20on%20wooden%20shelves%2C%20warm%20beige%20and%20olive%20tones%2C%20natural%20daylight%2C%20authentic%20craft%20atmosphere&width=1200&height=800&seq=blog-cover-shop&orientation=landscape',
  'https://readdy.ai/api/search-image?query=Clean%20flat%20lay%20of%20desktop%20with%20documents%2C%20pen%20and%20laptop%20on%20cream%20surface%2C%20minimal%20warm%20tones%2C%20soft%20shadows%2C%20professional%20editorial%20photography&width=1200&height=800&seq=blog-cover-office&orientation=landscape',
];

function cleanContent(raw: string): string {
  return raw
    .split('\n')
    .map((line) => {
      const trimmed = line.replace(/^\s*[#*•▪◦\-–—>]+\s*/, '').trim();
      if (!trimmed) return '';
      const isHeading = trimmed.length <= 70 && !/[.!?]$/.test(trimmed);
      return isHeading ? `## ${trimmed}` : trimmed;
    })
    .filter(Boolean)
    .join('\n');
}

function pickCover(title: string): string {
  const seed = Array.from(title || 'zifek').reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  return FALLBACK_COVERS[seed % FALLBACK_COVERS.length];
}

function safeSlug(title: string, fallbackId: number | null): string {
  const base = slugify(title);
  if (base) return base.slice(0, 80);
  return `article-${fallbackId || Date.now()}`;
}

function buildInstruction(title: string, tags: string, excerpt: string): string {
  const theme = tags.trim() ? `Mots-clés à couvrir naturellement : ${tags.trim()}.` : '';
  const angle = excerpt.trim() ? `Angle souhaité : ${excerpt.trim()}.` : '';
  return [
    `Rédige un article de blog en français de 500 à 700 mots sur le sujet : « ${title} ».`,
    theme,
    angle,
    'Écris comme un rédacteur humain : ton chaleureux, phrases de longueur variée, exemples concrets.',
    'Structure : introduction de 2 phrases, 3 à 4 sous-titres courts, conclusion avec un appel à l’action simple.',
    'N’utilise AUCUN caractère spécial en début de ligne : pas de #, *, -, ni de numérotation.',
    'N’écris jamais « en tant qu’IA » et ne mets pas de titre principal (il existe déjà).',
  ].filter(Boolean).join('\n');
}

const EMPTY: Partial<BlogArticle> = {
  title: '',
  excerpt: '',
  content: '',
  cover_image: '',
  tags: '',
  status: 'draft',
  category_id: null,
  ville: null,
  media: [],
};

export default function BlogEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const commerceId = Number(user?.id || 0);
  const isEdit = Boolean(id);

  const [draft, setDraft] = useState<Partial<BlogArticle>>({ ...EMPTY });
  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [loading, setLoading] = useState(isEdit);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [coverUploading, setCoverUploading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const coverInput = useRef<HTMLInputElement | null>(null);

  const toast = useCallback((text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 4500);
  }, []);

  // Villes proposées à la rédaction (depuis la base de données).
  useEffect(() => {
    let alive = true;
    listBlogCities()
      .then((list) => { if (alive) setCities(list); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  // Chargement de l'article existant + des catégories du commerce.
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!commerceId) {
        setLoading(false);
        return;
      }
      try {
        listBlogCategories(commerceId)
          .then((list) => {
            if (alive) setCategories(list);
          })
          .catch(() => {
            /* sans catégories, l'édition reste possible */
          });

        if (isEdit && id) {
          const { data, error: loadError } = await supabase
            .from('blog_articles')
            .select('*')
            .eq('id', Number(id))
            .maybeSingle();
          if (loadError) throw loadError;
          if (!alive) return;
          if (!data) {
            setError('Cet article est introuvable.');
          } else {
            const loaded = data as BlogArticle;
            setDraft({ ...loaded, media: articleMediaList(loaded.media) });
          }
        }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'Chargement impossible.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [commerceId, id, isEdit]);

  const selectedCategory = useMemo(
    () => categories.find((category) => category.id === Number(draft.category_id || 0)) || null,
    [categories, draft.category_id],
  );

  const save = async (publish: boolean) => {
    const title = String(draft.title || '').trim();
    if (!title) {
      toast("Donnez un titre à l'article avant d'enregistrer.");
      return;
    }
    if (!commerceId) {
      toast('Connectez-vous avec un compte commerce pour publier.');
      return;
    }
    setSaving(true);
    try {
      const rawContent = String(draft.content || '');
      const isHtml = /<[a-z][\s\S]*>/i.test(rawContent);
      const body = isHtml ? rawContent : cleanContent(rawContent);

      const payload: Record<string, unknown> = {
        title,
        slug: safeSlug(String(draft.slug || title), draft.id ?? null),
        excerpt: String(draft.excerpt || '').trim() || null,
        content: body || ' ',
        cover_image: String(draft.cover_image || '').trim() || pickCover(title),
        tags: String(draft.tags || '').trim() || null,
        category_id: draft.category_id ? Number(draft.category_id) : null,
        // Ville choisie ; vide = article global (toutes les villes).
        ville: String(draft.ville || '').trim() || null,
        author_name: user?.nomcommerce?.trim() || user?.name?.trim() || null,
        status: publish ? 'published' : 'draft',
        published_at: publish ? new Date().toISOString() : null,
        updated_at: new Date().toISOString(),
        idcommerce: commerceId || null,
        media: articleMediaList(draft.media),
      };

      let savedId = draft.id ?? null;
      if (draft.id) {
        const { error: updateError } = await supabase
          .from('blog_articles')
          .update(payload)
          .eq('id', draft.id);
        if (updateError) throw updateError;
      } else {
        const { data: inserted, error: insertError } = await supabase
          .from('blog_articles')
          .insert({ ...payload, author_id: commerceId })
          .select('id')
          .maybeSingle();
        if (insertError) throw insertError;
        savedId = inserted?.id ?? null;
      }

      toast(publish ? 'Article publié sur votre site.' : 'Brouillon enregistré.');
      window.setTimeout(() => {
        navigate('/dashboard/blog', { replace: true });
      }, 700);
      if (!savedId) navigate('/dashboard/blog', { replace: true });
    } catch (err) {
      toast(`Enregistrement impossible : ${err instanceof Error ? err.message : 'erreur inconnue'}`);
    } finally {
      setSaving(false);
    }
  };

  const writeWithAi = async () => {
    const title = String(draft.title || '').trim();
    if (!title) {
      toast("Indiquez d'abord un titre : l'assistant s'en sert comme sujet.");
      return;
    }
    setAiBusy(true);
    try {
      const { result } = await runDocumentAi({
        action: 'write',
        instruction: buildInstruction(title, String(draft.tags || ''), String(draft.excerpt || '')),
      });
      const cleaned = cleanContent(result.replace(/\*\*/g, ''));
      if (!cleaned) throw new Error('Réponse vide');
      const plain = cleaned.replace(/^##\s*/gm, '');
      const autoExcerpt = plain.split('\n').filter(Boolean)[1] || plain;
      setDraft((prev) => ({
        ...prev,
        content: cleaned,
        excerpt: String(prev.excerpt || '').trim() || autoExcerpt.slice(0, 180),
        cover_image: String(prev.cover_image || '').trim() || pickCover(title),
      }));
      toast('Article rédigé. Relisez et ajustez à votre voix avant de publier.');
    } catch (err) {
      toast(err instanceof Error ? err.message : "L'assistant n'a pas pu écrire l'article.");
    } finally {
      setAiBusy(false);
    }
  };

  const uploadCover = async (file?: File) => {
    if (!file) return;
    setCoverUploading(true);
    try {
      const url = await uploadMediaFile(file, 'blog-cover');
      setDraft((prev) => ({ ...prev, cover_image: url }));
      toast('Image de couverture ajoutée.');
    } catch (err) {
      toast(err instanceof Error ? err.message : "L'image n'a pas pu être envoyée.");
    } finally {
      setCoverUploading(false);
      if (coverInput.current) coverInput.current.value = '';
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <div className="min-w-0">
          <Link
            to="/dashboard/blog"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-500 hover:text-foreground-800 no-underline mb-1.5"
          >
            <i className="ri-arrow-left-line"></i>Retour au blog
          </Link>
          <h1 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 truncate">
            {isEdit ? "Modifier l'article" : 'Nouvel article'}
          </h1>
          <p className="text-xs text-foreground-500 mt-1">
            Écrivez, ajoutez des images là où vous voulez, puis publiez sur votre site.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void save(false)}
            disabled={saving}
            className="px-4 py-2.5 rounded-full bg-secondary-500 text-background-50 text-sm font-semibold whitespace-nowrap cursor-pointer hover:bg-secondary-600 disabled:opacity-50"
          >
            <i className="ri-draft-line mr-1"></i>Brouillon
          </button>
          <button
            type="button"
            onClick={() => void save(true)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-50"
          >
            {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-send-plane-line"></i>}
            Publier
          </button>
        </div>
      </div>

      {(error || notice) && (
        <div
          className={`mb-4 flex items-start gap-2 px-4 py-2.5 rounded-lg text-xs ${
            error ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-secondary-100 text-secondary-900'
          }`}
        >
          <i className={`${error ? 'ri-error-warning-line' : 'ri-information-line'} mt-0.5`}></i>
          <span className="flex-1">{error || notice}</span>
        </div>
      )}

      <div className="space-y-4">
        <div className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1">Titre</label>
            <input
              value={String(draft.title || '')}
              onChange={(event) => setDraft((prev) => ({ ...prev, title: event.target.value }))}
              placeholder="Un titre clair et concret"
              className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-100 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 box-border"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1">Résumé</label>
            <textarea
              value={String(draft.excerpt || '')}
              onChange={(event) => setDraft((prev) => ({ ...prev, excerpt: event.target.value }))}
              rows={2}
              maxLength={300}
              placeholder="Deux phrases qui donnent envie de lire."
              className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-100 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 resize-none box-border"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1">Catégorie</label>
              <select
                value={draft.category_id ? String(draft.category_id) : ''}
                onChange={(event) =>
                  setDraft((prev) => ({
                    ...prev,
                    category_id: event.target.value ? Number(event.target.value) : null,
                  }))
                }
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-100 text-sm text-foreground-900 focus:outline-none cursor-pointer box-border"
              >
                <option value="">Sans catégorie</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>{category.nom}</option>
                ))}
              </select>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <p className="text-[10px] text-foreground-400 truncate">
                  {selectedCategory ? selectedCategory.description || 'Catégorie sélectionnée' : 'Aucune catégorie choisie'}
                </p>
                <Link
                  to="/dashboard/blog/categories"
                  className="text-[10px] font-semibold text-primary-700 whitespace-nowrap no-underline hover:underline"
                >
                  Gérer les catégories
                </Link>
              </div>
            </div>

            <div className="min-w-0">
              <label className="block text-xs font-semibold text-foreground-600 mb-1">Mots-clés</label>
              <input
                value={String(draft.tags || '')}
                onChange={(event) => setDraft((prev) => ({ ...prev, tags: event.target.value }))}
                placeholder="artisanat, conseils, nouveautés"
                className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-100 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 box-border"
              />
              <p className="text-[10px] text-foreground-400 mt-1.5">Séparés par des virgules.</p>
            </div>
          </div>

          <div className="min-w-0">
            <label className="block text-xs font-semibold text-foreground-600 mb-1">Ville concernée</label>
            <select
              value={String(draft.ville || '')}
              onChange={(event) =>
                setDraft((prev) => ({ ...prev, ville: event.target.value || null }))
              }
              className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-100 text-sm text-foreground-900 focus:outline-none cursor-pointer box-border"
            >
              <option value="">Globale — toutes les villes</option>
              {cities.map((city) => (
                <option key={city} value={city}>{city}</option>
              ))}
            </select>
            <p className="text-[10px] text-foreground-400 mt-1.5">
              « Globale » : l’article concerne n’importe quelle ville et reste visible partout.
            </p>
          </div>
        </div>

        <div className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <label className="text-xs font-semibold text-foreground-600">Contenu</label>
            <span className="text-[10px] text-foreground-400 hidden sm:inline">
              Placez le curseur, puis « Insérer une image »
            </span>
          </div>
          <button
            type="button"
            onClick={() => void writeWithAi()}
            disabled={aiBusy}
            className="w-full mb-2.5 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-accent-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-accent-600 disabled:opacity-60"
          >
            {aiBusy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-sparkling-2-line"></i>}
            {aiBusy ? 'L’assistant rédige…' : "Écrire cet article avec l'assistant IA"}
          </button>
          <BlogRichEditor
            value={String(draft.content || '')}
            onChange={(html) => setDraft((prev) => ({ ...prev, content: html }))}
          />
        </div>

        <div className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-5">
          <label className="block text-xs font-semibold text-foreground-600 mb-2">Image de couverture</label>
          <div className="flex flex-col sm:flex-row items-start gap-3">
            <div className="w-full sm:w-40 h-24 rounded-lg overflow-hidden bg-background-100 border border-background-200/70 flex-shrink-0">
              {draft.cover_image ? (
                <img src={String(draft.cover_image)} alt="Couverture" className="w-full h-full object-cover object-top" />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <i className="ri-image-line text-xl text-foreground-300"></i>
                </div>
              )}
            </div>
            <div className="flex flex-col gap-1.5 min-w-0">
              <input
                ref={coverInput}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(event) => void uploadCover(event.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => coverInput.current?.click()}
                disabled={coverUploading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-60"
              >
                <i className={coverUploading ? 'ri-loader-4-line animate-spin' : 'ri-upload-2-line'}></i>
                {coverUploading ? 'Envoi…' : 'Téléverser une image'}
              </button>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
              >
                <i className="ri-image-line"></i>Bibliothèque
              </button>
              {draft.cover_image && (
                <button
                  type="button"
                  onClick={() => setDraft((prev) => ({ ...prev, cover_image: '' }))}
                  className="text-left px-1 text-[10px] text-foreground-400 hover:text-red-500 cursor-pointer whitespace-nowrap"
                >
                  Retirer l'image
                </button>
              )}
              <p className="text-[10px] text-foreground-400">
                Sans image, une couverture cohérente est choisie automatiquement.
              </p>
            </div>
          </div>
        </div>

        <BlogMediaEditor
          value={articleMediaList(draft.media)}
          onChange={(media: BlogArticleMedia[]) => setDraft((prev) => ({ ...prev, media }))}
        />
      </div>

      <div className="mt-5 flex items-center justify-end gap-2">
        <Link
          to="/dashboard/blog"
          className="px-4 py-2.5 rounded-full bg-background-100 text-foreground-600 text-sm font-medium whitespace-nowrap no-underline hover:bg-background-200/70"
        >
          Annuler
        </Link>
        <button
          type="button"
          onClick={() => void save(true)}
          disabled={saving}
          className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-50"
        >
          {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-send-plane-line"></i>}
          Publier l'article
        </button>
      </div>

      <ImagePicker
        isOpen={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(url) => setDraft((prev) => ({ ...prev, cover_image: url }))}
        selectedUrl={String(draft.cover_image || '')}
      />
    </div>
  );
}