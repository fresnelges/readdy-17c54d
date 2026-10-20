// ─────────────────────────────────────────────────────────────
// Design -> Page : convertit une maquette (image, dessin à la main,
// export Photoshop/Figma…) en HTML de page Zifek, via un modèle à
// vision (xAI / OpenRouter / OpenAI déjà configurés dans `zifek`).
// ─────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const body = await req.json();
    const imageUrl: string = (body?.imageUrl || '').toString();
    const instructions: string = (body?.instructions || '').toString().slice(0, 1500);
    const pageTitle: string = (body?.pageTitle || '').toString().slice(0, 200);

    if (!imageUrl) return json({ error: 'imageUrl manquant' }, 400);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data: cfg } = await supabase
      .from('zifek')
      .select('xai_api_key, openrouter_api_key, openai_api_key, active_ai_provider')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    type DesignProvider = { name: string; apiKey: string; endpoint: string; model: string };
    const buildDesignProvider = (id: string): DesignProvider | null => {
      if (id === 'xai' && cfg?.xai_api_key) return { name: 'xAI', apiKey: cfg.xai_api_key, endpoint: 'https://api.x.ai/v1/chat/completions', model: 'grok-4.6' };
      if (id === 'openrouter' && cfg?.openrouter_api_key) return { name: 'OpenRouter', apiKey: cfg.openrouter_api_key, endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o' };
      if (id === 'openai' && cfg?.openai_api_key) return { name: 'OpenAI', apiKey: cfg.openai_api_key, endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o' };
      return null;
    };

    // 🔑 Fournisseur ACTIVÉ par le SuperAdmin en premier, puis secours.
    let provider: DesignProvider | null = null;
    const preferredDesignAi = String(cfg?.active_ai_provider || 'xai').trim() || 'xai';
    for (const id of [preferredDesignAi, 'xai', 'openrouter', 'openai']) {
      provider = buildDesignProvider(id);
      if (provider) break;
    }

    if (!provider) return json({ error: 'Aucune clé IA configurée.' }, 400);

    const systemPrompt =
      'Tu es un intégrateur web expert Zifek. À partir d\'une IMAGE (maquette, dessin à la main, ' +
      'export Photoshop/Figma), tu reproduis la page en HTML fidèle à la disposition, aux textes et ' +
      'à la hiérarchie visuelle de l\'image.\n\n' +
      'RÈGLES :\n' +
      '1. Renvoie UNIQUEMENT du HTML (un fragment de <section>), sans <html>, <head>, <body>.\n' +
      '2. N\'utilise AUCUN style inline décoratif complexe ; utilise les classes de thème fournies : ' +
      '"section" pour chaque bloc vertical et "container" pour le conteneur centré. Ajoute des classes ' +
      'd\'espacement/typographie cohérentes (ex : grid, flex, gap) en restant sobre.\n' +
      '3. Reprends fidèlement les TEXTES visibles dans l\'image.\n' +
      '4. Utilise les balises Zifek quand c\'est pertinent : {{site_name}}, {{site_description}}, ' +
      '{{site_phone}}, {{site_email}}, {{products}}, {{contact_form}}, {{year}}.\n' +
      '5. Pas de JavaScript, pas de balise <script>.\n' +
      '6. Ne mets AUCUN commentaire, AUCUNE explication, AUCUN bloc markdown. Juste le HTML.';

    const userText = `Titre de la page : ${pageTitle || '(non précisé)'}.\n` +
      `Instructions supplémentaires du commerçant : ${instructions || '(aucune)'}.\n` +
      'Reproduis fidèlement ce design en HTML Zifek.';

    const res = await fetch(provider.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` },
      body: JSON.stringify({
        model: provider.model,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              { type: 'text', text: userText },
              { type: 'image_url', image_url: { url: imageUrl } },
            ],
          },
        ],
        temperature: 0.4,
        max_tokens: 2400,
      }),
    });

    if (!res.ok) {
      const t = await res.text();
      return json({ error: `${provider.name} ${res.status}: ${t.slice(0, 200)}` }, 200);
    }

    const data = await res.json();
    let html: string = data?.choices?.[0]?.message?.content || '';
    // Retire d'éventuelles clôtures markdown
    html = html.replace(/```html/gi, '').replace(/```/g, '').trim();

    return json({ html, provider: provider.name });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    console.error('[design-to-page]', message);
    return json({ error: message }, 200);
  }
});
