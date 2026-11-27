import "jsr:@supabase/supabase-js@2";

// ─────────────────────────────────────────────────────────────
// ZIFEK — SERVICE IA D'ÉTUDE
// Alimente Zifek Study AI et le générateur de quiz des flashcards.
//
// RÈGLE : on utilise UNIQUEMENT le fournisseur activé par le SuperAdmin
// (zifek.active_ai_provider). Aucune chaîne de repli vers un autre
// fournisseur : le comportement est donc totalement prévisible.
//
// Note : Ollama « Local » (http://localhost:11434) n'est PAS joignable depuis
// les serveurs de la plateforme. C'était la cause du message
// « tcp connect error / Connection refused ». Il n'est donc jamais appelé ici.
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
  models: string[];
  headers: () => Record<string, string>;
  body: (system: string, messages: ChatMessage[], model: string, maxTokens: number) => Record<string, unknown>;
}

const PROVIDER_LABELS: Record<string, string> = {
  xai: "xAI (Grok)",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  ollama_cloud: "Ollama Cloud",
  ollama_local: "Ollama (Local)",
};

const DEFAULT_SYSTEM =
  "Tu es un professeur particulier pédagogue. Tu réponds en français, de façon claire, structurée et concise. " +
  "Tu t'appuies sur les documents fournis par l'élève quand il y en a, et tu ne les inventes jamais. " +
  "Écris toutes les mathématiques en LaTeX : $...$ en ligne, $$...$$ pour un calcul isolé ou une formule mise en avant. " +
  "Utilise **gras** pour les notions clés et des listes avec '-' pour structurer. " +
  "Si un schéma aide vraiment (courbe, droite graduée, triangle, histogramme), ajoute ce bloc après ton explication :\n" +
  "```figure\n{\"kind\":\"graph\",\"a\":1,\"b\":0,\"c\":0,\"xMin\":-5,\"xMax\":5,\"caption\":\"...\"}\n```\n" +
  "Formats acceptés : graph (y = a·x² + b·x + c), numberline (points), bars (values + labels), triangle (a + b), circle (radius).";

const QUIZ_SYSTEM =
  "Tu es un professeur expérimenté qui rédige un contrôle d'entraînement pour ses élèves. À partir du contenu fourni, " +
  "tu construis un quiz exigeant, progressif et fidèle au cours, en français.\n" +
  "Réponds UNIQUEMENT par un objet JSON valide, sans texte autour, sans balise Markdown.\n" +
  "Format attendu :\n" +
  "{\"title\":\"...\",\"subject\":\"...\",\"difficulty\":\"facile|moyen|difficile\",\"durationSeconds\":300," +
  "\"layout\":{\"optionColumns\":1,\"style\":\"focus|panel|playful\",\"accent\":\"primary|accent|secondary\"}," +
  "\"questions\":[{\"type\":\"mcq\",\"prompt\":\"...\",\"options\":[\"...\",\"...\",\"...\",\"...\"]," +
  "\"correctIndex\":0,\"explanation\":\"...\",\"figure\":null}]}\n" +
  "Méthode du professeur :\n" +
  "- 8 questions environ, réparties en trois niveaux : rappel de cours (définition, propriété), compréhension (pourquoi, quel cas), " +
  "et application (calcul, exercice court). Les questions doivent se suivre dans un ordre logique de difficulté croissante.\n" +
  "- INTERDIT : les phrases à trous, les questions « complétez la citation », les questions qui recopient une phrase du cours. " +
  "Chaque énoncé est une vraie question rédigée par un professeur, autonome et compréhensible sans le texte source.\n" +
  "- Les distracteurs doivent correspondre à de vraies erreurs d'élève (confusion de signe, formule voisine, unité oubliée), " +
  "jamais des mots au hasard ni des propositions absurdes.\n" +
  "- Ajoute au moins une question de type \"numeric\" (réponse chiffrée, champ correctValue) quand le cours s'y prête.\n" +
  "- 4 options par question pour les QCM, une seule correcte, longueur comparable.\n" +
  "- Toutes les mathématiques en LaTeX : $f(x)=x^2$ en ligne, $$...$$ pour un calcul isolé. Jamais d'image pour une formule.\n" +
  "- durationSeconds : temps réaliste (35 s par question facile, 50 s moyen, 75 s difficile) + 30 s de lecture, borné entre 60 et 1800.\n" +
  "- Si un schéma aide vraiment, renseigne \"figure\" : {\"kind\":\"graph\",\"a\":1,\"b\":0,\"c\":0,\"xMin\":-5,\"xMax\":5,\"caption\":\"...\"} " +
  "ou {\"kind\":\"numberline\",\"points\":[-2,0,3],\"caption\":\"...\"} ou {\"kind\":\"bars\",\"values\":[3,5,2],\"labels\":[\"A\",\"B\",\"C\"]} " +
  "ou {\"kind\":\"triangle\",\"a\":3,\"b\":4} ou {\"kind\":\"circle\",\"radius\":3}. Sinon \"figure\": null.\n" +
  "- layout.style dépend de la matière : focus pour les mathématiques, panel pour les sciences et l'histoire, playful pour les langues.\n" +
  "- layout.optionColumns : 2 si les réponses sont courtes, 1 sinon.\n" +
  "- explanation : une phrase qui rappelle la règle du cours, comme un professeur qui corrige au tableau.";

// La passerelle coupe les requêtes trop longues : on reste donc sous ~45 s
// au total, sinon le navigateur reçoit « Failed to send a request to the
// Edge Function » et bascule sur un quiz de secours de mauvaise qualité.
const PER_CALL_TIMEOUT_MS = 30000;
const TOTAL_DEADLINE_MS = 38000;
const MAX_OUTPUT_TOKENS = 900;
const QUIZ_OUTPUT_TOKENS = 2400;
const QUIZ_PER_CALL_TIMEOUT_MS = 22000;
const QUIZ_TOTAL_DEADLINE_MS = 40000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildActiveProvider(config: Record<string, any>): { provider: Provider | null; error: string | null } {
  const activeId = String(config.active_ai_provider || "xai").trim() || "xai";
  const label = PROVIDER_LABELS[activeId] || activeId;

  if (activeId === "ollama_local") {
    return {
      provider: null,
      error:
        "Le fournisseur actif est Ollama (Local) sur http://localhost:11434. Un serveur local n'est pas joignable depuis la plateforme : " +
        "choisissez xAI, OpenAI, OpenRouter ou Ollama Cloud dans SuperAdmin → Paramètres.",
    };
  }

  if (activeId === "ollama_cloud") {
    const key = String(config.ollama_cloud_api_key || "").trim();
    if (!key) {
      return {
        provider: null,
        error: "Ollama Cloud est le fournisseur actif mais aucune clé n'est enregistrée. Ajoutez-la dans SuperAdmin → Paramètres.",
      };
    }
    const model = String(config.ollama_cloud_model || "gpt-oss:20b").trim() || "gpt-oss:20b";
    return {
      error: null,
      provider: {
        id: "ollama_cloud",
        name: "Ollama Cloud",
        endpoint: "https://ollama.com/api/chat",
        apiKey: key,
        models: [model],
        headers: () => ({ "Content-Type": "application/json", Authorization: `Bearer ${key}` }),
        body: (system, messages, chosen, maxTokens) => ({
          model: chosen,
          messages: [{ role: "system", content: system }, ...messages],
          stream: false,
          options: { num_predict: maxTokens },
        }),
      },
    };
  }

  const keyMap: Record<string, { key: string; endpoint: string; models: string[] }> = {
    xai: {
      key: String(config.xai_api_key || "").trim(),
      endpoint: "https://api.x.ai/v1/chat/completions",
      models: ["grok-4.6-fast", "grok-4.1-fast", "grok-4.6"],
    },
    openai: {
      key: String(config.openai_api_key || "").trim(),
      endpoint: "https://api.openai.com/v1/chat/completions",
      models: ["gpt-4o-mini"],
    },
    openrouter: {
      key: String(config.openrouter_api_key || "").trim(),
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      models: ["openai/gpt-4o-mini"],
    },
  };

  const chosen = keyMap[activeId];
  if (!chosen) {
    return {
      provider: null,
      error: `Fournisseur IA « ${label} » inconnu. Vérifiez SuperAdmin → Paramètres.`,
    };
  }
  if (!chosen.key) {
    return {
      provider: null,
      error: `${label} est le fournisseur actif mais aucune clé API n'est enregistrée. Ajoutez-la dans SuperAdmin → Paramètres.`,
    };
  }

  return {
    error: null,
    provider: {
      id: activeId,
      name: label,
      endpoint: chosen.endpoint,
      apiKey: chosen.key,
      models: chosen.models,
      headers: () => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${chosen.key}`,
        ...(activeId === "openrouter"
          ? { "HTTP-Referer": "https://zifek.fr", "X-Title": "Zifek Study AI" }
          : {}),
      }),
      body: (system, messages, model, maxTokens) => ({
        model,
        messages: [{ role: "system", content: system }, ...messages],
        temperature: 0.4,
        max_tokens: maxTokens,
        // Les modèles Grok sont des modèles de raisonnement : sans cet
        // réglage, une simple question dure 30 à 60 s. « low » suffit ici
        // pour un quiz ou une explication, et tient dans le délai.
        ...(activeId === "xai" ? { reasoning_effort: "low" } : {}),
      }),
    },
  };
}

function extractText(data: Record<string, unknown>): string | null {
  const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
  const fromChoices = choices?.[0]?.message?.content;
  if (typeof fromChoices === "string" && fromChoices.trim()) return fromChoices.trim();
  const message = data.message as { content?: string } | undefined;
  if (typeof message?.content === "string" && message.content.trim()) return message.content.trim();
  return null;
}

function isUnknownModel(status: number, raw: string): boolean {
  if (status === 404) return true;
  return /model/i.test(raw) && /(not found|does not exist|unknown|invalid)/i.test(raw);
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

  // Mode « quiz » : l'IA renvoie la structure d'affichage, le chrono et les
  // questions dans un seul objet JSON. On lui laisse plus de temps et de place.
  const mode = String(body.mode || "study").toLowerCase();
  const isQuiz = mode === "quiz";
  const system = typeof body.system === "string" && body.system.trim()
    ? String(body.system)
    : (isQuiz ? QUIZ_SYSTEM : DEFAULT_SYSTEM);
  const maxOutput = isQuiz ? QUIZ_OUTPUT_TOKENS : MAX_OUTPUT_TOKENS;
  const perCallTimeout = isQuiz ? QUIZ_PER_CALL_TIMEOUT_MS : PER_CALL_TIMEOUT_MS;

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
      .select("xai_api_key, openai_api_key, openrouter_api_key, ollama_cloud_api_key, ollama_cloud_model, active_ai_provider")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();

    const { provider, error: configError } = buildActiveProvider((config || {}) as Record<string, unknown>);
    if (!provider) return json({ reply: null, error: configError || "Aucun fournisseur IA utilisable." });

    const deadline = Date.now() + (isQuiz ? QUIZ_TOTAL_DEADLINE_MS : TOTAL_DEADLINE_MS);
    let lastError = `${provider.name} n'a pas répondu. Réessayez dans un instant.`;

    for (const model of provider.models) {
      if (Date.now() >= deadline - 2000) break;

      const controller = new AbortController();
      const timeoutId = setTimeout(
        () => controller.abort(),
        Math.min(perCallTimeout, Math.max(3000, deadline - Date.now())),
      );
      try {
        const payload = provider.body(system, [{ role: "user", content: userContent }], model, maxOutput);
        let response = await fetch(provider.endpoint, {
          method: "POST",
          headers: provider.headers(),
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        // Certains comptes refusent le paramètre « reasoning_effort » : on
        // réessaie immédiatement sans lui plutôt que d'échouer.
        if (response.status === 400 && "reasoning_effort" in payload) {
          const preview = await response.clone().text();
          if (/reasoning_effort|unrecognized|unknown (field|parameter)/i.test(preview)) {
            const retryPayload: Record<string, unknown> = { ...payload };
            delete retryPayload.reasoning_effort;
            response = await fetch(provider.endpoint, {
              method: "POST",
              headers: provider.headers(),
              body: JSON.stringify(retryPayload),
              signal: controller.signal,
            });
          }
        }

        if (!response.ok) {
          const raw = await response.text();
          if (isUnknownModel(response.status, raw)) {
            lastError = `${provider.name} : le modèle « ${model} » n'est pas disponible.`;
            continue;
          }
          if (response.status === 401 || response.status === 403) {
            lastError = `${provider.name} refuse la clé API (${response.status}). Vérifiez la clé dans SuperAdmin → Paramètres.`;
          } else if (response.status === 429) {
            lastError = `${provider.name} limite temporairement les requêtes. Réessayez dans quelques instants.`;
          } else {
            lastError = `${provider.name} a répondu ${response.status}. ${raw.slice(0, 160)}`;
          }
          break;
        }

        const data = await response.json() as Record<string, unknown>;
        const text = extractText(data);
        if (text) return json({ reply: text, provider: provider.name, model });
        lastError = `${provider.name} n'a renvoyé aucun texte.`;
        break;
      } catch (err) {
        const aborted = err instanceof Error && (err.name === "AbortError" || /abort/i.test(err.message));
        lastError = aborted
          ? `${provider.name} met trop de temps à répondre (plus de ${Math.round(perCallTimeout / 1000)} s). Réessayez.`
          : `Impossible de joindre ${provider.name} : ${err instanceof Error ? err.message : "erreur réseau"}.`;
        break;
      } finally {
        clearTimeout(timeoutId);
      }
    }

    return json({ reply: null, error: lastError });
  } catch (err) {
    return json({ reply: null, error: err instanceof Error ? err.message : "Erreur inconnue" });
  }
});
