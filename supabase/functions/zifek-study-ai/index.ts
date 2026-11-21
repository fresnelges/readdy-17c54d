import "jsr:@supabase/supabase-js@2";

// ─────────────────────────────────────────────────────────────
// ZIFEK — SERVICE IA D'ÉTUDE
// Alimente Zifek Study AI et le générateur de quiz des flashcards à partir
// du fournisseur IA ACTIVÉ dans SuperAdmin → Paramètres (zifek.active_ai_provider).
// Renvoie toujours du JSON : { reply, provider } ou { reply: null, error }.
// ─────────────────────────────────────────────────────────────

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type ChatMessage = { role: string; content: string };

interface Provider {
  id: string;
  name: string;
  endpoint: string;
  apiKey: string;
  headers: () => Record<string, string>;
  body: (system: string, messages: ChatMessage[]) => Record<string, unknown>;
}

const DEFAULT_SYSTEM =
  "Tu es un professeur particulier pédagogue. Tu réponds en français, de façon claire, structurée et concise. " +
  "Tu t'appuies sur les documents fournis par l'élève quand il y en a, et tu ne les inventes jamais.";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildProviders(config: Record<string, any>): Provider[] {
  // ⚠️ Le champ `model` est OBLIGATOIRE pour xAI / OpenAI / OpenRouter.
  // Sans lui, le fournisseur répond 400 et la page affichait « service
  // injoignable » — c'était exactement la cause du bug Study AI.
  const chat = (system: string, messages: ChatMessage[], model = "grok-4.6") => ({
    model,
    messages: [{ role: "system", content: system }, ...messages],
    temperature: 0.4,
    max_tokens: 1200,
  });

  const list: Provider[] = [
    {
      id: "xai",
      name: "xAI",
      endpoint: "https://api.x.ai/v1/chat/completions",
      apiKey: String(config.xai_api_key || "").trim(),
      headers: () => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${String(config.xai_api_key || "").trim()}`,
      }),
      body: (system, messages) => chat(system, messages, "grok-4.6"),
    },
    {
      id: "openai",
      name: "OpenAI",
      endpoint: "https://api.openai.com/v1/chat/completions",
      apiKey: String(config.openai_api_key || "").trim(),
      headers: () => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${String(config.openai_api_key || "").trim()}`,
      }),
      body: (system, messages) => chat(system, messages, "gpt-4o-mini"),
    },
    {
      id: "openrouter",
      name: "OpenRouter",
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      apiKey: String(config.openrouter_api_key || "").trim(),
      headers: () => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${String(config.openrouter_api_key || "").trim()}`,
        "HTTP-Referer": "https://zifek.fr",
        "X-Title": "Zifek Study AI",
      }),
      body: (system, messages) => chat(system, messages, "openai/gpt-4o-mini"),
    },
  ];

  const cloudKey = String(config.ollama_cloud_api_key || "").trim();
  if (cloudKey) {
    list.push({
      id: "ollama_cloud",
      name: "Ollama Cloud",
      endpoint: "https://ollama.com/api/chat",
      apiKey: cloudKey,
      headers: () => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${cloudKey}`,
      }),
      body: (system, messages) => ({
        model: String(config.ollama_cloud_model || "gpt-oss:20b").trim() || "gpt-oss:20b",
        messages: [{ role: "system", content: system }, ...messages],
        stream: false,
      }),
    });
  }

  const localEndpoint = String(config.ollama_endpoint || "").trim();
  if (localEndpoint) {
    list.push({
      id: "ollama_local",
      name: "Ollama",
      endpoint: `${localEndpoint.replace(/\/+$/, "")}/api/chat`,
      apiKey: "local",
      headers: () => ({ "Content-Type": "application/json" }),
      body: (system, messages) => ({
        model: "llama3.2",
        messages: [{ role: "system", content: system }, ...messages],
        stream: false,
      }),
    });
  }

  return list.filter((p) => p.apiKey.length > 0);
}

function extractText(data: Record<string, unknown>): string | null {
  const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
  const fromChoices = choices?.[0]?.message?.content;
  if (typeof fromChoices === "string" && fromChoices.trim()) return fromChoices.trim();
  const message = data.message as { content?: string } | undefined;
  if (typeof message?.content === "string" && message.content.trim()) return message.content.trim();
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ reply: null, error: "Méthode non autorisée" }, 405);

  let body: Record<string, unknown> = {};
  try {
    body = await req.json();
  } catch {
    return json({ reply: null, error: "Requête invalide" }, 400);
  }

  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!message) return json({ reply: null, error: "Aucune question fournie." }, 400);

  const context = Array.isArray(body.context)
    ? (body.context as Array<{ title?: string; text?: string }>)
      .filter((c) => c && typeof c.text === "string" && c.text.trim())
      .slice(0, 6)
      .map((c) => `### ${String(c.title || "Document")}\n${String(c.text).slice(0, 3000)}`)
      .join("\n\n")
    : "";

  const system = typeof body.system === "string" && body.system.trim()
    ? String(body.system)
    : DEFAULT_SYSTEM;

  const userContent = context
    ? `DOCUMENTS DE L'ÉLÈVE :\n${context}\n\nQUESTION :\n${message}`
    : message;

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const admin = createClient(supabaseUrl, serviceKey);

    const { data: config } = await admin
      .from("zifek")
      .select("xai_api_key, openai_api_key, openrouter_api_key, ollama_cloud_api_key, ollama_cloud_model, ollama_endpoint, active_ai_provider")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();

    const providers = buildProviders((config || {}) as Record<string, unknown>);
    if (providers.length === 0) {
      return json({
        reply: null,
        error: "Aucune clé API IA n'est enregistrée. Renseignez-en une dans SuperAdmin → Paramètres.",
      });
    }

    const preferred = String(config?.active_ai_provider || "xai").trim() || "xai";
    const ordered = [
      ...providers.filter((p) => p.id === preferred),
      ...providers.filter((p) => p.id !== preferred),
    ];

    let lastError = "Le service IA est injoignable pour le moment.";
    for (const provider of ordered) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 12000);
        let response: Response;
        try {
          response = await fetch(provider.endpoint, {
            method: "POST",
            headers: provider.headers(),
            body: JSON.stringify(provider.body(system, [{ role: "user", content: userContent }])),
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timeoutId);
        }
        if (!response.ok) {
          lastError = `Le fournisseur IA ${provider.name} a répondu ${response.status}.`;
          continue;
        }
        const data = await response.json() as Record<string, unknown>;
        const text = extractText(data);
        if (text) return json({ reply: text, provider: provider.name });
        lastError = `Le fournisseur IA ${provider.name} n'a renvoyé aucun texte.`;
      } catch (err) {
        lastError = err instanceof Error ? `Service IA injoignable : ${err.message}` : lastError;
      }
    }

    return json({ reply: null, error: lastError });
  } catch (err) {
    return json({ reply: null, error: err instanceof Error ? err.message : "Erreur inconnue" });
  }
});
