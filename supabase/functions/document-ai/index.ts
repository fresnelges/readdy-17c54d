import "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface AiProvider {
  name: string;
  apiKey: string | null;
  endpoint: string;
  model: string;
  headers: (apiKey: string) => Record<string, string>;
}

function getProviders(): AiProvider[] {
  return [
    {
      name: "xAI",
      apiKey: null,
      endpoint: "https://api.x.ai/v1/chat/completions",
      model: "grok-4.6",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      }),
    },
    {
      name: "OpenRouter",
      apiKey: null,
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      model: "openai/gpt-4o-mini",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
        "HTTP-Referer": "https://zifek.fr",
        "X-Title": "Zifek Document Assistant",
      }),
    },
    {
      name: "OpenAI",
      apiKey: null,
      endpoint: "https://api.openai.com/v1/chat/completions",
      model: "gpt-4o-mini",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      }),
    },
    {
      name: "Ollama",
      apiKey: null,
      endpoint: "",
      model: "llama3.2",
      headers: () => ({
        "Content-Type": "application/json",
      }),
    },
  ];
}

const BASE_RULES =
  "Tu es l'assistant IA intégré à l'éditeur de documents Word de la plateforme. Tu réponds toujours en français, de manière professionnelle. Tu ne renvoies JAMAIS de bloc de code markdown (pas de ```). Tu ne fais aucun commentaire sur ta propre réponse : tu renvoies uniquement le contenu demandé.";

const CHAT_EXCEL_PROMPT = `Tu es l'assistant IA intégré au tableur de la plateforme Zifek. Tu réponds en français, de façon concise et utile.
Tu peux remplir la feuille de calcul : lorsque la demande porte sur des données, un classement, une liste chiffrée, un budget ou une analyse, tu renvoies OBLIGATOIREMENT un bloc JSON unique dans un bloc de code \`\`\`json, avec ce format exact :
{"note":"phrase de synthèse courte","table":{"headers":["Colonne 1","Colonne 2"],"rows":[["valeur",123]]},"chart":{"kind":"bar|pie|line","title":"Titre du graphique","categories":["A","B"],"series":[{"name":"Série","values":[10,20]}]}}
Règles :
- Les lignes du tableau ne contiennent que des valeurs, jamais d'en-têtes.
- Ne renvoie "chart" que si la demande mentionne un graphique, une répartition, une comparaison visuelle ou un classement par catégorie/secteur.
- N'invente pas de faits ; si une donnée est incertaine, indique-le dans "note".
- Hors demande de données (question simple), réponds en texte simple, sans JSON.
- N'utilise jamais de HTML.`;

const CHAT_WORD_PROMPT = `Tu es l'assistant IA intégré au traitement de texte de la plateforme Zifek. Tu réponds en français.
Tu produis du contenu prêt à être inséré dans un document, DIRECTEMENT EN HTML PROPRE ET STRUCTURÉ (jamais en Markdown) :
- <h2> pour les grandes parties, <h3> pour les sous-parties ;
- <p> pour les paragraphes, <strong> et <em> avec parcimonie ;
- <ul><li> pour les listes, <ol><li> pour les étapes numérotées ;
- <table> avec <thead>/<tbody> et des <td style="border:1px solid #cbd5e1;padding:6px 8px;"> lorsque des données sont demandées ;
- <blockquote> pour une citation.
Structure toujours la réponse : une accroche, des parties titrées, puis une conclusion ou une liste d'actions. Aère le texte (paragraphes courts).
N'utilise jamais de bloc de code, ni de commentaire sur ta réponse, ni la balise <html> : renvoie uniquement le fragment HTML.`;

const CHAT_SLIDES_PROMPT = `Tu es l'assistant IA intégré à l'éditeur de présentations (type Google Slides) de la plateforme Zifek. Tu réponds en français.
Tu génères des DIAPOSITIVES STRUCTURÉES ET DESIGNÉES, jamais de simples blocs de texte.

FORMAT DE RÉPONSE OBLIGATOIRE — un unique objet JSON, sans texte autour, sans balise de code :
{"reply":"une phrase de synthèse courte","mode":"replace|append|edit","targetSlide":3,"slides":[{"title":"Titre interne","bg":"#f1f5f9","notes":"notes du présentateur","elements":[{"type":"shape","x":0,"y":0,"w":100,"h":1.4,"fill":"#0f766e","shape":"rect"},{"type":"text","x":6,"y":6,"w":88,"h":12,"html":"<b>Titre de la diapo</b>","fontSize":4.6,"color":"#0f766e","fontFamily":"heading","align":"left","valign":"top"}]}]}

UNITÉS : x, y, w, h et fontSize sont en POURCENTAGE du canvas (0 à 100). fontSize 4 ≈ grand titre, 2.6 ≈ texte courant, 1.8 ≈ légende.
TYPES D'ÉLÉMENTS : text, wordart, shape (rect, roundRect, ellipse, triangle, arrow), line, table ({"headers":[],"rows":[[...]]}), chart ({"kind":"bar|pie|line","title":"","categories":[],"values":[]}), image, video.

RÈGLES DE COMPOSITION (obligatoires) :
- Produis entre 6 et 10 diapositives : une couverture, un sommaire ou une accroche chiffrée, 3 à 5 diapositives de contenu, éventuellement un graphique, puis une conclusion avec les prochaines étapes.
- Chaque diapositive de contenu contient : un bandeau d'accent en haut (shape x=0 y=0 w=100 h=1.4 avec la couleur primaire), un titre coloré (text x=6 y=5 w=88 h=12 fontSize 4.4, fontFamily heading, color = couleur primaire), puis 2 à 4 points courts (un élément text par point, fontSize 2.6, largeur 40 à 88 %).
- JAMAIS un seul élément texte géant qui remplit la diapositive : découpe toujours en plusieurs éléments positionnés.
- Utilise au moins deux formes décoratives (bandeau, filet sous le titre, pastille de chiffre clé) par diapositive.
- Alterne les fonds : "#ffffff", "#fbf7f0", "#f1f5f9", "#ecfdf5", "#fff7ed".
- Si l'utilisateur donne une palette ou des couleurs, respecte-les ; sinon utilise : primaire #0f766e, accent #c2410c, texte #1f2937.
- Ajoute des notes du présentateur courtes (1 à 2 phrases) dans "notes".
- Les textes doivent être concis (max 12 mots par point), factuels, sans emoji.
- "mode" vaut "replace" si l'utilisateur demande une nouvelle présentation complète, "append" pour des diapositives supplémentaires, "edit" pour modifier une diapositive existante ; dans ce dernier cas fournis UNE seule diapositive et indique son numéro dans "targetSlide".`;

function buildChatSystemPrompt(mode: string, context?: string): string {
  const base = mode === 'excel'
    ? CHAT_EXCEL_PROMPT
    : mode === 'slides'
      ? CHAT_SLIDES_PROMPT
      : CHAT_WORD_PROMPT;
  const ctx = context && context.trim()
    ? `\n\nContenu actuel du document (contexte, ne le répète pas inutilement) :\n${context.trim().slice(0, 6000)}`
    : '';
  return `${base}${ctx}`;
}

const ACTION_PROMPTS: Record<string, string> = {
  write:
    "Rédige un texte clair, bien structuré et professionnel sur le sujet fourni. Utilise des paragraphes et, si pertinent, des listes. Renvoie uniquement le texte.",
  continue:
    "Continue le texte fourni de manière naturelle et cohérente, dans le même style et le même ton. Renvoie uniquement la suite du texte, sans le répéter.",
  summarize:
    "Résume le texte fourni en un court paragraphe de synthèse, suivi d'une liste à puces des points clés. Renvoie uniquement le résumé.",
  improve:
    "Réécris le texte fourni pour améliorer le style, la clarté, la fluidité et la précision, tout en conservant le sens et les informations. Renvoie uniquement le texte amélioré.",
  proofread:
    "Corrige l'orthographe, la grammaire, la ponctuation et les accords du texte fourni. Conserve le style d'origine. Renvoie uniquement le texte corrigé.",
  shorten:
    "Raccourcis le texte fourni en conservant l'essentiel du sens, en le rendant plus concis et percutant. Renvoie uniquement le texte raccourci.",
  expand:
    "Développe le texte fourni en ajoutant des détails pertinents, des exemples et des précisions, sans inventer de faits faux. Renvoie uniquement le texte développé.",
  outline:
    "Génère un plan structuré et détaillé sur le sujet fourni, avec des titres principaux et des sous-parties. Renvoie uniquement le plan.",
  tone:
    "Réécris le texte fourni en adoptant le ton demandé, en conservant le sens. Renvoie uniquement le texte réécrit.",
  translate:
    "Traduis le texte fourni dans la langue demandée, de manière naturelle et fidèle. Renvoie uniquement la traduction.",
  html:
    "Transforme le texte fourni en HTML propre et sémantique : utilise des balises <h2> pour les titres, <p> pour les paragraphes et <ul>/<li> pour les listes. Renvoie UNIQUEMENT le HTML, sans texte autour.",
};

function buildSystemPrompt(action: string, instruction?: string): string {
  const base = ACTION_PROMPTS[action] || ACTION_PROMPTS.improve;
  const extra = instruction && instruction.trim()
    ? `\n\nConsigne supplémentaire de l'utilisateur à respecter : ${instruction.trim()}`
    : "";
  return `${BASE_RULES}\n\n${base}${extra}`;
}

interface ProviderResult {
  text: string;
  provider: string;
}

function extractText(data: Record<string, unknown>): string | null {
  const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
  if (choices && choices.length > 0 && choices[0].message?.content) {
    return choices[0].message.content;
  }
  const message = data.message as { content?: string } | undefined;
  if (message?.content) return message.content;
  return null;
}

function stripFences(text: string): string {
  let c = text.trim();
  const fence = c.match(/^```[a-zA-Z]*\s*\n?([\s\S]*?)\n?```$/);
  if (fence) return fence[1].trim();
  c = c.replace(/^```[a-zA-Z]*\s*\n?/, "").replace(/\n?```$/, "");
  return c.trim();
}

async function callProvider(
  provider: AiProvider,
  systemPrompt: string,
  userMessage: string,
  history: Array<{ role: string; content: string }> = [],
): Promise<{ text: string; usage: Record<string, number> }> {
  const isOllama = provider.name === "Ollama";
  const safeHistory = history
    .filter((m) => (m?.role === "user" || m?.role === "assistant") && typeof m?.content === "string")
    .slice(-8)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 6000) }));
  const body: Record<string, unknown> = {
    model: provider.model,
    messages: [
      { role: "system", content: systemPrompt },
      ...safeHistory,
      { role: "user", content: userMessage },
    ],
    temperature: 0.6,
    max_tokens: 6000,
  };
  if (isOllama) body.stream = false;

  const response = await fetch(provider.endpoint, {
    method: "POST",
    headers: provider.headers(provider.apiKey || ""),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Erreur API ${provider.name} ${response.status}: ${errText.slice(0, 200)}`);
  }
  const data = await response.json() as Record<string, unknown>;
  const text = extractText(data);
  if (!text) throw new Error("Réponse vide de l'assistant IA");
  const usage = (data.usage || {}) as Record<string, number>;
  return { text, usage };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const payload = await req.json();
    const action: string = payload?.action || "improve";
    const text: string = (payload?.text || "").toString();
    const instruction: string = (payload?.instruction || "").toString();
    const targetLang: string = (payload?.targetLang || "anglais").toString();
    const targetTone: string = (payload?.targetTone || "professionnel").toString();
    const context: string = (payload?.context || "").toString();
    const history: Array<{ role: string; content: string }> = Array.isArray(payload?.history)
      ? payload.history
      : [];
    const userId = parseInt(String(payload?.userId || "0"), 10) || null;

    if (action !== "write" && action !== "outline" && !text.trim()) {
      return new Response(
        JSON.stringify({ error: "Le document est vide. Écrivez du texte avant d'utiliser l'assistant." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: config } = await supabase
      .from("zifek")
      .select("xai_api_key, openrouter_api_key, openai_api_key, ollama_api_key, ollama_endpoint, active_ai_provider")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();

    const providers = getProviders();
    let active: AiProvider | null = null;

    if (config) {
      // 🔑 Fournisseur ACTIVÉ par le SuperAdmin en priorité, autres en secours.
      const preferred = String(config.active_ai_provider || "xai").trim() || "xai";
      const order = [preferred, "xai", "openrouter", "openai", "ollama_local"];
      const seen = new Set<string>();
      for (const id of order) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (id === "xai" && config.xai_api_key && String(config.xai_api_key).trim() !== "") {
          const p = providers.find((x) => x.name === "xAI")!;
          p.apiKey = config.xai_api_key;
          active = p;
          break;
        }
        if (id === "openrouter" && config.openrouter_api_key && String(config.openrouter_api_key).trim() !== "") {
          const p = providers.find((x) => x.name === "OpenRouter")!;
          p.apiKey = config.openrouter_api_key;
          active = p;
          break;
        }
        if (id === "openai" && config.openai_api_key && String(config.openai_api_key).trim() !== "") {
          const p = providers.find((x) => x.name === "OpenAI")!;
          p.apiKey = config.openai_api_key;
          active = p;
          break;
        }
        if (id === "ollama_local" && config.ollama_endpoint) {
          const p = providers.find((x) => x.name === "Ollama")!;
          p.apiKey = config.ollama_api_key || "";
          p.endpoint = `${config.ollama_endpoint}/api/chat`;
          active = p;
          break;
        }
      }
    }

    if (!active) {
      return new Response(
        JSON.stringify({
          error:
            "Aucune clé API IA n'est configurée. Ajoutez une clé xAI (Grok) dans les paramètres du superadmin pour activer l'assistant.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    let userMessage = text;
    if (action === "translate") {
      userMessage = `Traduis le texte suivant en ${targetLang} :\n\n${text}`;
    } else if (action === "tone") {
      userMessage = `Réécris le texte suivant avec un ton ${targetTone} :\n\n${text}`;
    } else if (action === "write" || action === "outline") {
      userMessage = text || instruction || "Rédige un document professionnel.";
    }

    const isChat = action === "chat";
    const systemPrompt = isChat
      ? buildChatSystemPrompt(instruction || "word", context)
      : buildSystemPrompt(action, action === "translate" || action === "tone" ? undefined : instruction);
    const startedAt = Date.now();
    const { text: rawResult, usage } = await callProvider(
      active,
      systemPrompt,
      userMessage,
      isChat ? history : [],
    );

    // Journalisation de l'usage IA (tokens, durée, utilisateur) pour le superadmin.
    try {
      await supabase.from("zifek_api_logs").insert({
        provider: active.name,
        model: active.model,
        endpoint: active.endpoint,
        request_tokens: usage.prompt_tokens || usage.input_tokens || 0,
        response_tokens: usage.completion_tokens || usage.output_tokens || 0,
        duration_ms: Date.now() - startedAt,
        status: "success",
        user_id: userId,
      });
    } catch { /* best-effort */ }

    return new Response(
      JSON.stringify({ result: stripFences(rawResult), provider: active.name }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[document-ai] Error:", message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
