// Zifek — API partenaire WORLD LIFE 3D (serveur à serveur, lecture seule)
// Authentification : en-tête `x-api-key`, ou `Authorization: Bearer <clé>`.
// La route logique est lue dans `?route=` (recommandé), sinon `?path=`,
// `?resource=` ou le chemin de l'URL.
// L'identifiant de boutique accepte : l'id numérique, `ZFK-123` ou le slug
// (user_name) de la boutique — l'ancien format renvoyait 400 sur un slug.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, x-api-key, authorization, apikey, x-wl3d-route',
  'Access-Control-Max-Age': '86400',
};

const MAIN_SITE = 'https://zifek.fr';
const RATE_LIMIT_PER_MINUTE = 120;

type Row = Record<string, any>;
type Db = ReturnType<typeof serviceClient>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function serviceClient() {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { persistSession: false } },
  );
}

function configuredKeys(): string[] {
  return [
    Deno.env.get('WL3D_API_KEY'),
    Deno.env.get('ZIFEK_API_KEY'),
  ].filter((v): v is string => !!v && v.trim().length > 0);
}

function extractKey(req: Request): string {
  const direct = req.headers.get('x-api-key') || req.headers.get('apikey') || '';
  if (direct.trim()) return direct.trim();
  const auth = req.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  // Certains serveurs de jeu ne peuvent envoyer que des paramètres d'URL.
  try {
    const url = new URL(req.url);
    const fromQuery = url.searchParams.get('api_key')
      || url.searchParams.get('apikey')
      || url.searchParams.get('key');
    if (fromQuery && fromQuery.trim()) return fromQuery.trim();
  } catch { /* URL illisible */ }
  return '';
}

const rateBuckets = new Map<string, { count: number; reset: number }>();

function rateLimited(identity: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(identity);
  if (!bucket || bucket.reset < now) {
    rateBuckets.set(identity, { count: 1, reset: now + 60_000 });
    return false;
  }
  bucket.count += 1;
  return bucket.count > RATE_LIMIT_PER_MINUTE;
}

const KNOWN_ROOTS = new Set([
  'health', 'openapi.json', 'stores', 'shops', 'marketplaces', 'vendors', 'sync', 'webhooks',
]);

/** Sous-ressources d'une boutique, acceptées avec ou sans le préfixe /stores. */
const STORE_SUBROUTES = new Set([
  'products', 'services', 'forms', 'calendar', 'catalog', 'eligibility',
]);

function normalizeSegments(raw: string): string[] {
  const segs = raw.split('?')[0].split('#')[0].split('/').filter(Boolean);
  const idx = segs.findIndex((s) => KNOWN_ROOTS.has(s));
  if (idx === -1) return segs;
  const out = segs.slice(idx);
  if (out[0] === 'shops') out[0] = 'stores';
  return out;
}

/** Paramètre désignant la boutique, quel que soit le nom choisi par le jeu. */
function storeParamOf(url: URL): string {
  const raw = url.searchParams.get('store')
    || url.searchParams.get('store_id')
    || url.searchParams.get('store_slug')
    || url.searchParams.get('shop')
    || url.searchParams.get('boutique')
    || url.searchParams.get('vendor')
    || url.searchParams.get('vendor_id')
    || url.searchParams.get('merchant')
    || url.searchParams.get('slug')
    || '';
  return raw.trim();
}

/**
 * Résout la route logique, en acceptant TOUS les formats d'intégration :
 *   ?route=/stores/afrosouk/products      (recommandé)
 *   ?route=/stores/ZFK-134/products
 *   ?route=/afrosouk/products            (préfixe oublié)
 *   ?resource=products&store=afrosouk
 *   /stores/afrosouk/products            (chemin direct)
 *   /products?store=afrosouk
 * Le but : aucune combinaison raisonnable ne doit produire un 400.
 */
function resolveSegments(url: URL, req: Request): string[] {
  const explicit = url.searchParams.get('route')
    || url.searchParams.get('path')
    || url.searchParams.get('endpoint')
    || req.headers.get('x-wl3d-route')
    || '';
  const storeParam = storeParamOf(url);
  const resourceParam = url.searchParams.get('resource')
    || url.searchParams.get('action')
    || url.searchParams.get('type')
    || url.searchParams.get('sub')
    || '';

  let segs: string[] = [];
  if (explicit.trim()) {
    segs = normalizeSegments(explicit.trim());
  }
  if (!segs.length) {
    const fromPath = normalizeSegments(url.pathname);
    if (fromPath.length && KNOWN_ROOTS.has(fromPath[0])) segs = fromPath;
    else if (fromPath.length && STORE_SUBROUTES.has(fromPath[0])) segs = fromPath;
  }
  if (!segs.length && resourceParam.trim()) {
    const normalizedResource = resourceParam.trim().toLowerCase().startsWith('store.')
      ? resourceParam.trim().slice(6)
      : resourceParam.trim();
    segs = normalizeSegments(normalizedResource);
    const id = url.searchParams.get('id')
      || url.searchParams.get('store_id')
      || url.searchParams.get('vendor_id')
      || storeParam;
    if (id && !STORE_SUBROUTES.has(segs[0])) segs.push(id);
    const sub = url.searchParams.get('resource_path');
    if (sub) segs.push(...sub.split('/').filter(Boolean));
  }
  if (!segs.length && storeParam) {
    return ['stores', storeParam];
  }
  if (!segs.length) return [];

  if (segs[0] === 'shops') segs[0] = 'stores';

  // /stores/products?store=afrosouk → /stores/afrosouk/products
  if (segs[0] === 'stores' && STORE_SUBROUTES.has(segs[1] || '') && storeParam) {
    return ['stores', storeParam, segs[1], ...segs.slice(2)];
  }
  // /products?store=afrosouk → /stores/afrosouk/products
  if (STORE_SUBROUTES.has(segs[0]) && storeParam) {
    return ['stores', storeParam, segs[0], ...segs.slice(1)];
  }
  // /products/afrosouk (ordre inverse) ou /afrosouk/products
  if (STORE_SUBROUTES.has(segs[0]) && segs[1]) {
    return ['stores', segs[1], segs[0], ...segs.slice(2)];
  }
  if (!KNOWN_ROOTS.has(segs[0])) {
    // La route commence directement par la boutique : /afrosouk/products
    return ['stores', ...segs];
  }
  if (segs[0] === 'stores' && segs.length === 1 && storeParam) {
    return ['stores', storeParam];
  }
  return segs;
}

function resolveImage(value: unknown): string | null {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  if (/^(https?:)?\/\//i.test(raw) || /^(data|blob):/i.test(raw)) return raw;
  return `${MAIN_SITE}/${raw.replace(/^\/+/, '')}`;
}

function toInt(value: string | null | undefined): number {
  const digits = String(value || '').replace(/[^0-9]/g, '');
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * Résout une boutique depuis son id (123), son code (ZFK-123) ou son slug
 * (user_name). C'est ce qui évite le 400 « invalid_store_id » lorsque le jeu
 * interroge /stores/afrosouk/products.
 */
async function resolveStoreId(supabase: Db, raw: string): Promise<number> {
  let slug = String(raw || '').trim();
  try { slug = decodeURIComponent(slug); } catch { /* déjà décodé */ }
  // Nettoie les guillemets, espaces et éventuels crochets d'un placeholder.
  slug = slug.replace(/["'“”‘’]/g, '').replace(/^[<{[]+|[>}\]]+$/g, '').trim();
  if (!slug) return 0;

  // 1) Identifiant numérique direct (134, ZFK-134, store-134…).
  const direct = toInt(slug);
  if (direct) {
    const { data } = await supabase.from('users').select('id').eq('id', direct).maybeSingle();
    if (data?.id) return Number(data.id);
  }

  // 2) Slug user_name (insensible à la casse), en échappant les jokers SQL.
  const safe = slug.replace(/[%_]/g, (m) => `\\${m}`);
  const { data: bySlug } = await supabase
    .from('users')
    .select('id')
    .ilike('user_name', safe)
    .limit(1);
  const slugId = (bySlug || [])[0]?.id;
  if (slugId) return Number(slugId);

  // 3) Nom commercial ou nom affiché (le jeu peut envoyer « Fes store »).
  const { data: byCommerce } = await supabase
    .from('users')
    .select('id')
    .ilike('nomcommerce', safe)
    .limit(1);
  const commerceId = (byCommerce || [])[0]?.id;
  if (commerceId) return Number(commerceId);

  const { data: byName } = await supabase
    .from('users')
    .select('id')
    .ilike('name', safe)
    .limit(1);
  const nameId = (byName || [])[0]?.id;
  if (nameId) return Number(nameId);

  // 4) Code ZFK- restant (ex. « ZFK 134 »).
  const code = toInt(slug.replace(/^ZFK[-\s]*/i, ''));
  if (code) {
    const { data } = await supabase.from('users').select('id').eq('id', code).maybeSingle();
    if (data?.id) return Number(data.id);
  }
  return 0;
}

function mapAccountType(rawName: string | null, typeId: number | null): string {
  const name = (rawName || '').toLowerCase();
  if (name.includes('marketplace')) return 'marketplace';
  if (name.includes('mixte')) return 'mixed';
  if (name.includes('restau')) return 'restaurant';
  if (name.includes('association')) return 'association';
  if (name.includes('vendeur')) return 'vendor';
  if (name.includes('service') || name.includes('coiffure') || name.includes('beaut') || name.includes('expedition')) return 'service';
  if (name.includes('boutique') || name.includes('mode')) return 'store';
  if (typeId === 13 || typeId === 14 || typeId === 15) return 'marketplace';
  return 'other';
}

interface GeoLookups {
  paysMap: Map<string, string>;
  villeMap: Map<string, string>;
  typeMap: Map<string, string>;
}

async function loadGeoLookups(supabase: Db): Promise<GeoLookups> {
  const [pays, villes, types] = await Promise.all([
    supabase.from('pays').select('codepays, nom_pays'),
    supabase.from('ville').select('id, nom_ville'),
    supabase.from('typecompte').select('id, nom'),
  ]);
  const paysMap = new Map<string, string>();
  (pays.data || []).forEach((p: Row) => paysMap.set(String(p.codepays), String(p.nom_pays || '')));
  const villeMap = new Map<string, string>();
  (villes.data || []).forEach((v: Row) => villeMap.set(String(v.id), String(v.nom_ville || '')));
  const typeMap = new Map<string, string>();
  (types.data || []).forEach((t: Row) => typeMap.set(String(t.id), String(t.nom || '')));
  return { paysMap, villeMap, typeMap };
}

function geoName(value: unknown, map: Map<string, string>): string | null {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  if (/^\d+$/.test(raw)) return map.get(raw) || null;
  return raw;
}

function buildStorePayload(
  store: Row,
  partnership: Row | null,
  geo: GeoLookups,
  counts: { products: number; services: number; forms: number; bookings: number },
): Row {
  const typeId = store.typecompte != null ? Number(store.typecompte) : null;
  const typeName = typeId != null ? geo.typeMap.get(String(typeId)) || null : null;
  const permissions = (partnership || {}) as Row;
  const shareLogo = permissions.share_logo !== false;
  const shareAddress = permissions.share_address === true;
  const sharePhone = permissions.share_phone === true;

  return {
    store_id: `ZFK-${store.id}`,
    internal_id: store.id,
    name: store.nomcommerce || store.name || store.user_name || `Boutique ${store.id}`,
    slug: store.user_name || `store-${store.id}`,
    account_type: mapAccountType(typeName, typeId),
    account_type_raw: typeName,
    logo_url: shareLogo ? resolveImage(store.image) : null,
    cover_url: shareLogo ? resolveImage(store.imageaboutus) : null,
    description: String(store.description || store.aboutus || '').slice(0, 1200) || null,
    city: geoName(store.Ville, geo.villeMap),
    country: geoName(store.Pays, geo.paysMap),
    address: shareAddress ? (store.adresse || null) : null,
    phone: sharePhone ? (store.telephone || null) : null,
    website: store.user_name ? `${MAIN_SITE}/${store.user_name}` : null,
    hours: store.horaires_json || store.horaires || null,
    partnership_status: permissions.status || 'not_registered',
    publication_status: Number(store.active) === 1 || store.active === true ? 'published' : 'inactive',
    products_count: counts.products,
    services_count: counts.services,
    forms_count: counts.forms,
    bookings_count: counts.bookings,
    updated_at: permissions.updated_at || null,
  };
}

async function fetchPartnerships(supabase: Db, ownerIds: number[]): Promise<Map<number, Row>> {
  const map = new Map<number, Row>();
  if (!ownerIds.length) return map;
  const { data } = await supabase.from('wl3d_partnerships').select('*').in('owner_id', ownerIds);
  (data || []).forEach((row: Row) => map.set(Number(row.owner_id), row));
  return map;
}

/** Vendors rattachés à une marketplace (accès vendeur + comptes liés). */
async function vendorIdsOf(supabase: Db, marketplaceId: number): Promise<number[]> {
  const ids = new Set<number>();
  const { data: acces } = await supabase
    .from('appvendeur_acces')
    .select('idvendeur')
    .eq('idcommerce', marketplaceId);
  (acces || []).forEach((r: Row) => {
    const id = Number(r.idvendeur);
    if (id) ids.add(id);
  });
  const { data: linked } = await supabase
    .from('users')
    .select('id')
    .eq('idcommerce', marketplaceId);
  (linked || []).forEach((r: Row) => {
    const id = Number(r.id);
    if (id && id !== marketplaceId) ids.add(id);
  });
  ids.delete(marketplaceId);
  return [...ids];
}

function productStatus(stock: unknown): string {
  if (stock === null || stock === undefined) return 'unknown';
  return Number(stock) > 0 ? 'in_stock' : 'out_of_stock';
}

function mapProduct(row: Row): Row {
  const media = Array.isArray(row.media) ? (row.media as Row[]) : [];
  const images = media.map((m) => (m && m.url ? resolveImage(m.url) : null)).filter(Boolean);
  const price = row.discount_enabled && row.discount_price != null ? row.discount_price : row.price;
  return {
    product_id: `ZFK-P-${row.id}`,
    internal_id: row.id,
    store_id: `ZFK-${row.owner || row.idcommerce}`,
    name: row.name,
    description: row.description || null,
    images,
    price: price != null ? Number(price) : null,
    currency: row.currency || 'USD',
    category: null,
    stock_status: productStatus(row.stock),
    product_status: row.status || null,
    variants: [] as Row[],
    updated_at: row.updated_at || row.created_at || null,
  };
}

function mapService(row: Row, source: 'services' | 'nos'): Row {
  const owner = row.owner || row.idcommerce;
  return {
    service_id: `ZFK-S-${row.id}`,
    internal_id: row.id,
    store_id: `ZFK-${owner}`,
    name: row.titre || `Service ${row.id}`,
    description: row.description || row.detailssup || null,
    images: [resolveImage(row.product_image)].filter(Boolean),
    price: row.prix != null ? Number(row.prix) : null,
    currency: row.currency || row.monaie || 'MAD',
    category: row.categorie_id || null,
    availability: source === 'nos' && row.status ? String(row.status) : 'available',
    updated_at: row.created_at || null,
  };
}

function mapForm(row: Row): Row {
  return {
    form_id: `ZFK-F-${row.id}`,
    internal_id: row.id,
    store_id: `ZFK-${row.commerceid || row.user_id}`,
    title: row.title || `Formulaire ${row.id}`,
    description: row.description || null,
    cover_url: resolveImage(row.coverimage),
    form_type_id: row.form_type_id || null,
    direct_checkout: row.directcheckout === true,
    url: `${MAIN_SITE}/forms/${row.id}`,
    updated_at: row.updated_at || row.created_at || null,
  };
}

async function logCall(
  supabase: Db,
  payload: { req: Request; route: string; status: number; duration: number; storeId: number | null },
) {
  try {
    const key = extractKey(payload.req);
    await supabase.from('wl3d_api_logs').insert({
      key_prefix: key ? `${key.slice(0, 6)}…` : null,
      method: payload.req.method,
      path: payload.route,
      status_code: payload.status,
      client_ip: payload.req.headers.get('x-forwarded-for') || null,
      duration_ms: Math.round(payload.duration),
      store_id: payload.storeId,
    });
  } catch {
    // la journalisation ne doit jamais casser la réponse
  }
}

/** Produits publiés de plusieurs commerces (boutique + vendeurs d'une marketplace). */
async function readProducts(supabase: Db, ownerIds: number[], limit: number, offset: number) {
  const ids = ownerIds.filter((n) => Number.isFinite(n) && n > 0);
  if (!ids.length) return [];
  const [byOwner, byCommerce] = await Promise.all([
    supabase
      .from('product_items')
      .select('*')
      .in('owner', ids)
      .eq('status', 'active')
      .order('updated_at', { ascending: false })
      .limit(offset + limit),
    supabase
      .from('product_items')
      .select('*')
      .in('idcommerce', ids)
      .eq('status', 'active')
      .order('updated_at', { ascending: false })
      .limit(offset + limit),
  ]);
  const merged = new Map<number, Row>();
  [...(byOwner.data || []), ...(byCommerce.data || [])].forEach((row: Row) => {
    const id = Number(row.id);
    if (id && !merged.has(id)) merged.set(id, row);
  });
  const rows = [...merged.values()].slice(offset, offset + limit);

  const productIds = rows.map((r) => Number(r.id));
  const variantsByProduct = new Map<number, Row[]>();
  if (productIds.length) {
    const { data: variants } = await supabase
      .from('product_variants')
      .select('product_id, name, options, sort_order')
      .in('product_id', productIds);
    (variants || []).forEach((v: Row) => {
      const pid = Number(v.product_id);
      const list = variantsByProduct.get(pid) || [];
      list.push({ name: v.name, options: v.options || [] });
      variantsByProduct.set(pid, list);
    });
  }
  return rows.map((row) => {
    const mapped = mapProduct(row);
    mapped.variants = variantsByProduct.get(Number(row.id)) || [];
    return mapped;
  });
}

/** Annonces marketplace publiées (catalogue du marketplace lui-même). */
async function readMarketplaceListings(
  supabase: Db,
  store: Row,
  vendorNames: string[],
  limit: number,
  offset: number,
) {
  const names = new Set<string>();
  [store.user_name, store.nomcommerce, store.name].forEach((v) => {
    if (typeof v === 'string' && v.trim()) names.add(v.trim());
  });
  vendorNames.forEach((v) => { if (v && v.trim()) names.add(v.trim()); });

  const queries = [
    supabase.from('annonce').select('*').eq('publique', 1).eq('idvendeur', Number(store.id)).limit(offset + limit),
  ];
  if (names.size) {
    queries.push(
      supabase.from('annonce').select('*').eq('publique', 1).in('owner', [...names]).limit(offset + limit),
    );
  }
  const results = await Promise.all(queries);
  const merged = new Map<number, Row>();
  results.forEach(({ data }) => {
    (data || []).forEach((row: Row) => {
      const id = Number(row.id);
      if (id && !merged.has(id)) merged.set(id, row);
    });
  });
  return [...merged.values()]
    .sort((a, b) => String(b.created || '').localeCompare(String(a.created || '')))
    .slice(offset, offset + limit)
    .map((row) => ({
      product_id: `ZFK-A-${row.id}`,
      internal_id: row.id,
      store_id: `ZFK-${store.id}`,
      name: row.titre || `Annonce ${row.id}`,
      description: row.description || null,
      images: [resolveImage(row.image)].filter(Boolean),
      price: row.prix != null ? Number(row.prix) : null,
      currency: store.monaie || 'MAD',
      category: row.idcategorie || null,
      stock_status: row.disponible === false || row.disponible === 0 ? 'out_of_stock' : 'in_stock',
      product_status: 'active',
      listing_type: row.type || null,
      city: row.ville || null,
      variants: [] as Row[],
      updated_at: row.created || null,
    }));
}

/** Services publiés : table historique `services` + `nospartenairesservices`. */
async function readServices(supabase: Db, ownerIds: number[], limit: number, offset: number) {
  const ids = ownerIds.filter((n) => Number.isFinite(n) && n > 0);
  if (!ids.length) return [];
  const [legacy, modern, modernCommerce] = await Promise.all([
    supabase.from('services').select('*').in('owner', ids).limit(offset + limit),
    supabase.from('nospartenairesservices').select('*').in('owner', ids).limit(offset + limit),
    supabase.from('nospartenairesservices').select('*').in('idcommerce', ids).limit(offset + limit),
  ]);
  const merged = new Map<string, Row>();
  (legacy.data || []).forEach((row: Row) => merged.set(`s-${row.id}`, mapService(row, 'services')));
  (modern.data || []).forEach((row: Row) => merged.set(`n-${row.id}`, mapService(row, 'nos')));
  (modernCommerce.data || []).forEach((row: Row) => merged.set(`n-${row.id}`, mapService(row, 'nos')));
  return [...merged.values()].slice(offset, offset + limit);
}

/** Formulaires du commerce (contact, réservation, commande…). */
async function readForms(supabase: Db, ownerIds: number[], limit: number, offset: number) {
  const ids = ownerIds.filter((n) => Number.isFinite(n) && n > 0);
  if (!ids.length) return [];
  const [byCommerce, byUser] = await Promise.all([
    supabase.from('forms').select('*').in('commerceid', ids).limit(offset + limit),
    supabase.from('forms').select('*').in('user_id', ids).limit(offset + limit),
  ]);
  const merged = new Map<number, Row>();
  [...(byCommerce.data || []), ...(byUser.data || [])].forEach((row: Row) => {
    const id = Number(row.id);
    if (id && !merged.has(id)) merged.set(id, row);
  });
  return [...merged.values()].slice(offset, offset + limit).map(mapForm);
}

/** Calendrier : services réservables + disponibilités. */
async function readCalendar(supabase: Db, ownerIds: number[], limit: number, offset: number) {
  const ids = ownerIds.filter((n) => Number.isFinite(n) && n > 0);
  if (!ids.length) return [];
  const { data: services } = await supabase
    .from('booking_services')
    .select('*')
    .in('owner', ids)
    .limit(offset + limit);
  const rows = ((services || []) as Row[]).slice(offset, offset + limit);
  const serviceIds = rows.map((r) => Number(r.id)).filter(Boolean);
  const availabilityByService = new Map<number, Row[]>();
  if (serviceIds.length) {
    const { data: slots } = await supabase
      .from('booking_availabilities')
      .select('service_id, day_of_week, start_time, end_time')
      .in('service_id', serviceIds);
    (slots || []).forEach((s: Row) => {
      const sid = Number(s.service_id);
      const list = availabilityByService.get(sid) || [];
      list.push({ day_of_week: s.day_of_week, start_time: s.start_time, end_time: s.end_time });
      availabilityByService.set(sid, list);
    });
  }
  return rows.map((row) => ({
    booking_id: `ZFK-B-${row.id}`,
    internal_id: row.id,
    store_id: `ZFK-${row.owner}`,
    service_name: row.service_name || `Réservation ${row.id}`,
    description: row.description || null,
    image: resolveImage(row.image),
    duration: row.duration != null ? Number(row.duration) : null,
    price: row.price != null ? Number(row.price) : null,
    currency: row.currency || 'MAD',
    location: row.location || null,
    status: row.statut || 'active',
    booking_kind: row.booking_kind || 'appointment',
    booking_url: row.calendly_link || `${MAIN_SITE}/booking/${row.owner}`,
    availability: availabilityByService.get(Number(row.id)) || [],
    updated_at: row.created_at || null,
  }));
}

const STORE_COLUMNS = 'id, nomcommerce, name, user_name, description, aboutus, Pays, Ville, adresse, telephone, image, imageaboutus, typecompte, active, monaie, horaires, horaires_json';

function routeList(): string[] {
  return [
    'GET /health',
    'GET /openapi.json',
    'GET /stores?limit=&cursor=&city=&account_type=&q=&updated_since=',
    'GET /stores/{store_id|slug}',
    'GET /stores/{store_id|slug}/products',
    'GET /stores/{store_id|slug}/services',
    'GET /stores/{store_id|slug}/forms',
    'GET /stores/{store_id|slug}/calendar',
    'GET /stores/{store_id|slug}/catalog  (produits + services + formulaires + calendrier)',
    'GET /stores/{store_id|slug}/eligibility',
    'Formes acceptées : ?route=/stores/afrosouk/products · ?resource=products&store=afrosouk · /stores/afrosouk/products · /products?store=afrosouk',
    'GET /marketplaces/{store_id}/vendors',
    'GET /vendors/{vendor_id}',
    'GET /vendors/{vendor_id}/products',
    'GET /sync?updated_since=',
    'POST /webhooks/dispatch',
  ];
}

function openApiDocument(baseUrl: string) {
  const q = (name: string) => ({ name, in: 'query', required: false, schema: { type: 'string' } });
  return {
    openapi: '3.1.0',
    info: {
      title: 'Zifek — API partenaire WORLD LIFE 3D',
      version: '1.2.0',
      description:
        'Lecture seule des boutiques consentantes, produits, services, formulaires et calendrier. '
        + 'Le paramètre {store_id} accepte l\'id numérique, ZFK-<id> ou le slug de la boutique. '
        + 'Exemple : `GET <base>?route=/stores/afrosouk/products`.',
    },
    servers: [{ url: baseUrl, description: 'Base de la fonction. Utilisez ?route=… pour la route logique.' }],
    components: {
      securitySchemes: {
        ApiKeyAuth: { type: 'apiKey', in: 'header', name: 'x-api-key' },
        BearerAuth: { type: 'http', scheme: 'bearer' },
      },
    },
    security: [{ ApiKeyAuth: [] }, { BearerAuth: [] }],
    paths: {
      '/health': { get: { summary: 'État de l’API (sans clé)', parameters: [q('route')] } },
      '/stores': { get: { summary: 'Boutiques consentantes', parameters: ['limit', 'cursor', 'city', 'account_type', 'q', 'updated_since'].map(q) } },
      '/stores/{store_id}': { get: { summary: 'Détail public d’une boutique' } },
      '/stores/{store_id}/products': { get: { summary: 'Produits publiés' } },
      '/stores/{store_id}/services': { get: { summary: 'Services publiés' } },
      '/stores/{store_id}/forms': { get: { summary: 'Formulaires du commerce' } },
      '/stores/{store_id}/calendar': { get: { summary: 'Services réservables et disponibilités' } },
      '/stores/{store_id}/catalog': { get: { summary: 'Catalogue complet (produits, services, formulaires, calendrier)' } },
      '/stores/{store_id}/eligibility': { get: { summary: 'Éligibilité' } },
      '/marketplaces/{store_id}/vendors': { get: { summary: 'Vendeurs de la marketplace' } },
      '/vendors/{vendor_id}': { get: { summary: 'Fiche vendeur' } },
      '/vendors/{vendor_id}/products': { get: { summary: 'Catalogue vendeur' } },
      '/sync': { get: { summary: 'Synchronisation incrémentale' } },
      '/webhooks/dispatch': { post: { summary: 'Livraison des événements signés' } },
    },
  };
}

Deno.serve(async (req: Request) => {
  const started = Date.now();
  const url = new URL(req.url);
  const segs = resolveSegments(url, req);
  const route = `/${segs.join('/')}`;

  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const supabase = serviceClient();
  const storeId = (segs[0] === 'stores' || segs[0] === 'marketplaces' || segs[0] === 'vendors')
    ? (toInt(segs[1]) || null)
    : null;
  const log = (status: number) => logCall(supabase, {
    req, route, status, duration: Date.now() - started, storeId,
  });

  try {
    const keys = configuredKeys();

    if (!segs.length) {
      await log(404);
      return json({
        error: 'not_found',
        message: 'Route logique absente. Ajoutez ?route=/stores (ou une autre route listée).',
        received_path: url.pathname,
        received_query: Object.fromEntries(url.searchParams.entries()),
        example: `${url.origin}${url.pathname}?route=/stores&limit=10`,
        routes: routeList(),
      }, 404);
    }

    if (segs[0] === 'health') {
      return json({
        ok: true,
        service: 'zifek-world-life-api',
        version: '1.2.0',
        key_configured: keys.length > 0,
        routing: 'query',
        routes: routeList(),
      });
    }

    if (segs[0] === 'openapi.json') {
      return json(openApiDocument(`${url.origin}${url.pathname}`));
    }

    if (!keys.length) {
      await log(503);
      return json({
        error: 'not_configured',
        message: 'Aucune clé API n’est configurée sur le serveur (WL3D_API_KEY).',
      }, 503);
    }

    const provided = extractKey(req);
    if (!provided || !keys.includes(provided)) {
      await log(401);
      return json({
        error: 'unauthorized',
        message: 'Clé API absente ou invalide. En-tête attendu : x-api-key.',
      }, 401);
    }

    if (rateLimited(provided.slice(0, 8))) {
      await log(429);
      return json({ error: 'rate_limited', message: 'Trop de requêtes, réessayez dans une minute.' }, 429);
    }

    const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 50), 1), 200);
    const offset = Math.max(Number(url.searchParams.get('cursor') || url.searchParams.get('offset') || 0), 0);
    const updatedSince = url.searchParams.get('updated_since');
    const root = segs[0];

    if (root === 'stores' && segs.length === 1) {
      const geo = await loadGeoLookups(supabase);

      let partnershipQuery = supabase
        .from('wl3d_partnerships')
        .select('*')
        .in('status', ['active', 'accepted'])
        .order('updated_at', { ascending: false })
        .limit(1000);
      if (updatedSince) partnershipQuery = partnershipQuery.gt('updated_at', updatedSince);
      const { data: partnerships, error } = await partnershipQuery;
      if (error) throw error;

      const rows = (partnerships || []) as Row[];
      const ownerIds = rows.map((r) => Number(r.owner_id)).filter(Boolean);
      if (!ownerIds.length) {
        await log(200);
        return json({ data: [], cursor: String(offset + limit), has_more: false, total: 0 });
      }

      const { data: storeRows } = await supabase
        .from('users')
        .select(STORE_COLUMNS)
        .in('id', ownerIds)
        .eq('active', 1);

      const productRows = await supabase.from('product_items').select('owner, idcommerce').in('owner', ownerIds).limit(5000);
      const serviceRows = await supabase.from('nospartenairesservices').select('owner').in('owner', ownerIds).limit(5000);
      const formRows = await supabase.from('forms').select('commerceid').in('commerceid', ownerIds).limit(5000);
      const bookingRows = await supabase.from('booking_services').select('owner').in('owner', ownerIds).limit(5000);

      const count = (rowsIn: Row[], key: string, id: number) =>
        rowsIn.filter((r) => Number(r[key]) === id).length;
      const countProductRows = (rowsIn: Row[], id: number) =>
        rowsIn.filter((r) => Number(r.owner) === id || Number(r.idcommerce) === id).length;
      const partnershipByOwner = new Map<number, Row>();
      rows.forEach((r) => partnershipByOwner.set(Number(r.owner_id), r));

      const stores = ((storeRows || []) as Row[])
        .filter((s) => String(s.nomcommerce || '').trim() !== '' || String(s.name || '').trim() !== '')
        .map((s) => {
          const id = Number(s.id);
          return buildStorePayload(s, partnershipByOwner.get(id) || null, geo, {
            products: countProductRows((productRows.data || []) as Row[], id),
            services: count((serviceRows.data || []) as Row[], 'owner', id),
            forms: count((formRows.data || []) as Row[], 'commerceid', id),
            bookings: count((bookingRows.data || []) as Row[], 'owner', id),
          });
        });

      const q = (url.searchParams.get('q') || '').toLowerCase().trim();
      const city = (url.searchParams.get('city') || '').toLowerCase().trim();
      const accountType = (url.searchParams.get('account_type') || '').toLowerCase().trim();
      const statusFilter = (url.searchParams.get('status') || '').toLowerCase().trim();

      let filtered = stores;
      if (q) filtered = filtered.filter((s) => String(s.name || '').toLowerCase().includes(q) || String(s.slug || '').toLowerCase().includes(q));
      if (city) filtered = filtered.filter((s) => String(s.city || '').toLowerCase() === city);
      if (accountType) filtered = filtered.filter((s) => String(s.account_type || '').toLowerCase() === accountType);
      if (statusFilter) filtered = filtered.filter((s) => String(s.partnership_status || '').toLowerCase() === statusFilter);

      const total = filtered.length;
      const page = filtered.slice(offset, offset + limit);
      await log(200);
      return json({ data: page, cursor: String(offset + page.length), has_more: offset + page.length < total, total });
    }

    if (root === 'stores' && segs.length >= 2) {
      const currentStoreId = await resolveStoreId(supabase, segs[1]);
      if (!currentStoreId) {
        // On renvoie la liste des boutiques connues pour que le jeu puisse
        // corriger immédiatement l'identifiant utilisé (plus de 400 muet).
        const { data: known } = await supabase
          .from('users')
          .select('id, user_name, nomcommerce')
          .eq('active', 1)
          .not('nomcommerce', 'is', null)
          .limit(20);
        await log(400);
        return json({
          error: 'invalid_store_id',
          message: 'Boutique introuvable. Utilisez store_id (ZFK-134, 134), le slug (user_name) ou le nom du commerce.',
          received: segs[1],
          try: [
            'GET /stores',
            'GET /stores/ZFK-134/products',
            'GET /stores?route=/stores/afrosouk/products',
          ],
          known_stores: ((known || []) as Row[]).map((s) => ({
            store_id: `ZFK-${s.id}`,
            internal_id: Number(s.id),
            slug: s.user_name || null,
            name: s.nomcommerce || null,
          })),
        }, 400);
      }
      const geo = await loadGeoLookups(supabase);

      const { data: storeRow } = await supabase
        .from('users')
        .select(STORE_COLUMNS)
        .eq('id', currentStoreId)
        .maybeSingle();

      if (!storeRow) {
        await log(404);
        return json({ error: 'store_not_found', message: 'Boutique introuvable.' }, 404);
      }

      const partnerships = await fetchPartnerships(supabase, [currentStoreId]);
      const partnership = partnerships.get(currentStoreId) || null;
      const status = String(partnership?.status || 'not_registered');
      const isActiveStore = Number(storeRow.active) === 1 || storeRow.active === true;
      const isEligible = (status === 'active' || status === 'accepted')
        && isActiveStore
        && String(storeRow.nomcommerce || storeRow.name || '').trim() !== '';
      const shareProducts = partnership?.share_products !== false;
      const shareServices = partnership?.share_services !== false;

      if (segs[2] === 'eligibility') {
        const reasons: string[] = [];
        if (status === 'not_registered') reasons.push('partnership_not_registered');
        if (status === 'disabled') reasons.push('partnership_revoked');
        if (status === 'suspended') reasons.push('partnership_suspended');
        if (status === 'pending') reasons.push('partnership_pending');
        if (!isActiveStore) reasons.push('store_inactive');
        if (String(storeRow.nomcommerce || storeRow.name || '').trim() === '') reasons.push('store_name_missing');
        await log(200);
        return json({
          eligible: isEligible,
          reasons,
          partnership_status: status,
          publication_status: isActiveStore ? 'published' : 'inactive',
          account_type: mapAccountType(geo.typeMap.get(String(storeRow.typecompte)) || null, Number(storeRow.typecompte)),
        });
      }

      if (!isEligible) {
        await log(403);
        return json({
          error: 'not_eligible',
          message: 'Cette boutique n’a pas autorisé sa diffusion dans WORLD LIFE 3D.',
          partnership_status: status,
        }, 403);
      }

      const vendors = await vendorIdsOf(supabase, currentStoreId);
      const ownerIds = [currentStoreId, ...vendors];

      if (segs[2] === 'products') {
        if (!shareProducts) {
          await log(200);
          return json({ data: [], cursor: String(offset), has_more: false, total: 0 });
        }
        const products = await readProducts(supabase, ownerIds, limit, offset);
        let data = products;
        let total = products.length;
        // Une marketplace diffuse aussi ses propres annonces.
        if (mapAccountType(geo.typeMap.get(String(storeRow.typecompte)) || null, Number(storeRow.typecompte)) === 'marketplace') {
          const vendorNames: string[] = [];
          if (vendors.length) {
            const { data: vendorUsers } = await supabase
              .from('users')
              .select('user_name, nomcommerce, name')
              .in('id', vendors);
            ((vendorUsers || []) as Row[]).forEach((v) => {
              [v.user_name, v.nomcommerce, v.name].forEach((val) => {
                if (typeof val === 'string' && val.trim()) vendorNames.push(val.trim());
              });
            });
          }
          const listings = await readMarketplaceListings(supabase, storeRow, vendorNames, limit, offset);
          const seen = new Set(data.map((p) => String(p.product_id)));
          const extra = listings.filter((l) => !seen.has(String(l.product_id)));
          data = [...data, ...extra].slice(0, limit);
          total = data.length;
        }
        await log(200);
        return json({ data, cursor: String(offset + data.length), has_more: data.length === limit, total });
      }

      if (segs[2] === 'services') {
        if (!shareServices) {
          await log(200);
          return json({ data: [], cursor: String(offset), has_more: false, total: 0 });
        }
        const services = await readServices(supabase, ownerIds, limit, offset);
        await log(200);
        return json({ data: services, cursor: String(offset + services.length), has_more: services.length === limit });
      }

      if (segs[2] === 'forms') {
        const forms = await readForms(supabase, ownerIds, limit, offset);
        await log(200);
        return json({ data: forms, cursor: String(offset + forms.length), has_more: forms.length === limit });
      }

      if (segs[2] === 'calendar') {
        const calendar = await readCalendar(supabase, ownerIds, limit, offset);
        await log(200);
        return json({ data: calendar, cursor: String(offset + calendar.length), has_more: calendar.length === limit });
      }

      if (segs[2] === 'catalog') {
        const [products, services, forms, calendar] = await Promise.all([
          shareProducts ? readProducts(supabase, ownerIds, limit, offset) : Promise.resolve([]),
          shareServices ? readServices(supabase, ownerIds, limit, offset) : Promise.resolve([]),
          readForms(supabase, ownerIds, limit, offset),
          readCalendar(supabase, ownerIds, limit, offset),
        ]);
        await log(200);
        return json({ products, services, forms, calendar });
      }

      const productCount = (await readProducts(supabase, ownerIds, 200, 0)).length;
      const serviceCount = (await readServices(supabase, ownerIds, 200, 0)).length;
      const formCount = (await readForms(supabase, ownerIds, 200, 0)).length;
      const bookingCount = (await readCalendar(supabase, ownerIds, 200, 0)).length;
      const payload = buildStorePayload(storeRow, partnership, geo, {
        products: productCount,
        services: serviceCount,
        forms: formCount,
        bookings: bookingCount,
      });
      await log(200);
      return json(payload);
    }

    if (root === 'marketplaces' && segs[1]) {
      const marketplaceId = toInt(segs[1]);
      const geo = await loadGeoLookups(supabase);
      const vendorIds = await vendorIdsOf(supabase, marketplaceId);
      if (!vendorIds.length) {
        await log(200);
        return json({ marketplace_id: `ZFK-${marketplaceId}`, data: [], total: 0 });
      }
      const { data: vendors } = await supabase
        .from('users')
        .select('id, nomcommerce, name, user_name, description, aboutus, image, active, typecompte')
        .in('id', vendorIds);
      const productRows = await supabase.from('product_items').select('owner').in('owner', vendorIds).limit(5000);
      const serviceRows = await supabase.from('nospartenairesservices').select('owner').in('owner', vendorIds).limit(5000);
      const rows = ((vendors || []) as Row[]).map((v) => ({
        marketplace_id: `ZFK-${marketplaceId}`,
        vendor_id: `ZFK-${v.id}`,
        internal_id: Number(v.id),
        vendor_name: v.nomcommerce || v.name || v.user_name || `Vendeur ${v.id}`,
        vendor_logo: resolveImage(v.image),
        vendor_description: v.description || v.aboutus || null,
        vendor_status: Number(v.active) === 1 || v.active === true ? 'active' : 'inactive',
        account_type: mapAccountType(geo.typeMap.get(String(v.typecompte)) || null, Number(v.typecompte)),
        products_count: ((productRows.data || []) as Row[]).filter((p) => Number(p.owner) === Number(v.id)).length,
        services_count: ((serviceRows.data || []) as Row[]).filter((p) => Number(p.owner) === Number(v.id)).length,
        public_url: `${MAIN_SITE}/vendeur/${v.user_name || v.id}`,
      }));
      await log(200);
      return json({ marketplace_id: `ZFK-${marketplaceId}`, data: rows, total: rows.length });
    }

    if (root === 'vendors' && segs[1]) {
      const vendorId = toInt(segs[1]);
      const geo = await loadGeoLookups(supabase);
      const { data: vendor } = await supabase
        .from('users')
        .select('id, nomcommerce, name, user_name, description, aboutus, image, imageaboutus, active, typecompte, Pays, Ville')
        .eq('id', vendorId)
        .maybeSingle();
      if (!vendor) {
        await log(404);
        return json({ error: 'vendor_not_found', message: 'Vendeur introuvable.' }, 404);
      }
      if (segs[2] === 'products') {
        const products = await readProducts(supabase, [vendorId], limit, offset);
        await log(200);
        return json({ data: products, cursor: String(offset + products.length), has_more: products.length === limit });
      }
      const products = await readProducts(supabase, [vendorId], 200, 0);
      const services = await readServices(supabase, [vendorId], 200, 0);
      await log(200);
      return json({
        vendor_id: `ZFK-${vendorId}`,
        internal_id: vendorId,
        vendor_name: vendor.nomcommerce || vendor.name || vendor.user_name || `Vendeur ${vendorId}`,
        vendor_logo: resolveImage(vendor.image),
        vendor_cover: resolveImage(vendor.imageaboutus),
        vendor_description: vendor.description || vendor.aboutus || null,
        vendor_status: Number(vendor.active) === 1 || vendor.active === true ? 'active' : 'inactive',
        account_type: mapAccountType(geo.typeMap.get(String(vendor.typecompte)) || null, Number(vendor.typecompte)),
        city: geoName(vendor.Ville, geo.villeMap),
        country: geoName(vendor.Pays, geo.paysMap),
        products_count: products.length,
        services_count: services.length,
        public_url: `${MAIN_SITE}/vendeur/${vendor.user_name || vendorId}`,
      });
    }

    if (root === 'sync') {
      const since = updatedSince || '1970-01-01T00:00:00.000Z';

      const { data: changedPartnerships } = await supabase
        .from('wl3d_partnerships')
        .select('*')
        .gt('updated_at', since)
        .limit(500);
      const rows = (changedPartnerships || []) as Row[];
      const ownerIds = rows.map((r) => Number(r.owner_id)).filter(Boolean);
      const { data: users } = ownerIds.length
        ? await supabase.from('users').select('id, nomcommerce, name, user_name, active').in('id', ownerIds)
        : { data: [] as Row[] };
      const usersById = new Map<number, Row>();
      ((users || []) as Row[]).forEach((u) => usersById.set(Number(u.id), u));

      const { data: changedProducts } = await supabase
        .from('product_items')
        .select('*')
        .gt('updated_at', since)
        .eq('status', 'active')
        .limit(1000);
      const activeOwners = new Set(rows.filter((r) => r.status === 'active' || r.status === 'accepted').map((r) => Number(r.owner_id)));

      const cursor = new Date().toISOString();
      await log(200);
      return json({
        cursor,
        updated_since: since,
        stores: rows.map((r) => {
          const user = usersById.get(Number(r.owner_id));
          return {
            store_id: `ZFK-${r.owner_id}`,
            name: user?.nomcommerce || user?.name || null,
            slug: user?.user_name || null,
            partnership_status: r.status,
            publication_status: user && (Number(user.active) === 1 || user.active === true) ? 'published' : 'inactive',
            event: r.status === 'disabled' ? 'partnership.revoked' : r.status === 'suspended' ? 'store.suspended' : 'store.updated',
            updated_at: r.updated_at,
          };
        }),
        products: ((changedProducts || []) as Row[])
          .filter((p) => activeOwners.has(Number(p.owner)))
          .map((p) => {
            const mapped = mapProduct(p);
            mapped.event = 'product.updated';
            return mapped;
          }),
        deleted: {
          stores: rows.filter((r) => r.status === 'disabled').map((r) => `ZFK-${r.owner_id}`),
          products: [],
        },
      });
    }

    if (root === 'webhooks' && segs[1] === 'dispatch') {
      if (req.method !== 'POST') {
        await log(405);
        return json({ error: 'method_not_allowed', message: 'Utilisez POST.' }, 405);
      }
      const target = Deno.env.get('WL3D_WEBHOOK_URL');
      const secret = Deno.env.get('WL3D_WEBHOOK_SECRET');
      if (!target) {
        await log(200);
        return json({ delivered: 0, pending: 0, message: 'Aucun endpoint webhook configuré (WL3D_WEBHOOK_URL). La synchronisation périodique reste disponible.' });
      }
      const { data: pendingEvents } = await supabase
        .from('wl3d_webhook_events')
        .select('*')
        .eq('status', 'pending')
        .order('id', { ascending: true })
        .limit(20);

      let delivered = 0;
      for (const event of (pendingEvents || []) as Row[]) {
        const body = JSON.stringify(event.payload ?? {});
        let signature = '';
        if (secret) {
          const enc = new TextEncoder();
          const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
          const sig = await crypto.subtle.sign('HMAC', key, enc.encode(`${secret}.${body}`));
          signature = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
        }
        try {
          const res = await fetch(target, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-zifek-event': String(event.event_key || ''),
              'x-zifek-event-id': String(event.id),
              'x-zifek-signature': signature,
            },
            body,
          });
          if (res.ok) {
            delivered += 1;
            await supabase.from('wl3d_webhook_events')
              .update({ status: 'delivered', delivered_at: new Date().toISOString(), attempts: Number(event.attempts || 0) + 1 })
              .eq('id', event.id);
          } else {
            await supabase.from('wl3d_webhook_events')
              .update({ attempts: Number(event.attempts || 0) + 1, last_error: `HTTP ${res.status}` })
              .eq('id', event.id);
          }
        } catch (err) {
          await supabase.from('wl3d_webhook_events')
            .update({ attempts: Number(event.attempts || 0) + 1, last_error: err instanceof Error ? err.message : 'network error' })
            .eq('id', event.id);
        }
      }
      await log(200);
      return json({ delivered, pending: Math.max((pendingEvents?.length || 0) - delivered, 0) });
    }

    await log(404);
    return json({
      error: 'not_found',
      message: 'Route inconnue.',
      route,
      parsed_segments: segs,
      routes: routeList(),
    }, 404);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur interne.';
    try {
      await log(500);
    } catch {
      // ignore
    }
    return json({ error: 'server_error', message }, 500);
  }
});
