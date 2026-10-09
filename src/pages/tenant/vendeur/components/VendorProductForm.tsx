import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { uploadMediaFile } from '@/hooks/useUpload';
import type { ZifekUser } from '@/hooks/useAuth';

export interface AnnonceItem {
  id: number;
  titre: string;
  type: string | null;
  description: string | null;
  prix: string | null;
  ville: string | null;
  telephone: string | null;
  image: string | null;
  publique: number;
  idcategorie: number | null;
  /** Annonce mise « à la une » par le vendeur (visible sur sa boutique). */
  is_vendor_featured?: boolean | null;
  created: string | null;
}

interface VendorProductFormProps {
  user: ZifekUser;
  marketplaceId?: number;
  editing: AnnonceItem | null;
  onClose: () => void;
  onSaved: () => void;
  /** Type pré-sélectionné à la création (produits / services / autre). */
  defaultType?: string;
}

const EMPTY = {
  titre: '',
  type: 'produits',
  description: '',
  prix: '',
  ville: '',
  telephone: '',
  image: '',
  publique: 1,
  idcategorie: '',
};

interface CategoryOption {
  id: number;
  nom: string;
  type: string | null;
  idcommerce: number | null;
}

export default function VendorProductForm({ user, marketplaceId, editing, onClose, onSaved, defaultType }: VendorProductFormProps) {
  const [form, setForm] = useState(() => ({
    titre: editing?.titre ?? EMPTY.titre,
    type: editing?.type ?? (defaultType || EMPTY.type),
    description: editing?.description ?? EMPTY.description,
    prix: editing?.prix ?? EMPTY.prix,
    ville: editing?.ville ?? EMPTY.ville,
    telephone: editing?.telephone ?? EMPTY.telephone,
    image: editing?.image ?? EMPTY.image,
    publique: editing?.publique ?? EMPTY.publique,
    idcategorie: editing?.idcategorie != null ? String(editing.idcategorie) : EMPTY.idcategorie,
  }));
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // Chargement des catégories (marketplace Zifek + catégories globales)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data } = await supabase
          .from('categorie')
          .select('id, nom, type, idcommerce')
          .order('nom', { ascending: true })
          .limit(300);
        if (!active) return;
        setCategories((data as CategoryOption[]) || []);
      } catch {
        if (active) setCategories([]);
      }
    })();
    return () => { active = false; };
  }, []);

  const marketplaceCategories = marketplaceId
    ? categories.filter((c) => c.idcommerce === marketplaceId || c.idcommerce == null)
    : categories;
  const categoryOptions = marketplaceCategories.length > 0 ? marketplaceCategories : categories;

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const url = await uploadMediaFile(file, 'annonces');
      setForm((f) => ({ ...f, image: url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'upload de l'image");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.titre.trim()) {
      setError('Le titre est obligatoire.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        titre: form.titre.trim(),
        type: form.type,
        description: form.description.trim(),
        prix: form.prix.trim(),
        ville: form.ville.trim(),
        telephone: form.telephone.trim(),
        image: form.image.trim(),
        publique: Number(form.publique),
        idcategorie: form.idcategorie ? Number(form.idcategorie) : null,
        owner: user.nomcommerce || user.name,
        idvendeur: user.id,
      };

      if (editing) {
        const { error: upErr } = await supabase.from('annonce').update(payload).eq('id', editing.id);
        if (upErr) throw upErr;
      } else {
        const { error: insErr } = await supabase.from('annonce').insert(payload);
        if (insErr) throw insErr;
      }
      void marketplaceId;
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l\'enregistrement.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={saving ? undefined : onClose} />
      <form
        onSubmit={handleSubmit}
        className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-background-50 border border-background-200/70 rounded-xl p-5 md:p-6"
      >
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-base font-bold font-heading text-foreground-950">
            {editing ? 'Modifier l\'annonce' : 'Nouvelle annonce'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-40"
          >
            <i className="ri-close-line text-foreground-500"></i>
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">
              Titre <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={form.titre}
              onChange={set('titre')}
              placeholder="Ex : Canapé 3 places en tissu"
              className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Type</label>
              <select
                value={form.type}
                onChange={set('type')}
                className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
              >
                <option value="produits">Produits</option>
                <option value="services">Services</option>
                <option value="immobilier">Immobilier</option>
                <option value="vehicules">Véhicules</option>
                <option value="emploi">Emploi</option>
                <option value="electronique">Électronique</option>
                <option value="mode">Mode</option>
                <option value="maison">Maison</option>
                <option value="loisirs">Loisirs</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Prix</label>
              <input
                type="text"
                value={form.prix}
                onChange={set('prix')}
                placeholder="Ex : 250"
                className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Catégorie</label>
            <select
              value={form.idcategorie}
              onChange={set('idcategorie')}
              className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
            >
              <option value="">Sélectionner une catégorie…</option>
              {categoryOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nom}{c.type ? ` — ${c.type}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Description</label>
            <textarea
              value={form.description}
              onChange={set('description')}
              rows={3}
              placeholder="Décrivez votre produit ou service..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Ville</label>
              <input
                type="text"
                value={form.ville}
                onChange={set('ville')}
                placeholder="Votre ville"
                className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Téléphone</label>
              <input
                type="tel"
                value={form.telephone}
                onChange={set('telephone')}
                placeholder="+212..."
                className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Image</label>
            <div className="flex items-center gap-3">
              {form.image ? (
                <div className="w-16 h-16 rounded-lg overflow-hidden border border-background-200/70 flex-shrink-0">
                  <img src={form.image} alt="" className="w-full h-full object-cover" />
                </div>
              ) : (
                <div className="w-16 h-16 rounded-lg bg-background-100 flex items-center justify-center flex-shrink-0">
                  <i className="ri-image-line text-foreground-300"></i>
                </div>
              )}
              <div className="flex-1">
                <input ref={fileRef} type="file" accept="image/*" onChange={handleUpload} className="hidden" />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="px-3.5 py-2 rounded-lg border border-background-200/70 bg-background-50 text-xs font-medium text-foreground-700 hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
                >
                  <i className={uploading ? 'ri-loader-4-line animate-spin' : 'ri-upload-cloud-line'}></i>
                  {uploading ? 'Upload...' : form.image ? "Changer l'image" : 'Choisir une image'}
                </button>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={Number(form.publique) === 1}
              onChange={(e) => setForm((f) => ({ ...f, publique: e.target.checked ? 1 : 0 }))}
              className="w-4 h-4 rounded accent-primary-500 cursor-pointer"
            />
            <span className="text-sm text-foreground-700">Publier l&apos;annonce (visible par les clients)</span>
          </label>

          {error && (
            <div className="px-3.5 py-2.5 rounded-lg bg-red-50 text-red-600 text-xs flex items-center gap-2">
              <i className="ri-error-warning-line"></i>
              {error}
            </div>
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 py-2.5 rounded-full text-sm font-medium text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="flex-1 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap flex items-center justify-center gap-2"
            >
              {saving ? (
                <><i className="ri-loader-4-line animate-spin"></i>Enregistrement...</>
              ) : (
                <><i className="ri-save-line"></i>{editing ? 'Enregistrer' : 'Publier'}</>
              )}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}