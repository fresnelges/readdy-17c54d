import "jsr:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, mcp-protocol-version",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const PROTOCOL_VERSION = "2024-11-05";

const TOOL_SCOPES: Record<string, string> = {
  account_overview: "account.read",
  list_orders: "orders.read",
  list_products: "catalog.read",
  list_blog_articles: "blog.read",
  create_product: "catalog.write",
  create_product_category: "catalog.write",
  create_service_category: "catalog.write",
  create_blog_article: "blog.write",
  list_themes: "theme.read",
  get_theme: "theme.read",
  get_theme_guide: "theme.read",
  create_theme: "theme.write",
  update_theme_code: "theme.write",
  import_theme: "theme.write",
};

const MAX_CODE_LENGTH = 200_000;

type Json = Record<string, unknown>;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function sha256Hex(value: string): Promise<string> {
  return crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))
    .then((buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join(""));
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 70) || "article";
}

// ─────────────────────────────────────────────────────────────
// PROTECTION DU CODE ENVOYÉ PAR UN AGENT (anti-code malveillant)
// Le code agent ne doit jamais pouvoir exécuter de script, charger une
// ressource distante inconnue, exfiltrer des cookies ou détourner la page.
// ─────────────────────────────────────────────────────────────

const DANGEROUS_PATTERNS: { regex: RegExp; label: string }[] = [
  { regex: /<script\b/i, label: "balise <script>" },
  { regex: /<iframe\b/i, label: "balise <iframe>" },
  { regex: /<object\b/i, label: "balise <object>" },
  { regex: /<embed\b/i, label: "balise <embed>" },
  { regex: /<base\b/i, label: "balise <base>" },
  { regex: /<form\b/i, label: "balise <form>" },
  { regex: /<link\b[^>]*rel\s*=\s*["']?import/i, label: "import de feuille distante" },
  { regex: /<meta\b[^>]*http-equiv/i, label: "balise meta de redirection" },
  { regex: /\bon[a-z]{3,}\s*=/i, label: "attribut d'événement (onclick, onerror…)" },
  { regex: /javascript\s*:/i, label: "protocole javascript:" },
  { regex: /\b(?:eval|Function|setTimeout\s*\(\s*["'`])\s*\(/i, label: "exécution dynamique de code" },
  { regex: /\bnew\s+(?:Worker|SharedWorker)\b/i, label: "création de Worker" },
  { regex: /\bimport\s*\(/i, label: "import dynamique" },
  { regex: /document\s*\.\s*(?:cookie|write|writeln)/i, label: "accès à document (cookie / write)" },
  { regex: /localStorage\s*\.\s*removeItem|sessionStorage\s*\.\s*clear/i, label: "purge du stockage" },
  { regex: /\bfetch\s*\(\s*["'`]https?:/i, label: "appel réseau distant codé en dur" },
  { regex: /@import\s+(?:url\()?\s*["']?https?:/i, label: "import CSS distant" },
  { regex: /expression\s*\(/i, label: "expression CSS" },
  { regex: /-moz-binding|behavior\s*:/i, label: "liaison CSS exécutable" },
];

function assertSafeCode(raw: unknown, label: string): string {
  const value = typeof raw === "string" ? raw : "";
  if (!value.trim()) return "";
  if (value.length > MAX_CODE_LENGTH) {
    throw new Error(`${label} trop volumineux (${value.length} caractères, maximum ${MAX_CODE_LENGTH}).`);
  }
  for (const rule of DANGEROUS_PATTERNS) {
    if (rule.regex.test(value)) {
      throw new Error(
        `${label} refusé par le filtre de sécurité : ${rule.label} détecté. Retirez ce code, puis réessayez.`,
      );
    }
  }
  return value;
}

/** Nettoyage complémentaire des contenus HTML de pages (balises dangereuses). */
function sanitizeHtmlContent(raw: unknown, label: string): string {
  let value = assertSafeCode(raw, label);
  value = value
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, "")
    .replace(/<object[\s\S]*?<\/object>/gi, "")
    .replace(/<embed[^>]*>/gi, "")
    .replace(/\son[a-z]{3,}\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript\s*:/gi, "");
  assertSafeCode(value, label);
  return value;
}

const SIMPLE_TAGS = [
  ["site_name", "Nom du commerce"],
  ["site_description", "Description courte du site"],
  ["site_logo", "Logo du commerce"],
  ["site_phone", "Téléphone de contact"],
  ["site_email", "Email de contact"],
  ["site_address", "Adresse complète"],
  ["site_about", "Texte À propos"],
  ["year", "Année courante"],
  ["site_url", "URL publique du site"],
];

const BLOCK_TAGS = [
  ["products", "Grille des produits (panier inclus)"],
  ["featured_products", "Produits mis en avant"],
  ["services", "Liste des services"],
  ["blog_posts", "Derniers articles de blog"],
  ["partners", "Partenaires"],
  ["team", "Membres de l'équipe"],
  ["portfolio", "Projets et réalisations"],
  ["organigramme", "Organigramme du commerce"],
  ["sport_teams", "Équipes sportives"],
  ["sport_team_players", "Joueurs (SPORT TEAM)"],
  ["testimonials", "Témoignages clients"],
  ["stats", "Chiffres clés du commerce"],
  ["stat_products", "Nombre de produits (suffix, label)"],
  ["stat_services", "Nombre de services (suffix, label)"],
  ["stat_projects", "Nombre de projets (suffix, label)"],
  ["stat_portfolio", "Nombre de réalisations (suffix, label)"],
  ["contact_form", "Formulaire de contact"],
  ["booking_form", "Formulaire de réservation"],
  ["faq", "Questions fréquentes"],
  ["gallery", "Galerie d'images"],
  ["hebergements", "Hébergements du marchand"],
  ["hebergement_search", "Recherche d'hébergements"],
  ["events", "Événements"],
  ["formations", "Formations en ligne"],
  ["categories", "Catégories (filtres)"],
  ["restauration", "Carte du restaurant"],
  ["default_form", "Formulaire par défaut"],
  ["hero_banners", "Bannières d'accueil"],
  ["account_button", "Bouton compte natif"],
  ["cart_button", "Bouton panier natif"],
];

const MARKETPLACE_TAGS = [
  ["marketplace_products", "Annonces de la marketplace"],
  ["marketplace_sellers", "Vendeurs de la marketplace"],
  ["marketplace_search", "Recherche marketplace"],
  ["marketplace_categories", "Catégories marketplace"],
];

function themeGuide(): Json {
  return {
    principe:
      "Les pages d'un thème Zifek sont du HTML. Les balises {{...}} sont remplacées au rendu par les données réelles du commerce. N'inventez pas de balise : utilisez uniquement celles listées ici.",
    balises_simples: SIMPLE_TAGS.map(([name, description]) => ({ balise: `{{${name}}}`, description })),
    balises_blocs: BLOCK_TAGS.map(([name, description]) => ({ balise: `{{${name}}}`, description })),
    balises_marketplace: MARKETPLACE_TAGS.map(([name, description]) => ({ balise: `{{${name}}}`, description })),
    attributs: {
      limit: 'Nombre maximum d\'éléments : {{products limit="6"}}',
      suffix: 'Suffixe du chiffre : {{stat_products suffix="+"}}',
      label: 'Libellé du chiffre : {{stat_products label="Produits"}}',
      index: 'Position d\'une bannière : {{hero_banners index="1"}}',
      banner: 'Identifiant d\'une bannière : {{hero_banners banner="ID"}}',
      placeholder: 'Texte de recherche : {{marketplace_search placeholder="Rechercher"}}',
    },
    pages_recommandees: [
      'home — page d\'accueil',
      'shop — boutique / catalogue',
      'services — services',
      'about — à propos',
      'contact — contact',
    ],
    securite:
      "Le code est filtré : <script>, <iframe>, onclick et autres handlers, eval, imports distants et javascript: sont refusés. Utilisez du HTML sémantique et du CSS pur.",
  };
}

function toolCatalog() {
  return [
    {
      name: "account_overview",
      description:
        "Vue d'ensemble du commerce connecté : produits, services, articles de blog, thème actif. Lecture seule, limité à ce commerce.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "list_orders",
      description: "Liste les dernières commandes contenant les produits de ce commerce (statut, montant, date).",
      inputSchema: {
        type: "object",
        properties: {
          limit: { type: "number", description: "Nombre maximum de commandes (1 à 50, défaut 20)" },
          status: { type: "string", description: "Filtrer par statut (paid, pending_payment, shipped…)" },
        },
        additionalProperties: false,
      },
    },
    {
      name: "list_products",
      description: "Liste les produits de ce commerce avec prix, stock et catégorie.",
      inputSchema: {
        type: "object",
        properties: { limit: { type: "number", description: "1 à 100, défaut 30" } },
        additionalProperties: false,
      },
    },
    {
      name: "create_product",
      description: "Crée un produit dans ce commerce (nom, prix, description, stock, devise).",
      inputSchema: {
        type: "object",
        properties: {
          name: { type: "string", description: "Nom du produit" },
          price: { type: "number", description: "Prix de vente" },
          description: { type: "string", description: "Description commerciale" },
          stock: { type: "number", description: "Quantité en stock (facultatif)" },
          currency: { type: "string", description: "Code devise, ex. MAD, EUR, XOF" },
          category_id: { type: "number", description: "Identifiant de catégorie produit (facultatif)" },
        },
        required: ["name", "price"],
        additionalProperties: false,
      },
    },
    {
      name: "create_product_category",
      description: "Crée une catégorie de produits.",
      inputSchema: {
        type: "object",
        properties: { name: { type: "string" }, description: { type: "string" } },
        required: ["name"],
        additionalProperties: false,
      },
    },
    {
      name: "create_service_category",
      description: "Crée une catégorie de services propre à ce commerce.",
      inputSchema: {
        type: "object",
        properties: { name: { type: "string" }, description: { type: "string" } },
        required: ["name"],
        additionalProperties: false,
      },
    },
    {
      name: "list_blog_articles",
      description: "Liste les articles de blog de ce commerce.",
      inputSchema: {
        type: "object",
        properties: { limit: { type: "number", description: "1 à 50, défaut 20" } },
        additionalProperties: false,
      },
    },
    {
      name: "create_blog_article",
      description: "Rédige et enregistre un article de blog attribué à ce commerce (brouillon par défaut).",
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string" },
          content: { type: "string", description: "Contenu de l'article (texte ou HTML simple)" },
          excerpt: { type: "string", description: "Résumé court" },
          status: { type: "string", description: "draft ou published" },
        },
        required: ["title", "content"],
        additionalProperties: false,
      },
    },
    {
      name: "list_themes",
      description: "Liste les thèmes propres à ce commerce (Theme Builder).",
      inputSchema: {
        type: "object",
        properties: { limit: { type: "number", description: "1 à 30, défaut 10" } },
        additionalProperties: false,
      },
    },
    {
      name: "get_theme",
      description: "Lit le CSS et les pages d'un thème de ce commerce.",
      inputSchema: {
        type: "object",
        properties: { theme_id: { type: "number", description: "Identifiant du thème" } },
        required: ["theme_id"],
        additionalProperties: false,
      },
    },
    {
      name: "get_theme_guide",
      description:
        "Renvoie le guide complet des balises de thème Zifek ({{site_name}}, {{products}}, {{services}}…) et les règles de sécurité. À appeler avant de créer ou modifier un thème.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "create_theme",
      description:
        "Crée un thème propre à ce commerce : CSS (stylesheet) et pages HTML (accueil, boutique, services…). Le code est filtré automatiquement (aucun script autorisé).",
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string", description: "Nom du thème" },
          description: { type: "string" },
          css: { type: "string", description: "Feuille de style du thème (CSS uniquement)" },
          business_category: { type: "string", description: "Catégorie métier (boutique, services, restaurant…)" },
          pages: {
            type: "array",
            description: "Pages du thème",
            items: {
              type: "object",
              properties: {
                page_key: { type: "string", description: "home, shop, services, about, contact…" },
                title: { type: "string" },
                content: { type: "string", description: "Contenu HTML de la page" },
              },
              required: ["page_key", "content"],
            },
          },
        },
        required: ["title"],
        additionalProperties: false,
      },
    },
    {
      name: "update_theme_code",
      description: "Met à jour le CSS ou les pages d'un thème existant de ce commerce (code filtré).",
      inputSchema: {
        type: "object",
        properties: {
          theme_id: { type: "number", description: "Identifiant du thème" },
          css: { type: "string", description: "Nouveau CSS (facultatif)" },
          pages: {
            type: "array",
            items: {
              type: "object",
              properties: {
                page_key: { type: "string" },
                title: { type: "string" },
                content: { type: "string" },
              },
              required: ["page_key", "content"],
            },
          },
        },
        required: ["theme_id"],
        additionalProperties: false,
      },
    },
    {
      name: "import_theme",
      description:
        "Importe un thème décrit en JSON (structure complète : CSS + pages). Le thème est créé en brouillon pour ce commerce, code filtré.",
      inputSchema: {
        type: "object",
        properties: {
          title: { type: "string" },
          description: { type: "string" },
          css: { type: "string" },
          pages: {
            type: "array",
            items: {
              type: "object",
              properties: {
                page_key: { type: "string" },
                title: { type: "string" },
                content: { type: "string" },
              },
              required: ["page_key", "content"],
            },
          },
        },
        required: ["title"],
        additionalProperties: false,
      },
    },
  ];
}

interface ThemePageInput {
  page_key: string;
  title?: string;
  content: string;
}

function normalizePages(raw: unknown): { page_key: string; title: string; content: string }[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > 30) throw new Error("Un thème ne peut pas contenir plus de 30 pages.");
  return raw.map((item, index) => {
    const row = (item || {}) as Json;
    const key = String(row.page_key || `page-${index + 1}`).trim().slice(0, 60);
    return {
      page_key: key || `page-${index + 1}`,
      title: String(row.title || key).slice(0, 160),
      content: sanitizeHtmlContent(row.content, `Page « ${key} »`),
    };
  });
}

// deno-lint-ignore no-explicit-any
async function runTool(supabase: any, tool: string, args: Json, uid: number): Promise<Json> {
  const num = (v: unknown, def: number, max: number) => {
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return def;
    return Math.min(Math.floor(n), max);
  };
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

  switch (tool) {
    case "account_overview": {
      const [products, services, posts, user, theme] = await Promise.all([
        supabase.from("product_items").select("id", { count: "exact", head: true }).eq("owner", uid),
        supabase.from("services").select("id", { count: "exact", head: true }).eq("owner", uid),
        supabase.from("blog_articles").select("id", { count: "exact", head: true }).eq("author_id", uid),
        supabase.from("users").select("id, name, nomcommerce, user_name, Ville, Pays, monaie").eq("id", uid).maybeSingle(),
        supabase.from("sitewebtheme").select("id, titre, version").eq("idcommerce", String(uid)).order("id", { ascending: false }).limit(1).maybeSingle(),
      ]);
      return {
        commerce: user.data ?? null,
        products: products.count ?? 0,
        services: services.count ?? 0,
        blog_articles: posts.count ?? 0,
        theme: theme.data ?? null,
        scope: "Données limitées à ce commerce uniquement.",
      };
    }

    case "list_orders": {
      const limit = num(args.limit, 20, 50);
      const { data: owned } = await supabase.from("product_items").select("id").eq("owner", uid).limit(1000);
      const ids = (owned || []).map((p: Json) => Number(p.id)).filter((n: number) => Number.isFinite(n));
      if (ids.length === 0) return { orders: [], note: "Aucun produit rattaché à ce commerce." };

      const { data: items, error: itemsError } = await supabase
        .from("order_items")
        .select("order_id, product_name, quantity, unit_price, final_price, subtotal")
        .in("product_id", ids.map(String))
        .limit(500);
      if (itemsError) throw itemsError;

      const orderIds = Array.from(new Set((items || []).map((i: Json) => Number(i.order_id)).filter(Boolean)));
      if (orderIds.length === 0) return { orders: [] };

      let headersQuery = supabase
        .from("order_headers")
        .select("id, status, currency, subtotal_items, shipping_total, tax_total, discount_price, recipient, created_at")
        .in("id", orderIds)
        .order("created_at", { ascending: false })
        .limit(limit);
      const status = str(args.status);
      if (status) headersQuery = headersQuery.eq("status", status);
      const { data: headers, error: headersError } = await headersQuery;
      if (headersError) throw headersError;

      return {
        orders: (headers || []).map((h: Json) => ({
          ...h,
          my_items: (items || []).filter((i: Json) => Number(i.order_id) === Number(h.id)),
        })),
      };
    }

    case "list_products": {
      const limit = num(args.limit, 30, 100);
      const { data, error } = await supabase
        .from("product_items")
        .select("id, name, price, currency, stock, status, category_id, created_at")
        .eq("owner", uid)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return { products: data || [] };
    }

    case "create_product": {
      const name = str(args.name);
      const price = Number(args.price);
      if (!name) throw new Error("Le nom du produit est requis.");
      if (!Number.isFinite(price) || price < 0) throw new Error("Le prix est invalide.");
      const { data, error } = await supabase
        .from("product_items")
        .insert({
          name,
          description: str(args.description) || null,
          price,
          currency: str(args.currency) || "MAD",
          stock: Number.isFinite(Number(args.stock)) ? Math.max(0, Math.floor(Number(args.stock))) : null,
          category_id: Number.isFinite(Number(args.category_id)) ? Number(args.category_id) : null,
          status: "active",
          owner: uid,
          idcommerce: uid,
          media: [],
        })
        .select("id, name, price, currency, stock")
        .maybeSingle();
      if (error) throw error;
      return { created: data };
    }

    case "create_product_category": {
      const name = str(args.name);
      if (!name) throw new Error("Le nom de la catégorie est requis.");
      const { data, error } = await supabase
        .from("product_categories")
        .insert({ name, sort_order: 0 })
        .select("id, name, parent_id")
        .maybeSingle();
      if (error) throw error;
      return { created: data, note: "Les catégories produit sont partagées au niveau de la plateforme." };
    }

    case "create_service_category": {
      const name = str(args.name);
      if (!name) throw new Error("Le nom de la catégorie est requis.");
      const { data, error } = await supabase
        .from("categorieservices")
        .insert({
          nom: name,
          description: str(args.description) || "",
          idcommerce: uid,
          afficher: 1,
          status: "active",
        })
        .select("id, nom")
        .maybeSingle();
      if (error) throw error;
      return { created: data };
    }

    case "list_blog_articles": {
      const limit = num(args.limit, 20, 50);
      const { data, error } = await supabase
        .from("blog_articles")
        .select("id, title, slug, status, excerpt, created_at, published_at")
        .eq("author_id", uid)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return { articles: data || [] };
    }

    case "create_blog_article": {
      const title = str(args.title);
      const content = str(args.content);
      if (!title || !content) throw new Error("Le titre et le contenu sont requis.");
      const status = str(args.status) === "published" ? "published" : "draft";
      const { data, error } = await supabase
        .from("blog_articles")
        .insert({
          title,
          slug: `${slugify(title)}-${Date.now().toString(36)}`,
          content,
          excerpt: str(args.excerpt) || content.slice(0, 160),
          author_id: uid,
          idcommerce: uid,
          status,
          published_at: status === "published" ? new Date().toISOString() : null,
        })
        .select("id, title, slug, status")
        .maybeSingle();
      if (error) throw error;
      return { created: data };
    }

    case "list_themes": {
      const limit = num(args.limit, 10, 30);
      const { data, error } = await supabase
        .from("sitewebtheme")
        .select("id, titre, description, version, active, typetheme, business_category, is_imported")
        .eq("idcommerce", String(uid))
        .order("id", { ascending: false })
        .limit(limit);
      if (error) throw error;
      return { themes: data || [], scope: "Thèmes créés par ce commerce uniquement." };
    }

    case "get_theme": {
      const themeId = num(args.theme_id, 0, Number.MAX_SAFE_INTEGER);
      if (!themeId) throw new Error("Identifiant de thème requis.");
      const { data: theme, error } = await supabase
        .from("sitewebtheme")
        .select("id, titre, description, stylesheet, version, active, typetheme, business_category, is_imported")
        .eq("id", themeId)
        .eq("idcommerce", String(uid))
        .maybeSingle();
      if (error) throw error;
      if (!theme) throw new Error("Thème introuvable pour ce commerce.");
      const { data: pages } = await supabase
        .from("sitewebthemepage")
        .select("id, page_key, title, content, updated_at")
        .eq("idtheme", themeId)
        .order("id", { ascending: true });
      return { theme, pages: pages || [] };
    }

    case "get_theme_guide":
      return themeGuide();

    case "create_theme": {
      const title = str(args.title);
      if (!title) throw new Error("Le nom du thème est requis.");
      const css = assertSafeCode(args.css, "CSS du thème");
      const pages = normalizePages(args.pages);

      const { data: created, error } = await supabase
        .from("sitewebtheme")
        .insert({
          titre: title.slice(0, 160),
          description: str(args.description).slice(0, 500) || null,
          stylesheet: css || null,
          idauteur: uid,
          idcommerce: String(uid),
          version: "1.0.0",
          typetheme: "custom",
          business_category: str(args.business_category) || "boutique",
          active: 0,
          modedev: 1,
          is_imported: false,
          render_mode: "html",
        })
        .select("id, titre, version")
        .maybeSingle();
      if (error) throw error;

      const themeId = Number(created?.id);
      if (pages.length > 0) {
        const { error: pageError } = await supabase.from("sitewebthemepage").insert(
          pages.map((page) => ({
            idtheme: themeId,
            page_key: page.page_key,
            title: page.title,
            content: page.content,
          })),
        );
        if (pageError) throw pageError;
      }

      return {
        created: { id: themeId, title: title, pages: pages.length },
        status: "brouillon",
        note: "Thème créé en brouillon. Activez-le depuis Boutique → Thèmes après vérification visuelle.",
        security: "Code passé au filtre anti-code malveillant (scripts, iframes et handlers refusés).",
      };
    }

    case "update_theme_code": {
      const themeId = num(args.theme_id, 0, Number.MAX_SAFE_INTEGER);
      if (!themeId) throw new Error("Identifiant de thème requis.");
      const { data: owned } = await supabase
        .from("sitewebtheme")
        .select("id")
        .eq("id", themeId)
        .eq("idcommerce", String(uid))
        .maybeSingle();
      if (!owned) throw new Error("Thème introuvable pour ce commerce.");

      const patch: Json = {};
      if (typeof args.css === "string") patch.stylesheet = assertSafeCode(args.css, "CSS du thème");
      const pages = normalizePages(args.pages);
      if (Object.keys(patch).length === 0 && pages.length === 0) {
        throw new Error("Fournissez au moins un CSS ou une page à mettre à jour.");
      }
      if (Object.keys(patch).length > 0) {
        const { error } = await supabase.from("sitewebtheme").update(patch).eq("id", themeId);
        if (error) throw error;
      }
      for (const page of pages) {
        const { data: existing } = await supabase
          .from("sitewebthemepage")
          .select("id")
          .eq("idtheme", themeId)
          .eq("page_key", page.page_key)
          .maybeSingle();
        if (existing?.id) {
          const { error } = await supabase
            .from("sitewebthemepage")
            .update({ title: page.title, content: page.content, updated_at: new Date().toISOString() })
            .eq("id", existing.id);
          if (error) throw error;
        } else {
          const { error } = await supabase.from("sitewebthemepage").insert({
            idtheme: themeId,
            page_key: page.page_key,
            title: page.title,
            content: page.content,
          });
          if (error) throw error;
        }
      }
      return {
        updated: { id: themeId, pages: pages.length },
        security: "Code passé au filtre anti-code malveillant.",
      };
    }

    case "import_theme": {
      const title = str(args.title);
      if (!title) throw new Error("Le nom du thème est requis.");
      const css = assertSafeCode(args.css, "CSS du thème");
      const pages = normalizePages(args.pages);
      const { data: created, error } = await supabase
        .from("sitewebtheme")
        .insert({
          titre: title.slice(0, 160),
          description: str(args.description).slice(0, 500) || null,
          stylesheet: css || null,
          idauteur: uid,
          idcommerce: String(uid),
          version: "1.0.0",
          typetheme: "custom",
          business_category: "boutique",
          active: 0,
          modedev: 1,
          is_imported: true,
          render_mode: "html",
        })
        .select("id, titre")
        .maybeSingle();
      if (error) throw error;
      const themeId = Number(created?.id);
      if (pages.length > 0) {
        const { error: pageError } = await supabase.from("sitewebthemepage").insert(
          pages.map((page) => ({
            idtheme: themeId,
            page_key: page.page_key,
            title: page.title,
            content: page.content,
          })),
        );
        if (pageError) throw pageError;
      }
      return {
        imported: { id: themeId, title, pages: pages.length },
        security: "Import filtré : aucun script ni ressource distante non autorisée.",
      };
    }

    default:
      throw new Error(`Outil inconnu : ${tool}`);
  }
}

// deno-lint-ignore no-explicit-any
async function authenticate(req: Request, supabase: any): Promise<{ uid: number; scopes: string[]; tokenId: number; callsCount: number } | null> {
  const header = req.headers.get("authorization") || "";
  const url = new URL(req.url);
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const raw = bearer || url.searchParams.get("token") || "";
  if (!raw) return null;

  const hash = await sha256Hex(raw);
  const { data, error } = await supabase
    .from("mcp_access_tokens")
    .select("id, user_id, scopes, status, calls_count")
    .eq("token_hash", hash)
    .maybeSingle();
  if (error || !data || data.status !== "active") return null;

  const uid = Number(data.user_id);
  if (!Number.isFinite(uid) || uid <= 0) return null;

  const { data: owner } = await supabase.from("users").select("id, active").eq("id", uid).maybeSingle();
  if (!owner || Number(owner.active) === 0) return null;

  return {
    uid,
    tokenId: Number(data.id),
    callsCount: Number(data.calls_count) || 0,
    scopes: Array.isArray(data.scopes) ? (data.scopes as string[]) : [],
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const { createClient } = await import("jsr:@supabase/supabase-js@2");
  const supabase = createClient(supabaseUrl, serviceKey);

  const endpoint = `${supabaseUrl}/functions/v1/zifek-mcp`;

  if (req.method === "GET") {
    return json({
      name: "Zifek MCP",
      protocolVersion: PROTOCOL_VERSION,
      transport: "streamable-http",
      endpoint,
      authentication: "Authorization: Bearer <jeton MCP du commerce>",
      tools: toolCatalog().map((t) => t.name),
      note: "Chaque jeton est cloisonné sur un seul commerce. Le code de thème envoyé est filtré automatiquement.",
    });
  }

  const auth = await authenticate(req, supabase);
  if (!auth) {
    return json(
      { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Jeton MCP invalide ou désactivé." } },
      401,
    );
  }

  let payload: Json;
  try {
    payload = await req.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "JSON invalide." } }, 400);
  }

  const id = payload.id ?? null;
  const method = typeof payload.method === "string" ? payload.method : "";
  const params = (payload.params as Json) || {};

  const reply = (result: unknown) => json({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string) => json({ jsonrpc: "2.0", id, error: { code, message } });

  const logCall = (tool: string, status: string) => {
    void supabase
      .from("mcp_call_logs")
      .insert({ token_id: auth.tokenId, user_id: auth.uid, tool, status })
      .then(() => undefined);
    void supabase
      .from("mcp_access_tokens")
      .update({ last_used_at: new Date().toISOString(), calls_count: auth.callsCount + 1 })
      .eq("id", auth.tokenId)
      .then(() => undefined);
  };

  try {
    if (method === "initialize") {
      return reply({
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "Zifek MCP", version: "1.1.0" },
        instructions:
          "Vous agissez pour un commerce précis de la plateforme Zifek. Toutes les données sont limitées à ce commerce : ne demandez jamais les données d'un autre commerce. Pour créer un site, utilisez create_theme / update_theme_code ; le code est automatiquement filtré (aucun script, iframe ou handler autorisé).",
      });
    }

    if (method === "notifications/initialized" || method === "notifications/cancelled") {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (method === "ping") return reply({});

    if (method === "tools/list") {
      const allowed = toolCatalog().filter((t) => {
        const scope = TOOL_SCOPES[t.name];
        return auth.scopes.includes("*") || auth.scopes.includes(scope);
      });
      return reply({ tools: allowed });
    }

    if (method === "tools/call") {
      const name = typeof params.name === "string" ? params.name : "";
      const args = (params.arguments as Json) || {};
      const scope = TOOL_SCOPES[name];
      if (!scope) return fail(-32602, `Outil inconnu : ${name}`);
      if (!auth.scopes.includes("*") && !auth.scopes.includes(scope)) {
        logCall(name, "forbidden");
        return fail(-32003, `Portée « ${scope} » non autorisée pour ce jeton.`);
      }

      try {
        const result = await runTool(supabase, name, args, auth.uid);
        logCall(name, "ok");
        return reply({
          content: [{ type: "text", text: JSON.stringify(result) }],
          isError: false,
        });
      } catch (toolError) {
        logCall(name, "error");
        throw toolError;
      }
    }

    return fail(-32601, `Méthode non prise en charge : ${method}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    return json({
      jsonrpc: "2.0",
      id,
      result: { content: [{ type: "text", text: `Erreur : ${message}` }], isError: true },
    });
  }
});
