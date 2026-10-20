// ─────────────────────────────────────────────────────────────
// Chat Live — assistant IA du site public d'un marchand.
// Public (verify_jwt:false) car utilisé par des visiteurs anonymes.
// Le visiteur peut : poser des questions sur la boutique, découvrir
// des produits (renvoyés pour affichage en cartes) et être guidé vers
// le panier / la commande (gérés côté client par le panier Zifek).
//
// Modes :
//   • défaut      → réponse de l'assistant (JSON ou flux SSE si stream:true)
//   • mode:'claim' → rattache les conversations anonymes d'un visiteur
//                    (par identifiant de visiteur OU adresse IP) au compte
//                    qu'il vient de créer / connecter.
//
// Chaque échange est persisté avec l'identité du visiteur (visitor_id,
// visitor_ip, visitor_user_id) pour survivre au rafraîchissement.
// ─────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface Msg { role: string; content: string; }

const PRODUCT_RE = /\[\[PRODUCTS:\s*([0-9,\s]*)\s*\]\]/g;
const PARTIAL_RE = /^\[\[(?:P(?:R(?:O(?:D(?:U(?:C(?:T(?:S(?::?[0-9,\s]*)?)?)?)?)?)?)?)?)?$/;

function jsonResponse(obj: unknown, status = 200): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** Adresse IP du visiteur, telle que vue par la passerelle. */
function getClientIp(req: Request): string | null {
  const h = req.headers;
  const fwd = (h.get('x-forwarded-for') || '').split(',')[0].trim();
  const ip = h.get('cf-connecting-ip') || h.get('x-real-ip') || fwd || '';
  return ip ? ip.slice(0, 64) : null;
}

function extractIds(raw: string): number[] {
  const out: number[] = [];
  const re = /\[\[PRODUCTS:\s*([0-9,\s]*)\s*\]\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    m[1].split(',').forEach((s) => {
      const n = parseInt(s.trim(), 10);
      if (!Number.isNaN(n)) out.push(n);
    });
  }
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const body = await req.json();
    const boutiqueId = Number(body?.boutiqueId) || null;
    const mode: string = (body?.mode || '').toString();
    const agentName: string = (body?.agentName || 'Assistant').toString();
    const visitorId: string = (body?.visitorId || '').toString().slice(0, 80);
    const rawVisitorUser = body?.visitorUserId;
    const visitorUserId = Number.isFinite(Number(rawVisitorUser)) && Number(rawVisitorUser) > 0
      ? Number(rawVisitorUser)
      : null;
    const visitorIp = getClientIp(req);
    const sessionId: string = ((body?.sessionId || visitorId || '').toString()).slice(0, 80);
    const page: string = (body?.page || '').toString().slice(0, 120);
    const wantStream = body?.stream === true;
    const rawMessages: Msg[] = Array.isArray(body?.messages) ? body.messages : [];

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    // ── Mode « claim » : rattache les conversations anonymes au compte ──
    if (mode === 'claim') {
      if (!boutiqueId || !visitorUserId) return jsonResponse({ claimed: 0 });
      const conds: string[] = [];
      if (visitorId) conds.push(`visitor_id.eq.${visitorId}`);
      if (visitorIp) conds.push(`visitor_ip.eq.${visitorIp}`);
      if (conds.length === 0) return jsonResponse({ claimed: 0 });
      try {
        const { data } = await supabase
          .from('chat_live_conversations')
          .update({ visitor_user_id: visitorUserId })
          .eq('idcommerce', boutiqueId)
          .is('visitor_user_id', null)
          .or(conds.join(','))
          .select('id');
        return jsonResponse({ claimed: data?.length || 0 });
      } catch {
        return jsonResponse({ claimed: 0 });
      }
    }

    if (!boutiqueId) return jsonResponse({ error: 'boutiqueId manquant' }, 400);

    const { data: cfg } = await supabase
      .from('zifek')
      .select('xai_api_key, openrouter_api_key, openai_api_key, active_ai_provider')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    type ChatProvider = { name: string; apiKey: string; endpoint: string; model: string };
    const buildChatProvider = (id: string): ChatProvider | null => {
      if (id === 'xai' && cfg?.xai_api_key) return { name: 'xAI', apiKey: cfg.xai_api_key, endpoint: 'https://api.x.ai/v1/chat/completions', model: 'grok-4.6' };
      if (id === 'openrouter' && cfg?.openrouter_api_key) return { name: 'OpenRouter', apiKey: cfg.openrouter_api_key, endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini' };
      if (id === 'openai' && cfg?.openai_api_key) return { name: 'OpenAI', apiKey: cfg.openai_api_key, endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' };
      return null;
    };

    // 🔑 Fournisseur ACTIVÉ par le SuperAdmin en premier, puis secours.
    let provider: ChatProvider | null = null;
    const preferredLiveAi = String(cfg?.active_ai_provider || 'xai').trim() || 'xai';
    for (const id of [preferredLiveAi, 'xai', 'openrouter', 'openai']) {
      provider = buildChatProvider(id);
      if (provider) break;
    }

    if (!provider) return jsonResponse({ error: 'Aucune clé IA configurée.' }, 400);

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

    // Persiste un échange (message visiteur + réponse assistant).
    const persistExchange = async (assistantReply: string, productIds: number[]) => {
      if (!sessionId && !visitorId) return;
      try {
        await supabase.from('chat_live_conversations').insert([
          {
            idcommerce: boutiqueId,
            session_id: sessionId || visitorId,
            role: 'user',
            content: String(lastUser).slice(0, 4000),
            page,
            visitor_id: visitorId || null,
            visitor_ip: visitorIp,
            visitor_user_id: visitorUserId,
          },
          {
            idcommerce: boutiqueId,
            session_id: sessionId || visitorId,
            role: 'assistant',
            content: assistantReply,
            product_ids: productIds,
            page,
            visitor_id: visitorId || null,
            visitor_ip: visitorIp,
            visitor_user_id: visitorUserId,
          },
        ]);
      } catch (logErr) {
        console.error('[chat-live] persist failed', logErr);
      }
    };

    // Rattache automatiquement les conversations anonymes si le visiteur est connecté.
    const autoClaim = async () => {
      if (!visitorUserId || (!visitorId && !visitorIp)) return;
      const conds: string[] = [];
      if (visitorId) conds.push(`visitor_id.eq.${visitorId}`);
      if (visitorIp) conds.push(`visitor_ip.eq.${visitorIp}`);
      if (conds.length === 0) return;
      try {
        await supabase
          .from('chat_live_conversations')
          .update({ visitor_user_id: visitorUserId })
          .eq('idcommerce', boutiqueId)
          .is('visitor_user_id', null)
          .or(conds.join(','));
      } catch { /* silencieux */ }
    };

    const startedAt = Date.now();

    // ── Mode non-streaming (repli / compatibilité) ──
    if (!wantStream) {
      const res = await fetch(provider.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` },
        body: JSON.stringify({
          model: provider.model,
          messages: [{ role: 'system', content: systemPrompt }, ...history],
          temperature: 0.6,
          max_tokens: 700,
        }),
      });

      if (!res.ok) {
        const t = await res.text();
        throw new Error(`${provider.name} ${res.status}: ${t.slice(0, 200)}`);
      }
      const data = await res.json();
      let reply: string = data?.choices?.[0]?.message?.content || "Je suis désolé, je n'ai pas pu répondre.";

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

      const productIds = extractIds(reply).slice(0, 4);
      reply = reply.replace(PRODUCT_RE, '').replace(/\[\[.*$/s, '').trim();

      await autoClaim();
      await persistExchange(reply, productIds);

      return jsonResponse({ reply, productIds, provider: provider.name });
    }

    // ── Mode streaming (SSE) : la réponse s'affiche au fil de l'eau ──
    const upstream = await fetch(provider.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` },
      body: JSON.stringify({
        model: provider.model,
        messages: [{ role: 'system', content: systemPrompt }, ...history],
        temperature: 0.6,
        max_tokens: 700,
        stream: true,
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const t = upstream.ok ? 'no body' : await upstream.text();
      throw new Error(`${provider.name} ${upstream.status}: ${String(t).slice(0, 200)}`);
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    let full = '';
    let pending = '';
    const collectedIds: number[] = [];

    const stream = new ReadableStream({
      async start(controller) {
        const emit = (obj: unknown) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        try {
          const reader = upstream.body!.getReader();
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n');
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;
              const ds = trimmed.slice(5).trim();
              if (!ds || ds === '[DONE]') continue;
              let parsed: { choices?: { delta?: { content?: string } }[] } | null = null;
              try { parsed = JSON.parse(ds); } catch { continue; }
              const delta = parsed?.choices?.[0]?.delta?.content || '';
              if (!delta) continue;
              full += delta;
              pending += delta;

              // Retire les marqueurs produits complets.
              pending = pending.replace(PRODUCT_RE, (_m, ids: string) => {
                ids.split(',').forEach((s) => {
                  const n = parseInt(s.trim(), 10);
                  if (!Number.isNaN(n)) collectedIds.push(n);
                });
                return '';
              });

              // Retient un éventuel début de marqueur en fin de flux.
              // On cherche le DÉBUT « [[ » du marqueur : un marqueur coupé
              // entre deux paquets n'était sinon jamais reconnu, donc les
              // produits recommandés ne s'affichaient plus côté visiteur.
              let hold = '';
              const openIdx = pending.lastIndexOf('[[');
              if (openIdx >= 0) {
                const tail = pending.slice(openIdx);
                if (tail === '[[' || PARTIAL_RE.test(tail)) {
                  hold = tail;
                  pending = pending.slice(0, openIdx);
                }
              }
              if (pending) emit({ delta: pending });
              pending = hold;
            }
          }

          const cleanReply = full.replace(PRODUCT_RE, '').replace(/\[\[.*$/s, '').trim();
          // Source de vérité : on re-parse le texte complet accumulé, robuste
          // même si le marqueur [[PRODUCTS:…]] a été coupé entre plusieurs
          // paquets du flux.
          const productIds = Array.from(new Set([...collectedIds, ...extractIds(full)])).slice(0, 4);

          await autoClaim();
          await persistExchange(cleanReply, productIds);

          try {
            await supabase.from('zifek_api_logs').insert({
              provider: provider.name,
              model: provider.model,
              endpoint: provider.endpoint,
              request_tokens: 0,
              response_tokens: 0,
              duration_ms: Date.now() - startedAt,
              status: 'success',
              user_id: boutiqueId,
            });
          } catch { /* silencieux */ }

          emit({ done: true, productIds, full: cleanReply });
        } catch (err) {
          emit({ error: err instanceof Error ? err.message : 'Erreur inconnue' });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    console.error('[chat-live]', message);
    return jsonResponse({ error: message, reply: "Désolé, une erreur est survenue. Réessayez dans un instant." });
  }
});
