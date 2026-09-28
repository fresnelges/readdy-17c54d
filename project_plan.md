# ZIFEK - Plateforme SaaS Multi-Tenant

## 1. Description du Projet

ZIFEK est une plateforme SaaS multi-tenant permettant à quiconque de créer et gérer :
- Un site e-commerce (produits physiques et numériques)
- Un site vitrine
- Un site de services / prestations
- Une marketplace

Sans aucune connaissance technique. ZIFEK combine les fonctionnalités de Shopify, Wix, WordPress, et Fiverr dans une seule plateforme.

**Public cible :** Entrepreneurs, commerçants, prestataires de services, créateurs de contenu, agences.

**Valeur principale :** Créer un business en ligne complet (site + produits/services + paiements + réservations) en quelques minutes grâce à l'IA intégrée.

## 2. Structure des Pages

### Site Public ZIFEK (landing page)
- `/` - Page d'accueil ZIFEK (hero, fonctionnalités, tarifs, témoignages, FAQ)
- `/pricing` - Tarifs détaillés
- `/features` - Fonctionnalités
- `/contact` - Contact
- `/login` - Connexion
- `/register` - Inscription

### Dashboard Marchand (après connexion)
- `/dashboard` - Tableau de bord principal
- `/dashboard/products` - Gestion produits
- `/dashboard/services` - Gestion services
- `/dashboard/orders` - Commandes
- `/dashboard/customers` - Clients
- `/dashboard/payments` - Paiements
- `/dashboard/store/settings` - Paramètres boutique
- `/dashboard/store/theme` - Personnalisation thème
- `/dashboard/store/pages` - Pages CMS
- `/dashboard/blog` - Blog
- `/dashboard/media` - Médias
- `/dashboard/analytics` - Statistiques
- `/dashboard/apps` - App Store
- `/dashboard/settings` - Paramètres compte

### Boutique Publique (vue client)
- `/store/:subdomain` - Page d'accueil boutique
- `/store/:subdomain/products` - Produits
- `/store/:subdomain/product/:id` - Détail produit
- `/store/:subdomain/services` - Services
- `/store/:subdomain/service/:id` - Détail service
- `/store/:subdomain/booking` - Réservation
- `/store/:subdomain/cart` - Panier
- `/store/:subdomain/checkout` - Paiement
- `/store/:subdomain/page/:slug` - Pages CMS

## 3. Fonctionnalités Principales

- [x] Site vitrine ZIFEK (landing page) ✅
- [x] Authentification (login/register) compatible mots de passe MD5 ✅
- [x] Dashboard marchand avec tableau de bord ✅
- [x] Multi-tenant : Sous-domaines (username.zifek.fr) et domaines personnalisés ✅
- [ ] Gestion de produits (CRUD, variantes, stock, images)
- [ ] Gestion de services (CRUD, packs, tarifs, réservation)
- [ ] Gestion des commandes
- [ ] Gestion des clients
- [ ] Système de paiement multi-passerelles
- [ ] CMS intégré (pages, blog)
- [ ] Gestion des médias
- [ ] Personnalisation de thème (couleurs, polices, layout)
- [ ] Multi-langues (FR, EN, AR, ES)
- [ ] Sous-domaines pour chaque boutique
- [ ] IA intégrée (génération de contenu, logos, descriptions)
- [ ] Système d'abonnement SaaS
- [ ] Statistiques et analytics
- [ ] App Store / marketplace d'applications

## 4. Modèle de Données

### Table: users (existante - schéma imposé)
| Champ | Type | Description |
|-------|------|-------------|
| id | int(11) PK | Identifiant unique |
| user_name | varchar(255) | Nom d'utilisateur |
| password | varchar(255) | Mot de passe (MD5 ou bcrypt) |
| name | varchar(255) | Nom complet |
| email | varchar(255) | Email (utilisé pour connexion) |
| genre | varchar(255) | Genre |
| type | varchar(255) | Type d'utilisateur |
| typecompte | int(11) | Type de compte |
| nomcommerce | varchar(255) | Nom de la boutique |
| telephone | varchar(255) | Téléphone |
| pays/ville/quartier/adresse | varchar(255) | Adresse |
| description | longtext | Description |
| monaie | varchar(255) | Devise |
| langue | varchar(255) | Langue |
| theme | varchar(255) | Thème actif |
| package | int(11) | Plan d'abonnement |
| active | int(11) | Compte actif/inactif |
| datecreation | datetime | Date de création |

### Table: products
| Champ | Type | Description |
|-------|------|-------------|
| id | uuid PK | Identifiant |
| user_id | int FK | Propriétaire |
| name | varchar(255) | Nom |
| description | text | Description |
| price | decimal | Prix |
| category | varchar(255) | Catégorie |
| type | enum | physical/digital/service |
| stock | int | Stock |
| images | jsonb | Images |
| variants | jsonb | Variantes |
| active | boolean | Actif |
| created_at | timestamp | Date création |

### Table: orders
### Table: services
### Table: bookings
### Table: stores (paramètres boutique)
### Table: subscriptions

### Table: user_closet
| Champ | Type | Description |
|-------|------|-------------|
| id | bigint PK | Identifiant |
| user_id | integer FK | Propriétaire |
| name | text | Nom du vêtement |
| category | text | Catégorie (haut/milieu/bas/chapeaux/accessoires) |
| photos | jsonb | URLs des photos |
| description | text | Description |
| marque | text | Marque |
| couleur | text | Couleur |
| taille | text | Taille |
| created_at | timestamp | Date création |
| updated_at | timestamp | Date modification |

### Modèle d'appartenance (ownership) — produits / services / équipe / partenaires / portfolio / blog

Chaque contenu créé par un utilisateur est rattaché à **deux** identifiants :
- **`owner`** (int) = la personne qui a créé le contenu (`users.id`).
- **`idcommerce`** (int) = la boutique à laquelle le contenu appartient.
  - Commerçant propriétaire → son propre `id`.
  - Membre du staff → l'id du commerçant propriétaire (`users.idcommerce`).

Ces deux champs sont tamponnés à chaque création, et les listes filtrent par `idcommerce`
pour que toute l'équipe d'une boutique partage le même contenu. Le calcul est centralisé dans
`src/lib/ownership.ts` (`getCommerceId`, `getOwnerId`, `getOwnership`) et `users.idcommerce`
est exposé via `useAuth` (`ZifekUser.idcommerce`).

Tables concernées : `product_items`, `nospartenairesservices`, `equipe`, `partenaires`,
`portfolio`, `blog_articles` (colonne `idcommerce` ajoutée ; `blog_articles.author_id` joue le rôle de `owner`).

## 5. Backend / Intégrations Tiers

- **Supabase** : Base de données, authentification, stockage fichiers, edge functions
- **Stripe** : Paiements en ligne
- **PayPal** : Paiements en ligne
- **SendGrid/Resend** : Emails transactionnels
- **OpenAI/Claude** : Fonctionnalités IA

## 6. Plan de Développement par Phases

### Phase 1 : Site Vitrine ZIFEK (Page d'accueil)
- **Objectif** : Créer une landing page professionnelle et impressionnante qui présente ZIFEK
- **Livrables** : Hero, fonctionnalités, types d'activités, tarifs, témoignages, FAQ, CTA, footer
- **Pages** : `/` uniquement pour l'instant

### Phase 2 : Connexion Supabase + Base de données ✅
- **Objectif** : Connecter Supabase et créer les tables
- **Livrables** : Tables users, products, services, stores, subscriptions, RLS policies

### Phase 3 : Authentification ✅
- **Objectif** : Login/Register compatible avec les mots de passe MD5 existants
- **Livrables** : Pages login, register, flux auth complet

### Phase 4 : Dashboard Marchand
- **Objectif** : Interface de gestion principale
- **Livrables** : Dashboard, navigation, sidebar

### Phase 5 : Gestion Produits & Services
- **Objectif** : CRUD complet produits et services
- **Livrables** : Pages de gestion, formulaires, listes

### Phase 6 : Storefront Public (Multi-Tenant) ✅
- **Objectif** : Vitrine publique des boutiques avec sous-domaines
- **Livrables** : 
  - [x] Détection de sous-domaine (username.zifek.fr)
  - [x] Résolution du tenant via user_name
  - [x] Support des domaines personnalisés (websitedomain)
  - [x] Pages boutique : Accueil, Produits, Services, Partenaires, Portfolio, Équipe
  - [x] Filtrage du contenu par propriétaire (owner)
  - [x] Navigation et footer personnalisés par tenant
  - [x] Chargement du thème actif du marchand
- **Architecture** :
  - `src/hooks/useTenant.tsx` : Hook de détection et résolution du tenant
  - `src/pages/tenant/TenantStore.tsx` : Routeur de la boutique tenant
  - `src/pages/tenant/TenantNavbar.tsx` : Navigation du tenant
  - `src/pages/tenant/TenantFooter.tsx` : Footer du tenant
  - `src/pages/tenant/TenantHome.tsx` : Page d'accueil du tenant
  - Pages publiques modifiées pour filtrer par `owner` quand en mode tenant

### Phase 6.5 : Comptes Clients (Utilisateurs Normaux) ✅
- **Objectif** : Permettre aux utilisateurs lambda de créer un compte simple (sans boutique ni sous-domaine) et de se connecter sur tous les sites Zifek
- **Livrables** :
  - [x] Inscription client (`/register-client`) — formulaire simplifié
  - [x] Connexion client (`/login-client`) — interface dédiée
  - [x] Espace client (`/mon-compte`) — gestion de fichiers, profil, achats
  - [x] **Mon Armoire** — CRUD de vêtements avec photos, catégories (Haut, Milieu, Bas, Chapeaux, Accessoires), marque, couleur, taille
  - [x] **Chat IA Zifek** — Assistant connecté à toute la base Zifek (services, réservations, boutiques, produits) via edge function `zifek-client-chat`. Utilise les APIs IA configurées dans le panel admin (table `zifek`) : xAI (Grok) → OpenRouter → OpenAI → Ollama, avec fallback keyword search si aucune API n'est configurée.
  - [x] Différenciation pro/client dans la Navbar principale
  - [x] Redirection automatique selon le type de compte (typecompte=6 → /mon-compte)
  - [x] **SSO Cross-Domain** — Cookie partagé sur `.zifek.fr` pour session active sur tous les sous-domaines. Connexion sur un site → automatiquement connecté sur zifek.fr et vice-versa.
- **Architecture** :
  - `src/hooks/useAuth.tsx` : Méthode `registerClient` sans création de sous-domaine/thème
  - `src/pages/auth/register-client/page.tsx` : Inscription client
  - `src/pages/auth/login-client/page.tsx` : Connexion client
  - `src/pages/client/dashboard/page.tsx` : Dashboard client (5 onglets : Fichiers, Armoire, Chat IA, Profil, Achats)
  - `src/pages/client/dashboard/components/ClosetTab.tsx` : Gestion de l'armoire (table `user_closet`)
  - `src/pages/client/dashboard/components/ClientChatTab.tsx` : Chat IA (edge function `zifek-client-chat`)
  - `src/pages/home/components/Navbar.tsx` : Liens séparés pro/client
  - `src/hooks/useSSO.ts` : Gestion du cookie SSO cross-domain (set/get/clear sur `.zifek.fr`)

### Phase 7 : Paiements
- **Objectif** : Intégration Stripe et autres passerelles
- **Livrables** : Checkout, gestion paiements

### Phase 8 : CMS & Blog
### Phase 9 : IA Intégrée
### Phase 10 : App Store & Marketplace

### Phase 10.5 : App Builder (Builder no-code d'apps) ✅
- **Objectif** : Permettre au superadmin de construire le contenu d'une app (pages, blocs, formulaires, données, réglages) sans code, et de le rendre dynamiquement côté commerçant.
- **Livrables** :
  - [x] Bouton « Configurer l'app » sur chaque carte du catalogue (`/superadmin/apps`)
  - [x] Page builder `/superadmin/apps/:id` avec 4 onglets : Pages, Formulaires, Données, Réglages
  - [x] Pages composées de blocs (titre, texte, image, liste, formulaire, tableau, espace)
  - [x] Formulaires avec champs (drag/ajout, réordonnancement, options, obligatoire)
  - [x] Tables de données avec champs + saisie de lignes (CRUD)
  - [x] Réglages typés (texte, nombre, interrupteur, choix)
  - [x] Rendu dynamique côté commerçant via route catch-all `/dashboard/{nompage}`
- **Tables créées** : `app_pages`, `app_blocks`, `app_forms`, `app_form_fields`, `app_form_responses`, `app_tables`, `app_table_fields`, `app_table_rows`, `app_settings`
- **Architecture** :
  - `src/pages/superadmin/apps/builder/page.tsx` : page builder (onglets)
  - `src/pages/superadmin/apps/builder/constants.ts` : types + constantes (blocs, champs, réglages)
  - `src/pages/superadmin/apps/builder/components/PagesPanel.tsx` : gestion des pages
  - `src/pages/superadmin/apps/builder/components/BlockEditor.tsx` : éditeur de blocs
  - `src/pages/superadmin/apps/builder/components/FormsPanel.tsx` : gestion des formulaires
  - `src/pages/superadmin/apps/builder/components/DataPanel.tsx` : gestion des données
  - `src/pages/superadmin/apps/builder/components/SettingsPanel.tsx` : gestion des réglages
  - `src/pages/dashboard/app/dynamic/page.tsx` : rendu dynamique de l'app côté commerçant

### Phase 11 : Zifek Crédit (Carnet de crédit numérique) ✅
- **Objectif** : Remplacer le carnet de crédit papier des commerces de proximité (hanout / épicerie) par un carnet numérique simple et mobile-first, tout en offrant au client un portail privé pour suivre son solde.
- **Livrables** :
  - [x] Module marchand `/dashboard/credit` (Tableau de bord, Carnet, Clients, Rapports, Réglages)
  - [x] Clients créés sans compte Zifek, puis invitables / rattachables
  - [x] Profil client `/dashboard/credit/customer/:id` (solde, plafond, dispo, échéance, historique complet)
  - [x] Transactions immuables : CREDIT / PAYMENT / ADJUSTMENT (jamais de réécriture ; correction = écriture d'un ajustement référençant l'opération)
  - [x] Paiements partiels, plafond de crédit, date de paiement habituelle
  - [x] Portail client privé `/credit` (un client ne voit que ses propres comptes) et rattachement `/credit/join`
  - [x] QR codes : QR client (ouvre le profil côté marchand) + QR d'invitation marchand
  - [x] Rappels configurables (nouveau crédit, confirmation de paiement, solde, échéance, relevé mensuel) avec architecture de canal extensible (in-app aujourd'hui, SMS/WhatsApp demain — aucun fournisseur codé en dur)
  - [x] Rapports : crédit en cours, crédits vs paiements, évolution mensuelle, soldes clients, historique des paiements, filtres de dates
  - [x] Relevé de compte générable et téléchargeable
  - [x] Intégration assistant IA (edge function `mon-assistant`) : questions sur le crédit ; jamais de création de transaction sans confirmation
  - [x] Sécurité : tout est scopé par `merchant_id`, RLS activée, journalisation de l'auteur de chaque opération
- **Tables créées** : `credit_customers`, `credit_transactions`, `credit_invitations`, `credit_reminders`, `credit_settings`
- **Architecture** :
  - `src/lib/credit.ts` : types, calculs de solde, formats, relevé, tokens & QR
  - `src/hooks/useCredit.tsx` : données et mutations du marchand (scopées par `merchant_id`)
  - `src/pages/dashboard/credit/page.tsx` : dashboard marchand + carnet + clients + rapports + réglages
  - `src/pages/dashboard/credit/customer/page.tsx` : profil de crédit du client
  - `src/pages/credit/page.tsx` : portail client (données personnelles uniquement)
  - `src/pages/credit/join/page.tsx` : rattachement via QR / invitation
  - `supabase/functions/mon-assistant/index.ts` : contexte carnet de crédit pour l'IA

### Phase 12 : Zifek Finance (Gestion financière) ✅
- **Objectif** : Doter chaque marchand d'un module financier simple (compréhensible par un commerçant de proximité) et évolutif (indépendants, PME marocaines), sans dupliquer les entités existantes (clients, produits, commandes, crédit).
- **Livrables** :
  - [x] Navigation Finance dans le dashboard marchand (sous-menu : Vue d'ensemble, Revenus, Dépenses, Trésorerie, Factures, Crédit, Fournisseurs, Rapports, Finance AI)
  - [x] **Revenus** : saisie manuelle + collecte automatique des commandes payées liées aux produits du marchand (déduplication via `source_ref`)
  - [x] **Dépenses** : 15 catégories, justificatifs, dépenses récurrentes (loyer, internet, salaires…)
  - [x] **Trésorerie** : comptes multiples (caisse, banque, portefeuille mobile, autre), transferts équilibrés, encaissements/décaissements, échéances à venir
  - [x] **Factures** : création, statuts (brouillon/envoyée/partiellement payée/payée/en retard/annulée), remises, TVA configurable, numérotation, suivi des paiements
  - [x] **Crédit** : réutilise directement les données du carnet Zifek Crédit (`useCredit`) — aucune duplication
  - [x] **Fournisseurs** : profils, factures fournisseurs, paiements, soldes, échéances, historique
  - [x] **Rapports** : exports CSV (revenus, dépenses, trésorerie, rentabilité, créances, dettes, factures, mensuel)
  - [x] **Finance AI** : assistant réutilisant l'edge function `mon-assistant` avec un contexte financier réel ; jamais de chiffre inventé, distinction réel/estimation, aucune écriture sans confirmation
  - [x] **Traçabilité** : chaque écriture conserve son auteur ; correction par écriture inverse (aucune suppression silencieuse)
  - [x] **Sécurité** : tout est scopé par `merchant_id` (isolation multi-tenant stricte), devise par défaut MAD
- **Tables créées** : `finance_accounts`, `finance_transactions`, `finance_expenses`, `finance_invoices`, `finance_invoice_items`, `finance_suppliers`, `finance_supplier_transactions`, `finance_budgets`, `finance_recurring_expenses`, `finance_settings`
- **Architecture** :
  - `src/lib/finance.ts` : types, catégories, formats, périodes, séries, KPI
  - `src/hooks/useFinance.tsx` : données & mutations scopées par `merchant_id`, réutilise `useCredit`
  - `src/pages/dashboard/finance/FinanceLayout.tsx` : sous-navigation Finance
  - `src/pages/dashboard/finance/page.tsx` : Vue d'ensemble (KPI + graphiques)
  - `src/pages/dashboard/finance/{revenus,depenses,tresorerie,factures,credit,fournisseurs,rapports,ai}/page.tsx` : piliers du module
  - `src/pages/dashboard/finance/components/FinanceUI.tsx` : composants partagés (cartes, sections, modales, filtres de période)
- **Améliorations catalogue associées** :
  - [x] Glisser-déposer des catégories (produits & services) pour définir l'ordre d'affichage boutique (`sort_order`)
  - [x] Compteur de produits/services par catégorie dans la gestion des catégories
  - [x] Badge « Nouveau » automatique sur les produits récents de la boutique

### Phase 13 : Domaines personnalisés (Cloudflare for SaaS / Custom Hostnames) ✅
- **Objectif** : Permettre à chaque marchand de connecter SON domaine (ex: www.maboutique.com) à sa boutique Zifek, en plus du sous-domaine gratuit username.zifek.fr — sans jamais exposer le token Cloudflare.
- **Livrables** :
  - [x] Extension de la table existante `websitedomain` (colonnes Cloudflare, statuts, UNIQUE sur le hostname)
  - [x] Edge Function sécurisée `cloudflare-domain` (actions : create / check / delete / list / test)
  - [x] Section marchand « Paramètres → Domaine » (instructions CNAME www → domains.zifek.fr, statuts lisibles, Connecter / Vérifier / Déconnecter / Ouvrir)
  - [x] Résolution multi-tenant : `username.zifek.fr` (inchangé) + domaine externe mappé ; page « Boutique introuvable » pour un domaine externe non configuré
  - [x] Super Admin : carte « Cloudflare API » (statut, token masqué, test de connexion) + page « Domaines personnalisés »
  - [x] SSL validé automatiquement par Cloudflare (Fallback Origin `domains.zifek.fr`)
- **Secrets backend** : `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ZONE_ID`
- **Architecture** :
  - `supabase/functions/cloudflare-domain/index.ts` : API Cloudflare côté serveur uniquement
  - `src/lib/customDomain.ts` : normalisation, validation, réservation, statuts, appels Edge
  - `src/hooks/useCustomDomain.tsx` : état & actions du domaine marchand
  - `src/pages/dashboard/settings/components/DomainSettings.tsx` : UI marchand
  - `src/pages/superadmin/settings/components/CloudflareSettings.tsx` + `src/pages/superadmin/domains/page.tsx` : UI Super Admin
  - `src/hooks/useTenant.tsx` + `src/lib/domain.ts` : résolution hostname → tenant + hôtes plateforme

### Phase 14 : Finance avancée, surveillance des domaines & alertes crédit ✅
- **Objectif** : Compléter le module Finance (types de dépense en base, alertes crédit), surveiller automatiquement les domaines personnalisés, et fiabiliser la lecture des données du carnet de crédit.
- **Livrables** :
  - [x] **Types de dépense depuis la base** : nouvelle table `finance_expense_categories` (15 types par défaut globaux : `merchant_id = NULL`). Chaque marchand peut **ajouter son propre type** (visible uniquement dans son compte). Le hook `useExpenseCategories` fusionne globales + personnelles et résout libellé/icône.
  - [x] **Alerte « plafond de crédit dépassé »** : nouvelle clé d'alerte `credit_limit_exceeded` (configurable dans Finance → Paramètres). Un client dont le solde dû atteint/dépasse son plafond déclenche une alerte rouge.
  - [x] **Finance → Crédit : bloc « Top débiteurs »** trié par montant dû, barre de progression, badge « Plafond dépassé ».
  - [x] **Bandeau clients à plafond atteint** sur Finance → Crédit.
  - [x] **Vérification périodique automatique des domaines** : action `refresh_all` de l'Edge Function `cloudflare-domain` (Super Admin) + hook `useDomainMonitor` (marchand : son domaine toutes les 30 min ; admin : tous les domaines toutes les 60 min ; throttlé par appareil). Bandeau d'alerte `DomainAlertBanner` (marchand → Domaines, admin → /superadmin/domains) et bouton « Tout vérifier » sur la page Super Admin.
  - [x] **Badge « Domaine connecté »** sur l'accueil du dashboard marchand, avec lien direct vers Paramètres → Domaine (`/dashboard/settings?tab=domain`, deep-link supporté).
  - [x] **Audit des lectures du carnet de crédit** : toutes les pages sont correctement scopées (`merchant_id` / `customer_id` / `linked_user_id`) et protégées contre les tableaux vides ; Finance → Crédit remonte désormais les erreurs au lieu d'afficher une liste vide silencieuse.
- **Limitation connue** : le backend Readdy n'expose **pas de cron serveur**. La vérification périodique tourne donc automatiquement côté application (throttlée) tant qu'un dashboard est ouvert ; pour une exécution 100 % serveur, un planificateur externe peut appeler l'endpoint de la fonction.
- **Fichiers clés** :
  - `src/hooks/useExpenseCategories.tsx`, `src/pages/dashboard/finance/depenses/page.tsx`
  - `src/lib/finance.ts` (alerte plafond), `src/pages/dashboard/finance/credit/page.tsx`
  - `src/hooks/useDomainMonitor.tsx`, `src/components/feature/DomainAlertBanner.tsx`
  - `supabase/functions/cloudflare-domain/index.ts` (action `refresh_all`)
  - `src/pages/dashboard/page.tsx` (badge), `src/pages/dashboard/settings/page.tsx` (deep-link `?tab=`)

### Phase 15 : Site public fidèle au thème + Produits digitaux ✅
- **Objectif** : Faire que le site public d'un marchand reflète **exactement** le design du thème choisi (comme l'aperçu du Super Admin), et permettre la vente de produits **physiques ET digitaux** (livre, vidéo, PDF…) avec une livraison par fichier.

#### A. Le design du thème s'applique réellement au site public
Avant, seuls le CSS du thème était injecté ; la structure des pages restait du React codé en dur → le design du thème n'apparaissait jamais.
- [x] **Rendu des pages du thème** : l'accueil public (`/`) affiche la page `home` du thème si elle existe (sinon repli sur l'accueil Zifek).
- [x] **Coquille thème** : en-tête (`header`), menu (`navmenu`) et pied de page (`footer`) du thème sont rendus via le moteur de balises ; repli sur la barre Zifek s'ils sont absents.
- [x] **CSS de base des thèmes** (`THEME_BASE_CSS`) injecté avant la feuille de style du thème (qui surcharge) → les thèmes minimaux restent présentables.
- [x] **Moteur de rendu réécrit** (`TemplateRenderer`) : le HTML du thème est injecté **d'un seul bloc** (sections correctement imbriquées), et chaque balise `{{bloc}}` est remplacée par un emplacement dans lequel le composant React est monté via un **portail** (contexte routeur/panier/tenant préservé).
- [x] **Interception des liens du thème** : les liens `/produits`, `/apropos`… sont traduits vers les vraies routes (navigation SPA), hamburger et menus déroulants des gabarits rendus fonctionnels, pages d'auth redirigées vers le site principal.
- [x] **Routes raccourcies** : `/produits`, `/service`, `/apropos`, `/contact`, `/blog`, `/faq`, `/gallery`, `/project`, `/equipe`, `/partenaires`, `/marketplace`, pages légales → pages du thème.
- [x] **Blocs achetables** : les cartes `{{products}}` pointent vers la fiche produit et proposent l'ajout au panier ; `{{services}}` pointe vers le détail service.
- [x] **Panier flottant** : bouton discret quand l'en-tête vient du thème et que le panier n'est pas vide.
- **Fichiers clés** : `src/lib/themeBaseCss.ts`, `src/hooks/useThemePages.tsx`, `src/components/feature/TemplateRenderer.tsx` (réécrit), `src/pages/tenant/TenantThemeShell.tsx`, `src/pages/tenant/TenantStore.tsx`, `src/pages/tenant/TenantHome.tsx`, `src/pages/tenant/TenantThemePage.tsx`, `src/components/feature/template-tags/{ProductsTag,ServicesTag}.tsx`

#### B. Produits physiques / digitaux + achat de produits digitaux
- [x] **Colonnes ajoutées à `product_items`** : `product_type` (`physical` | `digital`), `digital_file_url`, `digital_file_name`, `digital_delivery_note`.
- [x] **Formulaire produit (création & édition)** : sélecteur « Produit physique / digital ». En digital → stock masqué, téléversement du fichier (jusqu'à 200 Mo via SeaweedFS) + note de livraison optionnelle.
- [x] **Fiche produit publique** : badge « Produit digital », pas de stock/rupture, pas de sélecteur de quantité, encart de livraison numérique, bouton « Obtenir maintenant ».
- [x] **Liste produits publique** : badge « Digital » sur les cartes, ajout au panier sans contrainte de stock.
- [x] **Panier** : les lignes digitales n'affichent pas de sélecteur de quantité.
- [x] **Commande** : détection d'une commande 100 % digitale → adresse de livraison masquée et non requise, email requis, `typecommande = 'digital'`.
- [x] **Livraison débloquée après achat** : l'écran de confirmation liste les fichiers digitaux avec un bouton de téléchargement.
- **Fichiers clés** : `src/lib/productType.ts`, `src/hooks/useUpload.ts` (`uploadDigitalFile`), `src/pages/dashboard/products/{new,edit}/page.tsx`, `src/pages/public/{DetailProduitPage,ProduitsPage,PanierPage,CommandePage}.tsx`, `src/hooks/useCart.tsx`
- **Migration** : `ALTER TABLE product_items ADD COLUMN product_type/digital_file_url/digital_file_name/digital_delivery_note` (non destructive).

### Phase 16 : Régénération des thèmes, téléchargements client & filtre Physique/Digital ✅
- **Objectif** : Garantir que chaque thème utilisé possède **toutes** ses pages, offrir au client connecté un espace pour retrouver ses fichiers numériques achetés, et permettre au marchand de filtrer son catalogue par type de produit.
- **Livrables** :
  - [x] **Régénération du contenu par défaut (Super Admin → Thèmes)** : la régénération d'un thème met à jour chaque page existante **et crée les pages manquantes** (les 35 pages de référence). Le bouton par thème dans l'éditeur utilise le même moteur.
  - [x] **Action groupée « Régénérer les thèmes actifs »** dans l'en-tête de la page Thèmes : régénère le contenu par défaut de tous les thèmes actifs en une fois (progression affichée, résumé « X pages mises à jour / Y pages créées »).
  - [x] **Espace client → « Mes téléchargements »** : nouvel onglet listant les produits **digitaux** achetés par le client connecté (retrouvés via `order_headers.customer_id` → `order_items` → filtrage `product_items.product_type = 'digital'`), avec type de fichier déduit de l'extension et bouton de téléchargement direct. États de chargement / erreur+réessai / vide gérés.
  - [x] **Filtre Physique / Digital** dans la liste des produits du dashboard marchand (filtrage serveur ; `product_type` absent = physique), + badge « Digital » sur les cartes produit.
- **Fichiers clés** :
  - `src/pages/superadmin/themes/regenerateThemeContent.ts` (moteur partagé `regenerateThemePages` / `bulkRegenerateActiveThemes`)
  - `src/pages/superadmin/themes/page.tsx` (bouton groupé + éditeur refactoré)
  - `src/pages/client/dashboard/components/DownloadsTab.tsx` + `src/pages/client/dashboard/page.tsx`
  - `src/pages/dashboard/products/page.tsx`

### Phase 17 : Devise unique, badge Digital étendu & carte téléchargements ✅
- **Objectif** : Une **seule** devise pour tout le marchand (dashboard, apps, boutique publique), meilleure visibilité des produits digitaux, et accès rapide aux téléchargements côté client.

#### A. Devise unique (source de vérité)
- [x] Le marchand choisit sa devise **une seule fois** dans **Paramètres → Profil → Préférences**. Cette valeur (`users.monaie`) devient la devise de référence de tout l'espace.
- [x] Nouveau hook central `useMerchantCurrency()` — à consommer partout, au lieu de réintroduire des sélecteurs.
- [x] **Sélecteurs de devise redondants retirés** (remplacés par un affichage verrouillé « Définie dans Paramètres ») :
  - Produit — création (`products/new`), édition (`products/edit`) et fiche du catalogue (`products`).
  - Nouvelle commande (`orders/new`).
  - Boutique — Préférences (`store`).
  - Réglages Finance (`finance/parametres`, `finance/factures`) et Réglages Crédit (`credit/components/SettingsView`) : la devise s'aligne désormais sur celle du marchand et n'est plus modifiable localement.
- **Fichiers clés** : `src/hooks/useMerchantCurrency.ts`, `src/pages/dashboard/products/{new,edit,page}.tsx`, `src/pages/dashboard/orders/new/page.tsx`, `src/pages/dashboard/store/page.tsx`, `src/pages/dashboard/finance/{parametres,factures}/page.tsx`, `src/pages/dashboard/credit/components/SettingsView.tsx`

#### B. Badge « Digital » étendu
- [x] **Gestion de stock** (`products/stock`) : badge « Digital » sur les mouvements et dans le sélecteur de produit.
- [x] **Commandes marchand** (`orders`) : badge « Digital » sur les commandes dont `typecommande = 'digital'`.

#### C. Carte « Téléchargements » dans l'aperçu client
- [x] Carte **cliquable** dans l'aperçu du compte client (compteur de fichiers numériques + raccourci direct vers l'onglet « Mes téléchargements »).
- [x] Logique de téléchargements factorisée dans le hook partagé `useDigitalDownloads`, réutilisé par l'aperçu (compteur) et l'onglet dédié (liste).
- **Fichiers clés** : `src/hooks/useDigitalDownloads.ts`, `src/pages/client/dashboard/components/{OverviewTab,DownloadsTab}.tsx`

### Phase 18 : Zifek Hébergement — Module natif hôtellerie & location 🚧 (vague 1 livrée)
- **Objectif** : Un module natif Zifek (installable depuis l'AppStore, `nompage = hebergement`) pour gérer et louer des hébergements : hôtels, riads, maisons d'hôtes, appartements, villas, maisons, studios, chambres. Database-first : **rien d'important ne vit uniquement côté front**.
- **Principes respectés** : module intégré à l'existant (comptes marchands/clients, site Zifek, Finance, devise unique), **pas** de base isolée, **pas** de données statiques, **anti-double-booking côté serveur**.

#### A. Base de données (schéma persisté) ✅
- **Tables créées** (toutes scopées par `merchant_id`, RLS activée, policies permissives alignées sur le reste de la plateforme) :
  - `hebergement_properties` — id, merchant_id, owner_id, name, type, description, adresse, city, region, country, latitude/longitude, capacity, bed_count, bathroom_count, price, currency, `booking_mode`, status, published, cover_image.
  - `hebergement_units` — chambres/unités optionnelles rattachées à une propriété (type, capacité, lits, SDB, prix, statut).
  - `hebergement_media` — photos/vidéos liées à `property_id` ou `unit_id` (ordre, légende, couverture).
  - `hebergement_amenities` — équipements (piscine, parking, Wi-Fi…).
  - `hebergement_blocks` — blocages de dates (maintenance, usage perso, rénovation) par bien et/ou unité.
  - `hebergement_reservations` — merchant_id, property_id, unit_id (nullable), customer_id, infos voyageur, check_in/check_out, guests, status, prix, nuits, sous-total, remise, frais, total, devise, payment_status, source.
  - `hebergement_reservation_payments` — paiements d'une réservation (méthode, fournisseur, id).
  - `hebergement_cancellation_policies` — politiques d'annulation (préparation).
- **Modes de réservation** (`booking_mode`) : `ENTIRE_PROPERTY` (bien entier, ex. Villa — réservable sans aucune chambre), `UNITS_ONLY` (chambre par chambre), `ENTIRE_PROPERTY_AND_UNITS` (les deux). Règle : un bien peut exister **sans unité**.

#### B. Moteur de disponibilité & anti-double-booking (côté serveur) ✅
- `hebergement_check_availability(property_id, unit_id, check_in, check_out)` — vérifie les réservations actives (`pending/confirmed/checked_in`) et les blocages. Logique de conflit : bien entier ⇒ conflit avec **toute** réservation/blocage du bien ; unité ⇒ conflit avec **cette unité OU** le bien entier.
- `hebergement_create_reservation(...)` — **verrou transactionnel** (`pg_advisory_xact_lock` par bien), re-vérification de disponibilité **dans la transaction**, puis insertion. Rejette `indisponible` en cas de chevauchement. ⇒ la double réservation est **impossible**, même en concurrence.
- Le front dispose d'un miroir (`isAvailableClientSide`) pour l'aperçu instantané ; **la vérité reste la fonction serveur** appelée à l'enregistrement.

#### C. AppStore & dashboard marchand ✅
- App **« Zifek Hébergement »** référencée dans `appstore` (`nompage = hebergement`, gratuite, type `booking`) → installable / activable / désactivable comme les autres apps.
- Route dédiée `/dashboard/hebergement` + entrée épinglable dans le menu (`DashboardLayout`).
- Interface marchand (mobile-friendly) avec onglets :
  - **Vue d'ensemble** : taux d'occupation, arrivées/départs du jour, voyageurs présents, réservations à venir, unités libres/occupées, revenus, paiements en attente.
  - **Mes propriétés** : grille de biens, création/édition (type, localisation, capacité, lits, SDB, prix, image, **mode de réservation**, publication), publier/dépublier, supprimer.
  - **Chambres / unités** : unités par bien (optionnel), CRUD, publication.
  - **Calendrier & dispo** : calendrier mensuel par bien/unité (réservé / bloqué / libre), sélection de dates, vérification de disponibilité, **blocage de dates**, réservation rapide.
  - **Réservations** : liste filtrable/recherchable, cycle de statut (En attente → Confirmée → Arrivée → Partie), statut de paiement (Non payé → Partiel → Payé), annulation, suppression.

#### D. Site public, galerie & IA (vague 2 livrée) ✅
- [x] **Galerie médias (upload multiple)** : dans la fiche du bien, ajout de plusieurs photos ET vidéos (images ≤ 1 Mo, vidéos ≤ 15 Mo via `uploadMediaFile`), définition de la couverture, suppression, persistance dans `hebergement_media` (ordre + `is_cover`).
- [x] **Équipements** : sélection multi-choix (piscine, parking, Wi-Fi, climatisation…) persistés dans `hebergement_amenities`.
- [x] **Site public — liste** (`/hebergements`) : hébergements **publiés** du marchand, recherche par ville/nom, filtre type, nombre de voyageurs et dates ; la disponibilité est vérifiée **en temps réel** via le moteur serveur `hebergement_check_availability` (aucune donnée de réservation n'est exposée au navigateur).
- [x] **Site public — fiche détaillée** (`/hebergement/:id`) : galerie photos/vidéos, équipements, capacité/lits/SDB, description, et **formulaire de réservation** (dates, voyageurs, coordonnées) qui vérifie la disponibilité puis crée la réservation via `hebergement_create_reservation` (`source = zifek_website`, anti-double-booking conservé).
- [x] **Reconnaissance du type de réservation** : si le bien propose bien entier + chambres, le client choisit ce qu'il réserve (prix/unité adaptés).
- [x] **Assistant IA (marchand)** branché sur l'hébergement : contexte réel injecté (propriétés publiées, unités, réservations à venir, blocages) → l'IA ne peut **jamais inventer** une annonce ni affirmer une disponibilité sans l'avoir vérifiée dans les données fournies.

#### E. Reste à faire (vagues suivantes)
- [x] **Balise `{{hebergements}}` du site public** : bloc de thème listant les hébergements publiés/actifs du marchand (avec `limit="N"`), réutilisable dans n'importe quelle page de thème.
- [ ] **Recherche client avancée** : filtres équipements/prix, carte, tri, pagination.
- [ ] **Assistant IA public** (chat du site client) branché sur la recherche d'hébergement (aujourd'hui : assistant marchand).
- [ ] **Fonctions IA dédiées** `search_accommodations` / `get_property_details` (architecture function-calling) si l'on souhaite des réponses multi-étapes.
- [ ] **Intégration Finance** (revenus de réservation) & **notifications** (client + marchand).
- [ ] Rapports dédiés (occupation, performance par bien/unité, annulations) & préparation OTA/iCal.

#### F. Fichiers clés (vague 2)
- `src/pages/public/HebergementsPage.tsx` (liste publique + filtres + dispo)
- `src/pages/public/DetailHebergementPage.tsx` (fiche + galerie + équipements + réservation)
- `src/pages/dashboard/apps/hebergement/components/PropertyFormModal.tsx` (galerie + équipements)
- `src/hooks/useHebergement.ts` (`mediaFor`, `amenitiesFor`, `savePropertyMedia`, `savePropertyAmenities`)
- `src/pages/tenant/TenantStore.tsx` + `src/router/config.tsx` (routes `/hebergements`, `/hebergement/:id`)
- `supabase/functions/mon-assistant/index.ts` (`gatherHebergementContext`)

### Phase 19 : Réglages transverses & encarts marchand ✅
- **Objectif** : rendre la devise centrale visible partout et donner au marchand plus de visibilité sur les fichiers numériques de ses clients et sur le type de ses produits en stock.
- **Livrables** :
  - [x] **Récap devise en haut du dashboard marchand** : bandeau affichant la devise de référence (`users.monaie`) avec un bouton **« Modifier »** qui ouvre **Paramètres → Profil** (`/dashboard/settings?tab=profile`).
  - [x] **Encart « Téléchargements » dans la fiche client (côté marchand)** : nouvel onglet + compteur dans l'en-tête, listant les **fichiers numériques achetés** par le client (`order_headers.customer_id` → `order_items` → `product_items.product_type = 'digital'`) avec commande d'origine, date et bouton de téléchargement.
  - [x] **Filtre Physique / Digital dans la gestion de stock** : sélecteur de type qui filtre les mouvements de stock (un produit sans type = physique), badge « Digital » conservé.
- **Fichiers clés** : `src/pages/dashboard/page.tsx`, `src/pages/dashboard/apps/customers-manager/detail/page.tsx`, `src/pages/dashboard/products/stock/page.tsx`

### Phase 21 : Crédit — dépôts de fonds, lien Hébergements & UX Super Admin ✅
- **Objectif** : permettre au commerçant de détenir des fonds avancés par un client (dépôt) puis déduits au fil de ses achats, rendre la section hébergement accessible depuis la boutique, et corriger le modal Super Admin.
- **Livrables** :
  - [x] **Nouveau type de transaction `deposit`** dans le carnet de crédit : un dépôt réduit le solde (comme un paiement) → le solde négatif représente les **fonds disponibles du client chez ce vendeur**. Chaque dépôt est ensuite déduit automatiquement par les prises (`credit`).
  - [x] **UI marchand** : action rapide « Déposer des fonds » (choix du client + montant + raccourcis + moyen de paiement) ; bouton « Dépôt » ajouté à la fiche client ; carte statistique **« Fonds clients déposés »**.
  - [x] **Zifek Crédit activable/désactivable depuis l'AppStore** : app référencée (`appstore.nompage = 'credit'`) et page `/dashboard/credit` protégée par `AppGate`.
  - [x] **Lien « Hébergements » dans la navigation publique** : affiché automatiquement dès que le marchand a au moins un bien publié → `/hebergements`.
  - [x] **Correction du modal « Nouveau thème »** (Super Admin → Thèmes) : hauteur max + zone scrollable + en-tête/pied figés → plus jamais coupé sur petit écran.
- **Fichiers clés** : `src/lib/credit.ts`, `src/hooks/useCredit.tsx`, `src/pages/dashboard/credit/page.tsx`, `src/pages/dashboard/credit/customer/page.tsx`, `src/pages/dashboard/credit/components/{TransactionModal,CreditStatCards}.tsx`, `src/pages/tenant/TenantNavbar.tsx`, `src/pages/superadmin/themes/page.tsx`

### Phase 23 : Éditeur de thème — garde-fou, doc & balise hébergement ✅
- **Objectif** : sécuriser la rédaction des thèmes (balises valides uniquement), documenter les balises de façon permanente, brancher le module Hébergement à la surface publique des thèmes, et fiabiliser l'enregistrement des documents.
- **Livrables** :
  - [x] **Correction de la sauvegarde des documents** (`/dashboard/apps/file-manager`) : sauvegarde **sérialisée** (jamais deux en parallèle), **anti-doublon** (aucune écriture si le contenu n'a pas changé), l'insertion d'historique ne bloque plus la sauvegarde, et le **vrai message d'erreur** est remonté à l'écran au lieu d'un message générique.
  - [x] **Balise `{{hebergements}}`** ajoutée au moteur (`TemplateRenderer`) et au catalogue (`themeTags.ts`) : composant `HebergementsTag` qui liste les biens publiés du marchand avec lien vers la fiche de réservation, `limit="N"` supporté, aucune donnée fictive (rendu vide si rien de publié).
  - [x] **Fichier de référence `TEMPLATE_TAGS.md`** à la racine du projet (catégories, usages par page, notes, correspondances de noms).
  - [x] **Garde-fou des balises invalides** dans l'éditeur de thème (`/superadmin/themes`) : détection des balises `{{...}}` inconnues ou mal orthographiées, avec **suggestion de correction** (distance de Levenshtein) affichée sous la zone de contenu HTML.
- **Fichiers clés** : `src/lib/documents.ts`, `src/pages/dashboard/apps/file-manager/components/DocumentEditorModal.tsx`, `src/pages/dashboard/apps/file-manager/page.tsx`, `src/components/feature/template-tags/HebergementsTag.tsx`, `src/components/feature/TemplateRenderer.tsx`, `src/lib/themeTags.ts`, `src/lib/themeTagValidation.ts`, `src/pages/superadmin/themes/components/ThemeTagGuard.tsx`, `TEMPLATE_TAGS.md`

### Phase 24 : Éditeur de site marchand — bannières hero, pages personnalisées & barre latérale publique ✅
- **Objectif** : Donner au marchand les moyens de personnaliser réellement son site public (bannières, pages libres) et rendre toutes les sections accessibles depuis une barre latérale.
- **Livrables** :
  - [x] **Bannières hero multiples (slider)** : nouvel éditeur `/dashboard/banners` (image, titre, petit paragraphe, petite description, bouton optionnel, activation, ordre). Stockage dans la table existante `accueil_bannieres` (`zone = 'hero'`), scopé par `idcommerce`. Le marchand peut tout laisser vide sauf l'image. Une bannière = statique, plusieurs = diaporama automatique (pastilles + flèches, 6 s). Aperçu en direct dans l'éditeur.
  - [x] **Balise `{{hero_banners}}`** ajoutée au moteur (`TemplateRenderer`) et au catalogue (`themeTags.ts`) pour placer le slider n'importe où dans un thème. Il est aussi rendu automatiquement en tête de l'accueil public (repli hors thème).
  - [x] **Pages personnalisées** : table `merchant_custom_pages` (idcommerce, title, slug, content, published, UNIQUE(idcommerce, slug)), éditeur `/dashboard/custom-pages` (titre + slug auto, contenu HTML avec balises, publication ou brouillon, copie du lien de partage). Rendu public via la route `/p/:slug` (`CustomPage` + `TemplateRenderer`, donc les balises `{{...}}` fonctionnent).
  - [x] **Barre latérale de la boutique publique** (`TenantSidebar`) : bouton flottant en bas à gauche qui ouvre un menu latéral listant les sections réellement disponibles — dont les **Hébergements** dès qu'un bien est publié — plus les pages publiées et le panier. Aucun lien mort.
- **Fichiers clés** : `src/lib/heroBanners.ts`, `src/hooks/useHeroBanners.tsx`, `src/components/feature/HeroBannerSlider.tsx`, `src/components/feature/template-tags/HeroBannersTag.tsx`, `src/pages/dashboard/banners/page.tsx`, `src/lib/customPages.ts`, `src/hooks/useCustomPages.tsx`, `src/pages/dashboard/custom-pages/page.tsx`, `src/pages/public/CustomPage.tsx`, `src/pages/tenant/TenantSidebar.tsx`, `src/pages/tenant/TenantThemeShell.tsx`, `src/pages/tenant/TenantStore.tsx`, `src/pages/tenant/TenantHome.tsx`, `src/router/config.tsx`, `src/components/feature/DashboardLayout.tsx`
- **Reste à faire** : _(traité en Phase 25)_

### Phase 25 : Theme Builder — conversion IA pilotée par catégorie + fichier de référence ✅
- **Objectif** : Refaire la manière de générer les thèmes. La conversion n'est plus un simple parseur de ZIP : elle est pilotée par l'IA, en fonction du **type de thème (catégorie)** et du **fichier de référence** attaché à cette catégorie (les instructions transmises à l'IA avec le thème à convertir).
- **Livrables** :
  - [x] **Table `typetheme` enrichie** (non destructif) : `reference_instructions` (texte des instructions), `reference_file_name` (nom du fichier de référence importé), `source_language` (`auto`/`html`/`php`/`php+html`).
  - [x] **Page Super Admin « Catégories de thèmes »** (`/superadmin/themes/categories`, entrée dans la nav Super Admin + raccourci dans l'en-tête du Theme Builder) : créer/renommer/supprimer une catégorie, **importer un fichier de référence** (.txt/.md/.html/.json, lu côté navigateur) ou écrire les instructions, choisir la langue source. Lien direct vers la table des catégories `typetheme`.
  - [x] **Refonte du modal « Convertir un thème »** (`ConvertThemeModal`) : sélection de la **catégorie** (aperçu du fichier de référence associé), **upload multi-fichiers** acceptant `index.html` / `index.php` / `.phtml` / **ZIP** (plusieurs fichiers à la fois), la conversion est réalisée **par l'IA** (xAI Grok) selon la catégorie + le fichier de référence, puis le thème est enregistré automatiquement.
  - [x] **Moteur de conversion IA** (`src/lib/aiThemeConversion.ts`) : construit un ZIP unifié à partir des fichiers reçus, exécute la conversion automatique de structure (réutilise `convertPhpZipToTheme`) comme **base fiable**, puis une **passe IA** applique la charte de la catégorie et le fichier de référence. Repli automatique sur la conversion automatique si la clé IA est absente (aucune perte de fonctionnalité).
  - [x] **Nettoyage des mentions « .php »** dans l'interface du générateur (le moteur traite indifféremment HTML / PHP / ZIP).
  - [x] **Bannière précise sur une page** : la balise `{{hero_banners}}` accepte désormais `limit="N"`, `index="N"` (position, 1-based) et `banner="ID"` (id précis). Les ids des bannières sont affichés dans l'éditeur marchand.
- **Fichiers clés** : `src/lib/themeCategories.ts`, `src/lib/aiThemeConversion.ts`, `src/pages/superadmin/themes/categories/page.tsx`, `src/pages/superadmin/themes/components/ConvertThemeModal.tsx`, `src/components/feature/template-tags/HeroBannersTag.tsx`, `src/components/feature/TemplateRenderer.tsx`, `src/lib/themeTags.ts`, `src/pages/dashboard/banners/page.tsx`, `src/router/config.tsx`, `src/components/feature/SuperAdminLayout.tsx`, `TEMPLATE_TAGS.md`

### Phase 26 : Theme Builder — bibliothèque de fichiers de référence, catégorie d'activité & pages dynamiques ✅
- **Objectif** : Introduire les « fichiers de référence » comme entité autonome (bibliothèque), piloter toute la génération/conversion par trois dimensions (fichier de référence + catégorie d'activité + type de thème), et faire que la liste des pages d'un thème provienne du fichier de référence au lieu d'une liste figée.
- **Livrables** :
  - [x] **Table `theme_reference_files`** (`id`, `titre`, `description`, `contenu`, `created_at`) + RLS. Chaque fichier porte ses instructions et une **section « Pages »** (`- clé : Libellé`) qui définit les pages générées.
  - [x] **Colonnes `sitewebtheme`** (non destructif) : `reference_file_id` (fichier de référence utilisé) et `business_category` (catégorie d'activité).
  - [x] **Page Super Admin « Fichiers de référence »** (`/superadmin/themes/references`, bouton dans l'en-tête du Theme Builder) : liste, **modal de création/édition** (titre, description, contenu + modèle), aperçu, suppression, détection des pages. Bouton « Gérer les fichiers de référence ».
  - [x] **Catégorie d'activité** (`src/lib/themeBusinessCategories.ts`) : liste fixe **Produits / Services / Mixte**, chacune injectant un bloc de prompt dédié dans l'instruction IA.
  - [x] **`themes/generate` refondu** : sélection du **fichier de référence** (colonne gauche) puis **Catégorie (activité)** + **Type de thème** (catégories `typetheme`) + directives (colonne droite). Génération pilotée par ces trois dimensions, enregistrée comme thème brouillon.
  - [x] **Modal « Convertir un thème »** : ajout des sélecteurs **Catégorie (activité)** + **Fichier de référence** (en plus du type de thème = catégorie) ; le fichier choisi est prioritaire sur les instructions de la catégorie. Le moteur `aiThemeConversion` prend en compte les trois dimensions.
  - [x] **Modal « Nouveau thème »** : remplace le type de commerce par la **Catégorie (activité)** + un sélecteur de **Fichier de référence**. Si un fichier est choisi, la liste des pages du thème en découle.
  - [x] **Éditeur de thème — pages dynamiques** : les onglets **Pages** et **Aperçu** utilisent la liste de pages du fichier de référence sélectionné (repli sur la liste complète par défaut). Nouvel encart dans l'onglet **IA Générer** pour choisir le fichier de référence et la catégorie d'activité ; le prompt IA intègre désormais le fichier de référence, la catégorie et le type de thème.
- **Fichiers clés** : `src/lib/themeReferenceFiles.ts`, `src/lib/themeBusinessCategories.ts`, `src/lib/themePageDefs.ts`, `src/lib/themeAiGeneration.ts`, `src/lib/aiThemeConversion.ts`, `src/pages/superadmin/themes/references/page.tsx`, `src/pages/superadmin/themes/components/ReferenceFileModal.tsx`, `src/pages/superadmin/themes/generate/page.tsx` + `components/{ReferenceSelectorPanel,GenerationPanel}.tsx`, `src/pages/superadmin/themes/components/ConvertThemeModal.tsx`, `src/pages/superadmin/themes/page.tsx`, `src/router/config.tsx`

### Phase 27 : Theme Builder — aperçus, comptage par catégorie, `{{hero_banners}}` par défaut & gestion de référence inline ✅
- **Objectif** : Fiabiliser et rendre plus visuel le Theme Builder : valider le rendu avant enregistrement, mesurer les thèmes par catégorie, garantir les bannières sur l'accueil public par défaut, tester une génération IA à blanc, et attacher une référence directement depuis chaque thème.
- **Livrables** :
  - [x] **Aperçu visuel avant/après dans le modal « Convertir un thème »** : le moteur renvoie désormais `previewBefore` (conversion automatique de structure) et `previewAfter` (rendu final après la passe IA). Le modal affiche un sélecteur **Avant / Après (IA)** avec un rendu iframe isolé (`ThemePreviewFrame`), pour valider le rendu avant de terminer.
  - [x] **Compteur de thèmes par catégorie + badge « Référence manquante »** sur la page **Catégories de thèmes** : chaque catégorie affiche le nombre de thèmes rattachés (`sitewebtheme.typetheme`) et un badge ambre lorsqu'aucune instruction de référence n'est définie (dans la liste et dans l'en-tête d'édition).
  - [x] **Balise `{{hero_banners}}` dans les gabarits par défaut** : insérée en tête de la page d'accueil, à la fois dans le gabarit générique (`defaultPageContentCore`) et dans le gabarit par blueprint (`blueprintPageContent`). Les bannières apparaissent donc automatiquement sur l'accueil public des thèmes (générés ou régénérés).
  - [x] **Test de génération à blanc dans l'éditeur** : nouveau bouton **« Test à blanc »** à côté de l'envoi dans l'onglet IA. La génération IA s'exécute, affiche un **aperçu plein cadre** du thème (home + header + footer + CSS) **sans rien enregistrer** — l'utilisateur peut ensuite cliquer sur « Appliquer » ou relancer.
  - [x] **Fichier de référence attaché depuis chaque thème** : sur chaque carte de thème, un badge (**Réf.** / **Réf. manquante**) et un **sélecteur en 1 clic** permettent d'attacher ou de changer `reference_file_id` directement depuis la liste (mise à jour immédiate et synchronisation de l'éditeur si ouvert).
- **Architecture** :
  - `src/lib/themePreviewRender.tsx` : `renderPreviewContent` (template tags → rendu d'exemple) + `buildThemePreviewDocument` (assemblage head + header + page + footer).
  - `src/components/feature/ThemePreviewFrame.tsx` : iframe d'aperçu isolée (`sandbox`).
  - `src/lib/aiThemeConversion.ts` : retourne les instantanés avant/après.
  - `src/lib/themeCategories.ts` : `fetchThemeCountsByCategory`.
- **Fichiers clés** : `src/pages/superadmin/themes/components/ConvertThemeModal.tsx`, `src/pages/superadmin/themes/categories/page.tsx`, `src/pages/superadmin/themes/defaultPageContentCore.ts`, `src/pages/superadmin/themes/blueprintPageContent.ts`, `src/pages/superadmin/themes/page.tsx`

### Phase 28 : Correctifs — rendu de thème robuste & persistance des catégories ✅
- **Objectif** : Corriger deux bugs bloquants constatés en production : (A) le site public affichait les balises brutes `{{...}}` d'un thème généré, (B) l'enregistrement du fichier de référence d'une catégorie ne persistait pas.
- **Livrables** :
  - [x] **(A) Moteur de rendu durci** (`TemplateRenderer`) : les thèmes générés par l'IA contenaient une syntaxe d'un autre moteur (style Liquid/Shopify : `{{merchant.name}}`, `{{cart.item_count}}`, `{{#bloc}}…{{/bloc}}`, `{{routes.products}}`, `{% … %}`). Le moteur :
    - neutralise les marqueurs de sections (`{{#…}}`, `{{/…}}`, `{{^…}}`, `{{else}}`, `{% … %}`),
    - résout les balises pointées connues (`merchant.*`, `site.copyright`, `year`) via des alias,
    - mappe les routes (`routes.products` → `/produits`, `routes.cart` → `/panier`…) pour les liens,
    - **supprime silencieusement** toute balise inconnue (pointée ou non) → plus aucune balise brute à l'écran,
    - supporte désormais les attributs à **guillemets simples** (`{{products limit='8'}}`) et pointés.
  - [x] **Prompts IA verrouillés** (`themeAiGeneration`, `aiThemeConversion`) : interdiction explicite de toute syntaxe Liquid/pointée et des boucles manuelles ; obligation d'utiliser uniquement les balises Zifek listées. Prévention à la source pour les futurs thèmes.
  - [x] **(B) RLS `typetheme`** : la table n'avait qu'une policy `SELECT` → les `UPDATE` touchaient 0 ligne **sans erreur** (l'UI affichait « Enregistré ! » à tort). Ajout des policies `INSERT` / `UPDATE` / `DELETE` → la sauvegarde du fichier de référence d'une catégorie persiste désormais.
- **Fichiers clés** : `src/components/feature/TemplateRenderer.tsx` (réécrit), `src/lib/themeAiGeneration.ts`, `src/lib/aiThemeConversion.ts`

### Phase 29 : Theme Builder — alerte balises non-Zifek, réparation IA, aperçu public réel & référentiel produits ✅
- **Objectif** : Rendre le Theme Builder vérifiable et auto-réparant : prévenir les balises non-Zifek avant enregistrement, reconvertir les thèmes existants en un clic, prévisualiser réellement un thème depuis la liste, et fournir le référentiel complet des clés Zifek.
- **Livrables** :
  - [x] **Alerte balises non-Zifek dans l'éditeur** : détection (en plus des balises simples inconnues) de la syntaxe d'un autre moteur — balises **pointées** (`{{merchant.name}}`, `{{product.price}}`, `{{cart.item_count}}`), **marqueurs de section** (`{{#products}}…{{/products}}`, `{{else}}`) et **contrôles Liquid** (`{% if %}`). Affichage d'un bloc rouge dans l'éditeur de page, **et** confirmation bloquante avant l'enregistrement d'une page contaminée.
  - [x] **Action « Réparer par IA » sur les thèmes existants** : bouton sur chaque carte de thème → l'IA (xAI Grok) reconvertit les pages contenant une syntaxe d'un autre moteur vers les **vraies balises Zifek** (sans toucher au design), avec garde-fou (on n'applique une correction que si elle réduit réellement les balises non-Zifek). Résumé affiché (« X page(s) reconvertie(s) »).
  - [x] **Aperçu public réel depuis la page Thèmes** : bouton **« Aperçu »** sur chaque carte → modal affichant le rendu public (header + accueil + footer) à partir des pages réellement enregistrées en base, dans une iframe isolée, avec sélecteur de page et rafraîchissement.
  - [x] **Référentiel « Vente de produits physiques » traduit en balises Zifek** : fichier `ZIFEK_THEME_REFERENCE_PRODUITS.md` (structure identique au fichier fourni, toutes les clés converties vers les balises Zifek) — à importer dans « Fichiers de référence ».
  - [x] **Documentation complète des clés Zifek** : fichier `ZIFEK_TEMPLATE_TAGS.md` (toutes les balises simples / blocs / marketplace, attributs, pages obligatoires, usage par page, table de conversion depuis un autre moteur).
- **Architecture** :
  - `src/lib/themeTagValidation.ts` : `findForeignThemeSyntax`, `hasNonZifekSyntax`, suggestions de conversion (dotted → balise Zifek).
  - `src/lib/themeTagRepair.ts` : `repairThemeTagsWithAi`, `themeNeedsRepair`, `countNonZifekTags`.
  - `src/pages/superadmin/themes/components/ThemeTagGuard.tsx` : alerte rouge (non-Zifek) + ambre (balises inconnues).
  - `src/pages/superadmin/themes/components/ThemePreviewModal.tsx` : aperçu public réel (chargement des pages + `buildThemePreviewDocument`).
- **Fichiers clés** : `src/pages/superadmin/themes/page.tsx`, `src/lib/themeTagValidation.ts`, `src/lib/themeTagRepair.ts`, `src/pages/superadmin/themes/components/{ThemeTagGuard,ThemePreviewModal}.tsx`, `ZIFEK_THEME_REFERENCE_PRODUITS.md`, `ZIFEK_TEMPLATE_TAGS.md`

### Phase 30 : Theme Builder — suivi de trafic par page, doc des balises in-app, correction déterministe, repérage global & import .md ✅
- **Objectif** : Rendre le Theme Builder complètement auto-contrôlé et observé : corriger les balises hors-ligne, consulter la documentation des balises directement dans l'outil, importer une référence depuis un `.md`, repérer d'un coup d'œil les thèmes à réparer, réparer en masse, et suivre le trafic réel des pages publiques (compteur, temps passé, IP, comportement).
- **Livrables** :
  - [x] **Suivi de visites par page** : nouvelle table `theme_page_visits` (`boutique_id`, `session_id`, `page_key`, `path`, `ip`, `user_agent`, `referrer`, `country`, `event` view/leave/ping, `duration_seconds`, `created_at`) + RLS. Edge Function publique `theme-visit-track` qui **capte l'IP réelle côté serveur** (`x-forwarded-for` / `cf-connecting-ip`, indisponible dans le navigateur) et journalise chaque événement. Hook `useThemePageTracking` branché sur les pages publiques du thème (`TenantThemePage`, `TenantHome`) : vue à l'ouverture, **temps passé** à la sortie, pings de comportement toutes les 30 s.
  - [x] **Panneau « Trafic »** (Super Admin → Thèmes) : vues totales, visiteurs uniques, IP distinctes, **compteur par page** + temps moyen, et **comportement des visiteurs** (date, IP, page, événement, durée, referrer).
  - [x] **Documentation des balises dans le Theme Builder** : bouton **« Documentation »** ouvrant un viewer complet (balises simples / blocs / marketplace, pages obligatoires, table de conversion autre moteur → Zifek, bonnes pratiques) **et** téléchargement du fichier `ZIFEK_TEMPLATE_TAGS.md`. Source : `src/lib/themeTagsDoc.ts` (markdown généré depuis les données + téléchargement).
  - [x] **Correction déterministe d'un fichier de référence** : bouton **« Corriger les balises »** dans le modal d'édition → convertit toutes les balises non-Zifek (`merchant.`, `{{#bloc}}`, `{% %}`) vers les balises Zifek par table de correspondance (`src/lib/themeTagConverter.ts`), remplace le contenu et affiche une note « Correction effectuée : X remplacées, Y supprimées ».
  - [x] **Repérage global + badge « balises à réparer »** : au chargement, scan de toutes les pages de thèmes (`scanRepairCounts`) et badge **rouge compteur** sur chaque carte concernée + bandeau récapitulatif au-dessus de la liste.
  - [x] **Réparation groupée IA** : bouton **« Réparer tous (IA) »** dans l'en-tête (et dans le bandeau) → reconvertit par IA tous les thèmes contenant des balises à réparer, avec **barre/texte de progression** (`done/total — Thème`) et résumé final.
  - [x] **Import `.md`** : bouton **« Importer un .md »** sur la page Fichiers de référence → lit le fichier côté navigateur et ouvre le modal pré-rempli (titre = nom du fichier, contenu = texte).
- **Édition avancée déjà disponible (rappel)** : un thème déjà généré reste entièrement éditable — page par page (onglet Pages), **code source** du thème (CSS dans l'onglet Paramètres, HTML de chaque page), et **export complet** en ZIP (`style.css` + `pages/*.html` + manifest + README).
- **Architecture** :
  - DB : table `theme_page_visits` (+ index + RLS select/insert).
  - Edge Function : `supabase/functions/theme-visit-track/index.ts` (publique, `verify_jwt=false`).
  - `src/lib/themeVisitTracking.ts`, `src/hooks/useThemePageTracking.ts` : suivi côté client.
  - `src/lib/themeTagConverter.ts` : conversion déterministe hors-ligne.
  - `src/lib/themeTagsDoc.ts` : contenu + génération/téléchargement du `.md`.
  - `src/pages/superadmin/themes/components/{ThemeTagsDocModal,ThemeTrafficModal}.tsx`.
- **Fichiers clés** : `supabase/functions/theme-visit-track/index.ts`, `src/lib/{themeTagConverter,themeTagsDoc,themeVisitTracking}.ts` + `src/lib/themeVisitTracking.ts`, `src/hooks/useThemePageTracking.ts`, `src/pages/superadmin/themes/components/{ThemeTagsDocModal,ThemeTrafficModal,ReferenceFileModal}.tsx`, `src/pages/superadmin/themes/references/page.tsx`, `src/pages/superadmin/themes/page.tsx`, `src/pages/tenant/{TenantThemePage,TenantHome}.tsx`

### Phase 22 : À planifier (backlog)
- [ ] **Assistant IA public** (chat du site client) branché sur la recherche d'hébergement.
- [ ] **Recherche client avancée hébergement** : filtres équipements/prix, carte, tri, pagination.
- [ ] **Intégration Finance hébergement** (revenus de réservation) & notifications.
- `src/lib/hebergement.ts` (types, statuts, modes, calculs de dispo/nuits/total)
- `src/hooks/useHebergement.ts` (données + CRUD + appels RPC)
- `src/pages/dashboard/apps/hebergement/page.tsx` (+ `components/` : Overview, Properties, PropertyForm, Units, Calendar, Reservations, ReservationForm)
- `src/router/config.tsx` (route `/dashboard/hebergement`), `src/components/feature/DashboardLayout.tsx` (app épinglable)

### Phase 31 : Trafic marchand, remplissage IA produit & 8 apps réparées ✅

#### A. Trafic par page dans les statistiques du marchand ✅
- Nouveau `src/hooks/useThemeTraffic.ts` : lit `theme_page_visits` filtré par `boutique_id` (= id commerce), agrège vues, visiteurs uniques (IP), temps moyen, pages les plus vues, produits les plus consultés et comportement récent.
- `src/pages/dashboard/analytics/components/TrafficByPage.tsx` intégré à la page Statistiques (sélecteur 7/30 jours).

#### B. Isolation des données par commerce ✅
- Décision produit : **isolation par commerce** (propriétaire + staff voient les données de leur boutique).
- `dashboard/products/new` et `dashboard/products/edit` chargent désormais les catégories depuis `categorie` filtré par `idcommerce` (plus de fuite via la table miroir globale).
- `dashboard/apps` et `dashboard/customers` utilisent `getCommerceId(user)` au lieu de `user.id`.

#### C. Remplissage produit par IA + SEO ✅
- Colonnes `seo_title`, `seo_description`, `seo_keywords` ajoutées à `product_items`.
- Edge Function `product-ai-fill` (vision via clé IA superadmin) : analyse les images → nom, description + champs SEO.
- UI dans `dashboard/products/new` (bouton « Remplir par IA » + bloc SEO) et `dashboard/products/edit` (bloc SEO).

#### D. Chat Live ✅
- Table `chat_live_config` (isolée par commerce).
- Edge Function `chat-live` (publique) : catalogue + réponses IA + ids produits à afficher.
- Widget public `src/components/feature/ChatLiveWidget.tsx` monté dans `TenantThemeShell` : questions, fiches produits (modal + ajout panier), récap panier + bouton Commander.
- Page de config marchand `dashboard/apps/chat-live`.

#### E. App SEO Optimizer ✅
- `dashboard/apps/seo-optimizer` : audit des fiches produits (score), conseils, correction SEO par IA.

#### F. Apps réparées (React réelles + persistance) ✅
- `email-marketing` (`email_campaigns`), `gestion-stock` (`product_items` + `mouvementstock`), `reseaux-sociaux` (`social_accounts`/`social_analyses`), `sauvegarde-auto` (nouvelle table `product_backups`), `analytics-pro` (trafic + ventes), `fidelite-recompenses` (nouvelle table `loyalty_settings` + `pointfidelite`).
- Toutes enregistrées dans `src/router/config.tsx` et `appRegistry.tsx`.

#### G. Fichiers clés
- `src/hooks/useThemeTraffic.ts`, `src/pages/dashboard/analytics/components/TrafficByPage.tsx`
- `supabase/functions/product-ai-fill/index.ts`, `supabase/functions/chat-live/index.ts`
- `src/components/feature/ChatLiveWidget.tsx`
- `src/pages/dashboard/apps/{chat-live,seo-optimizer,email-marketing,gestion-stock,reseaux-sociaux,sauvegarde-auto,analytics-pro,fidelite-recompenses}/page.tsx`

### Phase 32 : Isolation complète, récupération de mot de passe, espace Développeur, design→page IA, Formations & Chat conversations ✅

#### A. Isolation par commerce étendue ✅
- **Caisse** : produits et catégories filtrés par `getCommerceId(user)` (plus par `owner = user.id`).
- **Finance** : `useFinance` scope désormais toutes ses tables par `getCommerceId(user)` (propriétaire + staff partagent les mêmes données).
- **GestionPro** : création de projet tamponnée avec `getCommerceId(user)`.
- **ZifekBI** : déjà scopé par commerce (vérifié).

#### B. Encodage des textes côté logique ✅
- Les chaînes **JavaScript** contenaient des entités HTML (`&eacute;`, `&apos;`…) non décodées par React (affichées brutes). Corrigé dans `useAuth` (messages « email déjà utilisé », « nom déjà pris », « erreur d'inscription/connexion ») et dans le champ **Ville** de l'inscription.

#### C. Récupération de mot de passe ✅
- Pages `/mot-de-passe-oublie` (création de jeton + email) et `/reinitialiser-mot-de-passe` (nouveau mot de passe). Table `password_resets` (RLS select/insert/update). Edge Function `send-password-reset` (Resend, secrets `RESEND_API_KEY`/`RESEND_FROM_DOMAIN`). Liens ajoutés sur les deux pages de connexion.

#### D. App liée au superadmin : passage payant → gratuit ✅
- **Cause** : la RLS d'`appstore` n'autorisait que le `SELECT` pour la clé publique → les `UPDATE` touchaient 0 ligne sans erreur. Ajout des policies `INSERT`/`UPDATE`/`DELETE` pour le rôle `anon`. Le passage à « Gratuit » persiste désormais.

#### E. Chat Live — onglet Conversations ✅
- Nouvelle table `chat_live_conversations` (`idcommerce`, `session_id`, `role`, `content`, `product_ids`, `page`). L'Edge Function `chat-live` journalise chaque échange ; le widget transmet un `sessionId` + la page. Nouvel onglet **Conversations** (liste des sessions, déroulé, **questions fréquentes**, KPI).

#### F. Espace compte Développeur ✅
- Les comptes `typecompte = 8` (« Developers ») sont redirigés vers `/developpeur` (layout dashboard, login pro/client). Page dédiée : liste des thèmes **créés par le dev** (`sitewebtheme.idauteur`), création de thème et **fixation libre du prix**. Aucun accès au reste du dashboard.

#### G. Pages personnalisées — design → page par IA ✅
- Dans l'éditeur de page : téléversement d'une image (maquette / export Photoshop-Figma / dessin à la main) + champ **instructions**, puis bouton **« Générer la page par IA »**. Edge Function `design-to-page` (vision via clé IA superadmin) renvoie le HTML Zifek fidèle au design.

#### H. Espace Formation ✅
- Superadmin (`/superadmin/formations`, nav) : gestion **Catégories → Sous-catégories → Cours** (titre, description, vidéo YouTube/fichier, PDF optionnel, image, prix, durée) + **statistiques d'inscription** par cours.
- Colonnes `video_url`, `pdf_url`, `description_long` ajoutées à `formations`.
- Marchand (`/dashboard/formation`) : nouvel onglet **Catalogue** (`CatalogTab`) — parcours des cours publiés, fiche (vidéo intégrée + support PDF) et **inscription** (`cours_access_requests`).

#### I. Export de la documentation des balises ✅
- Bouton **« Exporter la doc .md »** ajouté sur la page **Fichiers de référence** (téléchargement direct de `ZIFEK_TEMPLATE_TAGS.md` via `downloadZifekTagsDoc`).

#### J. Fichiers clés
- `src/hooks/useAuth.tsx`, `src/pages/auth/register/page.tsx`, `src/pages/auth/{login,login-client}/page.tsx`
- `src/pages/auth/{forgot-password,reset-password}/page.tsx`, `supabase/functions/send-password-reset/index.ts`
- `supabase/functions/{chat-live,design-to-page}/index.ts`
- `src/pages/dashboard/apps/chat-live/components/ConversationsTab.tsx`
- `src/pages/developpeur/page.tsx`, `src/components/feature/DashboardLayout.tsx`
- `src/pages/dashboard/custom-pages/page.tsx`
- `src/pages/superadmin/formations/page.tsx`, `src/pages/dashboard/apps/formation/components/CatalogTab.tsx`, `src/pages/dashboard/apps/formation/page.tsx`
- `src/pages/superadmin/themes/references/page.tsx`

### Phase 33 : Version plateforme, accès SuperAdmin, boutique test Développeur, aperçu thème validé, filtres ZifekBI & menu client ✅

#### A. Accès SuperAdmin & bouton de bascule ✅
- Le bouton **SuperAdmin** est désormais placé dans la barre latérale du dashboard marchand, **juste avant « Déconnexion »** (visible aussi sur mobile). Le lien d'en-tête existait déjà ; les deux cohabitent.
- **Accès superadmin fiabilisé** : le motif de chemins « application » (`APP_PATH_RE` dans `App.tsx`) inclut maintenant `dashboard`, `superadmin`, `developpeur`, `mon-compte`, `mon-planning` → ces routes s'ouvrent toujours dans l'application, même lorsqu'elles sont atteintes depuis un sous-domaine/domaine marchand (au lieu d'afficher la boutique du tenant).

#### B. Version de la plateforme au pied des menus ✅
- Nouveau `src/lib/platformVersion.ts` (`ZIFEK_VERSION` + identifiant de build injecté au build) et composant `PlatformVersionBadge`.
- Affiché au pied du menu **SuperAdmin**, du dashboard **marchand** et de l'espace **client** (`/mon-compte`), juste après le bouton Déconnexion. L'identifiant de build **change automatiquement à chaque mise à jour déployée** (rebuild) → la version visible suit les mises à jour récupérées depuis GitHub.

#### C. Espace Développeur — boutique test + aperçu ✅
- Section **« Boutique test »** en tête de `/developpeur` : sélection d'un thème + bouton **« Ouvrir »** lançant un aperçu public réel (header + accueil + footer) via `ThemePreviewModal`.
- Bouton **« Prévisualiser »** ajouté sur chaque carte de thème du développeur (en plus de la suppression).

#### D. Éditeur de thème superadmin — validation en direct ✅
- Le panneau d'aperçu live (`LivePreviewPanel`) affiche désormais un **badge de validation des balises** (« Balises valides » ou « N balise(s) à corriger ») calculé sur l'ensemble des pages, en plus de l'aperçu live et du `ThemeTagGuard` déjà présents dans l'éditeur de page.

#### E. ZifekBI — filtres/date + cross-filtering ✅
- Nouveau `src/lib/biFilters.ts` : état de filtres (attributs + plage de dates), périodes prédéfinies (aujourd'hui → année précédente), application aux lignes.
- Nouveau composant `FiltersPanel` et onglet **« Filtres & dates »** dans `/dashboard/zifekbi`.
- **Cross-filtering** : cliquer sur une barre ou une part de graphique ajoute un filtre appliqué à **tous** les graphiques (aperçu, tableau de bord, builder, chat IA), avec bandeau « lignes après filtres » et bouton d'effacement.

#### F. Menu de l'espace client ✅
- Dans `/mon-compte`, la section **Compte** (Mon profil, Chat IA, Mes achats) est remontée **en premier**, avant Espace et Agenda.

#### G. Fichiers clés
- `src/lib/platformVersion.ts`, `src/components/feature/PlatformVersionBadge.tsx`
- `src/App.tsx`, `src/components/feature/{DashboardLayout,SuperAdminLayout}.tsx`
- `src/pages/developpeur/page.tsx`
- `src/pages/superadmin/themes/components/LivePreviewPanel.tsx`
- `src/lib/biFilters.ts`, `src/pages/dashboard/apps/zifekbi/components/{FiltersPanel,ChartCard,AutoDashboard}.tsx`, `src/pages/dashboard/apps/zifekbi/page.tsx`
- `src/pages/client/dashboard/page.tsx`