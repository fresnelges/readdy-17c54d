// Zifek — API partenaire WORLD LIFE 3D (serveur à serveur, lecture seule)
// Authentification : en-tête `x-api-key`, ou `Authorization: Bearer <clé>`.
//
// ROUTAGE — l'adresse d'une fonction serveur ne supporte pas de sous-chemin
// (`/functions/v1/world-life-api/v1/health` est rejeté par la passerelle avec
// `FUNCTION_NOT_FOUND`). La route logique est donc lue, dans cet ordre :
//   1. `?route=/stores/12/products` (forme recommandée pour le jeu)
//   2. `?path=` / `?endpoint=` / en-tête `x-wl3d-route`
//   3. `?resource=stores&id=12&sub=products`
//   4. le chemin de l'URL, si un sous-chemin arrive malgré tout (domaine dédié)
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

function normalizeSegments(raw: string): string[] {
  const segs = raw.split('?')[0].split('#')[0].split('/').filter(Boolean);
  const idx = segs.findIndex((s) => KNOWN_ROOTS.has(s));
  if (idx === -1) return segs;
  const out = segs.slice(idx);
  if (out[0] === 'shops') out[0] = 'stores';
  return out;
}

function resolveSegments(url: URL, req: Request): string[] {
  const explicit = url.searchParams.get('route')
    || url.searchParams.get('path')
    || url.searchParams.get('endpoint')
    || req.headers.get('x-wl3d-route')
    || '';
  if (explicit.trim()) {
    const segs = normalizeSegments(explicit.trim());
    if (segs.length) return segs;
  }

  const fromPath = normalizeSegments(url.pathname);
  if (fromPath.length && KNOWN_ROOTS.has(fromPath[0])) return fromPath;

  const resource = url.searchParams.get('resource') || url.searchParams.get('action');
  if (resource) {
    const out = normalizeSegments(resource);
    const id = url.searchParams.get('id')
      || url.searchParams.get('store_id')
      || url.searchParams.get('vendor_id');
    if (id) out.push(id);
    const sub = url.searchParams.get('sub') || url.searchParams.get('resource_path');
    if (sub) out.push(...sub.split('/').filter(Boolean));
    return out;
  }

  return [];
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
  productCount: number,
  serviceCount: number,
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
    products_count: productCount,
    services_count: serviceCount,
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

async function countByOwner(
  supabase: Db,
  table: string,
  ownerIds: number[],
  onlyActive: boolean,
): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (!ownerIds.length) return map;
  let query = supabase.from(table).select('owner').in('owner', ownerIds);
  if (onlyActive) query = query.eq('status', 'active');
  const { data } = await query.limit(5000);
  (data || []).forEach((row: Row) => {
    const owner = Number(row.owner);
    map.set(owner, (map.get(owner) || 0) + 1);
  });
  return map;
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
    store_id: `ZFK-${row.owner}`,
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

function mapService(row: Row): Row {
  return {
    service_id: `ZFK-S-${row.id}`,
    internal_id: row.id,
    store_id: `ZFK-${row.owner}`,
    name: row.titre || `Service ${row.id}`,
    description: row.description || row.detailssup || null,
    images: [resolveImage(row.product_image)].filter(Boolean),
    price: row.prix != null ? Number(row.prix) : null,
    currency: 'MAD',
    category: row.categorie_id || null,
    availability: 'available',
    updated_at: row.created_at || null,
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

async function readProducts(supabase: Db, ownerId: number, limit: number, offset: number) {
  const { data, error } = await supabase
    .from('product_items')
    .select('*')
    .eq('owner', ownerId)
    .eq('status', 'active')
    .order('updated_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  const rows = (data || []) as Row[];
  const ids = rows.map((r) => Number(r.id));
  const variantsByProduct = new Map<number, Row[]>();
  if (ids.length) {
    const { data: variants } = await supabase
      .from('product_variants')
      .select('product_id, name, options, sort_order')
      .in('product_id', ids);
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

async function readServices(supabase: Db, ownerId: number, limit: number, offset: number) {
  const { data, error } = await supabase
    .from('services')
    .select('*')
    .eq('owner', ownerId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return ((data || []) as Row[]).map(mapService);
}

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
  return [...ids];
}

const STORE_COLUMNS = 'id, nomcommerce, name, user_name, description, aboutus, Pays, Ville, adresse, telephone, image, imageaboutus, typecompte, active, monaie, horaires, horaires_json';

function routeList(): string[] {
  return [
    'GET /health',
    'GET /openapi.json',
    'GET /stores?limit=&cursor=&city=&account_type=&q=&updated_since=',
    'GET /stores/{store_id}',
    'GET /stores/{store_id}/products',
    'GET /stores/{store_id}/services',
    'GET /stores/{store_id}/eligibility',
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
      version: '1.1.0',
      description:
        'Lecture seule des boutiques consentantes, produits, services et vendeurs de marketplace. '
        + 'L’adresse de la fonction n’accepte pas de sous-chemin : la route logique est transmise dans le paramètre `route`. '
        + 'Exemple : `GET <base>?route=/stores&limit=50`.',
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
      '/stores/{store_id}/eligibility': { get: { summary: 'Éligibilité' } },
      '/marketplaces/{store_id}/vendors': { get: { summary: 'Vendeurs de la marketplace' } },
      '/vendors/{vendor_id}': { get: { summary: 'Fiche vendeur' } },
      '/vendors/{vendor_id}/products': { get: { summary: 'Catalogue vendeur' } },
      '/sync': { get: { summary: 'Synchronisation incrémentale' } },
      '/webhooks/dispatch': { post: { summary: 'Livraison des événements signés' } },
    },
    'x-webhook-events': [
      'store.created', 'store.updated', 'store.deleted', 'store.published', 'store.suspended',
      'partnership.activated', 'partnership.revoked',
      'product.created', 'product.updated', 'product.deleted', 'product.stock_updated',
      'service.created', 'service.updated', 'service.deleted',
      'vendor.created', 'vendor.updated', 'vendor.deleted',
    ],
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
        version: '1.1.0',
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

      const productCounts = await countByOwner(supabase, 'product_items', ownerIds, true);
      const serviceCounts = await countByOwner(supabase, 'services', ownerIds, false);
      const partnershipByOwner = new Map<number, Row>();
      rows.forEach((r) => partnershipByOwner.set(Number(r.owner_id), r));

      const stores = ((storeRows || []) as Row[])
        .filter((s) => String(s.nomcommerce || '').trim() !== '' || String(s.name || '').trim() !== '')
        .map((s) => {
          const id = Number(s.id);
          return buildStorePayload(s, partnershipByOwner.get(id) || null, geo, productCounts.get(id) || 0, serviceCounts.get(id) || 0);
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
      const currentStoreId = toInt(segs[1]);
      if (!currentStoreId) {
        await log(400);
        return json({ error: 'invalid_store_id', message: 'Identifiant de boutique invalide.' }, 400);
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

      if (segs[2] === 'products') {
        if (!shareProducts) {
          await log(200);
          return json({ data: [], cursor: String(offset), has_more: false, total: 0 });
        }
        const products = await readProducts(supabase, currentStoreId, limit, offset);
        await log(200);
        return json({ data: products, cursor: String(offset + products.length), has_more: products.length === limit });
      }

      if (segs[2] === 'services') {
        if (!shareServices) {
          await log(200);
          return json({ data: [], cursor: String(offset), has_more: false, total: 0 });
        }
        const services = await readServices(supabase, currentStoreId, limit, offset);
        await log(200);
        return json({ data: services, cursor: String(offset + services.length), has_more: services.length === limit });
      }

      const productCounts = await countByOwner(supabase, 'product_items', [currentStoreId], true);
      const serviceCounts = await countByOwner(supabase, 'services', [currentStoreId], false);
      const payload = buildStorePayload(storeRow, partnership, geo, productCounts.get(currentStoreId) || 0, serviceCounts.get(currentStoreId) || 0);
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
      const counts = await countByOwner(supabase, 'product_items', vendorIds, true);
      const serviceCounts = await countByOwner(supabase, 'services', vendorIds, false);
      const rows = ((vendors || []) as Row[]).map((v) => ({
        marketplace_id: `ZFK-${marketplaceId}`,
        vendor_id: `ZFK-${v.id}`,
        internal_id: Number(v.id),
        vendor_name: v.nomcommerce || v.name || v.user_name || `Vendeur ${v.id}`,
        vendor_logo: resolveImage(v.image),
        vendor_description: v.description || v.aboutus || null,
        vendor_status: Number(v.active) === 1 || v.active === true ? 'active' : 'inactive',
        account_type: mapAccountType(geo.typeMap.get(String(v.typecompte)) || null, Number(v.typecompte)),
        products_count: counts.get(Number(v.id)) || 0,
        services_count: serviceCounts.get(Number(v.id)) || 0,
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
        const products = await readProducts(supabase, vendorId, limit, offset);
        await log(200);
        return json({ data: products, cursor: String(offset + products.length), has_more: products.length === limit });
      }
      const counts = await countByOwner(supabase, 'product_items', [vendorId], true);
      const serviceCounts = await countByOwner(supabase, 'services', [vendorId], false);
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
        products_count: counts.get(vendorId) || 0,
        services_count: serviceCounts.get(vendorId) || 0,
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
