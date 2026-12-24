// ── Zifek Ads : campagnes publicitaires affichées dans l'application ──
//
// Une campagne est créée par le commerçant depuis /dashboard/zifek-ads.
// Elle n'apparaît JAMAIS sur le site web : uniquement dans l'application
// mobile, dans le chat de l'IA (après la réponse) et sur les écrans qui
// appellent la route `ads/serve`.
//
// Table `zifek_ads` : mêmes colonnes que la passerelle mobile.

import { supabase } from '@/lib/supabase';

export type AdSource = 'product' | 'service' | 'canvas';
export type AdOrientation = 'landscape' | 'horizontal' | 'portrait' | 'square';
export type AdStatus = 'active' | 'paused' | 'draft';

export interface ZifekAd {
  id: number;
  owner_id: number;
  commerce_id: number | null;
  source_type: AdSource;
  product_id: number | null;
  service_id: number | null;
  title: string;
  description: string;
  image: string;
  orientation: AdOrientation;
  button_label: string;
  link_url: string;
  category_id: number | null;
  keywords: string;
  status: AdStatus;
  budget: number | null;
  start_at: string | null;
  end_at: string | null;
  impressions: number;
  clicks: number;
  created_at: string;
}

export interface AdFormState {
  source_type: AdSource;
  product_id: number | null;
  service_id: number | null;
  title: string;
  description: string;
  image: string;
  orientation: AdOrientation;
  button_label: string;
  link_url: string;
  category_id: number | null;
  keywords: string;
  status: AdStatus;
  budget: string;
  start_at: string;
  end_at: string;
}

export interface AdCatalogProduct {
  id: number;
  name: string;
  price: number | null;
  currency: string | null;
  category_id: number | null;
  image: string | null;
}

export interface AdCatalogService {
  id: number;
  title: string;
  price: number | null;
  image: string | null;
}

export const AD_ORIENTATIONS: { value: AdOrientation; label: string; hint: string; ratio: string }[] = [
  { value: 'landscape', label: 'Paysage', hint: 'Bannière large, 16:9', ratio: 'aspect-video' },
  { value: 'horizontal', label: 'Horizontal', hint: 'Carte compacte, 4:3', ratio: 'aspect-[4/3]' },
  { value: 'portrait', label: 'Portrait', hint: 'Visuel vertical, 3:4', ratio: 'aspect-[3/4]' },
  { value: 'square', label: 'Carré', hint: 'Vignette, 1:1', ratio: 'aspect-square' },
];

export const AD_STATUS_LABEL: Record<AdStatus, string> = {
  active: 'En diffusion',
  paused: 'En pause',
  draft: 'Brouillon',
};

export const EMPTY_AD_FORM: AdFormState = {
  source_type: 'canvas',
  product_id: null,
  service_id: null,
  title: '',
  description: '',
  image: '',
  orientation: 'landscape',
  button_label: 'Découvrir',
  link_url: '',
  category_id: null,
  keywords: '',
  status: 'active',
  budget: '',
  start_at: '',
  end_at: '',
};

function toAd(row: Record<string, unknown>): ZifekAd {
  return {
    id: Number(row.id),
    owner_id: Number(row.owner_id),
    commerce_id: row.commerce_id == null ? null : Number(row.commerce_id),
    source_type: (row.source_type as AdSource) || 'canvas',
    product_id: row.product_id == null ? null : Number(row.product_id),
    service_id: row.service_id == null ? null : Number(row.service_id),
    title: String(row.title || ''),
    description: String(row.description || ''),
    image: String(row.image || ''),
    orientation: (row.orientation as AdOrientation) || 'landscape',
    button_label: String(row.button_label || 'Découvrir'),
    link_url: String(row.link_url || ''),
    category_id: row.category_id == null ? null : Number(row.category_id),
    keywords: String(row.keywords || ''),
    status: (row.status as AdStatus) || 'active',
    budget: row.budget == null ? null : Number(row.budget),
    start_at: row.start_at ? String(row.start_at) : null,
    end_at: row.end_at ? String(row.end_at) : null,
    impressions: Number(row.impressions || 0),
    clicks: Number(row.clicks || 0),
    created_at: String(row.created_at || ''),
  };
}

/** Campagnes du commerce, les plus récentes d'abord. */
export async function listMerchantAds(ownerId: number): Promise<ZifekAd[]> {
  if (!ownerId) return [];
  const { data, error } = await supabase
    .from('zifek_ads')
    .select('*')
    .eq('owner_id', ownerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((row) => toAd(row as Record<string, unknown>));
}

/** Crée une campagne à partir du formulaire. */
export async function createAd(
  ownerId: number,
  commerceId: number,
  form: AdFormState,
): Promise<ZifekAd> {
  const payload = {
    owner_id: ownerId,
    commerce_id: commerceId || ownerId,
    source_type: form.source_type,
    product_id: form.source_type === 'product' ? form.product_id : null,
    service_id: form.source_type === 'service' ? form.service_id : null,
    title: form.title.trim(),
    description: form.description.trim() || null,
    image: form.image.trim() || null,
    orientation: form.orientation,
    button_label: form.button_label.trim() || 'Découvrir',
    link_url: form.link_url.trim() || null,
    category_id: form.category_id,
    keywords: form.keywords.trim() || null,
    status: form.status,
    budget: form.budget.trim() ? Number(form.budget) : null,
    start_at: form.start_at ? new Date(form.start_at).toISOString() : null,
    end_at: form.end_at ? new Date(form.end_at).toISOString() : null,
  };
  const { data, error } = await supabase.from('zifek_ads').insert(payload).select('*');
  if (error) throw new Error(error.message);
  const row = (data || [])[0];
  if (!row) throw new Error('La campagne n’a pas pu être enregistrée.');
  return toAd(row as Record<string, unknown>);
}

/** Met à jour une campagne existante. */
export async function updateAd(id: number, form: AdFormState): Promise<ZifekAd> {
  const payload = {
    source_type: form.source_type,
    product_id: form.source_type === 'product' ? form.product_id : null,
    service_id: form.source_type === 'service' ? form.service_id : null,
    title: form.title.trim(),
    description: form.description.trim() || null,
    image: form.image.trim() || null,
    orientation: form.orientation,
    button_label: form.button_label.trim() || 'Découvrir',
    link_url: form.link_url.trim() || null,
    category_id: form.category_id,
    keywords: form.keywords.trim() || null,
    status: form.status,
    budget: form.budget.trim() ? Number(form.budget) : null,
    start_at: form.start_at ? new Date(form.start_at).toISOString() : null,
    end_at: form.end_at ? new Date(form.end_at).toISOString() : null,
    updated_at: new Date().toISOString(),
  };
  const { data, error } = await supabase.from('zifek_ads').update(payload).eq('id', id).select('*');
  if (error) throw new Error(error.message);
  const row = (data || [])[0];
  if (!row) throw new Error('La campagne n’a pas pu être mise à jour.');
  return toAd(row as Record<string, unknown>);
}

/** Change seulement le statut (diffuser / mettre en pause). */
export async function setAdStatus(id: number, status: AdStatus): Promise<void> {
  const { error } = await supabase
    .from('zifek_ads')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteAd(id: number): Promise<void> {
  const { error } = await supabase.from('zifek_ads').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

/** Produits et services réellement publiés par le commerce. */
export async function loadAdCatalog(commerceId: number): Promise<{
  products: AdCatalogProduct[];
  services: AdCatalogService[];
}> {
  if (!commerceId) return { products: [], services: [] };

  const productsReq = supabase
    .from('product_items')
    .select('id, name, price, currency, category_id, media')
    .eq('idcommerce', commerceId)
    .order('name', { ascending: true })
    .limit(200);

  const servicesReq = supabase
    .from('services')
    .select('id, titre, prix, product_image, owner, idvendeur')
    .or(`owner.eq.${commerceId},idvendeur.eq.${commerceId}`)
    .limit(200);

  const [productsRes, servicesRes] = await Promise.all([productsReq, servicesReq]);

  const products: AdCatalogProduct[] = ((productsRes.data || []) as Record<string, unknown>[]).map((row) => {
    const media = Array.isArray(row.media) ? (row.media as { url?: string }[]) : [];
    return {
      id: Number(row.id),
      name: String(row.name || ''),
      price: row.price == null ? null : Number(row.price),
      currency: row.currency ? String(row.currency) : null,
      category_id: row.category_id == null ? null : Number(row.category_id),
      image: media[0] && media[0].url ? String(media[0].url) : null,
    };
  });

  const services: AdCatalogService[] = ((servicesRes.data || []) as Record<string, unknown>[]).map((row) => ({
    id: Number(row.id),
    title: String(row.titre || ''),
    price: row.prix == null ? null : Number(row.prix),
    image: row.product_image ? String(row.product_image) : null,
  }));

  return { products, services };
}

/** Lien public d'une fiche produit / service sur la boutique du commerçant. */
export function adLinkFor(source: AdSource, id: number | null, storeBase: string): string {
  if (id == null || id <= 0) return '';
  const base = storeBase.replace(/\/+$/, '');
  if (source === 'service') return `${base}/service/${id}`;
  if (source === 'product') return `${base}/produit/${id}`;
  return '';
}

/** Ouvre le formulaire à partir d'une campagne existante. */
export function formFromAd(ad: ZifekAd): AdFormState {
  return {
    source_type: ad.source_type,
    product_id: ad.product_id,
    service_id: ad.service_id,
    title: ad.title,
    description: ad.description,
    image: ad.image,
    orientation: ad.orientation,
    button_label: ad.button_label,
    link_url: ad.link_url,
    category_id: ad.category_id,
    keywords: ad.keywords,
    status: ad.status,
    budget: ad.budget == null ? '' : String(ad.budget),
    start_at: ad.start_at ? ad.start_at.slice(0, 16) : '',
    end_at: ad.end_at ? ad.end_at.slice(0, 16) : '',
  };
}

/** Taux de clic, arrondi, sans jamais diviser par zéro. */
export function clickRate(ad: ZifekAd): number {
  if (!ad.impressions) return 0;
  return Math.round((ad.clicks / ad.impressions) * 1000) / 10;
}

/** Une campagne est-elle visible en ce moment ? */
export function isAdLive(ad: ZifekAd): boolean {
  if (ad.status !== 'active') return false;
  const now = Date.now();
  if (ad.start_at && new Date(ad.start_at).getTime() > now) return false;
  if (ad.end_at && new Date(ad.end_at).getTime() < now) return false;
  return true;
}