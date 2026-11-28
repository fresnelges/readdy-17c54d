import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import {
  createBlogCategory,
  deleteBlogCategory,
  listBlogCategories,
  updateBlogCategory,
  type BlogCategory,
} from '@/lib/blogCategories';
import { uploadMediaFile } from '@/hooks/useUpload';

// ─────────────────────────────────────────────────────────────
// Catégories d'articles : créer, renommer, illustrer, masquer,
// supprimer. Elles servent à filtrer le blog public et l'espace
// marchand.
// ─────────────────────────────────────────────────────────────

interface Draft {
  nom: string;
  description: string;
  image_couverture: string;
  afficher: boolean;
}

const EMPTY: Draft = { nom: '', description: '', image_couverture: '', afficher: true };

export default function BlogCategoriesPage() {
  const { user } = useAuth();
  const commerceId = Number(user?.id || 0);

  const [categories, setCategories] = useState<BlogCategory[]>([]);
  const [counts, setCounts] = useState<Record<number, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState<Draft>({ ...EMPTY });
  const [editingId, setEditingId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!commerceId) {
      setCategories([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [list, articles] = await Promise.all([
        listBlogCategories(commerceId),
        supabase.from('blog_articles').select('id, category_id').eq('idcommerce', commerceId),
      ]);
      setCategories(list);
      const map: Record<number, number> = {};
      ((articles.data || []) as { category_id: number | null }[]).forEach((row) => {
        if (row.category_id != null) map[row.category_id] = (map[row.category_id] || 0) + 1;
      });
      setCounts(map);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les catégories.');
    } finally {
      setLoading(false);
    }
  }, [commerceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toast = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 4000);
  };

  const submit = async () => {
    if (!commerceId || !draft.nom.trim()) {
      toast('Donnez un nom à la catégorie.');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await updateBlogCategory(editingId, {
          nom: draft.nom,
          description: draft.description,
          image_couverture: draft.image_couverture || undefined,
          afficher: draft.afficher,
        });
        toast('Catégorie mise à jour.');
      } else {
        await createBlogCategory(commerceId, {
          nom: draft.nom,
          description: draft.description,
          image_couverture: draft.image_couverture,
          afficher: draft.afficher,
        });
        toast('Catégorie créée.');
      }
      setDraft({ ...EMPTY });
      setEditingId(null);
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (category: BlogCategory) => {
    setEditingId(category.id);
    setDraft({
      nom: category.nom,
      description: category.description || '',
      image_couverture: category.image_couverture || '',
      afficher: Number(category.afficher) === 1,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const toggleVisibility = async (category: BlogCategory) => {
    try {
      await updateBlogCategory(category.id, { afficher: Number(category.afficher) !== 1 });
      await load();
    } catch {
      toast('Changement de visibilité impossible.');
    }
  };

  const remove = async (id: number) => {
    try {
      await deleteBlogCategory(id);
      setDeleteId(null);
      await load();
      toast('Catégorie supprimée.');
    } catch {
      toast('Suppression impossible.');
    }
  };

  const uploadCover = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadMediaFile(file, 'blog-category');
      setDraft((prev) => ({ ...prev, image_couverture: url }));
    } catch (err) {
      toast(err instanceof Error ? err.message : "L'image n'a pas pu être envoyée.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-5">
        <div>
          <Link
            to="/dashboard/blog"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-500 hover:text-foreground-800 no-underline mb-1.5"
          >
            <i className="ri-arrow-left-line"></i>Retour au blog
          </Link>
          <h1 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">Catégories d&apos;articles</h1>
          <p className="text-xs text-foreground-500 mt-1">
            Organisez vos articles et faites-les filtrer sur votre site public.
          </p>
        </div>
        <Link
          to="/dashboard/blog/new"
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap no-underline hover:bg-primary-600"
        >
          <i className="ri-add-line"></i>Nouvel article
        </Link>
      </div>

      {notice && (
        <div className="mb-4 flex items-start gap-2 px-4 py-2.5 rounded-lg bg-secondary-100 text-secondary-900 text-xs">
          <i className="ri-information-line mt-0.5"></i>
          <span className="flex-1">{notice}</span>
        </div>
      )}
      {error && (
        <div className="mb-4 flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => void load()} className="underline font-semibold cursor-pointer whitespace-nowrap">
            Réessayer
          </button>
        </div>
      )}

      {/* Formulaire */}
      <div className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-5 mb-5">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-bold font-heading text-foreground-950">
            {editingId ? 'Modifier la catégorie' : 'Nouvelle catégorie'}
          </h2>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setDraft({ ...EMPTY });
              }}
              className="text-[11px] font-semibold text-foreground-500 cursor-pointer hover:text-foreground-800 whitespace-nowrap"
            >
              Annuler la modification
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Nom</label>
            <input
              value={draft.nom}
              onChange={(event) => setDraft((prev) => ({ ...prev, nom: event.target.value }))}
              maxLength={80}
              placeholder="Ex. Conseils d'artisan"
              className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-100 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 box-border"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Description courte</label>
            <input
              value={draft.description}
              onChange={(event) => setDraft((prev) => ({ ...prev, description: event.target.value }))}
              maxLength={160}
              placeholder="Ce que regroupe cette catégorie"
              className="w-full px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-100 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 box-border"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="min-w-0">
            <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Image</label>
            <div className="flex items-center gap-2">
              <div className="w-16 h-11 rounded-md overflow-hidden bg-background-100 border border-background-200/70 flex-shrink-0">
                {draft.image_couverture ? (
                  <img src={draft.image_couverture} alt="" className="w-full h-full object-cover object-top" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <i className="ri-image-line text-foreground-300"></i>
                  </div>
                )}
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70">
                <i className={uploading ? 'ri-loader-4-line animate-spin' : 'ri-upload-2-line'}></i>
                {uploading ? 'Envoi…' : 'Changer'}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(event) => void uploadCover(event.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-foreground-700 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.afficher}
              onChange={(event) => setDraft((prev) => ({ ...prev, afficher: event.target.checked }))}
              className="w-4 h-4 accent-accent-500 cursor-pointer"
            />
            Visible sur le site public
          </label>

          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving}
            className="sm:ml-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-50"
          >
            {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className={editingId ? 'ri-save-line' : 'ri-add-line'}></i>}
            {editingId ? 'Enregistrer' : 'Créer la catégorie'}
          </button>
        </div>
      </div>

      {/* Liste */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <i className="ri-loader-4-line animate-spin text-xl text-foreground-400"></i>
        </div>
      ) : categories.length === 0 ? (
        <div className="flex flex-col items-center text-center py-14 bg-background-50 border border-dashed border-background-300/70 rounded-xl px-6">
          <div className="w-12 h-12 rounded-xl bg-accent-100 text-accent-700 flex items-center justify-center mb-3">
            <i className="ri-price-tag-3-line text-lg"></i>
          </div>
          <p className="text-sm font-semibold text-foreground-800">Aucune catégorie</p>
          <p className="text-xs text-foreground-500 mt-1 max-w-sm">
            Créez une première catégorie pour ranger vos articles et les faire filtrer sur votre blog.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {categories.map((category) => (
            <div
              key={category.id}
              className="flex gap-3 bg-background-50 border border-background-200/70 rounded-xl p-3"
            >
              <div className="w-16 h-16 rounded-lg overflow-hidden bg-background-100 border border-background-200/60 flex-shrink-0">
                {category.image_couverture ? (
                  <img src={category.image_couverture} alt={category.nom} className="w-full h-full object-cover object-top" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <i className="ri-price-tag-3-line text-foreground-300"></i>
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground-900 truncate">{category.nom}</p>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-bold whitespace-nowrap ${
                      Number(category.afficher) === 1
                        ? 'bg-accent-100 text-accent-800'
                        : 'bg-background-200/70 text-foreground-600'
                    }`}
                  >
                    {Number(category.afficher) === 1 ? 'Visible' : 'Masquée'}
                  </span>
                </div>
                <p className="text-[11px] text-foreground-500 line-clamp-2 mt-0.5">
                  {category.description || 'Sans description'}
                </p>
                <p className="text-[10px] text-foreground-400 mt-1">
                  {counts[category.id] || 0} article{(counts[category.id] || 0) > 1 ? 's' : ''}
                </p>
                <div className="mt-2 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => startEdit(category)}
                    className="px-2.5 py-1.5 rounded-full bg-background-100 text-[10px] font-semibold text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                  >
                    <i className="ri-edit-line mr-1"></i>Modifier
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleVisibility(category)}
                    className="px-2.5 py-1.5 rounded-full bg-background-100 text-[10px] font-semibold text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                  >
                    <i className={Number(category.afficher) === 1 ? 'ri-eye-off-line mr-1' : 'ri-eye-line mr-1'}></i>
                    {Number(category.afficher) === 1 ? 'Masquer' : 'Afficher'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteId(category.id)}
                    className="px-2.5 py-1.5 rounded-full bg-background-100 text-[10px] font-semibold text-red-500 whitespace-nowrap cursor-pointer hover:bg-red-50"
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
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-foreground-950/45" onClick={() => setDeleteId(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-base font-bold font-heading text-foreground-950 mb-1">Supprimer cette catégorie ?</h3>
            <p className="text-sm text-foreground-500 mb-4">
              Les articles restent en ligne, ils perdent simplement leur catégorie.
            </p>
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