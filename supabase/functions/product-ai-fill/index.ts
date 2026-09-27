// ─────────────────────────────────────────────────────────────
// Remplissage IA d'un produit : analyse la/les image(s) du produit
// et propose nom, description et champs SEO prêts pour Google.
// Réutilise les clés IA configurées côté superadmin (table `zifek`).
// ─────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface Provider { name: string; apiKey: string; endpoint: string; model: string; }

function stripFences(text: string): string {
  let c = text.trim();
  const fence = c.match(/^```[a-zA-Z]*\s*\n?([\s\S]*?)\n?```$/);
  if (fence) c = fence[1].trim();
  return c.replace(/^```[a-zA-Z]*\s*\n?/, '').replace(/\n?```$/, '').trim();
}

function extractJson(text: string): Record<string, unknown> | null {
  const cleaned = stripFences(text);
  try { return JSON.parse(cleaned); } catch { /* continue */ }
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(cleaned.slice(start, end + 1)); } catch { /* ignore */ }
  }
  return null;
}

const SYSTEM_PROMPT =
  "Tu es un expert e-commerce et SEO spécialisé dans la rédaction de fiches produits. " +
  "Analyse la ou les images fournies (et le nom/catégorie indicatifs s'ils sont donnés) et rédige en FRANÇAIS une fiche produit complète, optimisée pour la conversion et le référencement Google. " +
  "Réponds UNIQUEMENT par un objet JSON valide, sans texte autour, avec EXACTEMENT ces clés : " +
  '"name" (nom produit court et vendeur, 60 caractères max), ' +
  '"short_description" (accroche courte de 1 phrase, 120 caractères max), ' +
  '"description" (description convaincante de 3 à 5 phrases décrivant le produit, ses matériaux, son usage et ses avantages), ' +
  '"category" (nom de la catégorie la plus probable, ex : "Vêtements", "Électronique", "Maison"…), ' +
  '"tags" (5 à 8 mots-clés courts séparés par des virgules), ' +
  '"price" (prix de vente conseillé en nombre entier, sans symbole ni devise — estimation réaliste du marché), ' +
  '"stock" (stock conseillé pour un lancement, nombre entier, ex : 20), ' +
  '"cost_price" (coût de revient estimé, nombre entier, généralement 45-60% du prix de vente), ' +
  '"seo_title" (balise title SEO, 55-60 caractères), ' +
  '"seo_description" (meta description SEO, 150-160 caractères, incitative au clic), ' +
  '"seo_keywords" (5 à 8 mots-clés SEO pertinents séparés par des virgules).';

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const payload = await req.json();
    const images: string[] = Array.isArray(payload?.images) ? payload.images.filter((u: unknown) => typeof u === 'string' && u) : [];
    const name: string = (payload?.name || '').toString();
    const category: string = (payload?.category || '').toString();
    const currency: string = (payload?.currency || '').toString();

    if (images.length === 0 && !name.trim()) {
      return new Response(JSON.stringify({ error: "Ajoutez d'abord une image du produit (ou un nom)." }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: config } = await supabase
      .from('zifek')
      .select('xai_api_key, openrouter_api_key, openai_api_key, ollama_endpoint, ollama_api_key')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    let provider: Provider | null = null;
    if (config?.xai_api_key) {
      provider = { name: 'xAI', apiKey: config.xai_api_key, endpoint: 'https://api.x.ai/v1/chat/completions', model: 'grok-4.6' };
    } else if (config?.openrouter_api_key) {
      provider = { name: 'OpenRouter', apiKey: config.openrouter_api_key, endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini' };
    } else if (config?.openai_api_key) {
      provider = { name: 'OpenAI', apiKey: config.openai_api_key, endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' };
    }

    if (!provider) {
      return new Response(JSON.stringify({ error: "Aucune clé IA configurée. Ajoutez une clé xAI (Grok) dans les paramètres." }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const contextParts: string[] = [];
    if (name.trim()) contextParts.push(`Nom indicatif : ${name.trim()}`);
    if (category.trim()) contextParts.push(`Catégorie : ${category.trim()}`);
    if (currency.trim()) contextParts.push(`Devise : ${currency.trim()}`);
    const contextText = contextParts.length ? `\nContexte : ${contextParts.join(' | ')}` : '';

    const userContent: unknown[] = [
      { type: 'text', text: `Rédige la fiche produit à partir de ces images.${contextText}` },
    ];
    images.slice(0, 3).forEach((url) => {
      userContent.push({ type: 'image_url', image_url: { url } });
    });

    async function callWithImages(withImages: boolean): Promise<string> {
      const content = withImages ? userContent : `Rédige la fiche produit à partir de ces informations.${contextText}`;
      const res = await fetch(provider!.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider!.apiKey}` },
        body: JSON.stringify({
          model: provider!.model,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content },
          ],
          temperature: 0.6,
          max_tokens: 1500,
        }),
      });
      if (!res.ok) {
        const t = await res.text();
        throw new Error(`${provider!.name} ${res.status}: ${t.slice(0, 200)}`);
      }
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      if (!text) throw new Error('Réponse IA vide');
      return text as string;
    }

    let raw: string;
    try {
      raw = await callWithImages(images.length > 0);
    } catch (e) {
      // Repli sans images (ex : modèle sans vision)
      if (images.length > 0) raw = await callWithImages(false);
      else throw e;
    }

    const parsed = extractJson(raw) || {};
    const result = {
      name: (parsed.name as string) || name || '',
      short_description: (parsed.short_description as string) || '',
      description: (parsed.description as string) || '',
      category: (parsed.category as string) || '',
      tags: (parsed.tags as string) || '',
      price: parsed.price != null ? String(parsed.price) : '',
      stock: parsed.stock != null ? String(parsed.stock) : '',
      cost_price: parsed.cost_price != null ? String(parsed.cost_price) : '',
      seo_title: (parsed.seo_title as string) || '',
      seo_description: (parsed.seo_description as string) || '',
      seo_keywords: (parsed.seo_keywords as string) || '',
    };

    return new Response(JSON.stringify({ result, provider: provider.name }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    console.error('[product-ai-fill]', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
