import { supabase } from '@/lib/supabase';
import type { BookingActor } from '@/lib/coreBookings';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — PANIER DE L'UTILISATEUR AUTHENTIFIÉ
// Le panier appartient TOUJOURS à l'utilisateur authentifié : l'agent IA
// ne transmet jamais de user_id. Les prix et stocks sont relus dans le
// catalogue réel (product_items / product_skus) à chaque opération.
// ─────────────────────────────────────────────────────────────

export interface CartItem {
  id: number;
  cart_id: number;
  product_id: number;
  variant_id: number | null;
  name: string | null;
  unit_price: number;
  quantity: number;
  currency: string;
  merchant_id: number | null;
  image_url: string | null;
}

export interface CartView {
  ok: boolean;
  cartId?: number;
  currency: string;
  items: CartItem[];
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
  couponCode: string | null;
  error?: string;
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function firstImage(media: unknown): string | null {
  if (Array.isArray(media) && media.length > 0) {
    const first = media[0] as Record<string, unknown>;
    if (first && typeof first.url === 'string') return first.url;
  }
  return null;
}

/** Crée (ou retrouve) le panier de l'utilisateur. */
async function ensureCart(actor: BookingActor): Promise<{ id: number; currency: string; couponCode: string | null } | null> {
  if (!actor.userId) return null;
  const { data: existing } = await supabase
    .from('core_carts')
    .select('id, currency, coupon_code')
    .eq('user_id', actor.userId)
    .maybeSingle();
  const row = existing as Record<string, unknown> | null;
  if (row?.id != null) {
    return { id: Number(row.id), currency: String(row.currency || 'MAD'), couponCode: row.coupon_code ? String(row.coupon_code) : null };
  }
  const { data, error } = await supabase
    .from('core_carts')
    .insert({
      tenant_id: actor.tenantId,
      organization_id: actor.organizationId,
      user_id: actor.userId,
      currency: 'MAD',
    })
    .select('id, currency, coupon_code')
    .maybeSingle();
  if (error || !data) return null;
  const created = data as Record<string, unknown>;
  return { id: Number(created.id), currency: String(created.currency || 'MAD'), couponCode: null };
}

export async function getCart(actor: BookingActor): Promise<CartView> {
  const empty: CartView = { ok: false, currency: 'MAD', items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null };
  if (!actor.userId) return { ...empty, error: 'Authentification requise pour consulter un panier.' };
  const cart = await ensureCart(actor);
  if (!cart) return { ...empty, error: 'Panier indisponible.' };

  const { data, error } = await supabase
    .from('core_cart_items')
    .select('*')
    .eq('cart_id', cart.id)
    .order('id', { ascending: true });
  if (error) return { ...empty, cartId: cart.id, currency: cart.currency, error: error.message };

  const items = ((data || []) as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id),
    cart_id: Number(r.cart_id),
    product_id: Number(r.product_id),
    variant_id: r.variant_id != null ? Number(r.variant_id) : null,
    name: r.name ? String(r.name) : null,
    unit_price: num(r.unit_price),
    quantity: num(r.quantity),
    currency: String(r.currency || cart.currency),
    merchant_id: r.merchant_id != null ? Number(r.merchant_id) : null,
    image_url: r.image_url ? String(r.image_url) : null,
  }));

  const subtotal = round2(items.reduce((s, i) => s + i.unit_price * i.quantity, 0));
  const discount = 0;
  const total = round2(subtotal - discount);
  return {
    ok: true,
    cartId: cart.id,
    currency: items[0]?.currency || cart.currency,
    items,
    subtotal,
    discount,
    shipping: 0,
    total,
    couponCode: cart.couponCode,
  };
}

interface AddInput {
  productId: number;
  variantId?: number | null;
  quantity?: number;
}

interface ProductSnapshot {
  name: string;
  price: number;
  currency: string;
  merchantId: number | null;
  image: string | null;
  stock: number | null;
}

async function snapshotProduct(productId: number, variantId?: number | null): Promise<{ ok: boolean; data?: ProductSnapshot; error?: string }> {
  const { data: product } = await supabase
    .from('product_items')
    .select('id, name, price, currency, stock, media, discount_enabled, discount_price, status, owner, idcommerce')
    .eq('id', productId)
    .maybeSingle();
  const p = product as Record<string, unknown> | null;
  if (!p) return { ok: false, error: `Produit #${productId} introuvable.` };
  if (String(p.status || 'active') !== 'active') return { ok: false, error: 'Ce produit n’est pas publié.' };

  let price = p.discount_enabled && p.discount_price != null ? num(p.discount_price) : num(p.price);
  let stock = p.stock != null ? num(p.stock) : null;

  if (variantId) {
    const { data: sku } = await supabase
      .from('product_skus')
      .select('id, label, price, stock, discount_enabled, discount_price')
      .eq('id', variantId)
      .eq('product_id', productId)
      .maybeSingle();
    const s = sku as Record<string, unknown> | null;
    if (!s) return { ok: false, error: 'Variante introuvable pour ce produit.' };
    price = s.discount_enabled && s.discount_price != null ? num(s.discount_price) : num(s.price);
    stock = s.stock != null ? num(s.stock) : stock;
  }

  return {
    ok: true,
    data: {
      name: String(p.name || `Produit #${productId}`),
      price: round2(price),
      currency: String(p.currency || 'MAD'),
      merchantId: p.idcommerce != null ? Number(p.idcommerce) : p.owner != null ? Number(p.owner) : null,
      image: firstImage(p.media),
      stock,
    },
  };
}

export async function addToCart(actor: BookingActor, input: AddInput): Promise<CartView> {
  if (!actor.userId) return { ok: false, currency: 'MAD', items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null, error: 'Authentification requise.' };
  const quantity = Math.max(1, input.quantity || 1);
  const snap = await snapshotProduct(input.productId, input.variantId);
  if (!snap.ok || !snap.data) {
    return { ok: false, currency: 'MAD', items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null, error: snap.error };
  }
  const product = snap.data;
  if (product.stock != null && product.stock < quantity) {
    return { ok: false, currency: product.currency, items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null, error: `Stock insuffisant (${product.stock} disponible(s)).` };
  }

  const cart = await ensureCart(actor);
  if (!cart) return { ok: false, currency: product.currency, items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null, error: 'Panier indisponible.' };

  const variantId = input.variantId ?? null;
  const { data: existing } = await supabase
    .from('core_cart_items')
    .select('id, quantity')
    .eq('cart_id', cart.id)
    .eq('product_id', input.productId)
    .is('variant_id', variantId)
    .maybeSingle();
  const row = existing as Record<string, unknown> | null;

  if (row?.id != null) {
    const nextQty = num(row.quantity) + quantity;
    if (product.stock != null && product.stock < nextQty) {
      return { ...await getCart(actor), error: `Stock insuffisant (${product.stock} disponible(s)).` };
    }
    await supabase.from('core_cart_items').update({ quantity: nextQty, unit_price: product.price }).eq('id', row.id);
  } else {
    await supabase.from('core_cart_items').insert({
      cart_id: cart.id,
      product_id: input.productId,
      variant_id: variantId,
      name: product.name,
      unit_price: product.price,
      quantity,
      currency: product.currency,
      merchant_id: product.merchantId,
      image_url: product.image,
    });
  }
  await supabase.from('core_carts').update({ updated_at: new Date().toISOString(), currency: product.currency }).eq('id', cart.id);
  return getCart(actor);
}

export async function addMultipleToCart(actor: BookingActor, items: AddInput[]): Promise<CartView & { added: number; rejected: { productId: number; error: string }[] }> {
  const rejected: { productId: number; error: string }[] = [];
  let added = 0;
  for (const item of items.slice(0, 20)) {
    const res = await addToCart(actor, item);
    if (res.ok) added += 1;
    else rejected.push({ productId: item.productId, error: res.error || 'Refusé.' });
  }
  const cart = await getCart(actor);
  return { ...cart, added, rejected };
}

export async function updateCartItem(actor: BookingActor, itemId: number, quantity: number): Promise<CartView> {
  if (!actor.userId) return { ok: false, currency: 'MAD', items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null, error: 'Authentification requise.' };
  const cart = await ensureCart(actor);
  if (!cart) return { ok: false, currency: 'MAD', items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null, error: 'Panier indisponible.' };
  const { data: row } = await supabase
    .from('core_cart_items')
    .select('id, product_id, variant_id')
    .eq('id', itemId)
    .eq('cart_id', cart.id)
    .maybeSingle();
  const item = row as Record<string, unknown> | null;
  if (!item) return { ...await getCart(actor), error: 'Ligne de panier introuvable.' };

  if (quantity <= 0) {
    await supabase.from('core_cart_items').delete().eq('id', itemId);
    return getCart(actor);
  }
  const snap = await snapshotProduct(Number(item.product_id), item.variant_id != null ? Number(item.variant_id) : null);
  if (snap.ok && snap.data && snap.data.stock != null && snap.data.stock < quantity) {
    return { ...await getCart(actor), error: `Stock insuffisant (${snap.data.stock} disponible(s)).` };
  }
  await supabase.from('core_cart_items').update({ quantity }).eq('id', itemId);
  return getCart(actor);
}

export async function removeFromCart(actor: BookingActor, itemId: number): Promise<CartView> {
  if (!actor.userId) return { ok: false, currency: 'MAD', items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null, error: 'Authentification requise.' };
  const cart = await ensureCart(actor);
  if (!cart) return { ok: false, currency: 'MAD', items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null, error: 'Panier indisponible.' };
  await supabase.from('core_cart_items').delete().eq('id', itemId).eq('cart_id', cart.id);
  return getCart(actor);
}

export async function clearCart(actor: BookingActor): Promise<CartView> {
  if (!actor.userId) return { ok: false, currency: 'MAD', items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null, error: 'Authentification requise.' };
  const cart = await ensureCart(actor);
  if (!cart) return { ok: false, currency: 'MAD', items: [], subtotal: 0, discount: 0, shipping: 0, total: 0, couponCode: null, error: 'Panier indisponible.' };
  await supabase.from('core_cart_items').delete().eq('cart_id', cart.id);
  await supabase.from('core_carts').update({ coupon_code: null, updated_at: new Date().toISOString() }).eq('id', cart.id);
  return getCart(actor);
}

export interface ShippingOption {
  code: string;
  label: string;
  price: number;
  currency: string;
  note?: string;
}

/** Modes de livraison réellement configurables (aucun tarif inventé). */
export async function getShippingOptions(actor: BookingActor, city?: string): Promise<{ ok: boolean; data: ShippingOption[]; note: string }> {
  const view = await getCart(actor);
  return {
    ok: true,
    data: [
      { code: 'pickup', label: 'Retrait en boutique', price: 0, currency: view.currency, note: city ? `Retrait à ${city}` : 'Retrait chez le commerçant' },
    ],
    note: 'Aucun transporteur externe n’est connecté : seul le retrait en boutique est proposé, sans frais.',
  };
}

export interface CartQuote extends CartView {
  lines: { label: string; amount: number }[];
  shippingCode: string;
}

export async function getCartTotal(actor: BookingActor, shippingCode = 'pickup'): Promise<CartQuote> {
  const view = await getCart(actor);
  const options = await getShippingOptions(actor);
  const shipping = options.data.find((o) => o.code === shippingCode)?.price ?? 0;
  return {
    ...view,
    shipping,
    total: round2(view.subtotal - view.discount + shipping),
    lines: view.items.map((i) => ({ label: `${i.name || `Produit #${i.product_id}`} × ${i.quantity}`, amount: round2(i.unit_price * i.quantity) })),
    shippingCode,
  };
}

/** Codes promo : uniquement si un moteur de remise réel est disponible. */
export async function applyCoupon(actor: BookingActor, code: string): Promise<{ ok: boolean; applied: boolean; discount: number; message: string }> {
  const clean = String(code || '').trim();
  if (!clean) return { ok: false, applied: false, discount: 0, message: 'Code promo vide.' };
  if (!actor.userId) return { ok: false, applied: false, discount: 0, message: 'Authentification requise.' };

  const cart = await ensureCart(actor);
  if (!cart) return { ok: false, applied: false, discount: 0, message: 'Panier indisponible.' };

  const { data } = await supabase
    .from('parrainage_codes')
    .select('*')
    .ilike('code', clean)
    .maybeSingle();
  const row = data as Record<string, unknown> | null;
  if (!row) {
    return { ok: false, applied: false, discount: 0, message: 'Code promotionnel inconnu.' };
  }

  const candidates = ['pourcentage', 'reduction', 'discount_percent', 'valeur', 'montant'];
  let percent = 0;
  candidates.forEach((k) => {
    if (!percent && row[k] != null && Number.isFinite(Number(row[k]))) percent = Number(row[k]);
  });
  if (percent > 0 && percent <= 1) percent *= 100;

  await supabase.from('core_carts').update({ coupon_code: clean, updated_at: new Date().toISOString() }).eq('id', cart.id);

  if (!percent) {
    return {
      ok: true,
      applied: false,
      discount: 0,
      message: 'Code enregistré. Aucune remise chiffrée n’est configurée : le montant sera calculé au paiement.',
    };
  }
  const view = await getCart(actor);
  const discount = round2(view.subtotal * (percent / 100));
  return { ok: true, applied: true, discount, message: `Code appliqué : ${percent}% de remise.` };
}

export function cartCount(view: CartView): number {
  return view.items.reduce((s, i) => s + i.quantity, 0);
}