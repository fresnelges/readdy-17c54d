import "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

type Row = Record<string, unknown>;

const PER_CALL_TIMEOUT_MS = 46000;
const MAX_IMAGES = 3;
const MAX_OUTPUT_TOKENS = 1600;
const MAX_ITEMS = 6;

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
  "À partir des PHOTOS fournies et de sa demande écrite, tu prépares des fiches prêtes à publier. " +
  "Analyse réellement les images (forme, matière, couleurs, marque visible, type d'objet). " +
  "Réponds UNIQUEMENT en FRANÇAIS, par un objet JSON valide sans texte autour. " +
  "Si la photo montre UN SEUL article, renvoie directement une fiche avec ces clés EXACTES : " +
  '{"kind":"produit|service|annonce","title":"...","description":"...3 à 5 phrases...","details":"...conditions ou informations complémentaires...","price":0,"stock":0,"category":"...","tags":"mot1, mot2, mot3","duration_minutes":0,"ad_type":"produits|services"} ' +
  "Si la photo montre PLUSIEURS articles distincts (lot, étal, collection, plusieurs objets séparés), " +
  'renvoie {"items":[fiche1, fiche2, ...]} avec une fiche complète et autonome par article identifiable (maximum 6 articles). ' +
  "Ne mets jamais le même article deux fois dans la liste.";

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

/** Extrait une ou plusieurs fiches de la réponse IA (objet seul ou {"items":[...]}). */
function toDrafts(raw: string | null): CatalogDraft[] {
  if (!raw) return [];
  const row = parseJsonObject(raw);
  if (!row) return [];
  const rows: Row[] = Array.isArray(row.items) ? (row.items as Row[]) : [row];
  const drafts = rows
    .map((r) => toDraft(r))
    .filter((d) => d.title.length > 0 && d.description.length > 0)
    .slice(0, MAX_ITEMS);

  const seen = new Set<string>();
  return drafts.filter((d) => {
    const key = `${d.title.toLowerCase()}|${d.price ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function firstMediaUrl(media: unknown): string {
  if (Array.isArray(media)) {
    for (const m of media) {
      if (typeof m === "string" && m.trim()) return m.trim();
      if (m && typeof m === "object") {
        const u = str((m as Row).url).trim();
        if (u) return u;
      }
    }
  }
  const s = str(media).trim();
  if (s.startsWith("http")) return s.split("|")[0];
  return "";
}

interface ShopContext {
  userId: number;
  currency: string;
  city: string;
  country: string;
  phone: string;
  ownerName: string;
}

interface CreatedCatalog {
  kind: string;
  id: number;
  title: string;
  link: string;
  editLink: string;
  price: number | null;
  currency: string;
  summary: string;
}

// deno-lint-ignore no-explicit-any
type Db = { from: (t: string) => any };

/** Enregistre une fiche et renvoie l'identifiant + les liens de consultation / édition. */
async function insertCatalog(
  supabase: Db,
  draft: CatalogDraft,
  mediaUrls: string[],
  ctx: ShopContext,
): Promise<{ created: CreatedCatalog | null; error: string | null }> {
  const now = new Date();
  const isoDate = (d: Date) => d.toISOString().slice(0, 10);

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
        currency: ctx.currency,
        status: "active",
        owner: ctx.userId,
        idcommerce: ctx.userId,
        ville: ctx.city || null,
        pays: ctx.country || null,
        slug: `${slugify(draft.title)}-${Date.now().toString(36).slice(-4)}`,
        duration_minutes: draft.durationMinutes,
        media: mediaUrls.map((url) => ({ url, type: "image" })),
      })
      .select("id")
      .maybeSingle();
    if (error) return { created: null, error: `Le service n'a pas pu être enregistré : ${error.message}` };
    const id = Number((data as Row | null)?.id || 0);
    return {
      error: null,
      created: {
        kind: "service",
        id,
        title: draft.title,
        link: "/dashboard/services",
        editLink: id ? `/dashboard/services/${id}/edit` : "/dashboard/services",
        price: draft.price,
        currency: ctx.currency,
        summary: "Service",
      },
    };
  }

  if (draft.kind === "annonce") {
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
        ville: ctx.city,
        pays: ctx.country,
        telephone: ctx.phone,
        image: mediaUrls[0] || "",
        video: "",
        ip: "",
        idcategorie: null,
        idvendeur: ctx.userId,
        owner: ctx.ownerName,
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
    if (error) return { created: null, error: `L'annonce n'a pas pu être enregistrée : ${error.message}` };
    const id = Number((data as Row | null)?.id || 0);
    if (id && mediaUrls.length > 0) {
      await supabase
        .from("annonces_images")
        .insert(mediaUrls.map((image) => ({ idannonce: id, image })))
        .then(() => undefined, () => undefined);
    }
    return {
      error: null,
      created: {
        kind: "annonce",
        id,
        title: draft.title,
        link: "/dashboard/marketplace",
        editLink: "/dashboard/marketplace",
        price: draft.price,
        currency: ctx.currency,
        summary: "Annonce",
      },
    };
  }

  const { data, error } = await supabase
    .from("product_items")
    .insert({
      name: draft.title.slice(0, 160),
      description: draft.description,
      category_id: null,
      status: "active",
      currency: ctx.currency,
      price: draft.price ?? 0,
      stock: draft.stock ?? 5,
      media: mediaUrls.map((url) => ({ url, type: "image" })),
      owner: ctx.userId,
      idcommerce: ctx.userId,
      ville: ctx.city || null,
      pays: ctx.country || null,
    })
    .select("id")
    .maybeSingle();
  if (error) return { created: null, error: `Le produit n'a pas pu être enregistré : ${error.message}` };
  const id = Number((data as Row | null)?.id || 0);
  return {
    error: null,
    created: {
      kind: "product",
      id,
      title: draft.title,
      link: "/dashboard/products",
      editLink: id ? `/dashboard/products/${id}/edit` : "/dashboard/products",
      price: draft.price,
      currency: ctx.currency,
      summary: "Produit",
    },
  };
}

function json(body: Row, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const KIND_LABEL: Record<string, string> = {
  product: "Produit",
  service: "Service",
  annonce: "Annonce",
};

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
    const sourceProductId = parseInt(str(payload?.sourceProductId || "0"), 10);
    const sourceProductName = str(payload?.sourceProductName).trim();
    const allowMultiple = payload?.allowMultiple !== false;

    if (!userId) return json({ error: "Utilisateur requis." }, 400);
    if (images.length === 0 && inlineImages.length === 0 && !message && !sourceProductId) {
      return json({ error: "Ajoutez une photo ou décrivez ce que vous voulez publier." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseUrl, serviceKey);
    const db = supabase as unknown as Db;

    const { data: shopRow } = await supabase
      .from("users")
      .select("id, name, nomcommerce, user_name, monaie, Ville, Pays, telephone, description")
      .eq("id", userId)
      .maybeSingle();
    const shop = (shopRow || {}) as Row;
    const ctx: ShopContext = {
      userId,
      currency: str(shop.monaie).trim() || "MAD",
      city: str(shop.Ville).trim(),
      country: str(shop.Pays).trim(),
      phone: str(shop.telephone).trim(),
      ownerName: str(shop.nomcommerce || shop.name || shop.user_name || userId),
    };

    const saveHistory = async (question: string, reply: string) => {
      try {
        await supabase.from("monassistantshop").insert({
          iduser: userId,
          messageshop: question || "Ajout au catalogue",
          reponseai: reply,
          date: new Date().toISOString(),
        });
      } catch { /* historique optionnel */ }
    };

    // 1) ANNONCE DEPUIS UN PRODUIT EXISTANT (sans nouvelle photo)
    const wantsAnnonce = requestedKind === "annonce" || /annonce|marketplace/i.test(message);
    const hasPhoto = images.length > 0 || inlineImages.length > 0;
    if (wantsAnnonce && !hasPhoto) {
      let source: Row | null = null;
      if (sourceProductId > 0) {
        const { data } = await supabase
          .from("product_items")
          .select("id, name, description, price, currency, media, stock")
          .eq("id", sourceProductId)
          .maybeSingle();
        source = (data || null) as Row | null;
      }
      if (!source) {
        const wanted = (sourceProductName || message).toLowerCase();
        const { data } = await supabase
          .from("product_items")
          .select("id, name, description, price, currency, media, stock")
          .eq("owner", userId)
          .order("created_at", { ascending: false })
          .limit(200);
        const candidates = ((data || []) as Row[]).filter((p) => str(p.name).trim().length >= 3);
        let best: Row | null = null;
        let bestScore = 0;
        for (const p of candidates) {
          const name = str(p.name).toLowerCase();
          if (!wanted.includes(name)) continue;
          const score = name.length;
          if (score > bestScore) { best = p; bestScore = score; }
        }
        source = best;
      }

      if (!source) {
        return json({
          error: "Je n'ai pas trouvé ce produit dans votre catalogue. Ouvrez « Annonce depuis un produit » et sélectionnez-le dans la liste.",
        });
      }

      const sourceName = str(source.name).trim();
      const sourceDesc = str(source.description).trim();
      const sourcePrice = Number(source.price);
      const sourceCurrency = str(source.currency).trim() || ctx.currency;
      const image = firstMediaUrl(source.media);
      const draft: CatalogDraft = {
        kind: "annonce",
        title: sourceName.slice(0, 150),
        description: sourceDesc || `${sourceName} disponible dès maintenant. Proposé par ${ctx.ownerName}.`,
        details: "",
        price: Number.isFinite(sourcePrice) ? sourcePrice : null,
        stock: null,
        category: "",
        tags: "",
        durationMinutes: null,
        adType: "produits",
      };

      const { created, error } = await insertCatalog(db, draft, image ? [image] : [], ctx);
      if (!created) return json({ error: error || "L'annonce n'a pas pu être créée." });

      const reply = [
        "## Annonce créée depuis votre produit",
        `**${created.title}**`,
        "",
        created.price != null ? `• Prix : **${created.price.toFixed(2)} ${sourceCurrency}**` : "• Prix : à définir",
        image ? "• Photo : reprise de la fiche produit" : "• Photo : aucune photo sur la fiche produit",
        "",
        "L'annonce est publiée dans votre espace Marketplace. Vous pouvez la modifier quand vous voulez.",
      ].filter((l) => l !== "").join("\n");

      await saveHistory(message || `Annonce depuis le produit « ${sourceName} »`, reply);
      return json({ reply, catalog: created, catalogs: [created] });
    }

    // 2) ANALYSE IA (une fiche, ou plusieurs si la photo en montre plusieurs)
    const { data: configRow } = await supabase
      .from("zifek")
      .select("xai_api_key, openrouter_api_key, openai_api_key, ollama_api_key, ollama_endpoint, ollama_cloud_api_key, ollama_cloud_model, active_ai_provider")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();
    const { provider, error: providerError } = buildProvider((configRow || {}) as Row);
    if (!provider) return json({ error: providerError || "Aucune API IA utilisable." });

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
      `Devise du commerce : ${ctx.currency}. Ville : ${ctx.city || "—"}.`,
      productCats.length > 0 ? `Catégories produits du commerce : ${productCats.join(", ")}` : "",
      serviceCats.length > 0 ? `Catégories services du commerce : ${serviceCats.join(", ")}` : "",
      "RÈGLES IMPORTANTES :",
      "- Si le commerçant donne un prix explicite (ex. « prix 200 dhs »), utilise EXACTEMENT ce prix pour chaque article visible.",
      "- Sinon estime un prix de vente réaliste du marché, en nombre entier, sans symbole.",
      allowMultiple
        ? "- Si la photo montre plusieurs articles distincts, renvoie une fiche par article identifié dans {\"items\":[...]}."
        : "- Ne renvoie qu'une seule fiche, même si plusieurs objets apparaissent.",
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

    const drafts = toDrafts(aiText);
    if (drafts.length === 0) {
      const detail = /abort|timeout|timed out/i.test(lastError)
        ? "L'IA met trop de temps à répondre. Réessayez dans un instant."
        : lastError
          ? `L'IA n'a pas réussi à analyser la demande (${lastError.slice(0, 140)}).`
          : "Je n'ai pas réussi à analyser la photo. Réessayez avec une image plus nette, ou précisez le nom du produit.";
      return json({ error: detail });
    }

    const limitedDrafts = allowMultiple ? drafts : drafts.slice(0, 1);
    const mediaUrls = images.length > 0 ? images : inlineImages.slice(0, 1);

    const created: CreatedCatalog[] = [];
    const failures: string[] = [];
    for (const draft of limitedDrafts) {
      const forced = requestedKind === "service" ? "service" : requestedKind === "annonce" ? "annonce" : requestedKind === "product" ? "product" : "";
      if (forced) draft.kind = forced;
      const result = await insertCatalog(db, draft, mediaUrls, ctx);
      if (result.created) created.push(result.created);
      else if (result.error) failures.push(result.error);
    }

    if (created.length === 0) {
      return json({ error: failures[0] || "Aucune fiche n'a pu être enregistrée." });
    }

    const isBatch = created.length > 1;
    const lines: string[] = [
      isBatch
        ? `## ${created.length} fiches ajoutées à votre catalogue`
        : `## ${KIND_LABEL[created[0].kind] || "Fiche"} ajouté à votre catalogue`,
      "",
    ];
    created.forEach((item, index) => {
      const priceLabel = item.price != null ? `${item.price.toFixed(2)} ${item.currency}` : "à définir";
      const draft = limitedDrafts[index];
      lines.push(`${isBatch ? `${index + 1}. ` : ""}**${item.title}**`);
      if (draft?.description) lines.push(draft.description);
      lines.push(`• Prix : **${priceLabel}**`);
      if (item.kind === "product" && draft) lines.push(`• Stock : ${draft.stock ?? 5}`);
      if (draft?.category) lines.push(`• Catégorie suggérée : ${draft.category}`);
      if (draft?.tags) lines.push(`• Mots-clés : ${draft.tags}`);
      lines.push("");
    });
    if (mediaUrls.length > 0) lines.push(`• Photos : ${mediaUrls.length}`);
    if (isBatch && mediaUrls.length > 0) {
      lines.push("La même photo est jointe à chaque fiche : vous pouvez la remplacer individuellement.");
    }
    lines.push(
      isBatch
        ? "Toutes les fiches sont publiées dans votre espace. Utilisez « Modifier cette fiche » pour ajuster chacune."
        : `Publié et visible dans votre espace : ${created[0].link}`,
    );
    const reply = lines.filter((l, i, arr) => !(l === "" && arr[i - 1] === "")).join("\n");

    await saveHistory(
      message || `Ajout de ${created.length > 1 ? `${created.length} fiches` : "fiche"} depuis une photo`,
      reply,
    );

    return json({ reply, catalog: created[0], catalogs: created });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[zifek-catalog-create]", message);
    return json({ error: message }, 500);
  }
});
