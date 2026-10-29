import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// mylinks-visit — capteur de trafic de la page « lien en bio ».
// Le serveur lit l'IP réelle, la résout en pays/ville (cache geo_ip_cache)
// puis écrit la visite dans visitesiteweb. Best-effort, jamais bloquant.

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const VIEW_PREFIX = 'mylinks:';
const CLICK_PREFIX = 'mylinks-click:';

function safeString(value: unknown, fallback = ''): string {
  if (value == null) return fallback;
  return String(value).trim();
}

function clean(value: unknown, max: number): string {
  return safeString(value).replace(/[|]/g, ' ').slice(0, max);
}

function clientIp(req: Request): string {
  const headers = ['cf-connecting-ip', 'x-real-ip', 'x-forwarded-for', 'x-client-ip'];
  for (const name of headers) {
    const raw = req.headers.get(name) || '';
    if (raw) {
      const first = raw.split(',')[0].trim();
      if (first) return first;
    }
  }
  return '';
}

function isPrivateIp(ip: string): boolean {
  return (
    !ip
    || ip.startsWith('10.')
    || ip.startsWith('192.168.')
    || ip.startsWith('127.')
    || ip.startsWith('172.16.')
    || ip === '::1'
    || ip === 'localhost'
  );
}

interface Geo {
  country: string | null;
  city: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveGeo(admin: any, ip: string): Promise<Geo> {
  if (isPrivateIp(ip)) return { country: null, city: null };
  try {
    const { data: cached } = await admin
      .from('geo_ip_cache')
      .select('country, city')
      .eq('ip', ip)
      .maybeSingle();
    if (cached && (cached.country || cached.city)) {
      return { country: cached.country || null, city: cached.city || null };
    }

    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { country: null, city: null };
    const payload = (await res.json()) as Record<string, unknown>;
    if (!payload || payload.success === false) return { country: null, city: null };

    const country = safeString(payload.country) || null;
    const city = safeString(payload.city) || null;
    try {
      await admin.from('geo_ip_cache').upsert(
        {
          ip,
          country,
          country_code: safeString(payload.country_code) || null,
          city,
          region: safeString(payload.region) || null,
          latitude: typeof payload.latitude === 'number' ? payload.latitude : null,
          longitude: typeof payload.longitude === 'number' ? payload.longitude : null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'ip' },
      );
    } catch { /* cache best-effort */ }
    return { country, city };
  } catch {
    return { country: null, city: null };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    if (!supabaseUrl || !serviceKey) return json({ ok: false, reason: 'configuration' });

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return json({ ok: false, reason: 'payload' }, 400);

    const merchantId = Number(body.merchantId);
    if (!Number.isFinite(merchantId) || merchantId <= 0) return json({ ok: false, reason: 'merchant' }, 400);

    const kind = safeString(body.kind) === 'click' ? 'click' : 'view';
    const channel = clean(body.channel, 40) || 'direct';

    let source = `${VIEW_PREFIX}${channel}`;
    if (kind === 'click') {
      const targetKind = clean(body.targetKind, 20) || 'autre';
      const targetId = Number(body.targetId) || 0;
      const targetTitle = clean(body.targetTitle, 80);
      source = `${CLICK_PREFIX}${targetKind}:${targetId}${targetTitle ? `:${targetTitle}` : ''}`;
    }

    const ip = clientIp(req);
    const geo = kind === 'view'
      ? await resolveGeo(admin, ip)
      : { country: null, city: null };

    const referer = clean(req.headers.get('referer') || '', 300);

    const { error } = await admin.from('visitesiteweb').insert({
      boutique_nom: clean(body.boutiqueName, 150),
      subdomain: clean(body.subdomain, 100),
      boutique_id: merchantId,
      source,
      visiteur: clean(body.session, 80),
      ip: ip || '',
      pays: geo.country,
      ville: geo.city,
      user_agent: clean(req.headers.get('user-agent') || '', 300),
      referer,
      page: clean(body.page, 200) || '/mylinks',
      date: new Date().toISOString(),
    });

    if (error) return json({ ok: false, reason: error.message });
    return json({ ok: true, kind, country: geo.country, city: geo.city });
  } catch (err) {
    console.error('[mylinks-visit]', err);
    return json({ ok: false, reason: err instanceof Error ? err.message : 'erreur' });
  }
});
