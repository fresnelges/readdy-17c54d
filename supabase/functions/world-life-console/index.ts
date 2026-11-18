// Zifek — console WORLD LIFE 3D (diagnostic de connexion + statistiques d'appels)
// Réservé à l'espace du commerçant. Aucune donnée privée n'est exposée :
// uniquement des volumes, des codes de retour et les routes appelées.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-zifek-store',
  'Access-Control-Max-Age': '86400',
};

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

function apiKey(): string {
  return (Deno.env.get('WL3D_API_KEY') || Deno.env.get('ZIFEK_API_KEY') || '').trim();
}

async function probe(url: string, key: string | null): Promise<Row> {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        ...(key ? { 'x-api-key': key } : {}),
        'cache-control': 'no-store',
      },
    });
    const text = await res.text();
    let body: unknown = null;
    try {
      body = JSON.parse(text);
    } catch {
      body = text.slice(0, 240);
    }
    return { status: res.status, ok: res.ok, duration_ms: Date.now() - started, sample: body };
  } catch (error) {
    return {
      status: 0,
      ok: false,
      duration_ms: Date.now() - started,
      error: error instanceof Error ? error.message : 'network error',
    };
  }
}

async function runHealth(origin: string, activePartnerships: number): Promise<Row> {
  const base = `${origin}/functions/v1/world-life-api`;
  const key = apiKey();

  const health = await probe(`${base}?route=/health`, null);
  const storesQuery = await probe(`${base}?route=/stores&limit=1`, key || null);
  const storesSubPath = await probe(`${base}/stores?limit=1`, key || null);
  const storesVersionedSubPath = await probe(`${base}/v1/stores?limit=1`, key || null);

  let verdict: 'ready' | 'key_missing' | 'key_rejected' | 'unreachable' | 'empty' = 'ready';
  if (!health.ok) verdict = 'unreachable';
  else if (!key) verdict = 'key_missing';
  else if (!storesQuery.ok) verdict = 'key_rejected';
  else if (activePartnerships === 0) verdict = 'empty';

  return {
    verdict,
    key_configured: !!key,
    api_base: base,
    health: health.sample ?? null,
    checks: [
      { label: 'État du service (sans clé)', url: `${base}?route=/health`, ...health },
      { label: 'Liste des boutiques — forme recommandée (?route=)', url: `${base}?route=/stores&limit=1`, ...storesQuery },
      { label: 'Ancienne forme avec sous-chemin /stores', url: `${base}/stores?limit=1`, ...storesSubPath },
      { label: 'Ancienne forme versionnée /v1/stores', url: `${base}/v1/stores?limit=1`, ...storesVersionedSubPath },
    ],
    recommended_config: {
      api_url: base,
      stores_path: '?route=/stores',
      products_path: '?route=/stores/{store_id}/products',
      services_path: '?route=/stores/{store_id}/services',
      auth_header: 'x-api-key',
      secret_name: 'WL3D_API_KEY',
      public_key: '',
    },
    note:
      "L’adresse d’une fonction serveur n’accepte pas de sous-chemin : la route logique voyage dans le paramètre « route ». "
      + "Dans la configuration du jeu, utilisez l’URL de base ci-dessus et « ?route=/stores » comme chemin.",
  };
}

async function runStats(storeId: number): Promise<Row> {
  const supabase = serviceClient();

  const since7 = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
  const since30 = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();

  const { data: recent } = await supabase
    .from('wl3d_api_logs')
    .select('method, path, status_code, duration_ms, created_at')
    .eq('store_id', storeId)
    .gte('created_at', since30)
    .order('created_at', { ascending: false })
    .limit(2000);

  const rows = (recent || []) as Row[];
  const last7 = rows.filter((row) => String(row.created_at) >= since7);
  const todayKey = new Date().toISOString().slice(0, 10);

  const byStatus = { ok: 0, client_error: 0, server_error: 0, other: 0 };
  const paths = new Map<string, number>();
  let durationSum = 0;
  let durationCount = 0;

  rows.forEach((row) => {
    const code = Number(row.status_code || 0);
    if (code >= 200 && code < 300) byStatus.ok += 1;
    else if (code >= 400 && code < 500) byStatus.client_error += 1;
    else if (code >= 500) byStatus.server_error += 1;
    else byStatus.other += 1;
    const path = String(row.path || '/');
    paths.set(path, (paths.get(path) || 0) + 1);
    if (row.duration_ms != null) {
      durationSum += Number(row.duration_ms);
      durationCount += 1;
    }
  });

  const perDay = new Map<string, number>();
  last7.forEach((row) => {
    const day = String(row.created_at).slice(0, 10);
    perDay.set(day, (perDay.get(day) || 0) + 1);
  });

  const { data: partnership } = await supabase
    .from('wl3d_partnerships')
    .select('status, updated_at, share_products, share_services, share_logo')
    .eq('owner_id', storeId)
    .order('id', { ascending: false })
    .limit(1);

  return {
    store_id: storeId,
    window_days: 30,
    total_calls: rows.length,
    last_7_days: last7.length,
    today: rows.filter((row) => String(row.created_at).slice(0, 10) === todayKey).length,
    avg_duration_ms: durationCount ? Math.round(durationSum / durationCount) : 0,
    by_status: byStatus,
    daily: Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(Date.now() - (6 - i) * 24 * 3600 * 1000);
      const key = d.toISOString().slice(0, 10);
      return { date: key, calls: perDay.get(key) || 0 };
    }),
    top_paths: [...paths.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([path, calls]) => ({ path, calls })),
    last_requests: rows.slice(0, 25).map((row) => ({
      method: row.method,
      path: row.path,
      status_code: row.status_code,
      duration_ms: row.duration_ms,
      created_at: row.created_at,
    })),
    partnership: partnership && partnership[0] ? partnership[0] : null,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  const url = new URL(req.url);

  try {
    let action = url.searchParams.get('action') || '';
    let storeId = Number(url.searchParams.get('store_id') || url.searchParams.get('storeId') || 0);

    if (req.method === 'POST') {
      try {
        const body = await req.json();
        if (body?.action) action = String(body.action);
        if (body?.store_id) storeId = Number(body.store_id);
        if (body?.storeId) storeId = Number(body.storeId);
      } catch {
        // corps vide : on garde les paramètres d'URL
      }
    }

    if (!action) action = 'health';

    if (action === 'health') {
      const supabase = serviceClient();
      const { count } = await supabase
        .from('wl3d_partnerships')
        .select('id', { count: 'exact', head: true })
        .in('status', ['active', 'accepted']);
      const activePartnerships = count || 0;
      const result = await runHealth(url.origin, activePartnerships);
      return json({
        ok: true,
        checked_at: new Date().toISOString(),
        active_partnerships: activePartnerships,
        ...result,
      });
    }

    if (action === 'stats') {
      if (!storeId) return json({ error: 'missing_store_id', message: 'Identifiant de boutique manquant.' }, 400);
      return json({ ok: true, ...(await runStats(storeId)) });
    }

    return json({
      error: 'unknown_action',
      message: 'Actions disponibles : health, stats.',
      actions: ['health', 'stats'],
    }, 400);
  } catch (error) {
    return json({
      error: 'server_error',
      message: error instanceof Error ? error.message : 'Erreur interne.',
    }, 500);
  }
});
