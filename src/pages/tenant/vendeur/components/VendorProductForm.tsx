import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { uploadMediaFile } from '@/hooks/useUpload';
import { fetchCommerceCategories, type CommerceCategory } from '@/lib/marketplaceCategories';
import type { ZifekUser } from '@/hooks/useAuth';

export interface AnnonceItem {
  id: number;
  titre: string;
  type: string | null;
  description: string | null;
  prix: string | null;
  ville: string | null;
  pays?: string | null;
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
  /** Nature pré-sélectionnée : produits / services / annonces. */
  defaultType?: string;
  /** Catégorie principale déclarée par le vendeur (pré-remplie). */
  vendorCategoryId?: number | null;
  vendorCategoryNom?: string | null;
}

type Nature = 'produits' | 'services' | 'annonces';

/** Nature d'un contenu à partir de son type enregistré. */
function natureOf(type?: string | null): Nature {
  const t = (type || '').trim().toLowerCase();
  if (t === 'produits' || t === 'produit') return 'produits';
  if (t === 'services' || t === 'service') return 'services';
  return 'annonces';
}

const NATURES: { value: Nature; label: string; icon: string }[] = [
  { value: 'produits', label: 'Produit', icon: 'ri-shopping-bag-3-line' },
  { value: 'services', label: 'Service', icon: 'ri-service-line' },
  { value: 'annonces', label: 'Annonce', icon: 'ri-megaphone-line' },
];

/** Sous-types d'annonce (annonces classiques). */
const CLASSIFIED_TYPES: { value: string; label: string }[] = [
  { value: 'immobilier', label: 'Immobilier' },
  { value: 'vehicules', label: 'Véhicules' },
  { value: 'emploi', label: 'Emploi' },
  { value: 'electronique', label: 'Électronique' },
  { value: 'mode', label: 'Mode' },
  { value: 'maison', label: 'Maison' },
  { value: 'loisirs', label: 'Loisirs' },
  { value: 'annonce', label: 'Autre annonce' },
];

function titleFor(nature: Nature, editing: boolean): string {
  if (nature === 'produits') return editing ? 'Modifier le produit' : 'Nouveau produit';
  if (nature === 'services') return editing ? 'Modifier le service' : 'Nouveau service';
  return editing ? 'Modifier l\u2019annonce' : 'Nouvelle annonce';
}

export default function VendorProductForm({
  user,
  marketplaceId,
  editing,
  onClose,
  onSaved,
  defaultType,
  vendorCategoryId,
  vendorCategoryNom,
}: VendorProductFormProps) {
  const initialNature = natureOf(editing?.type ?? defaultType);

  const [nature, setNature] = useState<Nature>(initialNature);
  const [classifType, setClassifType] = useState<string>(() => {
    const t = (editing?.type ?? '').trim().toLowerCase();
    return CLASSIFIED_TYPES.some((c) => c.value === t) ? t : 'annonce';
  });
  const [titre, setTitre] = useState(editing?.titre ?? '');
  const [description, setDescription] = useState(editing?.description ?? '');
  const [prix, setPrix] = useState(editing?.prix ?? '');
  const [image, setImage] = useState(editing?.image ?? '');
  const [publique, setPublique] = useState(editing?.publique ?? 1);
  const [idcategorie, setIdcategorie] = useState<string>(() => {
    if (editing?.idcategorie != null) return String(editing.idcategorie);
    if (vendorCategoryId != null) return String(vendorCategoryId);
    return '';
  });

  const [categories, setCategories] = useState<CommerceCategory[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  // Catégories strictement issues de CETTE marketplace (isolées par commerce).
  useEffect(() => {
    let active = true;
    (async () => {
      if (!marketplaceId) {
        setCategories([]);
        return;
      }
      const cats = await fetchCommerceCategories(marketplaceId);
      if (!active) return;
      setCategories(cats.filter((c) => c.afficher === 1));
    })();
    return () => { active = false; };
  }, [marketplaceId]);

  // Répartition racines + sous-catégories pour un affichage hiérarchique.
  const grouped = useMemo(() => {
    const roots = categories.filter((c) => c.parent_id == null);
    const childrenOf = (parentId: number) => categories.filter((c) => c.parent_id === parentId);
    return roots.map((root) => ({ root, children: childrenOf(root.id) }));
  }, [categories]);

  // Un contenu annoncé dans une sous-catégorie orpheline (parent absent) reste visible.
  const orphanChildren = useMemo(() => {
    const rootIds = new Set(grouped.map((g) => g.root.id));
    return categories.filter((c) => c.parent_id != null && !rootIds.has(c.parent_id));
  }, [categories, grouped]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const url = await uploadMediaFile(file, 'annonces');
      setImage(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'upload de l'image");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!titre.trim()) {
      setError('Le titre est obligatoire.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      // Le type enregistré dépend de la nature choisie.
      const type = nature === 'produits' ? 'produits' : nature === 'services' ? 'services' : (classifType || 'annonce');

      // Pays & ville du compte vendeur : enregistrés pour chaque contenu,
      // même s'ils ne sont pas affichés dans ce formulaire.
      const pays = editing?.pays ?? user["Pays"] ?? '';
      const ville = editing?.ville ?? user["Ville"] ?? '';
      // Le téléphone du compte sert de contact (champ retiré du formulaire).
      const telephone = editing?.telephone ?? user.telephone ?? '';

      const payload = {
        titre: titre.trim(),
        type,
        description: description.trim(),
        prix: prix.trim(),
        ville,
        pays,
        telephone,
        image: image.trim(),
        publique: Number(publique),
        idcategorie: idcategorie ? Number(idcategorie) : null,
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
            {titleFor(nature, !!editing)}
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
          {/* Nature : produit / service / annonce (trois choses distinctes) */}
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nature du contenu</label>
            <div className="flex items-center gap-1 bg-background-100 rounded-full p-1">
              {NATURES.map((n) => (
                <button
                  key={n.value}
                  type="button"
                  onClick={() => setNature(n.value)}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    nature === n.value ? 'bg-background-50 text-foreground-950 shadow-sm' : 'text-foreground-500 hover:text-foreground-800'
                  }`}
                >
                  <i className={n.icon}></i>
                  {n.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">
              Titre <span className="text-red-500">*</span>
            </label>
            <input
              type="text"
              value={titre}
              onChange={(e) => setTitre(e.target.value)}
              placeholder={
                nature === 'produits' ? 'Ex : Canapé 3 places en tissu'
                  : nature === 'services' ? 'Ex : Coiffure à domicile'
                    : 'Ex : Appartement 2 chambres à louer'
              }
              className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
            />
          </div>

          {/* Sous-type d'annonce (uniquement pour les annonces) */}
          {nature === 'annonces' && (
            <div>
              <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Sous-type d&apos;annonce</label>
              <select
                value={classifType}
                onChange={(e) => setClassifType(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
              >
                {CLASSIFIED_TYPES.map((c) => (
                  <option key={c.value} value={c.value}>{c.label}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Prix</label>
            <input
              type="text"
              value={prix}
              onChange={(e) => setPrix(e.target.value)}
              placeholder="Ex : 250"
              className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
            />
          </div>

          {/* Catégorie de la marketplace (racines + sous-catégories) */}
          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Catégorie</label>
            <select
              value={idcategorie}
              onChange={(e) => setIdcategorie(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
            >
              <option value="">Sélectionner une catégorie…</option>
              {grouped.map(({ root, children }) => (
                <optgroup key={root.id} label={root.nom}>
                  <option value={root.id}>{root.nom}</option>
                  {children.map((ch) => (
                    <option key={ch.id} value={ch.id}>&nbsp;&nbsp;— {ch.nom}</option>
                  ))}
                </optgroup>
              ))}
              {orphanChildren.length > 0 && (
                <optgroup label="Autres sous-catégories">
                  {orphanChildren.map((ch) => (
                    <option key={ch.id} value={ch.id}>&nbsp;&nbsp;— {ch.nom}</option>
                  ))}
                </optgroup>
              )}
            </select>
            {vendorCategoryNom && (
              <p className="mt-1.5 text-[11px] text-foreground-400 flex items-center gap-1.5">
                <i className="ri-price-tag-3-line"></i>
                Votre catégorie de vendeur : <strong>{vendorCategoryNom}</strong>
              </p>
            )}
            {categories.length === 0 && (
              <p className="mt-1.5 text-[11px] text-foreground-400">
                La marketplace n&apos;a pas encore créé de catégories.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Décrivez votre produit, service ou annonce..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 resize-none"
            />
          </div>

          {/* Pays & ville hérités du compte vendeur (non modifiables ici) */}
          {(user["Pays"] || user["Ville"]) && (
            <div className="px-3.5 py-2.5 rounded-lg bg-background-100 border border-background-200/70 text-[11px] text-foreground-500 flex items-center gap-2">
              <i className="ri-map-pin-2-line"></i>
              Enregistré avec votre localisation : {[user["Ville"], user["Pays"]].filter(Boolean).join(', ')}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Image</label>
            <div className="flex items-center gap-3">
              {image ? (
                <div className="w-16 h-16 rounded-lg overflow-hidden border border-background-200/70 flex-shrink-0">
                  <img src={image} alt="" className="w-full h-full object-cover" />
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
                  {uploading ? 'Upload...' : image ? "Changer l'image" : 'Choisir une image'}
                </button>
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={Number(publique) === 1}
              onChange={(e) => setPublique(e.target.checked ? 1 : 0)}
              className="w-4 h-4 rounded accent-primary-500 cursor-pointer"
            />
            <span className="text-sm text-foreground-700">Publier (visible par les clients)</span>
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