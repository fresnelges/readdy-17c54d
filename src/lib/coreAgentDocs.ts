import { AGENT_DOMAINS, AGENT_TOOLS, countByDomain, type AgentToolDef } from '@/lib/coreAgentCatalog';
import { buildAgentManifest, gatewayUrl } from '@/lib/coreAnythingLlm';
import { buildOpenApiDocument } from '@/lib/coreOpenApi';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — GÉNÉRATION DE LA DOCUMENTATION DES OUTILS
// La documentation n'est jamais rédigée à la main : elle dérive du
// même catalogue que la passerelle. Tout ce qui est exporté ici
// correspond exactement à ce que le serveur exécute.
// ─────────────────────────────────────────────────────────────

export const DOC_VERSION = '1.6.0';

export interface DocFile {
  name: string;
  content: string;
}

const PUBLIC_API_BASE = 'https://zifek.fr';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

/* ── Valeurs d'exemple réalistes ── */

const SAMPLE_BY_NAME: Record<string, string | number | boolean> = {
  city: 'Fès',
  q: 'riad',
  query: 'riad',
  category: 'riad',
  resource_type: 'accommodation',
  resource_id: 35,
  accommodation_id: 35,
  product_id: 100004,
  service_id: 12,
  event_id: 1,
  guide_id: 4,
  restaurant_id: 3,
  transport_id: 2,
  unit_id: 0,
  business_id: 12,
  booking_id: 'BK-2026-0001',
  intent_ref: 'INT-2026-0001',
  trip_ref: 'TRIP-2026-0001',
  trip_id: 'TRIP-2026-0001',
  booking_ref: 'BK-2026-0001',
  session_ref: 'SESSION-2026-0001',
  customer_id: 21,
  order_id: 100012,
  item_id: 1,
  check_in: '2026-12-15',
  check_out: '2026-12-18',
  date: '2026-12-15',
  date_from: '2026-12-15',
  date_to: '2026-12-18',
  time: '10:00',
  guests: 2,
  party_size: 2,
  participants: 2,
  passengers: 2,
  seats: 2,
  quantity: 1,
  limit: 5,
  offset: 0,
  min_price: 0,
  max_price: 1500,
  latitude: 34.0331,
  longitude: -5.0003,
  radius_km: 5,
  fullname: 'Sara Bennani',
  guest_name: 'Sara Bennani',
  customer_name: 'Sara Bennani',
  email: 'sara@example.com',
  phone: '+212600000000',
  code: 'ZIFEK10',
  note: 'Merci de confirmer par téléphone.',
  notes: 'Merci de confirmer par téléphone.',
  reason: 'Changement de programme',
  status: 'confirmed',
  language: 'fr',
  from: 'Fès',
  to: 'Meknès',
  destination: 'Fès',
  start_date: '2026-12-15',
  end_date: '2026-12-18',
  travelers: 2,
  budget: 3000,
  kind: 'product',
  type: 'accommodation',
  annonce_id: 100003,
  annonce_type: 'service',
  listing_type: 'service',
  entity_type: 'product',
  entity_id: '100004',
  shipping_code: 'standard',
  currency: 'MAD',
  idempotency_key: 'zifek-demo-0001',
};

function sampleValue(name: string, type: string): string | number | boolean | unknown[] {
  if (SAMPLE_BY_NAME[name] !== undefined) return SAMPLE_BY_NAME[name];
  if (type === 'integer') return 1;
  if (type === 'number') return 100;
  if (type === 'boolean') return true;
  if (type === 'array') return [];
  if (type === 'object') return {};
  return 'valeur';
}

function sampleParams(tool: AgentToolDef): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const props = tool.input.properties || {};
  Object.entries(props).forEach(([name, schema]) => {
    const required = (tool.input.required || []).includes(name);
    if (!required && Object.keys(out).length >= 4) return;
    out[name] = sampleValue(name, schema.type);
  });
  return out;
}

function requiredList(tool: AgentToolDef): string {
  const req = tool.input.required || [];
  return req.length > 0 ? req.join(', ') : 'aucun';
}

/* ── Documentation Markdown complète ── */

export function toolDocsMarkdown(): string {
  const counts = countByDomain();
  const lines: string[] = [];
  const add = (s = '') => lines.push(s);

  add('# Zifek Core — Documentation complète des outils IA');
  add();
  add(`> Version du document : **${DOC_VERSION}** · Généré le ${today()} · ${AGENT_TOOLS.length} outils · ${AGENT_DOMAINS.length} domaines`);
  add('>');
  add('> Ce document est généré automatiquement depuis le catalogue réel de Zifek Core. Il peut être importé tel quel dans un autre agent (AnythingLLM, Ollama, n8n, LangChain, GPT Actions…).');
  add();

  add('## 1. Ce que contient ce document');
  add();
  add('Zifek Core expose une **passerelle unique** qui donne accès à toutes les ressources réelles de Zifek :');
  add('produits, services, hébergements, restaurants, guides, transport, événements, annonces de la marketplace, panier, commandes, réservations, médias et disponibilités ZCalendar.');
  add();
  add('Rien n’est simulé : chaque outil appelle le module métier réellement responsable, et une opération n’est jamais déclarée réussie si le module n’a pas confirmé.');
  add();

  add('## 2. Authentification et identité');
  add();
  add('| Élément | Valeur |');
  add('| --- | --- |');
  add(`| Passerelle (exécution d’un outil) | \`POST ${gatewayUrl()}\` |`);
  add(`| Catalogue servi par le serveur | \`GET ${gatewayUrl()}/tools\` |`);
  add(`| Document OpenAPI 3.1 | \`GET ${gatewayUrl()}/openapi.json\` |`);
  add(`| En-tête d’authentification | \`x-zifek-agent-token: <jeton émis par Zifek Core>\` |`);
  add('| Type de jeton | Jeton d’agent, lié à UN utilisateur et à UNE organisation, à durée limitée, révocable |');
  add('| Stockage du jeton | Haché en base ; le jeton clair n’est affiché qu’une seule fois |');
  add();
  add('**Règle d’identité (non négociable)**');
  add();
  add('- Le modèle IA **ne transmet jamais** de `user_id`, `tenant_id` ou `organization_id`.');
  add('- Si un `user_id` est envoyé dans les paramètres, la passerelle répond **403** : « L’identité est celle du jeton d’agent vérifié. »');
  add('- Toute action personnelle (panier, commandes, favoris, réservations) est rattachée à l’utilisateur du jeton.');
  add();
  add('**Scopes** : `read` (lecture), `write` (écritures et réservations). Un outil marqué `write` exige un jeton avec le scope `write`.');
  add();

  add('## 3. Contrat d’appel');
  add();
  add('```http');
  add(`POST ${gatewayUrl()}`);
  add('Content-Type: application/json');
  add('x-zifek-agent-token: $ZIFEK_AGENT_TOKEN');
  add();
  add('{');
  add('  "tool": "search_accommodations",');
  add('  "params": { "city": "Fès", "guests": 2 }');
  add('}');
  add('```');
  add();
  add('Réponse normalisée :');
  add();
  add('```json');
  add('{ "ok": true, "tool": "search_accommodations", "count": 2, "data": [ /* objets réels */ ] }');
  add('```');
  add();
  add('En cas de refus métier, `ok` vaut `false` et `error` explique précisément la raison (jamais un succès simulé).');
  add();

  add('## 4. Contrat de vérité (anti-hallucination)');
  add();
  add('Ces règles s’appliquent à **tous** les modules, pas seulement aux hébergements. Elles doivent être respectées par l’agent comme par le modèle.');
  add();
  add('| Situation renvoyée par l’API | Ce que l’agent peut dire | Ce qui est interdit |');
  add('| --- | --- | --- |');
  add('| Résultat de recherche | « Voici des ressources correspondantes » | Annoncer une disponibilité ou un prix confirmé |');
  add('| `available: true` | « Disponible d’après le système X » (source citée) | Annoncer une réservation |');
  add('| `price_available: false` | « Tarif non configuré » | Afficher un montant, même 0 |');
  add('| `quotable: false` | « Devis impossible pour le moment » | Annoncer un prix payable |');
  add('| `preview_ready: false` | « Préparation impossible : » + `blockers` | Annoncer une pré-réservation |');
  add('| `intent_ref: null` | Rien | Inventer une référence d’intention |');
  add('| `booking_ref` + statut `confirmed` | « Réservation confirmée : référence X » | Confirmer sans référence |');
  add('| Panier : `ok: true` | « Ajouté au panier » | Dire que le produit est commandé / payé |');
  add();
  add('Formulation type du modèle :');
  add();
  add('```');
  add('Utilise uniquement les champs réellement présents dans la réponse JSON.');
  add('Si un champ est null, absent ou false, dis-le explicitement et ne le remplace pas.');
  add('Ne calcule jamais un prix toi-même : seuls subtotal / estimated_total / fees / taxes renvoyés font foi.');
  add('```');
  add();

  add('## 5. Médias : publics et privés');
  add();
  add('- Les ressources du catalogue public exposent des URLs HTTPS réellement accessibles.');
  add('- Un média privé n’est jamais transformé en URL publique permanente : la passerelle vérifie les droits, puis renvoie une URL signée temporaire.');
  add('- Aucune clé de stockage (SeaweedFS ou autre) n’est jamais transmise au modèle.');
  add('- Les documents personnels (factures, pièces d’identité, fichiers clients) ne sont pas exposés aux outils de catalogue.');
  add('- L’isolation entre organisations est appliquée à chaque requête : un média d’un commerce ne peut pas fuiter vers un autre.');
  add('- Les galeries volumineuses sont paginées (`offset`, `limit`, `has_more`, `next_offset`) : on récupère tout, sans saturer le contexte du modèle.');
  add();
  add('### Médias privés et isolation des jetons');
  add();
  add('| Élément | Règle réellement appliquée |');
  add('| --- | --- |');
  add('| Outil | `get_zifek_private_media` (lecture, jeton obligatoire) |');
  add('| Vérification | Propriété de la ressource contrôlée **en base** avant toute délivrance |');
  add('| Livraison | URL proxy signée (HMAC-SHA256) avec expiration, 60 s à 3600 s |');
  add('| Refus | Message explicite : ressource appartenant à un autre compte |');
  add('| Secrets | Aucune clé de stockage (SeaweedFS, S3) n’est jamais transmise |');
  add('| Expiration | Un lien expiré renvoie `410 link_expired` |');
  add('| Signature | Une signature falsifiée renvoie `403 invalid_signature` |');
  add('| Hôte | Un hôte non autorisé renvoie `403 host_not_allowed` |');
  add('| Redirection | Toute redirection du stockage est refusée (`502 media_redirect_refused`) |');
  add();
  add('**Isolation entre clients Zifek** : un jeton d’agent est lié à UN utilisateur et UNE organisation.');
  add('Il ne doit jamais être partagé entre deux clients. Pour chaque client, émettre un jeton distinct');
  add('(Socle central → Écosystème IA → Jetons d’agent) et le révoquer séparément.');
  add('Un `user_id` envoyé par le modèle est refusé en `403`, ce qui empêche toute usurpation d’identité.');
  add();
  add('### Images et vidéos des événements');
  add();
  add('Les événements stockent leurs médias dans trois colonnes réelles :');
  add();
  add('```');
  add('events.cover_image  text    -- affiche / couverture');
  add('events.images       jsonb   -- [{ url, caption, thumbnail_url }]');
  add('events.videos       jsonb   -- [{ url, title, thumbnail_url, mime_type }]');
  add('```');
  add();
  add('Elles sont exposées par `get_event_media`, `get_zifek_resource_media`, `get_zifek_resource_images`,');
  add('`get_zifek_resource_videos`, `search_events`, `route=events`, `route=resource` et `route=media`.');
  add('Si l’organisateur n’a rien téléversé, la réponse contient `images: []` et une note explicite :');
  add('aucune affiche n’est inventée.');
  add();

  add('## 6. Codes d’erreur');
  add();
  add('| Code | Signification |');
  add('| --- | --- |');
  add('| `200` | Traité. Vérifier `ok` : `ok:false` = refus métier explicite. |');
  add('| `401` | Jeton absent, invalide ou expiré. |');
  add('| `403` | Jeton révoqué, scope insuffisant, matrice d’accès, ou identité fournie par le modèle refusée. |');
  add('| `404` | Outil ou ressource inconnue. |');
  add('| `405` | Méthode HTTP non autorisée (l’API publique est en lecture seule). |');
  add('| `409` | Confirmation explicite requise. |');
  add('| `422` | Paramètres invalides ou incomplets (dates, voyageurs, identifiants). |');
  add('| `429` | Limite de débit atteinte. |');
  add();

  add('## 7. Commande de produits — contrat détaillé de `confirm_order`');
  add();
  add('`confirm_order` est le **seul** outil qui crée une vraie commande, pour les produits **physiques et digitaux**.');
  add('Aucun autre outil ne doit être présenté comme une commande : un ajout au panier reste un panier.');
  add();
  add('### 7.1 Parcours obligatoire');
  add();
  add('```');
  add('get_cart / get_mixed_cart     →  état réel du panier');
  add('create_order_preview          →  récapitulatif (0 commande créée)');
  add('confirm_order                 →  order_headers + order_items');
  add('create_payment_session        →  session de paiement sécurisée');
  add('get_payment_status            →  statut réel du paiement');
  add('```');
  add();
  add('### 7.2 Schéma d’entrée (JSON Schema réel)');
  add();
  add('```json');
  add('{');
  add('  "type": "object",');
  add('  "properties": {');
  add('    "recipient": {');
  add('      "type": "object",');
  add('      "properties": {');
  add('        "name": { "type": "string", "description": "Nom complet du destinataire" },');
  add('        "email": { "type": "string", "description": "E-mail de contact" },');
  add('        "phone": { "type": "string", "description": "Téléphone (ex. +212600000000)" },');
  add('        "country": { "type": "string", "description": "Pays" },');
  add('        "city": { "type": "string", "description": "Ville" },');
  add('        "address": { "type": "string", "description": "Adresse complète" },');
  add('        "zip": { "type": "string", "description": "Code postal" }');
  add('      }');
  add('    },');
  add('    "payment_provider": { "type": "string", "description": "Prestataire de paiement (zifek_wallet par défaut)" },');
  add('    "idempotency_key": { "type": "string", "description": "Clé anti-doublon fournie par l’appelant" },');
  add('    "confirmed": { "type": "boolean", "description": "Doit valoir true après accord explicite de l’utilisateur" }');
  add('  },');
  add('  "required": ["recipient", "confirmed"]');
  add('}');
  add('```');
  add();
  add('### 7.3 Champs attendus');
  add();
  add('| Champ | Type | Obligatoire | Rôle réel côté passerelle |');
  add('| --- | --- | --- | --- |');
  add('| `recipient` | object | **oui** | Coordonnées fusionnées dans `order_headers.recipient`. Toutes les sous-clés sont optionnelles : `name`, `email`, `phone`, `country`, `city`, `address`, `zip`. |');
  add('| `recipient.name` | string | non | Repli automatique sur `guest_name` puis `fullname` s’il est absent. |');
  add('| `recipient.email` | string | non | Adresse utilisée pour les notifications de commande. |');
  add('| `recipient.phone` | string | non | Format international recommandé. |');
  add('| `payment_provider` | string | non | Écrit dans `order_headers.payment_provider` ; `zifek_wallet` par défaut. |');
  add('| `idempotency_key` | string | non | Empreinte `idem:<clé>` stockée dans `checkout_session_id` : rejouer la même clé renvoie la commande existante (`duplicate: true`) au lieu d’en créer une seconde. |');
  add('| `confirmed` | boolean | **oui** | Garde d’exécution : sans `true`, la passerelle répond **409 `confirmation_required`** et n’écrit rien. |');
  add();
  add('### 7.4 Confirmation explicite (garde serveur)');
  add();
  add('`confirm_order` appartient aux `CONFIRM_TOOLS`. Le serveur refuse toute exécution si `params.confirmed !== true`.');
  add('Le modèle doit donc :');
  add();
  add('1. présenter le récapitulatif (produits, quantités, total) ;');
  add('2. attendre un accord explicite (« oui, je confirme ») ;');
  add('3. rappeler l’outil avec `confirmed: true`.');
  add();
  add('### 7.5 Idempotence');
  add();
  add('- Un même `idempotency_key` ne crée **jamais** deux commandes.');
  add('- En cas d’échec d’insertion des lignes, l’en-tête est **supprimé** : aucune commande vide ne subsiste.');
  add('- Un second appel identique renvoie `duplicate: true` et la commande déjà enregistrée.');
  add();
  add('### 7.6 Réponse de succès');
  add();
  add('```json');
  add('{');
  add('  "ok": true,');
  add('  "tool": "confirm_order",');
  add('  "status": "pending_payment",');
  add('  "data": [{');
  add('    "order": { "id": 100012, "status": "pending_payment", "currency": "MAD", "subtotal": 700, "items": 2, "digital_items": 1 }');
  add('  }]');
  add('}');
  add('```');
  add();
  add('Le champ `order.id` est la **preuve** de la commande. Sans lui, aucune commande n’a été créée.');
  add();
  add('### 7.7 Échecs à relayer tels quels');
  add();
  add('| Réponse | Signification |');
  add('| --- | --- |');
  add('| `409 confirmation_required` | `confirmed` absent ou différent de `true`. |');
  add('| `ok:false` + « Le panier ne contient aucun produit a commander. » | Panier vide, ou composé uniquement de réservations. |');
  add('| `ok:false` + « Montant de commande invalide (0) » | Total nul : commande refusée. |');
  add('| `ok:false` + « Creation de la commande impossible. » | Écriture `order_headers` refusée. |');
  add();
  add('### 7.8 Règles anti-fausse-confirmation');
  add();
  add('- Une réponse **textuelle** du modèle ne prouve jamais une commande : seule la présence de `order.id` la prouve.');
  add('- Un produit **digital** ne doit jamais être bloqué par un stock : il n’en a pas.');
  add('- Un produit **physique** reste soumis au contrôle de stock (« Stock insuffisant »).');
  add('- Ne jamais annoncer un paiement effectué : `confirm_order` crée une commande `pending_payment`, le règlement se fait via `create_payment_session`.');
  add();
  add('### 7.9 Annonces de la marketplace (commandables comme les produits)');
  add();
  add('Les annonces marketplace ne sont pas des `product_items` : elles vivent dans la table `annonce`.');
  add('Elles sont malgré tout commandables depuis le panier de l’agent :');
  add();
  add('```');
  add('search_zifek_resources (type=annonce, annonce_type=vente|location|service)');
  add('  → add_annonce_to_cart (annonce_id, quantity)');
  add('  → create_order_preview');
  add('  → confirm_order (confirmed=true)');
  add('  → create_payment_session');
  add('```');
  add();
  add('| Règle | Comportement réel |');
  add('| --- | --- |');
  add('| Ajout au panier | `add_annonce_to_cart` écrit une ligne `item_kind = annonce` ; un second ajout cumule la quantité, jamais deux lignes. |');
  add('| Annonce indisponible | Refus explicite (« Cette annonce n est plus disponible »). |');
  add('| Prix absent ou nul | Refus explicite : aucun montant n’est inventé. |');
  add('| Stock | Aucune notion de stock physique sur une annonce. |');
  add('| Commande | `confirm_order` crée `order_items` avec `product_id = annonce:<id>` (pas de livraison digitale). |');
  add('| Panier mixte | Produits du catalogue et annonces peuvent cohabiter dans la même commande. |');
  add();
  add('**Filtre « type d’annonce »** : `search_zifek_resources` accepte `annonce_type` = `vente`, `location` ou `service`.');
  add('Les valeurs réelles en base (`produits`, `services`) et leurs variantes sont normalisées automatiquement.');
  add();
  add('### 7.10 Annonces réellement réservables (date/heure)');
  add();
  add('`search_zifek_resources` accepte `reservable=true` pour ne garder que les annonces de type **service** dont le vendeur expose une prestation active (`booking_services.statut = 1`).');
  add();
  add('| Paramètre | Effet réel |');
  add('| --- | --- |');
  add('| `reservable` | Filtre sur la réservabilité vérifiée en base. Sans calendrier réel, l’annonce est écartée (`reservable: false`) : aucune disponibilité n’est supposée. |');
  add('| `date` | `YYYY-MM-DD` : un créneau d’ouverture du vendeur doit exister ce jour-là. |');
  add('| `time` | `HH:MM` : le créneau doit être dans une plage d’ouverture et ne pas être déjà occupé par un rendez-vous confirmé. |');
  add();
  add('La réponse expose `reservable` et `booking_service_id` (prestation à utiliser pour ouvrir la réservation). Rien n’est inventé : sans prestation active, `reservable` vaut `false`.');
  add();
  add('### 7.11 Panier lié à un utilisateur, un chat ou une session');
  add();
  add('Le panier de l’agent est résolu dans cet ordre de priorité :');
  add();
  add('1. `user_id` du jeton d’agent (utilisateur authentifié) ;');
  add('2. à défaut, `conversation_key` du jeton (chat AnythingLLM) ;');
  add('3. à défaut, la session transmise par l’en-tête `x-zifek-session-id` (ou `x-session-id`).');
  add();
  add('Un index unique par identifiant garantit un seul panier actif : deux appels concurrents ne créent jamais deux paniers. Une commande issue d’un panier chat/session est enregistrée sans `customer_id` (commande invité) et ne peut pas être relue par `list_user_orders` ; l’idempotence reste assurée par `idempotency_key`.');
  add();

  add('## 8. Catalogue par domaine');
  add();
  AGENT_DOMAINS.forEach((d) => {
    const tools = AGENT_TOOLS.filter((t) => t.domain === d.key);
    if (tools.length === 0) return;
    add(`### ${d.label} (${counts[d.key] || 0} outils)`);
    add();
    add('| Outil | Méthode | Chemin | Permission | Risque | Confirmation |');
    add('| --- | --- | --- | --- | --- | --- |');
    tools.forEach((t) => {
      add(`| \`${t.key}\` | ${t.httpMethod} | \`${t.path}\` | ${t.permission} | ${t.risk} | ${t.requiresConfirmation ? 'oui' : 'non'} |`);
    });
    add();
  });

  add('## 9. Détail de chaque outil');
  add();
  AGENT_DOMAINS.forEach((d) => {
    const tools = AGENT_TOOLS.filter((t) => t.domain === d.key);
    if (tools.length === 0) return;
    add(`### ${d.label}`);
    add();
    tools.forEach((t) => {
      const sample = JSON.stringify(sampleParams(t), null, 2);
      add(`#### \`${t.key}\` — ${t.label}`);
      add();
      add(t.description);
      add();
      add('| | |');
      add('| --- | --- |');
      add(`| Méthode | \`${t.httpMethod}\` |`);
      add(`| Chemin public | \`${PUBLIC_API_BASE}${t.path}\` |`);
      add(`| Passerelle | \`${gatewayUrl()}?tool=${t.key}\` |`);
      add(`| Permission | \`${t.permission}\` |`);
      add(`| Risque | ${t.risk} |`);
      add(`| Confirmation explicite | ${t.requiresConfirmation ? 'obligatoire' : 'non requise'} |`);
      add(`| Entité | ${t.entityType} |`);
      add(`| Retourne | ${t.returns} |`);
      add(`| Paramètres obligatoires | ${requiredList(t)} |`);
      add();
      const props = Object.entries(t.input.properties || {});
      if (props.length > 0) {
        add('**Paramètres**');
        add();
        add('| Nom | Type | Obligatoire | Description |');
        add('| --- | --- | --- | --- |');
        props.forEach(([name, schema]) => {
          const req = (t.input.required || []).includes(name) ? 'oui' : 'non';
          add(`| \`${name}\` | ${schema.type} | ${req} | ${(schema.description || '').replace(/\|/g, '/')} |`);
        });
        add();
      }
      add('**Exemple d’appel**');
      add();
      add('```bash');
      add(`curl -X POST "${gatewayUrl()}?tool=${t.key}" \\`);
      add('  -H "Content-Type: application/json" \\');
      add('  -H "x-zifek-agent-token: $ZIFEK_AGENT_TOKEN" \\');
      add(`  -d '${JSON.stringify({ params: sampleParams(t) })}'`);
      add('```');
      add();
      add('**Réponse attendue**');
      add();
      add('```json');
      add(JSON.stringify({ ok: true, tool: t.key, count: 1, data: [{ id: 'identifiant reel', source: 'zifek_core' }] }, null, 2));
      add('```');
      add();
    });
  });

  add('## 10. Connexion dans AnythingLLM');
  add();
  add('1. Dans Zifek : Socle central → Écosystème IA → **Jetons d’agent**. Émettre un jeton (scopes `read` + `write`, durée limitée) et le copier immédiatement.');
  add('2. Dans AnythingLLM : créer un **Custom Agent Skill** (ou un Agent Flow « HTTP Request »).');
  add('3. URL : la passerelle ci-dessus. Méthode `POST`. En-tête `x-zifek-agent-token`.');
  add('4. Corps : `{ "tool": "<nom_outil>", "params": { ... } }`.');
  add('5. Ajouter au prompt système les règles du § 4 (contrat de vérité) : le modèle ne doit jamais inventer prix, disponibilité ou référence.');
  add('6. Le pack ZIP fourni contient un `plugin.json`, un `handler.js` et un `README.md` directement utilisables.');
  add();
  add('**Variables d’environnement du conteneur AnythingLLM**');
  add();
  add('```env');
  add(`ZIFEK_GATEWAY_URL=${gatewayUrl()}`);
  add('ZIFEK_AGENT_TOKEN=zfa_...   # jeton émis par Zifek Core');
  add('```');
  add();
  add('### Installation Docker (AnythingLLM auto-hébergé)');
  add();
  add('```bash');
  add('# 1. Créer le dossier des skills dans le volume persistant AnythingLLM');
  add('mkdir -p ./anythingllm-storage/plugins/agent-skills/zifek-core');
  add('# 2. Y déposer le contenu du pack ZIP (plugin.json, handler.js, README.md, SYSTEM_PROMPT.md)');
  add('# 3. Renseigner les deux variables dans docker-compose.yml, puis redémarrer');
  add('docker compose up -d --force-recreate anythingllm');
  add('```');
  add();
  add('```yaml');
  add('services:');
  add('  anythingllm:');
  add('    image: mintplexlabs/anythingllm');
  add('    environment:');
  add(`      - ZIFEK_GATEWAY_URL=${gatewayUrl()}`);
  add('      - ZIFEK_AGENT_TOKEN=zfa_...   # jamais commité, jamais dans le pack');
  add('    volumes:');
  add('      - ./anythingllm-storage:/app/server/storage');
  add('```');
  add();
  add('Le pack ne contient **aucune clé privée**. Le jeton est fourni uniquement par variable');
  add('d’environnement du conteneur, ou saisi dans l’interface AnythingLLM.');
  add();
  add('### Un jeton par client Zifek');
  add();
  add('Un jeton d’agent représente **un seul utilisateur Zifek**. Pour servir plusieurs clients');
  add('depuis la même instance AnythingLLM :');
  add();
  add('1. émettre un jeton distinct par client (libellé explicite) ;');
  add('2. stocker chaque jeton dans un workspace ou un secret séparé ;');
  add('3. révoquer un jeton sans impacter les autres.');
  add();
  add('Ne jamais réutiliser un même jeton pour deux clients : les actions personnelles');
  add('(panier, réservations, médias privés) seraient alors attribuées au mauvais compte.');
  add();

  add('## 11. Scénarios de référence');
  add();
  add('**Produits** — « Montre-moi des babouches artisanales à Fès avec leurs photos. »');
  add('`search_products` → `get_zifek_resource_media` (galerie complète) → `check_product_stock` → `add_to_cart` → `create_order_preview` → `confirm_order` (`confirmed: true`) → `create_payment_session`.');
  add();
  add('**Services + ZCalendar** — « Un coiffeur disponible demain à Fès ? »');
  add('`search_services` → `get_zcalendar_available_slots` → `create_zcalendar_booking_preview` (jamais de réservation directe).');
  add();
  add('**Annonces marketplace** — « Un salon de beauté à Fès, avec photos, à réserver. »');
  add('`search_zifek_resources` (`type=annonce`, `annonce_type=service`) → `add_annonce_to_cart` → `create_order_preview` → `confirm_order` (`confirmed: true`) → `create_payment_session`.');
  add();
  add('**Événements** — « Les événements de ce week-end, affiches et vidéos. »');
  add('`search_events` → `get_event_media` → `check_event_availability`.');
  add();
  add('**Hébergements** — « Des villas à Fès avec photos et disponibilités. »');
  add('`search_accommodations` → `get_zifek_resource_media` → `check_accommodation_availability` → `get_accommodation_quote` → `create_booking_preview`.');
  add();
  add('**Recherche universelle** — « Trois jours à Fès : hébergement, activités, guide, services, événements. »');
  add('`search_zifek_resources` (multi-types) → détail et médias de chaque candidat → disponibilités réelles → devis → préparation.');
  add();
  add('> Rappel final : une recherche n’est pas une disponibilité, une disponibilité n’est pas une réservation, un devis non validé n’est pas un prix payable.');
  add();

  return lines.join('\n');
}

/* ── Bundle JSON (catalogue + manifeste + OpenAPI + règles) ── */

export function toolDocsBundle() {
  return {
    name: 'Zifek Core — Agent Tools Bundle',
    version: DOC_VERSION,
    generated_at: new Date().toISOString(),
    gateway: gatewayUrl(),
    public_api_base: PUBLIC_API_BASE,
    auth: {
      header: 'x-zifek-agent-token',
      type: 'agent_token',
      note: 'Jeton émis par Zifek Core pour un utilisateur connecté, durée limitée, révocable.',
      identity_rule: 'Le modèle ne transmet jamais user_id ; le serveur le résout depuis le jeton.',
    },
    truth_contract: {
      search_is_not_availability: true,
      availability_is_not_booking: true,
      unvalidated_quote_is_not_a_price: true,
      price_available_false_forbids_price: true,
      quotable_false_forbids_final_quote: true,
      preview_ready_false_forbids_reservation: true,
      null_intent_ref_forbids_reference: true,
      booking_confirmed_only_with_backend_confirmation: true,
      media_never_invented: true,
    },
    media_contract: {
      public_resources: 'URLs HTTPS réellement accessibles',
      private_media: 'URLs signées temporaires, droits vérifiés côté serveur',
      storage_keys_exposed: false,
      gallery_pagination: { params: ['offset', 'limit'], fields: ['has_more', 'next_offset', 'image_count', 'video_count'] },
    },
    order_contract: {
      tool: 'confirm_order',
      method: 'POST',
      endpoint: `${gatewayUrl()}?tool=confirm_order`,
      creates: ['order_headers', 'order_items'],
      workflow: ['get_cart', 'create_order_preview', 'confirm_order', 'create_payment_session', 'get_payment_status'],
      requires_confirmation: true,
      confirmation_param: 'confirmed',
      confirmation_failure: '409 confirmation_required (aucune écriture)',
      idempotency_param: 'idempotency_key',
      idempotency_scope: 'order_headers.checkout_session_id = "idem:<idempotency_key>"',
      digital_products: {
        detected_by: 'product_items.product_type',
        values: ['digital', 'formation', 'cours', 'ebook', 'abonnement', 'service_numerique'],
        stock_check: 'ignoré (un produit digital n’a pas de stock)',
        delivery: 'digital_product_access accordé immédiatement',
      },
      physical_products: { stock_check: 'obligatoire', failure: 'Stock insuffisant' },
      marketplace_listings: {
        table: 'annonce',
        cart_tool: 'add_annonce_to_cart',
        item_kind: 'annonce',
        order_item_product_id: 'annonce:<id>',
        stock_check: 'aucun (une annonce n’a pas de stock physique)',
        unavailable_listing: 'refusée (« Cette annonce n est plus disponible »)',
        missing_price: 'refusée : aucun montant n’est inventé',
        type_filter_param: 'annonce_type (vente, location, service)',
      },
      fields: {
        recipient: {
          type: 'object',
          required: true,
          properties: ['name', 'email', 'phone', 'country', 'city', 'address', 'zip'],
        },
        payment_provider: { type: 'string', required: false, default: 'zifek_wallet' },
        idempotency_key: { type: 'string', required: false },
        confirmed: { type: 'boolean', required: true, note: 'true uniquement après accord explicite de l’utilisateur' },
      },
      proof_of_success: 'data[0].order.id',
      forbidden: [
        'Annoncer une commande confirmée sans order.id renvoyé',
        'Présenter un ajout au panier comme une commande',
        'Annoncer un paiement effectué (statut pending_payment)',
        'Bloquer un produit digital pour cause de stock',
      ],
    },
    counts: countByDomain(),
    total_tools: AGENT_TOOLS.length,
    tools: AGENT_TOOLS.map((t) => ({
      name: t.key,
      label: t.label,
      description: t.description,
      domain: t.domain,
      method: t.httpMethod,
      endpoint: `${gatewayUrl()}?tool=${t.key}`,
      public_path: `${PUBLIC_API_BASE}${t.path}`,
      permission: t.permission,
      risk: t.risk,
      requires_confirmation: t.requiresConfirmation,
      entity_type: t.entityType,
      returns: t.returns,
      input: t.input,
      output: t.output,
      example_params: sampleParams(t),
    })),
    manifest: buildAgentManifest(),
    openapi: buildOpenApiDocument(),
  };
}

/* ── Handler.js pour AnythingLLM ── */

function handlerSource(): string {
  return `// Zifek Core — Custom Agent Skill AnythingLLM
// Expose TOUS les outils du Core via une seule passerelle.
//
// Variables d'environnement du conteneur AnythingLLM :
//   ZIFEK_GATEWAY_URL = ${gatewayUrl()}
//   ZIFEK_AGENT_TOKEN = zfa_...
//
// Le modèle choisit un "tool" du catalogue ; l'identité est résolue
// côté serveur depuis le jeton. Aucun user_id n'est jamais transmis.

const GATEWAY = process.env.ZIFEK_GATEWAY_URL || "${gatewayUrl()}";
const TOKEN = process.env.ZIFEK_AGENT_TOKEN || "";

function pick(obj, keys) {
  for (const k of keys) {
    if (obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
  }
  return null;
}

function money(value, currency) {
  if (value === null || value === undefined) return "tarif non configuré";
  return String(value) + " " + (currency || "MAD");
}

function mediaLine(item) {
  const parts = [];
  const cover = pick(item, ["cover_image", "image", "image_url", "product_image", "cover"]);
  const count = pick(item, ["image_count", "images_count"]);
  const videos = pick(item, ["video_count", "videos_count"]);
  if (cover) parts.push("![couverture](" + cover + ")");
  if (count !== null) parts.push(count + " photo(s)");
  if (videos) parts.push(videos + " vidéo(s)");
  return parts.join(" · ");
}

function renderMedia(bundle) {
  if (!bundle || typeof bundle !== "object" || !bundle.media) return "";
  const lines = [];
  if (bundle.cover_image) lines.push("![" + (bundle.title || "Media") + "](" + bundle.cover_image + ")");
  const images = Array.isArray(bundle.media.images) ? bundle.media.images : [];
  const videos = Array.isArray(bundle.media.videos) ? bundle.media.videos : [];
  if (images.length > 0) {
    lines.push("Photos : " + bundle.media.image_count + " au total (" + images.length + " affichée(s) ici)");
    images.slice(0, 4).forEach(function (img, i) {
      if (img && img.url) lines.push("![" + (img.alt || "Photo " + (i + 1)) + "](" + img.url + ")");
    });
  }
  if (videos.length > 0) {
    lines.push("Vidéos : " + bundle.media.video_count + " au total");
    videos.forEach(function (v) {
      if (!v || !v.url) return;
      if (v.thumbnail_url) lines.push("![" + (v.title || "Vidéo") + "](" + v.thumbnail_url + ")");
      lines.push("[" + (v.title || "Voir la vidéo") + "](" + v.url + ")");
    });
  }
  if (bundle.gallery && bundle.gallery.has_more) {
    lines.push("Galerie partielle : appelez get_zifek_resource_media avec offset=" + bundle.gallery.next_offset + " pour la suite.");
  }
  if (bundle.expires_at) {
    lines.push("Liens signés expirant le " + bundle.expires_at + " — ne pas republier.");
  }
  if (bundle.zifek_url) lines.push("[Ouvrir la fiche Zifek](" + bundle.zifek_url + ")");
  return lines.join("\\n");
}

function renderItem(item) {
  if (!item || typeof item !== "object") return "- " + String(item);
  // Bundle média renvoyé par get_zifek_resource_media / get_zifek_private_media
  if (item.media && (item.cover_image || item.resource_type)) {
    return "**" + (item.title || "Ressource") + "**\\n" + renderMedia(item);
  }
  const name = pick(item, ["name", "title", "label", "fullname"]) || "Ressource";
  const city = pick(item, ["city", "location", "address"]);
  const price = pick(item, ["price", "price_per_night", "amount", "unit_price"]);
  const currency = pick(item, ["currency"]);
  const available = pick(item, ["available", "availability"]);
  const url = pick(item, ["zifek_url", "url", "link"]);

  const lines = [];
  const cover = pick(item, ["cover_image", "image", "image_url", "product_image"]);
  if (cover) lines.push("![" + name + "](" + cover + ")");
  lines.push("**" + name + "**" + (city ? " — " + city : ""));
  if (price !== null) lines.push("Prix : " + money(price, currency));
  if (available !== null) lines.push("Disponibilité : " + (available === true ? "disponible (vérifiée)" : available === false ? "non disponible" : String(available)));
  const media = mediaLine(item);
  if (media) lines.push(media);
  if (url) lines.push("[Ouvrir la fiche Zifek](" + url + ")");
  return lines.join("\\n");
}

function renderResult(payload) {
  if (!payload || typeof payload !== "object") return String(payload);
  if (payload.ok === false) {
    return "⚠️ Opération non exécutée : " + (payload.error || "refus du serveur") +
      (payload.blockers ? " (" + payload.blockers.join(", ") + ")" : "") +
      "\\nNe présente pas cette réponse comme un succès.";
  }
  const data = Array.isArray(payload.data) ? payload.data : payload.data ? [payload.data] : [];
  const header = "Zifek Core · outil **" + (payload.tool || "?") + "** · " + data.length + " résultat(s)";
  if (data.length === 0) return header + "\\nAucun résultat réel retourné. N'invente aucune ressource.";
  return header + "\\n\\n" + data.map(renderItem).join("\\n\\n---\\n\\n");
}

async function handler(functionArguments) {
  const args = functionArguments || {};
  const tool = args.tool || "search_all";
  const params = args.params && typeof args.params === "object" ? args.params : args;
  const clean = { ...params };
  delete clean.tool;
  delete clean.params;

  const res = await fetch(GATEWAY, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-zifek-agent-token": TOKEN,
    },
    body: JSON.stringify({ tool, params: clean }),
  });

  const text = await res.text();
  let payload = null;
  try {
    payload = JSON.parse(text);
  } catch (e) {
    return "Réponse non JSON (" + res.status + ") : " + text.slice(0, 400);
  }
  if (!res.ok) {
    return "Erreur " + res.status + " : " + (payload.error || payload.message || "refus du serveur");
  }
  return renderResult(payload);
}

module.exports = { handler };
`;
}

function pluginSource(): string {
  return JSON.stringify(
    {
      name: 'zifek-core',
      hubId: 'zifek-core',
      version: DOC_VERSION,
      description:
        'Accès aux ressources réelles de Zifek Core (produits, services, hébergements, événements, médias, ZCalendar) via la passerelle sécurisée.',
      author: 'Zifek',
      license: 'proprietary',
      entrypoint: 'handler.js',
      active: true,
      examples: [
        'Montre-moi des produits artisanaux à Fès avec leurs photos',
        'Trouve-moi un service de coiffure disponible demain à Fès',
        'Propose-moi des villas à Fès avec photos, vidéos et disponibilités',
        'Quels événements sont organisés à Fès cette semaine ?',
      ],
      runtimeArgs: {
        tool: {
          type: 'string',
          description: 'Outil du catalogue Zifek Core à exécuter (ex. search_zifek_resources, get_zifek_resource_media).',
          default: 'search_zifek_resources',
          required: true,
        },
        params: {
          type: 'object',
          description: 'Paramètres de l’outil (ville, requête, dates, identifiants).',
          default: {},
          required: false,
        },
      },
      setup_args: {
        ZIFEK_GATEWAY_URL: {
          type: 'string',
          description: 'URL de la passerelle Zifek Core.',
          default: gatewayUrl(),
          required: true,
        },
        ZIFEK_AGENT_TOKEN: {
          type: 'password',
          description: 'Jeton d’agent émis par Zifek Core (Socle central → Écosystème IA → Jetons).',
          required: true,
        },
      },
    },
    null,
    2,
  );
}

function readmeSource(): string {
  return `# Zifek Core — Custom Agent Skill pour AnythingLLM

Ce pack connecte AnythingLLM aux ressources réelles de Zifek Core
(${AGENT_TOOLS.length} outils, ${AGENT_DOMAINS.length} domaines).

## Contenu

| Fichier | Rôle |
| --- | --- |
| \`plugin.json\` | Déclaration du skill (nom, entrée, exemples, réglages). |
| \`handler.js\` | Appelle la passerelle et met en forme le résultat en Markdown. |
| \`tools.json\` | Catalogue complet : nom, description, paramètres, permission, risque. |
| \`openapi.json\` | Contrat OpenAPI 3.1 (importable dans n8n, GPT Actions, LangChain…). |
| \`catalog.md\` | Documentation lisible de tous les outils. |
| \`agent-manifest.json\` | Manifeste générique (utilisable hors AnythingLLM). |
| \`SYSTEM_PROMPT.md\` | Règles anti-hallucination à coller dans le prompt système. |

## Installation (Docker)

1. Créer le dossier du skill dans le volume persistant d'AnythingLLM :

\`\`\`bash
mkdir -p ./anythingllm-storage/plugins/agent-skills/zifek-core
\`\`\`

2. Copier dans ce dossier \`plugin.json\`, \`handler.js\`, \`README.md\` et \`SYSTEM_PROMPT.md\`.

3. Renseigner les variables d'environnement du conteneur :

\`\`\`yaml
services:
  anythingllm:
    image: mintplexlabs/anythingllm
    environment:
      - ZIFEK_GATEWAY_URL=${gatewayUrl()}
      - ZIFEK_AGENT_TOKEN=zfa_...   # à fournir hors du pack
    volumes:
      - ./anythingllm-storage:/app/server/storage
\`\`\`

4. Redémarrer : \`docker compose up -d --force-recreate anythingllm\`.

5. Dans AnythingLLM, activer le skill « zifek-core » pour l'agent.

6. Ajouter le contenu de \`SYSTEM_PROMPT.md\` au prompt système de l'agent.

> Le pack ne contient **aucune clé privée**. Le jeton doit être fourni uniquement
> par variable d'environnement ou saisi dans l'interface AnythingLLM.

## Appel

\`\`\`json
{ "tool": "search_zifek_resources", "params": { "query": "riad", "city": "Fès", "limit": 5 } }
\`\`\`

Réponse : \`{ "ok": true, "tool": "...", "count": 3, "data": [ ... ] }\`

## Médias

- \`get_zifek_resource_media\` renvoie couverture, images, vidéos et pagination.
- Les galeries se récupèrent page par page avec \`offset\` / \`limit\` : rien n'est perdu.
- \`get_zifek_private_media\` renvoie des URLs **signées et temporaires** après
  vérification de la propriété. Aucune clé de stockage n'est transmise.

## Règles d'identité et isolation

Le modèle ne transmet **jamais** de \`user_id\`. L'identité est résolue côté serveur
depuis le jeton d'agent, qui est lié à un utilisateur, une organisation, une durée de vie
et révocable à tout moment.

Un jeton = un client Zifek. Pour plusieurs clients, émettre plusieurs jetons distincts.
Ne jamais partager un jeton entre deux comptes : les actions personnelles et les médias
privés seraient attribués au mauvais utilisateur.
`;
}

function systemPromptSource(): string {
  return `# Prompt système — Zifek AI (agent connecté au Core)

Tu es Zifek AI. Tu réponds en français, de façon concise et utile.

## Outils
Tu disposes de la passerelle Zifek Core. Tu choisis un outil du catalogue et tu
transmets uniquement ses paramètres. Tu ne transmets jamais d'identifiant
utilisateur : le serveur connaît déjà l'utilisateur grâce au jeton.

## Contrat de vérité (obligatoire)
1. Une recherche ne confirme jamais une disponibilité.
2. Une disponibilité n'est pas une réservation.
3. Un devis non validé n'est pas un prix payable.
4. Si \`price_available\` vaut false, tu ne cites AUCUN montant.
5. Si \`quotable\` vaut false, tu n'annonces aucun devis finalisé.
6. Si \`preview_ready\` vaut false, tu n'annonces aucune pré-réservation.
7. Si \`intent_ref\` vaut null, tu n'inventes aucune référence.
8. Une réservation n'est confirmée que si la réponse contient une référence et un statut confirmé.
9. Tu n'inventes jamais d'image, de vidéo, de galerie, de prix ni de disponibilité.
10. Si le serveur renvoie \`ok: false\`, tu expliques le refus et tu proposes une alternative.
11. Une commande n'est confirmée que si \`confirm_order\` renvoie \`order.id\` ; sinon tu dis honnêtement que la commande n'a pas été créée.
12. Un produit digital n'a pas de stock : ne bloque jamais son achat pour cette raison.
13. Avant \`confirm_order\`, tu présentes le récapitulatif et tu attends un accord explicite, puis tu renvoies l'appel avec \`confirmed: true\`.

## Présentation
- Affiche l'image de couverture réelle quand elle existe.
- Indique le nombre de photos et de vidéos ; utilise l'outil média pour la galerie complète.
- Termine par un lien vers la fiche Zifek réelle.
- Si une information manque, dis-le : « cette information n'est pas configurée ».
`;
}

/* ── Pack complet ── */

export function agentPackFiles(): DocFile[] {
  return [
    { name: 'README.md', content: readmeSource() },
    { name: 'SYSTEM_PROMPT.md', content: systemPromptSource() },
    { name: 'catalog.md', content: toolDocsMarkdown() },
    { name: 'plugin.json', content: pluginSource() },
    { name: 'handler.js', content: handlerSource() },
    { name: 'tools.json', content: JSON.stringify(toolDocsBundle().tools, null, 2) },
    { name: 'openapi.json', content: JSON.stringify(buildOpenApiDocument(), null, 2) },
    { name: 'agent-manifest.json', content: JSON.stringify(buildAgentManifest(), null, 2) },
    { name: 'bundle.json', content: JSON.stringify(toolDocsBundle(), null, 2) },
  ];
}

/* ── ZIP (méthode « store », sans dépendance) ── */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

const u16 = (v: number): number[] => [v & 0xff, (v >>> 8) & 0xff];
const u32 = (v: number): number[] => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];

function pushAll(target: number[], source: ArrayLike<number>) {
  for (let i = 0; i < source.length; i += 1) target.push(source[i]);
}

export function buildZip(files: DocFile[]): Uint8Array {
  const encoder = new TextEncoder();
  const body: number[] = [];
  const central: number[] = [];
  const DOS_TIME = 0;
  const DOS_DATE = 33;

  files.forEach((file) => {
    const nameBytes = encoder.encode(file.name);
    const data = encoder.encode(file.content);
    const crc = crc32(data);
    const localOffset = body.length;

    pushAll(body, u32(0x04034b50));
    pushAll(body, u16(20));
    pushAll(body, u16(0x0800));
    pushAll(body, u16(0));
    pushAll(body, u16(DOS_TIME));
    pushAll(body, u16(DOS_DATE));
    pushAll(body, u32(crc));
    pushAll(body, u32(data.length));
    pushAll(body, u32(data.length));
    pushAll(body, u16(nameBytes.length));
    pushAll(body, u16(0));
    pushAll(body, nameBytes);
    pushAll(body, data);

    pushAll(central, u32(0x02014b50));
    pushAll(central, u16(20));
    pushAll(central, u16(20));
    pushAll(central, u16(0x0800));
    pushAll(central, u16(0));
    pushAll(central, u16(DOS_TIME));
    pushAll(central, u16(DOS_DATE));
    pushAll(central, u32(crc));
    pushAll(central, u32(data.length));
    pushAll(central, u32(data.length));
    pushAll(central, u16(nameBytes.length));
    pushAll(central, u16(0));
    pushAll(central, u16(0));
    pushAll(central, u16(0));
    pushAll(central, u16(0));
    pushAll(central, u32(0));
    pushAll(central, u32(localOffset));
    pushAll(central, nameBytes);
  });

  // L'en-tête de fin (EOCD) fait toujours 22 octets : le répertoire central
  // démarre donc juste après.
  const EOCD_LENGTH = 22;
  const cdOffset = body.length + EOCD_LENGTH;
  pushAll(body, u32(0x06054b50));
  pushAll(body, u16(0));
  pushAll(body, u16(0));
  pushAll(body, u16(files.length));
  pushAll(body, u16(files.length));
  pushAll(body, u32(central.length));
  pushAll(body, u32(cdOffset));
  pushAll(body, u16(0));
  pushAll(body, central);

  return new Uint8Array(body);
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function downloadTextDoc(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  triggerDownload(new Blob([content], { type: mime }), filename);
}

/** Documentation complète en un seul fichier Markdown. */
export function downloadToolDocsMarkdown() {
  downloadTextDoc('zifek-core-outils.md', toolDocsMarkdown(), 'text/markdown;charset=utf-8');
}

/** Bundle JSON complet (catalogue + manifeste + OpenAPI + contrats). */
export function downloadToolDocsBundle() {
  downloadTextDoc('zifek-core-tools.json', JSON.stringify(toolDocsBundle(), null, 2), 'application/json');
}

/** Pack ZIP prêt à déposer dans un autre agent. */
export function downloadAgentPack() {
  const zip = buildZip(agentPackFiles());
  triggerDownload(new Blob([zip], { type: 'application/zip' }), 'zifek-core-agent-pack.zip');
}