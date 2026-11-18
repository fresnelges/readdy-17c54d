// Zifek — vitrine publique de démonstration WORLD LIFE 3D
// Expose uniquement les boutiques consentantes et leurs données publiques
// autorisées, sans clé API : sert de vitrine et de test avant branchement du jeu.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey',
  'Access-Control-Max-Age': '86400',
};

const MAIN_SITE = 'https://zifek.fr';

type Row = Record<string, any>;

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

function resolveImage(value: unknown): string | null {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  if (/^(https?:)?\/\//i.test(raw) || /^(data|blob):/i.test(raw)) return raw;
  return `${MAIN_SITE}/${raw.replace(/^\/+/, '')}`;
}

function mapAccountType(rawName: string | null): string {
  const name = (rawName || '').toLowerCase();
  if (name.includes('marketplace')) return 'marketplace';
  if (name.includes('mixte')) return 'mixed';
  if (name.includes('restau')) return 'restaurant';
  if (name.includes('association')) return 'association';
  if (name.includes('vendeur')) return 'vendor';
  if (name.includes('service') || name.includes('coiffure') || name.includes('beaut') || name.includes('expedition')) return 'service';
  if (name.includes('boutique') || name.includes('mode')) return 'store';
  return 'other';
}

function stockLabel(stock: unknown): string {
  if (stock === null || stock === undefined) return 'unknown';
  return Number(stock) > 0 ? 'in_stock' : 'out_of_stock';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const url = new URL(req.url);
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit') || 12), 1), 24);
  const cityFilter = (url.searchParams.get('city') || '').toLowerCase().trim();
  const typeFilter = (url.searchParams.get('account_type') || '').toLowerCase().trim();

  try {
    const supabase = serviceClient();

    const { data: partnerships, error } = await supabase
      .from('wl3d_partnerships')
      .select('owner_id, status, share_logo, share_products, share_services, consent_at, updated_at')
      .in('status', ['active', 'accepted'])
      .order('updated_at', { ascending: false })
      .limit(400);

    if (error) throw error;

    const rows = (partnerships || []) as Row[];
    const ownerIds = rows.map((r) => Number(r.owner_id)).filter(Boolean);
    if (!ownerIds.length) {
      return json({ ok: true, environment: 'production_sample', generated_at: new Date().toISOString(), stores: [], total: 0 });
    }

    const [{ data: users }, { data: villes }, { data: pays }, { data: types }] = await Promise.all([
      supabase
        .from('users')
        .select('id, nomcommerce, name, user_name, description, aboutus, image, Ville, Pays, typecompte, active')
        .in('id', ownerIds)
        .eq('active', 1),
      supabase.from('ville').select('id, nom_ville'),
      supabase.from('pays').select('codepays, nom_pays'),
      supabase.from('typecompte').select('id, nom'),
    ]);

    const villeMap = new Map<string, string>();
    (villes || []).forEach((v: Row) => villeMap.set(String(v.id), String(v.nom_ville || '')));
    const paysMap = new Map<string, string>();
    (pays || []).forEach((p: Row) => paysMap.set(String(p.codepays), String(p.nom_pays || '')));
    const typeMap = new Map<string, string>();
    (types || []).forEach((t: Row) => typeMap.set(String(t.id), String(t.nom || '')));

    const partnershipByOwner = new Map<number, Row>();
    rows.forEach((r) => partnershipByOwner.set(Number(r.owner_id), r));

    const stores: Row[] = [];
    for (const user of (users || []) as Row[]) {
      const storeId = Number(user.id);
      const partnership = partnershipByOwner.get(storeId);
      if (!partnership) continue;

      const city = user.Ville ? (villeMap.get(String(user.Ville)) || String(user.Ville)) : null;
      const country = user.Pays ? (paysMap.get(String(user.Pays)) || String(user.Pays)) : null;
      const accountType = mapAccountType(typeMap.get(String(user.typecompte)) || null);

      if (cityFilter && String(city || '').toLowerCase() !== cityFilter) continue;
      if (typeFilter && accountType !== typeFilter) continue;

      const shareLogo = partnership.share_logo !== false;
      const shareProducts = partnership.share_products !== false;
      const shareServices = partnership.share_services !== false;

      let products: Row[] = [];
      let services: Row[] = [];

      if (shareProducts) {
        const { data: productRows } = await supabase
          .from('product_items')
          .select('id, name, description, price, discount_enabled, discount_price, currency, stock, media')
          .eq('owner', storeId)
          .eq('status', 'active')
          .order('updated_at', { ascending: false })
          .limit(4);
        products = ((productRows || []) as Row[]).map((p) => {
          const media = Array.isArray(p.media) ? (p.media as Row[]) : [];
          const first = media.find((m) => m && m.url);
          const price = p.discount_enabled && p.discount_price != null ? p.discount_price : p.price;
          return {
            product_id: `ZFK-P-${p.id}`,
            name: p.name,
            description: String(p.description || '').slice(0, 220) || null,
            image: first ? resolveImage(first.url) : null,
            price: price != null ? Number(price) : null,
            currency: p.currency || 'USD',
            stock_status: stockLabel(p.stock),
          };
        });
      }

      if (shareServices) {
        const { data: serviceRows } = await supabase
          .from('services')
          .select('id, titre, description, prix, product_image')
          .eq('owner', storeId)
          .order('created_at', { ascending: false })
          .limit(3);
        services = ((serviceRows || []) as Row[]).map((s) => ({
          service_id: `ZFK-S-${s.id}`,
          name: s.titre || `Service ${s.id}`,
          description: String(s.description || '').slice(0, 220) || null,
          image: resolveImage(s.product_image),
          price: s.prix != null ? Number(s.prix) : null,
          currency: 'MAD',
          availability: 'available',
        }));
      }

      const { count: productsCount } = await supabase
        .from('product_items')
        .select('id', { count: 'exact', head: true })
        .eq('owner', storeId)
        .eq('status', 'active');

      const { count: servicesCount } = await supabase
        .from('services')
        .select('id', { count: 'exact', head: true })
        .eq('owner', storeId);

      stores.push({
        store_id: `ZFK-${storeId}`,
        name: user.nomcommerce || user.name || user.user_name || `Boutique ${storeId}`,
        slug: user.user_name || `store-${storeId}`,
        account_type: accountType,
        account_type_raw: typeMap.get(String(user.typecompte)) || null,
        logo_url: shareLogo ? resolveImage(user.image) : null,
        description: String(user.description || user.aboutus || '').slice(0, 420) || null,
        city,
        country,
        website: user.user_name ? `${MAIN_SITE}/${user.user_name}` : null,
        products_count: productsCount || 0,
        services_count: servicesCount || 0,
        shares: { logo: shareLogo, products: shareProducts, services: shareServices },
        consent_at: partnership.consent_at || null,
        products,
        services,
      });
    }

    return json({
      ok: true,
      environment: 'production_sample',
      source: 'zifek',
      generated_at: new Date().toISOString(),
      total: stores.length,
      stores: stores.slice(0, limit),
    });
  } catch (error) {
    return json({
      error: 'server_error',
      message: error instanceof Error ? error.message : 'Erreur interne.',
    }, 500);
  }
});
