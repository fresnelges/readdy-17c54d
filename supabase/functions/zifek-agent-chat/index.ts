// @ts-nocheck
// ZIFEK — PASSERELLE DU CHAT EXISTANT (/mon-compte/chat) VERS ANYTHINGLLM
// AnythingLLM est LE moteur : il comprend, choisit et exécute les outils de
// sa compétence zifek-core, puis rédige. Le backend ne cherche RIEN, ne
// compose aucune carte commerciale et ne résume pas la réponse.
// Aucune écriture métier (réservation, commande, paiement).

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_MESSAGE_LEN = 4000;
const RATE_WINDOW_MS = 60000;
const RATE_MAX_PER_WINDOW = 20;
const MAX_CARDS = 6;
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
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function fail(status, code, message) {
  return json({ ok: false, status: "error", error: { code: code, message: message, status: status } }, status);
}

const str = (v) => (typeof v === "string" ? v.trim() : "");
const num = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

async function readJson(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

function cleanText(raw) {
  return String(raw || "")
    .replace(/<think[\s\S]*?<\/think>/gi, "")
    .replace(/<thinking[\s\S]*?<\/thinking>/gi, "")
    .replace(/<reasoning[\s\S]*?<\/reasoning>/gi, "")
    .replace(/^\s*<think[\s\S]*$/i, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/* ── Cartes : uniquement des identifiants cités par l'agent, revérifiés ── */

const PATH_TO_RESOURCE = {
  hebergement: { type: "accommodation", source: null },
  produit: { type: "product", source: null },
  service: { type: "service", source: null },
  events: { type: "event", source: null },
  evenement: { type: "event", source: null },
  booking: { type: "service", source: "booking" },
  annonce: { type: "annonce", source: null },
};

const CARD_TYPE = {
  product: "produit", service: "service", accommodation: "hebergement", event: "evenement",
  business: "boutique", restaurant: "restaurant", guide: "guide", transport: "transport",
  activity: "activity", annonce: "annonce",
};

const PRICE_UNIT = { accommodation: "nuit", service: "prestation", activity: "personne", guide: "journée" };

function extractRefs(text) {
  const found = [];
  const seen = new Set();
  const re = /(?:https?:\/\/)?(?:www\.)?zifek\.(?:fr|com)\/(hebergement|produit|service|events|evenement|booking|annonce)\/(\d{1,12})/gi;
  let m = re.exec(text);
  while (m) {
    const kind = String(m[1] || "").toLowerCase();
    const id = Number(m[2]);
    const map = PATH_TO_RESOURCE[kind];
    if (map && Number.isFinite(id) && id > 0) {
      const key = map.type + ":" + map.source + ":" + id;
      if (!seen.has(key)) {
        seen.add(key);
        found.push({ type: map.type, id: id, source: map.source });
      }
    }
    m = re.exec(text);
  }
  return found.slice(0, MAX_CARDS);
}

async function coreGet(coreBase, params, timeoutMs = 7000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(coreBase + "?" + params.toString(), {
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok) return null;
    const payload = await res.json();
    return payload && payload.data ? payload.data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function appOrigin() {
  const configured = Deno.env.get("PUBLIC_APP_URL") || Deno.env.get("SITE_URL") || "";
  return (configured || "https://zifek.fr").replace(/\/+$/, "");
}

async function verifyRef(coreBase, ref) {
  const detailParams = new URLSearchParams();
  detailParams.set("route", "resource");
  detailParams.set("resource_type", ref.type);
  detailParams.set("resource_id", String(ref.id));
  if (ref.source) detailParams.set("source", ref.source);

  const mediaParams = new URLSearchParams();
  mediaParams.set("route", "media");
  mediaParams.set("resource_type", ref.type);
  mediaParams.set("resource_id", String(ref.id));
  if (ref.source) mediaParams.set("source", ref.source);
  mediaParams.set("limit", "24");
  mediaParams.set("offset", "0");

  const [detail, bundle] = await Promise.all([coreGet(coreBase, detailParams), coreGet(coreBase, mediaParams)]);
  const row = detail && detail.resource ? detail.resource : null;
  if (!row) return { card: null, reason: "resource_not_found", ref: ref };

  const realId = num(row.resource_id) || ref.id;
  const title = str(row.title) || str(row.name);
  if (!title) return { card: null, reason: "resource_without_title", ref: ref };

  const m = (bundle && bundle.media) || {};
  const images = Array.isArray(m.images) ? m.images.map((i) => str(i && i.url)).filter(Boolean) : [];
  const videos = Array.isArray(m.videos)
    ? m.videos.map((v) => {
      const url = str(v && v.url);
      if (!url) return null;
      return { url: url, thumbnail_url: str(v && v.thumbnail_url) || null, title: str(v && v.title) || null };
    }).filter(Boolean)
    : [];

  const rawPrice = num(row.price);
  const priceAvailable = rawPrice != null && rawPrice > 0;
  const cover = str(row.cover_image) || str(m.cover && m.cover.url) || images[0] || undefined;
  const path = {
    product: "/produit/",
    service: ref.source === "booking" ? "/booking/" : "/service/",
    accommodation: "/hebergement/",
    event: "/events/",
  }[ref.type];
  const href = str(row.zifek_url) || (path ? appOrigin() + path + String(realId) : null);

  /* Vendeur : chaque carte porte l'identite de la boutique qui vend la
     ressource. Sans elle, le panier ne savait pas a quel marchand
     rattacher la commande (et le client voyait une fiche sans vendeur). */
  const seller = row.seller && typeof row.seller === "object" ? row.seller : null;
  const sellerId = num(seller && seller.seller_id != null ? seller.seller_id : (seller ? seller.id : null));
  const boutique = sellerId
    ? {
      id: Number(sellerId),
      name: str(seller && seller.name) || str(row.seller_name) || "Boutique",
      user_name: str(seller && seller.website_slug) || str(row.seller_name) || "",
      telephone: str(seller && seller.phone) || undefined,
      ville: str(seller && seller.city) || str(row.city) || undefined,
      image: undefined,
      url: str(seller && (seller.site_origin || seller.shop_url)) || str(row.seller_site) || appOrigin(),
      currency: str(row.currency) || null,
      marketplace: null,
    }
    : null;

  return {
    card: {
      type: CARD_TYPE[ref.type] || "service",
      resource_type: ref.type,
      id: Number(realId),
      name: title,
      boutique: boutique,
      seller_id: sellerId,
      seller_name: boutique ? boutique.name : null,
      description: str(row.description) || undefined,
      price: priceAvailable ? rawPrice : undefined,
      price_available: priceAvailable,
      price_unit: PRICE_UNIT[ref.type] || null,
      currency: str(row.currency) || null,
      capacity: num(row.capacity),
      image: cover,
      media: images.length > 0 ? images : undefined,
      videos: videos.length > 0 ? videos : undefined,
      image_count: images.length || num(m.image_count) || 0,
      video_count: videos.length || num(m.video_count) || 0,
      ville: str(row.city) || undefined,
      category: str(row.category) || undefined,
      source: "zifek_core",
      href: href || undefined,
      availability_checked: false,
      availability: { status: "availability_unknown", reliable: false, requested: false },
    },
    reason: null,
    ref: ref,
  };
}

/* ── Configuration du moteur (base sécurisée, puis secrets) ── */

async function loadEngineConfig(admin) {
  let row = null;
  try {
    const { data } = await admin
      .from("core_ai_engine_config")
      .select("base_url, api_key, workspace_slug")
      .eq("engine", "anythingllm")
      .maybeSingle();
    row = data || null;
  } catch {
    row = null;
  }
  return {
    baseUrl: str(row && row.base_url) || str(Deno.env.get("ANYTHINGLLM_BASE_URL")),
    apiKey: str(row && row.api_key) || str(Deno.env.get("ANYTHINGLLM_API_KEY")),
    workspaceSlug: str(row && row.workspace_slug) || str(Deno.env.get("ANYTHINGLLM_WORKSPACE_SLUG")),
  };
}

/* ── Appel AnythingLLM ── */

async function callAnythingLlm(message, sessionId, reset, engineConfig) {
  const cfg = engineConfig || {};
  const baseUrlRaw = str(cfg.baseUrl);
  const apiKey = str(cfg.apiKey);
  const workspace = str(cfg.workspaceSlug);
  if (!baseUrlRaw || !apiKey || !workspace) {
    const missing = [
      !baseUrlRaw ? "ANYTHINGLLM_BASE_URL" : null,
      !apiKey ? "ANYTHINGLLM_API_KEY" : null,
      !workspace ? "ANYTHINGLLM_WORKSPACE_SLUG" : null,
    ].filter(Boolean);
    return {
      ok: false,
      code: "engine_not_configured",
      status: 0,
      message: "Le moteur AnythingLLM n'est pas configuré côté serveur : " + missing.join(", ") + " manquant(s). Renseignez l'URL du VPS, la clé API AnythingLLM et le slug du workspace dans les secrets du backend Zifek.",
      payload: null,
    };
  }

  const baseUrl = baseUrlRaw.replace(/\/+$/, "");
  const prefixEnv = Deno.env.get("ANYTHINGLLM_AGENT_PREFIX");
  const prefix = prefixEnv === undefined ? "@agent " : (prefixEnv === "off" ? "" : prefixEnv);
  const outbound = message.toLowerCase().startsWith("@agent") ? message : prefix + message;

  const url = baseUrl + "/api/v1/workspace/" + encodeURIComponent(workspace) + "/chat";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90000);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", accept: "application/json", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({ message: outbound, mode: "chat", sessionId: sessionId, reset: reset === true }),
      signal: controller.signal,
    });
    let payload = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    if (!res.ok) {
      const serverMsg = str(payload && payload.error && (payload.error.message || payload.error));
      return {
        ok: false,
        code: res.status === 401 || res.status === 403 ? "engine_auth_failed" : "engine_error",
        status: res.status,
        message: "Le moteur IA a refusé la requête (" + res.status + ")" + (serverMsg ? " : " + serverMsg.slice(0, 200) : "") + ".",
        payload: payload,
      };
    }
    return { ok: true, code: null, status: res.status, message: null, payload: payload };
  } catch (e) {
    const aborted = e instanceof Error && (e.name === "AbortError" || /abort/i.test(e.message));
    return {
      ok: false,
      code: aborted ? "engine_timeout" : "engine_unreachable",
      status: 0,
      message: aborted ? "Le moteur IA n'a pas répondu dans le délai de 90 secondes." : "Le moteur IA est injoignable depuis le serveur Zifek.",
      payload: null,
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Lit la réponse en indiquant EXACTEMENT quel champ a fourni le texte. */
function readAgentText(payload) {
  const data = (payload && payload.data) || {};
  const candidates = [
    ["textResponse", payload && payload.textResponse],
    ["text", payload && payload.text],
    ["message", payload && payload.message],
    ["response", payload && payload.response],
    ["data.textResponse", data && data.textResponse],
    ["data.text", data && data.text],
  ];
  for (const [field, value] of candidates) {
    const text = str(value);
    if (text) return { text: cleanText(text), field: field };
  }
  return { text: "", field: null };
}

/* ── Diffusion progressive (SSE) de la réponse du moteur ──
   Même moteur, même workspace, même session AnythingLLM : seul le
transport change. On relaie les fragments de texte au fur et à mesure
plutôt que d'attendre la réponse complète. */
async function streamAnythingLlm(message, sessionId, reset, engineConfig, onDelta) {
  const cfg = engineConfig || {};
  const baseUrlRaw = str(cfg.baseUrl);
  const apiKey = str(cfg.apiKey);
  const workspace = str(cfg.workspaceSlug);
  if (!baseUrlRaw || !apiKey || !workspace) {
    const missing = [
      !baseUrlRaw ? "ANYTHINGLLM_BASE_URL" : null,
      !apiKey ? "ANYTHINGLLM_API_KEY" : null,
      !workspace ? "ANYTHINGLLM_WORKSPACE_SLUG" : null,
    ].filter(Boolean);
    return {
      ok: false,
      code: "engine_not_configured",
      message: "Le moteur AnythingLLM n'est pas configuré côté serveur : " + missing.join(", ") + " manquant(s). Renseignez l'URL du VPS, la clé API AnythingLLM et le slug du workspace dans les secrets du backend Zifek.",
    };
  }

  const baseUrl = baseUrlRaw.replace(/\/+$/, "");
  const prefixEnv = Deno.env.get("ANYTHINGLLM_AGENT_PREFIX");
  const prefix = prefixEnv === undefined ? "@agent " : (prefixEnv === "off" ? "" : prefixEnv);
  const outbound = message.toLowerCase().startsWith("@agent") ? message : prefix + message;

  const url = baseUrl + "/api/v1/workspace/" + encodeURIComponent(workspace) + "/stream-chat";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 120000);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", accept: "text/event-stream", Authorization: "Bearer " + apiKey },
      body: JSON.stringify({ message: outbound, mode: "chat", sessionId: sessionId, reset: reset === true }),
      signal: controller.signal,
    });

    if (!res.ok || !res.body) {
      let detail = "";
      try {
        detail = await res.text();
      } catch {
        detail = "";
      }
      return {
        ok: false,
        code: res.status === 401 || res.status === 403 ? "engine_auth_failed" : "engine_error",
        message: "Le moteur IA a refusé la requête (" + res.status + ")" + (detail ? " : " + detail.slice(0, 200) : "") + ".",
      };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let full = "";

    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });

      let index = buffer.indexOf("\n");
      while (index >= 0) {
        const line = buffer.slice(0, index).trim();
        buffer = buffer.slice(index + 1);
        index = buffer.indexOf("\n");

        if (!line || line.startsWith(":") || !line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === "[DONE]") continue;

        let parsed = null;
        try {
          parsed = JSON.parse(raw);
        } catch {
          continue;
        }
        if (!parsed || typeof parsed !== "object") continue;

        // Ne JAMAIS trimmer un fragment : les espaces portent le texte.
        const piece = typeof parsed.textResponse === "string"
          ? parsed.textResponse
          : (typeof parsed.text === "string" ? parsed.text : (parsed.data && typeof parsed.data.textResponse === "string" ? parsed.data.textResponse : ""));
        if (piece) {
          full += piece;
          if (typeof onDelta === "function") onDelta(piece);
        }
      }
    }

    return { ok: true, code: null, message: null, text: cleanText(full) };
  } catch (e) {
    const aborted = e instanceof Error && (e.name === "AbortError" || /abort/i.test(e.message));
    return {
      ok: false,
      code: aborted ? "engine_timeout" : "engine_unreachable",
      message: aborted ? "Le moteur IA n'a pas répondu dans le délai de 120 secondes." : "Le moteur IA est injoignable depuis le serveur Zifek.",
    };
  } finally {
    clearTimeout(timer);
  }
}

function sourcesSummary(payload) {
  const list = (payload && (payload.sources || (payload.data && payload.data.sources))) || [];
  if (!Array.isArray(list)) return [];
  return list.slice(0, 12).map((s) => ({
    title: str(s && (s.title || s.name)) || null,
    url: str(s && (s.url || s.link)) || null,
    type: str(s && s.type) || null,
  }));
}

async function isPlatformAdmin(admin, userId) {
  try {
    const { data } = await admin
      .from("platform_team")
      .select("id, role, status")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle();
    if (!data) return false;
    const status = str(data.status).toLowerCase();
    return status === "" || status === "active" || status === "actif";
  } catch {
    return false;
  }
}

/* ── Entrée ── */

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });

  const requestId = crypto.randomUUID();
  const startedAt = Date.now();

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return fail(500, "backend_not_configured", "Le backend Zifek n'est pas configuré.");
    }

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const body = await readJson(req);

    /* ── Identité ────────────────────────────────────────────────────
       Cette application n'ouvre AUCUNE session Supabase Auth : la
       connexion se fait par la table `users` (voir src/lib/supabase.ts,
       persistSession: false). La valeur portée par `Authorization` est
       donc la clé publique, jamais une session — d'où le refus
       systématique « Session expirée ou invalide ».

       Deux voies sont acceptées :
         1. une vraie session Supabase, si elle existe un jour ;
         2. l'identifiant Zifek transmis par l'application, revérifié
            ici en base (compte existant ET actif) — même contrat que
            le moteur classique zifek-client-chat.
    ────────────────────────────────────────────────────────────────── */
    const looksLikeSession = Boolean(token) && token !== anonKey && token.split(".").length === 3;

    let zifekUser: {
      id: number;
      name: string | null;
      user_name: string | null;
      email: string | null;
      active: number | null;
    } | null = null;

    if (looksLikeSession) {
      const authClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const authResult = await authClient.auth.getUser(token);
      const authUser = authResult.data && authResult.data.user;
      if (!authResult.error && authUser && authUser.email) {
        const email = String(authUser.email).trim().toLowerCase();
        const { data } = await admin
          .from("users")
          .select("id, name, user_name, email, active")
          .ilike("email", email)
          .eq("active", 1)
          .maybeSingle();
        zifekUser = data || null;
      }
    }

    if (!zifekUser) {
      const claimed = Number(body.userId);
      if (!Number.isFinite(claimed) || claimed <= 0) {
        return fail(401, "auth_required", "Vous devez être connecté pour utiliser l'assistant.");
      }
      const { data } = await admin
        .from("users")
        .select("id, name, user_name, email, active")
        .eq("id", claimed)
        .eq("active", 1)
        .maybeSingle();
      zifekUser = data || null;
    }

    if (!zifekUser || !zifekUser.id) {
      return fail(403, "zifek_account_required", "Aucun compte Zifek actif n'est associé à cette session.");
    }
    const userId = Number(zifekUser.id);
    const userName = str(zifekUser.name) || str(zifekUser.user_name) || "Client";

    const message = str(body.message);
    const reset = body.reset === true;
    const wantsDebug = body.debug === true;

    if (body.userId !== undefined && body.userId !== null) {
      const claimed = Number(body.userId);
      if (!Number.isFinite(claimed) || claimed !== userId) {
        return fail(403, "identity_mismatch", "L'identité ne peut pas être fournie par le client.");
      }
    }
    if (!message) return fail(400, "message_required", "Le message est vide.");
    if (message.length > MAX_MESSAGE_LEN) return fail(413, "message_too_long", "Le message dépasse " + MAX_MESSAGE_LEN + " caractères.");
    if (rateLimited(userId)) return fail(429, "rate_limited", "Trop de messages en peu de temps. Patientez une minute.");

    // Configuration du moteur (table sécurisée, repli sur les secrets).
    // Chargée AVANT la création de la session AnythingLLM : le workspace
    // configuré est ainsi utilisé dès le premier message.
    const engineConfig = await loadEngineConfig(admin);

    /* ── Discussions multiples ─────────────────────────────────────────
       Chaque discussion est une ligne core_conversations de type
       « ai_client » rattachée au compte. Le client peut en créer autant
       qu'il veut :
         • conversationId = <id>  → on ouvre CETTE discussion (propriété
           vérifiée : elle doit appartenir à l'utilisateur) ;
         • conversationId = null  → nouvelle discussion ;
         • champ absent           → ancien comportement (dernière discussion).
    ─────────────────────────────────────────────────────────────────── */
    const rawConversationId = body.conversationId;
    const wantsNewConversation = rawConversationId === null;
    let convId = null;
    let convSubject = "";

    const createConversation = async () => {
      const nowIso = new Date().toISOString();
      const { data: created } = await admin
        .from("core_conversations")
        .insert({
          channel: "ai_chat",
          subject: "Nouvelle discussion",
          entity_type: "ai_client",
          entity_id: String(userId),
          status: "open",
          unread_count: 0,
          last_message_at: nowIso,
          metadata: { client_user_id: userId, engine: "anythingllm" },
        })
        .select("id, subject")
        .maybeSingle();
      return created && created.id ? { id: Number(created.id), subject: str(created.subject) } : null;
    };

    if (!wantsNewConversation && rawConversationId !== undefined && rawConversationId !== null && rawConversationId !== "") {
      const claimed = Number(rawConversationId);
      if (!Number.isFinite(claimed) || claimed <= 0) {
        return fail(400, "invalid_conversation", "Identifiant de discussion invalide.");
      }
      const { data: owned } = await admin
        .from("core_conversations")
        .select("id, subject")
        .eq("id", claimed)
        .eq("entity_type", "ai_client")
        .eq("entity_id", String(userId))
        .is("deleted_at", null)
        .maybeSingle();
      if (!owned) {
        return fail(404, "conversation_not_found", "Cette discussion n'existe pas ou ne vous appartient pas.");
      }
      convId = Number(owned.id);
      convSubject = str(owned.subject);
    } else if (wantsNewConversation) {
      const created = await createConversation();
      convId = created ? created.id : null;
      convSubject = created ? created.subject : "";
    } else {
      const { data: existingConv } = await admin
        .from("core_conversations")
        .select("id, subject")
        .eq("entity_type", "ai_client")
        .eq("entity_id", String(userId))
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (existingConv && existingConv.id) {
        convId = Number(existingConv.id);
        convSubject = str(existingConv.subject);
      } else {
        const created = await createConversation();
        convId = created ? created.id : null;
        convSubject = created ? created.subject : "";
      }
    }
    if (!convId) return fail(500, "conversation_unavailable", "Impossible d'ouvrir la conversation.");

    /* Session AnythingLLM opaque, stable par conversation. */
    const { data: mapping } = await admin
      .from("core_ai_conversations")
      .select("id, conversation_key, metadata")
      .eq("user_id", userId)
      .eq("channel", "anythingllm")
      .eq("metadata->>zifek_conversation_id", String(convId))
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let sessionId = str(mapping && mapping.conversation_key);
    let sessionCreated = false;
    if (!sessionId) {
      sessionId = crypto.randomUUID();
      sessionCreated = true;
      await admin.from("core_ai_conversations").insert({
        user_id: userId,
        channel: "anythingllm",
        agent: str(engineConfig && engineConfig.workspaceSlug) || "zifek-chat-web",
        conversation_key: sessionId,
        metadata: { zifek_conversation_id: convId, created_via: "zifek-agent-chat" },
      });
    }

    /* ── Mode flux (SSE) ────────────────────────────────────────────────
       Activé uniquement quand le client l'exige (body.stream = true).
       Le comportement JSON existant reste inchangé pour le site web.
       Événements : start · delta · card · done · error
    ─────────────────────────────────────────────────────────────────── */
    if (body.stream === true) {
      const encoder = new TextEncoder();
      const titleForThread = (!convSubject || convSubject === "Nouvelle discussion" || convSubject === "Assistant IA Zifek")
        ? message.replace(/\s+/g, " ").trim().slice(0, 70)
        : convSubject;

      const sse = new ReadableStream({
        async start(controller) {
          let closed = false;
          const send = (event, data) => {
            if (closed) return;
            try {
              controller.enqueue(encoder.encode("event: " + event + "\ndata: " + JSON.stringify(data) + "\n\n"));
            } catch {
              closed = true;
            }
          };
          const finish = () => {
            if (closed) return;
            closed = true;
            try {
              controller.close();
            } catch {
              /* flux déjà fermé */
            }
          };

          send("start", { conversation_id: convId, thread_id: convId, conversation_title: titleForThread });

          const streamed = await streamAnythingLlm(message, sessionId, reset, engineConfig, (chunk) => {
            send("delta", { text: chunk });
          });

          if (!streamed.ok) {
            send("error", { code: streamed.code || "engine_error", message: streamed.message, thread_id: convId });
            finish();
            return;
          }

          const reply = streamed.text;
          if (!reply) {
            send("error", {
              code: "empty_agent_response",
              message: "Le moteur IA n'a renvoyé aucun texte exploitable. Vérifiez le contrat de réponse de votre instance AnythingLLM.",
              thread_id: convId,
            });
            finish();
            return;
          }

          /* Cartes = fiches citées par l'agent, relues dans Zifek Core. */
          const refs = extractRefs(reply);
          const resources = [];
          if (refs.length > 0) {
            const coreBase = supabaseUrl.replace(/\/+$/, "") + "/functions/v1/zifek-core-api";
            const verified = await Promise.all(refs.map((ref) => verifyRef(coreBase, ref)));
            verified.forEach((v) => {
              if (v.card) resources.push(v.card);
            });
          }

          /* Persistance du fil : mêmes tables que le chat du site. */
          const nowIso = new Date().toISOString();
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
                body: reply.slice(0, 8000),
                attachments: resources.slice(0, MAX_CARDS),
                is_internal: false,
              },
            ]);
            const titlePatch = (!convSubject || convSubject === "Nouvelle discussion" || convSubject === "Assistant IA Zifek")
              ? { subject: titleForThread }
              : {};
            await admin
              .from("core_conversations")
              .update({ last_message_at: nowIso, updated_at: nowIso, ...titlePatch })
              .eq("id", convId);
            const metaPatch = {
              ...((mapping && mapping.metadata) || {}),
              zifek_conversation_id: convId,
              last_engine: "anythingllm",
              updated_at: nowIso,
            };
            await admin
              .from("core_ai_conversations")
              .update({ metadata: metaPatch })
              .eq("user_id", userId)
              .eq("channel", "anythingllm")
              .eq("conversation_key", sessionId);
          } catch (e) {
            console.error("[zifek-agent-chat] stream persist", e instanceof Error ? e.message : "unknown");
          }

          resources.slice(0, MAX_CARDS).forEach((card) => send("card", card));
          send("done", {
            thread_id: convId,
            conversation_id: convId,
            conversation_title: titleForThread,
            message: reply,
            reply: reply,
            resources: resources,
            media: {
              image_count: resources.reduce((s, r) => s + (r.image_count || 0), 0),
              video_count: resources.reduce((s, r) => s + (r.video_count || 0), 0),
            },
          });
          finish();
        },
      });

      return new Response(sse, {
        status: 200,
        headers: {
          ...CORS_HEADERS,
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache, no-transform",
          Connection: "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
    }

    const llm = await callAnythingLlm(message, sessionId, reset, engineConfig);
    const isAdmin = await isPlatformAdmin(admin, userId);

    if (!llm.ok) {
      const errorMessage = llm.message;
      if (isAdmin && wantsDebug) {
        return json({
          ok: false,
          status: "error",
          engine_requested: "anythingllm",
          engine_used: null,
          fallback_used: false,
          message: errorMessage,
          error: { code: llm.code, message: errorMessage },
          diagnostics: {
            request_id: requestId,
            engine_requested: "anythingllm",
            engine_used: null,
            fallback_used: false,
            agent_invoked: false,
            workspace: str(engineConfig && engineConfig.workspaceSlug) || null,
            session_created: sessionCreated,
            conversation_id: convId,
            http_status: llm.status,
            error_code: llm.code,
            elapsed_ms: Date.now() - startedAt,
          },
        }, 502);
      }
      return fail(502, llm.code || "engine_error", errorMessage);
    }

    const agentText = readAgentText(llm.payload);
    const reply = agentText.text;

    if (!reply) {
      const errorMessage = "Le moteur IA n'a renvoyé aucun texte exploitable. Vérifiez le contrat de réponse de votre instance AnythingLLM.";
      if (isAdmin && wantsDebug) {
        return json({
          ok: false,
          status: "error",
          engine_requested: "anythingllm",
          engine_used: null,
          fallback_used: false,
          message: errorMessage,
          error: { code: "empty_agent_response", message: errorMessage },
          diagnostics: {
            request_id: requestId,
            engine_requested: "anythingllm",
            engine_used: null,
            fallback_used: false,
            agent_invoked: false,
            http_status: llm.status,
            error_code: "empty_agent_response",
            raw_keys: Object.keys(llm.payload || {}),
            elapsed_ms: Date.now() - startedAt,
          },
        }, 502);
      }
      return fail(502, "empty_agent_response", errorMessage);
    }

    /* Cartes = fiches citées par l'agent, relues dans Zifek Core. */
    const refs = extractRefs(reply);
    const resources = [];
    const cardChecks = [];
    if (refs.length > 0) {
      const coreBase = supabaseUrl.replace(/\/+$/, "") + "/functions/v1/zifek-core-api";
      const verified = await Promise.all(refs.map((ref) => verifyRef(coreBase, ref)));
      verified.forEach((v) => {
        cardChecks.push({ type: v.ref.type, id: v.ref.id, source: v.ref.source, verified: !!v.card, reason: v.reason });
        if (v.card) resources.push(v.card);
      });
    }

    /* Persistance du fil. */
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
            body: reply.slice(0, 8000),
            attachments: resources.slice(0, MAX_CARDS),
            is_internal: false,
          },
        ]);
        // Titre automatique : la première question du client nomme la discussion.
        const autoTitle = message.replace(/\s+/g, " ").trim().slice(0, 70);
        const titlePatch = (!convSubject || convSubject === "Nouvelle discussion" || convSubject === "Assistant IA Zifek") && autoTitle
          ? { subject: autoTitle }
          : {};
        await admin
          .from("core_conversations")
          .update({ last_message_at: nowIso, updated_at: nowIso, ...titlePatch })
          .eq("id", convId);
        const meta = {
          ...((mapping && mapping.metadata) || {}),
          zifek_conversation_id: convId,
          last_engine: "anythingllm",
          updated_at: nowIso,
        };
        const { error: metaErr } = await admin
          .from("core_ai_conversations")
          .update({ metadata: meta })
          .eq("user_id", userId)
          .eq("channel", "anythingllm")
          .eq("conversation_key", sessionId);
        if (metaErr) console.error("[zifek-agent-chat] metadata", metaErr.message);
      } catch (e) {
        console.error("[zifek-agent-chat] persist", e instanceof Error ? e.message : "unknown");
      }
    })();
    const runtime = globalThis.EdgeRuntime;
    if (runtime && typeof runtime.waitUntil === "function") runtime.waitUntil(persist);
    else void persist;

    const diagnostics = (isAdmin && wantsDebug)
      ? {
        request_id: requestId,
        engine_requested: "anythingllm",
        engine_used: "anythingllm",
        fallback_used: false,
        agent_invoked: true,
        workspace: str(engineConfig && engineConfig.workspaceSlug) || null,
        session_created: sessionCreated,
        conversation_id: convId,
        http_status: llm.status,
        elapsed_ms: Date.now() - startedAt,
        response_field_used: agentText.field,
        response_preview: reply.slice(0, 400),
        anythingllm_sources: sourcesSummary(llm.payload),
        cited_resources: cardChecks,
      }
      : undefined;

    return json({
      ok: true,
      status: "success",
      engine_requested: "anythingllm",
      engine_used: "anythingllm",
      fallback_used: false,
      agent_invoked: true,
      conversation_id: convId,
      conversation_title: (!convSubject || convSubject === "Nouvelle discussion" || convSubject === "Assistant IA Zifek")
        ? message.replace(/\s+/g, " ").trim().slice(0, 70)
        : convSubject,
      message: reply,
      reply: reply,
      resources: resources,
      media: {
        image_count: resources.reduce((s, r) => s + (r.image_count || 0), 0),
        video_count: resources.reduce((s, r) => s + (r.video_count || 0), 0),
      },
      actions: [],
      ...(diagnostics ? { diagnostics: diagnostics } : {}),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue";
    console.error("[zifek-agent-chat]", requestId, msg);
    return fail(500, "unexpected_error", "Une erreur est survenue. Veuillez réessayer.");
  }
});
