// ============================================================
// Définition des pages d'un thème Zifek.
// Sert de repli lorsque le fichier de référence ne fournit pas
// explicitement sa propre liste de pages.
// ============================================================

export interface ThemePageDef {
  key: string;
  label: string;
  icon: string;
  description: string;
}

export const DEFAULT_THEME_PAGES: ThemePageDef[] = [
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
  { key: 'hebergement', label: 'Page Hébergements', icon: 'ri-hotel-line', description: "Recherche d'hébergements (hôtels, riads, villas…) avec filtres et réservation" },
  { key: 'evenement', label: 'Page Événements', icon: 'ri-calendar-event-line', description: 'Agenda des événements du commerce avec dates et description' },
  { key: 'project', label: 'Page Projet', icon: 'ri-folder-line', description: 'Portfolio / projets réalisés avec galerie' },
  { key: 'recuperation', label: 'Récupération', icon: 'ri-key-line', description: 'Page de récupération de mot de passe / compte' },
  { key: 'resetpassword', label: 'Reset Password', icon: 'ri-lock-password-line', description: 'Formulaire de réinitialisation du mot de passe' },
  { key: 'retours', label: 'Page Retours', icon: 'ri-arrow-go-back-line', description: 'Politique de retour et formulaire de demande de retour' },
  { key: 'workspacepublic', label: 'Workspace Public', icon: 'ri-global-line', description: 'Espace de travail public / page communauté' },
  { key: 'marketplace', label: 'Marketplace', icon: 'ri-store-2-line', description: 'Place de marché : tous les produits de tous les vendeurs' },
  { key: 'marketplace-seller', label: 'Page Vendeur', icon: 'ri-user-star-line', description: 'Vitrine vendeur : ses produits, son profil, ses stats' },
  { key: 'marketplace-customer', label: 'Page Client', icon: 'ri-user-heart-line', description: 'Tableau de bord client : commandes, favoris, messages' },
  { key: 'faq', label: 'Page FAQ', icon: 'ri-question-answer-line', description: 'Foire Aux Questions avec accordéon dépliable' },
  { key: 'gallery', label: 'Page Galerie', icon: 'ri-gallery-line', description: "Galerie d'images avec lightbox et filtres" },
];

/** Icône de repli quand une clé de page n'est pas connue. */
export const FALLBACK_PAGE_ICON = 'ri-file-line';

/**
 * Construit une définition de page complète (icône + description) à partir
 * d'une clé et d'un libellé, en réutilisant les métadonnées connues.
 */
export function buildPageDef(key: string, label: string): ThemePageDef {
  const known = DEFAULT_THEME_PAGES.find((p) => p.key === key);
  if (known) return { ...known, label: label || known.label };
  return {
    key,
    label: label || key,
    icon: FALLBACK_PAGE_ICON,
    description: `Page « ${label || key} » définie par le fichier de référence.`,
  };
}