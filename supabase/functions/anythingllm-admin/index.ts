// @ts-nocheck
// ZIFEK — ADMINISTRATION DE LA CONNEXION ANYTHINGLLM (VPS)
//
// Cette fonction permet à un administrateur de la plateforme de :
//   • lire la configuration courante (URL du VPS, workspace, clé enregistrée) ;
//   • enregistrer l'URL du VPS, la clé API et le workspace ;
//   • TESTER la connexion en interrogeant réellement l'API du VPS
//     (GET /api/v1/workspaces) : validation de la clé + liste des workspaces.
//
// 🔒 La clé API n'est JAMAIS renvoyée au navigateur. Elle est stockée dans
//    une table sans politique RLS (accès service role uniquement) et n'est
//    utilisée que côté serveur. Un test peut recevoir une clé saisie à la
//    volée : elle n'est alors ni enregistrée ni journalisée.

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ENGINE = "anythingllm";
const TEST_TIMEOUT_MS = 20000;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function fail(status, code, message) {
  return json({ ok: false, error: { code: code, message: message }, message: message }, status);
}

const str = (v) => (typeof v === "string" ? v.trim() : "");

async function readJson(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

/** Normalise une URL de VPS : http(s) requis, pas de slash final. */
function normalizeBaseUrl(raw) {
  const value = str(raw);
  if (!value) return { ok: false, error: "L'URL du VPS est vide." };
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, error: "URL invalide : elle doit commencer par http:// ou https://." };
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "L'URL doit utiliser http:// ou https://." };
  }
  return { ok: true, url: value.replace(/\/+$/, "") };
}

function apiKeyHint(apiKey) {
  const key = str(apiKey);
  if (!key) return null;
  if (key.length <= 6) return "••••••";
  return "••••••" + key.slice(-4);
}

/** Configuration effective : enregistrée en base, sinon secrets d'environnement. */
async function loadConfig(admin) {
  let row = null;
  try {
    const { data } = await admin
      .from("core_ai_engine_config")
      .select("base_url, api_key, workspace_slug, updated_at")
      .eq("engine", ENGINE)
      .maybeSingle();
    row = data || null;
  } catch {
    row = null;
  }
  const storedApiKey = str(row && row.api_key);
  const envApiKey = str(Deno.env.get("ANYTHINGLLM_API_KEY"));
  return {
    baseUrl: str(row && row.base_url) || str(Deno.env.get("ANYTHINGLLM_BASE_URL")),
    workspaceSlug: str(row && row.workspace_slug) || str(Deno.env.get("ANYTHINGLLM_WORKSPACE_SLUG")),
    apiKey: storedApiKey || envApiKey,
    apiKeySource: storedApiKey ? "database" : (envApiKey ? "secret" : null),
    updatedAt: (row && row.updated_at) || null,
  };
}

/** Interroge réellement l'API du VPS : validation de la clé + workspaces. */
async function fetchWorkspaces(baseUrl, apiKey) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
  const url = baseUrl + "/api/v1/workspaces";
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { accept: "application/json", Authorization: "Bearer " + apiKey },
      signal: controller.signal,
    });

    let payload = null;
    const raw = await res.text();
    try {
      payload = raw ? JSON.parse(raw) : null;
    } catch {
      payload = null;
    }

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        httpStatus: res.status,
        code: "invalid_api_key",
        message: "La clé API a été refusée par le VPS (" + res.status + "). Vérifiez la clé dans AnythingLLM → Settings → API Keys.",
        workspaces: [],
      };
    }

    if (!res.ok) {
      const serverMsg = str(payload && payload.error && (payload.error.message || payload.error))
        || str(payload && payload.message)
        || (raw && raw.length < 200 ? raw : "");
      return {
        ok: false,
        httpStatus: res.status,
        code: "engine_error",
        message: "Le VPS a répondu " + res.status + (serverMsg ? " : " + serverMsg.slice(0, 220) : ".") + " Vérifiez l'URL du VPS et que l'instance AnythingLLM est démarrée.",
        workspaces: [],
      };
    }

    const list = Array.isArray(payload)
      ? payload
      : (Array.isArray(payload && payload.workspaces) ? payload.workspaces : []);

    const workspaces = list
      .filter((w) => w && (w.slug || w.name))
      .map((w) => ({
        slug: str(w.slug) || str(w.name),
        name: str(w.name) || str(w.slug),
        chatProvider: str(w.chatProvider) || null,
        chatModel: str(w.chatModel) || null,
      }));

    return {
      ok: true,
      httpStatus: res.status,
      code: null,
      message: workspaces.length > 0
        ? "Connexion réussie : " + workspaces.length + " workspace(s) disponible(s) sur le VPS."
        : "Connexion réussie, mais aucun workspace n'est encore créé sur cette instance AnythingLLM.",
      workspaces: workspaces,
    };
  } catch (e) {
    const aborted = e instanceof Error && (e.name === "AbortError" || /abort/i.test(e.message));
    return {
      ok: false,
      httpStatus: 0,
      code: aborted ? "engine_timeout" : "engine_unreachable",
      message: aborted
        ? "Le VPS n'a pas répondu dans le délai de 20 secondes."
        : "Le VPS est injoignable depuis le serveur Zifek. Vérifiez l'URL, le port et que l'instance est accessible publiquement.",
      workspaces: [],
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Longueur acceptée pour un prompt système de workspace. */
const PROMPT_MIN_LENGTH = 200;
const PROMPT_MAX_LENGTH = 40000;

/** Slug de workspace accepté par l'API AnythingLLM. */
function normalizeWorkspaceSlug(raw) {
  const value = str(raw).toLowerCase();
  if (!value) return { ok: false, error: "Le workspace est vide : renseignez son slug." };
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(value)) {
    return { ok: false, error: "Slug de workspace invalide (lettres minuscules, chiffres, - et _ uniquement)." };
  }
  return { ok: true, slug: value };
}

/**
 * Écrit le prompt système du workspace sur le VPS.
 *
 * Endpoint réel de l'API AnythingLLM :
 *   POST /api/v1/workspace/{slug}/update  { "openAiPrompt": "..." }
 *
 * Aucun succès n'est simulé : si le VPS refuse, son code et son message
 * sont remontés tels quels.
 */
async function updateWorkspacePrompt(baseUrl, apiKey, slug, prompt) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TEST_TIMEOUT_MS);
  const url = baseUrl + "/api/v1/workspace/" + encodeURIComponent(slug) + "/update";
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        accept: "application/json",
        "Content-Type": "application/json",
        Authorization: "Bearer " + apiKey,
      },
      body: JSON.stringify({ openAiPrompt: prompt }),
      signal: controller.signal,
    });

    let payload = null;
    const raw = await res.text();
    try {
      payload = raw ? JSON.parse(raw) : null;
    } catch {
      payload = null;
    }

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        httpStatus: res.status,
        code: "invalid_api_key",
        message: "La clé API a été refusée par le VPS (" + res.status + "). Le prompt n'a pas été appliqué.",
      };
    }

    if (!res.ok) {
      const serverMsg = str(payload && payload.error && (payload.error.message || payload.error))
        || str(payload && payload.message)
        || (raw && raw.length < 200 ? raw : "");
      return {
        ok: false,
        httpStatus: res.status,
        code: "engine_error",
        message: "Le VPS a refusé la mise à jour (" + res.status + ")" + (serverMsg ? " : " + serverMsg.slice(0, 220) : ".") + " Le prompt n'a pas été appliqué.",
      };
    }

    const applied = payload && typeof payload === "object" && (payload.workspace || payload.message);
    if (!applied) {
      return {
        ok: false,
        httpStatus: res.status,
        code: "unexpected_response",
        message: "Le VPS a répondu sans confirmer la mise à jour du workspace. Vérifiez le prompt directement dans AnythingLLM.",
      };
    }

    return {
      ok: true,
      httpStatus: res.status,
      code: null,
      message: str(payload && payload.message) || "Prompt système appliqué au workspace « " + slug + " ».",
      serverMessage: str(payload && payload.message) || null,
    };
  } catch (e) {
    const aborted = e instanceof Error && (e.name === "AbortError" || /abort/i.test(e.message));
    return {
      ok: false,
      httpStatus: 0,
      code: aborted ? "engine_timeout" : "engine_unreachable",
      message: aborted
        ? "Le VPS n'a pas répondu dans le délai de 20 secondes : le prompt n'a pas été appliqué."
        : "Le VPS est injoignable depuis le serveur Zifek : le prompt n'a pas été appliqué.",
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Vérifie que l'appelant est bien membre de l'équipe plateforme. */
async function resolvePlatformAdmin(admin, req, body) {
  const authHeader = req.headers.get("Authorization") || "";
  const bearer = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || "";

  // 1) Vraie session Supabase (si un jour l'application en ouvre une).
  if (bearer && bearer !== anonKey && bearer.split(".").length === 3) {
    try {
      const supabaseUrl = Deno.env.get("SUPABASE_URL");
      const authClient = createClient(supabaseUrl, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
      const { data, error } = await authClient.auth.getUser(bearer);
      const email = data && data.user && data.user.email ? String(data.user.email).trim().toLowerCase() : "";
      if (!error && email) {
        const { data: row } = await admin
          .from("users")
          .select("id, name, active, typecompte")
          .ilike("email", email)
          .eq("active", 1)
          .maybeSingle();
        if (row && row.id) return { id: Number(row.id), name: str(row.name), typecompte: row.typecompte };
      }
    } catch {
      /* on tente la voie 2 */
    }
  }

  // 2) Identifiant Zifek transmis par l'application (revérifié en base).
  const claimed = Number(body.userId);
  if (!Number.isFinite(claimed) || claimed <= 0) return null;
  const { data } = await admin
    .from("users")
    .select("id, name, active, typecompte")
    .eq("id", claimed)
    .eq("active", 1)
    .maybeSingle();
  if (!data || !data.id) return null;
  return { id: Number(data.id), name: str(data.name), typecompte: data.typecompte };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return fail(405, "method_not_allowed", "Méthode non autorisée.");

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceKey) {
      return fail(500, "backend_not_configured", "Le backend Zifek n'est pas configuré.");
    }

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const body = await readJson(req);

    const adminUser = await resolvePlatformAdmin(admin, req, body);
    if (!adminUser) {
      return fail(403, "admin_required", "Seul un administrateur de la plateforme peut configurer le moteur AnythingLLM.");
    }

    // Administrateur = compte de type 0 ou 1 (même règle que l'application),
    // ou membre actif de l'équipe plateforme.
    const typecompte = Number(adminUser.typecompte);
    let isAdmin = typecompte === 0 || typecompte === 1;
    if (!isAdmin) {
      const { data: team } = await admin
        .from("platform_team")
        .select("id, role, status")
        .eq("user_id", adminUser.id)
        .limit(1)
        .maybeSingle();
      const teamStatus = str(team && team.status).toLowerCase();
      isAdmin = Boolean(team) && (teamStatus === "" || teamStatus === "active" || teamStatus === "actif");
    }
    if (!isAdmin) {
      return fail(403, "admin_required", "Seul un administrateur de la plateforme peut configurer le moteur AnythingLLM.");
    }

    const action = str(body.action) || "get";
    const config = await loadConfig(admin);

    /* ── Lecture de la configuration ── */
    if (action === "get") {
      return json({
        ok: true,
        action: "get",
        config: {
          baseUrl: config.baseUrl || "",
          workspaceSlug: config.workspaceSlug || "",
          hasApiKey: Boolean(config.apiKey),
          apiKeyHint: apiKeyHint(config.apiKey),
          apiKeySource: config.apiKeySource,
          updatedAt: config.updatedAt,
        },
        env: {
          baseUrl: Boolean(str(Deno.env.get("ANYTHINGLLM_BASE_URL"))),
          apiKey: Boolean(str(Deno.env.get("ANYTHINGLLM_API_KEY"))),
          workspaceSlug: Boolean(str(Deno.env.get("ANYTHINGLLM_WORKSPACE_SLUG"))),
        },
      });
    }

    /* ── Test réel de la connexion au VPS ── */
    if (action === "test") {
      const baseCandidate = str(body.baseUrl) || config.baseUrl;
      const keyCandidate = str(body.apiKey) || config.apiKey;

      if (!baseCandidate) {
        return fail(400, "base_url_required", "Renseignez d'abord l'URL du VPS AnythingLLM (ex. https://llm.mondomaine.com).");
      }
      if (!keyCandidate) {
        return fail(400, "api_key_required", "Renseignez la clé API AnythingLLM (Settings → API Keys) pour tester la connexion.");
      }

      const normalized = normalizeBaseUrl(baseCandidate);
      if (!normalized.ok) return fail(400, "invalid_base_url", normalized.error);

      const result = await fetchWorkspaces(normalized.url, keyCandidate);
      const workspace = str(body.workspaceSlug) || config.workspaceSlug;
      const workspaceFound = workspace
        ? result.workspaces.some((w) => w.slug.toLowerCase() === workspace.toLowerCase() || w.name.toLowerCase() === workspace.toLowerCase())
        : null;

      return json({
        ok: result.ok,
        action: "test",
        httpStatus: result.httpStatus,
        code: result.code,
        message: result.ok && workspace && workspaceFound === false
          ? result.message + " ⚠️ Le workspace « " + workspace + " » configuré n'existe pas sur ce VPS."
          : result.message,
        baseUrl: normalized.url,
        workspaces: result.workspaces,
        workspaceFound: workspaceFound,
        workspaceSlug: workspace || "",
      });
    }

    /* ── Enregistrement de la configuration ── */
    if (action === "save") {
      const baseCandidate = str(body.baseUrl);
      const workspaceCandidate = str(body.workspaceSlug);
      const keyCandidate = str(body.apiKey);

      let normalizedUrl = null;
      if (baseCandidate) {
        const normalized = normalizeBaseUrl(baseCandidate);
        if (!normalized.ok) return fail(400, "invalid_base_url", normalized.error);
        normalizedUrl = normalized.url;
      }

      const patch = {
        engine: ENGINE,
        base_url: normalizedUrl,
        workspace_slug: workspaceCandidate || null,
        updated_by: adminUser.id,
        updated_at: new Date().toISOString(),
      };
      // Une clé vide conserve la clé déjà enregistrée.
      if (keyCandidate) patch.api_key = keyCandidate;

      const { error } = await admin
        .from("core_ai_engine_config")
        .upsert(patch, { onConflict: "engine" });
      if (error) return fail(500, "save_failed", "Enregistrement impossible : " + error.message);

      const refreshed = await loadConfig(admin);
      return json({
        ok: true,
        action: "save",
        message: "Configuration AnythingLLM enregistrée.",
        config: {
          baseUrl: refreshed.baseUrl || "",
          workspaceSlug: refreshed.workspaceSlug || "",
          hasApiKey: Boolean(refreshed.apiKey),
          apiKeyHint: apiKeyHint(refreshed.apiKey),
          apiKeySource: refreshed.apiKeySource,
          updatedAt: refreshed.updatedAt,
        },
      });
    }

    /* ── Application du prompt système au workspace ── */
    if (action === "apply_prompt") {
      const prompt = str(body.systemPrompt);
      const workspaceCandidate = str(body.workspaceSlug) || config.workspaceSlug;

      if (!config.baseUrl) {
        return fail(400, "base_url_required", "Renseignez d'abord l'URL du VPS AnythingLLM (ex. https://llm.mondomaine.com).");
      }
      if (!config.apiKey) {
        return fail(400, "api_key_required", "Aucune clé API AnythingLLM n'est enregistrée : le prompt ne peut pas être appliqué.");
      }
      const workspace = normalizeWorkspaceSlug(workspaceCandidate);
      if (!workspace.ok) return fail(400, "invalid_workspace", workspace.error);
      if (prompt.length < PROMPT_MIN_LENGTH) {
        return fail(400, "prompt_too_short", "Le prompt transmis est incomplet (" + prompt.length + " caractères).");
      }
      if (prompt.length > PROMPT_MAX_LENGTH) {
        return fail(400, "prompt_too_long", "Le prompt dépasse la limite de " + PROMPT_MAX_LENGTH + " caractères.");
      }

      const applied = await updateWorkspacePrompt(config.baseUrl, config.apiKey, workspace.slug, prompt);
      if (!applied.ok) {
        return json({
          ok: false,
          action: "apply_prompt",
          httpStatus: applied.httpStatus,
          code: applied.code,
          message: applied.message,
          error: { code: applied.code || "apply_failed", message: applied.message },
          promptVersion: str(body.promptVersion) || null,
        }, 502);
      }

      return json({
        ok: true,
        action: "apply_prompt",
        message: applied.message,
        serverMessage: applied.serverMessage,
        httpStatus: applied.httpStatus,
        workspaceSlug: workspace.slug,
        promptVersion: str(body.promptVersion) || null,
        characters: prompt.length,
      });
    }

    return fail(400, "unknown_action", "Action inconnue : utilisez get, test, save ou apply_prompt.");
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue";
    console.error("[anythingllm-admin]", msg);
    return fail(500, "unexpected_error", "Une erreur est survenue. Veuillez réessayer.");
  }
});