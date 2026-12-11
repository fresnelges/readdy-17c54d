import type { AgentToolDef, AgentToolDomain, HttpMethod, JsonSchema, RiskLevel } from '@/lib/coreAgentCatalog';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — EXTENSION DU CATALOGUE (v1.1)
// Outils ajoutés avec la passerelle /api/v1 : calendrier réel
// restaurants / guides / transports, proximité, recommandations,
// séjours multiples, panier mixte, paiements, compte, pro, tourisme.
// Les définitions restent alignées sur ce que la passerelle exécute
// réellement (supabase/functions/core-ai-gateway).
// ─────────────────────────────────────────────────────────────

const OBJECT: JsonSchema = {
  type: 'object',
  description: 'Résultat normalisé du Core',
  properties: {
    ok: { type: 'boolean', description: 'Appel accepté' },
    count: { type: 'integer', description: 'Nombre de résultats' },
    data: { type: 'array', description: 'Résultats', items: { type: 'object' } },
  },
};

interface Extra {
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
  /** Schéma d'entrée réel : « type|description » (comme dans coreAgentCatalog). */
  input?: Record<string, string>;
  required?: string[];
  output?: JsonSchema;
}

const EXTRAS: Extra[] = [
  // Recherche & tourisme
  { key: 'search_restaurants', label: 'Rechercher des restaurants', desc: 'Recherche les restaurants réellement publiés, avec leur calendrier connecté.', domain: 'search', path: '/search/restaurants', entity: 'restaurant', returns: 'Liste de restaurants' },
  { key: 'search_tour_guides', label: 'Rechercher des guides', desc: 'Recherche les guides touristiques par destination et langue, avec calendrier réel.', domain: 'search', path: '/search/guides', entity: 'guide', returns: 'Liste de guides' },
  { key: 'search_transport', label: 'Rechercher un transport', desc: 'Recherche les services de transport publiés (transferts, chauffeurs, navettes).', domain: 'transport', path: '/search/transport', entity: 'transport', returns: 'Liste de transports' },
  { key: 'search_nearby', label: 'Rechercher à proximité', desc: 'Recherche géographique réelle autour d’une position (hébergements, restaurants, guides, transports), triée par distance.', domain: 'search', path: '/search/nearby', permission: 'search.read', entity: 'place', returns: 'Résultats avec distance' },
  { key: 'get_nearby_places', label: 'Lieux à proximité', desc: 'Alias de recherche à proximité.', domain: 'search', path: '/search/nearby', entity: 'place', returns: 'Résultats avec distance' },
  { key: 'get_recommendations', label: 'Recommandations', desc: 'Recommandations calculées côté serveur à partir des favoris et de la ville de l’utilisateur authentifié.', domain: 'search', path: '/recommendations', entity: 'recommendation', returns: 'Liste recommandée' },
  { key: 'get_tourist_recommendations', label: 'Recommandations touristiques', desc: 'Recommandations touristiques personnalisées.', domain: 'search', path: '/recommendations', entity: 'recommendation', returns: 'Liste recommandée' },
  { key: 'search_tourist_attractions', label: 'Attractions touristiques', desc: 'Recherche attractions et événements d’une destination.', domain: 'search', path: '/search/attractions', entity: 'attraction', returns: 'Liste d’attractions' },
  { key: 'search_local_products', label: 'Produits locaux', desc: 'Recherche les produits artisanaux et locaux.', domain: 'product', path: '/search/local-products', entity: 'product', returns: 'Liste de produits' },
  { key: 'search_artisans', label: 'Artisans', desc: 'Recherche les commerces artisanaux.', domain: 'search', path: '/search/artisans', entity: 'business', returns: 'Liste de commerces' },
  { key: 'get_local_experiences', label: 'Expériences locales', desc: 'Expériences proposées par les guides et prestataires.', domain: 'guide', path: '/search/experiences', entity: 'experience', returns: 'Liste d’expériences' },
  { key: 'get_destination_information', label: 'Informations destination', desc: 'Synthèse réelle d’une destination : hébergements, restaurants, guides et événements.', domain: 'guide', path: '/tourism/destinations', entity: 'destination', returns: 'Synthèse destination' },
  { key: 'get_place_opening_hours', label: 'Horaires d’ouverture', desc: 'Horaires réels déclarés dans le calendrier du Core.', domain: 'guide', path: '/tourism/opening-hours', entity: 'hours', returns: 'Horaires' },
  { key: 'create_tourist_itinerary', label: 'Créer un itinéraire', desc: 'Construit un itinéraire cohérent avec réservations préparées étape par étape.', domain: 'trip', method: 'POST', path: '/ai/trips/plan', risk: 'medium', entity: 'trip', returns: 'Itinéraire + étapes' },
  { key: 'optimize_trip_schedule', label: 'Optimiser un itinéraire', desc: 'Ordonne les étapes d’un séjour existant.', domain: 'trip', method: 'POST', path: '/ai/trips/optimize', risk: 'medium', entity: 'trip', returns: 'Programme ordonné' },

  // Restaurant
  { key: 'get_restaurant_details', label: 'Détails d’un restaurant', desc: 'Fiche restaurant avec horaires réels.', domain: 'restaurant', path: '/restaurants/{restaurant_id}', entity: 'restaurant', returns: 'Fiche restaurant' },
  { key: 'get_restaurant_menu', label: 'Menu d’un restaurant', desc: 'Plats et prix publiés.', domain: 'restaurant', path: '/restaurants/{restaurant_id}/menu', entity: 'menu', returns: 'Menu' },
  { key: 'check_table_availability', label: 'Disponibilité d’une table', desc: 'Vérifie les créneaux réels du calendrier restaurant (ouvertures, fermetures, capacité).', domain: 'restaurant', path: '/restaurants/{restaurant_id}/availability', permission: 'booking.read', entity: 'availability', returns: 'Créneaux disponibles' },
  { key: 'get_restaurant_booking_quote', label: 'Devis restaurant', desc: 'Calcule le montant estimé d’une table.', domain: 'restaurant', method: 'POST', path: '/restaurants/quote', permission: 'booking.read', entity: 'quote', returns: 'Devis' },
  { key: 'create_restaurant_booking', label: 'Réserver une table', desc: 'Crée la réservation réelle après confirmation explicite.', domain: 'restaurant', method: 'POST', path: '/restaurants/bookings', permission: 'booking.write', risk: 'high', confirm: true, entity: 'booking', returns: 'Réservation' },
  { key: 'modify_restaurant_booking', label: 'Modifier une table', desc: 'Modifie une réservation de table autorisée.', domain: 'restaurant', method: 'PATCH', path: '/restaurants/bookings/{booking_id}', permission: 'booking.write', risk: 'high', confirm: true, entity: 'booking', returns: 'Réservation mise à jour' },
  { key: 'cancel_restaurant_booking', label: 'Annuler une table', desc: 'Annule une réservation de table autorisée.', domain: 'restaurant', method: 'POST', path: '/restaurants/bookings/{booking_id}/cancel', permission: 'booking.write', risk: 'medium', confirm: true, entity: 'booking', returns: 'Annulation' },
  { key: 'get_restaurant_booking_status', label: 'Statut d’une table', desc: 'Statut réel d’une réservation de table.', domain: 'restaurant', path: '/restaurants/bookings/{booking_id}/status', entity: 'booking', returns: 'Statut' },

  // Guide
  { key: 'get_guide_details', label: 'Détails d’un guide', desc: 'Fiche guide avec langues et horaires réels.', domain: 'guide', path: '/guides/{guide_id}', entity: 'guide', returns: 'Fiche guide' },
  { key: 'get_guide_languages', label: 'Langues du guide', desc: 'Langues réellement déclarées par le guide.', domain: 'guide', path: '/guides/{guide_id}/languages', entity: 'guide', returns: 'Langues' },
  { key: 'check_guide_availability', label: 'Disponibilité d’un guide', desc: 'Vérifie le calendrier réel du guide.', domain: 'guide', path: '/guides/{guide_id}/availability', permission: 'booking.read', entity: 'availability', returns: 'Disponibilité' },
  { key: 'get_guide_quote', label: 'Devis guide', desc: 'Tarif réel de la prestation de guide.', domain: 'guide', method: 'POST', path: '/guides/quote', permission: 'booking.read', entity: 'quote', returns: 'Devis' },
  { key: 'create_guide_booking', label: 'Réserver un guide', desc: 'Réservation réelle après confirmation explicite.', domain: 'guide', method: 'POST', path: '/guides/bookings', permission: 'booking.write', risk: 'high', confirm: true, entity: 'booking', returns: 'Réservation' },
  { key: 'modify_guide_booking', label: 'Modifier un guide', desc: 'Modifie une réservation de guide.', domain: 'guide', method: 'PATCH', path: '/guides/bookings/{booking_id}', permission: 'booking.write', risk: 'high', confirm: true, entity: 'booking', returns: 'Réservation mise à jour' },
  { key: 'cancel_guide_booking', label: 'Annuler un guide', desc: 'Annule une réservation de guide autorisée.', domain: 'guide', method: 'POST', path: '/guides/bookings/{booking_id}/cancel', permission: 'booking.write', risk: 'medium', confirm: true, entity: 'booking', returns: 'Annulation' },

  // Transport
  { key: 'get_transport_options', label: 'Options de transport', desc: 'Options de transport disponibles.', domain: 'transport', path: '/transport/options', entity: 'transport', returns: 'Options' },
  { key: 'check_transport_availability', label: 'Disponibilité transport', desc: 'Vérifie le calendrier réel du service de transport.', domain: 'transport', path: '/transport/availability', permission: 'booking.read', entity: 'availability', returns: 'Disponibilité' },
  { key: 'get_transport_quote', label: 'Devis transport', desc: 'Tarif réel du transport.', domain: 'transport', method: 'POST', path: '/transport/quote', permission: 'booking.read', entity: 'quote', returns: 'Devis' },
  { key: 'create_transport_booking', label: 'Réserver un transport', desc: 'Réservation réelle après confirmation explicite.', domain: 'transport', method: 'POST', path: '/transport/bookings', permission: 'booking.write', risk: 'high', confirm: true, entity: 'booking', returns: 'Réservation' },
  { key: 'modify_transport_booking', label: 'Modifier un transport', desc: 'Modifie une réservation de transport.', domain: 'transport', method: 'PATCH', path: '/transport/bookings/{booking_id}', permission: 'booking.write', risk: 'high', confirm: true, entity: 'booking', returns: 'Réservation mise à jour' },
  { key: 'cancel_transport_booking', label: 'Annuler un transport', desc: 'Annule une réservation de transport autorisée.', domain: 'transport', method: 'POST', path: '/transport/bookings/{booking_id}/cancel', permission: 'booking.write', risk: 'medium', confirm: true, entity: 'booking', returns: 'Annulation' },

  // Réservation unifiée
  { key: 'get_booking', label: 'Détail d’une réservation', desc: 'Renvoie une réservation de l’utilisateur authentifié.', domain: 'booking', path: '/bookings/{booking_id}', permission: 'booking.read', entity: 'booking', returns: 'Réservation' },
  { key: 'get_booking_status', label: 'Statut d’une réservation', desc: 'Statut unifié d’une réservation (draft, held, pending_confirmation, pending_payment, confirmed, failed, cancelled, expired).', domain: 'booking', path: '/bookings/{booking_id}/status', permission: 'booking.read', entity: 'booking', returns: 'Statut', input: { booking_id: 'string|Référence de la réservation' }, required: ['booking_id'] },
  { key: 'update_booking', label: 'Modifier une réservation', desc: 'Modifie une réservation avant confirmation.', domain: 'booking', method: 'PATCH', path: '/bookings/{booking_id}', permission: 'booking.write', risk: 'high', confirm: true, entity: 'booking', returns: 'Réservation mise à jour' },
  { key: 'cancel_booking', label: 'Annuler une réservation', desc: 'Annule une réservation autorisée.', domain: 'booking', method: 'POST', path: '/bookings/{booking_id}/cancel', permission: 'booking.write', risk: 'high', confirm: true, entity: 'booking', returns: 'Annulation' },
  { key: 'get_cancellation_policy', label: 'Politique d’annulation', desc: 'Conditions d’annulation applicables à la ressource.', domain: 'booking', path: '/bookings/{booking_id}/cancellation-policy', permission: 'booking.read', entity: 'policy', returns: 'Politique' },

  // Panier mixte
  { key: 'add_mixed_items_to_cart', label: 'Panier mixte', desc: 'Ajoute produits, services et réservations en une seule opération. L’ajout au panier n’est jamais présenté comme une réservation confirmée.', domain: 'cart', method: 'POST', path: '/cart/mixed', permission: 'cart.write', risk: 'medium', entity: 'cart', returns: 'Panier + rejets', input: { items: 'array|Liste d’éléments {kind, id, quantity, date, time} — kind : produit, annonce, service ou booking' }, required: ['items'] },
  { key: 'get_mixed_cart', label: 'Consulter le panier mixte', desc: 'Panier unifié de l’utilisateur authentifié. Aucun paramètre : le panier est déduit de l’identité (utilisateur du jeton, conversation, ou session_id).', domain: 'cart', path: '/cart', permission: 'cart.read', entity: 'cart', returns: 'Panier', input: {} },
  { key: 'quote_mixed_cart', label: 'Devis panier mixte', desc: 'Total réel du panier de l’identité courante.', domain: 'cart', path: '/cart/quote', permission: 'cart.read', entity: 'cart', returns: 'Total', input: { shipping_code: 'string|Mode de livraison (défaut pickup)' } },
  { key: 'remove_mixed_cart_item', label: 'Retirer une ligne mixte', desc: 'Retire une ligne du panier et annule l’intention associée.', domain: 'cart', method: 'DELETE', path: '/cart/items/{item_id}', permission: 'cart.write', risk: 'medium', entity: 'cart', returns: 'Panier', input: { item_id: 'integer|Identifiant de la ligne du panier' }, required: ['item_id'] },
  { key: 'checkout_mixed_cart', label: 'Valider le panier', desc: 'Crée une session de paiement pour le panier après confirmation.', domain: 'cart', method: 'POST', path: '/cart/checkout', permission: 'cart.write', risk: 'high', confirm: true, entity: 'payment', returns: 'Session' },

  // Paiements
  { key: 'get_checkout_summary', label: 'Récapitulatif de paiement', desc: 'Sous-total, total et lignes du panier de l’identité courante. Aucun paramètre : le panier est déduit de l’identité (utilisateur du jeton, conversation, ou session_id).', domain: 'order', path: '/payments/summary', permission: 'payment.read', entity: 'payment', returns: 'Récapitulatif', input: {} },
  {
    key: 'create_payment_session',
    label: 'Créer une session de paiement',
    desc: 'Crée une session de paiement sécurisée à partir du panier de l’identité courante. Aucune donnée bancaire ne transite par l’agent. Exige params.confirmed = true, sinon la passerelle répond 409 confirmation_required sans créer de session.',
    domain: 'order',
    method: 'POST',
    path: '/payments/sessions',
    permission: 'payment.write',
    risk: 'high',
    confirm: true,
    entity: 'payment',
    returns: 'Session de paiement (objet : référence, montant, statut)',
    input: {
      purpose: 'string|Objet du paiement (cart, trip, booking, subscription)',
      trip_ref: 'string|Référence du séjour quand purpose = trip',
      provider: 'string|Prestataire de paiement demandé',
      confirmed: 'boolean|Doit valoir true après accord explicite de l’utilisateur, sinon 409 confirmation_required',
    },
    required: ['confirmed'],
    output: OBJECT,
  },
  { key: 'get_payment_status', label: 'Statut de paiement', desc: 'Statut réel d’une session de paiement.', domain: 'order', path: '/payments/sessions/{session_ref}', permission: 'payment.read', entity: 'payment', returns: 'Statut', input: { session_ref: 'string|Référence de la session de paiement' }, required: ['session_ref'] },
  { key: 'get_user_invoices', label: 'Mes factures', desc: 'Factures de l’utilisateur authentifié.', domain: 'order', path: '/payments/invoices', permission: 'finance.read', entity: 'invoice', returns: 'Factures' },
  { key: 'request_refund', label: 'Demander un remboursement', desc: 'Crée une demande de remboursement rattachée à une commande possédée.', domain: 'order', method: 'POST', path: '/payments/refunds', permission: 'payment.write', risk: 'high', confirm: true, entity: 'refund', returns: 'Demande' },
  { key: 'get_refund_status', label: 'Statut des remboursements', desc: 'Suivi des demandes de remboursement.', domain: 'order', path: '/payments/refunds', permission: 'payment.read', entity: 'refund', returns: 'Demandes' },

  // Compte utilisateur
  { key: 'get_my_profile', label: 'Mon profil', desc: 'Profil et solde de l’utilisateur authentifié.', domain: 'backoffice', path: '/me/profile', permission: 'account.read', entity: 'account', returns: 'Profil' },
  { key: 'update_my_preferences', label: 'Modifier mes préférences', desc: 'Langue, devise, fuseau horaire et ville.', domain: 'backoffice', method: 'PATCH', path: '/me/preferences', permission: 'account.write', risk: 'medium', entity: 'account', returns: 'Préférences' },
  { key: 'get_my_bookings', label: 'Mes réservations', desc: 'Toutes les réservations de l’utilisateur.', domain: 'booking', path: '/me/bookings', permission: 'booking.read', entity: 'booking', returns: 'Réservations' },
  { key: 'get_my_orders', label: 'Mes commandes', desc: 'Commandes de l’utilisateur authentifié.', domain: 'order', path: '/me/orders', permission: 'orders.read', entity: 'order', returns: 'Commandes' },
  { key: 'get_my_cart', label: 'Mon panier', desc: 'Panier de l’utilisateur authentifié.', domain: 'cart', path: '/me/cart', permission: 'cart.read', entity: 'cart', returns: 'Panier' },
  { key: 'get_my_favorites', label: 'Mes favoris', desc: 'Favoris de l’utilisateur authentifié.', domain: 'backoffice', path: '/me/favorites', permission: 'account.read', entity: 'favorite', returns: 'Favoris' },
  { key: 'add_to_favorites', label: 'Ajouter aux favoris', desc: 'Ajoute une entité aux favoris (idempotent).', domain: 'backoffice', method: 'POST', path: '/me/favorites', permission: 'account.write', risk: 'medium', entity: 'favorite', returns: 'Favori' },
  { key: 'remove_from_favorites', label: 'Retirer des favoris', desc: 'Retire une entité des favoris.', domain: 'backoffice', method: 'DELETE', path: '/me/favorites', permission: 'account.write', risk: 'medium', entity: 'favorite', returns: 'Favori' },
  { key: 'get_my_notifications', label: 'Mes notifications', desc: 'Notifications de l’utilisateur.', domain: 'backoffice', path: '/me/notifications', permission: 'account.read', entity: 'notification', returns: 'Notifications' },
  { key: 'create_support_ticket', label: 'Créer un ticket', desc: 'Ouvre un ticket support réel.', domain: 'backoffice', method: 'POST', path: '/me/tickets', permission: 'account.write', risk: 'medium', entity: 'ticket', returns: 'Ticket' },
  { key: 'get_support_ticket_status', label: 'Statut de mes tickets', desc: 'Suivi des tickets support.', domain: 'backoffice', path: '/me/tickets', permission: 'account.read', entity: 'ticket', returns: 'Tickets' },

  // Espace professionnel
  { key: 'get_my_business', label: 'Mon commerce', desc: 'Fiche et profil public du commerce.', domain: 'backoffice', path: '/business', permission: 'settings.read', entity: 'business', returns: 'Commerce' },
  { key: 'get_business_dashboard', label: 'Tableau de bord commerce', desc: 'Indicateurs réels sur 30 jours (commandes, réservations, revenus, stock faible).', domain: 'backoffice', path: '/business/dashboard', permission: 'settings.read', entity: 'dashboard', returns: 'Indicateurs' },
  { key: 'get_business_sales', label: 'Ventes du commerce', desc: 'Chiffre d’affaires réel.', domain: 'backoffice', path: '/business/sales', permission: 'orders.read', entity: 'sale', returns: 'Ventes' },
  { key: 'get_business_orders', label: 'Commandes du commerce', desc: 'Commandes reçues.', domain: 'backoffice', path: '/business/orders', permission: 'orders.read', entity: 'order', returns: 'Commandes' },
  { key: 'get_business_bookings', label: 'Réservations du commerce', desc: 'Réservations hébergement et calendrier.', domain: 'backoffice', path: '/business/bookings', permission: 'booking.read', entity: 'booking', returns: 'Réservations' },
  { key: 'get_business_inventory', label: 'Stock du commerce', desc: 'Produits et stocks réels.', domain: 'backoffice', path: '/business/inventory', permission: 'products.read', entity: 'stock', returns: 'Stock' },
  { key: 'update_product_stock', label: 'Mettre à jour un stock', desc: 'Modifie le stock d’un produit possédé par l’utilisateur.', domain: 'backoffice', method: 'PATCH', path: '/business/inventory/stock', permission: 'products.write', risk: 'medium', entity: 'stock', returns: 'Stock' },
  { key: 'update_service_availability', label: 'Modifier les disponibilités', desc: 'Met à jour le calendrier d’une ressource possédée (restaurant, guide, transport).', domain: 'backoffice', method: 'PATCH', path: '/business/availability', permission: 'booking.write', risk: 'medium', entity: 'availability', returns: 'Calendrier' },
  { key: 'manage_booking_request', label: 'Gérer une demande de réservation', desc: 'Confirme ou annule une réservation de ressource.', domain: 'backoffice', method: 'POST', path: '/business/bookings/manage', permission: 'booking.write', risk: 'high', confirm: true, entity: 'booking', returns: 'Réservation' },
  { key: 'get_business_analytics', label: 'Analytique commerce', desc: 'Synthèse des performances du commerce.', domain: 'backoffice', path: '/business/analytics', permission: 'settings.read', entity: 'analytics', returns: 'Analytique' },

  // Tests
  { key: 'run_agent_self_test', label: 'Exécuter les tests du Core', desc: 'Exécute réellement les scénarios (recherches, calendriers, proximité, panier, favoris, réservations) et enregistre les résultats.', domain: 'backoffice', method: 'POST', path: '/tests/self-test', permission: 'test.write', risk: 'medium', entity: 'test', returns: 'Résultats par scénario' },
];

const EMPTY_INPUT: JsonSchema = {
  type: 'object',
  description: 'Schéma générique : aucun paramètre spécifique n’est déclaré pour cet outil par le catalogue.',
  properties: {
    q: { type: 'string', description: 'Mots-clés (générique, optionnel)' },
    limit: { type: 'integer', description: 'Limite (générique, optionnelle)' },
  },
  required: [],
};

/** Construit les propriétés JSON Schema depuis « type|description ». */
function buildProps(input?: Record<string, string>): Record<string, JsonSchema> {
  const props: Record<string, JsonSchema> = {};
  Object.entries(input || {}).forEach(([k, v]) => {
    const [type, description] = v.split('|');
    props[k] = { type: type || 'string', description: description || k };
  });
  return props;
}

export const EXTRA_AGENT_TOOLS: AgentToolDef[] = EXTRAS.map((x) => ({
  key: x.key,
  label: x.label,
  description: x.desc,
  domain: x.domain,
  httpMethod: x.method || 'GET',
  path: `/api/v1${x.path}`,
  permission: x.permission || 'search.read',
  risk: x.risk || 'low',
  requiresConfirmation: x.confirm ?? false,
  entityType: x.entity,
  returns: x.returns,
  input: x.input
    ? { type: 'object', properties: buildProps(x.input), required: x.required || [] }
    : EMPTY_INPUT,
  output: x.output || OBJECT,
}));