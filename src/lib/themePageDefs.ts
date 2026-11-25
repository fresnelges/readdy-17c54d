// ── Définition canonique des pages d'un thème Zifek ──────────────────
// Source unique de vérité utilisée par :
//  • le Theme Builder (liste des pages, libellés, icônes) ;
//  • l'import / export de thème (clés acceptées dans pages/*.html) ;
//  • le fichier « code tags » téléchargeable (ZIFEK_THEME_CODE_TAGS.md).

export interface PageDef {
  key: string;
  label: string;
  icon: string;
  description: string;
}

export type ThemePageDef = PageDef;

export const PAGE_DEFS: PageDef[] = [
  { key: 'home', label: 'Page Home', icon: 'ri-home-line', description: "Page d'accueil principale avec hero, sections features, CTA" },
  { key: 'head', label: 'Head', icon: 'ri-html5-line', description: 'Balises head HTML : meta, title, SEO, liens CSS/JS' },
  { key: 'header', label: 'Header', icon: 'ri-layout-top-line', description: 'En-tête du site avec logo et navigation principale' },
  { key: 'navmenu', label: 'Nav Menu', icon: 'ri-menu-line', description: 'Menu de navigation (liens, dropdowns)' },
  { key: 'footer', label: 'Footer', icon: 'ri-layout-bottom-line', description: 'Pied de page avec liens, copyright, réseaux sociaux' },
  { key: 'apropos', label: 'Page À propos', icon: 'ri-information-line', description: "Page présentant l'entreprise, son histoire, sa mission" },
  { key: 'blog', label: 'Page Blog', icon: 'ri-article-line', description: 'Liste des articles de blog avec grille et pagination' },
  { key: 'detailsblog', label: 'Détail Blog', icon: 'ri-file-text-line', description: 'Page article unique avec contenu, auteur, date' },
  { key: 'booking', label: 'Page Booking', icon: 'ri-calendar-check-line', description: 'Page de réservation avec calendrier et formulaire' },
  { key: 'bookingsuccess', label: 'Booking Success', icon: 'ri-check-double-line', description: 'Page de confirmation après réservation réussie' },
  { key: 'conditionsdutilisation', label: 'Conditions', icon: 'ri-file-list-3-line', description: "Conditions générales d'utilisation et mentions légales" },
  { key: 'connexion', label: 'Page Connexion', icon: 'ri-login-circle-line', description: 'Page de connexion utilisateur (email + mot de passe)' },
  { key: 'login', label: 'Page Login', icon: 'ri-login-box-line', description: 'Page login alternative / formulaire simplifié' },
  { key: 'creationcompte', label: 'Création Compte', icon: 'ri-user-add-line', description: "Page d'inscription nouveau client" },
  { key: 'contact', label: 'Page Contact', icon: 'ri-mail-line', description: 'Page contact avec formulaire, adresse, carte' },
  { key: 'detailsform', label: 'Détail Formulaire', icon: 'ri-survey-line', description: 'Affichage détaillé des réponses à un formulaire' },
  { key: 'detailsproduit', label: 'Détail Produit', icon: 'ri-shopping-bag-3-line', description: "Page détail d'un produit (images, description, prix)" },
  { key: 'detailsproduits', label: 'Détail Produits', icon: 'ri-store-2-line', description: 'Vue détaillée multiple produits / comparaison' },
  { key: 'detailsservice', label: 'Détail Service', icon: 'ri-service-line', description: "Page détail d'un service avec description et tarifs" },
  { key: 'equipe', label: 'Page Équipe', icon: 'ri-team-line', description: "Présentation de l'équipe avec photos et bios" },
  { key: 'fichierai', label: 'Fichier AI', icon: 'ri-robot-line', description: 'Page de gestion des fichiers générés par IA' },
  { key: 'panier', label: 'Page Panier', icon: 'ri-shopping-cart-line', description: 'Panier avec liste produits, quantités, total' },
  { key: 'politique', label: 'Politique', icon: 'ri-shield-check-line', description: 'Politique de confidentialité et protection des données' },
  { key: 'service', label: 'Page Services', icon: 'ri-briefcase-line', description: 'Liste des services proposés avec descriptions' },
  { key: 'produits', label: 'Boutique / Produits', icon: 'ri-store-line', description: 'Catalogue produits avec grille, filtres et recherche' },
  { key: 'hebergement', label: 'Page Hébergements', icon: 'ri-hotel-line', description: "Recherche d'hébergements (hôtels, riads, villas…) avec filtres par type et réservation" },
  { key: 'evenement', label: 'Page Événements', icon: 'ri-calendar-event-line', description: 'Agenda des événements du commerce avec dates et descriptions' },
  { key: 'project', label: 'Page Projet', icon: 'ri-folder-line', description: 'Portfolio / projets réalisés avec galerie' },
  { key: 'recuperation', label: 'Récupération', icon: 'ri-key-line', description: 'Page de récupération de mot de passe / compte' },
  { key: 'resetpassword', label: 'Reset Password', icon: 'ri-lock-password-line', description: 'Formulaire de réinitialisation du mot de passe' },
  { key: 'retours', label: 'Page Retours', icon: 'ri-arrow-go-back-line', description: 'Politique de retour et formulaire de demande de retour' },
  { key: 'workspacepublic', label: 'Workspace Public', icon: 'ri-global-line', description: 'Espace de travail public / page communauté' },
  { key: 'marketplace', label: 'Marketplace', icon: 'ri-store-2-line', description: 'Place de marché : tous les produits de tous les vendeurs' },
  { key: 'marketplace-seller', label: 'Page Vendeur', icon: 'ri-user-star-line', description: 'Vitrine vendeur : ses produits, son profil, ses stats' },
  { key: 'marketplace-customer', label: 'Page Client', icon: 'ri-user-heart-line', description: 'Tableau de bord client : commandes, favoris, messages' },
  { key: 'faq', label: 'Page FAQ', icon: 'ri-question-answer-line', description: 'Foire Aux Questions avec accordéon dépliable' },
  { key: 'gallery', label: 'Page Galerie', icon: 'ri-gallery-line', description: 'Galerie d\'images avec lightbox et filtres' },
];

/** Liste complète par défaut (utilisée quand un fichier de référence n'en définit aucune). */
export const DEFAULT_THEME_PAGES: ThemePageDef[] = PAGE_DEFS;

/**
 * Construit une définition de page à partir d'une clé et d'un libellé.
 * L'icône et la description sont reprises du catalogue officiel ; si la clé
 * est inconnue (clé personnalisée d'un fichier de référence), on retombe sur
 * des valeurs neutres pour ne jamais casser l'éditeur.
 */
export function buildPageDef(key: string, label?: string): ThemePageDef {
  const found = PAGE_DEFS.find((p) => p.key === key);
  return {
    key,
    label: (label && label.trim()) || found?.label || key,
    icon: found?.icon || 'ri-file-line',
    description: found?.description || '',
  };
}

/** Clés de pages acceptées dans un ZIP de thème (pages/<cle>.html). */
export const THEME_PAGE_KEYS: string[] = PAGE_DEFS.map((p) => p.key);

/** Libellés par clé de page (utilisé à l'import d'un thème). */
export const THEME_PAGE_LABELS: Record<string, string> = PAGE_DEFS.reduce<Record<string, string>>((acc, p) => {
  acc[p.key] = p.label;
  return acc;
}, {});

/** Retrouve la définition d'une page, ou undefined. */
export function findPageDef(key: string): PageDef | undefined {
  return PAGE_DEFS.find((p) => p.key === key);
}