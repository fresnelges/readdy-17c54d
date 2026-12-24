import { useEffect, useMemo, useRef, useState } from 'react';
import { uploadMediaFile } from '@/hooks/useUpload';
import {
  AD_ORIENTATIONS,
  EMPTY_AD_FORM,
  adLinkFor,
  createAd,
  formFromAd,
  loadAdCatalog,
  updateAd,
  type AdCatalogProduct,
  type AdCatalogService,
  type AdFormState,
  type ZifekAd,
} from '@/lib/zifekAds';

interface Props {
  ownerId: number;
  commerceId: number;
  storeBase: string;
  editing: ZifekAd | null;
  onClose: () => void;
  onSaved: () => void;
}

type Step = 'source' | 'form';

export default function AdCampaignModal({ ownerId, commerceId, storeBase, editing, onClose, onSaved }: Props) {
  const [step, setStep] = useState<Step>(editing ? 'form' : 'source');
  const [form, setForm] = useState<AdFormState>(editing ? formFromAd(editing) : EMPTY_AD_FORM);
  const [products, setProducts] = useState<AdCatalogProduct[]>([]);
  const [services, setServices] = useState<AdCatalogService[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    setCatalogLoading(true);
    loadAdCatalog(commerceId)
      .then((result) => {
        if (!active) return;
        setProducts(result.products);
        setServices(result.services);
      })
      .catch(() => {
        if (active) setError('Impossible de charger votre catalogue pour le moment.');
      })
      .finally(() => {
        if (active) setCatalogLoading(false);
      });
    return () => {
      active = false;
    };
  }, [commerceId]);

  const update = (patch: Partial<AdFormState>) => setForm((prev) => ({ ...prev, ...patch }));

  const chooseCanvas = () => {
    update({ source_type: 'canvas', product_id: null, service_id: null, link_url: form.link_url });
    setStep('form');
  };

  const chooseProduct = (product: AdCatalogProduct) => {
    update({
      source_type: 'product',
      product_id: product.id,
      service_id: null,
      title: form.title.trim() ? form.title : product.name,
      image: form.image || product.image || '',
      category_id: product.category_id,
      link_url: adLinkFor('product', product.id, storeBase),
      keywords: form.keywords || product.name,
    });
    setStep('form');
  };

  const chooseService = (service: AdCatalogService) => {
    update({
      source_type: 'service',
      product_id: null,
      service_id: service.id,
      title: form.title.trim() ? form.title : service.title,
      image: form.image || service.image || '',
      link_url: adLinkFor('service', service.id, storeBase),
      keywords: form.keywords || service.title,
    });
    setStep('form');
  };

  const handleUpload = async (file: File) => {
    setUploading(true);
    setError('');
    try {
      const url = await uploadMediaFile(file, 'ads');
      if (url) update({ image: url });
      else setError('L’image n’a pas pu être envoyée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Envoi de l’image impossible.');
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async () => {
    setError('');
    if (!form.title.trim()) {
      setError('Le titre de la campagne est obligatoire.');
      return;
    }
    if (form.source_type === 'product' && !form.product_id) {
      setError('Choisissez le produit à mettre en avant.');
      return;
    }
    if (form.source_type === 'service' && !form.service_id) {
      setError('Choisissez le service à mettre en avant.');
      return;
    }
    if (form.start_at && form.end_at) {
      const start = new Date(form.start_at).getTime();
      const end = new Date(form.end_at).getTime();
      if (!Number.isNaN(start) && !Number.isNaN(end) && end < start) {
        setError('La date de fin doit être postérieure à la date de début.');
        return;
      }
    }
    setSaving(true);
    try {
      if (editing) await updateAd(editing.id, form);
      else await createAd(ownerId, commerceId, form);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return products.slice(0, 24);
    return products.filter((p) => p.name.toLowerCase().includes(query)).slice(0, 24);
  }, [products, search]);

  const filteredServices = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return services.slice(0, 12);
    return services.filter((s) => s.title.toLowerCase().includes(query)).slice(0, 12);
  }, [services, search]);

  const orientation = AD_ORIENTATIONS.find((o) => o.value === form.orientation) || AD_ORIENTATIONS[0];

  return (
    <>
      <div className="fixed inset-0 bg-black/35 z-50" onClick={saving ? undefined : onClose} />
      <div
        className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[calc(100vw-1.5rem)] max-w-3xl bg-background-50 rounded-lg border border-background-200/70 flex flex-col"
        style={{ maxHeight: '92vh' }}
      >
        <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 flex-shrink-0">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-foreground-950 truncate">
              {editing ? 'Modifier la campagne' : 'Lancer une campagne'}
            </h3>
            <p className="text-[11px] text-foreground-500 truncate">
              Diffusée uniquement dans l’application Zifek, dans le chat de l’IA.
            </p>
          </div>
          <button
            onClick={onClose}
            disabled={saving}
            className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-40"
            title="Fermer"
          >
            <i className="ri-close-line text-foreground-500"></i>
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-5">
          {step === 'source' ? (
            <div className="space-y-4">
              <p className="text-sm text-foreground-600">
                Sur quoi porte la publicité&nbsp;?
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={chooseCanvas}
                  className="text-left p-4 rounded-lg border border-background-200/70 bg-background-100/60 hover:border-primary-300 hover:bg-primary-50/50 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center mb-2">
                    <i className="ri-layout-masonry-line text-lg"></i>
                  </span>
                  <span className="block text-sm font-semibold text-foreground-950">Canvas vide</span>
                  <span className="block text-xs text-foreground-500 mt-1">
                    Vous écrivez librement le titre, la description, l’image et le bouton.
                  </span>
                </button>

                <div className="p-4 rounded-lg border border-background-200/70 bg-background-50">
                  <span className="w-10 h-10 rounded-lg bg-accent-100 text-accent-700 flex items-center justify-center mb-2">
                    <i className="ri-shopping-bag-3-line text-lg"></i>
                  </span>
                  <span className="block text-sm font-semibold text-foreground-950">Un produit ou service existant</span>
                  <span className="block text-xs text-foreground-500 mt-1">
                    Le titre, l’image et le lien de la fiche sont repris automatiquement.
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-medium text-foreground-600">Choisir dans ma boutique</label>
                  {catalogLoading && <i className="ri-loader-4-line animate-spin text-foreground-400 text-sm"></i>}
                </div>
                <div className="relative mb-2">
                  <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher un produit ou un service…"
                    className="w-full pl-9 pr-3 py-2 rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                  />
                </div>

                {filteredProducts.length === 0 && filteredServices.length === 0 ? (
                  <p className="text-xs text-foreground-400 py-4 text-center">
                    Aucun produit ni service trouvé. Utilisez le canvas vide.
                  </p>
                ) : (
                  <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                    {filteredProducts.map((product) => (
                      <button
                        key={`p-${product.id}`}
                        type="button"
                        onClick={() => chooseProduct(product)}
                        className="w-full flex items-center gap-3 p-2 rounded-lg border border-background-200/70 bg-background-50 hover:border-primary-300 hover:bg-primary-50/40 transition-colors cursor-pointer text-left"
                      >
                        <span className="w-10 h-10 rounded-md overflow-hidden bg-background-100 flex items-center justify-center flex-shrink-0">
                          {product.image ? (
                            <img src={product.image} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <i className="ri-image-line text-foreground-300"></i>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-foreground-900 truncate">{product.name}</span>
                          <span className="block text-[11px] text-foreground-500">
                            Produit{product.price != null ? ` · ${product.price} ${product.currency || 'MAD'}` : ''}
                          </span>
                        </span>
                        <i className="ri-arrow-right-s-line text-foreground-400"></i>
                      </button>
                    ))}
                    {filteredServices.map((service) => (
                      <button
                        key={`s-${service.id}`}
                        type="button"
                        onClick={() => chooseService(service)}
                        className="w-full flex items-center gap-3 p-2 rounded-lg border border-background-200/70 bg-background-50 hover:border-accent-300 hover:bg-accent-50/40 transition-colors cursor-pointer text-left"
                      >
                        <span className="w-10 h-10 rounded-md overflow-hidden bg-background-100 flex items-center justify-center flex-shrink-0">
                          {service.image ? (
                            <img src={service.image} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <i className="ri-service-line text-foreground-300"></i>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-foreground-900 truncate">{service.title}</span>
                          <span className="block text-[11px] text-foreground-500">
                            Service{service.price != null ? ` · ${service.price} MAD` : ''}
                          </span>
                        </span>
                        <i className="ri-arrow-right-s-line text-foreground-400"></i>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px] gap-5">
              <div className="space-y-4 min-w-0">
                {!editing && (
                  <button
                    type="button"
                    onClick={() => setStep('source')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground-500 hover:text-foreground-800 transition-colors cursor-pointer"
                  >
                    <i className="ri-arrow-left-line"></i>
                    Changer la source
                  </button>
                )}

                <div>
                  <label className="block text-xs font-medium text-foreground-600 mb-1.5">Titre</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => update({ title: e.target.value })}
                    maxLength={80}
                    placeholder="Ex : Nouvelle collection, -30% cette semaine"
                    className="w-full px-3 py-2.5 rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground-600 mb-1.5">Description courte</label>
                  <textarea
                    value={form.description}
                    onChange={(e) => update({ description: e.target.value })}
                    rows={3}
                    maxLength={220}
                    placeholder="Une phrase qui donne envie de cliquer."
                    className="w-full px-3 py-2.5 rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 resize-none"
                  />
                  <p className="text-[11px] text-foreground-400 mt-1">{form.description.length}/220</p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground-600 mb-2">Image</label>
                  <div className="flex items-center gap-3">
                    <div className="w-24 h-16 rounded-md overflow-hidden bg-background-100 border border-background-200/70 flex items-center justify-center flex-shrink-0">
                      {form.image ? (
                        <img src={form.image} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <i className="ri-image-line text-xl text-foreground-300"></i>
                      )}
                    </div>
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        disabled={uploading}
                        className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-background-100 border border-background-200/70 text-xs font-medium text-foreground-700 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        {uploading ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-upload-2-line"></i>}
                        {form.image ? 'Changer l’image' : 'Ajouter une image'}
                      </button>
                      {form.image && (
                        <button
                          type="button"
                          onClick={() => update({ image: '' })}
                          className="text-xs text-foreground-400 hover:text-red-500 transition-colors cursor-pointer text-left"
                        >
                          <i className="ri-delete-bin-line mr-1"></i>Retirer
                        </button>
                      )}
                    </div>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleUpload(file);
                        if (fileRef.current) fileRef.current.value = '';
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground-600 mb-2">Type d’affichage</label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {AD_ORIENTATIONS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => update({ orientation: option.value })}
                        className={`px-2 py-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer text-center ${
                          form.orientation === option.value
                            ? 'border-primary-300 bg-primary-50 text-primary-700'
                            : 'border-background-200/70 bg-background-50 text-foreground-600 hover:bg-background-100'
                        }`}
                      >
                        <i
                          className={`block text-base mb-0.5 ${
                            option.value === 'portrait' ? 'ri-smartphone-line' : 'ri-aspect-ratio-line'
                          }`}
                        ></i>
                        {option.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-foreground-400 mt-1.5">{orientation.hint}</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-foreground-600 mb-1.5">Titre du bouton</label>
                    <input
                      type="text"
                      value={form.button_label}
                      onChange={(e) => update({ button_label: e.target.value })}
                      maxLength={28}
                      placeholder="Découvrir"
                      className="w-full px-3 py-2.5 rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-foreground-600 mb-1.5">Lien du bouton</label>
                    <input
                      type="text"
                      value={form.link_url}
                      onChange={(e) => update({ link_url: e.target.value })}
                      placeholder="https://maboutique.zifek.fr/produit/123"
                      className="w-full px-3 py-2.5 rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-foreground-600 mb-1.5">
                    Mots-clés <span className="text-foreground-400 font-normal">(pour la bonne réponse de l’IA)</span>
                  </label>
                  <input
                    type="text"
                    value={form.keywords}
                    onChange={(e) => update({ keywords: e.target.value })}
                    placeholder="robe, soirée, mariage, livraison"
                    className="w-full px-3 py-2.5 rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                  />
                  <p className="text-[11px] text-foreground-400 mt-1">
                    Séparés par des virgules. La campagne apparaît quand la question du client s’en rapproche.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-foreground-600 mb-1.5">Début (optionnel)</label>
                    <input
                      type="datetime-local"
                      value={form.start_at}
                      onChange={(e) => update({ start_at: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-foreground-600 mb-1.5">Fin (optionnel)</label>
                    <input
                      type="datetime-local"
                      value={form.end_at}
                      onChange={(e) => update({ end_at: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-foreground-600 mb-1.5">Budget indicatif (MAD)</label>
                    <input
                      type="number"
                      min="0"
                      value={form.budget}
                      onChange={(e) => update({ budget: e.target.value })}
                      placeholder="Optionnel"
                      className="w-full px-3 py-2.5 rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-foreground-600 mb-1.5">Statut</label>
                    <div className="flex gap-2">
                      {(['active', 'paused'] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          onClick={() => update({ status })}
                          className={`flex-1 px-3 py-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                            form.status === status
                              ? 'border-primary-300 bg-primary-50 text-primary-700'
                              : 'border-background-200/70 bg-background-50 text-foreground-600 hover:bg-background-100'
                          }`}
                        >
                          {status === 'active' ? 'Diffuser' : 'En pause'}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {error && (
                  <div className="px-3 py-2.5 rounded-md bg-red-50 border border-red-100 flex items-start gap-2">
                    <i className="ri-error-warning-line text-red-500 text-sm flex-shrink-0 mt-0.5"></i>
                    <span className="text-xs text-red-700">{error}</span>
                  </div>
                )}
              </div>

              {/* Aperçu */}
              <div className="lg:sticky lg:top-2 self-start">
                <div className="flex items-center gap-1.5 mb-2">
                  <i className="ri-smartphone-line text-accent-500"></i>
                  <span className="text-xs font-semibold text-foreground-700">Aperçu dans le chat</span>
                </div>
                <div className="rounded-xl border border-background-200/70 bg-background-100 p-3">
                  <div className="rounded-lg bg-primary-50/60 px-2.5 py-2 mb-2">
                    <p className="text-[10px] font-semibold text-primary-700">Assistant Zifek</p>
                    <p className="text-[11px] text-foreground-600 mt-0.5">Voici ce que j’ai trouvé pour vous…</p>
                  </div>
                  <div className="rounded-lg overflow-hidden border border-background-200/70 bg-background-50">
                    <div className={`w-full ${orientation.ratio} bg-background-200/60 overflow-hidden`}>
                      {form.image ? (
                        <img src={form.image} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <i className="ri-image-line text-2xl text-foreground-300"></i>
                        </div>
                      )}
                    </div>
                    <div className="p-2.5">
                      <p className="text-[11px] font-bold text-foreground-950 line-clamp-1">
                        {form.title || 'Titre de la campagne'}
                      </p>
                      <p className="text-[10px] text-foreground-500 mt-0.5 line-clamp-2">
                        {form.description || 'Description courte de la publicité.'}
                      </p>
                      <span className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-500 text-background-50 text-[10px] font-semibold">
                        {form.button_label || 'Découvrir'}
                        <i className="ri-arrow-right-line"></i>
                      </span>
                      <p className="text-[9px] text-foreground-400 mt-1.5">Sponsorisé</p>
                    </div>
                  </div>
                </div>
                <p className="text-[11px] text-foreground-400 mt-2 leading-relaxed">
                  Cette carte n’apparaît jamais sur votre site web : seulement dans l’application, après une réponse de l’assistant.
                </p>
              </div>
            </div>
          )}
        </div>

        {step === 'form' && (
          <div className="flex items-center justify-end gap-3 px-5 h-14 border-t border-background-200/70 flex-shrink-0">
            <button
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 rounded-full text-sm font-medium text-foreground-600 hover:text-foreground-800 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40"
            >
              Annuler
            </button>
            <button
              onClick={handleSave}
              disabled={saving || uploading}
              className="px-5 py-2 rounded-full text-sm font-semibold bg-primary-500 text-background-50 whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-2"
            >
              {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-check-line"></i>}
              {editing ? 'Enregistrer' : 'Lancer la campagne'}
            </button>
          </div>
        )}
      </div>
    </>
  );
}