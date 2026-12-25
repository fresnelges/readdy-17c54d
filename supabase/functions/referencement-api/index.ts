import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

type Row = Record<string, unknown>;

function admin() {
  return createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function fail(message: string, status = 400) {
  return json({ ok: false, error: message }, status);
}

function norm(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function domainOf(value: unknown): string {
  const raw = String(value ?? "").trim().toLowerCase();
  if (!raw) return "";
  const withoutProtocol = raw.replace(/^https?:\/\//, "");
  const host = withoutProtocol.split("/")[0].split("?")[0];
  return host.replace(/^www\./, "").replace(/\.$/, "");
}

function emailDomain(email: unknown): string {
  const raw = String(email ?? "").trim().toLowerCase();
  const at = raw.lastIndexOf("@");
  if (at < 0) return "";
  return raw.slice(at + 1).replace(/^www\./, "");
}

function randomKey(prefix: string, bytes = 16): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return prefix + Array.from(buffer).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sixDigitCode(): string {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return String(100000 + (buffer[0] % 900000));
}

function toArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

async function loadSite(supabase: ReturnType<typeof admin>, id: unknown): Promise<Row | null> {
  const numeric = Number(id);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const { data } = await supabase.from("referencement_sites").select("*").eq("id", numeric).maybeSingle();
  return (data as Row) || null;
}

async function loadSiteByKey(supabase: ReturnType<typeof admin>, apiKey: unknown): Promise<Row | null> {
  const key = String(apiKey ?? "").trim();
  if (!key) return null;
  const { data } = await supabase
    .from("referencement_sites")
    .select("*")
    .eq("api_key", key)
    .maybeSingle();
  return (data as Row) || null;
}

async function assertSuperAdmin(supabase: ReturnType<typeof admin>, actorId: unknown): Promise<boolean> {
  const id = Number(actorId);
  if (!Number.isFinite(id) || id <= 0) return false;
  const { data } = await supabase.from("users").select("id, typecompte").eq("id", id).maybeSingle();
  if (!data) return false;
  const type = Number((data as Row).typecompte);
  return type === 0 || type === 1;
}

async function sendVerificationEmail(params: {
  to: string;
  siteName: string;
  code: string;
  url: string;
}): Promise<{ delivery: "email" | "manual"; detail: string }> {
  const apiKey = Deno.env.get("RESEND_API_KEY");
  const fromDomain = Deno.env.get("RESEND_FROM_DOMAIN");
  if (!apiKey || !fromDomain) {
    return { delivery: "manual", detail: "Aucun expediteur e-mail configure : code a transmettre manuellement." };
  }
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: `Zifek <noreply@${fromDomain}>`,
        to: [params.to],
        subject: `Verification de ${params.siteName} — code ${params.code}`,
        html: `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#1c1917;line-height:1.6">
          <p>Vous demandez a referencer <strong>${params.siteName}</strong> dans l'assistant IA Zifek.</p>
          <p>Voici votre code de verification :</p>
          <p style="font-size:26px;font-weight:700;letter-spacing:4px">${params.code}</p>
          <p>Saisissez ce code dans Zifek, Referencement, Parametres, Verification.</p>
          <p style="color:#78716c;font-size:13px">${params.url}</p>
        </div>`,
      }),
    });
    if (!response.ok) return { delivery: "manual", detail: "Envoi e-mail indisponible : code a transmettre manuellement." };
    return { delivery: "email", detail: "Code envoye par e-mail." };
  } catch {
    return { delivery: "manual", detail: "Envoi e-mail impossible : code a transmettre manuellement." };
  }
}

const ROUTES = [
  "GET  /health",
  "GET  /schema",
  "POST /register",
  "GET  /site?site_id=",
  "POST /site/update",
  "POST /admin/partnership",
  "POST /verify/request",
  "POST /verify/send",
  "POST /verify/submit",
  "POST /verify/validate",
  "POST /verify/reject",
  "GET  /catalog?api_key=",
  "POST /catalog/sync",
  "POST /catalog/publish",
  "POST /catalog/drafts/clear",
  "POST /catalog/clear",
  "POST /mapping/suggest",
  "POST /mapping/test",
  "POST /ingest",
  "GET  /portfolio?site_id=&q=",
  "POST /portfolio/sync",
  "GET  /calendar?site_id=&from=&to=",
  "POST /calendar/sync",
  "POST /calendar/book",
  "GET  /reservations?api_key=&limit=",
  "GET  /commissions?api_key=",
  "GET  /connectors?api_key=",
  "POST /connectors/save",
  "POST /connectors/preview",
  "POST /connectors/sync",
  "POST /connectors/delete",
  "GET  /search?q=&limit=",
  "POST /events",
  "GET  /events?api_key=&ack=1",
  "POST /mcp",
];

// ─────────────────────────────────────────────────────────────
// MODELE UNIVERSEL DE CATALOGUE
//
// Chaque site partenaire garde SA structure, SES noms de colonnes et
// SES noms de tables. Le site decrit seulement une correspondance :
//   "champ Zifek"  ->  "chemin chez lui"   (ex. title -> nom_produit)
// Zifek ne voit jamais la base du partenaire : il recoit des lignes
// brutes et les ramene au modele ci-dessous.
// ─────────────────────────────────────────────────────────────

type FieldType = "text" | "number" | "int" | "bool" | "images" | "json" | "slots";

const CANONICAL_FIELDS: { key: string; label: string; type: FieldType; aliases: string[] }[] = [
  { key: "external_id", label: "Identifiant chez vous", type: "text", aliases: ["id", "uuid", "code", "ref", "reference", "sku", "identifiant", "numero", "product_id", "service_id", "annonce_id", "item_id"] },
  { key: "kind", label: "Nature (product / service / reservation)", type: "text", aliases: ["kind", "type", "nature", "type_element", "typeproduit", "genre", "categorie_type"] },
  { key: "title", label: "Titre", type: "text", aliases: ["title", "name", "nom", "titre", "libelle", "label", "designation", "product_name", "service_name", "subject", "intitule"] },
  { key: "description", label: "Description", type: "text", aliases: ["description", "desc", "resume", "content", "body", "texte", "detail", "details_texte", "short_description", "presentation"] },
  { key: "details", label: "Details libres", type: "json", aliases: ["details", "attributs", "attributes", "specs", "specifications", "caracteristiques", "meta", "extra"] },
  { key: "price", label: "Prix", type: "number", aliases: ["price", "prix", "montant", "amount", "tarif", "cost", "unit_price", "selling_price", "prix_vente", "prix_ttc", "price_ttc"] },
  { key: "currency", label: "Devise", type: "text", aliases: ["currency", "devise", "monnaie", "currency_code", "iso_devise"] },
  { key: "stock", label: "Stock", type: "int", aliases: ["stock", "qty", "quantity", "quantite", "inventory", "stock_qty", "quantite_stock", "available_qty"] },
  { key: "image", label: "Image principale", type: "text", aliases: ["image", "photo", "thumbnail", "picture", "main_image", "image_url", "cover", "visuel", "photo_url"] },
  { key: "images", label: "Galerie d'images", type: "images", aliases: ["images", "photos", "gallery", "galerie", "pictures", "media", "medias", "visuels"] },
  { key: "video", label: "Vidéo", type: "text", aliases: ["video", "video_url", "youtube", "clip", "teaser"] },
  { key: "file_url", label: "Fichier", type: "text", aliases: ["file", "file_url", "document", "pdf", "attachment", "fichier", "brochure"] },
  { key: "category", label: "Catégorie", type: "text", aliases: ["category", "categorie", "cat", "rubrique", "section", "family", "famille", "type_produit"] },
  { key: "keywords", label: "Mots-clés", type: "text", aliases: ["keywords", "mots_cles", "search_terms", "tags_recherche", "tags"] },
  { key: "url", label: "Lien de la fiche", type: "text", aliases: ["url", "link", "lien", "permalink", "slug", "product_url", "canonical"] },
  { key: "city", label: "Ville (facultatif)", type: "text", aliases: ["city", "ville", "localite", "town", "commune", "localisation_ville"] },
  { key: "country", label: "Pays (facultatif)", type: "text", aliases: ["country", "pays", "nation", "country_code", "pays_code"] },
  { key: "region", label: "Région (facultatif)", type: "text", aliases: ["region", "wilaya", "province", "etat", "state", "prefecture"] },
  { key: "address", label: "Adresse (facultatif)", type: "text", aliases: ["address", "adresse", "location", "lieu", "adresse_complete"] },
  { key: "latitude", label: "Latitude", type: "number", aliases: ["lat", "latitude"] },
  { key: "longitude", label: "Longitude", type: "number", aliases: ["lng", "lon", "longitude"] },
  { key: "availability", label: "Créneaux disponibles", type: "slots", aliases: ["availability", "disponibilite", "slots", "creneaux", "time_slots", "horaires", "planning", "dates_disponibles"] },
  { key: "rating", label: "Note / étoiles", type: "number", aliases: ["rating", "note", "stars", "avis_note", "score"] },
  { key: "active", label: "Publié / actif", type: "bool", aliases: ["active", "actif", "status", "statut", "etat", "published", "publie", "visible", "is_active", "en_ligne"] },
];

const CANONICAL_KEYS = CANONICAL_FIELDS.map((field) => field.key);

function normalizeKey(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function shortHash(value: string): string {
  let acc = 7;
  for (let index = 0; index < value.length; index += 1) {
    acc = (acc * 31 + value.charCodeAt(index)) % 100000007;
  }
  return acc.toString(36);
}

/** Lit "a.b[0].c" ou "items[*].name" dans une ligne brute. */
function readPath(node: unknown, path: string): unknown {
  if (!path) return node;
  const dot = path.indexOf(".");
  const head = dot >= 0 ? path.slice(0, dot) : path;
  const rest = dot >= 0 ? path.slice(dot + 1) : "";
  const match = head.match(/^([^\[\]]*)((?:\[[^\]]*\])*)$/);
  const key = match ? match[1] : head;
  const brackets = match ? match[2] : "";

  let current: unknown = node;
  if (key) {
    if (current === null || current === undefined || typeof current !== "object") return undefined;
    current = (current as Row)[key];
  }

  const selectors = Array.from(brackets.matchAll(/\[([^\]]*)\]/g)).map((entry) => entry[1]);
  for (const selector of selectors) {
    if (selector === "*") {
      if (!Array.isArray(current)) return undefined;
      if (!rest) return current;
      return (current as unknown[])
        .map((entry) => readPath(entry, rest))
        .filter((entry) => entry !== undefined && entry !== null);
    }
    const index = Number(selector);
    if (!Number.isFinite(index) || !Array.isArray(current)) return undefined;
    current = (current as unknown[])[index];
  }

  return rest ? readPath(current, rest) : current;
}

function collectPaths(node: unknown, prefix = "", depth = 0): string[] {
  if (node === null || node === undefined) return prefix ? [prefix] : [];
  if (Array.isArray(node)) {
    if (node.length === 0) return prefix ? [prefix] : [];
    const first = node[0];
    if (first && typeof first === "object" && !Array.isArray(first) && depth < 3) {
      return collectPaths(first, `${prefix}[*]`, depth + 1);
    }
    return prefix ? [prefix] : [];
  }
  if (typeof node === "object") {
    if (depth >= 3) return prefix ? [prefix] : [];
    const paths: string[] = [];
    for (const [childKey, childValue] of Object.entries(node as Row)) {
      paths.push(...collectPaths(childValue, prefix ? `${prefix}.${childKey}` : childKey, depth + 1));
    }
    return paths;
  }
  return prefix ? [prefix] : [];
}

function suggestMapping(sample: Row) {
  const paths = collectPaths(sample);
  const used = new Set<string>();
  const mapping: Record<string, string> = {};

  const entries = paths.map((path) => {
    const last = path.split(".").pop() || path;
    return { path, key: normalizeKey(last), full: normalizeKey(path) };
  });

  for (const field of CANONICAL_FIELDS) {
    const aliases = [field.key, ...field.aliases].map(normalizeKey);
    let best: { path: string; score: number } | null = null;
    for (const entry of entries) {
      if (used.has(entry.path)) continue;
      let score = 0;
      for (const alias of aliases) {
        if (!alias) continue;
        if (entry.key === alias) score = Math.max(score, 100);
        else if (entry.full === alias) score = Math.max(score, 95);
        else if (alias.length > 3 && entry.key.endsWith(alias)) score = Math.max(score, 78);
        else if (alias.length > 4 && entry.key.includes(alias)) score = Math.max(score, 62);
      }
      if (score > 0 && (!best || score > best.score)) best = { path: entry.path, score };
    }
    if (best && best.score >= 62) {
      mapping[field.key] = best.path;
      used.add(best.path);
    }
  }

  const unmatched = entries
    .filter((entry) => !used.has(entry.path))
    .map((entry) => ({ path: entry.path, value: readPath(sample, entry.path) }));

  return {
    mapping,
    unmatched,
    detected_fields: Object.keys(mapping).length,
    confidence: Math.round((Object.keys(mapping).length / CANONICAL_FIELDS.length) * 100),
  };
}

function cleanText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) return value.length ? cleanText(value[0]) : null;
  if (typeof value === "object") return null;
  const text = String(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return text ? text.slice(0, 4000) : null;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function clampNumber(value: number | null, min: number, max: number): number | null {
  if (value === null) return null;
  return Math.min(Math.max(value, min), max);
}

function toNumber(value: unknown, divisor = 1): number | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") return Number.isFinite(value) ? roundMoney(value / divisor) : null;
  let raw = String(value).replace(/[^0-9.,-]/g, "").trim();
  if (!raw) return null;
  const lastComma = raw.lastIndexOf(",");
  const lastDot = raw.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) raw = raw.replace(/\./g, "").replace(",", ".");
    else raw = raw.replace(/,/g, "");
  } else if (lastComma > -1) {
    raw = raw.replace(",", ".");
  }
  const numeric = Number(raw);
  return Number.isFinite(numeric) ? roundMoney(numeric / divisor) : null;
}

function toStringArray(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  if (Array.isArray(value)) return value.flatMap((entry) => toStringArray(entry));
  if (typeof value === "object") {
    const obj = value as Row;
    return toStringArray(obj.url ?? obj.src ?? obj.image ?? obj.path ?? obj.link ?? obj.photo);
  }
  const text = String(value).trim();
  if (!text) return [];
  if ((text.startsWith("[") && text.endsWith("]")) || (text.startsWith("{") && text.endsWith("}"))) {
    try {
      return toStringArray(JSON.parse(text));
    } catch {
      return [text];
    }
  }
  if (text.includes("|")) return text.split("|").map((entry) => entry.trim()).filter(Boolean);
  if (text.includes(",") && !text.startsWith("http")) {
    return text.split(",").map((entry) => entry.trim()).filter(Boolean);
  }
  return [text];
}

function toBool(value: unknown): boolean | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  const key = normalizeKey(value);
  if (["1", "true", "oui", "yes", "y", "actif", "active", "online", "publie", "published", "enabled", "disponible", "valide", "confirmed"].includes(key)) return true;
  if (["0", "false", "non", "no", "n", "inactif", "inactive", "archive", "brouillon", "draft", "disabled", "rupture", "epuise", "annule", "cancelled"].includes(key)) return false;
  return null;
}

function parseAvailability(value: unknown): Row[] {
  if (value === null || value === undefined || value === "") return [];
  let list: unknown[] = [];
  if (Array.isArray(value)) list = value;
  else if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value);
      list = Array.isArray(parsed) ? parsed : [];
    } catch {
      list = value.split(/[,;]/).map((entry) => entry.trim()).filter(Boolean);
    }
  } else if (typeof value === "object") {
    const obj = value as Row;
    list = Array.isArray(obj.slots) ? (obj.slots as unknown[]) : [];
  }

  return list
    .slice(0, 200)
    .map((slot) => {
      if (typeof slot === "string") return { start: slot, end: null, capacity: null, label: null };
      const obj = (slot || {}) as Row;
      return {
        start: obj.start ?? obj.from ?? obj.date ?? obj.debut ?? obj.time ?? obj.slot ?? obj.heure ?? null,
        end: obj.end ?? obj.to ?? obj.fin ?? null,
        capacity: toNumber(obj.capacity ?? obj.places ?? obj.remaining ?? obj.disponible ?? obj.seats),
        label: obj.label ?? obj.name ?? obj.titre ?? null,
      };
    })
    .filter((slot) => slot.start !== null || slot.label !== null);
}

function sanitizeRaw(raw: Row): Row {
  const out: Row = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "string") {
      out[key] = value.length > 800 ? `${value.slice(0, 800)}…` : value;
    } else if (value && typeof value === "object") {
      try {
        out[key] = JSON.stringify(value).length > 2000 ? null : value;
      } catch {
        out[key] = null;
      }
    } else {
      out[key] = value;
    }
  }
  return out;
}

interface NormalizeContext {
  mapping: Row;
  constants: Row;
  transforms: Row;
  defaults: Row;
}

function readField(raw: Row, ctx: NormalizeContext, field: string): unknown {
  if (ctx.constants[field] !== undefined && ctx.constants[field] !== null && ctx.constants[field] !== "") {
    return ctx.constants[field];
  }
  const path = ctx.mapping?.[field];
  if (path) {
    const value = readPath(raw, String(path));
    if (value !== undefined) return value;
  }
  if (raw[field] !== undefined) return raw[field];
  return undefined;
}

function normalizeItem(
  raw: Row,
  ctx: NormalizeContext,
  site: Row,
  index: number,
  resource: string | null,
  draft = false,
): Row | null {
  const divisor = Number(ctx.transforms?.price_divisor) || 1;
  const kindMap = (ctx.transforms?.kind_map || {}) as Row;

  const rawKind = cleanText(readField(raw, ctx, "kind")) || cleanText(ctx.defaults?.kind) || "product";
  const mappedKind = kindMap[rawKind] ?? kindMap[normalizeKey(rawKind)] ?? rawKind;
  const kindKey = normalizeKey(mappedKind);
  // `portfolio` = projets déjà réalisés, exposés en plus du catalogue.
  const kind = ["product", "service", "reservation", "portfolio"].includes(kindKey) ? kindKey : "product";

  const title = cleanText(readField(raw, ctx, "title"));
  if (!title) return null;

  const images = toStringArray(readField(raw, ctx, "images"));
  const primaryImage = cleanText(readField(raw, ctx, "image")) || images[0] || null;
  if (primaryImage && !images.includes(primaryImage)) images.unshift(primaryImage);

  const externalId =
    cleanText(readField(raw, ctx, "external_id")) ||
    cleanText(raw.id) ||
    cleanText(raw.uuid) ||
    `auto-${shortHash(`${title}-${String(readField(raw, ctx, "price") ?? "")}`)}`;

  const detailsSource = readField(raw, ctx, "details");
  const details =
    detailsSource && typeof detailsSource === "object" && !Array.isArray(detailsSource)
      ? (detailsSource as Row)
      : {};

  const tags = toStringArray(readField(raw, ctx, "tags"));
  const category = cleanText(readField(raw, ctx, "category"));
  const city = cleanText(readField(raw, ctx, "city")) || cleanText(ctx.defaults?.city) || cleanText(site.default_city);
  const country = cleanText(readField(raw, ctx, "country")) || cleanText(ctx.defaults?.country) || cleanText(site.default_country);
  const keywordsSource = cleanText(readField(raw, ctx, "keywords"));
  const keywords =
    keywordsSource ||
    [title, category, city, country, ...tags].filter(Boolean).join(" ").slice(0, 900);

  return {
    site_id: site.id,
    external_id: String(externalId).slice(0, 200),
    kind,
    title: title.slice(0, 300),
    description: cleanText(readField(raw, ctx, "description")),
    details,
    price: toNumber(readField(raw, ctx, "price")),
    currency:
      cleanText(readField(raw, ctx, "currency")) ||
      cleanText(ctx.defaults?.currency) ||
      cleanText(site.default_currency) ||
      "MAD",
    stock: toNumber(readField(raw, ctx, "stock")) === null ? null : Math.trunc(toNumber(readField(raw, ctx, "stock")) as number),
    image: primaryImage,
    images,
    video: cleanText(readField(raw, ctx, "video")),
    file_url: cleanText(readField(raw, ctx, "file_url")),
    category,
    keywords,
    url: cleanText(readField(raw, ctx, "url")),
    city,
    country,
    region: cleanText(readField(raw, ctx, "region")),
    address: cleanText(readField(raw, ctx, "address")),
    latitude: clampNumber(toNumber(readField(raw, ctx, "latitude")), -90, 90),
    longitude: clampNumber(toNumber(readField(raw, ctx, "longitude")), -180, 180),
    availability: parseAvailability(readField(raw, ctx, "availability")),
    tags,
    rating: clampNumber(toNumber(readField(raw, ctx, "rating")), 0, 9.99),
    source_resource: draft ? `draft:${resource || "catalogue"}` : resource,
    raw: sanitizeRaw(raw),
    // Un brouillon n'est jamais visible : il est stocke inactif jusqu'a publication.
    active: draft ? false : toBool(readField(raw, ctx, "active")) !== false,
    updated_at: new Date().toISOString(),
  };
}

function buildContext(body: Row, connector: Row | null): NormalizeContext {
  return {
    mapping: ((body.mapping ?? connector?.mapping ?? {}) as Row) || {},
    constants: ((body.constants ?? connector?.constants ?? {}) as Row) || {},
    transforms: ((body.transforms ?? connector?.transforms ?? {}) as Row) || {},
    defaults: ((body.defaults ?? connector?.defaults ?? {}) as Row) || {},
  };
}

async function logIngest(
  supabase: ReturnType<typeof admin>,
  site: Row,
  connectorId: number | null,
  resource: string | null,
  received: number,
  saved: number,
  skipped: number,
  status: string,
  message: string | null,
  startedAt: number,
) {
  await supabase.from("referencement_ingest_logs").insert({
    site_id: site.id,
    connector_id: connectorId,
    mode: connectorId ? "pull" : "push",
    resource,
    received,
    saved,
    skipped,
    status,
    message: message ? String(message).slice(0, 800) : null,
    duration_ms: Date.now() - startedAt,
  });
}

async function ingestRows(site: Row, body: Row) {
  const supabase = admin();
  const startedAt = Date.now();
  const draft = body.draft === true;
  const connectorId = Number(body.connector_id) || null;
  const connector = connectorId ? await loadConnector(supabase, Number(site.id), connectorId) : null;
  if (connectorId && !connector) return { ok: false, error: "Connexion introuvable pour ce site." };

  const ctx = buildContext(body, connector);
  const resource = body.resource
    ? String(body.resource).slice(0, 80)
    : connector?.resource
      ? String(connector.resource)
      : null;

  const items = (Array.isArray(body.items)
    ? body.items
    : body.items && typeof body.items === "object"
      ? [body.items]
      : []) as Row[];
  if (items.length === 0) return { ok: false, error: "Aucune ligne recue." };
  if (items.length > 5000) return { ok: false, error: "Trop de lignes en une fois (maximum 5000)." };

  const deduped = new Map<string, Row>();
  let skipped = 0;
  items.forEach((raw, index) => {
    if (!raw || typeof raw !== "object") {
      skipped += 1;
      return;
    }
    const normalized = normalizeItem(raw, ctx, site, index, resource, draft);
    if (!normalized) {
      skipped += 1;
      return;
    }
    deduped.set(String(normalized.external_id), normalized);
  });

  const payload = Array.from(deduped.values());
  let saved = 0;
  for (let index = 0; index < payload.length; index += 150) {
    const chunk = payload.slice(index, index + 150);
    const { error } = await supabase
      .from("referencement_catalog")
      .upsert(chunk, { onConflict: "site_id,external_id" });
    if (error) {
      await logIngest(supabase, site, connectorId, resource, items.length, saved, skipped, "error", error.message, startedAt);
      return { ok: false, error: error.message };
    }
    saved += chunk.length;
  }

  await logIngest(
    supabase,
    site,
    connectorId,
    resource,
    items.length,
    saved,
    skipped,
    "ok",
    draft ? "Import brouillon : fiches non publiees." : null,
    startedAt,
  );
  return {
    ok: true,
    received: items.length,
    saved,
    skipped,
    draft,
    resource,
    hint:
      skipped > 0 && saved === 0
        ? "Aucune ligne valide : verifiez la correspondance du titre."
        : null,
  };
}

async function loadConnector(supabase: ReturnType<typeof admin>, siteId: number, id: unknown): Promise<Row | null> {
  const numeric = Number(id);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  const { data } = await supabase
    .from("referencement_connectors")
    .select("*")
    .eq("id", numeric)
    .eq("site_id", siteId)
    .maybeSingle();
  return (data as Row) || null;
}

const CONNECTOR_FIELDS = [
  "name", "resource", "mode", "base_url", "http_method", "items_path",
  "headers", "query_params", "pagination", "mapping", "constants", "transforms",
  "defaults", "sample", "active",
];

function connectorPatch(body: Row): Row {
  const patch: Row = { updated_at: new Date().toISOString() };
  for (const key of CONNECTOR_FIELDS) {
    if (body[key] !== undefined) patch[key] = body[key];
  }
  if (patch.mode && !["push", "pull"].includes(String(patch.mode))) patch.mode = "push";
  return patch;
}

async function fetchRemoteRows(
  baseUrl: string,
  headers: Row,
  itemsPath: string,
  queryParams: Row = {},
  method = "GET",
): Promise<{ rows: Row[]; error: string | null }> {
  try {
    const url = new URL(baseUrl);
    for (const [key, value] of Object.entries(queryParams || {})) {
      if (value !== null && value !== undefined && value !== "") url.searchParams.set(key, String(value));
    }
    const requestHeaders: Record<string, string> = { Accept: "application/json", "Content-Type": "application/json" };
    for (const [key, value] of Object.entries(headers || {})) {
      if (value !== null && value !== undefined && value !== "") requestHeaders[key] = String(value);
    }
    const response = await fetch(url.toString(), {
      method: String(method || "GET").toUpperCase() === "POST" ? "POST" : "GET",
      headers: requestHeaders,
    });
    if (!response.ok) return { rows: [], error: `Le site a repondu HTTP ${response.status}.` };
    const payload = await response.json().catch(() => null);
    if (payload === null) return { rows: [], error: "Reponse illisible (JSON attendu)." };
    const target = readPath(payload, itemsPath);
    const candidate = target ?? payload;
    const list = Array.isArray(candidate) ? candidate : toArray((candidate as Row)?.items ?? (candidate as Row)?.data);
    return { rows: list as Row[], error: null };
  } catch (error) {
    return { rows: [], error: error instanceof Error ? error.message : "Collecte impossible." };
  }
}

async function syncConnector(site: Row, connector: Row) {
  const supabase = admin();
  const baseUrl = String(connector.base_url || "").trim();
  if (!baseUrl) return { ok: false, error: "Adresse de collecte absente." };

  const pagination = (connector.pagination || {}) as Row;
  const maxPages = Math.min(Math.max(Number(pagination.max_pages) || 1, 1), 10);
  const collected: Row[] = [];
  let failure: string | null = null;

  for (let page = 1; page <= maxPages; page += 1) {
    const params: Row = { ...((connector.query_params || {}) as Row) };
    if (page > 1 && pagination.page_param) params[String(pagination.page_param)] = page;
    if (pagination.page_size && pagination.size_param) params[String(pagination.size_param)] = pagination.page_size;

    const { rows, error } = await fetchRemoteRows(
      baseUrl,
      (connector.headers || {}) as Row,
      String(connector.items_path || ""),
      params,
      String(connector.http_method || "GET"),
    );
    if (error) {
      failure = error;
      break;
    }
    if (rows.length === 0) break;
    collected.push(...rows);
    if (rows.length < Number(pagination.page_size || 0)) break;
    if (!pagination.page_param) break;
  }

  if (failure || collected.length === 0) {
    await supabase
      .from("referencement_connectors")
      .update({
        last_sync_at: new Date().toISOString(),
        last_sync_status: "error",
        last_sync_message: failure || "Aucune ligne recuperee.",
        updated_at: new Date().toISOString(),
      })
      .eq("id", connector.id);
    return { ok: false, error: failure || "Aucune ligne recuperee." };
  }

  const result = await ingestRows(site, {
    connector_id: connector.id,
    items: collected,
    draft: ((connector.constants || {}) as Row).draft === true,
  });
  await supabase
    .from("referencement_connectors")
    .update({
      last_sync_at: new Date().toISOString(),
      last_sync_status: result.ok ? "ok" : "error",
      last_sync_message: result.ok ? null : String(result.error || "Import refuse."),
      last_item_count: result.ok ? Number(result.saved) || 0 : 0,
      updated_at: new Date().toISOString(),
    })
    .eq("id", connector.id);
  return result;
}

async function searchCatalog(params: {
  query: string;
  limit: number;
  kind?: string;
  city?: string;
  country?: string;
}) {
  const supabase = admin();
  const { data } = await supabase
    .from("referencement_catalog")
    .select("*, referencement_sites!inner(id, site_name, site_url, domain, status, logo, phone, type_label)")
    .eq("active", true)
    .eq("referencement_sites.status", "verified")
    .limit(500);

  const rows = (data || []) as Row[];
  const terms = norm(params.query).split(" ").filter((t) => t.length > 1);
  const wantKind = norm(params.kind);
  const wantCity = norm(params.city);
  const wantCountry = norm(params.country);

  const scored: { score: number; row: Row }[] = [];
  for (const row of rows) {
    if (wantKind && norm(row.kind) !== wantKind) continue;
    const place = norm(`${row.city || ""} ${row.country || ""} ${row.region || ""}`);
    const haystack = norm(
      `${row.title} ${row.description} ${row.keywords} ${row.category} ${row.city} ${row.country} ${row.region} ${row.address} ${JSON.stringify(row.tags || [])}`,
    );
    let score = 0;
    for (const term of terms) {
      if (norm(row.title).includes(term)) score += 6;
      if (norm(row.keywords).includes(term)) score += 4;
      if (norm(row.category).includes(term)) score += 3;
      if (place.includes(term)) score += 3;
      if (haystack.includes(term)) score += 1;
    }
    if (terms.length === 0) score = 1;
    if (score <= 0) continue;
    // La ville et le pays favorisent un resultat, mais ne filtrent jamais :
    // une fiche sans localisation reste visible.
    if (wantCity && norm(row.city) === wantCity) score += 2;
    if (wantCountry && norm(row.country) === wantCountry) score += 2;
    scored.push({ score, row });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, params.limit).map(({ row }) => {
    const site = (row.referencement_sites || {}) as Row;
    return {
      id: row.id,
      site_id: row.site_id,
      external_id: row.external_id,
      kind: row.kind,
      title: row.title,
      description: row.description,
      details: row.details,
      price: row.price,
      currency: row.currency,
      stock: row.stock,
      image: row.image,
      images: row.images,
      video: row.video,
      file_url: row.file_url,
      category: row.category,
      url: row.url,
      city: row.city,
      country: row.country,
      region: row.region,
      address: row.address,
      latitude: row.latitude,
      longitude: row.longitude,
      availability: row.availability,
      tags: row.tags,
      rating: row.rating,
      site: {
        id: site.id,
        name: site.site_name,
        url: site.site_url,
        domain: site.domain,
        logo: site.logo,
        phone: site.phone,
        type: site.type_label,
      },
    };
  });
}

const MCP_TOOLS = [
  {
    name: "search_referenced_items",
    description:
      "Recherche les produits, services et reservations des sites partenaires verifies (catalogue Zifek).",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "Mots-cles de la recherche" },
        kind: { type: "string", enum: ["product", "service", "reservation", "portfolio"] },
        limit: { type: "number", description: "Nombre maximum de resultats (1-20)" },
      },
      required: ["query"],
    },
  },
  {
    name: "get_partner_portfolio",
    description:
      "Renvoie les projets deja realises (portfolio) d'un site partenaire verifie.",
    inputSchema: {
      type: "object",
      properties: {
        site_id: { type: "number", description: "Identifiant du site partenaire" },
        q: { type: "string", description: "Mots-cles pour filtrer les projets" },
      },
      required: ["site_id"],
    },
  },
  {
    name: "list_partner_availability",
    description:
      "Renvoie le calendrier de reservation (creneaux et places restantes) d'un site partenaire verifie.",
    inputSchema: {
      type: "object",
      properties: {
        site_id: { type: "number", description: "Identifiant du site partenaire" },
        from: { type: "string", description: "Date de debut AAAA-MM-JJ" },
        to: { type: "string", description: "Date de fin AAAA-MM-JJ" },
      },
      required: ["site_id"],
    },
  },
  {
    name: "describe_catalog_schema",
    description:
      "Renvoie le modele universel du catalogue Zifek : champs attendus, alias acceptes, champs facultatifs (ville, pays, creneaux).",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "ingest_partner_items",
    description:
      "Envoie vos lignes BRUTES (votre structure) et la correspondance champ Zifek -> chemin chez vous. Zifek normalise et publie.",
    inputSchema: {
      type: "object",
      properties: {
        api_key: { type: "string" },
        resource: { type: "string", description: "Nom de votre table ou endpoint, ex. annonces" },
        mapping: { type: "object", description: "ex. { title: 'nom', price: 'prix', city: 'ville' }" },
        constants: { type: "object", description: "Valeurs fixes, ex. { kind: 'service', country: 'MA' }" },
        transforms: { type: "object", description: "ex. { price_divisor: 100 }" },
        defaults: { type: "object", description: "ex. { currency: 'MAD', city: 'Casablanca' }" },
        items: { type: "array", items: { type: "object" } },
      },
      required: ["api_key", "items"],
    },
  },
  {
    name: "push_catalog",
    description: "Envoie ou met a jour des fiches du catalogue du site (necessite la cle API du site).",
    inputSchema: {
      type: "object",
      properties: {
        api_key: { type: "string" },
        items: { type: "array", items: { type: "object" } },
        mapping: { type: "object" },
      },
      required: ["api_key", "items"],
    },
  },
  {
    name: "pull_events",
    description: "Recupere les evenements Zifek destines au site (commandes, statuts, visites, mots-cles).",
    inputSchema: {
      type: "object",
      properties: { api_key: { type: "string" }, limit: { type: "number" } },
      required: ["api_key"],
    },
  },
];

async function handleMcp(body: Row) {
  const method = String(body.method || "");
  const params = (body.params || {}) as Row;
  const rpcId = body.id ?? null;
  const reply = (result: unknown) => json({ jsonrpc: "2.0", id: rpcId, result });
  const error = (message: string) => json({ jsonrpc: "2.0", id: rpcId, error: { code: -32602, message } }, 200);

  if (method === "initialize") {
    return reply({
      protocolVersion: "2024-11-05",
      serverInfo: { name: "zifek-referencement", version: "1.0.0" },
      capabilities: { tools: {} },
    });
  }
  if (method === "tools/list") return reply({ tools: MCP_TOOLS });
  if (method === "tools/call") {
    const name = String(params.name || "");
    const args = (params.arguments || {}) as Row;
    if (name === "search_referenced_items") {
      const items = await searchCatalog({
        query: String(args.query || ""),
        limit: Math.min(Math.max(Number(args.limit) || 8, 1), 20),
        kind: args.kind ? String(args.kind) : undefined,
      });
      return reply({ content: [{ type: "text", text: JSON.stringify({ items }) }] });
    }
    if (name === "push_catalog") {
      return reply({ content: [{ type: "text", text: JSON.stringify(await syncCatalog(args.api_key, args.items, {
        mapping: args.mapping,
        constants: args.constants,
        transforms: args.transforms,
        defaults: args.defaults,
        resource: args.resource,
      })) }] });
    }
    if (name === "ingest_partner_items") {
      const supabase = admin();
      const site = await loadSiteByKey(supabase, args.api_key);
      if (!site) return error("Cle API invalide.");
      if (String(site.status) !== "verified" && args.draft !== true) {
        return error("Site non verifie : utilisez draft: true pour un import de test.");
      }
      return reply({ content: [{ type: "text", text: JSON.stringify(await ingestRows(site, args)) }] });
    }
    if (name === "describe_catalog_schema") {
      return reply({ content: [{ type: "text", text: JSON.stringify({
        canonical_fields: CANONICAL_FIELDS,
        kinds: ["product", "service", "reservation", "portfolio"],
        optional_fields: ["city", "country", "region", "address", "availability"],
      }) }] });
    }
    if (name === "get_partner_portfolio") {
      const supabase = admin();
      const site = await loadSite(supabase, args.site_id);
      if (!site || String(site.status) !== "verified") return error("Site introuvable ou non verifie.");
      const items = await fetchPortfolioItems(supabase, site, { query: String(args.q || "") });
      return reply({ content: [{ type: "text", text: JSON.stringify({
        site: { id: site.id, name: site.site_name, url: site.site_url },
        count: items.length,
        items,
      }) }] });
    }
    if (name === "list_partner_availability") {
      const supabase = admin();
      const site = await loadSite(supabase, args.site_id);
      if (!site || String(site.status) !== "verified") return error("Site introuvable ou non verifie.");
      const slots = await fetchCalendarSlots(supabase, site, {
        from: normDate(args.from),
        to: normDate(args.to),
      });
      return reply({ content: [{ type: "text", text: JSON.stringify({
        site: { id: site.id, name: site.site_name, url: site.site_url },
        count: slots.length,
        slots,
      }) }] });
    }
    if (name === "pull_events") {
      return reply({ content: [{ type: "text", text: JSON.stringify(await pullEvents(args.api_key, args.limit)) }] });
    }
    return error(`Outil inconnu : ${name}`);
  }
  return error(`Methode inconnue : ${method}`);
}

async function syncCatalog(apiKey: unknown, items: unknown, extra: Row = {}) {
  const supabase = admin();
  const site = await loadSiteByKey(supabase, apiKey);
  if (!site) return { ok: false, error: "Cle API invalide." };
  if (String(site.status) !== "verified" && extra.draft !== true) {
    return { ok: false, error: "Site non verifie : seuls les imports en brouillon sont acceptes (envoyez draft: true)." };
  }
  const result = await ingestRows(site, { ...extra, items });
  if (!result.ok) return result;
  return { ...result, synced: result.saved };
}

async function pullEvents(apiKey: unknown, limit: unknown, ack = false) {
  const supabase = admin();
  const site = await loadSiteByKey(supabase, apiKey);
  if (!site) return { ok: false, error: "Cle API invalide." };
  const max = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const { data } = await supabase
    .from("referencement_events")
    .select("id, event_type, payload, status, created_at")
    .eq("site_id", site.id)
    .order("id", { ascending: true })
    .limit(max);
  const events = (data || []) as Row[];
  if (ack && events.length > 0) {
    const ids = events.map((e) => e.id);
    await supabase
      .from("referencement_events")
      .update({ status: "delivered", delivered_at: new Date().toISOString() })
      .in("id", ids);
  }
  return { ok: true, site_id: site.id, events };
}

// ─────────────────────────────────────────────────────────────
// PORTFOLIO & CALENDRIER DE RESERVATION
//
// Un site de type service expose en plus :
//  • ses PROJETS DEJA REALISES (portfolio) -> kind = "portfolio"
//  • son CALENDRIER de reservation         -> referencement_calendar_slots
// Le chat IA peut les afficher ; une reservation prise depuis Zifek
// previent immediatement le commercant (cloche de notification).
// ─────────────────────────────────────────────────────────────

const SLOT_STATUSES = ["open", "full", "closed"];

function normDate(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const raw = String(value).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  return raw;
}

function normTime(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return null;
  const raw = String(value).trim().replace("h", ":").replace("H", ":");
  const match = raw.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || hours < 0 || hours > 23) return null;
  if (!Number.isFinite(minutes) || minutes < 0 || minutes > 59) return null;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00`;
}

/** Lit les creneaux envoyes par le partenaire, quels que soient ses noms de champs. */
function parseCalendarSlots(value: unknown): Row[] {
  const list = Array.isArray(value) ? value : [];
  const out: Row[] = [];
  for (const entry of list) {
    if (!entry || typeof entry !== "object") continue;
    const slot = entry as Row;
    const date = normDate(slot.date ?? slot.slot_date ?? slot.jour ?? slot.day ?? slot.disponible_le);
    const start = normTime(
      slot.start_time ?? slot.start ?? slot.from ?? slot.debut ?? slot.heure ?? slot.time ?? slot.hour,
    );
    if (!date || !start) continue;

    const row: Row = {
      resource: String(slot.resource ?? slot.service_id ?? slot.external_id ?? slot.service ?? "").slice(0, 200),
      resource_title: cleanText(slot.resource_title ?? slot.service_name ?? slot.titre)?.slice(0, 300) ?? null,
      slot_date: date,
      start_time: start,
      end_time: normTime(slot.end_time ?? slot.end ?? slot.to ?? slot.fin),
      note: cleanText(slot.note)?.slice(0, 300) ?? null,
      updated_at: new Date().toISOString(),
    };
    if (slot.capacity !== undefined && slot.capacity !== null && slot.capacity !== "") {
      const capacity = Math.trunc(Number(slot.capacity));
      row.capacity = Number.isFinite(capacity) && capacity >= 0 ? capacity : null;
    }
    if (slot.booked !== undefined && slot.booked !== null && slot.booked !== "") {
      const booked = Math.trunc(Number(slot.booked));
      row.booked = Number.isFinite(booked) && booked >= 0 ? booked : 0;
    }
    const rawStatus = String(slot.status ?? "").toLowerCase().trim();
    if (SLOT_STATUSES.includes(rawStatus)) row.status = rawStatus;
    else if (toBool(slot.open) === false) row.status = "closed";
    out.push(row);
  }
  return out;
}

async function fetchPortfolioItems(
  supabase: ReturnType<typeof admin>,
  site: Row,
  opts: { includeInactive?: boolean; query?: string } = {},
) {
  let query = supabase
    .from("referencement_catalog")
    .select("*")
    .eq("site_id", site.id)
    .eq("kind", "portfolio");
  if (!opts.includeInactive) query = query.eq("active", true);
  const { data } = await query.order("updated_at", { ascending: false }).limit(120);
  const rows = (data || []) as Row[];
  const needle = norm(opts.query || "");
  if (!needle) return rows;
  return rows.filter((row) => norm(`${row.title} ${row.description} ${row.keywords} ${row.category}`).includes(needle));
}

async function fetchCalendarSlots(
  supabase: ReturnType<typeof admin>,
  site: Row,
  opts: { from?: string | null; to?: string | null; resource?: string | null } = {},
) {
  const from = opts.from || normDate(new Date().toISOString()) || "1970-01-01";
  let query = supabase
    .from("referencement_calendar_slots")
    .select("*")
    .eq("site_id", site.id)
    .gte("slot_date", from);
  if (opts.to) query = query.lte("slot_date", opts.to);
  if (opts.resource) query = query.eq("resource", opts.resource);
  const { data } = await query
    .order("slot_date", { ascending: true })
    .order("start_time", { ascending: true })
    .limit(500);
  return (data || []) as Row[];
}

/** Montant d'une commande lu dans le payload, quels que soient les noms de champs. */
function orderAmountOf(payload: Row): number | null {
  const candidates = [
    payload.total, payload.amount, payload.total_ttc, payload.totalttc, payload.price,
    payload.montant, payload.subtotal, payload.total_commande,
  ];
  for (const value of candidates) {
    if (value === null || value === undefined || value === "") continue;
    const numeric = typeof value === "number" ? value : Number(String(value).replace(/[^0-9.,-]/g, "").replace(",", "."));
    if (Number.isFinite(numeric)) return Math.round(numeric * 100) / 100;
  }
  return null;
}

function orderRefOf(payload: Row): string {
  const raw = payload.order_ref ?? payload.order_id ?? payload.commande_id ?? payload.reference ?? payload.id;
  if (raw === null || raw === undefined) return "";
  return String(raw).slice(0, 80);
}

/**
 * Recapitulatif des commandes recues et des commissions dues a Zifek.
 * Le montant par commande vient des evenements `order_*` envoyes par le
 * partenaire ; la commission n'est calculee qu'en mode « pourcentage ».
 */
async function partnerCommissions(supabase: ReturnType<typeof admin>, site: Row) {
  const { data } = await supabase
    .from("referencement_events")
    .select("id, event_type, payload, created_at")
    .eq("site_id", site.id)
    .like("event_type", "order%")
    .order("id", { ascending: false })
    .limit(400);

  const percent = Number(site.commission_percent ?? 4);
  const percentage = String(site.partnership_mode || "lead") === "percentage";
  const seen = new Set<string>();
  const orders: Row[] = [];

  for (const row of ((data || []) as Row[])) {
    const payload = (row.payload && typeof row.payload === "object" ? row.payload : {}) as Row;
    const amount = orderAmountOf(payload);
    if (amount === null) continue;
    const reference = orderRefOf(payload) || `event-${row.id}`;
    if (seen.has(reference)) continue;
    seen.add(reference);
    const commission = percentage ? Math.round(amount * (percent / 100) * 100) / 100 : 0;
    orders.push({
      event_id: Number(row.id),
      reference,
      title: cleanText(payload.title ?? payload.item_name ?? payload.product_name) || null,
      amount,
      currency: cleanText(payload.currency ?? payload.monnaie) || cleanText(site.default_currency) || "MAD",
      commission,
      status: cleanText(payload.status ?? row.event_type) || null,
      created_at: row.created_at,
    });
    if (orders.length >= 100) break;
  }

  // ── Commissions réellement generatees par l'APPLICATION mobile ──
  // Registre `zifek_platform_commissions`, ecrit par la passerelle mobile
  // pour chaque commande / reservation passee depuis l'app.
  let appRows: Row[] = [];
  try {
    const { data: appData } = await supabase
      .from("zifek_platform_commissions")
      .select("source_type, source_id, base_amount, percent, commission_amount, currency, status, partnership_mode, created_at")
      .eq("partner_site_id", Number(site.id))
      .order("created_at", { ascending: false })
      .limit(500);
    appRows = ((appData || []) as Row[]);
  } catch {
    appRows = [];
  }

  const appAmount = appRows.reduce((sum, row) => sum + Number(row.base_amount || 0), 0);
  const appCommission = appRows.reduce((sum, row) => sum + Number(row.commission_amount || 0), 0);
  const appCurrency = cleanText(appRows[0]?.currency) || cleanText(site.default_currency) || "MAD";
  const appPercent = Number(appRows[0]?.percent ?? percent) || 0;

  const totalAmount = orders.reduce((sum, order) => sum + Number(order.amount || 0), 0);
  const eventCommission = orders.reduce((sum, order) => sum + Number(order.commission || 0), 0);
  const totalCommission = eventCommission + appCommission;

  return {
    site_id: site.id,
    site_name: site.site_name,
    partnership_mode: percentage ? "percentage" : "lead",
    commission_percent: percent,
    currency: orders[0]?.currency || cleanText(site.default_currency) || "MAD",
    order_count: orders.length,
    total_amount: Math.round(totalAmount * 100) / 100,
    total_commission: Math.round(totalCommission * 100) / 100,
    app: {
      order_count: appRows.length,
      total_amount: Math.round(appAmount * 100) / 100,
      total_commission: Math.round(appCommission * 100) / 100,
      commission_percent: Math.round(appPercent * 100) / 100,
      currency: appCurrency,
      latest: appRows.slice(0, 20).map((row) => ({
        source_type: row.source_type,
        source_id: Number(row.source_id),
        amount: Math.round(Number(row.base_amount || 0) * 100) / 100,
        commission: Math.round(Number(row.commission_amount || 0) * 100) / 100,
        percent: Number(row.percent || 0),
        currency: cleanText(row.currency) || appCurrency,
        status: cleanText(row.status),
        created_at: row.created_at,
      })),
    },
    note: percentage
      ? `Commission de ${percent} % sur chaque commande recue via Zifek, dont les ventes passees dans l'application (${appRows.length}).`
      : `Mode par lead : commissions des ventes realisees DANS L'APPLICATION uniquement (${appPercent} % sur ${appRows.length} commande(s)).`,
    orders,
  };
}

/** Reservations reellement recues via Zifek (evenements reservation_*). */
async function partnerReservations(supabase: ReturnType<typeof admin>, site: Row, limit: number) {
  const { data } = await supabase
    .from("referencement_events")
    .select("id, event_type, payload, created_at")
    .eq("site_id", site.id)
    .like("event_type", "reservation%")
    .order("id", { ascending: false })
    .limit(Math.min(Math.max(limit, 1), 100));

  const reservations = ((data || []) as Row[]).map((row) => {
    const payload = (row.payload && typeof row.payload === "object" ? row.payload : {}) as Row;
    const client = (payload.client && typeof payload.client === "object" ? payload.client : {}) as Row;
    return {
      event_id: Number(row.id),
      event_type: row.event_type,
      resource_title: cleanText(payload.resource_title ?? payload.service_name ?? payload.item) || "Réservation",
      date: cleanText(payload.date) || null,
      time: cleanText(payload.time) || null,
      status: cleanText(payload.status) || null,
      client_name: cleanText(client.name ?? payload.client_name) || null,
      client_phone: cleanText(client.phone ?? payload.phone) || null,
      client_email: cleanText(client.email) || null,
      note: cleanText(payload.note) || null,
      created_at: row.created_at,
    };
  });

  return { site_id: site.id, count: reservations.length, reservations };
}

/**
 * Pre-vient la PROPRIETAIRE du site partenaire (le commercant) qu'une
 * reservation a ete prise depuis Zifek. Best-effort : ne bloque jamais la
 * reservation elle-meme.
 */
async function notifySiteOwner(
  supabase: ReturnType<typeof admin>,
  site: Row,
  params: { title: string; message: string; payload?: Row },
): Promise<boolean> {
  const ownerId = Number(site.user_id) || 0;
  if (!ownerId) return false;
  const message = `${params.title} — ${params.message}`.slice(0, 240);
  try {
    const { error } = await supabase.from("notifications").insert({
      user_id: ownerId,
      sender_id: ownerId,
      publication_id: 0,
      type: "reservation",
      message,
      is_read: 0,
    });
    if (error) return false;
    return true;
  } catch {
    return false;
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const url = new URL(req.url);
  const segments = url.pathname.split("/").filter(Boolean);
  const marker = segments.indexOf("referencement-api");
  const pathRoute = marker >= 0 ? segments.slice(marker + 1).join("/") : segments.join("/");
  // La passerelle peut refuser un sous-chemin apres le nom de la fonction.
  // La route logique est donc AUSSI acceptee dans le parametre `route`
  // (?route=account). Les deux formes fonctionnent, sans exception.
  const queryRoute = String(url.searchParams.get("route") || "")
    .replace(/^\/+/, "")
    .replace(/\/+$/, "");
  const route = (queryRoute || pathRoute).replace(/\/+$/, "");
  const supabase = admin();

  try {
    const body: Row = req.method === "POST" ? ((await req.json().catch(() => ({}))) as Row) : {};

    if (!route || route === "health") {
      return json({ ok: true, service: "zifek-referencement", version: "1.0.0", routes: ROUTES });
    }

    // ── Création du compte référenceur (compte léger, sans boutique publique) ──
    if (route === "account" && req.method === "POST") {
      const email = String(body.email ?? "").trim().toLowerCase();
      if (!email.includes("@")) return fail("Adresse e-mail invalide.");
      const passwordHash = String(body.password_hash ?? "").trim();
      if (passwordHash.length < 16) return fail("Mot de passe invalide.");
      const siteUrl = String(body.site_url ?? "").trim();
      const domain = domainOf(siteUrl);
      if (!domain) return fail("Adresse du site invalide.");

      const { data: existingEmail } = await supabase
        .from("users")
        .select("id")
        .eq("email", email)
        .maybeSingle();
      if (existingEmail) return fail("Cet email est deja utilise.");

      const { data: referenceurType } = await supabase
        .from("typecompte")
        .select("id, nom")
        .eq("page", "referencement")
        .maybeSingle();
      const referenceurTypeId = Number((referenceurType as Row)?.id) || 0;

      const baseSlug = (domain.split(".")[0] || "site")
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, "")
        .slice(0, 20) || "site";
      let userName = baseSlug;
      for (let attempt = 0; attempt < 6; attempt += 1) {
        const { data: clash } = await supabase
          .from("users")
          .select("id")
          .ilike("user_name", userName)
          .maybeSingle();
        if (!clash) break;
        userName = `${baseSlug}${Math.floor(1000 + Math.random() * 9000)}`;
      }

      const { data: createdUser, error: userError } = await supabase
        .from("users")
        .insert({
          user_name: userName,
          password: passwordHash,
          name: String(body.owner_name ?? "").trim() || String(body.site_name ?? domain),
          email,
          telephone: body.phone ? String(body.phone) : "",
          type: "Référenceur",
          typecompte: referenceurTypeId,
          nomcommerce: String(body.site_name ?? "").trim() || domain,
          description: "",
          active: 1,
        })
        .select("id, user_name")
        .single();
      if (userError) return fail(userError.message, 500);
      const userId = Number((createdUser as Row).id);

      const { data: createdSite, error: siteError } = await supabase
        .from("referencement_sites")
        .insert({
          user_id: userId,
          owner_name: String(body.owner_name ?? "").trim() || null,
          site_name: String(body.site_name ?? "").trim() || domain,
          site_url: siteUrl.startsWith("http") ? siteUrl : `https://${siteUrl}`,
          domain,
          typecompte_id: body.typecompte_id != null ? Number(body.typecompte_id) : null,
          type_label: body.type_label ? String(body.type_label) : null,
          email,
          phone: body.phone ? String(body.phone) : null,
          status: "pending",
          api_key: randomKey("zref_"),
        })
        .select("id, api_key")
        .single();
      if (siteError) return fail(siteError.message, 500);

      return json({
        ok: true,
        user_id: userId,
        user_name: (createdUser as Row).user_name,
        site_id: (createdSite as Row).id,
        api_key: (createdSite as Row).api_key,
      });
    }

    if (route === "register" && req.method === "POST") {
      const userId = Number(body.user_id);
      if (!Number.isFinite(userId) || userId <= 0) return fail("Compte utilisateur invalide.");
      const siteUrl = String(body.site_url ?? "").trim();
      const domain = domainOf(siteUrl);
      if (!domain) return fail("Adresse du site invalide.");

      const { data: existing } = await supabase
        .from("referencement_sites")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      if (existing) return json({ ok: true, site_id: (existing as Row).id, already: true });

      const { data: created, error } = await supabase
        .from("referencement_sites")
        .insert({
          user_id: userId,
          owner_name: String(body.owner_name ?? "").trim() || null,
          site_name: String(body.site_name ?? "").trim() || domain,
          site_url: siteUrl.startsWith("http") ? siteUrl : `https://${siteUrl}`,
          domain,
          typecompte_id: body.typecompte_id != null ? Number(body.typecompte_id) : null,
          type_label: body.type_label ? String(body.type_label) : null,
          email: String(body.email ?? "").trim().toLowerCase(),
          phone: body.phone ? String(body.phone) : null,
          status: "pending",
          api_key: randomKey("zref_"),
        })
        .select("id, api_key")
        .single();
      if (error) return fail(error.message, 500);
      return json({ ok: true, site_id: (created as Row).id, api_key: (created as Row).api_key });
    }

    if (route === "site" && req.method === "GET") {
      const site = await loadSite(supabase, url.searchParams.get("site_id"));
      if (!site) return fail("Site introuvable.", 404);
      return json({ ok: true, site });
    }

    if (route === "site/update" && req.method === "POST") {
      const site = await loadSite(supabase, body.site_id);
      if (!site) return fail("Site introuvable.", 404);
      const patch: Row = { updated_at: new Date().toISOString() };
      const editable = [
        "owner_name", "site_name", "site_url", "typecompte_id", "type_label",
        "email", "phone", "webhook_url", "keywords", "description", "logo", "categories",
        "default_city", "default_country", "default_currency", "partnership_mode",
      ];
      for (const key of editable) {
        if (body[key] !== undefined) patch[key] = body[key];
      }
      // Le partenaire choisit librement son mode ; le TAUX de commission reste
      // reserve au SuperAdmin (voir /admin/partnership).
      if (patch.partnership_mode !== undefined) {
        const mode = String(patch.partnership_mode).trim();
        patch.partnership_mode = ["lead", "percentage"].includes(mode) ? mode : "lead";
      }
      if (body.site_url) patch.domain = domainOf(body.site_url);
      if (body.regenerate_key === true) patch.api_key = randomKey("zref_");
      const { data, error } = await supabase
        .from("referencement_sites")
        .update(patch)
        .eq("id", site.id)
        .select("*")
        .single();
      if (error) return fail(error.message, 500);
      return json({ ok: true, site: data });
    }

    // ── SuperAdmin : mode de partenariat ET taux de commission du site ──
    if (route === "admin/partnership" && req.method === "POST") {
      if (!await assertSuperAdmin(supabase, body.actor_id)) return fail("Action reservee au SuperAdmin.", 403);
      const site = await loadSite(supabase, body.site_id);
      if (!site) return fail("Site introuvable.", 404);

      const rawMode = String(body.partnership_mode ?? site.partnership_mode ?? "lead").trim();
      if (!["lead", "percentage"].includes(rawMode)) return fail("Mode de partenariat inconnu.");

      const rawPercent = body.commission_percent === undefined || body.commission_percent === null
        ? site.commission_percent
        : body.commission_percent;
      const percent = Number(rawPercent ?? 4);
      if (!Number.isFinite(percent) || percent < 0 || percent > 50) {
        return fail("Le taux de commission doit etre compris entre 0 et 50 %.");
      }

      const { data, error } = await supabase
        .from("referencement_sites")
        .update({
          partnership_mode: rawMode,
          commission_percent: Math.round(percent * 100) / 100,
          updated_at: new Date().toISOString(),
        })
        .eq("id", site.id)
        .select("*")
        .single();
      if (error) return fail(error.message, 500);
      return json({ ok: true, site: data });
    }

    if (route === "verify/request" && req.method === "POST") {
      const site = await loadSite(supabase, body.site_id);
      if (!site) return fail("Site introuvable.", 404);
      const email = String(body.email ?? "").trim().toLowerCase();
      if (!email.includes("@")) return fail("Adresse e-mail invalide.");
      const siteDomain = domainOf(site.site_url);
      if (emailDomain(email) !== siteDomain) {
        return fail(`L'adresse e-mail doit se terminer par @${siteDomain} pour prouver que vous possedez le site.`);
      }
      const { data: created, error } = await supabase
        .from("referencement_verifications")
        .insert({
          site_id: site.id,
          email_target: email,
          code: "",
          delivery: "pending",
          status: "requested",
          requested_by: Number(body.requested_by) || null,
        })
        .select("*")
        .single();
      if (error) return fail(error.message, 500);
      await supabase
        .from("referencement_sites")
        .update({ status: "awaiting_verification", email, verification_step: 1, updated_at: new Date().toISOString() })
        .eq("id", site.id);
      return json({ ok: true, verification: created });
    }

    if (route === "verify/send" && req.method === "POST") {
      if (!await assertSuperAdmin(supabase, body.actor_id)) return fail("Action reservee au SuperAdmin.", 403);
      const id = Number(body.verification_id);
      const { data: verification } = await supabase
        .from("referencement_verifications")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (!verification) return fail("Demande de verification introuvable.", 404);
      const site = await loadSite(supabase, (verification as Row).site_id);
      if (!site) return fail("Site introuvable.", 404);

      const code = sixDigitCode();
      const sent = await sendVerificationEmail({
        to: String((verification as Row).email_target),
        siteName: String(site.site_name),
        code,
        url: String(site.site_url),
      });
      await supabase
        .from("referencement_verifications")
        .update({ code, delivery: sent.delivery, status: "sent", requested_at: new Date().toISOString() })
        .eq("id", id);
      await supabase
        .from("referencement_sites")
        .update({ status: "code_sent", verification_step: 2, updated_at: new Date().toISOString() })
        .eq("id", site.id);

      return json({
        ok: true,
        delivery: sent.delivery,
        detail: sent.detail,
        code: sent.delivery === "manual" ? code : null,
      });
    }

    if (route === "verify/submit" && req.method === "POST") {
      const site = await loadSite(supabase, body.site_id);
      if (!site) return fail("Site introuvable.", 404);
      const code = String(body.code ?? "").trim();
      if (!/^\d{6}$/.test(code)) return fail("Le code doit contenir 6 chiffres.");
      const { data: verification } = await supabase
        .from("referencement_verifications")
        .select("*")
        .eq("site_id", site.id)
        .order("id", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!verification) return fail("Aucune demande de verification en cours.", 404);
      if (String((verification as Row).code || "") !== code) return fail("Code incorrect.");
      await supabase
        .from("referencement_verifications")
        .update({ status: "code_submitted", code_submitted: code, code_submitted_at: new Date().toISOString() })
        .eq("id", (verification as Row).id);
      await supabase
        .from("referencement_sites")
        .update({ status: "code_submitted", verification_step: 3, updated_at: new Date().toISOString() })
        .eq("id", site.id);
      return json({ ok: true, detail: "Code enregistre. Zifek verifie maintenant votre site." });
    }

    if (route === "verify/validate" && req.method === "POST") {
      if (!await assertSuperAdmin(supabase, body.actor_id)) return fail("Action reservee au SuperAdmin.", 403);
      const id = Number(body.verification_id);
      const { data: verification } = await supabase
        .from("referencement_verifications")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (!verification) return fail("Demande introuvable.", 404);
      const now = new Date().toISOString();
      await supabase
        .from("referencement_verifications")
        .update({ status: "validated", validated_at: now, admin_note: body.note ? String(body.note) : null })
        .eq("id", id);
      await supabase
        .from("referencement_sites")
        .update({ status: "verified", verified_at: now, verification_step: 4, rejection_reason: null, updated_at: now })
        .eq("id", (verification as Row).site_id);
      return json({ ok: true, detail: "Site verifie : ses produits peuvent etre references." });
    }

    if (route === "verify/reject" && req.method === "POST") {
      if (!await assertSuperAdmin(supabase, body.actor_id)) return fail("Action reservee au SuperAdmin.", 403);
      const id = Number(body.verification_id);
      const { data: verification } = await supabase
        .from("referencement_verifications")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (!verification) return fail("Demande introuvable.", 404);
      const reason = String(body.reason ?? "Verification refusee.").slice(0, 500);
      await supabase
        .from("referencement_verifications")
        .update({ status: "rejected", admin_note: reason })
        .eq("id", id);
      await supabase
        .from("referencement_sites")
        .update({ status: "rejected", rejection_reason: reason, verification_step: 0, updated_at: new Date().toISOString() })
        .eq("id", (verification as Row).site_id);
      return json({ ok: true });
    }

    if (route === "catalog" && req.method === "GET") {
      const key = url.searchParams.get("api_key");
      const site = key ? await loadSiteByKey(supabase, key) : await loadSite(supabase, url.searchParams.get("site_id"));
      if (!site) return fail("Site introuvable.", 404);
      const { data } = await supabase
        .from("referencement_catalog")
        .select("*")
        .eq("site_id", site.id)
        .order("updated_at", { ascending: false })
        .limit(200);
      return json({ ok: true, items: data || [] });
    }

    if (route === "catalog/sync" && req.method === "POST") {
      return json(await syncCatalog(body.api_key, body.items, {
        mapping: body.mapping,
        constants: body.constants,
        transforms: body.transforms,
        defaults: body.defaults,
        resource: body.resource,
        draft: body.draft === true,
      }));
    }

    // ── Mode brouillon : publier, ou nettoyer les imports de test ──
    if (route === "catalog/publish" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      if (String(site.status) !== "verified") {
        return fail("Site non verifie : la publication sera possible apres validation par Zifek.", 403);
      }
      const { data: drafts } = await supabase
        .from("referencement_catalog")
        .select("id, source_resource")
        .eq("site_id", site.id)
        .like("source_resource", "draft:%")
        .limit(5000);
      const rows = (drafts || []) as Row[];
      let published = 0;
      for (const row of rows) {
        const original = String(row.source_resource || "draft:").slice(6) || null;
        const { error } = await supabase
          .from("referencement_catalog")
          .update({ active: true, source_resource: original, updated_at: new Date().toISOString() })
          .eq("id", row.id);
        if (!error) published += 1;
      }
      return json({ ok: true, published });
    }

    if (route === "catalog/drafts/clear" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      const { data } = await supabase
        .from("referencement_catalog")
        .delete()
        .eq("site_id", site.id)
        .like("source_resource", "draft:%")
        .select("id");
      return json({ ok: true, deleted: (data || []).length });
    }

    if (route === "catalog/clear" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      await supabase.from("referencement_catalog").update({ active: false }).eq("site_id", site.id);
      return json({ ok: true });
    }

    // ── Modele universel : decrire la correspondance des champs ──
    if (route === "schema" && req.method === "GET") {
      return json({
        ok: true,
        version: "2.0.0",
        canonical_fields: CANONICAL_FIELDS.map((field) => ({
          key: field.key,
          label: field.label,
          type: field.type,
          accepted_aliases: field.aliases,
        })),
        kinds: ["product", "service", "reservation", "portfolio"],
        optional_fields: ["city", "country", "region", "address", "availability"],
        note:
          "Aucune structure n est imposee : envoyez vos lignes telles quelles avec une correspondance champ Zifek vers le chemin de votre champ.",
        example_mapping: {
          external_id: "id",
          title: "nom",
          price: "prix_ttc",
          images: "photos[*].url",
          city: "adresse.ville",
          country: "adresse.pays",
        },
      });
    }

    if (route === "mapping/suggest" && req.method === "POST") {
      const rawSample = body.sample;
      const sample = Array.isArray(rawSample) ? rawSample[0] : rawSample;
      if (!sample || typeof sample !== "object") return fail("Envoyez un exemple de ligne dans sample.");
      return json({ ok: true, ...suggestMapping(sample as Row), canonical_fields: CANONICAL_KEYS });
    }

    if (route === "mapping/test" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      const rawSample = body.sample;
      const sample = (Array.isArray(rawSample) ? rawSample[0] : rawSample) as Row;
      if (!sample || typeof sample !== "object") return fail("Envoyez un exemple de ligne dans sample.");
      const item = normalizeItem(
        sample,
        buildContext(body, null),
        site,
        0,
        body.resource ? String(body.resource) : null,
      );
      return json({
        ok: true,
        item,
        warning: item ? null : "Titre introuvable : indiquez le chemin du titre dans le mapping.",
      });
    }

    if (route === "ingest" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      if (String(site.status) !== "verified" && body.draft !== true) {
        return fail("Site non verifie : envoyez draft: true pour tester sans publier.", 403);
      }
      return json(await ingestRows(site, body));
    }

    // ── Connexions enregistrees (une par ressource du partenaire) ──
    if (route === "connectors" && req.method === "GET") {
      const key = url.searchParams.get("api_key");
      const site = key ? await loadSiteByKey(supabase, key) : await loadSite(supabase, url.searchParams.get("site_id"));
      if (!site) return fail("Site introuvable.", 404);
      const { data } = await supabase
        .from("referencement_connectors")
        .select("*")
        .eq("site_id", site.id)
        .order("id", { ascending: true });
      const { data: logs } = await supabase
        .from("referencement_ingest_logs")
        .select("id, connector_id, mode, resource, received, saved, skipped, status, message, duration_ms, created_at")
        .eq("site_id", site.id)
        .order("id", { ascending: false })
        .limit(15);
      return json({ ok: true, connectors: data || [], logs: logs || [] });
    }

    if (route === "connectors/save" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      const patch = connectorPatch(body);
      const id = Number(body.id) || 0;
      if (id) {
        const existing = await loadConnector(supabase, Number(site.id), id);
        if (!existing) return fail("Connexion introuvable.", 404);
        const { data, error } = await supabase
          .from("referencement_connectors")
          .update(patch)
          .eq("id", id)
          .select("*")
          .single();
        if (error) return fail(error.message, 500);
        return json({ ok: true, connector: data });
      }
      const { data, error } = await supabase
        .from("referencement_connectors")
        .insert({ ...patch, site_id: site.id, name: String(body.name || "Connexion").slice(0, 120) })
        .select("*")
        .single();
      if (error) return fail(error.message, 500);
      return json({ ok: true, connector: data });
    }

    if (route === "connectors/preview" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      const connector = body.connector_id
        ? await loadConnector(supabase, Number(site.id), body.connector_id)
        : null;
      const baseUrl = String(body.base_url ?? connector?.base_url ?? "").trim();
      if (!baseUrl) return fail("Adresse de collecte absente.");
      const { rows, error } = await fetchRemoteRows(
        baseUrl,
        (body.headers ?? connector?.headers ?? {}) as Row,
        String(body.items_path ?? connector?.items_path ?? ""),
        (body.query_params ?? connector?.query_params ?? {}) as Row,
        String(body.http_method ?? connector?.http_method ?? "GET"),
      );
      if (error) return fail(error, 400);
      const sample = rows.slice(0, 3);
      return json({
        ok: true,
        count: rows.length,
        sample,
        suggestion: sample[0] ? suggestMapping(sample[0] as Row) : { mapping: {}, unmatched: [] },
      });
    }

    if (route === "connectors/sync" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      if (String(site.status) !== "verified") return fail("Site non verifie : catalogue non accepte.", 403);
      const connector = await loadConnector(supabase, Number(site.id), body.connector_id ?? body.id);
      if (!connector) return fail("Connexion introuvable.", 404);
      if (connector.active === false) return fail("Cette connexion est desactivee.");
      const result = await syncConnector(site, connector);
      return json(result, result.ok ? 200 : 400);
    }

    if (route === "connectors/delete" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      const id = Number(body.id ?? body.connector_id) || 0;
      if (!id) return fail("Identifiant de connexion absent.");
      await supabase.from("referencement_connectors").delete().eq("id", id).eq("site_id", site.id);
      return json({ ok: true });
    }

    if (route === "search" && req.method === "GET") {
      const query = String(url.searchParams.get("q") || "").trim();
      const limit = Number(url.searchParams.get("limit")) || 6;
      if (!query) return json({ ok: true, items: [] });
      const items = await searchCatalog({
        query,
        limit: Math.min(Math.max(limit, 1), 20),
        kind: url.searchParams.get("kind") || undefined,
        city: url.searchParams.get("city") || undefined,
        country: url.searchParams.get("country") || undefined,
      });
      const bySite = new Map<number, number>();
      items.forEach((item) => bySite.set(Number(item.site_id), (bySite.get(Number(item.site_id)) || 0) + 1));
      for (const [siteId, matched] of bySite.entries()) {
        await supabase.from("referencement_search_logs").insert({
          site_id: siteId,
          query,
          matched,
          user_id: Number(url.searchParams.get("user_id")) || null,
        });
        await supabase.from("referencement_events").insert({
          site_id: siteId,
          event_type: "search_impression",
          payload: { query, matched },
        });
      }
      return json({ ok: true, items });
    }

    if (route === "events" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      const eventType = String(body.event_type ?? "custom").slice(0, 60);
      const payload = (body.payload && typeof body.payload === "object" ? body.payload : {}) as Row;
      const { error } = await supabase.from("referencement_events").insert({
        site_id: site.id,
        event_type: eventType,
        payload,
        actor_id: Number(body.actor_id) || null,
      });
      if (error) return fail(error.message, 500);

      // 🔔 Une reservation declenche une notification chez le commercant
      // (cloche de notification de son compte Zifek).
      let notified = false;
      if (eventType === "reservation_created") {
        const clientName = cleanText(payload.client_name ?? (payload.client as Row | undefined)?.name) || "Un client";
        const resource = cleanText(payload.resource_title ?? payload.service_name ?? payload.item) || "une prestation";
        const when = [payload.date, payload.time].filter(Boolean).join(" ");
        notified = await notifySiteOwner(supabase, site, {
          title: "Nouvelle réservation",
          message: `${clientName} a réservé « ${resource} »${when ? ` le ${when}` : ""}.`,
          payload,
        });
      }

      return json({ ok: true, notified });
    }

    if (route === "events" && req.method === "GET") {
      return json(await pullEvents(
        url.searchParams.get("api_key"),
        url.searchParams.get("limit"),
        url.searchParams.get("ack") === "1",
      ));
    }

    // ── PORTFOLIO : projets deja realises du site partenaire ──
    if (route === "portfolio" && req.method === "GET") {
      const key = url.searchParams.get("api_key");
      const site = key
        ? await loadSiteByKey(supabase, key)
        : await loadSite(supabase, url.searchParams.get("site_id"));
      if (!site) return fail("Site introuvable.", 404);
      // Lecture publique : uniquement un site verifie et des projets actifs.
      if (!key && String(site.status) !== "verified") return fail("Site non verifie.", 403);
      const items = await fetchPortfolioItems(supabase, site, {
        includeInactive: Boolean(key),
        query: url.searchParams.get("q") || "",
      });
      return json({ ok: true, site_id: site.id, count: items.length, items });
    }

    if (route === "portfolio/sync" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      if (String(site.status) !== "verified" && body.draft !== true) {
        return fail("Site non verifie : envoyez draft: true pour tester sans publier.", 403);
      }
      return json(await ingestRows(site, {
        ...body,
        resource: body.resource || "portfolio",
        constants: { ...((body.constants || {}) as Row), kind: "portfolio" },
      }));
    }

    // ── CALENDRIER DE RESERVATION ──
    if (route === "calendar" && req.method === "GET") {
      const key = url.searchParams.get("api_key");
      const site = key
        ? await loadSiteByKey(supabase, key)
        : await loadSite(supabase, url.searchParams.get("site_id"));
      if (!site) return fail("Site introuvable.", 404);
      if (!key && String(site.status) !== "verified") return fail("Site non verifie.", 403);
      const slots = await fetchCalendarSlots(supabase, site, {
        from: normDate(url.searchParams.get("from")),
        to: normDate(url.searchParams.get("to")),
        resource: url.searchParams.get("resource"),
      });
      return json({
        ok: true,
        site_id: site.id,
        count: slots.length,
        open: slots.filter((s) => String(s.status) === "open").length,
        slots,
      });
    }

    // ── Reservations recues ET commissions dues (page API du partenaire) ──
    if (route === "reservations" && req.method === "GET") {
      const key = url.searchParams.get("api_key");
      const site = key
        ? await loadSiteByKey(supabase, key)
        : await loadSite(supabase, url.searchParams.get("site_id"));
      if (!site) return fail("Site introuvable.", 404);
      if (!key && String(site.status) !== "verified") return fail("Site non verifie.", 403);
      const limit = Number(url.searchParams.get("limit")) || 40;
      return json({ ok: true, ...(await partnerReservations(supabase, site, limit)) });
    }

    if (route === "commissions" && req.method === "GET") {
      const key = url.searchParams.get("api_key");
      const site = key
        ? await loadSiteByKey(supabase, key)
        : await loadSite(supabase, url.searchParams.get("site_id"));
      if (!site) return fail("Site introuvable.", 404);
      return json({ ok: true, ...(await partnerCommissions(supabase, site)) });
    }

    if (route === "calendar/sync" && req.method === "POST") {
      const site = await loadSiteByKey(supabase, body.api_key);
      if (!site) return fail("Cle API invalide.", 403);
      const slots = parseCalendarSlots(body.slots ?? body.items ?? body.creneaux);
      if (slots.length === 0) {
        return fail("Aucun creneau valide recu (date AAAA-MM-JJ et heure HH:MM attendues).");
      }
      if (slots.length > 2000) return fail("Trop de creneaux en une fois (maximum 2000).");
      const payload = slots.map((slot) => ({ ...slot, site_id: site.id }));
      const { error } = await supabase
        .from("referencement_calendar_slots")
        .upsert(payload, { onConflict: "site_id,resource,slot_date,start_time" });
      if (error) return fail(error.message, 500);
      return json({ ok: true, received: slots.length, saved: payload.length });
    }

    // Reservation prise depuis Zifek : le creneau est marque, le commercant
    // recoit une notification immediate (cloche de son compte).
    if (route === "calendar/book" && req.method === "POST") {
      const slotId = Number(body.slot_id);
      if (!Number.isFinite(slotId) || slotId <= 0) return fail("Creneau introuvable.", 404);
      const { data: slotRow } = await supabase
        .from("referencement_calendar_slots")
        .select("*")
        .eq("id", slotId)
        .maybeSingle();
      if (!slotRow) return fail("Creneau introuvable.", 404);
      const slot = slotRow as Row;
      const site = await loadSite(supabase, slot.site_id);
      if (!site) return fail("Site introuvable.", 404);
      if (String(site.status) !== "verified") {
        return fail("Site non verifie : reservation impossible pour l'instant.", 403);
      }

      const booked = Number(slot.booked) || 0;
      const capacity = slot.capacity === null || slot.capacity === undefined ? null : Number(slot.capacity);
      if (String(slot.status) !== "open") return fail("Ce creneau n'est plus disponible.");
      if (capacity !== null && booked >= capacity) return fail("Ce creneau est complet.");

      const nextBooked = booked + 1;
      const full = capacity !== null && nextBooked >= capacity;
      const { data: updated, error: updateError } = await supabase
        .from("referencement_calendar_slots")
        .update({ booked: nextBooked, status: full ? "full" : "open", updated_at: new Date().toISOString() })
        .eq("id", slotId)
        .eq("booked", booked)
        .select("id");
      if (updateError) return fail(updateError.message, 500);
      if (!updated || updated.length === 0) {
        return fail("Ce creneau vient d'etre pris. Choisissez-en un autre.");
      }

      const client = (body.client && typeof body.client === "object" ? body.client : {}) as Row;
      const clientName = cleanText(client.name) || cleanText(body.client_name) || "Un client";
      const resourceTitle = cleanText(slot.resource_title) || "Réservation";
      const date = String(slot.slot_date || "");
      const time = String(slot.start_time || "").slice(0, 5);

      await supabase.from("referencement_events").insert({
        site_id: site.id,
        event_type: "reservation_created",
        payload: {
          slot_id: slotId,
          resource: slot.resource || null,
          resource_title: resourceTitle,
          date,
          time,
          client: {
            name: clientName,
            email: cleanText(client.email),
            phone: cleanText(client.phone ?? body.phone),
          },
          note: cleanText(body.note),
          source: "zifek_ai",
        },
        actor_id: Number(body.user_id) || null,
      });

      const notified = await notifySiteOwner(supabase, site, {
        title: "Nouvelle réservation",
        message: `${clientName} a réservé « ${resourceTitle} » le ${date} à ${time}.`,
        payload: { slot_id: slotId, resource_title: resourceTitle },
      });

      return json({
        ok: true,
        slot_id: slotId,
        date,
        time,
        remaining: capacity !== null ? Math.max(capacity - nextBooked, 0) : null,
        reconciled: false,
        site: { id: site.id, name: site.site_name, url: site.site_url },
        notified,
      });
    }

    if (route === "mcp") {
      if (req.method === "GET") {
        return json({
          name: "zifek-referencement",
          transport: "http",
          protocol: "mcp-jsonrpc-2.0",
          endpoint: `${url.origin}${url.pathname}?route=mcp`,
          tools: MCP_TOOLS,
        });
      }
      return handleMcp(body);
    }

    return fail(`Route inconnue : ${route}`, 404);
  } catch (error) {
    console.error("[referencement-api]", error);
    return fail(error instanceof Error ? error.message : "Erreur inconnue", 500);
  }
});
