import "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type Row = Record<string, unknown>;

const PER_CALL_TIMEOUT_MS = 46000;
const MAX_IMAGES = 3;
const MAX_OUTPUT_TOKENS = 900;

interface Provider {
  id: string;
  name: string;
  apiKey: string;
  endpoint: string;
  model: string;
  supportsVision: boolean;
}

const LABELS: Record<string, string> = {
  xai: "xAI (Grok)",
  openai: "OpenAI",
  openrouter: "OpenRouter",
  ollama_cloud: "Ollama Cloud",
  ollama_local: "Ollama (Local)",
};

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

function slugify(input: string): string {
  const base = (input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
  return base || "fiche";
}

function stripFences(text: string): string {
  let c = (text || "").trim();
  const fence = c.match(/^```[a-zA-Z]*\s*\n?([\s\S]*?)\n?```$/);
  if (fence) c = fence[1].trim();
  return c.replace(/^```[a-zA-Z]*\s*\n?/, "").replace(/\n?```$/, "").trim();
}

function parseJsonObject(raw: string): Row | null {
  const text = stripFences(raw || "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as Row;
  } catch {
    return null;
  }
}

function extractText(data: Row): string | null {
  const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
  if (choices && choices.length > 0 && choices[0].message?.content) return choices[0].message.content;
  const message = data.message as { content?: string } | undefined;
  if (message?.content) return message.content;
  return null;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Math.max(1000, timeoutMs));
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

/** Un seul fournisseur : celui activé dans SuperAdmin → Paramètres. */
function buildProvider(config: Row): { provider: Provider | null; error: string | null } {
  const activeId = str(config.active_ai_provider).trim() || "xai";
  const label = LABELS[activeId] || activeId;

  if (activeId === "ollama_local") {
    return { provider: null, error: "Le fournisseur actif est Ollama (Local) : un serveur local n'est pas joignable depuis la plateforme." };
  }
  if (activeId === "ollama_cloud") {
    const key = str(config.ollama_cloud_api_key).trim();
    if (!key) return { provider: null, error: "Ollama Cloud est actif mais aucune clé n'est enregistrée." };
    return {
      error: null,
      provider: {
        id: "ollama_cloud",
        name: "Ollama Cloud",
        apiKey: key,
        endpoint: "https://ollama.com/api/chat",
        model: str(config.ollama_cloud_model).trim() || "gpt-oss:20b",
        supportsVision: false,
      },
    };
  }

  const map: Record<string, { key: string; endpoint: string; model: string; vision: boolean }> = {
    xai: { key: str(config.xai_api_key).trim(), endpoint: "https://api.x.ai/v1/chat/completions", model: "grok-4.6-fast", vision: true },
    openai: { key: str(config.openai_api_key).trim(), endpoint: "https://api.openai.com/v1/chat/completions", model: "gpt-4o-mini", vision: true },
    openrouter: { key: str(config.openrouter_api_key).trim(), endpoint: "https://openrouter.ai/api/v1/chat/completions", model: "openai/gpt-4o-mini", vision: true },
  };

  const entry = map[activeId];
  if (!entry) return { provider: null, error: `Fournisseur IA « ${label} » inconnu.` };
  if (!entry.key) return { provider: null, error: `${label} est actif mais aucune clé API n'est enregistrée.` };

  return {
    error: null,
    provider: {
      id: activeId,
      name: label,
      apiKey: entry.key,
      endpoint: entry.endpoint,
      model: entry.model,
      supportsVision: entry.vision,
    },
  };
}

const SYSTEM_PROMPT =
  "Tu es l'assistant catalogue d'un commerçant sur Zifek. " +
  "À partir des PHOTOS fournies et de sa demande écrite, tu prépares une fiche prête à publier. " +
  "Analyse réellement les images (forme, matière, couleurs, marque visible, type d'objet). " +
  "Réponds UNIQUEMENT en FRANÇAIS, par un objet JSON valide sans texte autour, avec ces clés EXACTES : " +
  '{"kind":"produit|service|annonce","title":"...","description":"...3 à 5 phrases...","details":"...conditions ou informations complémentaires...","price":0,"stock":0,"category":"...","tags":"mot1, mot2, mot3","duration_minutes":0,"ad_type":"produits|services"}';

interface CatalogDraft {
  kind: string;
  title: string;
  description: string;
  details: string;
  price: number | null;
  stock: number | null;
  category: string;
  tags: string;
  durationMinutes: number | null;
  adType: string;
}

function toDraft(row: Row): CatalogDraft {
  const rawKind = str(row.kind).toLowerCase();
  let kind = "product";
  if (rawKind.includes("service")) kind = "service";
  else if (rawKind.includes("annonce")) kind = "annonce";

  const priceRaw = row.price;
  const priceNum = typeof priceRaw === "number" ? priceRaw : parseFloat(str(priceRaw).replace(/[^0-9.,-]/g, "").replace(",", "."));
  const stockNum = Number(row.stock);

  return {
    kind,
    title: str(row.title).trim(),
    description: str(row.description).trim(),
    details: str(row.details).trim(),
    price: Number.isFinite(priceNum) ? Math.max(0, priceNum) : null,
    stock: Number.isFinite(stockNum) && stockNum > 0 ? Math.round(stockNum) : 5,
    category: str(row.category).trim(),
    tags: str(row.tags).trim(),
    durationMinutes: Number(row.duration_minutes) > 0 ? Math.round(Number(row.duration_minutes)) : null,
    adType: str(row.ad_type).toLowerCase().includes("service") ? "services" : "produits",
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const payload = (await req.json()) as Row;
    const userId = parseInt(str(payload?.userId || "0"), 10);
    const message = str(payload?.message).trim();
    const images = (Array.isArray(payload?.images) ? payload.images : [])
      .map((u: unknown) => str(u).trim())
      .filter(Boolean)
      .slice(0, MAX_IMAGES);
    const inlineImages = (Array.isArray(payload?.inlineImages) ? payload.inlineImages : [])
      .map((u: unknown) => str(u).trim())
      .filter(Boolean)
      .slice(0, MAX_IMAGES);
    const requestedKind = str(payload?.kind).trim().toLowerCase();

    if (!userId) {
      return new Response(JSON.stringify({ error: "Utilisateur requis." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (images.length === 0 && inlineImages.length === 0 && !message) {
      return new Response(JSON.stringify({ error: "Ajoutez une photo ou décrivez ce que vous voulez publier." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: shopRow } = await supabase
      .from("users")
      .select("id, name, nomcommerce, user_name, monaie, Ville, Pays, telephone, description")
      .eq("id", userId)
      .maybeSingle();
    const shop = (shopRow || {}) as Row;
    const currency = str(shop.monaie).trim() || "MAD";
    const city = str(shop.Ville).trim();
    const country = str(shop.Pays).trim();
    const phone = str(shop.telephone).trim();

    const { data: configRow } = await supabase
      .from("zifek")
      .select("xai_api_key, openrouter_api_key, openai_api_key, ollama_api_key, ollama_endpoint, ollama_cloud_api_key, ollama_cloud_model, active_ai_provider")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();
    const { provider, error: providerError } = buildProvider((configRow || {}) as Row);
    if (!provider) {
      return new Response(JSON.stringify({ error: providerError || "Aucune API IA utilisable." }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const productCats: string[] = [];
    try {
      const { data } = await supabase.from("categorie").select("nom").eq("idcommerce", userId).limit(60);
      ((data || []) as Row[]).forEach((c) => { const n = str(c.nom).trim(); if (n) productCats.push(n); });
    } catch { /* best-effort */ }
    const serviceCats: string[] = [];
    try {
      const { data } = await supabase.from("categorieservices").select("nom").eq("idcommerce", userId).limit(60);
      ((data || []) as Row[]).forEach((c) => { const n = str(c.nom).trim(); if (n) serviceCats.push(n); });
    } catch { /* best-effort */ }

    const kindHint = requestedKind || "auto";
    const userPrompt = [
      `Demande du commerçant : "${message || "Ajoute ce que tu vois sur la photo à mon catalogue."}"`,
      `Type souhaité : ${kindHint === "auto" ? "déduis-le de la demande (produit, service ou annonce)" : kindHint}`,
      `Devise du commerce : ${currency}. Ville : ${city || "—"}.`,
      productCats.length > 0 ? `Catégories produits du commerce : ${productCats.join(", ")}` : "",
      serviceCats.length > 0 ? `Catégories services du commerce : ${serviceCats.join(", ")}` : "",
      "RÈGLES IMPORTANTES :",
      "- Si le commerçant donne un prix explicite (ex. « prix 200 dhs »), utilise EXACTEMENT ce prix.",
      "- Sinon estime un prix de vente réaliste du marché, en nombre entier, sans symbole.",
      "- Le titre doit être vendeur et précis (max 70 caractères).",
      "- La description doit décrire ce que tu vois réellement et donner envie d'acheter.",
      "- Ne refuse jamais : si un détail est incertain, fais une estimation raisonnable.",
    ].filter(Boolean).join("\n");

    const visionSource = inlineImages.length > 0 ? inlineImages : images;
    const contentParts: unknown[] = [{ type: "text", text: userPrompt }];
    if (provider.supportsVision) {
      visionSource.forEach((url) => contentParts.push({ type: "image_url", image_url: { url } }));
    }
    const hasVision = provider.supportsVision && visionSource.length > 0;

    const startedAt = Date.now();
    let aiText: string | null = null;
    let lastError = "";
    try {
      const body: Row = provider.id === "ollama_cloud"
        ? {
          model: provider.model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: userPrompt },
          ],
          stream: false,
        }
        : {
          model: provider.model,
          messages: [
            { role: "system", content: SYSTEM_PROMPT },
            { role: "user", content: hasVision ? contentParts : userPrompt },
          ],
          temperature: 0.4,
          max_tokens: MAX_OUTPUT_TOKENS,
        };

      const res = await fetchWithTimeout(provider.endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${provider.apiKey}`,
          ...(provider.id === "openrouter" ? { "HTTP-Referer": "https://zifek.fr", "X-Title": "Zifek Catalogue" } : {}),
        },
        body: JSON.stringify(body),
      }, PER_CALL_TIMEOUT_MS);

      if (!res.ok) {
        const t = await res.text();
        lastError = `${provider.name} ${res.status}: ${t.slice(0, 200)}`;
      } else {
        const data = (await res.json()) as Row;
        aiText = extractText(data);
        try {
          const usage = (data.usage || {}) as Row;
          await supabase.from("zifek_api_logs").insert({
            provider: provider.id,
            model: provider.model,
            endpoint: provider.endpoint,
            request_tokens: Number(usage.prompt_tokens || 0),
            response_tokens: Number(usage.completion_tokens || 0),
            duration_ms: Date.now() - startedAt,
            status: "success",
            user_id: userId,
          });
        } catch { /* best-effort */ }
      }
    } catch (e) {
      lastError = e instanceof Error ? e.message : "erreur fournisseur";
    }

    const draftRow = aiText ? parseJsonObject(aiText) : null;
    if (!draftRow || !str(draftRow.title) || !str(draftRow.description)) {
      const detail = /abort|timeout|timed out/i.test(lastError)
        ? "L'IA met trop de temps à répondre. Réessayez dans un instant."
        : lastError
          ? `L'IA n'a pas réussi à analyser la demande (${lastError.slice(0, 140)}).`
          : "Je n'ai pas réussi à analyser la photo. Réessayez avec une image plus nette, ou précisez le nom du produit.";
      return new Response(JSON.stringify({ error: detail }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const draft = toDraft(draftRow);
    if (requestedKind === "service") draft.kind = "service";
    if (requestedKind === "annonce") draft.kind = "annonce";
    if (requestedKind === "product") draft.kind = "product";

    const mediaUrls = images.length > 0 ? images : inlineImages.slice(0, 1);
    const now = new Date();
    const isoDate = (d: Date) => d.toISOString().slice(0, 10);
    let createdId = 0;
    let link = "/dashboard/products";
    let kindLabel = "Produit";

    if (draft.kind === "service") {
      const { data, error } = await supabase
        .from("nospartenairesservices")
        .insert({
          titre: draft.title.slice(0, 160),
          description: draft.description,
          detailssup: draft.details || "",
          product_image: mediaUrls.join("|"),
          prix: draft.price ?? 0,
          categorie_id: 0,
          tags: draft.tags || null,
          currency,
          status: "active",
          owner: userId,
          idcommerce: userId,
          ville: city || null,
          pays: country || null,
          slug: `${slugify(draft.title)}-${Date.now().toString(36).slice(-4)}`,
          duration_minutes: draft.durationMinutes,
          media: mediaUrls.map((url) => ({ url, type: "image" })),
        })
        .select("id")
        .maybeSingle();
      if (error) {
        console.error("[zifek-catalog-create] service insert", error.message);
        return new Response(JSON.stringify({ error: `Le service n'a pas pu être enregistré : ${error.message}` }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      createdId = Number((data as Row | null)?.id || 0);
      link = "/dashboard/services";
      kindLabel = "Service";
    } else if (draft.kind === "annonce") {
      const end = new Date(now.getTime() + 60 * 24 * 60 * 60 * 1000);
      const { data, error } = await supabase
        .from("annonce")
        .insert({
          titre: draft.title.slice(0, 160),
          type: draft.adType,
          description: draft.description,
          prix: draft.price != null ? String(draft.price) : "",
          date_debut: isoDate(now),
          date_fin: isoDate(end),
          ville: city,
          pays: country,
          telephone: phone,
          image: mediaUrls[0] || "",
          video: "",
          ip: "",
          idcategorie: null,
          idvendeur: userId,
          owner: str(shop.nomcommerce || shop.name || shop.user_name || userId),
          sp: "public",
          publique: 1,
          disponible: true,
          is_boost: false,
          is_vendor_featured: false,
          visibilite: "public",
          pourcentage: "",
          click: "0",
          created: now.toISOString(),
        })
        .select("id")
        .maybeSingle();
      if (error) {
        console.error("[zifek-catalog-create] annonce insert", error.message);
        return new Response(JSON.stringify({ error: `L'annonce n'a pas pu être enregistrée : ${error.message}` }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      createdId = Number((data as Row | null)?.id || 0);
      if (createdId && mediaUrls.length > 0) {
        await supabase
          .from("annonces_images")
          .insert(mediaUrls.map((image) => ({ idannonce: createdId, image })))
          .then(() => undefined, () => undefined);
      }
      link = "/dashboard/marketplace";
      kindLabel = "Annonce";
    } else {
      const { data, error } = await supabase
        .from("product_items")
        .insert({
          name: draft.title.slice(0, 160),
          description: draft.description,
          category_id: null,
          status: "active",
          currency,
          price: draft.price ?? 0,
          stock: draft.stock ?? 5,
          media: mediaUrls.map((url) => ({ url, type: "image" })),
          owner: userId,
          idcommerce: userId,
          ville: city || null,
          pays: country || null,
        })
        .select("id")
        .maybeSingle();
      if (error) {
        console.error("[zifek-catalog-create] product insert", error.message);
        return new Response(JSON.stringify({ error: `Le produit n'a pas pu être enregistré : ${error.message}` }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      createdId = Number((data as Row | null)?.id || 0);
      link = "/dashboard/products";
      kindLabel = "Produit";
    }

    const priceLabel = draft.price != null ? `${draft.price.toFixed(2)} ${currency}` : "à définir";
    const reply = [
      `## ${kindLabel} ajouté à votre catalogue`,
      `**${draft.title}**`,
      "",
      draft.description,
      "",
      `• Prix : **${priceLabel}**`,
      draft.kind === "product" ? `• Stock : ${draft.stock ?? 5}` : "",
      draft.category ? `• Catégorie suggérée : ${draft.category}` : "",
      draft.tags ? `• Mots-clés : ${draft.tags}` : "",
      mediaUrls.length > 0 ? `• Photos : ${mediaUrls.length}` : "",
      "",
      `Il est publié et visible dans votre espace : ${link}`,
      "Vous pouvez ajuster le prix, la description ou les photos quand vous voulez.",
    ].filter((l) => l !== "").join("\n");

    try {
      await supabase.from("monassistantshop").insert({
        iduser: userId,
        messageshop: message || `Ajout de ${kindLabel.toLowerCase()} depuis une photo`,
        reponseai: reply,
        date: new Date().toISOString(),
      });
    } catch { /* historique optionnel */ }

    return new Response(JSON.stringify({
      reply,
      catalog: { kind: draft.kind, id: createdId, title: draft.title, link },
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[zifek-catalog-create]", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
