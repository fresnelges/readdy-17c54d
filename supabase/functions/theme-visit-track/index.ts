// ─────────────────────────────────────────────────────────────
// Suivi de visites des pages de thème (sites publics des marchands).
// Public (sans JWT) car les visiteurs sont anonymes.
// L'IP réelle du visiteur est lue dans les en-têtes de la requête
// (x-forwarded-for / cf-connecting-ip), ce que le navigateur ne peut
// pas fournir lui-même.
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

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { error } = await supabase.from('theme_page_visits').insert({
      boutique_id: body.boutique_id ?? null,
      session_id: body.session_id ?? null,
      page_key: body.page_key ?? null,
      path: body.path ?? null,
      ip: ip || null,
      user_agent: userAgent || null,
      referrer: body.referrer ?? null,
      country: body.country ?? null,
      event: body.event ?? 'view',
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
