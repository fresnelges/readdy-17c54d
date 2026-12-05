// ── Catalogue canonique des template tags Zifek ──────────────────────
// Source unique de vérité utilisée par :
//  • la page de documentation (ThemeTagsReference)
//  • l'aperçu de l'éditeur (substitution des tags par un rendu d'exemple)
//  • le prompt IA (via la liste ci-dessous)

export type ThemeTagCategory = 'simple' | 'block' | 'marketplace';

export interface ThemeTagDef {
  /** Nom sans accolades, ex: "contact_form" */
  name: string;
  category: ThemeTagCategory;
  /** Exemple d'utilisation affiché (avec accolades) */
  usage: string;
  /** Description courte de ce que le tag affiche */
  description: string;
  /** Valeur d'exemple pour les tags simples (substitution dans l'aperçu) */
  sampleText?: string;
  /** Peut recevoir l'attribut limit="N" */
  supportsLimit?: boolean;
  /** Attributs supplémentaires supportés */
  extraAttrs?: string[];
}

export const THEME_TAGS: ThemeTagDef[] = [
  // ── Balises simples (remplacement texte) ──
  { name: 'site_name', category: 'simple', usage: '{{site_name}}', description: 'Nom du commerce / de la boutique', sampleText: 'Atelier Beldi' },
  { name: 'site_description', category: 'simple', usage: '{{site_description}}', description: 'Description courte du site', sampleText: 'Artisanat marocain fait main, livré partout au Maroc.' },
  { name: 'site_logo', category: 'simple', usage: '{{site_logo}}', description: 'Logo du commerce (image + nom)', sampleText: 'Atelier Beldi' },
  { name: 'site_phone', category: 'simple', usage: '{{site_phone}}', description: 'Téléphone de contact', sampleText: '+212 6 12 34 56 78' },
  { name: 'site_email', category: 'simple', usage: '{{site_email}}', description: 'Email de contact', sampleText: 'contact@atelierbeldi.ma' },
  { name: 'site_address', category: 'simple', usage: '{{site_address}}', description: 'Adresse complète du commerce', sampleText: '12 rue des Artisans, Marrakech' },
  { name: 'site_about', category: 'simple', usage: '{{site_about}}', description: 'Texte « À propos » de la boutique', sampleText: 'Depuis 2015, nous façonnons des pièces uniques en cuir et en laiton.' },
  { name: 'year', category: 'simple', usage: '{{year}}', description: 'Année courante (copyright)', sampleText: '2026' },
  { name: 'site_url', category: 'simple', usage: '{{site_url}}', description: 'URL publique du site (canonical)', sampleText: 'https://atelierbeldi.zifek.fr' },

  // ── Balises de blocs (rendu complet) ──
  { name: 'products', category: 'block', usage: '{{products}}', description: 'Grille des produits de la boutique (avec panier)', supportsLimit: true },
  { name: 'featured_products', category: 'block', usage: '{{featured_products limit="6"}}', description: 'Sélection de produits mis en avant', supportsLimit: true },
  { name: 'services', category: 'block', usage: '{{services}}', description: 'Liste des services proposés', supportsLimit: true },
  { name: 'blog_posts', category: 'block', usage: '{{blog_posts}}', description: 'Derniers articles de blog', supportsLimit: true },
  { name: 'partners', category: 'block', usage: '{{partners}}', description: 'Partenaires du commerce', supportsLimit: true },
  { name: 'team', category: 'block', usage: '{{team}}', description: "Membres de l'équipe", supportsLimit: true },
  { name: 'portfolio', category: 'block', usage: '{{portfolio}}', description: 'Projets / réalisations', supportsLimit: true },
  { name: 'organigramme', category: 'block', usage: '{{organigramme}}', description: "Organigramme du commerce ou de l'association : assemblée, bureau, conseil, commissions, responsables et mandats" },
  { name: 'sport_teams', category: 'block', usage: '{{sport_teams}}', description: "Équipes sportives du commerce (application SPORT TEAM) : chaque équipe affiche son effectif avec nom et poste de chaque joueur ; un clic ouvre la fiche publique du joueur (photos, vidéos, statistiques).", supportsLimit: true },
  { name: 'sport_team_players', category: 'block', usage: '{{sport_team_players limit="10"}}', description: "Tous les joueurs du commerce (SPORT TEAM) en grille : photo, nom et poste, avec lien vers la fiche détaillée de chaque joueur.", supportsLimit: true },
  { name: 'testimonials', category: 'block', usage: '{{testimonials}}', description: 'Témoignages clients', supportsLimit: true },
  { name: 'stats', category: 'block', usage: '{{stats}}', description: 'Chiffres clés du commerce : produits, services, projets et réalisations (comptés en direct)', supportsLimit: true },
  { name: 'stat_products', category: 'block', usage: '{{stat_products}}', description: 'Nombre réel de produits actifs du commerce. Affiche le chiffre seul : à placer dans un titre, un texte ou une carte. Attributs : suffix="+", label="Produits"', extraAttrs: ['suffix', 'label'] },
  { name: 'stat_services', category: 'block', usage: '{{stat_services}}', description: 'Nombre réel de services du commerce (chiffre seul). Attributs : suffix, label', extraAttrs: ['suffix', 'label'] },
  { name: 'stat_projects', category: 'block', usage: '{{stat_projects}}', description: 'Nombre réel de projets créés dans GestionPro (chiffre seul). Attributs : suffix, label', extraAttrs: ['suffix', 'label'] },
  { name: 'stat_portfolio', category: 'block', usage: '{{stat_portfolio}}', description: 'Nombre réel de réalisations du portfolio (chiffre seul). Attributs : suffix, label', extraAttrs: ['suffix', 'label'] },
  { name: 'contact_form', category: 'block', usage: '{{contact_form}}', description: 'Formulaire de contact relié à vos emails' },
  { name: 'booking_form', category: 'block', usage: '{{booking_form}}', description: 'Formulaire de réservation de rendez-vous' },
  { name: 'faq', category: 'block', usage: '{{faq}}', description: 'Foire aux questions dépliable', supportsLimit: true },
  { name: 'gallery', category: 'block', usage: '{{gallery limit="12"}}', description: "Galerie d'images avec visionneuse", supportsLimit: true },
  { name: 'hebergements', category: 'block', usage: '{{hebergements limit="6"}}', description: "Hébergements publiés du marchand (hôtels, riads, villas, appartements, chambres…) avec lien vers la fiche de réservation", supportsLimit: true },
  { name: 'hebergement_search', category: 'block', usage: '{{hebergement_search}}', description: "Barre de recherche d'hébergements : ville, voyageurs, dates + filtres par type (hôtel, riad, villa…) et grille de résultats", supportsLimit: true },
  { name: 'events', category: 'block', usage: '{{events limit="6"}}', description: "Événements / rendez-vous du commerce (titre, date, lieu) avec lien vers la page Événements", supportsLimit: true },
  { name: 'formations', category: 'block', usage: '{{formations limit="6"}}', description: "Formations en ligne du commerce : chaque carte ouvre la fiche de la formation où le visiteur peut s'inscrire (gratuit) ou payer en ligne", supportsLimit: true },
  { name: 'categories', category: 'block', usage: '{{categories}}', description: "Toutes les catégories du commerce sous forme de filtres : produits, services et types d'hébergement" },
  { name: 'restauration', category: 'block', usage: '{{restauration limit="8"}}', description: "Carte du restaurant : plats, menus et boissons issus des catégories de restauration du catalogue", supportsLimit: true },
  { name: 'default_form', category: 'block', usage: '{{default_form}}', description: "Formulaire par défaut du commerçant (celui créé dans Formulaires) avec bouton « Remplir le formulaire »" },
  { name: 'hero_banners', category: 'block', usage: '{{hero_banners}}', description: "Bannières d'accueil du marchand (slider automatique si plusieurs, ou simple image). Cible une bannière précise avec index=\"N\" (position) ou banner=\"ID\".", supportsLimit: true, extraAttrs: ['index', 'banner'] },

  // ── Balises natives de barre de navigation ──
  { name: 'custom_blocks', category: 'block', usage: '{{custom_blocks}}', description: 'Tous les blocs personnalisés activés du marchand (titre, description, bouton, image, arrière-plan texture ou image), dans l’ordre défini dans Blocs de la page d’accueil.', supportsLimit: false },
  { name: 'custom_block', category: 'block', usage: '{{custom_block id="bloc-123"}}', description: 'UN bloc personnalisé précis, ciblé par son identifiant (visible dans le dashboard → Blocs de la page d’accueil). Idéal pour placer un bloc à un endroit choisi du thème.', extraAttrs: ['id'] },

  { name: 'account_button', category: 'block', usage: '{{account_button}}', description: "Bouton compte NATIF dans la barre de navigation : affiche le NOM D'UTILISATEUR connecté (avec avatar et lien vers l'espace compte) et le bouton « Connexion » uniquement lorsque la session est fermée. À utiliser à la place d'un bouton « Se connecter » codé en dur." },
  { name: 'cart_button', category: 'block', usage: '{{cart_button}}', description: 'Bouton panier natif avec compteur d’articles en temps réel, dans la barre de navigation.' },

  // ── Balises Marketplace ──
  { name: 'marketplace_products', category: 'marketplace', usage: '{{marketplace_products}}', description: 'Toutes les annonces de la marketplace', supportsLimit: true },
  { name: 'marketplace_sellers', category: 'marketplace', usage: '{{marketplace_sellers limit="8"}}', description: 'Vitrine des vendeurs de la marketplace', supportsLimit: true },
  { name: 'marketplace_search', category: 'marketplace', usage: '{{marketplace_search placeholder="Rechercher..."}}', description: 'Barre de recherche marketplace', extraAttrs: ['placeholder'] },
  { name: 'marketplace_categories', category: 'marketplace', usage: '{{marketplace_categories}}', description: 'Catégories de la marketplace' },
];

export const THEME_TAG_CATEGORY_LABELS: Record<ThemeTagCategory, string> = {
  simple: 'Balises simples',
  block: 'Balises de blocs',
  marketplace: 'Balises Marketplace',
};

export const THEME_TAG_CATEGORY_HINTS: Record<ThemeTagCategory, string> = {
  simple: 'Remplacées par du texte / une image issue des données du commerce.',
  block: 'Remplacées par un composant complet (grille, formulaire, liste…) avec gestion du chargement et des états vides.',
  marketplace: 'Remplacées par les composants propres aux thèmes de type marketplace (vendeurs, annonces).',
};

/** Table de correspondance nom → tag simple (pour la substitution d'aperçu). */
export const SIMPLE_TAG_SAMPLES: Record<string, string> = THEME_TAGS
  .filter((t) => t.category === 'simple')
  .reduce<Record<string, string>>((acc, t) => {
    acc[t.name] = t.sampleText || '';
    return acc;
  }, {});