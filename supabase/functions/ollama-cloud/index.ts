import { createClient } from "jsr:@supabase/supabase-js@2";

const OLLAMA_BASE = "https://ollama.com";
const CHAT_URL = `${OLLAMA_BASE}/api/chat`;
const DEFAULT_MODEL = "gemma4:31b";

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

function adminClient() {
  const url = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

async function readCloudConfig(): Promise<{ key: string; model: string }> {
  const fallback = { key: "", model: DEFAULT_MODEL };
  const admin = adminClient();
  if (!admin) return fallback;
  try {
    const { data } = await admin
      .from("zifek")
      .select("ollama_cloud_api_key, ollama_cloud_model")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();
    return {
      key: String(data?.ollama_cloud_api_key || Deno.env.get("OLLAMA_API_KEY") || "").trim(),
      model: String(data?.ollama_cloud_model || DEFAULT_MODEL).trim() || DEFAULT_MODEL,
    };
  } catch {
    return { key: String(Deno.env.get("OLLAMA_API_KEY") || "").trim(), model: DEFAULT_MODEL };
  }
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

function normalizeMessages(payload: Record<string, unknown>): ChatMessage[] {
  const raw = payload?.messages;
  if (Array.isArray(raw) && raw.length > 0) {
    return raw
      .map((m) => {
        const item = m as { role?: string; content?: string };
        const role: ChatMessage["role"] =
          item?.role === "assistant" || item?.role === "system" ? item.role : "user";
        return { role, content: String(item?.content ?? "").slice(0, 12000) };
      })
      .filter((m) => m.content.trim().length > 0);
  }
  const text = String(payload?.message ?? "").trim();
  return [{ role: "user", content: text || "Réponds simplement : connexion Ollama Cloud réussie." }];
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Méthode non autorisée." }, 405);
  }

  let payload: Record<string, unknown> = {};
  try {
    payload = (await req.json()) as Record<string, unknown>;
  } catch {
    payload = {};
  }

  const config = await readCloudConfig();
  const action = String(payload?.action || "").trim();

  if (action === "config") {
    return json({ configured: Boolean(config.key), model: config.model });
  }

  if (!config.key) {
    return json(
      {
        error:
          "Aucune clé Ollama Cloud configurée. Renseignez-la dans SuperAdmin → Paramètres → Clés API IA → Ollama Cloud.",
        configured: false,
      },
      400,
    );
  }

  const model = String(payload?.model || config.model || DEFAULT_MODEL).trim() || DEFAULT_MODEL;
  const messages = normalizeMessages(payload);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);

    const upstream = await fetch(CHAT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.key}`,
      },
      body: JSON.stringify({ model, messages, stream: false }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const raw = await upstream.text().catch(() => "");
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    } catch {
      parsed = null;
    }

    if (!upstream.ok) {
      const upstreamMsg =
        (parsed?.error as string) || (parsed?.message as string) || raw.slice(0, 200) || "";
      let hint = upstreamMsg;
      if (upstream.status === 401) hint = "La clé Ollama Cloud est invalide ou absente.";
      else if (upstream.status === 402) hint = "Le modèle demandé n'est pas inclus dans votre forfait Ollama Cloud.";
      else if (upstream.status === 404) hint = `Le modèle « ${model} » n'existe pas sur Ollama Cloud.`;
      else if (upstream.status === 429) hint = "Limite d'utilisation Ollama Cloud atteinte. Réessayez plus tard.";
      return json(
        { error: hint, status: upstream.status, detail: upstreamMsg, model },
        [401, 402, 404, 429].includes(upstream.status) ? 400 : 502,
      );
    }

    const message = (parsed?.message ?? null) as { content?: string } | null;
    const reply = String(message?.content || parsed?.response || "").trim();
    if (!reply) {
      return json({ error: "Ollama Cloud a renvoyé une réponse vide.", model }, 502);
    }

    return json({ reply, model, done: parsed?.done !== false });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Erreur inconnue";
    const aborted = msg.toLowerCase().includes("abort");
    return json(
      {
        error: aborted
          ? "Ollama Cloud met trop de temps à répondre. Réessayez avec un message plus court."
          : "Impossible de joindre Ollama Cloud.",
        detail: msg,
        model,
      },
      500,
    );
  }
});
