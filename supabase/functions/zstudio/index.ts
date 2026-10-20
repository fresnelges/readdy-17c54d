import "jsr:@supabase/supabase-js@2";

// ─────────────────────────────────────────────────────────────
// ZSTUDIO — Studio créatif IA de Zifek (moteur de contenu texte/stratégie)
// ─────────────────────────────────────────────────────────────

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
  bodyBuilder: (model: string, system: string, user: string, maxTokens: number) => Record<string, unknown>;
}

function getProviders(): AiProvider[] {
  const openAiLike = (name: string, endpoint: string, model: string): AiProvider => ({
    name,
    apiKey: null,
    endpoint,
    model,
    headers: (key: string) => ({
      "Content-Type": "application/json",
      "Authorization": `Bearer ${key}`,
    }),
    bodyBuilder: (m, system, user, maxTokens) => ({
      model: m,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      temperature: 0.8,
      max_tokens: maxTokens,
    }),
  });

  return [
    { ...openAiLike("xAI", "https://api.x.ai/v1/chat/completions", "grok-4.6") },
    {
      ...openAiLike("OpenRouter", "https://openrouter.ai/api/v1/chat/completions", "openai/gpt-4o-mini"),
      headers: (key: string) => ({
        "Content-Type": "application/json",
        "Authorization": `Bearer ${key}`,
        "HTTP-Referer": "https://zifek.fr",
        "X-Title": "Zifek ZStudio",
      }),
    },
    openAiLike("OpenAI", "https://api.openai.com/v1/chat/completions", "gpt-4o-mini"),
    {
      name: "Ollama",
      apiKey: null,
      endpoint: "",
      model: "llama3.2",
      headers: () => ({ "Content-Type": "application/json" }),
      bodyBuilder: (m, system, user) => ({
        model: m,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        stream: false,
      }),
    },
  ];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function resolveProvider(supabase: any): Promise<AiProvider | null> {
  const { data: cfg } = await supabase
    .from("zifek")
    .select("xai_api_key, openrouter_api_key, openai_api_key, ollama_api_key, ollama_endpoint, active_ai_provider")
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!cfg) return null;
  const providers = getProviders();

  const pick = (id: string): AiProvider | null => {
    if (id === "xai" && cfg.xai_api_key && String(cfg.xai_api_key).trim()) {
      const p = providers.find((x) => x.name === "xAI")!;
      p.apiKey = cfg.xai_api_key;
      return p;
    }
    if (id === "openrouter" && cfg.openrouter_api_key && String(cfg.openrouter_api_key).trim()) {
      const p = providers.find((x) => x.name === "OpenRouter")!;
      p.apiKey = cfg.openrouter_api_key;
      return p;
    }
    if (id === "openai" && cfg.openai_api_key && String(cfg.openai_api_key).trim()) {
      const p = providers.find((x) => x.name === "OpenAI")!;
      p.apiKey = cfg.openai_api_key;
      return p;
    }
    if (id === "ollama_local" && cfg.ollama_endpoint) {
      const p = providers.find((x) => x.name === "Ollama")!;
      p.apiKey = cfg.ollama_api_key || "";
      p.endpoint = `${cfg.ollama_endpoint}/api/chat`;
      return p;
    }
    return null;
  };

  // 🔑 Fournisseur ACTIVÉ par le SuperAdmin en premier, puis secours.
  const preferred = String(cfg.active_ai_provider || "xai").trim() || "xai";
  const order = [preferred, "xai", "openrouter", "openai", "ollama_local"];
  const seen = new Set<string>();
  for (const id of order) {
    if (seen.has(id)) continue;
    seen.add(id);
    const p = pick(id);
    if (p) return p;
  }
  return null;
}

async function callAi(provider: AiProvider, systemPrompt: string, userMessage: string, maxTokens = 1800): Promise<string> {
  const body = provider.bodyBuilder(provider.model, systemPrompt, userMessage, maxTokens);
  const res = await fetch(provider.endpoint, {
    method: "POST",
    headers: provider.headers(provider.apiKey || ""),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`AI ${provider.name} error ${res.status}`);
  const data = await res.json() as Record<string, unknown>;
  const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
  if (choices?.[0]?.message?.content) return choices[0].message.content;
  const msg = data.message as { content?: string } | undefined;
  if (msg?.content) return msg.content;
  return "";
}

function parseJsonBlock<T>(text: string): T | null {
  if (!text) return null;
  const cleaned = text.replace(/```json/gi, "```").replace(/```/g, "").trim();
  const objStart = cleaned.indexOf("{");
  const arrStart = cleaned.indexOf("[");
  let start = -1;
  let open = "";
  let close = "";
  if (objStart >= 0 && (arrStart < 0 || objStart < arrStart)) { start = objStart; open = "{"; close = "}"; }
  else if (arrStart >= 0) { start = arrStart; open = "["; close = "]"; }
  if (start < 0) return null;
  let depth = 0;
  for (let i = start; i < cleaned.length; i++) {
    if (cleaned[i] === open) depth++;
    else if (cleaned[i] === close) {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(cleaned.slice(start, i + 1)) as T;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function json(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const LANG_LABEL: Record<string, string> = {
  fr: "français", en: "anglais", ar: "arabe", es: "espagnol", pt: "portugais", de: "allemand",
};

interface Factsheet {
  name?: string;
  kind?: string;
  category?: string;
  price?: string;
  description?: string;
  url?: string;
  features?: string[];
}

function factsheetBlock(f: Factsheet | null): string {
  if (!f) return "Aucune donnée produit/service fournie.";
  return [
    f.name ? `Nom : ${f.name}` : "",
    f.kind ? `Type : ${f.kind}` : "",
    f.category ? `Catégorie : ${f.category}` : "",
    f.price ? `Prix réel : ${f.price}` : "",
    f.description ? `Description : ${f.description}` : "",
    f.features?.length ? `Caractéristiques : ${f.features.join(", ")}` : "",
    f.url ? `Lien : ${f.url}` : "",
  ].filter(Boolean).join("\n");
}

const NO_INVENT_RULE =
  "RÈGLE ABSOLUE : n'invente JAMAIS de caractéristiques, certifications, prix, promotions ni disponibilité. Utilise UNIQUEMENT les informations réelles fournies. Si une donnée manque (prix, promo), ne l'invente pas et ne la mentionne pas.";

function adCopySystem(language: string, objective: string, platforms: string[], tone: string): string {
  return `Tu es un copywriter publicitaire senior. Objectif de la campagne : ${objective || "notoriété"}.
Ton : ${tone || "professionnel et chaleureux"}. Langue : ${LANG_LABEL[language] || language}.
Plateformes visées : ${platforms.join(", ") || "général"}.

${NO_INVENT_RULE}

Adapte la longueur et le style à chaque plateforme (Instagram engageant, LinkedIn pro, TikTok court et rythmé).
Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"caption":"légende principale","short_text":"texte court (1-2 phrases)","long_text":"texte long structuré avec accroche, bénéfices, appel à l'action","call_to_action":"CTA court","per_platform":{"instagram":{"caption":"","hashtags":["#..."]},"tiktok":{"caption":"","hashtags":["#..."]}}}`;
}

function hashtagsSystem(language: string): string {
  return `Tu es un expert en visibilité réseaux sociaux. Génère des hashtags COHÉRENTS avec le sujet (produit, secteur, localisation, tendance, marque).
Langue : ${LANG_LABEL[language] || language}. Mélange français, arabe translittéré et anglais selon le secteur.
Ne génère PAS de hashtags trompeurs ou hors-sujet.
Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"hashtags":["#Exemple","#Autre"]}`;
}

function sloganSystem(language: string, tone: string): string {
  return `Tu es un directeur de création. Propose des SLOGANS mémorables et courts.
Langue : ${LANG_LABEL[language] || language}. Ton : ${tone || "élégant"}.
${NO_INVENT_RULE}
Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"slogans":["Slogan 1","Slogan 2","Slogan 3"]}`;
}

function campaignSystem(language: string, objective: string, platforms: string[], season: string, style: string): string {
  return `Tu es un directeur artistique et stratège de campagne. Prépare une CAMPAGNE COMPLÈTE.
Objectif : ${objective || "générer des ventes"}. Plateformes : ${platforms.join(", ") || "réseaux sociaux"}.
Saison / occasion : ${season || "aucune"}. Style visuel : ${style || "élégant contemporain"}. Langue : ${LANG_LABEL[language] || language}.
${NO_INVENT_RULE}

Prépare un concept, un slogan, une légende, des hashtags, un CTA, un storyboard vidéo (5 plans) et des prompts visuels (image + vidéo).
Le storyboard doit décrire cadrage, mouvement et transition de chaque plan.
Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"concept":"idée créative de la campagne","slogan":"...","caption":"...","hashtags":["#..."],"cta":"...","storyboard":[{"scene":1,"description":"...","camera":"plan moyen","transition":"fondu","duration":3}],"image_prompt":"prompt visuel détaillé en anglais","video_prompt":"prompt vidéo détaillé en anglais","variants":["variante 1","variante 2"]}`;
}

function sketchSystem(language: string, style: string, environment: string, pose: string, modelType: string): string {
  return `Tu es un prompt engineer spécialisé mode. À partir de la DESCRIPTION d'un CROQUIS de vêtement, construis un PROMPT VISUEL TRÈS DÉTAILLÉ (en anglais) pour générer une photo de mode réaliste.
${NO_INVENT_RULE}

RÈGLE CRITIQUE : CONSERVER le design original (silhouette, coupe, manches, col, longueur, motifs, couleurs, matières, détails, accessoires). Ne pas transformer arbitrairement le vêtement.

Paramètres : type de modèle=${modelType || "femme"}, style=${style || "studio"}, environnement=${environment || "studio"}, pose=${pose || "debout"}.
Langue des libellés secondaires : ${LANG_LABEL[language] || language}.
Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"image_prompt":"...","preserved_details":["coupe","couleur"]}`;
}

function garmentSystem(language: string, style: string, environment: string, pose: string, modelType: string): string {
  return `Tu es un prompt engineer spécialisé mode. À partir de la DESCRIPTION d'une PHOTO D'UN VÊTEMENT RÉEL, construis un PROMPT VISUEL (en anglais) pour générer une photo d'un MANNEQUIN PORTANT ce vêtement.
${NO_INVENT_RULE}

RÈGLE CRITIQUE : CONSERVER fidèlement couleur, forme, coupe, motifs, texture, broderies, boutons, fermetures, manches et longueur du vêtement réel.

Paramètres : type de modèle=${modelType || "femme"}, style=${style || "studio"}, environnement=${environment || "studio"}, pose=${pose || "debout"}.
Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"image_prompt":"...","preserved_details":["texture","broderies"]}`;
}

function lookbookSystem(language: string): string {
  return `Tu es rédacteur de catalogues de mode. À partir d'une collection (liste de pièces) et d'un contexte de marque, rédige les textes d'un LOOKBOOK numérique.
Langue : ${LANG_LABEL[language] || language}.
${NO_INVENT_RULE}

Pour chaque pièce : un titre court, une description élégante (2-3 phrases) et une référence.
Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"title":"titre du lookbook","intro":"introduction","pages":[{"ref":"REF001","title":"...","description":"..."}]}`;
}

interface AssistantMessage { role?: string; content?: string; }
function assistantSystem(language: string, context: string): string {
  return `Tu es « ZStudio AI », l'assistant créatif intégré du studio ZStudio (Zifek).
Tu aides commerçants, créateurs, stylistes et modélistes à produire leurs contenus marketing (images, vidéos, publicités, publications, campagnes).
Langue : ${LANG_LABEL[language] || language}.

${NO_INVENT_RULE}

CONTEXTE DU STUDIO (peut être vide) :
${context || "Aucun contexte fourni."}

Comportement :
- Réponds de façon concise, concrète et actionnable.
- Quand l'utilisateur veut créer quelque chose, propose les OPTIONS exactes qu'il peut générer (image, vidéo, caption, hashtags, story, slogan, campagne complète) et recommande un parcours.
- Tu ne déclenches RIEN toi-même : tu guides et tu suggères des actions.
- Ne prétends jamais avoir publié ou généré quelque chose.

Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"reply":"ta réponse en langage naturel","suggestions":["Créer une image","Générer une vidéo"],"actions":["create_image","create_video"]}`;
}

interface FactsheetInput { factsheet?: Factsheet; }

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json() as Record<string, unknown>;
    const action = String(body.action || "");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseUrl, serviceKey);

    const provider = await resolveProvider(supabase);
    if (!provider || provider.apiKey === null || provider.apiKey === "") {
      return json({ error: "no_ai_provider", message: "Aucun moteur IA n'est configuré pour la plateforme." });
    }

    const language = String(body.language || "fr");
    const input = body as FactsheetInput;
    const platforms = Array.isArray(body.platforms) ? (body.platforms as string[]) : [];
    const facts = factsheetBlock((body.factsheet as Factsheet) || null);
    const subject = String(body.subject || input.factsheet?.name || "").trim();

    if (action === "ad_copy") {
      if (!subject) return json({ error: "missing_subject", message: "Sujet manquant." });
      const raw = await callAi(
        provider,
        adCopySystem(language, String(body.objective || ""), platforms, String(body.tone || "")),
        `Sujet : ${subject}\nFiche réelle :\n${facts}`,
        2200,
      );
      const parsed = parseJsonBlock<Record<string, unknown>>(raw) || {};
      return json({ ...parsed, provider: provider.name });
    }

    if (action === "hashtags") {
      if (!subject) return json({ error: "missing_subject", message: "Sujet manquant." });
      const count = Number(body.count) || 15;
      const raw = await callAi(
        provider,
        hashtagsSystem(language),
        `Sujet : ${subject}\nCatégorie : ${input.factsheet?.category || ""}\nLocalisation : ${String(body.location || "")}\nNombre souhaité : ${count}`,
        900,
      );
      const parsed = parseJsonBlock<{ hashtags?: string[] }>(raw) || {};
      const hashtags = Array.isArray(parsed.hashtags)
        ? parsed.hashtags.map((h) => (String(h).startsWith("#") ? String(h) : `#${String(h)}`)).slice(0, count)
        : [];
      return json({ hashtags, provider: provider.name });
    }

    if (action === "slogan") {
      if (!subject) return json({ error: "missing_subject", message: "Sujet manquant." });
      const raw = await callAi(
        provider,
        sloganSystem(language, String(body.tone || "")),
        `Sujet : ${subject}\nNombre souhaité : ${Number(body.count) || 5}\nContexte :\n${facts}`,
        800,
      );
      const parsed = parseJsonBlock<{ slogans?: string[] }>(raw) || {};
      return json({ slogans: Array.isArray(parsed.slogans) ? parsed.slogans.map(String) : [], provider: provider.name });
    }

    if (action === "campaign") {
      if (!subject) return json({ error: "missing_subject", message: "Sujet manquant." });
      const raw = await callAi(
        provider,
        campaignSystem(language, String(body.objective || ""), platforms, String(body.season || ""), String(body.style || "")),
        `Sujet : ${subject}\nFiche réelle :\n${facts}`,
        2600,
      );
      const parsed = parseJsonBlock<Record<string, unknown>>(raw) || {};
      return json({ ...parsed, provider: provider.name });
    }

    if (action === "sketch_prompt" || action === "garment_prompt") {
      const description = String(body.description || "").trim();
      if (!description) return json({ error: "missing_description", message: "Décrivez le vêtement." });
      const system = action === "sketch_prompt"
        ? sketchSystem(language, String(body.style || ""), String(body.environment || ""), String(body.pose || ""), String(body.modelType || ""))
        : garmentSystem(language, String(body.style || ""), String(body.environment || ""), String(body.pose || ""), String(body.modelType || ""));
      const raw = await callAi(provider, system, `Description du vêtement : ${description}`, 1400);
      const parsed = parseJsonBlock<Record<string, unknown>>(raw) || {};
      return json({ ...parsed, provider: provider.name });
    }

    if (action === "lookbook_copy") {
      const collection = String(body.collection || "").trim();
      const items = Array.isArray(body.items) ? body.items : [];
      if (!collection && items.length === 0) return json({ error: "empty_collection", message: "Collection vide." });
      const raw = await callAi(
        provider,
        lookbookSystem(language),
        `Collection : ${collection}\nPièces : ${JSON.stringify(items).slice(0, 4000)}`,
        2400,
      );
      const parsed = parseJsonBlock<Record<string, unknown>>(raw) || {};
      return json({ ...parsed, provider: provider.name });
    }

    if (action === "assistant") {
      const messages = Array.isArray(body.messages) ? (body.messages as AssistantMessage[]) : [];
      const lastUser = [...messages].reverse().find((m) => (m.role || "user") === "user");
      const userText = String(lastUser?.content || body.message || "").trim();
      if (!userText) return json({ error: "empty_message", message: "Écrivez votre demande." });
      const context = String(body.context || "").slice(0, 4000);
      const history = messages
        .slice(-8)
        .map((m) => `${m.role === "assistant" ? "Assistant" : "Utilisateur"}: ${String(m.content || "")}`)
        .join("\n");
      const raw = await callAi(
        provider,
        assistantSystem(language, context),
        history || userText,
        1600,
      );
      const parsed = parseJsonBlock<Record<string, unknown>>(raw) || {};
      const reply = String(parsed.reply || raw || "Je n'ai pas pu répondre.");
      const suggestions = Array.isArray(parsed.suggestions) ? (parsed.suggestions as unknown[]).map(String) : [];
      const actions = Array.isArray(parsed.actions) ? (parsed.actions as unknown[]).map(String) : [];
      return json({ reply, suggestions, actions, provider: provider.name });
    }

    return json({ error: "unknown_action", message: `Action inconnue : ${action}` });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[zstudio]", msg);
    return json({ error: "zstudio_failed", message: msg }, 500);
  }
});
