import { createClient } from "jsr:@supabase/supabase-js@2";

// ─────────────────────────────────────────────────────────────
// ZIFEK — Text-to-Speech (Kokoro-FastAPI)
//
// Proxy securise vers le serveur Kokoro heberge sur 72.61.110.113:8880.
// Le navigateur n'appelle jamais l'IP directement : cela evite les blocages
// CORS et le contenu mixte (HTTP appele depuis une page HTTPS).
//
// POST { text, voice?, speed? }  ->  audio/mpeg (fichier MP3)
// POST { action: "health" }      ->  { ok, message, latencyMs, enabled }
// POST { action: "config" }      ->  { enabled }
//
// La synthese vocale de sortie peut etre desactivee depuis le SuperAdmin.
// La dictee vocale d'entree (Whisper) n'est pas impactee.
// ─────────────────────────────────────────────────────────────

const KOKORO_BASE = "http://72.61.110.113:8880";
const SPEECH_URL = `${KOKORO_BASE}/v1/audio/speech`;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function cleanText(raw: unknown): string {
  return String(raw ?? "")
    .replace(/\*\*/g, "")
    .replace(/[`_#>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 5000);
}

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

/** Lit la bascule globale `zifek.tts_enabled`. Par defaut : active. */
async function readTtsEnabled(): Promise<boolean> {
  const admin = adminClient();
  if (!admin) return true;
  try {
    const { data } = await admin
      .from("zifek")
      .select("tts_enabled")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (!data) return true;
    return data.tts_enabled !== false;
  } catch {
    return true;
  }
}

async function healthCheck(): Promise<Response> {
  const started = Date.now();
  const enabled = await readTtsEnabled();
  const candidates = [`${KOKORO_BASE}/health`, `${KOKORO_BASE}/v1/models`];
  for (const url of candidates) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (resp.ok || resp.status === 405) {
        return json({
          ok: true,
          enabled,
          message: enabled
            ? "Serveur vocal Kokoro joignable."
            : "Serveur joignable — mais la synthèse vocale est désactivée par le SuperAdmin.",
          latencyMs: Date.now() - started,
          endpoint: SPEECH_URL,
        });
      }
    } catch {
      /* on tente l'URL suivante */
    }
  }
  return json({
    ok: false,
    enabled,
    message: "Le serveur vocal Kokoro ne repond pas (72.61.110.113:8880).",
    latencyMs: Date.now() - started,
    endpoint: SPEECH_URL,
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Methode non autorisee." }, 405);
  }

  try {
    let payload: Record<string, unknown> = {};
    try {
      payload = (await req.json()) as Record<string, unknown>;
    } catch {
      payload = {};
    }

    const action = String(payload?.action || "");

    if (action === "config") {
      return json({ enabled: await readTtsEnabled() });
    }

    if (action === "health") {
      return await healthCheck();
    }

    if (!(await readTtsEnabled())) {
      return json(
        {
          error:
            "La lecture audio est désactivée par l'administrateur Zifek. La dictée vocale reste disponible.",
          disabled: true,
        },
        403,
      );
    }

    const input = cleanText(payload?.text);
    if (!input) {
      return json({ error: "Le texte a lire est vide." }, 400);
    }

    const voice = String(payload?.voice || "ff_siwis").trim() || "ff_siwis";
    const speedRaw = Number(payload?.speed);
    const speed = Number.isFinite(speedRaw) ? Math.min(2, Math.max(0.5, speedRaw)) : 1;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);

    const upstream = await fetch(SPEECH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "kokoro",
        voice,
        input,
        response_format: "mp3",
        speed,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      const detail = await upstream.text().catch(() => "");
      console.error("[kokoro-tts] upstream error", upstream.status, detail.slice(0, 200));
      return json(
        { error: `Le serveur vocal a renvoye une erreur ${upstream.status}.` },
        502,
      );
    }

    const bytes = await upstream.arrayBuffer();
    if (bytes.byteLength === 0) {
      return json({ error: "Le serveur vocal a renvoye un audio vide." }, 502);
    }

    return new Response(bytes, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": upstream.headers.get("content-type") || "audio/mpeg",
        "Content-Length": String(bytes.byteLength),
        "Cache-Control": "no-store",
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    const aborted = message.toLowerCase().includes("abort");
    console.error("[kokoro-tts]", message);
    return json(
      {
        error: aborted
          ? "Le serveur vocal met trop de temps a repondre. Reessayez avec un texte plus court."
          : "Impossible de joindre le serveur vocal Kokoro.",
      },
      500,
    );
  }
});
