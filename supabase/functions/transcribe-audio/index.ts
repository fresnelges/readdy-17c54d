import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const DEFAULT_ENDPOINT = "https://whisper-api.srv2026381.hstgr.cloud/v1/audio/transcriptions";
const DEFAULT_MODEL = "Systran/faster-whisper-small";
const MAX_BYTES = 8 * 1024 * 1024;

const rateBuckets = new Map<string, number[]>();
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX = 15;

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const arr = (rateBuckets.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (arr.length >= RATE_MAX) {
    rateBuckets.set(key, arr);
    return true;
  }
  arr.push(now);
  rateBuckets.set(key, arr);
  return false;
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/**
 * Construit un court WAV silencieux (16 kHz, mono, PCM 16 bits) utilisé pour
 * tester la connexion au serveur Whisper (URL + clé + modèle) sans exposer la clé.
 */
function buildSilentWav(seconds = 0.4, sampleRate = 16000): Uint8Array {
  const numSamples = Math.max(1, Math.floor(sampleRate * seconds));
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  return new Uint8Array(buffer);
}

async function readJson(input: { json: () => Promise<unknown> }): Promise<Record<string, unknown>> {
  try {
    const data = await input.json();
    if (data && typeof data === "object") return data as Record<string, unknown>;
    return {};
  } catch {
    return {};
  }
}

// deno-lint-ignore no-explicit-any
function serviceClient(): any {
  const url = Deno.env.get("SUPABASE_URL")!;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  return createClient(url, key);
}

interface VoiceConfig {
  enabled: boolean;
  endpoint: string;
  model: string;
  language: string;
}

// deno-lint-ignore no-explicit-any
async function loadConfig(sb: any): Promise<VoiceConfig> {
  const { data } = await sb
    .from("zifek")
    .select("whisper_enabled, whisper_api_url, whisper_model, whisper_language")
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();
  const url = data?.whisper_api_url ? String(data.whisper_api_url).trim() : "";
  const model = data?.whisper_model ? String(data.whisper_model).trim() : "";
  const language = data?.whisper_language ? String(data.whisper_language).trim() : "";
  return {
    enabled: data?.whisper_enabled === true,
    endpoint: url || DEFAULT_ENDPOINT,
    model: model || DEFAULT_MODEL,
    language: language || "auto",
  };
}

// deno-lint-ignore no-explicit-any
async function isSuperAdmin(sb: any, userId: number): Promise<boolean> {
  if (!userId || Number.isNaN(userId)) return false;
  const { data } = await sb.from("users").select("typecompte").eq("id", userId).maybeSingle();
  const tc = Number(data?.typecompte);
  return tc === 0 || tc === 1;
}

// deno-lint-ignore no-explicit-any
async function handleTranscription(req: Request, sb: any): Promise<Response> {
  const form = await req.formData();
  const userId = Number(form.get("userId"));
  const file = form.get("file");
  const languageOverride = String(form.get("language") || "");

  const cfg = await loadConfig(sb);
  if (!cfg.enabled) {
    return json({ error: "voice_disabled", message: "La dictée vocale est désactivée." }, 403);
  }
  if (!userId || Number.isNaN(userId)) {
    return json({ error: "missing_user", message: "Utilisateur non identifié." }, 401);
  }

  const { data: user } = await sb.from("users").select("id, active").eq("id", userId).maybeSingle();
  if (!user || Number(user.active) !== 1) {
    return json({ error: "unauthorized", message: "Accès non autorisé." }, 401);
  }

  if (isRateLimited(`whisper:${userId}`)) {
    return json(
      { error: "rate_limited", message: "Trop de transcriptions en peu de temps. Patientez un instant." },
      429,
    );
  }

  if (!(file instanceof Blob) || file.size === 0) {
    return json({ error: "no_audio", message: "Aucun son n'a été enregistré." }, 400);
  }
  if (file.size > MAX_BYTES) {
    return json({ error: "too_large", message: "Enregistrement trop volumineux (max 8 Mo)." }, 413);
  }

  const apiKey = Deno.env.get("WHISPER_API_KEY") || "";
  if (!apiKey) {
    return json({ error: "not_configured", message: "Le service de transcription n'est pas configuré." }, 503);
  }

  const lang = (languageOverride || cfg.language || "auto").toLowerCase();
  const out = new FormData();
  const rawName = (file as File).name || "audio.webm";
  out.append("file", file, rawName);
  out.append("model", cfg.model);
  if (lang && lang !== "auto") {
    const code = lang === "darija" ? "ar" : lang;
    out.append("language", code);
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 60_000);
  try {
    const resp = await fetch(cfg.endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: out,
      signal: controller.signal,
    });
    if (!resp.ok) {
      const detail = await resp.text().catch(() => "");
      console.error("[transcribe-audio] Whisper error", resp.status, detail.slice(0, 300));
      return json(
        { error: "provider_error", message: "Le service de transcription est momentanément indisponible." },
        502,
      );
    }
    const parsed = await readJson(resp);
    const text = String(parsed?.text || "").trim();
    // Statistiques d'usage (best-effort) : nombre de messages dictés plutôt que tapés.
    try {
      await sb.from("whisper_usage_events").insert({
        user_id: userId,
        language: lang || "auto",
        char_count: text.length,
      });
    } catch {
      /* best-effort : le suivi ne doit jamais bloquer la transcription */
    }
    return json({ text });
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    console.error("[transcribe-audio] request failed:", aborted ? "timeout" : "network");
    return json(
      {
        error: aborted ? "timeout" : "network_error",
        message: aborted
          ? "Le traitement a dépassé le délai. Réessayez."
          : "Connexion au service de transcription interrompue.",
      },
      aborted ? 504 : 502,
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

/**
 * Test de connexion au serveur Whisper (réservé au Super Admin). Envoie un court
 * WAV silencieux à l'endpoint configuré et interprète la réponse : la clé API
 * n'est jamais renvoyée au navigateur.
 */
// deno-lint-ignore no-explicit-any
async function handleTestConnection(sb: any, userId: number): Promise<Response> {
  if (!(await isSuperAdmin(sb, userId))) return json({ error: "forbidden" }, 403);
  const cfg = await loadConfig(sb);
  const apiKey = Deno.env.get("WHISPER_API_KEY") || "";
  if (!apiKey) {
    return json({ ok: false, stage: "key", message: "Aucune clé WHISPER_API_KEY n'est configurée côté serveur." });
  }

  const wav = buildSilentWav();
  const out = new FormData();
  out.append("file", new Blob([wav], { type: "audio/wav" }), "test.wav");
  out.append("model", cfg.model);

  const started = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 20_000);
  try {
    const resp = await fetch(cfg.endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: out,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    if (resp.status === 401 || resp.status === 403) {
      return json({
        ok: false,
        stage: "auth",
        status: resp.status,
        latencyMs,
        message: "Clé API refusée par le serveur Whisper (401/403). Vérifiez WHISPER_API_KEY.",
      });
    }
    if (!resp.ok) {
      return json({
        ok: false,
        stage: "http",
        status: resp.status,
        latencyMs,
        message: `Le serveur a répondu ${resp.status}. Vérifiez l'URL et le modèle.`,
      });
    }
    return json({
      ok: true,
      status: resp.status,
      latencyMs,
      model: cfg.model,
      message: "Connexion réussie : le serveur Whisper répond correctement.",
    });
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    return json({
      ok: false,
      stage: aborted ? "timeout" : "network",
      message: aborted
        ? "Délai dépassé : le serveur ne répond pas."
        : "Connexion impossible : URL injoignable.",
    });
  } finally {
    clearTimeout(timeoutId);
  }
}

/** Compte les dictées enregistrées depuis une date donnée (ou tout l'historique). */
// deno-lint-ignore no-explicit-any
async function countUsageSince(sb: any, iso?: string): Promise<number> {
  let q = sb.from("whisper_usage_events").select("id", { count: "exact", head: true });
  if (iso) q = q.gte("created_at", iso);
  const { count } = await q;
  return Number(count) || 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const sb = serviceClient();
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      return await handleTranscription(req, sb);
    }

    const body = await readJson(req);
    const action = String(body?.action || "");
    const userId = Number(body?.userId);

    if (action === "config") {
      const cfg = await loadConfig(sb);
      return json({ enabled: cfg.enabled, language: cfg.language });
    }

    if (action === "admin_config") {
      if (!(await isSuperAdmin(sb, userId))) return json({ error: "forbidden" }, 403);
      const cfg = await loadConfig(sb);
      return json({ enabled: cfg.enabled, apiUrl: cfg.endpoint, model: cfg.model, language: cfg.language });
    }

    if (action === "save_config") {
      if (!(await isSuperAdmin(sb, userId))) return json({ error: "forbidden" }, 403);
      const enabled = body?.enabled === true;
      const apiUrl = String(body?.apiUrl || "").trim() || DEFAULT_ENDPOINT;
      const model = String(body?.model || "").trim() || DEFAULT_MODEL;
      const language = String(body?.language || "auto").trim() || "auto";

      const { data: existing } = await sb
        .from("zifek")
        .select("id")
        .order("id", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (existing?.id) {
        const { error } = await sb
          .from("zifek")
          .update({
            whisper_enabled: enabled,
            whisper_api_url: apiUrl,
            whisper_model: model,
            whisper_language: language,
          })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await sb.from("zifek").insert({
          whisper_enabled: enabled,
          whisper_api_url: apiUrl,
          whisper_model: model,
          whisper_language: language,
        });
        if (error) throw error;
      }
      return json({ ok: true });
    }

    if (action === "test_connection") {
      return await handleTestConnection(sb, userId);
    }

    if (action === "usage_stats") {
      if (!(await isSuperAdmin(sb, userId))) return json({ error: "forbidden" }, 403);
      const DAY = 86_400_000;
      const now = Date.now();
      const [total, today, week, month] = await Promise.all([
        countUsageSince(sb),
        countUsageSince(sb, new Date(now - DAY).toISOString()),
        countUsageSince(sb, new Date(now - 7 * DAY).toISOString()),
        countUsageSince(sb, new Date(now - 30 * DAY).toISOString()),
      ]);
      return json({ total, today, week, month });
    }

    return json({ error: "unknown_action" }, 400);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[transcribe-audio] Error:", msg);
    return json({ error: "server_error", message: "Une erreur est survenue." }, 500);
  }
});
