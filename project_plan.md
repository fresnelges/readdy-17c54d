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