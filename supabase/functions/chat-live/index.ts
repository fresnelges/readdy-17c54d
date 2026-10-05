// ─────────────────────────────────────────────────────────────
// Chat Live — assistant IA du site public d'un marchand.
// Public (verify_jwt:false) car utilisé par des visiteurs anonymes.
// Le visiteur peut : poser des questions sur la boutique, découvrir
// des produits (renvoyés pour affichage en cartes) et être guidé vers
// le panier / la commande (gérés côté client par le panier Zifek).
// ─────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface Msg { role: string; content: string; }

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const body = await req.json();
    const boutiqueId = Number(body?.boutiqueId) || null;
    const agentName: string = (body?.agentName || 'Assistant').toString();
    const sessionId: string = (body?.sessionId || '').toString().slice(0, 80);
    const page: string = (body?.page || '').toString().slice(0, 120);
    const rawMessages: Msg[] = Array.isArray(body?.messages) ? body.messages : [];

    if (!boutiqueId) {
      return new Response(JSON.stringify({ error: 'boutiqueId manquant' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data: cfg } = await supabase
      .from('zifek')
      .select('xai_api_key, openrouter_api_key, openai_api_key')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    let provider: { name: string; apiKey: string; endpoint: string; model: string } | null = null;
    if (cfg?.xai_api_key) provider = { name: 'xAI', apiKey: cfg.xai_api_key, endpoint: 'https://api.x.ai/v1/chat/completions', model: 'grok-4.6' };
    else if (cfg?.openrouter_api_key) provider = { name: 'OpenRouter', apiKey: cfg.openrouter_api_key, endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini' };
    else if (cfg?.openai_api_key) provider = { name: 'OpenAI', apiKey: cfg.openai_api_key, endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' };

    if (!provider) {
      return new Response(JSON.stringify({ error: 'Aucune clé IA configurée.' }), {
        status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // Boutique + catalogue
    const { data: merchant } = await supabase
      .from('users')
      .select('id, nomcommerce, name, description, aboutus, monaie, telephone')
      .eq('id', boutiqueId)
      .maybeSingle();

    const { data: products } = await supabase
      .from('product_items')
      .select('id, name, description, price, discount_enabled, discount_price, stock, currency')
      .eq('idcommerce', boutiqueId)
      .eq('status', 'active')
      .limit(80);

    const currency = (merchant?.monaie as string) || 'MAD';
    const storeName = (merchant?.nomcommerce as string) || (merchant?.name as string) || 'la boutique';
    const catalog = (products || [])
      .map((p: Record<string, unknown>) => {
        const price = p.discount_enabled && p.discount_price != null ? p.discount_price : p.price;
        return `- [id:${p.id}] ${p.name} — ${price} ${currency} (stock: ${p.stock ?? 'n/a'})`;
      })
      .join('\n');

    const systemPrompt =
      `Tu es « ${agentName} », l'assistant commercial en direct de la boutique « ${storeName} ». ` +
      `Tu réponds en FRANÇAIS, de façon chaleureuse, concise et utile. Tu aides les visiteurs à découvrir les produits, leurs prix, la disponibilité et les informations de la boutique (contact, livraison, horaires si connus).\n\n` +
      `CATALOGUE (utilise EXACTEMENT ces ids) :\n${catalog || '(aucun produit en ligne pour le moment)'}\n\n` +
      `RÈGLES :\n` +
      `1. Quand tu recommandes, cites ou montres des produits concrets du catalogue, termine ta réponse par une ligne EXACTE au format : [[PRODUCTS:1,2,3]] avec uniquement les ids pertinents (max 4).\n` +
      `2. Le visiteur peut ajouter au panier depuis l'interface et demander un récapitulatif ; invite-le à utiliser le bouton panier si tu penses que c'est utile.\n` +
      `3. N'invente jamais de produit, de prix ou de disponibilité absents du catalogue.\n` +
      `4. Réponses courtes (2 à 5 phrases), pas de markdown complexe.`;

    const history = rawMessages
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
      .slice(-10)
      .map((m) => ({ role: m.role, content: String(m.content || '').slice(0, 2000) }));

    if (history.length === 0) history.push({ role: 'user', content: 'Bonjour' });

    const lastUser = [...rawMessages].reverse().find((m) => m && m.role === 'user')?.content || '';

    const startedAt = Date.now();
    const res = await fetch(provider.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` },
      body: JSON.stringify({
        model: provider.model,
        messages: [{ role: 'system', content: systemPrompt }, ...history],
        temperature: 0.6,
        max_tokens: 900,
      }),
    });

    if (!res.ok) {
      const t = await res.text();
      throw new Error(`${provider.name} ${res.status}: ${t.slice(0, 200)}`);
    }
    const data = await res.json();
    let reply: string = data?.choices?.[0]?.message?.content || "Je suis désolé, je n'ai pas pu répondre.";

    // Journalisation de l'usage IA (tokens, coût, utilisateur) pour le superadmin.
    try {
      const usage = data?.usage || {};
      await supabase.from('zifek_api_logs').insert({
        provider: provider.name,
        model: provider.model,
        endpoint: provider.endpoint,
        request_tokens: usage.prompt_tokens || usage.input_tokens || 0,
        response_tokens: usage.completion_tokens || usage.output_tokens || 0,
        duration_ms: Date.now() - startedAt,
        status: 'success',
        user_id: boutiqueId,
      });
    } catch (logErr) {
      console.error('[chat-live] usage log failed', logErr);
    }

    // Extraction des ids produits demandés à l'affichage
    const productIds: number[] = [];
    const match = reply.match(/\[\[PRODUCTS:([0-9,\s]+)\]\]/);
    if (match) {
      match[1].split(',').forEach((s) => {
        const n = parseInt(s.trim(), 10);
        if (!Number.isNaN(n)) productIds.push(n);
      });
      reply = reply.replace(match[0], '').trim();
    }

    // Journalise l'échange pour l'onglet « Conversations » du marchand.
    if (sessionId) {
      try {
        await supabase.from('chat_live_conversations').insert([
          { idcommerce: boutiqueId, session_id: sessionId, role: 'user', content: String(lastUser).slice(0, 4000), page },
          { idcommerce: boutiqueId, session_id: sessionId, role: 'assistant', content: reply, product_ids: productIds, page },
        ]);
      } catch (logErr) {
        console.error('[chat-live] log failed', logErr);
      }
    }

    return new Response(JSON.stringify({ reply, productIds: productIds.slice(0, 4), provider: provider.name }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    console.error('[chat-live]', message);
    return new Response(JSON.stringify({ error: message, reply: "Désolé, une erreur est survenue. Réessayez dans un instant." }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
