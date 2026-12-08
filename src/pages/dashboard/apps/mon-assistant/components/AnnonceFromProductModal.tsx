import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createCatalogItem,
  listAssistantProducts,
  type AssistantProductOption,
  type AssistantReply,
} from '@/lib/assistantChat';

interface AnnonceFromProductModalProps {
  open: boolean;
  userId: number;
  onClose: () => void;
  /** Reçoit la réponse de l'assistant pour l'ajouter au fil de discussion. */
  onCreated: (payload: AssistantReply) => void;
}

/**
 * AnnonceFromProductModal — créer une annonce marketplace à partir d'un
 * produit déjà présent dans le catalogue, sans reprendre de photo.
 */
export default function AnnonceFromProductModal({
  open,
  userId,
  onClose,
  onCreated,
}: AnnonceFromProductModalProps) {
  const [products, setProducts] = useState<AssistantProductOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const rows = await listAssistantProducts(userId);
      setProducts(rows);
      if (rows.length === 0) {
        setError('Aucun produit dans votre catalogue pour le moment. Créez d’abord un produit dans Boutique → Produits.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger vos produits.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setBusyId(null);
    void load();
  }, [open, load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => p.name.toLowerCase().includes(q));
  }, [products, query]);

  const createFrom = useCallback(async (product: AssistantProductOption) => {
    if (busyId) return;
    setBusyId(product.id);
    setError(null);
    try {
      const payload = await createCatalogItem({
        userId,
        message: `Crée une annonce à partir de mon produit « ${product.name} »`,
        kind: 'annonce',
        sourceProductId: product.id,
        allowMultiple: false,
      });
      onCreated(payload);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La création de l’annonce a échoué.');
    } finally {
      setBusyId(null);
    }
  }, [busyId, userId, onCreated, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center px-0 sm:px-4">
      <button
        type="button"
        aria-label="Fermer"
        onClick={onClose}
        className="absolute inset-0 bg-black/40 cursor-pointer"
      />
      <div className="relative w-full sm:max-w-lg max-h-[85dvh] bg-background-50 rounded-t-2xl sm:rounded-2xl border border-background-200/70 flex flex-col overflow-hidden">
        <div className="flex items-start gap-2.5 px-4 py-3 border-b border-background-200/70 flex-shrink-0">
          <span className="w-8 h-8 rounded-full bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
            <i className="ri-megaphone-line text-sm"></i>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold font-heading text-foreground-950 leading-tight">
              Annonce depuis un produit
            </p>
            <p className="text-[11px] text-foreground-500 leading-snug">
              Reprenez la photo, le titre et le prix d’un produit existant : aucune nouvelle photo à envoyer.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full text-foreground-500 hover:bg-background-100 transition-colors cursor-pointer flex-shrink-0"
            title="Fermer"
          >
            <i className="ri-close-line"></i>
          </button>
        </div>

        <div className="px-4 py-2.5 border-b border-background-200/70 flex-shrink-0">
          <div className="relative">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un produit…"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-background-200/70 bg-background-50 text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-2 focus:ring-primary-100"
            />
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-3 py-2">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-foreground-500">
              <i className="ri-loader-4-line animate-spin"></i>
              Chargement de votre catalogue…
            </div>
          )}

          {!loading && filtered.length === 0 && !error && (
            <p className="text-xs text-foreground-500 text-center py-8">
              Aucun produit ne correspond à « {query} ».
            </p>
          )}

          <div className="space-y-1.5">
            {filtered.map((product) => (
              <div
                key={product.id}
                className="flex items-center gap-2.5 px-2 py-2 rounded-lg border border-background-200/70 bg-background-50 hover:border-primary-200 transition-colors"
              >
                <div className="w-11 h-11 rounded-md overflow-hidden bg-background-100 flex items-center justify-center flex-shrink-0">
                  {product.image ? (
                    <img src={product.image} alt={product.name} className="w-full h-full object-cover object-top" />
                  ) : (
                    <i className="ri-image-line text-foreground-400"></i>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-foreground-900 truncate">{product.name}</p>
                  <p className="text-[11px] text-foreground-500">
                    {product.price != null ? `${product.price.toFixed(2)} ${product.currency || ''}`.trim() : 'Prix à définir'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void createFrom(product)}
                  disabled={busyId !== null}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer flex-shrink-0"
                >
                  {busyId === product.id ? (
                    <><i className="ri-loader-4-line animate-spin"></i>Création…</>
                  ) : (
                    <><i className="ri-add-line"></i>Créer l’annonce</>
                  )}
                </button>
              </div>
            ))}
          </div>
        </div>

        {error && (
          <div className="px-4 pb-3 flex-shrink-0">
            <div className="flex items-start gap-2 px-2.5 py-2 rounded-lg bg-red-50 text-[11px] text-red-600">
              <i className="ri-error-warning-line mt-0.5 flex-shrink-0"></i>
              <span className="flex-1 break-words">{error}</span>
              <button type="button" onClick={() => setError(null)} className="cursor-pointer flex-shrink-0">
                <i className="ri-close-line"></i>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}