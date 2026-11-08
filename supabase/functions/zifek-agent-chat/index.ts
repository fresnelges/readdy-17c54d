// @ts-nocheck
// ZIFEK — MOTEUR AGENTIQUE DU CHAT EXISTANT (/mon-compte/chat)
//
// Chaine complete :
//   message -> comprehension (intent, ville, dates, voyageurs, categorie)
//           -> etat conversationnel persistant (memorise par conversation)
//           -> recherche ciblee dans Zifek Core (types pertinents uniquement)
//           -> controle des disponibilites reelles (hebergements)
//           -> selection verifiee unique (texte + cartes alignes)
//           -> AnythingLLM redige a partir de CES donnees (garde-fou anti-contradiction)
//
// Aucune ecriture metier (reservation, commande, paiement) n'est possible ici.

import { createClient } from "jsr:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_MESSAGE_LEN = 4000;
const RATE_WINDOW_MS = 60000;
const RATE_MAX_PER_WINDOW = 20;
const hits = new Map();

function rateLimited(userId) {
  const now = Date.now();
  const key = String(userId);
  const list = (hits.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (list.length >= RATE_MAX_PER_WINDOW) {
    hits.set(key, list);
    return true;
  }
  list.push(now);
  hits.set(key, list);
  return false;
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
  });
}

function fail(status, code, message) {
  return json(
    { ok: false, status: "error", error: { code: code, message: message, status: status } },
    status,
  );
}

const str = (v) => (typeof v === "string" ? v.trim() : "");

function num(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function norm(v) {
  return String(v == null ? "" : v)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

async function readJson(req) {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

/* ================================================================
   1. COMPREHENSION DE LA DEMANDE
================================================================ */

const TYPE_LABELS = {
  accommodation: "hébergement",
  product: "produit",
  service: "service",
  event: "événement",
  restaurant: "restaurant",
  business: "commerce",
  guide: "guide",
  transport: "transport",
  activity: "activité",
  annonce: "annonce",
};

const TYPE_PLURALS = {
  accommodation: "hébergements",
  product: "produits",
  service: "services",
  event: "événements",
  restaurant: "restaurants",
  business: "commerces",
  guide: "guides",
  transport: "transports",
  activity: "activités",
  annonce: "annonces",
};

const CARD_TYPE = {
  product: "produit",
  service: "service",
  accommodation: "hebergement",
  event: "evenement",
  business: "boutique",
  restaurant: "restaurant",
  guide: "guide",
  transport: "transport",
  activity: "activity",
  annonce: "annonce",
};

const DETAIL_PATH = {
  product: "/produit/",
  service: "/service/",
  accommodation: "/hebergement/",
  event: "/events/",
  annonce: "/annonce/",
};

const TYPE_KEYWORDS = {
  accommodation: [
    "hebergement", "hebergements", "logement", "logements", "sejour", "sejourner", "dormir",
    "hotel", "hotels", "villa", "villas", "riad", "riads", "appartement", "appartements",
    "chambre", "chambres", "ferme", "fermes", "maison", "auberge", "residence", "gite",
    "nuitee", "nuitees",
  ],
  product: [
    "produit", "produits", "acheter", "achat", "artisanal", "artisanaux", "artisanale",
    "artisanales", "souvenir", "souvenirs", "article", "articles",
  ],
  service: [
    "service", "services", "coiffeur", "coiffeuse", "coiffure", "beaute", "massage", "spa",
    "manucure", "pedicure", "menage", "reparation", "plombier", "electricien", "dentiste",
    "medecin", "photographe", "prestation", "prestations", "soin", "soins", "esthetique",
    "barbier", "maquillage",
  ],
  event: [
    "evenement", "evenements", "concert", "concerts", "festival", "festivals", "spectacle",
    "spectacles", "exposition", "soiree", "soirees", "conference", "atelier", "ateliers",
  ],
  restaurant: [
    "restaurant", "restaurants", "manger", "repas", "table", "tables", "cuisine", "diner",
    "dejeuner", "cafe", "brasserie", "gastronomie",
  ],
  business: ["commerce", "commerces", "magasin", "magasins", "vendeur", "vendeurs", "boutique"],
  guide: ["guide", "guides", "visite", "visites", "excursion", "excursions", "tourisme"],
  transport: [
    "transport", "transports", "chauffeur", "taxi", "voiture", "voitures", "bus", "navette",
    "location",
  ],
  activity: [
    "activite", "activites", "experience", "experiences", "aventure", "randonnee", "quad",
    "kayak", "surf", "desert",
  ],
};

/**
 * Mots de type GENERIQUES : ils indiquent la categorie demandee, pas un
 * critere de recherche. Les autres mots de TYPE_KEYWORDS (coiffeuse, spa,
 * artisanaux…) sont des descripteurs et doivent rester dans la requete.
 */
const GENERIC_TYPE_WORDS = new Set([
  "hebergement", "hebergements", "logement", "logements", "sejour", "sejourner", "dormir",
  "produit", "produits", "service", "services", "prestation", "prestations", "article",
  "articles", "evenement", "evenements", "restaurant", "restaurants", "commerce", "commerces",
  "magasin", "magasins", "boutique", "boutiques", "guide", "guides", "transport", "transports",
  "activite", "activites", "experience", "experiences", "visite", "visites",
]);

const CATEGORY_KEYWORDS = {
  villa: "villa",
  villas: "villa",
  appartement: "apartment",
  appartements: "apartment",
  chambre: "room",
  chambres: "room",
  ferme: "ferme",
  fermes: "ferme",
  riad: "riad",
  riads: "riad",
  hotel: "hotel",
  hotels: "hotel",
  maison: "house",
  auberge: "hostel",
};

const CITY_ALIASES = {
  fes: "Fes",
  fez: "Fes",
  marrakech: "Marrakech",
  marrakesh: "Marrakech",
  casablanca: "Casablanca",
  rabat: "Rabat",
  tanger: "Tanger",
  tangier: "Tanger",
  agadir: "Agadir",
  meknes: "Meknes",
  oujda: "Oujda",
  kenitra: "Kenitra",
  tetouan: "Tetouan",
  sale: "Sale",
  essaouira: "Essaouira",
  dakhla: "Dakhla",
  laayoune: "Laayoune",
  ifrane: "Ifrane",
  chefchaouen: "Chefchaouen",
  nador: "Nador",
  settat: "Settat",
  berrechid: "Berrechid",
  mohammedia: "Mohammedia",
  taza: "Taza",
  khouribga: "Khouribga",
};

const NUMBER_WORDS = {
  un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5,
  six: 6, sept: 7, huit: 8, neuf: 9, dix: 10,
};

const STOPWORDS = new Set([
  "le", "la", "les", "de", "des", "du", "un", "une", "et", "ou", "avec", "pour", "par",
  "dans", "sur", "au", "aux", "a", "en", "d", "l", "mon", "ma", "mes", "ton", "ta", "tes",
  "son", "sa", "ses", "ce", "cet", "cette", "ces", "quel", "quelle", "quels", "quelles",
  "je", "tu", "il", "elle", "nous", "vous", "ils", "elles", "me", "moi", "toi", "lui",
  "est", "sont", "ai", "as", "avons", "avez", "ont", "veux", "voudrais", "souhaite",
  "cherche", "chercher", "trouve", "trouver", "montre", "montrer", "affiche", "afficher",
  "propose", "proposer", "donne", "donner", "svp", "merci", "bonjour", "salut", "peux",
  "pouvez", "pourrais", "pourriez", "faire", "aussi", "plus", "moins", "tres", "bien",
  "personne", "personnes", "voyageur", "voyageurs", "adulte", "adultes", "pax", "invite",
  "invites", "nuit", "nuits", "nuitee", "nuitees", "jour", "jours", "demain", "aujourd",
  "hui", "week", "end", "weekend", "samedi", "dimanche", "lundi", "mardi", "mercredi",
  "jeudi", "vendredi", "photos", "photo", "images", "image", "videos", "video", "galerie",
  "plutot", "prefere", "disponible", "disponibles", "disponibilite", "dates", "date",
  "organise", "organiser", "complet", "complet", "tout", "toute", "tous", "toutes",
]);

function detectTypes(message) {
  const text = norm(message);
  const found = [];
  Object.keys(TYPE_KEYWORDS).forEach((type) => {
    if (TYPE_KEYWORDS[type].some((k) => text.includes(norm(k)))) found.push(type);
  });
  if (found.includes("product") && found.includes("business")) {
    return found.filter((t) => t !== "business");
  }
  return found;
}

function detectCity(message, fallback) {
  const text = norm(message);
  const words = text.split(/[^a-z]+/).filter(Boolean);
  for (let i = 0; i < words.length; i += 1) {
    const w = words[i];
    if (CITY_ALIASES[w]) return CITY_ALIASES[w];
    if (w === "beni" && words[i + 1] === "mellal") return "Beni Mellal";
  }
  return fallback || null;
}

function detectGuests(message) {
  const text = norm(message);
  const m = text.match(/(\d{1,2})\s*(?:personnes?|voyageurs?|adultes?|pax|invites?|clients?)/);
  if (m) {
    const n = Number(m[1]);
    if (n > 0 && n <= 50) return n;
  }
  const words = text.split(/[^a-z]+/).filter(Boolean);
  for (let i = 0; i < words.length; i += 1) {
    if (NUMBER_WORDS[words[i]] != null) {
      const next = words[i + 1] || "";
      if (/^(personnes?|voyageurs?|adultes?|pax|invites?)$/.test(next)) return NUMBER_WORDS[words[i]];
    }
  }
  return null;
}

function detectNights(message) {
  const text = norm(message);
  const m = text.match(/(\d{1,2})\s*nuits?/);
  if (m) return Math.max(1, Math.min(30, Number(m[1])));
  if (/\bune\s+nuit\b/.test(text)) return 1;
  const d = text.match(/(\d{1,2})\s*jours?/);
  if (d) return Math.max(1, Math.min(30, Number(d[1]) - 1 || 1));
  return null;
}

function detectCategory(message) {
  const text = norm(message);
  const words = text.split(/[^a-z]+/).filter(Boolean);
  for (const w of words) {
    if (CATEGORY_KEYWORDS[w]) return CATEGORY_KEYWORDS[w];
  }
  return null;
}

function detectMediaIntent(message) {
  return /(photos?|images?|videos?|galerie|affiche)/.test(norm(message));
}

function casablancaToday() {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Casablanca",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.format(new Date()).split("-").map(Number);
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

function detectCheckIn(message) {
  const text = norm(message);
  const explicit = text.match(/(\d{4}-\d{2}-\d{2})/);
  if (explicit) return explicit[1];

  const today = casablancaToday();
  if (/apres[- ]demain/.test(text)) return iso(addDays(today, 2));
  if (/\bdemain\b/.test(text)) return iso(addDays(today, 1));
  if (/(aujourd.?hui|ce soir|maintenant)/.test(text)) return iso(today);

  const dayNames = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  if (/week[- ]?end/.test(text)) {
    const dow = today.getUTCDay();
    if (dow === 0) return iso(today);
    const delta = (6 - dow + 7) % 7;
    return iso(addDays(today, delta));
  }
  for (let i = 0; i < dayNames.length; i += 1) {
    if (new RegExp("\\b" + dayNames[i] + "\\b").test(text)) {
      const delta = (i - today.getUTCDay() + 7) % 7;
      return iso(addDays(today, delta === 0 ? 7 : delta));
    }
  }
  const inDays = text.match(/dans\s+(\d{1,2})\s*jours?/);
  if (inDays) return iso(addDays(today, Number(inDays[1])));
  return null;
}

function detectCheckOut(message) {
  const text = norm(message);
  const explicit = text.match(/(\d{4}-\d{2}-\d{2})/g);
  if (explicit && explicit.length > 1) return explicit[1];
  return null;
}

/** Mots libres (adjectifs, noms propres) hors type / ville / categorie. */
function extractKeywords(message) {
  const clean = norm(message).replace(/[^a-z0-9\s]/g, " ");
  return clean
    .split(/\s+/)
    .filter(Boolean)
    .filter((t) => t.length >= 3)
    .filter((t) => !STOPWORDS.has(t))
    .filter((t) => !/^\d+$/.test(t))
    .filter((t) => !CITY_ALIASES[t])
    .filter((t) => !GENERIC_TYPE_WORDS.has(t))
    .filter((t) => !CATEGORY_KEYWORDS[t])
    .filter((t) => !Object.keys(TYPE_KEYWORDS).some((type) => TYPE_KEYWORDS[type].includes(t)))
    .slice(0, 6);
}

/** Descripteur propre a un type (« coiffeuse » pour service, « artisanaux »…). */
function typeDescriptors(message, type) {
  const text = norm(message);
  return TYPE_KEYWORDS[type]
    .filter((k) => !GENERIC_TYPE_WORDS.has(k))
    .filter((k) => !CATEGORY_KEYWORDS[k] || type !== "accommodation")
    .filter((k) => text.includes(norm(k)))
    .slice(0, 3);
}

const sameSet = (a, b) => {
  if (a.length !== b.length) return false;
  return [...a].sort().join(",") === [...b].sort().join(",");
};

const DEFAULT_TYPES = ["accommodation", "product", "service", "event", "restaurant"];

function mergeState(previous, message, userCity) {
  const prev = previous || {};
  const detected = detectTypes(message);
  const prevTypes = Array.isArray(prev.types) ? prev.types : [];
  const keepContext = detected.length === 0 || sameSet(detected, prevTypes);

  let types = detected.length > 0 ? detected : prevTypes;
  if (types.length === 0) types = [...DEFAULT_TYPES];

  const city = detectCity(message, keepContext ? prev.city : null) || userCity || prev.city || null;
  const category = detectCategory(message) || (keepContext ? prev.category : null);

  let guests = detectGuests(message);
  if (guests == null && keepContext) guests = prev.guests ?? null;

  let nights = detectNights(message);
  let checkIn = detectCheckIn(message);
  let checkOut = detectCheckOut(message);

  if (!checkIn && keepContext) checkIn = prev.check_in || null;
  if (!checkOut) {
    if (nights != null && checkIn) checkOut = iso(addDays(new Date(checkIn), nights));
    else if (checkIn && checkIn === (prev.check_in || null) && prev.check_out) checkOut = prev.check_out;
  }
  if (checkIn && !checkOut) {
    nights = 1;
    checkOut = iso(addDays(new Date(checkIn), 1));
  }
  if (checkIn && checkOut) {
    const diff = Math.round((new Date(checkOut).getTime() - new Date(checkIn).getTime()) / 86400000);
    if (Number.isFinite(diff) && diff > 0) nights = diff;
  }

  const mediaIntent = detectMediaIntent(message);
  const keywords = extractKeywords(message);
  const descriptors = {};
  types.forEach((t) => {
    descriptors[t] = typeDescriptors(message, t);
  });

  return {
    intent: types.length === 1 ? "search_" + types[0] : "search_multi",
    types,
    city,
    category: mediaIntent ? null : category,
    guests: mediaIntent ? null : guests,
    check_in: checkIn || null,
    check_out: checkOut || null,
    nights: nights || null,
    media_intent: mediaIntent,
    descriptors,
    keywords,
    selected: keepContext ? (prev.selected || null) : null,
    updated_at: new Date().toISOString(),
  };
}

/** Requete textuelle reellement envoyee pour un type donne. */
function typeQueryFor(state, type) {
  const descriptors = (state.descriptors && state.descriptors[type]) || [];
  const parts = [];
  if (descriptors.length > 0) parts.push(descriptors.join(" "));
  if (state.types.length === 1 && state.keywords.length > 0) parts.push(state.keywords.join(" "));
  if (state.media_intent && state.keywords.length > 0) parts.push(state.keywords.join(" "));
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

/* ================================================================
   2. APPELS ZIFEK CORE
================================================================ */

async function coreGet(coreBase, params, timeoutMs = 9000) {
  const url = coreBase + "?" + params.toString();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { accept: "application/json" },
    });
    if (!res.ok) return { ok: false, status: res.status, payload: null };
    const payload = await res.json();
    return { ok: true, status: res.status, payload };
  } catch (e) {
    return { ok: false, status: 0, payload: null, error: e instanceof Error ? e.message : "network" };
  } finally {
    clearTimeout(timer);
  }
}

function resourcesOf(payload) {
  const data = (payload && payload.data) || {};
  return Array.isArray(data.resources) ? data.resources : [];
}

/**
 * Recherche par type (jamais un melting-pot de categories).
 * Le mot-cle n'est JAMAIS retire : une recherche precise ne doit pas
 * etre remplacee par une liste generique de la meme ville.
 */
async function searchCore(coreBase, state, tools) {
  const perTypeLimit = state.types.length === 1 ? 8 : 4;

  const runAll = async (city) => {
    let collected = [];
    const perTypeTotal = {};
    for (const type of state.types) {
      const p = new URLSearchParams();
      p.set("route", "resources");
      p.set("type", type);
      if (city) p.set("city", city);
      const q = typeQueryFor(state, type);
      if (q) p.set("query", q);
      if (state.guests != null) p.set("guests", String(state.guests));
      if (state.category) p.set("category", state.category);
      if (type === "event") {
        p.set("date_from", state.check_in || iso(casablancaToday()));
      }
      p.set("limit", String(perTypeLimit));
      p.set("offset", "0");

      const res = await coreGet(coreBase, p);
      const rows = resourcesOf(res.payload);
      const total = res.ok ? Number((res.payload && res.payload.meta && res.payload.meta.total)) : 0;
      perTypeTotal[type] = Number.isFinite(total) ? total : rows.length;
      tools.push({
        tool: "zifek-core-api:resources",
        params: { type, city: city || null, query: q || null, guests: state.guests, category: state.category },
        status: res.status,
        count: rows.length,
      });
      rows.slice(0, perTypeLimit).forEach((r) => collected.push({ ...r, resource_type: r.resource_type || type }));
    }
    return { resources: collected, perTypeTotal };
  };

  let result = await runAll(state.city);
  let level = "filtres_complets";

  if (result.resources.length === 0 && state.city) {
    const wider = await runAll(null);
    result = wider;
    level = "sans_ville";
  }

  return { ...result, level };
}

async function fetchMedia(coreBase, type, id, source, tools) {
  const empty = { images: [], videos: [], image_count: 0, video_count: 0, cover: null };
  const p = new URLSearchParams();
  p.set("route", "media");
  p.set("resource_type", type);
  p.set("resource_id", String(id));
  if (source) p.set("source", source);
  p.set("limit", "24");
  p.set("offset", "0");
  const res = await coreGet(coreBase, p, 7000);
  tools.push({ tool: "zifek-core-api:media", params: { type, id, source: source || null }, status: res.status });
  if (!res.ok) return empty;
  const data = (res.payload && res.payload.data) || {};
  const media = data.media || {};
  const images = Array.isArray(media.images) ? media.images : [];
  const videos = Array.isArray(media.videos) ? media.videos : [];
  return {
    images: images.map((m) => (typeof m === "string" ? m : str(m && m.url))).filter(Boolean),
    videos: videos
      .map((m) => {
        const rec = m || {};
        const u = str(rec.url);
        if (!u) return null;
        return { url: u, thumbnail_url: str(rec.thumbnail_url) || null, title: str(rec.title) || null };
      })
      .filter(Boolean),
    image_count: Number(media.image_count) || images.length,
    video_count: Number(media.video_count) || videos.length,
    cover: str(data.cover_image) || null,
  };
}

async function checkAvailability(coreBase, id, state, tools) {
  if (!state.check_in) return null;
  const p = new URLSearchParams();
  p.set("route", "accommodations");
  p.set("id", String(id));
  p.set("availability", "1");
  p.set("check_in", state.check_in);
  p.set("check_out", state.check_out);
  if (state.guests != null) p.set("guests", String(state.guests));
  const res = await coreGet(coreBase, p, 8000);
  tools.push({
    tool: "zifek-core-api:availability",
    params: { id, check_in: state.check_in, check_out: state.check_out, guests: state.guests },
    status: res.status,
  });
  if (!res.ok) return { status: "availability_unknown", reliable: false, requested: true, reason: "availability_source_unavailable" };
  const data = (res.payload && res.payload.data) || {};
  const a = data.availability;
  if (!a) return { status: "availability_unknown", reliable: false, requested: true, reason: "availability_not_provided" };
  return {
    status: a.available === true ? "available" : "unavailable",
    reliable: a.reliable === true,
    requested: true,
    available: a.available === true,
    check_in: a.check_in,
    check_out: a.check_out,
    nights: a.nights,
    guests: a.guests,
    capacity: a.capacity,
    reason: a.reason || null,
    price_per_night: a.price_per_night ?? null,
    estimated_total: a.estimated_total ?? null,
    currency: a.currency || null,
  };
}

function appOrigin() {
  const configured = Deno.env.get("PUBLIC_APP_URL") || Deno.env.get("SITE_URL") || "";
  return (configured || "https://zifek.fr").replace(/\/+$/, "");
}

function normalizeAppUrl(raw, type, id) {
  const app = appOrigin();
  const rawUrl = str(raw);
  if (rawUrl) {
    try {
      const u = new URL(rawUrl);
      if (u.pathname && u.pathname !== "/") return app + u.pathname + (u.search || "");
    } catch {
      if (rawUrl.startsWith("/")) return app + rawUrl;
    }
  }
  const base = DETAIL_PATH[type];
  return base ? app + base + String(id) : null;
}

const PRICE_UNIT = { accommodation: "nuit", service: "prestation", activity: "personne", guide: "journée" };

function toCard(row, media, availability) {
  const type = str(row.resource_type) || "service";
  const id = Number(row.resource_id) || 0;
  const rawPrice = num(row.price);
  const priceAvailable = rawPrice != null && rawPrice > 0;
  const cover = media.cover || str(row.cover_image) || (media.images[0] || null);
  const imageList = media.images.length > 0 ? media.images : [];
  const cardType = CARD_TYPE[type] || "service";

  return {
    type: cardType,
    resource_type: type,
    id: id,
    name: str(row.title) || str(row.name) || "Ressource",
    description: str(row.description) || undefined,
    price: priceAvailable ? rawPrice : undefined,
    price_available: priceAvailable,
    price_unit: PRICE_UNIT[type] || null,
    currency: str(row.currency) || null,
    capacity: num(row.capacity),
    image: cover || undefined,
    media: imageList.length > 0 ? imageList : undefined,
    videos: media.videos.length > 0 ? media.videos : undefined,
    image_count: imageList.length,
    video_count: media.videos.length,
    ville: str(row.city) || undefined,
    category: str(row.category) || undefined,
    source: "zifek_core",
    href: normalizeAppUrl(row.zifek_url, type, id) || undefined,
    availability_checked: !!availability && availability.reliable === true,
    availability: availability || { status: "availability_unknown" },
  };
}

/* ================================================================
   3. REDACTION VERIFIEE (texte aligne sur les cartes)
================================================================ */

function money(amount, currency) {
  if (amount == null || !Number.isFinite(Number(amount))) return "tarif non configuré";
  const value = Number(amount);
  const cur = str(currency) || "MAD";
  return value.toLocaleString("fr-FR", { maximumFractionDigits: 2 }) + " " + cur;
}

function describeResource(r) {
  const bits = [];
  const label = r.category || TYPE_LABELS[r.resource_type] || "ressource";
  bits.push(label);
  if (r.capacity != null) bits.push(r.capacity + " voyageurs max");
  if (r.price_available) {
    bits.push(money(r.price, r.currency) + (r.price_unit ? " / " + r.price_unit : ""));
  } else {
    bits.push("tarif non configuré");
  }
  if (r.ville) bits.push(r.ville);
  const a = r.availability || {};
  if (a.status === "available") {
    bits.push("disponible du " + a.check_in + " au " + a.check_out);
  } else if (a.status === "unavailable") {
    bits.push("indisponible sur ces dates");
  } else if (a.status === "availability_unknown" && a.requested) {
    bits.push("disponibilité non vérifiée");
  }
  return bits.join(" · ");
}

function filtersLine(state) {
  const parts = [];
  if (state.types && state.types.length > 0) {
    parts.push("catégorie : " + state.types.map((t) => TYPE_PLURALS[t] || t).join(" + "));
  }
  if (state.city) parts.push("ville : " + state.city);
  if (state.category) parts.push("type : " + state.category);
  if (state.guests != null) parts.push("voyageurs : " + state.guests);
  if (state.check_in) {
    parts.push("dates : " + state.check_in + " → " + state.check_out + " (" + state.nights + " nuit" + (state.nights > 1 ? "s" : "") + ")");
  }
  const queries = state.types
    .map((t) => typeQueryFor(state, t))
    .filter(Boolean)
    .filter((v, i, arr) => arr.indexOf(v) === i);
  if (queries.length > 0) parts.push("mots-clés : " + queries.join(" / "));
  return parts.length > 0 ? parts.join(" · ") : "aucun filtre particulier";
}

function buildMessage(state, resources, searchLevel) {
  if (resources.length === 0) {
    const lines = [
      "Je n'ai trouvé aucune ressource publiée qui corresponde à ces critères.",
      "",
      "Ce qui a été réellement vérifié dans Zifek Core :",
      "• " + filtersLine(state),
      "",
      "Cela signifie qu'aucune fiche publiée ne correspond à CES filtres — pas que le catalogue Zifek est vide.",
    ];
    if (searchLevel === "sans_ville") {
      lines.push("La recherche a aussi été élargie hors de la ville demandée, sans résultat.");
    }
    if (state.guests != null) {
      lines.push("La contrainte de " + state.guests + " voyageur(s) peut exclure des biens plus petits : dites-moi si je peux la retirer.");
    }
    lines.push("Vous pouvez élargir la ville, retirer une contrainte ou préciser le type de bien recherché.");
    return lines.join("\n");
  }

  let head;
  if (state.types.length > 1) {
    const counts = state.types
      .map((t) => (TYPE_PLURALS[t] || t) + " : " + resources.filter((r) => r.resource_type === t).length)
      .join(" · ");
    head = "J'ai trouvé " + resources.length + " résultat(s)" + (state.city ? " à " + state.city : "") + " — " + counts + ".";
  } else {
    head = "J'ai trouvé " + resources.length + " " +
      (resources.length > 1 ? (TYPE_PLURALS[state.types[0]] || "résultats") : (TYPE_LABELS[state.types[0]] || "résultat")) +
      (state.city ? " à " + state.city : "") + ".";
  }

  const bullets = resources.slice(0, 10).map((r) => "• " + r.name + " — " + describeResource(r));

  const notes = [];
  if (searchLevel === "sans_ville" && state.city) {
    notes.push("Aucune fiche à " + state.city + " pour ces critères : les résultats affichés proviennent d'autres villes.");
  }
  const unknownAvailability = resources.filter((r) => r.availability && r.availability.status === "availability_unknown" && r.availability.requested);
  const unavailable = resources.filter((r) => r.availability && r.availability.status === "unavailable");
  const noPrice = resources.filter((r) => r.price_available === false);
  const services = resources.filter((r) => r.resource_type === "service");

  if (unknownAvailability.length > 0) {
    notes.push("La disponibilité de " + unknownAvailability.length + " bien(s) n'a pas pu être vérifiée : elle n'est jamais supposée libre.");
  }
  if (unavailable.length > 0) {
    notes.push(unavailable.length + " bien(s) sont déjà réservés sur ces dates exactes.");
  }
  if (noPrice.length > 0) {
    notes.push(noPrice.length + " fiche(s) n'ont pas de tarif configuré — aucun prix n'est inventé.");
  }
  if (services.length > 0 && state.check_in) {
    notes.push("Les créneaux ZCalendar de ces services ne sont pas encore contrôlés dans cette réponse : aucun créneau n'est annoncé comme libre.");
  }
  notes.push("Aucune réservation ni commande n'est créée depuis ce chat pour le moment.");

  return [head, "", bullets.join("\n"), "", notes.join(" ")].join("\n");
}

function verifiedFooter(state, resources) {
  const images = resources.reduce((s, r) => s + (r.image_count || 0), 0);
  const videos = resources.reduce((s, r) => s + (r.video_count || 0), 0);
  const checked = resources.filter((r) => r.availability && r.availability.status !== "availability_unknown");
  const bits = [resources.length + " résultat(s) vérifié(s) dans Zifek Core"];
  if (images > 0) bits.push(images + " photo(s)");
  if (videos > 0) bits.push(videos + " vidéo(s)");
  bits.push(checked.length > 0 ? checked.length + " disponibilité(s) contrôlée(s)" : "disponibilité non vérifiée");
  return "\n\n— " + bits.join(" · ") + ".";
}

/** Retire le raisonnement interne du modele s'il en laisse apparaitre. */
function cleanAgentText(raw) {
  return String(raw || "")
    .replace(/<think[\s\S]*?<\/think>/gi, "")
    .replace(/<thinking[\s\S]*?<\/thinking>/gi, "")
    .replace(/<reasoning[\s\S]*?<\/reasoning>/gi, "")
    .replace(/^\s*<think[\s\S]*$/i, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isContradictory(text, hasResources) {
  if (!hasResources) return true;
  const t = norm(text);
  if (/(aucun|aucune)\s+(hebergement|offre|resultat|logement|bien|disponibilite|service|produit|evenement)/.test(t)) return true;
  if (/je n'?ai (pas )?(trouve|rien trouve)/.test(t)) return true;
  if (/(pas de|aucune) (donnee|information)/.test(t)) return true;
  return false;
}

function mentionsAResource(text, resources) {
  const t = norm(text);
  return resources.some((r) => {
    const words = norm(r.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
    return words.some((w) => t.includes(w));
  });
}

/* ================================================================
   4. MOTEUR
================================================================ */

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }

  const requestId = crypto.randomUUID();
  const tools = [];

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !anonKey || !serviceKey) {
      return fail(500, "backend_not_configured", "Le backend Zifek n'est pas configuré.");
    }

    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
    if (!token) {
      return fail(401, "auth_required", "Vous devez être connecté pour utiliser l'assistant.");
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const authResult = await authClient.auth.getUser(token);
    const userData = authResult.data;
    if (authResult.error || !userData || !userData.user || !userData.user.email) {
      return fail(401, "invalid_session", "Session expirée ou invalide. Reconnectez-vous.");
    }
    const email = String(userData.user.email).trim().toLowerCase();

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const { data: zifekUser } = await admin
      .from("users")
      .select("id, name, user_name, email, Ville, Pays, monaie, active")
      .ilike("email", email)
      .eq("active", 1)
      .maybeSingle();

    if (!zifekUser || !zifekUser.id) {
      return fail(403, "zifek_account_required", "Aucun compte Zifek actif n'est associé à cette session.");
    }
    const userId = Number(zifekUser.id);
    const userName = str(zifekUser.name) || str(zifekUser.user_name) || "Client";
    const userCity = str(zifekUser.Ville);
    const userCountry = str(zifekUser.Pays);

    const body = await readJson(req);
    const message = str(body.message);
    const reset = body.reset === true;
    const debug = body.debug === true;

    if (body.userId !== undefined && body.userId !== null) {
      const claimed = Number(body.userId);
      if (!Number.isFinite(claimed) || claimed !== userId) {
        return fail(403, "identity_mismatch", "L'identité ne peut pas être fournie par le client.");
      }
    }
    if (!message) return fail(400, "message_required", "Le message est vide.");
    if (message.length > MAX_MESSAGE_LEN) {
      return fail(413, "message_too_long", "Le message dépasse " + MAX_MESSAGE_LEN + " caractères.");
    }
    if (rateLimited(userId)) {
      return fail(429, "rate_limited", "Trop de messages en peu de temps. Patientez une minute.");
    }

    let convId = null;
    const { data: existingConv } = await admin
      .from("core_conversations")
      .select("id")
      .eq("entity_type", "ai_client")
      .eq("entity_id", String(userId))
      .is("deleted_at", null)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (existingConv && existingConv.id) {
      convId = Number(existingConv.id);
    } else {
      const nowIso = new Date().toISOString();
      const { data: created } = await admin
        .from("core_conversations")
        .insert({
          channel: "ai_chat",
          subject: "Assistant IA Zifek",
          entity_type: "ai_client",
          entity_id: String(userId),
          status: "open",
          unread_count: 0,
          last_message_at: nowIso,
          metadata: { client_user_id: userId, engine: "anythingllm" },
        })
        .select("id")
        .maybeSingle();
      convId = created && created.id ? Number(created.id) : null;
    }
    if (!convId) {
      return fail(500, "conversation_unavailable", "Impossible d'ouvrir la conversation.");
    }

    const { data: mapping } = await admin
      .from("core_ai_conversations")
      .select("id, conversation_key, metadata")
      .eq("user_id", userId)
      .eq("channel", "anythingllm")
      .eq("metadata->>zifek_conversation_id", String(convId))
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    let sessionId = reset ? "" : str(mapping && mapping.conversation_key);
    let previousState = reset ? null : ((mapping && mapping.metadata && mapping.metadata.state) || null);

    if (!sessionId) {
      sessionId = crypto.randomUUID();
      previousState = null;
      await admin.from("core_ai_conversations").insert({
        user_id: userId,
        channel: "anythingllm",
        agent: str(Deno.env.get("ANYTHINGLLM_WORKSPACE_SLUG")) || "zifek-core",
        conversation_key: sessionId,
        metadata: { zifek_conversation_id: convId, created_via: "zifek-agent-chat" },
      });
    }

    /* 1. Comprehension + memoire conversationnelle */
    const state = mergeState(previousState, message, userCity);
    state.user_city = userCity || null;

    /* 2. Recherche ciblee */
    const coreBase = supabaseUrl.replace(/\/+$/, "") + "/functions/v1/zifek-core-api";
    const search = await searchCore(coreBase, state, tools);

    /* 3. Ressource citee (galerie / photos / videos) */
    let namedRow = null;
    if (state.media_intent && search.resources.length > 0) {
      const t = norm(message);
      namedRow = search.resources.find((r) => {
        const words = norm(r.title || r.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
        return words.some((w) => t.includes(w));
      }) || null;
    }

    const targets = namedRow ? [namedRow] : search.resources;

    /* 4. Medias + disponibilites reelles */
    const enriched = [];
    for (const row of targets) {
      const type = str(row.resource_type);
      const id = Number(row.resource_id);
      if (!type || !id) continue;
      const media = await fetchMedia(coreBase, type, id, str(row.service_source) || null, tools);

      let availability = null;
      if (type === "accommodation" && state.check_in) {
        availability = await checkAvailability(coreBase, id, state, tools);
      } else if (type === "accommodation") {
        availability = { status: "availability_unknown", reliable: false, requested: false };
      }

      enriched.push(toCard(row, media, availability));
    }

    const resources = enriched;

    /* 5. Etat metier sauvegarde */
    if (resources.length > 0) {
      state.last_resources = resources.slice(0, 12).map((r) => ({
        type: r.resource_type,
        id: r.id,
        name: r.name,
      }));
      if (namedRow) {
        state.selected = {
          type: namedRow.resource_type,
          id: Number(namedRow.resource_id),
          name: str(namedRow.title),
        };
      }
    }

    const nextMetadata = {
      ...((mapping && mapping.metadata) || {}),
      zifek_conversation_id: convId,
      state,
      last_engine: "anythingllm",
      updated_at: new Date().toISOString(),
    };
    if (mapping && mapping.id) {
      await admin.from("core_ai_conversations").update({ metadata: nextMetadata }).eq("id", mapping.id);
    } else {
      await admin
        .from("core_ai_conversations")
        .update({ metadata: nextMetadata })
        .eq("user_id", userId)
        .eq("channel", "anythingllm")
        .eq("conversation_key", sessionId);
    }

    /* 6. Redaction */
    const verifiedMessage = buildMessage(state, resources, search.level);
    let finalMessage = verifiedMessage;
    let agentInvoked = false;
    let engineUsed = "zifek_core";
    let errorCode = null;
    let errorMessage = null;

    const baseUrlRaw = str(Deno.env.get("ANYTHINGLLM_BASE_URL"));
    const apiKey = str(Deno.env.get("ANYTHINGLLM_API_KEY"));
    const workspace = str(Deno.env.get("ANYTHINGLLM_WORKSPACE_SLUG"));
    const engineConfigured = !!(baseUrlRaw && apiKey && workspace);

    if (engineConfigured) {
      const baseUrl = baseUrlRaw.replace(/\/+$/, "");
      const prefixEnv = Deno.env.get("ANYTHINGLLM_AGENT_PREFIX");
      const agentPrefix = prefixEnv === undefined ? "@agent " : (prefixEnv === "off" ? "" : prefixEnv);

      const facts = resources.length > 0
        ? resources.slice(0, 10).map((r) => "- " + r.name + " (" + (r.category || r.resource_type) + ")" +
            (r.ville ? " à " + r.ville : "") +
            (r.capacity != null ? ", capacité " + r.capacity : "") +
            (r.price_available ? ", prix " + money(r.price, r.currency) + (r.price_unit ? " / " + r.price_unit : "") : ", tarif non configuré") +
            (r.availability && r.availability.status === "available" ? ", disponible du " + r.availability.check_in + " au " + r.availability.check_out : "") +
            (r.availability && r.availability.status === "unavailable" ? ", indisponible sur ces dates" : "")).join("\n")
        : "aucune ressource publiée ne correspond aux filtres ci-dessous";

      const contextBlock = [
        "Résultats vérifiés par Zifek Core (source de vérité absolue) :",
        "Filtres réellement appliqués : " + filtersLine(state),
        "Ressources :",
        facts,
        "",
        "Consignes : réponds en français en 2 à 4 phrases, sans raisonnement interne visible.",
        "Décris UNIQUEMENT ces ressources.",
        "N'invente jamais un prix, une capacité, un nombre de chambres, une disponibilité ni un lien.",
        "N'affirme jamais qu'une ressource n'existe pas : la liste ci-dessus fait foi.",
        "Ne propose aucune réservation, commande ni paiement.",
      ].join("\n");

      const outbound = (message.indexOf("@agent") === 0 ? message : agentPrefix + message) +
        "\n\n---\n" + contextBlock;

      const llmUrl = baseUrl + "/api/v1/workspace/" + encodeURIComponent(workspace) + "/chat";
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 60000);
      try {
        const llmRes = await fetch(llmUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            accept: "application/json",
            Authorization: "Bearer " + apiKey,
          },
          body: JSON.stringify({ message: outbound, mode: "chat", sessionId: sessionId, reset: false }),
          signal: controller.signal,
        });
        tools.push({ tool: "anythingllm:chat", params: { workspace, session: "opaque" }, status: llmRes.status });
        if (llmRes.ok) {
          let payload = {};
          try {
            payload = await llmRes.json();
          } catch {
            payload = {};
          }
          const data = payload.data || {};
          const rawText = str(payload.textResponse)
            || str(payload.text)
            || str(payload.message)
            || str(payload.response)
            || str(data.textResponse);
          const agentText = cleanAgentText(rawText);
          agentInvoked = agentText.length > 0;

          if (agentText) {
            const contradictory = isContradictory(agentText, resources.length > 0);
            const grounded = !resources.length || mentionsAResource(agentText, resources) || agentText.length < 60;
            if (!contradictory && grounded) {
              finalMessage = resources.length > 0
                ? agentText + verifiedFooter(state, resources)
                : verifiedMessage;
              engineUsed = "anythingllm";
            } else {
              errorCode = contradictory ? "agent_contradicts_verified_data" : "agent_not_grounded";
              errorMessage = "La réponse du modèle ne correspondait pas aux données vérifiées : la réponse factuelle de Zifek Core a été utilisée.";
            }
          } else {
            errorCode = "empty_agent_response";
            errorMessage = "Le moteur IA n'a renvoyé aucun texte exploitable.";
          }
        } else {
          errorCode = "engine_error";
          errorMessage = "Le moteur IA a répondu par une erreur (" + llmRes.status + ").";
        }
      } catch (e) {
        errorCode = "engine_timeout";
        errorMessage = "Le moteur IA n'a pas répondu à temps.";
      } finally {
        clearTimeout(timer);
      }
    } else {
      errorCode = "engine_not_configured";
      errorMessage = "Le moteur AnythingLLM n'est pas configuré : réponse issue de Zifek Core.";
    }

    const mediaSummary = {
      image_count: resources.reduce((s, r) => s + (r.image_count || 0), 0),
      video_count: resources.reduce((s, r) => s + (r.video_count || 0), 0),
      resources_with_media: resources.filter((r) => (r.image_count || 0) > 0 || (r.video_count || 0) > 0).length,
    };

    const nowIso = new Date().toISOString();
    const persist = (async () => {
      try {
        await admin.from("core_conversation_messages").insert([
          {
            conversation_id: convId,
            direction: "inbound",
            channel: "ai_chat",
            author_type: "customer",
            author_user_id: userId,
            author_name: userName,
            body: message.slice(0, 4000),
            attachments: [],
            is_internal: false,
          },
          {
            conversation_id: convId,
            direction: "outbound",
            channel: "ai_chat",
            author_type: "ai",
            author_user_id: null,
            author_name: "Assistant IA Zifek",
            body: finalMessage.slice(0, 8000),
            attachments: resources.slice(0, 12),
            is_internal: false,
          },
        ]);
        await admin
          .from("core_conversations")
          .update({ last_message_at: nowIso, updated_at: nowIso })
          .eq("id", convId);
      } catch {
        /* best-effort */
      }
    })();
    const runtime = globalThis.EdgeRuntime;
    if (runtime && typeof runtime.waitUntil === "function") runtime.waitUntil(persist);
    else void persist;

    const diagnostics = {
      request_id: requestId,
      engine_requested: "anythingllm",
      engine_used: engineUsed,
      fallback_used: false,
      agent_invoked: agentInvoked,
      tools_executed: tools,
      error_code: errorCode,
      error_message: errorMessage,
      search_level: search.level,
      filters: {
        types: state.types,
        city: state.city,
        category: state.category,
        guests: state.guests,
        check_in: state.check_in,
        check_out: state.check_out,
        nights: state.nights,
        keywords: state.types.map((t) => typeQueryFor(state, t)).filter(Boolean),
      },
    };

    return json({
      ok: true,
      status: "success",
      engine: engineUsed,
      engine_requested: "anythingllm",
      engine_used: engineUsed,
      fallback_used: false,
      agent_invoked: agentInvoked,
      conversation_id: convId,
      intent: state.intent,
      message: finalMessage,
      reply: finalMessage,
      filters: diagnostics.filters,
      resources: resources,
      media: mediaSummary,
      actions: [],
      context: { city: userCity || null, country: userCountry || null },
      error: errorCode ? { code: errorCode, message: errorMessage } : null,
      ...(debug ? { diagnostics } : {}),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur inconnue";
    console.error("[zifek-agent-chat]", requestId, msg);
    return fail(500, "unexpected_error", "Une erreur est survenue. Veuillez réessayer.");
  }
});
