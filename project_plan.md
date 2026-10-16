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

### Phase 34 : Moteur React, prompt de conversion éditable, journalisation IA complète & aperçu multi-pages ✅

#### A. Moteur de rendu React (en plus du HTML/CSS) ✅
- Nouveau catalogue de blocs `src/lib/themeBlocks.ts` (`BLOCK_CATALOG`, `parseBlockSchema`, `serializeBlockSchema`, `isBlockSchema`) : une page de thème peut être décrite en **JSON de blocs** (`{ "blocks": [ { "type": "hero", "props": {...} }, … ] }`).
- Nouveau composant `src/components/feature/ThemeBlockRenderer.tsx` : rend chaque bloc en **vrai composant React** (hero, titre, texte, image, CTA, espace, séparateur + tous les blocs dynamiques réutilisant les composants de balises Zifek : produits, services, galerie, FAQ, formulaires, marketplace, hébergements…). Aucune exécution de code arbitraire.
- `TemplateRenderer` **auto-détecte** le format : si la page est un schéma de blocs valide → rendu React ; sinon → rendu HTML/CSS classique. Les deux formats cohabitent donc parfaitement sur le site public.
- `sitewebtheme.render_mode` ajouté (par défaut `html`) pour permettre un mode React explicite.
- **Éditeur visuel « Blocs React »** dans le Theme Builder (`PageBlockEditor`) : bascule HTML / Blocs React dans l'onglet Pages, palette de blocs par catégorie (Structure / Contenu / Dynamique / Marketplace), ajout / réordonnancement / suppression de blocs, édition des propriétés (JSON) par bloc, et vue JSON brute.
- Aperçu : `renderPreviewContent` (aperçu live + aperçus de conversion) rend désormais aussi les schémas de blocs (placeholder fidèle par type de bloc).

#### B. Prompt de conversion éditable & sauvegardable ✅
- Nouvelle table `zifek_prompts` (`prompt_key`, `titre`, `contenu`, `updated_at`) + RLS.
- Nouveau `src/lib/aiPromptStore.ts` : `DEFAULT_CONVERSION_PROMPT` (prompt livré), `fetchPrompt` / `fetchPromptContent` / `savePrompt` / `deletePrompt`, et la liste des **placeholders** (`{{CATEGORIE}}`, `{{TYPE_BLOCK}}`, `{{BUSINESS_BLOCK}}`, `{{REFERENCE_BLOCK}}`, `{{PAGES_LIST}}`, `{{PAGES_KEYS}}`).
- `aiThemeConversion` utilise le **prompt personnalisé** s'il existe (sinon le prompt par défaut), avec substitution des placeholders.
- Interface : bloc repliable **« Prompt de conversion IA »** dans le modal **Convertir un thème** (Theme Builder) — édition, insertion de placeholders, sauvegarde, réinitialisation ; badge « Personnalisé » quand un prompt custom est actif.

#### C. Journalisation IA étendue à toutes les fonctions ✅
- `chat-live` : chaque réponse IA journalisée dans `zifek_api_logs` (provider, modèle, tokens, durée, **user_id = marchand**).
- `mon-assistant` : journalisation succès **et** erreur (tokens, durée, message d'erreur, user_id).
- `document-ai` : `callProvider` renvoie désormais les tokens ; journalisation après chaque appel (accepte un `userId` optionnel dans la requête).
- Complément aux fonctions déjà instrumentées (`product-ai-fill`, `bi-ai`, génération/conversion de thèmes) → **suivi 100 % exhaustif** des requêtes, tokens et coûts par utilisateur dans « Usage IA & coûts ».

#### D. Aperçu multi-pages avec navigation (boutique test Développeur) ✅
- `ThemePreviewModal` refondu : **liste latérale de toutes les pages du thème** (avec leur titre), **boutons précédent/suivant** avec compteur `n/total`, sélecteur de largeur (desktop / tablette / mobile), rafraîchissement. Utilisé par l'espace **Développeur** (boutique test + Prévisualiser) et par le Super Admin.

#### E. Fichiers clés
- `src/lib/themeBlocks.ts`, `src/components/feature/ThemeBlockRenderer.tsx`, `src/components/feature/TemplateRenderer.tsx`
- `src/pages/superadmin/themes/components/PageBlockEditor.tsx`, `src/pages/superadmin/themes/page.tsx`
- `src/lib/aiPromptStore.ts`, `src/lib/aiThemeConversion.ts`, `src/pages/superadmin/themes/components/ConvertThemeModal.tsx`
- `src/lib/themePreviewRender.tsx`, `src/pages/superadmin/themes/components/LivePreviewPanel.tsx`, `src/pages/superadmin/themes/components/ThemePreviewModal.tsx`
- `supabase/functions/{chat-live,mon-assistant,document-ai}/index.ts`

### Phase 35 : Blocs avancés, modèles de page prêts & conversion IA HTML → blocs ✅

#### A. Modèles de page prêts à l'emploi (un clic) ✅
- Nouveau `BLOCK_TEMPLATES` dans `src/lib/themeBlocks.ts` : trois modèles de page complets (Landing = Hero + Bandeau de confiance + Produits + Témoignages + CTA ; Vitrine services ; Présentation avec onglets + Avant/Après).
- **Palette de l'éditeur visuel** (`PageBlockEditor`) : section **« Modèles prêts »** en tête → application d'un modèle en un clic (remplace les blocs, confirmation si la page contient déjà des blocs).

#### B. Conversion assistée par IA : HTML existant → blocs React ✅
- Nouveau `src/lib/htmlToBlocksAi.ts` : envoie le HTML d'une page à l'IA (xAI Grok) avec le catalogue de blocs et récupère un schéma de blocs valide (nettoyage : seuls les types connus + props objets sont conservés). Journalisation de l'usage IA (tokens, durée, `user_id`).
- Bouton **« Convertir en blocs (IA) »** dans l'onglet **Pages** du Theme Builder : convertit le HTML de la page courante en blocs React, bascule l'éditeur en mode Blocs et affiche un message de résultat.

#### C. Palette enrichie de blocs avancés ✅
- Nouveaux blocs : **Onglets** (`tabs`), **Avant / Après** (`before_after`, comparateur avec curseur), **Bandeau de confiance** (`trust_banner`).
- Composants dédiés : `src/components/feature/theme-blocks/{TabsBlock,BeforeAfterBlock,TrustBannerBlock}.tsx`, rendus par `ThemeBlockRenderer` sur le site public (balises Zifek résolues dans les textes).
- Aperçus fidèles ajoutés dans `themePreviewRender` pour ces trois blocs.

#### D. Fichiers clés
- `src/lib/themeBlocks.ts` (BLOCK_TEMPLATES + blocs avancés), `src/lib/htmlToBlocksAi.ts`
- `src/components/feature/ThemeBlockRenderer.tsx`, `src/components/feature/theme-blocks/{TabsBlock,BeforeAfterBlock,TrustBannerBlock}.tsx`
- `src/pages/superadmin/themes/components/PageBlockEditor.tsx`, `src/pages/superadmin/themes/page.tsx`, `src/lib/themePreviewRender.tsx`

### Phase 36 : Bannières — plage de dates de promo, glisser-déposer & aperçu multi-écrans ✅

#### A. Plage de dates (début/fin) sur chaque bannière ✅
- **Colonnes ajoutées** à `accueil_bannieres` : `date_debut` et `date_fin` (`timestamp with time zone`), non destructif.
- **Champs date/heure** dans l'éditeur de bannière (début + fin), avec bouton « Effacer », validation « la fin doit être après le début ».
- **Activation automatique par période** : `isBannerWithinSchedule()` filtre les bannières hors plage ; `isBannerVisible()` en tient compte → une bannière programmée s'affiche automatiquement le moment venu et disparaît à l'échéance, sans intervention.
- **Badge d'état** : `getBannerScheduleState()` → *Programmée* / *En promo* / *Expirée* (dans le formulaire et dans chaque carte de la liste) + affichage « Du … au … ».

#### B. Réordonnancement par glisser-déposer ✅
- Nouveau composant `src/pages/dashboard/banners/components/BannerList.tsx` (dnd-kit : `@dnd-kit/core` + `@dnd-kit/sortable`), poignée de glissement dédiée, réordonnancement fluide.
- Nouvelle fonction `reorder(orderedIds)` dans `useHeroBanners` qui persiste l'ordre (`ordre = 1..n`). Les flèches ↑ ↓ sont remplacées par le glisser-déposer.

#### C. Aperçu desktop / tablette / mobile ✅
- Nouveau composant `src/pages/dashboard/banners/components/BannerEditorPreview.tsx` : sélecteur **Ordinateur / Tablette / Mobile** rendant la bannière (image + textes + bouton) à différentes largeurs, avec repli élégant si rien n'est encore rempli.
- Intégré dans le modal d'édition (aperçu en direct pendant la saisie).

#### D. Fichiers clés
- `src/lib/heroBanners.ts` (types dates + helpers de plage), `src/hooks/useHeroBanners.tsx` (payload dates + `reorder`)
- `src/pages/dashboard/banners/page.tsx`, `src/pages/dashboard/banners/components/{BannerList,BannerEditorPreview}.tsx`
- `src/components/feature/template-tags/HeroBannersTag.tsx` (filtrage par plage actif)

### Phase 37 : Pages perso dans le footer, devise convertie côté public & accès digitaux ✅

#### A. Pages personnalisées dans le footer public ✅
- Les pages publiées du marchand s'affichent désormais aussi dans le **pied de page** du site public (`TenantFooter`), en plus du **menu latéral burger** (`TenantSidebar`, qui les listait déjà). Chargement via `listPublishedCustomPages(idcommerce)`, liens `/p/:slug`.

#### B. Devise : conversion complète côté site public ✅
- **Cause** : sur un site à thème, l'en-tête du thème remplace la barre Zifek → le sélecteur de devise n'apparaissait pas ; de plus, seules quelques pages affichaient une équivalence, et jamais les cartes produits des thèmes.
- `useDisplayCurrency` enrichi : `convert()`, `display()` (prix principal dans la devise choisie) et `original()` (montant réel dans la devise du marchand).
- **Prix principal converti** dans la devise choisie par le visiteur sur : `ProductsTag` (cartes de thème), `ProduitsPage`, `DetailProduitPage`, `PanierPage`, `CommandePage` (avec le montant réel en petit quand la devise diffère).
- **Sélecteur de devise ajouté au menu burger** (`TenantSidebar`) → disponible sur **toutes** les pages publiques, y compris quand un thème remplace la barre.

#### C. Accès aux produits digitaux (manuel + automatique après paiement) ✅
- **Table `digital_product_access`** : `product_id`, `product_name`, `user_id` (client Zifek), `merchant_id`, `order_id`, `source` (`manual` | `payment`), `status`, `granted_at`, `UNIQUE(product_id, user_id)` + RLS.
- **Manuel** : sur la page d'édition d'un produit digital, section **« Accès clients »** → recherche d'un client Zifek (nom / pseudo / email), attribution en un clic, liste des détenteurs, retrait.
- **Automatique** : bouton **« Valider le paiement »** sur chaque commande (dashboard Commandes) → marque la commande payée (`sommepayee`/`restant`) et crée l'accès aux produits digitaux pour le compte client (`commande.user_id`). Si la commande vient d'un invité, un message invite à accorder l'accès manuellement.
- **Colonne `commande.items_json`** (JSONB) : les articles sont désormais stockés de façon structurée à la commande (id, nom, quantité, type) pour fiabiliser l'attribution automatique.
- **Espace client** : `useDigitalDownloads` lit désormais `digital_product_access` (accès actifs) → l'onglet « Mes téléchargements » ne montre que les fichiers réellement autorisés.
- **Fichiers clés** : `src/lib/digitalAccess.ts`, `src/hooks/useDigitalDownloads.ts`, `src/pages/dashboard/products/edit/page.tsx`, `src/pages/dashboard/orders/page.tsx`, `src/pages/public/CommandePage.tsx`, `src/pages/client/dashboard/components/DownloadsTab.tsx`, `src/hooks/useDisplayCurrency.ts`, `src/pages/tenant/TenantFooter.tsx`, `src/pages/tenant/TenantSidebar.tsx`

### Phase 38 : Accès digitaux regroupés, accès express par commande & synchronisation des apps ✅

#### A. Source unique de données clients (moteur de synchronisation) ✅
- Nouveau hook partagé **`useMerchantClients`** : agrège les clients du marchand à partir de `clientshop`, `commande` et `transaction`, sous une forme homogène (nom, email, téléphone, commandes, transactions, total dépensé, dernière activité).
- Les **commandes invitées** (sans `user_id`) sont rattachées par email (`guest:<email>`) pour ne pas perdre l'historique.
- Utilisé par l'app **Gestion Clients** et l'app **Finance** → les chiffres sont **identiques partout** (plus de divergence entre applications).

#### B. Page « Accès digitaux » (onglet de Gestion Clients) ✅
- Nouvel onglet **« Accès digitaux »** dans l'app Gestion Clients (`/dashboard/customers-manager`), regroupant **tous** les accès accordés, **tous produits confondus**.
- Recherche par client ou produit, KPI (accès actifs, clients concernés, produits digitaux, via paiement), badges de source (Paiement / Manuel), et **retrait en un clic** au même endroit.
- Helpers ajoutés : `listAllAccessForMerchant(merchantId)` dans `src/lib/digitalAccess.ts`.
- Fichier : `src/pages/dashboard/apps/customers-manager/components/DigitalAccessView.tsx`.

#### C. Accès express depuis une commande ✅
- Bouton **« Donner accès à un client »** sur toute commande contenant des produits digitaux (idéal pour une commande invité) : recherche d'un client Zifek puis attribution de l'accès à **tous** les produits digitaux de la commande, sans passer par la fiche produit.
- Fichier : `src/pages/dashboard/orders/page.tsx`.

#### D. Données clients dans l'app Finance + synchro trésorerie ✅
- Nouvel onglet **« Clients »** dans Zifek Finance (`/dashboard/finance/clients`) : liste des clients (source partagée), CA, panier moyen, commandes payées, et section **Commandes récentes**.
- **Synchronisation des revenus** : `syncOrderRevenues()` rattache automatiquement chaque commande payée à la trésorerie sous forme d'écriture de revenu (`source = 'order'`, `source_ref = commande.id`) — **idempotent**, déclenché à l'ouverture de l'onglet + bouton manuel.
- Section **« Meilleurs clients »** ajoutée à la Vue d'ensemble de Finance.
- Fichiers : `src/hooks/useFinance.tsx` (fetch `commande` + `syncOrderRevenues`), `src/pages/dashboard/finance/clients/page.tsx`, `src/pages/dashboard/finance/FinanceLayout.tsx`, `src/pages/dashboard/finance/page.tsx`, `src/router/config.tsx`.

### Phase 39 : Accès digitaux (filtre, export, journal d'audit) & synchro multi-sources des revenus ✅

#### A. Onglet « Accès digitaux » — filtre Digital/Physique + export CSV ✅
- Le type réel du produit lié (`product_items.product_type`) est désormais résolu et exposé sur chaque accès (`DigitalAccessEntry.productType`).
- **Filtre** Tous / Digital / Physique dans l'onglet, plus un badge de type par ligne.
- **Export CSV** des accès (filtrés) via `downloadCSV` (`acces-digitaux.csv`).

#### B. Journal d'audit des accès (par produit et par client) ✅
- **Nouvelle table `digital_access_audit`** (`merchant_id`, `product_id`, `product_name`, `user_id`, `order_id`, `action` (`grant`/`revoke`), `source`, `created_at`) + RLS.
- `grantDigitalAccess` et `revokeDigitalAccess` **consignent** chaque opération (le retrait lit la ligne avant suppression). Le `logAudit` n'échoue jamais l'action principale.
- Nouvelle fonction `listAccessAudit(merchantId)` et **sous-onglet « Historique »** dans la vue : filtres **par produit** et **par client**, badges Accordé/Retiré, et export CSV (`journal-acces-digitaux.csv`). KPI « Accès retirés » ajouté.

#### C. Synchro Finance multi-sources (regroupement des revenus) ✅
- Nouveau `src/lib/financeSync.ts` : métadonnées des sources (`REVENUE_SOURCE_META`) + `revenueCategoryFromOrderType()` qui catégorise une commande selon son `typecommande` → **Produits, Produits digitaux, Services, Formations, Rendez-vous, Hébergement**.
- `syncAllRevenues()` (remplace `syncOrderRevenues`) regroupe dans la trésorerie :
  - les **commandes payées** (`commande.sommepayee > 0`), catégorisées par type (`source = 'order'`, `source_ref = order:<id>`) ;
  - les **réservations d'hébergement payées** (`hebergement_reservations.payment_status = 'paid'`, `source = 'reservation'`, `source_ref = reservation:<id>`).
  - **Idempotent** (jamais de doublon, compatible avec l'ancien format d'`source_ref`).
- `TxSource` étendu avec `'reservation'`. Nouvelle valeur dérivée `revenueBySource` (regroupement des revenus synchronisés par source).
- **UI** : bloc **« Revenus par source »** sur Finance → Clients (là où vit la synchro) et **« Regroupement par source »** sur Finance → Revenus.
- **Fichiers clés** : `src/lib/financeSync.ts`, `src/lib/digitalAccess.ts`, `src/pages/dashboard/apps/customers-manager/components/DigitalAccessView.tsx`, `src/hooks/useFinance.tsx`, `src/lib/finance.ts`, `src/pages/dashboard/finance/clients/page.tsx`, `src/pages/dashboard/finance/revenus/page.tsx`.

### Phase 40 : Synchro Finance automatique, récap mensuel, messages de contact & pages perso soignées ✅

#### A. Synchro des revenus automatique à l'ouverture de Finance ✅
- La synchronisation des revenus (`syncAllRevenues`) n'était déclenchée que sur l'onglet Clients. Elle est désormais lancée **automatiquement dès qu'une page Finance s'ouvre**, sans clic sur « Synchroniser ».
- Implémenté dans `useFinance` (effet après chargement, une seule fois par page) avec un **verrou global** (`financeAutoSyncInFlight`) pour éviter les synchros concurrentes entre plusieurs pages. Toujours **idempotent** (aucun doublon).
- L'ancien effet local de `finance/clients/page.tsx` est retiré (le bouton « Synchroniser » reste disponible pour un rafraîchissement manuel).

#### B. Récap « Revenus du mois par source » (Vue d'ensemble Finance) ✅
- Nouvelle section dans `/dashboard/finance` : total des revenus **du mois en cours** + répartition par source (Produits, Produits digitaux, Services, Formations, Rendez-vous, Hébergement) via `REVENUE_SOURCE_META`. État vide si aucun revenu ce mois.

#### C. Messages du formulaire de contact visibles dans le dashboard ✅
- **Cause** : le bloc `{{contact_form}}` (`ContactFormTag`) postait vers Readdy mais **n'enregistrait rien en base** → aucune trace côté marchand.
- `ContactFormTag` enregistre désormais chaque message dans la table **`contact_messages`** (`user_id` = id du marchand, name/email/subject/message, `statusdemande = 0`), l'envoi Readdy restant en best-effort.
- Nouveau volet **« Messages de contact »** dans l'app **Service Client & Support** (`ContactMessagesPanel`) : liste + détail, KPI (messages / nouveaux / lus / traités), filtres par statut, recherche, réponse par email, marquage lu→traité, suppression. Ouverture d'un message = passage automatique en « Lu ».
- **Fichiers clés** : `src/components/feature/template-tags/ContactFormTag.tsx`, `src/pages/dashboard/apps/customer-support/components/ContactMessagesPanel.tsx`, `src/pages/dashboard/apps/customer-support/page.tsx`.

#### D. Pages personnalisées — rendu public soigné ✅
- **Cause** : le contenu HTML de la page était injecté brut (juste un titre centré + contenu collé, mal espacé).
- `CustomPage` habille désormais le contenu : **hero** (fil d'Ariane, grand titre, barre d'accent) + conteneur **`.zf-prose`** typographié (titres, paragraphes, listes, images arrondies, citations, tableaux) pour un rendu propre.
- Détection **« page complète »** : si le contenu contient déjà ses propres sections/hero/containers, il est rendu en pleine largeur (aucun doublon de structure).
- Styles ajoutés dans `src/index.css` (`.zf-prose`).
- **Fichiers clés** : `src/pages/public/CustomPage.tsx`, `src/index.css`.

### Phase 41 : Accueil public par type de compte, produits vedette, badge Service Client & menu public restylé ✅

#### A. Badge « nouveau message » sur la carte de l'app Service Client (Mes Apps) ✅
- Dans `/dashboard/apps`, la carte de l'app **Service Client** affiche désormais une **pastille** (icône + libellé « N nouveau(x) ») avec le nombre de messages de contact **non lus** (`contact_messages`, `statusdemande = 0`).
- Le compteur se **rafraîchit en direct** via l'évènement `contact-messages-changed` (émis par le panneau Messages de contact), et se plafonne à `99+`.

#### B. Produit « vedette » sélectionnable par le marchand ✅
- **Colonne ajoutée** à `product_items` : `is_featured boolean default false` (non destructif).
- **Dashboard → Produits** : bouton **étoile** sur chaque carte produit → « Mettre en vedette » / « Retirer de la vedette » (mise à jour optimiste avec rollback), plus un **badge « Vedette »** sur les cartes concernées.

#### C. Page d'accueil publique structurée selon le type de compte (cas 1 — Boutique) ✅
- Le type de compte du marchand (`getStoreCapabilities`) détermine la page d'accueil publique lorsque le thème n'impose pas de `home`.
- **Cas 1 — Boutique (produits uniquement)** : nouvel écran `BoutiqueHome` :
  1. **Bannière(s)** créées par le marchand dans son dashboard (slider `HeroBannerSlider`, repli sur un en-tête de bienvenue si aucune bannière) ;
  2. **Produits en vedette** (ceux marqués `is_featured`, badge « Vedette ») ;
  3. **Nos produits** : grille **3×3** (9 produits) + bouton **« Voir plus »** → `/products`.
   - Chaque carte propose **l'ajout au panier** (produits physiques et digitaux).
- **Priorité conservée** : si le marchand a défini une vraie page d'accueil de thème, celle-ci reste prioritaire (conformément au choix produit).
- **Fichiers clés** : `src/pages/tenant/components/BoutiqueHome.tsx`, `src/pages/tenant/TenantHome.tsx`, `src/pages/dashboard/products/page.tsx`, `src/pages/dashboard/apps/page.tsx`.

#### D. Menu latéral de la boutique publique — fond blanc / texte noir ✅
- Le menu latéral public (`TenantSidebar`, bouton flottant en bas à gauche) est **garanti en fond blanc avec texte noir**, quelle que soit la feuille de style du thème (injectée globalement).
- Classe dédiée `.zifek-store-menu` + règles scoped ajoutées dans `src/index.css` (items de navigation, libellés de section, sélecteur de devise) ; le bouton de panier (CTA) n'est pas affecté.
- **Fichiers clés** : `src/pages/tenant/TenantSidebar.tsx`, `src/index.css`.

- **Migration** : `ALTER TABLE product_items ADD COLUMN is_featured boolean DEFAULT false`.

### Phase 42 : Accueil public « Services » (cas 2), blocs d'accueil configurables, calendrier par défaut & service ↔ formulaire ✅

#### A. Page d'accueil publique — cas 2 : compte « Services » ✅
- Le type de compte **Services** (services uniquement) affiche désormais un écran dédié `ServicesHome`, structuré exactement selon la demande :
  1. **Bannière(s)** du marchand (slider `HeroBannerSlider`, repli sur un en-tête de bienvenue) ;
  2. **Services en vedette** (marqués `is_featured`) ;
  3. **Nos services** : grille **3×3** + bouton **« Voir plus »** → `/services` ;
  4. **Portfolio** (projets réalisés) + « Voir plus » → `/portfolio` ;
  5. **Nos témoignages** (table `temoignage`) ;
  6. **Notre équipe** (table `equipe` : nom, rôle, photo) ;
  7. **Nos partenaires** (table `partenaires` : nom, description, image).
- **Fichiers clés** : `src/pages/tenant/components/ServicesHome.tsx`, `src/pages/tenant/components/HomeSections.tsx`, `src/pages/tenant/TenantHome.tsx`.

#### B. Blocs d'accueil configurables (tous types de compte) ✅
- **Nouvelle table `merchant_home_config`** (`idcommerce` PK, `blocks jsonb`, `default_booking_service_id`, `updated_at`) + RLS (select/insert/update).
- Registre des blocs (`src/lib/homeBlocks.ts`) : bannière, produits vedette, produits, services vedette, services, portfolio, témoignages, équipe, partenaires — chacun associé à un type de compte et activé par défaut.
- **Nouvelle page dashboard `/dashboard/home-blocks`** (+ entrée de nav « Blocs d'accueil ») : chaque bloc s'affiche/masque via un interrupteur et se **réordonne par glisser-déposer** (dnd-kit). Bouton « Ordre par défaut ».
- Les deux accueils publics (`BoutiqueHome` et `ServicesHome`) lisent cette config : l'ordre et les blocs affichés sont **entièrement pilotés par le marchand**.
- **Fichiers clés** : `src/lib/homeBlocks.ts`, `src/hooks/useHomeConfig.tsx`, `src/pages/dashboard/home-blocks/page.tsx` (+ `components/SortableBlockRow.tsx`), `src/router/config.tsx`, `src/components/feature/DashboardLayout.tsx`.

#### C. Calendrier de réservation par défaut (ZCalendar) ✅
- Le marchand peut **marquer un service ZCalendar comme calendrier de disponibilité par défaut du site**, soit depuis la page Blocs d'accueil, soit via l'**étoile** sur chaque service dans l'app ZCalendar (`merchant_home_config.default_booking_service_id`).
- Le bouton **« Réserver »** de la navbar publique ouvre directement ce calendrier (`/booking/:id`), avec repli sur le premier service de réservation disponible, puis sur `/booking`.
- **Fichiers clés** : `src/pages/dashboard/apps/zcalendar/page.tsx`, `src/pages/tenant/TenantNavbar.tsx`.

#### D. Service « vedette » + liaison service ↔ formulaire ✅
- **Colonnes ajoutées à `nospartenairesservices`** : `is_featured boolean default false` et `form_id integer default 0`.
- Dashboard → Services : bouton **étoile** (vedette) + badge « Vedette », et badge « Formulaire lié ».
- Création/édition d'un service : sélecteur **« Formulaire lié »** (formulaires de l'app Forms du marchand). La page publique du service affiche un bouton **« Remplir le formulaire »** → `/forms/:id`.
- **Fichiers clés** : `src/pages/dashboard/services/page.tsx`, `src/pages/dashboard/services/{new,edit}/page.tsx`, `src/pages/public/DetailServicePage.tsx`.

#### E. Navbar publique (cas 2)
- Barre de navigation : logo, **Accueil**, **Nos services**, **Réserver** (ZCalendar), **panier**, **compte** — le bouton « Réserver » n'apparaît que pour les comptes Services ayant au moins un calendrier de réservation.
- **Migration** : `ALTER TABLE nospartenairesservices ADD COLUMN is_featured boolean DEFAULT false` et `... ADD COLUMN form_id integer DEFAULT 0` ; `CREATE TABLE merchant_home_config (...)`.

### Phase 43 : Mise en page « Nos services » (2/3/4 colonnes) & compteur du bouton Réserver ✅

#### A. Choix du nombre de colonnes de « Nos services » ✅
- **Colonne ajoutée** à `merchant_home_config` : `services_columns integer default 3` (non destructif).
- **Page « Blocs d'accueil »** : nouvelle carte **« Mise en page — Nos services »** avec un sélecteur visuel **2 / 3 / 4 colonnes** (mini-aperçu de grille) et son propre bouton d'enregistrement.
- La grille publique **« Nos services »** (`ServicesGrid`) respecte ce réglage (`servicesGridClass`) : 2, 3 ou 4 colonnes en desktop (repli responsive 1 → 2 colonnes sur petit écran).
- **Fichiers clés** : `src/lib/homeBlocks.ts` (`SERVICE_COLUMN_OPTIONS`, `normalizeServicesColumns`, `servicesGridClass`), `src/hooks/useHomeConfig.tsx` (`setServicesColumns`), `src/pages/dashboard/home-blocks/page.tsx`, `src/pages/tenant/components/HomeSections.tsx`, `src/pages/tenant/components/ServicesHome.tsx`.

#### B. Compteur du bouton « Réserver » (visiteurs / appels / réservations) ✅
- **Nouvelle table `reserve_button_events`** (`boutique_id`, `session_id`, `event` = `view`|`click`, `created_at`) + RLS (select/insert).
- **Suivi du site public** (`src/lib/reserveTracking.ts`) : `trackReserveView` (1 fois par session, dédupliqué) quand la navbar publique affiche le bouton Réserver, et `trackReserveClick` à chaque clic. Best-effort (jamais bloquant).
- **Hook `useReserveStats`** (`src/hooks/useReserveStats.ts`) : visiteurs = sessions distinctes ayant vu le bouton ; appels = nombre de clics ; réservations = rendez-vous réellement créés **ce mois-ci** (via les `booking_services` du marchand).
- **Carte « Réservations — bouton Réserver »** sur la **page d'accueil du dashboard** : 3 métriques (Visiteurs / Appels / Réservations ce mois-ci) + raccourci de configuration.
- **Fichiers clés** : `src/lib/reserveTracking.ts`, `src/hooks/useReserveStats.ts`, `src/pages/tenant/TenantNavbar.tsx`, `src/pages/dashboard/page.tsx`.

### Phase 44 : Accueil public « Mixte » (cas 3 — produits + services) ✅

#### A. Page d'accueil publique — cas 3 : compte « Mixte » ✅
- Le type de compte **Mixte** (produits ET services) affiche désormais un écran dédié `MixteHome`, structuré selon la demande :
  1. **Bannière(s)** du marchand (slider, repli sur un en-tête de bienvenue) ;
  2. **Services en vedette** (`nospartenairesservices.is_featured`) ;
  3. **Nos services** : grille (2/3/4 colonnes selon le réglage) + « Voir plus » → `/services` ;
  4. **Produits en vedette** (`product_items.is_featured`) ;
  5. **Nos produits** : grille **3×3** + « Voir plus » → `/products` (ajout au panier) ;
  6. **Portfolio** + « Voir plus » → `/portfolio` ;
  7. **Nos témoignages** ;
  8. **Notre équipe** ;
  9. **Nos partenaires**.
- L'ordre et l'affichage restent **entièrement pilotés** par la page dashboard **Blocs d'accueil** (`merchant_home_config.blocks`).
- **Fichiers clés** : `src/pages/tenant/components/MixteHome.tsx`, `src/pages/tenant/components/ProductGrid.tsx`, `src/pages/tenant/TenantHome.tsx`.

#### B. Modèle de blocs unifié (scope « both ») ✅
- Le registre des blocs (`src/lib/homeBlocks.ts`) gère désormais un scope **`both`** (transverse) en plus de `products` / `services`. La **Bannière** est transverse → elle s'affiche sur les accueils Boutique, Services **et** Mixte.
- `orderedEnabledBlocks(blocks, scope)` accepte `'all'` (tous les blocs activés, cas Mixte), `'products'` et `'services'`.
- L'ordre par défaut a été revu pour donner, en Mixte : Bannière → Services en vedette → Nos services → Produits en vedette → Nos produits → Portfolio → Témoignages → Équipe → Partenaires (les accueils Boutique/Services gardent leur ordre propre).
- **Correctif au passage** : la Bannière était taguée `products` → elle était exclue à tort de l'accueil **Services**. Elle apparaît désormais correctement.
- **Dashboard → Blocs d'accueil** : un compte Mixte voit l'intégralité des blocs produits **et** services, activables et réordonnables.

#### C. Navbar publique (cas 3)
- Barre de navigation : logo, **Accueil**, **Nos services**, **Nos produits**, **Réserver** (ZCalendar), **panier**, **compte** (l'ordre Services → Produits est respecté).

- **Migration** : aucune nouvelle table (réutilise `merchant_home_config`).

### Phase 45 : Blocs d'accueil — colonnes « Nos produits », vedette depuis le dashboard & bloc « À propos » ✅

#### A. Choix du nombre de colonnes pour « Nos produits » (2/3/4) ✅
- **Colonne ajoutée** à `merchant_home_config` : `products_columns integer default 3` (non destructif).
- **Page « Blocs d'accueil »** : nouvelle carte **« Mise en page — Nos produits »** (sélecteur visuel 2 / 3 / 4 colonnes + bouton d'enregistrement), affichée pour les comptes Boutique et Mixte.
- La grille publique **« Nos produits »** respecte ce réglage (`productsGridClass`) sur l'accueil Boutique **et** l'accueil Mixte ; le composant `ProductsGrid` utilise désormais la classe partagée `productsGridClass`.
- **Fichiers clés** : `src/lib/homeBlocks.ts` (`PRODUCT_COLUMN_OPTIONS`, `normalizeProductsColumns`, `productsGridClass`, `gridClass`), `src/hooks/useHomeConfig.tsx` (`setProductsColumns`), `src/pages/tenant/components/ProductGrid.tsx`, `src/pages/tenant/components/{BoutiqueHome,MixteHome}.tsx`.

#### B. Marquer un produit / service « vedette » depuis « Blocs d'accueil » ✅
- Nouveau composant réutilisable **`FeaturedList`** (liste + étoile, mise à jour optimiste avec rollback) et deux nouveaux panneaux sur la page **Blocs d'accueil** : **« Produits en vedette »** et **« Services en vedette »** (affichés selon le type de compte — les deux pour un compte Mixte).
- La mise en vedette écrit directement dans `product_items.is_featured` / `nospartenairesservices.is_featured` — mêmes données que les boutons étoile des pages Produits / Services, donc cohérence totale.
- **Fichiers clés** : `src/pages/dashboard/home-blocks/components/FeaturedList.tsx`, `src/pages/dashboard/home-blocks/page.tsx`.

#### C. Bloc « À propos / présentation » configurable ✅
- **Nouveau bloc `about`** dans le registre (`scope: 'both'`, activé par défaut) → apparaît dans la liste des blocs d'accueil pour **tous** les types de compte, activable/masquable et réordonnable comme les autres.
- **Colonnes ajoutées** à `merchant_home_config` : `about_title` et `about_content` (texte, 800 caractères max côté UI).
- **Page « Blocs d'accueil »** : carte **« Bloc « À propos / présentation » »** avec champ titre (facultatif) + zone de texte, bouton d'enregistrement.
- Rendu public : nouveau composant **`AboutSection`** (encart typographié) intégré aux accueils **Boutique**, **Services** et **Mixte**. Repli automatique sur la description de la boutique si aucun texte n'est saisi ; le bloc ne s'affiche pas s'il n'y a aucun contenu.
- **Fichiers clés** : `src/lib/homeBlocks.ts` (bloc `about`), `src/hooks/useHomeConfig.tsx` (`saveAbout`), `src/pages/dashboard/home-blocks/page.tsx`, `src/pages/tenant/components/HomeSections.tsx` (`AboutSection`), `src/pages/tenant/components/{BoutiqueHome,ServicesHome,MixteHome}.tsx`.

- **Migration** : `ALTER TABLE merchant_home_config ADD COLUMN products_columns integer` ; `... ADD COLUMN about_title text` ; `... ADD COLUMN about_content text`.

### Phase 46 : Accueil public « Restauration » (cas 4 — menu + promo + horaires) ✅

#### A. Page d'accueil publique — cas 4 : compte « Restauration » ✅
- Le type de compte **Restauration** (`typecompte = 2`) est reconnu via `getStoreCapabilities(type, typecompte)` (nouvelle capacité `restaurant`).
- Nouvel écran dédié `RestaurantHome`, structuré selon la demande :
  1. **Bannière(s)** du marchand (slider `HeroBannerSlider`, repli sur un en-tête de bienvenue) ;
  2. **Promo du moment** — le plat choisi par le marchand dans le dashboard, mis en avant en grand (image, description, prix, ajout au panier) ;
  3. **Notre menu** — grille de produits (3×3 par défaut, réglable 2/3/4 colonnes) + bouton **« Voir plus »** → `/products` ;
  4. **À propos** (facultatif).
- **Fichiers clés** : `src/pages/tenant/components/RestaurantHome.tsx`, `src/pages/tenant/TenantHome.tsx`, `src/lib/accountType.ts`.

#### B. Bannière « Restaurant fermé » hors horaires ✅
- **Colonne ajoutée** à `merchant_home_config` : `opening_hours jsonb` (map `{ mon: { closed, open, close }, … }`).
- Nouveau module `src/lib/restaurantHours.ts` : normalisation des horaires, `getOpenState(hours, date)` (gère aussi les plages passant minuit), libellé du jour.
- Hors des heures d'ouverture, une **grande bannière** « Le restaurant est actuellement fermé » s'affiche en tête de la page d'accueil publique. Sans horaires configurés, aucune bannière (site considéré ouvert).
- **Fichiers clés** : `src/lib/restaurantHours.ts`, `src/pages/tenant/components/RestaurantHome.tsx`.

#### C. Navbar publique (cas 4)
- Barre de navigation : logo, **Accueil**, **Menu** (→ `/products`), **panier**, **compte** (pas de bouton Réserver pour la restauration).

#### D. Espace dashboard « Restaurant » (typecompte 2 uniquement) ✅
- Nouvelle page `/dashboard/restaurant`, **affichée dans le menu uniquement pour les comptes Restauration** (`DashboardLayout`, entrée insérée après le tableau de bord).
- **Horaires d'ouverture** : un interrupteur Ouvert/Fermé + plage horaire par jour (lundi → dimanche), indicateur « Actuellement ouvert / fermé » en direct, bouton d'enregistrement.
- **Promo du moment** : sélection du plat mis en avant (liste des produits, sélection en un clic, retrait possible), bouton d'enregistrement (`merchant_home_config.promo_product_id`).
- **Fichiers clés** : `src/pages/dashboard/restaurant/page.tsx`, `src/router/config.tsx`, `src/components/feature/DashboardLayout.tsx`, `src/hooks/useHomeConfig.tsx` (`setPromoProduct`, `saveOpeningHours`).

#### E. Blocs d'accueil adaptés à la restauration ✅
- **Nouveau bloc `promo`** (scope `restaurant`, activé par défaut) dans le registre (`src/lib/homeBlocks.ts`), réordonnable via la page Blocs d'accueil.
- Le bloc « Nos produits » porte un libellé de resto **« Notre menu »** (`blockLabel`) et le panneau « Produits en vedette » est masqué pour la restauration (remplacé par la Promo du moment).
- Ordre dédié `restaurantBlockOrder` : Bannière → Promo du moment → Notre menu → À propos.

#### F. Bouton WhatsApp sur le panier ✅
- Sur la page **panier** publique, un bouton **« Commander sur WhatsApp »** envoie **toute la commande** (chaque article + quantité + prix, puis le total) sur le WhatsApp du marchand, via le système WhatsApp déjà existant (`useStoreWhatsApp` / `buildWhatsAppUrl`).
- Le bouton n'apparaît que si la boutique a un numéro WhatsApp configuré (app Bouton WhatsApp ou téléphone du commerce).
- **Fichiers clés** : `src/pages/public/PanierPage.tsx`, `src/hooks/useStoreWhatsApp.ts`.

- **Migration** : `ALTER TABLE merchant_home_config ADD COLUMN promo_product_id bigint` ; `... ADD COLUMN opening_hours jsonb`.

### Phase 47 : Restauration — rôles de menu, promo & horaires enrichis, achat rapide WhatsApp ✅

#### A. Rôles au menu (structuration de la carte) ✅
- **Colonne ajoutée** à `product_items` : `menu_role text` (non destructif). Valeurs : `entree`, `plat`, `dessert`, `boisson` (ou `null` = non classé).
- Nouveau module `src/lib/menuRole.ts` : définitions (`MENU_ROLES` : libellé, libellé de section, icône), `normalizeMenuRole()`, `menuRoleLabel()`, `getMenuRoleDef()`, `menuRoleOrder()`.
- **Fiche produit (création & édition)** : nouveau sélecteur **« Rôle au menu »** (boutons Entrée / Plat / Dessert / Boisson / Aucun), affiché **uniquement pour les comptes Restauration** (`getStoreCapabilities(...).restaurant`). Enregistré dans `product_items.menu_role`.
- **Liste produits du dashboard** : badge de rôle sur les cartes (comptes Restauration) + sélecteur de rôle dans la modale d'édition rapide.
- **Accueil public Restauration** : le bloc **« Notre menu »** regroupe désormais les plats **par section** — Entrées, Plats, Desserts, Boissons — chacune avec son titre et sa grille ; les plats non classés apparaissent dans **« Autres »**. Repli sur une grille simple si aucun rôle n'est défini.
- **Fiche plat publique** : badge du rôle (Entrée / Plat / Dessert / Boisson) à côté de la catégorie.
- **Fichiers clés** : `src/lib/menuRole.ts`, `src/pages/dashboard/products/{new,edit,page}.tsx`, `src/pages/tenant/components/{RestaurantHome,ProductGrid}.tsx`, `src/pages/public/DetailProduitPage.tsx`.

#### B. Onglet Restaurant — horaires & promo ✅
- L'onglet `/dashboard/restaurant` (horaires d'ouverture + Promo du moment) est confirmé et enrichi : la liste des plats pour la promo affiche désormais le **rôle au menu** de chacun, pour choisir la promo en un clin d'œil.
- **Fichiers clés** : `src/pages/dashboard/restaurant/page.tsx`.

#### C. Achat rapide WhatsApp depuis la fiche plat ✅
- Le bouton **« Commander sur WhatsApp »** de la fiche plat envoie désormais la **quantité choisie** et le **sous-total** (`N × Plat — total devise`), en plus du nom — un vrai achat rapide d'un seul élément, cohérent avec le bouton WhatsApp du panier.
- **Fichiers clés** : `src/pages/public/DetailProduitPage.tsx`.

- **Migration** : `ALTER TABLE product_items ADD COLUMN menu_role text`.

### Phase 48 : SuperAdmin — types de compte dynamiques & explorateur/export de la base de données ✅

#### A. Gestion des types de compte (superadmin) ✅
- **Nouvelle page** `/superadmin/account-types` (+ entrée de nav « Types de compte ») : liste des types de la table `typecompte` (libellé, catégorie Commerçant/Client, page dédiée, image, ordre) et **création** d'un nouveau type de compte.
- **Edge Function sécurisée `manage-account-types`** (service role) : actions `list` / `create` / `update`, réservée au superadmin (vérification `users.typecompte = 0|1`). Nécessaire car `typecompte` n'autorise en public que le `SELECT` (RLS).
- **Fichiers clés** : `src/lib/accountTypes.ts`, `src/pages/superadmin/account-types/page.tsx`, `supabase/functions/manage-account-types/index.ts`, `src/router/config.tsx`, `src/components/feature/SuperAdminLayout.tsx`.

#### B. Explorateur & export de la base de données (superadmin, lecture seule) ✅
- **Fonction SQL sécurisée `admin_schema()`** (`SECURITY DEFINER`) : renvoie toutes les tables `public` avec colonnes (type, nullabilité, défaut), clé primaire et compteur de lignes. **`EXECUTE` révoqué pour PUBLIC/anon** et accordé uniquement à `service_role` → jamais exposée au client.
- **Edge Function `db-export`** (service role) : actions `overview` (schéma + tables), `preview` (aperçu des lignes d'une table) et `export` (PostgreSQL `.sql`, MySQL `.sql`, JSON, CSV en ZIP). **Lecture seule** : aucune opération de suppression/exécution exposée.
- **Nouvelle page** `/superadmin/database` (nav « Base de données & API ») : bandeau **mode lecture seule**, stats (tables / edge functions / lignes), panneau d'export multi-format, liste des Edge Functions (métadonnées, endpoint copiable, **export manifeste JSON + script de déploiement `.sh`**), et explorateur de tables (recherche, aperçu en modale, export CSV par table).
- **Référentiel front** des Edge Functions (`src/lib/edgeFunctions.ts`) listant slug, description, JWT et catégorie — la source reste dans `supabase/functions/<slug>/index.ts`.
- **Fichiers clés** : `src/lib/dbAdmin.ts`, `src/lib/edgeFunctions.ts`, `src/pages/superadmin/database/page.tsx` (+ `components/{ExportPanel,TableList/FunctionsPanel,TableExplorer}.tsx`), `supabase/functions/db-export/index.ts`, `src/router/config.tsx`.
- **Migration** : `CREATE FUNCTION public.admin_schema()` (lecture seule du schéma, droits restreints à `service_role`).

### Phase 49 : SuperAdmin — export sélectif, activation des types de compte & colonnes inline ✅

#### A. Export sélectif de la base ✅
- Le panneau d'export (`ExportPanel`) permet désormais de **cocher les tables** à exporter (au lieu de toute la base systématiquement) : sélecteur repliable avec **recherche**, **Tout cocher / Tout décocher**, action **« Les N résultats »** pour une sélection filtrée, compteur de tables sélectionnées et compteur de lignes par table.
- Le bouton d'export reflète la sélection (« Exporter 5 table(s) » / « Exporter la base ») et est désactivé si aucune table n'est cochée. La sélection est transmise à l'Edge Function `db-export` (paramètre `tables`, déjà supporté).
- **Fichiers clés** : `src/pages/superadmin/database/components/ExportPanel.tsx`, `src/pages/superadmin/database/page.tsx`.

#### B. Activer / désactiver un type de compte ✅
- **Colonne ajoutée** à `typecompte` : `actif boolean NOT NULL DEFAULT true` (non destructif).
- L'Edge Function `manage-account-types` gère le champ `actif` (create/update) et une **action dédiée `toggle`** (activation/désactivation seule).
- La page **Types de compte** affiche un **badge de statut** (Actif / Désactivé), un rendu estompé pour les types désactivés, un **interrupteur d'activation** (mise à jour optimiste avec rollback) et un compteur « N actif(s) ». Un interrupteur **« Visible à l'inscription »** est aussi présent dans la fenêtre de création/édition.
- **Inscription** : le formulaire ne liste plus que les types **actifs** (`typecompte.actif !== false`).
- **Fichiers clés** : `supabase/functions/manage-account-types/index.ts`, `src/lib/accountTypes.ts` (`toggleAccountType`), `src/pages/superadmin/account-types/page.tsx`, `src/pages/auth/register/page.tsx`.
- **Migration** : `ALTER TABLE typecompte ADD COLUMN actif boolean NOT NULL DEFAULT true`.

#### C. Structure des colonnes directement dans la liste des tables ✅
- Chaque ligne de l'explorateur de tables se déplie (chevron) pour afficher **la structure complète des colonnes inline** — nom, type, clé primaire (badge PK + icône), nullabilité et valeur par défaut — sans ouvrir la fenêtre d'aperçu.
- **Fichier clé** : `src/pages/superadmin/database/components/TableExplorer.tsx`.

### Phase 50 : Zifek Core — socle multi-tenant (Tenant / Organisation / Établissements / Adresses / Membres) 🚧 (vague 1)
- **Objectif** : poser le **socle central réutilisable par tous les modules** (Finance, CRM, Hospitality, Commerce, IA…) au lieu que chaque module recrée ses propres entités. Le Core n'est pas une page : c'est une couche de données commune.
- **Principe d'intégration** : **réutiliser l'existant** (`users` = identité centrale + compte marchand, `idcommerce` = portée commerce, `userwebsite` = rattachement vendeur) et **ajouter uniquement les entités manquantes**, en les **reliant** par des clés (`legacy_user_id`, `legacy_commerce_id`). Aucune donnée existante n'est dupliquée ni cassée.

#### A. Modèle de données (schéma persisté) ✅
- `core_tenants` — l'espace isolé d'un commerce. `owner_user_id`, `legacy_commerce_id` (= `users.id` du marchand), `slug`, `status`, devise/langue/pays par défaut, `timezone`.
- `core_organizations` — l'entreprise / business. `tenant_id`, `owner_user_id`, `legacy_user_id`, dénomination légale/commerciale, `business_type`, `activity_category`/`activity_subcategory`, identifiants (RC, IF), contacts, site, logo, `country`, devise, langue, `status`, spécialités / langues / zones desservies.
- `core_locations` — les **établissements** d'une organisation. `organization_id`, `is_primary`, `address_id`, téléphone, responsable, GPS, horaires, photos, `status`.
- `core_addresses` — **adresses réutilisables** (`owner_type` : organisation / établissement / utilisateur / client / fournisseur / facturation / livraison), `is_default`, GPS.
- `core_memberships` — relation **User ↔ Organisation** avec `role` (owner / admin / manager / employee / vendor / accountant…), `status`, `permissions`, `is_primary` — la base de la sécurité.
- Contraintes : FK (tenant → org → location/address/membership), index sur les clés de liaison, **RLS** activée avec policies alignées sur le reste de la plateforme.

#### B. Backfill & liaison de l'existant ✅
- Chaque commerce existant (users avec un `nomcommerce`) a reçu : un **tenant** + une **organisation** + un **établissement principal** + une **adresse principale** + une **membership propriétaire** (`role = owner`).
- Les rattachements de type staff/vendeur (`userwebsite`) sont convertis en **memberships** (`role = employee`/`vendor`).
- Résultat vérifié : 8 tenants / 8 organisations / 8 établissements / 8 adresses / 8 memberships, tous reliés.

#### C. Liaison vivante (nouveaux comptes) ✅
- À l'**inscription marchand** (`useAuth.register`), le socle Core est **provisionné automatiquement** (tenant + organisation + établissement + adresse + membership owner).
- À l'**inscription vendeur marketplace**, une **membership** est créée vers l'organisation de la marketplace. Tout est best-effort (n'échoue jamais l'inscription).

#### D. Surface SuperAdmin « Zifek Core » ✅
- **Nouvelle page** `/superadmin/core` (+ entrée de nav « Zifek Core ») : KPI (Tenants / Organisations / Établissements / Membres) et onglets **Organisations** (cartes : tenant, activité, pays, propriétaire, nb établissements/membres), **Établissements**, **Membres** (rôle, organisation, statut), **Adresses** — **lecture seule**, pour vérifier que tout est relié.
- **Fichiers clés** : `src/lib/zifekCore.ts` (types + lectures + `provisionCoreForMerchant` / `linkUserToOrganization`), `src/pages/superadmin/core/page.tsx` + `components/{OrganizationsPanel,LocationsPanel,MembershipsPanel,AddressesPanel}.tsx`, `src/router/config.tsx`, `src/components/feature/SuperAdminLayout.tsx`, `src/hooks/useAuth.tsx`.
- **Migration** : `CREATE TABLE core_tenants / core_organizations / core_locations / core_addresses / core_memberships` (+ index + RLS) et **backfill** depuis `users` / `userwebsite` (non destructif).

#### E. Reste à faire (vagues suivantes du Core)
- **Contacts / Customers / Professionals** (socle personnes) reliés à `core_organizations`.
- **Employees** (rattachés à une location), **Permissions & Roles** au-dessus des memberships.
- **Documents, Communications, Calendar, Workflows, Statuses, Numbering, Localization** comme services Core partagés.
- **API / Events** : exposer le Core via Edge Functions + journal d'audit.
- **Documents, Calendar, Workflows, Statuses, Numbering, Localization** comme services Core partagés.

### Phase 51 : Zifek Core — socle « personnes », gestion marchand & rôles granulaires ✅
- **Objectif** : poursuivre le Core avec le **socle personnes** (Contacts / Clients / Professionnels reliés aux organisations), la **gestion marchand** des établissements + membres depuis le dashboard, et les **rôles & permissions granulaires** au-dessus des memberships.

#### A. Socle « personnes » (schéma persisté) ✅
- `core_contacts` — contacts rattachés à `core_organizations` : `contact_type` (personne / entreprise), `role_type` (client / prospect / fournisseur / partenaire / employé / professionnel / représentant / autre), noms, société, fonction, email / téléphone / WhatsApp, `linked_user_id`, `notes`, `status`.
- `core_customers` — clients centraux : `user_id` (nullable → client non inscrit), `contact_id`, `display_name`, société, email, téléphone, `customer_type` (particulier / entreprise), `status`.
- `core_professionals` — professionnels : profession, spécialités, langues, années d'expérience, présentation, certifications, `verification_status` (non vérifié / en attente / vérifié) **distinct des avis**, `public_profile`.
- RLS activée avec policies permissives (alignées sur le reste de la plateforme). Backfill : clients du carnet de crédit → `core_customers`.

#### B. Rôles & permissions granulaires ✅
- `core_roles` (systèmes globaux + rôles personnalisés par organisation) et `core_role_permissions` (`role_id` → `permission`, UNIQUE). Colonne `role_id` ajoutée à `core_memberships` (compatibilité conservée avec `role` / `role_label`).
- **8 rôles système** semés (Propriétaire, Administrateur, Manager, Comptable, Employé, Réceptionniste, Vendeur, Support) + **62 permissions** réparties en groupes (dashboard, produits, services, commandes, clients, finance, crédit, contenu, statistiques, équipe/rôles, établissements, paramètres).
- Les memberships existants sont reliés à leur rôle système.

#### C. Gestion marchand « Mon entreprise » (`/dashboard/core`) ✅
- **Établissements** : création / édition (adresse, téléphone), définition de l’établissement principal, activation / désactivation.
- **Membres** : recherche d’un compte Zifek (nom / pseudo / email), rattachement avec choix du rôle, **changement de rôle** en place, suspension / réactivation.
- **Rôles & permissions** : liste des rôles système + personnalisés, création d’un rôle personnalisé et attribution des permissions par groupe.
- **Personnes** : sous-onglets Contacts / Clients / Professionnels avec création.
- Points d’entrée : menu marchand « Mon entreprise » + route `/dashboard/core`.

#### D. Surface SuperAdmin enrichie ✅
- La page **Zifek Core** gagne 4 onglets (Contacts, Clients, Professionnels, Rôles & permissions) en **lecture seule**, en plus d’Organisations / Établissements / Membres / Adresses.

- **Fichiers clés** : `src/lib/corePermissions.ts` (catalogue + méta des rôles), `src/lib/zifekCore.ts` (types + lectures + mutations personnes / établissements / membres / rôles), `src/pages/dashboard/core/page.tsx` + `components/{LocationsManager,MembersManager,RolesManager,PeopleManager,Modal}.tsx`, `src/pages/superadmin/core/page.tsx` + `components/{ContactsPanel,CustomersPanel,ProfessionalsPanel,RolesPanel}.tsx`, `src/router/config.tsx`, `src/components/feature/DashboardLayout.tsx`.
- **Migration** : `CREATE TABLE core_contacts / core_customers / core_professionals / core_roles / core_role_permissions` (+ RLS + index), `ALTER TABLE core_memberships ADD COLUMN role_id`, seed des rôles et permissions, backfill des clients.

### Phase 52 : Zifek Core — permissions appliquées, fiche client unique & gestion des personnes ✅
- **Objectif** : Faire que les permissions du rôle d'un membre soient **réellement appliquées** (masquer les menus + bloquer l'accès aux pages), unifier la fiche client partout (commandes + carnet de crédit), et pouvoir **modifier / désactiver** les Contacts, Clients et Professionnels depuis le dashboard marchand.

#### A. Application réelle des permissions ✅
- Nouveau `src/hooks/usePermissions.tsx` : résout le parcours **utilisateur → idcommerce → organisation → membership → permissions** (colonne `core_memberships.permissions`, sinon rôles via `core_role_permissions`). Le propriétaire (`is_primary` / `role owner`) obtient `*` ; le superadmin a toujours l'accès complet ; cache mémoire partagé (une seule résolution par utilisateur) et fallback sûr.
- Nouveau mapping **chemin → permission** dans `src/lib/corePermissions.ts` (`DASHBOARD_ROUTE_PERMISSIONS`, `requiredPermissionsForPath`) : la règle la plus spécifique gagne ; aucun chemin sans règle ne bloque.
- Nouveau `src/components/feature/PermissionGuard.tsx` : écran « Accès non autorisé » au lieu de la page quand la permission manque.
- `DashboardLayout` : les entrées du menu (base **et** apps épinglées) sont filtrées selon les permissions ; l'`<Outlet />` est enveloppé dans le garde. Concrètement, un **Employé** ne voit plus Finance / Statistiques, un **Vendeur** ne voit que tableau de bord / produits / commandes, etc.

#### B. Fiche client unique (commandes + carnet de crédit) ✅
- **Colonnes de liaison** : `credit_customers.core_customer_id` et `commande.core_customer_id` (non destructif).
- `src/lib/zifekCore.ts` : `ensureCoreCustomer` (déduplication par compte Zifek → email → téléphone → nom), `linkCreditCustomerToCore`, `syncMerchantCustomersToCore` (rapproche tous les clients crédit **et** toutes les commandes vers le socle Personnes) et `fetchCustomerLinkStats`.
- **Automatique** : la page `/dashboard/core` synchronise à l'ouverture ; la création d'un client du carnet de crédit (`useCredit.createCustomer`) et sa modification relient aussitôt la fiche unifiée.
- **Visible** : l'onglet **Clients** du socle Personnes affiche des badges de liaison — **Compte Zifek**, **Carnet crédit**, **N commande(s)** — preuve d'une seule fiche par client.

#### C. Modifier & désactiver les personnes ✅
- `src/lib/zifekCore.ts` : `updateCoreContact` / `updateCoreCustomer` / `updateCoreProfessional` et `setCorePersonStatus` (activation/désactivation via `status`).
- `PeopleManager` : bouton **Modifier** (modal réutilisée création/édition), bouton **Désactiver / Réactiver** (mise à jour optimiste avec rafraîchissement), badge de statut, rendu estompé des fiches désactivées et **filtre de statut** (Tous / Actifs / Désactivés).
- **Fichiers clés** : `src/hooks/usePermissions.tsx`, `src/components/feature/PermissionGuard.tsx`, `src/lib/corePermissions.ts`, `src/components/feature/DashboardLayout.tsx`, `src/lib/zifekCore.ts`, `src/pages/dashboard/core/page.tsx` + `components/PeopleManager.tsx`, `src/hooks/useCredit.tsx`.
- **Migration** : `ALTER TABLE credit_customers ADD COLUMN core_customer_id bigint` ; `ALTER TABLE commande ADD COLUMN core_customer_id bigint`.

### Phase 53 : Zifek Core — permissions internes, rôle visible, fournisseurs/partenaires & socle RH ✅
- **Objectif** : appliquer réellement les permissions **à l'intérieur** de « Mon entreprise », rendre le rôle du membre connecté visible, étendre la fiche unique aux fournisseurs/partenaires, et poser le **socle RH** (Employés + Départements) prévu par la spec Core.

#### A. Permissions appliquées aux onglets internes ✅
- Chaque onglet de « Mon entreprise » porte désormais une **permission requise** : Établissements (`locations.read`), Membres (`members.read`), Départements (`members.read`), Employés (`members.read`), Rôles & permissions (`roles.manage`), Personnes (`customers.read`).
- Le composant lit `usePermissions()` et **ne rend que les onglets autorisés** ; si l'onglet courant devient interdit, on bascule automatiquement sur le premier permis. Le propriétaire (`*`) et le superadmin voient tout.

#### B. Badge de rôle dans l'en-tête du dashboard ✅
- `usePermissions` expose désormais `roleKey` / `roleLabel` (résolus depuis le membership : colonne `role`/`role_label`, ou propriétaire par défaut).
- L'en-tête du dashboard marchand affiche un badge **« Accès : {Rôle} »** (icône + libellé via `roleMeta`), visible dès la résolution.

#### C. Fiche unique étendue aux fournisseurs & partenaires ✅
- **Colonnes de liaison** : `finance_suppliers.core_contact_id` et `partenaires.core_contact_id`.
- Nouveau moteur `ensureCoreContact` (déduplication par compte Zifek → email → téléphone → nom, dans le périmètre de l'organisation et par `role_type`) + `linkSupplierToCore` / `linkPartnerToCore` / `syncMerchantPeopleToCore`.
- **Automatique** : la page `/dashboard/core` rapproche fournisseurs + partenaires vers le socle Personnes à l'ouverture (idempotent) ; la création d'un fournisseur (Finance) et d'un partenaire (boutique) est reliée aussitôt.
- L'onglet **Personnes → Contacts** affiche des badges **Fournisseur / Partenaire** prouvant la centralisation.

#### D. Socle RH : Employés & Départements ✅
- **Tables** : `core_departments` (nom, description, `parent_department_id` hiérarchie facultative, responsable) et `core_employees` (compte Zifek facultatif, établissement, département, poste, responsable, statut, dates d'entrée/sortie, email, téléphone, notes, documents). RLS activée + policies alignées sur le reste de la plateforme.
- **UI marchand** : deux nouveaux onglets de « Mon entreprise » — **Départements** (CRUD, hiérarchie, responsable, activation) et **Employés** (CRUD, liaison à un compte Zifek via recherche, département, établissement, démarrage/sortie, activation).
- Rappel produit : les fonctions RH avancées seront portées par **Zifek HR**, sur cette base.

- **Fichiers clés** : `src/lib/zifekCore.ts` (types + CRUD départements/employés + moteur contacts), `src/hooks/usePermissions.tsx` (rôle), `src/components/feature/DashboardLayout.tsx` (badge), `src/pages/dashboard/core/page.tsx` (onglets filtrés) + `components/{DepartmentsManager,EmployeesManager,PeopleManager}.tsx`, `src/hooks/useFinance.tsx`, `src/pages/dashboard/services/partenaires/page.tsx`.
- **Migration** : `CREATE TABLE core_departments / core_employees` (+ RLS + index) ; `ALTER TABLE finance_suppliers ADD COLUMN core_contact_id bigint` ; `ALTER TABLE partenaires ADD COLUMN core_contact_id bigint`.

### Phase 54 : Zifek Core — RH côté SuperAdmin, organigramme, commissions & entités centrales Produit/Service ✅
- **Objectif** : rendre le socle RH visible au SuperAdmin (départements, employés, organigramme), relier le socle RH aux commandes par l'attribution des ventes/commissions par employé, et poser les **entités centrales Produit (15) & Service (16)** en enrichissant l'existant (pas de tables doublons).

#### A. SuperAdmin — Départements, Employés & Organigramme ✅
- Nouveaux onglets en **lecture seule** sur `/superadmin/core` : **Départements** (organisation, hiérarchie, responsable, nb d'employés) et **Employés** (organisation, département, commission, statut).
- Nouvel onglet **Organigramme** (`OrgChartPanel`) : sélection de l'organisation, carte racine (propriétaire + effectif) et **arbre visuel des départements** (hiérarchie parent/enfant, responsable, employés rattachés, employés « sans département »).
- Lecture globale via `listAllCoreDepartments()` / `listAllCoreEmployees()` (tous les tenants).
- **Fichiers clés** : `src/pages/superadmin/core/page.tsx`, `components/{DepartmentsPanel,EmployeesPanel,OrgChartPanel}.tsx`.

#### B. Commissions & attribution des ventes par employé ✅
- **Schéma** : `core_employees.commission_type` (`percentage` | `fixed`) + `commission_value` ; `commande.core_employee_id` + `commande.commission_amount` (non destructif).
- **Configuration** : le marchand définit la commission de chaque employé dans **Mon entreprise → Employés** (type pourcentage OU montant fixe).
- **Attribution** : sur la page **Commandes**, une commande peut être attribuée à un employé ; la commission est calculée automatiquement (`computeCommission`) et stockée.
- **Suivi** : le gestionnaire d'employés affiche les **ventes & commissions cumulées** par employé (`fetchEmployeePerformance`).
- **Fichiers clés** : `src/lib/coreCatalog.ts` (`COMMISSION_TYPES`, `computeCommission`), `src/lib/zifekCore.ts` (`attributeOrderToEmployee`, `fetchEmployeePerformance`), `src/pages/dashboard/orders/page.tsx`, `src/pages/dashboard/core/components/EmployeesManager.tsx`.

#### C. Entité centrale Produit (spec 15) ✅
- **Colonnes** ajoutées à `product_items` : `sku`, `barcode`, `subcategory`, `videos`, `tax_config` (jsonb), `stock_tracking_enabled`, `visibility` (+ défauts). `idcommerce` fait office de `business_id` (portée commerce).
- **Formulaire produit (création & édition)** : nouvelle section **« Entité centrale »** — SKU, code-barres, sous-catégorie, visibilité (Public / Privé / Masqué), taux de TVA + prix TTC, suivi du stock.
- **Fichiers clés** : `src/pages/dashboard/products/{new,edit}/page.tsx`, `src/lib/coreCatalog.ts` (`PRODUCT_VISIBILITIES`, `normalizeTaxConfig`).

#### D. Entité centrale Service (spec 16) ✅
- **Colonnes** ajoutées à `nospartenairesservices` : `duration_minutes`, `currency`, `status`, `booking_enabled`, `online_enabled`, `location_type` (`onsite` / `remote` / `client` / `hybrid`), `employee_id`, `media`, `updated_at`. `idcommerce` fait office de `business_id`.
- **Formulaire service (création & édition)** : nouvelle section **« Entité centrale »** — durée, statut, **employé assigné** (depuis le socle RH), type de lieu (sur place / à distance / chez le client / hybride), réservation activée, visibilité en ligne.
- **Fichiers clés** : `src/pages/dashboard/services/{new,edit}/page.tsx`, `src/lib/coreCatalog.ts` (`SERVICE_LOCATION_TYPES`, `SERVICE_DURATIONS`, `SERVICE_STATUSES`, `formatDuration`).

- **Migration** : `ALTER TABLE core_employees ADD COLUMN commission_type text DEFAULT 'percentage', commission_value numeric DEFAULT 0` ; `ALTER TABLE commande ADD COLUMN core_employee_id bigint, commission_amount numeric` ; `ALTER TABLE product_items ADD COLUMN sku/barcode/subcategory/videos/tax_config/stock_tracking_enabled/visibility` ; `ALTER TABLE nospartenairesservices ADD COLUMN duration_minutes/currency/status/booking_enabled/online_enabled/location_type/employee_id/media/updated_at`.

### Phase 55 : Socle central (Catégories, Tags, Documents, Média, Calendrier) & performance employés ✅
- **Objectif** : Poser les **socles transverses** réutilisables par tous les modules (17 Catégories, 18 Tags, 19 Documents, 20 Média, 21 Calendrier) **en enrichissant l'existant** (pas de tables doublons), et étendre le **suivi de performance par employé** (objectifs, top vendeurs, export CSV).

#### A. Performance par employé (objectif de vente, top vendeurs, export CSV) ✅
- **Colonne ajoutée** à `core_employees` : `sales_target numeric DEFAULT 0` (objectif de vente).
- **Fiche employé** : nouveau champ **« Objectif de vente »** (devise du marchand) à côté de la commission.
- **Panneau de performance** (`EmployeePerformancePanel`) affiché en tête de l'onglet Employés : KPI (CA attribué, commissions cumulées, ventes attribuées, vendeurs actifs), **classement des top vendeurs** (médaille, CA, commission, barre de progression vers l'objectif) et **export CSV** (`performance-employes.csv`).
- Alimenté par l'attribution des ventes aux employés déjà en place (`commande.core_employee_id`).

#### B. 17. Catégories — système réutilisable ✅
- **Colonnes ajoutées** (non destructif) à `categorie`, `categorieservices` : `slug`, `status`, `translation` ; à `scategorie` : `slug`, `status`, `translation`. La **hiérarchie** existait déjà (`parent_id` sur `categorie`/`categorieservices`, `idcategorie` sur `scategorie`).
- Onglet **Catégories** du Socle central : bascule Produits / Services, arbre **catégorie → sous-catégories**, création/édition (nom, description, slug), rattachement hiérarchique (catégorie parente), ajout de sous-catégorie et activation/désactivation.

#### C. 18. Tags — réutilisables et filtrables ✅
- **Nouvelles tables** `core_tags` (nom, slug, couleur, portée, statut) et `core_tag_assignments` (tag → entité, UNIQUE(tag_id, entity_type, entity_id)).
- Onglet **Tags** : création (dont **suggestions en un clic** : premium, populaire, nouveau, recommandé, famille, business, urgent), édition, activation/désactivation, suppression, compteur d'usage, filtre par portée. Couleurs adossées aux rôles StyleSystem.
- Helpers de liaison `setEntityTags` / `listTagIdsForEntity` pour taguer produits, services, clients, contacts.

#### D. 19. Documents — couche documentaire centrale ✅
- **Colonnes ajoutées** (non destructif) à `documents` : `file_id`, `owner`, `entity_type`, `entity_id`, `category`, `visibility`, `uploaded_by`. Les fichiers restent dans le stockage Zifek ; le Core gère les métadonnées.
- Onglet **Documents** : liste centralisée avec **filtre par entité** (utilisateur, entreprise, client, commande, facture, projet, réservation, employé, produit, service), création/édition des métadonnées, visibilité (Privé / Entreprise / Public), suppression.

#### E. 20. Média — gestion centralisée ✅
- **Colonnes ajoutées** (non destructif) à `images` : `media_type`, `mime_type`, `size`, `storage_path`, `metadata`, `visibility`, `tenant_id`, `organization_id`, `owner`.
- Onglet **Média** : galerie avec filtre par type (Image / Vidéo / Audio / PDF / Document), référencement d'un média (titre, URL/chemin, type, visibilité, catégorie), édition et suppression. Type deviné automatiquement depuis l'extension/mime.

#### F. 21. Calendrier — base centrale ✅
- Réutilise **`booking_services`** (Calendar), **`booking_availabilities`** (Availability) et **`booking_appointments`** (RDV). **Nouvelle table** `core_calendar_events` (title, event_type, start_at, end_at, all_day, location, employee_id, entity_type/id, status) pour réunions / tâches / événements internes.
- Onglet **Calendrier** : agenda unifié (RDV de réservation + événements internes), regroupé par jour, filtre par type (Rendez-vous, Réservation, Réunion, Tâche, Événement, Disponibilité), création d'événement (date/heure, lieu, **employé assigné** depuis le socle RH, statut), suppression.

#### G. Fichiers clés
- `src/lib/coreSocle.ts` (types + CRUD catégories / tags / documents / média / calendrier)
- `src/pages/dashboard/socle/page.tsx` + `components/{CategoriesTab,TagsTab,DocumentsTab,MediaTab,CalendarTab}.tsx`
- `src/pages/dashboard/core/components/EmployeePerformancePanel.tsx`, `EmployeesManager.tsx`
- `src/lib/zifekCore.ts` (`sales_target`), `src/router/config.tsx` (route `/dashboard/socle`), `src/components/feature/DashboardLayout.tsx` (entrée « Socle central »)

- **Migration** : `ALTER TABLE core_employees ADD COLUMN sales_target numeric DEFAULT 0` ; `ALTER TABLE categorie/categorieservices/scategorie ADD COLUMN slug text, status text DEFAULT 'active', translation jsonb` ; `ALTER TABLE documents ADD COLUMN file_id text, owner integer, entity_type text, entity_id text, category text, visibility text DEFAULT 'private', uploaded_by integer` ; `ALTER TABLE images ADD COLUMN media_type text DEFAULT 'image', mime_type text, size bigint DEFAULT 0, storage_path text, metadata jsonb, visibility text DEFAULT 'private', tenant_id integer, organization_id integer, owner integer` ; `CREATE TABLE core_tags / core_tag_assignments / core_calendar_events` (+ RLS + index).

### Phase 56 : Câblage des socles dans les fiches (tags produit/service), médiathèque produit & calendrier mensuel ✅
- **Objectif** : faire que les socles transverses posés en Phase 55 soient **réellement consommés** par les modules — associer des **tags** directement sur les fiches Produit & Service, réutiliser le **socle Média** comme sélecteur d'images des produits, et offrir une **vue calendrier mensuelle visuelle** (grille) dans l'onglet Calendrier.

#### A. Tags sur les fiches Produit & Service ✅
- Nouveau composant réutilisable **`TagSelector`** (`src/components/feature/TagSelector.tsx`) : charge les tags du socle (`listCoreTags`), filtre par portée (`scope="product"` / `"service"`), puces colorées (rôles StyleSystem), activation/désactivation en un clic, état vide pointant vers **Socle central → Tags**.
- **Formulaires Produit (création & édition)** : bloc **« Tags »** dans la section *Entité centrale*. À l'enregistrement, la sélection est persistée via `setEntityTags(orgId, 'product', productId, tagIds)` ; en édition, les tags existants sont rechargés via `listTagIdsForEntity('product', id)`.
- **Formulaires Service (création & édition)** : même composant (`scope="service"`), persistance via `setEntityTags(orgId, 'service', serviceId, tagIds)`. La création de service récupère désormais l'`id` inséré (`.select('id').single()`) pour lier les tags.
- L'`orgId` est résolu via `getOrganizationByCommerce(getCommerceId(user))` dans chaque formulaire.

#### B. Socle Média réutilisé pour les images produit ✅
- Nouveau composant **`MediaLibraryPicker`** (`src/components/feature/MediaLibraryPicker.tsx`) : modal branché sur le socle **Média** (`listCoreMedia`, filtré sur les images), recherche, sélection multiple (ou unique), renvoyant les URL choisies.
- **Nouveau produit** : bouton **« Choisir depuis la médiathèque »** dans la section Médias → ajoute des images réutilisées à la galerie du produit (dédupliquées, supprimables), fusionnées au tableau `media` à l'enregistrement.
- **Uploads centralisés** : chaque image/vidéo téléversée sur une fiche produit est **enregistrée dans le socle Média** (`createCoreMedia`, best-effort) → la médiathèque s'enrichit au fil des créations et reste la source unique.
- **Édition produit** : bouton médiathèque pour définir l'image de couverture depuis la bibliothèque.
- Les médias sont rattachés à l'organisation (`organization_id`) et au marchand (`owner`), visibilité *Entreprise* par défaut.

#### C. Calendrier mensuel visuel (grille) ✅
- L'onglet **Calendrier** du Socle central gagne un **basculement Liste / Mois** (segmented control).
- **Vue Mois** : grille 7 colonnes (Lun → Dim), navigation **mois précédent / suivant**, jour courant surligné, **2 événements** affichés par jour (badge type coloré + titre) avec compteur « +N autres ».
- **Clic sur un jour** → ouverture du formulaire d'événement pré-rempli à cette date. Le filtre par type s'applique aussi à la grille.

#### D. Fichiers clés
- `src/components/feature/TagSelector.tsx`, `src/components/feature/MediaLibraryPicker.tsx`
- `src/pages/dashboard/products/{new,edit}/page.tsx`, `src/pages/dashboard/services/{new,edit}/page.tsx`
- `src/pages/dashboard/socle/components/CalendarTab.tsx`

- **Migration** : aucune nouvelle table (réutilise `core_tags`, `core_tag_assignments`, `images`, `core_calendar_events`).

### Phase 57 : Socle central — glisser-déposer média & 6 nouveaux socles (Disponibilités, Statuts, Numérotation, Devises, Pays/Localisation, Langues) ✅
- **Objectif** : permettre le **glisser-déposer de fichiers** directement dans la médiathèque (upload + enregistrement auto dans le socle Média), et poser les **socles système transverses** 22 → 27 en **enrichissant l'existant** (pas de tables doublons). Tous ces socles vivent dans **Zifek Core**, exposés en **onglets supplémentaires** de la page Socle central.

#### A. Médiathèque — glisser-déposer ✅
- Zone de **drag & drop** en tête de l'onglet **Média** : dépose ou clic pour parcourir, accepte **image / vidéo / audio / PDF / document** (50 Mo max par fichier).
- Chaque fichier est **téléversé vers le stockage Zifek** (`uploadLibraryFile` → SeaweedFS, dossier `users/{commerceId}`) puis **automatiquement enregistré dans le socle Média** (`createCoreMedia` : type deviné depuis l'extension/mime, taille, visibilité Privé). Message de résultat (ajoutés / échecs).
- Nouvelle fonction `uploadLibraryFile` dans `src/hooks/useUpload.ts` (limite globale 50 Mo, tous médias).

#### B. 22. Disponibilités — couche Availability ✅
- **Nouvelle table** `core_availability_rules` (tenant, organisation, calendrier, employé, `entity_type`/`entity_id`, `rule_type`, libellé, jour de la semaine, heures début/fin, dates début/fin, `exclusive`, `status`).
- Types couverts : **disponibilité, horaires, pause, congé, fermeture, réservation, blocage manuel, indisponibilité**.
- **Détection de conflits** (`findAvailabilityConflict`) : deux règles bloquantes qui se chevauchent sur la même cible et le même jour sont refusées à l'enregistrement → le socle empêche les doubles réservations quand le module exige l'exclusivité.
- Onglet **Disponibilités** : compteurs par type, liste (type / cible / jour / créneau), création/édition (exclusivité), suppression ; alerte de conflit dans le formulaire.

#### C. 23. Statuts — système standard + statuts métier ✅
- **Nouvelle table** `core_statuses` (portée, code, libellé, couleur, `is_system`, ordre). **9 statuts standard** semés (active, inactive, draft, pending, confirmed, cancelled, completed, archived, deleted).
- Chaque module peut définir ses **propres statuts métier** (portées : générique, produit, service, commande, facture, réservation, employé, projet) — **aucun workflow universel imposé**.
- Onglet **Statuts** : sélecteur par portée, affichage des statuts standard (verrouillés) + statuts métier personnalisés (création/édition/couleur/suppression).

#### D. 24. Numérotation — système central ✅
- **Nouvelle table** `core_numbering` (organisation, `entity_type`, libellé, `prefix`, `sequence`, `padding`, `year`, `reset_frequency`, `last_reset_at`).
- Types prêts : devis (DEV), facture (FAC), commande (CMD), réservation (RES), document (DOC), ticket (TCK). **Aperçu live** du prochain numéro (`PREFIX-ANNÉE-00001`).
- Onglet **Numérotation** : liste des configurations (type, prochain numéro, padding, reset), création/édition (préfixe, padding, année, fréquence de réinitialisation), suppression.

#### E. 25. Devises — devise principale + multi-devises ✅
- **Colonnes ajoutées** (non destructif) à `monaie` : `precision`, `symbol_position`, `is_active`, `exchange_rate`, `updated_at`. **Nouvelle table** `core_currency_settings` (une **devise principale** par organisation).
- Onglet **Devises** : sélecteur de **devise principale**, recherche, liste éditable inline (symbole + position, précision, **taux de change**, activation). Aucune devise n'est mélangée implicitement.

#### F. 26. Pays & Localisation ✅
- **Colonnes ajoutées** (non destructif) à `pays` : `iso2`, `iso3`, `currency_code`, `region`, `locale`, `is_active`. Enrichissement des pays prioritaires (Maroc, Sénégal, Côte d'Ivoire, Cameroun, Bénin, Togo, Gabon, RDC, Guinée, Kenya, Afrique du Sud, France, Belgique, Espagne, Portugal, Allemagne).
- Le Core ne fournit que les **informations pays/localisation** ; les **règles fiscales** restent dans Finance/Localization.
- Onglet **Pays & Localisation** : recherche, filtre « configurés uniquement », édition inline (devise, région, locale), activation.

#### G. 27. Langues — internationalisation ✅
- Réutilise la table `languages` (fr / en / ar / darija déjà présentes). **Helper `TranslationMap`** (`{ fr, en, ar }`) pour stocker plusieurs **versions traduisibles** sans dupliquer l'entité.
- Onglet **Langues** : cartes par langue (drapeau, nom natif, sens d'écriture), **définition de la langue par défaut** (exclusive), activation/désactivation, création d'une langue (code, libellé, nom natif, drapeau, sens LTR/RTL).

#### H. Fichiers clés
- `src/lib/coreSystem.ts` (Statuts, Numérotation, Devises, Pays, Langues), `src/lib/coreAvailability.ts` (Disponibilités + conflits)
- `src/pages/dashboard/socle/components/{MediaTab,AvailabilityTab,StatusesTab,NumberingTab,CurrenciesTab,CountriesTab,LanguagesTab}.tsx`
- `src/pages/dashboard/socle/page.tsx` (onglets supplémentaires), `src/hooks/useUpload.ts` (`uploadLibraryFile`)

- **Migration** : `ALTER TABLE monaie ADD COLUMN precision int DEFAULT 2, symbol_position text DEFAULT 'before', is_active int DEFAULT 1, exchange_rate numeric(18,8) DEFAULT 1, updated_at timestamptz` ; `ALTER TABLE pays ADD COLUMN iso2 text, iso3 text, currency_code text, region text, locale text, is_active int DEFAULT 1` (+ enrichissement des pays) ; `CREATE TABLE core_statuses / core_numbering / core_currency_settings / core_availability_rules` (+ RLS + index) ; seed des 9 statuts standard.

#### I. Reste à faire (vagues suivantes)
- Consommer ces socles dans les modules métier (devis/factures → Numérotation, commandes → Statuts métier, réservations → Disponibilités).
- Traductions de données effectives sur les entités (intitulés produits/services par langue).

### Phase 58 : Zifek Core — 13 nouveaux socles transverses (Communication, Timeline, Notes, Custom Fields, Relations, Rôles, Permissions, API, Events, Workflows, Audit, Soft Delete) ✅
- **Objectif** : poser les **couches centrales** 30 → 42 décrites par la spec, réutilisables par CRM, Support, Booking, Sales, Marketing, Finance et AI. Chacune vit comme **onglet supplémentaire** de la page **Socle central** (`/dashboard/socle`), en **ajoutant uniquement ce qui manque** (nouvelle table) ou en **enrichissant l'existant** (rôles/permissions déjà là).

#### A. 30. Communication — système central ✅
- **Nouvelles tables** `core_conversations` et `core_conversation_messages`.
- Canaux : **message interne, email, WhatsApp, notification** (opérationnels) + **SMS** (référencé, intégration à venir). Chaque conversation peut être **reliée à une entité** (Client, Entreprise, Commande, Réservation, RDV, Ticket).
- Onglet **Communication** : compteurs par canal, filtres par statut (ouverte / en attente / fermée), création de conversation avec entité liée, **fil de discussion** (messages entrant/sortant) et envoi de messages. Helper `ensureEntityConversation` pour émettre un message depuis un module.

#### B. 31. Activity Timeline — timeline centrale ✅
- **Nouvelle table** `core_activity_timeline` (entité, type d’événement, titre, description, auteur, montant/devise, référence).
- Onglet **Timeline** : journal chronologique par entité (RDV, devis, facture, paiement, message…), KPI par type d’entité, recherche par entité, enregistrement manuel d’événements. Helper `logTimelineEvent` réutilisable par CRM/Finance/Support/AI.

#### C. 32. Notes — notes internes ✅
- **Nouvelle table** `core_notes` (entité, titre, contenu, visibilité interne/privée, épinglage).
- Onglet **Notes** : création/édition, épinglage, filtre par entité, KPI (total / privées / épinglées). **Les notes privées ne sont jamais exposées à l’AI Client** (`listAiVisibleNotes` ne renvoie que les notes internes).

#### D. 33. Custom Fields — champs personnalisés ✅
- **Nouvelles tables** `core_custom_fields` (définition) et `core_custom_field_values` (valeur, UNIQUE par entité). Architecture **Entity → Définition → Valeur**.
- Types validés : **text, number, date, boolean, select, multi-select, relation**. Onglet **Champs perso.** : sélecteur d’entité (client, contact, produit, service, commande, projet, réservation, professionnel), création/édition (options, entité cible pour les relations, champ requis), activation, compteur de valeurs.

#### E. 34. Relations entre entités ✅
- **Nouvelle table** `core_entity_relations` (source → cible, type de relation, UNIQUE). Types courants : lié à, appartient à, client d’une entreprise, travaille pour, propose, a réservé, assigné à…
- Onglet **Relations** : création de relations entre n’importe quelles entités du socle, KPI par couple d’entités, suppression.

#### F. 35. Rôles ✅
- Réutilise **`core_roles`** : **11 rôles standards** semés (Propriétaire, Administrateur, Manager, Employé, Comptable, Commercial, Marketing, Support, Réceptionniste, Éditeur, Lecteur) + **création de rôles personnalisés** par entreprise. Onglet **Rôles & Permissions → Rôles** : cartes (niveau, standard/personnalisé, nb de permissions, nb de membres), création/édition d’un rôle personnalisé avec **sélecteur de permissions par module**.

#### G. 36. Permissions granulaires ✅
- **Nouvelle table** `core_permissions` (registre : clé, module, ressource, action, libellé) + **26 permissions** semées (`customer.read/create/update/delete`, `appointment.*`, `invoice.*`, `product.*`, `business.settings.*`…). Attribution via `core_role_permissions` (enrichi de `scope`/`scope_id`).
- Périmètres : **globale, entreprise, établissement, module, ressource**. Onglet **Permissions** : catalogue regroupé par module, ajout/suppression de permissions personnalisées, rappel des périmètres.

#### H. 37. Resource-level security ✅
- **Nouvelle table** `core_access_scopes` (user → organisation → établissement → module → ressource, droits lire/écrire/supprimer).
- La sécurité ne s’arrête pas au rôle : on vérifie **User → Business → Branch → Resource** (`checkResourceAccess`). Onglet **Accès aux ressources** : schéma visuel du parcours, **testeur d’accès** (utilisateur + ressource + action → autorisé/refusé), gestion des périmètres (ex. un manager de Fès n’accède pas aux données de Casablanca).

#### I. 38. API-First ✅
- **Nouvelles tables** `core_api_keys` (nom, préfixe, hash, portées, **rate limiting**, statut, expiration) et `core_webhooks` (URL, événements écoutés, secret, statut, dernier appel). Documentation **vivante des endpoints REST** exposés.
- Onglet **API & Webhooks** : génération de clés d’API (affichée **une seule fois**), révocation/suppression, gestion des webhooks, et liste des endpoints (méthode, chemin, auth).

#### J. 39. Event Bus ✅
- **Nouvelles tables** `core_event_types` (registre) et `core_event_log` (journal). **13 événements** semés : `customer.created/updated`, `appointment.created/confirmed/cancelled`, `booking.created/confirmed/cancelled`, `order.created/completed`, `invoice.created/paid`, `payment.received`.
- Onglet **Événements** : registre des types (activation/désactivation, ajout), **émission** d’événements (avec entité liée), journal filtrable par catégorie, marquage traité/à traiter. Ces événements peuvent déclencher notifications, workflows, marketing, analytics et actions AI.

#### K. 40. Workflow Engine ✅
- **Nouvelles tables** `core_workflows`, `core_workflow_steps`, `core_workflow_runs`. Infrastructure **générique** : déclencheur (événement) → étapes (action / attente / condition / notification) → exécutions.
- Actions disponibles : envoyer une notification / un email / un rappel, créer une tâche, demander un avis, mettre à jour un statut, appeler un webhook. Onglet **Workflows** : liste + détail, éditeur d’étapes ordonnées, statut (brouillon/actif/en pause), **simulation** d’exécution journalisée.

#### L. 41. Audit Log ✅
- **Nouvelle table** `core_audit_log` (utilisateur, action, ressource, **avant/après**, IP). **Immutabilité** : RLS avec policy `SELECT` + `INSERT` uniquement — **aucune policy UPDATE/DELETE** → non modifiable par les utilisateurs standards (y compris anon).
- Onglet **Audit** : KPI par action, filtres, liste dépliable affichant les valeurs **avant/après**. Helper `logAudit` réutilisable par tous les modules.

#### M. 42. Soft Delete ✅
- **Colonnes ajoutées** (non destructif) `deleted_at`, `deleted_by`, `archived_at`, `archived_by` sur `core_customers`, `core_contacts`, `core_professionals`, `core_tags`, `core_calendar_events` (+ `deleted_at/by` sur `core_notes`, `core_conversations`).
- Onglet **Corbeille** : sélection par table, liste des éléments supprimés (dates/auteur), **restauration** en un clic, **suppression définitive** (confirmation) réservée aux données légalement/techniquement supprimables.

#### N. Fichiers clés
- Bibliothèques : `src/lib/coreCommunication.ts`, `coreTimeline.ts`, `coreNotes.ts`, `coreCustomFields.ts`, `coreRelations.ts`, `coreRoles.ts`, `corePermissions.ts` (enrichi), `coreApi.ts`, `coreEvents.ts`, `coreWorkflow.ts`, `coreAudit.ts`
- Onglets : `src/pages/dashboard/socle/components/{CommunicationTab,TimelineTab,NotesTab,CustomFieldsTab,RelationsTab,RolesPermissionsTab,ApiTab,EventsTab,WorkflowsTab,AuditTab,TrashTab}.tsx`
- Branchement : `src/pages/dashboard/socle/page.tsx` (11 onglets supplémentaires)

- **Migration** : `CREATE TABLE core_conversations / core_conversation_messages / core_activity_timeline / core_notes / core_custom_fields / core_custom_field_values / core_entity_relations / core_permissions / core_access_scopes / core_api_keys / core_webhooks / core_event_types / core_event_log / core_workflows / core_workflow_steps / core_workflow_runs / core_audit_log` (+ index + RLS) ; `ALTER TABLE core_role_permissions ADD COLUMN scope text DEFAULT 'global', scope_id bigint` ; seed des **11 rôles standards**, **26 permissions**, des **13 types d’événements** et des droits par défaut (propriétaire/administrateur = toutes les permissions, manager = lecture/écriture, lecteur = lecture).

#### O. Reste à faire (vagues suivantes)
- Câblage **sortant** module par module : émettre automatiquement les événements (order.created, invoice.paid…), déclencher les workflows réels, envoyer les messages via les canaux (email/WhatsApp actifs, SMS à venir).
- Brancher l’**envoi réel** des notifications SMS/WhatsApp (intégrations) et l’**exécution effective** des actions de workflow (aujourd’hui le moteur journalise le déroulé).
- Exploiter la timeline et les notes dans les fiches (client, commande, réservation) et exposer l’API du Core via Edge Functions avec authentification par clé.

### Phase 59 : Zifek Core — événements auto, Timeline/Notes dans les fiches & API Core sécurisée ✅
- **Objectif** : rendre les socles 30 → 42 réellement **consommés** : émettre automatiquement les événements du socle lors des créations métier, intégrer les panneaux **Timeline** et **Notes** directement dans les fiches (client / commande / réservation), et **exposer l’API du Core** via une Edge Function protégée par **clé d’API** (auth + scopes + rate limiting + logging réels).

#### A. Câblage automatique des événements (Event Bus + Timeline) ✅
- Nouveau module `src/lib/coreEventHooks.ts` : fonction unique `emitCoreActivity` — résout l’organisation (`getOrganizationByCommerce`), émet l’**événement du socle** (`emitEvent` → `core_event_log`) **et** enrichit la **Timeline** (`logTimelineEvent` → `core_activity_timeline`). Best-effort : ne bloque jamais le métier. Helper `eventKeyToTimelineType` (mapping clé d’événement → étape de timeline).
- **Commande (boutique publique)** — `CommandePage.tsx` : émission de `order.created` après création de la commande (montant, devise, client, type).
- **Commande (dashboard)** — `orders/new/page.tsx` : capture de l’id créé (`.select('id').single()`) puis émission de `order.created`.
- **Factures (Finance)** — `finance/factures/page.tsx` : émission de `invoice.created` à la création (montant, numéro, client) et de `invoice.paid` lorsque le statut passe à **payée**.

#### B. Panneaux Timeline & Notes dans les fiches ✅
- Composants réutilisables : `src/components/feature/EntityTimelinePanel.tsx` (journal d’interactions + ajout d’un événement), `src/components/feature/EntityNotesPanel.tsx` (notes internes/privées + épinglage + suppression), et `src/components/feature/EntityActivityTabs.tsx` (segmented control **Timeline / Notes**, résolvant l’organisation une seule fois).
- **Fiche client** (`apps/customers-manager/detail/page.tsx`) : nouvel onglet **« Timeline & Notes »** (entité `customer`).
- **Fiche commande** (`dashboard/orders/page.tsx`) : panneaux intégrés dans la **ligne dépliée** (entité `order`).
- **Fiche réservation** (`apps/hebergement/components/ReservationsView.tsx`) : bouton de dépliage par réservation → panneaux (entité `booking`).

#### C. API Core exposée via Edge Function protégée par clé d’API ✅
- Nouvelle Edge Function **`core-api`** (slug `core-api`, `verify_jwt = false`) déployée : authentification par **clé d’API** (`x-api-key` ou `Authorization: Bearer`), **vérification par hash** identique au frontend (`coreApi.ts`), contrôle du statut et de l’expiration.
- **Authorization par scopes** (`read` / `write` / `events`), **validation** des corps (422 sur champ requis manquant), **rate limiting réel** (compteur par minute en base dans la nouvelle table `core_api_request_log` → 429 au dépassement) et **logging** de chaque appel + mise à jour de `last_used_at`.
- **Endpoints** : `GET ping` (santé + scopes + rate limit), `GET/POST customers`, `GET timeline`, `GET/POST events`, `POST notes`.
- Client **service-role** uniquement (aucun appel `auth.getUser`). Documentation des endpoints ajoutée à `src/lib/coreApi.ts` (`API_ENDPOINTS`).
- **Migration** : `CREATE TABLE core_api_request_log` (+ index + RLS) pour le rate limiting réel.

#### D. Fichiers clés
- `src/lib/coreEventHooks.ts`, `src/components/feature/{EntityTimelinePanel,EntityNotesPanel,EntityActivityTabs}.tsx`
- `src/pages/public/CommandePage.tsx`, `src/pages/dashboard/orders/new/page.tsx`, `src/pages/dashboard/finance/factures/page.tsx`
- `src/pages/dashboard/apps/customers-manager/detail/page.tsx`, `src/pages/dashboard/orders/page.tsx`, `src/pages/dashboard/apps/hebergement/components/ReservationsView.tsx`
- `supabase/functions/core-api/index.ts` (Edge Function déployée), `src/lib/coreApi.ts`

#### E. Reste à faire (vagues suivantes)
- Brancher les **consommateurs** d’événements : exécuter les workflows, envoyer les notifications, alimenter le marketing/analytics.
- Émettre les événements restants (réservation confirmée/annulée, paiement reçu) depuis les modules concernés.
- Enregistrer également les appels API dans `core_audit_log` et ajouter une page marchand de gestion des clés d’API / journal d’appels.

### Phase 60 : Zifek Core — Search Engine interne, Global Search & AI Ready (Tool Gateway) ✅
- **Objectif** : poser les couches **43. Search Engine interne**, **44. Global Search** et **45. AI Ready**, réutilisables par tous les modules et par **Zifek AI** — sans jamais laisser l’IA accéder directement à la base.

#### A. 43. Search Engine interne ✅
- **Nouvelles tables** `core_search_index` (index centralisé : entité, titre, sous-titre, mots-clés, URL, type, métadonnées, UNIQUE(org, type, id)) et `core_search_history` (recherches récentes).
- Couvre **clients, entreprises, produits, services, documents, commandes, factures, rendez-vous, réservations, hébergements** (`SEARCH_ENTITY_TYPES`).
- **La recherche RESPECTE LES PERMISSIONS** : chaque type d’entité porte une **permission requise** ; les types non autorisés sont **retirés avant l’affichage** (un utilisateur ne découvre jamais une ressource simplement parce qu’elle est indexée). `searchGlobal({ organizationId, query, canAccess })` applique ce filtrage.
- **Réindexation en un clic** (`reindexOrganization`) : reconstruit l’index depuis les données réelles de façon **idempotente** et multi-sources (clients, commandes, factures, produits, services, documents, hébergements, réservations, rendez-vous).
- Bibliothèque : `src/lib/coreSearch.ts`.

#### B. 44. Global Search (dashboard) ✅
- Nouvelle barre **Recherche globale** dans l’en-tête du dashboard (`src/components/feature/GlobalSearchBar.tsx`) : résultats **groupés** par catégorie, chaque groupe coloré par rôle StyleSystem.
- Résultats **filtrés par permissions** (via `usePermissions`), navigation SPA au clic, **recherches récentes**, compteur d’éléments indexés.
- Ex : « Ahmed » → Clients, Commandes, Factures, Rendez-vous, Documents.

#### C. 45. AI Ready — Zifek AI Tool Gateway ✅
- **Nouvelles tables** `core_ai_tools` (registre des outils : clé, libellé, permission requise, entité, activation) et `core_ai_tool_calls` (journal des appels).
- **9 outils semés** : `search_customers`, `search_businesses`, `search_services`, `search_products`, `search_accommodations`, `search_activities`, `get_customer_orders`, `get_customer_appointments`, `get_customer_bookings`.
- **Flux garanti** : AI → `tool()` → **Authorization** → Zifek Core → **Validated result**. `invokeAiTool` vérifie l’activation, la **permission requise**, valide les paramètres, exécute la requête scopée et **journalise chaque appel**.
- Bibliothèque : `src/lib/coreAiTools.ts`.

#### D. Onglets Socle central & API ✅
- **Recherche** (`SearchTab`) et **Passerelle AI** (`AiGatewayTab`) ajoutés à `src/pages/dashboard/socle/page.tsx`.
- Edge Function **`core-api`** enrichie : `GET /core-api/ai/tools` et `POST /core-api/ai/invoke` (authorization par scopes, validation, exécution, journalisation).

#### E. Fichiers clés
- `src/lib/{coreSearch,coreAiTools}.ts`, `src/components/feature/{GlobalSearchBar,DashboardLayout}.tsx`
- `src/pages/dashboard/socle/components/{SearchTab,AiGatewayTab}.tsx`, `src/pages/dashboard/socle/page.tsx`
- `supabase/functions/core-api/index.ts`, `src/lib/coreApi.ts`

#### F. Reste à faire (vagues suivantes)
- Réindexation **automatique** à la création/modification des entités.
- Câbler les consommateurs d’événements (workflows, notifications).
- Étendre le Tool Gateway (agenda, incidents) et un mode **function-calling** multi-étapes.

### Phase 61 : Zifek Core — réindexation auto, consommateurs d’événements & function-calling multi-étapes ✅
- **Objectif** : clôturer les trois « restes à faire » de la Phase 60 — l’index de recherche se met à jour **tout seul**, les événements du socle **déclenchent réellement** leurs consommateurs (workflows + notifications), et le Tool Gateway sait **enchaîner plusieurs outils** pour Zifek AI.

#### A. Réindexation automatique (spec 43) ✅
- Nouvelle fonction **`reindexOne({ tenantId, organizationId, commerceId, entityType, entityId })`** dans `src/lib/coreSearch.ts` : relit **une seule entité** dans sa table source et fait un `upsert` dans `core_search_index` (client, commande, facture, produit, service, document, hébergement, réservation, RDV). Idempotent, best-effort, ne lève jamais.
- **Branchement central** dans `emitCoreActivity` (`src/lib/coreEventHooks.ts`) : toute émission d’événement déclenche aussi la réindexation de l’entité — donc **plus besoin du bouton manuel** pour les flux métier.
- **Émissions ajoutées** pour couvrir les entités demandées : **client** (`PeopleManager` → `customer.created` / `customer.updated`), **produit** (`products/new` → `product.created`, `products/edit` → `product.updated`). Les **commandes** et **factures** émettaient déjà (`order.created`, `invoice.created`, `invoice.paid`).
- La réindexation de la **fiche client unifiée** est aussi déclenchée à la création d’un client via `ensureCoreCustomer` (`zifekCore.ts`).
- Le lecteur « produit » de la réindexation globale pointe désormais vers **`product_items`** (le catalogue réellement utilisé) au lieu de l’ancienne table `product`.

#### B. Consommateurs d’événements — workflows + notifications (spec 39 → 40) ✅
- Nouveau module **`src/lib/coreEventConsumers.ts`** : `consumeCoreEvent({ tenantId, organizationId, eventKey, entityType, entityId, payload })` branche un événement sur ses consommateurs :
  1. **Workflow Engine** : exécute les **workflows actifs** dont le déclencheur correspond (`listActiveWorkflowsForEvent`).
  2. **Notifications** : émet la **notification par défaut** de l’événement (`EVENT_NOTIFICATION_MAP` : order.created, invoice.paid, booking.confirmed, appointment.*, customer.created, payment.received…).
- Le moteur de workflow gagne un **runner réel** : **`executeWorkflowRun`** (`src/lib/coreWorkflow.ts`) déroule les étapes — `wait` (attente journalisée), `condition` (évaluée), actions de notification (`send_notification`, `send_reminder`, `ask_review`, `create_reminder`, `create_task`, `update_status`, `send_email`) → **émission effective** d’une notification du socle, `call_webhook` (référencé, non configuré → ignoré). Deux modes : **`live`** (défaut, effets réels) et **`simulate`** (bouton « Simuler »). `runWorkflow` est conservé (compatibilité onglet Workflows).
- **Câblage** : `emitCoreActivity` appelle désormais, après l’émission, **`consumeCoreEvent`** (workflows + notification) puis **`reindexOne`** — chaque étape en try/catch, aucun consommateur ne bloque le métier.
- Onglets concernés : **Événements** (le journal se remplit, les événements sont désormais « consommés »), **Workflows** (les runs s’exécutent réellement), **Notifications** (les notifications arrivent automatiquement).

#### C. Tool Gateway — function-calling multi-étapes (spec 45) ✅
- **`invokeAiToolChain(steps, ctx, opts)`** dans `src/lib/coreAiTools.ts` : exécute une **suite d’outils** dans l’ordre. Chaque étape passe par la même authorization + validation + journalisation que `invokeAiTool`.
- **Réutilisation des résultats** : une étape peut référencer le résultat d’une précédente via **`{{alias.chemin}}`** (ex. `{{customers.0.id}}`), `{{step_N.chemin}}`, `$prev` / `$last`. Les alias sont posés par l’étape (`alias: "customers"`).
- **Exécution conditionnelle** : `ifPrevious` = `always` | `has_results` | `no_results` (enchaînement intelligent selon ce que l’étape précédente a renvoyé).
- **Garde-fous** : maximum d’étapes (10 par défaut, 25 max), **arrêt** si une étape échoue en autorisation/outil inconnu (`stoppedAt` + message).
- **API Core** : nouvel endpoint **`POST /core-api/ai/chain`** (Edge Function `core-api`) — renvoie les résultats de chaque étape ; gestion des scopes par outil, résolution des `{{…}}` côté serveur, journalisation de chaque appel (`source: api_chain`).
- **UI** : l’onglet **Passerelle AI** gagne un basculement **Appel simple / Multi-étapes** — éditeur d’étapes (outil, alias, paramètres JSON avec `{{…}}`, condition), bouton **Enchaîner**, et affichage étape par étape des résultats (ou de l’étape d’arrêt en cas d’échec).

#### D. Fichiers clés
- `src/lib/coreSearch.ts` (`reindexOne`, `reindexOrganization` produit → `product_items`), `src/lib/coreEventHooks.ts` (consommateurs + réindex), `src/lib/coreEventConsumers.ts` (nouveau), `src/lib/coreWorkflow.ts` (`executeWorkflowRun`, `listActiveWorkflowsForEvent`), `src/lib/coreAiTools.ts` (`invokeAiToolChain`), `src/lib/zifekCore.ts` (`ensureCoreCustomer` → réindex)
- `src/pages/dashboard/core/components/PeopleManager.tsx`, `src/pages/dashboard/products/{new,edit}/page.tsx`, `src/pages/dashboard/socle/components/AiGatewayTab.tsx`, `src/pages/dashboard/socle/components/EventsTab.tsx`
- `supabase/functions/core-api/index.ts` (`/ai/chain`), `src/lib/coreApi.ts` (doc endpoint)

#### E. Reste à faire (vagues suivantes)
- **Consommateurs additionnels** : marketing (segments), analytics, appels webhook réels signés.
- **Appel de webhooks sortants** configurés dans les workflows et les abonnements `core_webhooks`.
- Envoi **email/SMS réel** depuis les actions de workflow (aujourd'hui notification du socle en in-app/email logique).

### Phase 62 : Zifek Core — Action Layer, Idempotence, Concurrence, Stockage, Paramètres, Onboarding, Profil business & Vérification (specs 46 → 53) ✅
- **Objectif** : poser les huit dernières fondations du Core — l'**Action Layer** (46), l'**idempotence** (47), la **gestion de concurrence / double booking** (48), l'**abstraction de stockage** (49), les **paramètres multi-niveaux** (50), l'**onboarding** (51), le **profil business public** (52) et la **vérification** (53). Chaque brique est exposée comme **onglet supplémentaire** de la page **Socle central** (`/dashboard/socle`) et, pour l'essentiel, comme **endpoint de l'API Core**.

#### A. 46. API / Action Layer ✅
- **Nouvelle table `core_actions`** : `action_id`, `actor_user_id`/`actor_name`, `tenant_id`/`organization_id`, `resource_type`/`resource_id`, `permission`, `parameters`, `status`, `result`, `error`, `idempotency_key`, `duration_ms`, `source`, `created_at`.
- **`src/lib/coreActions.ts`** : `runCoreAction()` exécute une action de bout en bout — **permission → (idempotence) → exécution → journalisation**. Ne lève jamais : renvoie un résultat normalisé (`success` / `failed` / `denied` / `duplicate`). Catalogue `CORE_ACTIONS` (create_customer, create_appointment, create_booking, create_order, create_invoice, record_payment, reserve_resource, update_status…).
- Onglet **Actions** : KPI (journalisées / succès / rejouées / refusées), catalogue des actions standard, **testeur** (exécution d'une action avec ou sans clé d'idempotence, contrôle de permission) et **journal** des actions.

#### B. 47. Idempotence ✅
- **Nouvelle table `core_idempotency_keys`** (organisation, `scope`, `idempotency_key`, `request_hash`, `entity_type`/`entity_id`, `status`, `response`, `created_at`) + index unique. Domaines critiques : **commandes, réservations, paiements, rendez-vous, factures**.
- **`src/lib/coreIdempotency.ts`** : `withIdempotency()` — un second appel avec la **même clé** renvoie la **réponse mémorisée** au lieu de ré-exécuter (anti double traitement concurrent via `in_progress`). `generateIdempotencyKey()`, `hashRequest()`.
- Onglet **Idempotence** : KPI, **démonstration** « 2 envois → 1 seul effet », liste des clés mémorisées.

#### C. 48. Concurrency / Double booking ✅
- **Nouvelle table `core_resource_locks`** (ressource, détenteur, plage début/fin, `exclusive`, statut). Types : rendez-vous, chambre, appartement, villa, équipement, table, véhicule, ressource.
- **`src/lib/coreConcurrency.ts`** : `reserveResource()` refuse la réservation si la ressource est **déjà prise sur une plage qui se chevauche** (`findResourceConflict`, `overlaps`) → la vérification finale est faite **au moment de l'action**, y compris **côté serveur** dans l'Edge Function.
- Onglet **Concurrence** : KPI, **testeur** (réserver une ressource sur une plage → conflit détecté), liste des verrous avec libération.

#### D. 49. File Storage — abstraction ✅
- **Nouvelle table `core_storage_providers`** (fournisseur par défaut plateforme/société : SeaweedFS, Readdy Backend Storage, S3 compatible…). Seed des fournisseurs.
- **`src/lib/coreStorage.ts`** : contract `StorageProvider` + registre (`seaweedfs`, `readdy`) et **API agnostique** `upload()` / `download()` / `remove()` / `getUrl()`. Les modules n'appellent QUE ces fonctions, sans connaître le fournisseur.
- Onglet **Stockage** : liste des fournisseurs (définir par défaut, activer/désactiver), doc de l'API agnostique, **test d'upload** réel.

#### E. 50. Settings — paramètres multi-niveaux ✅
- **Nouvelle table `core_settings`** — cascade **Platform → Country → Business → Branch → User** (le niveau le plus précis l'emporte). Clés : langue, devise, fuseau horaire, notifications (email/push/SMS), facturation (délai, TVA, mention), affichage (densité, thème).
- **`src/lib/coreSettings.ts`** : `setSetting()`, `listSettings()`, `resolveSettings()` (fusion de la cascade + valeurs par défaut), `fetchSettingStats()`.
- Onglet **Paramètres** : schéma de la cascade, sélecteur de niveau, édition inline des valeurs par niveau, aperçu de la **valeur effective** résolue.

#### F. 51. Onboarding ✅
- **Nouvelle table `core_onboarding`** (étapes complétées, curseur, `business_created` / `location_created` / `professional_created`, modules activés, statut) + index unique par organisation.
- **`src/lib/coreOnboarding.ts`** : parcours **Compte → Activité → Nom → Ville → Services/produits → Horaires → Logo/photos → Coordonnées**, puis **création automatique** du Business (réutilise `provisionCoreForMerchant`), du **premier établissement**, du **profil professionnel**, du **profil public** et activation des **modules choisis**. Aucune obligation de tout configurer : progression sauvegardée et reprenable.
- Onglet **Onboarding** : barre de progression, étapes validables, formulaire d'activité, sélection des modules, bouton **« Créer mon activité »**.

#### G. 52. Business Profile ✅
- **Nouvelle table `core_business_profiles`** (une ligne par organisation) : nom, logo, cover, description, catégorie, services/produits, photos/vidéos, adresse, **horaires**, téléphone, WhatsApp, site, **réseaux sociaux**, avis (note + nombre), **langues**, localisation, `verification_level`, `is_public`, SEO.
- **`src/lib/coreBusinessProfile.ts`** : `upsertBusinessProfile()`, `getBusinessProfile()`, `listPublicBusinessProfiles()`, `buildProfileSeo()` (→ SEO / recherche), `buildProfileSummary()` (→ Zifek AI), `toPublicProfile()` (→ Zifek Space / pages publiques), `profileCompleteness()`.
- Onglet **Profil business** : éditeur complet (Informations / Horaires / Contact & réseaux / SEO & aperçu), jauge de complétion, bascule **public/privé**, aperçu Google et résumé AI.

#### H. 53. Vérification ✅
- **Nouvelle table `core_verifications`** (entité, niveau, statut, critères, documents, notes, relecteur, dates).
- **`src/lib/coreVerification.ts`** : 4 niveaux — **Unverified · Basic Verified · Business Verified · Professional Verified** — avec critères par niveau, `requestVerification()` et `reviewVerification()` (répercute le niveau sur le profil public / professionnel). **Avertissement explicite** : une vérification n'est **jamais** une garantie de qualité.
- Onglet **Vérification** : cartes des 4 niveaux avec critères, demande de vérification (cases à cocher), historique des demandes, bandeau d'avertissement.

#### I. API Core étendue (Edge Function `core-api`) ✅
- Nouveaux endpoints (auth par clé d'API + scopes + rate limiting + journalisation) :
  - `GET /core-api/actions` (read) · `POST /core-api/actions` (write) — Action Layer avec **idempotence** (`idempotency_key`) et deux actions à effet réel : **`create_customer`** et **`reserve_resource`** (la **vérification de conflit est faite côté serveur**, réponse **409** en cas de chevauchement).
  - `GET /core-api/idempotency` (read), `GET /core-api/storage` (read), `GET /core-api/settings` (read, paramètres résolus), `GET /core-api/profile` (read), `GET/POST /core-api/verifications` (read/write).
- Documentation des endpoints mise à jour dans `src/lib/coreApi.ts`.

#### J. Fichiers clés
- Bibliothèques : `src/lib/coreActions.ts`, `coreIdempotency.ts`, `coreConcurrency.ts`, `coreStorage.ts`, `coreSettings.ts`, `coreOnboarding.ts`, `coreBusinessProfile.ts`, `coreVerification.ts`
- Onglets : `src/pages/dashboard/socle/components/{ActionLayerTab,IdempotenceTab,ConcurrencyTab,StorageTab,SettingsTab,OnboardingTab,BusinessProfileTab,VerificationTab}.tsx`
- Branchement : `src/pages/dashboard/socle/page.tsx` (8 onglets supplémentaires) ; API : `supabase/functions/core-api/index.ts`, `src/lib/coreApi.ts`

- **Migration** : `CREATE TABLE core_actions / core_idempotency_keys / core_resource_locks / core_storage_providers / core_settings / core_onboarding / core_business_profiles / core_verifications` (+ RLS + index uniques) ; seed des fournisseurs de stockage et des paramètres plateforme par défaut.

#### K. Reste à faire (vagues suivantes)
- Brancher `runCoreAction` sur les flux métier existants (commandes, réservations, factures) pour dédupliquer réellement les créations. _(traité en Phase 63)_
- Consommer la cascade de paramètres dans les modules (langue/devise/notifications) au lieu de valeurs locales. _(traité en Phase 63)_
- Finaliser l'**onboarding auto-provisionné** à l'inscription (déclencher `finalizeOnboarding` dès le choix d'activité).
- Exposer le profil business public comme **page publique** (`/business/:slug`) alimentée par `toPublicProfile`. _(traité en Phase 63)_

### Phase 63 : Zifek Core — Action Layer câblé aux créations réelles, cascade de paramètres consommée & profil business public ✅
- **Objectif** : transformer les fondations 46 → 53 en **comportement réel** : (A) dédupliquer + journaliser automatiquement chaque création métier via l'Action Layer, (B) faire consommer la cascade de paramètres par les modules au lieu de valeurs locales, (C) exposer le profil business comme page publique `/business/:slug`.

#### A. Action Layer branché sur les créations réelles (spec 46/47) ✅
- **Nouveau pont `src/lib/coreActionBridge.ts`** : `dispatchCoreAction()` résout l'organisation du marchand, applique l'**idempotence** (`idempotencyKey`) et journalise l'action — sans jamais bloquer le métier (renvoie `success` / `duplicate` / `denied` / `failed`). Fallback transparent si aucune organisation Core (compte legacy). Helper `newIdempotencyKey()`.
- **Commandes** :
  - Dashboard (`orders/new`) : la création `commande` + événement `order.created` passe par `dispatchCoreAction` (`create_order`, permission `orders.write`, scope `orders`).
  - Boutique publique (`CommandePage`) : idem (`create_order`, scope `orders`, source `boutique`), avec clé d'idempotence mémorisée le temps de l'envoi.
- **Factures** (`finance/factures`) : la création `finance.createInvoice` + événement `invoice.created` passe par `dispatchCoreAction` (`create_invoice`, permission `finance.write`, scope `invoices`).
- **Réservations hébergement** (`useHebergement.createReservation`) : **vérification de conflit de ressource** (`findResourceConflict`, type `room`/`accommodation`) AVANT l'action, création idempotente (`create_booking`, scope `reservations`), puis **pose du verrou** (`reserveResource`) relié à la réservation ; le type de ressource `accommodation` a été ajouté à `EXCLUSIVE_RESOURCE_TYPES`.
- **Résultat** : un double clic / rejeu réseau renvoie `duplicate` (aucune création en double) et **chaque opération est tracée** dans `core_actions` avec sa clé d'idempotence.
- **Fichiers clés** : `src/lib/coreActionBridge.ts`, `src/lib/coreConcurrency.ts`, `src/pages/dashboard/orders/new/page.tsx`, `src/pages/public/CommandePage.tsx`, `src/pages/dashboard/finance/factures/page.tsx`, `src/hooks/useHebergement.ts`, `src/pages/dashboard/apps/hebergement/components/ReservationFormModal.tsx`.

#### B. Cascade de paramètres consommée par les modules (spec 50) ✅
- **Nouveau provider `src/hooks/useCoreSettings.tsx`** : résout les paramètres effectifs de l'organisation (Plateforme → Pays → Entreprise → Établissement → Utilisateur) via `resolveSettings`, expose `get()`, `language`, `currency`, `timezone` et `notifications` (email/push/sms), et **applique la langue de la cascade** à i18n tant que l'utilisateur n'a pas choisi manuellement.
- **Devise** : `useMerchantCurrency` consomme désormais `useCoreSettings().currency` (repli sur `users.monaie`) → les modules qui l'utilisent (dashboard, apps, boutique) s'alignent sur la cascade.
- **Notifications** : `consumeCoreEvent` résout les paramètres et ne diffuse que les canaux **activés** (in-app toujours ; email/push/SMS selon `notifications_*`) au lieu d'un canal figé.
- **Branchement** : `CoreSettingsProvider` enveloppe les routes dans `App.tsx`.
- **Fichiers clés** : `src/hooks/useCoreSettings.tsx`, `src/hooks/useMerchantCurrency.ts`, `src/lib/coreEventConsumers.ts`, `src/App.tsx`.

#### C. Profil business public `/business/:slug` (spec 52) ✅
- **Lecture par slug** : nouvelle `getBusinessProfileBySlug()` (n'expose **jamais** un profil `is_public = false`).
- **Nouvelle page publique** `src/pages/public/BusinessProfilePage.tsx`, alimentée par le profil validé : couverture + logo + nom, catégorie/ville/avis, **badge de vérification** (avec avertissement « vérifié ≠ garantie de qualité »), description, galerie photos, **services / produits**, carte **Google Maps embed**, coordonnées, réseaux sociaux, horaires, langues, et section « Autres entreprises ». États chargement / introuvable gérés.
- **SEO** : titre, meta description + keywords, canonical et **données structurées LocalBusiness** (JSON-LD) générés depuis `buildProfileSeo`.
- **Route** : `/business/:slug` ajoutée à `src/router/config.tsx`.
- **Fichiers clés** : `src/pages/public/BusinessProfilePage.tsx`, `src/lib/coreBusinessProfile.ts`, `src/router/config.tsx`.

#### D. Migration & vérification
- **Aucune nouvelle table** : réutilise `core_actions`, `core_idempotency_keys`, `core_resource_locks`, `core_settings`, `core_business_profiles`.
- **Build tout vert** ✅ après câblage.

### Phase 64 : Zifek Core — Avis, Favoris, Consentements, Vie privée, Dashboard central, Modularité/Registre, Extensibilité, Feature Flags & Versioning API (specs 54 → 63) ✅
- **Objectif** : poser les **dernières fondations** du socle 54 → 63 — infrastructure commune d'avis, favoris exploitables par l'IA, consentements centralisés, confidentialité (minimisation/journalisation/export/suppression), dashboard central sobre, modularité + registre de modules + extensibilité, feature flags et versioning des APIs.

#### A. 54. Rating / Reviews ✅
- **Tables** `core_reviews` (auteur, entreprise, entité service/produit/résa/professionnel, rating, comment, date, status, `is_verified`, `is_factual`, réponse du pro, compteurs) et `core_review_reports` (signalement). RLS activée.
- **Lib** `src/lib/coreReviews.ts` : `createReview` (status *pending* par défaut), `moderateReview` (publier/refuser/masquer), `replyToReview` (réponse du professionnel), `reportReview` + `resolveReport`, `fetchReviewStats`, `fetchEntityRating`. **Les avis (opinions) sont distingués des données factuelles** via `is_factual`.
- **Onglet Avis** : note moyenne publiée, répartition par étoiles, filtres type/statut, modération en un clic, réponse inline, signalements (traiter/rejeter).

#### B. 55. Favorites ✅
- **Table** `core_favorites` (user, type d'entité, entité, libellé, métadonnées, UNIQUE(user, type, entity)).
- **Lib** `src/lib/coreFavorites.ts` : `listFavorites`, `toggleFavorite` (idempotent), `addFavorite`, `removeFavorite`, `fetchFavoriteStats`, et `buildFavoritesSummary()` → **résumé exploitable par Zifek AI** (« Trouve-moi quelque chose parmi mes favoris »).
- **Onglet Favoris** : compteurs par type, ajout, filtre, suppression, encart « Résumé exploité par Zifek AI ».

#### C. 56. Consentements ✅
- **Tables** `core_consents` (user, finalité, canal, `granted`, source, dates, UNIQUE(user, purpose)) et `core_consent_log` (traçabilité des changements).
- **Lib** `src/lib/coreConsent.ts` : 5 finalités (marketing, notifications, communications, traitement de données, partage avec tiers), `setConsent` (journalisé), `getConsentMap`, `isConsented`, `fetchConsentStats`. **Aucune communication n'est consentie par défaut** (opt-in requis pour marketing/partage).
- **Onglet Consentements** : interrupteurs par finalité + canaux, journal des consentements.

#### D. 57. Privacy ✅
- **Tables** `core_privacy_requests` (accès/export/rectification/suppression, statut) et `core_data_access_log` (journalisation des accès). RLS activée.
- **Lib** `src/lib/corePrivacy.ts` : `createPrivacyRequest`, `handlePrivacyRequest`, `exportSubjectData` (compile les données d'une personne **scopées à l'organisation**, minimisation), `logDataAccess`, `listAccessLog`, et la **matrice de minimisation** `DATA_MINIMIZATION_MATRIX` (ce que chaque module peut lire / ne peut pas lire).
- **Onglet Confidentialité** : KPI, matrice d'accès par module, création/traitement des demandes (l'export compile réellement les données), journal des accès.

#### E. 58. Dashboard Core ✅
- **Lib** `src/lib/coreDashboard.ts` : `fetchCoreDashboard()` agrège **Aujourd'hui** (rendez-vous, ventes, commandes, paiements, tâches, notifications) puis **activité, clients, revenus, actions à faire**, chaque bloc en best-effort (un module absent ne casse rien).
- **Onglet Tableau de bord** (désormais **onglet par défaut** du Socle central) : cartes du jour, totaux clés, actions à faire, activité récente, à venir, aperçu du socle. Volontairement **sobre** : le Core n'est pas un dashboard métier.

#### F. 59. Modularité · 60. Extensibilité · 61. Module Registry ✅
- **Tables** `core_modules` (status, version, permissions, tools, entities, events, pages, workflows, settings) et `core_extension_registry` (déclarations d'entités/permissions/événements/tools IA/pages/workflows/paramètres).
- **Lib** `src/lib/coreModules.ts` : catalogue `MODULE_CATALOG` (Core, Agenda, CRM, Finance, Hospitality, Booking, Commerce, Inventory, POS), `listModules` (fusion plateforme → entreprise, garantit la présence du Core), `enableModule` / `disableModule` / `registerModule`, `fetchModuleStats`, et `recommendedModulesFor(profile)` → **le Core fonctionne même sans module avancé** (freelance / hôtel / boutique).
- **Lib** `src/lib/coreExtensibility.ts` : `registerExtension` (idempotent, entité/permission/événement/tool IA/page/workflow/paramètre), `listExtensions`, `SAMPLE_MODULE_EXTENSIONS` (module « Loyalty » de démonstration).
- **Onglet Modules & Extensions** : combinaisons recommandées par activité, registre par catégorie (activation/désactivation, version, détail complet), et enregistrement d'extensions (dont un module « Loyalty » en un clic) **sans toucher au Core**. Le Core est toujours actif et non désactivable.

#### G. 62. Feature Flags ✅
- **Table** `core_feature_flags` (flag, `enabled`, `rollout_percentage`, portée). 4 flags semés au niveau plateforme (`new_ai_booking_engine`, `advanced_inventory`, `new_dashboard`, `mobile_payments`).
- **Lib** `src/lib/coreFeatureFlags.ts` : `listFeatureFlags` (fusion), `setFeatureFlag`, `createFeatureFlag`, `isFlagEnabled` (déploiement progressif **déterministe** par organisation).
- **Onglet Feature Flags** : interrupteurs, **curseur de déploiement progressif** (0→100 %), création depuis des modèles, suppression du surcharge.

#### H. 63. API Versioning ✅
- **Table** `core_api_versions` (`v1` seedé actif et par défaut).
- **Lib** `src/lib/coreApiVersioning.ts` : `listApiVersions`, `createApiVersion`, `setApiVersionStatus` (active → deprecated → retired), `setDefaultApiVersion`, `versionedPath()` (`/api/v1/customers`), `parseVersionFromPath()`, politique de compatibilité.
- **Edge Function `core-api`** : détection du préfixe **`/core-api/v1/...`** et **`/core-api/v2/...`** (version exposée dans les réponses), plus les nouveaux endpoints `reviews`, `favorites`, `consents`, `privacy`, `modules`, `flags`, `versions` (scopes + rate limiting + journalisation conservés).
- **Onglet Versions API** : versions, cycle de vie, version par défaut, publication d'une nouvelle version, aperçu du chemin versionné.

#### I. Fichiers clés
- DB : `core_reviews`, `core_review_reports`, `core_favorites`, `core_consents`, `core_consent_log`, `core_privacy_requests`, `core_data_access_log`, `core_modules`, `core_extension_registry`, `core_feature_flags`, `core_api_versions` (+ RLS + seeds).
- Libs : `coreReviews.ts`, `coreFavorites.ts`, `coreConsent.ts`, `corePrivacy.ts`, `coreDashboard.ts`, `coreModules.ts`, `coreExtensibility.ts`, `coreFeatureFlags.ts`, `coreApiVersioning.ts`.
- Onglets : `CoreDashboardTab`, `ReviewsTab`, `FavoritesTab`, `ConsentsTab`, `PrivacyTab`, `ModulesTab`, `FeatureFlagsTab`, `ApiVersionsTab` (+ branchement `socle/page.tsx`).
- Edge Function : `supabase/functions/core-api/index.ts` (versioning + 13 endpoints).

#### J. Migration & vérification
- **Nouvelles tables** : 11 tables listées ci-dessus (RLS activée, policies alignées sur le reste de la plateforme), seeds (modules plateforme, 4 flags, version `v1`, avis/favoris/consentements/demandes de démo).
- **Build tout vert** ✅ + Edge Function `core-api` redéployée.

### Phase 65 : Zifek Core — avis publics, consentements appliqués aux sorties & onboarding par type d'activité ✅
- **Objectif** : rendre visibles les avis publiés côté public, faire que les consentements **filtrent réellement** les notifications/emails sortants, et proposer un **choix de type d'activité** à l'onboarding qui active automatiquement les modules recommandés.

#### A. Avis publiés sur les pages publiques ✅
- **Lib** `src/lib/coreReviews.ts` : `listPublishedReviews(organizationId, { entityType, entityId, limit })` (uniquement `status = 'published'`), `computeRating()` (note moyenne + répartition), `formatReviewDate()`.
- **Composant** `src/components/feature/ReviewsSection.tsx` (réutilisable) : résumé de note + répartition par étoiles, liste des avis publiés (auteur, étoiles, date, titre, commentaire, badge *Achat vérifié* / *Donnée factuelle*, **réponse du professionnel**), bouton **Utile** (helpful), **signalement** (modale + motifs), et **dépôt d'avis** par un visiteur (mise en attente de modération). L'*in-app* des avis est distinct des données factuelles.
- **Branchement** :
  - `/business/:slug` (`BusinessProfilePage`) → section **Avis sur cette entreprise** (tous les avis business publiés de l'organisation).
  - **Fiche produit** (`DetailProduitPage`) → résout l'organisation du vendeur via `getOrganizationByCommerce(idcommerce || owner)` + section **Avis sur ce produit**.
  - **Fiche service** (`DetailServicePage`) → idem (idem résolution org) + section **Avis sur ce service**.
- **Seed** : profils publics `beautybyfatima` (org 1) & `wapi-wapi` (org 5), avis business publiés supplémentaires + avis produit publiés (dont une réponse du pro).

#### B. Consentements appliqués aux communications sortantes ✅
- **Lib** `src/lib/coreConsent.ts` : `isOutboundChannel()`, `filterOutboundByConsent({ userId, purpose, channels })` (bloque les canaux sortants non consentis, `in_app` jamais bloqué), `canSendOutbound()`, `MARKETING_PURPOSE`.
- **Consommateur d'événements** `src/lib/coreEventConsumers.ts` : ajout de `recipientUserId` + cartographie `EVENT_CONSENT_PURPOSE` ; les canaux sortants (email/push/sms) demandés par la cascade de paramètres sont **filtrés par le consentement** du destinataire avant émission (`blockedChannels` comptabilisés).
- **Câblage** `src/lib/coreEventHooks.ts` : `emitCoreActivity` transmet l'acteur comme destinataire → un email/push n'est envoyé que si la finalité correspondante est consentie (marketing opt-in).

#### C. Onboarding — type d'activité → modules recommandés ✅
- **Lib** `src/lib/coreOnboarding.ts` : catalogue `ACTIVITY_TYPES` (10 types : commerce de détail, restauration, hébergement, beauté, santé, services pro, artisanat, éducation, mixte, autre), chacun rattaché à un profil (`freelance`/`hotel`/`shop`) et à une liste de **modules recommandés** ; helpers `activityTypeMeta()`, `recommendedModulesForActivity()`, et correspondance `ONBOARDING_MODULE_TO_CORE` (module d'onboarding → modules du registre Core).
- **Finalisation** : `finalizeOnboarding()` **active réellement** les modules recommandés dans le registre (`enableModule`) en plus de la création Business + établissement + profil + rôle. Best-effort : un module en échec n'annule pas les autres.
- **UI** `OnboardingTab` : le sélecteur de type d'activité utilise le catalogue ; à la sélection, les **modules recommandés sont présélectionnés** automatiquement (toujours ajustables), l'étape *Activité* est validée et un libellé de type est stocké.

#### D. Fichiers clés
- `src/lib/coreReviews.ts`, `src/components/feature/ReviewsSection.tsx`
- `src/pages/public/BusinessProfilePage.tsx`, `src/pages/public/DetailProduitPage.tsx`, `src/pages/public/DetailServicePage.tsx`
- `src/lib/coreConsent.ts`, `src/lib/coreEventConsumers.ts`, `src/lib/coreEventHooks.ts`
- `src/lib/coreOnboarding.ts`, `src/pages/dashboard/socle/components/OnboardingTab.tsx`

#### E. Migration & vérification
- Aucune nouvelle table (réutilise `core_reviews`, `core_consents`, `core_modules`, `core_onboarding`). Seeds d'avis/profils publics.
- **Build tout vert** ✅.

### Phase 66 : Zifek Core — Rate limiting, Cache, Performance, Observabilité, Backup/Recovery, Data integrity, Transactions, Migrations, Seed & Architecture des tables (specs 64 → 73) ✅
- **Objectif** : poser les **fondations d'exploitation** du socle : protéger les surfaces exposées, mettre en cache sans jamais exposer de données sensibles, documenter la montée en charge, observer le système, garantir la sauvegarde/restauration, sécuriser l'intégrité et l'atomicité des données, versionner le schéma, fournir les données par défaut et formaliser l'architecture relationnelle. Chacune vit comme **onglet supplémentaire** de la page **Socle central** (`/dashboard/socle`).

#### A. 64. Rate limiting ✅
- **Tables** `core_rate_limit_policies` (règle par portée + sujet) et `core_rate_limit_events` (passages réels, autorisés/bloqués).
- **Portées** : API, recherche, authentification, AI Tools, actions, webhooks. **Sujets** : utilisateur, entreprise, endpoint, outil, adresse IP.
- **Lib** `src/lib/coreRateLimit.ts` : `listRateLimitPolicies()` (fusion plateforme → entreprise), `saveRateLimitPolicy`, `toggleRateLimitPolicy`, `listRateLimitEvents`, `fetchRateLimitStats`, `simulateLimitCheck`.
- **Onglet** *Rate limiting* : KPI (politiques / actives / surfaces / bloqués 24 h), édition inline des limites, activation/désactivation, création de politique, journal des événements.
- **Seed** : 7 politiques par défaut (API 600/min, endpoint 300/min, recherche 60/min, auth 10/min par IP, AI Tools 30/min, actions 120/min, webhooks 300/min).

#### B. 65. Cache ✅
- **Table** `core_cache_entries` (clé tenant-aware, scope, valeur JSONB, TTL, expiration, tags, privé). **Lib** `src/lib/coreCache.ts`.
- **Précaution obligatoire** : jamais mis en cache → disponibilité temps réel, données privées sensibles, autorisations (`isCacheable` + refus explicite en écriture).
- **Tenant-aware** : chaque clé est préfixée `org:{id}:` (`tenantAwareKey`) → isolation stricte entre entreprises.
- **Onglet** *Cache* : KPI (entrées / hits / taux de hit / expirées), encart « Jamais mis en cache », liste des entrées (invalidation unitaire ou par tag), purge des expirées, écriture d'une entrée.

#### C. 66. Performance ✅
- **Table** `core_performance_targets` (métrique, catégorie, unité, cible, horizon). **Lib** `src/lib/corePerformance.ts`.
- **Cibles progressives semées** : milliers d'entreprises → centaines de milliers d'utilisateurs → millions de clients / commandes / événements, + latences (API p95 300 ms, recherche 500 ms), dashboard < 2 s, uptime 99,9 %.
- **Piliers d'architecture** affichés (isolation par tenant, pagination systématique, indexation ciblée, traitement asynchrone, observabilité). Principe affirmé : **jamais d'architecture bâtie sur un nombre fixe de clients**.
- **Onglet** *Performance* : KPI, liste des cibles groupées, piliers, ajout de cible.

#### D. 67. Observability ✅
- **Tables** `core_observability_metrics` (métriques) et `core_traces` (traces + spans). **Lib** `src/lib/coreObservability.ts`.
- **Signaux suivis** : logs, métriques, erreurs, traces, temps de réponse, usage API, usage AI Tools — pour identifier vite erreurs, lenteurs, conflits, appels excessifs et **fuites d'isolation tenant**.
- **Onglet** *Observabilité* : KPI (métriques / latence moyenne / alertes), signaux à surveiller, métriques par catégorie (Trafic, Latence, Erreurs, IA, Sécurité, Cache, Système), traces récentes, enregistrement d'une métrique, simulation d'une trace.
- **Seed** : 10 métriques réalistes (dont `tenant_isolation_violations = 0`).

#### E. 68. Backup / Recovery ✅
- **Table** `core_backups` (type, portée, statut, taille, nb tables, point de restauration). **Lib** `src/lib/coreBackup.ts`.
- Compatible **sauvegarde / restauration / réplication / export**, avec **préservation des relations** entre entités (garanties affichées : relations préservées, cohérence transactionnelle, export portable, réplication).
- **Onglet** *Sauvegardes* : KPI (total / terminées / volume / dernière), garanties, historique (Restaurer / Supprimer), déclenchement d'une sauvegarde complète/incrémentale/export.

#### F. 69. Data integrity ✅
- **Table** `core_integrity_checks` (contrôle, type de règle, table cible, sévérité, statut, message). **Lib** `src/lib/coreIntegrity.ts`.
- **Contrôles semés** : RDV → professionnel existant, commande → client cohérent, facture → client existant, email client unique, note d'avis 1–5, stock jamais négatif, paramètres avec périmètre valide.
- `runIntegrityChecks()` exécute **réellement** les contrôles vérifiables en base (bornes de note, unicité email, périmètre) et met à jour les statuts.
- **Onglet** *Intégrité* : KPI (conformes / anomalies / à vérifier), principes (FK, unique, validations, indexes, transactions), liste des contrôles + **lancer la vérification**.

#### G. 70. Transactions ✅
- **Table** `core_transaction_log` (id, nom, étapes, statut, compensation, durée). **Lib** `src/lib/coreTransactions.ts`.
- `runTransaction()` orchestre les opérations multi-étapes avec **compensation** des étapes déjà réalisées en cas d'échec → **jamais d'état partiellement créé**.
- **Modèles** : créer une commande (Order + Items + Payment + Inventory Reservation), créer une facture, créer une réservation (conflit + verrou), transfert de fonds.
- **Onglet** *Transactions* : KPI (validées / annulées / durée moyenne), modèles, **test d'une transaction** (avec option « forcer un échec critique » pour visualiser le rollback), journal avec déroulé des étapes.

#### H. 71. Migrations ✅
- **Table** `core_migrations` (version, nom, checksum, statut, rollback, auteur, date). **Lib** `src/lib/coreMigrations.ts`.
- Versionnage horodaté (`nextVersion`), **rollback lorsque possible**, application contrôlée, documentation. **Onglet** *Migrations* : KPI, règles, historique (Appliquer / Rollback / Supprimer), création d'une migration avec version auto et rollback SQL.

#### I. 72. Seed / Default data ✅
- **Table** `core_seed_registry` (jeu de données, catégorie, statut, nb d'éléments, version). **Lib** `src/lib/coreSeedData.ts`.
- **Jeux semés** : pays (195), devises (32), langues (12), catégories principales (24), rôles standards (5), permissions (48), statuts (18).
- **Onglet** *Données par défaut* : KPI (jeux / appliqués / à appliquer / éléments couverts), liste avec état d'application et action « Appliquer ».

#### J. 73. Architecture des tables ✅
- **Table** `core_schema_registry` (entité, table, module, socle ?, description, colonnes, relations). **Lib** `src/lib/coreSchemaMap.ts`.
- **38 entités centrales semées** (users, organizations, organization_members, branches, employees, contacts, customers, professionals, addresses, products, services, categories, tags, media, documents, calendars, calendar_events, availability, roles, permissions, role_permissions, user_roles, notifications, conversations, activities, notes, custom_fields, custom_field_values, reviews, favorites, settings, audit_logs, events, workflows, workflow_runs, module_registry, api_keys, webhooks).
- **Groupes de modules** affichés : Finance (invoices, invoice_items, payments…), Hospitality (properties, rooms, bookings…), Commerce (orders, order_items, products…).
- **Onglet** *Architecture* : KPI (entités / socle / tables de modules / modules), tables par module, liste filtrable des entités avec colonnes + compteur de relations, déclaration d'une nouvelle entité.

#### K. API Core étendue ✅
- Edge Function `core-api` **re-déployée** avec 14 nouveaux endpoints sous clé d'API + scopes + rate limiting : `rate-limits` (GET/POST), `cache` (GET/POST, refuse les scopes non cachables), `performance`, `observability` (GET/POST), `backups`, `integrity`, `transactions`, `migrations`, `seed`, `schema`. Documentation vivante mise à jour dans `src/lib/coreApi.ts`.

#### L. Fichiers clés
- Libs : `src/lib/coreRateLimit.ts`, `coreCache.ts`, `corePerformance.ts`, `coreObservability.ts`, `coreBackup.ts`, `coreIntegrity.ts`, `coreTransactions.ts`, `coreMigrations.ts`, `coreSeedData.ts`, `coreSchemaMap.ts`
- Onglets : `src/pages/dashboard/socle/components/{RateLimitsTab,CacheTab,PerformanceTab,ObservabilityTab,BackupTab,IntegrityTab,TransactionsTab,MigrationsTab,SeedDataTab,SchemaTab}.tsx`
- Branchement : `src/pages/dashboard/socle/page.tsx` (10 onglets supplémentaires) ; `supabase/functions/core-api/index.ts` ; `src/lib/coreApi.ts`

#### M. Migration & vérification
- `CREATE TABLE core_rate_limit_policies, core_rate_limit_events, core_cache_entries, core_performance_targets, core_observability_metrics, core_traces, core_backups, core_integrity_checks, core_transaction_log, core_migrations, core_seed_registry, core_schema_registry` (+ RLS + policies alignées sur le reste de la plateforme) ; seeds de politiques, cibles, métriques, contrôles, migrations, registre de seed et architecture.
- **Build tout vert** ✅ · **Edge Function `core-api` redéployée** ✅.

#### N. Reste à faire (vagues suivantes)
- Le **rate limiting** est appliqué côté Edge Function (compteur réel par clé d'API) ; l'étendre aux appels **authentifiés par utilisateur/JWT** (recherche, auth, AI Tools côté app).
- Le **cache** est posé et tenant-aware ; faire consommer la couche de cache par les modules lourds (catalogue, rapports, dashboard).
- Les **transactions** s'exécutent côté client/orchestrateur ; pour une atomicité DB stricte sur les flux critiques (commande), un wrapper RPC `plpgsql` transactionnel serait la suite logique.

### Phase 67 : Câblage transversal — cache consommé par les modules lourds, rate limiting applicatif & RPC transactionnel de commande ✅
- **Objectif** : transformer les fondations 64 → 70 en **câblage réel** : faire réellement consommer la couche de cache par les modules lourds (avec invalidation automatique sur événement), étendre le rate limiting aux appels **authentifiés par utilisateur** côté application, et garantir l'**atomicité base** de la création de commande via un wrapper RPC `plpgsql`.

#### A. 65. Cache — consommé par les modules lourds + invalidation sur événement ✅
- `src/lib/coreCache.ts` : ajout de **`getOrSetCache`** (lecture traversante : hit → instantané, miss → calcul + mise en cache, best-effort), du registre **`CACHE_CONSUMERS`** (modules par scope) et de la table **`CACHE_INVALIDATION_MAP`** (préfixe d'événement → scopes/tags).
- **`invalidateForEvent(orgId, eventKey)`** : invalide automatiquement le cache concerné (par tags puis par scopes). Appelée par le **câblage d'événements** (`coreEventHooks.emitCoreActivity`) après chaque écriture métier → jamais de donnée périmée.
- **Consommateurs réels** :
  - **Dashboard** : `fetchCoreDashboard` lit désormais via `getOrSetCache` (scope `dashboard`, TTL 300 s, tag `dashboard`).
  - **Catalogue** : `fetchCatalogProductsCached` / `fetchCatalogServicesCached` (scope `catalog`, tag `catalog/products|services`) — la **vitrine publique produits** (`ProduitsPage`) les consomme (avec repli sur lecture directe si le socle n'est pas initialisé).
  - **Rapports** : `fetchObservabilityStats` (scope `reports`, tag `reports`) est servi depuis le cache.
- L'onglet **Cache** affiche les **modules consommateurs** et les **règles d'invalidation par événement**.

#### B. 64. Rate limiting — étendu aux appels authentifiés côté application ✅
- `src/lib/coreRateLimit.ts` : **`checkRateLimit`** (fenêtre glissante comptée sur `core_rate_limit_events`, journalisation de chaque décision, best-effort → autorise si vérif indisponible), `countRecentRateLimitEvents`, `resolvePolicyForScope`, `rateLimitMessage`, et le registre **`APP_ENFORCED_SCOPES`**.
- **Surfaces protégées côté app** : **Recherche** (`searchGlobal`, sujet = utilisateur), **Connexion** (`useAuth.login`, anti brute-force par identifiant), **AI Tools** (`invokeAiTool`, par outil).
- L'onglet **Rate limiting** affiche un encart « Appliqué côté application ».

#### C. 70. Transactions — wrap RPC `plpgsql` pour la création de commande ✅
- Fonction **`public.core_create_order_atomic(p_org_id, p_tenant_id, p_order jsonb)`** (`SECURITY DEFINER`, `search_path = public`) : insère dans **une seule transaction** la `commande` + son `order_headers` + ses `order_items` + la notification marchand, puis renvoie `{ commande_id, header_id, items }`. Si une étape échoue, **rien n'est créé** (aucun état partiel).
- `src/pages/public/CommandePage.tsx` appelle désormais ce RPC (au lieu des insertions séquentielles), puis émet l'événement `order.created` (qui déclenche l'invalidation du cache).
- Testé en base (smoke test) puis données de test nettoyées. L'onglet **Transactions** référence le RPC dans le modèle « Créer une commande ».

#### D. Build & validation ✅
- **Build tout vert** ✅ — aucune nouvelle table (réutilise `core_rate_limit_events`, `core_cache_entries`, `commande`, `order_headers`, `order_items`, `notifications`) ; seule la fonction `core_create_order_atomic` est ajoutée.

### Phase 68 : Zifek Core — frontières Core/modules, relation globale client, scénarios, sécurite IA & fondation permanente (specs 74 → 80) ✅
- **Objectif** : poser les dernières règles fondatrices : **ne pas tout mettre dans Core**, formaliser la **relation globale client** (sans duplication), documenter les **scénarios entrepreneur / client**, installer la **règle absolue de sécurité** IA (Tool Gateway), et acter l'**objectif final** (Zifek Core = fondation permanente).

#### A. 74. Frontières Core / modules ✅
- **Nouvelle table `core_boundaries`** (capability, area, ownership `core`|`module`, module_key, description, rationale, is_core_foundation). **27 capacités semées** : 20 fondations du Core (users, businesses, customers, contacts, employees, products, services, documents, calendar, locations, permissions, notifications, events, workflows, files, reviews, settings, api, audit, search) + **7 domaines réservés aux modules** (comptabilité complète, paie, stock avancé, PMS hôtelier, CRM avancé, fabrication, campagnes marketing complexes).
- `src/lib/coreBoundaries.ts` : `listBoundaries`, `listCoreFoundations`, `listModuleOwnedDomains`, `classifyCapability`, **`assertInCoreScope`** (garde-fou : capacité `module` refusée dans le périmètre Core), `fetchBoundaryStats`.
- **Garde-fou branché** : `coreModules.registerModule` refuse désormais d'enregistrer comme « module » une capacité qui est déjà une **fondation du Core**.

#### B. 75. Relation globale client ✅
- `src/lib/coreCustomerContext.ts` : **`resolveCustomerContext`** agrège en un appel les relations RÉELLES d'un client **sans dupliquer** les données — Rendez-vous, Réservations, Commandes, Avis, Favoris, Documents, Conversations (User → Customer profile → Business relationship). `CUSTOMER_RELATION_CHAIN`, `resolveCustomerContextByUser`.

#### C. 76 & 77. Scénarios entrepreneur / client ✅
- **Nouvelle table `core_scenarios`** : scénario **Cabinet d'architecte** (côté entrepreneur : Core = Business + Branch + Users + Employees + Customers + Services + Documents + Calendar ; modules = Agenda + CRM + Finance + Projects + Documents + AI) et scénario **Trouver un architecte à Fès** (côté client : `search_professionals` → `check_availability` → `get_reviews` → `create_appointment`, relation enregistrée par le Core).
- `src/lib/coreScenarios.ts` : types, côtés, `CLIENT_RELATION_CHAIN`, lectures, création/suppression, stats.
- **3 nouveaux outils IA** implémentés réellement (client + Edge Function) : **`search_professionals`** (annuaire PUBLIC uniquement), **`check_availability`** (fenêtres de `booking_availabilities` + comptage des RDV du jour), **`get_reviews`** (avis `published`). Enregistrés dans `core_ai_tools` et le catalogue de secours.

#### D. 78 & 79. Intégration Zifek AI & règle absolue de sécurité ✅
- **Nouvelle table `core_ai_gateway_policies`** : pipeline (AI → AI Tool → Tool Gateway → Authorization → Zifek Core Service → Business Module → Database) + règles dures (jamais de credentials, SQL, tables complètes, ni données d'un autre tenant).
- **Nouvelle table `core_ai_security_events`** : chaque décision (allow/deny) journalisée (outil, étape, raison).
- `src/lib/coreAiGateway.ts` : **`guardAiRequest`** applique la règle absolue — Authentication → Tenant isolation → Authorization → Validation → Business rules (aucune étape contournable) ; **`runThroughGateway`** (point d'entrée unique recommandé : garde + journalisation + exécution Core) ; `listGatewayPolicies`, `listSecurityEvents`, `fetchSecurityStats`. Un refus de données privées sans permission est explicitement produit.

#### E. 80. Fondation permanente ✅
- **Nouvelle table `core_foundation_registry`** : les **20 systèmes fondamentaux** (Users, Businesses, Customers, Contacts, Employees, Products, Services, Documents, Calendar, Locations, Permissions, Notifications, Events, Workflows, Files, Reviews, Settings, API, Audit, Search).
- `src/lib/coreFoundation.ts` : **`fetchFoundationStatus`** vérifie l'état RÉEL de chaque fondation (compte les lignes de sa table source) ; `FOUNDATION_LAYERS` (Core → Modules → Zifek AI/Action Layer), `CORE_READY_PRINCIPLES` (central, stable, sécurisé, multi-tenant, API-first, AI-ready).

#### F. Interface (Socle central) ✅
- **5 nouveaux onglets** branchés dans `/dashboard/socle` : **Frontières Core** (`BoundariesTab` : fondations vs domaines de modules, vérificateur de périmètre), **Contexte client** (`CustomerContextTab` : sélection d'un client + graphe de ses relations réelles), **Scénarios** (`ScenariosTab` : entrepreneur / client + enchaînements d'outils), **Sécurité IA** (`AiSecurityTab` : pipeline, règles, testeur via la passerelle, journal des décisions), **Fondation** (`FoundationTab` : architecture cible + 20 systèmes vérifiés en base).

#### G. API & validation ✅
- Edge Function **`core-api`** étendue : `GET /boundaries`, `GET /scenarios`, `GET /ai/security`, `GET /foundation` (+ outils `search_professionals`, `check_availability`, `get_reviews` dans `/ai/invoke` et `/ai/chain`). Endpoints documentés dans `coreApi.ts`.
- **Build tout vert** ✅ ; Edge Function **redéployée**. Tables : `core_boundaries`, `core_scenarios`, `core_ai_gateway_policies`, `core_ai_security_events`, `core_foundation_registry` (+ RLS + seeds).
- **Fichiers clés** : `src/lib/{coreBoundaries,coreCustomerContext,coreScenarios,coreAiGateway,coreFoundation}.ts`, `src/lib/coreAiTools.ts`, `src/lib/coreModules.ts`, `src/pages/dashboard/socle/components/{BoundariesTab,CustomerContextTab,ScenariosTab,AiSecurityTab,FoundationTab}.tsx`, `src/pages/dashboard/socle/page.tsx`, `supabase/functions/core-api/index.ts`.

### Phase 69 : Câblage transversal v2 — create_appointment en outil IA d'écriture (Action Layer), encart Contexte client & cache catalogue invalidé sur avis publié ✅
- **Objectif** : fermer trois boucles de câblage : (1) une **écriture IA** ne touche jamais la base en direct — elle passe par l'**Action Layer** (autorisation + idempotence) ; (2) rendre le **contexte global client** visible directement dans la **fiche client** du dashboard ; (3) garantir que le **cache catalogue** est invalidé **automatiquement** dès qu'un **avis est publié** (préfixe `review.`).

#### A. `create_appointment` — outil IA d'ÉCRITURE via l'Action Layer ✅
- **Nouveau cas d'outil** dans `invokeAiTool` (`src/lib/coreAiTools.ts`) : `create_appointment` (catégorie **write**, permission `appointment.create`, entité `appointment`). Enregistré dans `core_ai_tools` + catalogue de secours.
- Le cas : **validation** (fullname/date/time requis) → **règle métier** (spec 69 : refus si `professional_id` inexistant dans `core_professionals`) → **`runCoreAction`** (`actionKey = create_appointment`, permission `appointment.create`, `canAccess` de la passerelle, **clé d'idempotence** générée ou fournie, scope `appointments`) → exécution réelle (insert `booking_appointments`, statut `pending`) + relation Appointment → Professional dans `core_entity_relations` (best-effort) + événement `appointment.created` (timeline + invalidation cache).
- **Garanties** : une écriture IA ne peut **jamais** contourner l'autorisation (garde + Action Layer + permission) ni créer de **doublon** (rejeu idempotent → action `duplicate`, aucun 2e RDV).
- **Testeur** (`AiGatewayTab`) : les outils de catégorie `write` affichent un champ **Paramètres JSON** (au lieu de la recherche `q`) et rappellent que l'appel passe par l'Action Layer.

#### B. Encart « Contexte client » dans la fiche client ✅
- **Nouveau composant** `src/pages/dashboard/apps/customers-manager/detail/components/CustomerContextPanel.tsx` : résout l'organisation Core puis la **fiche client du Core** (par `user_id` puis par email), appelle **`resolveCustomerContext`** (spec 75) et affiche :
  - la **relation globale** (User → Customer profile → Business relationship) avec état résolu/à relier ;
  - le **profil client Core** (nom, email, téléphone, société, compteurs relations/catégories) ;
  - les **relations groupées** réelles (RDV, réservations, commandes, factures, paiements, avis, favoris, documents, conversations) — **sans duplication** ;
  - la **timeline** du client (`core_activity_timeline`).
- **Branchement** : nouvel onglet **« Contexte client »** (premier de la liste) dans la fiche client du dashboard (`detail/page.tsx`), avec repli élégant si le commerce n'a pas d'organisation Core ou si le client n'est pas encore relié à une fiche Core.

#### C. Cache catalogue invalidé automatiquement sur avis publié ✅
- `CACHE_INVALIDATION_MAP` (`src/lib/coreCache.ts`) relie déjà le préfixe **`review.`** aux scopes **`dashboard` + `catalog` + `reports`** ; `emitCoreActivity` appelle `invalidateForEvent` après chaque événement.
- **Boucle fermée** : `moderateReview` (`src/lib/coreReviews.ts`) et `createReview` (si `status = 'published'`) **émettent désormais un événement `review.published`** (ou `review.moderated`) via `emitCoreActivity` → l'invalidation du cache catalogue est **automatique** dès la publication d'un avis. `ReviewsTab` transmet le `commerceId` à `moderateReview`.

#### D. Fichiers clés
- `src/lib/{coreAiTools,coreReviews}.ts`, `src/pages/dashboard/socle/components/AiGatewayTab.tsx`, `src/pages/dashboard/apps/customers-manager/detail/page.tsx` + `components/CustomerContextPanel.tsx`, `src/pages/dashboard/socle/components/ReviewsTab.tsx`
- **DB** : `core_ai_tools` (ligne `create_appointment`, catégorie `write`) — aucune nouvelle table.

### Phase 70 : Câblage transversal v3 — create_booking & create_invoice en outils IA d'écriture, écritures du Core exposées côté serveur & compteur refusées/rejouées ✅
- **Objectif** : prolonger le modèle validé en Phase 69 et fermer trois nouvelles boucles : (1) `create_booking` (hébergement) devient un **outil IA d'écriture** passant par l'Action Layer, comme les rendez-vous ; (2) les **écritures du Core** (`create_appointment`, `create_booking`, `create_invoice`) sont **exposées côté serveur** dans l'Edge Function `core-api` pour que Zifek AI les appelle sans accès SQL direct ; (3) l'onglet **Action Layer** affiche un **compteur « refusées / rejouées »** pour visualiser l'effet réel de l'autorisation et de l'idempotence.

#### A. `create_booking` (hébergement) — outil IA d'ÉCRITURE via l'Action Layer ✅
- **Nouveau cas d'outil** dans `invokeAiTool` (`src/lib/coreAiTools.ts`) : `create_booking` (catégorie **write**, permission `products.write`, entité `booking`). Enregistré dans `core_ai_tools` + catalogue de secours. `create_invoice` (permission `finance.write`) est également ajouté pour que le registre et le testeur restent cohérents.
- Le cas `create_booking` : **validation** (property_id/guest_name/check_in/check_out requis, check-out postérieur) → **règle métier** (spec 69 : le bien doit exister ET appartenir au commerce ; l'unité doit appartenir au bien) → **`runCoreAction`** (`actionKey = create_booking`, `resourceType = room`/`accommodation`, **clé d'idempotence**, scope `reservations`) → exécution réelle via le RPC serveur `hebergement_create_reservation` (anti-double-booking conservé) + relation Réservation → Client dans `core_entity_relations` (best-effort) + événement `booking.created` (timeline + invalidation cache).
- Le cas `create_invoice` suit le même contrat : validation (customer_name/amount) → Action Layer (scope `invoices`) → insertion réelle dans `finance_invoices` (numéro `FAC-…`, statut `draft`) + événement `invoice.created`.
- **Garanties** : aucune écriture IA ne touche la base en direct ; un rejeu idempotent renvoie `duplicate` **sans** créer de doublon.
- **Correctif au passage** : l'émission d'événement de `create_appointment` référençait la variable `action` en cours d'initialisation (zone morte) → l'événement n'était jamais émis. Corrigé en émet `appointment.created` directement dans l'exécution (un rejeu n'exécute pas la fonction → aucun faux événement).
- **Testeur** (`AiGatewayTab`) : placeholder JSON dédié par outil d'écriture (`create_booking`, `create_invoice`, `create_appointment`).

#### B. Écritures du Core exposées côté serveur (Edge Function `core-api`) ✅
- Nouvel exécuteur **`executeCoreWriteTool`** (serveur) : contrat identique à l'Action Layer du front — **idempotence** via `core_idempotency_keys` (scopes `appointments` / `reservations` / `invoices`) → **écriture réelle** → **journalisation** `core_actions` (`actor_name = 'Zifek AI'`, `source = 'api_ai_write'`).
  - **`create_appointment`** : validation (`fullname`/`date`/`time`) + règle métier (`professional_id` inexistant refusé) → insert `booking_appointments` (`status = pending`, contrainte respectée).
  - **`create_booking`** : validation + règle métier (bien appartenant au commerce) → RPC `hebergement_create_reservation`.
  - **`create_invoice`** : validation → insert `finance_invoices` (`status = draft`, `number` généré).
- **Branchement** : dans **`/ai/invoke`** (appel simple) et **`/ai/chain`** (function-calling multi-étapes) — le modèle IA n'exécute jamais un INSERT brut sans ce passage obligé (authorization par scope + idempotence + journal).
- **Robustesse** : un rejeu renvoie `duplicate: true` avec la réponse mémorisée ; une validation échouée renvoie **422** ; un `unknown_tool` renvoie **404**.
- **Doc** : `API_ENDPOINTS` (`src/lib/coreApi.ts`) précise que `ai/invoke` exécute les écritures du Core via l'Action Layer serveur (scope `write`).

#### C. Compteur « actions refusées / rejouées » (onglet Action Layer) ✅
- Nouveau panneau **« Effet réel de l'autorisation & de l'idempotence »** (`ActionLayerTab`) : trois compteurs explicites — **Refusées (autorisation)** = `denied`, **Rejouées (idempotence)** = `duplicate`, **Échouées (métier)** = `failed` — chacun avec son **taux** (% des actions) et une explication (« permission manquante, écriture bloquée avant toute exécution », « rejeu détecté, réponse mémorisée, aucun doublon créé »).
- Bandeau **« Derniers effets observés »** : pastilles des dernières actions refusées / rejouées.
- La carte de statistiques « Refusées » est désormais **distincte** (elle cumulait auparavant refusées + échouées).

#### D. Fichiers clés
- `src/lib/coreAiTools.ts` (outils `create_booking` / `create_invoice`, correction événement RDV), `src/pages/dashboard/socle/components/AiGatewayTab.tsx` (placeholders), `src/pages/dashboard/socle/components/ActionLayerTab.tsx` (panneau d'effet), `src/lib/coreApi.ts` (doc), `supabase/functions/core-api/index.ts` (`executeCoreWriteTool` + branchements `ai/invoke` & `ai/chain`).
- **DB** : `core_ai_tools` (lignes `create_booking`, `create_invoice`, catégorie `write`) — aucune nouvelle table.
- **Edge Function `core-api` redéployée** ✅.
- **Build tout vert** ✅.
- **Build tout vert** ✅.

### Phase 71 : Vérification globale, chat IA client relié au Zifek Core & durcissement du carnet de crédit ✅
- **Objectif** : Vérifier le build, la persistance du carnet de crédit, la bannière par défaut (image d'identité), l'état du Zifek Core, et **relier l'Assistant IA client (`zifek-client-chat`) au Zifek Core** pour des échanges plus fluides.

#### A. Vérifications ✅
- **Build** : `build_project_check` → **tout vert**, aucune erreur de compilation.
- **Carnet de crédit** : injection + relecture d'un versement (type `deposit`) confirmées en base (aller-retour réussi, donnée de test nettoyée). Colonnes et politiques INSERT/SELECT conformes au code.
- **Bannière par défaut** : confirmé — les 4 accueils publics (`BoutiqueHome`, `ServicesHome`, `MixteHome`, `RestaurantHome`) utilisent `buildDefaultHeroBanner({ image: tenant?.imageaboutus, … })` quand aucune bannière n'existe.
- **Zifek Core** : fonctionnel (organisations, socles, 15 outils IA) ; `core_search_index` / `core_event_log` / `core_conversations` étaient **vides** car rien n'y écrivait côté chat client.

#### B. Assistant IA client relié au Zifek Core ✅
- **Nouvelle trace Core** dans `zifek-client-chat` : chaque échange (message, intention, catégorie, localisation, fournisseur IA, nombre de résultats) est journalisé dans `core_event_log` (`event_key = ai.chat.message`, `source = ai-client-chat`). L'organisation Core du **premier commerce concerné** est résolue via `core_organizations.legacy_user_id` → l'événement apparaît dans le suivi du marchand concerné. **Best-effort** : ne bloque jamais la réponse.
- **Performance (échanges fluides)** : les recherches `booking_services` et `services` récupéraient le propriétaire **ligne par ligne** ; elles font désormais **une seule requête groupée** (`.in('id', ownerIds)`) → beaucoup moins d'allers-retours.
- Fonction redéployée ✅.

#### C. Robustesse du carnet de crédit ✅
- **Cause probable des « disparitions » écartée** : INSERT/SELECT conformes. **Ajout des politiques manquantes `UPDATE` et `DELETE`** sur `credit_transactions` → supprimer un client ou annuler un import (`revertImportBatch`) ne échoue plus en silence.

#### D. Fichiers clés
- `supabase/functions/zifek-client-chat/index.ts` (trace Core + requêtes groupées), `project_plan.md`
- **DB** : politiques `credit_transactions_update` / `credit_transactions_delete`.

### Phase 72 : Historique du chat IA client persisté dans le Core, Timeline marchand & notifications de recherche IA ✅
- **Objectif** : Faire **survivre le chat IA client au rafraîchissement**, le rendre **consultable côté marchand**, afficher les **échanges IA des clients dans la Timeline** du Socle central, et **notifier le marchand** lorsqu'un client recherche son service ou son produit via l'assistant.

#### A. Historique persistant (conversations du Core) ✅
- L'Edge Function `zifek-client-chat` **persiste chaque échange** dans les conversations du Core : une **conversation par client** (`channel = ai_chat`, `entity_type = ai_client`, `entity_id = userId`), réutilisée à chaque message, avec les **messages entrant (client) et sortant (assistant)** dans `core_conversation_messages` (le message IA conserve ses cartes de résultats dans `attachments`).
- Nouveau module `src/lib/coreClientChat.ts` : `loadClientAiConversation(userId)` recharge le fil (messages + cartes de résultats) et `clearClientAiConversation` masque le fil.
- `ClientChatTab` recharge l'historique **au montage** → le chat **survit au rafraîchissement** de la page.

#### B. Échanges IA dans la Timeline du marchand ✅
- Nouveaux types de Timeline : entité `ai_chat` (« Assistant IA ») et événement `ai_chat` (« Échange IA »).
- L'Edge Function écrit, **pour chaque marchand concerné** par les résultats, un événement `core_activity_timeline` : titre « Client à la recherche d'un service/produit/offre via l'IA », description (message + localisation), acteur = le client, métadonnées (message, intention, catégorie, localisation, nombre de résultats). Le marchand voit donc les **demandes qui le concernent** dans **Socle central → Timeline** (filtrable par entité « Assistant IA »).

#### C. Notification du marchand ✅
- Nouveau type de notification `ai_customer_search` (« Recherche client IA »).
- À chaque recherche IA qui remonte l'offre d'un marchand, une **notification in-app** est émise dans `core_notifications` (destinataire = le marchand, `type = ai_customer_search`, `status = pending`, entité `ai_chat`) → visible dans **Socle central → Notifications**.
- **Produits inclus** : la recherche produit rattache désormais la **boutique propriétaire** (`product_items.owner` / `idcommerce` → `users`) → les produits déclenchent aussi Timeline + notification (et les cartes du chat affichent la boutique).
- **Anti-doublon** : une seule notification par marchand et par échange (déduplication par identifiant de commerce).

#### D. Fichiers clés
- `supabase/functions/zifek-client-chat/index.ts` (`persistAiExchange` : conversation + Timeline + notifications + Event Bus), `src/lib/coreClientChat.ts`, `src/lib/coreTimeline.ts`, `src/lib/coreNotification.ts`, `src/pages/client/dashboard/components/ClientChatTab.tsx`, `src/pages/dashboard/socle/components/TimelineTab.tsx`
- **DB** : aucune nouvelle table (`core_conversations`, `core_conversation_messages`, `core_activity_timeline`, `core_notifications`, `core_event_log` réutilisées ; RLS `ALL` permissive en place).

### Phase 73 : Recherche IA côté marchand (compteur, conversation, réponse) & navigation publique assainie ✅
- **Objectif** : rendre la recherche IA client réellement **exploitable par le marchand** (compteur sur l'accueil, ouverture de la conversation depuis la notification, réponse depuis la Communication), réduire la hauteur des bannières publiques et n'exposer « Hébergements » que sur les comptes qui en proposent.

#### A. Badge compteur « Recherches IA » sur l'accueil marchand ✅
- Nouvelle **carte statistique** « Recherches IA » dans la rangée des KPI + **raccourci cliquable** dans « Actions rapides », avec **pastille compteur** des nouvelles recherches (`core_notifications` de type `ai_customer_search`, destinataire = le marchand). La carte et le raccourci pointent vers `Socle central → Notifications` (`/dashboard/socle?tab=notifications`).
- **Deep-link d'onglet** : la page Socle central lit désormais `?tab=…` pour ouvrir directement le bon onglet.

#### B. Ouvrir la conversation IA depuis la notification ✅
- Nouveau composant partagé `AiClientThreadModal` : affiche le **fil complet** d'un client (`core_conversations` `entity_type = ai_client` + messages) et permet au marchand de **répondre** (message `author_type = agent`).
- Dans **Socle central → Notifications**, chaque notification « Recherche client IA » propose un bouton **« Ouvrir la conversation IA »** (marque au passage la notification comme lue).

#### C. Fil IA client dans l'onglet Communication ✅
- Le canal `ai_chat` (« Assistant IA ») et l'entité `ai_client` (« Client (Assistant IA) ») sont ajoutés aux métadonnées du Core Communication.
- Nouvelle section **« Fils Assistant IA (clients) »** dans l'onglet **Communication** : elle est déduite des notifications IA reçues (`listAiClientThreadsForOrganization`), donc **chaque marchand concerné** peut rouvrir et répondre au fil — même si la conversation est rattachée à une autre organisation.

#### D. Bannière publique plus courte ✅
- Hauteur par défaut du slider `HeroBannerSlider` réduite (`h-[240px] md:h-[360px]`) → bannières moins hautes sur le site public (touche les 4 accueils : Boutique, Services, Mixte, Restaurant).

#### E. Navigation publique — bouton Hébergements ✅
- Le lien **« Hébergements »** n'apparaît plus dès qu'un bien est publié : il est conditionné à **l'app Hébergement installée ET active** (`appvendeur.nompage = hebergement`, `status = 1`) **et** à au moins un bien publié. Il ne s'affiche donc plus sur un simple compte Produit / Service.

#### F. Fichiers clés
- `src/pages/dashboard/page.tsx`, `src/pages/dashboard/socle/page.tsx`, `src/pages/dashboard/socle/components/{NotificationsTab,CommunicationTab,AiClientThreadModal}.tsx`, `src/lib/coreCommunication.ts`, `src/lib/coreClientChat.ts`, `src/components/feature/HeroBannerSlider.tsx`, `src/pages/tenant/TenantNavbar.tsx`.
- **DB** : aucune nouvelle table (réutilise `core_conversations`, `core_conversation_messages`, `core_notifications`, `appvendeur`).

### Phase 74 : Chat Live — persistance par visiteur (refresh + navigation), liaison IP→compte, réponses en streaming & quantité produit ; raccourci Portfolio & pastille « Nouvelle » ✅
- **Objectif** : rendre le Chat Live du site public fiable et continu (la conversation ne doit plus disparaître au rafraîchissement / changement de page), permettre de choisir la quantité d'un produit, accélérer la perception des réponses, exposer Portfolio depuis l'accueil Mixte et signaler les recherches IA récentes dans la cloche.

#### A. Persistance de la conversation par visiteur ✅
- **Nouvelles colonnes** sur `chat_live_conversations` (non destructif) : `visitor_id text`, `visitor_ip text`, `visitor_user_id bigint` (+ index `(idcommerce, visitor_id)`, `(visitor_user_id)`, `(idcommerce, visitor_ip)`).
- Le widget génère un **identifiant de visiteur stable** stocké dans le navigateur (`localStorage`, clé `zifek_live_visitor_<commerceId>`), qui **survit au refresh et à la navigation**. `session_id` = cet identifiant → **une seule conversation par visiteur** (visible ainsi dans l'onglet Conversations du marchand).
- À l'ouverture, le widget **recharge l'historique persistant** (`chat_live_conversations` filtré par `visitor_user_id` si connecté, sinon par `visitor_id`) et reconstruit les messages (y compris les cartes produits). Le message d'accueil n'apparaît que si la conversation est vide.

#### B. Rattachement automatique IP → compte ✅
- L'Edge Function `chat-live` capture l'**adresse IP réelle** du visiteur (`cf-connecting-ip` / `x-real-ip` / `x-forwarded-for`) et l'enregistre à chaque message.
- Nouveau **mode `claim`** : quand le visiteur se **connecte / crée un compte**, ses conversations anonymes (repérées par `visitor_id` **ou** par la même IP) sont **rattachées à son compte** (`visitor_user_id`). Un `autoClaim` est aussi exécuté à chaque échange pour un visiteur connecté.

#### C. Réponses plus rapides (streaming) ✅
- L'Edge Function répond désormais en **flux SSE** (`stream: true`) : la réponse s'affiche **au fil de l'eau** côté visiteur (perception immédiate, plus d'attente « bloc »).
- Le marqueur interne `[[PRODUCTS:…]]` est **retiré côté serveur** (avec retenue du marqueur partiel) ; les ids produits sont transmis dans l'événement final.
- Le widget consomme le flux en `fetch` + `ReadableStream`, met à jour le message en direct, puis applique les cartes produits. **Repli automatique** sur l'appel non-streaming (`supabase.functions.invoke`) si le flux est indisponible.

#### D. Sélecteur de quantité dans le modal produit ✅
- Le modal de fiche produit du chat propose un **sélecteur de quantité** (− / +) limité au stock, et le bouton « Ajouter » reflète la quantité choisie.
- `useCart.addToCart(product, quantity?)` accepte désormais une quantité (plafonnée au stock), rétro-compatible.

#### E. Raccourci Portfolio (accueil Mixte) & pastille « Nouvelle » ✅
- Sur l'accueil du dashboard, une **action rapide « Portfolio »** est ajoutée pour les comptes dont le site comporte des **services** (donc **Mixte** et Services) → `/dashboard/services/portfolio`.
- Dans la **cloche d'en-tête**, chaque recherche IA de **moins de 24 h** porte une **pastille « Nouvelle »**.

#### F. Fichiers clés
- `src/components/feature/ChatLiveWidget.tsx` (identité visiteur, historique, streaming, quantité), `supabase/functions/chat-live/index.ts` (visiteurs, claim, streaming), `src/hooks/useCart.tsx` (quantité), `src/pages/dashboard/page.tsx` (raccourci Portfolio), `src/components/feature/DashboardLayout.tsx` (pastille « Nouvelle »).
- **DB** : `ALTER TABLE chat_live_conversations ADD COLUMN visitor_id/visitor_ip/visitor_user_id` (+ index).

### Phase 75 : Chat Live — correction des produits cliquables (streaming), logo du site public & bouton « Nouvelle conversation » ✅
- **Objectif** : corriger la régression qui faisait disparaître les produits recommandés (et leur modal) dans le chat live, réparer l'affichage du logo sur la barre de navigation publique, garantir un fil unique par visiteur côté marchand, et permettre au visiteur de repartir de zéro.

#### A. Produits cliquables / modal produit (régression du streaming) ✅
- **Cause** : en mode flux, le marqueur `[[PRODUCTS:1,2]]` était détecté via `lastIndexOf('[')` (le 2e crochet), donc le début partiel `[[P…` ne correspondait jamais et le marqueur — coupé entre plusieurs paquets — n'était plus reconnu → **aucun id produit** transmis → plus de cartes ni de modal.
- **Correction** (`supabase/functions/chat-live/index.ts`) : on cherche désormais le **début `[[`** du marqueur pour retenir un marqueur partiel, et les ids produits sont **re-extraits du texte complet accumulé** (`extractIds(full)`) dans l'événement final → cartes produits et modal de nouveau fonctionnels.

#### B. Logo sur la barre de navigation du site public ✅
- **Cause 1** : la balise `{{site_logo}}` renvoyait un `<img>` complet, alors que les en-têtes de thème l'utilisent dans `src="{{site_logo}}"` → `<img src="<img ...>">` cassé.
- **Cause 2** : les logos historiques sont stockés en **nom de fichier relatif** (ex. `17792705013962.png`) dans `users.image`, non résolvable dans un `<img>`.
- **Corrections** :
  - `src/components/feature/TemplateRenderer.tsx` : la balise logo placée **dans un attribut** (`src`, `href`, `data-src`, `data-bg`, `poster`) reçoit l'**URL brute** ; en usage autonome elle rend toujours l'`<img>` (compatibilité avec les gabarits par défaut).
  - Nouveau `src/lib/mediaUrl.ts` (`resolveMediaUrl`) : convertit un chemin relatif en URL absolue (racine du site principal), les URL absolues restant inchangées. Utilisé par `TenantNavbar` et `TemplateRenderer`.
  - `src/pages/tenant/TenantNavbar.tsx` : repli propre sur l'**initiale du nom** si l'image du logo est introuvable (plus de cadre vide).

#### C. Fil unique par visiteur (onglet Conversations marchand) ✅
- L'onglet **Conversations** du Chat Live regroupe désormais les échanges par **identifiant de visiteur** (`visitor_id`, repli sur `session_id`) et non par session → **un seul fil persistant par visiteur**, même s'il démarre plusieurs conversations.
- **Fichier** : `src/pages/dashboard/apps/chat-live/components/ConversationsTab.tsx`.

#### D. Bouton « Nouvelle conversation » côté visiteur ✅
- Nouveau bouton dans l'en-tête du widget (`src/components/feature/ChatLiveWidget.tsx`) : le visiteur **repart de zéro** (fil vidé, message d'accueil rétabli).
- Un **identifiant de conversation** distinct de l'identifiant visiteur est introduit (`localStorage`, clé `zifek_live_session_<commerceId>`, valeur par défaut = identifiant visiteur pour compatibilité). Il est **renouvelé** au clic → nouveaux messages dans un fil neuf, tandis que le visiteur reste le même côté marchand (qui regroupe par visiteur). L'historique est rechargé **par conversation** (`session_id`), préservant la persistance au rafraîchissement.

#### E. Fichiers clés
- `supabase/functions/chat-live/index.ts` (extraction produits du flux), `src/components/feature/ChatLiveWidget.tsx` (sessionId + bouton), `src/lib/mediaUrl.ts` (nouveau), `src/pages/tenant/TenantNavbar.tsx`, `src/components/feature/TemplateRenderer.tsx`, `src/pages/dashboard/apps/chat-live/components/ConversationsTab.tsx`.

### Phase 76 : Navigation mobile du dashboard/SuperAdmin, QR de compte & actions Zifek sur les fiches clients ✅
- **Objectif** : rendre le dashboard réellement navigable sur mobile (dashboard **et** SuperAdmin + bascule entre les deux), rendre le scan de QR opérationnel depuis le dashboard, et enrichir les fiches clients avec des actions Zifek (crédit, solde magasin, portefeuille) côté marchand comme côté client.

#### A. Navigation mobile garantie ✅
- Nouveau composant réutilisable **`MobileBottomNav`** (`src/components/feature/MobileBottomNav.tsx`) : barre fixe en bas d'écran (mobile uniquement) avec raccourcis essentiels + bouton **« Plus »** qui ouvre le tiroir latéral complet, + bouton **QR** optionnel.
- Branchée sur **`DashboardLayout`** (Tableau de bord, Produits, Commandes, Clients, QR, Plus) et sur **`SuperAdminLayout`** (Tableau de bord, Utilisateurs, Zifek Core, Thèmes, Plus). Le contenu gagne un `pb-16 lg:pb-0` pour ne jamais être masqué par la barre.
- **Bascule Dashboard ⇄ SuperAdmin sur mobile** : icône bouclier dans l'en-tête du dashboard (visible seulement pour un superadmin, `lg:hidden`) → `/superadmin` ; lien « Mon dashboard » déjà présent dans l'en-tête SuperAdmin.

#### B. Scan & affichage du QR depuis le dashboard ✅
- Le menu mobile du marchand propose un bouton **QR** qui ouvre un choix : **Afficher mon QR** (`AccountQrModal`) ou **Scanner un QR** (`QrScannerModal`). Le modal « Mon QR Zifek » gagne aussi un accès direct au scanner (`onScan`).
- **Redirection après scan** (`handleAccountScan` dans `DashboardLayout`) : commerce → page d'accès commerçant (`/credit/join?merchant=…`) ; fiche carnet de crédit (`type=customer`) → `/dashboard/credit/customer/:id` ; compte client → `/dashboard/customers-manager/:id` (profil client).

#### C. Actions Zifek sur la fiche client (marchand) ✅
- Nouveau composant **`ClientZifekActions`** (`src/pages/dashboard/apps/customers-manager/detail/components/ClientZifekActions.tsx`), affiché dans un encart « Actions Zifek » de la fiche client : **Ajouter un crédit**, **Dépôt solde magasin** (fonds détenus chez ce commerçant, via `credit_transactions.deposit`), **Dépôt portefeuille** (crédité sur `users.solde` via `creditWallet` → utilisable partout), **Encaisser un paiement**, **Ouvrir le carnet**.
- La fiche du client dans le carnet de crédit est **résolue ou créée automatiquement** (liaison par `linked_user_id`), donc aucun passage préalable par le carnet n'est nécessaire.

#### D. Résultat de scan côté client (page dédiée) ✅
- Nouvelle page **`/mon-compte/scan`** (`src/pages/client/scan/page.tsx`) : affiche le **profil du compte scanné** (commerce ou client) et adapte les actions :
  - **Commerce scanné** → activité complète avec ce commerce (carnet de crédit), boutons **Envoyer de l'argent** (transfert portefeuille) et **Payer une dette** (écriture `payment` dans le carnet).
  - **Client scanné** → boutons **Envoyer de l'argent** (transfert portefeuille) et **Demander de l'argent** (notification au destinataire).
- Le scanner de la barre client (`ClientDashboardNavbar`) redirige désormais vers cette page (`/mon-compte/scan?type=…&id=…`) au lieu d'un simple message.
- Transferts portefeuille : `debitWallet` (expéditeur) → `creditWallet` (destinataire) avec **remboursement automatique** si le crédit échoue, trace dans `transfertwallet`.

#### E. Fichiers clés
- `src/components/feature/MobileBottomNav.tsx` (nouveau), `src/components/feature/DashboardLayout.tsx`, `src/components/feature/SuperAdminLayout.tsx`
- `src/pages/dashboard/apps/customers-manager/detail/components/ClientZifekActions.tsx` (nouveau), `src/pages/dashboard/apps/customers-manager/detail/page.tsx`
- `src/pages/client/scan/page.tsx` (nouveau), `src/pages/client/dashboard/components/ClientDashboardNavbar.tsx`, `src/router/config.tsx`

### Phase 77 : Transfert du solde magasin entre clients, cartes de solde & fidélité sur les fiches ✅
- **Objectif** : permettre à un client de **transférer une partie de son solde magasin** à un autre client du **même commerçant** (les fonds restent utilisables uniquement chez ce commerce), afficher clairement les **deux soldes** sur les fiches, ajouter le **scan QR** directement dans la liste clients, réutiliser les actions Zifek sur la fiche du carnet de crédit, et donner au marchand la main sur les **points de fidélité** (fiche client **et** app Fidélité).

#### A. Transfert de solde magasin (scopé au commerçant) ✅
- **Nouveaux types de transaction** dans le carnet : `transfer_out` (débit de l'émetteur) et `transfer_in` (crédit du destinataire). `txSignedAmount`, `TX_TYPE_META` et `MODE_META` étendus en conséquence.
- **`src/lib/storeBalance.ts`** : `getStoreBalance` (solde magasin disponible + dette), `resolveCreditCustomerId`, `getWalletBalance`, et **`transferStoreBalance`** — insère un `transfer_out` chez l'émetteur puis un `transfer_in` chez le destinataire, **dans le périmètre du même `merchant_id`** ; vérifie le solde disponible ; **annule automatiquement** le débit (écriture `adjustment` inverse) si le crédit du destinataire échoue. Les fonds ne quittent jamais le commerce.
- **UI** : bouton **« Transférer le solde magasin »** dans `ClientZifekActions` → modal montrant le solde disponible, un **sélecteur de destinataire** (autres clients du carnet, chargés à la volée), le montant et une note.

#### B. Deux cartes de solde sur les fiches ✅
- Nouveau composant **`ClientBalanceCards`** (`src/components/feature/ClientBalanceCards.tsx`) : carte **« Solde magasin »** (fonds détenus chez ce commerce, + rappel de la dette éventuelle) et carte **« Solde portefeuille Zifek »** (utilisable partout). Solde magasin calculé depuis `credit_transactions`, portefeuille depuis `users.solde`.
- Affiché sur la **fiche client** (`customers-manager/detail`) et sur la **fiche du carnet de crédit** (`credit/customer`). Rafraîchissement automatique après chaque action (`refreshKey` / `onDone`).

#### C. Scanner un QR depuis la liste clients ✅
- Bouton **« Scanner un QR »** en tête de la liste `customers-manager` : `QrScannerModal` → redirection vers la fiche du client scanné. Gère le QR de compte (`zifek://account/client/:id`), le QR du carnet (`zifek://account/customer/:id` → résolution du compte lié) et l'id brut, avec message d'erreur explicite sinon.

#### D. Actions Zifek réutilisées sur la fiche du carnet ✅
- `ClientZifekActions` accepte désormais un **`creditCustomerId`** optionnel (fiche du carnet) + un callback **`onDone`**. La fiche `credit/customer` réutilise donc exactement les mêmes boutons (crédit, dépôt magasin, dépôt portefeuille, transfert, fidélité, encaissement) que la fiche client.

#### E. Points de fidélité (fiche client + app) ✅
- **`src/lib/loyalty.ts`** : `getLoyaltyPoints` (solde agrégé `pointfidelite`) et **`addLoyaltyPoints`** (met à jour l'historique `pointtransactions` **et** le solde agrégé `pointfidelite`, puis **notifie le client**).
- **Fiche client** : bouton **« Points fidélité »** → modal (points positifs = ajout, négatifs = retrait, note optionnelle).
- **App Fidélité & Récompenses** : bouton **+** sur chaque membre → modal d'attribution/retrait de points, calcul des points fiabilisé (somme signée de `nombre`).
- **Correctif** : la lecture du solde de fidélité de la fiche client utilisait la colonne `user_id` (inexistante) au lieu de `iduser` → corrigé, le solde s'affiche désormais.

#### F. Fichiers clés
- `src/lib/storeBalance.ts` (nouveau), `src/lib/loyalty.ts` (nouveau), `src/components/feature/ClientBalanceCards.tsx` (nouveau)
- `src/lib/credit.ts` (types transfert + `storeBalanceOf`), `src/pages/dashboard/credit/components/TransactionModal.tsx`
- `src/pages/dashboard/apps/customers-manager/detail/components/ClientZifekActions.tsx` (réécrit), `src/pages/dashboard/apps/customers-manager/detail/page.tsx`, `src/pages/dashboard/apps/customers-manager/page.tsx`
- `src/pages/dashboard/credit/customer/page.tsx`, `src/pages/dashboard/apps/fidelite-recompenses/page.tsx`

### Phase 78 : Historique des transferts de solde magasin, transfert côté client & notifications ✅
- **Objectif** : offrir un **historique dédié** des transferts de solde magasin (mouvements entrants/sortants par client), permettre au **client lui-même** (depuis `/mon-compte`) d'envoyer une partie de son solde magasin à un autre client du **même commerçant**, et **notifier le commerçant et le destinataire** à chaque transfert.

#### A. Historique dédié des transferts ✅
- Nouveau composant réutilisable **`StoreTransferHistory`** (`src/components/feature/StoreTransferHistory.tsx`) : liste des mouvements `transfer_out` (envoyés) et `transfer_in` (reçus) d'un client chez un commerçant, avec totaux « Envoyé / Reçu », dates, notes, états chargement / erreur+réessai / vide.
- Nouvelle fonction `getStoreTransferHistory(merchantId, creditCustomerId)` dans `src/lib/storeBalance.ts` (filtre `merchant_id` + `customer_id` + `type IN (transfer_in, transfer_out)`).
- Affiché sur la **fiche client** (`customers-manager/detail`) et la **fiche du carnet de crédit** (`credit/customer`), sous les actions Zifek.

#### B. Transfert de solde magasin côté client (`/mon-compte`) ✅
- Nouvel onglet **« Mes soldes magasin »** dans l'espace client (`StoreBalancesTab`) : le client voit les fonds qu'il détient chez chaque commerçant (un compte par commerce où il est rattaché).
- `listClientStoreAccounts(clientUserId)` (comptes du client + solde magasin + devise par commerçant) et `listMerchantStoreClients(merchantId, exclude)` (destinataires possibles).
- Bouton **« Transférer »** par commerce → modal (solde disponible, sélecteur de destinataire, montant) qui appelle `transferStoreBalance` avec `actorId = client`. Les fonds **restent utilisables uniquement chez ce commerce**. Historique consultable en un clic par commerce.
- Accès ajouté dans la **barre latérale** et le **menu mobile** de `/mon-compte`.

#### C. Notifications au commerçant et au destinataire ✅
- `transferStoreBalance` notifie désormais **le commerçant** (« Un client a transféré X à Y ») et **le destinataire** (« X vous a envoyé X de solde magasin ») via la table `notifications` (best-effort, jamais bloquant), en résolvant les `linked_user_id` des deux carnets.

#### D. Fichiers clés
- `src/lib/storeBalance.ts` (historique, comptes client, destinataires, notifications), `src/components/feature/StoreTransferHistory.tsx` (nouveau)
- `src/pages/client/dashboard/components/StoreBalancesTab.tsx` (nouveau), `src/pages/client/dashboard/page.tsx` (onglet)
- `src/pages/dashboard/apps/customers-manager/detail/page.tsx`, `src/pages/dashboard/credit/customer/page.tsx` (historique intégré)

### Phase 79 : Solde magasin — filtre/export, notifications complètes, récap consolidé & correctifs fidélité/UX fiche client ✅
- **Objectif** : finaliser l'expérience « solde magasin » (historique filtrable et exportable, notifications complètes avec pastille), afficher un récap consolidé côté client, et corriger trois bugs bloquants sur la fiche client : boutons en désordre, rechargement complet de la page à chaque action, et **erreur d'insertion des points de fidélité** (`pointtransactions` / `pointfidelite`).

#### A. Historique des transferts — filtre par date + export CSV ✅
- `getStoreTransferHistory(merchantId, creditCustomerId, limit, days)` accepte désormais une **fenêtre en jours** (`days`), traduite en filtre `created_at >= now() - N jours` côté requête.
- `StoreTransferHistory` gagne un **filtre par période (7 jours / 30 jours / Tout)** sous forme de segmented control, et un **bouton d'export CSV** (`downloadCSV`) qui exporte les mouvements de la période sélectionnée (`transferts-solde-magasin-{7j|30j|tout}.csv`). Les totaux « Envoyé / Reçu » reflètent la période filtrée.

#### B. Notifications complètes + pastille « nouveau transfert » ✅
- `notifyStoreTransfer` notifie désormais **trois parties** : le **commerçant**, le **destinataire** ET **l'émetteur** (confirmation « Vous avez envoyé X à Y »). Un événement `notifications-changed` est émis après insertion.
- `DashboardLayout` (cloche) : metadata de notification dédiée pour `store_transfer` / `loyalty_points` / `money_request` ; **rafraîchissement live** via l'écoute de `notifications-changed` + **abonnement temps réel** (`postgres_changes` sur `notifications` filtré par `user_id`) ; **pastille « Nouveau transfert »** affichée sur les notifications `store_transfer` non lues (en plus du compteur global sur l'icône).

#### C. Récap consolidé côté client ✅
- `StoreBalancesTab` affiche en tête un **bandeau récapitulatif « Total de solde magasin détenu chez tous les commerçants »**, groupé **par devise**, avec le nombre de commerces concernés et le rappel que chaque solde reste utilisable chez son commerçant.

#### D. Correctifs fiche client ✅
- **Erreur points de fidélité (cause racine)** : la base n'accepte pour `pointtransactions.type` que `earn | redeem | transfer` (contrainte CHECK) — le code insérait `gain` / `utilisation` → rejet. Corrigé : `earn`/`redeem`. Le solde agrégé `pointfidelite` (colonnes NOT NULL `totalttc`, `idcommande`, `raison`) est désormais renseigné correctement (best-effort). `getLoyaltyPoints` calcule le solde depuis le **registre `pointtransactions`** (source de vérité).
- **Plus de rechargement complet de page** : `fetchAll(silent)` sur la fiche client et `reloadSilent()` sur le hook `useCredit` permettent un rafraîchissement **discret** après chaque action (crédit, dépôt, transfert, points…) — la page ne repasse plus par l'écran de chargement, la modale et le message de confirmation restent visibles.
- **Boutons d'action réorganisés** : `ClientZifekActions` présente désormais une **grille de tuiles** claire (icône + libellé + sous-titre) regroupant crédit, encaissement, dépôt magasin, dépôt portefeuille, transfert et fidélité + accès au carnet, au lieu d'une rangée de boutons désordonnée.

#### E. Fichiers clés
- `src/lib/loyalty.ts` (types valides + `pointfidelite` complet + solde depuis le registre), `src/lib/storeBalance.ts` (filtre jours + notif émetteur + évènement)
- `src/components/feature/StoreTransferHistory.tsx` (filtre + export CSV), `src/components/feature/DashboardLayout.tsx` (types, temps réel, pastille)
- `src/pages/client/dashboard/components/StoreBalancesTab.tsx` (récap consolidé)
- `src/pages/dashboard/apps/customers-manager/detail/components/ClientZifekActions.tsx` (grille), `src/pages/dashboard/apps/customers-manager/detail/page.tsx` (refresh silencieux, fidélité)
- `src/hooks/useCredit.tsx` (`reloadSilent`), `src/pages/dashboard/credit/customer/page.tsx`

### Phase 80 : Page « Mon siteweb » (regroupement des outils publics) & Zifek Finance en application installable ✅
- **Objectif** : centraliser dans **une seule page** de navigation tout ce qui touche au **site public** (boutique, contenu, blocs, bannières, pages perso) pour désencombrer le menu, et transformer **Zifek Finance** en **application installable** au même titre que les autres apps (AppStore → installation → menu).

#### A. Nouvelle page « Mon siteweb » (`/dashboard/mon-siteweb`) ✅
- Nouvelle entrée de menu **« Mon siteweb »** (`ri-global-line`, `tkey = dash.my_website`) placée à l'emplacement de l'ancienne « Ma boutique ».
- La page regroupe, en cartes cliquables, les cinq outils du site public :
  - **Ma boutique** → `/dashboard/store`
  - **Contenu du site** → `/dashboard/site-content`
  - **Blocs d'accueil** → `/dashboard/home-blocks`
  - **Bannières d'accueil** → `/dashboard/banners`
  - **Pages personnalisées** → `/dashboard/custom-pages`
- Bandeau **« Le lien de votre site »** (sous-domaine, ouverture externe + bouton « Copier le lien »).
- **Ces 5 entrées sont retirées du menu principal** (elles restent accessibles via cette page) → menu allégé, modifications du site public centralisées.

#### B. Zifek Finance devient une application installable ✅
- **Retirée du menu de base** (`BASE_NAV_ITEMS`) et **ajoutée à `INSTALLABLE_APPS`** (`nompage = 'finance'`, libellé « Zifek Finance », icône `ri-funds-line`) → elle apparaît dans la section **« Apps épinglées »** une fois installée et ajoutée au menu.
- **Nouvelle ligne `appstore`** : `nompage = finance`, `typeapp = finance`, **gratuite**, `active = 1`, avec visuel — l'app est donc visible dans l'AppStore, installable / activable / désactivable comme les autres.
- **Route protégée par `AppGate`** : `/dashboard/finance` (et tout le sous-module `FinanceLayout`) affiche l'écran d'installation si l'app n'est pas installée/active (cohérent avec Zifek Crédit / Hébergement).
- **Intégration conservée** : le nouveau type d'app `finance` est reconnu dans `AppFormModal` (SuperAdmin) et dans les libellés de l'AppStore / Mes Apps ; la permission `finance.read` et la règle de route `/dashboard/finance` restent en place dans le Zifek Core.

#### C. Fichiers clés
- `src/pages/dashboard/mon-siteweb/page.tsx` (nouvelle page hub), `src/router/config.tsx` (route `mon-siteweb`)
- `src/components/feature/DashboardLayout.tsx` (menu : « Mon siteweb » ajouté, 5 entrées retirées, Finance retirée du menu de base, `INSTALLABLE_APPS`)
- `src/pages/dashboard/finance/FinanceLayout.tsx` (`AppGate`)
- `src/pages/superadmin/apps/components/AppFormModal.tsx` (`typeapp = finance`), `src/pages/dashboard/appstore/page.tsx` + `src/pages/dashboard/apps/page.tsx` (libellés)
- `src/i18n/local/{fr,en,ar,da}/common.ts` (`dash.my_website`)
- **Migration** : `INSERT INTO appstore (... nompage = 'finance' ...)`

### Phase 81 : Accueil dashboard — carte « Mon siteweb » & page 404 publique propre✅
- **Objectif** : donner un accès direct au hub « Mon siteweb » depuis l'accueil du dashboard, et **remplacer le texte de développement Readdy** (« This page has not been generated… ») affiché sur le site public quand une URL n'existe pas, par une vraie page « Cette page n'existe pas ».

#### A. Carte « Mon siteweb » dans les Actions rapides ✅
- Nouvelle entrée **« Mon siteweb »** (`ri-global-line`) dans les **Actions rapides** de `/dashboard` (juste avant « Ma boutique »), pointant vers `/dashboard/mon-siteweb`.

#### B. Page 404 publique ✅
- **Cause** : la route catch-all `*` rendait `src/pages/NotFound.tsx`, qui contenait encore le texte anglais de développement Readdy (« This page has not been generated » + « Tell me more about this page, so I can generate it »).
- **Réécriture complète** de `src/pages/NotFound.tsx` : page publique « Cette page n'existe pas », brandée Zifek, cohérente avec le design (tokens `background/foreground/primary/accent`), avec en-tête + pied de page, grand « 404 », chemin demandé affiché discrètement, boutons **Retour à l'accueil** et **Mon compte**, et un encart d'aide (marchand / boutique). Plus aucun texte technique exposé.
- **Fichiers clés** : `src/pages/dashboard/page.tsx`, `src/pages/NotFound.tsx`

### Phase 82 : 404 → recherche catalogue, recherche IA fiabilisée & commande depuis le chat client ✅
- **Objectif** : transformer la page 404 publique en **recherche interne du catalogue** (rattraper les visiteurs au lieu d'une impasse), rendre la **recherche de l'Assistant IA Zifek** fiable (titre **et** description, mots-clés multiples), et faire que **tout se passe dans le chat client** (ajout au panier + passage de commande, sans redirection vers le site public).

#### A. 404 publique → recherche interne du catalogue ✅
- `src/pages/NotFound.tsx` réécrite : un **mot-clé est déduit de l'URL demandée**, la recherche du catalogue se lance automatiquement, et les **produits/services réels** s'affichent sous forme de cartes cliquables (`/product/:id`, `/service/:id`).
- Barre de recherche intégrée (relance une recherche), et **raccourcis** vers Produits / Services / Hébergements / Réserver quand rien ne correspond. Plus jamais de page vide.
- Nouvelle route publique **`/recherche`** (`RecherchePublic`) ajoutée au site principal.
- **Fichiers clés** : `src/pages/NotFound.tsx`, `src/router/config.tsx`.

#### B. Assistant IA Zifek — recherche fiabilisée (titre + description, multi-termes) ✅
- **Cause** : `zifek-client-chat` ne cherchait que dans le **titre** (`name` / `titre` / `service_name`) et uniquement avec **un mot-clé unique** fourni par l'IA → une demande comme « trouve-moi une perche à selfie » ne retrouvait pas « Perche a selfie ».
- Nouveau **`extractSearchTerms`** (tokenisation + suppression des mots vides, 6 termes max) et **`buildOrFilter`** (chaque terme cherché dans **titre + description** via `.or()`).
- **Filet de sécurité « recherche générale »** : si l'intention détectée ne renvoie rien, l'IA élargit automatiquement à **tout le catalogue** (réservations + services + produits + boutiques) → elle ne répond plus « aucun résultat » à tort.
- **Prompt IA** enrichi : les objets / articles / accessoires sont classés en `products`, et la catégorie reprend les mots-clés utiles (« perche selfie »…).
- **Connexion Zifek Core confirmée** : l'échange est persisté (`core_conversations` / `core_conversation_messages`), avec émission d'une **Timeline** + **Notification** marchand et journalisation dans l'**Event Bus** (`core_event_log`).
- **Fichiers clés** : `supabase/functions/zifek-client-chat/index.ts`.

#### C. Chat client — « Commander » ajoute au panier, la commande se lance dans le chat ✅
- Le bouton **« Commander »** du modal produit n'ouvre plus le site public : il **ajoute l'article au panier** et confirme en message assistant, **sans quitter le chat**.
- **Badge panier** (nombre d'articles + total, devise) dans l'en-tête du chat.
- Nouvelle détection **« passe ma commande / lance la commande / valide ma commande… »** → `src/lib/chatOrder.ts` crée la commande via la fonction atomique du Core **`core_create_order_atomic`** (regroupée par marchand), puis vide le panier et confirme (n° de commande) **dans le fil du chat**. Panier vide → l'assistant l'indique.
- Les articles ajoutés depuis le chat portent le marchand (`owner_id` / `owner_name`) dans le panier (extension non destructive de `CartProduct`).
- **Fichiers clés** : `src/pages/client/dashboard/components/ClientChatTab.tsx`, `src/lib/chatOrder.ts`, `src/hooks/useCart.tsx`.

### Phase 83 : Chat IA — panier interactif, suivi de commandes, réponses accélérées, devise produits & navbar mobile ✅
- **Objectif** : rendre le chat client plus utile et plus rapide (panier éditable dans le fil + suivi des commandes), corriger l'incohérence de devise du catalogue produits (MAD vs USD), et supprimer le débordement de la barre de navigation du dashboard en version mobile.

#### A. Mini-récap panier interactif dans le chat ✅
- Nouveau panneau dépliable en tête de la conversation (`ClientChatTab`) : compteur d'articles + total, et par article **quantité +/-** et **retirer** (`updateQuantity` / `removeFromCart` du panier global), plus **Vider le panier** et **Passer la commande** — **sans quitter la conversation**.
- `useCart.updateQuantity` corrigé : un **stock à 0** (article ajouté depuis le chat, ou produit sans gestion de stock) signifie désormais « quantité libre » (l'augmentation n'est plus bloquée).
- **Fichiers clés** : `src/pages/client/dashboard/components/ClientChatTab.tsx`, `src/hooks/useCart.tsx`.

#### B. Suivi des commandes (« où est ma commande ? ») ✅
- Nouveau `fetchClientOrders` (`src/lib/chatOrder.ts`) : lit l'historique de la table `commande` en rapprochant le client par **id / email / téléphone** (même logique que l'espace « Mon compte »).
- Détection **`isOrderTrackRequest`** dans le chat : « où est ma commande », « suivi de commande », « mes commandes »… → réponse **immédiate dans le fil** (statut, montant, date) sans appel IA. Suggestion dédiée « Où est ma commande ? ».
- **Fichiers clés** : `src/lib/chatOrder.ts`, `src/pages/client/dashboard/components/ClientChatTab.tsx`.

#### C. Réponses de l'Assistant IA accélérées ✅
- **Cause principale** : `persistAiExchange` (recherche de conversation + insertion des messages + Timeline + notifications marchand + Event Bus) était **attendue avant** de renvoyer la réponse → 6-8 écritures en série ajoutées à chaque message.
- La persistance Core est désormais **non bloquante** (lancée en arrière-plan via `EdgeRuntime.waitUntil`), et les recherches `<booking + service>` sont **parallélisées** (`Promise.all`). `max_tokens` réduit (800 → 450) pour des réponses plus rapides.
- **Fichiers clés** : `supabase/functions/zifek-client-chat/index.ts` (redéployée).

#### D. Devise des produits — alignement sur la devise du marchand ✅
- **Cause** : `dashboard/products` affichait `product.currency` (les produits stockaient `USD`) au lieu de la devise du compte (`MAD`).
- La page consomme désormais **`useMerchantCurrency()`** et affiche **tous** les prix (cartes + fiche détail + devise) dans la devise unique du marchand → plus d'incohérence MAD/USD.
- **Fichiers clés** : `src/pages/dashboard/products/page.tsx`, `src/hooks/useMerchantCurrency.ts`.

#### E. Navbar mobile du dashboard — plus de débordement ✅
- **Cause** : l'en-tête empilait les sélecteurs **langue** + **devise** + le bouton **Aperçu** à côté des notifications et du compte → largeur excessive sur mobile.
- Ces éléments sont désormais **masqués sur mobile** (`hidden md:flex`) ; l'en-tête se limite au menu, au titre (tronqué), aux notifications et au compte → plus aucun débordement.
- **Fichiers clés** : `src/components/feature/DashboardLayout.tsx`.

### Phase 84 : Chat IA — détail des articles au suivi, « Nos réalisations » 3×3 & isolation édition ✅
- **Objectif** : afficher le détail des articles d'une commande lors du suivi dans le chat, ajouter la section « Nos réalisations » (portfolio 3×3) sur les accueils publics Services/Mixte, et durcir l'isolation par commerce sur les pages d'édition.

#### A. Suivi de commande — détail des articles (au lieu d'une seule ligne) ✅
- `ClientOrderRow` enrichi du champ **`items_json`** (snapshot structuré des articles de la commande) ; `fetchClientOrders` le sélectionne désormais.
- Nouvelle fonction **`formatOrderBlock`** : entête de commande (#id, statut, montant, date) **suivi d'un article par ligne** (« – Perche à selfie ×2 — 120 MAD »). Repli sur le champ `details` (« Produit ×2, … ») pour les commandes sans `items_json`.
- **Fichiers clés** : `src/lib/chatOrder.ts`, `src/pages/client/dashboard/components/ClientChatTab.tsx`.

#### B. Accueil public Services & Mixte — section « Nos réalisations » (3×3) ✅
- Le bloc `portfolio` est renommé **« Nos réalisations »** dans le registre des blocs (`homeBlocks`) et affiché en **grille 3×3** (jusqu'à 9 réalisations) sur les accueils `ServicesHome` et `MixteHome`.
- Le bloc reste activable/réordonnable depuis **Blocs d'accueil** ; le rendu utilise `PortfolioGrid` (déjà en `lg:grid-cols-3`).
- **Fichiers clés** : `src/lib/homeBlocks.ts`, `src/pages/tenant/components/ServicesHome.tsx`, `src/pages/tenant/components/MixteHome.tsx`.

#### C. Isolation par commerce — pages d'édition ✅
- Les pages **édition produit** et **édition service** chargeaient et modifiaient un élément par `id` **sans vérifier le commerce** (l'isolation des listes existait déjà). Désormais la lecture **et** l'écriture sont scopées par `idcommerce = getCommerceId(user)`, sauf pour le super-admin (`isSuperAdmin`).
- La liste produits/services/commandes filtrait déjà par `idcommerce`/`idvendeur` ; les créations estampillent déjà `owner` + `idcommerce`. L'isolation est donc complète en lecture comme en écriture.
- **Fichiers clés** : `src/pages/dashboard/products/edit/page.tsx`, `src/pages/dashboard/services/edit/page.tsx`.

#### D. Bandeau du haut du dashboard mobile — fin du débordement ✅
- **Cause confirmée** : le bandeau supérieur débordait horizontalement sur mobile à cause (1) du **tooltip absolu du compte** (`whitespace-nowrap`, centré près du bord droit → dépassait de l'écran) et (2) du **badge de rôle** non tronquable affiché dès `sm`.
- **Correctifs** : suppression du tooltip flottant ; badge de rôle affiché à partir de `md` seulement ; réductions des paddings/gaps en mobile (`px-3 sm:px-4`, `gap-0.5 sm:gap-2`) ; `min-w-0` sur la ligne ; `overflow-x-hidden` sur le conteneur racine. Le titre reste tronqué ; les menus déroulants (compte / notifications) ne sont pas coupés.
- **Fichiers clés** : `src/components/feature/DashboardLayout.tsx`.

### Phase 85 : Chat IA client — statistiques trackées & visibles côté marchand (source « Chat IA ZIFEK ») ✅
- **Objectif** : tracer les interactions produit du chat IA client (produits affichés, fiche ouverte, ajout au panier) avec l'id de l'utilisateur qui recherche, et exposer ces statistiques dans le dashboard marchand avec une source explicite « Chat IA ZIFEK ».

#### A. Table `ai_chat_product_events` ✅
- Colonnes : `client_user_id`, `client_name`, `event_type` (`display` | `click` | `cart`), `product_id`, `product_name`, `merchant_id`, `query`, `created_at`.
- Index sur `(merchant_id, created_at DESC)`, `client_user_id`, `product_id` ; RLS activée (policies INSERT + SELECT anon/authenticated, aucune UPDATE/DELETE).

#### B. Tracking front (`src/lib/aiChatTracking.ts`) ✅
- `trackAiChatEvents` / `trackAiChatEvent` : écriture **best-effort** (ne bloque jamais le chat).
- Branché dans `ClientChatTab` : **`display`** à l'affichage des produits renvoyés par l'assistant, **`click`** à l'ouverture de la fiche produit, **`cart`** à l'ajout au panier (avec l'id + nom du client, le marchand, et la requête).

#### C. Dashboard marchand — section « Assistant IA ZIFEK » ✅
- Nouveau composant `AiChatStats` intégré à la page **Statistiques** (`/dashboard/analytics`), scopé par `getCommerceId(user)`.
- Métriques (7/30 jours) : produits affichés, fiches ouvertes, ajouts au panier, **clients uniques** ; **Top produits vus via l'IA** ; **dernières interactions** (client, produit, requête).
- Badge de **source** bien visible (« Source : chat IA ») pour distinguer ces statistiques de celles du site public.
- **Fichiers clés** : `src/lib/aiChatTracking.ts`, `src/pages/client/dashboard/components/ClientChatTab.tsx`, `src/pages/dashboard/analytics/components/AiChatStats.tsx`, `src/pages/dashboard/analytics/page.tsx`.
- **Migration** : `CREATE TABLE ai_chat_product_events` (+ index + RLS).

### Phase 86 : Chat IA — fiche produit par produit, galerie médias, rupture de stock & fiche commerce interne ✅
- **Objectif** : enrichir le chat IA client et son dashboard marchand — fiche détaillée par produit (qui a vu / commandé via l'IA), pastille « vu via l'IA », affichage réel des images ET vidéos (galerie), blocage de la commande en rupture de stock, et une fiche commerce complète ouverte **sans quitter** `/mon-compte`.

#### A. Fiche détaillée par produit (côté marchand) ✅
- Nouveau composant `src/pages/dashboard/products/components/AiProductStatsModal.tsx` : liste **qui** a vu / ouvert / ajouté au panier un produit via le chat IA — **nom du client + requête + date**, avec métriques (vues, fiches, paniers, clients uniques) et badge de source « chat IA ZIFEK ».
- Scopé par `merchant_id` (isolation par commerce).

#### B. Pastille « vu via l'IA » sur la liste produits ✅
- `src/pages/dashboard/products/page.tsx` charge les compteurs d'interactions IA par produit (`ai_chat_product_events` filtré par `getCommerceId`) et affiche une **pastille cliquable « Vu via l'IA · N »** sur chaque carte concernée → ouvre la fiche détaillée.

#### C. Galerie médias du chat IA (images + vidéos) ✅
- Nouveau helper `src/lib/aiChatMedia.ts` (`extractChatMedia`, `firstChatImage`) normalisant `media` / `image` / `videos` (tableau mixte, JSON, URL simple).
- Nouveau composant `src/pages/client/dashboard/components/ChatMediaGallery.tsx` : cover + miniatures + **visionneuse plein écran** (navigation clavier, lecture **vidéo**). Utilisé par la carte de résultat et le modal détail ; indicateur ▶ sur les cartes qui contiennent une vidéo.
- Backend `zifek-client-chat` enrichi : les résultats produits renvoient `stock`, `stock_tracking_enabled`, `videos`, `product_type`, `currency`, `ville`, `pays`.

#### D. Rupture de stock bloquée dans le chat ✅
- Nouveau type partagé `src/lib/chatResult.ts` (`ChatSearchResult`, `isOutOfStock`, `effectivePrice`). Un produit avec suivi de stock actif et quantité nulle est **non commandable** : badge « Rupture de stock » sur la carte et bouton « Produit en rupture de stock » désactivé dans le modal.
- L'ajout au panier transmet le **stock réel** (quantité bridée) quand le suivi est activé.

#### E. Fiche commerce interne (sans quitter le compte) ✅
- Nouveau composant `src/pages/client/dashboard/components/MerchantCardModal.tsx` : en cliquant sur le **nom du commerce** (carte de résultat ou modal), une fiche s'ouvre avec :
  - **envoi de message privé** au commerce (table `messages`, `sender_id`/`receiver_id`) + fil de discussion + notification Core au marchand ;
  - **le reste du catalogue du commerce** : produits (détail + galerie + **commande**), services et réservations (bouton **Réserver** via `QuickBookingModal`).
- Tout se passe **à l'intérieur de `/mon-compte`** : plus de redirection externe (`window.open`) pour les boutiques.
- Résultats de type `boutique` → ouverture directe de la fiche commerce.

#### F. Fichiers clés
- `src/lib/aiChatMedia.ts`, `src/lib/chatResult.ts`
- `src/pages/client/dashboard/components/{ChatMediaGallery,MerchantCardModal,ClientChatTab}.tsx`
- `src/pages/dashboard/products/page.tsx`, `src/pages/dashboard/products/components/AiProductStatsModal.tsx`
- `supabase/functions/zifek-client-chat/index.ts` (champs produits enrichis)

### Phase 87 : Chat IA — commande fiabilisée, devise du produit convertible & boîte de réception marchand ✅
- **Objectif** : régler le bug bloquant de finalisation de commande depuis le chat IA, afficher les prix dans la **monnaie du produit** avec conversion possible (dans le chat), et permettre au marchand de **répondre aux messages privés** depuis son dashboard.

#### A. Bug bloquant — la commande ne se finalisait pas ✅
- **Cause racine (base)** : le RPC `core_create_order_atomic` insérait une notification avec `type = 'order'` dans la table `notifications`, dont la contrainte `notifications_type_check` n'autorisait que `comment`/`like`. Dès qu'un vrai marchand était renseigné (`notify_user_id > 0`), l'insertion échouait → **toute la commande était annulée** (visible dans le chat ET, de fait, dans la boutique publique).
- **Correctif** : la notification marchand du RPC est désormais **best-effort** (bloc `begin … exception when others then null; end;`) → un échec de notification n'annule **jamais** la commande. Vérifié en exécutant le RPC avec un vrai marchand.
- `src/lib/chatOrder.ts` : journalisation Core (`emitCoreActivity`) rendue non bloquante ; message d'erreur du chat ajusté.

#### B. Adresse de livraison & devise du produit ✅
- `ClientChatTab` extrait l'**adresse de livraison** d'un message de commande (« … je veux être livré à l'adresse : 116 rue … » / « adresse : … ») et la transmet à la commande (`adresse`, `recipient.address`).
- La **devise de la commande** suit désormais la **monnaie du produit** (`CartProduct.currency`), par groupe de marchand, et non plus la devise globale.
- `src/hooks/useCart.tsx` : champ `currency` ajouté à `CartProduct`.

#### C. Convertisseur de devise dans le chat ✅
- Les prix des cartes de résultat, du panier et du modal affichent la **monnaie du produit** par défaut (ex. « 2 223 USD »).
- Nouveau sélecteur de devise en tête du chat (« Monnaie du produit » par défaut + liste) : à la sélection, les prix sont **convertis** (taux en direct) et le montant d'origine reste affiché en second (`loadExchangeRates` / `convertAmount`).

#### D. Boîte de réception marchand (messages privés clients) ✅
- Nouvelle page `/dashboard/messages` : liste des conversations (une par client, dernier message + non-lus) et **fil de discussion** avec zone de réponse — le marchand **répond directement** aux messages privés reçus via la fiche commerce du chat IA.
- Isolation : seuls les fils où le commerce est expéditeur ou destinataire sont chargés (`sender_id = commerceId OR receiver_id = commerceId`).
- Marquage automatique des messages entrants comme lus à l'ouverture ; notification Core best-effort au client à chaque réponse.
- Branchements : route (`src/router/config.tsx`), entrée de menu « Messages » (`DashboardLayout`), permission (`customers.read` dans `corePermissions.ts`).

#### E. Fichiers clés
- Fonction SQL `core_create_order_atomic` (notification best-effort)
- `src/lib/chatOrder.ts`, `src/hooks/useCart.tsx`, `src/pages/client/dashboard/components/ClientChatTab.tsx`
- `src/pages/dashboard/messages/**`, `src/router/config.tsx`, `src/components/feature/DashboardLayout.tsx`, `src/lib/corePermissions.ts`

### Phase 88 : Vignettes dans la liste des messages, réponses de formulaire en Excel & assistant branché sur les vraies stats ✅
- **Objectif** : repérer d'un coup d'œil un message avec image dans la boîte de réception, transformer les réponses d'un formulaire en **fichier Excel modifiable** dans l'app Documents, et corriger l'assistant marchand qui répondait « 0 visite / aucune donnée » alors que les vraies stats existaient.

#### A. Vignette des photos jointes dans la liste des conversations ✅
- `ConversationList` affiche désormais, pour chaque fil, la **vignette de la dernière pièce jointe** : mini-image (aperçu réel) si c'est une photo, sinon une icône trombone pour un document — juste devant l'aperçu du dernier message.
- Détection via `isImageAttachment` (`src/lib/messageAttachment.ts`) ; les messages image sont donc repérables instantanément, sans ouvrir le fil.

#### B. Réponses de formulaire → fichier Excel dans l'app Documents ✅
- Nouveau bouton **« Ouvrir dans Excel »** sur la page des réponses (`/dashboard/forms/:id/responses`).
- Il construit une **feuille Excel** (en-têtes gras, colonnes N° / Date / ID + tous les champs, une ligne par soumission) puis crée un **document `excel`** dans `documents` via `createDocumentWithContent(user.id, …, 'excel', content)` et ouvre l'application **Documents** (`/dashboard/file-manager`) — où le fichier est directement consultable et modifiable dans l'éditeur intégré.
- Le CSV existant reste disponible ; l'Excel est la version exploitable dans l'app.

#### C. Assistant « Mon Assistant » branché sur les vraies statistiques ✅
- **Cause racine** : la fonction `mon-assistant` lisait les **vieilles tables vides** (`visiteboutique`, `visitesiteweb`) et **ignorait** le vrai tracker de fréquentation ainsi que les stats du chat IA. D'où la réponse « 0 visite / aucune donnée » alors que le marchand avait du trafic réel.
- **Correctif (Edge Function `mon-assistant`)** : `gatherShopContext` lit désormais :
  - `theme_page_visits` (source réelle du trafic : vues de pages, **visiteurs uniques** via IP, vues sur 7 jours, pages les plus vues, temps moyen passé) ;
  - `ai_chat_product_events` (activité de l'Assistant IA ZIFEK : produits affichés, fiches ouvertes, ajouts au panier, clients uniques, top produits via l'IA).
- Le **prompt système** précise explicitement que ces deux sources sont disponibles et que l'assistant ne doit **jamais** dire qu'elles sont absentes si des chiffres lui sont fournis.
- Fonction redéployée (`mon-assistant`).

#### D. Fichiers clés
- `src/pages/dashboard/messages/components/ConversationList.tsx`
- `src/pages/dashboard/apps/forms/responses/page.tsx` (+ `createDocumentWithContent`, types `ExcelContent/ExcelSheet/ExcelFormat`)
- `supabase/functions/mon-assistant/index.ts` (stats réelles + prompt)

### Phase 89 : Carnet de crédit grand format, paiement auto de la dette, clients du carnet visibles & export Excel commandes/clients ✅
- **Objectif** : rendre le carnet de crédit compréhensible par un commerçant qui lit peu, faire que l'argent déposé règle **automatiquement** la dette (le surplus allant au solde), permettre de **solder toute la dette** avec un moyen de paiement, réparer les **clients du carnet absents** de la page Clients, et ajouter l'**export Excel** aux commandes et aux clients (comme les réponses de formulaire).

#### A. Helper Excel réutilisable + export Commandes & Clients ✅
- Nouveau `src/lib/excelExport.ts` (`buildExcelDocument`) : crée un document `excel` dans l'app **Documents** depuis des en-têtes + lignes (en-tête en gras + fond), réutilisé partout.
- **Commandes** (`/dashboard/orders`) : bouton **« Ouvrir dans Excel »** (N°, date, client, email, tél., ville, articles, quantité, total, devise, statut, paiement, payé, restant).
- **Clients** (`/dashboard/customers`) : bouton **« Ouvrir dans Excel »** (N°, nom, email, tél., adresse, date d'ajout, source).

#### B. Bug corrigé — clients du carnet absents de `/dashboard/customers` ✅
- **Cause** : la page Clients ne lisait que la table `clientshop` (0 ligne), alors que les clients étaient dans `credit_customers` (carnet de crédit). D'où une page vide malgré un carnet rempli.
- **Correctif** : la page Clients **fusionne** désormais `clientshop` **et** `credit_customers` (scopés par `getCommerceId(user)`), sous un modèle unifié, avec badge **« Carnet crédit »**, compteur dédié et navigation adaptée (fiche crédit pour un client du carnet, fiche boutique sinon).

#### C. Carnet de crédit « grand format » (simple pour tous) ✅
- `CarnetView` réécrit : une **grande carte par client**, gros caractères, montant **très visible** et **codé par couleur** — **rouge « Doit »** (le client doit), **vert « A chez vous »** (fonds déposés), **gris « À jour »**.
- **Deux grands boutons** par client : **« Il prend à crédit »** (créance) et **« Il paie »** (ouverture d'un choix). Un bouton vert **« Tout est payé »** apparaît quand il y a une dette.
- `page.tsx` refondu : en-tête + **3 grands totaux** (On te doit / Argent que tu gardes / Clients qui doivent), grandes actions (« Quelqu'un prend à crédit », « Nouveau client ») et une **grande recherche**. Tout l'avancé est masqué par défaut.

#### D. Calcul automatique du paiement + soldage de dette ✅
- Le choix **« Il paie »** ouvre `PayChoiceModal` avec **deux grands boutons** : **Paiement de dette** et **Dépôt de fonds** (les deux calculent automatiquement : la dette est déduite en premier, le reste va au solde magasin — comportement déjà garanti par `computeBalance`).
- `TransactionModal` affiche désormais un **aperçu clair** : « Dette payée : X », « Va dans son solde : Y », « Reste à devoir : Z » (ou « Aucune dette : tout va dans son solde »).
- **« Tout est payé »** (`SettleDebtModal`) : solde la dette restante avec choix du **moyen de paiement** → nouvelle fonction `settleDebt` dans `useCredit` (enregistre un paiement égal au solde dû, dette remise à zéro).

#### E. « Plus d'options » — regroupement de l'avancé ✅
- Un seul bouton **« Plus d'options »** révèle l'espace avancé : actions **Photo dettes, Scanner un QR, Relevé, Enregistrer un paiement**, et les onglets **Clients (détail) / Rapports / Réglages**. La vue simple reste la vue par défaut.

#### F. Fichiers clés
- `src/lib/excelExport.ts`, `src/pages/dashboard/orders/page.tsx`, `src/pages/dashboard/customers/page.tsx`
- `src/hooks/useCredit.tsx` (`settleDebt`), `src/pages/dashboard/credit/page.tsx`
- `src/pages/dashboard/credit/components/{CarnetView,PayChoiceModal,SettleDebtModal,TransactionModal}.tsx`

### Phase 90 : Export Excel étendu (fiche client, accès digitaux, Finance), carnet enrichi, relevé imprimable & confort de l'éditeur ✅
- **Objectif** : homogénéiser l'export « Ouvrir dans Excel » sur tous les modules, enrichir le carnet grand format avec un bandeau du jour et les plus gros débiteurs, permettre d'imprimer le relevé directement depuis la fiche client, et rassurer l'utilisateur sur la sauvegarde automatique de l'éditeur de documents.

#### A. Moteur Excel multi-feuilles ✅
- `src/lib/excelExport.ts` étendu : **`buildExcelWorkbook(userId, docName, sheets)`** crée un classeur Excel **multi-onglets** (nom d'onglet nettoyé, 31 caractères max, en-têtes gras) dans l'app Documents. `buildExcelDocument` s'appuie désormais dessus.

#### B. Export « Ouvrir dans Excel » étendu ✅
- **Gestion Clients** (`/dashboard/customers-manager`) : bouton d'export du **listing** (Nom, Email, Téléphone, Adresse, Commandes, Transactions, Total dépensé, Dernière activité).
- **Fiche client** (`/dashboard/customers-manager/:id`) : export d'un **classeur multi-feuilles** complet — Fiche client, Commandes, Transactions, Visites site, Visites produits, Panier, Messages, Fidélité, Téléchargements, Factures, Devis, Créances.
- **Accès digitaux** (`DigitalAccessView`) : bouton « Ouvrir dans Excel » pour les **accès actifs** (filtrés) et pour le **journal d'audit** (filtré), en plus du CSV.
- **Finance** : bouton « Ouvrir dans Excel » sur **Revenus** (période), **Dépenses** (période) et **Factures** (filtre de statut) ; à chaque fois, le fichier créé s'ouvre dans Documents.

#### C. Carnet grand format — bandeau du jour & plus gros débiteurs ✅
- `CarnetView` reçoit désormais les `transactions` et affiche un **bandeau « Encaissé aujourd'hui »** (somme des paiements + dépôts du jour, nombre d'opérations) au-dessus de la liste.
- Encart **« Les plus gros débiteurs »** : top 3 des clients dont le solde dû est le plus élevé, cliquables vers leur fiche.
- Mise en avant des cartes concernées : **bordure + badge « Top débiteur #N »** pour les repérer immédiatement.

#### D. « Imprimer / PDF » du relevé depuis la fiche client ✅
- Sur la fiche crédit (`/dashboard/credit/customer/:id`), le relevé de compte gagne un bouton **« Imprimer / PDF »** qui ouvre une fenêtre d'impression mise en forme (nom du client, date, relevé).
- L'utilisateur peut **imprimer** directement ou choisir **« Enregistrer au format PDF »** depuis la boîte d'impression du navigateur. Copier et Télécharger (txt) restent disponibles.

#### E. Confort de l'éditeur de documents ✅
- **Indicateur de sauvegarde** ajouté dans l'en-tête de l'éditeur (`DocumentEditorModal`) : **« Enregistré il y a X »** (rafraîchi toutes les 30 s), **« Enregistrement… »** pendant l'écriture, avec l'horodatage exact au survol. Rassure sur la sauvegarde automatique.
- **Vérification du « piège du handler »** : audit des éditeurs Excel et PowerPoint (menus, barres d'outils, grille, onglets de feuilles, câblage du modal). Les handlers sont **appelés sans argument** (`entry.run()`, flèches `() => …`) — aucun passage d'événement à la place du contenu. Aucun correctif nécessaire.

#### F. Fichiers clés
- `src/lib/excelExport.ts`, `src/pages/dashboard/apps/customers-manager/page.tsx` + `detail/page.tsx`
- `src/pages/dashboard/apps/customers-manager/components/DigitalAccessView.tsx`
- `src/pages/dashboard/finance/{revenus,depenses,factures}/page.tsx`
- `src/pages/dashboard/credit/components/CarnetView.tsx`, `src/pages/dashboard/credit/customer/page.tsx`
- `src/pages/dashboard/apps/file-manager/components/DocumentEditorModal.tsx`

### Phase 91 : Export Excel Hébergements/GestionPro, relevé imprimé aux couleurs du commerce, période du carnet & types de compte (visibilité + upload) ✅
- **Objectif** : terminer l'homogénéisation de l'export « Ouvrir dans Excel » (hébergement + gestion de projet), donner au relevé imprimé l'identité du commerce, permettre de comparer les encaissements du carnet sur plusieurs périodes, et rendre le contrôle « visible à l'inscription » des types de compte explicite tout en permettant le téléversement direct de l'image.

#### A. Export « Ouvrir dans Excel » étendu ✅
- **Hébergements — Réservations** (`ReservationsView`) : bouton « Ouvrir dans Excel » exportant les réservations **filtrées** (N°, client, email, tél., bien, unité, arrivée, départ, nuits, personnes, total, devise, statut, paiement, source) → fichier créé dans Documents.
- **GestionPro — Projets** (`/dashboard/gestionpro`) : export de la liste des projets **filtrés** (N°, projet, statut, client, dates, description).
- **GestionPro — Tâches** (fiche projet) : export des tâches (N°, tâche, statut, priorité, assigné, dates, description).

#### B. Relevé imprimé — en-tête/filigrane aux couleurs du commerce ✅
- La fenêtre d'impression du relevé (`/dashboard/credit/customer/:id`) affiche désormais un **en-tête** avec **logo**, **nom du commerce** et **coordonnées** (téléphone, email, adresse/ville) issus du **profil d'entreprise** (`useCompanyProfile`), plus un **filigrane** discret (nom du commerce) en fond.
- La couleur d'accent de l'en-tête reprend la **couleur primaire du thème** du marchand (`--primary-500`). Le nom du commerce réel remplace « Mon commerce » dans le texte du relevé.

#### C. Carnet de crédit — sélecteur de période du bandeau « Encaissé » ✅
- Le bandeau **« Encaissé »** du carnet grand format possède désormais un **sélecteur de période** (Aujourd'hui / 7 jours / Mois) : le montant, le nombre d'opérations et le libellé s'adaptent à la période choisie (comparaison rapide des encaissements).

#### D. Types de compte — visibilité à l'inscription & upload d'image ✅
- La page **Types de compte** (`/superadmin/account-types`) parle désormais clairement de **« Visible à l'inscription » / « Masqué à l'inscription »** (badge + bouton œil Masquer/Afficher) : le champ `actif` pilote directement l'apparition du type dans `/register` (le formulaire d'inscription ne liste que les types actifs). Récapitulatif des types visibles/masqués dans l'en-tête.
- Le **modal de création/édition** permet de **téléverser une image depuis l'appareil** (bouton + aperçu + bouton Retirer) via `uploadMediaFile`, tout en conservant la possibilité de saisir une URL ou un nom de fichier.

#### E. Fichiers clés
- `src/pages/dashboard/apps/hebergement/components/ReservationsView.tsx`
- `src/pages/dashboard/apps/gestionpro/page.tsx`, `src/pages/dashboard/apps/gestionpro/detail/page.tsx`
- `src/pages/dashboard/credit/customer/page.tsx`, `src/pages/dashboard/credit/components/CarnetView.tsx`
- `src/pages/superadmin/account-types/page.tsx`

### Phase 92 : Accueil public « Marketplace mixte produits et services » (cas 5) ✅
- **Objectif** : construire le site public du type de compte **« Marketplace mixte produits et services »** (typecompte id 15), qui agrège les contenus publiés par les **vendeurs** rattachés à la marketplace, dans la continuité des cas 1 (Boutique), 2 (Services), 3 (Mixte) et 4 (Restauration).

#### A. Reconnaissance du type de compte ✅
- `getStoreCapabilities` expose une nouvelle capacité **`marketplace`** (libellé ou id de type).
- `src/lib/marketplace.ts` ajoute `MARKETPLACE_MIXTE_TYPE_COMPTE = 15`, `isMarketplaceAccount()` et `isMarketplaceMixedAccount()` (libellé « marketplace » + « mixte », ou id 15).
- L'accueil public bascule sur le nouvel écran **uniquement** pour la marketplace **mixte** (les types « Marketplace produits/services » existants conservent leur comportement).

#### B. Modèle de données (sources réelles) ✅
- Les **vendeurs** sont rattachés à la marketplace via **`userwebsite`** (`idcommerce` = id de la marketplace, `iduser` = id du vendeur).
- Les contenus des vendeurs vivent dans la table **`annonce`** (`idvendeur`, `idcategorie`, `type`, `titre`, `prix`, `ville`, `telephone`, `image`, `publique`, `is_boost`, `created`) :
  - **Produits** = annonces de type `produits` ;
  - **Services** = annonces de type `services` ;
  - **Annonces** = toutes les autres (immobilier, véhicules, emploi…).
- Les **catégories** de la marketplace viennent de la table **`categorie`** (`idcommerce` = marketplace ou global), avec image de couverture + icône.
- Les **bannières publicitaires** (blocs « Recommandation ») viennent de **`bannierepublicitaire`** (`idcommerce` = marketplace).
- Nouvelle bibliothèque `src/lib/marketplaceCatalog.ts` : vendeurs, catégories, annonces (par type), villes distinctes, bannières pub.

#### C. Page d'accueil publique marketplace mixte ✅
- Nouvel écran `src/pages/tenant/components/MarketplaceHome.tsx`, blocs dans l'ordre :
  1. **Bannière** (bannières hero du marchand) ;
  2. **Catégories populaires** (image + titre, clic → vendeurs de la catégorie) ;
  3. **Annonces récentes** (grille **3×2** sur PC / **2×2** sur mobile) + « Voir plus » → `/annonces` ;
  4. **Produits des vendeurs** (grille **3×3**) + « Voir plus » → `/marketplace/produits` ;
  5. **Recommandation** — 2 bannières publicitaires côte à côte ;
  6. **Recommandation** — vendeurs mis en avant ;
  7. **Recommandation** — 2 bannières publicitaires côte à côte ;
  8. **Services des vendeurs** (grille **3×3**) + « Voir plus » → `/marketplace/services`.

#### D. Pages de listes publiques + filtres ✅
- **Annonces** (`/annonces`) : filtres **nom / ville / catégorie**.
- **Produits** (`/marketplace/produits`) et **Services** (`/marketplace/services`) : écran commun (`MarketplaceCatalogPage`) discriminé par le type d'annonce, filtres **titre / ville / catégorie**.
- **Vendeurs de la catégorie** (`/marketplace/categorie/:id`) : tous les vendeurs présents dans la catégorie, avec **filtre par ville**.
- Composants réutilisables : `AnnonceCard` (carte d'annonce avec type, prix, ville, contact) et `MarketplaceFilters` (recherche + ville + catégorie).

#### E. Navigation & routage ✅
- Barre de navigation publique marketplace : **logo, Accueil, Services, Produits, Professionnels, Panier, Compte** (les liens Services/Produits pointent vers les pages marketplace ; « Professionnels » → liste des vendeurs).
- Routes ajoutées dans `TenantStore` : `/annonces`, `/marketplace/produits`, `/marketplace/services`, `/marketplace/categorie/:id`, `/vendeurs`, `/categories`.
- Composants marketplace existants corrigés : `MarketplaceSellersTag` et `MarketplaceCategoriesTag` lisent désormais la **bonne source** (`userwebsite` + `categorie`) ; la page `/vendeurs` détecte aussi la marketplace par type de compte.

#### F. Fichiers clés
- `src/lib/marketplaceCatalog.ts`, `src/lib/marketplace.ts`, `src/lib/accountType.ts`
- `src/pages/tenant/components/MarketplaceHome.tsx`, `src/pages/tenant/TenantHome.tsx`, `src/pages/tenant/TenantNavbar.tsx`, `src/pages/tenant/TenantStore.tsx`
- `src/pages/public/{AnnoncesPage,MarketplaceCatalogPage,CategorySellersPage,VendeursPage}.tsx`
- `src/components/feature/marketplace/{AnnonceCard,MarketplaceFilters}.tsx`
- `src/components/feature/template-tags/{MarketplaceSellersTag,MarketplaceCategoriesTag}.tsx`

- **Migration** : aucune nouvelle table (réutilise `userwebsite`, `annonce`, `categorie`, `bannierepublicitaire`, `accueil_bannieres`).

### Phase 93 : Marketplace mixte — fiche détaillée d'annonce, mise en avant réelle & pagination ✅
- **Objectif** : compléter la marketplace mixte avec une **fiche détaillée d'annonce**, un **vrai réglage de mise en avant** (annonces + vendeurs) côté dashboard, et un **chargement progressif** sur les listes publiques.

#### A. Fiche détaillée d'annonce ✅
- Nouvelle page publique `/annonce/:id` (`src/pages/public/DetailAnnoncePage.tsx`) : **galerie photos** (visuel principal + `annonces_images` dédupliqués, vignettes cliquables), **description complète**, badge de type (Produit / Service / Annonce) + badge « À la une », prix, ville, date de publication.
- **Contact** : bouton **WhatsApp** (numéro de l'annonce, sinon du vendeur, sinon du commerce — message pré-rempli mentionnant le titre et le prix) + **appel direct**.
- **Carte de localisation** : iframe Google Maps embed sur la ville/vendeur (aucune clé requise).
- **Vendeur** : encart identité (logo, nom, « Vendeur sur … ») + **autres annonces du même vendeur**.
- La carte d'annonce (`AnnonceCard`) est désormais entièrement cliquable vers la fiche (lien plein-carte en overlay, le bouton téléphone restant un lien direct).

#### B. Mise en avant (annonces + vendeurs) ✅
- **Schéma** : `annonce.is_boost` (déjà présent) pour les annonces ; **nouvelle colonne `userwebsite.mis_en_avant`** (`boolean default false`) pour les vendeurs.
- **Nouveau dashboard `/dashboard/marketplace`** (`src/pages/dashboard/marketplace/page.tsx`), entrée de menu affichée uniquement pour les comptes **marketplace** (`isMarketplaceAccount`) : KPI (annonces, à la une, vendeurs, vendeurs en avant), onglets **Annonces** / **Vendeurs**, recherche, bascule « Mettre en avant / Retirer » (mise à jour optimiste avec rollback), pagination progressive.
- **Site public** : les annonces boostées remontent en tête des listes (`fetchMarketplaceAnnonces` tri stable) ; le bloc « Vendeurs mis en avant » de l'accueil utilise `fetchFeaturedSellers` (sinon repli sur tous les vendeurs), avec badge « En avant ».

#### C. Chargement progressif / pagination ✅
- Nouveau hook réutilisable `useProgressiveList` (`src/hooks/useProgressiveList.ts`) : découpe la liste filtrée en pages, bouton « Charger plus » + **sentinelle `IntersectionObserver`** (chargement automatique au défilement), compteur, réinitialisation au changement de filtre.
- Nouveau composant `ProgressiveFooter` (`src/components/feature/marketplace/ProgressiveFooter.tsx`).
- Appliqué aux pages publiques **Annonces**, **Produits** et **Services** (12 éléments par page).

#### D. Correctif RLS (indispensable au fonctionnement) ✅
- Constat : la plateforme utilise une **authentification maison** (session `zifek_user`, pas de session Supabase) → toutes les requêtes arrivent en rôle **`anon`**. Or `annonce` et `annonces_images` n'avaient de policy que pour le rôle `authenticated` → lecture/écriture publiques réellement **bloquées**.
- Ajout de policies publiques `annonce_public_all` et `annonces_images_public_all` (FOR ALL TO public USING true WITH CHECK true), alignées sur le modèle déjà utilisé par `categorie` (`categorie_all`) et `userwebsite`.

#### E. Fichiers clés
- `src/pages/public/DetailAnnoncePage.tsx`, `src/pages/public/{AnnoncesPage,MarketplaceCatalogPage}.tsx`
- `src/lib/marketplaceCatalog.ts` (annonce par id, galerie, vendeur, annonces du vendeur, vendeurs en avant, helpers admin)
- `src/pages/dashboard/marketplace/page.tsx`, `src/components/feature/DashboardLayout.tsx`, `src/router/config.tsx`
- `src/hooks/useProgressiveList.ts`, `src/components/feature/marketplace/{AnnonceCard,ProgressiveFooter}.tsx`
- `src/pages/tenant/components/MarketplaceHome.tsx`
- **Migration** : `ALTER TABLE userwebsite ADD COLUMN IF NOT EXISTS mis_en_avant boolean DEFAULT false` ; policies publiques sur `annonce` et `annonces_images`.

### Phase 94 : Marketplace — partage d'applications aux vendeurs, statistiques vendeur & modération du propriétaire ✅
- **Objectif** : compléter la marketplace mixte (cas 5) avec trois capacités structurantes : (1) le propriétaire **partage ses applications installées avec ses vendeurs**, (2) chaque vendeur suit les **statistiques de sa vitrine**, (3) le propriétaire **modère les publications** de ses vendeurs (afficher/désactiver, retirer un vendeur).

#### A. Partage d'applications aux vendeurs ✅
- **Schéma** : `appvendeur.partage_vendeurs` (0/1) + `appvendeur.partage_tous` (1 = tous les vendeurs, 0 = sélection) ; **nouvelle table `appvendeur_acces`** (`idappvendeur`, `idcommerce`, `idvendeur`) pour le partage nominatif. RLS activée (anon + authenticated).
- **Dashboard « Mes Apps »** (`/dashboard/apps`) : bouton **« Partager »** sur chaque app active (visible pour les comptes marketplace ou dès qu'un vendeur existe) avec état (« Partagée aux vendeurs » / « Partagée (sélection) »). **Modal `AppShareModal`** : interrupteur de partage, mode **Tous les vendeurs** ou **Vendeurs sélectionnés** (recherche + cases à cocher), enregistrement idempotent (résumé `appvendeur_acces`).
- **Espace vendeur** : nouvel onglet **Applications** listant les apps partagées au vendeur (`fetchVendorSharedApps` : global ou sélection nominative), avec bouton **Ouvrir** vers la page de l'app (SSO partagé) — ex. ZCalendar pour ses propres réservations.
- **Lib** : `src/lib/appSharing.ts` (`fetchSharingApps`, `fetchAppSharingState`, `setAppSharing`, `fetchVendorSharedApps`, `appIconFor`), composant `src/pages/dashboard/apps/components/AppShareModal.tsx`.

#### B. Statistiques vendeur ✅
- **Lib** `src/lib/vendorStats.ts` (`fetchVendorStats`, `fetchVendorAnnonceIds`) : visites de la vitrine (`visiteboutique`), vues des annonces (`visiteproduit` + `visiteservicesiteweb`), commandes & revenus (`commande`), clics/contacts (`annonce.click`), annonces publiées — avec totaux + « aujourd'hui », requêtes défensives (jamais d'erreur bloquante).
- **Espace vendeur** : nouvel onglet **Statistiques** (`VendorStatsTab`) — 4 cartes (vitrine, vues, commandes, revenus) + 2 cartes (clics/contacts, annonces publiées).

#### C. Modération du propriétaire ✅
- **Lib marketplace** (`src/lib/marketplaceCatalog.ts`) : `setAnnoncePubliee` (afficher/désactiver une annonce), `setVendorStatus` (masquer/réactiver un vendeur via `userwebsite.statut`), `notifyVendor` (cloche du vendeur) + champ `publique` exposé sur les annonces admin.
- **Dashboard `/dashboard/marketplace`** : écran unique de contrôle — bouton **œil** par annonce (désactiver/réactiver), badge « Masquée », bouton **œil** par vendeur (masquer/réactiver), badge « Masqué », et **résumé de modération** (« X annonces masquées · Y vendeurs masqués »). La désactivation **notifie le vendeur** (message dans `notifications`).
- **Effet public automatique** : une annonce dépubliée disparaît des listes (filtre `publique = 1` existant) ; un vendeur masqué (`statut = 0`) est exclu de `fetchMarketplaceSellerIds` → ses contenus et sa fiche disparaissent de la marketplace.

#### D. Fichiers clés
- `src/lib/appSharing.ts`, `src/lib/vendorStats.ts`
- `src/pages/dashboard/apps/page.tsx`, `src/pages/dashboard/apps/components/AppShareModal.tsx`
- `src/pages/tenant/vendeur/page.tsx`, `components/VendorAppsTab.tsx`, `components/VendorStatsTab.tsx`
- `src/pages/dashboard/marketplace/page.tsx`, `src/lib/marketplaceCatalog.ts`
- **Migration** : `ALTER TABLE appvendeur ADD COLUMN IF NOT EXISTS partage_vendeurs integer DEFAULT 0` ; `... ADD COLUMN IF NOT EXISTS partage_tous integer DEFAULT 1` ; `CREATE TABLE appvendeur_acces (...)` (+ index + RLS anon/authenticated).

### Phase 95 : Marketplace — validation des demandes de vente, boutiques vendeur & filtres de période ✅
- **Objectif** : compléter la marketplace mixte avec (1) une **validation des demandes de vente** avant apparition publique, (2) des **bannières publicitaires vendeur rattachées à leurs annonces**, visibles sur la **page boutique** du vendeur, et (3) des **filtres par période** sur les statistiques du vendeur.

#### A. Écran « Demandes » — approuver / refuser une demande de vente ✅
- **Schéma** : colonne `userwebsite.validation` (`en_attente` | `approuve` | `refuse`) — les rattachements existants ont été passés à `approuve`. `registerVendeur` insère désormais `validation = 'en_attente'` → un nouveau vendeur n'est **pas visible** tant qu'il n'est pas approuvé.
- **Lib** (`src/lib/marketplaceCatalog.ts`) : `setVendorValidation`, `fetchVendorRelation`, type `VendorValidation` + `normalizeValidation` ; `fetchMarketplaceSellerIds` ne renvoie que les vendeurs `validation = 'approuve'` ET non suspendus. `MarketplaceVendorRow` expose `validation` + `createdAt`.
- **Dashboard `/dashboard/marketplace`** : nouvel onglet **« Demandes »** (avec **compteur** sur l'onglet et carte KPI dédiée). Chaque demande affiche le vendeur (nom, ville, date) avec deux actions : **Approuver** (validation `approuve`, statut 1, le vendeur est **notifié** de l'acceptation) et **Refuser** (validation `refuse`, le vendeur reçoit un **avertissement** par notification, son compte est conservé et peut être ré-approuvé plus tard). L'onglet « Vendeurs » affiche un **badge de validation** et permet de ré-approuver un vendeur refusé.
- **Espace vendeur** : un bandeau d'information s'affiche tant que la demande est **en attente** (annonces non encore publiques) ou **refusée** (avertissement reçu).

#### B. Boutique publique du vendeur + bannières rattachées aux annonces ✅
- **Principe produit** : les vendeurs **ne publient pas** de bannière sur l'accueil (réservé au propriétaire) ; leurs bannières s'affichent **uniquement sur la page de leur boutique**.
- **Schéma** : colonne `bannierepublicitaire.idannonce` (annonce à laquelle la bannière est rattachée). L'accueil de la marketplace ne lit désormais que les bannières du **propriétaire** (`idvendeur = 0`).
- **Lib** : `fetchVendorBanners`, `createVendorBanner`, `updateVendorBanner`, `deleteVendorBanner`, `incrementBannerClick`, `fetchVendorPublishedAnnonces`.
- **Espace vendeur** : nouvel onglet **« Bannières »** (`VendorBannersTab`) — création/édition d'une bannière (annonce rattachée, titre, description courte, image pré-remplie depuis l'annonce), liste avec compteur de clics, suppression.
- **Nouvelle page publique `/boutique/:id`** (`VendorShopPage`) : profil du vendeur (ville, contact WhatsApp/appel), **section bannières** (clic → ouvre l'annonce rattachée, compteur de clic incrémenté) et **toutes ses annonces publiées**. Route ajoutée dans `TenantStore`. Les cartes vendeur (accueil marketplace, liste des vendeurs, vendeurs par catégorie, bloc vendeur de la fiche annonce) **pointent désormais vers cette boutique**.

#### C. Statistiques vendeur — filtres par période ✅
- **Lib** (`src/lib/vendorStats.ts`) : `getPeriodRange` + types `StatsPeriod` (`7d` | `30d` | `month`) et `StatBlock` (`value` + `previous`). `fetchVendorStats` calcule chaque métrique **sur la période choisie** et la **période précédente équivalente** (visites vitrine, vues annonces, commandes, revenus). Clics & annonces publiées restent des cumuls.
- **UI** (`VendorStatsTab`) : **segmented control** *7 jours / 30 jours / Ce mois* avec libellé de plage de dates, et **tendance** (« +12 % vs période préc. ») sur chaque carte.

#### D. Fichiers clés
- `src/lib/marketplaceCatalog.ts`, `src/lib/vendorStats.ts`, `src/hooks/useAuth.tsx` (validation à l'inscription)
- `src/pages/dashboard/marketplace/page.tsx` (onglet Demandes + badges de validation)
- `src/pages/tenant/vendeur/page.tsx` + `components/{VendorBannersTab,VendorStatsTab}.tsx`
- `src/pages/public/VendorShopPage.tsx`, `src/pages/tenant/TenantStore.tsx` (route `/boutique/:id`)
- `src/pages/tenant/components/MarketplaceHome.tsx`, `src/components/feature/template-tags/MarketplaceSellersTag.tsx`, `src/pages/public/{VendeursPage,CategorySellersPage,DetailAnnoncePage}.tsx` (liens boutique)
- **Migration** : `ALTER TABLE userwebsite ADD COLUMN IF NOT EXISTS validation text DEFAULT 'en_attente'` (+ backfill `approuve`) ; `ALTER TABLE bannierepublicitaire ADD COLUMN IF NOT EXISTS idannonce integer DEFAULT 0`.

### Phase 96 : Espace vendeur — lien boutique partageable & SuperAdmin — fiche d'activité utilisateur ✅
- **Objectif** : permettre au vendeur de **partager le lien de sa boutique publique**, et donner au SuperAdmin une **fiche d'activité complète** par utilisateur (profil, type de compte, commandes, annonces, marketplace, applications, notifications) avec **modification du type de compte**.

#### A. Espace vendeur — « Voir ma boutique publique » ✅
- Bouton **« Voir ma boutique publique »** dans l'en-tête de `/vendeur/espace` : ouvre `/boutique/:id` (id = `user.id`) dans un nouvel onglet.
- Bouton **« Copier le lien »** : copie l'URL absolue de la boutique (construite à partir de `window.location.origin` + `__BASE_PATH__` + `/boutique/{id}`), avec retour visuel « Lien copié ! ».
- **Fichier** : `src/pages/tenant/vendeur/page.tsx`.

#### B. SuperAdmin — fiche d'activité utilisateur ✅
- **Nouvelle lib** `src/lib/userDetails.ts` : `fetchUserProfile`, `fetchAccountTypeOptions`, `updateUserAccountType` (change `users.typecompte` + `type`), `fetchUserCommandes` (vendeur **et** client via `idvendeur`/`user_id`), `fetchUserAnnonces`, `fetchUserNotifications`, `fetchUserApps` (`appvendeur`), `fetchUserMarketRelations` (`userwebsite` + nom de la marketplace).
- **Nouveau composant** `src/pages/superadmin/users/components/UserDetailModal.tsx` : grande fiche accessible en **cliquant sur une ligne** de `/superadmin/users`, avec 6 onglets — **Vue d'ensemble** (profil, coordonnées, compte, solde, stats), **Commandes** (rôle vendeur/client, total, statut), **Annonces** (type, publiée/brouillon, à la une, prix), **Marketplace** (rattachements, validation, mise en avant), **Applications** (installées), **Notifications**.
- **Modification du type de compte** : sélecteur (Commerçants / Clients, depuis la table `typecompte`) → `updateUserAccountType` met à jour `typecompte` **et** `type`, retour visuel « Enregistré », et la liste se met à jour instantanément.
- **Page `/superadmin/users`** : lignes **cliquables**, nouvelle colonne **« Type de compte »** (libellé réel + badge client/commerçant), bouton d'activation protégé par `stopPropagation`.
- **Fichiers clés** : `src/lib/userDetails.ts`, `src/pages/superadmin/users/components/UserDetailModal.tsx`, `src/pages/superadmin/users/page.tsx`.
- **Migration** : aucune (lecture/écriture directe sur `users`, `commande`, `annonce`, `userwebsite`, `appvendeur`, `notifications`, `typecompte`).

### Phase 97 : Badge commandes, cloche enrichie, récap chat IA & refonte « Mon Dressing » ✅
- **Objectif** : Rendre les nouvelles commandes/messages visibles (menu latéral + cloche), sécuriser le parcours de commande dans le chat IA par un récapitulatif, et refondre l'écran « Mon Dressing » (vignettes compactes, un écran, grande fiche produit).

#### A. Badge « Commandes » dans le menu latéral ✅
- Le lien **Commandes** du menu (`DashboardLayout`) affiche une **pastille** avec le nombre de commandes **en attente** (`commande.statut_com_vendeur = 'En attente'`), également reporté sur la **barre de navigation mobile** (`MobileBottomNav`).
- Rafraîchissement **temps réel** (souscription `commande` filtrée par `idvendeur`) + événement applicatif `orders-changed` émis par la page Commandes à chaque changement de statut/validation de paiement.

#### B. Cloche de notifications enrichie ✅
- Nouvelle lib **`src/lib/notifications.ts`** (`pushNotification`, best-effort) pour émettre des notifications marchand sans jamais faire échouer l'action métier.
- **Nouveau message privé** (client → marchand, `ClientPrivateThread`) → notification `type='message'`.
- **Nouveau message de contact** (`ContactFormTag`) → notification `type='contact'`.
- **Nouvelle commande** : déjà couverte par `core_create_order_atomic` (notification `type='order'` best-effort côté base).
- La cloche affiche désormais une **pastille de type** (Commande, Message, Contact, Réservation, Vendeur, Transfert, Fidélité) et de nouveaux pictogrammes pour `booking`, `contact`, `vendor`.

#### C. Chat IA — récapitulatif + bouton « Confirmer la commande » avant envoi ✅
- Dire « passe ma commande » n'envoie **plus** la commande immédiatement : le chat affiche un **récapitulatif du panier** (articles, quantités, total, champ **adresse de livraison**) avec un bouton **« Confirmer la commande »**.
- La commande n'est créée qu'après confirmation (`confirmCheckout` → `placeOrderFromCart`), puis le message de succès est affiché et le panier vidé. Bouton « Modifier le panier » pour revenir en arrière.
- **Fichier clé** : `src/pages/client/dashboard/components/ClientChatTab.tsx`.

#### D. Mon Dressing — vignettes compactes, un écran, grande fiche produit ✅
- Les 3 rangées (Haut / Bas / Chaussures) sont désormais des **rangées de vignettes** de la taille de l'image (défilement horizontal fluide, `snap`, sélection centrée automatiquement) — plus de grande carte pleine largeur.
- Les **3 sections + la zone de sauvegarde tiennent sur un écran** (mobile comme PC), sans scroll pour voir la partie « Bas ».
- **Clic sur une image** → **grande fiche produit** (image agrandie, galerie, catégorie, occasion, date) avec bouton **« Choisir pour l'outfit »**.
- **Fichiers clés** : `src/pages/client/dashboard/components/OutfitBuilderTab.tsx` (composant `ClosetCarousel` réécrit + modale de détail).
- **Migration** : aucune (le badge lit `commande` ; les notifications écrivent dans `notifications`).

### Phase 98 : Son d'alerte personnalisable, couleurs des vêtements & notifications IA filtrées par marchand ✅
- **Objectif** : laisser le marchand choisir le son joué à l'arrivée d'une commande, permettre de préciser la/les couleur(s) d'un vêtement dans l'armoire (images uniquement), et **arrêter de notifier tous les marchands** à chaque recherche IA — seuls les marchands réellement concernés sont notifiés.

#### A. Son d'alerte « nouvelle commande » personnalisable ✅
- Nouvelle lib **`src/lib/orderSound.ts`** : préférence `default` (carillon synthétisé) / `custom` (fichier importé) / `none` (silencieux), stockée en réglage d'interface (`localStorage : zifek_order_sound`), avec `playOrderSound()`, `playDefaultChime()`, `playSoundUrl()`.
- **Paramètres → nouvel onglet « Notifications »** (composant `NotificationSoundSettings`) : choix du mode, import d'un son (MP3/WAV/OGG/M4A, ≤ 2 Mo) téléversé via `uploadLibraryFile` (dossier `sounds`), bouton **Écouter** pour prévisualiser. Aucun secret nécessaire.
- `DashboardLayout` : le carillon codé en dur est remplacé par `playOrderSound()` → l'alerte respecte le choix du marchand (toast inchangé).
- **Fichiers clés** : `src/lib/orderSound.ts`, `src/pages/dashboard/settings/components/NotificationSoundSettings.tsx`, `src/pages/dashboard/settings/page.tsx`, `src/components/feature/DashboardLayout.tsx`.

#### B. Modal « Ajouter un vêtement » — images uniquement + champ couleurs ✅
- **Upload strictement image** : la sélection n'accepte que `image/*` (JPG/PNG/WEBP) ; tout fichier non-image est refusé avec un message clair (« Seules les images sont acceptées »). Limite 1 Mo par image conservée.
- **Champ « Couleurs »** (sélection multiple) : palette de 12 couleurs courantes (pastilles cliquables) + saisie d'une **couleur personnalisée** ; persistance dans `user_closet.couleur` (liste jointe par virgule). Les couleurs s'affichent en **pastilles** sur chaque carte de l'armoire.
- **Fichier clé** : `src/pages/client/dashboard/components/ClosetTab.tsx` (colonne `couleur` déjà présente en base).
- **Migration** : aucune (la colonne `couleur` existe déjà).

#### C. Notifications IA filtrées — seuls les marchands concernés ✅
- **Cause du bruit** : dans la fonction edge `zifek-client-chat`, `searchBoutiques` renvoyait jusqu'à 10 boutiques **sans filtrer par mots-clés** (ville uniquement) ; la fonction notifiait alors **tous** les propriétaires de ces boutiques, même pour une recherche sans rapport.
- **Correctif** : `collectMerchants(results, includeBoutiques)` ne retient un marchand que si une **offre qui lui appartient** apparaît réellement pour le client — **produit** ou **service** (son annonce). Les **listes de boutiques génériques** (par ville) ne comptent que si le client a **explicitement** demandé des boutiques (`intent = search_boutiques`). Résultat : plus de notifications massives pour des recherches sans lien.
- La notification est **enrichie de l'article concerné** (« Un client s'intéresse à « … » ») et le `metadata.matchedItem` est stocké. La **timeline** et l'**Event Bus** du Core restent globaux → le **SuperAdmin conserve la vue complète** de toute l'activité du chat IA.
- **Fichier clé** : `supabase/functions/zifek-client-chat/index.ts` (`collectMerchants`, `persistAiExchange`) — **redéployée**.
- **Migration** : aucune.

### Phase 99 : Notif marchand au clic réel & fondations « Zifek AI Content Studio » 🚧 (vague 1 livrée)
- **Objectif** : ne notifier le marchand **que lorsque le client ouvre réellement** sa fiche produit / sa fiche boutique (et non à l'affichage des résultats dans le chat IA), puis poser les **fondations** du studio de création de contenu IA (script → storyboard → scènes).

#### A. Notification marchand au CLIC réel (plus à l'affichage) ✅
- **Cause** : dans `persistAiExchange` (fonction edge `zifek-client-chat`), chaque **affichage de résultat** notifiait tous les marchands concernés → trop de bruit.
- **Correctif** : la notification + timeline marchand ne sont **plus émises** à l'affichage. Nouvelle action **`notify_click`** appelée **par le frontend uniquement quand le client clique** :
  - ouverture d'un **produit** (modal détail) → notification « Un client consulte « … » »,
  - ouverture d'une **fiche boutique** (résultat boutique, bouton « Voir la fiche du commerce », fiche depuis le modal détail) → notification « Un client consulte votre boutique »,
  - ouverture d'un **service**.
- **Fichiers clés** : `supabase/functions/zifek-client-chat/index.ts` (`notifyMerchantOnClick`, action `notify_click`, `persistAiExchange` allégé) — **redéployée** ; `src/lib/aiChatTracking.ts` (`notifyMerchantOnAiClick`) ; `src/pages/client/dashboard/components/ClientChatTab.tsx` (`openResult`, boutons fiche commerce). L'**Event Bus** global reste alimenté → **SuperAdmin garde la vue complète**.
- **Migration** : aucune.

#### B. Zifek AI Content Studio — fondations 🚧
- **Concept** : studio de production vidéo/multimédia assisté par IA. On part d'une idée / d'un prompt / d'un script existant → l'IA produit un **script** structuré (hook, intro, développement, transitions, conclusion) puis un **découpage en scènes** (durée, prompt visuel détaillé, voix off).
- **Base de données** (nouvelles tables, RLS permissive cohérente avec le reste) : `content_projects`, `content_project_versions`, `content_characters`, `content_scenes`, `content_scene_versions`, `content_media`, `content_timeline_clips`, `content_audio_tracks`, `content_subtitles`, `content_exports` + index.
- **Moteur IA** : nouvelle fonction edge **`content-studio`** (déployée) — réutilise la configuration IA de la plateforme (table `zifek` : xAI / OpenRouter / OpenAI / Ollama), actions `generate` (script + scènes) et `generate_script`. Estimation de durée basée sur le nombre de mots (~2,3 mots/s).
- **Accès données** : `src/lib/contentStudio.ts` (types + CRUD projets/scènes/versions + `generateStudio`, `generateScenePlan`).
- **Interface livrée** :
  - **Accueil studio** (`/dashboard/content-studio`) — « Que voulez-vous créer ? » (idées rapides, durée, langue, style, format 16:9 / 9:16 / 1:1) + **GÉNÉRER** ; grille **Mes projets récents** (aperçu, type, durée, statut, mis à jour) avec **Ouvrir / Dupliquer / Supprimer**.
  - **Espace projet** (`/dashboard/content-studio/project/:id`) — suivi de génération (Compréhension → Script → Découpage → Storyboard), **script éditable versionné**, panneau **Estimation** (mots, durée, scènes, plans prêts), grille de **scènes** (statut, durée, prompt visuel éditable, **Générer/Régénérer le plan**, **verrouillage**, **historique des versions** + sélection de la version active) et **file de génération** séquentielle (« Générer toutes les scènes »).
- **Fichiers clés** : `supabase/functions/content-studio/index.ts` ; `src/lib/contentStudio.ts` ; `src/pages/dashboard/apps/content-studio/page.tsx` ; `src/pages/dashboard/apps/content-studio/project/page.tsx` ; `src/pages/dashboard/apps/content-studio/components/SceneCard.tsx` ; entrée menu « Content Studio » (`src/components/feature/DashboardLayout.tsx`) ; routes (`src/router/config.tsx`).
- **Hors périmètre (vagues suivantes)** : personnages persistants & bible de projet, timeline/montage, voix off IA + audio, sous-titres, B-roll, miniatures, déclinaisons réseaux sociaux & formats courts, bibliothèque média, séries, export. Le **rendu vidéo final** nécessitera la configuration d'un **moteur vidéo** côté backend (architecture prévue pour changer de fournisseur).
- **Migration** : création des 10 tables `content_*` + policies + index (déjà appliquée).

### Phase 100 : Zifek AI Content Studio — Personnages & Bible du projet, Timeline de montage, Audio (voix off + musique) & Bibliothèque média ✅
- **Objectif** : donner au studio de vrais outils de **cohérence** et de **montage** — personnages persistants + Bible du projet (lieux, style, couleurs), timeline de montage (réordonner / couper / dupliquer / supprimer), pistes audio (voix off, musique, effets, ambiance) et une **bibliothèque média** (import, recherche, filtres) rattachable aux scènes. Aucune nouvelle table : tout réutilise les tables `content_*` déjà posées en Phase 99.

#### A. Personnages persistants & Bible du projet ✅
- **Personnages** (`content_characters`) : onglet **Personnages** dans l'espace projet — création/édition (nom, description, **apparence physique**, **image de référence** uploadée, **voix**), cartes visuelles avec badge de voix, modification et suppression.
- **Bible du projet** (`content_projects.bible` jsonb) : onglet **Bible du projet** — Lieux, Époque, Style visuel, Ambiance/direction artistique, Règles visuelles, Vocabulaire/ton ; **palette de couleurs** (16 suggestions + couleur libre `#hex`, puces supprimables). À l'enregistrement, un **résumé condensé** est écrit dans `visual_context` (référentiel transmis au moteur IA).
- **Fichiers clés** : `src/pages/dashboard/apps/content-studio/components/{CharactersPanel,BiblePanel}.tsx`, `src/lib/contentStudio.ts` (`ContentCharacter`, `ProjectBible`, CRUD personnages, `saveProjectBible`, `BIBLE_COLOR_SUGGESTIONS`).

#### B. Timeline de montage ✅
- Onglet **Timeline** : chaque scène devient un **clip** (`content_timeline_clips`). Bande de montage proportionnelle (durée totale affichée), **réordonnancement** (flèches monter/descendre + persistance via la colonne `position`), **coupe** (rentrer la tête / la queue de clip par pas de 0,5 s, `start_ms`/`end_ms`/`duration_ms`), **duplication**, **suppression**, **ajout d'un clip vierge** (écran-titre/générique) et **reconstruction** automatique depuis les scènes (`rebuildTimeline`) ou **ajout des scènes manquantes** (`syncTimelineFromScenes`).
- **Fichiers clés** : `src/pages/dashboard/apps/content-studio/components/TimelineEditor.tsx`, `src/lib/contentStudio.ts` (`ContentClip`, `listTimelineClips`, `syncTimelineFromScenes`, `rebuildTimeline`, `updateClip`, `deleteClip`, `addBlankClip`, `persistClipOrder`).

#### C. Audio — voix off + musique ✅
- Onglet **Audio** (`content_audio_tracks`) : pistes par **type** (Voix off / Musique / Effets sonores / Ambiance), regroupées par section. Ajout par **import d'un fichier audio** (MP3/WAV/OGG/M4A via `uploadLibraryFile`) ou **lien direct**, **nom**, **rattachement à une scène** (ou projet entier), **volume réglable** (curseur, persisté) et **lecture d'aperçu** intégrée. Suppression par piste.
- **Fichiers clés** : `src/pages/dashboard/apps/content-studio/components/AudioPanel.tsx`, `src/lib/contentStudio.ts` (`ContentAudioTrack`, `AudioKind`, `AUDIO_KIND_META`, CRUD pistes audio).

#### D. Bibliothèque média du studio ✅
- Onglet **Médias** dans le projet **et** page dédiée **`/dashboard/content-studio/media`** (lien depuis l'accueil studio) : `content_media` scopée par `owner_id`.
- **Import multiple** d'images / vidéos / audio (`uploadLibraryFile`), **recherche par nom**, **filtre par type** (Tout / Images / Vidéos / Audio / Fichiers), filtre **« Ce projet uniquement »**, aperçus (vignettes image, lecteur vidéo, lecture audio), taille du fichier, **rattachement à une scène** (stocké dans `content_media.meta.scene_id` + `project_id`, badge de la scène liée) et suppression.
- **Fichiers clés** : `src/components/feature/MediaLibraryPicker` (déjà utilisé ailleurs) ; nouveau `src/pages/dashboard/apps/content-studio/components/MediaLibrary.tsx`, `src/pages/dashboard/apps/content-studio/media/page.tsx`, `src/lib/contentStudio.ts` (`ContentMedia`, `MediaKind`, `MEDIA_KIND_META`, `mediaKindFromMime`, CRUD médias).

#### E. Navigation projet (onglets) & routes ✅
- L'espace projet est découpé en **6 onglets** : Storyboard (script + scènes, existant) · Personnages · Bible du projet · Timeline · Audio · Médias.
- Nouvelle route `/dashboard/content-studio/media` (page bibliothèque autonome).
- **Fichiers clés** : `src/pages/dashboard/apps/content-studio/project/page.tsx` (barre d'onglets + panneaux), `src/pages/dashboard/apps/content-studio/page.tsx` (bouton « Bibliothèque média »), `src/router/config.tsx`.

- **Migration** : aucune (réutilise les tables `content_*` de la Phase 99). Le **blueprint** complet du module (sections 69 → 108 : repurposing réseaux sociaux, audio→vidéo, document→vidéo, assistant créatif, variations, coûts/crédits, templates, styles, calendrier de contenu, séries, bible de marque, modes Auto/Pro/Rapide, export) reste consigné comme **spec de référence** pour les vagues suivantes.

### Phase 101 : Zifek AI Content Studio — Sous-titres automatiques, Assistant créatif branché Bible/personnages, Calendrier de contenu & Séries ✅
- **Objectif** : compléter le studio avec les sous-titres synchronisés, l'assistant créatif conscient du projet, le calendrier éditorial et les séries d'épisodes liés (specs 55, 64-68, 89-104, 25-27, 45-46).

#### A. Sous-titres automatiques (édition, styles, synchro audio) ✅
- **DB** : colonnes ajoutées à `content_subtitles` — `scene_id`, `audio_track_id`, `status`, `cues jsonb`, `updated_at`.
- **Moteur** : action edge `generate_subtitles` (sous-titreur IA) qui découpe la narration des scènes en **cues timecodés** (scene, start, end, text) ; **repli déterministe** `buildCuesFallback` (mots / vitesse de narration, borné à la durée de la scène).
- **UI** (`SubtitlesPanel`) : génération depuis toutes les scènes ou une scène précise + **format** ; barre de **pistes** ; éditeur de cues (start/end/texte, ajout/suppression) ; **styles** (format, taille, position haut/milieu/bas, couleur, fond, animation) avec **aperçu live** ; **synchro** affichée sur la voix off du projet ; **export SRT** ; enregistrement/suppression de piste.
- **Lib** : `ContentSubtitle`, `SubtitleCue`, `SubtitleStyle`, `SUBTITLE_FORMATS`, `SUBTITLE_ANIMATIONS`, `DEFAULT_SUBTITLE_STYLE`, CRUD, `cuesToSrt`, `generateSubtitles`.

#### B. Assistant créatif IA (branché Bible + personnages) ✅
- **Moteur** : action edge `assist` — reçoit l'instruction + le contexte (Bible + personnages + style/langue) et renvoie `script`, `visual_prompt`, `narrative_prompt`, `voiceover`, `note`. Prompt verrouillé sur la **modification locale** (ne change que ce qui est ciblé, préserve personnages/lieux/couleurs).
- **DB** : colonne `narrative_prompt` ajoutée à `content_scenes`.
- **UI** (`CreativeAssistantPanel`) : sélection de la scène cible, chips de contexte (style, visuel, nb de personnages), instructions suggérées (« rends cette scène plus cinématographique »…), historique des demandes, **note** de l'IA, **application** qui crée une **nouvelle version de scène** (ancienne conservée) et met à jour la scène.
- **Lib** : `AssistResult`, `assistScene`.

#### C. Calendrier de contenu ✅
- **DB** : nouvelle table `content_calendar_events` (owner_id, project_id, series_id, title, platform, scheduled_date, status, notes) + RLS.
- **UI** (`/dashboard/content-studio/calendar`) : **grille mensuelle** (navigation mois, jour courant, chips d'événements), clic sur un jour → pré-remplit la date ; formulaire **planifier/modifier** (titre, plateforme, date, statut, projet, notes) ; filtre par statut (Prévu / En cours / Publié) ; planning trié ; badge de statut. États chargement/vide.
- **Lib** : `ContentCalendarEvent`, `CALENDAR_STATUS_META`, `PLATFORMS`, CRUD.

#### D. Séries (épisodes liés partageant personnages & style) ✅
- **DB** : nouvelle table `content_series` (owner_id, name, description, style, language, aspect_ratio, bible, character_ids) + RLS ; colonnes `series_id` et `episode_number` ajoutées à `content_projects`.
- **UI** (`/dashboard/content-studio/series`) : création/édition de série (nom, description, style, langue, format) ; liste des **épisodes** (E01, E02…) avec ouverture ; **Ajouter un épisode** (idée) → crée un projet rattaché, **hérite du style de la série** et **copie les personnages de l'épisode précédent**, puis ouvre le projet.
- **Lib** : `ContentSeries`, CRUD, `listSeriesEpisodes`, `createSeriesEpisode`.

#### E. Navigation & routes ✅
- Onglets projet étendus : Storyboard · **Assistant IA** · Personnages · Bible · Timeline · Audio · **Sous-titres** · Médias.
- Nouvelles routes `/dashboard/content-studio/calendar` et `/dashboard/content-studio/series` + liens « Séries » et « Calendrier » depuis l'accueil du studio.
- **Fichiers clés** : `supabase/functions/content-studio/index.ts` (actions `assist` + `generate_subtitles`), `src/lib/contentStudio.ts`, `src/pages/dashboard/apps/content-studio/components/{SubtitlesPanel,CreativeAssistantPanel}.tsx`, `src/pages/dashboard/apps/content-studio/{calendar,series}/page.tsx`, `src/pages/dashboard/apps/content-studio/project/page.tsx`, `src/router/config.tsx`.

- **Migration** : `ALTER TABLE content_subtitles ADD COLUMN scene_id/audio_track_id/status/cues/updated_at` ; `ALTER TABLE content_projects ADD COLUMN series_id/episode_number` ; `ALTER TABLE content_scenes ADD COLUMN narrative_prompt` ; `CREATE TABLE content_series / content_calendar_events` (+ RLS).
- **Note infrastructure** : le **rendu vidéo final** (MP4 réels) nécessite un **moteur vidéo** côté backend (voir recommandations Hostinger/VPS dans la réponse) ; l'architecture retenue reste fournisseur-agnostique.

### Phase 102 : Zifek AI Content Studio — Moteur vidéo xAI (Grok Imagine) par scène + téléchargement, B-roll IA & miniatures, repurposing réseaux sociaux ✅
- **Objectif** : brancher un **vrai moteur vidéo** (xAI Grok Imagine, clé `xai_api_key` déjà présente dans `zifek`), faire que **chaque scène génère réellement sa vidéo MP4 téléchargeable**, et ajouter le B-roll IA, les miniatures et le repurposing réseaux sociaux (specs 35, 39, 40, 69).

#### A. Moteur vidéo xAI par scène + bouton Télécharger ✅
- **DB** (`content_scene_versions`) : colonnes ajoutées — `request_id`, `provider`, `error`, `media_kind` (défaut `video`), `updated_at`.
- **Moteur (edge `content-studio`)** :
  - `generate_scene_video` → `POST https://api.x.ai/v1/videos/generations` (model `grok-imagine-video-1.5`, `prompt`, `duration` 1-15s, `aspect_ratio`, `resolution` 720p, `image` optionnel = image-to-video, `generate_audio:false`) → renvoie `request_id`.
  - `poll_video` → `GET https://api.x.ai/v1/videos/{request_id}` → `status` (`pending`/`done`/`failed`/`expired`), `videoUrl`, `duration`, `error`.
  - Vidéo **asynchrone** : la scène crée une **nouvelle version** en `processing` (l'ancienne reste intacte), la génération démarre, puis le front **poll toutes les 8 s** jusqu'à `done` (store `video_url`, statut `ready`) ou échec (statut `error` + message réel).
- **UI (`SceneCard`)** : aperçu `video` réel, suivi « Génération vidéo en cours… », **bouton « Télécharger la vidéo (.mp4) »** (téléchargement direct du fichier), reprise automatique du polling si une génération était en cours, historique des versions avec téléchargement par version.
- **File de génération** (« Générer les vidéos » sur la page projet) : séquentielle — une scène lancée, attendue jusqu'à `done`, puis la suivante (respecte la file et n'écrase pas les scènes déjà prêtes/verrouillées).
- **Lib** : `insertSceneVersion`, `updateSceneVersion`, `startSceneVideo`, `pollSceneVideo`, `downloadMedia`.

#### B. B-roll IA (spec 35) ✅
- **DB** : nouvelle table `content_broll` (project_id, scene_id, label, prompt, url, status, provider) + RLS.
- **Moteur** : actions `broll_ideas` (l'IA propose 4-6 plans d'illustration à partir de la narration) + `generate_image`.
- **UI (`BrollPanel`)** : portée « Tout le projet » ou une scène, génération des plans + images IA, grille avec aperçu, **téléchargement** et suppression.

#### C. Miniatures (spec 39) ✅
- **DB** : nouvelle table `content_thumbnails` (project_id, prompt, url, selected, provider) + RLS.
- **Moteur** : `generate_image` → `POST https://api.x.ai/v1/images/generations` (model `grok-imagine-image-2.0`, `n`, `aspect_ratio`, `resolution`).
- **UI (`ThumbnailsPanel`)** : 3 propositions générées à partir du titre/hook/style, **choix** de la vignette du projet (`content_projects.thumbnail_url`), téléchargement, suppression.

#### D. Repurposing réseaux sociaux (specs 40 & 69) ✅
- **DB** : nouvelle table `content_repurpose` (project_id, platform, title, description, hashtags jsonb, hook, short_seconds, scenes jsonb) + RLS.
- **Moteur** : action `repurpose` (l'IA produit, par plateforme — YouTube, YouTube Shorts, TikTok, Instagram, Facebook, LinkedIn — un **titre**, une **description/caption** et des **hashtags**, plus la **sélection de scènes** pour les versions courtes 60/30/15 s).
- **UI (`RepurposePanel`)** : onglets par plateforme, **copie** en un clic (titre/description/hashtags), hook principal, et **versions courtes** liées au projet (chips des scènes retenues + durée estimée).

#### E. Navigation & routes ✅
- Onglets projet étendus : Storyboard · Assistant IA · Personnages · Bible · Timeline · Audio · Sous-titres · **B-roll** · **Miniatures** · **Réseaux** · Médias.
- **Fichiers clés** : `supabase/functions/content-studio/index.ts` (actions `generate_scene_video`, `poll_video`, `generate_image`, `broll_ideas`, `repurpose`), `src/lib/contentStudio.ts`, `src/pages/dashboard/apps/content-studio/components/{SceneCard,BrollPanel,ThumbnailsPanel,RepurposePanel}.tsx`, `src/pages/dashboard/apps/content-studio/project/page.tsx`.

- **Migration** : `ALTER TABLE content_scene_versions ADD COLUMN request_id/provider/error/media_kind/updated_at` ; `CREATE TABLE content_broll / content_thumbnails / content_repurpose` (+ RLS).
- **Note infrastructure** : la génération vidéo/image s'appuie désormais sur l'**API xAI Imagine** (clé `xai_api_key` de la table `zifek`, aucun nouveau secret requis). Le **montage final MP4** (assemblage de toutes les scènes en un fichier) reste hors périmètre pour l'instant — l'utilisateur assemble dans son éditeur externe à partir des `.mp4` téléchargés.

### Phase 103 : Zifek AI Content Studio — Assemblage final MP4, stockage durable des médias & voix off réelle (xAI TTS) ✅
- **Objectif** : assembler toutes les scènes en **une seule vidéo MP4 téléchargeable** (concaténation + sous-titres incrustés), rendre **durables** les fichiers générés par xAI (liens permanents au lieu d'URL temporaires), et brancher une **voix off réelle** (synthèse vocale) mémorisée comme piste audio du projet.

#### A. Stockage durable (fin des URL temporaires xAI) ✅
- **Moteur (edge `content-studio`)** : helper de **signature AWS V4 (SeaweedFS)** porté côté Deno + actions :
  - `persist_media` → télécharge l'URL temporaire (côté serveur, pas de CORS) puis **ré-héberge** sur le stockage Zifek → renvoie l'**URL permanente**.
  - `proxy_media` → renvoie les **octets bruts** d'un média (avec en-têtes CORS) pour l'assemblage navigateur.
- **UI** : après chaque génération, `SceneCard` **persiste automatiquement** la vidéo (lien permanent) ; bouton « Lien permanent » pour fixer un ancien lien. `BrollPanel` et `ThumbnailsPanel` persistent également leurs **images**.
- **Lib** : `persistMedia`, `fetchMediaBytes` (fetch direct + repli proxy), `uploadBlobToStorage`.

#### B. Voix off réelle — synthèse vocale xAI ✅
- **Moteur** : action `generate_voice` → `POST https://api.x.ai/v1/tts` (`text`, `voice_id` eve/ara/leo/rex/sal, `language`) → audio MP3 **stocké en permanence**.
- **UI (`AudioPanel`)** : bloc **« Voix off IA (xAI) »** — choix de la voix, génération **par scène** ou **en lot** ; chaque voix off devient une **piste audio `voiceover`** liée à sa scène (l'ancienne est remplacée).

#### C. Assemblage final MP4 (dans la timeline) ✅
- **Moteur d'assemblage** : `src/lib/videoAssembly.ts` via **FFmpeg.wasm** (`@ffmpeg/ffmpeg` 0.12.15 + `@ffmpeg/core` 0.12.10, chargés à la demande depuis CDN). Concatène les clips dans l'**ordre de la timeline** (repli : ordre des scènes), normalise résolution/fps, et **incruste les sous-titres** (repli sans sous-titres si le filtre n'est pas dispo). Aucun serveur vidéo requis.
- **UI (`FinalAssemblyPanel`)** : sélection de la piste de sous-titres, barre de progression, **aperçu**, **téléchargement du MP4**, **sauvegarde dans le projet** (upload stockage + `content_exports`) et **liste des exports**.
- **DB** : réutilise `content_exports` (project_id, format, resolution, url, status, options jsonb).
- **Intégration** : panneau placé en tête de l'onglet **Timeline** de la page projet.
- **Fichiers clés** : `src/lib/videoAssembly.ts`, `src/pages/dashboard/apps/content-studio/components/FinalAssemblyPanel.tsx`, `src/lib/contentStudio.ts`, `supabase/functions/content-studio/index.ts`, `package.json` (`@ffmpeg/ffmpeg`, `@ffmpeg/util`).

### Phase 104 : Content Studio — publication de l'export final dans le calendrier de contenu ✅
- **Objectif** : rattacher le **MP4 assemblé** (export final) à un **événement planifié par plateforme** dans le calendrier de contenu.

#### A. Base ✅
- **Colonnes ajoutées** à `content_calendar_events` : `export_id bigint`, `media_url text`, `media_kind text`, `thumbnail_url text` (non destructif).

#### B. Lib ✅
- `ContentCalendarEvent` enrichi ; `createCalendarEvent` accepte `export_id`, `media_url`, `media_kind`, `thumbnail_url`.

#### C. UI ✅
- **`FinalAssemblyPanel`** : après la sauvegarde de l'export, bouton **« Publier au calendrier »** (plateforme, date, statut, titre) ; icône de publication sur chaque export sauvegardé.
- **Calendrier de contenu** : badge **« Vidéo »** sur les événements rattachés à un média + bouton d'ouverture du média.
- **Fichiers clés** : `src/pages/dashboard/apps/content-studio/components/FinalAssemblyPanel.tsx`, `src/pages/dashboard/apps/content-studio/calendar/page.tsx`, `src/lib/contentStudio.ts`.

### Phase 105 : ZStudio — Studio créatif IA de Zifek (fondations) 🚧
- **Objectif** : poser **ZStudio**, le studio créatif IA du marchand (images, photos de mode, vidéos, publicités, publications, campagnes) à partir de ses produits/services. Les médias réels sont produits par **xAI Grok Imagine** (fonction `content-studio` réutilisée) ; le contenu éditorial (copies, hashtags, slogans, campagnes, storyboards, prompts) par une **nouvelle fonction `zstudio`**.

#### A. Base de données ✅
- `zstudio_projects` (owner_id, name, kind, status, style, aspect_ratio, language, source_type, source_ref, brief, branding jsonb, meta jsonb).
- `zstudio_creations` (owner_id, project_id, kind, media_kind, url, thumbnail_url, title, description, content jsonb, status, provider, favorite).
- `zstudio_generations` (historique : type, prompt, model, provider, output jsonb, status, credits).
- RLS activée + politiques permissives (alignées sur le reste du studio).

#### B. Moteur edge `zstudio` ✅
- Actions : `ad_copy` (légende courte/longue + CTA + par plateforme), `hashtags`, `slogan`, `campaign` (concept, slogan, caption, hashtags, CTA, storyboard, prompts image/vidéo, variantes), `sketch_prompt` (croquis → prompt photo mode en conservant le design), `garment_prompt` (photo de vêtement → mannequin), `lookbook_copy`.
- Fournisseurs IA : xAI → OpenRouter → OpenAI → Ollama (clé de la table `zifek`). Règle stricte : **ne jamais inventer** prix/promo/caractéristiques.

#### C. Couche app (`src/lib/zstudio.ts`) ✅
- CRUD projets / créations / historique + générations média (`generateZImage`, `startZVideo`/`pollZVideo`, `persistZMedia` via `content-studio`) + appels éditoriaux (via `zstudio`) + lecture produits (`product_items`) et services (`services`).

#### D. Interface ✅
- **Accueil** `/dashboard/zstudio` (`zstudio_home`) : 8 actions principales (image, croquis, vidéo, publicité, publication, produit, service, campagne), stats et créations récentes.
- **Wizard guidé** `/dashboard/zstudio/wizard` (mode guidé en 5 étapes : type → source → détails → style → format, puis génération + résultat) : génère images/vidéos réelles et textes, enregistre chaque création.
- **Mes créations** `/dashboard/zstudio/creations` (`zstudio_creations`) : filtres (images / vidéos / textes / publicités / campagnes / favoris), aperçu, copie, téléchargement, favori, suppression.
- **Entrée de menu** « ZStudio » dans `DashboardLayout` + routes.

#### E. Reste à faire (vagues suivantes ZStudio)
- Pages spécialisées mode : `zstudio_fashion`, `fashion_sketch_to_image`, `fashion_garment_to_model`, `zstudio_image_to_video`, `zstudio_ad_creator`, `zstudio_storyboard`, `zstudio_product`, `zstudio_creations` avancée.
- Try-on virtuel (spec 41), lookbook IA (spec 40), collections mode (spec 39), édition IA d'image (spec 44), variations (spec 45), assistant ZStudio AI (spec 51), QR code produit (spec 35), intégration calendrier de publication (spec 54), réutilisation des générations (spec 56), coût/crédits IA (spec 57).
- **Fichiers clés** : `supabase/functions/zstudio/index.ts`, `src/lib/zstudio.ts`, `src/pages/dashboard/apps/zstudio/{page.tsx,wizard/page.tsx,creations/page.tsx}`, `src/router/config.tsx`, `src/components/feature/DashboardLayout.tsx`.

### Phase 106 : ZStudio — tuiles Outils avancés, presets rapides & historique des générations ✅
- **Objectif** : exposer les studios spécialisés en accès direct depuis l'accueil, offrir des **presets de démarrage rapide** (spec 67) dans le wizard, et afficher l'**historique des générations** avec réutilisation (spec 56).

#### A. Accueil ZStudio — tuiles « Outils avancés » ✅
- Nouvelle section sur `/dashboard/zstudio` : 4 tuiles d'accès direct → **Essayage virtuel** (try-on), **Lookbook IA**, **Édition IA**, **QR produit**.
- Libellés et descriptions courtes par outil ; bouton **Historique** ajouté à l'en-tête.

#### B. Wizard — presets rapides (spec 67) ✅
- Bandeau **« Démarrage rapide »** en tête du wizard avec 3 presets qui configurent l'état en un clic : **Photo produit pro** (image 1:1, source produit, éclairage studio), **Before / After** (image 1:1, note de transformation avant/après injectée dans le prompt), **Reel vertical** (vidéo 9:16).
- Le wizard lit aussi les paramètres d'URL `preset`, `subject` et `brief` (réutilisation / pré-remplissage).

#### C. Historique des générations & réutilisation (spec 56) ✅
- Nouvelle page `/dashboard/zstudio/history` + entrée de nav **Historique** : liste des générations (`zstudio_generations`) avec type, fournisseur, statut, date, aperçu média et prompt.
- Bouton **« Réutiliser »** → renvoie vers le wizard pré-rempli (type + sujet + brief issus de la génération) pour relancer une création.
- **Fichiers clés** : `src/pages/dashboard/apps/zstudio/page.tsx`, `src/pages/dashboard/apps/zstudio/wizard/page.tsx`, `src/pages/dashboard/apps/zstudio/history/page.tsx`, `src/pages/dashboard/apps/zstudio/components/ZStudioNav.tsx`, `src/router/config.tsx`.

### Phase 107 : Correctifs — page projet stable, Content Studio & ZStudio installables, limite image 6 Mo, historique branché ✅
- **Objectif** : corriger l'instabilité de la page projet Content Studio, soumettre Content Studio et ZStudio au système AppStore, relever la limite d'image à 6 Mo, brancher l'historique sur Try-on / Lookbook / Édition IA et enrichir l'accueil ZStudio.

#### A. Page projet Content Studio — fin du clignotement ✅
- **Cause** : la fonction de génération capturait l'état `project` dans ses dépendances → chaque mise à jour du projet recréait la fonction de chargement, qui relançait un `useEffect` en boucle (la page affichait puis masquait tout).
- **Correctif** : le projet est désormais lu via une **référence stable** (`projectRef`) ; les dépendances de chargement deviennent stables → le chargement ne s'exécute qu'au montage / changement d'id.
- **Fichier clé** : `src/pages/dashboard/apps/content-studio/project/page.tsx`.

#### B. Content Studio & ZStudio — applications installables ✅
- **Retirés** de la navigation de base toujours-visible (`BASE_NAV_ITEMS`) et **enregistrés** dans `INSTALLABLE_APPS` (`nompage` : `content-studio`, `zstudio`) → ils n'apparaissent plus que via le système AppStore (installation + épinglage), comme les autres apps.
- **Ajoutés au catalogue `appstore`** (gratuits, actifs) → installables/activables/désactivables depuis `/dashboard/appstore`.
- **Fichiers clés** : `src/components/feature/DashboardLayout.tsx`, table `appstore` (lignes id 134 & 135).

#### C. Limite d'image portée à 6 Mo ✅
- `MAX_IMAGE_BYTES` passe de 1 Mo à **6 Mo** (`useUpload`) ; libellés alignés (« 6 Mo ») dans l'erreur, `MEDIA_LIMITS.image.label` et l'indice du sélecteur d'image (`ZImagePicker`). Les vidéos restent à 15 Mo.
- **Fichiers clés** : `src/hooks/useUpload.ts`, `src/pages/dashboard/apps/zstudio/components/ZImagePicker.tsx`.

#### D. Historique branché sur Try-on / Lookbook / Édition IA ✅
- Les types `tryon`, `edit_image`, `lookbook` sont reconnus dans l'historique (métadonnées de type ajoutées) ; le bouton **« Réutiliser »** rouvre désormais le **studio spécialisé** correspondant (Try-on / Édition IA / Lookbook) au lieu du wizard générique.
- **Fichier clé** : `src/pages/dashboard/apps/zstudio/history/page.tsx`.

#### E. Accueil ZStudio — presets en accès direct & dernières générations ✅
- Section **« Démarrage rapide »** ajoutée sur `/dashboard/zstudio` : **Photo produit pro**, **Before / After**, **Reel vertical** → lancement en un clic vers le wizard pré-configuré (`?preset=…`).
- Bloc compact **« Dernières générations »** (4 dernières, `zstudio_generations`) avec bouton **« Relancer »** qui rouvre le studio adapté (try-on / édition / lookbook) ou le wizard pré-rempli.
- **Fichier clé** : `src/pages/dashboard/apps/zstudio/page.tsx`.

### Phase 108 : Content Studio (fix 504 + progression), aperçu modale, Dupliquer, mini-panneaux & drag & drop ✅
- **Objectif** : corriger l'erreur « Edge Function returned a non-2xx status code » à la génération/regénération, offrir une vraie barre de progression, afficher les aperçus en modale, ajouter « Dupliquer », des mini-panneaux de générations et le glisser-déposer d'image.

#### A. Content Studio — fin du délai dépassé (504) ✅
- **Cause confirmée par les logs réseau** : la fonction edge enchaînait **deux appels IA** (script puis découpage en scènes) dans une seule requête → dépassement du délai passerelle (~60 s) → réponse **504 « upstream server is timing out »** → message générique « non-2xx ».
- **Correctif** : nouvelle action edge **`generate_scenes`** (découpage seul, à partir d'un script déjà généré) + **budgets de tokens réduits**. Le client orchestre désormais **deux appels courts** via `generateScript` puis `generateScenes` (`src/lib/contentStudio.ts`). Le script est **enregistré immédiatement** après l'étape 1 (rien n'est perdu si l'étape 2 échoue).
- **Fichiers clés** : `supabase/functions/content-studio/index.ts`, `src/lib/contentStudio.ts`, `src/pages/dashboard/apps/content-studio/project/page.tsx`.

#### B. Barre de progression « veuillez patienter » ✅
- La page projet affiche une **barre de progression animée** (pourcentage + étapes Compréhension → Script → Découpage → Prêt) avec le texte **« veuillez patienter »** jusqu'à la fin de la génération.

#### C. « Mes créations » — aperçu en modale ✅
- Le bouton **« Ouvrir »** (qui lançait le lien SeaweedFS dans un nouvel onglet) est remplacé par un bouton **« Aperçu »** ouvrant une **grande modale sur la même page** (image/vidéo en grand + bouton de téléchargement).
- **Fichier clé** : `src/pages/dashboard/apps/zstudio/creations/page.tsx`.

#### D. Bouton « Dupliquer » sur l'historique ✅
- Chaque génération de l'historique dispose d'un bouton **« Dupliquer »** : il **clone le projet** associé (copie indépendante) puis ouvre le **wizard pré-rempli** avec la même consigne — relancer à l'identique sans repasser par le formulaire.
- **Fichiers clés** : `src/pages/dashboard/apps/zstudio/history/page.tsx`, `src/lib/zstudio.ts` (`duplicateZProject`, `zGenerationReusePath`, `zGenerationWizardPath`).

#### E. Mini-panneau « dernières générations » dans les studios ✅
- Nouveau composant réutilisable **`ZRecentGenerations`** intégré à **Try-on**, **Lookbook** et **Édition IA** : les 4 dernières générations s'affichent, un clic relance le studio adapté.
- **Fichiers clés** : `src/pages/dashboard/apps/zstudio/components/ZRecentGenerations.tsx`, pages `tryon`, `lookbook`, `edit`.

#### F. Glisser-déposer d'image dans le sélecteur ZStudio ✅
- `ZImagePicker` accepte désormais le **drag & drop** directement sur la vignette et dans la modale de téléversement (retour visuel pendant le survol), en plus du bouton « Choisir un fichier ».
- **Fichier clé** : `src/pages/dashboard/apps/zstudio/components/ZImagePicker.tsx`.

### Phase 109 : Espace client (/mon-compte) — transfert de solde par identifiant, images de secours & chat IA discipliné ✅
- **Objectif** : fiabiliser l'espace client : transfert de solde magasin à un destinataire saisi à la main (plus de liste pré-proposée), commerces toujours illustrés (image par défaut), chat IA qui n'affiche plus tous les commerces sans qu'on le demande (et qui demande la ville), logos de secours dans les fiches produit/boutique, et fiche boutique affichant produits **et** services.

#### A. Transfert de solde magasin — destinataire saisi à la main ✅
- Le modal **« Transférer mon solde magasin »** ne propose plus une liste déroulante de tous les clients (aucun destinataire pré-sélectionné). L'utilisateur **saisit l'email ou le nom d'utilisateur** du destinataire.
- Nouvelle fonction **`findMerchantStoreRecipient(merchantId, query, excludeCustomerId)`** (`src/lib/storeBalance.ts`) : résout le client destinataire depuis `credit_customers` (colonnes `username` / `email` / `full_name`), **strictement limité aux clients de ce commerçant**. Résolution différée (debounce 450 ms) avec confirmation visuelle « Destinataire trouvé : … » ou message d'erreur si introuvable.
- Le bouton **Transférer** reste désactivé tant qu'aucun destinataire valide n'est résolu.
- **Fichiers clés** : `src/lib/storeBalance.ts` (`findMerchantStoreRecipient`), `src/pages/client/dashboard/components/StoreBalancesTab.tsx`.

#### B. Images de secours (commerces sans logo) ✅
- Nouveau module **`src/lib/defaultImages.ts`** : `DEFAULT_STORE_LOGO`, `DEFAULT_STORE_COVER` (visuels Zifek génériques) et `storeLogoOr(url)`.
- **Mes soldes magasin** : chaque commerce affiche l'image du marchand si elle existe, sinon le **logo par défaut** ; `onError` bascule aussi sur le logo par défaut si l'URL ne charge pas (plus d'initiale grise).
- **Fiches produit & boutique du chat** (`ClientChatTab`, `MerchantCardModal`) : le logo de la boutique utilise le même mécanisme de secours.
- **Fichiers clés** : `src/lib/defaultImages.ts`, `StoreBalancesTab.tsx`, `ClientChatTab.tsx`, `MerchantCardModal.tsx`.

#### C. Chat IA — ne plus lister les commerces spontanément + demander la ville ✅
- **Cause** : `runGeneralSearch` (utilisé pour l'intention `general` et en filet de sécurité) incluait `searchBoutiques` → l'assistant terminait souvent sa réponse en déversant la liste de tous les commerces.
- **Correctif (edge function `zifek-client-chat`)** :
  - `runGeneralSearch` **n'inclut plus les boutiques** — l'assistant n'affiche plus de commerces de sa propre initiative.
  - Intention **`search_boutiques` sans ville** → l'assistant **demande la ville** (aucun résultat affiché) ; il ne liste les boutiques qu'après que la ville a été précisée. Le filet de sécurité général est désactivé dans ce cas (`awaitingCity`).
  - **System prompt renforcé** : interdiction d'afficher spontanément une liste de boutiques, et obligation de demander la ville avant de lister des commerces.
- **Fichiers clés** : `supabase/functions/zifek-client-chat/index.ts` (redéployée).

#### D. Fiche boutique — produits ET services ✅
- La requête des services de la fiche commerce (`MerchantCardModal`) filtrait uniquement sur `idvendeur`. Elle accepte désormais **`owner` OU `idvendeur`** (`or(owner.eq.X,idvendeur.eq.X)`), avec une limite augmentée — les **services** du commerce remontent donc correctement aux côtés des **produits** (onglets Produits / Services / Réserver).
- **Fichier clé** : `src/pages/client/dashboard/components/MerchantCardModal.tsx`.

### Phase 110 : Chat (panier réel), Mon Dressing en carrousels, Content Studio résilient & PWA de mise à jour ✅
- **Objectif** : rendre l'ajout au panier demandé à l'IA **réellement effectif**, afficher le dressing en **carrousels centrés par partie**, fiabiliser la génération Content Studio (fin de l'erreur « non-2xx »), et moderniser le PWA (Android + iPhone) avec une **invite de mise à jour**.

#### A. Chat IA — l'ajout au panier est réellement exécuté ✅
- **Cause** : l'IA répondait « produit ajouté à votre panier » alors qu'elle n'affichait qu'une fiche — le panier restait vide, et « passe ma commande » répondait ensuite « panier vide ».
- **Correctif (`ClientChatTab`)** : nouveau détecteur d'intention `isAddToCartRequest` (« mets/ajoute … dans mon panier »). Quand il est détecté et que des produits sont trouvés, le site **ajoute réellement** le produit le plus pertinent au panier (`addProductToCart`) et confirme, au lieu de laisser l'IA prétendre l'avoir fait.
- **System prompt (`zifek-client-chat`)** : interdiction explicite de dire « je l'ai ajouté au panier » (le site gère le panier) → plus de fausse confirmation.
- **Fichiers clés** : `src/pages/client/dashboard/components/ClientChatTab.tsx`, `supabase/functions/zifek-client-chat/index.ts` (redéployée).

#### B. Mon Dressing — carrousels centrés par partie ✅
- **Cause** : tous les vêtements étaient affichés côte à côte dans une grille dense.
- Nouveau composant réutilisable **`ClosetCarousel`** : **une image par carte**, la carte **centrée**, avec **flèches gauche/droite** (+ points) pour parcourir les autres vêtements de la partie. Une carte ouverte au clic (édition) + actions modifier/supprimer au survol.
- `ClosetTab` affiche désormais **un carrousel par partie** (Haut, Milieu, Bas, puis Chapeaux, Accessoires) : au centre, **un vêtement par partie** (un haut, un milieu, un bas). Le filtre par catégorie restreint l'affichage à la partie choisie.
- **Fichiers clés** : `src/pages/client/dashboard/components/ClosetCarousel.tsx` (nouveau), `src/pages/client/dashboard/components/ClosetTab.tsx`.

#### C. Content Studio — génération résiliente (fin du « non-2xx ») ✅
- **Cause** : `callAi` n'utilisait qu'un **seul** fournisseur ; s'il échouait (clé/modèle/quota), la fonction renvoyait un **500** → « Edge Function returned a non-2xx status code » (message opaque, vraie cause cachée).
- **Correctifs (edge function `content-studio`)** :
  - `resolveProviders` renvoie **tous** les moteurs configurés (xAI → OpenRouter → OpenAI → Ollama) et `callAi` fait un **repli automatique** : la génération aboutit dès qu'un moteur répond.
  - Le catch final renvoie désormais un **HTTP 200** avec `{ error, message }` → le client affiche la **vraie cause** (« AI xAI error 401 », etc.) au lieu de l'erreur opaque.
- **Fichiers clés** : `supabase/functions/content-studio/index.ts` (redéployée).

#### D. PWA — nouvelle version + invite « Mettre à jour l'application » ✅
- **Service worker** (`public/sw.js`) : version **`zifek-pwa-v3`**, et **activation différée** (plus de `skipWaiting` automatique) → une nouvelle version reste « en attente » pour être proposée au lieu d'écraser la page.
- **`src/lib/pwa.ts`** : `onUpdateAvailable` (abonnement à la disponibilité d'une mise à jour) + `applyPwaUpdate` (envoie `SKIP_WAITING` puis recharge ; repli simple reload sur iPhone).
- **`PwaProvider`** : **bannière « Mise à jour disponible »** avec bouton **« Mettre à jour »** (et « Plus tard »). Détection via `updatefound`, revérification au retour sur l'onglet et toutes les 30 min.
- **Manifeste** (`public/manifest.webmanifest`) : `id` stable + `display_override` (`standalone`, `minimal-ui`) pour un meilleur comportement à l'installation Android/iPhone.
- **Fichiers clés** : `public/sw.js`, `src/lib/pwa.ts`, `src/components/feature/PwaProvider.tsx`, `public/manifest.webmanifest`.

### Phase 111 : Dressing (compteur + ajout rapide par partie), moteur IA visible dans Content Studio & « Forcer la mise à jour » ✅
- **Objectif** : enrichir chaque carrousel du dressing (compteur de pièces + ajout rapide dans la bonne partie), afficher en toute transparence le **moteur IA réellement utilisé** par Content Studio, et offrir un bouton **« Forcer la mise à jour »** dans les Paramètres.

#### A. Mon Dressing — compteur de pièces + ajout rapide par partie ✅
- **`ClosetCarousel`** : badge **« N pièce(s) »** mis en avant dans l'en-tête + bouton **« + »** d'ajout rapide qui ouvre le formulaire **pré-rempli sur la partie du carrousel** (Haut / Milieu / Bas / Chapeaux / Accessoires). Le bouton est aussi disponible dans l'état vide.
- **`ClosetTab`** : nouveau helper `openAddForm(category?)` (réutilisé par le bouton d'en-tête, l'état vide et les ajouts rapides).
- **Fichiers clés** : `src/pages/client/dashboard/components/ClosetCarousel.tsx`, `src/pages/client/dashboard/components/ClosetTab.tsx`.

#### B. Content Studio — transparence du moteur IA ✅
- **Colonne ajoutée** à `content_projects` : `ai_provider` (nom du moteur ayant produit le script — diagnostic).
- **`contentStudio.ts`** : `ai_provider` ajouté au type `ContentProject` + helper `aiProviderMeta()` (libellé / icône / couleur pour xAI Grok, OpenRouter, OpenAI, Ollama, repli générique).
- **Page projet** : le provider renvoyé par `generateScript` est **mémorisé** (`updateProject({ ai_provider })`), puis affiché en **badge dans l'en-tête** et en ligne **« Moteur IA utilisé »** dans la carte Estimation.
- **Fichiers clés** : `src/lib/contentStudio.ts`, `src/pages/dashboard/apps/content-studio/project/page.tsx`.

#### C. Paramètres — bouton « Forcer la mise à jour » ✅
- Nouvelle carte dans **Paramètres → Réparer** (`MaintenanceSettings`) : bouton **« Forcer la mise à jour »** qui **vide le cache** (`repairAppCache`), récupère la dernière version publiée (service worker) et **recharge la page**. Indicateurs « Service worker actif/indisponible » et « Application installée ».
- **Fichiers clés** : `src/pages/dashboard/settings/components/MaintenanceSettings.tsx` (réutilise `repairAppCache` / `hardReload` de `src/lib/pwa.ts`).

### Phase 112 : Espace client — Tableau de bord principal, Chat IA plein écran, devises vendeur & localisation du profil ✅
- **Objectif** : faire du **Tableau de bord** la page d'atterrissage de `/mon-compte` (résumé d'activité + accès rapides), transformer le Chat IA en un vrai espace conversationnel plein écran (façon ChatGPT/Claude/Grok), afficher les prix dans la **monnaie du vendeur** avec conversion réelle, et laisser le client définir **Pays/Ville** pour que l'IA réponde localement.

#### A. Tableau de bord comme page principale ✅
- L'onglet **Tableau de bord** (`overview`) est **le premier de la section Compte** (mobile + desktop) et reste l'onglet **par défaut** à l'arrivée sur `/mon-compte`.
- **`OverviewTab`** enrichi : salutation, 4 statistiques cliquables (commandes, total dépensé, formations, téléchargements) + une grille **« Accès rapide »** (Commandes, Soldes magasin, Messages, Mes fichiers, Mon Dressing, Assistant IA) qui mène directement à l'onglet concerné.
- **Fichiers clés** : `src/pages/client/dashboard/page.tsx`, `src/pages/client/dashboard/components/OverviewTab.tsx`.

#### B. Chat IA — plein écran, épuré ✅
- Retrait du bloc d'en-tête (« Assistant IA ZIFEK » + phrase « Connecté à toute la base… ») : le chat **occupe tout l'espace** disponible.
- Mise en page responsive type plateforme de chat : barre mince (sélecteur de devise uniquement), zone de messages extensible, récap panier, sélecteur de commande et saisie ancrés en bas. Hauteur calée sur l'écran (`h-[calc(100vh-4rem)]`), messages scrollables.
- **Fichiers clés** : `src/pages/client/dashboard/components/ClientChatTab.tsx`, `src/pages/client/dashboard/page.tsx`.

#### C. Prix en monnaie du vendeur + conversion réelle ✅
- Helper `productCurrency()` : devise de référence = **produit → commerce (vendeur) → compte client** (jamais inventée). La devise du marchand (`monaie`) est désormais **renvoyée par la fonction edge** dans `boutique.currency`.
- Par défaut les prix s'affichent dans la **monnaie du vendeur** ; si le client choisit une devise, la conversion utilise les **taux de change en direct** (`open.er-api.com`) avec le montant d'origine en second.
- **Fichiers clés** : `src/lib/chatResult.ts` (`ChatBoutique.currency`), `supabase/functions/zifek-client-chat/index.ts` (monaie exposée), `src/pages/client/dashboard/components/ClientChatTab.tsx`.

#### D. Localisation du profil & IA contextuelle ✅
- Nouveau composant **`ProfileLocationCard`** dans l'onglet Profil : sélection **Pays** puis **Ville** (référentiel `pays`/`ville`), enregistrée sur le compte (`users.Pays`/`users.Ville`) via `updateUser`.
- Le chat **transmet ville + pays** à la fonction edge ; si la requête ne précise aucune ville, l'IA **utilise la ville du profil** pour contextualiser sa réponse (`location = location || userCity`). Si rien n'est renseigné, l'IA répond quand même.
- **Fichiers clés** : `src/pages/client/dashboard/components/ProfileLocationCard.tsx`, `src/lib/geo.ts`, `src/pages/client/dashboard/page.tsx`, `supabase/functions/zifek-client-chat/index.ts`.

#### E. Chat IA plus rapide & assistant avancé ✅
- **Prompt enrichi** (assistant avancé polyvalent : conseils, comparaison, suivi de commande, jamais de prix inventé) et **contexte de localisation** injecté dynamiquement.
- **Timeout de 15 s** sur l'appel IA (`AbortController`) → repli mots-clés rapide au lieu d'attendre indéfiniment.
- **Fichiers clés** : `supabase/functions/zifek-client-chat/index.ts`.

#### F. PWA — « Forcer la mise à jour » dans la bannière ✅
- Bouton **« Forcer la mise à jour »** ajouté directement dans la **bannière de mise à jour** (`PwaProvider`) : vide le cache (`repairAppCache`) et recharge l'application, sans passer par les Paramètres.
- **Fichiers clés** : `src/components/feature/PwaProvider.tsx`.

### Phase 113 : Espace client — soldes magasin au tableau de bord, badge localisation du chat, devise vendeur dans la fiche/panier, panier piloté depuis la nav & menu repliable ✅
- **Objectif** : enrichir le résumé du compte, lever toute ambiguïté de prix, rendre le panier accessible partout dans le compte (chat IA + barre de navigation), permettre de modifier la ville/pays sans quitter le chat, et libérer de l'espace grâce à un menu latéral repliable.

#### A. Tableau de bord — bloc « Mes soldes magasin » ✅
- Nouveau bloc sur `OverviewTab` listant les **soldes magasin par commerce** (`listClientStoreAccounts`), avec logo, nom du commerce, mention « utilisable chez ce commerce uniquement », solde, badge/état vide et lien « Voir tout » vers l'onglet Soldes magasin.
- **Fichiers clés** : `src/pages/client/dashboard/components/OverviewTab.tsx`, `src/lib/storeBalance.ts`.

#### B. Chat IA — badge ville/pays cliquable ✅
- Nouveau composant **`ChatLocationBadge`** en haut du chat : affiche *ville, pays* du profil et ouvre une modale (pays → ville) pour les modifier **à la volée**, sans quitter la conversation (enregistrement sur `users.Pays`/`users.Ville` + `updateUser`).
- **Fichiers clés** : `src/pages/client/dashboard/components/ChatLocationBadge.tsx`, `src/pages/client/dashboard/components/ClientChatTab.tsx`.

#### C. Devise du vendeur visible (fiche commerce & panier) ✅
- La **fiche commerce** (`MerchantCardModal`) charge `users.monaie` et affiche un badge « Prix en {devise} » ; la devise du vendeur sert de repli de prix pour les produits et services (plus de « MAD » codé en dur sur les services).
- Le **récap panier du chat** affiche le total avec le code devise explicite (`moneyIn`) et la mention « devise du vendeur ».
- **Fichiers clés** : `src/pages/client/dashboard/components/MerchantCardModal.tsx`, `src/pages/client/dashboard/components/ClientChatTab.tsx`.

#### D. Panier piloté depuis le chat ET la barre de navigation ✅
- **Demande IA** : nouvelle intention `isShowCartRequest` (« affiche mon panier », « montre-moi mon panier »…) → le chat affiche le contenu du panier (ou signale qu'il est vide), distinct de l'ajout au panier (`isAddToCartRequest`).
- **Icône panier dans la barre de navigation** (`ClientDashboardNavbar`) avec compteur ; un clic bascule sur le Chat IA et ouvre le panier via un **signal** (`openCartSignal`), toujours **à l'intérieur du compte**.
- **Fichiers clés** : `src/pages/client/dashboard/components/{ClientChatTab,ClientDashboardNavbar}.tsx`, `src/pages/client/dashboard/page.tsx`.

#### E. Menu latéral repliable ✅
- La barre latérale desktop est extraite dans **`ClientSidebar`** et devient **repliable/dépliable** (`w-64` ↔ `w-[76px]`) : icônes seules + infobulles quand repliée, libellés/agendas masqués, transition fluide. Libère de l'espace pour le contenu.
- **Fichiers clés** : `src/pages/client/dashboard/components/ClientSidebar.tsx`, `src/pages/client/dashboard/page.tsx`.

### Phase 114 : Espace client — favoris d'un clic, réservation par l'IA, menu toujours visible & tableau de bord lisible ✅
- **Objectif** : pouvoir enregistrer un résultat du chat IA en favori d'un seul clic (avec un onglet dédié), rendre le menu latéral toujours accessible quelle que soit la position de défilement, faire que l'assistant IA puisse **réellement réserver** un rendez-vous (ZCalendar) et afficher les rendez-vous du client, élargir la détection de passage de commande, et corriger la troncature des « Accès rapide ».

#### A. Favoris d'un clic depuis le chat IA + onglet « Mes favoris » ✅
- Bouton **cœur** sur chaque carte résultat du chat et dans la fiche détaillée → enregistre/retire le favori (`core_favorites`) sans quitter la conversation. Métadonnées stockées : image, ville, prix, devise, commerce, type.
- Nouveau hook partagé **`useFavorites`** (`listFavorites` / `toggleFavorite` / `deleteFavorite`) et nouvel onglet **« Mes favoris »** dans `/mon-compte` (ouverture depuis le menu latéral, le menu mobile, les « Accès rapide ») : liste filtrable par type (produits / services / commerces), retrait en un clic, état vide pédagogique.
- **Fichiers clés** : `src/hooks/useFavorites.ts`, `src/pages/client/dashboard/components/FavoritesTab.tsx`, `src/pages/client/dashboard/components/ClientChatTab.tsx`, `src/pages/client/dashboard/components/{ClientSidebar,OverviewTab}.tsx`, `src/pages/client/dashboard/page.tsx`.

#### B. Menu latéral toujours accessible (sticky + calque) ✅
- La barre latérale desktop devient **collante** (`lg:sticky lg:top-16`, hauteur `calc(100vh-4rem)`) → elle reste visible en haut de l'écran même après avoir défilé jusqu'en bas ; plus besoin de remonter la page pour replier/déplier le menu.
- Le **menu mobile** est désormais un **calque fixe** (sous la barre de navigation, `fixed top-14`, scroll interne) qui s'affiche **au-dessus du contenu**, quelle que soit la position de défilement.
- **Fichiers clés** : `src/pages/client/dashboard/components/ClientSidebar.tsx`, `src/pages/client/dashboard/page.tsx`.

#### C. Chat IA — réservation de rendez-vous (ZCalendar) & affichage des RDV ✅
- Nouvelle librairie **`chatBooking.ts`** : détection d'intention (`isBookingRequest`, `isAppointmentsRequest`), analyse du créneau demandé (`parseRequestedWhen` : jour de la semaine, « demain », « aujourd'hui », heure « 17h30 »), chargement du calendrier ZCalendar d'un service (disponibilités globales + par service, pauses, congés, RDV existants), et réservation (`attemptBookingAcross`).
- **Réservation réelle** : « peux-tu me réserver un bon dentiste à Fès mardi à 17h30 » → l'IA cherche les prestataires réservables, vérifie le calendrier ZCalendar, **réserve le créneau exact** s'il est libre, sinon propose les créneaux les plus proches (même jour) puis les prochaines disponibilités. Notification best-effort au marchand (`send-booking-notification`).
- **Affichage des rendez-vous** : « j'ai quel rendez-vous prévu ? » / « mes RDV » → liste des rendez-vous à venir du client (identifié par email/téléphone), avec date lisible, service, commerce et ville.
- **Backend** : comparaison de ville **insensible aux accents** dans `zifek-client-chat` (normLoc) → « fes » trouve « Fès » (fonction redéployée).
- **Fichiers clés** : `src/lib/chatBooking.ts`, `src/pages/client/dashboard/components/ClientChatTab.tsx`, `supabase/functions/zifek-client-chat/index.ts`.

#### D. Passage de commande élargi ✅
- La détection de commande accepte désormais davantage de formulations : « lancer la commande », « passer commande », « finaliser ma commande », « valider le panier », « envoyer la commande », « effectuer la commande »… (verbe + commande/panier, article facultatif).
- **Fichier clé** : `src/pages/client/dashboard/components/ClientChatTab.tsx`.

#### E. Tableau de bord — « Accès rapide » lisible ✅
- Correction de la **troncature** des titres/descriptions : passage en `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`, libellés sur plusieurs lignes (`leading-tight`, plus de `truncate`), bloc texte en `flex-1` → plus de texte coupé. Ajout du raccourci **« Mes favoris »**.
- **Fichier clé** : `src/pages/client/dashboard/components/OverviewTab.tsx`.

### Phase 115 : Favoris sur les fiches publiques + annulation / déplacement de rendez-vous par l'IA ✅
- **Objectif** : pouvoir mettre en favori un produit ou un service directement depuis sa **fiche publique** (pas seulement depuis le chat), et permettre à l'assistant IA d'**annuler** ou de **déplacer** un rendez-vous du client (avec vérification du calendrier ZCalendar).

#### A. Bouton cœur sur les fiches publiques ✅
- Nouveau composant réutilisable **`FavoriteButton`** (`src/components/feature/FavoriteButton.tsx`) : un clic enregistre/retire le favori du client connecté (`core_favorites`) ; si le visiteur n'est pas connecté, redirection vers `/login-client`. État visuel « Favori / Enregistré » (cœur plein rouge).
- Intégré **à côté du titre** sur la **fiche produit** (`/product/:id`) et la **fiche service** (`/service/:id`), avec métadonnées (image, ville, prix, devise).
- **Fichiers clés** : `src/components/feature/FavoriteButton.tsx`, `src/pages/public/DetailProduitPage.tsx`, `src/pages/public/DetailServicePage.tsx`.

#### B. Chat IA — annulation d'un rendez-vous ✅
- Nouvelles détections dans `chatBooking.ts` : `isCancelAppointmentRequest` (« annule mon RDV de mardi », « supprime mon rendez-vous »).
- Le chat retrouve le rendez-vous à venir du client (par jour/heure cités via `matchAppointments`), l'annule (`cancelClientAppointment` → statut `cancelled`) et confirme. Si plusieurs RDV correspondent, demande de préciser le jour/heure ; si aucun, liste les RDV à venir.

#### C. Chat IA — déplacement d'un rendez-vous ✅
- `isRescheduleAppointmentRequest` (« déplace mon RDV à jeudi 15h », « reporte mon rendez-vous ») + analyse `parseReschedule` (partie avant/après le mot de transition « à / au / vers / pour » → RDV source vs créneau cible).
- Le chat **vérifie le calendrier ZCalendar** du prestataire (`rescheduleClientAppointment`) : dispos, pauses, congés, créneaux occupés (en excluant le RDV déplacé), puis déplace la date/heure. Si le créneau est pris, propose les créneaux les plus proches ; si le commerce est fermé, invite à choisir un autre jour.
- Suggestions rapides ajoutées au chat (« J'ai quel rendez-vous prévu ? », « Déplace mon rendez-vous »).
- **Fichiers clés** : `src/lib/chatBooking.ts`, `src/pages/client/dashboard/components/ClientChatTab.tsx`.

### Phase 116 : Sécurité anti-clic RDV, notification marchand & badge « déjà en favori » public ✅
- **Objectif** : éviter les clics malheureux sur l'annulation/déplacement d'un rendez-vous, **notifier automatiquement le commerce** à chaque changement de RDV, et afficher un badge « déjà en favori » directement dans les **listes publiques** de produits et services.

#### A. Confirmation avant annulation / déplacement ✅
- Le chat n'exécute plus l'action immédiatement : il affiche un message « Vous êtes sur le point d'ANNULER / de DÉPLACER … Confirmez-vous ? » et ouvre un **panneau de confirmation** au-dessus de la zone de saisie.
- Deux boutons : **« Non, revenir »** (annule la demande) et **« Oui, confirmer »** (exécute l'action). Nouvel état `pendingAction` (`kind: 'cancel' | 'reschedule'`) ; tout nouveau message annule la confirmation en attente.
- L'exécution réelle est déportée dans `confirmPendingAction` (annulation ou déplacement + messages de résultat cohérents : succès, créneau pris + alternatives, commerce fermé, aucun créneau).
- **Fichiers clés** : `src/pages/client/dashboard/components/ClientChatTab.tsx`.

#### B. Notification automatique du commerce à l'annulation / déplacement ✅
- Nouveau helper best-effort `notifyMerchantAppointmentChange` dans `chatBooking.ts` : retrouve le propriétaire du service (`booking_services.owner`), puis
  1. dépose une **notification dans la cloche du marchand** (`notifications`, type `booking`) via `pushNotification` ;
  2. envoie un **e-mail de courtoisie** au marchand via l'Edge Function `send-booking-notification` (`type: cancelled_booking` / `rescheduled_booking`, ancien créneau inclus).
- `cancelClientAppointment(appointment)` et `rescheduleClientAppointment(...)` appellent désormais ce helper (jamais bloquant : l'action métier reste valide même si la notification échoue).
- **Fichiers clés** : `src/lib/chatBooking.ts`, `src/lib/notifications.ts`.

#### C. Badge « déjà en favori » dans les listes publiques ✅
- Nouveau composant léger **`FavoriteBadge`** (`src/components/feature/FavoriteBadge.tsx`) : pastille cœ­ur qui affiche « En favori » (rouge) quand l'élément est enregistré, cœur vide sinon. Purement visuel et **sans requête propre** (l'état vient du parent) → utilisable sur des dizaines de cartes sans multiplier les lectures.
- Affiché **en haut à droite** de chaque carte de la **liste des produits** (`/products`) et de la **liste des services** (`/services`).
- Chaque page charge un seul `useFavorites()` au niveau page et bascule le favori (`entityType` `product` / `service`) ; un visiteur **non connecté** est redirigé vers `/login-client`.
- **Fichiers clés** : `src/components/feature/FavoriteBadge.tsx`, `src/pages/public/ProduitsPage.tsx`, `src/pages/public/ServicesPage.tsx`.

### Phase 117 : Installation app visible, notifications PWA internes (badge + push) & OneSignal ✅
- **Objectif** : rendre l'installation de l'app visible dans les deux espaces, doter le PWA d'un **système de notifications interne** (sans dépendre d'un prestataire), afficher le **nombre de notifications sur l'icône** de l'app, et ajouter une **intégration OneSignal** pilotable depuis le SuperAdmin.

#### A. Bouton « Installer l'application » visible ✅
- Nouveau composant réutilisable **`InstallAppCard`** affiché dans l'**espace client** (`/mon-compte`, onglet Tableau de bord) et sur la **page d'accueil du dashboard commerce** (`/dashboard`).
- Affiche l'état (installée / à installer), un bouton **Installer maintenant** (prompt natif `beforeinstallprompt`), la **procédure iPhone** en modale, et l'état des notifications + appareil enregistré.

#### B. Système de notifications PWA interne ✅
- **Nouvelle table `push_devices`** : `user_id`, `device_code` (UNIQUE), `browser_id`, `platform`, `user_agent`, `account_type`, `notifications_enabled`, `badge_count`, `last_seen` + RLS.
- **Code unique de l'appareil** = `user_id:browser_id` (l'`browser_id` est une empreinte stable conservée dans le localStorage). Il est **inséré en base au clic sur Installer / à la procédure iPhone / à l'activation des notifications** (`registerPushDevice`, `src/lib/pushDevices.ts`).
- **Le PWA interroge régulièrement les nouvelles notifications** liées à l'utilisateur (`notifications` où `user_id` = compte), les affiche en **notification système** (façon WhatsApp, via le service worker `showNotification`) et tient à jour le **badge du nombre de notifications sur l'icône** de l'app (Badging API `navigator.setAppBadge`).
- Réception **instantanée** tant que l'app est ouverte (abonnement Realtime Supabase) ; rechargement du badge au retour sur l'onglet.
- **Fichiers clés** : `src/lib/pushDevices.ts`, `src/components/feature/PwaProvider.tsx`, `public/sw.js` (message `SHOW_NOTIFICATION` déjà présent), `src/components/feature/InstallAppCard.tsx`.

#### C. Intégration OneSignal (SuperAdmin → API & IA) ✅
- **Colonnes ajoutées à `zifek`** : `onesignal_enabled`, `onesignal_app_id`, `onesignal_rest_api_key`, `onesignal_safari_web_id` + **RPC `save_zifek_onesignal`** (SECURITY DEFINER).
- Nouvelle carte **« OneSignal — Notifications push »** dans **Paramètres SuperAdmin**, section API & IA : interrupteur **activer/désactiver**, champs **App ID / REST API Key / Safari Web ID** (clé masquée), statut configuré/activé.
- Côté application, le SDK OneSignal (v16) n'est **chargé que si activé ET App ID renseigné** (`src/lib/onesignal.ts`), puis l'utilisateur connecté est associé (`OneSignal.login(user.id)`) ; déconnexion → `logout`.
- **Fichiers clés** : `src/lib/onesignal.ts`, `src/pages/superadmin/settings/components/OneSignalSettings.tsx`, `src/pages/superadmin/settings/page.tsx`.

- **Migration** : `CREATE TABLE push_devices` (+ index + RLS) ; `ALTER TABLE zifek ADD COLUMN onesignal_enabled BOOLEAN DEFAULT false, onesignal_app_id TEXT, onesignal_rest_api_key TEXT, onesignal_safari_web_id TEXT` ; `CREATE FUNCTION save_zifek_onesignal(...)`.
- **Limite honnête** : le système interne fonctionne tant que l'app est ouverte ou en arrière-plan surveillé par le navigateur ; pour des notifications poussées **application totalement fermée**, OneSignal (une fois activé) prend le relais via le vrai Web Push.

### Phase 118 : Cloche client, test de notification, commandes par e-mail/WhatsApp & mouvements de stock tracés ✅
- **Objectif** : donner à l'espace client une **cloche de notifications** complète (pas seulement le badge PWA), permettre de **tester** l'affichage système en direct, prévenir le marchand d'une **commande par e-mail + WhatsApp** en plus du push, et rendre les **mouvements de stock** traçables (par utilisateur) avec un **modal** d'ajout/retrait proprement conçu et la **devise du marchand** respectée.

#### A. Cloche de notifications dans l'espace client ✅
- Nouveau composant **`ClientNotificationsBell`** monté dans la navbar de `/mon-compte` : liste les notifications (`notifications` où `user_id` = client), compteur de non-lues, marquage lu (unitaire + tout), rafraîchissement temps réel (Realtime) et bouton Actualiser.
- Icône/label/couleur par type (commande, paiement, rendez-vous, message, transfert, fidélité…), style aligné sur l'espace « dressing ». Un clic sur un RDV ouvre le Planning.
- **Fichiers clés** : `src/pages/client/dashboard/components/ClientNotificationsBell.tsx`, `src/pages/client/dashboard/components/ClientDashboardNavbar.tsx`.

#### B. Bouton « Tester la notification » ✅
- `PwaProvider` expose désormais **`testNotification()`** : demande la permission si besoin, puis envoie une **notification système immédiate** et pose le badge de l'icône.
- La carte **`InstallAppCard`** affiche un bouton **« Tester la notification »** (une fois les notifications activées) avec message de retour.
- **Fichiers clés** : `src/components/feature/PwaProvider.tsx`, `src/components/feature/InstallAppCard.tsx`.

#### C. Notifications de commande par e-mail / WhatsApp au marchand ✅
- **Nouvelle Edge Function `send-order-notification`** (publique) : envoie au marchand un **e-mail** (Resend, `RESEND_API_KEY` / `RESEND_FROM_DOMAIN`) et, si configuré, un **WhatsApp** (API Meta WhatsApp Cloud via `WHATSAPP_ACCESS_TOKEN` + `WHATSAPP_PHONE_NUMBER_ID`). Les deux canaux sont tentés indépendamment (best-effort).
- **Nouveau helper `notifyMerchantNewOrder`** (`src/lib/orderNotify.ts`) : résout le contact du marchand (`users.email` / `telephone`) et déclenche l'envoi après chaque commande. Branché **dans le chat** (`chatOrder.ts`) **et dans la boutique publique** (`CommandePage.tsx`).
- **Fichiers clés** : `supabase/functions/send-order-notification/index.ts`, `src/lib/orderNotify.ts`, `src/lib/chatOrder.ts`, `src/pages/public/CommandePage.tsx`.
- **Note** : l'e-mail part dès que la clé Resend est disponible (déjà le cas). Le WhatsApp automatique s'active quand les secrets WhatsApp Cloud sont renseignés (sinon ignoré sans erreur).

#### D. Traçabilité des mouvements de stock ✅
- **Colonnes ajoutées à `mouvementstock`** : `iduser` (int), `username` (varchar), `motif` (varchar) — non destructif → tout mouvement indique **quel utilisateur** l'a effectué.
- **Page `/dashboard/products`** : nouveau bouton **« Ajouter du stock »** (icône) sur chaque carte produit → **modal** (quantité + raccourcis +1/+5/+10/+50, motif, aperçu du nouveau stock) qui met à jour le stock et journalise le mouvement avec l'utilisateur courant.
- **Page `/dashboard/products/stock`** : les mouvements enregistrent aussi l'utilisateur (iduser / username / motif).
- **Fichiers clés** : `src/pages/dashboard/products/page.tsx`, `src/pages/dashboard/products/stock/page.tsx`, `src/lib/pushDevices.ts` (référence interne).

#### E. Refonte de la page `/dashboard/gestion-stock` ✅
- **Devise du marchand appliquée** : prix des produits et **Valeur du stock** affichés dans la devise unique du compte (`useMerchantCurrency`), plus de devise bancale par produit.
- **Ajout/retrait via modal** : les boutons rapides `-1 / +1 / +10` sont remplacés par deux actions **« Ajouter »** / **« Retirer »** qui ouvrent une **modale** (segmented Ajouter/Retirer, quantité, raccourcis, motif, aperçu) et journalisent le mouvement avec l'utilisateur.
- **Fichier clé** : `src/pages/dashboard/apps/gestion-stock/page.tsx`.

- **Migration** : `ALTER TABLE mouvementstock ADD COLUMN iduser integer, username varchar(150), motif varchar(150)`

### Phase 119 : Remplissage IA produit fiabilisé, champs « Entité centrale » facultatifs & Gestion d'utilisateurs (accès par application + journal d'activité) ✅
- **Objectif** : rendre le bouton **« Remplir par IA »** fiable et accessible en haut de la page de création produit, rendre les champs **« Entité centrale »** clairement facultatifs, et offrir au marchand une page **Gestion d'utilisateurs** pour ajouter des travailleurs, leur donner un **accès précis par application** et **suivre toutes leurs actions** (y compris les suppressions).

#### A. Remplissage par IA produit fiabilisé ✅
- **Cause du « Edge Function returned a non-2xx status code »** : le client masquait le corps réel de la réponse d'erreur renvoyée par la fonction.
- `dashboard/products/new` **extrait désormais le vrai message** de la fonction (`error.context.json()` → `error`/`message`) et l'affiche au marchand au lieu du message générique.
- Edge Function **`product-ai-fill`** durcie : la lecture de la config IA (`zifek`) n'utilise plus `maybeSingle()` (qui échouait silencieusement en cas de plusieurs lignes) mais `limit(1)` + lecture du premier enregistrement, avec journalisation de l'erreur de config.
- **Fichiers clés** : `src/pages/dashboard/products/new/page.tsx`, `supabase/functions/product-ai-fill/index.ts` (redéployée).

#### B. Bouton « Remplir par IA » en haut de page & champs facultatifs ✅
- Nouveau **bandeau « Remplissage par IA »** en tête de `/dashboard/products/new` (avant le formulaire) : il déclenche la même analyse et remplit **nom, description, catégorie, prix conseillé, stock, coût d'achat et champs SEO**. Le bloc IA en bas de page est conservé.
- Section **« Entité centrale »** : mention explicite « Tous ces champs sont facultatifs » + marqueur *(optionnel)* sur Référence (SKU), Code-barres et Sous-catégorie. Aucun de ces champs n'est requis (validation limitée au nom, prix, stock).

#### C. Page « Gestion d'utilisateurs » (`/dashboard/users`) ✅
- **Nouvelle entrée de menu** « Gestion d'utilisateurs » dans la barre latérale du dashboard marchand (+ route `users` + règle de permission `members.read`/`members.manage`/`roles.manage`).
- **Onglet « Équipe & accès »** : liste des membres (`core_memberships`) avec rôle, statut et **badges d'applications autorisées**. Bouton **« Ajouter un travailleur »** (recherche d'un compte Zifek → rôle → **sélecteur d'accès par application**), édition des accès en un clic, suspension / réactivation.
- **Accès précis par application** : le sélecteur réutilise `PERMISSION_GROUPS` (Produits, Services, Commandes, Clients, Finance, Crédit, Contenu, Statistiques, Équipe, Établissements, Paramètres…) — chaque application regroupant ses permissions granulaires. Les permissions retenues sont enregistrées dans `core_memberships.permissions` et **appliquées réellement** (menus masqués + pages bloquées) via le système de permissions existant.
- **Onglet « Journal d'activité »** : fusion de la **Timeline centrale** (`core_activity_timeline`) et du **journal d'audit** (`core_audit_log`), avec filtre Tout / Créations / Modifications / Suppressions et affichage de **l'auteur** + horodatage.
- **Traçabilité des suppressions** : `dashboard/products` journalise désormais chaque **suppression de produit et de catégorie** dans `core_audit_log` (action `delete`, ressource, auteur). Les changements d'accès d'un membre (ajout / modification / suspension) sont également journalisés.
- **Type** : `CoreMembership` expose désormais `role_id` et `permissions`.
- **Fichiers clés** : `src/pages/dashboard/users/page.tsx` + `components/{TeamAccessTab,ActivityLogTab}.tsx`, `src/lib/zifekCore.ts`, `src/lib/corePermissions.ts`, `src/components/feature/DashboardLayout.tsx`, `src/router/config.tsx`, `src/pages/dashboard/products/page.tsx`.

#### D. Création d'un compte travailleur neuf ✅
- Le modal **« Ajouter un travailleur »** propose **deux modes** : *Compte existant* (recherche d'un compte Zifek) ou *Créer un compte* (nom, email, téléphone, **mot de passe** avec bouton Générer).
- `src/lib/workerAccounts.ts` (`createWorkerAccount`) crée la ligne `users` (mot de passe chiffré bcrypt, même mécanique que l'inscription) rattachée au commerce (`idcommerce`), avec un `user_name` unique dérivé de l'email et un `typecompte` sûr (jamais superadmin/client/developpeur). Le rôle et les accès par application sont ensuite enregistrés sur la membership.
- **Fichiers clés** : `src/lib/workerAccounts.ts`, `src/pages/dashboard/users/components/TeamAccessTab.tsx`.

### Phase 120 : Correctif timeout IA (une bonne fois), traçabilité services/commandes, export CSV du journal & compteur d'actions ✅
- **Objectif** : éliminer définitivement l'erreur « The upstream server is timing out » du remplissage IA produit, étendre le journal d'activité aux suppressions de services et d'ordres de commande, permettre l'export CSV du journal (par période et par travailleur) et afficher un compteur d'actions récentes sur la carte de chaque travailleur.

#### A. Remplissage IA — fin du timeout ✅
- **Cause racine** : l'appel au fournisseur IA (vision) n'était borné par aucun délai et partait avec des images lourdes (jusqu'à 3 × 320 Ko en base64). L'appel dépassait le temps max de la fonction → « upstream server is timing out », sans repli ni message utile.
- **Edge Function `product-ai-fill` redéployée** :
  - Un `AbortController` (`fetchWithTimeout`) **plafonne chaque appel** (38 s) et un **budget global** de 80 s empêche de dépasser le délai passerelle.
  - **Repli automatique** : tentative avec images → sinon sans images (contexte texte seul) → sinon **fournisseur suivant** configuré (xAI → OpenRouter → OpenAI).
  - **Images réduites côté serveur** (`MAX_IMAGES = 2`) et `max_tokens` ramené à 1200.
  - **Message clair** renvoyé (502) en français au lieu du timeout générique, journalisation de l'usage IA conservée.
- **Côté app** (`dashboard/products/new`) : compression d'image plus légère (`maxDimension 720`, `maxBytes 120 Ko`) et **2 images maximum** → analyse beaucoup plus rapide.
- **Fichiers clés** : `supabase/functions/product-ai-fill/index.ts` (redéployée), `src/pages/dashboard/products/new/page.tsx`.

#### B. Journal d'activité étendu aux services & commandes ✅
- `dashboard/services` : chaque **suppression de service** (et de catégorie de service) est journalisée dans `core_audit_log` (action `delete`, ressource, auteur + horodatage).
- `dashboard/orders` : chaque **changement de statut** de commande est journalisé (action `update`), et une **annulation** est tracée comme une `delete` — traçabilité complète côté marchand.
- **Fichiers clés** : `src/pages/dashboard/services/page.tsx`, `src/pages/dashboard/orders/page.tsx`.

#### C. Export CSV du journal (période + travailleur) ✅
- L'onglet **Journal d'activité** gagne des **filtres** : type (Tout/Créations/Modifications/Suppressions), **plage de dates (Du / Au)** et **sélecteur de travailleur**.
- Bouton **« Export CSV »** : exporte la sélection filtrée (Date, Heure, Type, Auteur, Action, Détail) en fichier `journal-activite_AAAA-MM-JJ.csv` (séparateur `;`, BOM UTF-8 → ouverture directe dans Excel).
- **Fichiers clés** : `src/pages/dashboard/users/components/ActivityLogTab.tsx`.

#### D. Compteur d'actions récentes par travailleur ✅
- Nouvelle fonction `fetchRecentActionCounts(organizationId, sinceDays)` dans `src/lib/coreAudit.ts` : agrège `core_audit_log` + `core_activity_timeline` sur 30 jours et renvoie un compteur par utilisateur.
- La page **Gestion d'utilisateurs** charge ces compteurs et la carte de chaque travailleur affiche un badge **« N action(s) · 30j »**.
- **Fichiers clés** : `src/lib/coreAudit.ts`, `src/pages/dashboard/users/page.tsx`, `src/pages/dashboard/users/components/TeamAccessTab.tsx`.

### Phase 121 : Remplissage IA par LIEN d'image (fin des timeouts), traçabilité clients/réservations & onglet « Journal » du dashboard ✅
- **Objectif** : éliminer définitivement le « The upstream server is timing out » en envoyant à l'IA le **lien** d'une image hébergée (et non plus du base64), bloquer le remplissage IA tant qu'aucune image n'est choisie, tracer aussi les **suppressions de clients (crédit)** et de **réservations (hôtellerie)**, et offrir un accès direct au journal via un **onglet « Journal »** dans le dashboard principal.

#### A. Remplissage IA — par lien d'image + image obligatoire ✅
- **Cause** : l'image était transmise en base64 (data URL) directement au fournisseur de vision (xAI/Grok), ce qui peut le faire traîner/échouer, et le budget d'appel (80 s) dépassait le plafond de la passerelle → timeout générique.
- **Côté app** (`dashboard/products/new`) :
  - Une **image est désormais obligatoire** : cliquer sur « Remplir par IA » sans image affiche une alerte claire « Veuillez choisir une image du produit… » (plus de remplissage « nom seul »).
  - Chaque image est **compressée puis téléversée temporairement** (SeaweedFS, dossier `users/{id}/ia-temp`) et son **LIEN http** est envoyé à la fonction IA. Repli en base64 seulement si l'hébergement échoue ; les images de la médiathèque déjà hébergées sont réutilisées telles quelles.
- **Edge Function `product-ai-fill` redéployée** : import officiel `jsr:@supabase/supabase-js@2`, **délais resserrés** (`PER_CALL_TIMEOUT_MS = 20 s`, budget global `TOTAL_DEADLINE_MS = 38 s`) pour rester **sous le plafond de la passerelle**, `max_tokens = 900`. Repli vision → texte → fournisseur suivant conservé, message d'erreur clair renvoyé au marchand.
- **Fichiers clés** : `src/pages/dashboard/products/new/page.tsx`, `supabase/functions/product-ai-fill/index.ts` (redéployée).

#### B. Traçabilité clients & réservations ✅
- `useCredit.deleteCustomer` journalise chaque **suppression de client du carnet de crédit** dans `core_audit_log` (action `delete`, ressource `customer`, auteur + horodatage).
- `useHebergement.deleteReservation` journalise chaque **suppression de réservation** (action `delete`, ressource `booking`, infos voyageur/dates conservées).
- **Fichiers clés** : `src/hooks/useCredit.tsx`, `src/hooks/useHebergement.ts`.

#### C. Onglet « Journal » dans le dashboard principal ✅
- **Nouvelle page** `/dashboard/journal` (+ route + entrée de menu « Journal d'activité ») réutilisant le composant `ActivityLogTab` (créations, modifications, suppressions, filtres période/travailleur, export CSV) — accès direct sans passer par la Gestion d'utilisateurs.
- **Raccourci « Journal d'activité »** ajouté aux actions rapides de la page d'accueil du dashboard marchand.
- **Permission** : route protégée par `members.read` / `members.manage` / `roles.manage`.
- **Fichiers clés** : `src/pages/dashboard/journal/page.tsx`, `src/router/config.tsx`, `src/components/feature/DashboardLayout.tsx`, `src/lib/corePermissions.ts`, `src/pages/dashboard/page.tsx`.

### Phase 122 : Remplissage IA — image transmise en base64 (fiable) + refus des réponses vides & alerte avec bouton « Choisir une image » ✅
- **Objectif** : corriger définitivement le cas où, **malgré une image sélectionnée**, l'IA ne remplissait rien et renvoyait à la place un message du type « Aucune image… n'a été transmise » (puis un faux message de réussite).

#### A. Cause racine ✅
- Deux défauts combinés :
  1. L'image était envoyée **uniquement sous forme de lien hébergé** ; si le fournisseur de vision n'arrivait pas à récupérer le lien, l'appel vision échouait → repli **texte seul**. Or ce repli s'exécutait même **sans aucun contexte** (nom/catégorie vides) : le modèle répondait alors un **refus** (« aucune image ni caractéristique transmise »).
  2. Ce refus (texte non-JSON) était transformé en `` et **accepté comme réussite** → un faux message de succès, champs vides au mieux, et le texte de refus injecté dans la description / le SEO.

#### B. Edge Function `product-ai-fill` redéployée ✅
- **Image transmise EN PRIORITÉ en base64 (data URL)** : les octets voyagent directement, donc le modèle voit **toujours** l'image (plus de dépendance à l'accessibilité publique d'un hébergement). Le **lien hébergé** reste essayé en secours.
- **Stratégies d'envoi ordonnées** : base64 inline → lien hébergé → repli texte **uniquement si un contexte existe** (nom/catégorie).
- **Validation stricte du résultat** (`isUsableResult`) : une réponse sans contenu produit réel — ou contenant « aucune image / impossible de rédiger / missing image… » — est **rejetée** et l'on passe à la stratégie/fournisseur suivants. Plus aucun faux succès.
- `max_tokens = 1000`, budget global inchangé (sous le plafond de la passerelle), message d'erreur clair en l'absence de résultat exploitable.

#### C. Page produit (`dashboard/products/new`) ✅
- Préparation de chaque image en **base64 compressé (720 px / 120 Ko) + lien de secours** (`prepareImageForAi`), envoyés tous les deux à la fonction.
- Le message de **succès n'apparaît que si au moins un champ a réellement été rempli** ; sinon un message d'erreur explicite est affiché.
- L'alerte « aucune image » propose désormais un bouton **« Choisir une image »** qui **ouvre directement le sélecteur de la section Médias** (bannière du haut **et** bloc IA du bas).
- **Fichiers clés** : `src/pages/dashboard/products/new/page.tsx`, `supabase/functions/product-ai-fill/index.ts` (redéployée).

### Phase 123 : Page produit simplifiée (Options avancées) & onglet « Gestion de stock » avec badge « Ruptures » en direct ✅
- **Objectif** : rendre la création de produit **simple pour les commerces**, et donner aux travailleurs autorisés un **accès direct au stock** avec une alerte vivante des ruptures.

#### A. Page produit (`/dashboard/products/new`) simplifiée ✅
- La section **« Entité centrale »** (référence/SKU, code-barres, sous-catégorie, visibilité, TVA, suivi du stock, tags, traductions) est **déplacée à la fin du formulaire** et **repliée par défaut** sous un panneau **« Options avancées »** pliable au clic (état `advancedOpen`).
- La page ne montre plus, par défaut, que l'essentiel : type de produit, nom, description, catégorie, statut, prix, stock, coût, promotion, médias, IA + SEO, variantes. Les champs avancés restent accessibles en un clic et sont enregistrés à l'identique.
- **Fichier clé** : `src/pages/dashboard/products/new/page.tsx`.

#### B. Onglet « Gestion de stock » + badge « Ruptures » en direct ✅
- Nouvelle entrée **« Gestion de stock »** (`/dashboard/gestion-stock`) dans le menu latéral du dashboard (`BASE_NAV_ITEMS`), **filtrée par la permission `stock.read`** → visible uniquement pour les travailleurs autorisés (et le propriétaire).
- **Badge rouge « Ruptures »** sur l'onglet : compteur des produits à stock ≤ 0 (`product_items` filtré par `idcommerce`), affiché avec icône d'alerte + infobulle.
- **Mise à jour en direct** : le badge se rafraîchit à la navigation, via l'évènement applicatif `stock-changed` (émis par la page Gestion de stock après un mouvement) **et** via une **souscription temps réel** aux changements de `product_items` du commerce.
- **Fichiers clés** : `src/components/feature/DashboardLayout.tsx`, `src/pages/dashboard/apps/gestion-stock/page.tsx`.

### Phase 124 : Installation PWA selon l'appareil, entrée directe au dashboard, notifications enrichies, IA à accès commerces & vérification humaine des formulaires ✅
- **Objectif** : rendre l'installation de l'app adaptée à l'appareil, ouvrir directement le dashboard quand la session est déjà active, faire sonner/afficher les notifications utiles (commandes, messages, réservations, formulaires, stock faible), permettre à l'IA client d'accéder aux commerces, corriger « passe ma commande », et ajouter une vérification humaine aux formulaires zForm.

#### A. Carte « Installer l'application » selon l'appareil ✅
- **Détection** iPhone/iPad, Android, ordinateur (`detectPlatform` + heuristique iPad).
- **Android / ordinateur** : « Installer maintenant » **lance l'installation PWA** puis **demande l'abonnement aux notifications** dans la foulée ; si le prompt natif n'est pas dispo, un guide navigateur s'affiche.
- **iPhone** : ouvre la **procédure** « Partager → Sur l'écran d'accueil » **avec bouton d'abonnement aux notifications**.
- **Fichier clé** : `src/components/feature/InstallAppCard.tsx`.

#### B. Entrée directe au dashboard en mode PWA ✅
- Nouveau composant `PwaEntryRedirect` : lorsque l'app est **installée** (mode standalone) **et** que la **session est ouverte**, la page d'accueil `/` redirige immédiatement vers l'espace (superadmin → `/superadmin`, client → `/mon-compte`, développeur → `/developpeur`, sinon → `/dashboard`).
- **Fichiers clés** : `src/components/feature/PwaEntryRedirect.tsx`, `src/App.tsx`.

#### C. Notifications marchand enrichies ✅
- **Son d'alerte** pour les **messages**, **réservations**, **formulaires** et **alertes de stock** (les commandes gardaient déjà leur toast + son) via la souscription temps réel à `notifications`.
- **Alerte de stock faible/rupture précise** : nouvelle fonction `notifyLowStockAlert` listant les **noms des produits** concernés avec la quantité restante ; déclenchée après un mouvement de stock (`< 10`). Nouveaux types `stock` (→ `/dashboard/gestion-stock`) et `form` (→ `/dashboard/apps/forms/responses`) dans la cloche (icône, libellé, cible) et dans les notifications système PWA.
- **Nouvelle réservation** : notification in-app + PWA au marchand depuis le chat IA (`chatBooking`), la page publique de réservation (`BookingPage`) et la réservation rapide client (`QuickBookingModal`).
- **Nouveau formulaire rempli** : notification in-app + PWA au marchand à la soumission d'un formulaire public (`FormPage`).
- **Fichiers clés** : `src/lib/notifications.ts`, `src/lib/pushDevices.ts`, `src/components/feature/DashboardLayout.tsx`, `src/pages/dashboard/apps/gestion-stock/page.tsx`, `src/lib/chatBooking.ts`, `src/pages/public/BookingPage.tsx`, `src/pages/client/dashboard/components/QuickBookingModal.tsx`, `src/pages/public/FormPage.tsx`.

#### D. Assistant IA client — accès aux commerces & commande corrigée ✅
- **Accès aux commerces** : filet de sécurité dans `zifek-client-chat` — si aucune offre n'est trouvée mais qu'une ville est précisée, l'assistant liste les **commerces / prestataires** de cette ville (nom, contact, fiche boutique). Le texte de réponse est adapté.
- **« passe ma commande » corrigé** : la détection de passage de commande acceptait mal les variantes verbales (« passes ma commande ») → regex élargie dans `ClientChatTab` (`isOrderRequest`), le récapitulatif + confirmation s'affichent désormais correctement au lieu de « Aucun résultat ».
- **Fichiers clés** : `supabase/functions/zifek-client-chat/index.ts` (redéployée), `src/pages/client/dashboard/components/ClientChatTab.tsx`.

#### E. zForm — vérification humaine par opération aléatoire ✅
- Chaque formulaire public (`FormPage`) affiche une **opération mathématique tirée au hasard** (addition, soustraction, multiplication simples, résultat toujours positif), **régénérée à chaque actualisation** de la page.
- L'envoi est bloqué tant que la réponse est fausse ; en cas d'erreur, une **nouvelle opération** est tirée (anti-robot) ; bouton de renouvellement manuel.
- **Fichier clé** : `src/pages/public/FormPage.tsx`.

#### F. Vérifications
- Build ✅ — fonction `zifek-client-chat` **redéployée**. Non cliqué dans le navigateur : à tester (installation PWA par appareil, notifications, chat IA « Fès », « passe ma commande », opération de vérification d'un formulaire).

### Phase 125 : Seuil de stock réglable, réglages PWA du SuperAdmin & équipe plateforme à permissions ✅
- **Objectif** : rendre le seuil d'alerte « stock faible » réglable par chaque marchand (défaut 5), ajouter une page SuperAdmin de réglages de l'application PWA (logo d'installation, infos, compteur d'installations) et une gestion d'équipe plateforme avec autorisations précises.

#### A. Seuil d'alerte de stock faible réglable ✅
- Nouvelle colonne `users.stock_alert_threshold` (**défaut 5**). Hook `useStockThreshold` (lecture/écriture par marchand).
- Le seuil remplace le « &lt; 10 » codé en dur partout : page **Gestion Stock Avancée** (réglage inline + statistiques + filtre + badge + **alerte**), page **Mouvements de stock** (`products/stock`), catalogue **Produits** (couleurs de stock) — et l'alerte `notifyLowStockAlert` se déclenche sous le seuil.
- **Fichiers clés** : `src/hooks/useStockThreshold.tsx`, `src/pages/dashboard/apps/gestion-stock/page.tsx`, `src/pages/dashboard/products/stock/page.tsx`, `src/pages/dashboard/products/page.tsx`.

#### B. Application PWA — réglages & suivi (SuperAdmin) ✅
- Réglages stockés dans `zifek` (`pwa_name`, `pwa_short_name`, `pwa_description`, `pwa_logo`, `pwa_theme_color`, `pwa_background_color`, `pwa_display`).
- Nouveau composant `PwaManifestSync` : génère un **manifeste dynamique** (logo d'installation, nom, couleurs, mode d'affichage) et met à jour le `<link rel="manifest">`, `theme-color` et l'icône Apple — le manifeste statique reste en repli.
- **Suivi des installations** : table `pwa_installs`, journalisée à l'événement `appinstalled` (`recordPwaInstall`), avec stats (total, 30 jours, répartition par appareil) affichées dans la page.
- Nouvelle page SuperAdmin **`/superadmin/pwa`** (logo, nom/nom court, description, couleurs, mode d'affichage, compteur d'installations).
- **Fichiers clés** : `src/pages/superadmin/pwa/page.tsx`, `src/components/feature/PwaManifestSync.tsx`, `src/lib/pwaInstalls.ts`, `src/components/feature/PwaProvider.tsx`, `src/App.tsx`.

#### C. SuperAdmin — équipe plateforme à permissions précises ✅
- Nouvelle table `platform_team` (user_id, role_label, permissions jsonb, status) + catalogue de permissions plateforme (`PLATFORM_PERMISSION_GROUPS`) et règles d'accès aux routes SuperAdmin (`SUPERADMIN_ROUTE_PERMISSIONS`).
- Hook `usePlatformPermissions` : superadmin principal (typecompte 0) ou superadmin sans ligne `platform_team` → **accès complet** ; travailleur avec ligne → **accès limité** à ses permissions (suspendu → aucun accès).
- Layout SuperAdmin : **menu latéral et barre mobile filtrés** par permission + **garde d'accès** (`PlatformPermissionGuard`) sur les routes.
- Nouvelle page **`/superadmin/team`** : ajouter un travailleur (création de compte, mot de passe généré), choisir précisément les autorisations (cases par module), gérer les accès, réinitialiser le mot de passe, suspendre/réactiver/retirer.
- **Fichiers clés** : `src/lib/platformPermissions.ts`, `src/lib/platformTeam.ts`, `src/hooks/usePlatformPermissions.tsx`, `src/components/feature/PlatformPermissionGuard.tsx`, `src/pages/superadmin/team/page.tsx`, `src/components/feature/SuperAdminLayout.tsx`, `src/router/config.tsx`.

#### D. Vérifications
- Build ✅. Non cliqué dans le navigateur : à tester (réglage du seuil depuis `/dashboard/gestion-stock`, page `/superadmin/pwa` avec logo + compteur, création d'un travailleur plateforme dans `/superadmin/team` puis vérification de ses accès limités).

### Phase 126 : Notifications Web Push réelles, PWA toujours en alerte, hors-ligne étendu & journal d'activité plateforme ✅
- **Objectif** : faire aboutir enfin les notifications sur le téléphone (même application fermée), rendre le PWA « en alerte » en arrière-plan, étendre le mode hors-ligne (stock / caisse / produits) et ajouter un journal d'activité des travailleurs plateforme.

#### A. Notifications Web Push réelles (le vrai correctif) ✅
- **Cause racine** : les notifications reposaient sur un polling JavaScript de page → dès que le téléphone met l'app en veille/ferme, plus rien ne s'affiche.
- **Nouvelle Edge Function `send-push`** (`npm:web-push`) : deux actions — `get-key` (renvoie la clé publique VAPID) et `notify` (envoie le push à **tous** les appareils abonnés d'un utilisateur). Les clés VAPID sont générées une seule fois et stockées dans une **table privée `push_config`** (RLS activée, aucune policy → seul le service role y accède ; la clé privée ne quitte jamais le serveur).
- **Service worker** (`public/sw.js`) : handlers **`push`** (affiche la notification système, avec vibration, app fermée), **`pushsubscriptionchange`** (ré-abonnement) et **`periodicsync`** (réveil périodique).
- **Client** : `src/lib/webPush.ts` (récupère la clé VAPID, crée/réutilise l'abonnement, l'enregistre dans `push_subscriptions`) ; `src/lib/notifyPush.ts` (`triggerPushForUser`). `PwaProvider` s'abonne automatiquement dès que la permission est accordée, enregistre la **synchro périodique** et réagit aux messages du service worker.
- **Déclencheurs** : `pushNotification` envoie le push après chaque insertion ; les **commandes** (boutique publique + chat IA) déclenchent aussi le push marchand après la création.
- **Table** : `push_config` (privée) + policy permissive sur `push_subscriptions`.

#### B. PWA toujours en alerte & hors-ligne étendu ✅
- **Toujours en alerte** : `registerPeriodicSync()` (Android/Chrome) + vérification au retour au premier plan ; le Web Push couvre l'app fermée.
- **File d'attente hors-ligne étendue** (`offlineQueue`) : nouveaux types **`stock_movement`** et **`product_update`** (validation stricte + réapplication à la reconnexion), en plus des ventes et opérations de crédit existantes.
- **Cache catalogue** (`offlineCatalog`, IndexedDB) : la **caisse**, la **liste des produits** et la **gestion de stock** se chargent hors-ligne depuis le dernier catalogue connu, puis se mettent à jour dès le retour d'internet (sens entrant **et** sortant).
- **Pages câblées** : `dashboard/caisse`, `dashboard/apps/gestion-stock`, `dashboard/products/stock`.

#### C. Journal d'activité des travailleurs plateforme ✅
- **Nouvelle page `/superadmin/activity`** (+ entrée de nav « Journal d'activité » + permission `activity.read`) : qui a fait quoi dans le back-office, avec horodatage, filtres (type d'action, recherche) et statistiques.
- **Journalisation** : `src/lib/platformActivity.ts` (réutilise `user_audit_log`, catégorie `platform`) ; actions instrumentées — ajout/modification/suspension/réactivation/retrait de travailleur, réinitialisation de mot de passe, modification des réglages PWA, **connexion** d'un travailleur.
- **Fichiers clés** : `src/lib/platformActivity.ts`, `src/pages/superadmin/activity/page.tsx`, `src/lib/platformPermissions.ts`, `src/components/feature/SuperAdminLayout.tsx`, `src/pages/superadmin/team/page.tsx`, `src/pages/superadmin/pwa/page.tsx`, `src/router/config.tsx`.

#### D. Fichiers clés (push & hors-ligne)
- `supabase/functions/send-push/index.ts`, `src/lib/webPush.ts`, `src/lib/notifyPush.ts`, `public/sw.js`, `src/components/feature/PwaProvider.tsx`, `src/lib/notifications.ts`, `src/pages/public/CommandePage.tsx`, `src/lib/chatOrder.ts`, `src/lib/offlineCatalog.ts`, `src/lib/offlineQueue.ts`.

#### E. Vérifications
- Build ✅ ; Edge Function `send-push` déployée ✅. Non cliqué dans le navigateur : à tester — activer les notifications depuis le PWA installé, fermer l'app puis déclencher un message / une commande / une baisse de stock (le téléphone doit vibrer et afficher la notification), couper le réseau pour vérifier la caisse et la gestion de stock hors-ligne, et consulter `/superadmin/activity`.
- **Limite honnête** : la livraison « app fermée » dépend du Web Push (supporté sur Android/Chrome et iOS 16.4+ **app ajoutée à l'écran d'accueil**). Sur iOS, la notification ne s'affiche pas dans Safari seul.

### Phase 127 : Badge d'icône « façon WhatsApp » (messagerie incluse) & badge hors-ligne sur la caisse ✅
- **Objectif** : faire afficher le **nombre réel de nouveautés** (messages, commandes, réservations, formulaires, stock…) sur l'**icône de l'application** (PWA) **et** dans l'espace de notification, comme WhatsApp ; et afficher sur la **caisse** un badge hors-ligne **précis** indiquant le nombre d'opérations en attente de synchronisation.

#### A. Messagerie intégrée au système de notification ✅
- `MerchantCardModal` (envoi d'un message privé depuis la fiche commerce du chat IA) émet désormais une **notification marchand** (`pushNotification`, type `message`, `publicationId` = id du client) en plus de la notification Core → le message apparaît dans la cloche et déclenche le push + le badge.
- `ClientPrivateThread` attache le **fil** à la notification (`publicationId: userId`) pour pouvoir la solder à l'ouverture de la conversation.
- `dashboard/messages` : à l'ouverture d'une conversation, les **notifications « message »** liées au fil sont marquées lues, et les évènements `messages-changed` / `notifications-changed` rafraîchissent cloche + badge instantanément.

#### B. Badge d'icône façon WhatsApp (sans double comptage) ✅
- `pushDevices` : `countUnreadNotifications(userId, { excludeMessages })`, `countUnreadMessages(userId)` (table `messages`, `receiver_id`, non lus) et `computeAppBadgeCount(userId)` = notifications non lues **hors messages** + messages non lus.
- `PwaProvider` : `setAppBadge(computeAppBadgeCount)` + `touchPushDevice(badgeCount)` ; nouvelle écoute **temps réel** (`messages` + `notifications`) + évènements `messages-changed` / `notifications-changed` + rafraîchissement au retour au premier plan → le numéro se met à jour aussitôt qu'un message/commande arrive.

#### C. Badge hors-ligne précis sur la caisse ✅
- `dashboard/caisse` consomme `usePwa()` (`online`, `pending`, `syncing`, `syncNow`) et affiche sous le titre un **badge** :
  - hors-ligne → fond sombre « **Hors ligne** » + compteur « **N en attente** » ;
  - en ligne avec file → pastille accent « **N opération(s) à synchroniser** » (cliquable pour synchroniser) ;
  - synchronisation → état « Synchronisation… ».
- **Fichiers clés** : `src/lib/pushDevices.ts`, `src/components/feature/PwaProvider.tsx`, `src/pages/client/dashboard/components/{ClientPrivateThread,MerchantCardModal}.tsx`, `src/pages/dashboard/messages/page.tsx`, `src/pages/dashboard/caisse/page.tsx`.

#### D. Vérifications
- Build ✅. Non cliqué dans le navigateur : à tester — envoyer un message depuis la fiche commerce du chat IA et vérifier le **chiffre sur l'icône** de l'app installée + l'espace de notification ; ouvrir la conversation pour voir le compteur retomber ; couper le réseau et faire une vente en caisse pour voir le **badge hors-ligne** avec le nombre d'opérations en attente, puis rebrancher pour la synchronisation.

### Phase 128 : Correctif racine des notifications, isolation marketplace, inscription vendeur (pays/ville/catégorie) & accueil Boutique élargi ✅
- **Objectif** : réparer définitivement les notifications (messages/commandes/stock), isoler le site public d'une marketplace mixte (uniquement ses contenus), garder la connexion client **dans** le site public, alimenter l'inscription vendeur depuis la base (pays, ville, catégorie) et élargir la détection « produits uniquement ».

#### A. Correctif RACINE des notifications ✅
- **Cause identifiée** : la table `notifications` portait une contrainte héritée `notifications_type_check` n'autorisant que `type IN ('comment','like')`. Or l'app insère `message`, `order`, `stock`, `booking`, `form`, etc. → **chaque** insertion échouait silencieusement, donc **aucune** cloche, **aucun** push, **aucun** badge.
- **Correctif** : table `notifications` reconstruite sans la contrainte (migration atomique : renommage de l'ancienne table/contrainte/séquence, nouvelle table + séquence + grants + RLS). Un insert `type='message'` passe désormais ✅.
- `notifyPush.triggerPushForUser` accepte un **titre/corps/tag** explicites ; `pushNotification` les transmet (`notificationTitle(type)` + message) → l'envoi **ne dépend plus** d'une relecture de base qui pouvait être vide.

#### B. Isolation du site public (marketplace mixte) ✅
- `fetchMarketplaceCategories` : `.eq('idcommerce', marketplaceId)` (au lieu de `idcommerce.eq.0 / is.null`) → chaque marketplace n'affiche **que** ses catégories, pas celles des autres commerces/globales.
- `MarketplaceProductsTag` : annonces limitées à la marketplace elle-même + **ses vendeurs approuvés** (`in('idvendeur', owners)`).

#### C. Connexion client DANS le site public ✅
- `TenantNavbar` : « Mon compte » et le menu client utilisent désormais `<Link>` (routeur) au lieu d'ancres `href` → la navigation reste **dans** le site public de la marketplace, sans sortir vers l'URL racine.

#### D. Inscription vendeur alimentée par la base ✅
- `/vendeur/inscription` : **Pays** et **Ville** deviennent des listes déroulantes (ville dépend du pays, liaison `ville.id_pays = pays.codepays`) ; la **catégorie** est désormais **obligatoire** (catégories produits + services de la marketplace, table `categorie` filtrée sur `idcommerce`).
- Colonnes `userwebsite.categorie_id` / `categorie_nom` ajoutées ; `VendeurRegisterData` étendu ; insertion enrichie dans `registerVendeur`.

#### E. Accueil « Boutique » élargi & divers ✅
- `getStoreCapabilities` : détection « produits uniquement » élargie via les **ids de type de compte** (`3` Boutique, `5` Mode et couture, `11` Beauté, `13` Marketplace produits → produits ; `4/10/12/14` → services ; `7` → mixte), y compris quand `users.type` contient un identifiant numérique. Restauration (`typecompte=2`) laissée inchangée.
- `/login` : bloc « Comptes de démonstration » retiré.
- **Fichiers clés** : `src/lib/notifications.ts`, `src/lib/notifyPush.ts`, `src/lib/marketplaceCatalog.ts`, `src/components/feature/template-tags/MarketplaceProductsTag.tsx`, `src/pages/tenant/TenantNavbar.tsx`, `src/pages/tenant/VendeurRegisterPage.tsx`, `src/hooks/useAuth.tsx`, `src/lib/accountType.ts`, `src/pages/auth/login/page.tsx`.

#### F. Vérifications
- Build ✅. Non cliqué dans le navigateur : à tester — enchaîner message/commande/stock après réinstallation de l'app (abonnement push) ; vérifier que la marketplace mixte n'affiche que ses catégories ; se connecter/créer un compte client depuis le site public ; s'inscrire comme vendeur en choisissant pays/ville/catégorie.

---

### Phase 129 : Tableau de bord vendeur `/vendor-dashboard`, catégorie vendeur & gestion des catégories par commerce ✅
- **Objectif** : offrir au vendeur une vraie interface de gestion dans la marketplace, afficher/modifier sa catégorie sur sa boutique publique, et permettre au propriétaire de gérer ses catégories de façon strictement isolée.

#### A. Tableau de bord vendeur `/vendor-dashboard` ✅
- Interface dédiée avec **barre latérale** (mobile : onglets défilables) et 10 sections : Vue d'ensemble, Mes produits, Mes services, Mes annonces, Commandes, Réservations, Statistiques, Bannières, Ma catégorie, Applications.
- `VendorOverview` : cartes de synthèse (produits/services/annonces/publiés), revenus + commandes, actions rapides, commandes récentes.
- `VendorReservations` : réservations liées aux services de réservation (`booking_services` → `booking_appointments`) du vendeur.
- Réutilise `VendorProductForm` (nouveau `defaultType`), `VendorStatsTab`, `VendorBannersTab`, `VendorAppsTab`.
- Routes : `/vendor-dashboard` (+ alias existant `/vendeur/espace`) dans `TenantStore`. `TenantNavbar` pointe vers `/vendor-dashboard`. Après inscription (`/vendeur/inscription`), redirection automatique vers le tableau de bord.

#### B. Catégorie du vendeur visible & modifiable ✅
- `marketplaceCatalog` : `VendorRelation` étendue (`categorieId`, `categorieNom`), `updateVendorCategory`, `fetchVendorDeclaredCategory`, `fetchVendorProductCategories` (catégories dérivées des annonces publiées).
- Boutique publique (`/boutique/:id`) : affiche la **catégorie principale** déclarée + les **catégories des contenus** (un vendeur apparaît dans chacune des catégories de ses produits/services).
- `VendorCategoryCard` (section « Ma catégorie ») : le vendeur choisit/modifie sa catégorie principale ; il conserve la liberté de classer chaque contenu dans une autre catégorie.

#### C. Gestion des catégories par commerce ✅
- Nouvelle lib `marketplaceCategories.ts` : CRUD + réordonnancement sur la table `categorie`, **toujours filtré par `idcommerce = commerceId`** (isolation stricte ; catégories globales/autres commerces exclues).
- `CategoryManager` (onglet « Catégories » du dashboard `/dashboard/marketplace`) : créer/modifier, sous-catégories, réordonner (monter/descendre via `sort_order`), masquer/afficher, supprimer, image + icône.

#### D. Pages client sur le site public ✅
- `/login-client`, `/register-client`, `/mon-compte` restent accessibles **directement sur le sous-domaine** (déjà gérés via `APP_PATH_RE`).
- `TenantColorBridge` : sur un sous-domaine/domaine personnalisé, les pages client adoptent les **couleurs du site public** (charte + `primary`/`accent`) ; sur zifek.fr, les couleurs Zifek par défaut sont conservées.
- **Fichiers clés** : `src/pages/tenant/vendeur/page.tsx` (+ `components/VendorOverview|VendorReservations|VendorCategoryCard`), `src/lib/marketplaceCategories.ts`, `src/pages/dashboard/marketplace/page.tsx` (+ `components/CategoryManager`), `src/lib/marketplaceCatalog.ts`, `src/pages/public/VendorShopPage.tsx`, `src/components/feature/TenantColorBridge.tsx`, `src/pages/tenant/TenantStore.tsx`, `src/pages/tenant/TenantNavbar.tsx`.

#### E. Vérifications
- Build ✅. Non cliqué dans le navigateur : à tester — créer un compte vendeur puis arriver sur `/vendor-dashboard` ; ajouter produit/service/annonce ; modifier « Ma catégorie » et vérifier l'affichage sur `/boutique/:id` ; côté dashboard marketplace, créer/réordonner/masquer des catégories et vérifier qu'elles n'apparaissent que sur ce commerce.

### Phase 130 : Filtre catégories/sous-catégories marketplace, mini-graphe de ventes vendeur & annonce « à la une » par boutique ✅
- **Objectif** : affiner la navigation des pages publiques Produits/Services de la marketplace, donner au vendeur une lecture visuelle de ses ventes récentes, et lui permettre de mettre en avant une de ses annonces **uniquement sur sa propre boutique**.

#### A. Filtre par catégorie (et sous-catégories) — pages publiques marketplace ✅
- `MarketplaceCatalogPage` (`/marketplace/produits` et `/marketplace/services`) conserve désormais **toutes** les catégories (racines + enfants) au lieu des seules racines.
- Nouvel état **sous-catégorie** : sélectionner une catégorie racine affiche ses sous-catégories en puces (`MarketplaceFilters`), et le filtrage d'une racine **inclut ses enfants** ; choisir une sous-catégorie restreint encore le résultat. La sous-catégorie se réinitialise au changement de catégorie.
- `MarketplaceFilters` : nouveaux props `subCategory` / `onSubCategoryChange` / `subCategories` + rangée de puces accent (icône ou image de couverture).
- **Fichiers clés** : `src/components/feature/marketplace/MarketplaceFilters.tsx`, `src/pages/public/MarketplaceCatalogPage.tsx`.

#### B. Mini-graphe de ventes 7/30 jours (Vue d'ensemble vendeur) ✅
- Nouveau bloc **« Ventes »** dans `VendorOverview` : sélecteur **7 / 30 jours**, résumé (revenus période, commandes, moyenne/jour) et histogramme en barres (`/dashboard` → `/vendor-dashboard` onglet Vue d'ensemble).
- Les barres sont calculées directement depuis les commandes du vendeur (`commande.date_time` + `totalttc`), bucketées par jour en **heure locale** ; le meilleur jour est mis en évidence (accent), info-bulle par jour (date · montant · nb commandes), axe des dates début/fin.
- **Fichiers clés** : `src/pages/tenant/vendeur/components/VendorOverview.tsx` (sous-composant `SalesChart`).

#### C. Annonce « à la une » limitée à la boutique du vendeur ✅
- **Colonne dédiée** `annonce.is_vendor_featured boolean DEFAULT false` (indépendante du `is_boost` géré par la marketplace) → une mise en avant locale au vendeur **ne remonte pas** sur les listes de la marketplace.
- `marketplaceCatalog` : champ `is_vendor_featured` dans `MarketplaceAnnonce` + `ANNONCE_COLUMNS`, fonctions `setVendorFeaturedAnnonce(vendorId, annonceId)` (une seule à la fois) et `clearVendorFeaturedAnnonce(vendorId)`, tri de `fetchVendorPublishedAnnonces` par `is_vendor_featured` puis `is_boost`.
- **Dashboard vendeur** : bouton **étoile** sur chaque carte (produits/services/annonces) → « Mettre / Retirer de la une » (mise à jour optimiste avec rollback), badge **« À la une »** sur la vignette. `AnnonceItem` étendu.
- **Boutique publique** (`/boutique/:id`) : nouvelle section **« Annonce à la une »** en tête (encart accent), l'annonce mise en avant est retirée de la grille « Les annonces de … » pour éviter le doublon.
- **Fichiers clés** : `src/lib/marketplaceCatalog.ts`, `src/pages/tenant/vendeur/page.tsx`, `src/pages/tenant/vendeur/components/VendorProductForm.tsx`, `src/pages/public/VendorShopPage.tsx`.
- **Migration** : `ALTER TABLE annonce ADD COLUMN is_vendor_featured boolean DEFAULT false`.

#### D. Vérifications
- Build ✅. Non cliqué dans le navigateur : à tester — filtrer par catégorie puis sous-catégorie sur `/marketplace/produits` et `/marketplace/services` ; dans `/vendor-dashboard`, basculer la Vue d'ensemble sur 7 puis 30 jours ; étoiler une annonce puis vérifier qu'elle apparaît en « Annonce à la une » sur `/boutique/:id` (et qu'elle ne remonte pas sur la marketplace).

### Phase 131 : Apps vendeur dans le compte, limites par vendeur, modal produit/service/annonce & pays/ville des contenus ✅
- **Objectif** : ouvrir les applications partagées **dans** le compte vendeur, permettre au propriétaire de fixer des **limites par vendeur** sur les apps partagées, et séparer clairement **produit / service / annonce** dans le modal d'ajout, avec la catégorie de la marketplace et le pays/ville du compte vendeur.

#### A. Ouvrir l'application DANS `/vendor-dashboard` ✅
- `VendorAppsTab` : le bouton « Ouvrir l'application » pointe désormais vers une route **interne** `/vendor-dashboard/app/:slug` (via `Link`) au lieu de sortir vers `zifek.fr/dashboard/<app>` de la marketplace. L'app tourne donc sur **les données du vendeur connecté**.
- Nouvelle page **`VendorAppHost`** : mappe le slug de l'app (zcalendar, forms, gestionpro, zcall, file-manager, documents, mon-assistant, customers-manager, ma-fidelite, etc.) vers le composant d'app correspondant, chargé **en lazy** (Suspense), avec un en-tête « retour au tableau de bord ». Repli propre si l'app n'est pas disponible.
- Route ajoutée dans `TenantStore` : `/vendor-dashboard/app/:slug`.
- **Fichiers clés** : `src/pages/tenant/vendeur/VendorAppHost.tsx`, `src/pages/tenant/vendeur/components/VendorAppsTab.tsx`, `src/pages/tenant/TenantStore.tsx`.

#### B. Limites d'utilisation par vendeur (paramétrées par la marketplace) ✅
- **Colonnes ajoutées** à `appvendeur` : `limite_vendeur integer DEFAULT 0` (0 = illimité) et `condition_plus text` (condition à remplir pour obtenir davantage). Non destructif.
- **Modal de partage** (`AppShareModal`) : nouveau bloc **« Limite par vendeur »** (champ nombre + condition pour en avoir plus), enregistré avec le partage.
- **Côté vendeur** (`VendorAppsTab`) : la limite et la condition sont affichées sur la carte de l'app (ex. « Limité à 1 par vendeur » + condition).
- **Fichiers clés** : `src/lib/appSharing.ts` (`AppSharingState`, `fetchAppSharingState`, `setAppSharing`, `fetchVendorSharedApps`, `updateAppLimits`), `src/pages/dashboard/apps/components/AppShareModal.tsx`, `src/pages/tenant/vendeur/components/VendorAppsTab.tsx`.

#### C. Modal d'ajout : produit ≠ service ≠ annonce ✅
- `VendorProductForm` : titre contextuel (**Nouveau produit / Nouveau service / Nouvelle annonce**) et sélecteur de **nature** (Produit / Service / Annonce) au lieu de la liste hétérogène. Pour les annonces, un **sous-type** (immobilier, véhicules, emploi…). Le type enregistré en découle (`produits` / `services` / sous-type d'annonce).
- **Catégorie de la marketplace + sous-catégories** : le sélecteur charge **strictement** les catégories du commerce (`fetchCommerceCategories(idcommerce)`) et affiche la hiérarchie **catégorie → sous-catégories** (optgroups). Pour produits, services ET annonces.
- **Catégorie principale = catégorie du compte vendeur** : pré-remplie depuis `userwebsite.categorie_id` / `categorie_nom` (relation vendeur), rappelée sous le sélecteur et modifiable.
- **Pays & ville du compte** : enregistrés en silence sur chaque contenu (`annonce.pays` + `annonce.ville` issus de `users.Pays` / `users.Ville`), non saisis dans le formulaire (un rappel discret l'indique). **Champ téléphone retiré** du modal (le téléphone du compte sert de contact).
- **Fichiers clés** : `src/pages/tenant/vendeur/components/VendorProductForm.tsx`, `src/pages/tenant/vendeur/page.tsx` (passage de la nature + catégorie vendeur), `src/pages/tenant/vendeur/components/VendorOverview.tsx` (nature « annonce »).
- **Migration** : `ALTER TABLE annonce ADD COLUMN pays character varying` ; `ALTER TABLE appvendeur ADD COLUMN limite_vendeur integer DEFAULT 0` ; `ALTER TABLE appvendeur ADD COLUMN condition_plus text`.

#### D. Vérifications
- Build ✅. Non cliqué dans le navigateur : à tester — ouvrir une app partagée depuis `/vendor-dashboard` (elle doit s'ouvrir dans `/vendor-dashboard/app/<app>`), régler une limite « 1 » sur ZCalendar puis vérifier son affichage côté vendeur, ajouter un produit (titre « Nouveau produit », catégorie marketplace + sous-catégories, catégorie vendeur par défaut), puis vérifier en base que `pays` et `ville` sont renseignés et qu'aucun champ téléphone n'apparaît.

### Phase 132 : Paramètres boutique vendeur, correction enregistrement produit/service/annonce, modal contextualisé & médias multiples ✅
- **Objectif** : offrir au vendeur une page **Paramètres** (logo + infos boutique + bannières), corriger l'échec d'enregistrement des contenus, contextualiser le modal d'ajout selon la page, et permettre plusieurs images + vidéos sur un contenu.

#### A. Correction de l'erreur d'enregistrement ✅
- **Cause** : la table `annonce` comporte des colonnes `NOT NULL` **sans valeur par défaut** (`date_debut`, `date_fin`, `ip`, `video`, `visibilite`, `sp`, `pourcentage`, `click`). L'insertion ne les fournissait pas → tout enregistrement échouait.
- **Correctif** : `VendorProductForm` remplit désormais ces colonnes (`date_debut` = aujourd'hui, `date_fin` = +1 an, `video` = vidéos concaténées par `|`, le reste = chaîne vide).
- **Message d'erreur réel** : les erreurs du backend n'étant pas des `Error`, l'extraction du message est corrigée (`errorMessage()`) → le vrai message s'affiche au lieu du générique « Erreur lors de l'enregistrement ».
- **Fichiers clés** : `src/pages/tenant/vendeur/components/VendorProductForm.tsx`.

#### B. Modal d'ajout contextualisé (nature figée) ✅
- Le sélecteur de nature (Produit / Service / Annonce) est **retiré**. La nature est **figée** selon la page d'où l'on ouvre le modal : *Mes produits* → produit, *Mes services* → service, *Mes annonces* → annonce (les boutons de la Vue d'ensemble passent la nature correspondante). Un encart rappelle la nature courante.
- **Fichiers clés** : `src/pages/tenant/vendeur/components/VendorProductForm.tsx`, `src/pages/tenant/vendeur/page.tsx`.

#### C. Médias multiples (images + vidéos) ✅
- **Produits & services** : image de couverture + **plusieurs images additionnelles** (table `annonces_images`) + **plusieurs vidéos courtes** (colonne `annonce.video`, séparateur `|`, upload ≤ 15 Mo).
- **Annonces** : image de couverture + plusieurs images (pas de vidéo).
- Galerie éditée de façon idempotente (`saveAnnonceGallery` : suppression puis réinsertion). La fiche publique (`DetailAnnoncePage`) affiche la galerie existante **et** un lecteur pour les vidéos.
- **Fichiers clés** : `src/pages/tenant/vendeur/components/VendorProductForm.tsx`, `src/lib/marketplaceCatalog.ts` (`saveAnnonceGallery`, `parseMediaList`, colonnes `pays`/`video`), `src/pages/public/DetailAnnoncePage.tsx`.

#### D. Page Paramètres vendeur (`/vendor-dashboard` → onglet Paramètres) ✅
- Nouvel onglet **Paramètres** : **logo de la boutique** (upload → `users.image`, affiché sur la boutique publique), **informations** (nom, téléphone, description → `users`), et **bannières** de la boutique (réutilise `VendorBannersTab`).
- **Fichiers clés** : `src/pages/tenant/vendeur/components/VendorSettings.tsx`, `src/pages/tenant/vendeur/page.tsx`, `src/lib/marketplaceCatalog.ts` (`updateVendorShopProfile`).
- **Migration** : aucune (réutilise `users`, `annonces_images`, `bannierepublicitaire`).

#### E. Fiches publiques — pays/ville ✅
- `DetailAnnoncePage` affiche désormais le **pays** du contenu (en plus de la ville), prioritairement depuis `annonce.ville` / `annonce.pays` (repli sur le profil vendeur).

#### F. Vérifications
- Build ✅. Non cliqué dans le navigateur : à tester — ajouter un produit / service / annonce (l'enregistrement doit réussir), vérifier que le modal n'affiche plus les autres natures, ajouter plusieurs images + une vidéo (produit), changer le logo dans Paramètres et le voir sur `/boutique/:id`, et vérifier pays/ville + vidéos sur la fiche publique.

### Phase 133 : Correction varchar(255), blocs boutique publique, horaires/réseaux vendeur & Réseau Zifek Commerce ✅
- **Objectif** : corriger définitivement l'erreur d'enregistrement des contenus (« value too long for type character varying(255) »), structurer la boutique publique d'un vendeur en blocs repliables (produits/services/annonces), enrichir les paramètres vendeur avec les horaires + réseaux sociaux affichés publiquement, et permettre aux commerces comme aux marketplaces de rejoindre le **Réseau Zifek Commerce**.

#### A. Correction du bug varchar(255) ✅
- **Cause** : colonnes de `annonce` en `varchar(255)` alors que le formulaire envoie une description jusqu'à 500 caractères et des URLs de médias (souvent > 255) ; idem pour `annonces_images.image`, `bannierepublicitaire.imagecouverture` et `users.image`/`users.description`.
- **Correctif (migration non destructive)** : passage en `text` de `annonce.description/image/video/titre`, `annonces_images.image`, `bannierepublicitaire.imagecouverture`, `users.image`, `users.description` et des liens sociaux `users.lien*`.

#### B. Boutique publique — blocs repliables ✅
- La page `/boutique/:id` sépare désormais les contenus en **3 blocs** : **Produits**, **Services**, **Annonces** (via `isProductType`/`isServiceType`/`isClassifiedType`).
- Chaque bloc est **repliable/dépliable** (en-tête cliquable + compteur), **déplié par défaut**. L'annonce « à la une » et les bannières restent en tête.
- **Fichiers clés** : `src/pages/public/VendorShopPage.tsx`.

#### C. Paramètres vendeur — horaires & réseaux sociaux ✅
- **Nouvelle colonne** `users.horaires` (texte). L'onglet **Paramètres** du dashboard vendeur ajoute une carte **« Horaires & réseaux sociaux »** : horaires d'ouverture (une plage par ligne) + Facebook / Instagram / TikTok / X / LinkedIn / YouTube (liens vers `users.lien*`).
- **Affichage public** : la boutique affiche les **horaires d'ouverture** (liste) et les **icônes réseaux sociaux** (uniquement les liens `http(s)` valides).
- **Fichiers clés** : `src/pages/tenant/vendeur/components/VendorSettings.tsx`, `src/pages/public/VendorShopPage.tsx`, `src/lib/marketplaceCatalog.ts` (`updateVendorShopProfile`, `fetchSellersByIds`), `src/hooks/useAuth.tsx` (`ZifekUser` + `mapZifekUser`).

#### D. Réseau Zifek Commerce ✅
- **Nouvelle colonne** `users.reseau_zifek` (0/1).
- **Côté commerce** (compte avec abonnement Zifek, `/dashboard`) : nouvelle entrée **Paramètres → Réseau Zifek** → carte **« Réseau Zifek Commerce »** invitant le commerce à demander l'affichage de sa boutique sur les marketplaces partenaires du réseau.
- **Côté marketplace** (compte de type marketplace, `/dashboard/marketplace`) : la même carte permet de **rejoindre le réseau**, afin d'accueillir les commerces abonnés Zifek qui y apparaissent.
- **Effet** : quand une marketplace a rejoint le réseau (`reseau_zifek = 1`), ses listes publiques (vendeurs, produits, services, annonces, catégories) agrègent automatiquement les commerces du réseau (`reseau_zifek = 1`, hors clients), via `fetchNetworkSellerIds` intégré à `fetchMarketplaceSellerIds`.
- **Fichiers clés** : `src/components/feature/marketplace/ZifekNetworkCard.tsx`, `src/lib/marketplaceCatalog.ts` (`fetchNetworkStatus`, `setNetworkStatus`, `fetchNetworkSellerIds`), `src/pages/dashboard/settings/page.tsx` (onglet Réseau), `src/pages/dashboard/marketplace/page.tsx`.
- **Migration** : `ALTER TABLE users ADD COLUMN horaires text` ; `ALTER TABLE users ADD COLUMN reseau_zifek integer DEFAULT 0` ; élargissement en `text` des colonnes `varchar(255)` concernées.

#### E. Vérifications
- Build ✅. Non cliqué dans le navigateur : à tester — créer un produit/service/annonce (plus d'erreur varchar), ouvrir `/boutique/:id` (3 blocs repliables dépliés), régler horaires + réseaux dans Paramètres vendeur et les voir sur la boutique, activer le réseau côté commerce et côté marketplace puis vérifier l'apparition des commerces du réseau dans les listes publiques.

### Phase 134 : Horaires structurés + badge Ouvert/Fermé, réseaux gérés par le SuperAdmin & fiches publiques routées par nature ✅
- **Objectif** : structurer les horaires par jour (badge « Ouvert / Fermé »), rendre les réseaux gérables par le SuperAdmin, et faire que la fiche publique d'un contenu corresponde à sa nature (produit / service / annonce) avec les bonnes actions.

#### A. Horaires structurés & badge ouvert/fermé ✅
- **Colonne** `users.horaires_json` (jsonb). Éditeur d'horaires **par jour** (Ouvert/Fermé + créneaux) dans les Paramètres vendeur.
- **Boutique publique** et **listes de vendeurs** (accueil marketplace + liste des vendeurs) affichent un **badge vert « Ouvert maintenant » / rouge « Fermé maintenant »** (calcul via `getOpenState`, gère les plages passant minuit) + les créneaux du jour.

#### B. SuperAdmin — page « Réseaux » ✅
- Nouvelle page `/superadmin/reseaux` (+ entrée de menu) : créer / modifier / supprimer un réseau (titre, description, règles, icône, cible « s'affiche chez », activation). Tables `reseaux` + `reseau_membres`, seed « Zifek Commerce » + migration des membres historiques.
- **Compteur de membres par réseau** affiché dans la page (`fetchReseauMemberCounts`).
- **Badge « Membre du réseau »** sur les boutiques et marketplaces ayant rejoint un réseau.

#### C. Routage des fiches par nature + actions ✅
- **Correction** : cliquer un produit ouvrait `/annonce/:id`. Nouveau helper `contentDetailPath()` (dans `marketplaceCatalog`) → `/produit/:id`, `/service/:id`, `/annonce/:id` selon le type ; `AnnonceCard` l'utilise. Routes ajoutées dans `TenantStore.tsx` et `router/config.tsx`.
- `DetailAnnoncePage` sert désormais de **fiche contenu unifiée** : actions **Ajouter au panier / Commander** pour un produit (panier + `/checkout`), **Réserver en ligne** pour un service, avec repli automatique vers les pages historiques (`DetailProduitPage` / `DetailServicePage`) si aucun contenu marketplace ne correspond.

#### D. Bouton Réserver sur la boutique ✅
- Si le vendeur a créé un **service de réservation** (`booking_services`), un bouton **« Réserver »** apparaît sur sa boutique → `/booking?vendeur=<id>`.
- **Page de réservation** : le visiteur peut **choisir le service** (si plusieurs) et dispose des boutons **Appeler / WhatsApp** du prestataire.
- **Fichiers clés** : `src/lib/marketplaceCatalog.ts` (`contentDetailPath`, `fetchVendorBookingServices`), `src/components/feature/marketplace/AnnonceCard.tsx`, `src/pages/public/DetailAnnoncePage.tsx`, `src/pages/public/VendorShopPage.tsx`, `src/pages/public/BookingPage.tsx`, `src/pages/tenant/TenantStore.tsx`, `src/router/config.tsx`, `src/pages/tenant/components/MarketplaceHome.tsx`, `src/components/feature/template-tags/MarketplaceSellersTag.tsx`, `src/lib/networks.ts`, `src/pages/superadmin/reseaux/page.tsx`.
- **Vérifié** : code + **build ✅**. Non cliqué dans le navigateur.

### Phase 135 : Badge Ouvert/Fermé marketplace, bouton compte selon le rôle, nom de boutique sur les cartes, Réserver par service & service de réservation par défaut ✅
- **Objectif** : afficher le badge « Ouvert / Fermé » de la marketplace elle-même, router le bouton compte selon la session, montrer la boutique émettrice sur chaque carte, rendre la réservation accessible depuis chaque carte de service, et laisser le vendeur choisir son service de réservation par défaut.

#### A. Badge « Ouvert / Fermé » du site marketplace ✅
- L'accueil public d'un compte de type **marketplace** affiche désormais un **badge vert « Ouvert maintenant » / rouge « Fermé maintenant »** calculé sur ses propres horaires (`tenant.horaires_json`, `getOpenState`), avec le créneau du jour, dans la barre d'infos (aux côtés des badges de réseau).

#### B. Bouton compte selon le rôle de la session ✅
- Le bouton de la navbar publique (`TenantNavbar`) adapte sa destination :
  - **client connecté** → espace client `/mon-compte` (site principal Zifek) ;
  - **vendeur connecté sur une marketplace** → espace vendeur `/vendor-dashboard` (route interne du sous-domaine) ;
  - non connecté → `/login-client` (libellé « Connexion »).
- Le menu déroulant est remplacé par une navigation directe + un bouton **Déconnexion** dédié.
- **Fichiers clés** : `src/pages/tenant/TenantNavbar.tsx`.

#### C. Nom de la boutique sur les cartes de contenu ✅
- `AnnonceCard` accepte une prop `sellerName` : le **nom de la boutique émettrice** s'affiche sous le titre de chaque produit / service / annonce.
- Affiché sur l'**accueil marketplace** (produits, services, annonces) et sur la **boutique d'un vendeur** (contenus + contenu à la une), ainsi que sur la fiche détaillée (autres contenus du vendeur).
- **Fichiers clés** : `src/components/feature/marketplace/AnnonceCard.tsx`, `src/pages/tenant/components/MarketplaceHome.tsx`, `src/pages/public/VendorShopPage.tsx`, `src/pages/public/DetailAnnoncePage.tsx`.

#### D. Bouton « Réserver » par carte de service ✅
- `AnnonceCard` accepte une prop `reserveHref` : les cartes de **service** affichent un bouton **« Réserver »** (destiné au service de réservation correspondant du vendeur).
- Le service ciblé est résolu par `resolveReserveServiceId` (correspondance exacte par nom → service par défaut → premier service disponible).
- **Fichiers clés** : `src/lib/marketplaceCatalog.ts` (`resolveReserveServiceId`), `src/pages/public/VendorShopPage.tsx`.

#### E. Service de réservation par défaut du vendeur ✅
- Nouveau sélecteur **« Service de réservation par défaut »** dans les Paramètres vendeur, stocké dans `merchant_home_config.default_booking_service_id` (clé = id du vendeur), réutilisé par la boutique et les cartes de service.
- Helpers `fetchVendorDefaultBookingService` / `setVendorDefaultBookingService`.
- **Fichiers clés** : `src/lib/marketplaceCatalog.ts`, `src/pages/tenant/vendeur/components/VendorSettings.tsx`.
- **Base** : aucune nouvelle table (réutilise `merchant_home_config` et `booking_services` ; policies INSERT/SELECT/UPDATE déjà présentes).
- **Vérifié** : code + **build ✅**. Non cliqué dans le navigateur.

### Phase 136 : Horaires du jour + réseaux sur les cartes vendeurs, parrainage/revendeurs, paiement FeexPay de l'abonnement & bascule OneSignal ✅
- **Objectif** : afficher en vitrine les horaires du jour et les réseaux sociaux de chaque boutique, mettre en place un système de parrainage (revendeurs / structures / commerces) avec commissions et mois gratuits, permettre le paiement de l'abonnement Zifek par FeexPay, et faire basculer tout le système de notifications sur OneSignal quand il est activé.

#### A. Horaires du jour + réseaux sociaux sur les cartes vendeurs ✅
- Les cartes de la **liste des vendeurs** (`MarketplaceSellersTag`) et des **vendeurs mis en avant** de l'accueil marketplace affichent désormais le **créneau du jour** (via `getOpenState`) et une rangée d'**icônes de réseaux sociaux** (Facebook, Instagram, TikTok, X, LinkedIn, YouTube), en plus du badge « Ouvert / Fermé » (déjà présent) et de la fiche boutique complète.
- **Fichiers clés** : `src/components/feature/template-tags/MarketplaceSellersTag.tsx`, `src/pages/tenant/components/MarketplaceHome.tsx`.

#### B. Parrainage, revendeurs & structures partenaires ✅
- **Base** : colonnes `users.code_parrainage`, `users.parrain_id`, `users.parrainage_mois_gratuits` ; tables `parrainage_codes` (code, type de partenaire, propriétaire, partenaire, pourcentage, mois gratuits, actif) et `parrainage_commissions` (code, parrain, filleul, montant, %, commission, statut) avec policies permissives ; type de compte **« Revendeur »** ajouté à `typecompte`.
- **Inscription** : champ **« Code de parrainage »** (facultatif) sur `/register` ; le parrain est résolu et enregistré, les mois gratuits offerts sont stockés. Un compte de type **Revendeur** reçoit automatiquement un **code généré**.
- **SuperAdmin → Codes de parrainage** (`/superadmin/parrainage`) : création / édition / activation / suppression de codes par type de partenaire (revendeur, structure, commerce), rattachement à un compte (recherche utilisateur), **pourcentage de commission** et **nombre de mois gratuits** ; en-tête statistiques (codes, commissions versées, parrains actifs) et **historique des commissions**.
- **Commissions** : à chaque abonnement réglé par un filleul, la commission du parrain (selon le pourcentage du code) est **créditée dans son portefeuille interne** (`users.solde` via `creditWallet`) et journalisée dans `parrainage_commissions`.
- **Abonnement** : bandeau **« X mois gratuits »** pour le filleul parrainé, appliqué à la première période.
- **Fichiers clés** : `src/lib/parrainage.ts`, `src/hooks/useAuth.tsx`, `src/pages/auth/register/page.tsx`, `src/pages/superadmin/parrainage/page.tsx`, `src/router/config.tsx`, `src/components/feature/SuperAdminLayout.tsx`, `src/pages/AbonnementPage.tsx`.

#### C. Paiement de l'abonnement par FeexPay ✅
- Les identifiants FeexPay (**Shop ID**, **Clé API**, **URL API**, callback) sont **modifiables dans SuperAdmin → Paramètres → Moyens de paiement** (`payment_providers.config`, provider `feexpay`).
- Edge function **`feexpay-checkout`** : lit les identifiants FeexPay côté serveur (clé de service), initie le paiement (`requesttopay`) et renvoie l'URL de paiement.
- Page **Abonnement** : quand le moyen choisi est **FeexPay**, un champ **numéro Mobile Money** apparaît ; à la validation, l'abonnement est enregistré puis l'utilisateur est **redirigé vers la page de paiement FeexPay**. Repli automatique sur l'enregistrement de la demande si FeexPay n'est pas configuré.
- **Fichiers clés** : `supabase/functions/feexpay-checkout/index.ts`, `src/pages/superadmin/settings/components/PaymentProvidersSettings.tsx`, `src/pages/AbonnementPage.tsx`.

#### D. Bascule OneSignal du système de notifications ✅
- Quand OneSignal est **activé et configuré** dans SuperAdmin → Paramètres, **tout le système de notification bascule dessus** : le push en arrière-plan et la demande d'autorisation passent par OneSignal, et le système interne (Web Push VAPID + notifications locales en double) est mis en veille. Sinon, le système **interne** (Web Push + notifications locales + badge) reste actif.
- **Fichiers clés** : `src/components/feature/PwaProvider.tsx`, `src/lib/onesignal.ts`.
- **Vérifié** : code + **build ✅**, edge function `feexpay-checkout` déployée. Non cliqué dans le navigateur (clés FeexPay à renseigner côté SuperAdmin).

### Phase 137 : Chat IA — catalogue marketplace visible, espace Revendeur, callback FeexPay & commissions dans le portefeuille ✅
- **Objectif** : rendre les produits/services des **vendeurs d'une marketplace** réellement visibles dans l'assistant IA (et dans la fiche commerce), proposer un **espace Revendeur** dédié, valider automatiquement les paiements FeexPay par **callback**, et afficher l'**historique des commissions de parrainage** dans le portefeuille.

#### A. Chat IA — catalogue marketplace (table `annonce`) ✅
- **Cause du bug** : le chat IA ne cherchait que dans `product_items`, `services` et `booking_services` ; les vendeurs d'une marketplace publient dans `annonce` (`type = 'produits' | 'services'`) → aucune offre trouvée, repli sur la liste des commerces de la ville.
- **Edge function `zifek-client-chat`** : nouvelle recherche `searchMarketplaceContents` (annonces publiées, produits + services) intégrée à la recherche générale, aux branches produits et aux branches services/réservations. Chaque résultat porte `source: 'marketplace'` et, dans `boutique`, la **marketplace du vendeur** (`marketplace: { id, name }`) résolue via `userwebsite` → `users`.
- **Fiche commerce (modal) `MerchantCardModal`** : charge désormais aussi les **annonces** du vendeur (produits dans l'onglet Produits, services dans l'onglet Services) en plus du catalogue classique, et affiche un badge **« Vend sur {marketplace} »**.
- **Cartes de résultats `ClientChatTab`** : badge marketplace sur chaque carte et dans la fiche détail ; la commande est envoyée au **vendeur** (`owner_id` = id du vendeur), reliée à la marketplace.
- **Fichiers clés** : `supabase/functions/zifek-client-chat/index.ts`, `src/lib/chatResult.ts` (`source`, `marketplace`), `src/lib/marketplaceCatalog.ts` (`fetchVendorMarketplace`), `src/pages/client/dashboard/components/{MerchantCardModal,ClientChatTab}.tsx`.

#### B. Statistiques du chat IA par marchand / marketplace ✅
- Nouvelle lib **`src/lib/aiChatStats.ts`** : agrège `ai_chat_product_events` (affichages, ouvertures, ajouts au panier, clients uniques, contenus les plus consultés, dernières interactions) pour **un ou plusieurs marchands**.
- Nouveau composant réutilisable **`AiChatStatsCard`** (`src/components/feature/marketplace/AiChatStatsCard.tsx`).
- Affiché dans le **dashboard vendeur** (onglet Statistiques → « Assistant IA (chat client) ») **et** dans le **dashboard marketplace** (agrégation de tous les vendeurs).

#### C. Espace « Revendeur » dédié ✅
- Nouvelle page **`/dashboard/revendeur`** (+ entrée de menu « Revendeur » après Portefeuille) : code(s) de parrainage (copie + partage WhatsApp / email), **filleuls**, et **historique complet des commissions** avec total gagné et statistiques.
- **Fichiers clés** : `src/pages/dashboard/revendeur/page.tsx`, `src/router/config.tsx`, `src/components/feature/DashboardLayout.tsx`.

#### D. Callback FeexPay (validation automatique) ✅
- `feexpay-checkout` crée désormais la demande d'abonnement **avant** le paiement et transmet une **référence unique** (`ZIFSUB-<id>-…`) + l'URL de callback vers la fonction.
- Nouvelle edge function publique **`feexpay-callback`** (`verify_jwt = false`) : retrouve l'abonnement par référence, le passe en **« payé »**, recalcule la prochaine échéance (mois gratuits parrainage inclus) et **crédite la commission du parrain** (portefeuille + journal). Idempotente, robuste aux formats de payload/statuts FeexPay.
- Page **Abonnement** : enregistre d'abord la souscription, envoie la référence, puis redirige vers la page de paiement.
- **Fichiers clés** : `supabase/functions/{feexpay-checkout,feexpay-callback}/index.ts`, `src/pages/AbonnementPage.tsx`.

#### E. Historique des commissions dans le portefeuille ✅
- Nouvelle section **« Commissions de parrainage »** dans `/dashboard/wallet` (liste filleul / code / abonnement / commission + total), alimentée par `listCommissionsForParrain`.
- **Fichier clé** : `src/pages/dashboard/wallet/page.tsx`.
-- **Vérifié** : code + **build ✅** ; edge functions `feexpay-callback` (nouvelle), `feexpay-checkout` et `zifek-client-chat` redéployées.

### Phase 138 : FeexPay — API v2 par pays/opérateur, sélection dynamique & webhook ✅
- **Objectif** : corriger l'intégration FeexPay pour coller à l'**API v2** (URL **par opérateur**), permettre au superadmin de **définir les identifiants d'URL de chaque pays/opérateur**, et adapter le flux de paiement (le « request to pay » v2 est un **push USSD**, pas une redirection).

#### A. Diagnostic
- L'ancien code appelait `POST {base}/api/transactions/requesttopay` avec l'entête `x-api-key` et une base `api.feexpay.me`/`sandbox-api.feexpay.me` → **incompatible avec la v2**.
- Doc v2 : `POST https://api-v2.feexpay.me/api/transactions/public/requesttopay/{operateur}` + `Authorization: Bearer <clé API>` ; corps `{ shop, amount, phoneNumber, first_name, last_name, description, callback_info }` ; montants en **XOF** (min 100 / max 2 000 000) ; réponse `{ reference, status: PENDING }`.

#### B. Réglages superadmin — pays & opérateurs ✅
- Nouveau panneau **`FeexPaySettingsPanel`** dans *Paramètres → Moyens de paiement → FeexPay* : sélection du **pays par défaut** + **opérateur par défaut**, **taux de conversion → XOF**, et **liste éditable des opérateurs par pays** (libellé, **identifiant d'URL** `…/requesttopay/{slug}`, activation/désactivation, ajout/suppression, aperçu de l'URL générée). La liste enregistrée (`config.networks`) fait foi ; sinon le catalogue par défaut s'applique.
- Champs FeexPay mis à jour : `public_key` = Shop ID, `config.api_key`, `config.api_url` (défaut `https://api-v2.feexpay.me`), `config.callback_url` (à recopier dans le tableau de bord FeexPay).

#### C. Lib `src/lib/feexpay.ts` ✅
- Catalogue **pays → opérateurs → slug d'URL** (Bénin mtn/moov/celtiis/coris, Togo moov/tmoney, Côte d'Ivoire mtn/moov/orange/wave, Sénégal orange/wave/free, Burkina moov/orange, Congo mtn/airtel), indicatifs téléphoniques, helpers : `resolveFeexPayNetworks`, `getFeexPayActiveCountries`, `buildFeexPayUrl`, `normalizeFeexPayPhone`, `computeFeexPayAmount`, `isFeexPayAmountValid`.

#### D. Edge function `feexpay-checkout` (v2) ✅
- URL construite sur l'opérateur choisi, entête `Authorization: Bearer`, payload v2, normalisation du numéro par pays, **conversion du montant en XOF** (taux) avec **bornes** 100 → 2 000 000, `callback_info` = référence interne. Renvoie `{ url?, status, reference, internalReference }` (plus de `url` pour un push USSD).

#### E. Edge function `feexpay-callback` ✅
- Appariement du paiement via `callback_info` **ou** la référence FeexPay (`.in('last_payment_id', candidates)`), repli sur l'id `ZIFSUB-…`, puis passage en « payé » + commission du parrain.

#### F. Page Abonnement ✅
- Sélecteurs **Pays** + **Opérateur** (chargés depuis le catalogue), champ **numéro Mobile Money**, aperçu du **montant XOF**. Si FeexPay renvoie une URL → redirection ; sinon **écran « Paiement en cours »** (validez sur votre téléphone) avec formule + référence.
- **Fichiers clés** : `src/lib/feexpay.ts`, `src/pages/superadmin/settings/components/{PaymentProvidersSettings,FeexPaySettingsPanel}.tsx`, `supabase/functions/{feexpay-checkout,feexpay-callback}/index.ts`, `src/pages/AbonnementPage.tsx`.
- **Vérifié** : code + **build ✅** ; edge functions `feexpay-checkout` et `feexpay-callback` **redéployées**.

### Phase 139 : Chat IA — services dans le modal, avis boutique, commande naturelle, vérif. paiement, historique d'abonnement & carte FeexPay ✅
- **Objectif** : compléter la fiche commerce du chat IA (services cliquables + avis), fiabiliser la commande/réservation en langage naturel (stock + ouverture), permettre de vérifier un paiement d'abonnement sans attendre, exposer l'historique des paiements au marchand, et ajouter le paiement par carte bancaire FeexPay.

#### A. Services cliquables dans la fiche commerce (modal) ✅
- Dans `MerchantCardModal`, l'onglet **Services** n'était pas cliquable (contrairement aux produits). Chaque service ouvre désormais un **détail dans le modal** (galerie, prix, description, boutique) avec un bouton **« Demander ce service »** (et « Réserver ce service » si le commerce a un calendrier), **sans lien externe**.
- Dans `ClientChatTab`, l'action d'un résultat service ouvre la **fiche boutique dans le modal** au lieu de rediriger vers une page externe.

#### B. Onglet « Avis » de la boutique (notes + sentiment) ✅
- Nouvelle lib `src/lib/vendorReviews.ts` : avis rattachés à la **boutique** (`core_reviews`, `entity_type = 'vendor_shop'`, `entity_id = commerceId`), **colonne `sentiment`** ajoutée à `core_reviews`.
- Nouvel onglet **Avis** dans `MerchantCardModal` : note moyenne + étoiles, formulaire de dépôt (étoiles **cliquables** 1→5 + sentiment **Positif / Mitigé / Négatif** + commentaire), liste des avis. Les avis sont publiés immédiatement et servent au **classement des meilleurs commerces/vendeurs** (`fetchVendorRating`, `fetchVendorRatings`, `fetchVendorReviews`).

#### C. Commande / réservation en langage naturel ✅
- La **vérification du stock** (`isOutOfStock`) et de **l'ouverture du commerce** (`src/lib/storeOpenStatus.ts`, à partir de `users.horaires_json` / `merchant_home_config.opening_hours`) est désormais faite **avant** d'ajouter un article au panier (`addProductToCart` renvoie un booléen). Un commerce fermé ou un produit en rupture → message clair, pas d'ajout.
- Le flux « mettre au panier puis **confirmer** la commande » reste centré sur le chat (récapitulatif + bouton « Confirmer la commande »), l'IA comprenant le langage naturel (réservation, nourriture, service, produit).

#### D. Bouton « Vérifier le statut » (paiement en cours) ✅
- Nouvelle Edge Function **`feexpay-status`** (publique) : relit l'abonnement (`package_subscriptions`) par référence et renvoie `paid` / `pending` / `failed` / `not_found`.
- Sur l'écran **« Paiement en cours »** de `/abonnement`, un bouton **« Vérifier le statut »** interroge le backend ; si le paiement est confirmé → activation ; sinon message d'attente. Plus besoin d'attendre le webhook.

#### E. Historique des paiements d'abonnement (dashboard marchand) ✅
- Nouvelle page **`/dashboard/abonnement`** (+ entrée de menu « Abonnement ») : KPI (total payé, abonnements confirmés, prochaine échéance) et tableau des paiements — **statut, référence, montant (devise + équivalent XOF), méthode, date**.

#### F. Paiement par carte bancaire FeexPay ✅
- `src/lib/feexpay.ts` : `card_enabled`, `card_url`, `buildFeexPayCardUrl` (URL de collecte carte, éditable ; défaut `…/requesttopay/card`).
- Panneau **Paramètres → Moyens de paiement → FeexPay** : interrupteur **« Paiement par carte bancaire »** + champ URL de collecte carte.
- Edge function **`feexpay-checkout`** : supporte `method = 'card'` (payload sans numéro, endpoint carte) en plus du Mobile Money ; renvoie l'URL de paiement si présente.
- Page `/abonnement` : sous-sélecteur **Mobile Money / Carte bancaire** (affiché si la carte est activée) ; carte → redirection vers la page sécurisée FeexPay.
- **Fichiers clés** : `src/lib/{vendorReviews,storeOpenStatus,feexpay}.ts`, `src/pages/client/dashboard/components/{MerchantCardModal,ClientChatTab}.tsx`, `src/pages/AbonnementPage.tsx`, `src/pages/dashboard/abonnement/page.tsx`, `src/pages/superadmin/settings/components/FeexPaySettingsPanel.tsx`, `supabase/functions/{feexpay-status,feexpay-checkout}/index.ts`.
- **Vérifié** : code + **build ✅** ; Edge Functions `feexpay-status` (nouvelle) et `feexpay-checkout` **déployées**. ⚠️ L'endpoint exact de la « Card collection » FeexPay reste **configurable** dans les réglages (doc partiellement opaque).

### Phase 140 : Notes moyennes visibles & classement des meilleurs vendeurs, suivi des abonnements FeexPay (SuperAdmin) ✅
- **Objectif** : rendre le **classement** des commerces/vendeurs visible partout (reposant sur les avis capitalisés en Phase 139), offrir au propriétaire de marketplace un écran de **classement** exploitable, et donner au SuperAdmin une vue de **tous les paiements d'abonnement FeexPay** (Mobile Money + carte) marchand par marchand.

#### A. Composant d'étoiles réutilisable ✅
- Nouveau `src/components/feature/marketplace/VendorRatingBadge.tsx` : note moyenne (5 étoiles) + volume d'avis, libellable en « Nouveau » sans avis, tailles `sm`/`md`. Utilisé pour rendre le classement visible sur toutes les cartes.

#### B. Note moyenne sur les cartes du chat IA ✅
- `ClientChatTab` charge les notes des boutiques présentes dans les résultats (une seule fois par boutique via `ratedIdsRef` + `fetchVendorRatings`) et affiche le badge à côté du nom de la boutique (cartes résultats **et** fiche commerce ouverte).

#### C. Note moyenne sur les cartes de la marketplace ✅
- `AnnonceCard` : nouvelle prop optionnelle `sellerRating` → badge près du nom du vendeur.
- Les cartes vendeurs chargent et affichent la note : `MarketplaceSellersTag`, `CategorySellersPage`, `MarketplaceHome` (vendeurs mis en avant), `VendorShopPage`, `DetailAnnoncePage`.

#### D. Onglet « Classement » du dashboard marketplace ✅
- `src/pages/dashboard/marketplace/page.tsx` : nouvel onglet **Classement** listant les vendeurs triés par **note moyenne** puis **volume d'avis** (médaille pour le top 3), avec badge d'étoiles et nombre d'annonces. Les notes sont chargées via `fetchVendorRatings`.

#### E. SuperAdmin — « Mes abonnements » ✅
- Nouvelle page **`/superadmin/subscriptions`** (nav « Mes abonnements ») : KPI (encaissé en XOF, abonnements payés, en attente, paiements FeexPay, marchands), filtres **statut / moyen / recherche** (marchand, email, référence) et tableau **Date · Marchand · Formule · Moyen · Montant (devise + XOF) · Référence · Statut**. Le **sous-moyen FeexPay** (Mobile Money / Carte bancaire) est distingué.
- Tag du sous-moyen enregistré dans la note d'abonnement à la création (`AbonnementPage`), pour un suivi fiable côté SuperAdmin.
- **Fichiers clés** : `src/components/feature/marketplace/VendorRatingBadge.tsx`, `src/pages/client/dashboard/components/ClientChatTab.tsx`, `src/components/feature/marketplace/AnnonceCard.tsx`, `src/components/feature/template-tags/MarketplaceSellersTag.tsx`, `src/pages/public/{CategorySellersPage,VendorShopPage,DetailAnnoncePage}.tsx`, `src/pages/tenant/components/MarketplaceHome.tsx`, `src/pages/dashboard/marketplace/page.tsx`, `src/pages/superadmin/subscriptions/page.tsx`, `src/pages/AbonnementPage.tsx`, `src/router/config.tsx`, `src/components/feature/SuperAdminLayout.tsx`.
- **Vérifié** : code + **build ✅**.

### Phase 141 : Nettoyage de la collision d'ID « Vendeur » (7 vs 9) & décisions 100 % par ID ✅
- **Objectif** : supprimer la collision d'ID du type « Vendeur » (l'ID 7 servait à la fois de « vendeur » et de « Mixte ») en prenant la table `typecompte` comme **source de vérité**, sécuriser les comptes existants sans en casser aucun, et garantir que plus aucune décision ne se base sur le **libellé** d'un type de compte.

#### A. Constat (vérifié en base) ✅
- Table `typecompte` : `2`=Restauration, `3`=Boutique, `4`=Services, `5`=Mode et couture, `6`=Client, **`7`=Mixte (Produit + Service)**, `8`=Developers, **`9`=vendeur** (page `becomeseller`), `10`=Salon, `11`=Beauté, `12`=Expédition, `13/14/15`=Marketplace, `47`=Revendeur.
- `users` en `typecompte=7` : 2 en « Mixte ( Produit + Service) » (vrais mixtes) + 2 en « Vendeur » (vendeurs mal typés). Aucun compte en `typecompte=9`.
- Le code utilisait `TYPE_COMPTE_VENDEUR = 7` (inscription + détection) → collision avec « Mixte ».

#### B. Migration (sécurisation de l'existant) ✅
- `UPDATE users SET typecompte = 9 WHERE typecompte = 7 AND type = 'Vendeur'` → les 2 vendeurs passent sur l'ID 9 ; les 2 vrais « Mixte » restent sur 7.
- `UPDATE userwebsite SET typecompte = 9 ...` → l'appartenance marketplace du vendeur suit le même ID.
- Vérifié après migration : `7` ne contient plus que du « Mixte », `9` contient les vendeurs.

#### C. Code aligné sur la table ✅
- `src/lib/marketplace.ts` : `TYPE_COMPTE_VENDEUR = 9` (+ nouveau `TYPE_COMPTE_MIXTE = 7` documenté). Détection vendeur (`TenantNavbar`, `vendeur/page.tsx`) et inscription (`useAuth.registerVendeur`) sur l'ID 9.
- `getStoreCapabilities` : `7` reste « Mixte » ; un vendeur (9) garde le comportement adaptatif (produits + services), résultat inchangé.

#### D. Fin des décisions par libellé ✅
- `src/lib/accountType.ts` : nouveau `TYPE_COMPTE_CLIENT = 6` (ID stable).
- `DashboardLayout` : QR de compte basé sur `typecompte === TYPE_COMPTE_CLIENT` (au lieu de `type === 'Client'`).
- `src/lib/networks.ts` : exclusion des clients basée sur `typecompte !== 6` (libellé seulement en repli si l'ID est absent).
- Audit complet : plus aucune comparaison `type === 'Vendeur' / 'Boutique' / 'Mixte'…` ; les replis par mot-clé restants sont secondaires (l'ID est prioritaire) → renommer un type ne casse rien.
- **Vérifié** : code + **build ✅**.

### Phase 142 : Formules d'abonnement éditables, catégorie mère des contenus, sous-catégorie vendeur & capacités pilotées par `typecompte` ✅
- **Objectif** : (1) rendre les formules d'abonnement Zifek pilotables par le SuperAdmin (prix, mois gratuits, formule sur devis) ; (2) afficher et filtrer les vendeurs d'une catégorie par sous-catégorie / ville / recherche ; (3) stocker la catégorie **mère** d'un contenu rangé en sous-catégorie ; (4) afficher une sous-catégorie à l'inscription vendeur (et la rendre modifiable dans les paramètres) ; (5) piloter les capacités de boutique par la table `typecompte` au lieu de listes d'ID en dur.

#### A. Formules d'abonnement (SuperAdmin) ✅
- Colonnes ajoutées à `package` : `description`, `mois_gratuits`, `actif`, `ordre`, `features` (jsonb), `personnalise`.
- Formules seedées : **Starter 35 DHS**, **Pro 50 DHS**, **Business 100 DHS**, **Personnalisé** (sur devis → contacter le service client Zifek).
- Nouvelle lib `src/lib/subscriptionPlans.ts` (fetch/create/update/delete).
- Nouvelle page **/superadmin/plans** (`Formules d'abonnement`) : édition des prix, mois gratuits, avantages, ordre, activation et formule « sur devis ». Entrée de menu + route ajoutées.
- `src/pages/AbonnementPage.tsx` lit désormais les formules de la base (au lieu d'un repli en dur) : prix, mois offerts, description, et écran « Contacter le service client » pour la formule personnalisée.

#### B. Catégorie mère des contenus ✅
- Colonne `annonce.idcategorie_parent` (renseignée automatiquement quand une sous-catégorie est choisie dans `VendorProductForm`).
- La page catégorie et le catalogue marketplace incluent les contenus dont la catégorie **mère** correspond (un produit en sous-catégorie remonte dans la catégorie parente).

#### C. Page catégorie + filtres ✅
- `src/pages/public/CategorySellersPage.tsx` : recherche par nom, filtre par **sous-catégorie** (puces) et par **ville**, vendeurs dérivés des contenus filtrés.

#### D. Sous-catégorie vendeur ✅
- Colonnes `userwebsite.souscategorie_id` / `souscategorie_nom`.
- `VendeurRegisterPage` : catégorie racine + **sous-catégorie conditionnelle** (affichée uniquement si la catégorie en possède). `useAuth.registerVendeur` enregistre la sous-catégorie.
- `VendorSettings` : nouvelle carte **Catégorie de la boutique** (catégorie + sous-catégorie modifiables).

#### E. Capacités pilotées par `typecompte` ✅
- Colonne `typecompte.capacites` (produits / services / mixte / marketplace / restauration / client / autre), renseignée pour chaque type existant.
- Nouvelle lib `src/lib/accountCapabilities.ts` (cache hydraté au démarrage dans `App.tsx`).
- `getStoreCapabilities` et `isMarketplaceAccount` lisent d'abord les capacités officielles, avec repli libellé tant que le cache n'est pas chargé → **tout nouveau type créé est reconnu automatiquement**.
- SuperAdmin « Types de compte » : champ **Capacité de boutique** (create/update) + edge function `manage-account-types` mise à jour et redéployée.
- **Fichiers clés** : `src/lib/{subscriptionPlans,accountCapabilities,accountType,marketplace,marketplaceCatalog,accountTypes}.ts`, `src/pages/superadmin/plans/page.tsx`, `src/pages/superadmin/account-types/page.tsx`, `src/pages/AbonnementPage.tsx`, `src/pages/public/CategorySellersPage.tsx`, `src/pages/tenant/VendeurRegisterPage.tsx`, `src/pages/tenant/vendeur/components/{VendorProductForm,VendorSettings}.tsx`, `src/components/feature/SuperAdminLayout.tsx`, `src/router/config.tsx`, `supabase/functions/manage-account-types/index.ts`.
- **Vérifié** : code + **build ✅** + migrations exécutées. Non testé au clic dans le navigateur.

### Phase 143 : Inscription vendeur (catégories réparées + sous-catégorie), migration des vendeurs au re-parentage, compteur de mois gratuits & sous-catégorie affichée ✅
- **Objectif** : (1) réparer les catégories disparues à l'inscription vendeur (`/vendeur/inscription`) et y afficher les **catégories populaires** du site public avec sous-catégorie conditionnelle ; (2) quand la marketplace transforme une catégorie **principale** en **sous-catégorie**, faire hériter tous ses vendeurs (nouvelle catégorie principale = le parent, sous-catégorie = l'ancienne principale) ; (3) afficher un **compteur de mois gratuits** sur « Mon abonnement » du marchand ; (4) afficher la **sous-catégorie déclarée** du vendeur sur sa boutique publique et sur les cartes vendeur.

#### A. Inscription vendeur — catégories réparées ✅
- **Cause** : en base les catégories **racines** ont `parent_id = 0` (pas `null`) ; la page filtrait `parent_id == null` → **toutes** les catégories étaient exclues (liste vide).
- `VendeurRegisterPage` charge désormais les catégories via `fetchMarketplaceCategories` (mêmes données que le site public → « catégories populaires »), et détecte les racines via `parent_id == null || Number(parent_id) === 0`.
- Le champ **Sous-catégorie** s'affiche automatiquement si la catégorie choisie en possède ; sinon il reste masqué.

#### B. Re-parentage : migration des vendeurs ✅
- Nouvelle fonction `migrateVendorsOnReparent(commerceId, categoryId, newParentId)` dans `src/lib/marketplaceCategories.ts` : met à jour `userwebsite` (scopé par `idcommerce`) — `categorie_id` → parent, `categorie_nom` → nom du parent, `souscategorie_id` → catégorie, `souscategorie_nom` → nom de la catégorie. **Idempotent**.
- `CategoryManager.save()` appelle cette migration dès qu'une catégorie est enregistrée avec une **catégorie parente** → la marketplace peut réorganiser librement, les vendeurs héritent du changement.

#### C. Compteur de mois gratuits (« Mon abonnement ») ✅
- Nouvelle carte **« Mois gratuits »** sur `/dashboard/abonnement` : total = mois offerts par la **formule** rattachée (`package.mois_gratuits`, matchée au plan de l'abonnement) + mois offerts par **parrainage** (`users.parrainage_mois_gratuits`), avec un encart détaillant la répartition.

#### D. Sous-catégorie déclarée affichée ✅
- Nouveau helper `fetchVendorCategoryLabels(marketplaceId, userIds)` (une seule requête `userwebsite`).
- **Boutique publique** (`VendorShopPage`) : badge de **catégorie principale** + badge de **sous-catégorie** (via `fetchVendorRelation`).
- **Cartes vendeur** : `MarketplaceSellersTag`, `CategorySellersPage` et le bloc « Vendeurs mis en avant » de `MarketplaceHome` affichent une pastille de sous-catégorie.

- **Fichiers clés** : `src/pages/tenant/VendeurRegisterPage.tsx`, `src/lib/marketplaceCategories.ts`, `src/pages/dashboard/marketplace/components/CategoryManager.tsx`, `src/lib/marketplaceCatalog.ts`, `src/pages/public/VendorShopPage.tsx`, `src/components/feature/template-tags/MarketplaceSellersTag.tsx`, `src/pages/public/CategorySellersPage.tsx`, `src/pages/tenant/components/MarketplaceHome.tsx`, `src/pages/dashboard/abonnement/page.tsx`.
- **Vérifié** : code + **build ✅**. Non testé au clic dans le navigateur.

### Phase 144 : Reconnaissance vendeur par marketplace, migration typecompte 9, badge mois gratuits d'en-tête & compteur vendeurs par catégorie ✅
- **Objectif** : (1) réparer la reconnaissance des vendeurs créés sur une marketplace (ils n'étaient plus reconnus comme vendeurs **sur ce site**) ; (2) garantir qu'un compte vendeur créé sur une marketplace a le `typecompte = 9` (vendeur) **globalement**, tout en n'ayant l'accès au tableau de bord vendeur **que sur le site où il s'est inscrit** ; (3) afficher un badge **« X mois gratuits »** directement dans l'en-tête du dashboard marchand ; (4) afficher un **compteur de vendeurs par catégorie/sous-catégorie** dans la gestion des catégories.

#### A. Reconnaissance vendeur — basée sur le rattachement à la marketplace ✅
- **Cause** : la navbar publique (`TenantNavbar`) et la page `/vendor-dashboard` (`VendeurEspacePage`) décidaient la qualité de « vendeur » uniquement via `user.typecompte === TYPE_COMPTE_VENDEUR` (9) **au niveau global** → les vendeurs dont le compte était resté en `typecompte = 7` (ou d'anciens comptes) n'étaient plus reconnus, et un vendeur d'une autre marketplace l'aurait été à tort partout.
- `TenantNavbar` : nouveau state `isVendorHere`, résolu par `fetchVendorRelation(tenant.id, user.id)` → le lien **« Mon tableau de bord »** (et le routage du bouton compte vers `/vendor-dashboard`) n'apparaissent que si le compte possède un **rattachement `userwebsite` avec CETTE marketplace**. Sinon, c'est **« Vendre »** (`/vendeur/inscription`) qui s'affiche.
- `VendeurEspacePage` : `isVendorOnThisSite = !!relation` (relation de la marketplace courante) ; nouvel état `relationLoading` pour éviter le clignotement du garde. Un compte vendeur d'**une autre** marketplace voit désormais un message explicite (« Votre espace vendeur est rattaché à la marketplace où vous avez créé votre compte ») et **pas** le tableau de bord — l'accès est donc **strictement limité au site d'inscription**.

#### B. Typecompte 9 pour tout vendeur de marketplace ✅
- L'inscription vendeur (`registerVendeur`) attribue déjà `typecompte = TYPE_COMPTE_VENDEUR` (= 9) et crée le rattachement `userwebsite` en 9.
- **Migration de données** : les comptes vendeurs mal typés ont été passés en `typecompte = 9` (`UPDATE users SET typecompte = 9 WHERE type = 'Vendeur' AND typecompte <> 9`, sans toucher aux vrais « Mixte » en 7). Les rattachements `userwebsite` correspondants ont été alignés sur 9. Vérifié : les 3 comptes vendeurs sont en 9.

#### C. Badge « X mois gratuits » dans l'en-tête du dashboard ✅
- `DashboardLayout` calcule désormais `freeMonths` = mois offerts par la **formule** (match du plan d'abonnement sur `package.mois_gratuits`) + mois offerts par **parrainage** (`users.parrainage_mois_gratuits`).
- Nouveau badge **« N mois gratuit(s) »** affiché dans l'en-tête (à côté du badge de rôle), cliquable → `/dashboard/abonnement`, visible **sans ouvrir** la page « Mon abonnement ».

#### D. Compteur de vendeurs par catégorie / sous-catégorie ✅
- Nouvelle fonction `fetchCommerceCategoryVendorCounts(commerceId)` (`src/lib/marketplaceCategories.ts`) : compte, depuis `userwebsite` (scopé `idcommerce`), les vendeurs par **catégorie principale** (`categorie_id`) et par **sous-catégorie** (`souscategorie_id`).
- La page **Gestion des catégories** (`CategoryManager`) charge ces compteurs et affiche une **pastille « N vendeur(s) »** sur chaque catégorie (principale **ou** sous-catégorie) → permet de repérer en un coup d'œil les catégories à réorganiser.

- **Fichiers clés** : `src/pages/tenant/TenantNavbar.tsx`, `src/pages/tenant/vendeur/page.tsx`, `src/hooks/useAuth.tsx` (déjà en 9), `src/lib/marketplaceCategories.ts`, `src/pages/dashboard/marketplace/components/CategoryManager.tsx`, `src/components/feature/DashboardLayout.tsx`.
- **Migration de données** : `UPDATE users SET typecompte = 9 WHERE type = 'Vendeur' AND typecompte <> 9` ; `UPDATE userwebsite SET typecompte = 9 WHERE iduser IN (SELECT id FROM users WHERE type = 'Vendeur')`.
- **Vérifié** : code + **build ✅** + migration exécutée et recontrôlée. Non testé au clic dans le navigateur.

### Phase 145 : Catégorie/sous-catégorie du vendeur dans les paramètres, approbation automatique des vendeurs, catégories produits partagées & sélection catégorie/sous-catégorie des contenus ✅
- **Objectif** : dans `vendor-dashboard → Paramètres → Informations de la boutique`, permettre au vendeur de changer manuellement sa **catégorie** et sa **sous-catégorie** (même fonctionnement que la page « Devenir vendeur ») ; permettre à la marketplace de choisir si les vendeurs sont **approuvés automatiquement** ou **en attente** ; faire remonter dans `dashboard/marketplace` les catégories créées dans `dashboard/products` ; et enregistrer chaque produit/service/annonce avec **l'id de sa catégorie ET de sa sous-catégorie**, en affichant les sous-catégories dans le formulaire.

#### A. Normalisation des catégories (racines & type) ✅
- **Cause 1** : les catégories racines créées depuis `dashboard/products` ont `parent_id = 0` (alors que la gestion marketplace utilise `null`) → le repérage des racines échouait (filtre `parent_id == null`) et les catégories s'affichaient comme des sous-catégories orphelines (« — Boutique »).
- **Cause 2** : les catégories produits sont taguées `type = 'produit'` (singulier), alors que la gestion marketplace compare aux buckets `produits` / `services` / `autres` → aucune catégorie produits n'apparaissait dans `dashboard/marketplace`.
- `fetchCommerceCategories` (`src/lib/marketplaceCategories.ts`) **normalise** désormais `parent_id` (0 → null) et `type` via le nouveau helper `normalizeCommerceCategoryType` (`produit*` → `produits`, `service*` → `services`, sinon `autres`). Ce correctif répare d'un coup les paramètres vendeur, le formulaire de contenu, la page catégorie et la gestion marketplace.

#### B. Paramètres vendeur — catégorie & sous-catégorie dans « Informations de la boutique » ✅
- `VendorSettings` charge désormais les catégories via `fetchMarketplaceCategories` (les **mêmes** que le site public / la page « Devenir vendeur ») au lieu de la table commerce. Les champs **Catégorie** et **Sous-catégorie** (affiché seulement si la catégorie en possède) sont intégrés **directement dans le formulaire « Informations de la boutique »** ; l'enregistrement met à jour à la fois le profil (`updateVendorShopProfile`) **et** le rattachement marketplace (`updateVendorCategory`). L'ancienne carte de catégorie séparée a été retirée.

#### C. Approbation automatique des vendeurs (réglage marketplace) ✅
- **Nouvelle table** `marketplace_settings` (`idcommerce` PK, `auto_approve_vendors` boolean, `updated_at`) + RLS permissive alignée sur le reste de la plateforme.
- Nouvelle lib `src/lib/marketplaceSettings.ts` (`fetchMarketplaceSettings`, `setMarketplaceAutoApprove`).
- `dashboard/marketplace` : **carte de réglage** « Approbation des vendeurs » (bascule Autonome / Manuelle) en tête de page, persistée par marketplace.
- `registerVendeur` (`useAuth`) lit ce réglage : si actif → rattachement créé en `validation = 'approuve'` (vendeur visible immédiatement) ; sinon → `validation = 'en_attente'` (validation manuelle par le propriétaire).

#### D. Catégories produits partagées avec la marketplace ✅
- Grâce à la normalisation du `type` (A), les catégories créées dans `dashboard/products` (idcommerce du marchand) apparaissent **aussi** dans `dashboard/marketplace → Catégories` comme catégories de la marketplace (bucket « Produits »), racines et sous-catégories correctement hiérarchisées.

#### E. Formulaire de contenu vendeur — catégorie + sous-catégorie ✅
- `VendorProductForm` (produit / service / annonce) remplace l'ancien sélecteur unique par **deux champs** : **Catégorie** (racines) et **Sous-catégorie** (sous-catégories de la catégorie choisie, affichée seulement s'il y en a) — même fonctionnement que la page « Devenir vendeur ».
- À l'enregistrement : `annonce.idcategorie` = la sous-catégorie si choisie, sinon la catégorie ; `annonce.idcategorie_parent` = la catégorie parente quand une sous-catégorie est choisie. Le contenu est donc enregistré avec **l'id de sa catégorie ET de sa sous-catégorie**, et apparaît dans les deux.

- **Fichiers clés** : `src/lib/marketplaceCategories.ts`, `src/lib/marketplaceSettings.ts` (nouveau), `src/pages/tenant/vendeur/components/{VendorSettings,VendorProductForm}.tsx`, `src/pages/dashboard/marketplace/page.tsx`, `src/hooks/useAuth.tsx`.
- **Migration** : `CREATE TABLE marketplace_settings (idcommerce integer PRIMARY KEY, auto_approve_vendors boolean NOT NULL DEFAULT false, updated_at timestamptz DEFAULT now())` (+ RLS).
- **Vérifié** : code + **build ✅**. Non testé au clic dans le navigateur.

### Phase 146 : Chat IA client contextuel (ville seule = raffinement), rupture/indisponibilité des contenus vendeur & diagnostic domaine ✅
- **Objectif** : (A) faire que l'assistant IA du compte client (`/mon-compte`) **comprenne le contexte** — après « je veux acheter des baskets », un simple « je suis à Fès » doit garder le sujet (baskets) et appliquer la nouvelle ville, au lieu de changer de catégorie ; (B) permettre aux vendeurs `vendor-dashboard` de marquer un produit/service/annonce **en rupture de stock / non disponible** ; (C) diagnostiquer le domaine personnalisé `www.afrosouk.com` qui renvoie un 404.

#### A. Chat IA — contexte multi-tours & filtre par ville ✅
- **Cause** : `searchProducts` (catalogue `product_items`) **ne filtrait pas** par ville, et l'intention/catégorie **n'était pas reportée** d'un tour à l'autre → sur « je suis à Fès », l'IA basculait sur des services (`search_services` du fallback).
- **Reprise de contexte** (`supabase/functions/zifek-client-chat`) : nouveau `subjectTerms()` (retire les noms de villes et les tournures de précision via `LOCATION_NOISE`) et `lastPriorSubject()` (dernier message utilisateur porteur d'un vrai sujet). Si le message courant ne contient **aucun sujet** mais une ville, on **conserve les termes et l'intention de la recherche précédente** et on applique simplement la ville.
- **Filtrage par ville des produits** : `searchProducts(supabase, terms, location)` filtre désormais par ville/pays du produit **ou** du vendeur (accent-insensible, `normLoc`) ; les produits sans localisation connue restent affichés.
- **Règle ajoutée au prompt système** : conserver la recherche précédente quand l'utilisateur ne précise qu'un lieu, sans changer de nature (produits ↔ services ↔ réservations).

#### B. Rupture de stock / indisponibilité des contenus vendeur ✅
- **Colonne ajoutée** à `annonce` : `disponible boolean DEFAULT true` (non destructif).
- Nouveaux helpers `isAnnonceUnavailable()` et `setAnnonceDisponible()` (`src/lib/marketplaceCatalog.ts`) ; `disponible` propagé dans le type `MarketplaceAnnonce`, `ANNONCE_COLUMNS` et toutes les sélections.
- **Formulaire vendeur** (`VendorProductForm`) : case **« En rupture de stock / non disponible »** (le contenu reste visible mais ne peut plus être commandé).
- **Carte vendeur** (`vendor-dashboard`) : **bouton de bascule** disponible/indisponible + badge rouge « Rupture / indisponible ».
- **Affichage public** : badge « Indisponible » sur les cartes marketplace (`AnnonceCard`) et sur la fiche contenu (`DetailAnnoncePage`), avec **blocage des boutons Commander / Ajouter au panier**.
- **Chat IA** : un contenu `disponible = false` est exposé comme `stock_tracking_enabled = true, stock = 0` → l'assistant affiche « Rupture de stock » et bloque l'ajout au panier.

#### C. Diagnostic du domaine personnalisé (404) ✅
- En base, la ligne `websitedomain` de `www.afrosouk.com` (user 134) est **`is_active = true`**, `hostname_status = active`, `ssl_status = active`, `verified = true` : côté plateforme Zifek (résolution hostname → tenant, `useTenant.resolveCustomDomain`) **tout est correct**.
- Le 404 provient donc de la **couche hébergement / DNS** (le domaine n'est pas encore routé vers l'application publiée), pas du code métier. Piste : finaliser l'attachement du domaine via la **configuration de domaine de publication** et vérifier la propagation DNS (CNAME `www` → `domains.zifek.fr`, aucun enregistrement A en conflit).

- **Fichiers clés** : `supabase/functions/zifek-client-chat/index.ts` (déployée), `src/lib/marketplaceCatalog.ts`, `src/pages/tenant/vendeur/components/VendorProductForm.tsx`, `src/pages/tenant/vendeur/page.tsx`, `src/components/feature/marketplace/AnnonceCard.tsx`, `src/pages/public/DetailAnnoncePage.tsx`.
- **Migration** : `ALTER TABLE annonce ADD COLUMN IF NOT EXISTS disponible boolean DEFAULT true`.
- **Vérifié** : code + **build ✅**. Edge Function `zifek-client-chat` redéployée. Non testé au clic dans le navigateur.

### Phase 147 : Catégories vendeur à 3 niveaux, sous-sous-catégories éditables, lien boutique sur le domaine perso & redirection vendeur à la connexion ✅
- **Objectif** : (A) ajouter un **3e niveau** de catégorie (catégorie → sous-catégorie → sous-sous-catégorie) dans les paramètres vendeur ; (B) permettre de **créer des sous-sous-catégories** dans « Gérer les catégories » ; (C) faire que « Ma boutique publique » / « Copier le lien » du vendeur pointent vers le **domaine personnalisé de la marketplace** s'il est configuré ; (D) rediriger un **vendeur** se connectant via `/login-client` vers `/vendor-dashboard` s'il a le statut vendeur sur cette marketplace.

#### A. Paramètres vendeur — 3e niveau de catégorie ✅
- **Colonnes ajoutées** à `userwebsite` : `soussouscategorie_id integer`, `soussouscategorie_nom varchar(255)` (non destructif).
- `VendorSettings` (Informations de la boutique) : cascade de **3 sélecteurs** — **Catégorie** → **Sous-catégorie** (si la catégorie en possède) → **Sous-sous-catégorie** (si la sous-catégorie en possède). Exemple : Boutique → Beauté & Santé → Salon de coiffure. L'enregistrement sauve les **3 niveaux** d'ids et de noms.
- `marketplaceCatalog` : `VendorRelation` étendue (`soussouscategorieId`, `soussouscategorieNom`), `fetchVendorRelation` lit les nouvelles colonnes, `updateVendorCategory` accepte un 6e/7e paramètre (id + nom du 3e niveau).

#### B. « Gérer les catégories » — sous-sous-catégories ✅
- `CategoryManager` : rendu **récursif** (niveaux illimités, badge « Sous-catégorie » / « Sous-sous-catégorie »), **bouton d'ajout d'enfant à chaque niveau**, flèches de réordonnancement à chaque niveau.
- Sélecteur **« Catégorie parente »** avec **arbre aplati et indentation** (`flatTree`), et **anti-cycle** (on ne peut pas choisir une catégorie elle-même ni l'un de ses descendants comme parent).
- Titre du modal contextuel : « Nouvelle catégorie » / « Sous-catégorie de : X » / « Sous-sous-catégorie de : X ».

#### C. Lien boutique = domaine perso de la marketplace ✅
- Nouveau helper `fetchActiveCustomDomain(userId)` (`src/lib/customDomain.ts`) : renvoie le hostname du domaine **actif** (hostname + SSL `active`, `is_active`) ou `null`.
- `vendor-dashboard` : « **Ma boutique publique** » (converti en `<a href>` pleine URL) et « **Copier le lien** » utilisent `https://<domaine-perso>` quand la marketplace a un domaine actif, sinon l'origine courante (sous-domaine Zifek).

#### D. Redirection vendeur à la connexion ✅
- `/login-client` : la redirection après connexion passe par un helper unique. Un compte **typecompte 9 (vendeur)** rattaché à **cette** marketplace (via `fetchVendorRelation`) est envoyé vers `/vendor-dashboard` ; sinon vers `/dashboard`. SuperAdmin / client (6) / développeur (8) inchangés.

- **Fichiers clés** : `src/pages/tenant/vendeur/components/VendorSettings.tsx`, `src/lib/marketplaceCatalog.ts`, `src/pages/dashboard/marketplace/components/CategoryManager.tsx`, `src/lib/customDomain.ts`, `src/pages/tenant/vendeur/page.tsx`, `src/pages/auth/login-client/page.tsx`.
- **Migration** : `ALTER TABLE userwebsite ADD COLUMN IF NOT EXISTS soussouscategorie_id integer` ; `... ADD COLUMN IF NOT EXISTS soussouscategorie_nom character varying(255)`.
- **Vérifié** : code + **build ✅**. Non testé au clic dans le navigateur.

### Phase 148 : 3e niveau de catégorie partout (contenus, cartes, recherche), stats vendeur avec réservations, abonnement à l'inscription & Entité centrale repliable côté services ✅
- **Objectif** : (A) propager le 3e niveau de catégorie dans le **formulaire de contenu du vendeur** (produit/service/annonce), l'**affichage** (cartes + boutique publique) et la **recherche par catégorie** ; (B) faire que les **stats du dashboard vendeur** comptabilisent aussi les **réservations de services** et leurs montants ; (C) attribuer un **abonnement Zifek par défaut (35 MAD)** à chaque **nouveau client** à l'inscription, avec les **mois d'essai définis par le SuperAdmin** ; (D) déplacer l'**Entité centrale** de `/dashboard/services/new` dans une section **« Options avancées » repliable** (comme `/dashboard/products/new`) ; (E) gérer les **catégories de services sur 3 niveaux**.

#### A. 3e niveau de catégorie — contenus, affichage & recherche ✅
- **Colonne ajoutée** à `annonce` : `idcategorie_grandparent integer` (non destructif). Un contenu enregistre désormais la **catégorie la plus profonde** + son **parent** + son **grand-parent** → il apparaît dans toute la hiérarchie (racine → sous → sous-sous).
- **Formulaire vendeur** (`VendorProductForm`) : cascade de **3 sélecteurs** — Catégorie → Sous-catégorie → Sous-sous-catégorie ; l'initialisation remonte la chaîne des ancêtres en édition et depuis la catégorie principale du vendeur.
- **`marketplaceCatalog`** : `MarketplaceAnnonce` expose `idcategorie_grandparent` ; `VendorCategoryLabels` + `fetchVendorCategoryLabels` lisent `soussouscategorie_id/_nom` ; colonnes étendues dans tous les `select` concernés.
- **Boutique publique** (`VendorShopPage`) : badge **sous-sous-catégorie** du vendeur ajouté à côté de la catégorie et de la sous-catégorie.
- **Catégories publiques** (`CategorySellersPage`) : contenu d'une catégorie = racine **ou** sous **ou** sous-sous (via `idcategorie_grandparent`) ; **rangée de puces de sous-sous-catégories** (3e niveau) quand une sous-catégorie en possède ; badges sous-cat + sous-sous-cat sur les cartes vendeur.

#### B. Stats vendeur — réservations de services & montants ✅
- Nouveau `fetchVendorReservationStats(vendorId)` (`vendorNotifications.ts`) : liste les `booking_services` du vendeur, leurs `booking_appointments`, et **estime le montant** d'une réservation en faisant correspondre le nom du service réservé à un **contenu « service »** publié par le vendeur (prix repris).
- `VendorOverview` : les réservations sont converties en **événements de revenu** → comptabilisées dans le **chiffre d'affaires**, la **moyenne/jour** et le **graphique de ventes** ; nouvelle **carte « Réservations »** (nombre + montant) cliquable vers l'onglet Réservations.
- `vendor/page.tsx` : charge `fetchVendorReservationStats` et le transmet à la vue d'ensemble.

#### C. Abonnement Zifek par défaut à l'inscription ✅
- `useAuth.register` : après création du compte, la **formule d'entrée** (`package` active, non personnalisée, prix le plus bas — ex. **Starter = 35 MAD**) est rattachée au compte (`users.package`), avec **activation du pack** (`user_packs`, `date_debut`/`date_fin`) et une ligne d'**historique d'abonnement** (`package_subscriptions`, statut `trial` si des mois offerts, sinon `pending`).
- La **période d'essai** provient des **mois gratuits** (`package.mois_gratuits`) définis par le **SuperAdmin** sur la formule. Best-effort : n'interrompt jamais l'inscription.

#### D. Services (nouveau) — Entité centrale dans « Options avancées » ✅
- `/dashboard/services/new` : le bloc **« Entité centrale »** (durée, statut, employé, type de lieu, réservation, tags, traductions) est déplacé dans une section **« Options avancées » repliable** (repliée par défaut), alignée sur `/dashboard/products/new`.

#### E. Catégories de services sur 3 niveaux ✅
- `SortableCategoryItem` : nouvelle prop **`depth`** (0/1/2) → indentation et couleur de filet par niveau.
- `/dashboard/services` (« Gérer les catégories ») : arbre **récursif sur 3 niveaux**, sélecteur **« Catégorie parente »** hiérarchique (indenté, avec **anti-cycle** excluant la catégorie et ses descendants), création de sous-sous-catégories par simple sélection d'une sous-catégorie comme parent.

- **Fichiers clés** : `src/pages/tenant/vendeur/components/VendorProductForm.tsx`, `src/lib/marketplaceCatalog.ts`, `src/pages/public/VendorShopPage.tsx`, `src/pages/public/CategorySellersPage.tsx`, `src/lib/vendorNotifications.ts`, `src/pages/tenant/vendeur/components/VendorOverview.tsx`, `src/pages/tenant/vendeur/page.tsx`, `src/hooks/useAuth.tsx`, `src/pages/dashboard/services/new/page.tsx`, `src/pages/dashboard/services/page.tsx`, `src/components/feature/SortableCategoryItem.tsx`.
- **Migration** : `ALTER TABLE annonce ADD COLUMN IF NOT EXISTS idcategorie_grandparent integer`.
- **Vérifié** : code + **build ✅**. Non testé au clic dans le navigateur.

### Phase 149 : Chaîne de catégorie sur les fiches publiques, « + » sous-catégorie en 1 clic, chat IA sur le 3e niveau, onboarding compte vide, portfolio filtrable & correctifs services ✅
- **Objectif** : (A) afficher la **chaîne de catégorie complète** (Catégorie › Sous-catégorie › Sous-sous) sur les fiches publiques des contenus ; (B) créer une **sous-catégorie en un clic** (« + ») depuis chaque ligne de catégorie des services, sans passer par le menu déroulant ; (C) brancher le **chat IA client** sur le **3e niveau de catégorie** pour affiner les recherches ; (D) afficher un **onboarding** quand le compte Zifek n'a encore **aucun produit ni service** ; (E) permettre de **catégoriser le portfolio** et de le **filtrer sur le site public** ; (F) corriger la catégorie de `/dashboard/services/new` et rendre le **prix facultatif**.

#### A. Chaîne de catégorie complète sur les fiches publiques ✅
- Nouveau helper `fetchCategoryNames(ids)` (`marketplaceCatalog.ts`) : résout les noms de catégories depuis la table `categorie`.
- **Fiche contenu marketplace** (`DetailAnnoncePage`) : fil d'ariane de catégories **Catégorie › Sous-catégorie › Sous-sous-catégorie** (chips cliquables vers `/marketplace/categorie/:id`), reconstruit depuis `idcategorie_grandparent` / `idcategorie_parent` / `idcategorie`.
- **Fiche service** (`DetailServicePage`) : même chaîne, reconstruite en remontant `parent_id` de la table `categorieservices`.

#### B. Création de sous-catégorie en un clic ✅
- `/dashboard/services` (« Gérer les catégories ») : bouton **« + »** toujours visible sur **chaque ligne** de catégorie → pré-remplit le parent, vide le champ et place le **focus** sur le nom (sous-catégorie créée en un clic, plus besoin du menu déroulant).
- Bandeau « Sous-catégorie de : … » avec bouton d'annulation pour revenir à une catégorie principale.

#### C. Chat IA client branché sur le 3e niveau de catégorie ✅
- Edge Function `zifek-client-chat` : nouveau `buildOrFilterWithIds` + `resolveCategoryIds` / `resolveCategoryNames`.
- La recherche marketplace (`annonce`) filtre désormais aussi par **idcategorie / idcategorie_parent / idcategorie_grandparent** → un contenu rangé dans une **sous-sous-catégorie** est trouvé même si le mot-clé n'est pas dans son titre/description.
- Chaque résultat IA est annoté de la **chaîne complète de catégorie** (affichée en puce sur les cartes du chat).

#### D. Onboarding du compte vide ✅
- `/dashboard` : détection automatique (comptage `product_items` + `nospartenairesservices`) ; tant qu'il n'y a **ni produit ni service**, un **panneau d'onboarding** s'affiche : étape 1 obligatoire (« Ajouter un produit / Créer un service »), puis personnalisation boutique, domaine, paiement.

#### E. Portfolio — catégories & filtre public ✅
- `/dashboard/services/portfolio/new` + édition du portfolio : sélecteur de **catégorie de service** (hiérarchique, 3 niveaux) enregistré dans `portfolio.categorie_id`.
- `/dashboard/services/portfolio` (modale) : affichage et édition de la catégorie.
- **Site public** (`PortfolioPage`) : **barre de filtres par catégorie** (chips avec compteurs) + badge de catégorie sur chaque carte.

#### F. Correctifs `/dashboard/services/new` ✅
- Le champ **catégorie** utilise désormais `getCommerceId(user)` (le même identifiant que « Gérer les catégories ») → les catégories de service créées **s'affichent enfin**. Affichage hiérarchique indenté (3 niveaux).
- Le **prix est facultatif** (libellé « (facultatif) », plus de validation bloquante) — un service peut être « sur devis »/gratuit.

- **Fichiers clés** : `src/lib/marketplaceCatalog.ts`, `src/pages/public/DetailAnnoncePage.tsx`, `src/pages/public/DetailServicePage.tsx`, `src/pages/dashboard/services/page.tsx`, `supabase/functions/zifek-client-chat/index.ts`, `src/pages/dashboard/page.tsx`, `src/pages/dashboard/services/portfolio/new/page.tsx`, `src/pages/dashboard/services/portfolio/page.tsx`, `src/pages/public/PortfolioPage.tsx`, `src/pages/dashboard/services/new/page.tsx`.
- **Migration** : aucune (réutilise `categorie`, `categorieservices`, `portfolio`, `annonce`).
- **Déploiement** : Edge Function `zifek-client-chat` redéployée ✅.
- **Vérifié** : code + **build ✅**. Non testé au clic dans le navigateur.

### Phase 150 : Isolation par commerce des fiches publiques, portfolio filtrable, onboarding vivant, chaîne de catégorie sur les cartes & formulation « professionnel » ✅
- **Objectif** : (A) corriger une **fuite de données critique** : les fiches publiques `/service/:id`, `/produit/:id`, `/annonce/:id` affichaient le contenu d'un **autre commerce** (chargement par id seul, sans filtre) ; (B) ajouter un **filtre par catégorie** dans la liste du portfolio du dashboard ; (C) rendre l'**onboarding vivant** (étapes auto-cochées + barre de progression) ; (D) afficher la **chaîne de catégorie sur les cartes publiques** (et pas seulement sur la fiche détaillée) ; (E) remplacer « commerce » par « professionnel » dans le réseau Zifek.

#### A. Isolation par commerce des fiches publiques (correction critique) ✅
- **Cause** : `DetailServicePage` et `DetailProduitPage` chargeaient `nospartenairesservices` / `product_items` par `id` **seul** (aucun filtre `idcommerce`). `DetailAnnoncePage` chargeait `annonce` par id seul via `fetchMarketplaceAnnonceById`, puis retombait sur les pages ci-dessus. Résultat : sur n'importe quel domaine, `/service/34` montrait un contenu étranger.
- **Correctifs** :
  - `fetchMarketplaceAnnonceById(id, marketplaceId?)` : si une marketplace est fournie, l'annonce n'est renvoyée que si son `idvendeur` appartient aux **vendeurs rattachés** (ou du réseau) de cette marketplace.
  - `DetailAnnoncePage` : passe l'id du commerce courant (`isTenant && tenant ? tenant.id : null`) et **attend la résolution du tenant** avant de charger.
  - `DetailServicePage` / `DetailProduitPage` : filtrent la requête par `.eq('idcommerce', tenant.id)` quand on est sur la boutique d'un commerce, et attendent la résolution du tenant. Tout contenu d'un autre commerce renvoie désormais « introuvable ».

#### B. Filtre par catégorie dans la liste du portfolio (dashboard) ✅
- `/dashboard/services/portfolio` : rangée de **puces de filtre par catégorie** (nom + compteur), limitée aux catégories réellement utilisées par au moins un projet + « Toutes ». Le compteur de bas de page affiche « X sur Y » quand un filtre est actif.

#### C. Onboarding vivant (étapes auto-cochées + progression) ✅
- `/dashboard` : le panneau d'accueil détecte automatiquement les étapes **déjà faites** — contenu ajouté (`product_items` + `nospartenairesservices`), boutique personnalisée (`merchant_home_config` ou thème actif `sitewebthemeactuelle`), domaine connecté (`websitedomain.is_active`), paiement (`transactions` reçues).
- Affichage d'une **barre de progression** (« N / 4 étapes terminées », %) ; les étapes réalisées passent en **vert avec une coche** ; le panneau disparaît quand tout est terminé.

#### D. Chaîne de catégorie sur les cartes publiques des contenus ✅
- `AnnonceCard` : nouvelle prop `categoryNames` → affiche **Catégorie › Sous-catégorie › Sous-sous-catégorie** sous le titre.
- Branchement des noms sur les listes publiques : `MarketplaceCatalogPage`, `AnnoncesPage`, `VendorShopPage` (chargement des catégories de la marketplace).
- Cartes de la boutique publique : `ProduitsPage` et `ServicesPage` affichent la chaîne (reconstruite via `parent_id`) sous le titre de chaque carte.

#### E. Réseau Zifek — « professionnel » au lieu de « commerce » ✅
- Description du réseau (table `reseaux`) : « Réseau national des **professionnels** abonnés Zifek… ».
- Texte vide de la carte réseau (`ZifekNetworkCard`) : « Aucun réseau n'est ouvert aux **professionnels** pour le moment ».

- **Fichiers clés** : `src/lib/marketplaceCatalog.ts`, `src/pages/public/DetailAnnoncePage.tsx`, `src/pages/public/DetailServicePage.tsx`, `src/pages/public/DetailProduitPage.tsx`, `src/pages/dashboard/services/portfolio/page.tsx`, `src/pages/dashboard/page.tsx`, `src/components/feature/marketplace/AnnonceCard.tsx`, `src/pages/public/MarketplaceCatalogPage.tsx`, `src/pages/public/AnnoncesPage.tsx`, `src/pages/public/VendorShopPage.tsx`, `src/pages/public/ServicesPage.tsx`, `src/pages/public/ProduitsPage.tsx`, `src/components/feature/marketplace/ZifekNetworkCard.tsx`.
- **Migration** : aucune table (mise à jour du texte `reseaux.description`).
- **Vérifié** : code + **build ✅**. Non testé au clic dans le navigateur.

### Phase 151 : IDs uniques par table (éclaircissement), isolation hébergement/formations, réseau « Zifek Professionnel » & recherche boutique publique ✅
- **Objectif** : (A) clarifier la question des **IDs** (unique **par table**, pas entre tables) et renforcer l'isolation par commerce ; (B) boucher deux **fuites** restantes (`/hebergement/:id` et les fiches formations) ; (C) renommer le réseau « Zifek Commerce » → **« Zifek Professionnel »** ; (D) ajouter une **recherche** sur les cartes de la boutique publique (services/produits), en plus du filtre par catégorie déjà présent.

#### A. IDs uniques par table — diagnostic honnête ✅
- **Vérifié en base** : `annonce`, `nospartenairesservices`, `product_items`, `services` — **aucun doublon d'id dans une même table**. Les IDs sont donc déjà uniques par table.
- **Vraie cause de la « pagaille »** : une même URL (`/service/:id`, `/produit/:id`) interroge **plusieurs tables** (`annonce` **puis** `nospartenairesservices` / `product_items`). L'id `34` existe à la fois dans `annonce` et dans `nospartenairesservices`, mais désigne deux contenus différents → sans filtre par commerce, un contenu étranger pouvait s'afficher.
- **Décision** : pas de re-numérotation risquée des IDs de production. La solution retenue est l'**isolation stricte par commerce** sur toutes les fiches (déjà en place pour service/produit/annonce, étendue ici à hébergement + formations).

#### B. Fuites restantes corrigées ✅
- **Hébergement** : `DetailHebergementPage` (`/hebergement/:id`) chargeait un bien **par id seul** (`.eq('published', true)`) → contrairement à `/hebergements` qui filtrait par `merchant_id`. Correctif : filtre `.eq('merchant_id', tenant.id)` + **attente de la résolution du tenant** ; hors boutique d'un commerce → « introuvable ».
- **Formations (dashboard)** : `formation/page.tsx` listait **toutes** les formations (`.select('*')` sans filtre) et `formation/detail` chargeait par id seul → correctif : filtrage par **`id_formateur = user.id`** (liste « Mes formations » + fiche détail).

#### C. Réseau « Zifek Professionnel » ✅
- Base : `UPDATE reseaux SET titre = 'Zifek Professionnel'` (le titre du réseau est affiché depuis la base via `ZifekNetworkCard`).
- Libellés UI : en-tête « Réseau Zifek Professionnel » (Paramètres → Réseau) + exemples de la page SuperAdmin « Réseaux ».

#### D. Recherche sur les cartes boutique publique (services / produits) ✅
- `ServicesPage` et `ProduitsPage` : **champ de recherche** (icône + bouton d'effacement) au-dessus des filtres de catégorie ; filtrage live sur titre/description/tags, **cumulable** avec la catégorie / sous-catégorie. Message d'état vide adapté (« Aucun … ne correspond à votre recherche »).

- **Fichiers clés** : `src/pages/public/DetailHebergementPage.tsx`, `src/pages/dashboard/apps/formation/page.tsx`, `src/pages/dashboard/apps/formation/detail/page.tsx`, `src/pages/dashboard/settings/page.tsx`, `src/pages/superadmin/reseaux/page.tsx`, `src/pages/public/ServicesPage.tsx`, `src/pages/public/ProduitsPage.tsx`.
- **Migration** : mise à jour du texte `reseaux.titre` (aucune structure de table modifiée).
- **Vérifié** : code + **build ✅**. Non testé au clic dans le navigateur.

### Phase 152 : Portfolio — cover + galerie + courte vidéo, recherche boutique vendeur/annonces, catégories publiques recherchables & bandeau « résultats filtrés » ✅
- **Objectif** : (A) enrichir les projets portfolio (photo de couverture, plusieurs images, courte vidéo) côté création **et** site public ; (B) ajouter la **recherche par texte** sur la **boutique d'un vendeur** et sur les **annonces** de la marketplace ; (C) brancher la page **Catégories** publique sur la recherche directe (mot-clé → sous-sous-catégories) ; (D) afficher un **bandeau « résultats filtrés »** (compteur) au-dessus des grilles services/produits.

#### A. Portfolio — photo de couverture + galerie + courte vidéo ✅
- **Base** : colonnes `images` (URLs séparées par « | ») et `video` (URL) ajoutées à `portfolio` (non destructif). `product_image` reste la **photo de couverture**.
- **Composant réutilisable** `PortfolioGalleryFields` : galerie multi-images (ajout/suppression, upload ≤ 6 Mo) + courte vidéo (MP4/WEBM ≤ 15 Mo, aperçu lecteur, suppression), utilisé à la création **et** à l'édition.
- **Création** (`/dashboard/services/portfolio/new`) : « Photo de couverture » renommée + bloc galerie + vidéo ; enregistrement de `images`/`video`.
- **Édition** (liste `/dashboard/services/portfolio`) : édition galerie + vidéo ; affichage galerie (miniatures, visionneuse plein écran) et lecteur vidéo en lecture seule.
- **Site public** (`/portfolio`) : cartes **cliquables** (badges « N images » / « Vidéo ») ouvrant une **fiche détail** (couverture, vidéo, galerie cliquable, description, détails, tags, localisation, prix) + visionneuse plein écran.

#### B. Recherche sur la boutique vendeur & les annonces marketplace ✅
- **Boutique vendeur** (`VendorShopPage`) : champ de recherche (titre + description) au-dessus des sections ; filtre Produits / Services / Annonces ; compteur de résultats ; message d'état vide dédié ; la section « À la une » se masque pendant une recherche.
- **Annonces marketplace** (`AnnoncesPage`) : recherche étendue au **titre + description** (en plus de la ville et de la catégorie déjà en place).
- `MarketplaceFilters` : props de sous-catégorie **optionnelles** (la barre reste utilisable sans arbre de sous-catégories, ex. page Annonces).

#### C. Page Catégories publique branchée sur la recherche ✅
- La page `/categories` intègre une **barre de recherche locale** : un mot-clé filtre **tous les niveaux** (catégorie, sous-catégorie, **sous-sous-catégorie**) et affiche chaque résultat avec sa **chaîne complète** (Catégorie › Sous-catégorie › Sous-sous-catégorie), en un clic vers la page des vendeurs de la catégorie — rendu **direct** sans navigation intermédiaire.
- Sans recherche, l'arbre de catégories classique reste affiché.

#### D. Bandeau « résultats filtrés » (services / produits) ✅
- `ServicesPage` et `ProduitsPage` : quand une **recherche** ou un **filtre de catégorie/sous-catégorie** est actif, un bandeau apparaît au-dessus de la grille avec le **nombre de résultats**, le rappel du mot-clé et de la catégorie, plus un bouton **« Réinitialiser »** (efface recherche + filtres).

- **Fichiers clés** : `src/components/feature/PortfolioGalleryFields.tsx`, `src/pages/dashboard/services/portfolio/new/page.tsx`, `src/pages/dashboard/services/portfolio/page.tsx`, `src/pages/public/PortfolioPage.tsx`, `src/pages/public/VendorShopPage.tsx`, `src/pages/public/AnnoncesPage.tsx`, `src/components/feature/marketplace/MarketplaceFilters.tsx`, `src/pages/public/CategoriesPage.tsx`, `src/pages/public/ServicesPage.tsx`, `src/pages/public/ProduitsPage.tsx`.
- **Migration** : `ALTER TABLE portfolio ADD COLUMN images text` ; `... ADD COLUMN video text` (non destructif).
- **Vérifié** : code + **build ✅**. Non testé au clic dans le navigateur.

### Phase 153 : Dictée vocale (Whisper / speech-to-text) dans le chat IA client, activable par le SuperAdmin ✅
- **Objectif** : permettre à l'utilisateur de **parler au lieu de taper** dans le chat IA de l'espace client. L'audio est transcrit par le serveur **Whisper** (Docker, VPS) via une fonction backend sécurisée. La fonctionnalité est **désactivée par défaut** et **activée par le SuperAdmin**, qui peut aussi éditer l'**URL d'API** et le **modèle** depuis la page API.

#### A. Base de données ✅
- Colonnes ajoutées à `zifek` (non destructif) : `whisper_enabled boolean DEFAULT false`, `whisper_api_url text`, `whisper_model text`, `whisper_language text`. Valeurs par défaut pré-remplies (endpoint `…/v1/audio/transcriptions`, modèle `Systran/faster-whisper-small`, langue `auto`).

#### B. Edge Function sécurisée `transcribe-audio` ✅
- **Architecture** : Utilisateur → Micro → Frontend → `transcribe-audio` (backend) → Whisper Docker → Texte. La clé `WHISPER_API_KEY` vit **uniquement** dans les secrets backend (jamais dans le navigateur).
- Actions JSON : `config` (activation + langue, pour afficher/masquer le bouton), `admin_config` et `save_config` (réservés au SuperAdmin, vérif. `users.typecompte ∈ {0,1}`).
- **Transcription** (`multipart/form-data`, champ `file`) : vérification activation + compte actif (`users.active`), **limite de débit** en mémoire (15 / 5 min par utilisateur), taille max **8 Mo** ; envoi à Whisper avec `model` + `language` (auto par défaut, `darija` → `ar`) ; renvoie uniquement `{ text }`. Timeout 60 s, messages d'erreur explicites. Aucune donnée audio ni texte transcrit n'est journalisée.

#### C. Frontend — hook & composant micro ✅
- `src/hooks/useVoiceDictation.ts` : `getUserMedia` + `MediaRecorder`, choix du **MIME type** selon le navigateur (WebM/Opus, MP4/M4A, OGG), **arrêt auto à 30 s**, états `idle/requesting/recording/transcribing/error`, gestion des erreurs (micro refusé, absent, navigateur non compatible, réseau, vide, délai). Le blob est libéré après transcription.
- `src/components/feature/VoiceInputButton.tsx` : bouton micro discret et responsive ; se **masque** si le SuperAdmin n'a pas activé la fonctionnalité ; **sélecteur de langue** (Auto, Français, English, العربية, Darija, Español) ; pendant l'enregistrement → compteur + boutons **Arrêter** / **Annuler** ; puis « Transcription… » ; en cas d'échec → message + **Réessayer**. Aucun envoi automatique du message.
- **Insertion** dans `ClientChatTab` : le texte transcrit est inséré **à la position du curseur** (ou à la fin) sans effacer le contenu existant ; l'utilisateur relit et corrige avant d'envoyer. Le clavier reste toujours utilisable même si la dictée échoue.

#### D. SuperAdmin — activation & configuration ✅
- Nouvelle carte **« Dictée vocale (Whisper) »** (`WhisperSettings.tsx`) dans **Paramètres → API & IA** (`/superadmin/settings`) : interrupteur d'activation, édition de l'**URL d'API**, du **modèle** et de la **langue par défaut**, enregistrement via l'edge function. Rappel que la clé `WHISPER_API_KEY` reste un secret backend.

- **Fichiers clés** : `supabase/functions/transcribe-audio/index.ts`, `src/hooks/useVoiceDictation.ts`, `src/components/feature/VoiceInputButton.tsx`, `src/pages/client/dashboard/components/ClientChatTab.tsx`, `src/pages/superadmin/settings/components/WhisperSettings.tsx`, `src/pages/superadmin/settings/page.tsx`.
- **Secret backend** : `WHISPER_API_KEY`.
- **Migration** : `ALTER TABLE zifek ADD COLUMN whisper_enabled boolean DEFAULT false` ; `... ADD COLUMN whisper_api_url text` ; `... ADD COLUMN whisper_model text` ; `... ADD COLUMN whisper_language text`.
- **Vérifié** : code + **build ✅** + edge function déployée. Transcription réelle **non testée** (dépend du serveur Whisper et de l'autorisation micro du navigateur).

### Phase 154 : Dictée vocale — champs étendus, test de connexion & indicateur d'usage ✅
- **Objectif** : uniformiser l'expérience de dictée (au-delà du chat IA), permettre au SuperAdmin de **valider sa configuration Whisper en un clic**, et **mesurer l'usage** (combien de messages sont dictés plutôt que tapés).

#### A. Dictée vocale étendue à d'autres champs ✅
- **Décision** : micro réservé aux **utilisateurs connectés** (le bouton n'apparaît jamais pour un visiteur anonyme).
- **Composant rendu réutilisable** : `VoiceInputButton` lit désormais la configuration via un **cache partagé** (`src/lib/voiceConfig.ts`, un seul appel réseau par page) et accepte un **placement** de la pastille d'erreur (`above` / `below`).
- **Helper d'insertion partagé** `src/lib/voiceInsert.ts` (`insertTranscriptAtCursor`) : insertion **à la position du curseur** (ou à la fin) sans effacer le contenu, réutilisé partout.
- **Champs équipés** :
  - **Notes internes** (`EntityNotesPanel`) — le micro est placé à côté du bouton Enregistrer.
  - **Description de produit** — création (`products/new`) **et** édition (`products/edit`), micro dans l'en-tête du champ.
  - **Formulaire de contact** (`ContactFormTag`) — micro à côté du libellé « Message » (visible uniquement pour les connectés).
- Aucun envoi automatique : l'utilisateur relit et corrige avant de valider.

#### B. Bouton « Tester la connexion Whisper » (SuperAdmin) ✅
- Nouvelle action **`test_connection`** de l'edge function `transcribe-audio` (réservée au SuperAdmin) : envoie un **court WAV silencieux** (généré côté serveur, 16 kHz mono) à l'endpoint configuré avec la clé et le modèle, puis interprète la réponse (**succès**, clé refusée 401/403, erreur HTTP, **délai/URL injoignable**). La clé n'est **jamais** renvoyée au navigateur.
- Bouton **« Tester la connexion Whisper »** dans la carte `WhisperSettings`, avec **latence** affichée et message de résultat clair.

#### C. Indicateur « Dictée active » (usage) ✅
- **Nouvelle table `whisper_usage_events`** (`user_id`, `language`, `char_count`, `created_at`) + RLS (accès **service-role uniquement**).
- L'edge function enregistre **chaque transcription réussie** (best-effort, n'échoue jamais la transcription).
- Nouvelle action **`usage_stats`** : renvoie **total / 30 j / 7 j / aujourd'hui**.
- La carte `WhisperSettings` affiche un bloc **« Dictée active »** avec le nombre de **messages dictés plutôt que tapés** (total + périodes).

- **Fichiers clés** : `src/lib/voiceConfig.ts`, `src/lib/voiceInsert.ts`, `src/components/feature/VoiceInputButton.tsx`, `src/components/feature/EntityNotesPanel.tsx`, `src/pages/dashboard/products/{new,edit}/page.tsx`, `src/components/feature/template-tags/ContactFormTag.tsx`, `supabase/functions/transcribe-audio/index.ts`, `src/pages/superadmin/settings/components/WhisperSettings.tsx`.
- **Migration** : `CREATE TABLE whisper_usage_events` (+ RLS + index `created_at`).
- **Vérifié** : code + **build ✅** + edge function redéployée. Test de connexion réel **non exécuté** (dépend de la joignabilité du serveur Whisper).

### Phase 155 : SuperAdmin — Centre de vue globale (page « Statistiques ») ✅
- **Objectif** : offrir au SuperAdmin une page **Statistiques & vue globale** qui rassemble, à l'image du Super Dashboard SaaS de référence, les visites (sites commerçants, pages produits, pages services, accueil Zifek), les KPI de la plateforme, l'évolution dans le temps, les sources de trafic et les classements — avec **filtre par commerce/site + plage de dates**. **Décision** : pas de bloc IA/Grok (uniquement statistiques et graphiques).
- **Route** : `/superadmin/stats` + entrée de navigation « Statistiques & vue globale » dans `SuperAdminLayout` (accès `permission: null`).

#### A. Moteur de données (hook)
- `src/hooks/useSuperStats.ts` : agrège depuis le Readdy Backend — `visitesiteweb`, `visiteproduitsiteweb`, `visiteservicesiteweb`, `visitelandingpage` (période + depuis la création, visiteurs uniques par IP), `product_items`, `services`, `userwebsite`, `users` (sites/commerces), `order_headers` (commandes + CA de la période).
- Agrégations : **évolution quotidienne** (aire), **sources de trafic** (`source` + « Direct / inconnu »), **top sites / produits / services** (compteurs + uniques + utilisateurs du site), **derniers visiteurs** (page, boutique, IP masquée, date).
- `useCommerceList()` : liste des commerces pour le filtre (utilisateurs `typecompte > 1`, **hors type Client**).
- Lecture **réelle** uniquement : états vides propres quand une table n'a pas encore de données.

#### B. Interface (`/superadmin/stats`)
- **En-tête** recto de filtre : badge « Données réelles Zifek », titre « Super Dashboard SaaS », sélecteur **Commerce / site** (« Tout le SaaS » + liste), **Début / Fin**, bouton **Appliquer le filtre**, rappel de la période.
- **Grille KPI** (lignes de 4) : visites/visiteurs uniques depuis la création, visites/visiteurs uniques sur la période ; visites accueil Zifek / sites commerçants / pages produits / pages services ; comptes utilisateurs des sites / sites-commerces / produits / services ; commandes + CA (période).
- **Graphique** : « Évolution des visites » (aire, recharts) + panneau « Sources de trafic ».
- **Classements** : Sites / Produits / Services les plus visités.
- **Bas de page** : « Derniers visiteurs » + carte « Répartition géographique » (information honnête : la géolocalisation IP n'est pas encore collectée sur les tables de visites).

- **Fichiers clés** : `src/hooks/useSuperStats.ts`, `src/pages/superadmin/stats/page.tsx`, `src/pages/superadmin/stats/components/{KpiCard,StatsFilterHero,VisitsChart,TrafficSources,TopListCard,RecentVisitors}.tsx`, `src/router/config.tsx`, `src/components/feature/SuperAdminLayout.tsx`.
- **Migration** : aucune (lecture seule des tables existantes).
- **Vérifié** : code + **build ✅**. Test au clic **non exécuté**.

### Phase 156 : SuperAdmin — Statistiques investisseurs (géo IP réelle, export CSV, filtre persistant, traction) ✅
- **Objectif** : transformer la page « Statistiques & vue globale » en véritable **tableau de bord investisseurs** (traction + KPI) : géolocalisation réelle des visiteurs (pays/villes), export CSV des KPI + classements, filtre de période persistant, et comparatif avec la période précédente.

#### A. Géolocalisation IP réelle (pays / villes) ✅
- **Table `geo_ip_cache`** (ip PK, country, country_code, city, region, latitude, longitude, updated_at) + RLS (service role uniquement). Cache des résolutions IP pour ne jamais re-interroger une même adresse.
- **Colonnes ajoutées** à `theme_page_visits` : `city`, `country_code` (`country` existait déjà).
- **Edge Function `geo-locate`** (service role) : collecte les IP uniques des tables de visites, résout les IP manquantes via **ipwho.is** (gratuit, sans clé) avec concurrence limitée (3), met en cache (`geo_ip_cache`), puis **reporte pays/ville/code pays sur `theme_page_visits`**. Best-effort (jamais bloquant).
- **Edge Function `theme-visit-track` enrichie** : géolocalisation **inline cache-first** sur les événements `view` (les pings fréquents ne déclenchent aucun appel externe) → les **nouvelles visites** sont géolocalisées dès l'arrivée.
- **Hook `useSuperStats`** : `loadGeo()` agrège la répartition par **pays** (avec code ISO) et par **villes** depuis `theme_page_visits` (filtre période + boutique, événement `view`), et **auto-enrichit** une fois par session (appel à `geo-locate` puis relecture) quand des visites restent sans géo.
- **Composant `GeoBreakdown`** : carte « Répartition géographique » réelle (drapeaux emoji par code pays, barres de proportion, puces « principales villes ») — remplace l'ancien placeholder.

#### B. Export CSV (KPI + classements) ✅
- `src/lib/statsExport.ts` : `buildSuperStatsCsv()` + `downloadSuperStatsCsv()` — export complet **UTF-8 BOM** (séparateur `;`, ouvrable directement dans Excel FR) : en-tête (périmètre, période, date), KPI (avec variation), évolution quotidienne, sources, classements sites/produits/services, répartition géographique pays + villes.
- Bouton **« Exporter CSV »** dans `StatsFilterHero` (désactivé si aucune donnée), nom de fichier `zifek-stats_<début>_<fin>.csv`.

#### C. Filtre de période persistant ✅
- `localStorage` (`zifek_superstats_filter`) : le dernier périmètre (dates + commerce) est **mémorisé à chaque application** et **restauré au montage** → la page réouvre sur le dernier choix. Badge « Périmètre mémorisé automatiquement » dans l'en-tête.

#### D. Traction investisseurs (comparatif période précédente) ✅
- `useSuperStats` calcule la **période précédente de même longueur** (visites, visiteurs uniques, commandes, CA) et expose `deltas` (variation en %).
- `KpiCard` accepte `delta` (+ flèche verte/rouge) affiché sous « Visites période », « Visiteurs uniques période », « Commandes » et « CA ».

- **Fichiers clés** : `supabase/functions/geo-locate/index.ts`, `supabase/functions/theme-visit-track/index.ts`, `src/hooks/useSuperStats.ts`, `src/lib/statsExport.ts`, `src/pages/superadmin/stats/page.tsx`, `src/pages/superadmin/stats/components/{GeoBreakdown,KpiCard,StatsFilterHero}.tsx`.
- **Migration** : `CREATE TABLE geo_ip_cache` (+ RLS) ; `ALTER TABLE theme_page_visits ADD COLUMN city, country_code`.
- **Vérifié** : code + **build ✅** + deux Edge Functions déployées. Backfill réel des IP déclenché automatiquement à l'ouverture de la page (dépend de la joignabilité de ipwho.is). Test au clic **non exécuté**.

### Phase 157 : SuperAdmin — Statistiques investisseurs v2 (traction, graphique superposé, contenus marketplace, rapport PDF & présentation PowerPoint) ✅
- **Objectif** : transformer `/superadmin/stats` en un vrai **dossier investisseurs** : bloc « Traction » en tête, graphique superposé période actuelle vs précédente, exposition de **tous** les contenus mesurables (marketplace produits/services, produits boutique, services), titres compréhensifs (le mot « commerçant » est retiré, on parle uniquement de « site »), et **génération d'un rapport PDF** + **d'une présentation PowerPoint éditables**.

#### A. Bloc « Traction » en tête de page ✅
- Nouveau calcul réel dans `useSuperStats` (`loadTraction`) sur `theme_page_visits` (vues des 60 derniers jours) : **croissance 7 j** et **croissance 30 j** (comparées aux périodes équivalentes précédentes), **taux de retour visiteurs** (visiteurs revenus ≥ 2 fois / total visiteurs) et **principaux pays**.
- Nouveau composant **`TractionPanel`** (bandeau sombre en tête de page, avant les KPI) : 4 tuiles — Croissance 7 j, Croissance 30 j, Top 3 pays (drapeaux), Taux de retour. États de chargement et « aucune donnée » gérés.

#### B. Graphique superposé « période actuelle vs précédente » ✅
- `useSuperStats` expose `comparisonByDay` (séries alignées par index : `current` / `previous`) construit à partir de la période précédente de même longueur.
- `VisitsChart` refondu en `ComposedChart` : **aire** (période actuelle) + **ligne pointillée** (période précédente) + légende, avec affichage de la **variation %** globale dans l'en-tête.

#### C. Tous les contenus mesurables mis en avant ✅
- Nouveau calcul marketplace dans `useSuperStats` : annonces totales, **produits marketplace**, **services marketplace**, **annonces publiées sur la période**, produits boutique, **produits numériques**, services Zifek.
- Nouveau composant **`ContentsStats`** (« Contenus & publications ») : grille de 7 compteurs (annonces marketplace, produits/services marketplace, annonces publiées, produits boutique, produits numériques, services) — donc les **services publiés dans les marketplaces et sur Zifek sont bien affichés**.

#### D. Titres compréhensifs (fin du mot « commerçant ») ✅
- KPI renommés : « Visites des sites de la plateforme », « Sites de la plateforme », sélecteur « Site ». Plus aucune mention de « commerçant » dans la page.

#### E. Rapport investisseurs PDF ✅
- Nouveau `src/lib/investorReport.ts` (`generateInvestorReport`) via **jsPDF** : page de couverture, synthèse exécutive (6 KPI avec variations), traction (7 j / 30 j, taux de retour), audience par type (barres), contenus & publications, répartition géographique et classements (sites/produits/services), pied de page avec pagination. Bouton **« Rapport investisseurs (PDF) »**.

#### F. Présentation PowerPoint éditable ✅
- Nouveau `src/lib/presentationExport.ts` (`generateZifekPresentation`) via **pptxgenjs** (layout 16:9 `LAYOUT_WIDE`) : 8 diapositives — couverture, synthèse exécutive, traction, audience par type, contenus & publications, géographie, classements, vision & prochaines étapes. Fichier `.pptx` **entièrement modifiable** dans PowerPoint / Google Slides. Bouton **« Présentation PowerPoint »** (état « Génération… »).

- **Fichiers clés** : `src/hooks/useSuperStats.ts` (traction + comparaison + marketplace), `src/pages/superadmin/stats/page.tsx`, `src/pages/superadmin/stats/components/{TractionPanel,ContentsStats,VisitsChart,StatsFilterHero,KpiCard}.tsx`, `src/lib/investorReport.ts`, `src/lib/presentationExport.ts`.
- **Dépendances** : `jspdf` et `pptxgenjs` (déjà présentes au projet).
- **Vérifié** : code + **build ✅**. Génération réelle des fichiers testée côté navigateur **non exécutée** (dépend du runtime du navigateur de l'utilisateur).

### Phase 158 : SuperAdmin — Statistiques v3 (comptage services corrigé, répartition par type de compte, présentation dans Documents Zifek & branding) ✅
- **Objectif** : corriger un comptage erroné (« Services des sites » affichait 0 alors que des sites publient des services), ajouter la **répartition par type de compte**, faire que la **présentation générée s'affiche dans l'app Documents Zifek** (et non en téléchargement externe), et appliquer le **logo Zifek + la charte de couleurs** aux diapositives et à la couverture du rapport PDF.

#### A. Correction du comptage des services ✅
- **Cause** : « Services Zifek » lisait la table legacy `services` (vide). Les services réellement publiés par les sites vivent dans **`nospartenairesservices`** (portée `idcommerce`).
- `useSuperStats` : nouveau `fetchServicesCount(scopeId)` (filtre par `idcommerce`) → le compteur reflète les **services réellement publiés par les sites** ; les noms des top services sont désormais résolus depuis `nospartenairesservices`.
- Libellé du bloc « Contenus & publications » renommé **« Services des sites »**, et le rapport PDF s'aligne sur le même libellé.

#### B. Répartition par type de compte ✅
- Nouvelle agrégation dans `useSuperStats` : normalisation des libellés `typecompte` en catégories **Boutique / Services / Mixte / Restauration / Autres** (`accountBucket`), calculée sur les seuls comptes marchands (clients exclus).
- Nouveau composant **`AccountTypeBreakdown`** : barre empilée globale + légende détaillée (icône, nombre, pourcentage). Affiche aussi la même répartition dans la présentation PowerPoint.

#### C. Présentation générée directement dans Documents Zifek ✅
- `src/lib/presentationExport.ts` **refondu** : `buildZifekPresentation(stats, meta)` construit un diaporama au **format interne de l'app Documents** (`{ slides: Slide[] }`, diapositives « riches » avec éléments text/shape positionnés en %), au lieu d'un `.pptx` téléchargé.
- Le bouton **« Présentation (Documents) »** de la page stats **enregistre un document `powerpoint`** (`createDocumentWithContent`) au nom de l'utilisateur connecté → la présentation **apparaît dans l'app Documents Zifek**, y est éditable et s'exporte en `.pptx` depuis l'éditeur. Un **toast** confirme l'enregistrement (ou l'erreur).
- 10 diapositives : couverture, synthèse exécutive, traction, audience par type, contenus & publications, répartition par type de compte, géographie, classements, charte graphique, vision & prochaines étapes.

#### D. Logo Zifek + charte de couleurs ✅
- Logo Zifek **dessiné** (marque « Z » + wordmark) et **rangée de pastilles de la charte** intégrés à la couverture de la présentation, à une diapositive dédiée « Charte graphique Zifek », et à la **couverture du rapport PDF** (marque + bandeau de couleurs, via jsPDF).
- Charte basée sur l'identité Zifek réelle (Bleu #155C9C, Bleu nuit #284875, Turquoise #479CA7, Terracotta #B36023, Vert #356637, Olive #718E50, Crème #F7F9F8, Ivoire #E3E2D9, Navy #172C43).

- **Fichiers clés** : `src/hooks/useSuperStats.ts`, `src/pages/superadmin/stats/components/{AccountTypeBreakdown,ContentsStats,StatsFilterHero}.tsx`, `src/pages/superadmin/stats/page.tsx`, `src/lib/presentationExport.ts`, `src/lib/investorReport.ts`, `src/lib/documents.ts` (réutilisation de `createDocumentWithContent`).
- **Vérifié** : code + **build ✅**. Ouverture de la présentation dans l'app Documents à confirmer par l'utilisateur (runtime navigateur).

### Phase 159 : Statistiques v4 & corrections transverses (filtre par type de compte, courbe d'acquisition, sources de trafic réelles, portfolio cliquable, devise services/portfolio, chat IA) ✅
- **Objectif** : rendre la page stats filtrable par type de compte, ajouter une courbe d'acquisition (sites/comptes par mois) dans le dashboard **et** la synthèse investisseurs, capter la **provenance réelle** des visiteurs (Google, WhatsApp, Facebook, Instagram…), permettre d'ouvrir un projet depuis « Nos réalisations » vers `/portfolio`, corriger la conversion de devise des services/portfolio, corriger deux bugs du chat IA client, et ajouter un bouton « Ouvrir dans Documents » après l'enregistrement de la présentation.

#### A. Filtre par type de compte (page stats cliquable) ✅
- `useSuperStats` accepte `accountType` : calcul d'un **ensemble d'ids de sites** (`siteIds`) transmis à toutes les lectures (visites, sources, géo, traction) via `.in('boutique_id', …)`.
- `AccountTypeBreakdown` : cartes **cliquables** (Boutique / Services / Mixte / Restauration / Autres) → filtrent toute la page ; bandeau « Page filtrée… » + bouton Réinitialiser.

#### B. Courbe d'acquisition « Nouveaux sites / comptes par mois » ✅
- `useSuperStats.acquisition` : agrégation des `users.datecreation` sur **12 mois** (sites marchands + comptes).
- Nouveau composant **`AcquisitionChart`** (recharts, barres sites + ligne comptes) sur la page stats.
- Ajouté au **rapport PDF** (graphe à barres) et à la **présentation PowerPoint/Documents** (diapositive dédiée).

#### C. Sources de trafic réelles (toutes provenances) ✅
- Nouveau `src/lib/trafficSource.ts` : détection par **UTM**, **referrer** et **user-agent in-app** (Google, Bing, Facebook, Instagram, WhatsApp, TikTok, LinkedIn, YouTube, Telegram…).
- **Colonne `theme_page_visits.source`** ajoutée ; l'Edge Function `theme-visit-track` calcule la source (repli serveur sur le referrer) → agrégation `loadTrafficSources` fusionnée aux sources historiques dans `useSuperStats`.
- `TenantVisitTracker` + suivi produit + pages publiques écrivent la source réelle ; **suivi de visite ajouté sur toutes les pages publiques** (produits, services, portfolio, fiche produit, fiche annonce, panier) → vues + IP + géolocalisation + provenance partout.

#### D. Portfolio cliquable depuis l'accueil → `/portfolio` pré-ouvert ✅
- `HomeSections.PortfolioGrid` : chaque carte est un lien vers `/portfolio?item=<id>`.
- `PortfolioPage` lit le paramètre `?item=` et **ouvre automatiquement la fiche** du projet cliqué.

#### E. Devise sur les services & le portfolio ✅
- `HomeSections` (services + portfolio) utilise `useDisplayCurrency` → prix **convertis dans la devise du visiteur** (+ montant d'origine). Les pages produits/panier/détail convertissaient déjà.

#### F. Chat IA client — corrections ✅
- `MerchantCardModal` lit désormais les services dans **`nospartenairesservices`** (`idcommerce`) → l'onglet Services n'est plus vide (« Aucun service pour ce commerce » corrigé).
- « Voir la page du service » ouvre la **fiche commerce DANS l'application** (au lieu d'une page externe) ; `ChatMediaGallery` accepte une **image de repli** (logo de la boutique) → plus de « Aucune image ».

#### G. Bouton « Ouvrir dans Documents » ✅
- Après l'enregistrement de la présentation, un bouton **« Ouvrir dans Documents »** apparaît dans l'en-tête de filtre et ouvre `/dashboard/documents`.

- **Fichiers clés** : `src/hooks/useSuperStats.ts`, `src/pages/superadmin/stats/page.tsx` + `components/{AccountTypeBreakdown,AcquisitionChart,StatsFilterHero}.tsx`, `src/lib/{investorReport,presentationExport,trafficSource,themeVisitTracking}.ts`, `supabase/functions/theme-visit-track/index.ts`, `src/components/feature/TenantVisitTracker.tsx`, `src/pages/tenant/components/HomeSections.tsx`, `src/pages/public/{PortfolioPage,ProduitsPage,ServicesPage,DetailProduitPage,DetailAnnoncePage,PanierPage}.tsx`, `src/pages/client/dashboard/components/{MerchantCardModal,ClientChatTab,ChatMediaGallery}.tsx`.
- **Migration** : `ALTER TABLE theme_page_visits ADD COLUMN source text`.
- **Vérifié** : code + **build ✅**. Edge Function `theme-visit-track` redéployée.

### Phase 160 : Statistiques v5 — visiteurs uniques fiables, comparatif d'acquisition YoY, camembert des sources, bouton « Statistiques » par site & micro du chat réutilisable ✅
- **Objectif** : corriger le bug « visiteurs uniques = 0 » alors que des visites existent, rendre les titres KPI compréhensibles, comparer l'acquisition avec l'année précédente, afficher les sources en camembert cliquable, ouvrir les stats depuis la fiche de chaque site, et faire que le mode vocal du chat ne demande le micro qu'une fois.

#### A. Bug « visiteurs uniques = 0 » (corrigé) ✅
- **Cause** : les tables historiques `visitesiteweb` / `visitelandingpage` enregistrent des lignes avec la colonne **`ip` vide** → les visites étaient comptées mais les visiteurs uniques retombaient à 0.
- **Correctif** : `useSuperStats` lit désormais les **vraies IP** depuis `theme_page_visits` (event `view`) et les fusionne aux IP historiques — global **et** par site (`topSites`). Les uniques sont bornés au total de visites (jamais « plus d'uniques que de visites »).

#### B. Titres KPI compréhensibles ✅
- « Visites totales (depuis la création) », « Visiteurs uniques (depuis la création) », « Visites (période analysée) », « Visiteurs uniques (période analysée) » — libellés parallèles et explicites (fini « Visites sur la période sélectionnée »).

#### C. Comparatif d'acquisition « mois actuel vs même mois de l'an dernier » ✅
- `AcquisitionPoint` enrichi (`sitesLastYear`, `accountsLastYear`) ; calcul sur **24 mois** puis affichage des 12 derniers avec série année précédente.
- `AcquisitionChart` : barres **Nouveaux sites** vs **Nouveaux sites (an dernier)** + ligne **Nouveaux comptes** + badge **variation % vs an dernier**.

#### D. Camembert cliquable des sources de trafic ✅
- `TrafficSources` refondu : **camembert** (recharts) avec total au centre, **parts cliquables** + **légende cliquable** (met en avant une source et son volume). Sources normalisées (`direct` → « Direct / inconnu »).

#### E. Bouton « Statistiques » dans la fiche de chaque site ✅
- `UserDetailModal` (fiche d'un site/utilisateur) : bouton **« Statistiques »** qui mémorise le périmètre (`zifek_superstats_filter` : 30 derniers jours + ce site) puis ouvre `/superadmin/stats` **déjà filtré sur ce site**.

#### F. Mode vocal du chat — micro réutilisable ✅
- `useVoiceDictation` : flux micro **mis en cache pour la session** (`acquireStream` partagé) → l'autorisation n'est demandée **qu'une seule fois**, aucune étape de « test du micro », chaque dictée réutilise directement l'autorisation. Le flux est libéré à la fermeture de la page (`pagehide`).

- **Fichiers clés** : `src/hooks/useSuperStats.ts`, `src/pages/superadmin/stats/page.tsx` + `components/{AcquisitionChart,TrafficSources}.tsx`, `src/pages/superadmin/users/components/UserDetailModal.tsx`, `src/hooks/useVoiceDictation.ts`.
- **Vérifié** : code + **build ✅**.

### Phase 161 : Chat IA client — note vocale envoyée comme message audio (transcription invisible) ✅
- **Objectif** : dans le chat IA du compte normal (`/mon-compte`), quand l'utilisateur enregistre une note vocale, la transcription ne doit **pas** s'afficher dans la zone de saisie. Dès la transcription terminée, le **texte part aussitôt à l'IA** comme message — mais **visuellement le message est une note vocale réécoutable** (comme dans n'importe quelle messagerie). L'utilisateur peut réécouter l'audio et voir la réponse du chat.

#### A. Micro en mode « note vocale » ✅
- `useVoiceDictation` expose désormais un type **`VoiceResult`** (`text`, `audioUrl`, `durationSeconds`, `mimeType`) via un nouveau callback optionnel **`onResult`**. La durée est calculée à partir du début d'enregistrement (`recordStartRef`). Le blob est converti en URL de lecture (`URL.createObjectURL`) pour la réécoute. Le mode « insertion dans le champ » (`onTranscript`) reste intact pour les autres usages.
- `VoiceInputButton` accepte la prop **`onVoiceResult`** (en plus de `onTranscript`) et la transmet à `useVoiceDictation`.

#### B. Tour de passe-passe dans le chat ✅
- `ClientChatTab` : le bouton micro utilise désormais **`onVoiceResult`** (plus d'insertion dans le champ de saisie).
- Nouveau handler `handleVoiceNote` : à la fin de la transcription, il appelle **immédiatement** `handleSend(texte, { url, duration })` — donc le texte part à l'IA comme un vrai message.
- `ChatMessage` porte un champ **`audio`** : le message s'affiche comme une note vocale réécoutable au lieu du texte. En coulisses, `content` conserve la transcription (mémoire conversationnelle envoyée à l'IA), mais elle n'est **jamais montrée** à l'écran.
- Nouveau composant **`ChatVoiceNote`** (`src/pages/client/dashboard/components/ChatVoiceNote.tsx`) : bouton lecture/pause, **forme d'onde** cliquable pour se déplacer, temps écoulé / durée, entièrement basé sur les rôles StyleSystem.

- **Fichiers clés** : `src/hooks/useVoiceDictation.ts`, `src/components/feature/VoiceInputButton.tsx`, `src/pages/client/dashboard/components/ClientChatTab.tsx`, `src/pages/client/dashboard/components/ChatVoiceNote.tsx`.
- **Vérifié** : code + **build ✅**.

### Phase 162 : Chat IA client — notes vocales durables (stockage du compte) & bouton « Voir la transcription » ✅
- **Objectif** : (A) rendre les notes vocales **réécoutables même après un rafraîchissement** en enregistrant l'audio dans le **stockage du compte**, et (B) ajouter un petit bouton repliable **« Voir la transcription »** sous la note vocale pour relire le texte réellement envoyé à l'IA.

#### A. Persistance durable de l'audio ✅
- **Nouveau module** `src/lib/voiceStorage.ts` : `uploadVoiceNote(blob, userId, mimeType)` téléverse le blob via **SeaweedFS** (`uploadToSeaweedFS`, aperçu public) sous le dossier personnel **`users/{userId}/ai-voice/`** → l'audio est rangé dans le **stockage du compte** (compté dans le quota) et reste lisible par une balise `<audio>`. Garde-fou de taille (10 Mo) + extension déduite du mime (webm/m4a/ogg/mp3/wav).
- `useVoiceDictation` : `VoiceResult` expose désormais aussi **`audioBlob`** (le Blob brut) en plus de l'`audioUrl` local (lecture immédiate).
- `ClientChatTab.handleSend` : accepte un `audio` enrichi (`blob`, `mime`). Le message s'affiche **immédiatement** avec l'URL blob, et un helper **`ensureVoiceUrl()`** téléverse l'audio **une seule fois** (uniquement lorsqu'on s'apprête réellement à interroger le chat), puis joint `{ url, duration, mime }` au corps envoyé à l'edge function.
- **Edge function `zifek-client-chat`** : accepte `audio` dans le corps et **persiste la référence durable** dans les `attachments` du message utilisateur (`[{ kind: 'voice_note', url, duration, mime }]`). Le `body` du message reste la **transcription** (mémoire conversationnelle IA).
- **`coreClientChat`** (`loadClientAiConversation`) : au chargement du fil, reconstitue le champ **`audio`** (`{ url, duration }`) depuis les `attachments` des messages utilisateur → la note vocale est **réécoutable après refresh**. Les messages assistant gardent leurs `results`.

#### B. Bouton « Voir la transcription » ✅
- `ChatVoiceNote` accepte une prop **`transcript`** et affiche, sous la forme d'onde, un petit bouton repliable **« Voir la transcription » / « Masquer la transcription »** avec le texte transcrit (le `content` du message). Rendu en rôles StyleSystem, `break-words` / `whitespace-pre-wrap`.
- `ClientChatTab` transmet `transcript={msg.content}` au lecteur.

- **Fichiers clés** : `src/lib/voiceStorage.ts`, `src/hooks/useVoiceDictation.ts`, `src/components/feature/VoiceInputButton.tsx`, `src/pages/client/dashboard/components/ClientChatTab.tsx`, `src/pages/client/dashboard/components/ChatVoiceNote.tsx`, `src/lib/coreClientChat.ts`, `supabase/functions/zifek-client-chat/index.ts`.
- **Vérifié** : code + **build ✅** + **edge function redéployée ✅**. Les notes vocales antérieures (avant cette phase) n'ont pas d'audio persisté ; seules les nouvelles sont réécoutables après refresh. Si l'upload échoue, repli transparent sur l'URL locale (réécoute pendant la session).

### Phase 163 : Chat IA — classement par pertinence, période rapide des stats & comparatif YoY dans les exports ✅
- **Objectif** : (A) rendre les recherches du chat IA **réellement précises** (une demande « manicure / soins du visage » ne doit plus renvoyer une prestation de coiffure), (B) ajouter un **filtre de période rapide** (7 j / 30 j / 90 j / année) au-dessus des statistiques, et (C) afficher le **comparatif « année précédente »** de la courbe d'acquisition dans le **rapport PDF** et la **présentation PowerPoint** investisseurs.

#### A. Chat IA — classement par pertinence ✅
- **Cause du problème** : la recherche filtrait avec un `or()` (n'importe quel mot-clé matche) mais **ne classait pas** les résultats → une prestation partageant un seul mot générique (« coiffeur ») remontait avant la vraie correspondance.
- **Edge function `zifek-client-chat`** : nouveaux helpers `foldText` (minuscules + sans accents, « pédicure » ↔ « pedicure ») et `relevanceScore` (un mot trouvé dans le **titre** pèse 2 points, dans la **description/catégorie** 1 point). Après collecte complète, les résultats sont **triés par score décroissant** et ceux de **score 0** sont écartés dès qu'une correspondance réelle existe.
- **Prompt IA durci** : nouvelle règle — quand le message contient plusieurs besoins, retenir le besoin **central le plus précis et le plus spécifique** (manicure, pédicure, soins du visage…) plutôt qu'un mot de métier voisin ou un mot de lieu (salon, coiffeur).
- **Voix & tokens (confirmation)** : seul le **texte transcrit** est envoyé à l'IA (`message` + `history`) ; l'audio n'est joint que comme **référence de persistance** (URL dans les `attachments`) et **ne consomme aucun token** — c'est déjà une économie sur le mécanisme, validé sans changement de code.

#### B. Filtre de période rapide ✅
- `StatsFilterHero` : nouvelle rangée de puces **7 jours / 30 jours / 90 jours / Année** (état actif surligné), au-dessus des champs date.
- `page.tsx` (SuperAdmin → Statistiques) : `handleQuickRange(days)` recalcule et **applique immédiatement** le périmètre (mémorisé comme le filtre classique) ; `activeQuickDays` met en évidence la puce correspondant au périmètre courant.

#### C. Comparatif « année précédente » dans les exports ✅
- **Rapport PDF** (`investorReport.ts`) : la courbe d'acquisition dessine désormais **3 barres par mois** — Sites (cette année), **Sites (an dernier)**, Comptes — avec légende mise à jour et maximum recalculé.
- **Présentation PowerPoint** (`presentationExport.ts`) : la diapo « Acquisition » affiche la même **troisième série** (sites de l'année précédente) et la légende enrichie.

#### D. Sources de trafic — vérification ✅
- Vérification en base : 171 visites historiques ont `source = null` (colonne non renseignée avant l'implémentation) → elles retombent dans « Direct / inconnu » ; c'est **honnête**, pas un bug.
- Le pipeline est **branché de bout en bout** (`detectTrafficSource()` côté client → `trackThemePageVisit` → Edge Function `theme-visit-track` → `theme_page_visits.source`) : chaque **nouvelle** visite arrive donc avec sa source réelle (Google, WhatsApp, Instagram…) et le camembert se remplit au fil du temps.

- **Fichiers clés** : `supabase/functions/zifek-client-chat/index.ts` (scoring + prompt), `src/pages/superadmin/stats/components/StatsFilterHero.tsx`, `src/pages/superadmin/stats/page.tsx`, `src/lib/investorReport.ts`, `src/lib/presentationExport.ts`.
- **Vérifié** : code + **build ✅**. Le rendu visuel final du camembert et des exports, c'est l'utilisateur qui le confirme.

### Phase 164 : Chat IA (médias multiples, contexte de réservation, réajustement), accueil (services, logos, avatars), pages légales & stats (sources, période marchand) ✅
- **Objectif** : (A) afficher plusieurs images ET vidéos dans le modal détail du chat IA, (B) comprendre « réserve-moi le service que je viens de voir » (mémoire de conversation), (C) ajouter le bouton « Ce n'est pas ce que je cherche », (D) corriger le compteur « 0 services » de l'accueil, (E) afficher les vrais logos des commerces + avatars de profil par défaut, (F) créer les pages légales, (G) courbe « évolution des sources » côté SuperAdmin, (H) filtre de période rapide étendu côté marchand.

#### A. Modal chat IA — plusieurs images + vidéos ✅
- **Cause** : les services marketplace et réservations ne portaient qu'**une seule** image côté edge function.
- **Edge function `zifek-client-chat`** : les annonces marketplace exposent désormais un **tableau `media`** (image principale + images additionnelles de `annonces_images`) et `videos` (tableau) ; les services classiques exposent aussi `media`/`videos` (`services.video`). Le composant `ChatMediaGallery` (déjà présent) affiche donc miniatures + visionneuse plein écran.

#### B. Chat IA — contexte de réservation ✅
- `ClientChatTab` : nouveau helper `findReferencedResult` (résolution du service cité à partir du **dernier message de résultats** de l'assistant). Si le client dit « réserve-moi le service X que je vois… » : si X est **réservable** → réservation directe ; sinon → message honnête invitant à contacter le commerce (au lieu d'une recherche hors-sujet).

#### C. Chat IA — bouton « Ce n'est pas ce que je cherche » ✅
- Sous chaque résultat : bouton qui **pré-remplit** le champ de saisie avec une consigne de correction et y place le focus — réajustement en un clic, contexte conservé.

#### D. Accueil — compteur de services réel ✅
- `usePlatformStats` : `services` (table historique vide) remplacé par `countServices()` = `nospartenairesservices` + `booking_services` + `annonce(type=services)`.

#### E. Accueil — logos des commerces + avatars par défaut ✅
- `usePlatformStats` récupère le **logo réel** des commerces depuis `users.image` (et le nom commercial), en plus du domaine cliquable.
- `defaultImages.ts` : nouvel `DEFAULT_AVATAR` + `avatarOr()` ; affiché dans la navbar d'accueil et la navbar de l'espace client quand `user.image` est vide.

#### F. Pages légales ✅
- Nouvelle page `LegalPage` (Politique de confidentialité + Conditions générales d'utilisation), routes `/confidentialite` et `/conditions-utilisation`, liens du pied de page corrigés.

#### G. Stats SuperAdmin — évolution des sources ✅
- `useSuperStats` : nouvelle série quotidienne `sourceEvolution` (par provenance : Google, WhatsApp…). Nouveau composant `SourceEvolution` (courbe multi-lignes) affiché sur la page Statistiques.

#### H. Stats marchand — période rapide étendue ✅
- `dashboard/analytics` : filtre **7 j / 30 j / 90 j / 1 an** à la place de 7/30.

- **Fichiers clés** : `supabase/functions/zifek-client-chat/index.ts`, `src/hooks/usePlatformStats.tsx`, `src/lib/defaultImages.ts`, `src/pages/home/components/{Navbar,Footer,Testimonials}.tsx`, `src/pages/client/dashboard/components/{ClientChatTab,ClientDashboardNavbar}.tsx`, `src/pages/public/{LegalPage,TestimonialsPage}.tsx`, `src/hooks/useTestimonials.ts`, `src/router/config.tsx`, `src/hooks/useSuperStats.ts`, `src/pages/superadmin/stats/components/SourceEvolution.tsx`, `src/pages/dashboard/analytics/page.tsx`.
- **Vérifié** : code + **build ✅**, edge function `zifek-client-chat` **redéployée ✅**.
- **Testimonials « Ils ont choisi ZIFEK » — vrais témoignages** ✅ : nouvelle table `merchant_testimonials` (name, role_function, business_name, message, rating, avatar, status) + RLS (SELECT/INSERT). Page publique `/temoignages` (formulaire de dépôt avec note étoilée, honeypot anti-spam, plafond 500 caractères, pré-remplissage si connecté + liste des témoignages). La section d'accueil affiche en priorité les **vrais témoignages** de la base (repli sur les témoignages éditoriaux) + bouton « Laissez votre témoignage ».

### Phase 165 : Trafic des pages de contenu, notifications OneSignal, modération des témoignages & galerie boutique du chat ✅
- **Objectif** : (A) compter le trafic des pages produit/service/hébergement/booking/formulaire et l'afficher dans les stats SuperAdmin (au lieu de « 0 »), (B) faire réellement délivrer les notifications OneSignal côté serveur (messages/commandes/réservations), (C) modérer les témoignages côté SuperAdmin, (D) afficher la galerie multi-images dans la fiche boutique du chat.

#### A. Stats SuperAdmin — trafic des pages de contenu ✅
- **Cause** : `useSuperStats` lisait les tables historiques legacy (`visiteproduitsiteweb`/`visiteservicesiteweb`) restées **vides**, alors que le vrai suivi est enregistré dans `theme_page_visits`. De plus, les pages services/réservation/formulaire/hébergement **ne déclenchaient aucun suivi**.
- **Suivi ajouté** : `useThemePageTracking` sur `BookingPage` (`booking`), `FormPage` (`form`), `DetailHebergementPage` (`hebergement`) — les fiches produit/service/annonce étaient déjà suivies.
- **`useSuperStats`** : `loadThemeVisits` récupère aussi `path` ; nouveau `parseVisitKind(path)` qui déduit la nature réelle de la page (`/produit|/product` → produit, `/service` → service, `/booking`, `/forms`, `/hebergement`). Les compteurs `productVisits`/`serviceVisits` intègrent le suivi de thème ; nouveaux KPI `bookingVisits`, `formVisits`, `hebergementVisits`. Les classements **Produits/Services les plus visités** fusionnent désormais `theme_page_visits` (noms résolus via `product_items`, `nospartenairesservices`, `annonce`).
- **Page `superadmin/stats`** : nouvelle rangée de cartes KPI (réservations, formulaires, hébergements).

#### B. Notifications OneSignal côté serveur ✅
- **Cause** : l'edge function `send-push` n'envoyait QUE du Web Push (VAPID) et **jamais** via OneSignal — donc, même OneSignal activé, les messages/commandes/réservations ne partaient pas par ce canal.
- **`send-push`** : si `zifek.onesignal_enabled` + `onesignal_app_id` + `onesignal_rest_api_key` sont présents, l'utilisateur est ciblé par `external_id` (via `OneSignal.login(userId)` fait côté client) par un POST à l'API OneSignal, en complément du Web Push natif. Best-effort (ne bloque jamais).
- L'appareil (canal interne) reste enregistré dans `push_devices` (plateforme + user-agent + empreinte navigateur).

#### C. Modération des témoignages ✅
- `submitTestimonial` insère désormais en `status = 'pending'` (plus de publication directe).
- Nouvelle page SuperAdmin `/superadmin/temoignages` (filtres en attente/publiés/masqués, approuver · masquer · remettre en attente · supprimer) + entrée de navigation. RLS `UPDATE`/`DELETE` ajoutées sur `merchant_testimonials`.
- Page publique `/temoignages` : message de confirmation « publié après validation ».

#### D. Fiche boutique du chat — galerie multi-images ✅
- `MerchantCardModal` : les services exposent toutes leurs images (chaîne `|`), et les annonces marketplace récupèrent leurs images additionnelles (`annonces_images`) — la fiche détail affiche donc LA MÊME galerie multi-images que la fiche produit, dans le catalogue du commerce.

- **Vérifié** : récupération de mot de passe — structure OK (`password_resets` + bcrypt + `send-password-reset`), mais **envoi d'email bloqué** tant que Resend n'est pas configuré (clé/domaine absents).
- **URL webhook FeexPay** : `https://vpe2e6ibvgugvmg4gt26.helloreaddy.com/functions/v1/feexpay-callback` (à recopier dans le tableau de bord FeexPay).
- **Fichiers clés** : `src/pages/public/{BookingPage,FormPage,DetailHebergementPage}.tsx`, `src/hooks/useSuperStats.ts`, `src/pages/superadmin/stats/page.tsx`, `supabase/functions/send-push/index.ts`, `src/pages/superadmin/temoignages/page.tsx`, `src/components/feature/SuperAdminLayout.tsx`, `src/router/config.tsx`, `src/pages/client/dashboard/components/MerchantCardModal.tsx`, `src/hooks/useTestimonials.ts`.
- **Vérifié** : code + **build ✅**, edge function `send-push` **redéployée ✅**.

### Phase 166 : Deep-link des notifications, IA produit fiabilisée, PWA responsive, Content Studio réparé & stats (conversion + filtres) ✅
- **Objectif** : (A) faire ouvrir la BONNE page au clic d'une notification OS (commande → commandes, réservation → réservations, message → messages), (B) réparer le remplissage IA de `/dashboard/products/new`, (C) rendre la barre mobile du PWA responsive + afficher la photo de profil (ou par défaut), (D) réparer la génération vidéo du Content Studio + afficher les étapes, (E) afficher le taux de conversion fiche service → réservation et (F) filtrer les produits les plus visités par source.

#### A. Deep-link des notifications (OneSignal + Web Push + locales) ✅
- **Cause** : les push partaient **sans URL cible** → OneSignal/service worker ouvraient la racine (`/dashboard`).
- `pushDevices.ts` : nouveaux helpers `notificationTargetPath(type, { publicationId })` (commande → `/dashboard/orders`, message → `/dashboard/messages`, réservation → `/dashboard/apps/zcalendar`, contact, stock, formulaire, transfert, fidélité…) et `notificationTargetUrl()` (URL absolue via `window.location.origin`).
- `notifications.ts` : `pushNotification` transmet désormais `url` (absolue) à `triggerPushForUser`.
- `PwaProvider` : les notifications locales utilisent la cible réelle par type (au lieu de `BASE_URL`).
- `chatOrder.ts` / `CommandePage.tsx` : push de commande avec titre, corps et `url` vers la page des commandes (+ numéro de commande).
- `send-push` (serveur) : repli — si aucun `url` n'est fourni, il est **déduit du type** (`notifPath`) et rendu absolu via l'host de la fonction. Appliqué au Web Push **et** à OneSignal.

#### B. Remplissage IA produit (`/dashboard/products/new`) ✅
- `product-ai-fill` renvoie désormais **HTTP 200** pour toutes les erreurs gérées (au lieu de 400/500/502) → le client n'affiche plus l'opaque « Edge Function returned a non-2xx status code » mais le vrai message (clé IA absente, image manquante, moteur lent…).
- Délais resserrés (`PER_CALL_TIMEOUT_MS` 24 s, `TOTAL_DEADLINE_MS` 44 s) pour rester sous la limite de la passerelle.

#### C. PWA responsive & photo de profil ✅
- `DashboardLayout` (en-tête) et `SuperAdminLayout` (barre latérale) affichent la **photo de profil réelle** (`users.image`) via `avatarOr()` avec repli sur l'avatar par défaut — plus de simple lettre.
- `MobileBottomNav` fiabilisé : items `flex-1 min-w-0`, labels `truncate` sur toute la largeur, icônes 18 px, safe-area conservée, `aria-label` — la barre ne déborde plus sur petits écrans.

#### D. Content Studio — génération réparée + étapes ✅
- **Cause principale** : `callAi` n'avait **aucun timeout** → un moteur lent bloquait la requête au-delà de la limite passerelle (504 → « non-2xx »).
- `content-studio` : `AbortController` de **40 s par appel** dans `callAi`, avec repli sur le moteur suivant et message de délai explicite.
- `contentStudio.ts` : helper `invokeStudio` + `studioErrorDetail` qui remontent le **vrai message** de la fonction (lecture du corps d'erreur) au lieu du message générique ; repli « Le moteur IA met trop de temps à répondre ».
- Page projet : nouveau panneau de **progression par scène** (« Scène N — en génération / terminée / échec ») pendant la génération vidéo séquentielle, avec compteur `n/total`.

#### E. Stats — conversion fiche service → réservation ✅
- `useSuperStats` : nouveau compteur `bookings` (réservations créées sur la période, filtrées par les services de réservation des sites concernés) et `serviceConversion` (`réservations / vues de fiches service × 100`).
- Nouvelle carte KPI « Conversion fiche service → réservation » (+ sous-titre `X réservation(s) / Y vue(s)`) sur `/superadmin/stats`.

#### F. Stats — filtre par source des produits les plus visités ✅
- `useSuperStats` : agrégation des vues produit **par source** → `productSources` (Google / WhatsApp / Instagram…) et `topProductsBySource` (classement par source).
- `TopListCard` : rangée de filtres optionnels (pastilles « Toutes sources » + une par source). Sur la carte **Produits les plus visités**, le classement se filtre en un clic (filtrage local, sans re-requête).

- **Fichiers clés** : `src/lib/{pushDevices,notifications,chatOrder,contentStudio}.ts`, `src/components/feature/{PwaProvider,DashboardLayout,SuperAdminLayout,MobileBottomNav}.tsx`, `src/pages/public/CommandePage.tsx`, `supabase/functions/{send-push,product-ai-fill,content-studio}/index.ts`, `src/hooks/useSuperStats.ts`, `src/pages/superadmin/stats/{page.tsx,components/TopListCard.tsx}`, `src/pages/dashboard/apps/content-studio/project/page.tsx`.
- **Vérifié** : code + **build ✅**, edge functions `send-push`, `product-ai-fill` et `content-studio` **redéployées ✅**.
- **À savoir** : la récupération de mot de passe reste **inopérante tant que Resend n'est pas connecté** (clé API + domaine vérifié).

### Phase 167 : Notifications multi-moteurs, chat IA agent de voyage, séparation Messages/Chat IA, auto-versioning GitHub & ZCall WebRTC maison ✅
- **Objectif** : (A) réparer l'arrivée des notifications, (B) transformer le chat IA de `mon-compte` en **agent de voyage** (activités, hôtels/villas, lieux à visiter), (C) séparer la page **Messages** (privé) de la page **Chat IA**, (D) **incrémenter automatiquement la version** à chaque push GitHub et l'afficher sur tous les dashboards, (E) fixer la **durée minimale de ZCall à 1h30** et garantir un **lien unique**, (F) remplacer Jitsi par **notre propre système de visioconférence WebRTC**, avec (G) session utilisateur, bloc-notes persisté et dossier de fichiers partagés.

#### A. Notifications — plus de dépendance à un seul moteur ✅
- **Cause** : quand OneSignal était activé, tout le **Web Push natif était désactivé** (`if (!user?.id || nsEngine) return;`). Si OneSignal était mal configuré (clé REST absente, `external_id` non associé), **plus rien ne partait**.
- `PwaProvider` : l'abonnement **Web Push natif tourne désormais TOUJOURS**, en parallèle d'OneSignal → repli garanti.
- `notifyPush.ts` / `notifications.ts` : le `type` métier est transmis à `send-push` (le serveur déduit la page cible même sans `url`).
- Vérifié : RLS permissive sur `notifications` / `push_devices` / `push_subscriptions` (aucun blocage côté base).

#### B. Chat IA `mon-compte` → agent de voyage ✅
- `zifek-client-chat` : prompt enrichi — pour un séjour, l'assistant propose **activités**, **hébergements** (hôtels/villas/riads) et **lieux à visiter**, et peut suggérer un **programme** (matin/après-midi/soir) appuyé sur des offres réelles.
- Nouvelle recherche `searchHebergements` (module Hébergement) déclenchée pour les requêtes de voyage (`isTravelRequest`), renvoyant un lien direct `href` vers la fiche du bien.
- `ClientChatTab` : les résultats porteurs d'un `href` (hébergement) ouvrent la **fiche hébergement** au lieu de la fiche commerce générique.

#### C. Séparation Messages ↔ Chat IA ✅
- Nouveau `ClientPrivateMessagesTab` : la page **Messages** ne contient plus que les **échanges privés** avec les boutiques. Le **Chat IA** garde sa propre page.
- `ClientMessagesTab` (mixte) n'est plus monté ; la barre latérale et le menu mobile pointaient déjà vers deux entrées distinctes (« Chat IA » / « Messages »).

#### D. Auto-versioning GitHub ✅
- Fichier `VERSION` + script `scripts/bump-version.mjs` (v1.0 → v1.1 → … → v1.9 → **v2.0**) qui met à jour `VERSION` **et** la constante `ZIFEK_VERSION` de `src/lib/platformVersion.ts`.
- Workflow `.github/workflows/version-bump.yml` : à chaque push sur `main`/`master`, incrément puis commit `[skip ci]`.
- La version reste affichée au pied des menus via `PlatformVersionBadge` (dashboards marchand, SuperAdmin, espace client).

#### E. ZCall — durée minimale & lien unique ✅
- Durée minimale **1h30** : options à partir de 90 min, défauts 90, `duration_minutes` forcé à `max(90, choisi)`.
- Identifiant de salle généré par **`crypto.getRandomValues`** (6-6-6-4 caractères) → probabilité de collision négligeable, aucun lien réutilisable.

#### F. ZCall — notre propre visioconférence WebRTC ✅
- **Fini Jitsi** : `ZCallRoomPage` utilise désormais notre moteur `useZCallWebRTC` (WebRTC natif, topologie mesh, signalisation par **broadcast temps réel du Backend**). Aucune page ni serveur tiers.
- Salle complète : vignettes vidéo, couper micro/caméra, **partage d'écran**, statut de connexion, compteur de participants.
- Colonne `zcall_meetings.kind` (`meeting`/`live`) pour préparer les **lives** ; structure prête pour un SFU média ultérieur (le transport seul changera).

#### G. ZCall — session, bloc-notes & dossier partagé ✅
- **Session** : le nom est pré-rempli depuis la session ; connecté → bloc-notes rattaché au compte.
- **Bloc-notes** (`zcall_notes`, auto-sauvegarde) : persistant par participant (compte ou appareil).
- **Dossier partagé** (`zcall_files`) : chaque participant dépose des fichiers (dossier préparé à l'avance inclus) visibles par tous, en temps réel.

- **Fichiers clés** : `src/components/feature/PwaProvider.tsx`, `src/lib/{notifyPush,notifications,zcall}.ts`, `src/pages/client/dashboard/components/{ClientPrivateMessagesTab,ClientChatTab}.tsx`, `src/pages/client/dashboard/page.tsx`, `supabase/functions/zifek-client-chat/index.ts`, `src/lib/platformVersion.ts`, `VERSION`, `scripts/bump-version.mjs`, `.github/workflows/version-bump.yml`, `src/pages/dashboard/apps/zcall/page.tsx`, `src/pages/public/ZCallRoomPage.tsx`, `src/pages/public/zcall/useZCallWebRTC.ts`, `src/pages/public/zcall/components/{VideoTile,CallControls,NotepadPanel,SharedFilesPanel}.tsx`.
- **Migration** : `CREATE TABLE zcall_notes / zcall_files` (+ RLS publique par lien), `ALTER TABLE zcall_meetings ADD COLUMN kind`.
- **Vérifié** : code + **build ✅**, edge function `zifek-client-chat` **redéployée ✅**.
- **Limites honnêtes** : le mesh WebRTC est idéal jusqu'à ~4-6 participants ; au-delà (lives), un serveur média (SFU : LiveKit / mediasoup) sera nécessaire. La signalisation utilise le temps réel du Backend (à valider en live sur `zifek.fr`).

### Phase 168 : SFU média (Lives à grande échelle) & fiabilisation de la clé REST OneSignal ✅
- **Objectif** : (A) préparer le **branchement d'un serveur média (SFU)** pour ouvrir les **lives vidéo** et les grandes visioconférences, (B) **vérifier/renseigner la clé REST OneSignal** (SuperAdmin → Paramètres IA) pour l'envoi serveur.

#### A. Serveur média (SFU) — LiveKit auto-hébergé ✅
- **Colonnes ajoutées à `zifek`** (non destructif) : `sfu_enabled`, `sfu_provider` (défaut `livekit`), `sfu_url`, `sfu_api_key`, `sfu_api_secret`. La **clé et le secret restent côté plateforme** (jamais exposés aux participants).
- **Edge Function `zcall-token`** (nouvelle, `verify_jwt=false`) : valide que la salle existe (`zcall_meetings`), lit la config SFU côté serveur, puis **signe un jeton d'accès LiveKit** (JWT HS256, claims `video.roomJoin/canPublish/canSubscribe`) — aucune dépendance SDK, signature via Web Crypto (`crypto.subtle`, HMAC-SHA256). Le navigateur ne reçoit qu'un **jeton éphémère** (6 h).
- **Client lib `src/lib/zcallSfu.ts`** : `fetchSfuConfig()` (lecture publique `sfu_enabled`/`sfu_url`) et `requestSfuToken(room, identity, name)` (appel de l'edge function).
- **Hook `useZCallSfu`** (`src/pages/public/zcall/useZCallSfu.ts`) : transport **SFU** via `livekit-client` (import **dynamique**, code-splitté → non téléchargé si SFU inactif). Il expose **exactement la même interface** que le moteur mesh (`UseZCallResult`) : même salle, mêmes composants (`VideoTile`, `CallControls`, `NotepadPanel`, `SharedFilesPanel`). Gestion : souscription/désouscription des pistes distantes (reconstruit un `MediaStream` à partir des `mediaStreamTrack`), micro/caméra, **partage d'écran**, déconnexion.
- **Bascule automatique** dans `ZCallRoomPage` : `mesh` par défaut, `sfu` si configuré et activé, avec **repli automatique sur le mesh** si le SFU échoue. Badge d'état (`SFU` / `Direct`) dans la barre supérieure.
- **Carte SuperAdmin « Serveur média (SFU) »** (`SfuSettings.tsx`, montée dans `/superadmin/settings`) : activation, URL WebSocket (`wss://…`), clé API, secret API (masqués), validation, enregistrement (RLS `zifek_auth_update` pour utilisateurs authentifiés).
- **Dépendance** : `livekit-client` ajouté à `package.json` (chunk séparé).
- **Structure Lives déjà prête** : `zcall_meetings.kind` (`meeting`/`live`) — le transport seul change.

#### B. Clé REST OneSignal — vérification serveur ✅
- **Constat base** : l'App ID et la clé REST étaient **déjà renseignés**, mais `onesignal_enabled = false` → l'envoi serveur OneSignal était **coupé**.
- **Action `onesignal-status` ajoutée à `send-push`** : renvoie `{ configured, enabled, valid, reason }` et **vérifie réellement la clé** auprès de l'API OneSignal (`GET /notifications?app_id=…`, en-tête `Authorization: Key …`) → `valid`/`http_403`/`no_rest_key`…
- **UI `OneSignalSettings`** : badges **« App ID OK »** et **« Envoi serveur prêt »** / « Clé REST manquante », **validation** (clé REST requise à l'activation), bouton **« Tester la clé »** (appel `send-push` action `onesignal-status`) avec résultat en direct, et avertissement lorsque OneSignal est désactivé.

- **Fichiers clés** : `supabase/functions/zcall-token/index.ts` (nouvelle), `supabase/functions/send-push/index.ts` (action `onesignal-status`), `src/lib/zcallSfu.ts`, `src/pages/public/zcall/useZCallSfu.ts`, `src/pages/public/ZCallRoomPage.tsx`, `src/pages/superadmin/settings/components/{SfuSettings,OneSignalSettings}.tsx`, `src/pages/superadmin/settings/page.tsx`, `package.json`.
- **Migration** : `ALTER TABLE zifek ADD COLUMN sfu_enabled/sfu_provider/sfu_url/sfu_api_key/sfu_api_secret`.
- **Vérifié** : **build ✅**, edge functions `zcall-token` et `send-push` **déployées ✅**.
- **Non testé en live** : nécessite un **SFU LiveKit auto-hébergé** (URL + clé/secret) saisi dans Paramètres ; la bascule SFU ↔ mesh, le jeton et le partage d'écran restent à confirmer en conditions réelles.

### Phase 169 : ZCall — lien joignable, salle complète (droits hôte, live, vote, YouTube, réseau, enregistrement), bloc-notes Word, partages publics, dossiers Médias & fin auto par durée ✅
- **Objectif** : finaliser la grande vague ZCall — rendre le **lien d'invitation joignable**, transformer la salle en véritable **visioconférence pilotée par l'hôte** (avec lives), persister le **bloc-notes comme fichier Word**, offrir le **partage public** de documents/dossiers, créer des **dossiers dans Médias** et calculer la **fin de réunion automatiquement** selon la durée.

#### A. Lien ZCall joignable ✅
- **Cause** : un lien du type `maboutique.zifek.fr/zcall/xxx` chargeait **toute la vitrine du tenant** (lourde) au lieu de la salle → « site inaccessible / délai dépassé ».
- **Correctif** : les routes `zcall`, `call`, `partage` sont reconnues comme **routes applicatives** même sur un sous-domaine boutique (`APP_PATH_RE` dans `App.tsx`), et le **lien d'invitation est toujours généré sur le domaine principal** (`getMainSiteUrl()` → `https://zifek.fr/zcall/xxx`).
- **Fichiers clés** : `src/App.tsx`, `src/lib/zcall.ts` (`getMeetingUrl`), `src/pages/dashboard/apps/zcall/page.tsx`.

#### B. Salle ZCall pilotée par l'hôte ✅
- Nouvelle couche temps réel `useRoomControl` : **participants en direct**, **qualité réseau (latence ping ms)**, **couper le micro de tout le monde**, **lever la main / autoriser à présenter** (accord de l'hôte).
- **Sondage (vote)** lancé par l'hôte, votable en direct ; **vidéo YouTube** partagée par l'hôte et lue par tous.
- **Mode Live** : l'hôte diffuse seul, les autres en **spectateurs** (aucune caméra/micro publiés). Les deux moteurs média (`useZCallWebRTC`, `useZCallSfu`) exposent `setMicEnabled`/`setCamEnabled` et un mode publication/spectateur.
- **Notification push automatique** (Web Push + OneSignal) au démarrage d'un **live** (action `broadcast-live` de `send-push`).
- **Enregistrement** (`useZCallRecorder`) : grille vidéo (canvas) + audio mixés, encodage WebM compressé (~2,5 Mbps), **envoyé dans `/dashboard/media`**.
- **Fichiers clés** : `src/pages/public/zcall/useRoomControl.ts`, `useZCallRecorder.ts`, `components/{PeoplePanel,VotePanel,YoutubePanel,HostControls,SignupModal}.tsx`, `src/pages/public/ZCallRoomPage.tsx`.

#### C. Bloc-notes = vrai fichier Word ✅
- Au clic sur le bloc-notes, si l'utilisateur est connecté, création d'un **document Word dans `/dashboard/documents`** (auto-sauvegardé, lié via `zcall_notes.document_id`). Sinon, **notice + création de compte en ligne** (modal `SignupModal` dans la salle, **sans recharger la page**).
- **Fichiers clés** : `src/lib/zcall.ts`, `src/pages/public/zcall/components/{NotepadPanel,SignupModal}.tsx`.

#### D. Partage public de documents / dossiers ✅
- Table `zcall_shares` (instantané `content` + `password_hash`) : lien public **consultable sans compte**, **mot de passe facultatif**. Modal `DocsShareModal` + page publique `/partage/:token`.
- **Fichiers clés** : `src/components/feature/DocsShareModal.tsx`, `src/pages/public/PartagePage.tsx`, `src/router/config.tsx`.

#### E. Dashboard ZCall — dossiers de réunion, fin auto par durée ✅
- Après création d'une réunion, bouton **« Préparer les documents de la réunion »** (et bouton **Docs** sur chaque carte) → `DocsShareModal` alimenté par les **dossiers/fichiers de `/dashboard/documents`**, ajoutés au **dossier partagé de la réunion** (`zcall_files`).
- **Fin automatique par durée + date de début** : une réunion `active` est clôturée quand `début + durée + marge (15 min)` est dépassée (le début = heure programmée sinon date de création) — remplace l'ancien plafond fixe de 5 h.
- **Fichiers clés** : `src/pages/dashboard/apps/zcall/page.tsx`.

#### F. Médias — création de dossiers & prise en charge Word/Excel/PDF ✅
- Bouton **« Nouveau dossier »** dans `/dashboard/media` (marqueur `.keep` dans le stockage → le dossier apparaît même vide ; nom assaini).
- **Upload élargi** : `image/*`, `video/*`, `.pdf/.doc/.docx/.xls/.xlsx/.csv/.ppt/.pptx/.txt/.rtf/.odt/.ods`. Icônes et couleurs **par type de document** (Word, Excel, PDF, PowerPoint, texte).
- **Fichiers clés** : `src/lib/seaweedfs.ts` (`createFolder`, `placeholder`), `src/pages/dashboard/media/page.tsx`.

- **Migration** : `CREATE TABLE zcall_notes / zcall_files / zcall_shares` (+ index d'unicité `room_id,session_key` pour l'upsert du bloc-notes) ; `ALTER TABLE zcall_notes ADD COLUMN document_id bigint` ; `ALTER TABLE zcall_meetings ADD COLUMN kind text DEFAULT 'meeting'`.
- **Vérifié** : **build ✅**, edge functions `send-push` (actions `broadcast-live`, `onesignal-status`) et `zcall-token` **déployées ✅**, tables `zcall_shares`/`zcall_notes.document_id` **présentes**.
- **Non testé en live** : visio multi-appareils, arrivée réelle des push, enregistrement long et partage public restent à confirmer depuis un navigateur réel.

### Phase 170 : ZCall — rôle « présentateur » (partage d'écran à distance), historique des enregistrements dans Médias & tableau de bord Live ✅
- **Objectif** : désigner à distance un **présentateur** (partage d'écran piloté par l'hôte), centraliser l'**historique des enregistrements ZCall** (durée + taille) dans `/dashboard/media` (dossier « ZCall »), et doter les lives d'un **tableau de bord** (lives passés/à venir + statistiques de spectateurs).

#### A. Rôle « présentateur » (partage d'écran forcé à distance) ✅
- `useRoomControl` gère désormais un **présentateur** : l'hôte désigne un participant → un évènement `presenter` est diffusé dans la salle ; le participant désigné reçoit une **invitation** (« Vous êtes désigné présentateur ») et lance le partage d'écran en un clic (le partage nécessite une action utilisateur du navigateur).
- La **présence** porte un champ `presenting` → la liste des participants affiche **qui présente** (badge « Présente », ligne surlignée, bandeau « X présente son écran »), et le rôle peut être **retiré** par l'hôte.
- **Fichiers clés** : `src/pages/public/zcall/useRoomControl.ts`, `components/{PeoplePanel,HostControls}.tsx`, `src/pages/public/ZCallRoomPage.tsx`.

#### B. Historique des enregistrements dans Médias (dossier « ZCall ») ✅
- Les enregistrements sont désormais déposés dans le dossier **`users/{id}/ZCall`** (visible dans `/dashboard/media`) **et** leurs métadonnées (**durée**, **taille**) sont conservées dans la table **`zcall_recordings`**.
- Nouveau panneau **« Enregistrements ZCall »** sur `/dashboard/media` (affiché à la racine et dans le dossier « ZCall ») : titre, date, **durée** (`mm:ss`/`h:mm:ss`), **taille**, lecture, copie du lien, suppression.
- **Fichiers clés** : `src/pages/public/zcall/useZCallRecorder.ts`, `src/lib/zcall.ts` (`listRecordings`, `deleteRecording`, `formatDuration`), `src/pages/dashboard/media/components/ZCallRecordingsPanel.tsx`, `src/pages/dashboard/media/page.tsx`.

#### C. Tableau de bord « Live » ✅
- Nouvel onglet **Live** dans `/dashboard/zcall` : création d'un live (instantané ou programmé, `kind = 'live'`), KPI (**lives diffusés, à venir, spectateurs uniques, pic de spectateurs**, temps de visionnage cumulé), listes **lives à venir** et **lives passés** avec, pour chacun, spectateurs uniques, pic simultané et visionnage cumulé.
- **Comptage des spectateurs** : un spectateur (hors animateur) ouvre une session de vue dans `zcall_live_views` (clôturée au départ avec son temps de visionnage) ; l'animateur enregistre le **pic de spectateurs simultanés** (`zcall_meetings.live_peak_viewers`).
- **Fichiers clés** : `src/pages/dashboard/apps/zcall/LiveDashboard.tsx`, `src/pages/dashboard/apps/zcall/page.tsx`, `src/lib/zcall.ts` (`startLiveView`, `endLiveView`, `updateLivePeak`, `listLiveMeetings`, `listLiveViews`), `src/pages/public/ZCallRoomPage.tsx`.

- **Migration** : `ALTER TABLE zcall_meetings ADD COLUMN live_peak_viewers integer DEFAULT 0, live_unique_viewers integer DEFAULT 0` ; `CREATE TABLE zcall_recordings` (user_id, room_id, meeting_id, title, url, storage_key, duration_seconds, size_bytes) ; `CREATE TABLE zcall_live_views` (meeting_id, room_id, user_id, viewer_key, watch_seconds, joined_at) (+ RLS permissive alignée sur les tables ZCall).
- **Vérifié** : **build ✅**, tables et politiques créées.
- **Non testé en live** : désignation d'un présentateur sur 2 appareils, remontée d'un enregistrement avec durée dans Médias, et comptage réel des spectateurs restent à confirmer depuis un navigateur réel.

### Phase 171 : ZCall (lien/accès invités), erreurs d'inscription claires & Hébergement (types + pays/villes en base) ✅
- **Objectif** : rendre la salle ZCall réellement accessible aux invités (liens sur le domaine principal + chargement robuste), offrir des **messages d'erreur clairs** à l'inscription, et brancher le module Hébergement sur la **base de données** (types personnalisables + pays/villes réels).

#### A. ZCall — lien & accès invités ✅
- Les **liens d'invitation sont toujours construits sur le domaine principal** (`https://zifek.fr/zcall/...`) et jamais sur le sous-domaine boutique (qui chargeait toute la vitrine → « site inaccessible / délai dépassé »). Le domaine de repli du tableau de bord est forcé sur `getMainSiteUrl()` (plus de lien boutique possible).
- **Chargement de la salle durci** : la réunion est recherchée par **deux requêtes distinctes** (slug puis `room_id`) au lieu d'un filtre `or` → plus robuste aux identifiants d'invitation ; écran d'erreur avec bouton **« Réessayer »** ; prise en charge des réunions `scheduled` dépassées (fermeture automatique).
- **RLS** : politiques publiques (`SELECT`/`INSERT`/`UPDATE`) ajoutées sur `zcall_meetings` (en plus de la policy existante) pour garantir l'accès quel que soit le rôle.
- **Fichiers clés** : `src/pages/public/ZCallRoomPage.tsx`, `src/pages/dashboard/apps/zcall/page.tsx`, `src/lib/zcall.ts`.

#### B. Inscription — erreurs claires & mot de passe robuste ✅
- Nouveau `src/lib/passwordPolicy.ts` : règles (8 caractères, majuscule, minuscule, chiffre), **score/barre de robustesse**, checklist en direct, et validation du couple mot de passe / confirmation.
- Page `/register` : erreurs **par champ** (nom, email, nom d'utilisateur, mot de passe, confirmation, boutique, pays, ville) + **vérification du format email** + bannière récapitulative ; les champs en erreur se vident dès correction.
- **Fichiers clés** : `src/lib/passwordPolicy.ts`, `src/pages/auth/register/page.tsx`.

#### C. Hébergement — types d'hébergement & pays/villes en base ✅
- **Nouvelle table `hebergement_categories`** (merchant_id nullable, slug, label, icon, sort_order) + RLS + **10 types par défaut** semés (Appartement, Villa, Maison, Riad, Hôtel, Maison d'hôtes, Studio, Chambre, Résidence, Autre).
- **Modal « Nouveau bien »** : les **types viennent de la base** avec création **inline** (« Nouveau type ») ; **pays** et **ville** sont des **sélecteurs alimentés par les tables `pays`/`ville`** (la ville dépend du pays choisi, dédoublonnée et triée).
- **Liste des biens (marchand)** : libellé/icône résolus depuis la base (`categoryMeta`).
- **Page publique `/hebergements`** : le **filtre « Type »** et les badges proviennent des **catégories en base** (repli sur les types par défaut si vide) → le visiteur peut afficher par catégorie.
- **Fichiers clés** : `src/lib/hebergement.ts` (`HebergementCategory`, `categoryMeta`, `slugifyCategory`), `src/hooks/useHebergement.ts` (`categories`, `createCategory`, `deleteCategory`), `src/pages/dashboard/apps/hebergement/components/{PropertyFormModal,PropertiesView}.tsx`, `src/pages/public/HebergementsPage.tsx`.

- **Migration** : `CREATE TABLE hebergement_categories` (+ RLS permissive + seed des 10 types globaux) ; `CREATE POLICY zcall_meetings_public_select/insert/update`.
- **Vérifié** : **build ✅**, table `hebergement_categories` créée et semée, politiques ZCall ajoutées.
- **Non testé au clic** : accès d'un invité depuis le lien principal, création d'un type personnalisé et filtrage public restent à confirmer depuis un navigateur réel.

### Phase 172 : Hébergement — table `typehebergement` + sous-types, filtres publics combinés, partage Documents & clic notification dans le PWA ✅
- **Objectif** : aligner les types d'hébergement sur un **vrai système de catégories** (table `typehebergement`, gestion identique aux catégories produits/services, avec sous-types), enrichir la recherche publique, permettre le **partage public des dossiers/fichiers** de Documents, et faire qu'un clic sur une notification **ouvre la page dans le PWA** installé.

#### A. Type d'hébergement — table `typehebergement` + sous-types ✅
- **Nouvelle table `typehebergement`** : `idcommerce` (nullable = type global), `nom`, `slug`, `icon`, `image_couverture`, `parent_id` (sous-types), `sort_order` + RLS permissive. **10 types par défaut** semés (Appartement, Villa, Maison, Riad, Hôtel, Maison d'hôtes, Studio, Chambre, Résidence, Autre) ; **migration** des catégories marchand existantes depuis `hebergement_categories`.
- Le modèle `HebergementCategory` (`nom`, `idcommerce`, `parent_id`, `image_couverture`) et `categoryMeta`/`orderedCategories` suivent la nouvelle table. Le hook `useHebergement` charge `typehebergement` et gère `createCategory(input)` / `updateCategory` / `deleteCategory` (uniquement les types du marchand ; les types globaux restent intacts).
- **Modal « Nouveau bien »** : le **type d'hébergement est une liste déroulante** alimentée par la base (sous-types en retrait).

#### B. Gestion des catégories d'hébergement (comme Produits/Services) ✅
- **Bouton « Catégories »** ajouté dans l'en-tête de `/dashboard/hebergement`, à côté de « Nouvelle réservation ».
- **Nouveau modal `HebergementCategoriesModal`** : création / édition / suppression, **choix d'un parent (sous-type)**, **icône** (IconPicker) ou **image de couverture** (ImagePicker), badges « Par défaut » pour les types globaux.

#### C. Page publique `/hebergements` — filtres combinés ✅
- **Filtre par catégorie** (rangée de puces + liste déroulante) issu de `typehebergement`, **combiné** au nombre de voyageurs et aux dates (disponibilité vérifiée en temps réel via `hebergement_check_availability`).

#### D. Documents — partage public des dossiers & fichiers ✅
- Bouton **Partager** sur **chaque dossier** et **chaque fichier** de `/dashboard/documents` → `DocsShareModal` (nouveau prop `initialDocIds` pour présélectionner un ou plusieurs fichiers).
- Génère un **lien public** consultable **sans compte Zifek** (mot de passe facultatif), avec **téléchargement** (PDF en PDF, autres documents en HTML autonome) et **« Tout télécharger »** sur la page de partage (`/partage/:token`).

#### E. Notifications — clic dans le PWA ✅
- Le service worker (`public/sw.js`, `notificationclick`) **conserve l'origine du PWA** : navigation vers le **chemin** de la cible sur l'origine du service worker, focalisation de la fenêtre existante (le PWA installé), sinon repli sur `openWindow` (navigateur où la notification a été activée).

- **Fichiers clés** : `src/lib/hebergement.ts`, `src/hooks/useHebergement.ts`, `src/pages/dashboard/apps/hebergement/components/{PropertyFormModal,HebergementCategoriesModal,PropertiesView}.tsx`, `src/pages/dashboard/apps/hebergement/page.tsx`, `src/pages/public/HebergementsPage.tsx`, `src/components/feature/DocsShareModal.tsx`, `src/pages/dashboard/apps/documents/page.tsx`, `src/pages/public/PartagePage.tsx`, `public/sw.js`.
- **Migration** : `CREATE TABLE typehebergement` (+ RLS permissive + seed des 10 types globaux + migration depuis `hebergement_categories`).
- **Vérifié** : **build ✅**, table `typehebergement` créée et semée.
- **Non testé au clic** : création d'un sous-type + filtrage public combiné, lien de partage ouvert sans compte, et ouverture d'une notification dans le PWA installé restent à confirmer depuis un appareil réel.