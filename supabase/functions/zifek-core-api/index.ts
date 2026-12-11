// @ts-nocheck
// ZIFEK CORE — API PUBLIQUE DE LECTURE (zifek-core-api)
//
// JSON strict pour les agents IA (AnythingLLM, MCP, clients REST),
// sans navigateur et sans JavaScript.
//
// Deux formes d'appel, la seconde étant celle qui marche réellement
// en production sur cette plateforme (les sous-chemins d'une fonction
// ne sont pas transmis) :
//   1) /functions/v1/zifek-core-api?route=accommodations&city=Fes
//   2) /api/v1/accommodations  (si une réécriture de domaine est en place)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const API_VERSION = '1.5.0';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, x-api-key',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'no-store',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function fail(status, code, message, extra) {
  return json({ success: false, error: { code, message, status }, ...(extra || {}) }, status);
}

const str = (v) => (typeof v === 'string' ? v.trim() : '');

function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function norm(value) {
  return String(value == null ? '' : value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function contains(haystack, needle) {
  if (!needle) return true;
  return norm(haystack).includes(norm(needle));
}

/* ---------------------------------------------------------------
   RECHERCHE TEXTUELLE SOUPLE

   Un agent envoie rarement un seul mot : « montre-moi des logements
   a Fes pour 2 personnes » ne doit pas exiger que cette phrase existe
   telle quelle dans une fiche. On compare donc des TOKENS utiles
   (prefixe de 5 lettres) pour tolerer pluriels et variantes :
   coiffeuse / coiffure, artisanaux / artisanat, logements / logement.
   Au moins un token doit correspondre (OU), ce qui evite les faux
   « aucun resultat » dus a un filtrage trop strict.
---------------------------------------------------------------- */

const QUERY_STOPWORDS = new Set([
  'le', 'la', 'les', 'de', 'des', 'du', 'un', 'une', 'et', 'ou', 'avec', 'pour', 'par',
  'dans', 'sur', 'au', 'aux', 'a', 'en', 'd', 'l', 'mon', 'ma', 'mes', 'ton', 'ta', 'tes',
  'son', 'sa', 'ses', 'ce', 'cet', 'cette', 'ces', 'quel', 'quelle', 'quels', 'quelles',
  'je', 'tu', 'il', 'elle', 'nous', 'vous', 'ils', 'elles', 'me', 'moi', 'toi', 'lui',
  'est', 'sont', 'ai', 'as', 'avons', 'avez', 'ont', 'veux', 'voudrais', 'souhaite',
  'cherche', 'chercher', 'trouve', 'trouver', 'montre', 'montrer', 'affiche', 'afficher',
  'propose', 'proposer', 'donne', 'donner', 'svp', 'merci', 'bonjour', 'salut', 'peux',
  'pouvez', 'pourrais', 'pourriez', 'faire', 'aussi', 'plus', 'moins', 'tres', 'bien',
  'personne', 'personnes', 'voyageur', 'voyageurs', 'adulte', 'adultes', 'pax', 'invite',
  'invites', 'nuit', 'nuits', 'jour', 'jours', 'demain', 'aujourd', 'hui', 'week', 'end',
  'weekend', 'samedi', 'dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi',
]);

function queryTokens(query: unknown): string[] {
  const clean = norm(query).replace(/[^a-z0-9\s]/g, ' ');
  return clean.split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3)
    .filter((t) => !QUERY_STOPWORDS.has(t))
    .filter((t) => !/^\d+$/.test(t));
}

const tokenStem = (t: string) => (t.length > 5 ? t.slice(0, 5) : t);

/** Vrai si au moins un token utile de la requete apparait dans le texte. */
function matchesQuery(text: unknown, query: unknown): boolean {
  const tokens = queryTokens(query);
  if (tokens.length === 0) return true;
  const hay = norm(text);
  const stems = new Set(
    hay.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).map(tokenStem),
  );
  return tokens.some((t) => {
    const stem = tokenStem(t);
    if (stems.has(stem)) return true;
    return hay.includes(t) || (stem.length >= 4 && hay.includes(stem));
  });
}

function pickNumber(params, keys) {
  for (const k of keys) {
    if (params.has(k)) {
      const n = num(params.get(k));
      if (n != null) return n;
    }
  }
  return null;
}

function pickString(params, keys) {
  for (const k of keys) {
    const v = str(params.get(k));
    if (v) return v;
  }
  return '';
}

function isDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function pagination(params) {
  const limitRaw = num(params.get('limit'));
  const offsetRaw = num(params.get('offset'));
  return {
    limit: Math.min(Math.max(limitRaw == null ? 20 : limitRaw, 1), 50),
    offset: Math.max(offsetRaw == null ? 0 : offsetRaw, 0),
  };
}

function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const round2 = (v) => Math.round(v * 100) / 100;

/* ---------------------------------------------------------------
   LIVRAISON SIGNEE DES MEDIAS (URLs temporaires)

   Une URL de media n est jamais servie « en dur » pour un media
   prive : on produit un lien proxy signe (HMAC) avec une expiration.
   La route media-proxy verifie la signature et l expiration avant de
   lire l objet cote serveur. Aucune cle de stockage n est transmise.
---------------------------------------------------------------- */

const MEDIA_PROXY_MAX_TTL = 3600;

function mediaProxySecret(): string {
  return (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || 'zifek-dev') + '|zifek-media-proxy-v1';
}

async function hmacHex(payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(mediaProxySecret()),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Seules des URL HTTPS publiques sont acceptees (pas d adresse interne). */
function safeRemoteUrl(raw: unknown): string | null {
  const value = str(raw);
  if (!value) return null;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
    if (host === '::1' || host.startsWith('[')) return null;
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const p = host.split('.').map(Number);
      if (p[0] === 0 || p[0] === 10 || p[0] === 127) return null;
      if (p[0] === 192 && p[1] === 168) return null;
      if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return null;
      if (p[0] === 169 && p[1] === 254) return null;
    }
    return u.toString();
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------
   POLITIQUE D'HOTES DU PROXY MEDIA

   En plus du blocage des adresses internes (anti-SSRF), seuls les
   hotes explicitement autorises peuvent etre relayes. La liste est
   fournie par la variable MEDIA_PROXY_ALLOWED_HOSTS (separee par des
   virgules). Tant qu'elle est vide, le comportement historique est
   conserve (media public uniquement), mais l'hote du backend Zifek
   est toujours autorise.
---------------------------------------------------------------- */

const MEDIA_PROXY_ALLOWED_HOSTS = (Deno.env.get('MEDIA_PROXY_ALLOWED_HOSTS') || '')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

function backendHostname(): string {
  try {
    return new URL(Deno.env.get('SUPABASE_URL') || '').hostname.toLowerCase();
  } catch {
    return '';
  }
}

function mediaHostAllowed(host: string): boolean {
  const own = backendHostname();
  if (own && (host === own || host.endsWith('.' + own))) return true;
  const extra = (Deno.env.get('MEDIA_PROXY_EXTRA_HOSTS') || '')
    .split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  const allowed = [...MEDIA_PROXY_ALLOWED_HOSTS, ...extra];
  if (allowed.length === 0) return true;
  return allowed.some((entry) => host === entry || host.endsWith('.' + entry));
}

/* Hébergements */

async function fetchAccommodations(admin) {
  const { data, error } = await admin
    .from('hebergement_properties')
    .select('id, name, type, description, address, city, region, country, capacity, price, currency, cover_image, latitude, longitude, published, status, merchant_id')
    .eq('published', true)
    .order('id', { ascending: true })
    .limit(300);
  if (error) throw new Error('Lecture des hebergements impossible : ' + error.message);
  return (data || []).map((r) => ({
    id: Number(r.id),
    name: String(r.name || 'Hebergement'),
    merchant_id: r.merchant_id == null ? null : Number(r.merchant_id),
    category: r.type == null ? null : String(r.type),
    description: r.description == null ? null : String(r.description),
    city: r.city == null ? null : String(r.city),
    region: r.region == null ? null : String(r.region),
    country: r.country == null ? null : String(r.country),
    address: r.address == null ? null : String(r.address),
    capacity: r.capacity == null ? null : Number(r.capacity),
    price: r.price == null ? null : Number(r.price),
    currency: r.currency == null ? null : String(r.currency),
    price_available: r.price != null && Number(r.price) > 0,
    price_per_night: r.price != null && Number(r.price) > 0 ? Number(r.price) : null,
    price_note: r.price != null && Number(r.price) > 0 ? null : 'price_not_configured',
    cover_image: r.cover_image == null ? null : String(r.cover_image),
    latitude: r.latitude == null ? null : Number(r.latitude),
    longitude: r.longitude == null ? null : Number(r.longitude),
  }));
}

async function searchAccommodations(admin, params) {
  const city = pickString(params, ['city', 'ville']);
  const query = pickString(params, ['query', 'q', 'search']);
  const category = pickString(params, ['category', 'categorie', 'type']);
  const guests = pickNumber(params, ['guests', 'voyageurs', 'capacity']);
  const minPrice = pickNumber(params, ['min_price', 'price_min']);
  const maxPrice = pickNumber(params, ['max_price', 'price_max', 'budget']);
  const checkIn = pickString(params, ['check_in', 'checkin', 'arrival']);
  const checkOut = pickString(params, ['check_out', 'checkout', 'departure']);
  const page = pagination(params);

  const warnings = [];
  if (checkIn && !isDate(checkIn)) warnings.push('check_in doit etre au format YYYY-MM-DD et a ete ignore.');
  if (checkOut && !isDate(checkOut)) warnings.push('check_out doit etre au format YYYY-MM-DD et a ete ignore.');
  const validCheckIn = isDate(checkIn) ? checkIn : '';
  const validCheckOut = isDate(checkOut) ? checkOut : '';
  if ((validCheckIn && !validCheckOut) || (!validCheckIn && validCheckOut)) {
    warnings.push('Une seule date a ete fournie : la disponibilite ne peut pas etre verifiee.');
  }

  const rows = await fetchAccommodations(admin);
  const filtered = rows.filter((r) => {
    if (city && !contains(r.city, city) && !contains(r.region, city) && !contains(r.country, city)) return false;
    if (category && !contains(r.category, category)) return false;
    if (query && !matchesQuery([r.name, r.description, r.city, r.region, r.category].join(' '), query)) return false;
    if (guests != null && r.capacity != null && r.capacity < guests) return false;
    if (minPrice != null && (r.price == null || r.price < minPrice)) return false;
    if (maxPrice != null && (r.price == null || r.price > maxPrice)) return false;
    return true;
  });

  const pageRows = filtered.slice(page.offset, page.offset + page.limit);
  return {
    accommodations: pageRows,
    meta: {
      total: filtered.length,
      returned: pageRows.length,
      limit: page.limit,
      offset: page.offset,
      filters: {
        city: city || null,
        query: query || null,
        category: category || null,
        guests: guests == null ? null : guests,
        min_price: minPrice == null ? null : minPrice,
        max_price: maxPrice == null ? null : maxPrice,
        check_in: validCheckIn || null,
        check_out: validCheckOut || null,
      },
      availability_checked: false,
      availability_note: 'Un hebergement reference n est pas repute disponible. La disponibilite reelle se verifie avec route=accommodations&id={id}&availability=1 et les dates.',
      warnings,
      source: 'zifek_core',
    },
  };
}

async function accommodationDetails(admin, id) {
  const { data } = await admin
    .from('hebergement_properties')
    .select('id, name, type, description, address, city, region, country, capacity, bed_count, bathroom_count, price, currency, cover_image, latitude, longitude, published, status, booking_mode')
    .eq('id', id)
    .eq('published', true)
    .maybeSingle();
  if (!data) return null;

  const { data: units } = await admin
    .from('hebergement_units')
    .select('id, name, type, capacity, price, status, published')
    .eq('property_id', id);
  const { data: amenities } = await admin
    .from('hebergement_amenities')
    .select('*')
    .eq('property_id', id);

  return {
    accommodation: {
      id: Number(data.id),
      name: String(data.name),
      category: data.type || null,
      description: data.description || null,
      city: data.city || null,
      region: data.region || null,
      country: data.country || null,
      address: data.address || null,
      capacity: data.capacity == null ? null : Number(data.capacity),
      bedrooms: data.bed_count == null ? null : Number(data.bed_count),
      bathrooms: data.bathroom_count == null ? null : Number(data.bathroom_count),
      price: data.price == null ? null : Number(data.price),
      currency: data.currency || null,
      cover_image: data.cover_image || null,
      latitude: data.latitude == null ? null : Number(data.latitude),
      longitude: data.longitude == null ? null : Number(data.longitude),
      booking_mode: data.booking_mode || null,
    },
    units: units || [],
    amenities: amenities || [],
  };
}

async function accommodationAvailability(admin, id, params) {
  const checkIn = pickString(params, ['check_in', 'checkin']);
  const checkOut = pickString(params, ['check_out', 'checkout']);
  const guests = pickNumber(params, ['guests', 'voyageurs', 'travelers']);
  const unitId = pickNumber(params, ['unit_id', 'room_id']);

  if (!isDate(checkIn) || !isDate(checkOut)) {
    return { status: 422, body: { success: false, error: { code: 'invalid_dates', message: 'check_in et check_out sont obligatoires au format YYYY-MM-DD.', status: 422 } } };
  }
  const t1 = new Date(checkIn).getTime();
  const t2 = new Date(checkOut).getTime();
  if (!Number.isFinite(t1) || !Number.isFinite(t2) || t2 <= t1) {
    return { status: 422, body: { success: false, error: { code: 'invalid_range', message: 'La date de depart doit suivre la date d arrivee.', status: 422 } } };
  }

  const { data: prop } = await admin
    .from('hebergement_properties')
    .select('id, name, city, capacity, price, currency, published, booking_mode')
    .eq('id', id)
    .maybeSingle();
  if (!prop || prop.published !== true) return { status: 404, body: null };

  // ── Tarif reel : bien, puis unite. Un prix a 0 n est jamais « gratuit ».
  let unitPrice = null;
  let unitCapacity = null;
  if (unitId != null) {
    const { data: unit } = await admin
      .from('hebergement_units')
      .select('id, property_id, price, capacity, published')
      .eq('id', unitId)
      .eq('property_id', id)
      .maybeSingle();
    if (unit) {
      unitPrice = unit.price == null ? null : Number(unit.price);
      unitCapacity = unit.capacity == null ? null : Number(unit.capacity);
    }
  }

  const usable = (v) => v != null && Number.isFinite(v) && v > 0;
  const propertyPrice = prop.price == null ? null : Number(prop.price);
  const currency = prop.currency ? String(prop.currency) : 'MAD';

  let pricePerNight = null;
  let priceSource = null;
  if (usable(unitPrice)) {
    pricePerNight = unitPrice;
    priceSource = 'unit';
  } else if (usable(propertyPrice)) {
    pricePerNight = propertyPrice;
    priceSource = unitId != null ? 'property_fallback' : 'property';
  }
  const priceAvailable = pricePerNight != null;
  const rawPrice = unitPrice != null ? unitPrice : propertyPrice;

  const capacity = unitCapacity != null ? unitCapacity : (prop.capacity == null ? null : Number(prop.capacity));
  const capacitySource = unitCapacity != null ? 'unit' : (prop.capacity == null ? null : 'property');
  const guestsProvided = guests != null && guests > 0;
  const guestsOk = guestsProvided && capacity != null ? guests <= capacity : null;

  let request = admin
    .from('hebergement_reservations')
    .select('id, status, check_in, check_out')
    .eq('property_id', id)
    .lt('check_in', checkOut)
    .gt('check_out', checkIn);
  if (unitId != null) request = request.eq('unit_id', unitId);
  const { data: booked, error } = await request;
  if (error) {
    return { status: 503, body: { success: false, error: { code: 'source_unavailable', message: 'Source de disponibilite indisponible.', status: 503 } } };
  }

  const active = (booked || []).filter((b) => {
    const s = String(b.status || '').toLowerCase();
    return !['cancelled', 'canceled', 'refused', 'expired'].includes(s);
  });
  const nights = Math.round((t2 - t1) / 86400000);
  const available = active.length === 0 && guestsOk !== false;
  const reason = guestsOk === false
    ? 'Capacite maximale : ' + capacity + ' voyageur(s) — ' + guests + ' demande(s).'
    : active.length > 0
      ? 'Deja reserve sur cette plage.'
      : 'Aucune reservation concurrente sur cette plage.';

  return {
    status: 200,
    body: {
      success: true,
      data: {
        availability: {
          accommodation_id: id,
          accommodation_name: String(prop.name || ''),
          city: prop.city || null,
          unit_id: unitId,
          available,
          reliable: true,
          source: 'hebergement_reservations',
          check_in: checkIn,
          check_out: checkOut,
          nights,
          guests: guestsProvided ? guests : null,
          guests_provided: guestsProvided,
          guests_ok: guestsOk,
          capacity,
          capacity_source: capacitySource,
          conflicts: active.length,
          reason,
          price_available: priceAvailable,
          price_per_night: pricePerNight,
          estimated_total: priceAvailable ? round2(pricePerNight * nights) : null,
          currency,
          raw_price: rawPrice,
          price_source: priceSource,
          price_reason: priceAvailable ? null : 'price_not_configured',
          price: {
            available: priceAvailable,
            price_per_night: pricePerNight,
            estimated_total: priceAvailable ? round2(pricePerNight * nights) : null,
            currency,
            reason: priceAvailable ? null : 'price_not_configured',
          },
        },
      },
      meta: { total: 1, source: 'zifek_core', availability_checked: true, price_checked: true },
    },
  };
}

/* Autres ressources publiques */

async function searchBusinesses(admin, params) {
  const query = pickString(params, ['query', 'q']);
  const city = pickString(params, ['city', 'ville']);
  const category = pickString(params, ['category', 'categorie']);
  const page = pagination(params);

  const { data, error } = await admin
    .from('core_business_profiles')
    .select('id, name, slug, logo, description, category, city, country, phone, whatsapp, website, rating, review_count, verification_level')
    .eq('is_public', true)
    .order('id', { ascending: true })
    .limit(300);
  if (error) throw new Error(error.message);

  const rows = (data || []).filter((r) => {
    if (city && !contains(r.city, city)) return false;
    if (category && !contains(r.category, category)) return false;
    if (query && !matchesQuery([r.name, r.description, r.category, r.city].join(' '), query)) return false;
    return true;
  });
  return { rows: rows.slice(page.offset, page.offset + page.limit), total: rows.length, limit: page.limit, offset: page.offset };
}

async function searchProducts(admin, params) {
  const query = pickString(params, ['query', 'q']);
  const city = pickString(params, ['city', 'ville']);
  const maxPrice = pickNumber(params, ['max_price', 'price_max', 'budget']);
  const page = pagination(params);

  const { data, error } = await admin
    .from('product_items')
    .select('id, name, description, price, currency, stock, media, ville, category_id, discount_enabled, discount_price, owner, idcommerce')
    .eq('status', 'active')
    .order('id', { ascending: true })
    .limit(300);
  if (error) throw new Error(error.message);

  const rows = (data || []).map((r) => {
    const price = r.discount_enabled && r.discount_price != null ? Number(r.discount_price) : Number(r.price == null ? 0 : r.price);
    const media = Array.isArray(r.media) && r.media.length > 0 ? r.media[0] : null;
    return {
      id: Number(r.id),
      name: String(r.name),
      owner: r.owner == null ? null : Number(r.owner),
      idcommerce: r.idcommerce == null ? null : Number(r.idcommerce),
      description: r.description || null,
      price: Number.isFinite(price) ? price : null,
      currency: r.currency || null,
      stock: r.stock == null ? null : r.stock,
      city: r.ville || null,
      category_id: r.category_id || null,
      image: media && typeof media.url === 'string' ? media.url : null,
      in_stock: r.stock == null ? null : Number(r.stock) > 0,
    };
  }).filter((r) => {
    if (city && !contains(r.city, city)) return false;
    if (query && !matchesQuery([r.name, r.description, r.city].join(' '), query)) return false;
    if (maxPrice != null && (r.price == null || r.price > maxPrice)) return false;
    return true;
  });
  return { rows: rows.slice(page.offset, page.offset + page.limit), total: rows.length, limit: page.limit, offset: page.offset };
}

/**
 * Normalisation du « type d'annonce » marketplace.
 *
 * En base, `annonce.type` contient aujourd'hui « produits » et
 * « services ». Un agent raisonne plutot en « vente », « location »
 * ou « service ». On accepte donc les deux vocabulaires (et leurs
 * variantes) et on les ramene a un ensemble de valeurs reelles.
 */
const ANNONCE_TYPE_ALIASES: Record<string, string[]> = {
  vente: ['produits', 'produit', 'vente', 'vente_produit', 'achat'],
  produits: ['produits', 'produit', 'vente', 'vente_produit', 'achat'],
  produit: ['produits', 'produit', 'vente', 'vente_produit', 'achat'],
  achat: ['produits', 'produit', 'vente', 'vente_produit', 'achat'],
  location: ['location', 'location_produit', 'louer', 'location_immobiliere'],
  louer: ['location', 'location_produit', 'louer', 'location_immobiliere'],
  service: ['services', 'service', 'prestation', 'prestations'],
  services: ['services', 'service', 'prestation', 'prestations'],
  prestation: ['services', 'service', 'prestation', 'prestations'],
};

/** Renvoie les valeurs reelles de `annonce.type` correspondant au filtre demande. */
function annonceTypeValues(raw: unknown): string[] {
  const key = norm(raw).replace(/[^a-z_]/g, '');
  if (!key) return [];
  return ANNONCE_TYPE_ALIASES[key] || [key];
}

/**
 * Annonces de la marketplace (table `annonce`).
 *
 * Les produits physiques et digitaux de la marketplace ne sont pas
 * stockes dans `product_items` mais dans `annonce` : sans ce moteur,
 * l agent IA renvoyait « aucun resultat » alors que des annonces
 * publiees existent. Les annonces non disponibles sont exclues.
 *
 * Filtre « type d'annonce » : vente / location / service (ou la valeur
 * reelle stockee). Il ne s applique qu aux annonces ; les autres types
 * de ressources ne sont pas concernes.
 */
function coreHhmm(value) {
  const m = /^(\d{1,2}):(\d{2})/.exec(str(value));
  if (!m) return -1;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Jours candidats (numéro 0-6 et nom anglais) pour une date YYYY-MM-DD. */
function coreWeekdays(date) {
  const d = new Date(`${date}T12:00:00Z`);
  const dow = d.getUTCDay();
  const names = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  return [String(dow), names[dow]].filter(Boolean);
}

/**
 * Réservabilité réelle d'annonces marketplace.
 *
 * Une annonce n'est réservable que si son vendeur expose une prestation
 * active (`booking_services.statut = 1`). Une date fournie exige un
 * créneau d'ouverture ce jour-là ; une heure fournie exige qu'aucun
 * rendez-vous confirmé ne l'occupe. Aucune disponibilité n'est supposée.
 */
async function annotateCoreAnnonceReservability(admin, rows, date, time) {
  if (rows.length === 0) return rows;

  const sellerIds = [...new Set(
    rows.map((r) => Number(r.idvendeur)).filter((n) => Number.isFinite(n) && n > 0),
  )];
  const serviceByOwner = new Map();

  if (sellerIds.length > 0) {
    const { data: services } = await admin
      .from('booking_services')
      .select('id, owner, duration')
      .in('owner', sellerIds)
      .eq('statut', 1);
    ((services || [])).forEach((s) => {
      const owner = Number(s.owner);
      if (!Number.isFinite(owner)) return;
      const list = serviceByOwner.get(owner) || [];
      list.push({ id: Number(s.id), duration: s.duration == null ? null : Number(s.duration) });
      serviceByOwner.set(owner, list);
    });
  }

  const allServiceIds = [...serviceByOwner.values()].flat().map((s) => s.id);
  const windowsByService = new Map();
  const busyKeys = new Set();

  if (date && allServiceIds.length > 0) {
    const candidates = new Set(coreWeekdays(date).map((c) => c.toLowerCase()));
    const { data: wins } = await admin
      .from('booking_availabilities')
      .select('service_id, day_of_week, start_time, end_time')
      .in('service_id', allServiceIds);
    ((wins || [])).forEach((w) => {
      if (!candidates.has(str(w.day_of_week).toLowerCase())) return;
      const list = windowsByService.get(Number(w.service_id)) || [];
      list.push({ start: str(w.start_time).slice(0, 5), end: str(w.end_time).slice(0, 5) });
      windowsByService.set(Number(w.service_id), list);
    });

    if (time) {
      const { data: appts } = await admin
        .from('booking_appointments')
        .select('service_id, time, status')
        .in('service_id', allServiceIds)
        .eq('date', date);
      ((appts || [])).forEach((a) => {
        const status = str(a.status).toLowerCase();
        if (['cancelled', 'canceled', 'refused', 'expired'].includes(status)) return;
        if (str(a.time).slice(0, 5) !== time) return;
        busyKeys.add(`${Number(a.service_id)}|${time}`);
      });
    }
  }

  const wantedTime = time ? coreHhmm(time) : null;

  return rows.map((r) => {
    const sellerId = Number(r.idvendeur);
    const services = Number.isFinite(sellerId) ? serviceByOwner.get(sellerId) || [] : [];
    if (services.length === 0) {
      return { ...r, reservable: false, booking_service_id: null, booking_note: 'Aucune prestation reservable publiee par ce vendeur.' };
    }
    if (!date) {
      return { ...r, reservable: true, booking_service_id: services[0].id, booking_note: null };
    }
    const openServices = services.filter((s) => (windowsByService.get(s.id) || []).length > 0);
    if (openServices.length === 0) {
      return { ...r, reservable: false, booking_service_id: null, booking_note: 'Ferme ce jour-la.' };
    }
    if (wantedTime == null) {
      return { ...r, reservable: true, booking_service_id: openServices[0].id, booking_note: null };
    }
    const freeService = openServices.find((s) => {
      const windows = windowsByService.get(s.id) || [];
      const inWindow = windows.some((w) => {
        const start = coreHhmm(w.start);
        const end = coreHhmm(w.end);
        return start >= 0 && end > start && wantedTime >= start && wantedTime < end;
      });
      return inWindow && !busyKeys.has(`${s.id}|${time}`);
    });
    return {
      ...r,
      reservable: Boolean(freeService),
      booking_service_id: freeService ? freeService.id : null,
      booking_note: freeService ? null : 'Creneau non disponible.',
    };
  });
}

async function searchAnnonces(admin, params) {
  const query = pickString(params, ['query', 'q', 'search']);
  const city = pickString(params, ['city', 'ville']);
  const maxPrice = pickNumber(params, ['max_price', 'price_max', 'budget']);
  const minPrice = pickNumber(params, ['min_price', 'price_min']);
  const wantedTypes = annonceTypeValues(
    pickString(params, ['annonce_type', 'type_annonce', 'listing_type', 'annonce_kind', 'categorie_annonce']),
  );
  const wantsReservable = ['1', 'true', 'yes', 'oui', 'vrai'].includes(
    pickString(params, ['reservable', 'with_booking', 'bookable', 'booking_enabled']).toLowerCase(),
  );
  const bookingDate = pickString(params, ['date', 'booking_date']);
  const bookingTime = pickString(params, ['time', 'booking_time']).slice(0, 5);
  const page = pagination(params);

  const { data, error } = await admin
    .from('annonce')
    .select('id, titre, type, description, prix, ville, pays, image, video, disponible, is_boost, idvendeur, created')
    .order('id', { ascending: false })
    .limit(300);
  if (error) throw new Error(error.message);

  const rows = (data || [])
    .filter((r) => r.disponible !== false)
    .map((r) => ({
      id: Number(r.id),
      name: String(r.titre || 'Annonce'),
      title: String(r.titre || 'Annonce'),
      description: r.description || null,
      price: r.prix == null || r.prix === '' ? null : Number(r.prix),
      prix: r.prix == null || r.prix === '' ? null : Number(r.prix),
      currency: null,
      stock: null,
      city: r.ville || null,
      ville: r.ville || null,
      country: r.pays || null,
      category: r.type ? String(r.type) : null,
      listing_type: r.type ? String(r.type) : null,
      image: r.image ? String(r.image) : null,
      in_stock: r.disponible !== false,
      idvendeur: r.idvendeur == null ? null : Number(r.idvendeur),
      href: '/annonce/' + String(r.id),
    }))
    .filter((r) => {
      if (wantedTypes.length > 0 && !wantedTypes.includes(norm(r.listing_type))) return false;
      if (city && !contains(r.city, city)) return false;
      if (query && !matchesQuery([r.name, r.description, r.city, r.category].join(' '), query)) return false;
      if (maxPrice != null && (r.price == null || r.price > maxPrice)) return false;
      if (minPrice != null && (r.price == null || r.price < minPrice)) return false;
      return true;
    });

  const withReservability = wantsReservable
    ? (await annotateCoreAnnonceReservability(
      admin,
      rows.filter((r) => norm(r.listing_type) === 'services'),
      bookingDate,
      bookingTime,
    )).filter((r) => r.reservable === true)
    : rows;

  return {
    rows: withReservability.slice(page.offset, page.offset + page.limit),
    total: withReservability.length,
    limit: page.limit,
    offset: page.offset,
    filters: {
      annonce_type: wantedTypes.length > 0 ? wantedTypes : null,
      reservable: wantsReservable ? true : null,
      date: bookingDate || null,
      time: bookingTime || null,
    },
  };
}

async function searchServices(admin, params) {
  const query = pickString(params, ['query', 'q']);
  const city = pickString(params, ['city', 'ville']);
  const maxPrice = pickNumber(params, ['max_price', 'price_max']);
  const page = pagination(params);

  const { data, error } = await admin
    .from('services')
    .select('id, titre, description, prix, ville, product_image, idvendeur, categorie_id, typeservice, video, owner')
    .order('id', { ascending: true })
    .limit(300);
  if (error) throw new Error(error.message);

  const rows = (data || []).filter((r) => {
    if (city && !contains(r.ville, city)) return false;
    if (query && !matchesQuery([r.titre, r.description, r.ville].join(' '), query)) return false;
    if (maxPrice != null && Number(r.prix == null ? 0 : r.prix) > maxPrice) return false;
    return true;
  });
  return { rows: rows.slice(page.offset, page.offset + page.limit), total: rows.length, limit: page.limit, offset: page.offset };
}

/**
 * Catalogue des services RÉELLEMENT publiés, toutes sources confondues :
 *  - `services` (ancien catalogue),
 *  - `nospartenairesservices` (prestations publiées par les comptes),
 *  - `booking_services` (prestations réservables avec calendrier).
 * Sans cette union, la table `services` étant vide, aucun service ne
 * remontait aux agents.
 */
async function searchServiceCatalog(admin, params) {
  const query = pickString(params, ['query', 'q', 'search']);
  const city = pickString(params, ['city', 'ville']);
  const maxPrice = pickNumber(params, ['max_price', 'price_max']);
  const page = pagination(params);

  const rows = [];

  try {
    const { data: legacy } = await admin
      .from('services')
      .select('id, titre, description, prix, ville, pays, product_image, video, idvendeur, owner, categorie_id, typeservice')
      .order('id', { ascending: true })
      .limit(300);
    (legacy || []).forEach((r) => rows.push({ ...r, service_source: 'services', href: '/service/' + String(r.id) }));
  } catch { /* source optionnelle */ }

  try {
    const { data: nos } = await admin
      .from('nospartenairesservices')
      .select('id, titre, description, detailssup, prix, prix_promo, currency, product_image, media, ville, pays, typeservice, categorie_id, owner, idcommerce, status, duration_minutes, booking_enabled')
      .order('created_at', { ascending: false })
      .limit(300);
    (nos || [])
      .filter((s) => !s.status || String(s.status) === 'active')
      .forEach((r) => {
        const promo = r.prix_promo != null && Number(r.prix_promo) > 0 ? Number(r.prix_promo) : null;
        rows.push({
          id: r.id,
          titre: r.titre,
          description: r.description || r.detailssup,
          prix: promo != null ? promo : r.prix,
          currency: r.currency || null,
          ville: r.ville,
          pays: r.pays,
          product_image: r.product_image,
          media: r.media,
          video: null,
          typeservice: r.typeservice,
          categorie_id: r.categorie_id,
          duration: r.duration_minutes == null ? null : Number(r.duration_minutes),
          booking_enabled: r.booking_enabled === true,
          owner: r.owner || r.idcommerce,
          idvendeur: r.idcommerce || r.owner,
          service_source: 'nos',
          href: '/service/' + String(r.id),
        });
      });
  } catch { /* source optionnelle */ }

  try {
    const { data: bookings } = await admin
      .from('booking_services')
      .select('id, service_name, description, duration, price, currency, location, image, owner, statut')
      .eq('statut', 1)
      .limit(300);
    (bookings || []).forEach((r) => {
      rows.push({
        id: r.id,
        titre: r.service_name,
        description: r.description,
        prix: r.price,
        currency: r.currency || null,
        ville: r.location,
        pays: null,
        product_image: r.image,
        media: null,
        video: null,
        duration: r.duration == null ? null : Number(r.duration),
        booking_enabled: true,
        owner: r.owner,
        idvendeur: r.owner,
        service_source: 'booking',
        href: '/booking/' + String(r.id),
      });
    });
  } catch { /* source optionnelle */ }

  const filtered = rows.filter((r) => {
    if (city && !contains(r.ville, city)) return false;
    if (query && !matchesQuery([r.titre, r.description, r.ville, r.typeservice].join(' '), query)) return false;
    if (maxPrice != null && Number(r.prix == null ? 0 : r.prix) > maxPrice) return false;
    return true;
  });
  return { rows: filtered.slice(page.offset, page.offset + page.limit), total: filtered.length, limit: page.limit, offset: page.offset };
}

async function searchResourceProfiles(admin, type, params) {
  const query = pickString(params, ['query', 'q']);
  const city = pickString(params, ['city', 'ville', 'destination']);
  const maxPrice = pickNumber(params, ['max_price', 'price_max']);
  const page = pagination(params);

  const { data, error } = await admin
    .from('core_resource_profiles')
    .select('id, resource_type, name, description, city, region, country, address, latitude, longitude, phone, cuisine, languages, vehicle_type, price, currency, capacity, slot_minutes, cover_image')
    .eq('resource_type', type)
    .eq('published', true)
    .order('id', { ascending: true })
    .limit(300);
  if (error) throw new Error(error.message);

  const rows = (data || []).filter((r) => {
    if (city && !contains(r.city, city)) return false;
    if (query && !matchesQuery([r.name, r.description, r.city, r.cuisine].join(' '), query)) return false;
    if (maxPrice != null && Number(r.price == null ? 0 : r.price) > maxPrice) return false;
    return true;
  });
  return { rows: rows.slice(page.offset, page.offset + page.limit), total: rows.length, limit: page.limit, offset: page.offset };
}

async function searchEvents(admin, params) {
  const query = pickString(params, ['query', 'q']);
  const city = pickString(params, ['city', 'ville', 'location']);
  const dateFrom = pickString(params, ['date_from', 'date', 'from']);
  const page = pagination(params);

  let request = admin
    .from('events')
    .select('id, title, description, start_datetime, end_datetime, capacity, price, currency, location, status, registration_open, cover_image, images, videos, id_user')
    .order('start_datetime', { ascending: true })
    .limit(300);
  if (dateFrom && isDate(dateFrom)) request = request.gte('start_datetime', dateFrom);

  const { data, error } = await request;
  if (error) throw new Error(error.message);

  const rows = (data || []).filter((r) => {
    if (city && !contains(r.location, city)) return false;
    if (query && !matchesQuery([r.title, r.description, r.location].join(' '), query)) return false;
    return true;
  });
  return { rows: rows.slice(page.offset, page.offset + page.limit), total: rows.length, limit: page.limit, offset: page.offset };
}

async function nearby(admin, params) {
  const lat = pickNumber(params, ['latitude', 'lat']);
  const lon = pickNumber(params, ['longitude', 'lon', 'lng']);
  if (lat == null || lon == null) return { error: 'latitude et longitude sont requis.' };
  const radius = pickNumber(params, ['radius_km', 'radius']);
  const radiusKm = radius == null ? 10 : radius;
  const type = pickString(params, ['type']);
  const page = pagination(params);

  const results = [];
  if (!type || type === 'accommodation') {
    const rows = await fetchAccommodations(admin);
    rows.forEach((r) => {
      if (r.latitude == null || r.longitude == null) return;
      const d = distanceKm(lat, lon, r.latitude, r.longitude);
      if (d <= radiusKm) results.push({ type: 'accommodation', distance_km: round2(d), ...r });
    });
  }
  const types = type && type !== 'accommodation' ? [type] : ['restaurant', 'guide', 'transport'];
  const { data: profiles } = await admin
    .from('core_resource_profiles')
    .select('id, resource_type, name, city, price, currency, latitude, longitude, cover_image, capacity')
    .eq('published', true)
    .in('resource_type', types)
    .not('latitude', 'is', null)
    .not('longitude', 'is', null)
    .limit(300);
  (profiles || []).forEach((r) => {
    const d = distanceKm(lat, lon, Number(r.latitude), Number(r.longitude));
    if (d <= radiusKm) results.push({ type: String(r.resource_type), distance_km: round2(d), ...r });
  });

  results.sort((a, b) => Number(a.distance_km) - Number(b.distance_km));
  return { rows: results.slice(0, page.limit), total: results.length, radius_km: radiusKm };
}

/* ---------------------------------------------------------------
   COUCHE MEDIA UNIFIEE — toutes les ressources Zifek

   Chaque media provient d une colonne ou d une table qui existe
   reellement dans le schema Zifek :
     - hebergement_properties.cover_image + hebergement_media
     - product_items.media + product_items.videos
     - services.product_image + services.video
     - core_business_profiles (logo, cover, photos, videos)
     - core_resource_profiles.cover_image + metadata
     - annonce.image/video + annonces_images
     - events.cover_image + events.images + events.videos
       (colonnes ajoutees reellement ; une valeur vide reste vide)

   Une ressource sans media renvoie null / [] et une note explicite.
---------------------------------------------------------------- */

const RESOURCE_TYPES = [
  'product', 'service', 'accommodation', 'event', 'business',
  'restaurant', 'guide', 'transport', 'activity', 'annonce',
];

const TYPE_ALIASES: Record<string, string> = {
  product: 'product', products: 'product', produit: 'product', produits: 'product',
  service: 'service', services: 'service',
  accommodation: 'accommodation', accommodations: 'accommodation',
  hebergement: 'accommodation', hebergements: 'accommodation', lodging: 'accommodation', hotel: 'accommodation',
  event: 'event', events: 'event', evenement: 'event', evenements: 'event',
  business: 'business', businesses: 'business', commerce: 'business', commerces: 'business', etablissement: 'business',
  restaurant: 'restaurant', restaurants: 'restaurant',
  guide: 'guide', guides: 'guide',
  transport: 'transport', transports: 'transport',
  activity: 'activity', activities: 'activity', activite: 'activity', activites: 'activity',
  annonce: 'annonce', annonces: 'annonce',
};

const DETAIL_PATH: Record<string, string> = {
  product: '/produit/',
  service: '/service/',
  accommodation: '/hebergement/',
  event: '/events/',
  annonce: '/annonce/',
};

function normalizeResourceType(raw: unknown): string {
  const key = norm(raw).replace(/[^a-z_]/g, '');
  return TYPE_ALIASES[key] || '';
}

function asUrl(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'string') {
    const t = value.trim();
    return t ? t : null;
  }
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    return asUrl(rec.url ?? rec.src ?? rec.path ?? rec.href ?? rec.file ?? null);
  }
  return null;
}

interface RawMedia {
  url: string;
  type: 'image' | 'video';
  title: string | null;
  thumbnail: string | null;
  caption: string | null;
  sort: number;
}

const MEDIA_CONTAINER_KEYS = ['images', 'image', 'photos', 'photo', 'gallery', 'galerie', 'videos', 'video', 'media', 'medias', 'items', 'files', 'pictures'];

function collectRaw(value: unknown, kind: 'image' | 'video', out: RawMedia[]): void {
  if (value == null) return;
  if (typeof value === 'string') {
    const t = value.trim();
    if (!t) return;
    // Certaines colonnes jsonb stockent une chaine contenant du JSON ("[]").
    if (t.startsWith('[') || t.startsWith('{')) {
      try {
        collectRaw(JSON.parse(t), kind, out);
        return;
      } catch {
        return;
      }
    }
    const url = asUrl(t);
    if (url) out.push({ url, type: kind, title: null, thumbnail: null, caption: null, sort: out.length });
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((v) => collectRaw(v, kind, out));
    return;
  }
  if (typeof value === 'object') {
    const rec = value as Record<string, unknown>;
    const declared = String(rec.type || rec.kind || rec.media_type || rec.mime_type || '').toLowerCase();
    const itemKind: 'image' | 'video' = declared.includes('video')
      ? 'video'
      : (declared.includes('image') || declared.includes('photo'))
        ? 'image'
        : kind;
    const url = asUrl(rec.url ?? rec.src ?? rec.path ?? rec.href ?? rec.file ?? null);
    if (url) {
      out.push({
        url,
        type: itemKind,
        title: str(rec.title) || str(rec.name) || null,
        thumbnail: asUrl(rec.thumbnail_url ?? rec.thumbnail ?? rec.poster ?? rec.preview ?? rec.cover ?? null),
        caption: str(rec.caption) || str(rec.alt) || str(rec.description) || null,
        sort: num(rec.sort_order) != null ? Number(num(rec.sort_order)) : out.length,
      });
      return;
    }
    Object.entries(rec).forEach(([k, v]) => {
      if (!MEDIA_CONTAINER_KEYS.includes(k.toLowerCase())) return;
      const childKind: 'image' | 'video' = k.toLowerCase().includes('video') ? 'video' : kind;
      collectRaw(v, childKind, out);
    });
  }
}

function mediaItem(m: RawMedia, index: number, source: string) {
  const isVideo = m.type === 'video';
  return {
    id: source + '-' + String(m.sort != null ? m.sort : index) + '-' + String(index),
    url: m.url,
    thumbnail_url: m.thumbnail || (isVideo ? null : m.url),
    alt: m.caption || m.title || null,
    caption: m.caption || null,
    title: m.title || null,
    type: m.type,
    mime_type: isVideo ? null : null,
    duration_seconds: null,
    sort_order: m.sort != null ? m.sort : index,
    source,
  };
}

function dedupeRaw(raw: RawMedia[]): RawMedia[] {
  const seen = new Set<string>();
  return raw.filter((m) => {
    const key = m.type + '|' + m.url;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function emptySummary() {
  return { cover: null as string | null, image_count: 0, video_count: 0, preview: [] as string[], source: null as string | null };
}

function summaryOf(raw: RawMedia[], cover: string | null, source: string) {
  const list = dedupeRaw(raw);
  const images = list.filter((m) => m.type === 'image');
  const videos = list.filter((m) => m.type === 'video');
  const coverUrl = cover || (images[0] ? images[0].url : (videos[0] ? (videos[0].thumbnail || null) : null));
  return {
    cover: coverUrl,
    image_count: images.length,
    video_count: videos.length,
    preview: images.slice(0, 3).map((m) => m.url),
    source,
  };
}

function clampLimit(value: number | null, fallback: number, max: number): number {
  if (value == null || !Number.isFinite(value)) return fallback;
  return Math.min(Math.max(Math.trunc(value), 1), max);
}

/** Assemble la reponse media normalisee (couverture, galerie paginee, videos). */
function buildMediaBundle(opts: {
  type: string;
  id: number | null;
  title: string;
  raw: RawMedia[];
  cover: string | null;
  source: string;
  href: string | null;
  note: string | null;
  params: URLSearchParams;
  extra?: Record<string, unknown>;
}) {
  const images = dedupeRaw(opts.raw).filter((m) => m.type === 'image').map((m, i) => mediaItem(m, i, opts.source));
  const videos = dedupeRaw(opts.raw).filter((m) => m.type === 'video').map((m, i) => mediaItem(m, i, opts.source));

  const flag = (name: string, fallback: boolean): boolean => {
    const raw = str(opts.params.get(name)).toLowerCase();
    if (!raw) return fallback;
    return !['0', 'false', 'no', 'non'].includes(raw);
  };
  const includeImages = flag('include_images', true);
  const includeVideos = flag('include_videos', true);
  const includeCover = flag('include_cover', true);
  const kindFilter = str(opts.params.get('kind') || opts.params.get('media_type')).toLowerCase();

  const limit = clampLimit(num(opts.params.get('limit')), 50, 200);
  const pageParam = num(opts.params.get('page'));
  const offset = Math.max(num(opts.params.get('offset')) ?? (pageParam != null ? pageParam * limit : 0), 0) || 0;

  const wantImages = includeImages && (!kindFilter || kindFilter.includes('image') || kindFilter.includes('photo'));
  const wantVideos = includeVideos && (!kindFilter || kindFilter.includes('video'));

  const pagedImages = wantImages ? images.slice(offset, offset + limit) : [];
  const pagedVideos = wantVideos ? videos.slice(offset, offset + limit) : [];

  const coverUrl = includeCover
    ? (opts.cover || (images[0] ? images[0].url : (videos[0] ? (videos[0].thumbnail || null) : null)))
    : null;

  const coverObject = coverUrl
    ? {
      id: 'cover-' + String(opts.id ?? 'x'),
      url: coverUrl,
      thumbnail_url: coverUrl,
      alt: opts.title || null,
      type: 'image' as const,
      source: opts.source,
    }
    : null;

  const hasMoreImages = wantImages && offset + pagedImages.length < images.length;
  const hasMoreVideos = wantVideos && offset + pagedVideos.length < videos.length;

  return {
    resource_type: opts.type,
    resource_id: opts.id,
    title: opts.title || null,
    cover_image: coverUrl,
    media: {
      cover: coverObject,
      images: pagedImages,
      videos: pagedVideos,
      image_count: images.length,
      video_count: videos.length,
    },
    gallery: {
      page: Math.floor(offset / limit),
      limit,
      offset,
      returned_images: pagedImages.length,
      returned_videos: pagedVideos.length,
      total_images: images.length,
      total_videos: videos.length,
      has_more: hasMoreImages || hasMoreVideos,
      next_offset: hasMoreImages || hasMoreVideos ? offset + limit : null,
    },
    zifek_url: opts.href,
    source: opts.source,
    note: opts.note,
    ...(opts.extra || {}),
  };
}

/* ── Chargement des medias par type (sources reelles uniquement) ── */

interface MediaSource {
  title: string;
  raw: RawMedia[];
  cover: string | null;
  source: string;
  href: string | null;
  note: string | null;
  record: Record<string, unknown> | null;
}

async function productMediaSource(admin: any, id: number): Promise<MediaSource | null> {
  const { data } = await admin
    .from('product_items')
    .select('id, name, description, price, currency, stock, media, videos, status, ville, pays, idcommerce, owner, discount_enabled, discount_price, product_type, category_id')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const raw: RawMedia[] = [];
  collectRaw(data.media, 'image', raw);
  collectRaw(data.videos, 'video', raw);
  const firstImage = raw.find((m) => m.type === 'image');
  return {
    title: String(data.name || 'Produit'),
    raw,
    cover: firstImage ? firstImage.url : null,
    source: 'product_items.media + product_items.videos',
    href: '/produit/' + String(id),
    note: null,
    record: data as Record<string, unknown>,
  };
}

async function accommodationMediaSource(admin: any, id: number): Promise<MediaSource | null> {
  const { data } = await admin
    .from('hebergement_properties')
    .select('id, name, description, type, city, region, country, address, capacity, price, currency, cover_image, published, booking_mode, latitude, longitude, merchant_id')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;

  const raw: RawMedia[] = [];
  if (data.cover_image) collectRaw(data.cover_image, 'image', raw);

  const { data: rows } = await admin
    .from('hebergement_media')
    .select('id, url, type, caption, sort_order, is_cover, unit_id')
    .eq('property_id', id)
    .order('sort_order', { ascending: true });
  const gallery = (rows || []) as Record<string, unknown>[];

  const { data: units } = await admin
    .from('hebergement_units')
    .select('id, name, capacity, price, status, published')
    .eq('property_id', id);
  const unitIds = ((units || []) as Record<string, unknown>[]).map((u) => Number(u.id)).filter((n) => Number.isFinite(n));
  let unitGallery: Record<string, unknown>[] = [];
  if (unitIds.length > 0) {
    const { data: unitMedia } = await admin
      .from('hebergement_media')
      .select('id, url, type, caption, sort_order, is_cover, unit_id')
      .in('unit_id', unitIds)
      .order('sort_order', { ascending: true });
    unitGallery = (unitMedia || []) as Record<string, unknown>[];
  }

  [...gallery, ...unitGallery].forEach((row) => {
    const url = asUrl(row.url);
    if (!url) return;
    const declared = String(row.type || '').toLowerCase();
    raw.push({
      url,
      type: declared.includes('video') ? 'video' : 'image',
      title: null,
      thumbnail: null,
      caption: str(row.caption) || null,
      sort: num(row.sort_order) != null ? Number(num(row.sort_order)) : raw.length,
    });
  });

  const explicitCover = gallery.find((r) => r.is_cover === true);
  const cover = data.cover_image ? String(data.cover_image) : (explicitCover ? asUrl(explicitCover.url) : null);
  const unitLabel = unitIds.length > 0 ? ' Chambres : ' + unitIds.length + '.' : ' Aucune chambre enregistree.';

  return {
    title: String(data.name || 'Hebergement'),
    raw,
    cover,
    source: 'hebergement_properties.cover_image + hebergement_media',
    href: '/hebergement/' + String(id),
    note: (gallery.length + unitGallery.length > 0 ? null : 'Aucun media enregistre pour cet hebergement.') || null,
    record: { ...(data as Record<string, unknown>), units: units || [], media_note: unitLabel },
  };
}

async function serviceMediaSource(admin: any, id: number): Promise<MediaSource | null> {
  const { data } = await admin
    .from('services')
    .select('id, titre, description, detailssup, product_image, video, prix, ville, pays, idvendeur, categorie_id, slug, typeservice, created_at')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const raw: RawMedia[] = [];
  if (data.product_image) collectRaw(data.product_image, 'image', raw);
  if (data.video) collectRaw(data.video, 'video', raw);
  const firstImage = raw.find((m) => m.type === 'image');
  return {
    title: String(data.titre || 'Service'),
    raw,
    cover: firstImage ? firstImage.url : null,
    source: 'services.product_image + services.video',
    href: '/service/' + String(id),
    note: raw.length === 0 ? 'Ce service n a aucune image ni video enregistree.' : 'Le schema services stocke une image principale et une video : la galerie complete n existe pas pour ce type.',
    record: data as Record<string, unknown>,
  };
}

async function nosServiceMediaSource(admin: any, id: number): Promise<MediaSource | null> {
  const { data } = await admin
    .from('nospartenairesservices')
    .select('id, titre, description, detailssup, product_image, media, prix, prix_promo, currency, ville, pays, owner, idcommerce, typeservice, categorie_id')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const raw: RawMedia[] = [];
  if (data.product_image) collectRaw(data.product_image, 'image', raw);
  collectRaw(data.media, 'image', raw);
  const firstImage = raw.find((m) => m.type === 'image');
  return {
    title: String(data.titre || 'Service'),
    raw,
    cover: firstImage ? firstImage.url : null,
    source: 'nospartenairesservices.product_image + media',
    href: '/service/' + String(id),
    note: raw.length === 0 ? 'Ce service n a aucune image enregistree.' : null,
    record: data as Record<string, unknown>,
  };
}

async function bookingServiceMediaSource(admin: any, id: number): Promise<MediaSource | null> {
  const { data } = await admin
    .from('booking_services')
    .select('id, service_name, description, duration, price, currency, location, image, owner, statut')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const raw: RawMedia[] = [];
  if (data.image) collectRaw(data.image, 'image', raw);
  return {
    title: String(data.service_name || 'Service'),
    raw,
    cover: data.image ? String(data.image) : null,
    source: 'booking_services.image',
    href: '/booking/' + String(id),
    note: raw.length === 0 ? 'Ce service reservable n a aucune image enregistree.' : null,
    record: data as Record<string, unknown>,
  };
}

async function businessMediaSource(admin: any, id: number): Promise<MediaSource | null> {
  const { data } = await admin
    .from('core_business_profiles')
    .select('id, name, slug, logo, cover, description, short_description, category, city, country, address, phone, website, hours, services, products, photos, videos, is_public, rating, review_count')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const raw: RawMedia[] = [];
  if (data.logo) collectRaw(data.logo, 'image', raw);
  if (data.cover) collectRaw(data.cover, 'image', raw);
  collectRaw(data.photos, 'image', raw);
  collectRaw(data.videos, 'video', raw);
  return {
    title: String(data.name || 'Commerce'),
    raw,
    cover: data.cover ? String(data.cover) : (data.logo ? String(data.logo) : null),
    source: 'core_business_profiles (logo, cover, photos, videos)',
    href: null,
    note: 'La vitrine marchande est servie par le domaine du tenant ; la fiche publique n a pas de route globale.',
    record: data as Record<string, unknown>,
  };
}

async function resourceProfileMediaSource(admin: any, type: string, id: number): Promise<MediaSource | null> {
  const { data } = await admin
    .from('core_resource_profiles')
    .select('id, resource_type, name, description, city, region, country, address, latitude, longitude, phone, cuisine, languages, vehicle_type, price, currency, capacity, slot_minutes, published, cover_image, metadata')
    .eq('id', id)
    .eq('resource_type', type)
    .maybeSingle();
  if (!data) return null;
  const raw: RawMedia[] = [];
  if (data.cover_image) collectRaw(data.cover_image, 'image', raw);
  collectRaw(data.metadata, 'image', raw);
  return {
    title: String(data.name || type + ' ' + String(id)),
    raw,
    cover: data.cover_image ? String(data.cover_image) : null,
    source: 'core_resource_profiles.cover_image + core_resource_profiles.metadata',
    href: null,
    note: 'Ce type de ressource n a pas de page publique dediee : les medias proviennent de la fiche Core.',
    record: data as Record<string, unknown>,
  };
}

async function eventMediaSource(admin: any, id: number): Promise<MediaSource | null> {
  const { data } = await admin
    .from('events')
    .select('id, title, description, start_datetime, end_datetime, capacity, price, currency, location, status, registration_open, id_user, cover_image, images, videos')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const raw: RawMedia[] = [];
  if (data.cover_image) collectRaw(data.cover_image, 'image', raw);
  collectRaw(data.images, 'image', raw);
  collectRaw(data.videos, 'video', raw);
  const firstImage = raw.find((m) => m.type === 'image');
  return {
    title: String(data.title || 'Evenement'),
    raw,
    cover: data.cover_image ? String(data.cover_image) : (firstImage ? firstImage.url : null),
    source: 'events.cover_image + events.images + events.videos',
    href: '/events/' + String(id),
    note: raw.length === 0
      ? 'Cet evenement n a aucune affiche, aucune photo et aucune video enregistree : les colonnes existent, la valeur est simplement vide.'
      : null,
    record: data as Record<string, unknown>,
  };
}

async function annonceMediaSource(admin: any, id: number): Promise<MediaSource | null> {
  const { data } = await admin
    .from('annonce')
    .select('id, titre, type, description, prix, ville, pays, image, video, disponible, is_boost, idvendeur')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const raw: RawMedia[] = [];
  if (data.image) collectRaw(data.image, 'image', raw);
  if (data.video) collectRaw(data.video, 'video', raw);
  const { data: extra } = await admin
    .from('annonces_images')
    .select('id, image')
    .eq('idannonce', id);
  ((extra || []) as Record<string, unknown>[]).forEach((row) => {
    const url = asUrl(row.image);
    if (url) raw.push({ url, type: 'image', title: null, thumbnail: null, caption: null, sort: raw.length });
  });
  return {
    title: String(data.titre || 'Annonce'),
    raw,
    cover: data.image ? String(data.image) : null,
    source: 'annonce.image/video + annonces_images',
    href: '/annonce/' + String(id),
    note: null,
    record: data as Record<string, unknown>,
  };
}

async function loadMediaSource(admin: any, type: string, id: number, serviceSource?: string): Promise<MediaSource | null> {
  if (type === 'product') return productMediaSource(admin, id);
  if (type === 'accommodation') return accommodationMediaSource(admin, id);
  if (type === 'service') {
    if (serviceSource === 'nos') return nosServiceMediaSource(admin, id);
    if (serviceSource === 'booking') return bookingServiceMediaSource(admin, id);
    const legacy = await serviceMediaSource(admin, id);
    if (legacy) return legacy;
    const nos = await nosServiceMediaSource(admin, id);
    if (nos) return nos;
    return bookingServiceMediaSource(admin, id);
  }
  if (type === 'business') return businessMediaSource(admin, id);
  if (type === 'event') return eventMediaSource(admin, id);
  if (type === 'annonce') return annonceMediaSource(admin, id);
  if (['restaurant', 'guide', 'transport', 'activity'].includes(type)) return resourceProfileMediaSource(admin, type, id);
  return null;
}

/* ── Resume media pour les listes (une reponse par type, pas par ligne) ── */

async function summaryMap(admin: any, type: string, ids: number[]): Promise<Map<number, ReturnType<typeof emptySummary>>> {
  const map = new Map<number, ReturnType<typeof emptySummary>>();
  if (ids.length === 0) return map;

  if (type === 'product') {
    const { data } = await admin.from('product_items').select('id, media, videos').in('id', ids);
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: RawMedia[] = [];
      collectRaw(row.media, 'image', raw);
      collectRaw(row.videos, 'video', raw);
      map.set(Number(row.id), summaryOf(raw, null, 'product_items.media + product_items.videos'));
    });
    return map;
  }

  if (type === 'accommodation') {
    const { data: props } = await admin.from('hebergement_properties').select('id, cover_image').in('id', ids);
    const covers = new Map<number, string>();
    ((props || []) as Record<string, unknown>[]).forEach((p) => {
      if (p.cover_image) covers.set(Number(p.id), String(p.cover_image));
    });
    const { data: rows } = await admin
      .from('hebergement_media')
      .select('property_id, url, type, sort_order, is_cover')
      .in('property_id', ids)
      .order('sort_order', { ascending: true });
    const grouped = new Map<number, RawMedia[]>();
    ((rows || []) as Record<string, unknown>[]).forEach((row) => {
      const pid = Number(row.property_id);
      const url = asUrl(row.url);
      if (!url || !Number.isFinite(pid)) return;
      const list = grouped.get(pid) || [];
      list.push({
        url,
        type: String(row.type || '').toLowerCase().includes('video') ? 'video' : 'image',
        title: null,
        thumbnail: null,
        caption: null,
        sort: list.length,
      });
      grouped.set(pid, list);
    });
    ids.forEach((id) => {
      map.set(id, summaryOf(grouped.get(id) || [], covers.get(id) || null, 'hebergement_media'));
    });
    return map;
  }

  if (type === 'service') {
    const { data } = await admin.from('services').select('id, product_image, video').in('id', ids);
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: RawMedia[] = [];
      if (row.product_image) collectRaw(row.product_image, 'image', raw);
      if (row.video) collectRaw(row.video, 'video', raw);
      map.set(Number(row.id), summaryOf(raw, null, 'services.product_image + services.video'));
    });
    // Prestations publiées dans nospartenairesservices (source réelle).
    try {
      const { data: nos } = await admin.from('nospartenairesservices').select('id, product_image, media').in('id', ids);
      ((nos || []) as Record<string, unknown>[]).forEach((row) => {
        if (map.has(Number(row.id))) return;
        const raw: RawMedia[] = [];
        if (row.product_image) collectRaw(row.product_image, 'image', raw);
        collectRaw(row.media, 'image', raw);
        map.set(Number(row.id), summaryOf(raw, null, 'nospartenairesservices.product_image + media'));
      });
    } catch { /* source optionnelle */ }
    // Prestations réservables (calendrier).
    try {
      const { data: bk } = await admin.from('booking_services').select('id, image').in('id', ids);
      ((bk || []) as Record<string, unknown>[]).forEach((row) => {
        if (map.has(Number(row.id))) return;
        const raw: RawMedia[] = [];
        if (row.image) collectRaw(row.image, 'image', raw);
        map.set(Number(row.id), summaryOf(raw, null, 'booking_services.image'));
      });
    } catch { /* source optionnelle */ }
    ids.forEach((id) => { if (!map.has(id)) map.set(id, emptySummary()); });
    return map;
  }

  if (type === 'business') {
    const { data } = await admin.from('core_business_profiles').select('id, logo, cover, photos, videos').in('id', ids);
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: RawMedia[] = [];
      if (row.logo) collectRaw(row.logo, 'image', raw);
      if (row.cover) collectRaw(row.cover, 'image', raw);
      collectRaw(row.photos, 'image', raw);
      collectRaw(row.videos, 'video', raw);
      map.set(Number(row.id), summaryOf(raw, row.cover ? String(row.cover) : null, 'core_business_profiles'));
    });
    return map;
  }

  if (['restaurant', 'guide', 'transport', 'activity'].includes(type)) {
    const { data } = await admin.from('core_resource_profiles').select('id, cover_image, metadata').in('id', ids).eq('resource_type', type);
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: RawMedia[] = [];
      if (row.cover_image) collectRaw(row.cover_image, 'image', raw);
      collectRaw(row.metadata, 'image', raw);
      map.set(Number(row.id), summaryOf(raw, row.cover_image ? String(row.cover_image) : null, 'core_resource_profiles'));
    });
    return map;
  }

  if (type === 'event') {
    const { data } = await admin.from('events').select('id, cover_image, images, videos').in('id', ids);
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: RawMedia[] = [];
      if (row.cover_image) collectRaw(row.cover_image, 'image', raw);
      collectRaw(row.images, 'image', raw);
      collectRaw(row.videos, 'video', raw);
      map.set(Number(row.id), summaryOf(
        raw,
        row.cover_image ? String(row.cover_image) : null,
        'events.cover_image + events.images + events.videos',
      ));
    });
    ids.forEach((id) => {
      if (!map.has(id)) map.set(id, emptySummary());
    });
    return map;
  }

  if (type === 'annonce') {
    const { data } = await admin.from('annonce').select('id, image, video').in('id', ids);
    const grouped = new Map<number, RawMedia[]>();
    ((data || []) as Record<string, unknown>[]).forEach((row) => {
      const raw: RawMedia[] = [];
      if (row.image) collectRaw(row.image, 'image', raw);
      if (row.video) collectRaw(row.video, 'video', raw);
      grouped.set(Number(row.id), raw);
    });
    try {
      const { data: extra } = await admin.from('annonces_images').select('idannonce, image').in('idannonce', ids);
      ((extra || []) as Record<string, unknown>[]).forEach((row) => {
        const url = asUrl(row.image);
        if (!url) return;
        const list = grouped.get(Number(row.idannonce)) || [];
        list.push({ url, type: 'image', title: null, thumbnail: null, caption: null, sort: list.length });
        grouped.set(Number(row.idannonce), list);
      });
    } catch { /* table de galerie optionnelle */ }
    ids.forEach((id) => {
      map.set(id, summaryOf(grouped.get(id) || [], null, 'annonce.image/video + annonces_images'));
    });
    return map;
  }

  ids.forEach((id) => map.set(id, emptySummary()));
  return map;
}

interface ListResult { rows: Record<string, unknown>[]; total: number; limit: number; offset: number }

async function withMedia(admin: any, type: string, result: ListResult): Promise<ListResult> {
  const rows = result.rows || [];
  if (rows.length === 0) return result;
  const ids = rows.map((r) => Number(r.id)).filter((n) => Number.isFinite(n));
  const summaries = await summaryMap(admin, type, ids);
  return {
    ...result,
    rows: rows.map((r) => ({ ...r, media: summaries.get(Number(r.id)) || emptySummary() })),
  };
}

/**
 * Enrichissement complet d une liste : medias reels + identite du vendeur
 * (identifiant, nom, contact, site) + lien vers le site qui vend.
 * Chaque requete de l API porte donc le produit ET son vendeur.
 */
async function withMediaAndSeller(admin: any, type: string, result: ListResult): Promise<ListResult> {
  const withMediaResult = await withMedia(admin, type, result);
  const rows = withMediaResult.rows || [];
  if (rows.length === 0) return withMediaResult;

  const ownerIds = rows.map((row) => cardOwnerId(row));
  const [origins, profiles] = await Promise.all([
    sellerOriginMap(admin, ownerIds),
    sellerProfileMap(admin, ownerIds),
  ]);

  return {
    ...withMediaResult,
    rows: rows.map((row) => {
      const ownerId = cardOwnerId(row);
      const profile = ownerId != null ? profiles.get(ownerId) || null : null;
      const sellerOrigin = ownerId != null ? origins.get(ownerId) || null : null;
      // Un commerce est lui-meme son propre vendeur : on n invente rien,
      // on reprend les champs reellement presents sur la fiche.
      const fallback = type === 'business'
        ? {
          seller_id: Number(row.id),
          name: row.name ? String(row.name) : null,
          email: null,
          phone: row.phone ? String(row.phone) : null,
          city: row.city ? String(row.city) : null,
          website_slug: row.slug ? String(row.slug) : null,
          site_origin: sellerOrigin,
          shop_url: sellerOrigin,
        }
        : null;
      const seller = profile || fallback;
      return {
        ...row,
        seller,
        seller_id: ownerId != null ? ownerId : fallback ? Number(row.id) : null,
        seller_name: seller ? seller.name : null,
        seller_site: sellerOrigin,
      };
    }),
  };
}

/* ── Recherche unifiee toutes ressources ── */

/**
 * Identifiant du proprietaire d une ressource (utilisateur OU commerce).
 * Sert a retrouver le site qui vend reellement la ressource.
 */
function cardOwnerId(row: Record<string, unknown>): number | null {
  const candidates = [row.owner, row.idcommerce, row.idvendeur, row.merchant_id, row.id_user, row.owner_id];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function resourceCard(
  type: string,
  row: Record<string, unknown>,
  origin: string,
  sellerOrigins?: Map<number, string>,
  sellerProfiles?: Map<number, Record<string, unknown>>,
) {
  const id = Number(row.id);
  const media = (row.media && typeof row.media === 'object' ? row.media : emptySummary()) as ReturnType<typeof emptySummary>;
  const title = String(row.name || row.title || row.titre || type + ' ' + String(id));
  const price = num(row.price ?? row.prix);
  const path = DETAIL_PATH[type];
  const ownerId = cardOwnerId(row);
  const sellerOrigin = ownerId != null && sellerOrigins ? sellerOrigins.get(ownerId) || '' : '';
  const sellerProfile = ownerId != null && sellerProfiles ? sellerProfiles.get(ownerId) || null : null;
  const base = sellerOrigin || origin;
  const explicit = row.href ? String(row.href) : null;
  const href = explicit
    ? (/^https?:/i.test(explicit) ? explicit : base + explicit)
    : (path ? base + path + String(id) : null);
  return {
    resource_type: type,
    resource_id: Number.isFinite(id) ? id : null,
    title,
    description: row.description ? String(row.description) : (row.detailssup ? String(row.detailssup) : null),
    category: row.category ? String(row.category) : (row.type ? String(row.type) : (row.categorieservices ? String(row.categorieservices) : null)),
    city: row.city ? String(row.city) : (row.ville ? String(row.ville) : (row.location ? String(row.location) : null)),
    price: price == null ? null : Number(price),
    currency: row.currency ? String(row.currency) : null,
    capacity: num(row.capacity),
    cover_image: media.cover,
    media: {
      cover: media.cover,
      image_count: media.image_count,
      video_count: media.video_count,
      preview: media.preview,
      source: media.source,
    },
    zifek_url: href,
    seller: sellerProfile,
    seller_id: ownerId,
    seller_name: sellerProfile ? sellerProfile.name : null,
    seller_site: sellerOrigin || null,
    service_source: row.service_source ? String(row.service_source) : null,
    availability_checked: false,
    ...(row.reservable === true
      ? { reservable: true, booking_service_id: row.booking_service_id == null ? null : Number(row.booking_service_id) }
      : {}),
  };
}

async function unifiedResourceSearch(admin: any, params: URLSearchParams, origin: string) {
  const rawTypes = str(params.get('type') || params.get('resource_type') || params.get('types'));
  const requested = rawTypes
    ? rawTypes.split(',').map((t) => normalizeResourceType(t)).filter(Boolean)
    : ['product', 'service', 'accommodation', 'event', 'business', 'restaurant', 'guide', 'transport', 'annonce'];
  const limit = clampLimit(num(params.get('limit')), 12, 50);
  const offset = Math.max(num(params.get('offset')) ?? 0, 0) || 0;
  // Le filtre « type » sert au routage : il ne doit pas etre transmis comme categorie.
  const searchParams = new URLSearchParams(params);
  ['type', 'types', 'resource_type', 'route', 'resource', 'endpoint', 'path'].forEach((k) => searchParams.delete(k));

  const cards: Record<string, unknown>[] = [];
  const perType: Record<string, number> = {};

  for (const type of requested) {
    let result: ListResult | null = null;
    try {
      if (type === 'product') {
        const r = await searchProducts(admin, searchParams);
        result = { rows: r.rows, total: r.total, limit: r.limit, offset: r.offset };
      } else if (type === 'service') {
        const r = await searchServiceCatalog(admin, searchParams);
        result = { rows: r.rows, total: r.total, limit: r.limit, offset: r.offset };
      } else if (type === 'accommodation') {
        const r = await searchAccommodations(admin, searchParams);
        result = { rows: r.accommodations, total: r.meta.total, limit: r.meta.limit, offset: r.meta.offset };
      } else if (type === 'event') {
        const r = await searchEvents(admin, searchParams);
        result = { rows: r.rows, total: r.total, limit: r.limit, offset: r.offset };
      } else if (type === 'business') {
        const r = await searchBusinesses(admin, searchParams);
        result = { rows: r.rows, total: r.total, limit: r.limit, offset: r.offset };
      } else if (['restaurant', 'guide', 'transport', 'activity'].includes(type)) {
        const r = await searchResourceProfiles(admin, type, searchParams);
        result = { rows: r.rows, total: r.total, limit: r.limit, offset: r.offset };
      } else if (type === 'annonce') {
        const r = await searchAnnonces(admin, searchParams);
        result = { rows: r.rows, total: r.total, limit: r.limit, offset: r.offset };
      }
    } catch {
      result = null;
    }
    if (!result) continue;
    perType[type] = result.total;
    const enriched = await withMedia(admin, type, result);
    // Chaque lien pointe vers le site qui vend reellement la ressource, et
    // chaque carte porte l identite de son vendeur.
    const ownerIds = enriched.rows.map((row) => cardOwnerId(row));
    const [origins, profiles] = await Promise.all([
      sellerOriginMap(admin, ownerIds),
      sellerProfileMap(admin, ownerIds),
    ]);
    enriched.rows.forEach((row) => cards.push(resourceCard(type, row, origin, origins, profiles)));
  }

  const page = cards.slice(offset, offset + limit);
  return {
    resources: page,
    meta: {
      total: cards.length,
      returned: page.length,
      limit,
      offset,
      by_type: perType,
      types_requested: requested,
      source: 'zifek_core',
      availability_checked: false,
      note: 'Chaque ressource renvoyee porte son vendeur (seller : identifiant, nom, contact, site) et ses medias reels. La disponibilite n est jamais supposee : elle se verifie par ressource (route=resource&availability=1 pour les hebergements, route=zcalendar pour le calendrier).',
    },
  };
}

/* ── Fiche ressource + calendrier (lecture) ── */

async function resourceDetail(admin: any, type: string, id: number, params: URLSearchParams, origin: string) {
  const source = await loadMediaSource(admin, type, id, str(params.get('source') || params.get('service_source')));
  if (!source) return null;

  const record = source.record || {};
  const ownerId = cardOwnerId({ ...record, id });
  const [origins, profiles] = await Promise.all([
    sellerOriginMap(admin, [ownerId]),
    sellerProfileMap(admin, [ownerId]),
  ]);
  const sellerOrigin = ownerId != null ? origins.get(ownerId) || '' : '';
  const base = sellerOrigin || origin;

  const bundle = buildMediaBundle({
    type,
    id,
    title: source.title,
    raw: source.raw,
    cover: source.cover,
    source: source.source,
    href: source.href ? base + source.href : null,
    note: source.note,
    params,
  });

  const card = resourceCard(type, { ...record, id, name: source.title, media: summaryOf(source.raw, source.cover, source.source) }, origin, origins, profiles);

  let extras: Record<string, unknown> = {};
  if (type === 'product') {
    const [{ data: variants }, { data: skus }] = await Promise.all([
      admin.from('product_variants').select('id, name, options, sort_order').eq('product_id', id),
      admin.from('product_skus').select('id, label, options, price, stock, discount_enabled, discount_price').eq('product_id', id),
    ]);
    extras = { variants: variants || [], skus: skus || [] };
  } else if (type === 'accommodation') {
    const [{ data: units }, { data: amenities }] = await Promise.all([
      admin.from('hebergement_units').select('id, name, type, capacity, price, status, published').eq('property_id', id),
      admin.from('hebergement_amenities').select('id, name, icon, unit_id').eq('property_id', id),
    ]);
    extras = { units: units || [], amenities: amenities || [] };
  } else if (type === 'event') {
    const { data: regs } = await admin.from('event_registrations').select('seats, status').eq('event_id', id);
    const taken = ((regs || []) as Record<string, unknown>[])
      .filter((r) => !['cancelled', 'canceled', 'refused'].includes(String(r.status || '').toLowerCase()))
      .reduce((sum, r) => sum + (num(r.seats) ?? 1), 0);
    const capacity = num(record.capacity);
    extras = {
      seats_taken: taken,
      seats_remaining: capacity != null && capacity > 0 ? Math.max(0, capacity - taken) : null,
      availability_source: 'event_registrations',
    };
  }

  return {
    resource: { ...card, ...extras, details: record },
    media: bundle,
    meta: { source: 'zifek_core', media_source: source.source },
  };
}

/* Routage */

function publicOrigin(url) {
  const host = url.host || '';
  const internal = /(supabase\.local|localhost|127\.0\.0\.1|:8080)/.test(host) || !host.includes('.');
  if (!internal) return url.protocol + '//' + host;
  const configured = Deno.env.get('PUBLIC_APP_URL') || Deno.env.get('SITE_URL') || Deno.env.get('APP_URL') || '';
  return (configured || 'https://zifek.fr').replace(/\/+$/, '');
}

/* ------------------------------------------------------------------
   SITE REEL DU VENDEUR

   Une ressource n appartient pas a la plateforme : elle appartient au
   site qui la vend. Un lien produit / service / annonce doit donc
   pointer vers le domaine de ce vendeur :
     - son domaine personnalise verifie (websitedomain) ;
     - sinon son sous-domaine <user_name>.zifek.fr ;
     - sinon l origine de la requete (repli inchange).
   Aucun domaine n est invente : les deux sources sont lues en base.
------------------------------------------------------------------ */

const TENANT_BASE_DOMAIN = (Deno.env.get('TENANT_BASE_DOMAIN') || 'zifek.fr').replace(/^https?:\/\//, '').replace(/\/+$/, '');

function cleanHost(value: unknown): string {
  return str(value)
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\s+/g, '');
}

/**
 * Associe un identifiant de proprietaire (utilisateur ou commerce) a
 * l origine de son site public. Les identifiants inconnus sont ignores.
 */
async function sellerOriginMap(admin: any, ownerIds: Array<number | null | undefined>): Promise<Map<number, string>> {
  const map = new Map<number, string>();
  const ids = [...new Set(ownerIds.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0))];
  if (ids.length === 0) return map;

  let sites: Record<string, unknown>[] = [];
  try {
    const byUser = await admin
      .from('userwebsite')
      .select('iduser, idcommerce, user_name, statut')
      .in('iduser', ids);
    sites = (byUser.data || []) as Record<string, unknown>[];
    if (sites.length < ids.length) {
      const byCommerce = await admin
        .from('userwebsite')
        .select('iduser, idcommerce, user_name, statut')
        .in('idcommerce', ids);
      const seen = new Set(sites.map((s) => `${s.iduser}-${s.idcommerce}`));
      ((byCommerce.data || []) as Record<string, unknown>[]).forEach((s) => {
        const key = `${s.iduser}-${s.idcommerce}`;
        if (seen.has(key)) return;
        seen.add(key);
        sites.push(s);
      });
    }
  } catch {
    return map;
  }
  if (sites.length === 0) return map;

  const userIds = [...new Set(sites.map((s) => Number(s.iduser)).filter((n) => Number.isFinite(n) && n > 0))];
  const domainByUser = new Map<number, string>();
  if (userIds.length > 0) {
    try {
      const { data: domains } = await admin
        .from('websitedomain')
        .select('user_id, domaine, verified, is_active, hostname_status')
        .in('user_id', userIds);
      ((domains || []) as Record<string, unknown>[]).forEach((d) => {
        const uid = Number(d.user_id);
        const host = cleanHost(d.domaine);
        if (!uid || !host) return;
        if (d.is_active === false) return;
        const status = str(d.hostname_status).toLowerCase();
        const ready = d.verified === true || ['active', 'verified', 'ready', 'valid'].includes(status);
        if (!ready) return;
        domainByUser.set(uid, host);
      });
    } catch { /* domaine personnalise optionnel */ }
  }

  sites.forEach((s) => {
    const uid = Number(s.iduser);
    const commerceId = Number(s.idcommerce);
    const slug = str(s.user_name).toLowerCase().replace(/[^a-z0-9-]/g, '');
    const custom = Number.isFinite(uid) ? domainByUser.get(uid) : '';
    const origin = custom ? 'https://' + custom : (slug ? 'https://' + slug + '.' + TENANT_BASE_DOMAIN : '');
    if (!origin) return;
    if (Number.isFinite(uid) && uid > 0) map.set(uid, origin);
    if (Number.isFinite(commerceId) && commerceId > 0) map.set(commerceId, origin);
  });

  return map;
}

/**
 * Profil du vendeur (identifiant, nom, contact, site) pour chaque
 * proprietaire de ressource. Sert a ce que CHAQUE requete porte
 * l element qui identifie le produit ET son vendeur.
 * Aucune valeur n est inventee : les colonnes absentes restent null.
 */
async function sellerProfileMap(admin, ownerIds) {
  const map = new Map();
  const ids = [...new Set(ownerIds.map((v) => Number(v)).filter((n) => Number.isFinite(n) && n > 0))];
  if (ids.length === 0) return map;

  const origins = await sellerOriginMap(admin, ids);

  const usersById = new Map();
  try {
    const { data } = await admin.from('users').select('*').in('id', ids);
    ((data || [])).forEach((u) => usersById.set(Number(u.id), u));
  } catch { /* profil utilisateur optionnel */ }

  const siteByOwner = new Map();
  try {
    const { data } = await admin.from('userwebsite').select('iduser, idcommerce, user_name').in('iduser', ids);
    ((data || [])).forEach((s) => {
      const uid = Number(s.iduser);
      const cid = Number(s.idcommerce);
      if (Number.isFinite(uid) && uid > 0) siteByOwner.set(uid, s);
      if (Number.isFinite(cid) && cid > 0) siteByOwner.set(cid, s);
    });
  } catch { /* site vendeur optionnel */ }

  ids.forEach((id) => {
    const u = usersById.get(id) || {};
    const site = siteByOwner.get(id) || null;
    const origin = origins.get(id) || null;
    const name = str(u.full_name) || str(u.name) || str(u.nom) || str(u.username) || str(u.user_name)
      || (site ? str(site.user_name) : '') || null;
    map.set(id, {
      seller_id: id,
      name,
      email: str(u.email) || null,
      phone: str(u.phone) || str(u.telephone) || str(u.tel) || str(u.whatsapp) || null,
      city: str(u.ville) || str(u.city) || null,
      website_slug: site ? (str(site.user_name) || null) : null,
      site_origin: origin,
      shop_url: origin,
    });
  });

  return map;
}

function pathSegments(url) {
  const segs = url.pathname.split('/').filter(Boolean);
  const fnIdx = segs.findIndex((s) => s === 'zifek-core-api' || s === 'core-ai-gateway');
  if (fnIdx >= 0) return segs.slice(fnIdx + 1);
  const apiIdx = segs.findIndex((s, i) => s === 'api' && segs[i + 1] === 'v1');
  if (apiIdx >= 0) return segs.slice(apiIdx + 2);
  const v1Idx = segs.indexOf('v1');
  if (v1Idx >= 0) return segs.slice(v1Idx + 1);
  return segs;
}

function routeSegments(url) {
  const pathSegs = pathSegments(url);
  if (pathSegs.length > 0) return { segs: pathSegs, via: 'path' };

  const rawRoute = str(url.searchParams.get('route'))
    || str(url.searchParams.get('path'))
    || str(url.searchParams.get('endpoint'))
    || str(url.searchParams.get('resource'));
  if (!rawRoute) return { segs: [], via: 'root' };

  const clean = rawRoute.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/?api\/v1\/?/i, '').replace(/^\/+/, '');
  return { segs: clean.split('/').filter(Boolean), via: 'query' };
}

const PUBLIC_ROUTES = [
  { path: '/api/v1/resources', query: '?route=resources', method: 'GET', description: 'Recherche unifiee de TOUTES les ressources avec medias reels', params: 'query, city, type (product,service,accommodation,event,business,restaurant,guide,transport,annonce), annonce_type (vente,location,service), min_price, max_price, limit, offset' },
  { path: '/api/v1/resources/{type}/{id}', query: '?route=resource&resource_type={type}&resource_id={id}', method: 'GET', description: 'Fiche complete d une ressource avec sa galerie media', params: 'resource_type (requis), resource_id (requis), limit, offset, include_images, include_videos, include_cover' },
  { path: '/api/v1/media/{type}/{id}', query: '?route=media&resource_type={type}&resource_id={id}', method: 'GET', description: 'Medias complets (images + videos) pagines d une ressource', params: 'resource_type (requis), resource_id (requis), include_images, include_videos, include_cover, kind (images|videos), page, limit, offset' },
  { path: '/api/v1/media/proxy', query: '?route=media-proxy&u={url}&exp={timestamp}&sig={signature}', method: 'GET', description: 'Livraison d un media via un lien signe et temporaire (produit par la passerelle authentifiee)', params: 'u (URL source), exp (expiration epoch), sig (signature HMAC)' },
  { path: '/api/v1/accommodations', query: '?route=accommodations', method: 'GET', description: 'Recherche d hebergements publies (avec resume media)', params: 'city, query, category, guests, check_in, check_out, min_price, max_price, limit, offset' },
  { path: '/api/v1/accommodations/{id}', query: '?route=accommodations&id={id}', method: 'GET', description: 'Detail d un hebergement, chambres et equipements', params: 'id' },
  { path: '/api/v1/accommodations/{id}/availability', query: '?route=accommodations&id={id}&availability=1', method: 'GET', description: 'Disponibilite reelle et tarif reel sur une plage', params: 'check_in (requis), check_out (requis), guests, unit_id' },
  { path: '/api/v1/businesses', query: '?route=businesses', method: 'GET', description: 'Commerces publics', params: 'city, query, category, limit, offset' },
  { path: '/api/v1/products', query: '?route=products', method: 'GET', description: 'Produits publies', params: 'city, query, max_price, limit, offset' },
  { path: '/api/v1/services', query: '?route=services', method: 'GET', description: 'Services publies', params: 'city, query, max_price, limit, offset' },
  { path: '/api/v1/restaurants', query: '?route=restaurants', method: 'GET', description: 'Restaurants avec calendrier reel', params: 'city, query, max_price, limit, offset' },
  { path: '/api/v1/guides', query: '?route=guides', method: 'GET', description: 'Guides touristiques avec calendrier reel', params: 'city, query, max_price, limit, offset' },
  { path: '/api/v1/transport', query: '?route=transport', method: 'GET', description: 'Transports avec calendrier reel', params: 'city, query, max_price, limit, offset' },
  { path: '/api/v1/events', query: '?route=events', method: 'GET', description: 'Evenements', params: 'city, query, date_from, limit, offset' },
  { path: '/api/v1/nearby', query: '?route=nearby', method: 'GET', description: 'Recherche a proximite', params: 'latitude (requis), longitude (requis), radius_km, type, limit' },
  { path: '/api/v1/categories', query: '?route=categories', method: 'GET', description: 'Categories produits', params: 'aucun' },
  { path: '/api/v1/openapi.json', query: '?route=openapi.json', method: 'GET', description: 'Documentation OpenAPI 3.1', params: 'aucun' },
];

function buildOpenApi(origin) {
  const base = origin + '/functions/v1/zifek-core-api';
  const paths = {};
  PUBLIC_ROUTES.forEach((route) => {
    const key = route.path.replace('/api/v1', '') || '/';
    const list = route.params.split(',').map((p) => p.trim()).filter(Boolean).map((p) => ({
      name: p.replace(/\s*\(.*\)$/, ''),
      in: p === 'id' ? 'path' : 'query',
      required: p.indexOf('requis') >= 0,
      schema: { type: 'string' },
    }));
    paths[key] = {
      get: {
        summary: route.description,
        description: route.description + '. Parametres : ' + route.params + '. Forme directe operationnelle : ' + base + route.query + '.',
        tags: ['public'],
        parameters: [{ name: 'route', in: 'query', required: false, schema: { type: 'string' } }].concat(list),
        responses: {
          200: { description: 'Resultat JSON' },
          404: { description: 'Ressource ou route inconnue (JSON)' },
          422: { description: 'Parametres invalides (JSON)' },
        },
      },
    };
  });
  return {
    openapi: '3.1.0',
    info: {
      title: 'Zifek Core — API publique de lecture',
      version: API_VERSION,
      description: 'Lecture des donnees reellement publiees dans Zifek. Aucune authentification requise. La disponibilite n est jamais supposee : elle est verifiee par la route availability.',
    },
    servers: [
      { url: base, description: 'URL de deploiement directe (operationnelle)' },
      { url: 'https://zifek.fr/api/v1', description: 'URL publique (necessite la reecriture de domaine vers cette fonction)' },
    ],
    paths,
  };
}

/* Entree */

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return fail(500, 'backend_not_configured', 'Le backend Zifek n est pas configure.');
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const url = new URL(req.url);
  const routed = routeSegments(url);
  const segs = routed.segs;
  const origin = publicOrigin(url);
  const params = url.searchParams;
  const head = segs[0] || '';

  if (req.method !== 'GET') {
    return fail(405, 'method_not_allowed', 'Seule la methode GET est acceptee sur cette API de lecture.', { allow: 'GET' });
  }

  try {
    if (segs.length === 0 || head === 'health') {
      return json({
        success: true,
        data: {
          service: 'zifek-core-api',
          version: API_VERSION,
          status: 'ok',
          mode: 'read-only public',
          routing: routed.via,
          timestamp: new Date().toISOString(),
          base_url: origin + '/functions/v1/zifek-core-api',
          endpoints: PUBLIC_ROUTES,
        },
        meta: { total: PUBLIC_ROUTES.length, source: 'zifek_core' },
      });
    }

    if (head === 'openapi.json') return json(buildOpenApi(origin));

    /* Livraison signee : la signature ET l expiration sont verifiees ici.
       Aucun media prive n est servi sans lien valide et non expire. */
    if (head === 'media-proxy') {
      const target = safeRemoteUrl(params.get('u'));
      const exp = num(params.get('exp'));
      const sig = str(params.get('sig')).toLowerCase();
      if (!target) return fail(400, 'invalid_media_url', 'URL de media refusee : seul un media HTTPS public peut etre delivre.');
      if (!mediaHostAllowed(new URL(target).hostname.toLowerCase())) {
        return fail(403, 'host_not_allowed', 'Hote de media non autorise par la politique du Core : la requete est refusee.');
      }
      const now = Math.floor(Date.now() / 1000);
      if (exp == null || exp <= now) return fail(410, 'link_expired', 'Lien temporaire expire : demandez un nouveau lien signe.');
      if (exp - now > MEDIA_PROXY_MAX_TTL + 60) return fail(400, 'invalid_expiry', 'Duree de validite du lien non conforme.');
      const expected = await hmacHex(target + '|' + String(exp));
      if (!hexEquals(sig, expected)) return fail(403, 'invalid_signature', 'Signature du lien invalide.');

      let upstream: Response;
      try {
        // redirect manuel : une redirection ne doit jamais permettre de viser
        // une adresse interne (protection contre les detournements).
        upstream = await fetch(target, { headers: { accept: '*/*' }, redirect: 'manual' });
      } catch (e) {
        return fail(502, 'media_unreachable', 'Le stockage du media est injoignable : ' + (e instanceof Error ? e.message : 'erreur reseau'));
      }
      if (upstream.status >= 300 && upstream.status < 400) {
        return fail(502, 'media_redirect_refused', 'Le media source a repondu par une redirection : elle est refusee pour proteger l acces.');
      }
      if (upstream.status === 401 || upstream.status === 403) {
        // Objet stocke sans ACL publique : le proxy ne detient pas de
        // signature de stockage. Le lien proxy ne suffit donc pas et on le
        // dit clairement au lieu de laisser croire a un lien valable.
        return fail(403, 'media_requires_signed_storage', 'Ce media est stocke en prive sans ACL publique : sa livraison exige une signature du stockage, non activite sur ce lien proxy.');
      }
      if (!upstream.ok || !upstream.body) {
        return fail(502, 'media_unavailable', 'Le media source n a pas pu etre lu (statut ' + upstream.status + ').');
      }
      const headers = new Headers();
      headers.set('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
      const length = upstream.headers.get('content-length');
      if (length) headers.set('Content-Length', length);
      headers.set('Cache-Control', 'private, max-age=' + String(Math.max(1, Math.min(exp - now, MEDIA_PROXY_MAX_TTL))));
      headers.set('Content-Disposition', 'inline');
      headers.set('X-Zifek-Media-Delivery', 'signed-temporary');
      headers.set('X-Robots-Tag', 'noindex');
      // Le media est servi comme ressource opaque : jamais interprete comme
      // une page HTML, jamais execute comme script. Protege contre une URL
      // media qui renverrait du contenu actif.
      headers.set('X-Content-Type-Options', 'nosniff');
      headers.set('Content-Security-Policy', "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
      return new Response(upstream.body, { status: 200, headers });
    }

    const envelope = (key, result, extra) => json({
      success: true,
      data: { [key]: result.rows },
      meta: {
        total: result.total,
        returned: result.rows.length,
        limit: result.limit == null ? result.rows.length : result.limit,
        offset: result.offset == null ? 0 : result.offset,
        source: 'zifek_core',
        ...(extra || {}),
      },
    });

    if (head === 'accommodations' || (head === 'search' && segs[1] === 'accommodations')) {
      const idFromPath = head === 'search' ? null : num(segs[1]);
      const idFromQuery = num(params.get('id') || params.get('accommodation_id'));
      const id = idFromPath != null ? idFromPath : idFromQuery;
      const wantsAvailability = segs[2] === 'availability' || str(params.get('availability')) !== '';

      if (id != null) {
        if (wantsAvailability) {
          const result = await accommodationAvailability(admin, id, params);
          if (result.body == null) return fail(404, 'accommodation_not_found', 'Aucun hebergement publie avec l identifiant ' + id + '.');
          return json(result.body, result.status);
        }
        const details = await accommodationDetails(admin, id);
        if (!details) return fail(404, 'accommodation_not_found', 'Aucun hebergement publie avec l identifiant ' + id + '.');
        return json({ success: true, data: details, meta: { total: 1, source: 'zifek_core' } });
      }

      const result = await searchAccommodations(admin, params);
      const enriched = await withMediaAndSeller(admin, 'accommodation', {
        rows: result.accommodations,
        total: result.meta.total,
        limit: result.meta.limit,
        offset: result.meta.offset,
      });
      return json({ success: true, data: { accommodations: enriched.rows }, meta: result.meta });
    }

    if (head === 'resources' || (head === 'search' && segs[1] === 'resources')) {
      const result = await unifiedResourceSearch(admin, params, origin);
      return json({ success: true, data: { resources: result.resources }, meta: result.meta });
    }

    if (head === 'resource' || head === 'detail') {
      const type = normalizeResourceType(pickString(params, ['resource_type', 'type', 'kind'])) || normalizeResourceType(segs[1]);
      const id = pickNumber(params, ['resource_id', 'id']) ?? num(segs[2]);
      if (!type) {
        return fail(422, 'resource_type_required', 'resource_type est requis : product, service, accommodation, event, business, restaurant, guide, transport, activity, annonce.', { supported_types: RESOURCE_TYPES });
      }
      if (id == null) return fail(422, 'resource_id_required', 'resource_id est requis.');
      if (type === 'accommodation' && str(params.get('availability')) !== '') {
        const result = await accommodationAvailability(admin, id, params);
        if (result.body == null) return fail(404, 'accommodation_not_found', 'Aucun hebergement publie avec l identifiant ' + id + '.');
        return json(result.body, result.status);
      }
      const detail = await resourceDetail(admin, type, id, params, origin);
      if (!detail) return fail(404, 'resource_not_found', 'Aucune ressource ' + type + ' avec l identifiant ' + id + '.');
      return json({ success: true, data: detail, meta: { total: 1, source: 'zifek_core' } });
    }

    if (head === 'media' || head === 'medias') {
      const type = normalizeResourceType(pickString(params, ['resource_type', 'type', 'kind'])) || normalizeResourceType(segs[1]);
      const id = pickNumber(params, ['resource_id', 'id']) ?? num(segs[2]);
      if (!type) {
        return fail(422, 'resource_type_required', 'resource_type est requis : product, service, accommodation, event, business, restaurant, guide, transport, activity, annonce.', { supported_types: RESOURCE_TYPES });
      }
      if (id == null) return fail(422, 'resource_id_required', 'resource_id est requis.');
      const source = await loadMediaSource(admin, type, id, str(params.get('source') || params.get('service_source')));
      if (!source) return fail(404, 'resource_not_found', 'Aucune ressource ' + type + ' avec l identifiant ' + id + '.');
      const mediaOrigins = await sellerOriginMap(admin, [cardOwnerId({ ...(source.record || {}), id })]);
      const mediaOwner = cardOwnerId({ ...(source.record || {}), id });
      const mediaBase = (mediaOwner != null ? mediaOrigins.get(mediaOwner) || '' : '') || origin;
      const bundle = buildMediaBundle({
        type,
        id,
        title: source.title,
        raw: source.raw,
        cover: source.cover,
        source: source.source,
        href: source.href ? mediaBase + source.href : null,
        note: source.note,
        params,
      });
      return json({ success: true, data: bundle, meta: { total: 1, source: 'zifek_core', media_source: source.source } });
    }

    if (head === 'businesses' || (head === 'search' && segs[1] === 'businesses')) {
      return envelope('businesses', await withMediaAndSeller(admin, 'business', await searchBusinesses(admin, params)));
    }
    if (head === 'products' || (head === 'search' && segs[1] === 'products')) {
      return envelope('products', await withMediaAndSeller(admin, 'product', await searchProducts(admin, params)));
    }
    if (head === 'services' || (head === 'search' && segs[1] === 'services')) {
      return envelope('services', await withMediaAndSeller(admin, 'service', await searchServiceCatalog(admin, params)));
    }
    if (head === 'restaurants' || (head === 'search' && segs[1] === 'restaurants')) {
      return envelope('restaurants', await withMediaAndSeller(admin, 'restaurant', await searchResourceProfiles(admin, 'restaurant', params)));
    }
    if (head === 'guides' || head === 'tour-guides' || (head === 'search' && (segs[1] === 'guides' || segs[1] === 'tour-guides'))) {
      return envelope('guides', await withMediaAndSeller(admin, 'guide', await searchResourceProfiles(admin, 'guide', params)));
    }
    if (head === 'transport' || (head === 'search' && segs[1] === 'transport')) {
      return envelope('transport', await withMediaAndSeller(admin, 'transport', await searchResourceProfiles(admin, 'transport', params)));
    }
    if (head === 'events' || (head === 'search' && segs[1] === 'events')) {
      return envelope('events', await withMediaAndSeller(admin, 'event', await searchEvents(admin, params)));
    }

    if (head === 'nearby') {
      const result = await nearby(admin, params);
      if (result.error) return fail(422, 'missing_coordinates', result.error);
      return envelope('places', { rows: result.rows, total: result.total, limit: result.rows.length, offset: 0 }, { radius_km: result.radius_km });
    }

    if (head === 'categories') {
      const { data } = await admin.from('product_categories').select('id, name, sort_order').order('sort_order', { ascending: true }).limit(200);
      return json({ success: true, data: { categories: data || [] }, meta: { total: (data || []).length, source: 'zifek_core' } });
    }

    return fail(404, 'route_not_found', 'La route /' + segs.join('/') + ' n existe pas dans l API publique Zifek Core.', {
      available_endpoints: PUBLIC_ROUTES.map((r) => r.method + ' ' + r.path + '  ->  ' + r.query),
    });
  } catch (e) {
    return fail(500, 'internal_error', e instanceof Error ? e.message : 'Erreur inattendue.');
  }
});
