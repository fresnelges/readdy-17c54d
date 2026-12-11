import { supabase } from '@/lib/supabase';
import { EXTRA_AGENT_TOOLS } from '@/lib/coreAgentCatalogExtra';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — CATALOGUE CENTRAL DES OUTILS IA
// Une seule source de vérité : chaque outil exposé à Zifek AI /
// AnythingLLM est décrit ici (nom, description destinée au modèle,
// méthode HTTP, endpoint, schéma d'entrée, schéma de sortie,
// permission requise, niveau de risque, confirmation obligatoire).
//
// Le catalogue est synchronisé vers core_ai_tools (table lue par la
// passerelle serveur et par la génération OpenAPI).
// ─────────────────────────────────────────────────────────────

export type AgentToolDomain =
  | 'search'
  | 'accommodation'
  | 'restaurant'
  | 'guide'
  | 'service'
  | 'product'
  | 'cart'
  | 'order'
  | 'event'
  | 'transport'
  | 'booking'
  | 'trip'
  | 'media'
  | 'calendar'
  | 'backoffice';

export type RiskLevel = 'low' | 'medium' | 'high';
export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface JsonSchema {
  type: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  description?: string;
  items?: JsonSchema;
  enum?: string[];
}

export interface AgentToolDef {
  key: string;
  label: string;
  description: string;
  domain: AgentToolDomain;
  httpMethod: HttpMethod;
  path: string;
  permission: string;
  risk: RiskLevel;
  requiresConfirmation: boolean;
  entityType: string;
  returns: string;
  input: JsonSchema;
  output: JsonSchema;
}

export const AGENT_DOMAINS: { key: AgentToolDomain; label: string; icon: string }[] = [
  { key: 'search', label: 'Recherche', icon: 'ri-search-line' },
  { key: 'accommodation', label: 'Hébergement', icon: 'ri-hotel-line' },
  { key: 'restaurant', label: 'Restauration', icon: 'ri-restaurant-2-line' },
  { key: 'guide', label: 'Guides & activités', icon: 'ri-map-2-line' },
  { key: 'service', label: 'Services', icon: 'ri-service-line' },
  { key: 'product', label: 'Produits', icon: 'ri-shopping-bag-3-line' },
  { key: 'cart', label: 'Panier', icon: 'ri-shopping-cart-2-line' },
  { key: 'order', label: 'Commandes', icon: 'ri-file-list-3-line' },
  { key: 'event', label: 'Événements', icon: 'ri-calendar-event-line' },
  { key: 'transport', label: 'Transport', icon: 'ri-taxi-line' },
  { key: 'booking', label: 'Réservations (unifié)', icon: 'ri-calendar-check-line' },
  { key: 'trip', label: 'Séjours multiples', icon: 'ri-route-line' },
  { key: 'media', label: 'Médias & tarifs', icon: 'ri-image-2-line' },
  { key: 'calendar', label: 'ZCalendar (disponibilités)', icon: 'ri-calendar-schedule-line' },
  { key: 'backoffice', label: 'Espace professionnel', icon: 'ri-store-2-line' },
];

export function domainMeta(domain: AgentToolDomain | string | null | undefined) {
  return (
    AGENT_DOMAINS.find((d) => d.key === domain) || {
      key: 'search' as AgentToolDomain,
      label: 'Autre',
      icon: 'ri-apps-2-line',
    }
  );
}

/* ── Schémas réutilisables ── */

const s = (type: string, description: string, extra?: Partial<JsonSchema>): JsonSchema => ({ type, description, ...extra });

const LIST_OUTPUT: JsonSchema = {
  type: 'object',
  description: 'Résultat normalisé du Core',
  properties: {
    ok: s('boolean', 'Appel accepté'),
    count: s('integer', 'Nombre de résultats'),
    data: { type: 'array', description: 'Résultats', items: { type: 'object' } },
  },
};

const OBJECT_OUTPUT: JsonSchema = {
  type: 'object',
  description: 'Résultat normalisé du Core',
  properties: {
    ok: s('boolean', 'Appel accepté'),
    data: { type: 'object', description: 'Objet détaillé' },
  },
};

const MUTATION_OUTPUT: JsonSchema = {
  type: 'object',
  description: 'Résultat normalisé d’une action Core',
  properties: {
    ok: s('boolean', 'Action acceptée'),
    status: s('string', 'Statut de l’action (success, duplicate, failed, cancelled…)'),
    intent_ref: s('string', 'Référence Core de l’opération'),
    booking_ref: s('string', 'Référence de la réservation confirmée'),
    confirmation_required: s('boolean', 'Une confirmation utilisateur est nécessaire'),
  },
};

interface Draft {
  key: string;
  label: string;
  desc: string;
  domain: AgentToolDomain;
  method?: HttpMethod;
  path: string;
  permission?: string;
  risk?: RiskLevel;
  confirm?: boolean;
  entity: string;
  returns: string;
  input?: Record<string, string>;
  required?: string[];
  output?: JsonSchema;
}

function build(d: Draft): AgentToolDef {
  const props: Record<string, JsonSchema> = {};
  Object.entries(d.input || {}).forEach(([k, v]) => {
    const [type, desc] = v.split('|');
    props[k] = s(type || 'string', desc || k);
  });
  return {
    key: d.key,
    label: d.label,
    description: d.desc,
    domain: d.domain,
    httpMethod: d.method || 'GET',
    path: `/api/v1${d.path}`,
    permission: d.permission || 'search.read',
    risk: d.risk || 'low',
    requiresConfirmation: d.confirm ?? false,
    entityType: d.entity,
    returns: d.returns,
    input: { type: 'object', properties: props, required: d.required || [] },
    output: d.output || LIST_OUTPUT,
  };
}

const DATE = 'string|Date (AAAA-MM-JJ)';
const CITY = 'string|Ville';
const Q = 'string|Mots-clés de recherche';

const DRAFTS: Draft[] = [
  // ── Recherche ──
  { key: 'search_all', label: 'Recherche universelle', desc: 'Recherche dans toutes les ressources publiques de Zifek (commerces, produits, services, hébergements, restaurants, guides, événements).', domain: 'search', path: '/search', entity: 'all', returns: 'Résultats groupés par type', input: { q: Q, city: CITY, category: 'string|Catégorie', type: 'string|Type de ressource', limit: 'integer|Nombre maximum de résultats' }, required: ['q'] },
  { key: 'search_businesses', label: 'Rechercher des commerces', desc: 'Recherche les commerces et établissements Zifek par nom, ville, catégorie ou type de commerce.', domain: 'search', path: '/search/businesses', entity: 'business', returns: 'Liste de commerces', input: { q: Q, city: CITY, category: 'string|Catégorie', business_type: 'string|Type de commerce', limit: 'integer|Limite' } },
  { key: 'get_business_details', label: 'Détails d’un commerce', desc: 'Renvoie la fiche complète d’un commerce : description, adresse, contact, horaires, produits et services.', domain: 'search', path: '/businesses/{business_id}', entity: 'business', returns: 'Fiche commerce', input: { business_id: 'integer|Identifiant du commerce' }, required: ['business_id'], output: OBJECT_OUTPUT },
  { key: 'search_products', label: 'Rechercher des produits', desc: 'Recherche les produits réellement publiés, avec prix, stock, variantes et commerce propriétaire.', domain: 'search', path: '/search/products', entity: 'product', returns: 'Liste de produits', input: { q: Q, city: CITY, category: 'string|Catégorie', max_price: 'number|Prix maximum', min_price: 'number|Prix minimum', in_stock: 'boolean|Uniquement en stock', limit: 'integer|Limite' } },
  { key: 'search_services', label: 'Rechercher des services', desc: 'Recherche les services proposés par les professionnels Zifek (avec prix et prestataire).', domain: 'search', path: '/search/services', entity: 'service', returns: 'Liste de services', input: { q: Q, city: CITY, category: 'string|Catégorie', max_price: 'number|Prix maximum', limit: 'integer|Limite' } },
  { key: 'search_accommodations', label: 'Rechercher des hébergements', desc: 'Recherche les hébergements publiés (hôtels, riads, maisons d’hôtes, appartements, villas) avec ville, capacité et prix.', domain: 'search', path: '/search/accommodations', entity: 'accommodation', returns: 'Liste d’hébergements', input: { q: Q, city: CITY, check_in: DATE, check_out: DATE, guests: 'integer|Nombre de personnes', max_price: 'number|Prix maximum par nuit', type: 'string|Type d’hébergement', limit: 'integer|Limite' } },
  { key: 'search_restaurants', label: 'Rechercher des restaurants', desc: 'Recherche les restaurants Zifek par cuisine, ville et budget.', domain: 'search', path: '/search/restaurants', entity: 'restaurant', returns: 'Liste de restaurants', input: { q: Q, city: CITY, cuisine: 'string|Type de cuisine', max_price: 'number|Budget maximum', limit: 'integer|Limite' } },
  { key: 'search_tour_guides', label: 'Rechercher des guides', desc: 'Recherche les guides touristiques par destination, langue et disponibilité déclarée.', domain: 'search', path: '/search/guides', entity: 'guide', returns: 'Liste de guides', input: { destination: 'string|Destination', language: 'string|Langue parlée', date: DATE, q: Q, limit: 'integer|Limite' } },
  { key: 'search_events', label: 'Rechercher des événements', desc: 'Recherche les événements publiés par date, ville et thématique, avec places restantes.', domain: 'search', path: '/search/events', entity: 'event', returns: 'Liste d’événements', input: { q: Q, city: CITY, date_from: DATE, date_to: DATE, limit: 'integer|Limite' } },
  { key: 'search_experiences', label: 'Rechercher des expériences', desc: 'Recherche les expériences touristiques (ateliers, visites, activités) proposées par les prestataires Zifek.', domain: 'search', path: '/search/experiences', entity: 'experience', returns: 'Liste d’expériences', input: { q: Q, city: CITY, date: DATE, participants: 'integer|Participants', limit: 'integer|Limite' } },
  { key: 'search_nearby', label: 'Rechercher à proximité', desc: 'Recherche les ressources Zifek autour d’une position géographique, si la localisation est autorisée.', domain: 'search', path: '/search/nearby', entity: 'place', returns: 'Résultats triés par distance', input: { latitude: 'number|Latitude', longitude: 'number|Longitude', radius_km: 'number|Rayon en km', type: 'string|Type de ressource', limit: 'integer|Limite' }, required: ['latitude', 'longitude'] },
  { key: 'get_recommendations', label: 'Recommandations', desc: 'Propose des ressources pertinentes pour l’utilisateur authentifié à partir de ses favoris et de son historique.', domain: 'search', path: '/recommendations', entity: 'recommendation', returns: 'Liste recommandée', input: { city: CITY, type: 'string|Type de ressource', limit: 'integer|Limite' } },
  { key: 'get_categories', label: 'Catégories disponibles', desc: 'Renvoie les catégories réellement utilisées par les commerces, produits et services Zifek.', domain: 'search', path: '/categories', entity: 'category', returns: 'Liste de catégories', input: { kind: 'string|Type (produit, service, commerce, hébergement)' } },

  // ── Hébergement ──
  { key: 'get_accommodation_details', label: 'Détails d’un hébergement', desc: 'Fiche complète d’un hébergement : description, équipements, localisation, photos et conditions.', domain: 'accommodation', path: '/accommodations/{accommodation_id}', entity: 'accommodation', returns: 'Fiche hébergement', input: { accommodation_id: 'integer|Identifiant' }, required: ['accommodation_id'], output: OBJECT_OUTPUT },
  { key: 'get_accommodation_rooms', label: 'Chambres disponibles', desc: 'Liste les unités/chambres d’un hébergement avec capacité et prix réel.', domain: 'accommodation', path: '/accommodations/{accommodation_id}/rooms', entity: 'room', returns: 'Liste de chambres', input: { accommodation_id: 'integer|Identifiant' }, required: ['accommodation_id'] },
  { key: 'get_accommodation_amenities', label: 'Équipements', desc: 'Liste les équipements déclarés d’un hébergement.', domain: 'accommodation', path: '/accommodations/{accommodation_id}/amenities', entity: 'amenity', returns: 'Liste d’équipements', input: { accommodation_id: 'integer|Identifiant' }, required: ['accommodation_id'] },
  { key: 'check_accommodation_availability', label: 'Disponibilité d’un hébergement', desc: 'Vérifie la disponibilité réelle sur une plage de dates en croisant les réservations existantes et les options en cours.', domain: 'accommodation', path: '/accommodations/{accommodation_id}/availability', entity: 'availability', returns: 'Disponibilité + conflits', input: { accommodation_id: 'integer|Identifiant', unit_id: 'integer|Chambre (optionnel)', check_in: DATE, check_out: DATE, guests: 'integer|Personnes' }, required: ['accommodation_id', 'check_in', 'check_out'], output: OBJECT_OUTPUT },
  { key: 'get_accommodation_quote', label: 'Devis hébergement', desc: 'Calcule un devis réel (nuits, prix, frais, taxes) sans rien réserver.', domain: 'accommodation', path: '/accommodations/{accommodation_id}/quote', entity: 'quote', returns: 'Devis détaillé', input: { accommodation_id: 'integer|Identifiant', unit_id: 'integer|Chambre', check_in: DATE, check_out: DATE, guests: 'integer|Personnes' }, required: ['accommodation_id', 'check_in', 'check_out'], output: OBJECT_OUTPUT },
  { key: 'hold_accommodation', label: 'Bloquer un hébergement', desc: 'Pose une option temporaire (hold) sur un hébergement avant confirmation utilisateur.', domain: 'accommodation', method: 'POST', path: '/accommodations/holds', entity: 'booking', risk: 'medium', confirm: true, returns: 'Option temporaire', input: { accommodation_id: 'integer|Identifiant', unit_id: 'integer|Chambre', check_in: DATE, check_out: DATE, guests: 'integer|Personnes' }, required: ['accommodation_id', 'check_in', 'check_out'], output: MUTATION_OUTPUT },
  { key: 'create_accommodation_booking', label: 'Réserver un hébergement', desc: 'Crée la réservation réelle après confirmation explicite de l’utilisateur, via le moteur de réservation existant.', domain: 'accommodation', method: 'POST', path: '/accommodations/bookings', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation confirmée', input: { accommodation_id: 'integer|Identifiant', unit_id: 'integer|Chambre', check_in: DATE, check_out: DATE, guests: 'integer|Personnes', guest_name: 'string|Nom du client', email: 'string|E-mail', phone: 'string|Téléphone', idempotency_key: 'string|Clé anti-doublon' }, required: ['accommodation_id', 'check_in', 'check_out', 'guest_name'], output: MUTATION_OUTPUT },
  { key: 'get_accommodation_booking', label: 'Détail d’une réservation', desc: 'Renvoie une réservation d’hébergement de l’utilisateur authentifié.', domain: 'accommodation', path: '/accommodations/bookings/{booking_id}', entity: 'booking', returns: 'Réservation', input: { booking_id: 'string|Identifiant de réservation' }, required: ['booking_id'], output: OBJECT_OUTPUT },
  { key: 'modify_accommodation_booking', label: 'Modifier une réservation', desc: 'Modifie les dates ou le nombre de personnes d’une réservation autorisée.', domain: 'accommodation', method: 'PATCH', path: '/accommodations/bookings/{booking_id}', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation mise à jour', input: { booking_id: 'string|Identifiant', check_in: DATE, check_out: DATE, guests: 'integer|Personnes' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'cancel_accommodation_booking', label: 'Annuler une réservation', desc: 'Annule une réservation autorisée en appliquant la politique d’annulation.', domain: 'accommodation', method: 'POST', path: '/accommodations/bookings/{booking_id}/cancel', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation annulée', input: { booking_id: 'string|Identifiant', reason: 'string|Motif' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'get_accommodation_booking_status', label: 'Statut d’une réservation', desc: 'Renvoie le statut réel d’une réservation d’hébergement.', domain: 'accommodation', path: '/accommodations/bookings/{booking_id}/status', entity: 'booking', returns: 'Statut', input: { booking_id: 'string|Identifiant' }, required: ['booking_id'], output: OBJECT_OUTPUT },

  // ── Restauration ──
  { key: 'get_restaurant_details', label: 'Détails d’un restaurant', desc: 'Fiche restaurant : cuisine, horaires, adresse et contact.', domain: 'restaurant', path: '/restaurants/{restaurant_id}', entity: 'restaurant', returns: 'Fiche restaurant', input: { restaurant_id: 'integer|Identifiant' }, required: ['restaurant_id'], output: OBJECT_OUTPUT },
  { key: 'get_restaurant_menu', label: 'Menu d’un restaurant', desc: 'Renvoie le menu réel (plats, prix, catégories) du restaurant.', domain: 'restaurant', path: '/restaurants/{restaurant_id}/menu', entity: 'menu', returns: 'Menu', input: { restaurant_id: 'integer|Identifiant' }, required: ['restaurant_id'] },
  { key: 'check_table_availability', label: 'Disponibilité d’une table', desc: 'Vérifie les créneaux réellement disponibles. Renvoie « indisponible à confirmer » si aucune source fiable n’est connectée.', domain: 'restaurant', path: '/restaurants/{restaurant_id}/availability', entity: 'availability', returns: 'Créneaux ou refus explicite', input: { restaurant_id: 'integer|Identifiant', date: DATE, time: 'string|Heure (HH:MM)', party_size: 'integer|Nombre de personnes' }, required: ['restaurant_id', 'date', 'party_size'], output: OBJECT_OUTPUT },
  { key: 'get_restaurant_booking_quote', label: 'Devis réservation restaurant', desc: 'Estime le montant d’une réservation de table (menu, nombre de personnes).', domain: 'restaurant', path: '/restaurants/quote', entity: 'quote', returns: 'Devis', input: { restaurant_id: 'integer|Identifiant', party_size: 'integer|Personnes', menu_price: 'number|Prix moyen par personne' }, required: ['restaurant_id', 'party_size'], output: OBJECT_OUTPUT },
  { key: 'create_restaurant_booking', label: 'Réserver une table', desc: 'Crée la demande de réservation de table. Refusée si le restaurant n’a pas de calendrier connecté.', domain: 'restaurant', method: 'POST', path: '/restaurants/bookings', entity: 'booking', risk: 'high', confirm: true, returns: 'Demande de réservation', input: { restaurant_id: 'integer|Identifiant', date: DATE, time: 'string|Heure', party_size: 'integer|Personnes', guest_name: 'string|Nom', phone: 'string|Téléphone', notes: 'string|Demandes particulières' }, required: ['restaurant_id', 'date', 'time', 'party_size', 'guest_name'], output: MUTATION_OUTPUT },
  { key: 'modify_restaurant_booking', label: 'Modifier une table', desc: 'Modifie l’heure ou le nombre de personnes d’une réservation de table.', domain: 'restaurant', method: 'PATCH', path: '/restaurants/bookings/{booking_id}', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation mise à jour', input: { booking_id: 'string|Identifiant', date: DATE, time: 'string|Heure', party_size: 'integer|Personnes' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'cancel_restaurant_booking', label: 'Annuler une table', desc: 'Annule une réservation de table autorisée.', domain: 'restaurant', method: 'POST', path: '/restaurants/bookings/{booking_id}/cancel', entity: 'booking', risk: 'medium', confirm: true, returns: 'Annulation', input: { booking_id: 'string|Identifiant' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'get_restaurant_booking_status', label: 'Statut d’une table', desc: 'Statut réel d’une réservation de restaurant.', domain: 'restaurant', path: '/restaurants/bookings/{booking_id}/status', entity: 'booking', returns: 'Statut', input: { booking_id: 'string|Identifiant' }, required: ['booking_id'], output: OBJECT_OUTPUT },

  // ── Guides & activités ──
  { key: 'get_guide_details', label: 'Détails d’un guide', desc: 'Fiche d’un guide touristique : langues, expérience, tarifs et zone.', domain: 'guide', path: '/guides/{guide_id}', entity: 'guide', returns: 'Fiche guide', input: { guide_id: 'integer|Identifiant' }, required: ['guide_id'], output: OBJECT_OUTPUT },
  { key: 'get_guide_languages', label: 'Langues d’un guide', desc: 'Liste les langues réellement déclarées par le guide.', domain: 'guide', path: '/guides/{guide_id}/languages', entity: 'guide', returns: 'Langues', input: { guide_id: 'integer|Identifiant' }, required: ['guide_id'] },
  { key: 'check_guide_availability', label: 'Disponibilité d’un guide', desc: 'Vérifie le calendrier réel du guide ; renvoie une indisponibilité explicite si aucun calendrier n’est connecté.', domain: 'guide', path: '/guides/{guide_id}/availability', entity: 'availability', returns: 'Disponibilité', input: { guide_id: 'integer|Identifiant', date: DATE, time: 'string|Heure', duration_hours: 'number|Durée' }, required: ['guide_id', 'date'], output: OBJECT_OUTPUT },
  { key: 'get_guide_quote', label: 'Devis guide', desc: 'Calcule le tarif d’une prestation de guide.', domain: 'guide', path: '/guides/quote', entity: 'quote', returns: 'Devis', input: { guide_id: 'integer|Identifiant', participants: 'integer|Participants', duration_hours: 'number|Durée' }, required: ['guide_id'], output: OBJECT_OUTPUT },
  { key: 'create_guide_booking', label: 'Réserver un guide', desc: 'Crée la réservation d’un guide après confirmation.', domain: 'guide', method: 'POST', path: '/guides/bookings', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation', input: { guide_id: 'integer|Identifiant', date: DATE, time: 'string|Heure', participants: 'integer|Participants', meeting_point: 'string|Point de rendez-vous', guest_name: 'string|Nom', phone: 'string|Téléphone' }, required: ['guide_id', 'date', 'guest_name'], output: MUTATION_OUTPUT },
  { key: 'modify_guide_booking', label: 'Modifier une réservation de guide', desc: 'Modifie la date ou les participants d’une réservation de guide.', domain: 'guide', method: 'PATCH', path: '/guides/bookings/{booking_id}', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation mise à jour', input: { booking_id: 'string|Identifiant', date: DATE, time: 'string|Heure', participants: 'integer|Participants' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'cancel_guide_booking', label: 'Annuler un guide', desc: 'Annule une réservation de guide autorisée.', domain: 'guide', method: 'POST', path: '/guides/bookings/{booking_id}/cancel', entity: 'booking', risk: 'medium', confirm: true, returns: 'Annulation', input: { booking_id: 'string|Identifiant' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'search_tourist_activities', label: 'Rechercher des activités', desc: 'Recherche les activités touristiques réservables.', domain: 'guide', path: '/activities', entity: 'activity', returns: 'Liste d’activités', input: { q: Q, city: CITY, date: DATE, participants: 'integer|Participants', limit: 'integer|Limite' } },
  { key: 'check_activity_availability', label: 'Disponibilité d’une activité', desc: 'Vérifie les créneaux réellement disponibles d’une activité.', domain: 'guide', path: '/activities/{activity_id}/availability', entity: 'availability', returns: 'Créneaux', input: { activity_id: 'integer|Identifiant', date: DATE, participants: 'integer|Participants' }, required: ['activity_id', 'date'], output: OBJECT_OUTPUT },
  { key: 'book_tourist_activity', label: 'Réserver une activité', desc: 'Réserve une activité touristique après confirmation explicite.', domain: 'guide', method: 'POST', path: '/activities/bookings', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation', input: { activity_id: 'integer|Identifiant', date: DATE, time: 'string|Créneau', participants: 'integer|Participants', guest_name: 'string|Nom', phone: 'string|Téléphone' }, required: ['activity_id', 'date', 'guest_name'], output: MUTATION_OUTPUT },

  // ── Services ──
  { key: 'get_service_details', label: 'Détails d’un service', desc: 'Fiche complète d’un service (durée, tarif, lieu, description).', domain: 'service', path: '/services/{service_id}', entity: 'service', returns: 'Fiche service', input: { service_id: 'integer|Identifiant' }, required: ['service_id'], output: OBJECT_OUTPUT },
  { key: 'get_service_provider', label: 'Prestataire d’un service', desc: 'Renvoie le professionnel qui propose le service et ses coordonnées publiques.', domain: 'service', path: '/services/{service_id}/provider', entity: 'professional', returns: 'Prestataire', input: { service_id: 'integer|Identifiant' }, required: ['service_id'], output: OBJECT_OUTPUT },
  { key: 'check_service_availability', label: 'Disponibilité d’un service', desc: 'Croise les créneaux d’ouverture du service et les rendez-vous déjà pris.', domain: 'service', path: '/services/{service_id}/availability', entity: 'availability', returns: 'Créneaux disponibles', input: { service_id: 'integer|Identifiant', date: DATE }, required: ['service_id'], output: OBJECT_OUTPUT },
  { key: 'get_service_quote', label: 'Devis service', desc: 'Calcule le tarif d’un service selon la durée et les options.', domain: 'service', path: '/services/quote', entity: 'quote', returns: 'Devis', input: { service_id: 'integer|Identifiant', quantity: 'integer|Quantité' }, required: ['service_id'], output: OBJECT_OUTPUT },
  { key: 'create_service_booking', label: 'Prendre rendez-vous', desc: 'Crée un rendez-vous réel sur un créneau vérifié. Exige params.confirmed = true, sinon la passerelle répond 409 confirmation_required sans rien écrire.', domain: 'service', method: 'POST', path: '/services/bookings', entity: 'appointment', risk: 'high', confirm: true, returns: 'Rendez-vous', input: { service_id: 'integer|Identifiant', date: DATE, time: 'string|Heure', fullname: 'string|Nom', email: 'string|E-mail', phone: 'string|Téléphone', notes: 'string|Précisions', idempotency_key: 'string|Clé anti-doublon', confirmed: 'boolean|Doit valoir true après accord explicite de l utilisateur, sinon 409 confirmation_required' }, required: ['service_id', 'date', 'time', 'fullname', 'confirmed'], output: MUTATION_OUTPUT },
  { key: 'reschedule_service_booking', label: 'Déplacer un rendez-vous', desc: 'Déplace un rendez-vous existant vers un nouveau créneau vérifié.', domain: 'service', method: 'PATCH', path: '/services/bookings/{booking_id}', entity: 'appointment', risk: 'high', confirm: true, returns: 'Rendez-vous mis à jour', input: { booking_id: 'string|Identifiant', date: DATE, time: 'string|Heure' }, required: ['booking_id', 'date', 'time'], output: MUTATION_OUTPUT },
  { key: 'cancel_service_booking', label: 'Annuler un rendez-vous', desc: 'Annule un rendez-vous autorisé de l’utilisateur.', domain: 'service', method: 'POST', path: '/services/bookings/{booking_id}/cancel', entity: 'appointment', risk: 'medium', confirm: true, returns: 'Annulation', input: { booking_id: 'string|Identifiant' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'get_user_service_bookings', label: 'Mes rendez-vous', desc: 'Liste les rendez-vous de l’utilisateur authentifié.', domain: 'service', path: '/services/bookings', entity: 'appointment', returns: 'Liste de rendez-vous', input: { status: 'string|Filtrer par statut', limit: 'integer|Limite' } },

  // ── Produits ──
  { key: 'get_product_details', label: 'Détails d’un produit', desc: 'Fiche produit réelle : description, prix, stock, images et commerce.', domain: 'product', path: '/products/{product_id}', entity: 'product', returns: 'Fiche produit', input: { product_id: 'integer|Identifiant' }, required: ['product_id'], output: OBJECT_OUTPUT },
  { key: 'get_product_variants', label: 'Variantes d’un produit', desc: 'Liste les variantes et SKU avec prix et stock réels.', domain: 'product', path: '/products/{product_id}/variants', entity: 'variant', returns: 'Variantes', input: { product_id: 'integer|Identifiant' }, required: ['product_id'] },
  { key: 'check_product_stock', label: 'Vérifier le stock', desc: 'Vérifie le stock disponible d’un produit ou d’une variante.', domain: 'product', path: '/products/{product_id}/stock', entity: 'stock', returns: 'Stock disponible', input: { product_id: 'integer|Identifiant', variant_id: 'integer|Variante', quantity: 'integer|Quantité souhaitée' }, required: ['product_id'], output: OBJECT_OUTPUT },
  { key: 'get_product_price', label: 'Prix d’un produit', desc: 'Renvoie le prix réel (remise incluse) d’un produit ou d’une variante.', domain: 'product', path: '/products/{product_id}/price', entity: 'price', returns: 'Prix', input: { product_id: 'integer|Identifiant', variant_id: 'integer|Variante' }, required: ['product_id'], output: OBJECT_OUTPUT },
  { key: 'get_product_reviews', label: 'Avis d’un produit', desc: 'Liste les avis publiés d’un produit.', domain: 'product', path: '/products/{product_id}/reviews', entity: 'review', returns: 'Avis', input: { product_id: 'integer|Identifiant', limit: 'integer|Limite' }, required: ['product_id'] },
  { key: 'compare_products', label: 'Comparer des produits', desc: 'Compare 2 à 5 produits (prix, stock, notes, commerce).', domain: 'product', path: '/products/compare', entity: 'product', returns: 'Comparatif', input: { product_ids: 'array|Identifiants des produits' }, required: ['product_ids'] },
  { key: 'get_related_products', label: 'Produits similaires', desc: 'Propose des produits proches (même catégorie ou même commerce).', domain: 'product', path: '/products/{product_id}/related', entity: 'product', returns: 'Produits liés', input: { product_id: 'integer|Identifiant', limit: 'integer|Limite' }, required: ['product_id'] },

  // ── Panier ──
  { key: 'get_cart', label: 'Consulter le panier', desc: 'Renvoie le panier de l’utilisateur authentifié (jamais celui d’un autre).', domain: 'cart', path: '/cart', entity: 'cart', returns: 'Panier', input: {}, output: OBJECT_OUTPUT },
  { key: 'add_to_cart', label: 'Ajouter au panier', desc: 'Ajoute un produit réel au panier de l’utilisateur authentifié, en vérifiant stock et prix.', domain: 'cart', method: 'POST', path: '/cart/items', entity: 'cart', risk: 'medium', returns: 'Panier mis à jour', input: { product_id: 'integer|Produit', variant_id: 'integer|Variante', quantity: 'integer|Quantité' }, required: ['product_id'], output: MUTATION_OUTPUT },
  { key: 'add_annonce_to_cart', label: 'Ajouter une annonce au panier', desc: 'Ajoute une annonce de la marketplace au panier de l’utilisateur authentifié, puis la rend commandable comme un produit (via create_order_preview puis confirm_order). Une annonce indisponible ou sans prix exploitable est refusée ; un même ajout ne crée jamais deux lignes (quantité cumulée).', domain: 'cart', method: 'POST', path: '/cart/listings', entity: 'cart', risk: 'medium', returns: 'Panier mis à jour (ligne item_kind = annonce)', input: { annonce_id: 'integer|Annonce marketplace (identifiant de la table annonce)', quantity: 'integer|Quantité' }, required: ['annonce_id'], output: MUTATION_OUTPUT },
  { key: 'add_multiple_to_cart', label: 'Ajouter plusieurs produits', desc: 'Ajoute plusieurs produits au panier en une seule opération.', domain: 'cart', method: 'POST', path: '/cart/items/bulk', entity: 'cart', risk: 'medium', returns: 'Panier mis à jour', input: { items: 'array|Liste {product_id, variant_id, quantity}' }, required: ['items'], output: MUTATION_OUTPUT },
  { key: 'update_cart_item', label: 'Modifier une ligne', desc: 'Modifie la quantité d’une ligne du panier.', domain: 'cart', method: 'PATCH', path: '/cart/items/{item_id}', entity: 'cart', risk: 'medium', returns: 'Panier mis à jour', input: { item_id: 'integer|Ligne', quantity: 'integer|Quantité' }, required: ['item_id', 'quantity'], output: MUTATION_OUTPUT },
  { key: 'remove_from_cart', label: 'Retirer une ligne', desc: 'Retire une ligne du panier.', domain: 'cart', method: 'DELETE', path: '/cart/items/{item_id}', entity: 'cart', risk: 'medium', returns: 'Panier mis à jour', input: { item_id: 'integer|Ligne' }, required: ['item_id'], output: MUTATION_OUTPUT },
  { key: 'clear_cart', label: 'Vider le panier', desc: 'Vide entièrement le panier de l’utilisateur.', domain: 'cart', method: 'DELETE', path: '/cart/items', entity: 'cart', risk: 'medium', confirm: true, returns: 'Panier vide', input: {}, output: MUTATION_OUTPUT },
  { key: 'get_cart_total', label: 'Total du panier', desc: 'Calcule le total réel du panier (sous-total, remise, livraison).', domain: 'cart', path: '/cart/quote', entity: 'cart', returns: 'Total', input: { shipping_code: 'string|Mode de livraison' }, output: OBJECT_OUTPUT },
  { key: 'apply_coupon', label: 'Appliquer un code promo', desc: 'Applique un code promotionnel si un moteur de remise est disponible.', domain: 'cart', method: 'POST', path: '/cart/coupon', entity: 'cart', risk: 'medium', returns: 'Résultat du code', input: { code: 'string|Code promo' }, required: ['code'], output: MUTATION_OUTPUT },
  { key: 'get_shipping_options', label: 'Modes de livraison', desc: 'Liste les modes de livraison réellement configurés.', domain: 'cart', path: '/cart/shipping-options', entity: 'shipping', returns: 'Options', input: { city: CITY }, output: LIST_OUTPUT },

  // ── Commandes ──
  { key: 'create_order_preview', label: 'Prévisualiser une commande', desc: 'Prépare un récapitulatif complet avant paiement (aucune commande créée).', domain: 'order', method: 'POST', path: '/orders/preview', entity: 'order', risk: 'medium', returns: 'Récapitulatif', input: { recipient: 'object|Coordonnées', shipping_code: 'string|Livraison' }, output: OBJECT_OUTPUT },
  {
    key: 'confirm_order',
    label: 'Confirmer la commande',
    desc: 'Crée la commande réelle (order_headers + order_items) à partir du panier, pour les produits physiques ET digitaux, après confirmation explicite et sans double soumission. Les produits digitaux sont livrés immédiatement (digital_product_access). Exige params.confirmed = true, sinon la passerelle répond 409 confirmation_required sans rien écrire.',
    domain: 'order',
    method: 'POST',
    path: '/orders',
    entity: 'order',
    risk: 'high',
    confirm: true,
    returns: 'Commande créée (order.id, statut pending_payment, totaux, nombre de lignes)',
    input: {
      recipient: 'object|Coordonnées du destinataire : name, email, phone, country, city, address, zip',
      payment_provider: 'string|Prestataire de paiement (zifek_wallet par défaut)',
      idempotency_key: 'string|Clé anti-doublon : rejouer la même clé renvoie la commande existante au lieu d en créer une seconde',
      confirmed: 'boolean|Doit valoir true après accord explicite de l utilisateur, sinon 409 confirmation_required',
    },
    required: ['recipient', 'confirmed'],
    output: MUTATION_OUTPUT,
  },
  { key: 'get_order_details', label: 'Détails d’une commande', desc: 'Renvoie une commande de l’utilisateur authentifié avec ses lignes.', domain: 'order', path: '/orders/{order_id}', entity: 'order', returns: 'Commande', input: { order_id: 'integer|Identifiant' }, required: ['order_id'], output: OBJECT_OUTPUT },
  { key: 'list_user_orders', label: 'Mes commandes', desc: 'Liste les commandes de l’utilisateur authentifié.', domain: 'order', path: '/orders', entity: 'order', returns: 'Commandes', input: { status: 'string|Statut', limit: 'integer|Limite' } },
  { key: 'track_order', label: 'Suivre une commande', desc: 'Renvoie l’état de suivi réel d’une commande.', domain: 'order', path: '/orders/{order_id}/tracking', entity: 'order', returns: 'Suivi', input: { order_id: 'integer|Identifiant' }, required: ['order_id'], output: OBJECT_OUTPUT },
  { key: 'request_order_cancellation', label: 'Demander l’annulation', desc: 'Enregistre une demande d’annulation de commande.', domain: 'order', method: 'POST', path: '/orders/{order_id}/cancel', entity: 'order', risk: 'high', confirm: true, returns: 'Demande enregistrée', input: { order_id: 'integer|Identifiant', reason: 'string|Motif' }, required: ['order_id'], output: MUTATION_OUTPUT },
  { key: 'request_order_return', label: 'Demander un retour', desc: 'Enregistre une demande de retour.', domain: 'order', method: 'POST', path: '/orders/{order_id}/return', entity: 'order', risk: 'high', confirm: true, returns: 'Demande enregistrée', input: { order_id: 'integer|Identifiant', reason: 'string|Motif' }, required: ['order_id'], output: MUTATION_OUTPUT },

  // ── Événements ──
  { key: 'get_event_details', label: 'Détails d’un événement', desc: 'Fiche événement : dates, lieu, prix, capacité et places restantes.', domain: 'event', path: '/events/{event_id}', entity: 'event', returns: 'Fiche événement', input: { event_id: 'integer|Identifiant' }, required: ['event_id'], output: OBJECT_OUTPUT },
  { key: 'get_event_sessions', label: 'Sessions d’un événement', desc: 'Liste les sessions/dates d’un événement.', domain: 'event', path: '/events/{event_id}/sessions', entity: 'event', returns: 'Sessions', input: { event_id: 'integer|Identifiant' }, required: ['event_id'] },
  { key: 'check_event_availability', label: 'Places disponibles', desc: 'Calcule les places réellement restantes d’un événement.', domain: 'event', path: '/events/{event_id}/availability', entity: 'availability', returns: 'Places restantes', input: { event_id: 'integer|Identifiant', seats: 'integer|Places souhaitées' }, required: ['event_id'], output: OBJECT_OUTPUT },
  { key: 'get_ticket_categories', label: 'Catégories de billets', desc: 'Renvoie les catégories de billets réellement proposées.', domain: 'event', path: '/events/{event_id}/tickets', entity: 'ticket', returns: 'Catégories', input: { event_id: 'integer|Identifiant' }, required: ['event_id'] },
  { key: 'get_event_quote', label: 'Devis événement', desc: 'Calcule le montant de l’inscription selon le nombre de places.', domain: 'event', path: '/events/quote', entity: 'quote', returns: 'Devis', input: { event_id: 'integer|Identifiant', seats: 'integer|Places' }, required: ['event_id'], output: OBJECT_OUTPUT },
  { key: 'reserve_event_tickets', label: 'Réserver des places', desc: 'Réserve des places après vérification de la capacité restante et confirmation.', domain: 'event', method: 'POST', path: '/events/bookings', entity: 'booking', risk: 'high', confirm: true, returns: 'Inscription', input: { event_id: 'integer|Identifiant', seats: 'integer|Places', fullname: 'string|Nom', email: 'string|E-mail', phone: 'string|Téléphone', note: 'string|Note' }, required: ['event_id', 'seats', 'fullname'], output: MUTATION_OUTPUT },
  { key: 'get_user_tickets', label: 'Mes billets', desc: 'Liste les billets/inscriptions de l’utilisateur authentifié.', domain: 'event', path: '/events/tickets', entity: 'ticket', returns: 'Billets', input: { status: 'string|Statut' } },
  { key: 'cancel_event_booking', label: 'Annuler des places', desc: 'Annule une inscription autorisée.', domain: 'event', method: 'POST', path: '/events/bookings/{booking_id}/cancel', entity: 'booking', risk: 'medium', confirm: true, returns: 'Annulation', input: { booking_id: 'string|Identifiant' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'check_experience_availability', label: 'Disponibilité d’une expérience', desc: 'Vérifie les créneaux d’une expérience touristique.', domain: 'event', path: '/experiences/{experience_id}/availability', entity: 'availability', returns: 'Créneaux', input: { experience_id: 'integer|Identifiant', date: DATE, participants: 'integer|Participants' }, required: ['experience_id', 'date'], output: OBJECT_OUTPUT },
  { key: 'book_experience', label: 'Réserver une expérience', desc: 'Réserve une expérience touristique après confirmation.', domain: 'event', method: 'POST', path: '/experiences/bookings', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation', input: { experience_id: 'integer|Identifiant', date: DATE, participants: 'integer|Participants', fullname: 'string|Nom', phone: 'string|Téléphone' }, required: ['experience_id', 'date', 'fullname'], output: MUTATION_OUTPUT },

  // ── Transport ──
  { key: 'search_transport', label: 'Rechercher un transport', desc: 'Recherche les services de transport réellement proposés (transferts, chauffeurs, location).', domain: 'transport', path: '/transport', entity: 'transport', returns: 'Liste de transports', input: { q: Q, city: CITY, date: DATE, passengers: 'integer|Passagers' } },
  { key: 'get_transport_options', label: 'Options de transport', desc: 'Détaille les options de transport disponibles pour un trajet.', domain: 'transport', path: '/transport/options', entity: 'transport', returns: 'Options', input: { from: 'string|Départ', to: 'string|Arrivée', date: DATE, passengers: 'integer|Passagers' }, required: ['from', 'to'] },
  { key: 'check_transport_availability', label: 'Disponibilité transport', desc: 'Vérifie la disponibilité réelle ; refuse de confirmer sans source fiable.', domain: 'transport', path: '/transport/availability', entity: 'availability', returns: 'Disponibilité', input: { transport_id: 'integer|Identifiant', date: DATE, time: 'string|Heure' }, required: ['transport_id', 'date'], output: OBJECT_OUTPUT },
  { key: 'get_transport_quote', label: 'Devis transport', desc: 'Calcule le tarif réel d’un transport.', domain: 'transport', path: '/transport/quote', entity: 'quote', returns: 'Devis', input: { transport_id: 'integer|Identifiant', passengers: 'integer|Passagers' }, required: ['transport_id'], output: OBJECT_OUTPUT },
  { key: 'create_transport_booking', label: 'Réserver un transport', desc: 'Crée une réservation de transport après confirmation.', domain: 'transport', method: 'POST', path: '/transport/bookings', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation', input: { transport_id: 'integer|Identifiant', date: DATE, time: 'string|Heure', passengers: 'integer|Passagers', guest_name: 'string|Nom', phone: 'string|Téléphone' }, required: ['transport_id', 'date', 'guest_name'], output: MUTATION_OUTPUT },
  { key: 'modify_transport_booking', label: 'Modifier un transport', desc: 'Modifie la date ou l’heure d’une réservation de transport.', domain: 'transport', method: 'PATCH', path: '/transport/bookings/{booking_id}', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation mise à jour', input: { booking_id: 'string|Identifiant', date: DATE, time: 'string|Heure' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'cancel_transport_booking', label: 'Annuler un transport', desc: 'Annule une réservation de transport autorisée.', domain: 'transport', method: 'POST', path: '/transport/bookings/{booking_id}/cancel', entity: 'booking', risk: 'medium', confirm: true, returns: 'Annulation', input: { booking_id: 'string|Identifiant' }, required: ['booking_id'], output: MUTATION_OUTPUT },

  // ── Réservation unifiée ──
  { key: 'check_availability', label: 'Disponibilité (unifiée)', desc: 'Vérifie la disponibilité d’une ressource, quel que soit son type, en déléguant au module concerné.', domain: 'booking', method: 'POST', path: '/bookings/availability', entity: 'availability', returns: 'Disponibilité + source', input: { resource_type: 'string|Type de ressource', resource_id: 'integer|Identifiant', check_in: DATE, check_out: DATE, date: DATE, time: 'string|Heure', guests: 'integer|Personnes' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'get_booking_quote', label: 'Devis (unifié)', desc: 'Calcule un devis pour n’importe quel type de ressource réservable.', domain: 'booking', method: 'POST', path: '/bookings/quote', entity: 'quote', returns: 'Devis détaillé', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant', check_in: DATE, check_out: DATE, date: DATE, guests: 'integer|Personnes', quantity: 'integer|Quantité' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'create_booking_preview', label: 'Préparer une réservation', desc: 'Crée une intention de réservation (brouillon) avec devis, sans engagement.', domain: 'booking', method: 'POST', path: '/bookings/preview', entity: 'booking', risk: 'medium', returns: 'Intention + référence', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant', check_in: DATE, check_out: DATE, date: DATE, guests: 'integer|Personnes', details: 'object|Détails complémentaires' }, required: ['resource_type', 'resource_id'], output: MUTATION_OUTPUT },
  { key: 'hold_booking', label: 'Poser une option', desc: 'Bloque temporairement la ressource (15 minutes) après vérification de conflit.', domain: 'booking', method: 'POST', path: '/bookings/holds', entity: 'booking', risk: 'medium', confirm: true, returns: 'Option posée', input: { intent_ref: 'string|Référence de l’intention' }, required: ['intent_ref'], output: MUTATION_OUTPUT },
  { key: 'create_booking', label: 'Confirmer une réservation', desc: 'Confirme la réservation réelle via le module concerné. Exige une confirmation explicite.', domain: 'booking', method: 'POST', path: '/bookings/confirm', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation confirmée', input: { intent_ref: 'string|Référence de l’intention', idempotency_key: 'string|Clé anti-doublon' }, required: ['intent_ref'], output: MUTATION_OUTPUT },
  { key: 'get_booking', label: 'Détail d’une réservation', desc: 'Renvoie une réservation unifiée (intention confirmée ou non).', domain: 'booking', path: '/bookings/{booking_id}', entity: 'booking', returns: 'Réservation', input: { booking_id: 'string|Référence' }, required: ['booking_id'], output: OBJECT_OUTPUT },
  { key: 'list_bookings', label: 'Mes réservations', desc: 'Liste toutes les réservations de l’utilisateur authentifié, tous types confondus.', domain: 'booking', path: '/bookings', entity: 'booking', returns: 'Réservations', input: { status: 'string|Statut', resource_type: 'string|Type', limit: 'integer|Limite' } },
  { key: 'update_booking', label: 'Modifier une réservation', desc: 'Modifie les dates ou détails d’une réservation avant confirmation.', domain: 'booking', method: 'PATCH', path: '/bookings/{booking_id}', entity: 'booking', risk: 'high', confirm: true, returns: 'Réservation mise à jour', input: { booking_id: 'string|Référence', check_in: DATE, check_out: DATE, details: 'object|Détails' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'cancel_booking', label: 'Annuler une réservation', desc: 'Annule une réservation unifiée en appliquant la politique du module.', domain: 'booking', method: 'POST', path: '/bookings/{booking_id}/cancel', entity: 'booking', risk: 'high', confirm: true, returns: 'Annulation', input: { booking_id: 'string|Référence', reason: 'string|Motif' }, required: ['booking_id'], output: MUTATION_OUTPUT },
  { key: 'get_booking_status', label: 'Statut d’une réservation', desc: 'Statut unifié : draft, held, pending_confirmation, pending_payment, confirmed, failed, cancelled, expired.', domain: 'booking', path: '/bookings/{booking_id}/status', entity: 'booking', returns: 'Statut', input: { booking_id: 'string|Référence' }, required: ['booking_id'], output: OBJECT_OUTPUT },
  { key: 'get_cancellation_policy', label: 'Politique d’annulation', desc: 'Renvoie les conditions d’annulation réelles du module concerné.', domain: 'booking', path: '/bookings/{booking_id}/cancellation-policy', entity: 'policy', returns: 'Politique', input: { booking_id: 'string|Référence' }, required: ['booking_id'], output: OBJECT_OUTPUT },

  // ── Séjours multiples ──
  { key: 'create_trip_plan', label: 'Créer un séjour', desc: 'Assemble un séjour complet (hébergement, guide, restaurant, activités, produits) en un seul programme cohérent.', domain: 'trip', method: 'POST', path: '/ai/trips/plan', entity: 'trip', risk: 'medium', returns: 'Séjour + étapes', input: { destination: 'string|Destination', start_date: DATE, end_date: DATE, travelers: 'integer|Voyageurs', items: 'array|Étapes {resource_type, resource_id, date, time, quantity}' }, required: ['destination', 'items'] },
  { key: 'search_trip_options', label: 'Options de séjour', desc: 'Propose des combinaisons de prestations disponibles pour un séjour.', domain: 'trip', path: '/ai/trips/options', entity: 'trip', returns: 'Options', input: { destination: 'string|Destination', start_date: DATE, end_date: DATE, travelers: 'integer|Voyageurs', budget: 'number|Budget' }, required: ['destination'] },
  { key: 'quote_multi_booking', label: 'Devis multi-réservations', desc: 'Recalcule le budget total d’un séjour et signale les prestations indisponibles.', domain: 'trip', method: 'POST', path: '/ai/trips/quote', entity: 'trip', returns: 'Budget + détails', input: { trip_ref: 'string|Référence du séjour' }, required: ['trip_ref'], output: OBJECT_OUTPUT },
  { key: 'hold_multi_booking', label: 'Bloquer les prestations', desc: 'Pose une option sur chaque prestation disponible du séjour.', domain: 'trip', method: 'POST', path: '/ai/trips/hold', entity: 'trip', risk: 'high', confirm: true, returns: 'Options posées', input: { trip_ref: 'string|Référence' }, required: ['trip_ref'], output: MUTATION_OUTPUT },
  { key: 'confirm_multi_booking', label: 'Confirmer le séjour', desc: 'Confirme chaque prestation et rapporte précisément les succès et les échecs partiels.', domain: 'trip', method: 'POST', path: '/ai/trips/confirm', entity: 'trip', risk: 'high', confirm: true, returns: 'Résultats par étape', input: { trip_ref: 'string|Référence', idempotency_key: 'string|Clé anti-doublon' }, required: ['trip_ref'], output: MUTATION_OUTPUT },
  { key: 'get_trip_status', label: 'Statut du séjour', desc: 'Renvoie l’état de chaque étape du séjour.', domain: 'trip', path: '/ai/trips/{trip_id}/status', entity: 'trip', returns: 'Statut global + étapes', input: { trip_id: 'string|Référence' }, required: ['trip_id'], output: OBJECT_OUTPUT },
  { key: 'cancel_trip', label: 'Annuler le séjour', desc: 'Annule toutes les prestations confirmées du séjour.', domain: 'trip', method: 'POST', path: '/ai/trips/{trip_id}/cancel', entity: 'trip', risk: 'high', confirm: true, returns: 'Résultats d’annulation', input: { trip_id: 'string|Référence' }, required: ['trip_id'], output: MUTATION_OUTPUT },

  // ── Espace professionnel ──
  { key: 'search_customers', label: 'Rechercher des clients', desc: 'Recherche les fiches clients de l’organisation.', domain: 'backoffice', path: '/customers', entity: 'customer', returns: 'Clients', permission: 'customers.read', input: { q: Q, limit: 'integer|Limite' } },
  { key: 'get_customer_orders', label: 'Commandes d’un client', desc: 'Renvoie les commandes liées à un client de l’organisation.', domain: 'backoffice', path: '/customers/{customer_id}/orders', entity: 'order', returns: 'Commandes', permission: 'orders.read', input: { customer_id: 'integer|Client' }, required: ['customer_id'] },
  { key: 'get_customer_appointments', label: 'Rendez-vous d’un client', desc: 'Renvoie les rendez-vous d’un client.', domain: 'backoffice', path: '/customers/{customer_id}/appointments', entity: 'appointment', returns: 'Rendez-vous', permission: 'services.read', input: { customer_id: 'integer|Client' }, required: ['customer_id'] },
  { key: 'get_customer_bookings', label: 'Réservations d’un client', desc: 'Renvoie les réservations d’un client.', domain: 'backoffice', path: '/customers/{customer_id}/bookings', entity: 'booking', returns: 'Réservations', permission: 'products.read', input: { customer_id: 'integer|Client' }, required: ['customer_id'] },
  { key: 'create_appointment', label: 'Créer un rendez-vous', desc: 'Crée un rendez-vous professionnel via l’Action Layer (autorisation + idempotence).', domain: 'backoffice', method: 'POST', path: '/appointments', entity: 'appointment', returns: 'Rendez-vous', permission: 'appointment.create', risk: 'high', confirm: true, input: { fullname: 'string|Nom', date: DATE, time: 'string|Heure', email: 'string|E-mail', phone: 'string|Téléphone', professional_id: 'integer|Professionnel' }, required: ['fullname', 'date', 'time'], output: MUTATION_OUTPUT },
  { key: 'create_invoice', label: 'Créer une facture', desc: 'Émet une facture brouillon via l’Action Layer.', domain: 'backoffice', method: 'POST', path: '/invoices', entity: 'invoice', returns: 'Facture', permission: 'finance.write', risk: 'high', confirm: true, input: { customer_name: 'string|Client', amount: 'number|Montant', currency: 'string|Devise' }, required: ['customer_name', 'amount'], output: MUTATION_OUTPUT },
  { key: 'search_professionals', label: 'Rechercher un professionnel', desc: 'Recherche les professionnels publiés (annuaire public uniquement).', domain: 'backoffice', path: '/professionals', entity: 'professional', returns: 'Professionnels', permission: 'services.read', input: { q: Q } },
  { key: 'get_reviews', label: 'Lire les avis', desc: 'Renvoie les avis publiés d’une entité.', domain: 'backoffice', path: '/reviews', entity: 'review', returns: 'Avis', permission: 'services.read', input: { entity_type: 'string|Type', entity_id: 'string|Identifiant' } },
  { key: 'get_account_capabilities', label: 'Capacités du compte', desc: 'Liste les fonctionnalités réellement disponibles pour le compte de l’utilisateur.', domain: 'backoffice', path: '/account/capabilities', entity: 'account', returns: 'Capacités', permission: 'settings.read', input: {}, output: OBJECT_OUTPUT },

  // ── Médias & tarifs (transversal à toutes les ressources) ──
  { key: 'search_zifek_resources', label: 'Rechercher toutes les ressources', desc: 'Recherche transversale dans toutes les ressources publiées (produits, services, hébergements, événements, commerces, restaurants, guides, transport, annonces marketplace) et renvoie la couverture, le nombre de photos et de vidéos et le lien de la fiche. Les annonces marketplace peuvent être filtrées par type (vente, location, service) et par réservabilité réelle (date/heure).', domain: 'media', path: '/resources', entity: 'resource', returns: 'Ressources avec résumé média', input: { query: Q, city: CITY, resource_type: 'string|Type de ressource (ou liste séparée par des virgules, dont annonce)', annonce_type: 'string|Type d’annonce marketplace : vente, location ou service (s’applique aux annonces)', reservable: 'boolean|Ne garder que les annonces réellement réservables (vendeur avec prestation active et créneau disponible)', date: DATE, time: 'string|Heure souhaitée HH:MM (vérifie le créneau du jour)', min_price: 'number|Prix minimum', max_price: 'number|Prix maximum', limit: 'integer|Limite' } },
  { key: 'get_zifek_resource_details', label: 'Fiche complète d’une ressource', desc: 'Renvoie la fiche réelle d’une ressource avec le début de sa galerie média, quel que soit son type.', domain: 'media', path: '/resources/{resource_type}/{resource_id}', entity: 'resource', returns: 'Fiche + médias', input: { resource_type: 'string|Type de ressource', resource_id: 'integer|Identifiant', limit: 'integer|Images affichées' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'get_zifek_resource_media', label: 'Tous les médias d’une ressource', desc: 'Renvoie TOUTES les images et TOUTES les vidéos réellement associées à une ressource, avec couverture, miniatures, identifiants, source et pagination pour récupérer la galerie complète.', domain: 'media', path: '/media/{resource_type}/{resource_id}', entity: 'media', returns: 'Couverture + galerie paginée', input: { resource_type: 'string|Type de ressource', resource_id: 'integer|Identifiant', include_images: 'boolean|Inclure les images', include_videos: 'boolean|Inclure les vidéos', include_cover: 'boolean|Inclure la couverture', offset: 'integer|Décalage de pagination', limit: 'integer|Taille de page' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'get_zifek_resource_images', label: 'Images d’une ressource', desc: 'Renvoie uniquement les images réelles d’une ressource, paginées, avec couverture et miniatures.', domain: 'media', path: '/media/{resource_type}/{resource_id}', entity: 'media', returns: 'Galerie d’images', input: { resource_type: 'string|Type de ressource', resource_id: 'integer|Identifiant', offset: 'integer|Décalage', limit: 'integer|Taille de page' }, required: ['resource_type', 'resource_id'] },
  { key: 'get_zifek_resource_videos', label: 'Vidéos d’une ressource', desc: 'Renvoie uniquement les vidéos réelles d’une ressource, avec titre, miniature et lien.', domain: 'media', path: '/media/{resource_type}/{resource_id}', entity: 'media', returns: 'Liste de vidéos', input: { resource_type: 'string|Type de ressource', resource_id: 'integer|Identifiant', offset: 'integer|Décalage', limit: 'integer|Taille de page' }, required: ['resource_type', 'resource_id'] },
  { key: 'get_zifek_resource_availability', label: 'Disponibilité réelle d’une ressource', desc: 'Vérifie la disponibilité auprès du système réellement responsable et renvoie la source ; refuse de conclure si elle n’est pas fiable.', domain: 'calendar', path: '/resources/{resource_type}/{resource_id}', entity: 'availability', returns: 'Disponibilité + source', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant', date: DATE, check_in: DATE, check_out: DATE, guests: 'integer|Personnes' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'get_zifek_resource_pricing', label: 'Tarif réel d’une ressource', desc: 'Renvoie le tarif réellement configuré ; quand aucun tarif exploitable n’existe, le signaler sans inventer de montant.', domain: 'media', path: '/resources/{resource_type}/{resource_id}', entity: 'price', returns: 'Tarif ou motif d’absence', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant', quantity: 'integer|Quantité', guests: 'integer|Personnes' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'get_product_media', label: 'Médias d’un produit', desc: 'Renvoie la couverture, toutes les photos et toutes les vidéos réelles d’un produit, avec miniatures et pagination.', domain: 'media', path: '/media/product/{resource_id}', entity: 'media', returns: 'Galerie produit', input: { resource_id: 'integer|Produit', offset: 'integer|Décalage', limit: 'integer|Taille de page' }, required: ['resource_id'] },
  { key: 'get_service_media', label: 'Médias d’un service', desc: 'Renvoie l’image principale et la vidéo réelles d’un service, avec la source du média.', domain: 'media', path: '/media/service/{resource_id}', entity: 'media', returns: 'Médias du service', input: { resource_id: 'integer|Service' }, required: ['resource_id'] },
  { key: 'get_event_media', label: 'Médias d’un événement', desc: 'Renvoie l’affiche de couverture, toutes les photos et toutes les vidéos réellement enregistrées pour un événement. Une liste vide signifie qu’aucun média n’est stocké : rien n’est inventé.', domain: 'media', path: '/media/event/{resource_id}', entity: 'media', returns: 'Affiche + galerie + vidéos', input: { resource_id: 'integer|Événement', offset: 'integer|Décalage', limit: 'integer|Taille de page' }, required: ['resource_id'] },
  { key: 'get_zifek_private_media', label: 'Médias privés (URLs signées)', desc: 'Renvoie les médias d’une ressource dont l’utilisateur authentifié est réellement propriétaire, avec des URLs signées et temporaires. Un non-propriétaire reçoit un refus : aucune URL permanente ni clé de stockage n’est transmise.', domain: 'media', path: '/media/{resource_type}/{resource_id}/private', entity: 'media', permission: 'media.private.read', returns: 'Médias privés + liens signés expirants', input: { resource_type: 'string|Type (product, service, accommodation, event, business, restaurant, guide, transport, activity, annonce, document)', resource_id: 'integer|Identifiant réel', include_images: 'boolean|Inclure les images', include_videos: 'boolean|Inclure les vidéos', include_cover: 'boolean|Inclure la couverture', expires_in: 'integer|Validité du lien en secondes (60 à 3600)', offset: 'integer|Décalage', limit: 'integer|Taille de page' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'add_product_to_cart', label: 'Ajouter un produit au panier', desc: 'Ajoute un produit réel au panier de l’utilisateur authentifié après vérification du stock et du prix.', domain: 'cart', method: 'POST', path: '/cart/items', entity: 'cart', risk: 'medium', returns: 'Panier mis à jour', input: { product_id: 'integer|Produit', quantity: 'integer|Quantité' }, required: ['product_id'], output: MUTATION_OUTPUT },

  // ── ZCalendar : disponibilités réelles ──
  { key: 'search_zcalendar_resources', label: 'Rechercher des ressources ZCalendar', desc: 'Liste les ressources du calendrier réel (services ZCalendar et ressources Core restaurant, guide, transport) avec origine, tarif, capacité et durée de créneau.', domain: 'calendar', path: '/calendar/resources', entity: 'calendar', returns: 'Ressources de calendrier', input: { query: Q, city: CITY, resource_type: 'string|service, restaurant, guide ou transport', limit: 'integer|Limite' } },
  { key: 'get_zcalendar_resource', label: 'Fiche d’une ressource de calendrier', desc: 'Fiche complète d’une ressource de calendrier avec horaires, capacité et lien vers la ressource Zifek Core d’origine.', domain: 'calendar', path: '/calendar/resources/{resource_type}/{resource_id}', entity: 'calendar', returns: 'Fiche calendrier', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'get_zcalendar_availability', label: 'Disponibilité d’un jour', desc: 'Vérifie la disponibilité réelle sur une date en tenant compte des réservations de Zifek AI et des rendez-vous pris.', domain: 'calendar', path: '/calendar/resources/{resource_type}/{resource_id}/availability', entity: 'availability', returns: 'Créneaux du jour', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant', date: DATE, party_size: 'integer|Personnes' }, required: ['resource_type', 'resource_id', 'date'], output: OBJECT_OUTPUT },
  { key: 'get_zcalendar_available_slots', label: 'Créneaux libres sur une période', desc: 'Renvoie jour par jour les créneaux réellement libres sur une période limitée à 30 jours.', domain: 'calendar', path: '/calendar/resources/{resource_type}/{resource_id}/slots', entity: 'availability', returns: 'Créneaux par jour', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant', date_from: DATE, date_to: DATE, party_size: 'integer|Personnes' }, required: ['resource_type', 'resource_id', 'date_from'], output: OBJECT_OUTPUT },
  { key: 'get_zcalendar_schedule', label: 'Horaires du calendrier', desc: 'Renvoie les plages d’ouverture par jour et les fermetures exceptionnelles déclarées.', domain: 'calendar', path: '/calendar/resources/{resource_type}/{resource_id}/schedule', entity: 'calendar', returns: 'Horaires et fermetures', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'get_zcalendar_booking_rules', label: 'Règles de réservation', desc: 'Renvoie les règles réellement appliquées : durée de créneau, capacité, tarif, devise et conditions d’annulation.', domain: 'calendar', path: '/calendar/resources/{resource_type}/{resource_id}/rules', entity: 'calendar', returns: 'Règles de réservation', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'get_zcalendar_booking_quote', label: 'Devis du calendrier', desc: 'Calcule un devis réel pour une ressource de calendrier sans rien réserver.', domain: 'calendar', method: 'POST', path: '/calendar/quote', entity: 'quote', returns: 'Devis', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant', party_size: 'integer|Personnes', quantity: 'integer|Quantité' }, required: ['resource_type', 'resource_id'], output: OBJECT_OUTPUT },
  { key: 'create_zcalendar_booking_preview', label: 'Préparer une réservation ZCalendar', desc: 'Prépare une intention de réservation avec devis et vérification de disponibilité, sans créer de réservation définitive.', domain: 'calendar', method: 'POST', path: '/calendar/preview', entity: 'booking', risk: 'medium', returns: 'Intention + devis', input: { resource_type: 'string|Type', resource_id: 'integer|Identifiant', date: DATE, time: 'string|Heure', guests: 'integer|Personnes' }, required: ['resource_type', 'resource_id'], output: MUTATION_OUTPUT },
  { key: 'get_zcalendar_booking_status', label: 'Statut d’une réservation ZCalendar', desc: 'Renvoie le statut réel d’une réservation de calendrier avec sa référence.', domain: 'calendar', path: '/calendar/bookings/{booking_ref}/status', entity: 'booking', returns: 'Statut', input: { booking_ref: 'string|Référence' }, required: ['booking_ref'], output: OBJECT_OUTPUT },
];

/**
 * Catalogue complet des outils IA du Core (source unique de vérité).
 * Les définitions de coreAgentCatalogExtra complètent/écrasent celles de base
 * (calendrier réel restaurants/guides/transports, proximité, séjours, panier
 * mixte, paiements, compte, espace professionnel, tourisme, tests).
 */
const MERGED_TOOLS = new Map<string, AgentToolDef>();
DRAFTS.map(build).forEach((t) => MERGED_TOOLS.set(t.key, t));
EXTRA_AGENT_TOOLS.forEach((t) => MERGED_TOOLS.set(t.key, t));

export const AGENT_TOOLS: AgentToolDef[] = Array.from(MERGED_TOOLS.values());

export const AGENT_TOOL_COUNT = AGENT_TOOLS.length;

export function toolByKey(key: string): AgentToolDef | undefined {
  return AGENT_TOOLS.find((t) => t.key === key);
}

export function toolsByDomain(domain: AgentToolDomain): AgentToolDef[] {
  return AGENT_TOOLS.filter((t) => t.domain === domain);
}

export function countByDomain(): Record<string, number> {
  const out: Record<string, number> = {};
  AGENT_TOOLS.forEach((t) => { out[t.domain] = (out[t.domain] || 0) + 1; });
  return out;
}

/** Format « function calling » OpenAI / Ollama (utilisable par AnythingLLM). */
export function toOpenAiTools() {
  return AGENT_TOOLS.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.key,
      description: `${t.description} (${t.httpMethod} ${t.path})`,
      parameters: t.input,
    },
  }));
}

/** Format « custom skill » AnythingLLM (nom, description, méthode, endpoint, schéma). */
export function toAnythingLlmSkills(baseUrl = 'https://zifek.fr') {
  return AGENT_TOOLS.map((t) => ({
    name: t.key,
    description: t.description,
    method: t.httpMethod,
    endpoint: `${baseUrl}${t.path}`,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer <ZIFEK_AGENT_TOKEN>' },
    inputSchema: t.input,
    outputSchema: t.output,
    requiresConfirmation: t.requiresConfirmation,
    risk: t.risk,
    permission: t.permission,
  }));
}

/** Format MCP (outils exposés à un serveur Model Context Protocol). */
export function toMcpTools(baseUrl = 'https://zifek.fr') {
  return AGENT_TOOLS.map((t) => ({
    name: t.key,
    description: t.description,
    inputSchema: t.input,
    annotations: {
      title: t.label,
      readOnlyHint: t.httpMethod === 'GET',
      destructiveHint: t.httpMethod === 'DELETE' || t.risk === 'high',
      idempotentHint: t.httpMethod === 'GET' || t.httpMethod === 'PATCH',
    },
    _meta: { method: t.httpMethod, endpoint: `${baseUrl}${t.path}`, permission: t.permission, domain: t.domain },
  }));
}

/* ── Synchronisation du catalogue vers core_ai_tools ── */

export interface CatalogSyncResult {
  total: number;
  inserted: number;
  updated: number;
  error?: string;
}

/**
 * Aligne core_ai_tools sur le catalogue du code. Idempotent : met à jour les
 * lignes existantes et insère les nouvelles. Ne supprime jamais une ligne
 * (les outils désactivés manuellement restent désactivés).
 */
export async function syncAgentCatalogToDb(): Promise<CatalogSyncResult> {
  const result: CatalogSyncResult = { total: AGENT_TOOLS.length, inserted: 0, updated: 0 };
  try {
    const { data: existing, error } = await supabase
      .from('core_ai_tools')
      .select('id, tool_key');
    if (error) throw error;
    const known = new Set((existing || []).map((r) => String((r as { tool_key: string }).tool_key)));

    for (const tool of AGENT_TOOLS) {
      const payload = {
        tool_key: tool.key,
        label: tool.label,
        description: tool.description,
        category: tool.requiresConfirmation ? 'write' : 'read',
        required_permission: tool.permission,
        entity_type: tool.entityType,
        returns: tool.returns,
        domain: tool.domain,
        http_method: tool.httpMethod,
        endpoint: tool.path,
        risk_level: tool.risk,
        requires_confirmation: tool.requiresConfirmation,
        input_schema: tool.input,
        output_schema: tool.output,
        version: 'v1',
      };
      if (known.has(tool.key)) {
        const { error: upErr } = await supabase
          .from('core_ai_tools')
          .update(payload)
          .eq('tool_key', tool.key);
        if (upErr) throw upErr;
        result.updated += 1;
      } else {
        const { error: insErr } = await supabase
          .from('core_ai_tools')
          .insert({ ...payload, is_active: true });
        if (insErr) throw insErr;
        result.inserted += 1;
      }
    }
    return result;
  } catch (e) {
    result.error = e instanceof Error ? e.message : 'Synchronisation impossible.';
    return result;
  }
}

export function riskMeta(risk: RiskLevel | string | null | undefined): { label: string; className: string } {
  switch (risk) {
    case 'high': return { label: 'Risque élevé', className: 'bg-red-100 text-red-800' };
    case 'medium': return { label: 'Risque moyen', className: 'bg-accent-100 text-accent-900' };
    default: return { label: 'Lecture', className: 'bg-secondary-100 text-secondary-900' };
  }
}