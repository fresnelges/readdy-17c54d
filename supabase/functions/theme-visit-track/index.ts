// ─────────────────────────────────────────────────────────────
// Suivi de visites des pages de thème (sites publics des marchands).
// Public (sans JWT) car les visiteurs sont anonymes.
// L'IP réelle du visiteur est lue dans les en-têtes de la requête.
//
// Géolocalisation : sur les vues (« view »), l'IP est résolue en
// pays/ville via ipwho.is (gratuit, sans clé), avec cache `geo_ip_cache`.
// ─────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0].trim();
    if (first) return first;
  }
  return (
    req.headers.get('cf-connecting-ip')
    || req.headers.get('x-real-ip')
    || req.headers.get('x-client-ip')
    || ''
  );
}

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

async function geocodeIp(ip: string): Promise<{ country: string | null; country_code: string | null; city: string | null } | null> {
  if (isPrivateIp(ip)) return { country: null, country_code: null, city: null };
  try {
    const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || data.success === false) return { country: null, country_code: null, city: null };
    return {
      country: typeof data.country === 'string' ? data.country : null,
      country_code: typeof data.country_code === 'string' ? data.country_code : null,
      city: typeof data.city === 'string' ? data.city : null,
    };
  } catch {
    return null;
  }
}

// Provenance du visiteur (repli serveur quand le client ne l'a pas fournie).
function sourceFromReferrer(referrer: string, ua: string): string {
  const ref = (referrer || '').toLowerCase();
  const uag = (ua || '').toLowerCase();
  if (uag.includes('fban') || uag.includes('fbav') || uag.includes('fb_iab')) return 'Facebook';
  if (uag.includes('instagram')) return 'Instagram';
  if (uag.includes('whatsapp')) return 'WhatsApp';
  if (uag.includes('tiktok')) return 'TikTok';
  const rules: [RegExp, string][] = [
    [/google\./, 'Google'],
    [/bing\./, 'Bing'],
    [/yahoo\./, 'Yahoo'],
    [/duckduckgo\./, 'DuckDuckGo'],
    [/yandex\./, 'Yandex'],
    [/facebook|fb\.|m\.facebook/, 'Facebook'],
    [/instagram/, 'Instagram'],
    [/whatsapp|wa\.me/, 'WhatsApp'],
    [/tiktok/, 'TikTok'],
    [/twitter|t\.co|x\.com/, 'X / Twitter'],
    [/linkedin|lnkd\.in/, 'LinkedIn'],
    [/youtube|youtu\.be/, 'YouTube'],
    [/pinterest/, 'Pinterest'],
    [/telegram|t\.me/, 'Telegram'],
    [/snapchat/, 'Snapchat'],
  ];
  for (const [re, label] of rules) {
    if (re.test(ref)) return label;
  }
  return 'Direct / inconnu';
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  try {
    const ip = clientIp(req);
    const userAgent = req.headers.get('user-agent') || '';
    const event = (body.event as string) || 'view';

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // Géolocalisation : uniquement sur les vues (limite les appels externes).
    let country: string | null = typeof body.country === 'string' ? body.country : null;
    let countryCode: string | null = null;
    let city: string | null = null;

    if (!country && event === 'view' && ip) {
      try {
        const { data: cached } = await supabase
          .from('geo_ip_cache')
          .select('country, country_code, city')
          .eq('ip', ip)
          .maybeSingle();
        if (cached) {
          country = cached.country ?? null;
          countryCode = cached.country_code ?? null;
          city = cached.city ?? null;
        } else {
          const geo = await geocodeIp(ip);
          if (geo) {
            country = geo.country;
            countryCode = geo.country_code;
            city = geo.city;
            await supabase.from('geo_ip_cache').upsert(
              {
                ip,
                country: geo.country,
                country_code: geo.country_code,
                city: geo.city,
                updated_at: new Date().toISOString(),
              },
              { onConflict: 'ip' },
            );
          }
        }
      } catch {
        /* géoloc best-effort : n'empêche jamais l'enregistrement de la visite */
      }
    }

    const { error } = await supabase.from('theme_page_visits').insert({
      boutique_id: body.boutique_id ?? null,
      session_id: body.session_id ?? null,
      page_key: body.page_key ?? null,
      path: body.path ?? null,
      ip: ip || null,
      user_agent: userAgent || null,
      referrer: body.referrer ?? null,
      source: (typeof body.source === 'string' && body.source.trim())
        ? body.source.trim()
        : sourceFromReferrer(String(body.referrer || ''), userAgent),
      country,
      country_code: countryCode,
      city,
      event,
      duration_seconds: Number(body.duration_seconds) || 0,
    });

    if (error) throw error;

    return new Response(JSON.stringify({ ok: true }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
