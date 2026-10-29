import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

// API runtime des applications validées.
// Expose uniquement du contenu publié (aucune donnée privée, aucune écriture).
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'GET') return json({ error: 'method_not_allowed' }, 405);

  const url = new URL(req.url);
  const slug = (url.searchParams.get('app') || '').trim();
  if (!slug) return json({ error: 'missing_app', message: 'Paramètre ?app=<slug> requis.' }, 400);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!supabaseUrl || !anonKey) return json({ error: 'runtime_not_configured' }, 500);

  const supabase = createClient(supabaseUrl, anonKey);

  const { data: app, error: appError } = await supabase
    .from('appstore')
    .select('id, nom, description, image, nompage, active, published_version_id')
    .eq('nompage', slug)
    .maybeSingle();

  if (appError) return json({ error: 'read_failed', message: appError.message }, 500);
  if (!app) return json({ error: 'app_not_found' }, 404);
  if (Number(app.active) !== 1) return json({ error: 'app_not_published' }, 403);

  if (app.published_version_id) {
    const { data: version } = await supabase
      .from('app_versions')
      .select('snapshot, version_number, published_at')
      .eq('id', app.published_version_id)
      .maybeSingle();
    if (!version?.snapshot) return json({ error: 'published_version_missing' }, 404);
    return json({
      app: { id: app.id, name: app.nom, description: app.description, image: app.image, slug: app.nompage },
      version: { number: version.version_number, publishedAt: version.published_at },
      content: version.snapshot,
    });
  }

  const { data: pages } = await supabase
    .from('app_pages')
    .select('id, title, slug, icon, position, visibility')
    .eq('app_id', app.id)
    .eq('visibility', 'visible')
    .order('position', { ascending: true });

  const pageIds = (pages || []).map((page) => page.id);
  const blocks = pageIds.length
    ? (await supabase
        .from('app_blocks')
        .select('page_id, type, content, position')
        .in('page_id', pageIds)
        .order('position', { ascending: true })).data || []
    : [];

  return json({
    app: { id: app.id, name: app.nom, description: app.description, image: app.image, slug: app.nompage },
    version: null,
    content: {
      pages: (pages || []).map((page) => ({
        ...page,
        blocks: blocks.filter((block) => block.page_id === page.id),
      })),
    },
  });
});
