// ─────────────────────────────────────────────────────────────
// Géolocalisation des visites publiques (pays / ville).
// Résout les adresses IP captées côté serveur en pays/ville via un service
// public gratuit (ipwho.is — sans clé API), avec mise en cache dans la table
// `geo_ip_cache`. Puis reporte pays/ville/code pays sur `theme_page_visits`.
// Best-effort : ne casse jamais la page si le service externe est indisponible.
// ─────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const SOURCE_TABLES = [
  'theme_page_visits',
  'visitesiteweb',
  'visiteproduitsiteweb',
  'visiteservicesiteweb',
  'visitelandingpage',
];

interface GeoResult {
  country: string | null;
  country_code: string | null;
  city: string | null;
  region: string | null;
  latitude: number | null;
  longitude: number | null;
}

const EMPTY_GEO: GeoResult = {
  country: null,
  country_code: null,
  city: null,
  region: null,
  latitude: null,
  longitude: null,
};

function isPrivateIp(ip: string): boolean {
  return (
    ip.startsWith('10.')
    || ip.startsWith('192.168.')
    || ip.startsWith('127.')
    || ip.startsWith('172.16.')
    || ip === '::1'
    || ip === 'localhost'
  );
}

async function geocodeIp(ip: string): Promise<GeoResult | null> {
  if (isPrivateIp(ip)) return { ...EMPTY_GEO };
  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.success === false) return { ...EMPTY_GEO };
    return {
      country: typeof data.country === 'string' ? data.country : null,
      country_code: typeof data.country_code === 'string' ? data.country_code : null,
      city: typeof data.city === 'string' ? data.city : null,
      region: typeof data.region === 'string' ? data.region : null,
      latitude: typeof data.latitude === 'number' ? data.latitude : null,
      longitude: typeof data.longitude === 'number' ? data.longitude : null,
    };
  } catch {
    return null;
  }
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let cursor = 0;
  const workers = new Array(Math.min(limit, items.length)).fill(null).map(async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const ipSet = new Set<string>();
    for (const table of SOURCE_TABLES) {
      try {
        const { data } = await supabase
          .from(table)
          .select('ip')
          .not('ip', 'is', null)
          .neq('ip', '')
          .limit(50000);
        ((data || []) as { ip: string | null }[]).forEach((row) => {
          const ip = (row.ip || '').trim();
          if (ip) ipSet.add(ip);
        });
      } catch {
        /* table absente : on continue */
      }
    }

    const { data: cachedRows } = await supabase.from('geo_ip_cache').select('ip');
    const cachedSet = new Set(((cachedRows || []) as { ip: string }[]).map((r) => r.ip));
    const missing = Array.from(ipSet).filter((ip) => !cachedSet.has(ip));

    let enriched = 0;
    if (missing.length > 0) {
      const results = await mapLimit(missing, 3, async (ip) => {
        const geo = await geocodeIp(ip);
        return { ip, geo };
      });
      const rowsToUpsert = results
        .filter((r) => r.geo !== null)
        .map((r) => ({
          ip: r.ip,
          country: r.geo!.country,
          country_code: r.geo!.country_code,
          city: r.geo!.city,
          region: r.geo!.region,
          latitude: r.geo!.latitude,
          longitude: r.geo!.longitude,
          updated_at: new Date().toISOString(),
        }));
      if (rowsToUpsert.length > 0) {
        await supabase.from('geo_ip_cache').upsert(rowsToUpsert, { onConflict: 'ip' });
        enriched = rowsToUpsert.length;
      }
    }

    const { data: allCache } = await supabase
      .from('geo_ip_cache')
      .select('ip, country, country_code, city');
    let updated = 0;
    await mapLimit(
      (allCache || []) as { ip: string; country: string | null; country_code: string | null; city: string | null }[],
      4,
      async (row) => {
        if (!row.country && !row.city) return null;
        const { error } = await supabase
          .from('theme_page_visits')
          .update({ country: row.country, country_code: row.country_code, city: row.city })
          .eq('ip', row.ip);
        if (!error) updated += 1;
        return null;
      },
    );

    return new Response(
      JSON.stringify({ ok: true, enriched, updated, total: ipSet.size }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return new Response(
      JSON.stringify({ ok: false, error: message }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  }
});
