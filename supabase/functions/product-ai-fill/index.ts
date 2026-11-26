import { createClient } from 'jsr:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface Provider {
  id: string;
  name: string;
  apiKey: string;
  endpoint: string;
  models: string[];
  supportsVision: boolean;
}

// Budget aligné sur la latence réelle des modèles de raisonnement (30 à 45 s).
// Un délai trop court renvoyait « icône IA en erreur » alors que la clé était bonne.
const PER_CALL_TIMEOUT_MS = 46000;
const TOTAL_DEADLINE_MS = 52000;
const MAX_IMAGES = 2;
const MAX_OUTPUT_TOKENS = 900;

const LABELS: Record<string, string> = {
  xai: 'xAI (Grok)',
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
  ollama_cloud: 'Ollama Cloud',
  ollama_local: 'Ollama (Local)',
};

async function logAiUsage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  provider: Provider,
  model: string,
  usage: { prompt_tokens?: number; completion_tokens?: number } | undefined,
  durationMs: number,
  userId: number | null,
  status: string,
): Promise<void> {
  try {
    await supabase.from('zifek_api_logs').insert({
      provider: provider.id,
      model,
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

function isUnknownModel(status: number, raw: string): boolean {
  if (status === 404) return true;
  return /model/i.test(raw) && /(not found|does not exist|unknown|invalid)/i.test(raw);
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

function isUsableResult(r: ParsedResult | null): boolean {
  if (!r || typeof r !== 'object') return false;
  const name = typeof r.name === 'string' ? r.name.trim() : '';
  const desc = typeof r.description === 'string' ? r.description.trim() : '';
  const seo = typeof r.seo_title === 'string' ? r.seo_title.trim() : '';
  if (name.length < 2 && desc.length < 20 && seo.length < 5) return false;
  const blob = `${name} ${desc} ${seo}`.toLowerCase();
  return !/(aucune image|pas d'image|impossible de rédiger|missing image|no image)/i.test(blob);
}

/**
 * Un SEUL fournisseur : celui activé dans SuperAdmin → Paramètres.
 * Aucune clé d'un autre fournisseur n'est utilisée, même en secours.
 */
function buildActiveProvider(// eslint-disable-next-line @typescript-eslint/no-explicit-any
  config: Record<string, any>,
): { provider: Provider | null; error: string | null } {
  const activeId = String(config.active_ai_provider || 'xai').trim() || 'xai';
  const label = LABELS[activeId] || activeId;

  if (activeId === 'ollama_local') {
    return {
      provider: null,
      error:
        "Le fournisseur actif est Ollama (Local) sur http://localhost:11434 : un serveur local n'est pas joignable depuis la plateforme. " +
        'Choisissez xAI, OpenAI, OpenRouter ou Ollama Cloud dans SuperAdmin → Paramètres.',
    };
  }

  if (activeId === 'ollama_cloud') {
    const key = String(config.ollama_cloud_api_key || '').trim();
    if (!key) {
      return { provider: null, error: "Ollama Cloud est actif mais aucune clé n'est enregistrée dans SuperAdmin → Paramètres." };
    }
    return {
      error: null,
      provider: {
        id: 'ollama_cloud',
        name: 'Ollama Cloud',
        apiKey: key,
        endpoint: 'https://ollama.com/api/chat',
        models: [String(config.ollama_cloud_model || 'gpt-oss:20b').trim() || 'gpt-oss:20b'],
        supportsVision: false,
      },
    };
  }

  const map: Record<string, { key: string; endpoint: string; models: string[]; vision: boolean }> = {
    xai: {
      key: String(config.xai_api_key || '').trim(),
      endpoint: 'https://api.x.ai/v1/chat/completions',
      models: ['grok-4.6-fast', 'grok-4.1-fast', 'grok-4.6'],
      vision: true,
    },
    openai: {
      key: String(config.openai_api_key || '').trim(),
      endpoint: 'https://api.openai.com/v1/chat/completions',
      models: ['gpt-4o-mini'],
      vision: true,
    },
    openrouter: {
      key: String(config.openrouter_api_key || '').trim(),
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      models: ['openai/gpt-4o-mini'],
      vision: true,
    },
  };

  const entry = map[activeId];
  if (!entry) return { provider: null, error: `Fournisseur IA « ${label} » inconnu.` };
  if (!entry.key) {
    return { provider: null, error: `${label} est le fournisseur actif mais aucune clé API n'est enregistrée dans SuperAdmin → Paramètres.` };
  }

  return {
    error: null,
    provider: {
      id: activeId,
      name: label,
      apiKey: entry.key,
      endpoint: entry.endpoint,
      models: entry.models,
      supportsVision: entry.vision,
    },
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const payload = await req.json();
    const rawImages: string[] = Array.isArray(payload?.images)
      ? payload.images.filter((u: unknown) => typeof u === 'string' && u)
      : [];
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
      .select('xai_api_key, openrouter_api_key, openai_api_key, ollama_cloud_api_key, ollama_cloud_model, active_ai_provider')
      .order('id', { ascending: true })
      .limit(1);
    if (configError) console.error('[product-ai-fill] config error', configError.message);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const config: any = Array.isArray(configRows) ? configRows[0] ?? null : null;

    const { provider, error: providerError } = buildActiveProvider(config || {});
    if (!provider) {
      return new Response(JSON.stringify({ error: providerError || 'Aucune API IA utilisable.' }), {
        status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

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
      model: string,
      content: unknown,
    ): Promise<{ text: string; usage?: { prompt_tokens?: number; completion_tokens?: number } }> {
      const remaining = deadline - Date.now();
      if (remaining <= 3000) throw new Error('__DEADLINE__');
      const timeoutMs = Math.min(PER_CALL_TIMEOUT_MS, remaining);
      const startedAt = Date.now();

      const body = provider!.id === 'ollama_cloud'
        ? {
          model,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: typeof content === 'string' ? content : `Rédige la fiche produit.${contextText}` },
          ],
          stream: false,
        }
        : {
          model,
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content },
          ],
          temperature: 0.5,
          max_tokens: MAX_OUTPUT_TOKENS,
        };

      const res = await fetchWithTimeout(provider!.endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${provider!.apiKey}`,
          ...(provider!.id === 'openrouter'
            ? { 'HTTP-Referer': 'https://zifek.fr', 'X-Title': 'Zifek Product AI' }
            : {}),
        },
        body: JSON.stringify(body),
      }, timeoutMs);

      if (!res.ok) {
        const t = await res.text();
        throw new Error(`${provider!.name} ${res.status}: ${t.slice(0, 300)}`);
      }
      const data = await res.json();
      const text = data?.choices?.[0]?.message?.content || data?.message?.content;
      if (!text) throw new Error('Réponse IA vide');
      await logAiUsage(supabase, provider!, model, data?.usage, Date.now() - startedAt, callerUserId, 'success');
      return { text: text as string, usage: data?.usage };
    }

    // Stratégies : image inline (octets garantis) puis lien hébergé, puis texte.
    const strategies: { label: string; content: unknown }[] = [];
    const visionImages = inlineImages.length > 0 ? inlineImages : images;
    if (visionImages.length > 0 && provider.supportsVision) {
      strategies.push({
        label: inlineImages.length > 0 ? 'inline' : 'url',
        content: buildVisionContent(visionImages),
      });
    }
    if (hasContext) {
      strategies.push({ label: 'text', content: `Rédige la fiche produit à partir de ces informations.${contextText}` });
    }

    let parsed: ParsedResult | null = null;
    let usedModel = '';
    let lastError = '';

    for (const strategy of strategies) {
      if (parsed) break;
      for (const model of provider.models) {
        if (Date.now() >= deadline - 3000) { lastError = 'timeout'; break; }
        try {
          const r = await callProvider(model, strategy.content);
          const candidate = extractJson(r.text) as ParsedResult | null;
          if (isUsableResult(candidate)) {
            parsed = candidate;
            usedModel = model;
            break;
          }
          lastError = 'réponse IA inexploitable';
          console.error('[product-ai-fill] unusable result', model, strategy.label, r.text.slice(0, 120));
          break;
        } catch (e) {
          const msg = e instanceof Error ? e.message : 'erreur fournisseur';
          if (msg === '__DEADLINE__') { lastError = 'timeout'; break; }
          // Modèle inconnu : on essaie le suivant du MÊME fournisseur.
          const statusMatch = msg.match(/\s(\d{3}):/);
          const status = statusMatch ? Number(statusMatch[1]) : 0;
          if (status && isUnknownModel(status, msg)) {
            console.error('[product-ai-fill] unknown model', model);
            lastError = msg;
            continue;
          }
          lastError = msg;
          console.error('[product-ai-fill] call failed', model, strategy.label, msg);
          break;
        }
      }
      if (lastError === 'timeout') break;
    }

    if (!parsed) {
      let friendly: string;
      if (/timeout|abort|deadline|timed out|__DEADLINE__/i.test(lastError)) {
        friendly = `${provider.name} met trop de temps à répondre. Réessayez dans un instant, ou activez un autre fournisseur dans SuperAdmin → Paramètres.`;
      } else if (/401|403/.test(lastError)) {
        friendly = `${provider.name} refuse la clé API. Vérifiez-la dans SuperAdmin → Paramètres.`;
      } else if (/429/.test(lastError)) {
        friendly = `${provider.name} limite temporairement les requêtes. Réessayez dans quelques instants.`;
      } else {
        friendly = `L'IA (${provider.name}) n'a pas réussi à analyser l'image. ${lastError.slice(0, 160)}`;
      }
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

    return new Response(JSON.stringify({ result, provider: provider.name, model: usedModel }), {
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
