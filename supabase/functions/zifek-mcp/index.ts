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
};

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

function toolCatalog() {
  return [
    {
      name: "account_overview",
      description:
        "Vue d'ensemble du commerce connecté : produits, services, articles de blog. Lecture seule, limité à ce commerce.",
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
  ];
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
      const [products, services, posts, user] = await Promise.all([
        supabase.from("product_items").select("id", { count: "exact", head: true }).eq("owner", uid),
        supabase.from("services").select("id", { count: "exact", head: true }).eq("owner", uid),
        supabase.from("blog_articles").select("id", { count: "exact", head: true }).eq("author_id", uid),
        supabase.from("users").select("id, name, nomcommerce, user_name, Ville, Pays, monaie").eq("id", uid).maybeSingle(),
      ]);
      return {
        commerce: user.data ?? null,
        products: products.count ?? 0,
        services: services.count ?? 0,
        blog_articles: posts.count ?? 0,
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

    default:
      throw new Error(`Outil inconnu : ${tool}`);
  }
}

// deno-lint-ignore no-explicit-any
async function authenticate(req: Request, supabase: any): Promise<{ uid: number; scopes: string[]; tokenId: number } | null> {
  const header = req.headers.get("authorization") || "";
  const url = new URL(req.url);
  const bearer = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
  const raw = bearer || url.searchParams.get("token") || "";
  if (!raw) return null;

  const hash = await sha256Hex(raw);
  const { data, error } = await supabase
    .from("mcp_access_tokens")
    .select("id, user_id, scopes, status")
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
      note: "Chaque jeton est cloisonné sur un seul commerce.",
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

  try {
    if (method === "initialize") {
      return reply({
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "Zifek MCP", version: "1.0.0" },
        instructions:
          "Vous agissez pour un commerce précis de la plateforme Zifek. Toutes les données sont limitées à ce commerce : ne demandez jamais les données d'un autre commerce.",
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
        return fail(-32003, `Portée « ${scope} » non autorisée pour ce jeton.`);
      }

      const result = await runTool(supabase, name, args, auth.uid);

      void supabase
        .from("mcp_access_tokens")
        .update({ last_used_at: new Date().toISOString() })
        .eq("id", auth.tokenId)
        .then(() => undefined);

      return reply({
        content: [{ type: "text", text: JSON.stringify(result) }],
        isError: false,
      });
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
