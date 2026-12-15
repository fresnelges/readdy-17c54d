// @ts-nocheck
// ZIFEK — PASSERELLE MOBILE (zifek-mobile-api)
//
// L'application mobile (iOS / Android / autre client distant) utilise
// EXACTEMENT le même système de comptes que le site web Zifek :
//   • même table `users` (clients, commerçants, vendeurs…)
//   • même format de mot de passe (bcrypt `$2…`, MD5 historique migré)
//   • mêmes codes de parrainage
// Un compte créé depuis le téléphone EST donc un compte Zifek : son
// historique (commandes, réservations, solde) est celui du site.
//
// Authentification distante : jeton opaque `zfm_…` renvoyé à la
// connexion, stocké uniquement sous forme de SHA-256 dans
// `zifek_mobile_sessions` (RLS active, aucune politique → inaccessible
// au navigateur). Aucune clé de service ne quitte le serveur.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import bcrypt from 'https://esm.sh/bcryptjs@2.4.3';
import md5 from 'https://esm.sh/blueimp-md5@2.19.0';

const API_VERSION = '2.6.0';
const SESSION_DAYS = 30;
const ROUTES = [
  { method: 'GET', path: '/health', auth: false, desc: 'État de la passerelle et liste des routes.' },
  { method: 'POST', path: '/auth/register', auth: false, desc: 'Crée un compte Zifek réel (client ou commerce) et ouvre une session.' },
  { method: 'POST', path: '/auth/login', auth: false, desc: 'Connexion avec email ou nom d’utilisateur + mot de passe.' },
  { method: 'GET', path: '/reference/signup', auth: false, desc: 'Tout le formulaire d’inscription : types de compte, pays et villes du pays par défaut.' },
  { method: 'GET', path: '/reference/typecomptes', auth: false, desc: 'Types de compte réellement proposés à l’inscription (table typecompte).' },
  { method: 'GET', path: '/reference/pays', auth: false, desc: 'Pays disponibles à l’inscription (table pays).' },
  { method: 'GET', path: '/reference/villes', auth: false, desc: 'Villes d’un pays (table ville) : ?pays=Maroc, ?pays_id=1 ou ?codepays=212.' },
  { method: 'GET', path: '/reference/locations', auth: false, desc: 'Pays AVEC leurs villes liées + types de compte : un seul appel pour l’écran d’inscription. ?with_cities=0 pour ne pas charger les villes.' },
  { method: 'GET', path: '/reference/categories', auth: false, desc: 'Catégories produits du backend (table product_categories), à plat et en arbre.' },
  { method: 'GET', path: '/reference/products', auth: false, desc: 'Formulaire de fiche produit : catégories, types, statuts et devise par défaut.' },
  { method: 'GET', path: '/chat/threads', auth: true, desc: 'Historique des discussions du compte avec l’assistant IA Zifek (titre, aperçu, nombre de messages).' },
  { method: 'POST', path: '/chat/threads', auth: true, desc: 'Ouvre une nouvelle discussion vide et renvoie son identifiant.' },
  { method: 'GET', path: '/chat/threads/{id}', auth: true, desc: 'Messages d’une discussion (rôle user / assistant, texte et fiches jointes).' },
  { method: 'GET', path: '/chat/threads/{id}/messages', auth: true, desc: 'Même chose, chemin explicite utilisé après l’ouverture d’un fil.' },
  { method: 'POST', path: '/chat/threads/{id}/messages', auth: true, desc: 'Envoie un message. Réponse JSON par défaut ; flux SSE (text/event-stream) si ?stream=1 ou Accept: text/event-stream.' },
  { method: 'POST', path: '/chat/threads/{id}/messages?stream=1', auth: true, desc: 'Même route en flux SSE : événements start, delta (texte au fur et à mesure), card, done, error.' },
  { method: 'PATCH', path: '/chat/threads/{id}', auth: true, desc: 'Renomme une discussion (title ou subject) ou marque les messages comme lus (?read=1).' },
  { method: 'DELETE', path: '/chat/threads/{id}', auth: true, desc: 'Retire une discussion de l’historique du compte (suppression logique, sans perte pour les autres).' },
  { method: 'POST', path: '/chat/messages', auth: true, desc: 'Envoi direct d’un message avec thread_id (ou sans identifiant pour démarrer une discussion). Accepte aussi ?stream=1.' },
  { method: 'POST', path: '/chat/tts', auth: true, desc: 'Lecture audio d’un message de l’assistant. Corps : {message_id}. Renvoie une URL audio HTTPS.' },
  { method: 'POST', path: '/chat/feedback', auth: true, desc: 'Vote sur un message de l’assistant. Corps : {message_id, rating: up|down}. Un seul vote modifiable par compte.' },
  { method: 'POST', path: '/chat/transcribe', auth: true, desc: 'Dictée vocale du chat : fichier M4A (ou autre audio) dans le champ multipart « audio ». Renvoie {data:{text}}.' },
  { method: 'POST', path: '/me/avatar', auth: true, desc: 'Photo de profil du compte (client ou professionnel). Corps : {base64 (data URL acceptée), filename}. Renvoie {data:{url}}.' },
  { method: 'GET', path: '/me/dashboard', auth: true, desc: 'Tableau de bord complet du compte : identité, capacités selon typecompte, compteurs, raccourcis, menus et applications. Un seul appel pour l’écran d’accueil.' },
  { method: 'GET', path: '/me/activity', auth: true, desc: 'Activité détaillée du compte (commandes, réservations, rendez-vous, discussions), fusionnée et triée. ?type=all|order|reservation|appointment|chat&limit=30.' },
  { method: 'POST', path: '/me/files', auth: true, desc: 'Envoi d’un fichier du compte (PDF, image, archive, document…). Corps : {base64 (data URL acceptée), filename, folder?}. Renvoie {data:{url}}.' },
  { method: 'POST', path: '/me/password', auth: true, desc: 'Change le mot de passe (ancien + nouveau) et révoque TOUTES les autres sessions du compte. La session courante reste ouverte.' },
  { method: 'GET', path: '/me/notifications', auth: true, desc: 'Notifications du compte (cloche) : liste, non-lues et compteur. Chaque entrée porte target (écran à ouvrir au clic) + deep_link. ?unread=1 pour n’afficher que les non-lues, ?limit=&offset=.' },
  { method: 'GET', path: '/me/notifications/{id}', auth: true, desc: 'Une notification du compte, déjà résolue en écran cible (commande, message, réservation) : l’application ouvre la fiche réelle au clic.' },
  { method: 'PATCH', path: '/me/notifications', auth: true, desc: 'Marque des notifications comme lues. Corps : {ids:[…]} ou {id} ou {all:true}. POST /me/notifications/read équivalent.' },
  { method: 'GET', path: '/me/sessions', auth: true, desc: 'Appareils actuellement connectés au compte (session courante signalée par current:true).' },
  { method: 'DELETE', path: '/me/sessions/{id}', auth: true, desc: 'Révoque une session précise du compte. /me/sessions/revoke-others (POST) ferme toutes les autres.' },
  { method: 'GET', path: '/catalog/seller', auth: false, desc: 'Page publique d’un vendeur : identité, contacts, catégories réellement utilisées. ?id=…' },
  { method: 'GET', path: '/catalog/seller/items', auth: false, desc: 'Offres publiées d’un vendeur, filtrables par type et catégorie, avec pagination. ?seller_id=…&category_id=…&type=…&cursor=…' },
  { method: 'GET', path: '/cart', auth: true, desc: 'Panier courant du compte : lignes, quantités, prix, devise, totaux, blocages et compteur.' },
  { method: 'POST', path: '/cart/items', auth: true, desc: 'Ajouter une offre achetable au panier. Corps : {type, id, quantity, variant_id?}.' },
  { method: 'PATCH', path: '/cart/items/{line_id}', auth: true, desc: 'Modifier la quantité d’une ligne du panier.' },
  { method: 'DELETE', path: '/cart/items/{line_id}', auth: true, desc: 'Retirer une ligne du panier.' },
  { method: 'POST', path: '/cart/checkout', auth: true, desc: 'Valider le panier avec le parcours du site : stock revérifié, commandes créées, étape de paiement renvoyée.' },
  { method: 'GET', path: '/me/orders/{id}', auth: true, desc: 'Détail privé d’une commande du compte, avec ses lignes.' },
  { method: 'GET', path: '/catalog/availability', auth: false, desc: 'Disponibilités réelles d’un logement ou d’une offre réservable. ?type=…&id=…&from=…&to=…' },
  { method: 'POST', path: '/reservations/quote', auth: false, desc: 'Devis récapitulatif d’une réservation (nuits ou créneau, personnes) sans rien créer.' },
  { method: 'POST', path: '/reservations', auth: true, desc: 'Confirme une réservation après validation du client. Prix et disponibilité revérifiés, Idempotency-Key acceptée.' },
  { method: 'GET', path: '/me/reservations/{id}', auth: true, desc: 'Détail privé d’une réservation (logement ou rendez-vous) du compte.' },
  { method: 'POST', path: '/auth/logout', auth: true, desc: 'Révoque le jeton courant.' },
  { method: 'GET', path: '/me', auth: true, desc: 'Profil Zifek complet (sans mot de passe).' },
  { method: 'PATCH', path: '/me', auth: true, desc: 'Met à jour les champs de profil autorisés.' },
  { method: 'GET', path: '/me/summary', auth: true, desc: 'Solde, nombre de commandes et de réservations.' },
  { method: 'GET', path: '/me/orders', auth: true, desc: 'Historique des commandes avec leurs lignes.' },
  { method: 'GET', path: '/me/reservations', auth: true, desc: 'Réservations d’hébergement et rendez-vous.' },
  { method: 'GET', path: '/catalog/products', auth: false, desc: 'Produits publiés (recherche + ville + limite).' },
  { method: 'GET', path: '/catalog/search', auth: false, desc: 'Recherche unifiée produits / services / annonces : cartes prêtes pour l’agent.' },
  { method: 'GET', path: '/catalog/item', auth: false, desc: 'Fiche détaillée pour la modal : ?type=produit|service|annonce|logement|offre|evenement&id=… (alias product / hebergement / booking).' },
  { method: 'GET', path: '/catalog/products/{id}', auth: false, desc: 'Détail complet d’un produit (galerie, vendeur, variantes, catégorie).' },
  { method: 'GET', path: '/me/navigation', auth: true, desc: 'Type de compte et menus autorisés (dictés par le backend).' },
  { method: 'GET', path: '/me/apps', auth: true, desc: 'Applications accessibles au compte (AppStore installées + apps personnelles).' },
  { method: 'GET', path: '/apps/{slug}', auth: true, desc: 'Définition et contenu publié d’une application (même rendu que le site).' },
  { method: 'GET', path: '/apps/{slug}/data', auth: true, desc: 'Données personnelles du compte pour cette application.' },
  { method: 'POST', path: '/apps/{slug}/data', auth: true, desc: 'Enregistre un enregistrement de données pour cette application.' },
  { method: 'PATCH', path: '/apps/{slug}/data/{id}', auth: true, desc: 'Met à jour un enregistrement de données.' },
  { method: 'DELETE', path: '/apps/{slug}/data/{id}', auth: true, desc: 'Supprime un enregistrement de données.' },
  { method: 'GET', path: '/me/apps/store', auth: true, desc: 'Catalogue AppStore avec, pour chaque application, son état installé.' },
  { method: 'POST', path: '/me/apps/{slug}/install', auth: true, desc: 'Installe une application AppStore sur le commerce du compte.' },
  { method: 'POST', path: '/me/apps/{slug}/uninstall', auth: true, desc: 'Désinstalle une application AppStore du commerce.' },
  { method: 'GET', path: '/me/products', auth: true, desc: 'Produits du commerce connecté (catalogue privé).' },
  { method: 'POST', path: '/me/products', auth: true, desc: 'Crée un produit dans le catalogue du commerce.' },
  { method: 'PATCH', path: '/me/products/{id}', auth: true, desc: 'Modifie un produit du commerce (prix, stock, statut…).' },
  { method: 'DELETE', path: '/me/products/{id}', auth: true, desc: 'Supprime un produit du commerce.' },
  { method: 'GET', path: '/me/services', auth: true, desc: 'Services et prestations du commerce connecté.' },
  { method: 'POST', path: '/me/services', auth: true, desc: 'Crée un service / une prestation.' },
  { method: 'PATCH', path: '/me/services/{id}', auth: true, desc: 'Modifie un service du commerce.' },
  { method: 'DELETE', path: '/me/services/{id}', auth: true, desc: 'Supprime un service du commerce.' },
  { method: 'GET', path: '/me/appointments', auth: true, desc: 'Rendez-vous reçus par le commerce (via ses services).' },
  { method: 'PATCH', path: '/me/appointments/{id}', auth: true, desc: 'Change le statut d’un rendez-vous du commerce.' },
  { method: 'DELETE', path: '/me/appointments/{id}', auth: true, desc: 'Supprime un rendez-vous du commerce.' },
  { method: 'POST', path: '/me/orders/quote', auth: true, desc: 'Devis panier : prix et stock revérifiés côté serveur, sans rien créer.' },
  { method: 'POST', path: '/me/orders', auth: true, desc: 'Commande réelle : contrôle de stock, décrément et création de la commande.' },
  { method: 'POST', path: '/me/uploads', auth: true, desc: 'Envoie une photo prise sur le téléphone et renvoie son URL publique (fiches produits et services).' },
  { method: 'POST', path: '/analytics/events', auth: true, desc: 'Mesure d’usage consentie : app_open, screen_view, screen_time ou browser_page. Le compte est déduit du jeton, insertion idempotente par event_id.' },
  { method: 'GET', path: '/admin/analytics', auth: true, desc: 'Statistiques agrégées (réservé aux administrateurs) : ouvertures, comptes et sessions actifs, durée par session, écrans populaires, pays/villes, domaines navigateur. ?days=30&min_group=5.' },
  { method: 'POST', path: '/admin/analytics/purge', auth: true, desc: 'Purge les événements plus anciens que la durée de conservation (180 jours par défaut).' },
  { method: 'POST', path: '/me/push/devices', auth: true, desc: 'Associe au compte l’installation FCM. Corps : {token, provider:"fcm", platform, device_id}. Jeton chiffré au repos.' },
  { method: 'DELETE', path: '/me/push/devices/{device_id}', auth: true, desc: 'Désactive la liaison de l’appareil du compte connecté.' },
  { method: 'POST', path: '/push/outbox/run', auth: true, desc: 'Worker d’envoi des notifications système (outbox), route manuelle de diagnostic. Le worker tourne désormais AUTOMATIQUEMENT après chaque événement métier et à chaque requête authentifiée (aucune action manuelle).' },
  { method: 'GET', path: '/reference/firebase', auth: false, desc: 'Configuration Firebase PUBLIQUE du projet de notifications (apiKey, authDomain, projectId, messagingSenderId, appId, measurementId). Aucun secret serveur n’y figure.' },
  { method: 'GET', path: '/admin/push/status', auth: true, desc: 'État réel de Firebase Cloud Messaging : transport (fcm_http_v1 / legacy / non configuré), projet, appareils actifs par plateforme et compteurs de l’outbox. Réservé aux administrateurs.' },
  { method: 'POST', path: '/admin/push/test', auth: true, desc: 'Envoie une notification de test FCM aux appareils d’un compte : {account_id?, title?, body?}. Réservé aux administrateurs.' },
];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, x-zifek-app, x-zifek-version, idempotency-key, x-idempotency-key, x-zifek-worker-key',
  'Access-Control-Expose-Headers': 'content-type, idempotency-key',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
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
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/* ── Jetons de session ─────────────────────────────────────────── */

function randomToken(bytes = 32) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return Array.from(buf).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function readDevice(body, req) {
  const raw = (body.device && typeof body.device === 'object' ? body.device : {});
  const headerPlatform = str(req.headers.get('x-zifek-app')) || null;
  const headerVersion = str(req.headers.get('x-zifek-version')) || null;
  return {
    device_name: str(raw.name) || str(raw.device_name) || null,
    platform: str(raw.platform) || headerPlatform,
    app_version: str(raw.app_version) || headerVersion,
  };
}

async function issueSession(admin, userId, device, req) {
  // Jeton en clair : renvoyé une seule fois à l'application.
  const token = `zfm_${randomToken(32)}`;
  const tokenHash = await sha256Hex(token);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  const ip = str(req.headers.get('x-forwarded-for')).split(',')[0].trim() || null;

  const { error } = await admin.from('zifek_mobile_sessions').insert({
    token_hash: tokenHash,
    user_id: userId,
    device_name: device.device_name,
    platform: device.platform,
    app_version: device.app_version,
    ip,
    user_agent: str(req.headers.get('user-agent')) || null,
    expires_at: expires,
  });
  if (error) throw new Error('Création de session impossible : ' + error.message);
  return { token, expires_at: expires };
}

/** Profil renvoyé aux clients : jamais le mot de passe. */
function publicUser(row) {
  return {
    id: Number(row.id),
    user_name: row.user_name ?? null,
    nomcommerce: row.nomcommerce ?? null,
    name: row.name ?? null,
    email: row.email ?? null,
    telephone: row.telephone ?? null,
    type: row.type ?? null,
    typecompte: Number(row.typecompte ?? 0),
    pays: row.Pays ?? null,
    ville: row.Ville ?? null,
    quartier: row.Quartier ?? null,
    adresse: row.adresse ?? null,
    image: row.image ?? null,
    imageaboutus: row.imageaboutus ?? null,
    description: row.description ?? null,
    aboutus: row.aboutus ?? null,
    monaie: row.monaie ?? 'MAD',
    langue: row.langue ?? 'fr',
    solde: Number(row.solde ?? 0),
    package: Number(row.package ?? 0),
    payant: Number(row.payant ?? 0),
    active: Number(row.active ?? 0),
    datecreation: row.datecreation ?? null,
    referral_code: row.referral_code ?? null,
    code_parrainage: row.code_parrainage ?? null,
    parrain_id: row.parrain_id == null ? null : Number(row.parrain_id),
    reseau_zifek: Number(row.reseau_zifek ?? 0),
    horaires: row.horaires ?? null,
    horaires_json: row.horaires_json ?? null,
  };
}

/* ── Type de compte, menus et applications ─────────────────────── */
// Le backend est la seule source de vérité : l'application n'invente
// aucun menu ni aucun accès. Elle reçoit la liste déjà filtrée.

const CLIENT_TYPE_COMPTE = 6;

const ENTRY_PATHS = {
  0: '/superadmin',
  1: '/superadmin',
  6: '/mon-compte',
  8: '/developpeur',
  79: '/createur',
  80: '/association',
};

function entryPathFor(typecompte) {
  const id = Number(typecompte);
  return ENTRY_PATHS[id] || '/dashboard';
}

function capabilityFlags(capacites, page) {
  const cap = String(capacites || '').toLowerCase();
  const p = String(page || '').toLowerCase();
  return {
    products: ['produits', 'mixte', 'marketplace', 'restauration'].includes(cap) || p === 'marketplace',
    services: ['services', 'mixte', 'marketplace'].includes(cap),
    restaurant: cap === 'restauration',
    marketplace: cap === 'marketplace' || p === 'marketplace',
  };
}

async function fetchAccountType(admin, typecompte) {
  const id = Number(typecompte);
  if (!Number.isFinite(id) || id <= 0) return null;
  const { data } = await admin
    .from('typecompte')
    .select('id, nom, capacites, page, parent_id, ordre')
    .eq('id', id)
    .maybeSingle();
  return data || null;
}

async function accountInfo(admin, user) {
  const type = await fetchAccountType(admin, user.typecompte);
  const id = Number(user.typecompte ?? 0);
  const capacites = type ? type.capacites ?? null : null;
  const page = type ? type.page ?? null : null;
  return {
    typecompte: id,
    name: type ? type.nom ?? null : null,
    capacites,
    page,
    parent_id: type && type.parent_id != null ? Number(type.parent_id) : null,
    entry_path: entryPathFor(id),
    capabilities: capabilityFlags(capacites, page),
    kind: id === CLIENT_TYPE_COMPTE ? 'client' : 'commerce',
  };
}

function commerceIdOf(user) {
  const raw = Number(user && user.idcommerce);
  return Number.isFinite(raw) && raw > 0 ? raw : Number(user.id);
}

async function installedApps(admin, user) {
  if (Number(user.typecompte) === CLIENT_TYPE_COMPTE) return [];
  const commerce = commerceIdOf(user);
  const [direct, grants] = await Promise.all([
    admin
      .from('appvendeur')
      .select('id, idapp, nomapp, nompage, status, afficher_menu, menu_order')
      .eq('idcommerce', commerce),
    admin
      .from('appvendeur_acces')
      .select('idappvendeur')
      .eq('idvendeur', Number(user.id))
      .limit(300),
  ]);

  const rows = [...((direct && direct.data) || [])];
  const extraIds = ((grants && grants.data) || [])
    .map((r) => Number(r.idappvendeur))
    .filter((n) => Number.isFinite(n));
  if (extraIds.length > 0) {
    const { data: extra } = await admin
      .from('appvendeur')
      .select('id, idapp, nomapp, nompage, status, afficher_menu, menu_order')
      .in('id', extraIds);
    ((extra || [])).forEach((row) => rows.push(row));
  }

  const appIds = [...new Set(rows.map((r) => Number(r.idapp)).filter((n) => Number.isFinite(n)))];
  const catalog = new Map();
  if (appIds.length > 0) {
    const { data: apps } = await admin
      .from('appstore')
      .select('id, nom, description, image, typeapp, prix, free, nompage, active, published_version_id')
      .in('id', appIds);
    ((apps || [])).forEach((app) => catalog.set(Number(app.id), app));
  }

  return rows
    .map((row) => {
      const app = catalog.get(Number(row.idapp)) || null;
      return {
        install_id: Number(row.id),
        app_id: Number(row.idapp),
        slug: row.nompage || (app && app.nompage) || null,
        name: row.nomapp || (app && app.nom) || null,
        description: app ? app.description ?? null : null,
        image: app ? app.image ?? null : null,
        typeapp: app ? app.typeapp ?? null : null,
        free: app ? Number(app.free) === 1 : null,
        price: app ? app.prix ?? null : null,
        active: Number(row.status) === 1,
        in_menu: Number(row.afficher_menu) === 1,
        menu_order: row.menu_order == null ? null : Number(row.menu_order),
        published: app ? app.published_version_id != null : false,
      };
    })
    .filter((app) => app.slug);
}

async function navigationItemsFor(admin, typecompte) {
  const id = Number(typecompte);
  if (!Number.isFinite(id)) return [];
  const [accessRes, itemsRes] = await Promise.all([
    admin.from('zifek_navigation_access').select('item_key, allowed').eq('typecompte_id', id),
    admin
      .from('zifek_navigation_items')
      .select('*')
      .eq('active', true)
      .order('sort_order', { ascending: true }),
  ]);
  const allowed = new Set(
    ((accessRes && accessRes.data) || [])
      .filter((row) => row.allowed !== false)
      .map((row) => row.item_key),
  );
  return ((itemsRes && itemsRes.data) || []).filter((item) => allowed.has(item.item_key));
}

function serializeNavItem(item) {
  return {
    key: item.item_key,
    label: item.label,
    description: item.description ?? null,
    icon: item.icon ?? null,
    route: item.route ?? null,
    kind: item.kind,
    app_slug: item.app_slug ?? null,
    app_source: item.app_source ?? null,
    sort_order: Number(item.sort_order ?? 0),
  };
}

async function canUseApp(admin, user, slug) {
  const items = await navigationItemsFor(admin, Number(user.typecompte));
  if (items.some((item) => item.kind === 'app' && item.app_slug === slug)) return true;
  const installed = await installedApps(admin, user);
  return installed.some((app) => app.slug === slug && app.active);
}

/* ── Authentification du jeton ─────────────────────────────────── */

async function authenticate(req, admin) {
  const raw = str(req.headers.get('authorization'));
  const token = raw.replace(/^Bearer\s+/i, '').trim();
  if (!token) return { error: fail(401, 'missing_token', 'Jeton absent : envoyez l’en-tête Authorization: Bearer <jeton>.') };

  const tokenHash = await sha256Hex(token);
  const { data: session, error } = await admin
    .from('zifek_mobile_sessions')
    .select('id, user_id, expires_at, revoked_at, device_name, platform, app_version')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (error) return { error: fail(500, 'session_lookup_failed', 'Lecture de session impossible.') };
  if (!session) return { error: fail(401, 'invalid_token', 'Jeton inconnu. Reconnectez-vous.') };
  if (session.revoked_at) return { error: fail(401, 'token_revoked', 'Session fermée. Reconnectez-vous.') };
  if (new Date(session.expires_at).getTime() < Date.now()) {
    return { error: fail(401, 'token_expired', 'Session expirée. Reconnectez-vous.') };
  }

  const { data: user } = await admin
    .from('users')
    .select('*')
    .eq('id', session.user_id)
    .eq('active', 1)
    .maybeSingle();
  if (!user) return { error: fail(403, 'account_unavailable', 'Compte introuvable ou désactivé.') };

  // Horodatage d'usage (best-effort, ne bloque jamais la requête).
  admin
    .from('zifek_mobile_sessions')
    .update({ last_used_at: new Date().toISOString() })
    .eq('id', session.id)
    .then(() => {}, () => {});

  return { user, session, token };
}

/* ── Validation du nom d'utilisateur (mêmes règles que le site) ── */

const RESERVED_SUBDOMAINS = [
  'www', 'api', 'admin', 'app', 'mail', 'ftp', 'smtp', 'support', 'help', 'cdn', 'static',
  'assets', 'dashboard', 'webmail', 'ns1', 'ns2', 'dns', 'imap', 'pop', 'blog', 'shop',
  'store', 'checkout', 'payment', 'payments', 'billing', 'account', 'accounts', 'login', 'logout',
  'register', 'signup', 'auth', 'session', 'settings', 'profile', 'marketplace', 'mon-compte',
  'apps', 'appstore', 'staging', 'dev', 'test', 'demo', 'beta', 'sandbox', 'preview', 'm', 'mobile',
  'ios', 'android', 'media', 'files', 'uploads', 'docs', 'video', 'download', 'secure', 'status',
  'health', 'logs', 'about', 'contact', 'terms', 'privacy', 'legal', 'faq', 'root', 'server',
];

function normalizeUsername(raw) {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '');
}

function validateUsername(raw) {
  const normalized = normalizeUsername(raw);
  if (!raw.trim()) return { valid: false, normalized, error: 'Le nom d’utilisateur est obligatoire.' };
  if (normalized.length < 3) return { valid: false, normalized, error: 'Le nom d’utilisateur doit contenir au moins 3 caractères.' };
  if (normalized.length > 63) return { valid: false, normalized, error: 'Le nom d’utilisateur ne peut pas dépasser 63 caractères.' };
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(normalized)) {
    return { valid: false, normalized, error: 'Lettres minuscules, chiffres et tirets uniquement (sans tiret au début ni à la fin).' };
  }
  if (RESERVED_SUBDOMAINS.includes(normalized)) {
    return { valid: false, normalized, error: 'Ce nom d’utilisateur est réservé. Choisissez-en un autre.' };
  }
  return { valid: true, normalized };
}

function checkPassword(password) {
  if (!password) return 'Le mot de passe est obligatoire.';
  if (password.length < 6) return 'Le mot de passe doit contenir au moins 6 caractères.';
  return null;
}

/* ── Parrainage (mêmes règles que le site) ─────────────────────── */

async function issuePersonalCode(admin, userId, userName, displayName) {
  try {
    const base = (userName || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) || `zifek${userId}`;
    const { data: rows } = await admin.from('users').select('referral_code').limit(5000);
    const taken = new Set(
      ((rows || []))
        .map((r) => String(r.referral_code || '').trim().toLowerCase())
        .filter(Boolean),
    );
    let code = '';
    for (let i = 1; i <= 999; i += 1) {
      const candidate = `${base}${i}`;
      if (!taken.has(candidate)) {
        code = candidate;
        break;
      }
    }
    if (!code) code = `${base}${String(Date.now()).slice(-3)}`;

    const { error } = await admin.from('users').update({ referral_code: code }).eq('id', userId);
    if (error) return null;

    try {
      await admin.from('parrainage_codes').insert({
        code: code.toUpperCase(),
        type_partenaire: 'commerce',
        owner_id: userId,
        partner_name: (displayName || '').slice(0, 120),
        pourcentage: 10,
        mois_gratuits: 0,
        actif: true,
        description: 'Code personnel de parrainage',
      });
    } catch {
      /* registre best-effort : le code reste sur le compte */
    }
    return code;
  } catch {
    return null;
  }
}

async function attachReferral(admin, userId, rawCode) {
  const entered = str(rawCode);
  if (!entered) return null;
  try {
    const { data } = await admin
      .from('parrainage_codes')
      .select('id, code, owner_id, mois_gratuits')
      .ilike('code', entered)
      .eq('actif', true)
      .limit(1);
    const row = ((data || []))[0];
    if (!row) return null;
    const parrainId = row.owner_id == null ? null : Number(row.owner_id);
    if (parrainId === userId) return null;
    await admin
      .from('users')
      .update({
        code_parrainage: row.code,
        parrain_id: parrainId,
        parrainage_mois_gratuits: Number(row.mois_gratuits) || 0,
      })
      .eq('id', userId);
    return { code: row.code, parrain_id: parrainId };
  } catch {
    return null;
  }
}

/* ── Données de référence du formulaire d’inscription ───────────
 *
 * Aucune liste n’est écrite en dur dans l’application : les types de
 * compte, les pays et les villes sont lus ici, dans les MÊMES tables
 * que le site web (typecompte, pays, ville). L’application affiche donc
 * exactement les valeurs que le serveur acceptera à l’inscription.
 */

async function proposableAccountTypes(admin) {
  const { data, error } = await admin
    .from('typecompte')
    .select('id, nom, capacites, page, ordre, statustypecompte, actif, parent_id')
    .order('ordre', { ascending: true });
  if (error) return { error: error.message };
  const types = ((data || []))
    .filter((row) => Number(row.statustypecompte ?? 0) === 0 && row.actif !== false && row.parent_id == null)
    .map((row) => ({
      id: Number(row.id),
      nom: String(row.nom || ''),
      capacites: row.capacites ?? null,
      page: row.page ?? null,
    }));
  return { types };
}

function paysView(row) {
  return {
    id: Number(row.id),
    nom: row.nom_pays ?? null,
    codepays: row.codepays == null ? null : Number(row.codepays),
    iso2: row.iso2 ?? null,
    iso3: row.iso3 ?? null,
    monnaie: row.currency_code ?? null,
  };
}

/** Villes dédoublonnées (même nom) et triées comme sur le site web. */
function uniqueCities(rows) {
  const seen = new Set();
  const out = [];
  ((rows || [])).forEach((row) => {
    const nom = String(row.nom_ville || '').trim();
    if (!nom) return;
    const key = nom.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push({
      id: Number(row.id),
      nom,
      codepays: row.id_pays == null ? null : Number(row.id_pays),
    });
  });
  return out.sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
}

async function activeCountries(admin) {
  const { data, error } = await admin
    .from('pays')
    .select('id, nom_pays, codepays, iso2, iso3, currency_code, is_active')
    .order('nom_pays', { ascending: true });
  if (error) return { error: error.message };
  const pays = ((data || []))
    .filter((row) => Number(row.is_active ?? 1) !== 0)
    .map(paysView);
  return { pays };
}

async function citiesOfCountry(admin, codepays) {
  if (codepays == null) return { villes: [] };
  const { data, error } = await admin
    .from('ville')
    .select('id, nom_ville, id_pays')
    .eq('id_pays', Number(codepays))
    .order('nom_ville', { ascending: true });
  if (error) return { error: error.message };
  return { villes: uniqueCities(data) };
}

/** Retrouve un pays par id, indicatif ou nom — puis sa forme canonique. */
async function resolveCountry(admin, body) {
  const paysId = num(body.pays_id);
  const codepays = num(body.codepays);
  const label = str(body.pays) || str(body.country);
  if (paysId == null && codepays == null && !label) return { pays: null, nom: '' };

  const base = admin
    .from('pays')
    .select('id, nom_pays, codepays, iso2, iso3, currency_code, is_active')
    .limit(1);
  let res;
  if (paysId != null && paysId > 0) res = await base.eq('id', paysId);
  else if (codepays != null) res = await base.eq('codepays', codepays);
  else res = await base.ilike('nom_pays', label);

  const row = ((res && res.data) || [])[0] || null;
  if (!row) {
    return {
      pays: null,
      nom: '',
      error: 'Pays inconnu. Utilisez GET /reference/pays et envoyez « pays » (nom), « pays_id » ou « codepays ».',
    };
  }
  if (Number(row.is_active ?? 1) === 0) {
    return { pays: null, nom: '', error: 'Ce pays n’est pas ouvert à l’inscription.' };
  }
  return { pays: paysView(row), nom: String(row.nom_pays || label).trim() };
}

/** Vérifie que la ville appartient bien au pays choisi. */
async function resolveCity(admin, body, country) {
  const villeId = num(body.ville_id);
  const label = str(body.ville) || str(body.city);
  if (villeId == null && !label) return { ville: '' };
  if (!country) {
    return { ville: '', error: 'Choisissez d’abord le pays : une ville est toujours rattachée à un pays.' };
  }

  const base = admin
    .from('ville')
    .select('id, nom_ville, id_pays')
    .eq('id_pays', Number(country.codepays))
    .limit(1);
  const res = villeId != null && villeId > 0 ? await base.eq('id', villeId) : await base.ilike('nom_ville', label);
  const row = ((res && res.data) || [])[0] || null;
  if (!row) {
    return {
      ville: '',
      error: `Aucune ville « ${label || villeId} » pour ${country.nom}. Utilisez GET /reference/villes?codepays=${country.codepays}.`,
    };
  }
  return { ville: String(row.nom_ville || label).trim() };
}

function referenceMeta(extra) {
  return {
    version: API_VERSION,
    source: 'typecompte + pays + ville',
    rule: 'Les listes du formulaire viennent du backend : la même valeur affichée est celle acceptée à l’inscription.',
    ...(extra || {}),
  };
}

async function handleReferenceTypeComptes(admin) {
  const result = await proposableAccountTypes(admin);
  if (result.error) return fail(500, 'reference_unavailable', 'Types de compte indisponibles : ' + result.error);
  return json({
    success: true,
    data: { types: result.types, default_typecompte: 3 },
    meta: referenceMeta({ total: result.types.length }),
  });
}

async function handleReferencePays(admin) {
  const result = await activeCountries(admin);
  if (result.error) return fail(500, 'reference_unavailable', 'Pays indisponibles : ' + result.error);
  const defaultPays = result.pays.find((p) => p.id === 1) || result.pays[0] || null;
  return json({
    success: true,
    data: { pays: result.pays, default_pays: defaultPays },
    meta: referenceMeta({ total: result.pays.length }),
  });
}

async function handleReferenceVilles(admin, url) {
  const resolved = await resolveCountry(admin, { pays: url.searchParams.get('pays'), pays_id: url.searchParams.get('pays_id'), codepays: url.searchParams.get('codepays') });
  if (resolved.error) return fail(422, 'missing_country', resolved.error);
  const cities = await citiesOfCountry(admin, resolved.pays.codepays);
  if (cities.error) return fail(500, 'reference_unavailable', 'Villes indisponibles : ' + cities.error);
  return json({
    success: true,
    data: { pays: resolved.pays, villes: cities.villes },
    meta: referenceMeta({ total: cities.villes.length }),
  });
}

async function handleReferenceSignup(admin, url) {
  const [typesResult, paysResult] = await Promise.all([proposableAccountTypes(admin), activeCountries(admin)]);
  if (typesResult.error) return fail(500, 'reference_unavailable', 'Types de compte indisponibles : ' + typesResult.error);
  if (paysResult.error) return fail(500, 'reference_unavailable', 'Pays indisponibles : ' + paysResult.error);

  const wanted = str(url.searchParams.get('pays_id'));
  const fallback = paysResult.pays.find((p) => p.id === 1) || paysResult.pays[0] || null;
  const chosen = wanted ? paysResult.pays.find((p) => String(p.id) === wanted) || fallback : fallback;
  const cities = await citiesOfCountry(admin, chosen ? chosen.codepays : null);

  return json({
    success: true,
    data: {
      roles: [
        { valeur: 'client', libelle: 'Client', typecompte: CLIENT_TYPE_COMPTE },
        { valeur: 'commerce', libelle: 'Commerce / professionnel', typecompte: 3 },
      ],
      types: typesResult.types,
      pays: paysResult.pays,
      default_pays: chosen,
      villes: cities.villes || [],
      villes_endpoint: '/reference/villes?codepays=' + (chosen ? chosen.codepays : '{codepays}'),
      required_fields: ['role', 'user_name', 'email', 'password'],
      optional_fields: ['name', 'telephone', 'nomcommerce', 'typecompte', 'pays', 'pays_id', 'codepays', 'ville', 'ville_id', 'monnaie', 'langue', 'code_parrainage'],
    },
    meta: referenceMeta({ types: typesResult.types.length, pays: paysResult.pays.length, villes: (cities.villes || []).length }),
  });
}

/* ── Inscription ───────────────────────────────────────────────── */

async function handleRegister(req, admin) {
  const body = (await req.json().catch(() => undefined)) || {};

  const roleRaw = str(body.role).toLowerCase();
  const isCommerce = ['commerce', 'commercant', 'commerçant', 'merchant', 'vendeur', 'boutique', 'business', 'pro'].includes(roleRaw);
  const isClient = ['client', 'customer', ''].includes(roleRaw);
  if (!isClient && !isCommerce) {
    return fail(422, 'invalid_role', 'role doit valoir « client » ou « commerce ».');
  }

  const userNameCheck = validateUsername(str(body.user_name));
  if (!userNameCheck.valid) return fail(422, 'invalid_username', userNameCheck.error || 'Nom d’utilisateur invalide.');
  const userName = userNameCheck.normalized;

  const email = str(body.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail(422, 'invalid_email', 'Adresse e-mail invalide.');

  const password = str(body.password);
  const passwordError = checkPassword(password);
  if (passwordError) return fail(422, 'invalid_password', passwordError);

  const name = str(body.name) || userName;
  const telephone = str(body.telephone) || str(body.phone);
  const nomcommerce = str(body.nomcommerce) || str(body.company) || (isCommerce ? name : '');

  // Pays et ville : mêmes tables que le site. Une valeur inconnue est
  // refusée pour ne jamais créer un compte avec une localisation inventée.
  const country = await resolveCountry(admin, body);
  if (country.error) return fail(422, 'invalid_pays', country.error);
  const city = await resolveCity(admin, body, country.pays);
  if (city.error) return fail(422, 'invalid_ville', city.error);
  const pays = country.nom || '';
  const ville = city.ville || '';

  const { data: existingEmail } = await admin.from('users').select('id').eq('email', email).limit(1);
  if ((existingEmail || []).length > 0) return fail(409, 'email_taken', 'Cet e-mail est déjà utilisé.');

  const { data: existingName } = await admin.from('users').select('id').ilike('user_name', userName).limit(1);
  if ((existingName || []).length > 0) return fail(409, 'username_taken', 'Ce nom d’utilisateur est déjà pris.');

  const passwordHash = bcrypt.hashSync(password, 10);

  // Type de compte : client = 6 (comme le site), commerce = type fourni,
  // contrôlé contre la table `typecompte` (aucun identifiant inventé).
  const requestedType = num(body.typecompte);
  let typecompte = CLIENT_TYPE_COMPTE;
  let typeName = 'Client';
  if (isCommerce) {
    const offered = await proposableAccountTypes(admin);
    const list = offered.types || [];
    const wanted = requestedType != null && requestedType > 0 ? requestedType : 3;
    const match = list.find((t) => t.id === wanted);
    if (!match) {
      return fail(422, 'invalid_typecompte', 'Ce type de compte n’est pas proposé à l’inscription.', {
        allowed_typecomptes: list.map((t) => ({ id: t.id, nom: t.nom })),
      });
    }
    typecompte = match.id;
    typeName = match.nom || str(body.type) || 'Boutique';
  }

  let defaultThemeId = 1;
  let defaultThemeName = 'Business Moderne';
  if (isCommerce) {
    try {
      const { data: settings } = await admin.from('zifek').select('default_theme_id').limit(1).maybeSingle();
      const parsed = num(settings && settings.default_theme_id);
      if (parsed != null && parsed > 0) {
        defaultThemeId = parsed;
        const { data: theme } = await admin.from('sitewebtheme').select('titre').eq('id', parsed).maybeSingle();
        if (theme && theme.titre) defaultThemeName = String(theme.titre);
      }
    } catch {
      /* thème par défaut best-effort */
    }
  }

  const payload = {
    user_name: userName,
    email,
    password: passwordHash,
    name,
    nomcommerce,
    telephone,
    type: typeName,
    typecompte,
    Pays: pays,
    Ville: ville,
    monaie: str(body.monnaie) || (country.pays && country.pays.monnaie) || 'MAD',
    langue: str(body.langue) || 'fr',
    active: 1,
    package: 0,
    payant: isCommerce ? 1 : 0,
    theme: String(defaultThemeId),
  };
  if (!isCommerce) payload.etatsousdomaine = 0;

  const { data: created, error } = await admin.from('users').insert(payload).select('*');
  if (error || !created || created.length === 0) {
    return fail(500, 'registration_failed', 'Création du compte impossible : ' + ((error && error.message) || 'erreur inconnue'));
  }
  const newUser = created[0];
  const userId = Number(newUser.id);

  if (isCommerce) {
    try {
      await admin.from('sitewebthemeactuelle').insert({
        idtheme: defaultThemeId,
        nomtheme: defaultThemeName,
        idcommerce: userId,
        prix: '0',
        status: 'active',
      });
    } catch {
      /* best-effort */
    }
  }

  const personalCode = await issuePersonalCode(admin, userId, userName, nomcommerce || name);
  if (personalCode) newUser.referral_code = personalCode;
  const referral = await attachReferral(admin, userId, str(body.code_parrainage));
  if (referral) {
    newUser.code_parrainage = referral.code;
    newUser.parrain_id = referral.parrain_id;
  }

  // Traçabilité : on note explicitement qu’un compte a été créé depuis
  // l’application mobile (le site et l’app partagent la même table users).
  try {
    await admin.from('user_audit_log').insert({
      user_id: userId,
      category: 'account',
      action: 'mobile_register',
      description: `Compte ${typeName} créé depuis l’application mobile Zifek`,
      actor_id: userId,
      metadata: {
        source: 'zifek_mobile_api',
        platform: str(req.headers.get('x-zifek-app')) || null,
        app_version: str(req.headers.get('x-zifek-version')) || null,
        typecompte,
        pays,
        ville,
      },
    });
  } catch {
    /* journal best-effort : la création du compte ne doit jamais en dépendre */
  }

  const session = await issueSession(admin, userId, readDevice(body, req), req);
  const account = await accountInfo(admin, newUser);

  return json({
    success: true,
    data: {
      token: session.token,
      token_type: 'Bearer',
      expires_at: session.expires_at,
      user: publicUser(newUser),
      account,
      account_kind: account.kind,
    },
    meta: { version: API_VERSION, source: 'zifek_mobile' },
  }, 201);
}

/* ── Connexion ─────────────────────────────────────────────────── */

async function handleLogin(req, admin) {
  const body = (await req.json().catch(() => undefined)) || {};
  const identifier = str(body.identifier) || str(body.email) || str(body.user_name);
  const password = str(body.password);
  if (!identifier || !password) {
    return fail(422, 'missing_credentials', 'identifiant et mot de passe sont obligatoires.');
  }

  const { data: byEmail } = await admin.from('users').select('*').eq('email', identifier.toLowerCase()).eq('active', 1).limit(1);
  let found = ((byEmail || []))[0] || null;
  if (!found) {
    const { data: byName } = await admin.from('users').select('*').ilike('user_name', identifier).eq('active', 1).limit(1);
    found = ((byName || []))[0] || null;
  }
  if (!found) return fail(401, 'invalid_credentials', 'Identifiant ou mot de passe incorrect.');

  const storedHash = typeof found.password === 'string' ? found.password : '';
  if (!storedHash) return fail(401, 'invalid_credentials', 'Identifiant ou mot de passe incorrect.');

  let ok = false;
  if (storedHash.startsWith('$2')) {
    ok = bcrypt.compareSync(password, storedHash);
  } else {
    ok = md5(password) === storedHash;
    if (ok) {
      // Migration silencieuse vers bcrypt, comme sur le site.
      const upgraded = bcrypt.hashSync(password, 10);
      await admin.from('users').update({ password: upgraded }).eq('id', found.id);
    }
  }
  if (!ok) return fail(401, 'invalid_credentials', 'Identifiant ou mot de passe incorrect.');

  const userId = Number(found.id);
  const session = await issueSession(admin, userId, readDevice(body, req), req);
  const account = await accountInfo(admin, found);

  return json({
    success: true,
    data: {
      token: session.token,
      token_type: 'Bearer',
      expires_at: session.expires_at,
      user: publicUser(found),
      account,
      account_kind: account.kind,
    },
    meta: { version: API_VERSION, source: 'zifek_mobile' },
  });
}

async function handleLogout(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  await admin
    .from('zifek_mobile_sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', auth.session.id);
  return json({ success: true, data: { revoked: true } });
}

/* ── Profil ────────────────────────────────────────────────────── */

async function handleMe(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const account = await accountInfo(admin, auth.user);
  return json({
    success: true,
    data: {
      user: publicUser(auth.user),
      account,
      session: {
        device_name: auth.session.device_name,
        platform: auth.session.platform,
        app_version: auth.session.app_version,
        expires_at: auth.session.expires_at,
      },
    },
    meta: { version: API_VERSION, source: 'zifek_mobile' },
  });
}

const PROFILE_FIELDS = [
  'name', 'telephone', 'image', 'imageaboutus', 'description', 'aboutus',
  'Pays', 'Ville', 'Quartier', 'adresse', 'langue', 'monaie',
  'nomcommerce', 'horaires', 'horaires_json', 'lienfacebook', 'lieninstagram',
  'lientiktok', 'lientwitter', 'lienlinkedin', 'lienyoutube',
];

async function handleUpdateMe(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const body = (await req.json().catch(() => undefined)) || {};

  const patch = {};
  PROFILE_FIELDS.forEach((field) => {
    if (body[field] === undefined) return;
    patch[field] = body[field];
  });

  // Alias pratiques du formulaire mobile : même valeur, autre nom de champ.
  if (patch.name === undefined) {
    const alias = str(body.full_name) || str(body.nom_complet);
    if (alias) patch.name = alias;
  }
  if (patch.telephone === undefined) {
    const alias = str(body.phone) || str(body.tel) || str(body.mobile) || str(body.whatsapp);
    if (alias) patch.telephone = alias;
  }
  if (patch.adresse === undefined) {
    const alias = str(body.address);
    if (alias) patch.adresse = alias;
  }

  // E-mail : même contrôle qu’à l’inscription, et jamais deux comptes identiques.
  if (body.email !== undefined) {
    const email = str(body.email).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return fail(422, 'invalid_email', 'Adresse e-mail invalide.');
    }
    if (email !== str(auth.user.email).toLowerCase()) {
      const { data: taken } = await admin
        .from('users')
        .select('id')
        .eq('email', email)
        .neq('id', Number(auth.user.id))
        .limit(1);
      if ((taken || []).length > 0) return fail(409, 'email_taken', 'Cet e-mail est déjà utilisé par un autre compte.');
      patch.email = email;
    }
  }

  // Nom d’utilisateur : normalisé comme à l’inscription, puis rendu unique.
  if (body.user_name !== undefined) {
    const check = validateUsername(str(body.user_name));
    if (!check.valid) return fail(422, 'invalid_username', check.error || 'Nom d’utilisateur invalide.');
    if (check.normalized !== str(auth.user.user_name).toLowerCase()) {
      const { data: taken } = await admin
        .from('users')
        .select('id')
        .ilike('user_name', check.normalized)
        .neq('id', Number(auth.user.id))
        .limit(1);
      if ((taken || []).length > 0) return fail(409, 'username_taken', 'Ce nom d’utilisateur est déjà pris.');
      patch.user_name = check.normalized;
    }
  }

  if (Object.keys(patch).length === 0) {
    return fail(422, 'nothing_to_update', 'Aucun champ modifiable fourni.', {
      allowed: [...PROFILE_FIELDS, 'email', 'user_name', 'full_name', 'phone', 'address'],
    });
  }

  const { data, error } = await admin.from('users').update(patch).eq('id', auth.user.id).select('*');
  if (error || !data || data.length === 0) {
    return fail(500, 'update_failed', 'Mise à jour impossible : ' + ((error && error.message) || 'erreur inconnue'));
  }
  return json({
    success: true,
    data: { user: publicUser(data[0]), updated_fields: Object.keys(patch) },
    meta: {
      version: API_VERSION,
      source: 'users',
      rule: 'La photo de profil se change via POST /me/avatar ; l’e-mail et le nom d’utilisateur restent uniques sur toute la plateforme.',
    },
  });
}

/* ── Historique ────────────────────────────────────────────────── */

async function handleSummary(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const email = str(user.email);

  const ordersReq = admin.from('commande').select('id', { count: 'exact', head: true }).eq('user_id', String(user.id));
  const bookResaReq = admin.from('hebergement_reservations').select('id', { count: 'exact', head: true }).eq('customer_id', Number(user.id));
  const apptsReq = email
    ? admin.from('booking_appointments').select('id', { count: 'exact', head: true }).ilike('email', email)
    : Promise.resolve({ count: 0 });

  const [orders, resa, appts] = await Promise.all([ordersReq, bookResaReq, apptsReq]);

  return json({
    success: true,
    data: {
      user_id: Number(user.id),
      solde: Number(user.solde ?? 0),
      monaie: user.monaie ?? 'MAD',
      loyalty_points: 0,
      counts: {
        orders: orders.count ?? 0,
        hebergement_reservations: resa.count ?? 0,
        appointments: (appts && appts.count) || 0,
      },
      note: 'Les compteurs portent uniquement sur les enregistrements réellement liés au compte (identifiant ou e-mail).',
    },
    meta: { version: API_VERSION, source: 'zifek_mobile' },
  });
}

async function collectOrders(admin, userId, email, limit) {
  const queries = [
    admin.from('commande').select('*').eq('user_id', String(userId)).order('date_time', { ascending: false }).limit(limit),
  ];
  if (email) {
    queries.push(admin.from('commande').select('*').ilike('email', email).order('date_time', { ascending: false }).limit(limit));
  }
  const results = await Promise.all(queries);
  const map = new Map();
  results.forEach((res) => {
    ((res.data || [])).forEach((row) => {
      const id = Number(row.id);
      if (Number.isFinite(id)) map.set(id, row);
    });
  });
  return [...map.values()]
    .sort((a, b) => {
      const da = a.date_time ? new Date(String(a.date_time)).getTime() : 0;
      const db = b.date_time ? new Date(String(b.date_time)).getTime() : 0;
      return db - da;
    })
    .slice(0, limit);
}

async function handleOrders(req, admin, url) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 20, 1), 50);
  const offset = Math.max(num(url.searchParams.get('offset')) ?? 0, 0);

  const rows = await collectOrders(admin, Number(auth.user.id), str(auth.user.email), limit + offset);
  const page = rows.slice(offset, offset + limit);
  const ids = page.map((r) => Number(r.id)).filter((n) => Number.isFinite(n));
  const itemsByOrder = new Map();
  if (ids.length > 0) {
    const { data: items } = await admin.from('details_commande').select('*').in('id_commande', ids);
    ((items || [])).forEach((item) => {
      const key = Number(item.id_commande);
      const list = itemsByOrder.get(key) || [];
      list.push(item);
      itemsByOrder.set(key, list);
    });
  }

  return json({
    success: true,
    data: {
      orders: page.map((row) => ({
        id: Number(row.id),
        titre: row.titre ?? null,
        typecommande: row.typecommande ?? null,
        vendeur_id: row.idvendeur ?? null,
        vendeur: row.nom ?? null,
        client: row.nomclient ?? null,
        date: row.date_time ?? null,
        monaie: row.monaie ?? null,
        paye: row.sommepayee ?? null,
        restant: row.restant ?? null,
        methode_paiement: row.methodepayment ?? null,
        statut_client: row.statut_com_client ?? null,
        statut_vendeur: row.statut_com_vendeur ?? null,
        statut_livreur: row.statut_com_livreur ?? null,
        details: row.details ?? null,
        detailssup: row.detailssup ?? null,
        product_id: row.product_id ?? null,
        items: itemsByOrder.get(Number(row.id)) || [],
      })),
    },
    meta: { returned: page.length, limit, offset, version: API_VERSION, source: 'commande + details_commande' },
  });
}

async function handleReservations(req, admin, url) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const email = str(user.email);
  const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 20, 1), 50);

  const resaQueries = [
    admin.from('hebergement_reservations').select('*').eq('customer_id', Number(user.id)).order('created_at', { ascending: false }).limit(limit),
  ];
  if (email) {
    resaQueries.push(
      admin.from('hebergement_reservations').select('*').ilike('guest_email', email).order('created_at', { ascending: false }).limit(limit),
    );
  }

  const [resaResults, apptResult] = await Promise.all([
    Promise.all(resaQueries),
    email
      ? admin.from('booking_appointments').select('*').ilike('email', email).order('date', { ascending: false }).limit(limit)
      : Promise.resolve({ data: [] }),
  ]);

  const resaMap = new Map();
  resaResults.forEach((res) => {
    ((res.data || [])).forEach((row) => {
      const id = Number(row.id);
      if (Number.isFinite(id)) resaMap.set(id, row);
    });
  });
  const reservations = [...resaMap.values()];

  const propertyIds = [...new Set(reservations.map((r) => Number(r.property_id)).filter((n) => Number.isFinite(n) && n > 0))];
  const propertyNames = new Map();
  if (propertyIds.length > 0) {
    const { data: props } = await admin.from('hebergement_properties').select('id, name, city').in('id', propertyIds);
    ((props || [])).forEach((p) => {
      propertyNames.set(Number(p.id), { name: String(p.name || ''), city: p.city ? String(p.city) : null });
    });
  }

  return json({
    success: true,
    data: {
      hebergements: reservations.map((row) => {
        const property = propertyNames.get(Number(row.property_id)) || null;
        return {
          id: Number(row.id),
          logement: property ? property.name : null,
          ville: property ? property.city : null,
          property_id: Number(row.property_id),
          unite_id: row.unit_id ?? null,
          arrivee: row.check_in ?? null,
          depart: row.check_out ?? null,
          personnes: row.guests ?? null,
          nuits: row.nights ?? null,
          total: row.total ?? null,
          monaie: row.currency ?? null,
          statut: row.status ?? null,
          paiement: row.payment_status ?? null,
          cree_le: row.created_at ?? null,
        };
      }),
      rendez_vous: (apptResult && apptResult.data) || [],
    },
    meta: { version: API_VERSION, source: 'hebergement_reservations + booking_appointments' },
  });
}

/* ── Navigation dictée par le backend ──────────────────────────── */

async function handleNavigation(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;

  const items = await navigationItemsFor(admin, user.typecompte);
  const installed = await installedApps(admin, user);
  const installedSlugs = new Set(installed.filter((app) => app.active).map((app) => app.slug));

  const visible = items.filter((item) => {
    if (item.kind === 'app' && item.app_source === 'appstore') return installedSlugs.has(item.app_slug);
    return true;
  });

  const groups = [];
  const byKey = new Map();
  visible.forEach((item) => {
    if (!byKey.has(item.group_key)) {
      const group = { key: item.group_key, label: item.group_label, items: [] };
      byKey.set(item.group_key, group);
      groups.push(group);
    }
    byKey.get(item.group_key).items.push(serializeNavItem(item));
  });

  // Révision du catalogue : l’application peut la comparer à celle qu’elle a
  // en cache et ne recharger que si quelque chose a réellement changé.
  const revision = items.reduce((max, item) => {
    const value = String(item.updated_at || '');
    return value > max ? value : max;
  }, '');

  return json({
    success: true,
    data: {
      account: await accountInfo(admin, user),
      groups,
      total: visible.length,
      apps_installed: installed.filter((app) => app.active).length,
      revision: revision || null,
    },
    meta: {
      version: API_VERSION,
      source: 'zifek_navigation_items + zifek_navigation_access',
      revision: revision || null,
      rule: 'Aucun menu n’est décidé par l’application : elle affiche uniquement ce que le backend autorise pour ce type de compte.',
    },
  });
}

/* ── Photos envoyées depuis le téléphone ────────────────────────
 *
 * Une photo de produit ne peut pas être envoyée « en clair » dans le
 * formulaire : on reçoit le contenu (data URL base64), on l'écrit dans le
 * MÊME stockage média que le site (SeaweedFS), puis on renvoie l'URL
 * publique définitive. Le produit ou le service est ensuite enregistré avec
 * cette URL — exactement comme une fiche créée dans le dashboard.
 */

const SW_ENDPOINT = (Deno.env.get('SEAWEEDFS_ENDPOINT') || 'https://seaweedfs-oriq.srv1134875.hstgr.cloud/').replace(/\/+$/, '');
const SW_ACCESS_KEY = Deno.env.get('SEAWEEDFS_ACCESS_KEY') || '475EaexzEXNjXUtZFxBR';
const SW_SECRET_KEY = Deno.env.get('SEAWEEDFS_SECRET_KEY') || 'fQDZDREd3jtDsmyQ5vnGe7TjIKO8FFTq';
const SW_BUCKET = Deno.env.get('SEAWEEDFS_BUCKET') || 'product-media';
const SW_REGION = 'us-east-1';
const SW_SERVICE = 's3';
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const PHOTO_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];

function swHex(buffer) {
  return Array.from(new Uint8Array(buffer)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function swSha256(data) {
  const buf = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return swHex(await crypto.subtle.digest('SHA-256', buf));
}

async function swHmac(secret, data) {
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return new Uint8Array(sig);
}

/** Requête signée (AWS SigV4) vers le stockage média de la plateforme. */
async function swSend(method, s3Path, extraHeaders, payload) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const host = new URL(SW_ENDPOINT).host;
  const payloadHash = await swSha256(payload);
  const headers = { Host: host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate, ...extraHeaders };

  const lower = {};
  Object.keys(headers).forEach((key) => {
    if (headers[key] === undefined || headers[key] === null) return;
    lower[key.toLowerCase()] = String(headers[key]).trim();
  });
  const sortedNames = Object.keys(lower).sort();
  const signedHeaders = sortedNames.join(';');
  const canonicalHeaders = sortedNames.map((key) => `${key}:${lower[key]}`).join('\n') + '\n';
  const canonicalRequest = [method, s3Path, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const scope = `${dateStamp}/${SW_REGION}/${SW_SERVICE}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, await swSha256(canonicalRequest)].join('\n');

  const kDate = await swHmac(new TextEncoder().encode('AWS4' + SW_SECRET_KEY), dateStamp);
  const kRegion = await swHmac(kDate, SW_REGION);
  const kService = await swHmac(kRegion, SW_SERVICE);
  const kSigning = await swHmac(kService, 'aws4_request');
  const signature = swHex(await swHmac(kSigning, stringToSign));

  headers.Authorization = `AWS4-HMAC-SHA256 Credential=${SW_ACCESS_KEY}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return await fetch(`${SW_ENDPOINT}${s3Path}`, {
    method,
    headers,
    body: method === 'HEAD' || method === 'GET' ? undefined : payload,
  });
}

function photoExtension(contentType) {
  const type = String(contentType || '').toLowerCase();
  if (type.includes('png')) return 'png';
  if (type.includes('webp')) return 'webp';
  if (type.includes('gif')) return 'gif';
  return 'jpg';
}

/** Décode une photo (data URL ou base64 brut) et l'écrit dans le stockage. */
async function storePhonePhoto(user, raw, folder) {
  let base64 = String(raw || '').trim();
  let contentType = 'image/jpeg';
  const match = base64.match(/^data:([^;]+);base64,(.*)$/s);
  if (match) {
    contentType = match[1].toLowerCase();
    base64 = match[2];
  }
  if (!PHOTO_TYPES.includes(contentType)) {
    return { error: 'Format de photo non accepté (JPEG, PNG, WebP ou GIF).' };
  }
  base64 = base64.replace(/\s/g, '');
  if (!base64) return { error: 'Photo vide.' };

  let binary = '';
  try {
    binary = atob(base64);
  } catch {
    return { error: 'Photo illisible (encodage invalide).' };
  }
  if (binary.length > MAX_PHOTO_BYTES) return { error: 'Photo trop volumineuse (8 Mo maximum).' };

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);

  const safeFolder = `users/${Number(user.id)}/${String(folder || 'products').replace(/[^a-z0-9-]/gi, '') || 'products'}`;
  const objectPath = `${safeFolder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${photoExtension(contentType)}`;
  const resp = await swSend('PUT', `/${SW_BUCKET}/${objectPath}`, {
    'Content-Type': contentType,
    'x-amz-acl': 'public-read',
  }, bytes);
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    return { error: `Le stockage a refusé la photo (${resp.status})${detail ? ' : ' + detail.slice(0, 120) : ''}.` };
  }
  return { url: `${SW_ENDPOINT}/${SW_BUCKET}/${objectPath}`, contentType };
}

/**
 * Normalise un envoi de photos : une valeur « data:… » est téléversée puis
 * remplacée par son URL publique. Un simple texte (URL déjà en ligne) est
 * conservé tel quel.
 */
async function hydrateMediaPayload(user, raw) {
  if (raw === undefined || raw === null) return undefined;
  const list = Array.isArray(raw) ? raw : [raw];
  const out = [];
  for (const entry of list) {
    if (!entry) continue;
    const rawUrl = typeof entry === 'string' ? entry : String(entry.url || entry.data || '');
    const fallbackType = typeof entry === 'object' && entry && typeof entry.type === 'string' ? entry.type : 'image';
    if (!rawUrl) continue;
    if (rawUrl.startsWith('data:')) {
      // eslint-disable-next-line no-await-in-loop
      const stored = await storePhonePhoto(user, rawUrl, 'products');
      if (stored.error) throw new Error(stored.error);
      out.push({ url: stored.url, type: fallbackType || 'image' });
    } else {
      out.push({ url: rawUrl.trim(), type: fallbackType || 'image' });
    }
  }
  return out.length > 0 ? out : null;
}

/** Une photo unique (image de service / couverture) depuis le téléphone. */
async function hydrateSingleImage(user, raw, folder) {
  const value = str(raw);
  if (!value) return null;
  if (!value.startsWith('data:')) return value;
  const stored = await storePhonePhoto(user, value, folder || 'services');
  if (stored.error) throw new Error(stored.error);
  return stored.url;
}

/* ── Alerte de commande mobile au marchand ─────────────────────── */

/**
 * Prévient le marchand qu'une commande arrive depuis l'application :
 *   • une notification dans sa cloche (table `notifications`),
 *   • une vraie notification système (Web Push / OneSignal) via `send-push`.
 * Best-effort : la commande ne doit jamais échouer parce que l'alerte a raté.
 */
async function pushMobileOrderToSeller(admin, sellerId, payload) {
  const seller = Number(sellerId);
  if (!Number.isFinite(seller) || seller <= 0) return;
  const message = `Nouvelle commande depuis l’application : ${payload.buyer} · ${payload.total} ${payload.currency} (${payload.count} article${payload.count > 1 ? 's' : ''})`;
  try {
    await admin.from('notifications').insert({
      user_id: seller,
      sender_id: Number(payload.senderId) || 0,
      publication_id: Number(payload.orderId) || 0,
      type: 'order',
      message,
      is_read: 0,
    });
  } catch {
    /* la cloche est un confort : on continue */
  }
  try {
    const base = Deno.env.get('SUPABASE_URL');
    const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!base || !key) return;
    await fetch(`${base}/functions/v1/send-push`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}`, apikey: key },
      body: JSON.stringify({
        action: 'notify',
        userId: seller,
        type: 'order',
        publicationId: Number(payload.orderId) || 0,
        title: 'Nouvelle commande (application)',
        body: message,
        tag: `mobile-order-${payload.orderId}`,
      }),
    });
  } catch {
    /* push best-effort */
  }
}

/* ── Comptes professionnels : produits, services, rendez-vous ───── */

function isClientAccount(user) {
  return Number(user.typecompte) === CLIENT_TYPE_COMPTE;
}

function normalizedMedia(raw) {
  if (!Array.isArray(raw)) return null;
  const list = raw
    .map((entry) => {
      if (typeof entry === 'string') return { url: entry.trim(), type: 'image' };
      if (entry && typeof entry === 'object' && typeof entry.url === 'string') {
        return { url: entry.url.trim(), type: typeof entry.type === 'string' ? entry.type : 'image' };
      }
      return null;
    })
    .filter((entry) => entry && entry.url);
  return list.length > 0 ? list : null;
}

function productView(row) {
  const media = Array.isArray(row.media) ? row.media : [];
  const cover = media.length > 0 && media[0] && typeof media[0].url === 'string' ? media[0].url : null;
  const sale = row.discount_enabled === true && row.discount_price != null ? Number(row.discount_price) : null;
  return {
    id: Number(row.id),
    name: row.name ?? null,
    description: row.description ?? null,
    status: row.status ?? null,
    category_id: row.category_id == null ? null : Number(row.category_id),
    pricing_mode: Number(row.pricing_mode ?? 0),
    currency: row.currency ?? null,
    price: row.price == null ? null : Number(row.price),
    price_final: sale != null ? sale : (row.price == null ? null : Number(row.price)),
    discount_enabled: row.discount_enabled === true,
    discount_price: sale,
    stock: row.stock == null ? null : Number(row.stock),
    in_stock: row.stock == null ? true : Number(row.stock) > 0,
    product_type: row.product_type ?? 'physical',
    ville: row.ville ?? null,
    pays: row.pays ?? null,
    image: cover,
    media,
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
  };
}

/**
 * Droits réels du compte : un compte client ne gère rien, un compte
 * professionnel gère ce que son type de compte autorise. Si le type de
 * compte n’exprime aucune capacité, on reste permissif (commerce standard)
 * pour ne jamais bloquer un marchand légitime.
 */
async function merchantRights(admin, user) {
  const account = await accountInfo(admin, user);
  const known = Boolean(account.capacites) || Boolean(account.page);
  const caps = account.capabilities;
  return {
    account,
    commerce: commerceIdOf(user),
    isStore: !isClientAccount(user),
    canProducts: known ? caps.products : true,
    canServices: known ? caps.services : true,
  };
}

const PRODUCT_FIELDS = [
  'name', 'description', 'price', 'stock', 'status', 'category_id', 'ville', 'pays',
  'discount_enabled', 'discount_price', 'pricing_mode', 'product_type', 'media',
];

async function handleMyProducts(req, admin, url, rawId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const rights = await merchantRights(admin, user);
  if (!rights.isStore) return fail(403, 'not_a_store', 'Ce compte client ne possède pas de catalogue.');
  if (!rights.canProducts) return fail(403, 'capability_missing', 'Ce type de compte ne gère pas de produits.');

  const commerce = rights.commerce;
  const select = 'id, name, description, status, category_id, pricing_mode, currency, price, stock, discount_enabled, discount_price, product_type, media, ville, pays, created_at, updated_at';

  if (req.method === 'GET') {
    const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 50, 1), 100);
    const query = str(url.searchParams.get('query') || url.searchParams.get('q'));
    const status = str(url.searchParams.get('status'));
    let request = admin
      .from('product_items')
      .select(select)
      .eq('idcommerce', commerce)
      .order('created_at', { ascending: false })
      .limit(limit);
    if (query) request = request.ilike('name', `%${query}%`);
    if (status) request = request.eq('status', status);
    const { data, error } = await request;
    if (error) return fail(500, 'products_unavailable', 'Lecture du catalogue impossible : ' + error.message);
    const catCache = new Map();
    const products = [];
    for (const row of ((data || []))) {
      // eslint-disable-next-line no-await-in-loop
      const categoryLabel = await categoryNameOf(admin, row.category_id, catCache);
      products.push({ ...productView(row), category_name: categoryLabel });
    }
    return json({
      success: true,
      data: { products: products },
      meta: { version: API_VERSION, source: 'product_items + product_categories', scope: 'commerce' },
    });
  }

  const body = (await req.json().catch(() => undefined)) || {};

  if (!rawId && req.method === 'POST') {
    const name = str(body.name);
    if (!name) return fail(422, 'missing_name', 'Le nom du produit est obligatoire.');
    if (!(await categoryIsKnown(admin, body.category_id))) {
      return fail(422, 'invalid_category', 'Cette catégorie n’existe pas dans le backend.', { reference_endpoint: '/reference/categories' });
    }
    const payload = {
      name,
      description: str(body.description) || null,
      price: num(body.price) ?? 0,
      stock: Math.max(0, Math.floor(num(body.stock) ?? 0)),
      status: ['active', 'draft', 'inactive'].includes(str(body.status)) ? str(body.status) : 'active',
      category_id: num(body.category_id),
      ville: str(body.ville) || user.Ville || null,
      pays: str(body.pays) || user.Pays || null,
      currency: str(body.currency) || user.monaie || 'MAD',
      discount_enabled: body.discount_enabled === true,
      discount_price: body.discount_enabled === true ? num(body.discount_price) : null,
      pricing_mode: Number(body.pricing_mode) === 1 ? 1 : 0,
      product_type: str(body.product_type) === 'digital' ? 'digital' : 'physical',
      media: null,
      idcommerce: commerce,
    };
    try {
      const hydrated = await hydrateMediaPayload(user, body.media);
      payload.media = hydrated === undefined ? null : hydrated;
    } catch (err) {
      return fail(413, 'photo_rejected', err instanceof Error ? err.message : 'Photo refusée.');
    }
    const { data, error } = await admin.from('product_items').insert(payload).select(select);
    if (error || !data || data.length === 0) {
      return fail(500, 'product_create_failed', 'Création impossible : ' + ((error && error.message) || 'erreur inconnue'));
    }
    return json({ success: true, data: { product: productView(data[0]) } }, 201);
  }

  const id = num(rawId);
  if (id == null || id <= 0) return fail(422, 'invalid_product', 'Identifiant produit invalide.');

  const { data: existing } = await admin
    .from('product_items')
    .select('id, idcommerce, name, stock')
    .eq('id', id)
    .maybeSingle();
  if (!existing) return fail(404, 'product_not_found', 'Produit introuvable.');
  if (Number(existing.idcommerce) !== commerce) {
    return fail(403, 'product_not_owned', 'Ce produit appartient à un autre commerce.');
  }

  if (req.method === 'DELETE') {
    try {
      await admin.from('product_variants').delete().eq('product_id', id);
      await admin.from('product_skus').delete().eq('product_id', id);
      await admin.from('product_custom_values').delete().eq('product_id', id);
    } catch {
      /* best-effort : les dépendances sont supprimées en cascade côté base */
    }
    const { error } = await admin.from('product_items').delete().eq('id', id);
    if (error) return fail(500, 'product_delete_failed', 'Suppression impossible : ' + error.message);
    return json({ success: true, data: { deleted: true, id } });
  }

  if (req.method === 'PATCH' || req.method === 'PUT') {
    if (body.category_id !== undefined && body.category_id !== null && body.category_id !== '') {
      if (!(await categoryIsKnown(admin, body.category_id))) {
        return fail(422, 'invalid_category', 'Cette catégorie n’existe pas dans le backend.', { reference_endpoint: '/reference/categories' });
      }
    }
    const patch = {};
    PRODUCT_FIELDS.forEach((field) => {
      if (body[field] === undefined) return;
      if (field === 'media') {
        return;
      }
      if (field === 'name') {
        const value = str(body.name);
        if (value) patch.name = value;
        return;
      }
      if (field === 'status') {
        const value = str(body.status);
        if (['active', 'draft', 'inactive'].includes(value)) patch.status = value;
        return;
      }
      if (field === 'discount_enabled') {
        patch.discount_enabled = body.discount_enabled === true;
        return;
      }
      if (field === 'product_type') {
        patch.product_type = str(body.product_type) === 'digital' ? 'digital' : 'physical';
        return;
      }
      if (field === 'description' || field === 'ville' || field === 'pays') {
        patch[field] = str(body[field]) || null;
        return;
      }
      const value = num(body[field]);
      if (value != null) patch[field] = field === 'stock' ? Math.max(0, Math.floor(value)) : value;
    });
    if (body.media !== undefined) {
      try {
        const hydrated = await hydrateMediaPayload(user, body.media);
        if (hydrated !== undefined) patch.media = hydrated;
      } catch (err) {
        return fail(413, 'photo_rejected', err instanceof Error ? err.message : 'Photo refusée.');
      }
    }
    if (Object.keys(patch).length === 0) {
      return fail(422, 'nothing_to_update', 'Aucun champ modifiable fourni.', { allowed: PRODUCT_FIELDS });
    }
    patch.updated_at = new Date().toISOString();

    const { data, error } = await admin.from('product_items').update(patch).eq('id', id).select(select);
    if (error || !data || data.length === 0) {
      return fail(500, 'product_update_failed', 'Mise à jour impossible : ' + ((error && error.message) || 'erreur inconnue'));
    }

    // Mouvement de stock tracé (même logique que le tableau de bord du site).
    if (patch.stock != null && Number(existing.stock) !== Number(patch.stock)) {
      const before = Number(existing.stock ?? 0);
      const after = Number(patch.stock);
      try {
        await admin.from('mouvementstock').insert({
          idcommerce: commerce,
          idarticle: id,
          quantiteactuelle: before,
          quantiteajouter: after - before,
          stocktotal: after,
          date: new Date().toISOString(),
          iduser: Number(user.id),
          username: user.name || user.email || `Utilisateur #${user.id}`,
          motif: str(body.stock_motif) || 'Modification depuis l’application mobile',
        });
      } catch {
        /* le stock est déjà enregistré : le journal reste best-effort */
      }
    }

    return json({ success: true, data: { product: productView(data[0]) } });
  }

  return fail(405, 'method_not_allowed', 'Utilisez GET ou POST sur /me/products, PATCH ou DELETE sur /me/products/{id}.');
}

const SERVICE_FIELDS = ['titre', 'description', 'detailssup', 'prix', 'product_image', 'ville', 'pays', 'categorie_id', 'typeservice'];

function serviceOwned(row, commerce) {
  return Number(row.owner) === commerce || Number(row.idvendeur) === commerce;
}

async function handleMyServices(req, admin, url, rawId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const rights = await merchantRights(admin, user);
  if (!rights.isStore) return fail(403, 'not_a_store', 'Ce compte client ne propose pas de services.');
  if (!rights.canServices) return fail(403, 'capability_missing', 'Ce type de compte ne gère pas de services.');

  const commerce = rights.commerce;
  const select = 'id, titre, description, detailssup, prix, product_image, ville, pays, categorie_id, typeservice, owner, idvendeur, created_at';

  if (req.method === 'GET') {
    const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 50, 1), 100);
    const { data, error } = await admin
      .from('services')
      .select(select)
      .or(`owner.eq.${commerce},idvendeur.eq.${commerce}`)
      .order('id', { ascending: false })
      .limit(limit);
    if (error) return fail(500, 'services_unavailable', 'Lecture des services impossible : ' + error.message);
    return json({
      success: true,
      data: { services: data || [] },
      meta: { version: API_VERSION, source: 'services', scope: 'commerce' },
    });
  }

  const body = (await req.json().catch(() => undefined)) || {};

  if (!rawId && req.method === 'POST') {
    const titre = str(body.titre) || str(body.title);
    if (!titre) return fail(422, 'missing_title', 'Le titre du service est obligatoire.');
    const payload = {
      titre,
      description: str(body.description) || null,
      detailssup: str(body.detailssup) || null,
      prix: num(body.prix) ?? 0,
      product_image: await hydrateSingleImage(user, body.product_image, 'services'),
      ville: str(body.ville) || user.Ville || null,
      pays: str(body.pays) || user.Pays || null,
      categorie_id: num(body.categorie_id),
      typeservice: str(body.typeservice) || null,
      owner: commerce,
      idvendeur: commerce,
      serviceouproduit: 'service',
      service: 0,
      slug: `${(str(body.slug) || titre).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60)}-${Date.now().toString().slice(-5)}`,
    };
    const { data, error } = await admin.from('services').insert(payload).select(select);
    if (error || !data || data.length === 0) {
      return fail(500, 'service_create_failed', 'Création impossible : ' + ((error && error.message) || 'erreur inconnue'));
    }
    return json({ success: true, data: { service: data[0] } }, 201);
  }

  const id = num(rawId);
  if (id == null || id <= 0) return fail(422, 'invalid_service', 'Identifiant service invalide.');

  const { data: existing } = await admin
    .from('services')
    .select('id, owner, idvendeur, titre')
    .eq('id', id)
    .maybeSingle();
  if (!existing) return fail(404, 'service_not_found', 'Service introuvable.');
  if (!serviceOwned(existing, commerce)) {
    return fail(403, 'service_not_owned', 'Ce service appartient à un autre commerce.');
  }

  if (req.method === 'DELETE') {
    const { error } = await admin.from('services').delete().eq('id', id);
    if (error) return fail(500, 'service_delete_failed', 'Suppression impossible : ' + error.message);
    return json({ success: true, data: { deleted: true, id } });
  }

  if (req.method === 'PATCH' || req.method === 'PUT') {
    const patch = {};
    SERVICE_FIELDS.forEach((field) => {
      if (body[field] === undefined) return;
      if (field === 'prix') {
        const value = num(body.prix);
        if (value != null) patch.prix = value;
        return;
      }
      if (field === 'categorie_id') {
        patch.categorie_id = num(body.categorie_id);
        return;
      }
      if (field === 'titre') {
        const value = str(body.titre);
        if (value) patch.titre = value;
        return;
      }
      patch[field] = str(body[field]) || null;
    });
    if (body.product_image !== undefined) {
      try {
        patch.product_image = await hydrateSingleImage(user, body.product_image, 'services');
      } catch (err) {
        return fail(413, 'photo_rejected', err instanceof Error ? err.message : 'Photo refusée.');
      }
    }
    if (Object.keys(patch).length === 0) {
      return fail(422, 'nothing_to_update', 'Aucun champ modifiable fourni.', { allowed: SERVICE_FIELDS });
    }
    const { data, error } = await admin.from('services').update(patch).eq('id', id).select(select);
    if (error || !data || data.length === 0) {
      return fail(500, 'service_update_failed', 'Mise à jour impossible : ' + ((error && error.message) || 'erreur inconnue'));
    }
    return json({ success: true, data: { service: data[0] } });
  }

  return fail(405, 'method_not_allowed', 'Utilisez GET ou POST sur /me/services, PATCH ou DELETE sur /me/services/{id}.');
}

async function ownedServiceIds(admin, commerce) {
  const { data } = await admin
    .from('services')
    .select('id')
    .or(`owner.eq.${commerce},idvendeur.eq.${commerce}`)
    .limit(300);
  return ((data || [])).map((row) => Number(row.id)).filter((id) => Number.isFinite(id) && id > 0);
}

async function handleMyAppointments(req, admin, url, rawId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const rights = await merchantRights(admin, user);
  if (!rights.isStore) return fail(403, 'not_a_store', 'Ce compte client ne reçoit pas de rendez-vous.');

  const commerce = rights.commerce;
  const serviceIds = await ownedServiceIds(admin, commerce);
  const select = 'id, service_id, fullname, email, phone, message, date, time, status, amount, currency, payment_status, created_at';

  if (req.method === 'GET') {
    if (serviceIds.length === 0) {
      return json({ success: true, data: { appointments: [] }, meta: { version: API_VERSION, source: 'booking_appointments' } });
    }
    const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 50, 1), 100);
    const { data, error } = await admin
      .from('booking_appointments')
      .select(select)
      .in('service_id', serviceIds)
      .order('date', { ascending: false })
      .limit(limit);
    if (error) return fail(500, 'appointments_unavailable', 'Lecture des rendez-vous impossible : ' + error.message);
    return json({
      success: true,
      data: { appointments: data || [] },
      meta: { version: API_VERSION, source: 'booking_appointments + services' },
    });
  }

  const id = num(rawId);
  if (id == null || id <= 0) return fail(422, 'invalid_appointment', 'Identifiant de rendez-vous invalide.');

  const { data: existing } = await admin
    .from('booking_appointments')
    .select('id, service_id, fullname, email, status')
    .eq('id', id)
    .maybeSingle();
  if (!existing) return fail(404, 'appointment_not_found', 'Rendez-vous introuvable.');
  if (!serviceIds.includes(Number(existing.service_id))) {
    return fail(403, 'appointment_not_owned', 'Ce rendez-vous concerne un autre commerce.');
  }

  if (req.method === 'DELETE') {
    const { error } = await admin.from('booking_appointments').delete().eq('id', id);
    if (error) return fail(500, 'appointment_delete_failed', 'Suppression impossible : ' + error.message);
    return json({ success: true, data: { deleted: true, id } });
  }

  if (req.method === 'PATCH' || req.method === 'PUT') {
    const body = (await req.json().catch(() => undefined)) || {};
    const status = str(body.status);
    if (!status) return fail(422, 'missing_status', 'Le statut est obligatoire.');
    const { data, error } = await admin
      .from('booking_appointments')
      .update({ status })
      .eq('id', id)
      .select(select);
    if (error || !data || data.length === 0) {
      return fail(500, 'appointment_update_failed', 'Mise à jour impossible : ' + ((error && error.message) || 'erreur inconnue'));
    }

    // Validation métier : on ne notifie QUE sur une vraie transition vers
    // « confirmé ». La clé d’événement est stable (type + id réel), donc un
    // second clic ne crée ni doublon de cloche ni second envoi système.
    const updated = data[0];
    const CONFIRMED_STATUSES = [
      'confirmed', 'confirm', 'confirme', 'confirmé', 'validated', 'valide', 'validé',
      'accepted', 'approved', 'accepted_by_merchant',
    ];
    const previousStatus = str(existing.status).toLowerCase();
    const nextStatus = str(updated.status).toLowerCase();
    let push = null;
    if (CONFIRMED_STATUSES.includes(nextStatus) && previousStatus !== nextStatus) {
      const customerEmail = str(updated.email || existing.email).toLowerCase();
      let customerId = null;
      if (customerEmail) {
        const { data: customer } = await admin
          .from('users')
          .select('id')
          .ilike('email', customerEmail)
          .limit(1)
          .maybeSingle();
        customerId = customer ? Number(customer.id) : null;
      }
      if (customerId) {
        push = await enqueueReservationConfirmedPush(admin, {
          customerAccountId: customerId,
          reservationId: Number(updated.id),
          reservationType: 'appointment',
          label: updated.fullname || null,
        });
      }
    }

    return json({ success: true, data: { appointment: updated, push } });
  }

  return fail(405, 'method_not_allowed', 'Utilisez GET sur /me/appointments, PATCH ou DELETE sur /me/appointments/{id}.');
}

/* ── AppStore : catalogue, installation, désinstallation ───────── */

async function handleStoreCatalog(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;

  const { data: apps, error } = await admin
    .from('appstore')
    .select('id, nom, description, image, typeapp, prix, free, nompage, active, published_version_id')
    .eq('active', 1)
    .order('nom', { ascending: true });
  if (error) return fail(500, 'store_unavailable', 'Catalogue AppStore indisponible : ' + error.message);

  let installedIds = new Set();
  let installedSlugs = new Set();
  if (!isClientAccount(user)) {
    const installed = await installedApps(admin, user);
    installedIds = new Set(((installed || [])).map((app) => Number(app.app_id)));
    installedSlugs = new Set(((installed || [])).filter((app) => app.active).map((app) => app.slug));
  }

  return json({
    success: true,
    data: {
      apps: ((apps || [])).map((app) => ({
        app_id: Number(app.id),
        slug: app.nompage,
        name: app.nom,
        description: app.description ?? null,
        image: app.image ?? null,
        typeapp: app.typeapp ?? null,
        free: Number(app.free) === 1,
        price: app.prix ?? null,
        published: app.published_version_id != null,
        installed: installedSlugs.has(app.nompage) || installedIds.has(Number(app.id)),
        installable: !isClientAccount(user),
      })),
      can_install: !isClientAccount(user),
    },
    meta: { version: API_VERSION, source: 'appstore + appvendeur' },
  });
}

async function handleInstallApp(req, admin, slug) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  if (isClientAccount(user)) {
    return fail(403, 'not_a_store', 'Seul un compte professionnel peut installer une application.');
  }
  const rights = await merchantRights(admin, user);
  const commerce = rights.commerce;
  const cleanSlug = str(slug);
  if (!cleanSlug) return fail(422, 'missing_app', 'Application manquante.');

  const { data: app } = await admin
    .from('appstore')
    .select('id, nom, nompage, active, typeapp, prix')
    .eq('nompage', cleanSlug)
    .maybeSingle();
  if (!app) return fail(404, 'app_not_found', 'Application introuvable dans l’AppStore.');
  if (Number(app.active) !== 1) return fail(403, 'app_not_published', 'Cette application n’est pas publiée.');

  const { data: existing } = await admin
    .from('appvendeur')
    .select('id, status')
    .eq('idcommerce', commerce)
    .eq('idapp', Number(app.id))
    .maybeSingle();

  if (existing) {
    const { error } = await admin
      .from('appvendeur')
      .update({ status: 1, afficher_menu: 1 })
      .eq('id', existing.id);
    if (error) return fail(500, 'app_install_failed', 'Installation impossible : ' + error.message);
    return json({ success: true, data: { installed: true, slug: cleanSlug, install_id: Number(existing.id) } });
  }

  const { data: created, error } = await admin
    .from('appvendeur')
    .insert({
      idapp: Number(app.id),
      nomapp: app.nom,
      idcommerce: commerce,
      typeapp: Number(app.typeapp) === 0 ? 0 : 1,
      prix: Number(app.prix) || 0,
      status: 1,
      nompage: app.nompage,
      afficher_menu: 1,
      menu_order: 100,
    })
    .select('id');
  if (error || !created || created.length === 0) {
    return fail(500, 'app_install_failed', 'Installation impossible : ' + ((error && error.message) || 'erreur inconnue'));
  }
  return json({ success: true, data: { installed: true, slug: cleanSlug, install_id: Number(created[0].id) } }, 201);
}

async function handleUninstallApp(req, admin, slug) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  if (isClientAccount(user)) {
    return fail(403, 'not_a_store', 'Seul un compte professionnel peut désinstaller une application.');
  }
  const commerce = commerceIdOf(user);
  const cleanSlug = str(slug);
  if (!cleanSlug) return fail(422, 'missing_app', 'Application manquante.');

  const { data: app } = await admin.from('appstore').select('id, nompage').eq('nompage', cleanSlug).maybeSingle();
  if (!app) return fail(404, 'app_not_found', 'Application introuvable dans l’AppStore.');

  const { data: rows } = await admin
    .from('appvendeur')
    .select('id, idcommerce')
    .eq('idapp', Number(app.id))
    .eq('idcommerce', commerce);
  if (!rows || rows.length === 0) {
    return fail(404, 'app_not_installed', 'Cette application n’est pas installée sur ce commerce.');
  }

  const { error } = await admin
    .from('appvendeur')
    .update({ status: 0, afficher_menu: 0 })
    .in('id', rows.map((row) => Number(row.id)));
  if (error) return fail(500, 'app_uninstall_failed', 'Désinstallation impossible : ' + error.message);

  return json({ success: true, data: { installed: false, slug: cleanSlug } });
}

/* ── Commande mobile : mêmes contrôles de stock que le site ────── */

async function buildOrderLines(admin, rawItems) {
  const requested = Array.isArray(rawItems) ? rawItems : [];
  if (requested.length === 0) return { error: 'Le panier est vide.' };

  const cleaned = [];
  for (const raw of requested) {
    const id = num(raw && (raw.product_id ?? raw.id));
    const quantity = Math.floor(num(raw && (raw.quantity ?? raw.qty)) ?? 0);
    if (id == null || id <= 0) return { error: 'Identifiant produit invalide dans le panier.' };
    if (!Number.isFinite(quantity) || quantity <= 0) return { error: 'Quantité invalide dans le panier.' };
    cleaned.push({ id, quantity });
  }

  const ids = [...new Set(cleaned.map((line) => line.id))];
  const { data: rows, error } = await admin
    .from('product_items')
    .select('id, name, price, stock, currency, discount_enabled, discount_price, idcommerce, status, product_type')
    .in('id', ids);
  if (error) return { error: 'Catalogue illisible : ' + error.message };

  const byId = new Map(((rows || [])).map((row) => [Number(row.id), row]));
  const lines = [];
  for (const line of cleaned) {
    const product = byId.get(line.id);
    if (!product) return { error: `Le produit #${line.id} n’existe plus.` };
    if (String(product.status) !== 'active') {
      return { error: `Produit indisponible : ${product.name}.` };
    }
    const stock = product.stock == null ? null : Number(product.stock);
    if (stock != null && stock < line.quantity) {
      return { error: `Stock insuffisant pour ${product.name} (reste ${Math.max(0, stock)}).` };
    }
    const unit = product.discount_enabled === true && product.discount_price != null
      ? Number(product.discount_price)
      : Number(product.price ?? 0);
    lines.push({
      product_id: Number(product.id),
      name: String(product.name || ''),
      quantity: line.quantity,
      unit_price: unit,
      subtotal: unit * line.quantity,
      currency: product.currency || null,
      seller_id: Number(product.idcommerce ?? 0),
      stock,
      product_type: product.product_type || 'physical',
    });
  }
  return { lines };
}

function groupBySeller(lines) {
  const groups = new Map();
  lines.forEach((line) => {
    const key = line.seller_id || 0;
    const bucket = groups.get(key);
    if (bucket) bucket.push(line);
    else groups.set(key, [line]);
  });
  return groups;
}

function quoteFromLines(lines, currency) {
  const groups = groupBySeller(lines);
  const sellers = [];
  groups.forEach((group, sellerId) => {
    sellers.push({
      seller_id: sellerId,
      currency: group[0].currency || currency,
      items: group.map((line) => ({
        product_id: line.product_id,
        name: line.name,
        quantity: line.quantity,
        unit_price: line.unit_price,
        subtotal: line.subtotal,
        stock_left: line.stock == null ? null : line.stock,
      })),
      total: group.reduce((sum, line) => sum + line.subtotal, 0),
      count: group.reduce((sum, line) => sum + line.quantity, 0),
    });
  });
  return {
    sellers,
    total: sellers.reduce((sum, seller) => sum + seller.total, 0),
    count: sellers.reduce((sum, seller) => sum + seller.count, 0),
  };
}

async function handleOrderQuote(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const body = (await req.json().catch(() => undefined)) || {};
  const parsed = await buildOrderLines(admin, body.items);
  if (parsed.error) return fail(422, 'invalid_cart', parsed.error);
  const quote = quoteFromLines(parsed.lines, auth.user.monaie || 'MAD');
  return json({
    success: true,
    data: quote,
    meta: {
      version: API_VERSION,
      source: 'product_items',
      rule: 'Prix et stock vérifiés côté serveur : le panier du téléphone ne fait foi pour aucun montant.',
    },
  });
}

async function handleCreateOrder(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const body = (await req.json().catch(() => undefined)) || {};

  const parsed = await buildOrderLines(admin, body.items);
  if (parsed.error) return fail(422, 'invalid_cart', parsed.error);

  const result = await createOrdersFromLines(admin, user, parsed.lines, body);
  if (result.fail) return result.fail;
  return json({
    success: true,
    data: { orders: result.orders, total: result.total },
    meta: {
      version: API_VERSION,
      source: 'commande + details_commande + product_items',
      rule: 'Stock décrémenté de façon conditionnelle : aucune vente au-delà du stock disponible.',
    },
  }, 201);
}

/**
 * Crée les commandes réelles à partir de lignes déjà validées.
 * Utilisée par POST /me/orders ET par POST /cart/checkout : un seul
 * chemin d’écriture, donc les mêmes contrôles de stock et la même
 * notification au marchand.
 */
async function createOrdersFromLines(admin, user, lines, body) {
  const buyerName = str(body.name) || user.name || user.nomcommerce || 'Client';
  const buyerEmail = str(body.email) || str(user.email);
  const buyerPhone = str(body.phone) || str(user.telephone);
  const buyerAddress = str(body.address) || str(user.adresse);
  const buyerCity = str(body.city) || str(user.Ville);
  const note = str(body.note) || 'Commande passée depuis l’application mobile Zifek';
  const currency = str(body.currency) || user.monaie || 'MAD';

  // 1) Décrément optimiste du stock : jamais de vente au-delà du stock.
  const decremented = [];
  for (const line of lines) {
    if (line.stock == null) continue;
    const next = line.stock - line.quantity;
    const { data: updated, error: updateError } = await admin
      .from('product_items')
      .update({ stock: next, updated_at: new Date().toISOString() })
      .eq('id', line.product_id)
      .eq('stock', line.stock)
      .select('id');
    if (updateError || !updated || updated.length === 0) {
      for (const entry of decremented) {
        await admin.from('product_items').update({ stock: entry.stock }).eq('id', entry.id);
      }
      return { fail: fail(409, 'stock_conflict', `Le stock de ${line.name} a changé entre-temps. Actualisez le panier.`) };
    }
    decremented.push({ id: line.product_id, stock: line.stock });
  }

  try {
    const groups = groupBySeller(lines);
    const sellerIds = [...groups.keys()].filter((id) => Number.isFinite(id) && id > 0);
    const sellerNames = new Map();
    if (sellerIds.length > 0) {
      const { data: sellers } = await admin
        .from('users')
        .select('id, name, nomcommerce')
        .in('id', sellerIds);
      ((sellers || [])).forEach((row) => {
        sellerNames.set(Number(row.id), row.nomcommerce || row.name || `Boutique #${row.id}`);
      });
    }

    const orders = [];
    for (const [sellerId, group] of groups.entries()) {
      const orderCurrency = group[0].currency || currency;
      const total = group.reduce((sum, line) => sum + line.subtotal, 0);
      const count = group.reduce((sum, line) => sum + line.quantity, 0);
      const sellerName = sellerNames.get(sellerId) || `Boutique #${sellerId}`;
      const details = group.map((line) => `${line.name} ×${line.quantity}`).join(', ');

      const { data: created, error: orderError } = await admin
        .from('commande')
        .insert({
          titre: `Commande ${sellerName}`,
          typecommande: 'produit',
          serviceouproduit: 1,
          idvendeur: sellerId || null,
          owner: sellerId || null,
          nom: sellerName,
          nomclient: buyerName,
          email: buyerEmail || null,
          tel: buyerPhone || null,
          whatsapp: buyerPhone || null,
          adresse: buyerAddress || null,
          ville: buyerCity || null,
          details,
          user_id: String(user.id),
          monaie: orderCurrency,
          methodepayment: 'A convenir',
          totalht: String(total),
          totalttc: String(total),
          quantite: count,
          statut_com_vendeur: 'En attente',
          statut_com_client: 'En attente',
          noteclient: note,
          items_json: group.map((line) => ({
            id: line.product_id,
            name: line.name,
            quantity: line.quantity,
            price: line.unit_price,
            product_type: line.product_type,
          })),
          date_time: new Date().toISOString(),
        })
        .select('id');

      if (orderError || !created || created.length === 0) {
        throw new Error((orderError && orderError.message) || 'création de la commande impossible');
      }

      const orderId = Number(created[0].id);
      const detailRows = group.map((line) => ({
        id_commande: orderId,
        id_produit: line.product_id,
        idvendeur: sellerId || null,
        typeproduit: 1,
        product_quantity: line.quantity,
        id_user: String(user.id),
        date_time: new Date().toISOString(),
        prix: String(line.unit_price),
        note_client: note,
      }));
      const { error: detailError } = await admin.from('details_commande').insert(detailRows);
      if (detailError) throw new Error(detailError.message);

      orders.push({
        id: orderId,
        seller_id: sellerId,
        seller_name: sellerName,
        currency: orderCurrency,
        total,
        count,
        items: group.map((line) => ({
          product_id: line.product_id,
          name: line.name,
          quantity: line.quantity,
          unit_price: line.unit_price,
          subtotal: line.subtotal,
        })),
      });

      // 🔔 Le marchand est prévenu immédiatement (cloche + notification système).
      await pushMobileOrderToSeller(admin, sellerId, {
        orderId,
        senderId: Number(user.id),
        buyer: buyerName,
        total,
        currency: orderCurrency,
        count,
      });
    }

    return { fail: null, orders, total: orders.reduce((sum, order) => sum + order.total, 0) };
  } catch (error) {
    for (const entry of decremented) {
      await admin.from('product_items').update({ stock: entry.stock }).eq('id', entry.id);
    }
    return { fail: fail(500, 'order_failed', 'Commande impossible : ' + (error instanceof Error ? error.message : 'erreur inconnue')) };
  }
}

/* ── Envoi direct d'une photo (route dédiée) ───────────────────── */

async function handleUploadPhoto(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  if (isClientAccount(user)) {
    return fail(403, 'not_a_store', 'Seul un compte professionnel envoie des photos de catalogue.');
  }

  const body = (await req.json().catch(() => undefined)) || {};
  const folder = str(body.folder) === 'services' ? 'services' : 'products';
  const raw = str(body.base64) || str(body.dataUrl) || str(body.data) || str(body.file);
  if (!raw) return fail(422, 'missing_photo', 'Envoyez la photo dans « base64 » (data URL acceptée).');

  const stored = await storePhonePhoto(user, raw, folder);
  if (stored.error) return fail(413, 'photo_rejected', stored.error);

  return json({
    success: true,
    data: {
      url: stored.url,
      contentType: stored.contentType,
      media: { url: stored.url, type: 'image' },
      folder,
    },
    meta: {
      version: API_VERSION,
      source: 'SeaweedFS + product-media',
      rule: 'Photo écrite dans le même stockage que le site : l’URL renvoyée est utilisable telle quelle dans une fiche produit ou un service.',
    },
  }, 201);
}

/* ── Dictée vocale du chat (POST /chat/transcribe) ────────────────
 *
 * L'application envoie un enregistrement M4A ; le serveur le transmet au
 * MÊME moteur de transcription que la dictée du site (WHISPER / second
 * moteur de secours). Aucune clé n'est exposée au téléphone.
 */

const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const AUDIO_EXTENSIONS = ['m4a', 'mp4', 'mp3', 'mpeg', 'wav', 'webm', 'ogg', 'oga', 'aac', 'amr', '3gp', 'caf', 'flac'];
const AUDIO_EXT_MIME = {
  m4a: 'audio/m4a',
  mp4: 'audio/mp4',
  mp3: 'audio/mpeg',
  mpeg: 'audio/mpeg',
  wav: 'audio/wav',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  aac: 'audio/aac',
  amr: 'audio/amr',
  '3gp': 'audio/3gpp',
  caf: 'audio/x-caf',
  flac: 'audio/flac',
};

/** Nom de fichier audio propre (le moteur exige une extension connue). */
function audioFileName(rawName, mime) {
  const name = str(rawName);
  const ext = (name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (AUDIO_EXTENSIONS.includes(ext)) return `enregistrement.${ext}`;
  const fromMime = Object.keys(AUDIO_EXT_MIME).find((key) => AUDIO_EXT_MIME[key] === str(mime).toLowerCase());
  return `enregistrement.${fromMime || 'm4a'}`;
}

/** Décode un audio base64 (avec ou sans préfixe data:) en Blob. */
function audioBlobFromBase64(raw, mimeHint) {
  const value = str(raw);
  if (!value) return null;
  const match = value.match(/^data:([^;]+);base64,(.*)$/s);
  const mime = match ? match[1].toLowerCase() : (str(mimeHint) || 'audio/m4a');
  const base64 = (match ? match[2] : value).replace(/\s/g, '');
  if (!base64) return null;
  let binary = '';
  try {
    binary = atob(base64);
  } catch {
    return null;
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function handleChatTranscribe(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;

  const contentType = str(req.headers.get('content-type')).toLowerCase();
  let blob = null;
  let fileName = 'enregistrement.m4a';
  let language = '';

  if (contentType.includes('multipart/form-data')) {
    let form = null;
    try {
      form = await req.formData();
    } catch {
      return fail(422, 'invalid_multipart', 'Le corps multipart n’a pas pu être lu. Envoyez le fichier dans le champ « audio ».');
    }
    const entry = form.get('audio') || form.get('file') || form.get('audio_file') || form.get('recording');
    language = str(form.get('language'));
    if (entry instanceof Blob && entry.size > 0) {
      blob = entry;
      fileName = audioFileName(entry.name, entry.type);
    }
  } else {
    const body = (await req.json().catch(() => undefined)) || {};
    language = str(body.language);
    const fallback = body.audio || body.audio_base64 || body.base64 || body.file || body.data;
    blob = audioBlobFromBase64(fallback, body.mime_type || body.mimeType);
    if (blob) fileName = audioFileName(body.filename || body.file_name, body.mime_type || body.mimeType);
  }

  if (!blob || blob.size === 0) {
    return fail(422, 'missing_audio', 'Aucun enregistrement reçu. Envoyez le fichier dans le champ multipart « audio ».');
  }
  if (blob.size > MAX_AUDIO_BYTES) {
    return fail(413, 'audio_too_large', 'Enregistrement trop volumineux (8 Mo maximum).');
  }

  const base = str(Deno.env.get('SUPABASE_URL')).replace(/\/+$/, '');
  const key = str(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
  if (!base || !key) return fail(500, 'backend_not_configured', 'Le backend Zifek n’est pas configuré.');

  // Le moteur du site reçoit le fichier + l'identifiant réel du compte :
  // il applique sa configuration vocale, sa clé et son moteur de secours.
  const out = new FormData();
  out.append('file', blob, fileName);
  out.append('userId', String(Number(user.id)));
  if (language) out.append('language', language);

  let response = null;
  try {
    response = await fetch(base + '/functions/v1/transcribe-audio', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, apikey: key },
      body: out,
    });
  } catch {
    return fail(502, 'transcribe_unreachable', 'Le service de transcription est momentanément injoignable. Réessayez dans un instant.');
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.error) {
    const code = str(payload && payload.error) || 'transcribe_failed';
    const serverMessage = str(payload && payload.message);
    if (code === 'voice_disabled' || code === 'not_configured') {
      return fail(503, 'transcribe_unavailable', serverMessage || 'La dictée vocale est désactivée sur la plateforme. Écrivez votre message.');
    }
    if (code === 'no_audio' || code === 'missing_user') {
      return fail(422, 'missing_audio', serverMessage || 'Aucun enregistrement exploitable reçu.');
    }
    if (code === 'too_large') return fail(413, 'audio_too_large', serverMessage || 'Enregistrement trop volumineux (8 Mo maximum).');
    if (code === 'rate_limited') return fail(429, 'rate_limited', serverMessage || 'Trop de dictées en peu de temps. Patientez un instant.');
    if (code === 'timeout') return fail(504, 'transcribe_timeout', serverMessage || 'Le traitement a dépassé le délai. Réessayez.');
    return fail(502, 'transcribe_failed', serverMessage || 'La transcription n’a pas pu aboutir. Réessayez.');
  }

  const text = str(payload && payload.text);
  if (!text) return fail(422, 'empty_transcription', 'Aucune parole n’a été reconnue. Réessayez en parlant plus près du micro.');

  return json({
    success: true,
    data: {
      text,
      language: language || null,
      engine: str(payload && payload.engine) || null,
    },
    meta: {
      version: API_VERSION,
      source: 'transcribe-audio (moteur vocal du site)',
      rule: 'Le fichier audio est transcrit côté serveur : aucune clé vocale n’est installée dans l’application.',
    },
  });
}

/* ── Photo de profil du compte (POST /me/avatar) ─────────────────
 *
 * Ouvert aux comptes clients ET professionnels : chaque compte peut
 * changer sa photo. L'image est écrite dans le même stockage média que
 * le site, puis l'URL est enregistrée sur le compte (users.image), donc
 * elle apparaît aussi sur le site web.
 */

const AVATAR_IMAGE_TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

async function handleAvatarUpload(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;

  const body = (await req.json().catch(() => undefined)) || {};
  const raw = str(body.base64) || str(body.dataUrl) || str(body.data_url) || str(body.image) || str(body.file) || str(body.data);
  if (!raw) {
    return fail(422, 'missing_avatar', 'Envoyez l’image dans « base64 » (data URL acceptée) avec éventuellement « filename ».');
  }

  const filename = str(body.filename) || str(body.file_name) || str(body.name);
  const ext = (filename.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  let dataUrl = raw;
  if (!raw.startsWith('data:')) {
    const guessed = AVATAR_IMAGE_TYPES[ext];
    if (filename && !guessed) {
      return fail(422, 'avatar_rejected', 'Format d’image non accepté (JPEG, PNG, WebP ou GIF).');
    }
    dataUrl = `data:${guessed || 'image/jpeg'};base64,${raw.replace(/\s/g, '')}`;
  }

  const stored = await storePhonePhoto(user, dataUrl, 'avatars');
  if (stored.error) return fail(413, 'avatar_rejected', stored.error);

  let saved = false;
  try {
    const { error } = await admin
      .from('users')
      .update({ image: stored.url })
      .eq('id', Number(user.id));
    saved = !error;
  } catch {
    saved = false;
  }

  return json({
    success: true,
    data: {
      url: stored.url,
      image: stored.url,
      content_type: stored.contentType,
      saved,
      user: publicUser({ ...user, image: stored.url }),
    },
    meta: {
      version: API_VERSION,
      source: 'SeaweedFS + product-media',
      rule: saved
        ? 'La photo est enregistrée sur le compte : elle est aussi visible sur le site web.'
        : 'La photo est téléversée mais n’a pas pu être enregistrée sur le compte. Renvoyez la demande pour réessayer.',
    },
  }, 201);
}

/* ── Fichiers du compte (documents, pièces jointes) ─────────────
 *
 * Les photos de produit passent par /me/uploads et la photo de profil par
 * /me/avatar. Ici on accepte TOUS les fichiers utiles au compte (PDF,
 * images, tableurs, archives, audio…) : le fichier est écrit dans le même
 * stockage média que le site et l’URL HTTPS renvoyée est utilisable telle
 * quelle dans l’application.
 */

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const FILE_EXTENSIONS = [
  'pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'odt', 'ods', 'txt', 'csv', 'json', 'xml',
  'zip', 'rar', '7z', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'heic', 'svg', 'mp3', 'm4a', 'wav',
  'ogg', 'aac', 'amr', 'mp4', 'mov', 'webm',
];

const FILE_MIME_BY_EXT = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  heic: 'image/heic', svg: 'image/svg+xml',
  txt: 'text/plain', csv: 'text/csv', json: 'application/json', xml: 'application/xml',
  zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  mp3: 'audio/mpeg', m4a: 'audio/m4a', wav: 'audio/wav', ogg: 'audio/ogg', aac: 'audio/aac', amr: 'audio/amr',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
};

/** Extension sûre : d’abord le nom de fichier, sinon le type MIME. */
function fileExtensionOf(filename, contentType) {
  const fromName = (str(filename).split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (FILE_EXTENSIONS.includes(fromName)) return fromName;
  const mime = str(contentType).toLowerCase();
  const fromMime = Object.keys(FILE_MIME_BY_EXT).find((key) => FILE_MIME_BY_EXT[key] === mime);
  return fromMime || null;
}

/** Écrit un fichier du compte dans le stockage média de la plateforme. */
async function storePhoneFile(user, raw, filename, folder) {
  let base64 = String(raw || '').trim();
  let contentType = '';
  const match = base64.match(/^data:([^;]+);base64,(.*)$/s);
  if (match) {
    contentType = match[1].toLowerCase();
    base64 = match[2];
  }
  base64 = base64.replace(/\s/g, '');
  if (!base64) return { error: 'Fichier vide.' };

  const extension = fileExtensionOf(filename, contentType);
  if (!extension) {
    return { error: 'Indiquez un nom de fichier avec une extension connue (ex. « facture.pdf »).' };
  }
  const mime = contentType || FILE_MIME_BY_EXT[extension] || 'application/octet-stream';

  let binary = '';
  try {
    binary = atob(base64);
  } catch {
    return { error: 'Fichier illisible (encodage base64 invalide).' };
  }
  if (binary.length > MAX_FILE_BYTES) return { error: 'Fichier trop volumineux (15 Mo maximum).' };

  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);

  const safeFolder = String(folder || 'files').toLowerCase().replace(/[^a-z0-9-]/g, '') || 'files';
  const objectPath =
    `users/${Number(user.id)}/${safeFolder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${extension}`;
  const resp = await swSend('PUT', `/${SW_BUCKET}/${objectPath}`, {
    'Content-Type': mime,
    'x-amz-acl': 'public-read',
  }, bytes);
  if (!resp.ok) {
    const detail = await resp.text().catch(() => '');
    return { error: `Le stockage a refusé le fichier (${resp.status})${detail ? ' : ' + detail.slice(0, 120) : ''}.` };
  }
  return {
    url: `${SW_ENDPOINT}/${SW_BUCKET}/${objectPath}`,
    contentType: mime,
    size: binary.length,
    extension,
    folder: safeFolder,
  };
}

async function handleMeFileUpload(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;

  const body = (await req.json().catch(() => undefined)) || {};
  const raw = str(body.base64) || str(body.dataUrl) || str(body.data_url) || str(body.file) || str(body.data);
  if (!raw) {
    return fail(422, 'missing_file', 'Envoyez le fichier dans « base64 » (data URL acceptée) avec son « filename ».');
  }
  const filename = str(body.filename) || str(body.file_name) || str(body.name);
  if (!filename) return fail(422, 'missing_filename', 'Le nom du fichier est obligatoire (avec son extension).');

  const stored = await storePhoneFile(user, raw, filename, str(body.folder) || 'files');
  if (stored.error) return fail(413, 'file_rejected', stored.error);

  return json({
    success: true,
    data: {
      url: stored.url,
      filename,
      content_type: stored.contentType,
      size: stored.size,
      folder: stored.folder,
      max_size: MAX_FILE_BYTES,
    },
    meta: {
      version: API_VERSION,
      source: 'SeaweedFS + product-media',
      rule: 'Le fichier est écrit dans le même stockage que le site : l’URL HTTPS renvoyée reste lisible sans authentification.',
    },
  }, 201);
}

/* ── Tableau de bord et activité du compte ──────────────────────
 *
 * L’écran d’accueil de l’application n’appelle qu’UNE route : identité
 * éditable, capacités réelles du typecompte, compteurs, raccourcis,
 * menus et applications. L’application se contente d’afficher — elle ne
 * décide ni d’un accès ni d’un montant.
 */

function orderActivity(row) {
  return {
    type: 'order',
    id: Number(row.id),
    title: row.titre ?? `Commande #${row.id}`,
    subtitle: str(row.details) || row.typecommande || null,
    date: row.date_time ?? null,
    amount: row.totalttc == null ? null : Number(row.totalttc),
    amount_label: priceLabel(row.totalttc, row.monaie),
    currency: row.monaie ?? null,
    status: row.statut_com_client ?? row.statut_com_vendeur ?? null,
    icon: 'ri-shopping-bag-3-line',
    route: 'me/orders/' + Number(row.id),
    detail_endpoint: { route: 'me/orders', id: Number(row.id) },
  };
}

async function recentOrders(admin, user, limit) {
  const userId = String(Number(user.id));
  const email = str(user.email).toLowerCase();
  const select = 'id, titre, details, date_time, monaie, totalttc, statut_com_client, statut_com_vendeur, typecommande';
  const queries = [
    admin.from('commande').select(select).eq('user_id', userId).order('date_time', { ascending: false }).limit(limit),
  ];
  if (email) {
    queries.push(
      admin.from('commande').select(select).ilike('email', email).order('date_time', { ascending: false }).limit(limit),
    );
  }
  const results = await Promise.all(queries);
  const map = new Map();
  results.forEach((res) => {
    ((res && res.data) || []).forEach((row) => map.set(Number(row.id), row));
  });
  return [...map.values()];
}

async function recentReservations(admin, user, limit) {
  const userId = Number(user.id);
  const email = str(user.email).toLowerCase();
  const select = 'id, property_id, check_in, check_out, guests, total, currency, status, payment_status, created_at, customer_id, guest_email';
  const queries = [
    admin.from('hebergement_reservations').select(select).eq('customer_id', userId).order('created_at', { ascending: false }).limit(limit),
  ];
  if (email) {
    queries.push(
      admin.from('hebergement_reservations').select(select).ilike('guest_email', email).order('created_at', { ascending: false }).limit(limit),
    );
  }
  const results = await Promise.all(queries);
  const map = new Map();
  results.forEach((res) => {
    ((res && res.data) || []).forEach((row) => map.set(Number(row.id), row));
  });
  const rows = [...map.values()];

  const propertyIds = [...new Set(rows.map((row) => num(row.property_id)).filter((id) => id != null && id > 0))];
  const properties = new Map();
  if (propertyIds.length > 0) {
    const { data } = await admin.from('hebergement_properties').select('id, name, city').in('id', propertyIds);
    ((data || [])).forEach((row) => properties.set(Number(row.id), row));
  }
  return rows.map((row) => ({
    ...row,
    property_name: (properties.get(Number(row.property_id)) || {}).name || null,
    property_city: (properties.get(Number(row.property_id)) || {}).city || null,
  }));
}

async function recentAppointments(admin, user, limit) {
  const email = str(user.email).toLowerCase();
  if (!email) return [];
  const { data } = await admin
    .from('booking_appointments')
    .select('id, service_id, fullname, email, date, time, status, amount, currency, created_at')
    .ilike('email', email)
    .order('date', { ascending: false })
    .limit(limit);
  return data || [];
}

async function recentThreads(admin, user, limit) {
  const { data } = await admin
    .from('core_conversations')
    .select('id, subject, status, last_message_at, updated_at, created_at')
    .eq('entity_type', CHAT_ENTITY)
    .eq('entity_id', String(Number(user.id)))
    .is('deleted_at', null)
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(limit);
  return data || [];
}

/** Fusionne les sources d’activité en une seule liste triée. */
async function buildActivity(admin, user, filter, limit) {
  const want = (key) => filter === 'all' || filter === key;
  const [orders, reservations, appointments, threads] = await Promise.all([
    want('order') ? recentOrders(admin, user, limit) : Promise.resolve([]),
    want('reservation') || filter === 'all' ? recentReservations(admin, user, limit) : Promise.resolve([]),
    want('appointment') || filter === 'all' ? recentAppointments(admin, user, limit) : Promise.resolve([]),
    want('chat') || filter === 'all' ? recentThreads(admin, user, limit) : Promise.resolve([]),
  ]);

  const items = [];
  if (want('order')) orders.forEach((row) => items.push(orderActivity(row)));
  if (want('reservation') || filter === 'all') {
    reservations.forEach((row) => items.push({
      type: 'reservation',
      id: Number(row.id),
      title: row.property_name || `Réservation #${row.id}`,
      subtitle: [row.check_in, row.check_out].filter(Boolean).join(' → ') || row.property_city || null,
      date: row.created_at ?? row.check_in ?? null,
      amount: row.total == null ? null : Number(row.total),
      amount_label: priceLabel(row.total, row.currency),
      currency: row.currency ?? null,
      status: row.status ?? row.payment_status ?? null,
      icon: 'ri-hotel-bed-line',
      route: 'me/reservations/' + Number(row.id),
      detail_endpoint: { route: 'me/reservations', id: Number(row.id) },
    }));
  }
  if (want('appointment') || filter === 'all') {
    appointments.forEach((row) => items.push({
      type: 'appointment',
      id: Number(row.id),
      title: 'Rendez-vous',
      subtitle: [row.date, row.time, row.fullname].filter(Boolean).join(' · ') || null,
      date: row.created_at ?? row.date ?? null,
      amount: row.amount == null ? null : Number(row.amount),
      amount_label: priceLabel(row.amount, row.currency),
      currency: row.currency ?? null,
      status: row.status ?? null,
      icon: 'ri-calendar-check-line',
      route: 'me/reservations/' + Number(row.id),
      detail_endpoint: { route: 'me/reservations', id: Number(row.id) },
    }));
  }
  if (want('chat') || filter === 'all') {
    threads.forEach((row) => items.push({
      type: 'chat',
      id: Number(row.id),
      title: str(row.subject) || CHAT_DEFAULT_TITLE,
      subtitle: 'Discussion avec l’assistant',
      date: row.last_message_at ?? row.updated_at ?? row.created_at ?? null,
      amount: null,
      amount_label: null,
      currency: null,
      status: row.status ?? null,
      icon: 'ri-chat-3-line',
      route: 'chat/threads/' + Number(row.id),
      detail_endpoint: { route: 'chat/threads', id: Number(row.id) },
    }));
  }

  return items
    .sort((a, b) => {
      const da = a.date ? new Date(String(a.date)).getTime() : 0;
      const db = b.date ? new Date(String(b.date)).getTime() : 0;
      return (Number.isFinite(db) ? db : 0) - (Number.isFinite(da) ? da : 0);
    })
    .slice(0, limit);
}

async function handleActivity(req, admin, url) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;

  const raw = str(url.searchParams.get('type')).toLowerCase() || 'all';
  const filter = ['order', 'orders', 'commande', 'commandes'].includes(raw)
    ? 'order'
    : ['reservation', 'reservations'].includes(raw)
      ? 'reservation'
      : ['appointment', 'appointments', 'rendez_vous'].includes(raw)
        ? 'appointment'
        : ['chat', 'threads', 'discussion', 'discussions'].includes(raw)
          ? 'chat'
          : 'all';
  const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 30, 1), 100);

  const items = await buildActivity(admin, auth.user, filter, limit);
  return json({
    success: true,
    data: { items, total: items.length, type: filter },
    meta: {
      version: API_VERSION,
      source: 'commande + hebergement_reservations + booking_appointments + core_conversations',
      rule: 'Chaque élément porte un type, un identifiant et detail_endpoint : l’application ouvre la fiche réelle, elle ne reconstruit aucun détail.',
    },
  });
}

async function handleDashboard(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const userId = Number(user.id);
  const email = str(user.email);
  const account = await accountInfo(admin, user);
  const isClient = account.kind === 'client';

  const [orders, reservations, appointments, threads, cart, apps, navigation] = await Promise.all([
    recentOrders(admin, user, 3),
    recentReservations(admin, user, 3),
    recentAppointments(admin, user, 3),
    recentThreads(admin, user, 3),
    currentCart(admin, user, false),
    installedApps(admin, user),
    navigationItemsFor(admin, user.typecompte),
  ]);

  const [ordersCount, resaCount, apptCount, convCount] = await Promise.all([
    admin.from('commande').select('id', { count: 'exact', head: true }).eq('user_id', String(userId)).then((r) => r.count ?? 0, () => 0),
    admin.from('hebergement_reservations').select('id', { count: 'exact', head: true }).eq('customer_id', userId).then((r) => r.count ?? 0, () => 0),
    email
      ? admin.from('booking_appointments').select('id', { count: 'exact', head: true }).ilike('email', email).then((r) => r.count ?? 0, () => 0)
      : Promise.resolve(0),
    admin
      .from('core_conversations')
      .select('id', { count: 'exact', head: true })
      .eq('entity_type', CHAT_ENTITY)
      .eq('entity_id', String(userId))
      .is('deleted_at', null)
      .then((r) => r.count ?? 0, () => 0),
  ]);

  let cartCount = 0;
  let cartTotal = 0;
  const cartBlockers = [];
  if (cart) {
    const { data: rows } = await admin
      .from('core_cart_items')
      .select('quantity, unit_price, subtotal, product_id')
      .eq('cart_id', Number(cart.id));
    const lines = rows || [];
    lines.forEach((row) => {
      cartCount += Number(row.quantity) || 0;
      cartTotal += Number(row.subtotal != null ? row.subtotal : (Number(row.unit_price) || 0) * (Number(row.quantity) || 0)) || 0;
    });

    // Le panier peut être bloqué : produit retiré, masqué ou stock insuffisant.
    const productIds = [...new Set(lines.map((row) => num(row.product_id)).filter((id) => id != null && id > 0))];
    const catalog = new Map();
    if (productIds.length > 0) {
      const { data: found } = await admin.from('product_items').select('id, status, stock').in('id', productIds);
      ((found || [])).forEach((row) => catalog.set(Number(row.id), row));
    }
    lines.forEach((row) => {
      const product = catalog.get(Number(row.product_id));
      if (!product) cartBlockers.push('product_unavailable');
      else if (String(product.status) !== 'active') cartBlockers.push('product_inactive');
      else if (product.stock != null && Number(product.stock) < (Number(row.quantity) || 0)) cartBlockers.push('insufficient_stock');
    });
  }

  const activeApps = ((apps || [])).filter((app) => app.active);
  const activity = await buildActivity(admin, user, 'all', 8);

  const shortcuts = [
    { key: 'profile', label: 'Mon profil', icon: 'ri-user-3-line', route: 'me', kind: 'screen' },
    { key: 'orders', label: 'Mes commandes', icon: 'ri-shopping-bag-3-line', route: 'me/orders', kind: 'screen', badge: ordersCount },
    { key: 'reservations', label: 'Mes réservations', icon: 'ri-hotel-bed-line', route: 'me/reservations', kind: 'screen', badge: resaCount },
    { key: 'chat', label: 'Assistant Zifek', icon: 'ri-chat-3-line', route: 'chat/threads', kind: 'screen', badge: convCount },
    { key: 'cart', label: 'Panier', icon: 'ri-shopping-cart-2-line', route: 'cart', kind: 'screen', badge: cartCount },
    { key: 'apps', label: 'Mes applications', icon: 'ri-apps-2-line', route: 'me/apps', kind: 'screen', badge: activeApps.length },
  ];
  if (!isClient) {
    shortcuts.push(
      { key: 'appointments', label: 'Rendez-vous reçus', icon: 'ri-calendar-check-line', route: 'me/appointments', kind: 'screen', badge: apptCount },
      { key: 'products', label: 'Mes produits', icon: 'ri-store-3-line', route: 'me/products', kind: 'screen' },
      { key: 'services', label: 'Mes services', icon: 'ri-service-line', route: 'me/services', kind: 'screen' },
      { key: 'store', label: 'AppStore', icon: 'ri-shopping-bag-line', route: 'me/apps/store', kind: 'screen' },
    );
  }

  const groups = [];
  const byKey = new Map();
  navigation.forEach((item) => {
    if (!byKey.has(item.group_key)) {
      const group = { key: item.group_key, label: item.group_label, items: [] };
      byKey.set(item.group_key, group);
      groups.push(group);
    }
    byKey.get(item.group_key).items.push(serializeNavItem(item));
  });

  return json({
    success: true,
    data: {
      user_id: userId,
      account,
      identity: {
        full_name: user.name ?? user.nomcommerce ?? null,
        company_name: user.nomcommerce ?? null,
        username: user.user_name ?? null,
        email: user.email ?? null,
        phone: user.telephone ?? null,
        city: user.Ville ?? null,
        country: user.Pays ?? null,
        district: user.Quartier ?? null,
        address: user.adresse ?? null,
        avatar_url: user.image ?? null,
        language: user.langue ?? 'fr',
        currency: user.monaie ?? 'MAD',
        editable_fields: ['name', 'user_name', 'email', 'telephone', 'adresse', 'Quartier', 'Ville', 'Pays', 'langue', 'monaie'],
        endpoints: { update: 'PATCH me', avatar: 'POST me/avatar', files: 'POST me/files' },
      },
      wallet: { solde: Number(user.solde ?? 0), currency: user.monaie ?? 'MAD' },
      counters: {
        orders: ordersCount,
        hebergement_reservations: resaCount,
        appointments: apptCount,
        conversations: convCount,
        cart_items: cartCount,
        apps_installed: activeApps.length,
      },
      cart: {
        cart_id: cart ? Number(cart.id) : null,
        count: cartCount,
        total: cartTotal,
        total_label: priceLabel(cartTotal, (cart && cart.currency) || user.monaie || 'MAD'),
        currency: (cart && cart.currency) || user.monaie || 'MAD',
        blockers: cartBlockers,
      },
      shortcuts,
      navigation: { groups, total: navigation.length, revision: navigation.reduce((max, item) => (String(item.updated_at || '') > max ? String(item.updated_at || '') : max), '') || null },
      apps: {
        installed: activeApps.map((app) => ({
          slug: app.slug,
          name: app.name,
          description: app.description,
          image: app.image,
          active: app.active,
          in_menu: app.in_menu,
          menu_order: app.menu_order,
        })),
        store_available: !isClient,
        endpoints: { list: 'me/apps', store: 'me/apps/store', detail: 'apps/{slug}', data: 'apps/{slug}/data' },
      },
      alerts: cartBlockers.map((code) => ({ code, level: 'warning', message: 'Certaines lignes du panier ne sont plus disponibles.' })),
      activity: { recent: activity },
      recent: {
        orders: orders.map(orderActivity),
        reservations: reservations.map((row) => ({
          id: Number(row.id),
          title: row.property_name || `Réservation #${row.id}`,
          check_in: row.check_in ?? null,
          check_out: row.check_out ?? null,
          status: row.status ?? null,
          total: row.total == null ? null : Number(row.total),
          currency: row.currency ?? null,
        })),
        appointments: appointments.map((row) => ({
          id: Number(row.id),
          date: row.date ?? null,
          time: row.time ?? null,
          status: row.status ?? null,
        })),
        conversations: threads.map((row) => ({
          id: Number(row.id),
          title: str(row.subject) || CHAT_DEFAULT_TITLE,
          last_message_at: row.last_message_at ?? null,
        })),
      },
    },
    meta: {
      version: API_VERSION,
      source: 'users + typecompte + commande + hebergement_reservations + booking_appointments + core_conversations + core_carts + appvendeur + zifek_navigation_items',
      scope: 'compte',
      rule: 'Le typecompte (client = 6, sinon commerce) décide des capacités et des raccourcis. L’identifiant du compte vient du jeton, jamais de la requête.',
    },
  });
}

/* ── Applications accessibles ─────────────────────────────────── */

async function handleApps(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;

  const items = await navigationItemsFor(admin, user.typecompte);
  const personalApps = items
    .filter((item) => item.kind === 'app' && item.app_source === 'client')
    .map((item) => ({
      slug: item.app_slug,
      name: item.label,
      description: item.description ?? null,
      image: null,
      icon: item.icon ?? null,
      route: item.route ?? null,
      source: 'client',
      installed: true,
      active: true,
      data_structured: true,
    }));

  const storeApps = (await installedApps(admin, user)).map((app) => ({
    slug: app.slug,
    name: app.name,
    description: app.description,
    image: app.image,
    icon: null,
    route: `/apps/${app.slug}`,
    source: 'appstore',
    installed: app.active,
    active: app.active,
    in_menu: app.in_menu,
    menu_order: app.menu_order,
    typeapp: app.typeapp,
    free: app.free,
    price: app.price,
    published: app.published,
    data_structured: true,
  }));

  const apps = [...storeApps, ...personalApps];

  return json({
    success: true,
    data: {
      account: await accountInfo(admin, user),
      apps,
      counts: {
        appstore: storeApps.length,
        client: personalApps.length,
        total: apps.length,
        installed: storeApps.filter((app) => app.active).length,
      },
    },
    meta: { version: API_VERSION, source: 'appvendeur + appvendeur_acces + appstore + zifek_navigation_items' },
  });
}

async function handleAppDetail(req, admin, slug) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const cleanSlug = str(slug);
  if (!cleanSlug) return fail(422, 'missing_app', 'Identifiant d’application manquant.');

  const granted = await canUseApp(admin, user, cleanSlug);
  if (!granted) {
    return fail(403, 'app_not_granted', 'Ce compte n’a pas accès à cette application.');
  }

  const { data: app } = await admin
    .from('appstore')
    .select('id, nom, description, image, nompage, active, published_version_id, typeapp, prix, free')
    .eq('nompage', cleanSlug)
    .maybeSingle();

  if (!app) {
    const item = (await navigationItemsFor(admin, user.typecompte)).find(
      (row) => row.kind === 'app' && row.app_slug === cleanSlug,
    );
    if (!item) return fail(404, 'app_not_found', 'Application introuvable.');
    return json({
      success: true,
      data: {
        app: {
          slug: cleanSlug,
          name: item.label,
          description: item.description ?? null,
          image: null,
          icon: item.icon ?? null,
          route: item.route ?? null,
          source: 'client',
        },
        version: null,
        content: null,
        collections: ['default'],
        note: 'Application personnelle Zifek : pas de définition AppStore publiée, mais les données restent échangeables.',
      },
      meta: { version: API_VERSION, source: 'zifek_navigation_items' },
    });
  }

  if (Number(app.active) !== 1) {
    return fail(403, 'app_not_published', 'Cette application n’est pas publiée.');
  }

  let version = null;
  let content = null;

  if (app.published_version_id) {
    const { data: snapshot } = await admin
      .from('app_versions')
      .select('snapshot, version_number, published_at')
      .eq('id', app.published_version_id)
      .maybeSingle();
    if (snapshot && snapshot.snapshot) {
      version = { number: snapshot.version_number ?? null, published_at: snapshot.published_at ?? null };
      content = snapshot.snapshot;
    }
  }

  if (!content) {
    const { data: pages } = await admin
      .from('app_pages')
      .select('id, title, slug, icon, position')
      .eq('app_id', app.id)
      .eq('visibility', 'visible')
      .order('position', { ascending: true });
    const pageIds = ((pages || [])).map((page) => page.id);
    const { data: blocks } = pageIds.length
      ? await admin
          .from('app_blocks')
          .select('page_id, type, content, position')
          .in('page_id', pageIds)
          .order('position', { ascending: true })
      : { data: [] };
    content = {
      pages: ((pages || [])).map((page) => ({
        ...page,
        blocks: ((blocks || [])).filter((block) => block.page_id === page.id),
      })),
    };
  }

  const { data: tables } = await admin
    .from('app_tables')
    .select('id, name, slug, position')
    .eq('app_id', app.id)
    .order('position', { ascending: true });

  const collections = ['default', ...((tables || [])).map((table) => table.slug).filter(Boolean)];

  return json({
    success: true,
    data: {
      app: {
        id: Number(app.id),
        slug: app.nompage,
        name: app.nom,
        description: app.description ?? null,
        image: app.image ?? null,
        typeapp: app.typeapp ?? null,
        free: Number(app.free) === 1,
        price: app.prix ?? null,
        source: 'appstore',
      },
      version,
      content,
      collections,
      data_endpoint: `/apps/${app.nompage}/data`,
    },
    meta: { version: API_VERSION, source: 'appstore + app_versions + app_pages + app_blocks' },
  });
}

/* ── Données d'application (propres au compte, jamais partagées) ─ */

async function handleAppData(req, admin, slug, url, rowId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const cleanSlug = str(slug);
  if (!cleanSlug) return fail(422, 'missing_app', 'Identifiant d’application manquant.');

  const granted = await canUseApp(admin, user, cleanSlug);
  if (!granted) {
    return fail(403, 'app_not_granted', 'Ce compte n’a pas accès à cette application.');
  }

  const userId = Number(user.id);
  const body = req.method === 'GET' ? {} : ((await req.json().catch(() => undefined)) || {});
  const collection = str(body.collection) || str(url.searchParams.get('collection')) || 'default';

  if (req.method === 'GET') {
    const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 100, 1), 200);
    const { data: rows, error } = await admin
      .from('zifek_app_user_data')
      .select('id, collection, record_key, payload, created_at, updated_at')
      .eq('user_id', userId)
      .eq('app_slug', cleanSlug)
      .eq('collection', collection)
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) return fail(500, 'app_data_unavailable', 'Lecture des données impossible : ' + error.message);

    return json({
      success: true,
      data: {
        app: cleanSlug,
        collection,
        records: ((rows || [])).map((row) => ({
          id: Number(row.id),
          key: row.record_key ?? null,
          payload: row.payload ?? {},
          created_at: row.created_at ?? null,
          updated_at: row.updated_at ?? null,
        })),
      },
      meta: { version: API_VERSION, scope: 'user', source: 'zifek_app_user_data' },
    });
  }

  if (req.method === 'POST') {
    const payload = body.payload !== undefined ? body.payload : body.data;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return fail(422, 'invalid_payload', 'payload doit être un objet JSON.');
    }
    const { data: created, error } = await admin
      .from('zifek_app_user_data')
      .insert({
        user_id: userId,
        app_slug: cleanSlug,
        collection,
        record_key: str(body.key) || str(body.record_key) || null,
        payload,
      })
      .select('id, collection, record_key, payload, created_at, updated_at');
    if (error || !created || created.length === 0) {
      return fail(500, 'app_data_write_failed', 'Enregistrement impossible : ' + ((error && error.message) || 'erreur inconnue'));
    }
    const row = created[0];
    return json(
      {
        success: true,
        data: {
          record: {
            id: Number(row.id),
            key: row.record_key ?? null,
            payload: row.payload ?? {},
            created_at: row.created_at ?? null,
            updated_at: row.updated_at ?? null,
          },
        },
      },
      201,
    );
  }

  if ((req.method === 'PATCH' || req.method === 'PUT') && rowId) {
    const id = Number(rowId);
    if (!Number.isFinite(id)) return fail(422, 'invalid_record', 'Identifiant d’enregistrement invalide.');

    const { data: existing } = await admin
      .from('zifek_app_user_data')
      .select('id, payload')
      .eq('id', id)
      .eq('user_id', userId)
      .eq('app_slug', cleanSlug)
      .maybeSingle();
    if (!existing) return fail(404, 'record_not_found', 'Enregistrement introuvable pour ce compte.');

    const incoming = body.payload !== undefined ? body.payload : body.data;
    if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
      return fail(422, 'invalid_payload', 'payload doit être un objet JSON.');
    }
    const payload = body.replace === true
      ? incoming
      : { ...(existing.payload || {}), ...incoming };

    const { data: updated, error } = await admin
      .from('zifek_app_user_data')
      .update({ payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('user_id', userId)
      .eq('app_slug', cleanSlug)
      .select('id, collection, record_key, payload, created_at, updated_at');
    if (error || !updated || updated.length === 0) {
      return fail(500, 'app_data_write_failed', 'Mise à jour impossible : ' + ((error && error.message) || 'erreur inconnue'));
    }
    const row = updated[0];
    return json({
      success: true,
      data: {
        record: {
          id: Number(row.id),
          key: row.record_key ?? null,
          payload: row.payload ?? {},
          created_at: row.created_at ?? null,
          updated_at: row.updated_at ?? null,
        },
      },
    });
  }

  if (req.method === 'DELETE' && rowId) {
    const id = Number(rowId);
    if (!Number.isFinite(id)) return fail(422, 'invalid_record', 'Identifiant d’enregistrement invalide.');
    const { data: deleted, error } = await admin
      .from('zifek_app_user_data')
      .delete()
      .eq('id', id)
      .eq('user_id', userId)
      .eq('app_slug', cleanSlug)
      .select('id');
    if (error) return fail(500, 'app_data_delete_failed', 'Suppression impossible : ' + error.message);
    if (!deleted || deleted.length === 0) return fail(404, 'record_not_found', 'Enregistrement introuvable pour ce compte.');
    return json({ success: true, data: { deleted: true, id } });
  }

  return fail(405, 'method_not_allowed', 'Utilisez GET, POST, PATCH/DELETE avec l’identifiant d’enregistrement.');
}

/* ── Catalogue public ──────────────────────────────────────────── */

async function handleProducts(admin, url) {
  const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 20, 1), 50);
  const offset = Math.max(num(url.searchParams.get('offset')) ?? 0, 0);
  const query = str(url.searchParams.get('query') || url.searchParams.get('q'));
  const city = str(url.searchParams.get('city') || url.searchParams.get('ville'));

  let request = admin
    .from('product_items')
    .select('id, name, description, price, currency, stock, media, discount_enabled, discount_price, ville, category_id', { count: 'exact' })
    .eq('status', 'active')
    .order('id', { ascending: false })
    .range(offset, offset + limit - 1);
  if (query) request = request.ilike('name', `%${query}%`);
  if (city) request = request.ilike('ville', `%${city}%`);

  const { data, error, count } = await request;
  if (error) return fail(500, 'catalog_unavailable', 'Catalogue indisponible : ' + error.message);

  const products = ((data || [])).map((row) => {
    const media = Array.isArray(row.media) && row.media.length > 0 ? row.media[0] : null;
    const sale = row.discount_enabled === true && row.discount_price != null ? Number(row.discount_price) : null;
    return {
      id: Number(row.id),
      name: row.name ?? null,
      description: row.description ?? null,
      price: sale != null ? sale : (row.price == null ? null : Number(row.price)),
      price_before_discount: sale != null && row.price != null ? Number(row.price) : null,
      currency: row.currency ?? null,
      stock: row.stock == null ? null : Number(row.stock),
      in_stock: row.stock == null ? null : Number(row.stock) > 0,
      city: row.ville ?? null,
      category_id: row.category_id == null ? null : Number(row.category_id),
      image: media && typeof media.url === 'string' ? media.url : null,
    };
  });

  return json({
    success: true,
    data: { products },
    meta: { total: count ?? products.length, returned: products.length, limit, offset, version: API_VERSION, source: 'product_items' },
  });
}

/* ── Catégories produits : référentiel du formulaire mobile ──────
 *
 * La fiche produit du téléphone ne doit coder AUCUNE catégorie en dur :
 * elle affiche les lignes de `product_categories` (les mêmes que le
 * dashboard), et le serveur refuse un category_id inventé.
 */

const PRODUCT_STATUSES = [
  { valeur: 'active', libelle: 'Publié' },
  { valeur: 'draft', libelle: 'Brouillon' },
  { valeur: 'inactive', libelle: 'Masqué' },
];

const PRODUCT_TYPES = [
  { valeur: 'physical', libelle: 'Produit physique' },
  { valeur: 'digital', libelle: 'Produit numérique' },
];

function categoryView(row) {
  return {
    id: Number(row.id),
    nom: row.name ?? null,
    parent_id: row.parent_id == null ? null : Number(row.parent_id),
    ordre: Number(row.sort_order ?? 0),
  };
}

function buildCategoryTree(flat) {
  const nodes = new Map();
  flat.forEach((item) => nodes.set(item.id, { ...item, children: [] }));
  const roots = [];
  nodes.forEach((node) => {
    const parent = node.parent_id != null && node.parent_id > 0 ? nodes.get(node.parent_id) : null;
    if (parent) parent.children.push(node);
    else roots.push(node);
  });
  return roots;
}

async function catalogCategories(admin) {
  const { data, error } = await admin
    .from('product_categories')
    .select('id, name, parent_id, sort_order')
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true });
  if (error) return { error: error.message };
  const flat = ((data || [])).map(categoryView);
  return { flat, tree: buildCategoryTree(flat) };
}

async function productCountsByCategory(admin) {
  const { data } = await admin.from('product_items').select('category_id').eq('status', 'active').limit(5000);
  const counts = new Map();
  ((data || [])).forEach((row) => {
    const id = row.category_id == null ? null : Number(row.category_id);
    if (id == null || !Number.isFinite(id)) return;
    counts.set(id, (counts.get(id) || 0) + 1);
  });
  return counts;
}

/** Aucune catégorie n’est acceptée si elle ne vient pas du backend. */
async function categoryIsKnown(admin, rawId) {
  const id = num(rawId);
  if (id == null || id <= 0) return true;
  const { data } = await admin.from('product_categories').select('id').eq('id', id).maybeSingle();
  return Boolean(data);
}

async function decoratedCategories(admin) {
  const [cats, counts] = await Promise.all([catalogCategories(admin), productCountsByCategory(admin)]);
  if (cats.error) return { error: cats.error };
  const byId = new Map(cats.flat.map((item) => [item.id, item]));
  const categories = cats.flat.map((item) => ({
    ...item,
    parent_nom: item.parent_id != null && byId.get(item.parent_id) ? byId.get(item.parent_id).nom : null,
    produits: counts.get(item.id) || 0,
  }));
  return { categories, tree: buildCategoryTree(categories) };
}

async function handleReferenceCategories(admin) {
  const result = await decoratedCategories(admin);
  if (result.error) return fail(500, 'reference_unavailable', 'Catégories indisponibles : ' + result.error);
  return json({
    success: true,
    data: {
      categories: result.categories,
      tree: result.tree,
      default_category_id: result.categories.length > 0 ? result.categories[0].id : null,
    },
    meta: {
      version: API_VERSION,
      source: 'product_categories + product_items',
      total: result.categories.length,
      rule: 'La fiche produit mobile affiche cette liste : le serveur refuse tout category_id absent de la table.',
    },
  });
}

async function handleReferenceProducts(admin) {
  const result = await decoratedCategories(admin);
  if (result.error) return fail(500, 'reference_unavailable', 'Catégories indisponibles : ' + result.error);
  return json({
    success: true,
    data: {
      categories: result.categories,
      tree: result.tree,
      product_types: PRODUCT_TYPES,
      statuses: PRODUCT_STATUSES,
      pricing_modes: [
        { valeur: 0, libelle: 'Prix unique pour toutes les variantes' },
        { valeur: 1, libelle: 'Prix différent par variante' },
      ],
      default_currency: 'MAD',
      required_fields: ['name', 'price'],
      optional_fields: ['description', 'stock', 'status', 'category_id', 'ville', 'pays', 'currency', 'discount_enabled', 'discount_price', 'pricing_mode', 'product_type', 'media'],
    },
    meta: {
      version: API_VERSION,
      source: 'product_categories + product_items',
      total_categories: result.categories.length,
      rule: 'Un seul appel suffit pour construire le formulaire produit : catégories réelles, types, statuts et devise par défaut.',
    },
  });
}

/* ── Fiches détaillées : la modal de l’agent mobile ─────────────
 *
 * L’agent ne renvoie qu’une carte légère (type + id). Au clic,
 * l’application demande CETTE fiche : elle contient déjà tout ce qu’il
 * faut pour dessiner la modal (image, prix, sections, vendeur, actions),
 * dans un ordre stable. Rien n’est donc codé en dur dans l’application,
 * et une modification côté backend se voit immédiatement.
 */

const DETAIL_SCHEMA = 'zifek.discovery.detail.v1';

function stripHtml(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function priceLabel(amount, currency) {
  if (amount == null) return null;
  const value = Number(amount);
  if (!Number.isFinite(value)) return null;
  const formatted = value.toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const cur = String(currency || '').toUpperCase();
  return cur ? `${formatted} ${cur}` : formatted;
}

function detailSection(label, value) {
  const text = value == null ? '' : String(value).trim();
  if (!text) return null;
  return { label: label, value: text };
}

function withoutEmpty(list) {
  return (list || []).filter(Boolean);
}

async function sellerCard(admin, sellerId) {
  const id = num(sellerId);
  if (id == null || id <= 0) return null;
  const { data } = await admin.from('users').select('*').eq('id', id).maybeSingle();
  if (!data) return null;
  return {
    id: Number(data.id),
    nom: data.nomcommerce || data.name || null,
    user_name: data.user_name ?? null,
    image: data.image ?? null,
    ville: data.Ville ?? null,
    pays: data.Pays ?? null,
    telephone: data.telephone ?? null,
    whatsapp: data.whatsapp ?? data.telephone ?? null,
    monnaie: data.monaie ?? 'MAD',
    description: stripHtml(data.description) || null,
  };
}

async function categoryNameOf(admin, categoryId, cache) {
  const id = num(categoryId);
  if (id == null || id <= 0) return null;
  if (cache.has(id)) return cache.get(id);
  const { data } = await admin.from('product_categories').select('name').eq('id', id).maybeSingle();
  const name = data && data.name ? String(data.name) : null;
  cache.set(id, name);
  return name;
}

async function productModal(admin, id) {
  const { data: row, error } = await admin.from('product_items').select('*').eq('id', id).maybeSingle();
  if (error) return { fail: fail(500, 'product_unavailable', 'Lecture du produit impossible : ' + error.message) };
  if (!row) return { fail: fail(404, 'product_not_found', 'Ce produit n’existe plus.') };

  const catCache = new Map();
  const [cat, seller, variants, skus] = await Promise.all([
    categoryNameOf(admin, row.category_id, catCache),
    sellerCard(admin, row.idcommerce ?? row.owner),
    admin.from('product_variants').select('id, name, options, sort_order').eq('product_id', id).order('sort_order', { ascending: true }),
    admin.from('product_skus').select('id, label, options, price, stock').eq('product_id', id),
  ]);

  const media = Array.isArray(row.media) ? row.media : [];
  const gallery = media.map((entry) => (entry && typeof entry.url === 'string' ? entry.url : null)).filter(Boolean);
  const photos = photoList(gallery);
  const sale = row.discount_enabled === true && row.discount_price != null ? Number(row.discount_price) : null;
  const price = sale != null ? sale : (row.price == null ? null : Number(row.price));
  const before = sale != null && row.price != null ? Number(row.price) : null;
  const stock = row.stock == null ? null : Number(row.stock);
  const currency = row.currency || (seller && seller.monnaie) || 'MAD';

  return {
    payload: {
      type: 'produit',
      resource_type: 'product',
      legacy_type: 'product',
      id: Number(row.id),
      title: row.name ?? null,
      subtitle: cat || (row.product_type === 'digital' ? 'Produit numérique' : 'Produit'),
      image: gallery[0] || null,
      gallery,
      photos,
      photo_count: photos.length,
      price,
      price_before_discount: before,
      price_label: priceLabel(price, currency),
      price_before_label: priceLabel(before, currency),
      currency,
      badge: stock == null ? null : stock > 0 ? 'En stock' : 'Rupture de stock',
      available: stock == null ? true : stock > 0,
      location: { ville: row.ville ?? null, pays: row.pays ?? null },
      description: stripHtml(row.description),
      description_html: row.description ?? null,
      sections: withoutEmpty([
        detailSection('Catégorie', cat),
        detailSection('Sous-catégorie', row.subcategory),
        detailSection('Type', row.product_type === 'digital' ? 'Produit numérique' : 'Produit physique'),
        detailSection('Disponibilité', stock == null ? 'Disponible' : stock > 0 ? `${stock} en stock` : 'Rupture de stock'),
        detailSection('Référence', row.sku),
        detailSection('Code-barres', row.barcode),
        detailSection('Ville', row.ville),
        detailSection('Pays', row.pays),
      ]),
      variants: ((variants && variants.data) || []).map((variant) => ({
        id: Number(variant.id),
        nom: variant.name ?? null,
        options: variant.options ?? [],
      })),
      skus: ((skus && skus.data) || []).map((sku) => ({
        id: Number(sku.id),
        libelle: sku.label ?? null,
        options: sku.options ?? [],
        prix: sku.price == null ? null : Number(sku.price),
        prix_label: priceLabel(sku.price, currency),
        stock: sku.stock == null ? null : Number(sku.stock),
      })),
      seller,
      actions: withoutEmpty([
        stock != null && stock <= 0 ? null : { key: 'add_to_cart', label: 'Ajouter au panier', kind: 'cart', product_id: Number(row.id) },
        seller && seller.telephone ? { key: 'call', label: 'Appeler la boutique', kind: 'tel', value: seller.telephone } : null,
        seller && seller.whatsapp
          ? { key: 'whatsapp', label: 'WhatsApp', kind: 'link', value: 'https://wa.me/' + String(seller.whatsapp).replace(/[^0-9]/g, '') }
          : null,
      ]),
      raw: {
        status: row.status ?? null,
        category_id: row.category_id ?? null,
        stock,
        price: row.price == null ? null : Number(row.price),
        discount_price: row.discount_price == null ? null : Number(row.discount_price),
        created_at: row.created_at ?? null,
        updated_at: row.updated_at ?? null,
      },
      source: 'product_items',
    },
  };
}

async function serviceModal(admin, id) {
  const { data: row, error } = await admin.from('services').select('*').eq('id', id).maybeSingle();
  if (error) return { fail: fail(500, 'service_unavailable', 'Lecture du service impossible : ' + error.message) };
  if (!row) return { fail: fail(404, 'service_not_found', 'Ce service n’existe plus.') };

  const seller = await sellerCard(admin, row.owner ?? row.idvendeur);
  const currency = (seller && seller.monnaie) || 'MAD';
  const price = row.prix == null ? null : Number(row.prix);
  const gallery = withoutEmpty([row.product_image, row.video]);
  const photos = photoList([row.product_image]);

  return {
    payload: {
      type: 'service',
      resource_type: 'service',
      id: Number(row.id),
      title: row.titre ?? null,
      subtitle: row.typeservice || 'Service',
      image: row.product_image || null,
      gallery,
      photos,
      photo_count: photos.length,
      price,
      price_before_discount: null,
      price_label: priceLabel(price, currency),
      price_before_label: null,
      currency,
      badge: 'Service',
      available: true,
      location: { ville: row.ville ?? null, pays: row.pays ?? null },
      description: stripHtml(row.description || row.detailssup || row.contenu),
      description_html: row.detailssup || row.description || null,
      sections: withoutEmpty([
        detailSection('Type', row.typeservice),
        detailSection('Catégorie', row.categorie_id),
        detailSection('Ville', row.ville),
        detailSection('Pays', row.pays),
        detailSection('Vues', row.vue),
      ]),
      variants: [],
      skus: [],
      seller,
      actions: withoutEmpty([
        { key: 'book', label: 'Prendre rendez-vous', kind: 'route', value: 'booking', service_id: Number(row.id) },
        seller && seller.telephone ? { key: 'call', label: 'Appeler', kind: 'tel', value: seller.telephone } : null,
        seller && seller.whatsapp
          ? { key: 'whatsapp', label: 'WhatsApp', kind: 'link', value: 'https://wa.me/' + String(seller.whatsapp).replace(/[^0-9]/g, '') }
          : null,
      ]),
      raw: { categorie_id: row.categorie_id ?? null, owner: row.owner ?? null, idvendeur: row.idvendeur ?? null },
      source: 'services',
    },
  };
}

async function annonceModal(admin, id) {
  const { data: row, error } = await admin.from('annonce').select('*').eq('id', id).maybeSingle();
  if (error) return { fail: fail(500, 'annonce_unavailable', 'Lecture de l’annonce impossible : ' + error.message) };
  if (!row) return { fail: fail(404, 'annonce_not_found', 'Cette annonce n’existe plus.') };

  const seller = await sellerCard(admin, row.idvendeur);
  const currency = (seller && seller.monnaie) || 'MAD';
  const parsedPrice = row.prix == null || String(row.prix).trim() === '' ? null : Number(String(row.prix).replace(/[^0-9.,-]/g, '').replace(',', '.'));
  const price = parsedPrice != null && Number.isFinite(parsedPrice) ? parsedPrice : null;
  const { data: extraPhotos } = await admin
    .from('annonces_images')
    .select('image')
    .eq('idannonce', id)
    .order('id', { ascending: true });
  const photos = photoList([row.image, ...((extraPhotos || []).map((entry) => entry.image))]);
  const gallery = photos.map((photo) => photo.url);
  const period = row.date_debut && row.date_fin ? `${row.date_debut} → ${row.date_fin}` : row.date_debut || row.date_fin || null;

  return {
    payload: {
      type: 'annonce',
      resource_type: 'annonce',
      id: Number(row.id),
      title: row.titre ?? null,
      subtitle: row.type || 'Annonce',
      image: gallery[0] || null,
      gallery,
      photos,
      photo_count: photos.length,
      videos: withoutEmpty([row.video]),
      price,
      price_before_discount: null,
      price_label: priceLabel(price, currency),
      price_before_label: null,
      currency,
      badge: row.is_boost === true ? 'Mise en avant' : 'Annonce',
      available: row.disponible !== false,
      location: { ville: row.ville ?? null, pays: row.pays ?? null },
      description: stripHtml(row.description),
      description_html: row.description ?? null,
      sections: withoutEmpty([
        detailSection('Type', row.type),
        detailSection('Période', period),
        detailSection('Ville', row.ville),
        detailSection('Pays', row.pays),
        detailSection('Téléphone', row.telephone),
        detailSection('Disponibilité', row.disponible === false ? 'Indisponible' : 'Disponible'),
      ]),
      variants: [],
      skus: [],
      seller,
      actions: withoutEmpty([
        row.telephone ? { key: 'call', label: 'Appeler', kind: 'tel', value: row.telephone } : null,
        row.telephone
          ? { key: 'whatsapp', label: 'WhatsApp', kind: 'link', value: 'https://wa.me/' + String(row.telephone).replace(/[^0-9]/g, '') }
          : null,
        { key: 'share', label: 'Partager', kind: 'share', value: 'annonce/' + Number(row.id) },
      ]),
      raw: { categorie_id: row.idcategorie ?? null, created: row.created ?? null, publique: Number(row.publique ?? 1) },
      source: 'annonce',
    },
  };
}

const MODAL_TYPES = {
  product: 'product',
  produit: 'product',
  produits: 'product',
  service: 'service',
  services: 'service',
  annonce: 'annonce',
  annonces: 'annonce',
  logement: 'logement',
  logements: 'logement',
  hebergement: 'logement',
  hebergements: 'logement',
  accommodation: 'logement',
  offre: 'offre',
  offres: 'offre',
  booking: 'offre',
  reservable: 'offre',
  evenement: 'evenement',
  evenements: 'evenement',
  event: 'evenement',
  events: 'evenement',
};

async function handleCatalogItem(admin, url, forcedType, forcedId) {
  const rawType = forcedType || str(url.searchParams.get('type') || url.searchParams.get('resource_type'));
  const kind = MODAL_TYPES[rawType.toLowerCase()];
  if (!kind) {
    return fail(422, 'invalid_type', 'type doit valoir produit, service, annonce, logement, offre ou evenement.', {
      allowed_types: ['produit', 'service', 'annonce', 'logement', 'offre', 'evenement'],
    });
  }

  const id = num(forcedId != null && forcedId !== '' ? forcedId : (url.searchParams.get('id') || url.searchParams.get('resource_id')));
  if (id == null || id <= 0) return fail(422, 'invalid_id', 'Identifiant manquant : ?id=123.');

  let result;
  if (kind === 'product') result = await productModal(admin, id);
  else if (kind === 'service') result = await serviceModal(admin, id);
  else if (kind === 'logement') result = await logementModal(admin, id);
  else if (kind === 'offre') result = await offreModal(admin, id);
  else if (kind === 'evenement') result = await evenementModal(admin, id);
  else result = await annonceModal(admin, id);
  if (result.fail) return result.fail;

  return json({
    success: true,
    data: result.payload,
    meta: {
      version: API_VERSION,
      source: result.payload.source,
      schema: DETAIL_SCHEMA,
      structure: {
        types: ['produit', 'service', 'annonce', 'logement', 'offre', 'evenement'],
        card: ['type', 'id', 'title', 'subtitle', 'thumbnail_url', 'price_label', 'badge', 'seller', 'detail_endpoint'],
        modal: ['image + gallery + photos', 'title', 'subtitle', 'badge', 'price_label (+ price_before_label)', 'location', 'sections[]', 'description', 'seller', 'variants', 'availability', 'actions[]'],
        sections: 'Liste { label, value } déjà prête à afficher, sans logique métier côté application.',
        actions: 'kind = cart | reserve | tel | link | route | share : l’application choisit seulement l’icône et le geste.',
        rule: 'La carte ne porte que type + id : la modal recharge cette fiche pour rester à jour (prix, stock, vendeur).',
      },
    },
  });
}

async function handleCatalogSearch(admin, url) {
  const rawType = str(url.searchParams.get('type')) || 'all';
  const normalized = MODAL_TYPES[rawType.toLowerCase()] || (rawType.toLowerCase() === 'all' ? 'all' : null);
  if (!normalized) return fail(422, 'invalid_type', 'type doit valoir all, product, service ou annonce.');

  const query = str(url.searchParams.get('q') || url.searchParams.get('query'));
  const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 10, 1), 20);
  const want = (key) => normalized === 'all' || normalized === key;
  const items = [];
  const errors = [];

  if (want('product')) {
    let request = admin
      .from('product_items')
      .select('id, name, description, price, currency, stock, media, discount_enabled, discount_price, ville, pays')
      .eq('status', 'active')
      .order('id', { ascending: false })
      .limit(limit);
    if (query) request = request.ilike('name', '%' + query + '%');
    const { data, error } = await request;
    if (error) errors.push('produits : ' + error.message);
    ((data || [])).forEach((row) => {
      const media = Array.isArray(row.media) ? row.media : [];
      const cover = media.length > 0 && media[0] && typeof media[0].url === 'string' ? media[0].url : null;
      const sale = row.discount_enabled === true && row.discount_price != null ? Number(row.discount_price) : null;
      const price = sale != null ? sale : (row.price == null ? null : Number(row.price));
      const stock = row.stock == null ? null : Number(row.stock);
      items.push({
        type: 'produit',
        id: Number(row.id),
        title: row.name ?? null,
        subtitle: stripHtml(row.description).slice(0, 120) || null,
        image: cover,
        thumbnail_url: cover,
        price,
        price_label: priceLabel(price, row.currency || 'MAD'),
        currency: row.currency ?? null,
        badge: stock == null ? null : stock > 0 ? 'En stock' : 'Rupture de stock',
        location: { ville: row.ville ?? null, pays: row.pays ?? null },
        detail_endpoint: { route: 'catalog/item', type: 'produit', id: Number(row.id) },
        endpoint: '/catalog/item?type=produit&id=' + Number(row.id),
      });
    });
  }

  if (want('service')) {
    let request = admin
      .from('services')
      .select('id, titre, description, prix, product_image, ville, pays, typeservice')
      .order('id', { ascending: false })
      .limit(limit);
    if (query) request = request.ilike('titre', '%' + query + '%');
    const { data, error } = await request;
    if (error) errors.push('services : ' + error.message);
    ((data || [])).forEach((row) => {
      const price = row.prix == null ? null : Number(row.prix);
      items.push({
        type: 'service',
        id: Number(row.id),
        title: row.titre ?? null,
        subtitle: stripHtml(row.description).slice(0, 120) || row.typeservice || null,
        image: row.product_image || null,
        price,
        price_label: priceLabel(price, null),
        currency: null,
        badge: row.typeservice || 'Service',
        location: { ville: row.ville ?? null, pays: row.pays ?? null },
        detail_endpoint: { route: 'catalog/item', type: 'service', id: Number(row.id) },
        endpoint: '/catalog/item?type=service&id=' + Number(row.id),
      });
    });
  }

  if (want('annonce')) {
    let request = admin
      .from('annonce')
      .select('id, titre, description, prix, image, ville, pays, type, is_boost')
      .order('id', { ascending: false })
      .limit(limit);
    if (query) request = request.ilike('titre', '%' + query + '%');
    const { data, error } = await request;
    if (error) errors.push('annonces : ' + error.message);
    ((data || [])).forEach((row) => {
      const parsed = row.prix == null || String(row.prix).trim() === ''
        ? null
        : Number(String(row.prix).replace(/[^0-9.,-]/g, '').replace(',', '.'));
      const price = parsed != null && Number.isFinite(parsed) ? parsed : null;
      items.push({
        type: 'annonce',
        id: Number(row.id),
        title: row.titre ?? null,
        subtitle: stripHtml(row.description).slice(0, 120) || null,
        image: row.image || null,
        price,
        price_label: priceLabel(price, null),
        currency: null,
        badge: row.is_boost === true ? 'Mise en avant' : (row.type || 'Annonce'),
        location: { ville: row.ville ?? null, pays: row.pays ?? null },
        detail_endpoint: { route: 'catalog/item', type: 'annonce', id: Number(row.id) },
        endpoint: '/catalog/item?type=annonce&id=' + Number(row.id),
      });
    });
  }

  return json({
    success: true,
    data: { query, type: normalized, items, total: items.length },
    meta: {
      version: API_VERSION,
      source: 'product_items + services + annonce',
      schema: DETAIL_SCHEMA,
      ...(errors.length > 0 ? { errors: errors } : {}),
      rule: 'Chaque carte ne contient qu’un type et un identifiant : ouvrez detail_endpoint pour la fiche complète de la modal.',
    },
  });
}

/* ── Assistant IA : discussions du compte ───────────────────────
 *
 * Les mêmes tables que le chat du site web :
 *   • core_conversations        → un fil (entity_type « ai_client »)
 *   • core_conversation_messages → les messages du fil
 * Le moteur (AnythingLLM) reste côté serveur : l'application n'envoie
 * qu'un texte et ne détient aucune clé.
 */

const CHAT_CHANNEL = 'ai_chat';
const CHAT_ENTITY = 'ai_client';
const CHAT_DEFAULT_TITLE = 'Nouvelle discussion';
const CHAT_MAX_MESSAGE = 4000;
const CHAT_THREAD_FIELDS = 'id, subject, status, unread_count, last_message_at, created_at, updated_at';

function chatRole(authorType) {
  const value = String(authorType || '').toLowerCase();
  return ['ai', 'assistant', 'agent', 'bot'].includes(value) ? 'assistant' : 'user';
}

function chatMessageView(row, feedbackRating) {
  const cards = cardsFromStored(row.attachments);
  const text = row.body == null ? '' : String(row.body);
  return {
    id: Number(row.id),
    conversation_id: row.conversation_id == null ? null : Number(row.conversation_id),
    role: chatRole(row.author_type),
    author_type: row.author_type ?? null,
    author_name: row.author_name ?? null,
    content: text,
    body: text,
    text,
    cards,
    attachments: cards,
    feedback: feedbackRating ? { rating: feedbackRating } : null,
    feedback_rating: feedbackRating || null,
    created_at: row.created_at ?? null,
  };
}

function chatThreadView(row) {
  const title = str(row.subject) || CHAT_DEFAULT_TITLE;
  return {
    id: Number(row.id),
    thread_id: Number(row.id),
    title,
    subject: title,
    status: row.status ?? null,
    unread: Number(row.unread_count ?? 0),
    unread_count: Number(row.unread_count ?? 0),
    created_at: row.created_at ?? null,
    updated_at: row.updated_at ?? null,
    last_message_at: row.last_message_at ?? row.updated_at ?? row.created_at ?? null,
    message_count: 0,
    preview: null,
    last_message: null,
  };
}

async function chatThreadRows(admin, userId, limit) {
  const { data, error } = await admin
    .from('core_conversations')
    .select(CHAT_THREAD_FIELDS)
    .eq('entity_type', CHAT_ENTITY)
    .eq('entity_id', String(userId))
    .is('deleted_at', null)
    .order('last_message_at', { ascending: false, nullsFirst: false })
    .limit(limit);
  if (error) return { error: error.message };
  return { rows: data || [] };
}

async function chatThreadOwned(admin, userId, rawId) {
  const id = num(rawId);
  if (id == null || id <= 0) return null;
  const { data } = await admin
    .from('core_conversations')
    .select(CHAT_THREAD_FIELDS)
    .eq('id', id)
    .eq('entity_type', CHAT_ENTITY)
    .eq('entity_id', String(userId))
    .is('deleted_at', null)
    .maybeSingle();
  return data || null;
}

async function createChatThread(admin, userId, title) {
  const nowIso = new Date().toISOString();
  const { data, error } = await admin
    .from('core_conversations')
    .insert({
      channel: CHAT_CHANNEL,
      subject: str(title) || CHAT_DEFAULT_TITLE,
      entity_type: CHAT_ENTITY,
      entity_id: String(userId),
      status: 'open',
      unread_count: 0,
      last_message_at: nowIso,
      metadata: { client_user_id: Number(userId), engine: 'anythingllm', created_via: 'zifek-mobile-api' },
    })
    .select(CHAT_THREAD_FIELDS)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

/** Derniers messages d'un fil, du plus ancien au plus récent.
 *  Le vote du compte (up/down) est joint pour restaurer l’état des boutons. */
async function chatMessagesOf(admin, conversationId, limit, userId) {
  const { data, error } = await admin
    .from('core_conversation_messages')
    .select('id, conversation_id, author_type, author_name, body, attachments, created_at')
    .eq('conversation_id', Number(conversationId))
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) return { error: error.message };
  const rows = ((data || [])).reverse();

  const ratings = new Map();
  if (userId) {
    const ids = rows.map((row) => Number(row.id)).filter((id) => Number.isFinite(id));
    if (ids.length > 0) {
      try {
        const { data: votes } = await admin
          .from('zifek_mobile_message_feedback')
          .select('message_id, rating')
          .eq('user_id', Number(userId))
          .in('message_id', ids);
        ((votes || [])).forEach((vote) => ratings.set(Number(vote.message_id), vote.rating));
      } catch {
        /* votes indisponibles : l’historique reste lisible */
      }
    }
  }

  return { messages: rows.map((row) => chatMessageView(row, ratings.get(Number(row.id)))) };
}

/** Ajoute l'aperçu et le nombre de messages à chaque fil. */
async function decorateChatThreads(admin, rows) {
  const threads = (rows || []).map(chatThreadView);
  if (threads.length === 0) return threads;
  const ids = threads.map((thread) => thread.id);
  const { data } = await admin
    .from('core_conversation_messages')
    .select('id, conversation_id, author_type, author_name, body, attachments, created_at')
    .in('conversation_id', ids)
    .order('created_at', { ascending: false })
    .limit(1000);

  const stats = new Map();
  ((data || [])).forEach((row) => {
    const key = Number(row.conversation_id);
    const entry = stats.get(key) || { count: 0, last: null };
    entry.count += 1;
    if (!entry.last) entry.last = row;
    stats.set(key, entry);
  });

  return threads.map((thread) => {
    const entry = stats.get(thread.id);
    const last = entry && entry.last ? chatMessageView(entry.last) : null;
    return {
      ...thread,
      message_count: entry ? entry.count : 0,
      last_message: last,
      preview: last ? String(last.content || '').replace(/\s+/g, ' ').trim().slice(0, 140) : null,
    };
  });
}

function chatThreadPayload(thread, messages) {
  const last = messages.length > 0 ? messages[messages.length - 1] : null;
  return {
    ...chatThreadView(thread),
    message_count: messages.length,
    last_message: last,
    preview: last ? String(last.content || '').replace(/\s+/g, ' ').trim().slice(0, 140) : null,
  };
}

async function handleChatThreads(req, admin, url) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const userId = Number(auth.user.id);

  if (req.method === 'POST') {
    const body = (await req.json().catch(() => undefined)) || {};
    const created = await createChatThread(admin, userId, str(body.title) || str(body.subject));
    if (!created) return fail(500, 'thread_unavailable', 'Création de la discussion impossible.');
    return json({ success: true, data: { thread: chatThreadView(created) } }, 201);
  }

  const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 30, 1), 60);
  const result = await chatThreadRows(admin, userId, limit);
  if (result.error) return fail(500, 'threads_unavailable', 'Historique indisponible : ' + result.error);
  const threads = await decorateChatThreads(admin, result.rows);

  return json({
    success: true,
    data: { threads, conversations: threads, total: threads.length },
    meta: {
      version: API_VERSION,
      source: 'core_conversations + core_conversation_messages',
      scope: 'compte',
      rule: 'Un fil n’est visible que par le compte qui l’a ouvert : l’identifiant du compte n’est jamais lu depuis la requête.',
    },
  });
}

async function handleChatThread(req, admin, url, rawId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const userId = Number(auth.user.id);
  const thread = await chatThreadOwned(admin, userId, rawId);
  if (!thread) return fail(404, 'thread_not_found', 'Cette discussion n’existe pas ou ne vous appartient pas.');

  if (req.method === 'DELETE') {
    const nowIso = new Date().toISOString();
    const { error } = await admin
      .from('core_conversations')
      .update({ deleted_at: nowIso, deleted_by: userId })
      .eq('id', Number(thread.id));
    if (error) return fail(500, 'thread_delete_failed', 'Suppression impossible : ' + error.message);
    return json({ success: true, data: { deleted: true, id: Number(thread.id) } });
  }

  if (req.method === 'PATCH' || req.method === 'PUT') {
    const body = (await req.json().catch(() => undefined)) || {};
    const patch = {};
    const title = str(body.title) || str(body.subject);
    if (title) patch.subject = title.slice(0, 120);
    if (body.read === true || str(url.searchParams.get('read')) === '1') patch.unread_count = 0;
    if (Object.keys(patch).length === 0) {
      return fail(422, 'nothing_to_update', 'Fournissez title / subject, ou read=true pour marquer la discussion comme lue.');
    }
    patch.updated_at = new Date().toISOString();
    const { data, error } = await admin
      .from('core_conversations')
      .update(patch)
      .eq('id', Number(thread.id))
      .select(CHAT_THREAD_FIELDS);
    if (error || !data || data.length === 0) {
      return fail(500, 'thread_update_failed', 'Mise à jour impossible : ' + ((error && error.message) || 'erreur inconnue'));
    }
    return json({ success: true, data: { thread: chatThreadView(data[0]) } });
  }

  const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 100, 1), 200);
  const result = await chatMessagesOf(admin, thread.id, limit, userId);
  if (result.error) return fail(500, 'messages_unavailable', 'Messages indisponibles : ' + result.error);

  return json({
    success: true,
    data: {
      thread: chatThreadPayload(thread, result.messages),
      messages: result.messages,
      conversation_id: Number(thread.id),
    },
    meta: {
      version: API_VERSION,
      source: 'core_conversation_messages',
      rule: 'role = user | assistant ; le texte est dans content (et body pour compatibilité).',
    },
  });
}

/** Relaie le message au moteur IA du site (zifek-agent-chat). */
async function askAssistant(userId, message, threadId) {
  const base = str(Deno.env.get('SUPABASE_URL')).replace(/\/+$/, '');
  const key = str(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
  if (!base || !key) return { error: 'Le backend Zifek n’est pas configuré.' };

  let response = null;
  try {
    response = await fetch(base + '/functions/v1/zifek-agent-chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + key,
        apikey: key,
      },
      body: JSON.stringify({ userId: Number(userId), message, conversationId: Number(threadId) }),
    });
  } catch {
    return { error: 'L’assistant IA est momentanément injoignable. Réessayez dans un instant.' };
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || payload.ok !== true) {
    const info = (payload && (payload.error || payload)) || {};
    const code = str(info.code) || 'assistant_error';
    const text = str(info.message) || 'L’assistant IA n’a pas pu répondre.';
    return { error: text, code, status: response.status };
  }

  return {
    reply: str(payload.message) || str(payload.reply),
    cards: Array.isArray(payload.resources) ? payload.resources : [],
    conversationId: num(payload.conversation_id),
    title: str(payload.conversation_title),
  };
}

/* ── Flux SSE de l'assistant ─────────────────────────────────────
 *
 * La dernière route POST accepte deux transports :
 *   • JSON complet (comportement historique, inchangé) ;
 *   • text/event-stream : la réponse arrive au fur et à mesure.
 * Le moteur (AnythingLLM) reste côté serveur ; l'application n'envoie
 * toujours qu'un texte et ne détient aucune clé.
 */

function sseHeaders() {
  return {
    ...CORS_HEADERS,
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  };
}

/** Le client demande-t-il un flux ? (?stream=1, body.stream ou Accept). */
function wantsChatStream(req, body, url) {
  if (body && body.stream === true) return true;
  const flag = str(url.searchParams.get('stream')).toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(flag)) return true;
  return str(req.headers.get('accept')).toLowerCase().includes('text/event-stream');
}

/**
 * Relaie le flux du moteur vers l'application.
 * Les événements produits sont : start, delta, card, done, error.
 */
async function streamChatReply(user, thread, message) {
  const base = str(Deno.env.get('SUPABASE_URL')).replace(/\/+$/, '');
  const key = str(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
  const threadId = Number(thread.id);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event, data) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const finish = () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          /* flux déjà fermé */
        }
      };

      send('start', { thread_id: threadId, conversation_id: threadId, created_at: new Date().toISOString() });

      if (!base || !key) {
        send('error', { code: 'backend_not_configured', message: 'Le backend Zifek n’est pas configuré.', thread_id: threadId });
        finish();
        return;
      }

      let upstream = null;
      try {
        upstream = await fetch(`${base}/functions/v1/zifek-agent-chat`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
            Authorization: `Bearer ${key}`,
            apikey: key,
          },
          body: JSON.stringify({ userId: Number(user.id), message, conversationId: threadId, stream: true }),
        });
      } catch {
        send('error', {
          code: 'assistant_unreachable',
          message: 'L’assistant IA est momentanément injoignable. Réessayez dans un instant.',
          thread_id: threadId,
        });
        finish();
        return;
      }

      if (!upstream.ok || !upstream.body) {
        let detail = '';
        try {
          detail = await upstream.text();
        } catch {
          detail = '';
        }
        let parsed = null;
        try {
          parsed = JSON.parse(detail);
        } catch {
          parsed = null;
        }
        const info = (parsed && parsed.error) || {};
        send('error', {
          code: str(info.code) || 'assistant_error',
          message: str(info.message) || 'L’assistant IA n’a pas pu répondre.',
          status: upstream.status,
          thread_id: threadId,
        });
        finish();
        return;
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      /* Les événements sont relus un par un : start, delta et error sont
         relayés à l’identique ; card et done reçoivent le format mobile
         (type + id + detail_endpoint + vendeur). */
      const passThrough = (block) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(block + '\n\n'));
        } catch {
          closed = true;
        }
      };

      const flushBlock = (block) => {
        if (!block.trim()) return;
        const lines = block.split('\n');
        let eventName = 'message';
        const dataLines = [];
        lines.forEach((line) => {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
        });
        const rawData = dataLines.join('\n');
        let payload = null;
        try {
          payload = rawData ? JSON.parse(rawData) : null;
        } catch {
          payload = null;
        }

        if (eventName === 'card') {
          const card = cardFromStored(payload);
          if (card) send('card', card);
          return;
        }
        if (eventName === 'done' && payload && typeof payload === 'object') {
          const cards = cardsFromStored(payload.resources);
          send('done', { ...payload, cards, resources: cards });
          return;
        }
        passThrough(block);
      };

      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          buffer += decoder.decode(chunk.value, { stream: true });
          let index = buffer.indexOf('\n\n');
          while (index >= 0) {
            const block = buffer.slice(0, index);
            buffer = buffer.slice(index + 2);
            flushBlock(block);
            index = buffer.indexOf('\n\n');
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) flushBlock(buffer);
      } catch {
        send('error', {
          code: 'stream_interrupted',
          message: 'La réponse de l’assistant a été interrompue. Réessayez.',
          thread_id: threadId,
        });
      }
      finish();
    },
  });

  return new Response(stream, { status: 200, headers: sseHeaders() });
}

async function handleChatSend(req, admin, rawThreadId, url) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const userId = Number(user.id);
  const body = (await req.json().catch(() => undefined)) || {};

  const message = str(body.message) || str(body.content) || str(body.text);
  if (!message) return fail(422, 'missing_message', 'Le message est vide.');
  if (message.length > CHAT_MAX_MESSAGE) {
    return fail(413, 'message_too_long', `Le message dépasse ${CHAT_MAX_MESSAGE} caractères.`);
  }

  const claimed = str(rawThreadId)
    || str(body.thread_id)
    || str(body.threadId)
    || str(body.conversation_id)
    || str(body.conversationId);

  let thread = null;
  if (claimed) {
    thread = await chatThreadOwned(admin, userId, claimed);
    if (!thread) return fail(404, 'thread_not_found', 'Cette discussion n’existe pas ou ne vous appartient pas.');
  } else {
    thread = await createChatThread(admin, userId, str(body.title) || CHAT_DEFAULT_TITLE);
    if (!thread) return fail(500, 'thread_unavailable', 'Ouverture de la discussion impossible.');
  }

  // Transport SSE : la réponse est diffusée au fur et à mesure.
  if (wantsChatStream(req, body, url)) {
    return await streamChatReply(user, thread, message);
  }

  const answer = await askAssistant(userId, message, thread.id);
  if (answer.error) {
    const status = [400, 413, 422, 429].includes(Number(answer.status)) ? Number(answer.status) : 502;
    return fail(status, answer.code || 'assistant_error', answer.error, {
      thread_id: Number(thread.id),
      hint: 'Le fil reste ouvert : le message peut être renvoyé une fois l’assistant disponible.',
    });
  }

  const conversationId = answer.conversationId && answer.conversationId > 0 ? answer.conversationId : Number(thread.id);
  const refreshed = await chatThreadOwned(admin, userId, conversationId);
  const result = await chatMessagesOf(admin, conversationId, 200, userId);
  const messages = result.messages || [];
  const finalThread = refreshed || thread;
  const mobileCards = (answer.cards || []).map(cardFromStored).filter(Boolean);

  return json({
    success: true,
    data: {
      thread: chatThreadPayload(finalThread, messages),
      thread_id: conversationId,
      conversation_id: conversationId,
      message: answer.reply,
      reply: { role: 'assistant', content: answer.reply, cards: mobileCards },
      cards: mobileCards,
      messages,
    },
    meta: {
      version: API_VERSION,
      source: 'core_conversations + core_conversation_messages + zifek-agent-chat',
      engine: 'anythingllm',
      rule: 'La réponse vient du moteur IA du site ; le message du client et la réponse sont enregistrés côté serveur, pas dans l’application.',
    },
  }, 201);
}

/* ── Cartes unifiées de l’application ────────────────────────────
 *
 * Une carte ne porte que : type + id + ce qu’il faut pour l’afficher.
 * La modal recharge ensuite /catalog/item pour rester à jour.
 * Types exposés à Flutter : produit · service · annonce · logement ·
 * offre (réservable) · evenement.
 */

const CARD_TYPES = ['produit', 'service', 'annonce', 'logement', 'offre', 'evenement'];

const CARD_TYPE_LABEL = {
  produit: 'Produit',
  service: 'Service',
  annonce: 'Annonce',
  logement: 'Logement',
  offre: 'Offre réservable',
  evenement: 'Événement',
};

function mobileTypeOf(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (['product', 'produit', 'produits'].includes(value)) return 'produit';
  if (['service', 'services', 'prestation'].includes(value)) return 'service';
  if (['annonce', 'annonces', 'ad'].includes(value)) return 'annonce';
  if (['logement', 'logements', 'hebergement', 'hebergements', 'accommodation'].includes(value)) return 'logement';
  if (['offre', 'offres', 'booking', 'reservable', 'reservation'].includes(value)) return 'offre';
  if (['event', 'evenement', 'evenements', 'events'].includes(value)) return 'evenement';
  return null;
}

function isoDate(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  const d = new Date(text.length <= 10 ? text + 'T00:00:00Z' : text);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
}

function daysBetween(fromIso, toIso) {
  if (!fromIso || !toIso) return null;
  const a = new Date(fromIso + 'T00:00:00Z').getTime();
  const b = new Date(toIso + 'T00:00:00Z').getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function sellerFromEngineCard(raw) {
  const boutique = raw && raw.boutique && typeof raw.boutique === 'object' ? raw.boutique : null;
  const id = num(raw && (raw.seller_id != null ? raw.seller_id : (boutique && boutique.id)));
  const name = str(raw && raw.seller_name) || str(boutique && boutique.name) || null;
  if (id == null && !name) return null;
  return { id: id == null ? null : Number(id), name };
}

/** Carte déjà enregistrée par le moteur (attachments) → carte mobile. */
function cardFromStored(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const type = mobileTypeOf(raw.type) || mobileTypeOf(raw.resource_type);
  const id = num(raw.id);
  if (!type || id == null || id <= 0) return null;
  const media = Array.isArray(raw.media) ? raw.media : [];
  const gallery = media
    .map((entry) => str(entry && typeof entry === 'object' ? entry.url : entry))
    .filter(Boolean);
  const image = str(raw.image) || gallery[0] || null;
  const price = num(raw.price);
  const currency = str(raw.currency) || null;
  const seller = sellerFromEngineCard(raw);
  return {
    type,
    id: Number(id),
    title: str(raw.name) || str(raw.title) || null,
    subtitle: str(raw.category) || null,
    thumbnail_url: image,
    image_count: gallery.length || (image ? 1 : 0),
    price,
    price_label: priceLabel(price, currency),
    price_unit: str(raw.price_unit) || null,
    currency,
    badge: CARD_TYPE_LABEL[type] || null,
    available: raw.price_available !== false,
    seller,
    seller_id: seller ? seller.id : null,
    seller_name: seller ? seller.name : null,
    detail_endpoint: { route: 'catalog/item', type, id: Number(id) },
    endpoint: '/catalog/item?type=' + type + '&id=' + Number(id),
  };
}

function cardsFromStored(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.map(cardFromStored).filter(Boolean);
}

function cardFromCover(type, id, title, subtitle, image, price, currency, badge, seller) {
  return {
    type,
    id: Number(id),
    title: title || null,
    subtitle: subtitle || null,
    thumbnail_url: image || null,
    image_count: image ? 1 : 0,
    price: price == null ? null : Number(price),
    price_label: priceLabel(price, currency),
    price_unit: null,
    currency: currency || null,
    badge: badge || CARD_TYPE_LABEL[type] || null,
    available: true,
    seller: seller || null,
    seller_id: seller ? seller.id : null,
    seller_name: seller ? seller.name : null,
    detail_endpoint: { route: 'catalog/item', type, id: Number(id) },
    endpoint: '/catalog/item?type=' + type + '&id=' + Number(id),
  };
}

/* ── Photos : toutes les images publiques d’une fiche ──────────── */

function photoList(urls) {
  const seen = new Set();
  const photos = [];
  (urls || []).forEach((entry) => {
    const url = str(entry && typeof entry === 'object' ? entry.url : entry);
    if (!url || seen.has(url)) return;
    seen.add(url);
    photos.push({ url, alt: str(entry && typeof entry === 'object' ? entry.alt : '') || null });
  });
  return photos;
}

function firstUrl(photos) {
  return photos.length > 0 ? photos[0].url : null;
}

/* ── Fiche logement ───────────────────────────────────────────── */

async function logementPhotos(admin, property) {
  const { data: media } = await admin
    .from('hebergement_media')
    .select('url, type, caption, sort_order, is_cover')
    .eq('property_id', Number(property.id))
    .order('sort_order', { ascending: true })
    .order('id', { ascending: true });
  const rows = (media || []).filter((row) => !str(row.type) || str(row.type).toLowerCase() === 'image');
  const entries = rows.map((row) => ({ url: str(row.url), alt: str(row.caption) || null }));
  if (str(property.cover_image)) entries.unshift({ url: str(property.cover_image), alt: str(property.name) || null });
  return photoList(entries);
}

async function logementModal(admin, id) {
  const { data: row, error } = await admin.from('hebergement_properties').select('*').eq('id', id).maybeSingle();
  if (error) return { fail: fail(500, 'logement_unavailable', 'Lecture du logement impossible : ' + error.message) };
  if (!row) return { fail: fail(404, 'logement_not_found', 'Ce logement n’existe plus.') };

  const [photos, seller, unitsRes, resaRes] = await Promise.all([
    logementPhotos(admin, row),
    sellerCard(admin, row.merchant_id != null ? row.merchant_id : row.owner_id),
    admin.from('hebergement_units').select('id, name, type, capacity, beds, bathrooms, price, status, published').eq('property_id', Number(row.id)),
    admin
      .from('hebergement_reservations')
      .select('check_in, check_out, status')
      .eq('property_id', Number(row.id))
      .gte('check_out', todayIso())
      .limit(200),
  ]);

  const currency = str(row.currency) || (seller && seller.monnaie) || 'MAD';
  const rawPrice = num(row.price);
  const price = rawPrice != null && rawPrice > 0 ? rawPrice : null;
  const published = row.published !== false && str(row.status) !== 'inactive';
  const today = todayIso();
  const booked = (resaRes && resaRes.data ? resaRes.data : [])
    .filter((resa) => String(resa.status || '').toLowerCase() !== 'cancelled')
    .map((resa) => ({ from: isoDate(resa.check_in), to: isoDate(resa.check_out) }))
    .filter((range) => range.from && range.to && range.to >= today);

  return {
    payload: {
      type: 'logement',
      resource_type: 'hebergement',
      id: Number(row.id),
      title: row.name ?? null,
      subtitle: str(row.type) || 'Logement',
      image: firstUrl(photos),
      gallery: photos.map((photo) => photo.url),
      photos,
      photo_count: photos.length,
      price,
      price_before_discount: null,
      price_label: priceLabel(price, currency),
      price_before_label: null,
      price_note: price == null ? 'Tarif à confirmer avec le vendeur' : null,
      currency,
      badge: published ? 'Disponible à la réservation' : 'Non publié',
      available: published,
      location: { ville: row.city ?? null, pays: row.country ?? null, region: row.region ?? null, adresse: row.address ?? null },
      description: stripHtml(row.description),
      description_html: row.description ?? null,
      sections: withoutEmpty([
        detailSection('Type', row.type),
        detailSection('Capacité', row.capacity == null ? null : row.capacity + ' personne(s)'),
        detailSection('Chambres', row.bed_count),
        detailSection('Salles de bain', row.bathroom_count),
        detailSection('Ville', row.city),
        detailSection('Région', row.region),
        detailSection('Pays', row.country),
        detailSection('Adresse', row.address),
        detailSection('Mode de réservation', row.booking_mode),
      ]),
      capacity: row.capacity == null ? null : Number(row.capacity),
      variants: ((unitsRes && unitsRes.data) || []).map((unit) => ({
        id: Number(unit.id),
        nom: unit.name ?? null,
        options: [str(unit.type), unit.capacity == null ? null : unit.capacity + ' pers.'].filter(Boolean),
        prix: unit.price == null ? null : Number(unit.price),
      })),
      skus: [],
      availability: {
        checked: false,
        endpoint: '/catalog/availability?type=logement&id=' + Number(row.id),
        booked_ranges: booked,
      },
      seller,
      actions: withoutEmpty([
        published
          ? { key: 'reserve', label: 'Réserver ce logement', kind: 'reserve', type: 'logement', id: Number(row.id), requires: ['from', 'to', 'guests'] }
          : null,
        seller && seller.telephone ? { key: 'call', label: 'Appeler', kind: 'tel', value: seller.telephone } : null,
        seller && seller.whatsapp
          ? { key: 'whatsapp', label: 'WhatsApp', kind: 'link', value: 'https://wa.me/' + String(seller.whatsapp).replace(/[^0-9]/g, '') }
          : null,
        { key: 'share', label: 'Partager', kind: 'share', value: 'hebergement/' + Number(row.id) },
      ]),
      raw: { status: row.status ?? null, booking_mode: row.booking_mode ?? null, merchant_id: row.merchant_id ?? null },
      source: 'hebergement_properties + hebergement_media',
    },
  };
}

/* ── Fiche offre réservable (rendez-vous / prestation) ────────── */

async function offreModal(admin, id) {
  const { data: row, error } = await admin.from('booking_services').select('*').eq('id', id).maybeSingle();
  if (error) return { fail: fail(500, 'offre_unavailable', 'Lecture de l’offre impossible : ' + error.message) };
  if (!row) return { fail: fail(404, 'offre_not_found', 'Cette offre n’existe plus.') };

  const seller = await sellerCard(admin, row.owner);
  const currency = str(row.currency) || (seller && seller.monnaie) || 'MAD';
  const rawPrice = num(row.price);
  const price = rawPrice != null && rawPrice > 0 ? rawPrice : null;
  const photos = photoList([row.image]);
  const active = Number(row.statut ?? 1) !== 0;

  return {
    payload: {
      type: 'offre',
      resource_type: 'offre_reservable',
      id: Number(row.id),
      title: row.service_name ?? null,
      subtitle: str(row.booking_kind) === 'service' ? 'Rendez-vous' : (str(row.location) || 'Offre réservable'),
      image: firstUrl(photos),
      gallery: photos.map((photo) => photo.url),
      photos,
      photo_count: photos.length,
      price,
      price_before_discount: null,
      price_label: priceLabel(price, currency),
      price_before_label: null,
      price_note: price == null ? 'Tarif à confirmer avec le vendeur' : null,
      currency,
      badge: active ? 'Réservable' : 'Indisponible',
      available: active,
      location: { ville: seller ? seller.ville : null, pays: seller ? seller.pays : null, lieu: row.location ?? null },
      description: stripHtml(row.description),
      description_html: row.description ?? null,
      sections: withoutEmpty([
        detailSection('Durée', row.duration == null ? null : row.duration + ' minutes'),
        detailSection('Lieu', row.location),
        detailSection('Type', row.booking_kind),
        detailSection('Lien de réservation', row.calendly_link),
      ]),
      variants: [],
      skus: [],
      availability: {
        checked: false,
        endpoint: '/catalog/availability?type=offre&id=' + Number(row.id),
      },
      seller,
      actions: withoutEmpty([
        active
          ? { key: 'reserve', label: 'Choisir un créneau', kind: 'reserve', type: 'offre', id: Number(row.id), requires: ['date', 'time'] }
          : null,
        seller && seller.telephone ? { key: 'call', label: 'Appeler', kind: 'tel', value: seller.telephone } : null,
        row.calendly_link ? { key: 'open', label: 'Ouvrir le calendrier', kind: 'link', value: row.calendly_link } : null,
      ]),
      raw: { booking_kind: row.booking_kind ?? null, source_id: row.source_id ?? null, duration: row.duration ?? null },
      source: 'booking_services',
    },
  };
}

/* ── Fiche événement (offre réservable publiée par le site) ───── */

function eventPhotos(row) {
  const entries = [{ url: str(row.cover_image), alt: str(row.title) || null }];
  const images = row.images;
  if (Array.isArray(images)) {
    images.forEach((entry) => entries.push({ url: str(entry && typeof entry === 'object' ? entry.url : entry), alt: null }));
  }
  return photoList(entries);
}

async function evenementModal(admin, id) {
  const { data: row, error } = await admin.from('events').select('*').eq('id', id).maybeSingle();
  if (error) return { fail: fail(500, 'evenement_unavailable', 'Lecture de l’événement impossible : ' + error.message) };
  if (!row) return { fail: fail(404, 'evenement_not_found', 'Cet événement n’existe plus.') };

  const seller = await sellerCard(admin, row.id_user);
  const currency = str(row.currency) || (seller && seller.monnaie) || 'MAD';
  const rawPrice = num(row.price);
  const price = rawPrice != null ? rawPrice : null;
  const photos = eventPhotos(row);
  const open = row.registration_open !== false && str(row.status).toLowerCase() !== 'cancelled';

  return {
    payload: {
      type: 'evenement',
      resource_type: 'event',
      id: Number(row.id),
      title: row.title ?? null,
      subtitle: 'Événement',
      image: firstUrl(photos),
      gallery: photos.map((photo) => photo.url),
      photos,
      photo_count: photos.length,
      price,
      price_before_discount: null,
      price_label: priceLabel(price, currency),
      price_before_label: null,
      currency,
      badge: open ? 'Inscription ouverte' : 'Inscription fermée',
      available: open,
      location: { ville: row.location ?? null, pays: null },
      description: stripHtml(row.description),
      description_html: row.description ?? null,
      sections: withoutEmpty([
        detailSection('Début', row.start_datetime),
        detailSection('Fin', row.end_datetime),
        detailSection('Lieu', row.location),
        detailSection('Capacité', row.capacity),
        detailSection('Code', row.code),
      ]),
      variants: [],
      skus: [],
      seller,
      actions: withoutEmpty([
        { key: 'open_event', label: 'Ouvrir la page de l’événement', kind: 'route', value: 'events/' + Number(row.id) },
        seller && seller.telephone ? { key: 'call', label: 'Appeler', kind: 'tel', value: seller.telephone } : null,
      ]),
      raw: { status: row.status ?? null, registration_open: row.registration_open ?? null },
      source: 'events',
    },
  };
}

/* ── Page publique d’un vendeur ───────────────────────────────── */

function rowLabel(row) {
  if (!row) return null;
  return str(row.nom) || str(row.name) || str(row.titre) || str(row.title) || str(row.libelle) || null;
}

async function categoryLabels(admin, ids) {
  const wanted = [...new Set((ids || []).map((id) => num(id)).filter((id) => id != null && id > 0))];
  const labels = new Map();
  if (wanted.length === 0) return labels;
  const [main, services] = await Promise.all([
    admin.from('product_categories').select('id, name').in('id', wanted),
    admin.from('categorieservices').select('*').in('id', wanted),
  ]);
  ((main && main.data) || []).forEach((row) => labels.set(Number(row.id), str(row.name) || null));
  ((services && services.data) || []).forEach((row) => {
    if (!labels.get(Number(row.id))) labels.set(Number(row.id), rowLabel(row));
  });
  return labels;
}

async function sellerProfile(admin, rawId) {
  const id = num(rawId);
  if (id == null || id <= 0) return { fail: fail(422, 'invalid_seller', 'Identifiant vendeur manquant : ?id=123.') };
  const { data: user } = await admin.from('users').select('*').eq('id', id).maybeSingle();
  if (!user) return { fail: fail(404, 'seller_not_found', 'Ce vendeur n’existe pas.') };

  const [productsRes, servicesRes, annoncesRes, logementsRes] = await Promise.all([
    admin.from('product_items').select('id, category_id').eq('idcommerce', id).eq('status', 'active').limit(500),
    admin.from('services').select('id, categorie_id').or('owner.eq.' + id + ',idvendeur.eq.' + id).limit(500),
    admin.from('annonce').select('id, idcategorie, idcategorie_parent').eq('idvendeur', id).limit(500),
    admin.from('hebergement_properties').select('id').or('merchant_id.eq.' + id + ',owner_id.eq.' + id).eq('published', true).limit(500),
  ]);

  const productCats = ((productsRes && productsRes.data) || []).map((row) => num(row.category_id)).filter((v) => v);
  const serviceCats = ((servicesRes && servicesRes.data) || []).map((row) => num(row.categorie_id)).filter((v) => v);
  const annonceCats = ((annoncesRes && annoncesRes.data) || []).map((row) => num(row.idcategorie_parent) || num(row.idcategorie)).filter((v) => v);
  const labels = await categoryLabels(admin, [...productCats, ...serviceCats, ...annonceCats]);

  const tally = new Map();
  const addCat = (categoryId, source) => {
    if (categoryId == null) return;
    const key = source + ':' + categoryId;
    const current = tally.get(key) || { id: categoryId, name: labels.get(categoryId) || null, source, count: 0 };
    current.count += 1;
    tally.set(key, current);
  };
  productCats.forEach((categoryId) => addCat(categoryId, 'produit'));
  serviceCats.forEach((categoryId) => addCat(categoryId, 'service'));
  annonceCats.forEach((categoryId) => addCat(categoryId, 'annonce'));

  const seller = await sellerCard(admin, id);
  const counts = {
    produits: ((productsRes && productsRes.data) || []).length,
    services: ((servicesRes && servicesRes.data) || []).length,
    annonces: ((annoncesRes && annoncesRes.data) || []).length,
    logements: ((logementsRes && logementsRes.data) || []).length,
  };
  counts.total = counts.produits + counts.services + counts.annonces + counts.logements;

  return {
    payload: {
      id: Number(user.id),
      name: seller ? seller.nom : null,
      user_name: user.user_name ?? null,
      logo: str(user.image) || str(user.imageaboutus) || null,
      cover: str(user.imageaboutus) || str(user.image) || null,
      description: stripHtml(user.description || user.aboutus),
      ville: user.Ville ?? null,
      pays: user.Pays ?? null,
      quartier: user.Quartier ?? null,
      adresse: user.adresse ?? null,
      telephone: user.telephone ?? null,
      whatsapp: user.whatsapp ?? user.telephone ?? null,
      email: user.email ?? null,
      site: user.user_name ? 'https://' + String(user.user_name) + '.zifek.fr' : null,
      horaires: user.horaires ?? null,
      currency: user.monaie ?? 'MAD',
      categories: [...tally.values()].sort((a, b) => b.count - a.count),
      counts,
      items_endpoint: '/catalog/seller/items?seller_id=' + Number(user.id),
      public: true,
    },
  };
}

/** Cartes d’un vendeur, construites depuis ses tables métier réelles. */
async function sellerItems(admin, url) {
  const sellerId = num(url.searchParams.get('seller_id') || url.searchParams.get('id'));
  if (sellerId == null || sellerId <= 0) return fail(422, 'invalid_seller', 'Indiquez ?seller_id=… .');

  const requestedType = str(url.searchParams.get('type'));
  const wantType = requestedType ? mobileTypeOf(requestedType) : null;
  if (requestedType && !wantType) return fail(422, 'invalid_type', 'type doit valoir produit, service, annonce, logement ou offre.');
  const categoryId = num(url.searchParams.get('category_id'));
  const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 20, 1), 40);
  const offset = Math.max(num(url.searchParams.get('cursor')) ?? num(url.searchParams.get('offset')) ?? 0, 0);

  const seller = await sellerCard(admin, sellerId);
  const cards = [];
  const includes = (type) => !wantType || wantType === type;

  if (includes('produit')) {
    let request = admin
      .from('product_items')
      .select('id, name, price, currency, stock, media, category_id, discount_enabled, discount_price, created_at')
      .eq('idcommerce', sellerId)
      .eq('status', 'active')
      .order('created_at', { ascending: false })
      .limit(limit + offset);
    if (categoryId != null) request = request.eq('category_id', categoryId);
    const { data } = await request;
    ((data || [])).forEach((row) => {
      const media = Array.isArray(row.media) && row.media.length > 0 ? str(row.media[0] && row.media[0].url) : null;
      const sale = row.discount_enabled === true && row.discount_price != null ? Number(row.discount_price) : null;
      const price = sale != null ? sale : (row.price == null ? null : Number(row.price));
      const stock = row.stock == null ? null : Number(row.stock);
      cards.push({
        ...cardFromCover('produit', row.id, row.name, null, media, price, row.currency || (seller && seller.monnaie), stock == null ? null : stock > 0 ? 'En stock' : 'Rupture de stock', seller),
        created_at: row.created_at ?? null,
        category_id: row.category_id == null ? null : Number(row.category_id),
      });
    });
  }

  if (includes('service')) {
    const { data } = await admin
      .from('services')
      .select('id, titre, prix, product_image, typeservice, categorie_id, ville')
      .or('owner.eq.' + sellerId + ',idvendeur.eq.' + sellerId)
      .order('id', { ascending: false })
      .limit(limit + offset);
    ((data || [])).forEach((row) => {
      if (categoryId != null && Number(row.categorie_id) !== categoryId) return;
      cards.push({
        ...cardFromCover('service', row.id, row.titre, str(row.typeservice) || null, str(row.product_image) || null, num(row.prix), seller && seller.monnaie, 'Service', seller),
        category_id: row.categorie_id == null ? null : Number(row.categorie_id),
      });
    });
  }

  if (includes('annonce')) {
    const { data } = await admin
      .from('annonce')
      .select('id, titre, prix, image, type, idcategorie, idcategorie_parent, is_boost')
      .eq('idvendeur', sellerId)
      .order('id', { ascending: false })
      .limit(limit + offset);
    ((data || [])).forEach((row) => {
      const cat = num(row.idcategorie_parent) || num(row.idcategorie);
      if (categoryId != null && cat !== categoryId) return;
      const parsed = row.prix == null || String(row.prix).trim() === ''
        ? null
        : Number(String(row.prix).replace(/[^0-9.,-]/g, '').replace(',', '.'));
      const price = parsed != null && Number.isFinite(parsed) ? parsed : null;
      cards.push({
        ...cardFromCover('annonce', row.id, row.titre, str(row.type) || null, str(row.image) || null, price, seller && seller.monnaie, row.is_boost === true ? 'Mise en avant' : 'Annonce', seller),
        category_id: cat,
      });
    });
  }

  if (includes('logement')) {
    const { data } = await admin
      .from('hebergement_properties')
      .select('id, name, price, currency, cover_image, city, type, created_at')
      .or('merchant_id.eq.' + sellerId + ',owner_id.eq.' + sellerId)
      .eq('published', true)
      .limit(limit + offset);
    ((data || [])).forEach((row) => {
      const price = num(row.price) != null && Number(row.price) > 0 ? Number(row.price) : null;
      cards.push({
        ...cardFromCover('logement', row.id, row.name, str(row.city) || str(row.type) || null, str(row.cover_image) || null, price, row.currency || (seller && seller.monnaie), 'Logement', seller),
        created_at: row.created_at ?? null,
        category_id: null,
      });
    });
  }

  if (includes('offre')) {
    const { data } = await admin
      .from('booking_services')
      .select('id, service_name, price, currency, image, location, duration')
      .eq('owner', sellerId)
      .eq('statut', 1)
      .order('id', { ascending: false })
      .limit(limit + offset);
    ((data || [])).forEach((row) => {
      const price = num(row.price) != null && Number(row.price) > 0 ? Number(row.price) : null;
      cards.push({
        ...cardFromCover('offre', row.id, row.service_name, str(row.location) || null, str(row.image) || null, price, row.currency || (seller && seller.monnaie), 'Réservable', seller),
        category_id: null,
      });
    });
  }

  const page = cards.slice(offset, offset + limit);
  const nextCursor = cards.length > offset + limit ? offset + limit : null;

  return json({
    success: true,
    data: {
      seller,
      items: page,
      total: cards.length,
      filters: { type: wantType || 'all', category_id: categoryId },
    },
    meta: {
      version: API_VERSION,
      source: 'product_items + services + annonce + hebergement_properties + booking_services',
      pagination: { limit, offset, next_cursor: nextCursor },
      rule: 'Seules les offres publiées du vendeur sont renvoyées ; la catégorie est contrôlée côté serveur.',
    },
  });
}

/* ── Panier du compte ─────────────────────────────────────────── */

function cartLineView(row, product, seller) {
  const availability = [];
  let unitPrice = row.unit_price == null ? 0 : Number(row.unit_price);
  let image = str(row.image_url) || null;
  let title = str(row.name) || null;
  let currency = str(row.currency) || 'MAD';

  if (row.product_id != null) {
    if (!product) {
      availability.push('product_unavailable');
    } else {
      title = str(product.name) || title;
      currency = str(product.currency) || currency;
      const media = Array.isArray(product.media) && product.media.length > 0 ? str(product.media[0] && product.media[0].url) : null;
      image = media || image;
      const sale = product.discount_enabled === true && product.discount_price != null ? Number(product.discount_price) : null;
      const current = sale != null ? sale : (product.price == null ? 0 : Number(product.price));
      if (current !== unitPrice) availability.push('price_changed');
      unitPrice = current;
      if (String(product.status) !== 'active') availability.push('product_inactive');
      if (product.stock != null && Number(product.stock) < Number(row.quantity)) availability.push('insufficient_stock');
    }
  }

  return {
    line_id: Number(row.id),
    type: mobileTypeOf(row.ref_type) || 'produit',
    id: row.product_id == null ? null : Number(row.product_id),
    title,
    image,
    quantity: Number(row.quantity ?? 0),
    unit_price: unitPrice,
    unit_price_label: priceLabel(unitPrice, currency),
    subtotal: unitPrice * Number(row.quantity ?? 0),
    currency,
    variant: row.variant_id == null ? null : { id: Number(row.variant_id) },
    seller,
    availability,
  };
}

async function currentCart(admin, user, create) {
  const { data } = await admin
    .from('core_carts')
    .select('*')
    .eq('user_id', Number(user.id))
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (data) return data;
  if (!create) return null;
  const { data: created, error } = await admin
    .from('core_carts')
    .insert({
      user_id: Number(user.id),
      currency: user.monaie || 'MAD',
      session_id: 'mobile-' + Number(user.id),
      chat_id: 'mobile',
    })
    .select('*')
    .maybeSingle();
  if (error) return null;
  return created;
}

async function cartPayload(admin, user) {
  const cart = await currentCart(admin, user, true);
  if (!cart) return { fail: fail(500, 'cart_unavailable', 'Panier indisponible : impossible d’ouvrir le panier du compte.') };

  const { data: rows, error } = await admin
    .from('core_cart_items')
    .select('*')
    .eq('cart_id', Number(cart.id))
    .order('created_at', { ascending: true });
  if (error) return { fail: fail(500, 'cart_unavailable', 'Lecture du panier impossible : ' + error.message) };

  const productIds = [...new Set(((rows || [])).map((row) => num(row.product_id)).filter((id) => id != null && id > 0))];
  const products = new Map();
  if (productIds.length > 0) {
    const { data: found } = await admin
      .from('product_items')
      .select('id, name, price, currency, stock, media, discount_enabled, discount_price, status')
      .in('id', productIds);
    ((found || [])).forEach((row) => products.set(Number(row.id), row));
  }

  const sellerIds = [...new Set(((rows || [])).map((row) => num(row.merchant_id)).filter((id) => id != null && id > 0))];
  const sellers = new Map();
  if (sellerIds.length > 0) {
    const { data: found } = await admin.from('users').select('id, name, nomcommerce').in('id', sellerIds);
    ((found || [])).forEach((row) => sellers.set(Number(row.id), { id: Number(row.id), name: row.nomcommerce || row.name || null }));
  }

  const lines = ((rows || [])).map((row) => cartLineView(
    row,
    row.product_id == null ? null : products.get(Number(row.product_id)),
    row.merchant_id == null ? null : sellers.get(Number(row.merchant_id)) || { id: Number(row.merchant_id), name: null },
  ));

  const blockers = [...new Set(lines.flatMap((line) => line.availability))];
  const currency = str(cart.currency) || user.monaie || 'MAD';
  const total = lines.reduce((sum, line) => sum + line.subtotal, 0);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);

  return {
    payload: {
      cart_id: Number(cart.id),
      currency,
      lines,
      count,
      item_count: count,
      lines_count: lines.length,
      subtotal: total,
      total,
      total_label: priceLabel(total, currency),
      blockers,
      can_checkout: lines.length > 0 && blockers.length === 0,
      checkout_endpoint: '/cart/checkout',
    },
  };
}

async function handleCartGet(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const result = await cartPayload(admin, auth.user);
  if (result.fail) return result.fail;
  return json({
    success: true,
    data: result.payload,
    meta: {
      version: API_VERSION,
      source: 'core_carts + core_cart_items + product_items',
      rule: 'Les prix affichés sont ceux du catalogue au moment de la lecture ; tout écart avec la ligne enregistrée est signalé dans availability.',
    },
  });
}

async function handleCartAdd(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const body = (await req.json().catch(() => undefined)) || {};

  const rawType = str(body.type) || str(body.resource_type) || 'produit';
  const type = mobileTypeOf(rawType) || 'produit';
  const id = num(body.id != null ? body.id : body.product_id);
  const quantity = Math.max(1, Math.floor(num(body.quantity) ?? 1));
  if (id == null || id <= 0) return fail(422, 'invalid_id', 'Identifiant de l’offre manquant.');
  if (type !== 'produit') {
    return fail(422, 'reservation_required', 'Cette offre ne passe pas par le panier : utilisez le parcours de réservation ou de contact.', {
      type,
      next_step: type === 'logement' || type === 'offre' ? '/reservations' : '/catalog/item?type=' + type + '&id=' + id,
    });
  }

  const { data: product } = await admin
    .from('product_items')
    .select('id, name, price, currency, stock, media, discount_enabled, discount_price, status, idcommerce, product_type')
    .eq('id', id)
    .maybeSingle();
  if (!product) return fail(404, 'item_not_found', 'Ce produit n’existe plus.');
  if (String(product.status) !== 'active') return fail(409, 'item_unavailable', 'Ce produit n’est plus disponible.');
  const stock = product.stock == null ? null : Number(product.stock);
  if (stock != null && stock <= 0) return fail(409, 'out_of_stock', 'Ce produit est en rupture de stock.');
  if (stock != null && quantity > stock) return fail(409, 'insufficient_stock', 'Quantité supérieure au stock disponible (' + stock + ').');

  const cart = await currentCart(admin, user, true);
  if (!cart) return fail(500, 'cart_unavailable', 'Ouverture du panier impossible.');

  const variantId = num(body.variant_id != null ? body.variant_id : body.sku_id);
  const sale = product.discount_enabled === true && product.discount_price != null ? Number(product.discount_price) : null;
  const unitPrice = sale != null ? sale : (product.price == null ? 0 : Number(product.price));
  const media = Array.isArray(product.media) && product.media.length > 0 ? str(product.media[0] && product.media[0].url) : null;
  const currency = str(product.currency) || user.monaie || 'MAD';

  let existingQuery = admin
    .from('core_cart_items')
    .select('id, quantity')
    .eq('cart_id', Number(cart.id))
    .eq('product_id', Number(product.id));
  existingQuery = variantId == null ? existingQuery.is('variant_id', null) : existingQuery.eq('variant_id', variantId);
  const { data: existingRows } = await existingQuery.limit(1);
  const existing = ((existingRows || []))[0] || null;

  if (existing) {
    const nextQuantity = Number(existing.quantity) + quantity;
    if (stock != null && nextQuantity > stock) {
      return fail(409, 'insufficient_stock', 'La quantité totale dépasse le stock disponible (' + stock + ').');
    }
    const { error } = await admin.from('core_cart_items').update({ quantity: nextQuantity }).eq('id', Number(existing.id));
    if (error) return fail(500, 'cart_write_failed', 'Mise à jour du panier impossible : ' + error.message);
  } else {
    const { error } = await admin.from('core_cart_items').insert({
      cart_id: Number(cart.id),
      product_id: Number(product.id),
      variant_id: variantId,
      name: str(product.name) || null,
      unit_price: unitPrice,
      quantity,
      currency,
      merchant_id: product.idcommerce == null ? null : Number(product.idcommerce),
      image_url: media,
      item_kind: 'product',
      ref_type: 'product',
      ref_id: Number(product.id),
      metadata: { product_type: product.product_type || 'physical', added_from: 'mobile' },
    });
    if (error) return fail(500, 'cart_write_failed', 'Ajout au panier impossible : ' + error.message);
  }

  await admin.from('core_carts').update({ updated_at: new Date().toISOString() }).eq('id', Number(cart.id));
  const result = await cartPayload(admin, user);
  if (result.fail) return result.fail;
  return json({ success: true, data: result.payload, meta: { version: API_VERSION, source: 'core_carts + core_cart_items' } }, 201);
}

async function handleCartLine(req, admin, rawLineId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const lineId = num(rawLineId);
  if (lineId == null || lineId <= 0) return fail(422, 'invalid_line', 'Identifiant de ligne invalide.');

  const { data: line } = await admin.from('core_cart_items').select('id, cart_id, product_id, quantity').eq('id', lineId).maybeSingle();
  if (!line) return fail(404, 'line_not_found', 'Cette ligne n’existe plus.');
  const { data: cart } = await admin.from('core_carts').select('id, user_id').eq('id', Number(line.cart_id)).maybeSingle();
  if (!cart || Number(cart.user_id) !== Number(user.id)) {
    return fail(404, 'line_not_found', 'Cette ligne n’existe plus.');
  }

  if (req.method === 'DELETE') {
    const { error } = await admin.from('core_cart_items').delete().eq('id', lineId);
    if (error) return fail(500, 'cart_write_failed', 'Suppression impossible : ' + error.message);
    const result = await cartPayload(admin, user);
    if (result.fail) return result.fail;
    return json({ success: true, data: result.payload, meta: { version: API_VERSION, removed_line: lineId } });
  }

  const body = (await req.json().catch(() => undefined)) || {};
  const quantity = Math.floor(num(body.quantity) ?? num(body.qty) ?? NaN);
  if (!Number.isFinite(quantity) || quantity < 0) return fail(422, 'invalid_quantity', 'Indiquez quantity (entier, 0 pour retirer).');

  if (quantity === 0) {
    await admin.from('core_cart_items').delete().eq('id', lineId);
  } else {
    if (line.product_id != null) {
      const { data: product } = await admin.from('product_items').select('stock').eq('id', Number(line.product_id)).maybeSingle();
      const stock = product && product.stock != null ? Number(product.stock) : null;
      if (stock != null && quantity > stock) return fail(409, 'insufficient_stock', 'Stock insuffisant (' + stock + ').');
    }
    const { error } = await admin.from('core_cart_items').update({ quantity }).eq('id', lineId);
    if (error) return fail(500, 'cart_write_failed', 'Mise à jour impossible : ' + error.message);
  }

  const result = await cartPayload(admin, user);
  if (result.fail) return result.fail;
  return json({ success: true, data: result.payload, meta: { version: API_VERSION } });
}

/* ── Clé d’idempotence (commandes et réservations) ────────────── */

function failBody(status, code, message, extra) {
  return { success: false, error: { code, message, status }, ...(extra || {}) };
}

async function withIdempotency(req, admin, user, scope, run) {
  const key = str(req.headers.get('idempotency-key')) || str(req.headers.get('x-idempotency-key'));
  if (!key) return await run();
  const cleanKey = key.slice(0, 180);

  try {
    const { data: existing } = await admin
      .from('zifek_mobile_idempotency')
      .select('response')
      .eq('user_id', Number(user.id))
      .eq('scope', scope)
      .eq('idem_key', cleanKey)
      .maybeSingle();
    if (existing && existing.response) {
      return json({ ...existing.response, meta: { ...((existing.response && existing.response.meta) || {}), replayed: true } }, 200);
    }
  } catch {
    /* table absente : on continue sans rejeu */
  }

  const result = await run();
  if (result && result.status >= 200 && result.status < 300) {
    try {
      await admin.from('zifek_mobile_idempotency').insert({
        user_id: Number(user.id),
        scope,
        idem_key: cleanKey,
        response: result.body,
      });
    } catch {
      /* best-effort : la réponse est déjà renvoyée */
    }
  }
  return json(result.body, result.status);
}

async function handleCartCheckout(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const body = (await req.json().catch(() => undefined)) || {};

  return await withIdempotency(req, admin, user, 'cart.checkout', async () => {
    const cart = await currentCart(admin, user, false);
    if (!cart) return { status: 422, body: failBody(422, 'empty_cart', 'Le panier est vide.') };

    const { data: rows } = await admin.from('core_cart_items').select('id, product_id, quantity').eq('cart_id', Number(cart.id));
    const items = ((rows || []))
      .filter((row) => row.product_id != null)
      .map((row) => ({ product_id: Number(row.product_id), quantity: Number(row.quantity) }));
    if (items.length === 0) return { status: 422, body: failBody(422, 'empty_cart', 'Le panier est vide.') };

    const parsed = await buildOrderLines(admin, items);
    if (parsed.error) return { status: 422, body: failBody(422, 'invalid_cart', parsed.error) };

    const created = await createOrdersFromLines(admin, user, parsed.lines, body);
    if (created.fail) {
      const detail = await created.fail.json().catch(() => null);
      const status = created.fail.status || 500;
      return { status, body: detail || failBody(status, 'checkout_failed', 'Validation du panier impossible.') };
    }

    await admin.from('core_cart_items').delete().eq('cart_id', Number(cart.id));

    return {
      status: 201,
      body: {
        success: true,
        data: {
          orders: created.orders,
          total: created.total,
          item_count: items.reduce((sum, item) => sum + item.quantity, 0),
          payment: {
            step: 'merchant_confirmation',
            provider: 'merchant',
            note: 'Les commandes sont créées et le marchand est prévenu. Le paiement est confirmé avec le marchand (mêmes règles que le site).',
          },
          cart: { cleared: true },
        },
        meta: {
          version: API_VERSION,
          source: 'core_carts + commande + details_commande + product_items',
          rule: 'Le panier ne fait foi pour aucun montant : prix et stock sont revérifiés au moment de valider.',
        },
      },
    };
  });
}

/* ── Détail privé d’une commande ──────────────────────────────── */

async function handleOrderDetail(req, admin, rawId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const id = num(rawId);
  if (id == null || id <= 0) return fail(422, 'invalid_order', 'Identifiant de commande invalide.');

  const { data: row } = await admin.from('commande').select('*').eq('id', id).maybeSingle();
  if (!row) return fail(404, 'order_not_found', 'Commande introuvable.');

  const email = str(user.email).toLowerCase();
  const owned = String(row.user_id || '') === String(user.id)
    || (email && str(row.email).toLowerCase() === email);
  if (!owned) return fail(404, 'order_not_found', 'Cette commande n’appartient pas à ce compte.');

  const { data: lines } = await admin.from('details_commande').select('*').eq('id_commande', id);
  const productIds = [...new Set(((lines || [])).map((line) => num(line.id_produit)).filter((v) => v != null && v > 0))];
  const products = new Map();
  if (productIds.length > 0) {
    const { data: found } = await admin.from('product_items').select('id, name, media').in('id', productIds);
    ((found || [])).forEach((product) => products.set(Number(product.id), product));
  }

  return json({
    success: true,
    data: {
      id: Number(row.id),
      title: row.titre ?? null,
      status: {
        client: row.statut_com_client ?? null,
        vendeur: row.statut_com_vendeur ?? null,
        livreur: row.statut_com_livreur ?? null,
      },
      seller: { id: row.idvendeur == null ? null : Number(row.idvendeur), name: row.nom ?? null },
      buyer: row.nomclient ?? null,
      date: row.date_time ?? null,
      currency: row.monaie ?? null,
      total: row.totalttc ?? null,
      paid: row.sommepayee ?? null,
      remaining: row.restant ?? null,
      payment_method: row.methodepayment ?? null,
      delivery: { address: row.adresse ?? null, city: row.ville ?? null, phone: row.tel ?? null },
      notes: { client: row.noteclient ?? null, vendor: row.notevendeur ?? null },
      items: ((lines || [])).map((line) => {
        const product = products.get(Number(line.id_produit));
        return {
          product_id: line.id_produit == null ? null : Number(line.id_produit),
          name: product ? product.name : null,
          quantity: line.product_quantity == null ? null : Number(line.product_quantity),
          unit_price: line.prix == null ? null : Number(line.prix),
          image: product && Array.isArray(product.media) && product.media.length > 0 ? str(product.media[0] && product.media[0].url) : null,
        };
      }),
      items_json: row.items_json ?? null,
      detail_endpoint: { route: 'me/orders/{id}', id: Number(row.id) },
    },
    meta: { version: API_VERSION, source: 'commande + details_commande + product_items', scope: 'compte' },
  });
}

/* ── Disponibilités, devis et réservations ────────────────────── */

const MOBILE_TIMEZONE = 'Africa/Casablanca';

async function logementAvailability(admin, id, from, to) {
  const { data: row } = await admin.from('hebergement_properties').select('*').eq('id', id).maybeSingle();
  if (!row) return { fail: fail(404, 'logement_not_found', 'Ce logement n’existe plus.') };

  const { data: resa } = await admin
    .from('hebergement_reservations')
    .select('check_in, check_out, status')
    .eq('property_id', id)
    .gte('check_out', todayIso())
    .limit(200);

  const booked = ((resa || []))
    .filter((item) => String(item.status || '').toLowerCase() !== 'cancelled')
    .map((item) => ({ from: isoDate(item.check_in), to: isoDate(item.check_out) }))
    .filter((item) => item.from && item.to);

  const fromIso = isoDate(from);
  const toIso = isoDate(to);
  let available = row.published !== false && str(row.status) !== 'inactive';
  let reason = available ? null : 'logement_non_publie';
  let nights = null;

  if (fromIso && toIso) {
    nights = daysBetween(fromIso, toIso);
    if (nights == null || nights <= 0) {
      available = false;
      reason = 'invalid_dates';
    } else {
      const overlaps = booked.some((range) => fromIso < range.to && toIso > range.from);
      if (overlaps) {
        available = false;
        reason = 'dates_unavailable';
      }
    }
  }

  return {
    payload: {
      type: 'logement',
      id: Number(row.id),
      title: row.name ?? null,
      timezone: MOBILE_TIMEZONE,
      unit: 'night',
      min_nights: 1,
      capacity: row.capacity == null ? null : Number(row.capacity),
      price_per_night: num(row.price) != null && Number(row.price) > 0 ? Number(row.price) : null,
      currency: str(row.currency) || 'MAD',
      available,
      reason,
      requested: { from: fromIso, to: toIso, nights },
      booked_ranges: booked,
    },
  };
}

async function offreAvailability(admin, id, from, to) {
  const { data: row } = await admin.from('booking_services').select('*').eq('id', id).maybeSingle();
  if (!row) return { fail: fail(404, 'offre_not_found', 'Cette offre n’existe plus.') };

  const serviceIds = [Number(row.id)];
  const sourceId = num(row.source_id);
  if (sourceId != null && sourceId > 0 && !serviceIds.includes(sourceId)) serviceIds.push(sourceId);

  const [appts, windows, breaks, holidays] = await Promise.all([
    admin.from('booking_appointments').select('date, time, status').in('service_id', serviceIds).gte('date', todayIso()).limit(300),
    admin.from('booking_availabilities').select('day_of_week, start_time, end_time').in('service_id', serviceIds),
    admin.from('booking_breaks').select('day_of_week, start_time, end_time').in('service_id', serviceIds),
    admin.from('booking_holidays').select('date_from, date_to, title').in('service_id', serviceIds),
  ]);

  const booked = ((appts && appts.data) || [])
    .filter((item) => String(item.status || '').toLowerCase() !== 'cancelled')
    .map((item) => ({ date: isoDate(item.date), time: item.time == null ? null : String(item.time).slice(0, 5) }));

  const active = Number(row.statut ?? 1) !== 0;
  let available = active;
  let reason = active ? null : 'offre_indisponible';
  const fromIso = isoDate(from);
  const toIso = isoDate(to) || fromIso;
  if (available && fromIso && toIso) {
    const closed = ((holidays && holidays.data) || []).some((item) => {
      const start = isoDate(item.date_from);
      const end = isoDate(item.date_to) || start;
      return start && end && fromIso <= end && toIso >= start;
    });
    if (closed) {
      available = false;
      reason = 'holiday_closure';
    }
  }

  return {
    payload: {
      type: 'offre',
      id: Number(row.id),
      title: row.service_name ?? null,
      timezone: MOBILE_TIMEZONE,
      unit: 'slot',
      duration_minutes: row.duration == null ? null : Number(row.duration),
      location: row.location ?? null,
      price: num(row.price) != null && Number(row.price) > 0 ? Number(row.price) : null,
      currency: str(row.currency) || 'MAD',
      available,
      reason,
      requested: { from: fromIso, to: toIso },
      windows: ((windows && windows.data) || []).map((item) => ({
        day_of_week: item.day_of_week == null ? null : Number(item.day_of_week),
        start: item.start_time == null ? null : String(item.start_time).slice(0, 5),
        end: item.end_time == null ? null : String(item.end_time).slice(0, 5),
      })),
      breaks: ((breaks && breaks.data) || []).map((item) => ({
        day_of_week: item.day_of_week == null ? null : Number(item.day_of_week),
        start: item.start_time == null ? null : String(item.start_time).slice(0, 5),
        end: item.end_time == null ? null : String(item.end_time).slice(0, 5),
      })),
      holidays: ((holidays && holidays.data) || []).map((item) => ({ from: isoDate(item.date_from), to: isoDate(item.date_to), title: item.title ?? null })),
      booked_slots: booked,
    },
  };
}

async function handleAvailability(admin, url) {
  const type = mobileTypeOf(url.searchParams.get('type'));
  if (!type) return fail(422, 'invalid_type', 'type doit valoir logement ou offre.');
  const id = num(url.searchParams.get('id'));
  if (id == null || id <= 0) return fail(422, 'invalid_id', 'Indiquez ?id=… .');
  const from = url.searchParams.get('from');
  const to = url.searchParams.get('to');

  const result = type === 'logement'
    ? await logementAvailability(admin, id, from, to)
    : type === 'offre'
      ? await offreAvailability(admin, id, from, to)
      : null;
  if (!result) return fail(422, 'invalid_type', 'Les disponibilités concernent un logement ou une offre réservable.');
  if (result.fail) return result.fail;

  return json({
    success: true,
    data: result.payload,
    meta: {
      version: API_VERSION,
      source: type === 'logement' ? 'hebergement_properties + hebergement_reservations' : 'booking_services + booking_availabilities',
      rule: 'La disponibilité affichée vient des réservations réelles ; elle est revérifiée au moment de confirmer.',
    },
  });
}

async function quoteFor(admin, type, id, from, to, guests) {
  const people = guests == null || guests <= 0 ? 1 : guests;

  if (type === 'logement') {
    const { data: row } = await admin
      .from('hebergement_properties')
      .select('id, name, price, currency, capacity, published, status')
      .eq('id', id)
      .maybeSingle();
    if (!row) return { fail: fail(404, 'logement_not_found', 'Ce logement n’existe plus.') };
    const fromIso = isoDate(from);
    const toIso = isoDate(to);
    const nights = daysBetween(fromIso, toIso);
    if (nights == null || nights <= 0) return { fail: fail(422, 'invalid_dates', 'Indiquez from et to (format AAAA-MM-JJ) avec au moins une nuit.') };
    if (row.capacity != null && people > Number(row.capacity)) {
      return { fail: fail(422, 'capacity_exceeded', 'Ce logement accueille au maximum ' + row.capacity + ' personne(s).') };
    }
    const pricePerNight = num(row.price) != null && Number(row.price) > 0 ? Number(row.price) : null;
    const currency = str(row.currency) || 'MAD';
    const total = pricePerNight == null ? null : pricePerNight * nights;
    return {
      payload: {
        type: 'logement',
        id: Number(row.id),
        title: row.name ?? null,
        from: fromIso,
        to: toIso,
        nights,
        guests: people,
        price_per_night: pricePerNight,
        price_per_night_label: priceLabel(pricePerNight, currency),
        subtotal: total,
        fees: 0,
        total,
        total_label: priceLabel(total, currency),
        currency,
        price_available: pricePerNight != null,
        note: pricePerNight == null ? 'Tarif non renseigné : la réservation sera transmise avec un prix à confirmer.' : null,
        confirm_endpoint: '/reservations',
      },
    };
  }

  if (type === 'offre') {
    const { data: row } = await admin
      .from('booking_services')
      .select('id, service_name, price, currency, duration, location, statut, owner')
      .eq('id', id)
      .maybeSingle();
    if (!row) return { fail: fail(404, 'offre_not_found', 'Cette offre n’existe plus.') };
    if (Number(row.statut ?? 1) === 0) return { fail: fail(409, 'offre_unavailable', 'Cette offre n’est plus réservable.') };
    const dateIso = isoDate(from);
    if (!dateIso) return { fail: fail(422, 'invalid_date', 'Indiquez la date souhaitée (from, format AAAA-MM-JJ).') };
    const price = num(row.price) != null && Number(row.price) > 0 ? Number(row.price) : null;
    const currency = str(row.currency) || 'MAD';
    return {
      payload: {
        type: 'offre',
        id: Number(row.id),
        title: row.service_name ?? null,
        date: dateIso,
        time: str(to) && to.length <= 5 ? str(to) : null,
        guests: people,
        duration_minutes: row.duration == null ? null : Number(row.duration),
        location: row.location ?? null,
        price,
        price_label: priceLabel(price, currency),
        subtotal: price,
        fees: 0,
        total: price,
        total_label: priceLabel(price, currency),
        currency,
        price_available: price != null,
        note: price == null ? 'Tarif non renseigné : la réservation sera transmise avec un prix à confirmer.' : null,
        confirm_endpoint: '/reservations',
      },
    };
  }

  return { fail: fail(422, 'invalid_type', 'type doit valoir logement ou offre.') };
}

async function handleReservationQuote(req, admin) {
  const body = (await req.json().catch(() => undefined)) || {};
  const type = mobileTypeOf(body.type);
  if (!type) return fail(422, 'invalid_type', 'type doit valoir logement ou offre.');
  const id = num(body.id);
  if (id == null || id <= 0) return fail(422, 'invalid_id', 'Indiquez l’identifiant de l’offre.');

  const result = await quoteFor(admin, type, id, body.from || body.date, body.to || body.time, num(body.guests));
  if (result.fail) return result.fail;
  return json({
    success: true,
    data: result.payload,
    meta: { version: API_VERSION, source: type === 'logement' ? 'hebergement_properties' : 'booking_services', rule: 'Devis recalculé côté serveur au moment de confirmer.' },
  });
}

async function handleReservationCreate(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const body = (await req.json().catch(() => undefined)) || {};
  const type = mobileTypeOf(body.type);
  if (!type) return fail(422, 'invalid_type', 'type doit valoir logement ou offre.');
  const id = num(body.id);
  if (id == null || id <= 0) return fail(422, 'invalid_id', 'Indiquez l’identifiant de l’offre à réserver.');

  return await withIdempotency(req, admin, user, 'reservation.create', async () => {
    const guests = num(body.guests) == null ? 1 : Number(body.guests);
    const guestName = str(body.name) || user.name || user.nomcommerce || 'Client';
    const guestEmail = str(body.email) || str(user.email);
    const guestPhone = str(body.phone) || str(user.telephone);
    const notes = str(body.notes) || 'Réservation confirmée depuis l’application mobile Zifek';

    if (type === 'logement') {
      const fromIso = isoDate(body.from || body.check_in);
      const toIso = isoDate(body.to || body.check_out);
      const check = await logementAvailability(admin, id, fromIso, toIso);
      if (check.fail) return { status: check.fail.status || 500, body: failBody(check.fail.status || 500, 'reservation_failed', 'Vérification impossibles.') };
      if (!check.payload.available) {
        return { status: 409, body: failBody(409, check.payload.reason || 'dates_unavailable', 'Ces dates ne sont plus disponibles.', { availability: check.payload.requested }) };
      }
      const quote = await quoteFor(admin, 'logement', id, fromIso, toIso, guests);
      if (quote.fail) return { status: quote.fail.status || 422, body: failBody(quote.fail.status || 422, 'invalid_quote', 'Devis impossible pour ces dates.') };
      const price = quote.payload.price_per_night;
      const { data: property } = await admin
        .from('hebergement_properties')
        .select('merchant_id, owner_id')
        .eq('id', id)
        .maybeSingle();
      const merchantId = property && property.merchant_id != null
        ? Number(property.merchant_id)
        : property && property.owner_id != null ? Number(property.owner_id) : null;

      const { data: created, error } = await admin
        .from('hebergement_reservations')
        .insert({
          merchant_id: merchantId,
          property_id: id,
          customer_id: Number(user.id),
          guest_name: guestName,
          guest_email: guestEmail || null,
          guest_phone: guestPhone || null,
          check_in: fromIso,
          check_out: toIso,
          guests,
          status: 'pending',
          price_per_night: price == null ? 0 : price,
          nights: quote.payload.nights,
          subtotal: quote.payload.total == null ? 0 : quote.payload.total,
          discount: 0,
          fees: 0,
          total: quote.payload.total == null ? 0 : quote.payload.total,
          currency: quote.payload.currency,
          payment_status: 'unpaid',
          source: 'mobile',
          notes,
        })
        .select('*')
        .maybeSingle();

      if (error || !created) {
        return { status: 500, body: failBody(500, 'reservation_failed', 'Réservation impossible : ' + ((error && error.message) || 'erreur inconnue')) };
      }

      return {
        status: 201,
        body: {
          success: true,
          data: {
            type: 'logement',
            kind: 'reservation',
            id: Number(created.id),
            property_id: id,
            check_in: created.check_in,
            check_out: created.check_out,
            nights: created.nights,
            guests: created.guests,
            total: created.total,
            currency: created.currency,
            status: created.status,
            payment_status: created.payment_status,
            total_label: priceLabel(created.total, created.currency),
            detail_endpoint: { route: 'me/reservations/{id}', id: Number(created.id), type: 'logement' },
          },
          meta: { version: API_VERSION, source: 'hebergement_reservations', scope: 'compte' },
        },
      };
    }

    const dateIso = isoDate(body.from || body.date);
    if (!dateIso) return { status: 422, body: failBody(422, 'invalid_date', 'Indiquez la date souhaitée (from ou date, AAAA-MM-JJ).') };
    const { data: offre } = await admin.from('booking_services').select('*').eq('id', id).maybeSingle();
    if (!offre) return { status: 404, body: failBody(404, 'offre_not_found', 'Cette offre n’existe plus.') };

    const quote = await quoteFor(admin, 'offre', id, dateIso, body.to || body.time, guests);
    if (quote.fail) return { status: quote.fail.status || 422, body: failBody(quote.fail.status || 422, 'invalid_quote', 'Devis impossible.') };

    const serviceId = num(offre.source_id) != null && Number(offre.source_id) > 0 ? Number(offre.source_id) : Number(offre.id);
    const timeValue = str(body.time) || str(body.to);
    const { data: created, error } = await admin
      .from('booking_appointments')
      .insert({
        service_id: serviceId,
        fullname: guestName,
        email: guestEmail || null,
        phone: guestPhone || null,
        message: notes,
        date: dateIso,
        time: timeValue && timeValue.length <= 8 ? timeValue : null,
        status: 'pending',
        amount: quote.payload.total == null ? 0 : quote.payload.total,
        currency: quote.payload.currency,
        payment_status: 'unpaid',
      })
      .select('*')
      .maybeSingle();

    if (error || !created) {
      return { status: 500, body: failBody(500, 'reservation_failed', 'Réservation impossible : ' + ((error && error.message) || 'erreur inconnue')) };
    }

    return {
      status: 201,
      body: {
        success: true,
        data: {
          type: 'offre',
          kind: 'reservation',
          id: Number(created.id),
          offre_id: id,
          date: created.date,
          time: created.time,
          guests,
          total: created.amount,
          currency: created.currency,
          status: created.status,
          payment_status: created.payment_status,
          total_label: priceLabel(created.amount, created.currency),
          detail_endpoint: { route: 'me/reservations/{id}', id: Number(created.id), type: 'offre' },
        },
        meta: { version: API_VERSION, source: 'booking_appointments', scope: 'compte' },
      },
    };
  });
}

async function handleReservationDetail(req, admin, rawId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const id = num(rawId);
  if (id == null || id <= 0) return fail(422, 'invalid_reservation', 'Identifiant de réservation invalide.');
  const email = str(user.email).toLowerCase();

  const { data: resa } = await admin.from('hebergement_reservations').select('*').eq('id', id).maybeSingle();
  if (resa && (Number(resa.customer_id) === Number(user.id) || (email && str(resa.guest_email).toLowerCase() === email))) {
    const { data: property } = await admin.from('hebergement_properties').select('id, name, city, cover_image').eq('id', Number(resa.property_id)).maybeSingle();
    return json({
      success: true,
      data: {
        type: 'logement',
        id: Number(resa.id),
        title: property ? property.name : null,
        image: property ? property.cover_image : null,
        property_id: resa.property_id == null ? null : Number(resa.property_id),
        check_in: resa.check_in,
        check_out: resa.check_out,
        nights: resa.nights,
        guests: resa.guests,
        price_per_night: resa.price_per_night,
        total: resa.total,
        total_label: priceLabel(resa.total, resa.currency),
        currency: resa.currency,
        status: resa.status,
        payment_status: resa.payment_status,
        notes: resa.notes ?? null,
        location: property ? { ville: property.city } : null,
        created_at: resa.created_at ?? null,
      },
      meta: { version: API_VERSION, source: 'hebergement_reservations', scope: 'compte' },
    });
  }

  const { data: appt } = await admin.from('booking_appointments').select('*').eq('id', id).maybeSingle();
  if (appt && email && str(appt.email).toLowerCase() === email) {
    return json({
      success: true,
      data: {
        type: 'offre',
        id: Number(appt.id),
        service_id: appt.service_id == null ? null : Number(appt.service_id),
        date: appt.date,
        time: appt.time,
        guests: null,
        total: appt.amount,
        total_label: priceLabel(appt.amount, appt.currency),
        currency: appt.currency,
        status: appt.status,
        payment_status: appt.payment_status,
        notes: appt.message ?? null,
        created_at: appt.created_at ?? null,
      },
      meta: { version: API_VERSION, source: 'booking_appointments', scope: 'compte' },
    });
  }

  return fail(404, 'reservation_not_found', 'Cette réservation n’existe pas ou n’appartient pas à ce compte.');
}

/* ── Lecture audio d’un message et votes ──────────────────────── */

async function handleChatTts(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const body = (await req.json().catch(() => undefined)) || {};
  const messageId = num(body.message_id != null ? body.message_id : body.id);
  if (messageId == null || messageId <= 0) return fail(422, 'missing_message_id', 'Indiquez message_id.');

  const { data: message } = await admin
    .from('core_conversation_messages')
    .select('id, conversation_id, author_type, body')
    .eq('id', messageId)
    .maybeSingle();
  if (!message) return fail(404, 'message_not_found', 'Ce message n’existe pas.');

  const thread = await chatThreadOwned(admin, Number(user.id), message.conversation_id);
  if (!thread) return fail(404, 'message_not_found', 'Ce message n’appartient pas à une discussion de ce compte.');
  if (chatRole(message.author_type) !== 'assistant') {
    return fail(422, 'not_an_assistant_message', 'La lecture audio ne concerne que les réponses de l’assistant.');
  }

  const text = stripHtml(message.body).slice(0, 3000);
  if (!text) return fail(422, 'empty_message', 'Ce message ne contient aucun texte lisible.');

  const base = str(Deno.env.get('SUPABASE_URL')).replace(/\/+$/, '');
  const key = str(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
  if (!base || !key) return fail(500, 'backend_not_configured', 'Le backend Zifek n’est pas configuré.');

  let audioBytes = null;
  let mimeType = 'audio/mpeg';
  try {
    const response = await fetch(base + '/functions/v1/kokoro-tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key, apikey: key },
      body: JSON.stringify({ text, voice: str(body.voice) || undefined, speed: num(body.speed) || undefined }),
    });
    if (response.status === 403) {
      return fail(503, 'tts_unavailable', 'La synthèse vocale est désactivée sur la plateforme. La lecture audio reste indisponible.');
    }
    if (!response.ok) {
      return fail(502, 'tts_failed', 'Le serveur vocal n’a pas pu générer l’audio (' + response.status + ').');
    }
    mimeType = response.headers.get('content-type') || 'audio/mpeg';
    audioBytes = new Uint8Array(await response.arrayBuffer());
  } catch {
    return fail(502, 'tts_unreachable', 'Le serveur vocal est momentanément injoignable.');
  }
  if (!audioBytes || audioBytes.length === 0) return fail(502, 'tts_empty', 'Le serveur vocal a renvoyé un audio vide.');

  const objectPath = `users/${Number(user.id)}/tts/message-${messageId}.mp3`;
  let audioUrl = null;
  try {
    const upload = await swSend('PUT', `/${SW_BUCKET}/${objectPath}`, {
      'Content-Type': mimeType,
      'x-amz-acl': 'public-read',
    }, audioBytes);
    if (upload.ok) audioUrl = `${SW_ENDPOINT}/${SW_BUCKET}/${objectPath}`;
  } catch {
    audioUrl = null;
  }

  if (!audioUrl) {
    return fail(502, 'tts_storage_failed', 'L’audio a été généré mais n’a pas pu être stocké. Réessayez.');
  }

  return json({
    success: true,
    data: {
      message_id: Number(messageId),
      thread_id: Number(thread.id),
      audio_url: audioUrl,
      mime_type: mimeType,
      expires_in: null,
      permanent: true,
      cache: 'stable',
    },
    meta: {
      version: API_VERSION,
      source: 'core_conversation_messages + kokoro-tts + SeaweedFS',
      note: 'URL HTTPS publique stable : la même réponse réutilise le même fichier audio.',
      rule: 'Le texte lu provient de la réponse enregistrée ; l’appartenance du message au compte est vérifiée avant la synthèse.',
    },
  });
}

async function handleChatFeedback(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const user = auth.user;
  const body = (await req.json().catch(() => undefined)) || {};
  const messageId = num(body.message_id != null ? body.message_id : body.id);
  const rating = str(body.rating).toLowerCase();
  if (messageId == null || messageId <= 0) return fail(422, 'missing_message_id', 'Indiquez message_id.');
  if (!['up', 'down'].includes(rating)) return fail(422, 'invalid_rating', 'rating doit valoir « up » ou « down ».');

  const { data: message } = await admin
    .from('core_conversation_messages')
    .select('id, conversation_id, author_type')
    .eq('id', messageId)
    .maybeSingle();
  if (!message) return fail(404, 'message_not_found', 'Ce message n’existe pas.');

  const thread = await chatThreadOwned(admin, Number(user.id), message.conversation_id);
  if (!thread) return fail(404, 'message_not_found', 'Ce message n’appartient pas à une discussion de ce compte.');
  if (chatRole(message.author_type) !== 'assistant') {
    return fail(422, 'not_an_assistant_message', 'Le vote ne concerne que les réponses de l’assistant.');
  }

  const nowIso = new Date().toISOString();
  const { data: saved, error } = await admin
    .from('zifek_mobile_message_feedback')
    .upsert({
      user_id: Number(user.id),
      message_id: Number(messageId),
      conversation_id: Number(message.conversation_id),
      rating,
      updated_at: nowIso,
    }, { onConflict: 'user_id,message_id' })
    .select('message_id, rating, updated_at')
    .maybeSingle();

  if (error || !saved) {
    return fail(500, 'feedback_failed', 'Enregistrement du vote impossible : ' + ((error && error.message) || 'erreur inconnue'));
  }

  return json({
    success: true,
    data: {
      message_id: Number(saved.message_id),
      rating: saved.rating,
      updated_at: saved.updated_at,
      thread_id: Number(thread.id),
    },
    meta: {
      version: API_VERSION,
      source: 'zifek_mobile_message_feedback',
      rule: 'Un seul vote par compte et par message, modifiable : renvoyer un vote remplace le précédent.',
    },
  });
}

/* ── Routage ───────────────────────────────────────────────────── */

function routeFrom(url) {
  const segs = url.pathname.split('/').filter(Boolean);
  const fnIdx = segs.findIndex((s) => s === 'zifek-mobile-api');
  const tail = fnIdx >= 0 ? segs.slice(fnIdx + 1) : [];
  const fromQuery = str(url.searchParams.get('route') || url.searchParams.get('path') || url.searchParams.get('endpoint'));
  if (fromQuery) return fromQuery.replace(/^\/+/, '').toLowerCase();
  return tail.join('/').toLowerCase();
}

/* ── Mot de passe du compte (POST /me/password) ─────────────────
 *
 * L’application envoie l’ancien ET le nouveau mot de passe. Le serveur
 * vérifie l’ancien (bcrypt, ou MD5 historique migré comme sur le site),
 * enregistre le nouveau, puis révoque TOUTES les autres sessions du
 * compte. La session courante reste ouverte : l’appareil qui agit n’est
 * jamais déconnecté au milieu de l’action.
 */

function passwordMatches(raw, storedHash) {
  if (!storedHash) return false;
  if (storedHash.startsWith('$2')) return bcrypt.compareSync(raw, storedHash);
  return md5(raw) === storedHash;
}

async function handleChangePassword(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const body = (await req.json().catch(() => undefined)) || {};

  const current =
    str(body.current_password) || str(body.old_password) || str(body.password_actuel) || str(body.password);
  const next =
    str(body.new_password) || str(body.password_new) || str(body.nouveau_mot_de_passe);
  const confirmation =
    str(body.new_password_confirmation) || str(body.password_confirmation) || str(body.confirm_password) || '';

  if (!current) return fail(422, 'missing_current_password', 'Le mot de passe actuel est obligatoire.');
  if (!next) return fail(422, 'missing_new_password', 'Le nouveau mot de passe est obligatoire.');
  if (confirmation && confirmation !== next) {
    return fail(422, 'password_mismatch', 'Les deux nouveaux mots de passe ne correspondent pas.');
  }
  const policy = checkPassword(next);
  if (policy) return fail(422, 'invalid_new_password', policy);

  if (!passwordMatches(current, typeof auth.user.password === 'string' ? auth.user.password : '')) {
    return fail(401, 'invalid_current_password', 'Le mot de passe actuel est incorrect.');
  }
  if (current === next) {
    return fail(422, 'password_unchanged', 'Le nouveau mot de passe doit être différent de l’ancien.');
  }

  const hash = bcrypt.hashSync(next, 10);
  const { error } = await admin.from('users').update({ password: hash }).eq('id', Number(auth.user.id));
  if (error) return fail(500, 'password_update_failed', 'Changement de mot de passe impossible : ' + error.message);

  // Révocation de toutes les AUTRES sessions : les autres appareils se
  // reconnectent avec le nouveau mot de passe, celui-ci reste connecté.
  let revoked = 0;
  try {
    const { data } = await admin
      .from('zifek_mobile_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', Number(auth.user.id))
      .is('revoked_at', null)
      .neq('id', Number(auth.session.id))
      .select('id');
    revoked = (data || []).length;
  } catch {
    revoked = 0;
  }

  return json({
    success: true,
    data: {
      changed: true,
      user_id: Number(auth.user.id),
      revoked_sessions: revoked,
      current_session_kept: true,
    },
    meta: {
      version: API_VERSION,
      source: 'users + zifek_mobile_sessions',
      rule: 'Un changement de mot de passe ferme toutes les autres sessions : elles devront se reconnecter avec le nouveau mot de passe.',
    },
  });
}

/* ── Notifications du compte (cloche) ─────────────────────────── */

/* Écran à ouvrir au clic sur une notification.
 *
 * Le serveur décide de la destination : commande → fiche de commande,
 * message → discussions, réservation/rendez-vous → fiche de réservation,
 * alerte stock → catalogue du commerce. L’application n’a donc aucune
 * règle à coder : elle lit `target.screen` + `target.params` et ouvre
 * l’écran correspondant, puis charge `target.api_route`.
 */
function notificationTarget(type, publicationId) {
  const id = Number(publicationId) || 0;
  const key = String(type || '').toLowerCase();
  const make = (screen, apiRoute, webPath, params) => ({
    screen,
    api_route: apiRoute,
    web_path: webPath,
    params: params || {},
    deep_link: `zifek://${screen}${id > 0 ? '/' + String(id) : ''}`,
  });

  if (['order', 'commande', 'payment', 'payment_failed', 'store_transfer'].includes(key)) {
    return make(
      'order_detail',
      id > 0 ? `me/orders/${id}` : 'me/orders',
      id > 0 ? `/mon-compte/orders?order=${id}` : '/mon-compte/orders',
      id > 0 ? { order_id: id } : {},
    );
  }
  if (['reservation', 'reservation_confirmed', 'booking', 'appointment', 'appointments'].includes(key)) {
    return make(
      'reservation_detail',
      id > 0 ? `me/reservations/${id}` : 'me/reservations',
      '/mon-compte/reservations',
      id > 0 ? { reservation_id: id } : {},
    );
  }
  if (['message', 'contact', 'chat'].includes(key)) {
    return make('chat_threads', 'chat/threads', '/mon-compte/messages', {});
  }
  if (['stock'].includes(key)) {
    return make('merchant_products', 'me/products', '/dashboard/products', {});
  }
  if (['vendor', 'form', 'besoin', 'mission', 'finance', 'loyalty_points'].includes(key)) {
    return make('merchant_activity', 'me/activity', '/dashboard', {});
  }
  return make('notification_center', 'me/notifications', '/mon-compte/notifications', {});
}

function notificationView(row) {
  const target = notificationTarget(row.type, row.publication_id);
  return {
    id: Number(row.id),
    type: row.type ?? null,
    message: row.message ?? null,
    is_read: Number(row.is_read ?? 0) === 1,
    sender_id: row.sender_id == null ? null : Number(row.sender_id),
    publication_id: row.publication_id == null ? null : Number(row.publication_id),
    created_at: row.created_at ?? null,
    target,
  };
}

async function handleNotifications(req, admin, url) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const userId = Number(auth.user.id);
  const limit = Math.min(Math.max(num(url.searchParams.get('limit')) ?? 30, 1), 100);
  const offset = Math.max(num(url.searchParams.get('offset')) ?? 0, 0);
  const unreadOnly = ['1', 'true', 'yes'].includes(str(url.searchParams.get('unread')).toLowerCase());

  let request = admin
    .from('notifications')
    .select('id, user_id, sender_id, publication_id, type, message, is_read, created_at', { count: 'exact' })
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);
  if (unreadOnly) request = request.eq('is_read', 0);

  const { data, error, count } = await request;
  if (error) return fail(500, 'notifications_unavailable', 'Lecture des notifications impossible : ' + error.message);

  const { count: unread } = await admin
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('is_read', 0);

  return json({
    success: true,
    data: {
      notifications: ((data || [])).map(notificationView),
      unread_count: unread ?? 0,
      total: count ?? ((data || [])).length,
      limit,
      offset,
    },
    meta: { version: API_VERSION, source: 'notifications', scope: 'compte' },
  });
}

/** Une seule notification, avec son écran cible déjà résolu. */
async function handleNotificationDetail(req, admin, rawId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const id = num(rawId);
  if (id == null || id <= 0) return fail(422, 'invalid_notification', 'Identifiant de notification invalide.');

  const { data, error } = await admin
    .from('notifications')
    .select('id, user_id, sender_id, publication_id, type, message, is_read, created_at')
    .eq('id', id)
    .eq('user_id', Number(auth.user.id))
    .maybeSingle();
  if (error) return fail(500, 'notification_unavailable', 'Lecture impossible : ' + error.message);
  if (!data) return fail(404, 'notification_not_found', 'Cette notification n’appartient pas à ce compte.');

  return json({
    success: true,
    data: { notification: notificationView(data) },
    meta: {
      version: API_VERSION,
      source: 'notifications',
      scope: 'compte',
      rule: 'L’écran cible vient du serveur : l’application n’a aucune règle de navigation à coder.',
    },
  });
}

async function handleNotificationsRead(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const userId = Number(auth.user.id);
  const body = (await req.json().catch(() => undefined)) || {};

  const rawIds = body.ids ?? body.notification_ids ?? (body.id != null ? [body.id] : []);
  const ids = (Array.isArray(rawIds) ? rawIds : [rawIds])
    .map((value) => num(value))
    .filter((value) => value != null && value > 0);
  const all = body.all === true || body.mark_all === true || ids.length === 0;

  let request = admin
    .from('notifications')
    .update({ is_read: 1 })
    .eq('user_id', userId)
    .eq('is_read', 0);
  if (!all) request = request.in('id', ids);

  const { data, error } = await request.select('id');
  if (error) return fail(500, 'notification_update_failed', 'Mise à jour impossible : ' + error.message);

  return json({
    success: true,
    data: { updated: (data || []).length, all, ids: all ? null : ids },
    meta: { version: API_VERSION, source: 'notifications', scope: 'compte' },
  });
}

/* ── Appareils connectés (sessions) ──────────────────────────── */

function sessionView(row, currentId) {
  return {
    id: Number(row.id),
    device_name: row.device_name ?? null,
    platform: row.platform ?? null,
    app_version: row.app_version ?? null,
    ip: row.ip ?? null,
    created_at: row.created_at ?? null,
    last_used_at: row.last_used_at ?? null,
    expires_at: row.expires_at ?? null,
    current: Number(row.id) === Number(currentId),
  };
}

async function handleSessions(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const { data, error } = await admin
    .from('zifek_mobile_sessions')
    .select('id, device_name, platform, app_version, ip, created_at, last_used_at, expires_at, revoked_at')
    .eq('user_id', Number(auth.user.id))
    .is('revoked_at', null)
    .order('last_used_at', { ascending: false, nullsFirst: false });
  if (error) return fail(500, 'sessions_unavailable', 'Lecture des appareils impossible : ' + error.message);
  const sessions = ((data || []))
    .filter((row) => !row.expires_at || new Date(row.expires_at).getTime() > Date.now())
    .map((row) => sessionView(row, auth.session.id));
  return json({
    success: true,
    data: { sessions, total: sessions.length },
    meta: {
      version: API_VERSION,
      source: 'zifek_mobile_sessions',
      scope: 'compte',
      rule: 'Le compte est lu depuis le jeton : un compte ne voit et ne révoque que ses propres appareils.',
    },
  });
}

async function handleRevokeSession(req, admin, rawId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const keepCurrent = ['others', 'all'].includes(str(rawId).toLowerCase());
  if (keepCurrent) {
    const { data } = await admin
      .from('zifek_mobile_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', Number(auth.user.id))
      .is('revoked_at', null)
      .neq('id', Number(auth.session.id))
      .select('id');
    return json({
      success: true,
      data: { revoked_sessions: (data || []).length, current_session_kept: true },
      meta: { version: API_VERSION, source: 'zifek_mobile_sessions' },
    });
  }

  const id = num(rawId);
  if (id == null || id <= 0) return fail(422, 'invalid_session', 'Identifiant de session invalide.');
  const { data: existing } = await admin
    .from('zifek_mobile_sessions')
    .select('id, user_id')
    .eq('id', id)
    .maybeSingle();
  if (!existing || Number(existing.user_id) !== Number(auth.user.id)) {
    return fail(404, 'session_not_found', 'Cette session n’appartient pas à ce compte.');
  }
  const { error } = await admin
    .from('zifek_mobile_sessions')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', id);
  if (error) return fail(500, 'session_revoke_failed', 'Révocation impossible : ' + error.message);
  return json({
    success: true,
    data: { revoked: true, id, current: id === Number(auth.session.id) },
    meta: { version: API_VERSION, source: 'zifek_mobile_sessions' },
  });
}

/* ── Pays + villes liés (formulaire d’inscription) ──────────────
 *
 * Une seule réponse pour l’écran d’inscription : chaque pays porte ses
 * villes. L’application n’a donc qu’un appel à faire, et le choix de la
 * ville reste toujours cohérent avec le pays sélectionné.
 */

async function handleReferenceLocations(admin, url) {
  const result = await activeCountries(admin);
  if (result.error) return fail(500, 'reference_unavailable', 'Pays indisponibles : ' + result.error);

  const wanted = num(url.searchParams.get('pays_id')) ?? num(url.searchParams.get('codepays'));
  const withCities = !['0', 'false', 'no'].includes(str(url.searchParams.get('with_cities')).toLowerCase());
  const countries =
    wanted != null
      ? result.pays.filter((p) => Number(p.id) === wanted || Number(p.codepays) === wanted)
      : result.pays;

  const types = await proposableAccountTypes(admin);

  let villes = [];
  if (withCities) {
    const { data, error } = await admin
      .from('ville')
      .select('id, nom_ville, id_pays')
      .order('nom_ville', { ascending: true })
      .limit(5000);
    if (error) return fail(500, 'reference_unavailable', 'Villes indisponibles : ' + error.message);
    villes = data || [];
  }

  const byCountry = new Map();
  ((villes || [])).forEach((row) => {
    const key = Number(row.id_pays);
    if (!Number.isFinite(key)) return;
    const nom = String(row.nom_ville || '').trim();
    if (!nom) return;
    const bucket = byCountry.get(key) || [];
    if (bucket.some((city) => city.nom.toLowerCase() === nom.toLowerCase())) return;
    bucket.push({ id: Number(row.id), nom, codepays: key });
    byCountry.set(key, bucket);
  });

  const pays = countries.map((country) => {
    const cities = (byCountry.get(Number(country.codepays)) || []).sort((a, b) =>
      a.nom.localeCompare(b.nom, 'fr'),
    );
    return { ...country, villes: cities, villes_count: cities.length };
  });

  return json({
    success: true,
    data: {
      pays,
      types: types.types || [],
      default_pays: pays.find((p) => p.id === 1) || pays[0] || null,
      endpoints: {
        pays: '/reference/pays',
        villes: '/reference/villes?codepays={codepays}',
        typecomptes: '/reference/typecomptes',
        signup: '/reference/signup',
      },
    },
    meta: referenceMeta({
      total: pays.length,
      villes: pays.reduce((sum, country) => sum + country.villes_count, 0),
      rule: 'Les villes sont rattachées à leur pays : choisir un pays filtre les villes affichées et le serveur refuse une ville d’un autre pays.',
    }),
  });
}

/* ── OBSERVABILITÉ MOBILE (analytics consentie + notifications push) ──
 *
 * Ces routes ne stockent QUE des agrégats d’usage : aucun contenu de page,
 * aucune URL complète, aucun cookie ni identifiant de site tiers. Le compte
 * est TOUJOURS lu depuis le jeton `zfm_…` : il n’est jamais accepté en
 * paramètre, donc un appareil ne peut écrire que pour son propre compte.
 *
 * Les trois tables sont privées (RLS + privilèges révoqués pour anon et
 * authenticated) : seul le service backend y accède.
 */

const ANALYTICS_EVENT_TYPES = ['app_open', 'screen_view', 'screen_time', 'browser_page'];
const ANALYTICS_MAX_PER_HOUR = 600;
const ANALYTICS_MAX_DURATION = 3600;
const ANALYTICS_RETENTION_DAYS = Math.min(
  Math.max(Number(Deno.env.get('ZIFEK_ANALYTICS_RETENTION_DAYS') || 180), 7),
  730,
);
const ANALYTICS_FIELDS = [
  'event_id', 'session_id', 'event', 'screen', 'duration_seconds', 'platform', 'app_version', 'host',
];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SCREEN_RE = /^[a-z0-9][a-z0-9._:-]{0,39}$/i;
const PRIVATE_HOST_SUFFIXES = [
  '.localhost', '.local', '.localdomain', '.internal', '.lan', '.home', '.arpa', '.test',
  '.invalid', '.example', '.onion', '.intranet', '.corp', '.private',
];

function isPlatformAdmin(user) {
  return [0, 1].includes(Number(user && user.typecompte));
}

function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value.trim());
}

/** Nom d’écran statique (route Flutter) : jamais une URL. */
function normalizeScreen(value) {
  const raw = str(value).toLowerCase();
  if (!raw || !SCREEN_RE.test(raw)) return null;
  return raw;
}

function isPrivateIpv4(host) {
  const parts = host.split('.').map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

/**
 * Normalise un domaine navigateur : minuscules, DNS valide, sans port,
 * sans chemin, sans paramètres, et jamais une adresse privée.
 */
function normalizeBrowserHost(raw) {
  const value = str(raw).toLowerCase().replace(/\.$/, '');
  if (!value) return { error: 'missing_host' };
  if (value.length > 253) return { error: 'invalid_host' };
  if (/[\s/?#@:\\]/.test(value)) return { error: 'invalid_host' };
  if (value.split('.').some((label) => !label || label.length > 63)) return { error: 'invalid_host' };
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(value)) {
    return { error: 'invalid_host' };
  }
  if (PRIVATE_HOST_SUFFIXES.some((suffix) => value.endsWith(suffix))) return { error: 'private_host' };
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) {
    return isPrivateIpv4(value) ? { error: 'private_host' } : { host: value };
  }
  return { host: value };
}

function boundedText(value, max) {
  const text = str(value);
  if (!text) return null;
  return text.slice(0, max);
}

async function handleAnalyticsEvent(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const accountId = Number(auth.user.id);
  const body = (await req.json().catch(() => undefined)) || {};

  const unknown = Object.keys(body).filter((key) => !ANALYTICS_FIELDS.includes(key));
  if (unknown.length > 0) {
    return fail(422, 'unknown_properties', 'Certaines propriétés ne sont pas acceptées par cette route.', {
      unknown_properties: unknown,
    });
  }

  const eventId = str(body.event_id);
  if (!isUuid(eventId)) {
    return fail(422, 'invalid_event_id', 'event_id doit être un UUID v4 généré par l’application.');
  }
  const sessionId = str(body.session_id);
  if (!isUuid(sessionId)) {
    return fail(422, 'invalid_session_id', 'session_id doit être un UUID (identifiant de session de l’application).');
  }

  const eventType = str(body.event).toLowerCase();
  if (!ANALYTICS_EVENT_TYPES.includes(eventType)) {
    return fail(422, 'invalid_event', 'event doit valoir app_open, screen_view, screen_time ou browser_page.', {
      allowed_events: ANALYTICS_EVENT_TYPES,
    });
  }

  let screen = null;
  let host = null;
  let duration = null;

  if (eventType === 'screen_view' || eventType === 'screen_time') {
    screen = normalizeScreen(body.screen);
    if (!screen) {
      return fail(422, 'invalid_screen', 'screen doit être un nom d’écran statique (lettres, chiffres, . _ : -), 40 caractères maximum.');
    }
  }

  if (eventType === 'screen_time') {
    duration = num(body.duration_seconds);
    if (duration == null || !Number.isInteger(duration) || duration < 0 || duration > ANALYTICS_MAX_DURATION) {
      return fail(422, 'invalid_duration', `duration_seconds doit être un entier entre 0 et ${ANALYTICS_MAX_DURATION}.`);
    }
  }

  if (eventType === 'browser_page') {
    const parsed = normalizeBrowserHost(body.host);
    if (parsed.error === 'missing_host') {
      return fail(422, 'missing_host', 'host est obligatoire pour un événement browser_page (ex. example.com).');
    }
    if (parsed.error === 'private_host') {
      return fail(422, 'private_host', 'Les adresses privées et domaines locaux ne sont pas mesurés.');
    }
    if (parsed.error) {
      return fail(422, 'invalid_host', 'host doit être un nom DNS en minuscules, sans port, chemin ni paramètres.');
    }
    host = parsed.host;
  }

  // Limitation de fréquence : un appareil ne peut pas noyer la table.
  const hourAgo = new Date(Date.now() - 3600000).toISOString();
  const { count: recentCount } = await admin
    .from('zifek_mobile_analytics_events')
    .select('event_id', { count: 'exact', head: true })
    .eq('account_id', accountId)
    .gte('occurred_at', hourAgo);
  if ((recentCount ?? 0) >= ANALYTICS_MAX_PER_HOUR) {
    return fail(429, 'rate_limited', 'Trop d’événements envoyés en peu de temps. Patientez un instant.');
  }

  // Pays / ville : uniquement les champs DÉCLARÉS du compte, jamais l’IP.
  let country = null;
  let city = null;
  try {
    const { data: declared } = await admin
      .from('users')
      .select('Pays, Ville')
      .eq('id', accountId)
      .maybeSingle();
    country = declared ? boundedText(declared.Pays, 100) : null;
    city = declared ? boundedText(declared.Ville, 100) : null;
  } catch {
    country = null;
    city = null;
  }

  // La date vient du serveur : l’application ne peut pas antidater un événement.
  const occurredAt = new Date().toISOString();
  const { error } = await admin.from('zifek_mobile_analytics_events').insert({
    account_id: accountId,
    event_id: eventId,
    session_id: sessionId,
    event_type: eventType,
    screen,
    host,
    duration_seconds: duration,
    country,
    city,
    platform: boundedText(body.platform, 20),
    app_version: boundedText(body.app_version, 30),
    occurred_at: occurredAt,
  });

  if (error) {
    // Clé primaire (account_id, event_id) : le renvoi réseau est idempotent.
    if (String(error.code) === '23505' || /duplicate key/i.test(error.message || '')) {
      return json({
        success: true,
        data: { recorded: false, duplicate: true, event_id: eventId },
        meta: { version: API_VERSION, source: 'zifek_mobile_analytics_events' },
      });
    }
    return fail(500, 'analytics_write_failed', 'Enregistrement de l’événement impossible : ' + error.message);
  }

  return json({
    success: true,
    data: { recorded: true, duplicate: false, event_id: eventId, occurred_at: occurredAt },
    meta: {
      version: API_VERSION,
      source: 'zifek_mobile_analytics_events',
      scope: 'compte',
      rule: 'Le compte et la date viennent du serveur ; seules les propriétés déclarées sont acceptées.',
    },
  }, 201);
}

function median(values) {
  if (!values || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[middle - 1] + sorted[middle]) / 2) : sorted[middle];
}

/** Agrégats réservés aux administrateurs. Les groupes trop petits sont masqués. */
async function handleAnalyticsReport(req, admin, url) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  if (!isPlatformAdmin(auth.user)) {
    return fail(403, 'forbidden', 'Ces statistiques sont réservées aux administrateurs de la plateforme.');
  }
  return buildAnalyticsReport(admin, url, auth.user);
}

async function buildAnalyticsReport(admin, url, user) {
  if (!isPlatformAdmin(user)) {
    return fail(403, 'forbidden', 'Ces statistiques sont réservées aux administrateurs de la plateforme.');
  }
  const days = Math.min(Math.max(num(url.searchParams.get('days')) ?? 30, 1), 365);
  const minGroup = Math.min(Math.max(num(url.searchParams.get('min_group')) ?? 5, 2), 100);
  const from = new Date(Date.now() - days * 86400000).toISOString();

  const { data, error } = await admin
    .from('zifek_mobile_analytics_events')
    .select('account_id, session_id, event_type, screen, host, duration_seconds, country, city, occurred_at')
    .gte('occurred_at', from)
    .order('occurred_at', { ascending: false })
    .limit(20000);
  if (error) return fail(500, 'analytics_unavailable', 'Lecture des statistiques impossible : ' + error.message);

  const rows = data || [];
  const accounts = new Set();
  const sessions = new Map();
  const screens = new Map();
  const countries = new Map();
  const cities = new Map();
  const hosts = new Map();
  let appOpen = 0;
  let screenView = 0;
  let screenTimeSeconds = 0;
  let browserPage = 0;
  let browserScreenSeconds = 0;

  rows.forEach((row) => {
    const accountId = Number(row.account_id);
    const sessionId = String(row.session_id);
    accounts.add(accountId);

    const bucket = sessions.get(sessionId) || { session_id: sessionId, account_id: accountId, active_seconds: 0, events: 0 };
    bucket.events += 1;
    sessions.set(sessionId, bucket);

    if (row.event_type === 'app_open') appOpen += 1;
    if (row.event_type === 'screen_view') {
      screenView += 1;
      const key = row.screen || 'unknown';
      const entry = screens.get(key) || { screen: key, views: 0, active_seconds: 0 };
      entry.views += 1;
      screens.set(key, entry);
    }
    if (row.event_type === 'screen_time') {
      const seconds = Math.max(0, Number(row.duration_seconds) || 0);
      screenTimeSeconds += seconds;
      bucket.active_seconds += seconds;
      const key = row.screen || 'unknown';
      const entry = screens.get(key) || { screen: key, views: 0, active_seconds: 0 };
      entry.active_seconds += seconds;
      screens.set(key, entry);
      if (key === 'browser') browserScreenSeconds += seconds;
    }
    if (row.event_type === 'browser_page') {
      browserPage += 1;
      const key = row.host || 'unknown';
      const entry = hosts.get(key) || { host: key, visits: 0, accounts: new Set() };
      entry.visits += 1;
      entry.accounts.add(accountId);
      hosts.set(key, entry);
    }

    if (row.country) {
      const entry = countries.get(row.country) || { country: row.country, accounts: new Set(), events: 0 };
      entry.accounts.add(accountId);
      entry.events += 1;
      countries.set(row.country, entry);
    }
    if (row.country || row.city) {
      const cityKey = `${row.country || '—'}/${row.city || '—'}`;
      const entry = cities.get(cityKey) || { country: row.country || null, city: row.city || null, accounts: new Set(), events: 0 };
      entry.accounts.add(accountId);
      entry.events += 1;
      cities.set(cityKey, entry);
    }
  });

  let masked = 0;
  const keep = (list, size) => {
    const visible = list.filter((entry) => size(entry) >= minGroup);
    masked += list.length - visible.length;
    return visible;
  };

  // Les sessions ne sont pas des « groupes » : elles restent lisibles, seules
  // les ventilations pays / ville / domaine sont masquées sous le seuil.
  const sessionList = [...sessions.values()].sort((a, b) => b.active_seconds - a.active_seconds);
  const durations = [...sessions.values()].map((entry) => Math.round(entry.active_seconds));
  const totalActive = durations.reduce((sum, value) => sum + value, 0);

  const countryList = keep([...countries.values()], (entry) => entry.accounts.size)
    .map((entry) => ({ country: entry.country, accounts: entry.accounts.size, events: entry.events }))
    .sort((a, b) => b.accounts - a.accounts);

  const cityList = keep([...cities.values()], (entry) => entry.accounts.size)
    .map((entry) => ({ country: entry.country, city: entry.city, accounts: entry.accounts.size, events: entry.events }))
    .sort((a, b) => b.accounts - a.accounts);

  const hostList = keep([...hosts.values()], (entry) => entry.accounts.size)
    .map((entry) => ({ host: entry.host, visits: entry.visits, accounts: entry.accounts.size }))
    .sort((a, b) => b.visits - a.visits);

  return json({
    success: true,
    data: {
      period: { from, to: new Date().toISOString(), days },
      min_group: minGroup,
      totals: {
        events: rows.length,
        app_open: appOpen,
        screen_view: screenView,
        screen_time_seconds: screenTimeSeconds,
        browser_page: browserPage,
        distinct_accounts: accounts.size,
        distinct_sessions: sessions.size,
      },
      sessions: {
        count: sessions.size,
        total_active_seconds: totalActive,
        average_active_seconds: sessions.size > 0 ? Math.round(totalActive / sessions.size) : 0,
        median_active_seconds: median(durations),
        top: sessionList.slice(0, 20),
      },
      screens: sortViews([...screens.values()]).slice(0, 30),
      countries: countryList.slice(0, 50),
      cities: cityList.slice(0, 50),
      browser: {
        visits: browserPage,
        screen_time_seconds: browserScreenSeconds,
        hosts: hostList.slice(0, 50),
      },
      privacy: {
        masked_groups: masked,
        retention_days: ANALYTICS_RETENTION_DAYS,
        excluded: [
          'URL complète',
          'historique de navigation individuel',
          'cookies',
          'identifiants de sites tiers',
          'contenu des formulaires',
          'contenu des pages web',
          'mots de passe',
        ],
        consent: 'Seuls les comptes connectés ayant activé la mesure dans les réglages sont mesurés.',
      },
    },
    meta: {
      version: API_VERSION,
      source: 'zifek_mobile_analytics_events',
      scope: 'plateforme',
      rule: 'Les groupes de moins de ' + minGroup + ' comptes sont masqués pour empêcher toute réidentification.',
    },
  });
}

function sortViews(list) {
  return [...list].sort((a, b) => b.views - a.views || b.active_seconds - a.active_seconds);
}

async function handleAnalyticsPurge(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  if (!isPlatformAdmin(auth.user)) {
    return fail(403, 'forbidden', 'La purge est réservée aux administrateurs de la plateforme.');
  }
  const body = (await req.json().catch(() => undefined)) || {};
  const requested = num(body.retention_days);
  const days = Math.min(Math.max(requested == null ? ANALYTICS_RETENTION_DAYS : requested, 1), 730);
  const cutoff = new Date(Date.now() - days * 86400000).toISOString();

  const { data: deleted, error } = await admin
    .from('zifek_mobile_analytics_events')
    .delete()
    .lt('occurred_at', cutoff)
    .select('event_id');
  if (error) return fail(500, 'analytics_purge_failed', 'Purge impossible : ' + error.message);

  return json({
    success: true,
    data: { deleted: (deleted || []).length, retention_days: days, cutoff },
    meta: { version: API_VERSION, source: 'zifek_mobile_analytics_events' },
  });
}

/* ── Appareils push (FCM) ─────────────────────────────────────── */

const PUSH_PLATFORMS = ['android', 'iOS', 'ios'];
const PUSH_MAX_DEVICES_PER_ACCOUNT = 20;
const PUSH_MAX_PER_HOUR = 60;

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value) {
  const normalized = String(value || '').replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

/** Clé AES-GCM dérivée d’un secret serveur : le jeton FCM n’est jamais en clair en base. */
async function pushCryptoKey() {
  const secret =
    Deno.env.get('ZIFEK_PUSH_TOKEN_KEY') ||
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ||
    'zifek-mobile-push';
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('zifek-push:' + secret));
  return await crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptPushToken(token) {
  const key = await pushCryptoKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(token));
  return `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(cipher))}`;
}

async function decryptPushToken(payload) {
  const parts = String(payload || '').split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const key = await pushCryptoKey();
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: base64UrlToBytes(parts[1]) },
      key,
      base64UrlToBytes(parts[2]),
    );
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

function pushDeviceView(row) {
  return {
    device_id: row.device_id,
    provider: row.provider,
    platform: row.platform,
    enabled: row.enabled !== false,
    updated_at: row.updated_at ?? null,
  };
}

async function handlePushDeviceRegister(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const accountId = Number(auth.user.id);
  const body = (await req.json().catch(() => undefined)) || {};

  const token = str(body.token);
  if (!token || token.length < 20 || token.length > 4096) {
    return fail(422, 'invalid_token', 'token FCM invalide (20 à 4096 caractères).');
  }
  if (str(body.provider).toLowerCase() !== 'fcm') {
    return fail(422, 'invalid_provider', 'provider doit valoir « fcm ».', { allowed_providers: ['fcm'] });
  }
  const platform = str(body.platform);
  if (!PUSH_PLATFORMS.includes(platform)) {
    return fail(422, 'invalid_platform', 'platform doit valoir android, iOS ou ios.', { allowed_platforms: PUSH_PLATFORMS });
  }
  const deviceId = str(body.device_id);
  if (!deviceId || deviceId.length > 128) {
    return fail(422, 'invalid_device_id', 'device_id est obligatoire (128 caractères maximum).');
  }

  const hourAgo = new Date(Date.now() - 3600000).toISOString();
  const { count: recent } = await admin
    .from('zifek_mobile_push_devices')
    .select('device_id', { count: 'exact', head: true })
    .eq('account_id', accountId)
    .gte('updated_at', hourAgo);
  if ((recent ?? 0) >= PUSH_MAX_PER_HOUR) {
    return fail(429, 'rate_limited', 'Trop d’enregistrements d’appareil en peu de temps. Patientez un instant.');
  }

  const tokenHash = await sha256Hex(token);
  const tokenCiphertext = await encryptPushToken(token);

  // Réassignation atomique : un jeton ne peut appartenir qu’à un seul compte.
  try {
    await admin
      .from('zifek_mobile_push_devices')
      .delete()
      .eq('token_hash', tokenHash)
      .neq('account_id', accountId);
  } catch {
    /* best-effort : l’insertion ci-dessous reste protégée par l’unicité */
  }

  const { data: existing } = await admin
    .from('zifek_mobile_push_devices')
    .select('device_id, account_id')
    .eq('device_id', deviceId)
    .maybeSingle();

  const payload = {
    device_id: deviceId,
    account_id: accountId,
    provider: 'fcm',
    platform,
    token_hash: tokenHash,
    token_ciphertext: tokenCiphertext,
    enabled: true,
    updated_at: new Date().toISOString(),
  };

  if (existing) {
    // Un appareil partagé change de compte : l’ancienne liaison est remplacée.
    if (Number(existing.account_id) !== accountId) {
      try {
        await admin
          .from('zifek_mobile_push_devices')
          .delete()
          .eq('device_id', deviceId)
          .neq('account_id', accountId);
      } catch {
        /* best-effort */
      }
    }
    const { error } = await admin
      .from('zifek_mobile_push_devices')
      .update(payload)
      .eq('device_id', deviceId);
    if (error) return fail(500, 'device_register_failed', 'Enregistrement de l’appareil impossible : ' + error.message);
  } else {
    const { count: deviceCount } = await admin
      .from('zifek_mobile_push_devices')
      .select('device_id', { count: 'exact', head: true })
      .eq('account_id', accountId)
      .eq('enabled', true);
    if ((deviceCount ?? 0) >= PUSH_MAX_DEVICES_PER_ACCOUNT) {
      return fail(429, 'device_limit_reached', 'Trop d’appareils actifs sur ce compte. Désactivez un ancien appareil.');
    }
    const { error } = await admin.from('zifek_mobile_push_devices').insert(payload);
    if (error) return fail(500, 'device_register_failed', 'Enregistrement de l’appareil impossible : ' + error.message);
  }

  return json({
    success: true,
    data: {
      device: {
        device_id: deviceId,
        provider: 'fcm',
        platform,
        enabled: true,
        updated_at: payload.updated_at,
      },
    },
    meta: {
      version: API_VERSION,
      source: 'zifek_mobile_push_devices',
      scope: 'compte',
      rule: 'Le jeton FCM est chiffré au repos ; le compte est déduit du jeton de session, jamais du corps de la requête.',
    },
  });
}

async function handlePushDeviceDisable(req, admin, rawDeviceId) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  const deviceId = str(decodeURIComponent(str(rawDeviceId)));
  if (!deviceId) return fail(422, 'missing_device_id', 'Indiquez l’identifiant de l’appareil.');

  const { data: existing } = await admin
    .from('zifek_mobile_push_devices')
    .select('device_id, account_id, enabled')
    .eq('device_id', deviceId)
    .maybeSingle();
  if (!existing || Number(existing.account_id) !== Number(auth.user.id)) {
    return fail(404, 'device_not_found', 'Cet appareil n’est pas lié à ce compte.');
  }

  const { error } = await admin
    .from('zifek_mobile_push_devices')
    .update({ enabled: false, updated_at: new Date().toISOString() })
    .eq('device_id', deviceId)
    .eq('account_id', Number(auth.user.id));
  if (error) return fail(500, 'device_disable_failed', 'Désactivation impossible : ' + error.message);

  return json({
    success: true,
    data: { device_id: deviceId, enabled: false },
    meta: { version: API_VERSION, source: 'zifek_mobile_push_devices', scope: 'compte' },
  });
}

/* ── Outbox push : notification système à la confirmation d’une réservation ── */

/**
 * Crée, DANS LA MÊME OPÉRATION MÉTIER, l’entrée de la cloche et l’événement
 * d’envoi système. La clé d’événement est stable (type + identifiant réel),
 * donc un double clic de validation ne crée jamais deux notifications.
 */
async function enqueueReservationConfirmedPush(admin, options) {
  const { customerAccountId, reservationId, reservationType, label } = options;
  const recipient = Number(customerAccountId);
  const id = Number(reservationId);
  if (!Number.isFinite(recipient) || recipient <= 0 || !Number.isFinite(id) || id <= 0) return null;

  const eventKey = `reservation_confirmed:${reservationType || 'reservation'}:${id}`;
  const message = label
    ? `Réservation confirmée : ${String(label).slice(0, 120)}`
    : `Votre réservation #${id} a été confirmée.`;

  let notificationId = null;
  try {
    const { data: created, error } = await admin
      .from('notifications')
      .insert({
        user_id: recipient,
        sender_id: 0,
        publication_id: id,
        type: 'reservation',
        message,
        is_read: 0,
      })
      .select('id');
    if (error || !created || created.length === 0) return null;
    notificationId = Number(created[0].id);
  } catch {
    return null;
  }

  try {
    const { error } = await admin.from('zifek_mobile_push_outbox').insert({
      event_key: eventKey,
      recipient_account_id: recipient,
      notification_id: notificationId,
      event_type: 'reservation_confirmed',
      state: 'pending',
      attempts: 0,
      available_at: new Date().toISOString(),
    });
    if (error && String(error.code) !== '23505' && !/duplicate key/i.test(error.message || '')) {
      // L’entrée de la cloche reste valable même si l’outbox a échoué.
      return { notification_id: notificationId, queued: false };
    }
  } catch {
    return { notification_id: notificationId, queued: false };
  }

  // 📲 Envoi immédiat : la notification système part sans attendre une action
  // manuelle ni une tâche planifiée (le worker est déclenché en arrière-plan).
  scheduleAutoDrain(admin, { force: true, actor: 'event' });

  return { notification_id: notificationId, queued: true, event_key: eventKey, auto_sent: true };
}

async function fcmImportPrivateKey(pem) {
  const body = String(pem || '')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return await crypto.subtle.importKey(
    'pkcs8',
    bytes,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

function fcmServiceAccount() {
  const raw = Deno.env.get('FCM_SERVICE_ACCOUNT_JSON') || Deno.env.get('FIREBASE_SERVICE_ACCOUNT');
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && parsed.client_email && parsed.private_key) return parsed;
  } catch {
    return null;
  }
  return null;
}

async function fcmAccessToken(serviceAccount) {
  const tokenUri = serviceAccount.token_uri || 'https://oauth2.googleapis.com/token';
  const now = Math.floor(Date.now() / 1000);
  const header = bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claims = bytesToBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        iss: serviceAccount.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: tokenUri,
        iat: now,
        exp: now + 3600,
      }),
    ),
  );
  const key = await fcmImportPrivateKey(serviceAccount.private_key);
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    key,
    new TextEncoder().encode(`${header}.${claims}`),
  );
  const assertion = `${header}.${claims}.${bytesToBase64Url(new Uint8Array(signature))}`;

  const response = await fetch(tokenUri, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload || !payload.access_token) return null;
  return { accessToken: String(payload.access_token), projectId: serviceAccount.project_id || null };
}

/**
 * Envoi FCM en mode « notification » avec des données MINIMALES :
 * type = reservation_confirmed + identifiant de notification. Aucune adresse,
 * aucun détail de réservation n’apparaît dans l’aperçu.
 */
/* ── Firebase : configuration publique + envoi générique ───────
 *
 * Le projet Firebase de notifications est « zifekpushnotif ». Les valeurs
 * ci-dessous sont PUBLIQUES (elles sont embarquées dans toute application
 * cliente) : elles servent au téléphone à s'enregistrer et à recevoir.
 * Le secret serveur, lui, ne vit que dans les secrets du backend sous
 * `FCM_SERVICE_ACCOUNT_JSON` (ou l'ancienne clé `FCM_SERVER_KEY`).
 */

const FIREBASE_WEB_CONFIG = {
  apiKey: 'AIzaSyDGgsUF0K6BTKFIKxXe9hzeGBdesTqPg1Y',
  authDomain: 'zifekpushnotif.firebaseapp.com',
  projectId: 'zifekpushnotif',
  storageBucket: 'zifekpushnotif.firebasestorage.app',
  messagingSenderId: '709682581966',
  appId: '1:709682581966:web:d2d8e2c471cd3a1dbedb9f',
  measurementId: 'G-VMS9TZSKJM',
};

/** Titres lisibles par type d’événement — aucune donnée personnelle. */
const PUSH_TITLES = {
  order: 'Nouvelle commande',
  payment: 'Paiement reçu',
  message: 'Nouveau message',
  contact: 'Nouveau message de contact',
  booking: 'Nouveau rendez-vous',
  reservation: 'Réservation',
  reservation_confirmed: 'Réservation confirmée',
  vendor: 'Nouveau vendeur',
  stock: 'Alerte stock',
  form: 'Nouveau formulaire rempli',
  store_transfer: 'Transfert reçu',
  loyalty_points: 'Points de fidélité',
  finance: 'Alerte financière',
  mission: 'Mission',
  system: 'Zifek',
};

function pushTitleFor(type) {
  return PUSH_TITLES[String(type || '').toLowerCase()] || 'Zifek';
}

/** Transport réellement disponible pour l’envoi serveur. */
function firebaseTransport() {
  if (fcmServiceAccount()) return 'fcm_http_v1';
  if (str(Deno.env.get('FCM_SERVER_KEY'))) return 'fcm_legacy';
  return 'not_configured';
}

/**
 * Envoi FCM en mode « notification » avec des données MINIMALES :
 * type d’événement + identifiant de notification (+ chemin interne).
 * Aucune adresse, aucun détail de commande ou de réservation dans l’aperçu.
 */
async function sendFcmNotification(token, data) {
  const serviceAccount = fcmServiceAccount();
  const title = str(data && data.title) || pushTitleFor(data && data.type);
  const body = str(data && data.body) || 'Nouvelle activité sur votre compte Zifek.';
  const payloadData = { type: String((data && data.type) || 'system') };
  if (data && data.notificationId != null) payloadData.notification_id = String(data.notificationId);
  if (data && data.url) payloadData.url = String(data.url).slice(0, 500);
  // Écran à ouvrir au clic : envoyé par le serveur, l’application l’applique
  // sans reconstruire aucune règle de navigation.
  if (data && data.screen) payloadData.screen = String(data.screen).slice(0, 60);
  if (data && data.entityId != null) payloadData.entity_id = String(data.entityId);
  if (data && data.webPath) payloadData.web_path = String(data.webPath).slice(0, 200);
  payloadData.click_action = 'ZIFEK_NOTIFICATION';
  if (data && data.screen) {
    payloadData.deep_link = `zifek://${String(data.screen)}${data.entityId != null ? '/' + String(data.entityId) : ''}`;
  }

  if (serviceAccount) {
    const auth = await fcmAccessToken(serviceAccount);
    if (!auth || !auth.projectId) return { ok: false, transient: true, reason: 'fcm_token_unavailable' };
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(auth.projectId)}/messages:send`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.accessToken}` },
        body: JSON.stringify({
          message: {
            token,
            notification: { title, body },
            data: payloadData,
            android: { priority: 'high' },
            apns: { headers: { 'apns-priority': '10' }, payload: { aps: { sound: 'default' } } },
          },
        }),
      },
    );
    const payload = await response.json().catch(() => null);
    if (response.ok) return { ok: true };
    const reason = String((payload && payload.error && payload.error.status) || response.status);
    const invalid = ['UNREGISTERED', 'INVALID_ARGUMENT', 'SENDER_ID_MISMATCH', 'NOT_FOUND'].includes(reason);
    return { ok: false, transient: !invalid, reason };
  }

  const legacyKey = Deno.env.get('FCM_SERVER_KEY');
  if (legacyKey) {
    const response = await fetch('https://fcm.googleapis.com/fcm/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `key=${legacyKey}` },
      body: JSON.stringify({
        to: token,
        notification: { title, body, sound: 'default' },
        data: payloadData,
        priority: 'high',
      }),
    });
    const payload = await response.json().catch(() => null);
    if (response.ok && payload && Number(payload.success) === 1) return { ok: true };
    const error = payload && Array.isArray(payload.results) && payload.results[0] ? payload.results[0].error : null;
    const invalid = ['NotRegistered', 'InvalidRegistration', 'MismatchSenderId'].includes(String(error));
    return { ok: false, transient: !invalid, reason: String(error || response.status) };
  }

  return { ok: false, transient: true, reason: 'push_not_configured' };
}

/* ── Firebase : configuration publique, état et test ─────────── */

/**
 * Configuration Firebase PUBLIQUE : le téléphone s'en sert pour s'enregistrer
 * auprès de FCM. Aucune clé serveur, aucun jeton n'y figure.
 */
async function handleReferenceFirebase() {
  return json({
    success: true,
    data: {
      project_id: FIREBASE_WEB_CONFIG.projectId,
      sender_id: FIREBASE_WEB_CONFIG.messagingSenderId,
      web: FIREBASE_WEB_CONFIG,
      transport: firebaseTransport(),
      android: {
        package_hint: 'le package de votre application Android',
        config_file: 'google-services.json (console Firebase → Paramètres du projet → Vos applications)',
        plugin: 'com.google.gms.google-services',
      },
      ios: {
        bundle_hint: 'le bundle id de votre application iOS',
        config_file: 'GoogleService-Info.plist',
        capability: 'Push Notifications + Background Modes → Remote notifications',
      },
      endpoints: {
        register: 'POST me/push/devices',
        unregister: 'DELETE me/push/devices/{device_id}',
        notifications: 'GET me/notifications',
        status: 'GET admin/push/status',
        test: 'POST admin/push/test',
      },
      rule: 'Le jeton FCM monte depuis l’appareil, jamais une clé d’envoi. L’envoi serveur utilise le secret FCM_SERVICE_ACCOUNT_JSON du backend.',
    },
    meta: { version: API_VERSION, source: 'firebase (projet zifekpushnotif)' },
  });
}

/** État réel de Firebase Cloud Messaging et de l’outbox (administrateurs). */
async function handleAdminPushStatus(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  if (!isPlatformAdmin(auth.user)) {
    return fail(403, 'forbidden', 'L’état des notifications système est réservé aux administrateurs.');
  }

  const serviceAccount = fcmServiceAccount();
  const countOf = (builder) => builder.then((r) => r.count ?? 0, () => 0);

  const [devicesEnabled, devicesTotal, pending, sent, failed, android, ios] = await Promise.all([
    countOf(admin.from('zifek_mobile_push_devices').select('device_id', { count: 'exact', head: true }).eq('enabled', true)),
    countOf(admin.from('zifek_mobile_push_devices').select('device_id', { count: 'exact', head: true })),
    countOf(admin.from('zifek_mobile_push_outbox').select('event_key', { count: 'exact', head: true }).eq('state', 'pending')),
    countOf(admin.from('zifek_mobile_push_outbox').select('event_key', { count: 'exact', head: true }).eq('state', 'sent')),
    countOf(admin.from('zifek_mobile_push_outbox').select('event_key', { count: 'exact', head: true }).eq('state', 'failed')),
    countOf(admin.from('zifek_mobile_push_devices').select('device_id', { count: 'exact', head: true }).eq('enabled', true).eq('platform', 'android')),
    countOf(admin.from('zifek_mobile_push_devices').select('device_id', { count: 'exact', head: true }).eq('enabled', true).in('platform', ['ios', 'iOS'])),
  ]);

  const transport = firebaseTransport();
  return json({
    success: true,
    data: {
      configured: transport !== 'not_configured',
      transport,
      project_id: serviceAccount ? serviceAccount.project_id || FIREBASE_WEB_CONFIG.projectId : FIREBASE_WEB_CONFIG.projectId,
      client_email: serviceAccount ? serviceAccount.client_email || null : null,
      secret_name: 'FCM_SERVICE_ACCOUNT_JSON',
      legacy_secret_name: 'FCM_SERVER_KEY',
      worker_secret_name: 'ZIFEK_PUSH_WORKER_KEY',
      web_config: FIREBASE_WEB_CONFIG,
      devices: { enabled: devicesEnabled, total: devicesTotal, android, ios },
      outbox: { pending, sent, failed },
      endpoints: {
        register: 'POST me/push/devices',
        unregister: 'DELETE me/push/devices/{device_id}',
        worker: 'POST push/outbox/run',
        test: 'POST admin/push/test',
      },
    },
    meta: {
      version: API_VERSION,
      source: 'zifek_mobile_push_devices + zifek_mobile_push_outbox',
      rule: 'Aucune clé privée n’est renvoyée : la réponse indique seulement si l’envoi serveur est configuré.',
    },
  });
}

/** Envoie une notification de test aux appareils d’un compte (administrateurs). */
async function handleAdminPushTest(req, admin) {
  const auth = await authenticate(req, admin);
  if (auth.error) return auth.error;
  if (!isPlatformAdmin(auth.user)) {
    return fail(403, 'forbidden', 'Le test d’envoi est réservé aux administrateurs.');
  }

  const body = (await req.json().catch(() => undefined)) || {};
  const target = num(body.account_id) != null && num(body.account_id) > 0 ? Number(num(body.account_id)) : Number(auth.user.id);
  const title = str(body.title) || 'Test Zifek';
  const message = str(body.message) || str(body.body) || 'Si vous voyez cette notification, Firebase Cloud Messaging est bien configuré.';

  const transport = firebaseTransport();
  if (transport === 'not_configured') {
    return fail(503, 'push_not_configured', 'Aucune clé serveur Firebase n’est configurée : ajoutez le secret FCM_SERVICE_ACCOUNT_JSON.', {
      secret_name: 'FCM_SERVICE_ACCOUNT_JSON',
    });
  }

  const { data: devices, error } = await admin
    .from('zifek_mobile_push_devices')
    .select('device_id, token_ciphertext, platform')
    .eq('account_id', target)
    .eq('enabled', true)
    .limit(20);
  if (error) return fail(500, 'devices_unavailable', 'Lecture des appareils impossible : ' + error.message);
  if (!devices || devices.length === 0) {
    return json({
      success: true,
      data: { sent: 0, total: 0, disabled: 0, reason: 'no_device', account_id: target, transport },
      meta: {
        version: API_VERSION,
        rule: 'Ce compte n’a encore enregistré aucun appareil : ouvrez l’application puis autorisez les notifications pour créer la liaison.',
      },
    });
  }

  let sent = 0;
  let disabled = 0;
  let reason = 'ok';
  for (const device of devices) {
    const token = await decryptPushToken(device.token_ciphertext);
    if (!token) {
      await admin
        .from('zifek_mobile_push_devices')
        .update({ enabled: false, updated_at: new Date().toISOString() })
        .eq('device_id', device.device_id);
      disabled += 1;
      continue;
    }
    const result = await sendFcmNotification(token, { type: 'system', title, body: message, notificationId: 0 });
    if (result.ok) {
      sent += 1;
      continue;
    }
    reason = result.reason || reason;
    if (!result.transient) {
      await admin
        .from('zifek_mobile_push_devices')
        .update({ enabled: false, updated_at: new Date().toISOString() })
        .eq('device_id', device.device_id);
      disabled += 1;
    }
  }

  return json({
    success: true,
    data: { sent, total: devices.length, disabled, reason, account_id: target, transport },
    meta: { version: API_VERSION, source: 'zifek_mobile_push_devices', rule: 'Envoi direct, hors outbox : réservé au diagnostic.' },
  });
}

/**
 * Traitement réel de la file d’attente push.
 *
 * Extrait de la route HTTP afin de pouvoir être déclenché AUTOMATIQUEMENT :
 *   • immédiatement après la création d’un événement (validation métier),
 *   • à chaque requête reçue par la passerelle (au plus une fois toutes les
 *     20 s). Les rappels partent donc sans aucune action manuelle, même si
 *     l’hébergement ne fournit pas de tâche planifiée.
 */
async function runOutboxQueue(admin, actor) {
  const { data: events, error } = await admin
    .from('zifek_mobile_push_outbox')
    .select('event_key, recipient_account_id, notification_id, event_type, attempts')
    .eq('state', 'pending')
    .lte('available_at', new Date().toISOString())
    .order('available_at', { ascending: true })
    .limit(50);
  if (error) return fail(500, 'outbox_unavailable', 'Lecture de l’outbox impossible : ' + error.message);

  const summary = { processed: 0, sent: 0, retried: 0, failed: 0, disabled_devices: 0, actor };

  for (const event of events || []) {
    summary.processed += 1;
    const eventKey = String(event.event_key);
    const attempts = Number(event.attempts || 0);

    const { data: devices } = await admin
      .from('zifek_mobile_push_devices')
      .select('device_id, token_ciphertext')
      .eq('account_id', Number(event.recipient_account_id))
      .eq('enabled', true)
      .limit(20);

    if (!devices || devices.length === 0) {
      await admin
        .from('zifek_mobile_push_outbox')
        .update({
          state: attempts + 1 >= 5 ? 'failed' : 'pending',
          attempts: attempts + 1,
          available_at: new Date(Date.now() + 15 * 60000).toISOString(),
        })
        .eq('event_key', eventKey);
      summary.failed += 1;
      continue;
    }

    let allOk = true;
    let transient = false;

    for (const device of devices) {
      const token = await decryptPushToken(device.token_ciphertext);
      if (!token) {
        await admin
          .from('zifek_mobile_push_devices')
          .update({ enabled: false, updated_at: new Date().toISOString() })
          .eq('device_id', device.device_id);
        summary.disabled_devices += 1;
        continue;
      }
      // L’écran cible est relu sur la notification réelle : le clic ouvre
      // la commande, le message ou la réservation concernés.
      let target = { screen: 'notification_center', api_route: 'me/notifications', web_path: '/mon-compte/notifications' };
      if (event.notification_id != null) {
        const { data: notif } = await admin
          .from('notifications')
          .select('id, type, publication_id')
          .eq('id', Number(event.notification_id))
          .maybeSingle();
        if (notif) target = notificationTarget(notif.type, notif.publication_id);
      }
      const result = await sendFcmNotification(token, {
        type: event.event_type,
        notificationId: Number(event.notification_id),
        screen: target.screen,
        entityId: Number(event.notification_id),
        webPath: target.web_path,
        url: target.web_path,
      });
      if (result.ok) continue;
      allOk = false;
      if (result.transient) {
        transient = true;
      } else {
        await admin
          .from('zifek_mobile_push_devices')
          .update({ enabled: false, updated_at: new Date().toISOString() })
          .eq('device_id', device.device_id);
        summary.disabled_devices += 1;
      }
    }

    if (allOk) {
      await admin
        .from('zifek_mobile_push_outbox')
        .update({ state: 'sent', attempts: attempts + 1, sent_at: new Date().toISOString() })
        .eq('event_key', eventKey);
      summary.sent += 1;
      continue;
    }

    const nextAttempts = attempts + 1;
    const giveUp = !transient || nextAttempts >= 5;
    const backoffMinutes = Math.min(2 ** Math.min(nextAttempts, 6) * 5, 360);
    await admin
      .from('zifek_mobile_push_outbox')
      .update({
        state: giveUp ? 'failed' : 'pending',
        attempts: nextAttempts,
        available_at: new Date(Date.now() + backoffMinutes * 60000).toISOString(),
      })
      .eq('event_key', eventKey);
    if (giveUp) summary.failed += 1;
    else summary.retried += 1;
  }

  return summary;
}

/** Route manuelle / de diagnostic du worker (clé interne ou administrateur). */
async function handlePushOutboxRun(req, admin) {
  const expected = str(Deno.env.get('ZIFEK_PUSH_WORKER_KEY'));
  const provided = str(req.headers.get('x-zifek-worker-key'));
  let actor = 'internal';
  if (!expected || !provided || provided !== expected) {
    const auth = await authenticate(req, admin);
    if (auth.error) return auth.error;
    if (!isPlatformAdmin(auth.user)) {
      return fail(403, 'forbidden', 'Ce worker est réservé aux administrateurs de la plateforme.');
    }
    actor = `admin:${Number(auth.user.id)}`;
  }

  const summary = await runOutboxQueue(admin, actor);
  return json({
    success: true,
    data: summary,
    meta: {
      version: API_VERSION,
      source: 'zifek_mobile_push_outbox + zifek_mobile_push_devices',
      rule: 'Envoi en mode notification avec données minimales ; les erreurs transitoires sont réessayées, les jetons invalides désactivés. Le worker tourne aussi automatiquement, cette route ne sert qu’au diagnostic.',
    },
  });
}

/* ── Déclenchement automatique du worker ──────────────────────
 *
 * Aucune tâche planifiée n’est nécessaire : la file est vidée
 *   • immédiatement après la création d’un événement métier,
 *   • puis à chaque requête reçue (une fois toutes les 20 secondes).
 * Le traitement est silencieux (best-effort) et ne bloque jamais la
 * réponse rendue à l’application.
 */

const AUTO_DRAIN_INTERVAL_MS = 20000;
let autoDrainLastAt = 0;
let autoDrainRunning = false;

function scheduleAutoDrain(admin, options) {
  if (autoDrainRunning) return;
  const force = Boolean(options && options.force);
  const now = Date.now();
  if (!force && now - autoDrainLastAt < AUTO_DRAIN_INTERVAL_MS) return;
  autoDrainRunning = true;
  autoDrainLastAt = now;
  const task = (async () => {
    try {
      await runOutboxQueue(admin, (options && options.actor) || 'auto');
    } catch {
      /* best-effort : un envoi manqué sera repris au prochain passage */
    } finally {
      autoDrainRunning = false;
    }
  })();
  try {
    if (typeof EdgeRuntime !== 'undefined' && EdgeRuntime && typeof EdgeRuntime.waitUntil === 'function') {
      EdgeRuntime.waitUntil(task);
    }
  } catch {
    /* sans EdgeRuntime, la tâche continue en arrière-plan */
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS_HEADERS });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return fail(500, 'backend_not_configured', 'Le backend Zifek n’est pas configuré.');
  }

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
  const url = new URL(req.url);
  const route = routeFrom(url);

  // File d’attente des notifications système : vidée en arrière-plan, sans
  // action manuelle (au plus une fois toutes les 20 s par instance).
  scheduleAutoDrain(admin);

  try {
    if (!route || route === 'health') {
      return json({
        success: true,
        data: {
          service: 'zifek-mobile-api',
          version: API_VERSION,
          status: 'ok',
          accounts: 'Comptes Zifek réels (table users) — clients et commerçants du site.',
          session: `Jeton Bearer opaque, valable ${SESSION_DAYS} jours, révocable.`,
          endpoints: ROUTES,
        },
        meta: { total: ROUTES.length, source: 'zifek_mobile' },
      });
    }

    if (route === 'auth/register' && req.method === 'POST') return await handleRegister(req, admin);
    if (route === 'auth/login' && req.method === 'POST') return await handleLogin(req, admin);
    if (route === 'auth/logout' && req.method === 'POST') return await handleLogout(req, admin);

    if (route === 'reference/signup' && req.method === 'GET') return await handleReferenceSignup(admin, url);
    if (route === 'reference/typecomptes' && req.method === 'GET') return await handleReferenceTypeComptes(admin);
    if (route === 'reference/pays' && req.method === 'GET') return await handleReferencePays(admin);
    if (route === 'reference/villes' && req.method === 'GET') return await handleReferenceVilles(admin, url);
    if (route === 'reference/locations' && req.method === 'GET') return await handleReferenceLocations(admin, url);
    if (route === 'reference/categories' && req.method === 'GET') return await handleReferenceCategories(admin);
    if (route === 'reference/products' && req.method === 'GET') return await handleReferenceProducts(admin);

    if (route === 'me' && req.method === 'GET') return await handleMe(req, admin);
    if (route === 'me' && (req.method === 'PATCH' || req.method === 'PUT')) return await handleUpdateMe(req, admin);
    if (route === 'me/summary' && req.method === 'GET') return await handleSummary(req, admin);
    if (route === 'me/dashboard' && req.method === 'GET') return await handleDashboard(req, admin);
    if (route === 'me/activity' && req.method === 'GET') return await handleActivity(req, admin, url);
    if (route === 'me/orders' && req.method === 'GET') return await handleOrders(req, admin, url);
    if (route.startsWith('me/orders/') && req.method === 'GET') {
      return await handleOrderDetail(req, admin, route.split('/')[2] || '');
    }
    if (route === 'me/reservations' && req.method === 'GET') return await handleReservations(req, admin, url);
    if (route.startsWith('me/reservations/') && req.method === 'GET') {
      return await handleReservationDetail(req, admin, route.split('/')[2] || '');
    }
    if (route === 'catalog/products' && req.method === 'GET') return await handleProducts(admin, url);
    if (route === 'catalog/search' && req.method === 'GET') return await handleCatalogSearch(admin, url);
    if (route === 'catalog/item' && req.method === 'GET') return await handleCatalogItem(admin, url);
    if (route.startsWith('catalog/products/') && req.method === 'GET') {
      return await handleCatalogItem(admin, url, 'product', route.split('/')[2] || '');
    }
    if (route.startsWith('catalog/services/') && req.method === 'GET') {
      return await handleCatalogItem(admin, url, 'service', route.split('/')[2] || '');
    }
    if (route.startsWith('catalog/annonces/') && req.method === 'GET') {
      return await handleCatalogItem(admin, url, 'annonce', route.split('/')[2] || '');
    }

    if (route === 'catalog/seller' && req.method === 'GET') {
      const profile = await sellerProfile(admin, url.searchParams.get('id') || url.searchParams.get('seller_id'));
      if (profile.fail) return profile.fail;
      return json({
        success: true,
        data: profile.payload,
        meta: {
          version: API_VERSION,
          source: 'users + product_items + services + annonce + hebergement_properties',
          rule: 'Les catégories listées sont celles réellement utilisées par ce vendeur, pas un catalogue théorique.',
        },
      });
    }
    if (route === 'catalog/seller/items' && req.method === 'GET') return await sellerItems(admin, url);
    if (route === 'catalog/availability' && req.method === 'GET') return await handleAvailability(admin, url);

    if (route === 'cart' && req.method === 'GET') return await handleCartGet(req, admin);
    if (route === 'cart/items' && req.method === 'POST') return await handleCartAdd(req, admin);
    if (route.startsWith('cart/items/') && (req.method === 'PATCH' || req.method === 'DELETE')) {
      return await handleCartLine(req, admin, route.split('/')[2] || '');
    }
    if (route === 'cart/checkout' && req.method === 'POST') return await handleCartCheckout(req, admin);

    if (route === 'reservations/quote' && req.method === 'POST') return await handleReservationQuote(req, admin);
    if (route === 'reservations' && req.method === 'POST') return await handleReservationCreate(req, admin);

    if (route === 'chat/threads' && (req.method === 'GET' || req.method === 'POST')) {
      return await handleChatThreads(req, admin, url);
    }
    if (route.startsWith('chat/threads/')) {
      const parts = route.split('/').filter(Boolean).map((segment) => decodeURIComponent(segment));
      const threadId = parts[2] || '';
      const action = parts[3] || '';
      if (threadId && (action === 'messages' || action === '')) {
        if (req.method === 'GET') return await handleChatThread(req, admin, url, threadId);
        if (req.method === 'POST' && action === 'messages') return await handleChatSend(req, admin, threadId, url);
      }
      if (threadId && action === 'read' && req.method === 'POST') {
        const authRead = await authenticate(req, admin);
        if (authRead.error) return authRead.error;
        const owned = await chatThreadOwned(admin, Number(authRead.user.id), threadId);
        if (!owned) return fail(404, 'thread_not_found', 'Cette discussion n’existe pas ou ne vous appartient pas.');
        await admin.from('core_conversations').update({ unread_count: 0 }).eq('id', Number(owned.id));
        return json({ success: true, data: { thread_id: Number(owned.id), unread: 0 } });
      }
      if (threadId && action === '') {
        if (req.method === 'PATCH' || req.method === 'PUT' || req.method === 'DELETE') {
          return await handleChatThread(req, admin, url, threadId);
        }
      }
      return fail(405, 'method_not_allowed', 'Discussions : GET/POST sur /chat/threads, GET sur /chat/threads/{id}, POST sur /chat/threads/{id}/messages, PATCH/DELETE sur /chat/threads/{id}.');
    }

    if (route === 'chat/messages') {
      if (req.method === 'POST') return await handleChatSend(req, admin, '', url);
      if (req.method === 'GET') {
        const wanted = str(url.searchParams.get('thread_id') || url.searchParams.get('conversation_id'));
        if (!wanted) return fail(422, 'missing_thread', 'Indiquez ?thread_id=… ou utilisez GET /chat/threads.');
        return await handleChatThread(req, admin, url, wanted);
      }
    }

    if (route === 'chat/tts' && req.method === 'POST') return await handleChatTts(req, admin);
    if (route === 'chat/feedback' && req.method === 'POST') return await handleChatFeedback(req, admin);
    if (route === 'chat/transcribe' && req.method === 'POST') return await handleChatTranscribe(req, admin);

    if (route === 'me/navigation' && req.method === 'GET') return await handleNavigation(req, admin);
    if (route === 'me/apps' && req.method === 'GET') return await handleApps(req, admin);
    if (route === 'me/apps/store' && req.method === 'GET') return await handleStoreCatalog(req, admin);

    if (route.startsWith('me/apps/')) {
      const parts = route.split('/').filter(Boolean);
      const appSlug = decodeURIComponent(parts[2] || '');
      const appAction = parts[3] || '';
      if (appSlug && appAction === 'install' && req.method === 'POST') {
        return await handleInstallApp(req, admin, appSlug);
      }
      if (appSlug && appAction === 'uninstall' && req.method === 'POST') {
        return await handleUninstallApp(req, admin, appSlug);
      }
    }

    if (route === 'me/products' && (req.method === 'GET' || req.method === 'POST')) {
      return await handleMyProducts(req, admin, url, '');
    }
    if (route.startsWith('me/products/') && ['PATCH', 'PUT', 'DELETE'].includes(req.method)) {
      return await handleMyProducts(req, admin, url, route.split('/')[2] || '');
    }

    if (route === 'me/services' && (req.method === 'GET' || req.method === 'POST')) {
      return await handleMyServices(req, admin, url, '');
    }
    if (route.startsWith('me/services/') && ['PATCH', 'PUT', 'DELETE'].includes(req.method)) {
      return await handleMyServices(req, admin, url, route.split('/')[2] || '');
    }

    if (route === 'me/appointments' && req.method === 'GET') {
      return await handleMyAppointments(req, admin, url, '');
    }
    if (route.startsWith('me/appointments/') && ['PATCH', 'PUT', 'DELETE'].includes(req.method)) {
      return await handleMyAppointments(req, admin, url, route.split('/')[2] || '');
    }

    if (route === 'me/uploads' && req.method === 'POST') return await handleUploadPhoto(req, admin);
    if (route === 'me/avatar' && req.method === 'POST') return await handleAvatarUpload(req, admin);
    if (route === 'me/files' && req.method === 'POST') return await handleMeFileUpload(req, admin);

    if (route === 'me/password' && req.method === 'POST') return await handleChangePassword(req, admin);
    if (route === 'me/notifications' && req.method === 'GET') return await handleNotifications(req, admin, url);
    if (route === 'me/notifications' && (req.method === 'PATCH' || req.method === 'POST')) {
      return await handleNotificationsRead(req, admin);
    }
    if (route === 'me/notifications/read' && req.method === 'POST') {
      return await handleNotificationsRead(req, admin);
    }
    if (route.startsWith('me/notifications/') && req.method === 'GET') {
      return await handleNotificationDetail(req, admin, route.split('/')[2] || '');
    }
    if (route === 'me/sessions' && req.method === 'GET') return await handleSessions(req, admin);
    if (route === 'me/sessions/revoke-others' && req.method === 'POST') {
      return await handleRevokeSession(req, admin, 'others');
    }
    if (route.startsWith('me/sessions/') && req.method === 'DELETE') {
      return await handleRevokeSession(req, admin, route.split('/')[2] || '');
    }

    if (route === 'analytics/events' && req.method === 'POST') return await handleAnalyticsEvent(req, admin);
    if (route === 'admin/analytics' && req.method === 'GET') return await handleAnalyticsReport(req, admin, url);
    if (route === 'admin/analytics/purge' && req.method === 'POST') return await handleAnalyticsPurge(req, admin);
    if (route === 'me/push/devices' && req.method === 'POST') return await handlePushDeviceRegister(req, admin);
    if (route.startsWith('me/push/devices/') && req.method === 'DELETE') {
      return await handlePushDeviceDisable(req, admin, route.split('/')[3] || '');
    }
    if (route === 'push/outbox/run' && req.method === 'POST') return await handlePushOutboxRun(req, admin);
    if (route === 'reference/firebase' && req.method === 'GET') return await handleReferenceFirebase();
    if (route === 'admin/push/status' && req.method === 'GET') return await handleAdminPushStatus(req, admin);
    if (route === 'admin/push/test' && req.method === 'POST') return await handleAdminPushTest(req, admin);

    if (route === 'me/orders/quote' && req.method === 'POST') return await handleOrderQuote(req, admin);
    if (route === 'me/orders' && req.method === 'POST') return await handleCreateOrder(req, admin);

    if (route.startsWith('apps/')) {
      const parts = route.split('/').filter(Boolean).map((segment) => decodeURIComponent(segment));
      const appSlug = parts[1] || '';
      if (parts.length === 2 && req.method === 'GET') {
        return await handleAppDetail(req, admin, appSlug);
      }
      if (parts[2] === 'data') {
        const rowId = parts[3] || '';
        if (!rowId && (req.method === 'GET' || req.method === 'POST')) {
          return await handleAppData(req, admin, appSlug, url, '');
        }
        if (rowId && ['PATCH', 'PUT', 'DELETE'].includes(req.method)) {
          return await handleAppData(req, admin, appSlug, url, rowId);
        }
        return fail(405, 'method_not_allowed', 'Données d’application : GET ou POST sur /data, PATCH ou DELETE sur /data/{id}.');
      }
    }

    const known = ROUTES.find((r) => r.path === '/' + route);
    if (known) {
      return fail(405, 'method_not_allowed', `La route ${known.path} attend la méthode ${known.method}.`, { allow: known.method });
    }
    return fail(404, 'route_not_found', `La route /${route} n’existe pas dans la passerelle mobile.`, {
      available_endpoints: ROUTES.map((r) => `${r.method} ${r.path}`),
    });
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Erreur inattendue.';
    return fail(500, 'internal_error', message);
  }
});
