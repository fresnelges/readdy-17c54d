// @ts-nocheck
// ZIFEK — MOTEUR AGENTIQUE DU CHAT EXISTANT (/mon-compte/chat)
// Relie le chat existant à l'instance AnythingLLM de Zifek.

import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_MESSAGE_LEN = 4000;
const RATE_WINDOW_MS = 60000;
const RATE_MAX_PER_WINDOW = 20;
const hits = new Map();

function rateLimited(userId) {
  const now = Date.now();
  const key = String(userId);
  const list = (hits.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (list.length >= RATE_MAX_PER_WINDOW) {
    hits.set(key, list);
    return true;
  }
  list.push(now);
  hits.set(key, list);
  return false;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

function fail(status, code, message) {
  return json({ ok: false, status: "error", error: { code: code, message: message, status: status } }, status);
}

function str(v) {
  return typeof v === "string" ? v.trim() : "";
}

const TYPE_MAP = {
  product: "produit",
  service: "service",
  accommodation: "service",
  event: "service",
  business: "boutique",
  restaurant: "service",
  guide: "service",
  transport: "service",
  activity: "service",
  annonce: "service",
};

async function readJson(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

async function fetchMedia(coreBase, type, id) {
  const empty = { images: [], videos: [] };
  try {
    const url = coreBase + "?route=media&resource_type=" + encodeURIComponent(type)
      + "&resource_id=" + encodeURIComponent(String(id)) + "&limit=24&offset=0";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    let res;
    try {
      res = await fetch(url, { signal: controller.signal, headers: { accept: "application/json" } });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) return empty;
    const payload = await res.json();
    const data = (payload && payload.data) || {};
    const media = data.media || {};
    const images = Array.isArray(media.images) ? media.images : [];
    const videos = Array.isArray(media.videos) ? media.videos : [];
    return {
      images: images.map((m) => (typeof m === "string" ? m : str(m && m.url))).filter(Boolean),
      videos: videos
        .map((m) => {
          const rec = m || {};
          const u = str(rec.url);
          if (!u) return null;
          return { url: u, thumbnail_url: str(rec.thumbnail_url) || null };
        })
        .filter(Boolean),
    };
  } catch {
    return empty;
  }
}

function toCard(r, media) {
  const type = TYPE_MAP[String(r.resource_type)] || "service";
  const imageList = media.images.length > 0
    ? media.images
    : ((r.media && Array.isArray(r.media.preview)) ? r.media.preview.filter(Boolean) : []);
  const cover = r.cover_image || imageList[0] || null;
  const price = typeof r.price === "number" && Number.isFinite(r.price) && r.price > 0 ? r.price : null;
  return {
    type: type,
    id: Number(r.resource_id) || 0,
    name: r.title || "Ressource",
    description: r.description || undefined,
    price: price === null ? undefined : price,
    currency: r.currency || null,
    image: cover || undefined,
    media: imageList.length > 0 ? imageList : undefined,
    videos: media.videos.length > 0 ? media.videos : undefined,
    ville: r.city || undefined,
    category: r.category || undefined,
    source: "classique",
    href: r.zifek_url || undefined,
    availability_checked: r.availability_checked === true,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return fail(500, "backend_not_configured", "Le backend Zifek n'est pas configuré.");
    }

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
      return fail(401, "auth_required", "Vous devez être connecté pour utiliser l'assistant.");
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const authResult = await authClient.auth.getUser(token);
    const userData = authResult.data;
    if (authResult.error || !userData || !userData.user || !userData.user.email) {
      return fail(401, "invalid_session", "Session expirée ou invalide. Reconnectez-vous.");
    }
    const email = String(userData.user.email).trim().toLowerCase();

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const { data: zifekUser } = await admin
      .from("users")
      .select("id, name, user_name, email, Ville, Pays, monaie, active")
      .ilike("email", email)
      .eq("active", 1)
      .maybeSingle();

    if (!zifekUser || !zifekUser.id) {
      return fail(403, "zifek_account_required", "Aucun compte Zifek actif n'est associé à cette session.");
    }
    const userId = Number(zifekUser.id);
    const userName = str(zifekUser.name) || str(zifekUser.user_name) || "Client";
    const userCity = str(zifekUser.Ville);
    const userCountry = str(zifekUser.Pays);

    const body = await readJson(req);
    const message = str(body.message);
    const reset = body.reset === true;

    if (body.userId !== undefined && body.userId !== null) {
      const claimed = Number(body.userId);
      if (!Number.isFinite(claimed) || claimed !== userId) {
        return fail(403, "identity_mismatch", "L'identité ne peut pas être fournie par le client.");
      }
    }

    if (!message) {
      return fail(400, "message_required", "Le message est vide.");
    }
    if (message.length > MAX_MESSAGE_LEN) {
      return fail(413, "message_too_long", "Le message dépasse " + MAX_MESSAGE_LEN + " caractères.");
    }
    if (rateLimited(userId)) {
      return fail(429, "rate_limited", "Trop de messages en peu de temps. Patientez une minute.");
    }

    let convId = null;
    const { data: existingConv } = await admin
      .from("core_conversations")
      .select("id")
      .eq("entity_type", "ai_client")
      .eq("entity_id", String(userId))
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (existingConv && existingConv.id) {
      convId = Number(existingConv.id);
    } else {
      const nowIso = new Date().toISOString();
      const { data: created } = await admin
        .from("core_conversations")
        .insert({
          channel: "ai_chat",
          subject: "Assistant IA Zifek",
          entity_type: "ai_client",
          entity_id: String(userId),
          status: "open",
          unread_count: 0,
          last_message_at: nowIso,
          metadata: { client_user_id: userId, engine: "anythingllm" },
        })
        .select("id")
        .maybeSingle();
      convId = created && created.id ? Number(created.id) : null;
    }
    if (!convId) {
      return fail(500, "conversation_unavailable", "Impossible d'ouvrir la conversation.");
    }

    const { data: mapping } = await admin
      .from("core_ai_conversations")
      .select("id, conversation_key")
      .eq("user_id", userId)
      .eq("channel", "anythingllm")
      .eq("metadata->>zifek_conversation_id", String(convId))
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let sessionId = reset ? "" : str(mapping && mapping.conversation_key);
    if (!sessionId) {
      sessionId = crypto.randomUUID();
      await admin.from("core_ai_conversations").insert({
        user_id: userId,
        channel: "anythingllm",
        agent: str(Deno.env.get("ANYTHINGLLM_WORKSPACE_SLUG")) || "zifek-core",
        conversation_key: sessionId,
        metadata: { zifek_conversation_id: convId, created_via: "zifek-agent-chat" },
      });
    }

    const baseUrlRaw = str(Deno.env.get("ANYTHINGLLM_BASE_URL"));
    const apiKey = str(Deno.env.get("ANYTHINGLLM_API_KEY"));
    const workspace = str(Deno.env.get("ANYTHINGLLM_WORKSPACE_SLUG"));

    if (!baseUrlRaw || !apiKey || !workspace) {
      return fail(503, "engine_not_configured", "Le moteur AnythingLLM n'est pas encore configuré.");
    }
    const baseUrl = baseUrlRaw.replace(/\/+$/, "");

    const prefixEnv = Deno.env.get("ANYTHINGLLM_AGENT_PREFIX");
    const agentPrefix = prefixEnv === undefined ? "@agent " : (prefixEnv === "off" ? "" : prefixEnv);
    const outbound = message.indexOf("@agent") === 0 ? message : agentPrefix + message;

    const llmUrl = baseUrl + "/api/v1/workspace/" + encodeURIComponent(workspace) + "/chat";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    let llmRes;
    try {
      llmRes = await fetch(llmUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          accept: "application/json",
          Authorization: "Bearer " + apiKey,
        },
        body: JSON.stringify({
          message: outbound,
          mode: "chat",
          sessionId: sessionId,
          reset: false,
        }),
        signal: controller.signal,
      });
    } catch (e) {
      const detail = e instanceof Error ? e.message : "délai dépassé";
      return fail(504, "engine_timeout", "Le moteur IA n'a pas répondu à temps (" + detail + ").");
    } finally {
      clearTimeout(timer);
    }

    if (!llmRes.ok) {
      return fail(502, "engine_error", "Le moteur IA a répondu par une erreur (" + llmRes.status + ").");
    }

    let llmPayload = {};
    try {
      llmPayload = await llmRes.json();
    } catch {
      llmPayload = {};
    }
    const llmData = llmPayload.data || {};
    const replyText = str(llmPayload.textResponse)
      || str(llmPayload.text)
      || str(llmPayload.message)
      || str(llmPayload.response)
      || str(llmData.textResponse);

    if (!replyText) {
      return fail(502, "empty_response", "Le moteur IA n'a renvoyé aucun texte exploitable.");
    }

    let resources = [];
    let mediaSummary = { image_count: 0, video_count: 0, resources_with_media: 0 };
    try {
      const coreBase = supabaseUrl.replace(/\/+$/, "") + "/functions/v1/zifek-core-api";
      const q = [message, userCity].filter(Boolean).join(" ").slice(0, 200);
      const searchUrl = coreBase + "?route=resources&query=" + encodeURIComponent(q) + "&limit=8&offset=0";
      const c2 = new AbortController();
      const t2 = setTimeout(() => c2.abort(), 8000);
      let coreRes = null;
      try {
        coreRes = await fetch(searchUrl, { signal: c2.signal, headers: { accept: "application/json" } });
      } finally {
        clearTimeout(t2);
      }
      if (coreRes && coreRes.ok) {
        const corePayload = await coreRes.json();
        const data = corePayload.data || {};
        const list = Array.isArray(data.resources) ? data.resources : [];
        const limited = list.slice(0, 6);
        const mediaList = await Promise.all(
          limited.map((r) => {
            const id = Number(r.resource_id);
            if (!id) return Promise.resolve({ images: [], videos: [] });
            return fetchMedia(coreBase, String(r.resource_type), id);
          }),
        );
        resources = limited.map((r, i) => toCard(r, mediaList[i]));
        mediaSummary = {
          image_count: mediaList.reduce((s, m) => s + m.images.length, 0),
          video_count: mediaList.reduce((s, m) => s + m.videos.length, 0),
          resources_with_media: mediaList.filter((m) => m.images.length > 0 || m.videos.length > 0).length,
        };
      }
    } catch {
      resources = [];
    }

    const nowIso = new Date().toISOString();
    const persist = (async () => {
      try {
        await admin.from("core_conversation_messages").insert([
          {
            conversation_id: convId,
            direction: "inbound",
            channel: "ai_chat",
            author_type: "customer",
            author_user_id: userId,
            author_name: userName,
            body: message.slice(0, 4000),
            attachments: [],
            is_internal: false,
          },
          {
            conversation_id: convId,
            direction: "outbound",
            channel: "ai_chat",
            author_type: "ai",
            author_user_id: null,
            author_name: "Assistant IA Zifek",
            body: replyText.slice(0, 8000),
            attachments: resources.slice(0, 12),
            is_internal: false,
          },
        ]);
        await admin
          .from("core_conversations")
          .update({ last_message_at: nowIso, updated_at: nowIso })
          .eq("id", convId);
      } catch {
        /* best-effort */
      }
    })();
    const runtime = globalThis.EdgeRuntime;
    if (runtime && typeof runtime.waitUntil === "function") runtime.waitUntil(persist);
    else void persist;

    return json({
      ok: true,
      status: "success",
      engine: "anythingllm",
      conversation_id: convId,
      message: replyText,
      reply: replyText,
      resources: resources,
      media: mediaSummary,
      context: { city: userCity || null, country: userCountry || null },
      engine_error: null,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue";
    console.error("[zifek-agent-chat]", msg);
    return fail(500, "unexpected_error", "Une erreur est survenue. Veuillez réessayer.");
  }
});
