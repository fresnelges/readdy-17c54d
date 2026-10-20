import "jsr:@supabase/supabase-js@2";

// ─────────────────────────────────────────────────────────────
// ZIFEK AI CONTENT STUDIO — moteur de génération
// Prend une idée / un prompt / un script existant et produit :
//   - un script structuré (intro, développement, transitions, conclusion)
//   - un découpage en scènes (durée, prompt visuel, voix off)
// Les moteurs texte utilisent la configuration IA de la plateforme (table zifek).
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
      temperature: 0.7,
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
        "X-Title": "Zifek AI Content Studio",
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
async function resolveProviders(supabase: any): Promise<AiProvider[]> {
  const { data: cfg } = await supabase
    .from("zifek")
    .select("xai_api_key, openrouter_api_key, openai_api_key, ollama_api_key, ollama_endpoint, active_ai_provider")
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!cfg) return [];
  const providers = getProviders();
  const list: AiProvider[] = [];
  if (cfg.xai_api_key && String(cfg.xai_api_key).trim()) {
    const p = providers.find((x) => x.name === "xAI")!;
    p.apiKey = cfg.xai_api_key;
    list.push(p);
  }
  if (cfg.openrouter_api_key && String(cfg.openrouter_api_key).trim()) {
    const p = providers.find((x) => x.name === "OpenRouter")!;
    p.apiKey = cfg.openrouter_api_key;
    list.push(p);
  }
  if (cfg.openai_api_key && String(cfg.openai_api_key).trim()) {
    const p = providers.find((x) => x.name === "OpenAI")!;
    p.apiKey = cfg.openai_api_key;
    list.push(p);
  }
  if (cfg.ollama_api_key !== null && cfg.ollama_endpoint) {
    const p = providers.find((x) => x.name === "Ollama")!;
    p.apiKey = cfg.ollama_api_key || "";
    p.endpoint = `${cfg.ollama_endpoint}/api/chat`;
    list.push(p);
  }

  // 🔑 Le fournisseur ACTIVÉ par le SuperAdmin passe en tête de liste ; les
  // autres restent en secours automatique si celui-ci échoue.
  const prefId = String(cfg.active_ai_provider || "xai").trim() || "xai";
  const prefName: Record<string, string> = {
    xai: "xAI",
    openrouter: "OpenRouter",
    openai: "OpenAI",
    ollama_local: "Ollama",
  };
  const wanted = prefName[prefId];
  if (wanted) {
    const idx = list.findIndex((p) => p.name === wanted);
    if (idx > 0) {
      const [preferred] = list.splice(idx, 1);
      list.unshift(preferred);
    }
  }
  return list;
}

/**
 * Appelle le moteur IA avec REPLI automatique : si le premier fournisseur
 * échoue (clé invalide, modèle indisponible, quota…), on essaie le suivant.
 * C'est ce qui évite l'erreur opaque « Edge Function returned a non-2xx
 * status code » : la génération aboutit dès qu'un moteur configuré répond.
 */
async function callAi(providers: AiProvider[], systemPrompt: string, userMessage: string, maxTokens = 2200): Promise<string> {
  let lastError: unknown = null;
  for (const provider of providers) {
    if (!provider.endpoint) continue;
    // ⚠️ Timeout PAR APPEL : sans cela, un moteur lent pouvait bloquer la
    // requête au-delà de la limite de la passerelle → « Edge Function returned
    // a non-2xx status code » (504). On échoue vite et on passe au moteur
    // suivant, ou on renvoie un message clair.
    const controller = new AbortController();
    // ⏱️ Délai allongé (90s) : le modèle xAI peut mettre du temps à rédiger un
    // script long ou un découpage détaillé. 40s était trop court et provoquait
    // des échecs « délai dépassé » sur des demandes tout à fait normales.
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      const body = provider.bodyBuilder(provider.model, systemPrompt, userMessage, maxTokens);
      const res = await fetch(provider.endpoint, {
        method: "POST",
        headers: provider.headers(provider.apiKey || ""),
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!res.ok) {
        lastError = new Error(`AI ${provider.name} error ${res.status}`);
        continue;
      }
      const data = await res.json() as Record<string, unknown>;
      const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
      if (choices?.[0]?.message?.content) return choices[0].message.content;
      const msg = data.message as { content?: string } | undefined;
      if (msg?.content) return msg.content;
      lastError = new Error(`AI ${provider.name} : réponse vide`);
    } catch (e) {
      lastError = e instanceof Error && e.name === 'AbortError'
        ? new Error(`AI ${provider.name} : délai dépassé`)
        : e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Aucun moteur IA disponible");
}

/** Extrait le premier objet / tableau JSON d'une réponse IA. */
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

interface ScriptResult { title?: string; hook?: string; script?: string; }
interface SceneResult { number?: number; script?: string; duration?: number; visual_prompt?: string; voiceover?: string; }

interface SubCueInput { scene_id?: number; number?: number; duration?: number; voiceover?: string; script?: string; }
interface SubCue { scene_id: number | null; scene_number: number | null; start: number; end: number; text: string; }
interface AssistResult { script?: string; visual_prompt?: string; narrative_prompt?: string; voiceover?: string; note?: string; }

/** Réponse JSON standard. */
function json(payload: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

/**
 * Découpage déterministe de la narration en sous-titres timecodés.
 * Sert de repli si l'IA ne renvoie pas de cues exploitables.
 */
function buildCuesFallback(scenes: SubCueInput[], wordsPerSecond: number): SubCue[] {
  const wps = wordsPerSecond > 0 ? wordsPerSecond : 2.4;
  const cues: SubCue[] = [];
  for (const s of scenes) {
    const text = String(s.voiceover || s.script || "").trim();
    if (!text) continue;
    const dur = Number(s.duration) || 5;
    const sentences = text.split(/(?<=[.!?…])\s+/).map((x) => x.trim()).filter(Boolean);
    const parts = sentences.length ? sentences : [text];
    let t = 0;
    for (const part of parts) {
      const words = part.split(/\s+/).filter(Boolean).length || 1;
      // durée réelle = mots / vitesse, plafonnée à la durée de la scène restante
      const seg = Math.min(words / wps, Math.max(0.6, dur - t));
      cues.push({
        scene_id: s.scene_id ?? null,
        scene_number: s.number ?? null,
        start: Number(t.toFixed(2)),
        end: Number((t + seg).toFixed(2)),
        text: part,
      });
      t += seg;
      if (t >= dur) break;
    }
  }
  return cues;
}

function subtitleSystem(language: string): string {
  return `Tu es un sous-titreur professionnel. On te fournit la narration de chaque scène (texte + durée en secondes).
Découpe chaque narration en SOUS-TITRES courts et lisibles (idéalement 5 à 9 mots par sous-titre, jamais plus de 12 mots), en respectant la durée.
Langue : ${LANG_LABEL[language] || language}.

Règles de synchronisation :
- Les sous-titres d'une scène doivent couvrir l'intervalle [0, durée de la scène].
- start et end sont en secondes, avec 2 décimales, sans chevauchement, start < end.
- Ne pas inventer de contenu : reprendre le texte de la narration.

Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"cues":[{"scene":1,"start":0.0,"end":2.4,"text":"..."}]}`;
}

interface BibleLike { style?: string; visualTone?: string; places?: string; era?: string; colors?: string[]; rules?: string; vocabulary?: string; }
interface CharacterLike { name?: string; description?: string; appearance?: string; voice?: string; }

function assistSystem(language: string, style: string, bible: BibleLike, characters: CharacterLike[]): string {
  const bibleLines = [
    bible.style ? `Style visuel : ${bible.style}` : "",
    bible.visualTone ? `Ambiance : ${bible.visualTone}` : "",
    bible.places ? `Lieux : ${bible.places}` : "",
    bible.era ? `Époque : ${bible.era}` : "",
    bible.colors?.length ? `Palette : ${bible.colors.join(", ")}` : "",
    bible.rules ? `Règles visuelles : ${bible.rules}` : "",
    bible.vocabulary ? `Ton / vocabulaire : ${bible.vocabulary}` : "",
  ].filter(Boolean).join("\n");

  const characterLines = characters.length
    ? characters.map((c) => `- ${c.name || "Personnage"}${c.appearance ? ` (${c.appearance})` : ""}${c.description ? ` — ${c.description}` : ""}`).join("\n")
    : "Aucun personnage défini.";

  return `Tu es un assistant créatif de studio vidéo. Tu connais la direction artistique du projet et tu appliques la demande de l'utilisateur SANS casser la cohérence.

BIBLE DU PROJET :
${bibleLines || "Non définie."}

PERSONNAGES DU PROJET :
${characterLines}

Style global : ${style || "documentaire"} · Langue : ${LANG_LABEL[language] || language}.

RÈGLE ABSOLUE DE MODIFICATION LOCALE : ne modifie QUE ce que la demande cible (ex : "plus cinématographique" → améliore surtout le prompt visuel ; "raccourcis" → réduis la longueur ; "change la voix" → adapte la voix off). Préserve tout le reste.
Garde les personnages, lieux, époque et couleurs de la Bible cohérents avec toute modification.

Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"script":"texte de la scène (si modifié, sinon l'original)","visual_prompt":"prompt visuel de la scène","narrative_prompt":"contexte narratif","voiceover":"texte de la voix off","note":"courte explication de ce qui a été changé"}`;
}

const LANG_LABEL: Record<string, string> = {
  fr: "français", en: "anglais", ar: "arabe", es: "espagnol", pt: "portugais", de: "allemand",
};

function scriptSystem(language: string, duration: number, style: string, narration: boolean, audience: string): string {
  return `Tu es un scénariste professionnel de contenus vidéo.
Langue de sortie : ${LANG_LABEL[language] || language}.
Style demandé : ${style || "documentaire moderne et captivant"}.
Durée cible de narration : environ ${duration} secondes.
Narration parlée : ${narration ? "oui" : "non"}.
Public cible : ${audience || "grand public"}.

Rédige un script COMPLET et rythmé, structuré en : une accroche (hook) forte, une introduction, un développement fluide avec transitions, et une conclusion avec appel à l'action.
Le nombre de mots doit correspondre à la durée cible (environ 2,3 mots par seconde de narration, donc ~${Math.round(duration * 2.3)} mots).

Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"title": "titre accrocheur", "hook": "phrase d'accroche", "script": "script complet avec paragraphes séparés par \\n\\n"}`;
}

function sceneSystem(language: string, sceneLength: number, style: string): string {
  return `Tu es un chef de production vidéo. Découpe le script fourni en SCÈNES de ${sceneLength} secondes environ.
Langue : ${LANG_LABEL[language] || language}. Style visuel : ${style || "cinématographique"}.

Pour CHAQUE scène, fournis un prompt visuel TRÈS DÉTAILLÉ (environnement, époque, personnages, vêtements, action, caméra, lumière, ambiance, style, mouvement) ET la voix off correspondante.

Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"scenes":[{"number":1,"script":"texte de la scène","duration":${sceneLength},"visual_prompt":"prompt visuel détaillé","voiceover":"texte à dire"}]}`;
}

// ─────────────────────────────────────────────────────────────
// MOTEUR IMAGINE (xAI) — vidéo & images
// Vidéo : POST /v1/videos/generations → request_id, puis GET /v1/videos/{id} (poll).
// Images : POST /v1/images/generations (synchrone).
// Clé utilisée : xai_api_key de la table zifek (config plateforme).
// ─────────────────────────────────────────────────────────────

const XAI_VIDEO_MODEL = "grok-imagine-video-1.5";
const XAI_IMAGE_MODEL = "grok-imagine-image-2.0";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getXaiKey(supabase: any): Promise<string | null> {
  const { data: cfg } = await supabase
    .from("zifek")
    .select("xai_api_key")
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();
  const key = cfg?.xai_api_key;
  return key && String(key).trim() ? String(key).trim() : null;
}

function xaiErrorMessage(data: Record<string, unknown>, status: number): string {
  const err = data?.error as Record<string, unknown> | string | undefined;
  if (typeof err === "string") return err;
  if (err && typeof err === "object" && err.message) return String(err.message);
  if (data?.message) return String(data.message);
  return `xAI error ${status}`;
}

async function startXaiVideo(
  apiKey: string,
  p: { prompt: string; duration?: number; aspectRatio?: string; resolution?: string; image?: string; generateAudio?: boolean },
): Promise<string> {
  const payload: Record<string, unknown> = { model: XAI_VIDEO_MODEL, prompt: p.prompt };
  if (p.duration) payload.duration = Math.max(1, Math.min(15, Math.round(p.duration)));
  if (p.aspectRatio) payload.aspect_ratio = p.aspectRatio;
  if (p.resolution) payload.resolution = p.resolution;
  if (p.image) payload.image = p.image;
  if (p.generateAudio === false) payload.generate_audio = false;
  const res = await fetch("https://api.x.ai/v1/videos/generations", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => Object()) as Record<string, unknown>;
  if (!res.ok) throw new Error(xaiErrorMessage(data, res.status));
  const id = data.request_id ? String(data.request_id) : "";
  if (!id) throw new Error("xAI n'a pas renvoyé d'identifiant de génération.");
  return id;
}

async function pollXaiVideo(apiKey: string, requestId: string): Promise<{ status: string; videoUrl: string | null; duration: number | null; error: string | null }> {
  const res = await fetch(`https://api.x.ai/v1/videos/${encodeURIComponent(requestId)}`, {
    headers: { "Authorization": `Bearer ${apiKey}` },
  });
  const data = await res.json().catch(() => Object()) as Record<string, unknown>;
  if (!res.ok) throw new Error(xaiErrorMessage(data, res.status));
  const status = String(data.status || "pending");
  const video = data.video as Record<string, unknown> | undefined;
  return {
    status,
    videoUrl: video?.url ? String(video.url) : null,
    duration: video?.duration != null ? Number(video.duration) : null,
    error: status === "failed" ? xaiErrorMessage(data, 200) : null,
  };
}

async function generateXaiImages(
  apiKey: string,
  p: { prompt: string; n?: number; aspectRatio?: string; resolution?: string; quality?: string },
): Promise<string[]> {
  const payload: Record<string, unknown> = { model: XAI_IMAGE_MODEL, prompt: p.prompt, response_format: "url" };
  if (p.n) payload.n = Math.max(1, Math.min(10, p.n));
  if (p.aspectRatio) payload.aspect_ratio = p.aspectRatio;
  if (p.resolution) payload.resolution = p.resolution;
  if (p.quality && ["low", "medium", "auto"].includes(p.quality)) payload.quality = p.quality;
  const res = await fetch("https://api.x.ai/v1/images/generations", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => Object()) as Record<string, unknown>;
  if (!res.ok) throw new Error(xaiErrorMessage(data, res.status));
  const arr = Array.isArray(data.data) ? (data.data as Array<Record<string, unknown>>) : [];
  return arr
    .map((d) => (d?.url ? String(d.url) : d?.b64_json ? `data:image/jpeg;base64,${String(d.b64_json)}` : ""))
    .filter(Boolean);
}

/**
 * Édition d'image (image-to-image) via xAI /v1/images/edits.
 *   - 1 image source : champ `image` (objet { url, type }).
 *   - 2 à 5 images   : champ `images` (tableau d'objets { url }).
 * Les prompts peuvent référencer <IMAGE_0>, <IMAGE_1>, … dans l'ordre fourni.
 */
async function editXaiImages(
  apiKey: string,
  p: { prompt: string; images: string[]; aspectRatio?: string; resolution?: string; quality?: string },
): Promise<string[]> {
  const imgs = (p.images || []).filter(Boolean).slice(0, 5);
  if (imgs.length === 0) throw new Error("Aucune image source fournie pour l'édition.");
  const payload: Record<string, unknown> = { model: XAI_IMAGE_MODEL, prompt: p.prompt };
  if (imgs.length === 1) {
    payload.image = { url: imgs[0], type: "image_url" };
  } else {
    payload.images = imgs.map((url) => ({ url }));
  }
  if (p.aspectRatio) payload.aspect_ratio = p.aspectRatio;
  if (p.resolution) payload.resolution = p.resolution;
  if (p.quality && ["low", "medium", "auto"].includes(p.quality)) payload.quality = p.quality;
  const res = await fetch("https://api.x.ai/v1/images/edits", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}` },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => Object()) as Record<string, unknown>;
  if (!res.ok) throw new Error(xaiErrorMessage(data, res.status));
  const arr = Array.isArray(data.data) ? (data.data as Array<Record<string, unknown>>) : [];
  return arr
    .map((d) => (d?.url ? String(d.url) : d?.b64_json ? `data:image/jpeg;base64,${String(d.b64_json)}` : ""))
    .filter(Boolean);
}

// ─────────────────────────────────────────────────────────────
// STOCKAGE DURABLE (SeaweedFS — S3 compatible)
// Les URLs xAI (vidéos/images/audio) sont temporaires : on les re-télécharge
// côté serveur puis on les ré-héberge sur le stockage Zifek pour obtenir des
// liens permanents. Signature AWS V4 (identique au reste de la plateforme).
// ─────────────────────────────────────────────────────────────

const SEAWEED_ENDPOINT = "https://seaweedfs-oriq.srv1134875.hstgr.cloud";
const SEAWEED_BUCKET = "product-media";
const SEAWEED_ACCESS_KEY = "475EaexzEXNjXUtZFxBR";
const SEAWEED_SECRET_KEY = "fQDZDREd3jtDsmyQ5vnGe7TjIKO8FFTq";
const SEAWEED_REGION = "us-east-1";

function hexEncode(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const buf = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return hexEncode(await crypto.subtle.digest("SHA-256", buf));
}

async function hmacBytes(secret: Uint8Array, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return new Uint8Array(sig);
}

async function seaweedSigningKey(dateStamp: string): Promise<Uint8Array> {
  const kDate = await hmacBytes(new TextEncoder().encode("AWS4" + SEAWEED_SECRET_KEY), dateStamp);
  const kRegion = await hmacBytes(kDate, SEAWEED_REGION);
  const kService = await hmacBytes(kRegion, "s3");
  return await hmacBytes(kService, "aws4_request");
}

function sanitizeSeaweedName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const base = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "bin";
  const clean = base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "fichier";
  return `${clean}-${crypto.randomUUID().slice(0, 6)}.${ext || "bin"}`;
}

/** Ré-héberge un tableau d'octets sur le stockage Zifek et renvoie l'URL permanente. */
async function uploadToSeaweed(data: Uint8Array, fileName: string, contentType: string, folder: string): Promise<string> {
  const safeName = sanitizeSeaweedName(fileName);
  const objectPath = `${folder.replace(/^\/+|\/+$/g, "")}/${safeName}`;
  const s3Path = `/${SEAWEED_BUCKET}/${objectPath}`;
  const host = new URL(SEAWEED_ENDPOINT).host;
  const now = new Date();
  const dateAmz = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = dateAmz.slice(0, 8);
  const payloadHash = await sha256Hex(data);
  const headers: Record<string, string> = {
    "Host": host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": dateAmz,
    "Content-Type": contentType,
    "x-amz-acl": "public-read",
  };
  const signedHeaders = Object.keys(headers).map((k) => k.toLowerCase()).sort().join(";");
  const canonicalHeaders = Object.keys(headers)
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
    .map((k) => `${k.toLowerCase()}:${headers[k].trim()}`)
    .join("\n") + "\n";
  const canonicalRequest = ["PUT", s3Path, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const credentialScope = `${dateStamp}/${SEAWEED_REGION}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", dateAmz, credentialScope, await sha256Hex(canonicalRequest)].join("\n");
  const signature = hexEncode(await hmacBytes(await seaweedSigningKey(dateStamp), stringToSign));
  const authorization = `AWS4-HMAC-SHA256 Credential=${SEAWEED_ACCESS_KEY}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const resp = await fetch(`${SEAWEED_ENDPOINT}/${SEAWEED_BUCKET}/${objectPath}`, {
    method: "PUT",
    headers: { ...headers, Authorization: authorization },
    body: data,
  });
  if (!resp.ok) {
    const t = await resp.text().catch(() => "");
    throw new Error(`Stockage ${resp.status}: ${t.slice(0, 160)}`);
  }
  return `${SEAWEED_ENDPOINT}/${SEAWEED_BUCKET}/${objectPath}`;
}

/** Télécharge une URL temporaire puis la ré-héberge de façon permanente. */
async function persistRemoteMedia(url: string, fileName: string, contentType: string, folder: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Téléchargement impossible (${res.status})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  const ct = contentType && contentType !== "application/octet-stream"
    ? contentType
    : (res.headers.get("content-type") || "application/octet-stream");
  return uploadToSeaweed(bytes, fileName, ct, folder);
}

interface BrollIdea { label?: string; prompt?: string; }
function brollSystem(language: string, style: string): string {
  return `Tu es un directeur photo. À partir d'une narration et d'un contexte, propose entre 4 et 6 PLANS B-ROLL (plans d'illustration) pertinents qui enrichiraient la vidéo.
Langue des libellés : ${LANG_LABEL[language] || language}. Style : ${style || "documentaire cinématographique"}.
Chaque plan = un libellé court + un PROMPT VISUEL DÉTAILLÉ en anglais (sujet, environnement, action, cadrage, lumière, ambiance, style).

Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"ideas":[{"label":"Ville en pleine transformation","prompt":"..."}]}`;
}

interface RepurposePlatform { title?: string; description?: string; hashtags?: string[]; }
interface RepurposeResult {
  hook?: string;
  platforms?: Record<string, RepurposePlatform>;
  shorts?: Record<string, number[]>;
}
function repurposeSystem(language: string, style: string): string {
  return `Tu es un stratège de contenu social media. À partir d'une vidéo (titre + script + scènes), produis les métadonnées de publication de chaque plateforme.
Langue : ${LANG_LABEL[language] || language}. Style : ${style || "documentaire"}.

Adapte le ton et les formats :
- youtube : titre SEO (<=100 car.), description détaillée, hashtags pertinents
- youtube_shorts : titre court accrocheur, description brève, hashtags
- tiktok : hook très court, caption dynamique, hashtags tendance
- instagram : caption engageante, hashtags
- facebook : description plus conversationnelle
- linkedin : ton professionnel

Produis aussi "shorts" : sélectionne, PAR NUMÉRO DE SCÈNE, les scènes les plus marquantes pour des versions de 60, 30 et 15 secondes (versions courtes liées au même projet).

Réponds UNIQUEMENT en JSON valide, sans texte autour, au format exact :
{"hook":"...","platforms":{"youtube":{"title":"","description":"","hashtags":["#..."]},"youtube_shorts":{},"tiktok":{},"instagram":{},"facebook":{},"linkedin":{}},"shorts":{"60":[1,2,3],"30":[1,3],"15":[5]}}`;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json() as Record<string, unknown>;
    const action = String(body.action || "generate");

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseUrl, serviceKey);

    // ── Actions Imagine (vidéo / images) — clé xAI requise ──
    const xaiKey = await getXaiKey(supabase);

    // ── Rendre un média durable : on re-télécharge puis on ré-héberge ──
    if (action === "persist_media") {
      const src = String(body.url || "").trim();
      if (!src) return json({ error: "missing_url", message: "URL du média manquante." });
      const fileName = String(body.filename || "media.bin");
      const folder = String(body.folder || "content-studio/media");
      const contentType = String(body.contentType || "application/octet-stream");
      const permanent = await persistRemoteMedia(src, fileName, contentType, folder);
      return json({ url: permanent, provider: "SeaweedFS" });
    }

    // ── Proxy média (octets bruts) : permet à l'assemblage navigateur de
    // récupérer les vidéos sans être bloqué par le CORS. ──
    if (action === "proxy_media") {
      const src = String(body.url || "").trim();
      if (!src) return new Response("missing url", { status: 400, headers: corsHeaders });
      const up = await fetch(src);
      if (!up.ok) return new Response("upstream error", { status: 502, headers: corsHeaders });
      const buf = await up.arrayBuffer();
      return new Response(buf, {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": up.headers.get("content-type") || "application/octet-stream" },
      });
    }

    // ── Voix off réelle (synthèse vocale xAI) → stockée en permanence ──
    if (action === "generate_voice") {
      if (!xaiKey) return json({ error: "no_imagine_key", message: "Aucune clé xAI (Grok) n'est configurée pour la voix off." });
      const text = String(body.text || "").trim();
      if (!text) return json({ error: "empty_text", message: "Le texte de voix off est vide." });
      const voiceId = String(body.voice_id || "eve");
      const language = String(body.language || "fr");
      const res = await fetch("https://api.x.ai/v1/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${xaiKey}` },
        body: JSON.stringify({ text: text.slice(0, 60000), voice_id: voiceId, language }),
      });
      if (!res.ok) {
        const t = await res.text().catch(() => "");
        return json({ error: "tts_failed", message: `xAI TTS ${res.status}: ${t.slice(0, 200)}` });
      }
      const bytes = new Uint8Array(await res.arrayBuffer());
      const permanent = await uploadToSeaweed(bytes, `voiceover-${voiceId}-${Date.now()}.mp3`, "audio/mpeg", "content-studio/voiceover");
      return json({ url: permanent, provider: "xAI Grok Voice", model: "grok-voice-tts", bytes: bytes.length });
    }

    if (action === "generate_scene_video") {
      if (!xaiKey) return json({ error: "no_imagine_key", message: "Aucune clé xAI (Grok) n'est configurée pour la génération vidéo." });
      const prompt = String(body.prompt || "").trim();
      if (!prompt) return json({ error: "empty_prompt", message: "Le prompt visuel de la scène est vide." });
      const imageInput = String(body.image || "").trim();
      const requestId = await startXaiVideo(xaiKey, {
        prompt,
        duration: Number(body.duration) || 5,
        aspectRatio: body.aspectRatio ? String(body.aspectRatio) : undefined,
        resolution: body.resolution ? String(body.resolution) : "720p",
        image: imageInput || undefined,
        generateAudio: false,
      });
      return json({ request_id: requestId, provider: "xAI Grok Imagine", model: XAI_VIDEO_MODEL });
    }

    if (action === "poll_video") {
      if (!xaiKey) return json({ error: "no_imagine_key", message: "Aucune clé xAI (Grok) n'est configurée." });
      const requestId = String(body.request_id || "").trim();
      if (!requestId) return json({ error: "missing_request_id", message: "request_id manquant." });
      const state = await pollXaiVideo(xaiKey, requestId);
      return json(state);
    }

    if (action === "generate_image") {
      if (!xaiKey) return json({ error: "no_imagine_key", message: "Aucune clé xAI (Grok) n'est configurée pour la génération d'images." });
      const prompt = String(body.prompt || "").trim();
      if (!prompt) return json({ error: "empty_prompt", message: "Prompt image vide." });
      const urls = await generateXaiImages(xaiKey, {
        prompt,
        n: Number(body.n) || 1,
        aspectRatio: body.aspectRatio ? String(body.aspectRatio) : undefined,
        resolution: body.resolution ? String(body.resolution) : undefined,
        quality: body.quality ? String(body.quality) : undefined,
      });
      return json({ urls, provider: "xAI Grok Imagine", model: XAI_IMAGE_MODEL });
    }

    // ── Édition d'image (image-to-image) : 1 à 5 images de référence ──
    if (action === "edit_image") {
      if (!xaiKey) return json({ error: "no_imagine_key", message: "Aucune clé xAI (Grok) n'est configurée pour l'édition d'images." });
      const prompt = String(body.prompt || "").trim();
      if (!prompt) return json({ error: "empty_prompt", message: "Décrivez la modification souhaitée." });
      const sourceImages = Array.isArray(body.images)
        ? (body.images as unknown[]).map((u) => String(u || "")).filter(Boolean)
        : (body.image ? [String(body.image)] : []);
      if (sourceImages.length === 0) return json({ error: "missing_image", message: "Image source manquante." });
      const urls = await editXaiImages(xaiKey, {
        prompt,
        images: sourceImages,
        aspectRatio: body.aspectRatio ? String(body.aspectRatio) : undefined,
        resolution: body.resolution ? String(body.resolution) : undefined,
        quality: body.quality ? String(body.quality) : undefined,
      });
      return json({ urls, provider: "xAI Grok Imagine", model: XAI_IMAGE_MODEL });
    }

    const providers = await resolveProviders(supabase);
    const provider = providers[0] || null;
    if (providers.length === 0) {
      return new Response(
        JSON.stringify({ error: "no_ai_provider", message: "Aucun moteur IA n'est configuré pour la plateforme." }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const language = String(body.language || "fr");
    const duration = Number(body.duration) || 60;
    const style = String(body.style || "");
    const narration = body.narration !== false;
    const audience = String(body.targetAudience || "");
    const sceneLength = Number(body.sceneLength) || (duration <= 30 ? 5 : duration <= 90 ? 8 : 10);
    const existingScript = typeof body.existingScript === "string" ? body.existingScript.trim() : "";
    const idea = String(body.prompt || body.topic || "").trim();

    // ── Action : découpage en scènes à partir d'un script DÉJÀ généré.
    // Appel VOLONTAIREMENT séparé de la génération du script : enchaîner les
    // deux appels IA dans une seule requête dépassait le délai de la passerelle
    // (504 « upstream server is timing out »). Chaque étape tient maintenant
    // largement sous la limite.
    if (action === "generate_scenes") {
      const scriptIn = existingScript;
      if (!scriptIn) return json({ error: "empty_script", message: "Script manquant pour le découpage." });
      const rawScenes = await callAi(providers, sceneSystem(language, sceneLength, style), scriptIn, 2200);
      const parsedScenes = parseJsonBlock<{ scenes?: SceneResult[] }>(rawScenes);
      let scenesOut: SceneResult[] = Array.isArray(parsedScenes?.scenes) ? parsedScenes!.scenes! : [];
      if (scenesOut.length === 0) {
        const chunks = scriptIn.split(/\n\n+/).filter(Boolean).slice(0, 12);
        scenesOut = (chunks.length ? chunks : [scriptIn]).map((c, i) => ({
          number: i + 1,
          script: c,
          duration: sceneLength,
          visual_prompt: c,
          voiceover: c,
        }));
      }
      const normalized = scenesOut.map((s, i) => ({
        number: Number(s.number) || i + 1,
        script: String(s.script || ""),
        duration: Number(s.duration) || sceneLength,
        visual_prompt: String(s.visual_prompt || s.script || ""),
        voiceover: String(s.voiceover || s.script || ""),
      }));
      return json({ scenes: normalized, sceneLength, provider: provider.name });
    }

    // ── Action : assistant créatif (branché sur la Bible + les personnages) ──
    if (action === "assist") {
      const instruction = String(body.instruction || "").trim();
      if (!instruction) return json({ error: "empty_instruction", message: "Décrivez ce que vous voulez changer." });
      const scene = (body.scene || {}) as Record<string, unknown>;
      const bible = (body.bible || {}) as BibleLike;
      const characters = (Array.isArray(body.characters) ? body.characters : []) as CharacterLike[];
      const payload = JSON.stringify({ instruction, scene });
      let parsed = parseJsonBlock<AssistResult>(
        await callAi(providers, assistSystem(language, style, bible, characters), payload, 1800),
      );
      if (!parsed) parsed = {};
      return json({
        script: parsed.script ?? null,
        visual_prompt: parsed.visual_prompt ?? null,
        narrative_prompt: parsed.narrative_prompt ?? null,
        voiceover: parsed.voiceover ?? null,
        note: parsed.note || "",
        provider: provider.name,
      });
    }

    // ── Action : sous-titres timecodés synchronisés sur la narration ──
    if (action === "generate_subtitles") {
      const scenes = (Array.isArray(body.scenes) ? body.scenes : []) as SubCueInput[];
      if (scenes.length === 0) return json({ cues: [] });
      const raw = await callAi(providers, subtitleSystem(language), JSON.stringify({ scenes }), 3400);
      const parsed = parseJsonBlock<{ cues?: Array<{ scene?: number; start?: number; end?: number; text?: string }> }>(raw);
      const byNumber = new Map<number, number | null>();
      scenes.forEach((s) => { if (s.number != null) byNumber.set(Number(s.number), s.scene_id ?? null); });
      let cues: SubCue[] = [];
      if (Array.isArray(parsed?.cues)) {
        cues = parsed!.cues
          .map((c) => ({
            scene_number: c.scene != null ? Number(c.scene) : null,
            scene_id: c.scene != null ? (byNumber.get(Number(c.scene)) ?? null) : null,
            start: Number(c.start) || 0,
            end: Number(c.end) || 0,
            text: String(c.text || "").trim(),
          }))
          .filter((c) => c.text && c.end > c.start);
      }
      if (cues.length === 0) cues = buildCuesFallback(scenes, Number(body.wordsPerSecond) || 2.4);
      return json({ cues, provider: provider.name });
    }

    // ── Action : idées de B-roll (plans d'illustration) ──
    if (action === "broll_ideas") {
      const narration = String(body.narration || body.topic || "").trim();
      if (!narration) return json({ ideas: [] });
      const raw = await callAi(providers, brollSystem(language, style), narration, 1400);
      const parsed = parseJsonBlock<{ ideas?: BrollIdea[] }>(raw);
      const ideas = Array.isArray(parsed?.ideas)
        ? parsed!.ideas
          .filter((i) => i && i.prompt)
          .map((i) => ({ label: String(i.label || "Plan"), prompt: String(i.prompt || "") }))
        : [];
      return json({ ideas, provider: provider.name });
    }

    // ── Action : repurposing réseaux sociaux (titres, descriptions, hashtags, shorts) ──
    if (action === "repurpose") {
      const title = String(body.title || "").trim();
      const scenes = Array.isArray(body.scenes) ? body.scenes : [];
      const script = String(body.script || "").trim();
      if (!script && scenes.length === 0) return json({ error: "empty_content", message: "Aucun contenu à décliner." });
      const payload = JSON.stringify({ title, script: script.slice(0, 6000), scenes });
      const raw = await callAi(providers, repurposeSystem(language, style), payload, 2600);
      const parsed = parseJsonBlock<RepurposeResult>(raw) || {};
      return json({
        hook: parsed.hook || "",
        platforms: parsed.platforms || {},
        shorts: parsed.shorts || {},
        provider: provider.name,
      });
    }

    // ── 1) Générer (ou conserver) le script ──
    let scriptResult: ScriptResult = {};
    if (existingScript) {
      scriptResult = { script: existingScript, title: String(body.title || "Mon projet") };
    } else {
      if (!idea) {
        return new Response(JSON.stringify({ error: "empty_prompt", message: "Décrivez ce que vous voulez créer." }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const raw = await callAi(providers, scriptSystem(language, duration, style, narration, audience), idea, 1800);
      scriptResult = parseJsonBlock<ScriptResult>(raw) || { script: raw, title: idea.slice(0, 60) };
    }

    const script = (scriptResult.script || "").trim();
    const wordCount = script ? script.split(/\s+/).filter(Boolean).length : 0;
    const estimatedDuration = Math.round(wordCount / 2.3);

    if (action === "generate_script") {
      return new Response(JSON.stringify({
        title: scriptResult.title || idea.slice(0, 60),
        hook: scriptResult.hook || "",
        script,
        wordCount,
        estimatedDuration,
        provider: provider.name,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // ── 2) Découper en scènes ──
    let scenes: SceneResult[] = [];
    if (script) {
      const rawScenes = await callAi(providers, sceneSystem(language, sceneLength, style), script, 2200);
      const parsed = parseJsonBlock<{ scenes?: SceneResult[] }>(rawScenes);
      scenes = Array.isArray(parsed?.scenes) ? parsed!.scenes : [];
    }
    if (scenes.length === 0 && script) {
      const chunks = script.split(/\n\n+/).filter(Boolean).slice(0, 12);
      scenes = (chunks.length ? chunks : [script]).map((c, i) => ({
        number: i + 1,
        script: c,
        duration: sceneLength,
        visual_prompt: c,
        voiceover: c,
      }));
    }

    const normalizedScenes = scenes.map((s, i) => ({
      number: Number(s.number) || i + 1,
      script: String(s.script || ""),
      duration: Number(s.duration) || sceneLength,
      visual_prompt: String(s.visual_prompt || s.script || ""),
      voiceover: String(s.voiceover || s.script || ""),
    }));

    return new Response(JSON.stringify({
      title: scriptResult.title || idea.slice(0, 60),
      hook: scriptResult.hook || "",
      script,
      wordCount,
      estimatedDuration,
      scenes: normalizedScenes,
      sceneLength,
      provider: provider.name,
    }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[content-studio]", msg);
    // On renvoie un 200 avec un message lisible : le client affichera la vraie
    // cause (moteur IA indisponible, quota, délai…) au lieu de l'erreur opaque
    // « Edge Function returned a non-2xx status code ».
    return new Response(JSON.stringify({ error: "generation_failed", message: msg }), {
      status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
