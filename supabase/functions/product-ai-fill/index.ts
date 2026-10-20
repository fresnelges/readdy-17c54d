import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface Provider { id: string; name: string; apiKey: string; endpoint: string; model: string; }

// Budget serré pour rester SOUS la limite de la passerelle : on préfère
// renvoyer un message clair plutôt que laisser la requête expirer (l'erreur
// opaque « Edge Function returned a non-2xx status code »).
const PER_CALL_TIMEOUT_MS = 24000;
const TOTAL_DEADLINE_MS = 44000;
const MAX_IMAGES = 2;

async function logAiUsage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  provider: Provider,
  usage: { prompt_tokens?: number; completion_tokens?: number } | undefined,
  durationMs: number,
  userId: number | null,
  status: string,
): Promise<void> {
  try {
    await supabase.from('zifek_api_logs').insert({
      provider: provider.id,
      model: provider.model,
      endpoint: provider.endpoint,
      request_tokens: usage?.prompt_tokens || 0,
      response_tokens: usage?.completion_tokens || 0,
      duration_ms: durationMs,
      status,
      user_id: userId,
    });
  } catch { /* best-effort */ }
}

function userIdFromAuth(req: Request): number | null {
  const auth = req.headers.get('authorization') || '';
  const token = auth.replace(/^Bearer\s+/i, '');
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    const n = Number(payload?.sub);
    return Number.isFinite(n) ? n : null;
  } catch { return null; }
}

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

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

const SYSTEM_PROMPT =
  "Tu es un expert e-commerce et SEO spécialisé dans la rédaction de fiches produits. " +
  "Analyse la ou les images fournies (et le nom/catégorie indicatifs s'ils sont donnés) et rédige en FRANÇAIS une fiche produit complète, optimisée pour la conversion et le référencement Google. " +
  "Il y a TOUJOURS une image : décris ce que tu vois (forme, matière, couleur, usage) pour en déduire le produit. " +
  "Ne refuse JAMAIS : si un détail est incertain, fais une estimation réaliste du marché. " +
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

interface ParsedResult {
  name?: string;
  short_description?: string;
  description?: string;
  category?: string;
  tags?: string;
  price?: unknown;
  stock?: unknown;
  cost_price?: unknown;
  seo_title?: string;
  seo_description?: string;
  seo_keywords?: string;
}

// Une réponse n'est VALIDE que si elle contient du vrai contenu produit.
// On refuse ainsi les refus/verbiage du modèle (ex. « aucune image transmise »).
function isUsableResult(r: ParsedResult | null): boolean {
  if (!r || typeof r !== 'object') return false;
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  const desc = typeof r.description === 'string' ? r.description.trim() : '';
  const seo = typeof r.seo_title === 'string' ? r.seo_title.trim() : '';
  if (name.length < 2 && desc.length < 20 && seo.length < 5) return false;
  const blob = `${name} ${desc} ${seo}`.toLowerCase();
  return !/(aucune image|pas d'image|impossible de rédiger|missing image|no image)/i.test(blob);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const payload = await req.json();
    const rawImages: string[] = Array.isArray(payload?.images)
      ? payload.images.filter((u: unknown) => typeof u === 'string' && u)
      : [];
    // Images transmises en base64 (data URL) : fiables car les octets voyagent
    // directement, sans dépendre de l'accessibilité publique d'un hébergement.
    const rawInline: string[] = Array.isArray(payload?.inlineImages)
      ? payload.inlineImages.filter((u: unknown) => typeof u === 'string' && u)
      : [];
    const images = rawImages.slice(0, MAX_IMAGES);
    const inlineImages = rawInline.slice(0, MAX_IMAGES);
    const name: string = (payload?.name || '').toString();
    const category: string = (payload?.category || '').toString();
    const currency: string = (payload?.currency || '').toString();

    if (images.length === 0 && inlineImages.length === 0 && !name.trim()) {
      return new Response(JSON.stringify({ error: "Ajoutez d'abord une image du produit (ou un nom)." }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: configRows, error: configError } = await supabase
      .from('zifek')
      .select('xai_api_key, openrouter_api_key, openai_api_key, active_ai_provider')
      .order('id', { ascending: true })
      .limit(1);
    if (configError) console.error('[product-ai-fill] config error', configError.message);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const config: any = Array.isArray(configRows) ? configRows[0] ?? null : null;

    const providers: Provider[] = [];
    if (config?.xai_api_key) {
      providers.push({ id: 'xai', name: 'xAI', apiKey: config.xai_api_key, endpoint: 'https://api.x.ai/v1/chat/completions', model: 'grok-4.6' });
    }
    if (config?.openrouter_api_key) {
      providers.push({ id: 'openrouter', name: 'OpenRouter', apiKey: config.openrouter_api_key, endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini' });
    }
    if (config?.openai_api_key) {
      providers.push({ id: 'openai', name: 'OpenAI', apiKey: config.openai_api_key, endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' });
    }

    if (providers.length === 0) {
      return new Response(JSON.stringify({ error: "Aucune clé IA configurée. Ajoutez une clé xAI (Grok) dans les paramètres." }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 🔑 Le fournisseur ACTIVÉ par le SuperAdmin passe en premier.
    const activeAiId = String(config?.active_ai_provider || 'xai').trim() || 'xai';
    providers.sort((a, b) => (a.id === activeAiId ? -1 : b.id === activeAiId ? 1 : 0));

    const contextParts: string[] = [];
    if (name.trim()) contextParts.push(`Nom indicatif : ${name.trim()}`);
    if (category.trim()) contextParts.push(`Catégorie : ${category.trim()}`);
    if (currency.trim()) contextParts.push(`Devise : ${currency.trim()}`);
    const contextText = contextParts.length ? `\nContexte : ${contextParts.join(' | ')}` : '';
    const hasContext = contextParts.length > 0;

    const deadline = Date.now() + TOTAL_DEADLINE_MS;
    const callerUserId = userIdFromAuth(req);

    function buildVisionContent(imgList: string[]): unknown[] {
      const parts: unknown[] = [
        { type: 'text', text: `Rédige la fiche produit à partir de ces images.${contextText}` },
      ];
      imgList.forEach((url) => parts.push({ type: 'image_url', image_url: { url } }));
      return parts;
    }

    async function callProvider(
      provider: Provider,
      content: unknown,
    ): Promise<{ text: string; usage?: { prompt_tokens?: number; completion_tokens?: number } }> {
      const remaining = deadline - Date.now();
      if (remaining <= 2000) throw new Error('__DEADLINE__');
      const timeoutMs = Math.min(PER_CALL_TIMEOUT_MS, remaining);
      const startedAt = Date.now();
      const res = await fetchWithTimeout(provider.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` },
        body: JSON.stringify({
          model: provider.model,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content },
          ],
          temperature: 0.6,
          max_tokens: 1000,
        }),
      }, timeoutMs);
      if (!res.ok) {
        const t = await res.text();
        throw new Error(`${provider.name} ${res.status}: ${t.slice(0, 200)}`);
      }
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content;
      if (!text) throw new Error('Réponse IA vide');
      await logAiUsage(supabase, provider, data?.usage, Date.now() - startedAt, callerUserId, 'success');
      return { text: text as string, usage: data?.usage };
    }

    // Stratégies d'envoi, de la plus fiable à la plus légère :
    // 1) base64 inline (octets garantis, le plus rapide), sinon lien hébergé,
    // 2) repli texte (uniquement si un nom/catégorie est fourni).
    // On évite d'enchaîner inline PUIS lien : sinon un premier appel lent
    // consomme tout le budget et empêche le repli d'aboutir.
    const strategies: { label: string; content: unknown }[] = [];
    const visionImages = inlineImages.length > 0 ? inlineImages : images;
    if (visionImages.length > 0) {
      strategies.push({
        label: inlineImages.length > 0 ? 'inline' : 'url',
        content: buildVisionContent(visionImages),
      });
    }
    if (hasContext) {
      strategies.push({ label: 'text', content: `Rédige la fiche produit à partir de ces informations.${contextText}` });
    }

    let parsed: ParsedResult | null = null;
    let usedProvider: Provider | null = null;
    let lastError = '';

    for (const provider of providers) {
      for (const strategy of strategies) {
        if (Date.now() >= deadline - 2000) { lastError = 'timeout'; break; }
        try {
          const r = await callProvider(provider, strategy.content);
          const candidate = extractJson(r.text) as ParsedResult | null;
          if (isUsableResult(candidate)) {
            parsed = candidate;
            usedProvider = provider;
            break;
          }
          lastError = 'réponse IA inexploitable';
          console.error('[product-ai-fill] unusable result', provider.id, strategy.label, r.text.slice(0, 120));
        } catch (e) {
          if (e instanceof Error && e.message === '__DEADLINE__') { lastError = 'timeout'; break; }
          lastError = e instanceof Error ? e.message : 'erreur fournisseur';
          console.error('[product-ai-fill] call failed', provider.id, strategy.label, lastError);
        }
      }
      if (parsed) break;
      if (lastError === 'timeout') break;
    }

    if (!parsed || !usedProvider) {
      const friendly = /abort|timeout|deadline|timed out/i.test(lastError)
        ? "Le service IA met trop de temps à répondre. Réessayez dans un instant."
        : "L'IA n'a pas réussi à analyser l'image. Vérifiez que la clé IA est configurée, puis réessayez.";
      return new Response(JSON.stringify({ error: friendly }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const r = parsed;
    const result = {
      name: (r.name as string) || name || '',
      short_description: (r.short_description as string) || '',
      description: (r.description as string) || '',
      category: (r.category as string) || '',
      tags: (r.tags as string) || '',
      price: r.price != null ? String(r.price) : '',
      stock: r.stock != null ? String(r.stock) : '',
      cost_price: r.cost_price != null ? String(r.cost_price) : '',
      seo_title: (r.seo_title as string) || '',
      seo_description: (r.seo_description as string) || '',
      seo_keywords: (r.seo_keywords as string) || '',
    };

    return new Response(JSON.stringify({ result, provider: usedProvider.name }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    console.error('[product-ai-fill]', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
