import { supabase } from '@/lib/supabase';
import { slugify } from '@/lib/blog';

// ─────────────────────────────────────────────────────────────
// Catégories d'articles de blog.
// Stockées dans la table `categoriearticle` (nom, description,
// commerce propriétaire, visibilité, type, image de couverture).
// ─────────────────────────────────────────────────────────────

export const BLOG_CATEGORY_TABLE = 'categoriearticle';

export interface BlogCategory {
  id: number;
  nom: string;
  description: string;
  idcommerce: number;
  afficher: number;
  type: string;
  image_couverture: string;
}

const FALLBACK_COVER =
  'https://readdy.ai/api/search-image?query=Minimal%20editorial%20flatlay%20of%20a%20notebook%2C%20pen%20and%20warm%20ceramic%20cup%20on%20a%20cream%20desk%2C%20soft%20natural%20light%2C%20clean%20modern%20composition&width=1200&height=800&seq=blog-category-default-2026&orientation=landscape';

export async function listBlogCategories(commerceId: number): Promise<BlogCategory[]> {
  if (!commerceId) return [];
  const { data, error } = await supabase
    .from(BLOG_CATEGORY_TABLE)
    .select('id, nom, description, idcommerce, afficher, type, image_couverture')
    .eq('idcommerce', commerceId)
    .order('nom', { ascending: true });
  if (error) throw error;
  return (data || []) as BlogCategory[];
}

/** Catégories visibles sur le blog public (toutes boutiques). */
export async function listVisibleBlogCategories(): Promise<BlogCategory[]> {
  const { data, error } = await supabase
    .from(BLOG_CATEGORY_TABLE)
    .select('id, nom, description, idcommerce, afficher, type, image_couverture')
    .eq('afficher', 1)
    .order('nom', { ascending: true })
    .limit(60);
  if (error) return [];
  return (data || []) as BlogCategory[];
}

/** Chemin public d'une catégorie : /blog/categorie/<slug>. */
export function blogCategoryPath(category: { id: number; nom: string }): string {
  const slug = slugify(category.nom || '') || String(category.id);
  return `/blog/categorie/${slug}`;
}

/** Retrouve une catégorie publique depuis son slug (ou son identifiant). */
export async function findBlogCategoryBySlug(slug: string): Promise<BlogCategory | null> {
  const clean = String(slug || '').trim().toLowerCase();
  if (!clean) return null;
  const categories = await listVisibleBlogCategories();
  const match = categories.find((category) => slugify(category.nom || '') === clean);
  if (match) return match;
  const numeric = Number(clean);
  if (Number.isFinite(numeric) && numeric > 0) {
    return categories.find((category) => Number(category.id) === numeric) || null;
  }
  return null;
}

export interface BlogCategoryInput {
  nom: string;
  description?: string;
  image_couverture?: string;
  afficher?: boolean;
}

export async function createBlogCategory(
  commerceId: number,
  input: BlogCategoryInput,
): Promise<BlogCategory> {
  const nom = input.nom.trim().slice(0, 80);
  if (!nom) throw new Error('Donnez un nom à la catégorie.');
  const { data, error } = await supabase
    .from(BLOG_CATEGORY_TABLE)
    .insert({
      nom,
      description: (input.description || '').trim().slice(0, 240),
      idcommerce: commerceId,
      afficher: input.afficher === false ? 0 : 1,
      type: 'blog',
      image_couverture: (input.image_couverture || '').trim() || FALLBACK_COVER,
    })
    .select('id, nom, description, idcommerce, afficher, type, image_couverture')
    .maybeSingle();
  if (error) throw error;
  return data as BlogCategory;
}

export async function updateBlogCategory(
  id: number,
  patch: Partial<BlogCategoryInput>,
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (patch.nom !== undefined) payload.nom = patch.nom.trim().slice(0, 80);
  if (patch.description !== undefined) payload.description = patch.description.trim().slice(0, 240);
  if (patch.image_couverture !== undefined) payload.image_couverture = patch.image_couverture;
  if (patch.afficher !== undefined) payload.afficher = patch.afficher ? 1 : 0;
  if (Object.keys(payload).length === 0) return;
  const { error } = await supabase.from(BLOG_CATEGORY_TABLE).update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteBlogCategory(id: number): Promise<void> {
  // Les articles concernés restent publiés, sans catégorie.
  await supabase.from('blog_articles').update({ category_id: null }).eq('category_id', id);
  const { error } = await supabase.from(BLOG_CATEGORY_TABLE).delete().eq('id', id);
  if (error) throw error;
}

export { FALLBACK_COVER as BLOG_CATEGORY_FALLBACK_COVER };