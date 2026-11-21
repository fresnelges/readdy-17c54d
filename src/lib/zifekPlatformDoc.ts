import { EDGE_FUNCTIONS } from '@/lib/edgeFunctions';

// ─────────────────────────────────────────────────────────────
// Documentation complète de la plateforme Zifek.
// Ce module assemble un document Markdown exhaustif (frontend, back-end,
// modèle de données, Edge Functions, flux métier, sécurité) qui peut être
// téléchargé depuis SuperAdmin → Base de données, puis confié à un agent
// de code (Claude Code, Codex…) pour reproduire la plateforme.
// ─────────────────────────────────────────────────────────────

export const ZIFEK_PLATFORM_DOC_FILENAME = 'zifek-documentation-complete.md';

const TABLE_GROUPS: { domain: string; description: string; tables: string }[] = [
  {
    domain: '1. Comptes, rôles et multi-tenant',
    description: 'Comptes utilisateurs, types de compte, rôles, équipes, domaines et sous-domaines.',
    tables: `users, typecompte, userrole, user_permissions, userlistepage, userwebsite, user_audit_log,
platform_team, workspace_members, workspace_access, workspace_access_requests, core_roles,
core_role_permissions, core_permissions, core_access_scopes, core_memberships, core_employees,
core_departments, core_tenants, core_organizations, core_business_profiles, core_customers,
core_contacts, core_professionals, core_addresses, core_locations, websitedomain, sites,
sousgroupemenu, groupemenu, menuRole, monaie, pays, ville, quartier, lang, languages`,
  },
  {
    domain: '2. Configuration plateforme',
    description: 'Clés API, fournisseurs IA, branding, PWA, IA vocale, paiements, thème par défaut.',
    tables: `zifek, core_settings, core_feature_flags, core_availability_rules, core_statuses,
core_numbering, core_currency_settings, core_notification_templates, core_notifications,
smtp, push_config, platform_payment_settings, payment_providers, platform_error_logs,
platform_error_alerts, platform_system_logs, platform_payment_settings, storage_tiers,
storage_subscriptions, payment_attempt_logs, merchant_payment_access, merchant_testimonials,
marketplace_settings, credit_settings, loyalty_settings, gk_settings`,
  },
  {
    domain: '3. Catalogue, produits et commandes',
    description: 'Produits (catalogue intégré), commandes, variantes, panier et stock.',
    tables: `product_categories, product_items, product_variants, product_skus,
product_custom_fields, product_custom_values, product_variants_custom, product, product_details,
product_backups, sauvegarde_produit, supplement, supplementproduit, categoriesupplement,
combinaison_categories, panier, details_commande, detailspanier, detailssupplementcommande,
commande, order_headers, order_items, orders, order_details, order_users, statuscommande,
typecommande, mouvementstock, clicproduit, statspageproduits, zifekproductstats,
visiteproduit, visiteproduitsiteweb, zifekstats, zifek_payments, zifek_api_logs`,
  },
  {
    domain: '4. Marketplace et vendeurs',
    description: 'Annonces, vendeurs, catégories, avis, favoris et mise en relation.',
    tables: `annonce, annonces_images, typeannonce, marketplace_settings, marketplace_categories,
vendeurs, appvendeur, appvendeur_acces, reseaux, reseau_membres, social_accounts,
social_analyses, mesclients, core_favorites, core_reviews, prospects, besoins, besoin_propositions,
missions, mission_candidatures, partenaires`,
  },
  {
    domain: '5. Services, hébergement, réservation et événements',
    description: 'Prestations, calendriers, disponibilités, hébergements, réservations et événements.',
    tables: `services, nospartenairesservices, categorieservices, categorie, scategorie,
booking_services, booking_availabilities, booking_breaks, booking_holidays, booking_appointments,
core_resource_profiles, core_resource_slots, core_resource_closures, core_resource_bookings,
core_booking_intents, core_calendar_events, schedule_list, meetings, zcall_meetings,
hebergement_properties, hebergement_units, hebergement_reservations,
hebergement_reservation_payments, hebergement_cancellation_policies, hebergement_categories,
typehebergement, hebergement_amenities, hebergement_media, hebergement_blocks,
events, eventss, event_registrations, formations, formationcategorie`,
  },
  {
    domain: '6. Formations, documents et contenus',
    description: 'Cours, chapitres, documents collaboratifs, blog, thèmes et contenus du site.',
    tables: `formations, formationcategorie, formationsouscategorie, chapitres, chapitreformations,
lecons, formationcontent, fichierscours, cours_access, cours_access_requests,
documents, document_folders, document_collaborators, document_versions, files, fichiers, filesm,
folders, uploads, images, photo, photoportfolio, portfolio,
blog_articles, article, categoriearticle, commentaires, commentaire, likes,
homepage_content, siteweb_section_content, sitewebbloc, pagewebsite, pagewebsite_versions,
pages, pageia, custom_pages -> merchant_custom_pages, merchant_custom_pages,
sitewebtheme, sitewebthemeactuelle, sitewebthemedev, sitewebthemepage, sitewebthemeparamettre,
sitewebthemecontenu, sitewebtheme_versions, theme_extra_blocks, theme_references,
theme_reference_files, theme_page_visits, typetheme, appstore, statusarticle`,
  },
  {
    domain: '7. Finance, portefeuille et paiements',
    description: 'Factures, devis, dépenses, trésorerie, retraits, portefeuille et commissions.',
    tables: `wallet, wallet_transactions, wallet_withdrawals, solde, transfertwallet,
finance_invoices, finance_invoice_items, finance_invoice_payments, finance_invoice_reminders,
finance_accounts, finance_transactions, finance_expenses, finance_expense_categories,
finance_suppliers, finance_supplier_transactions, finance_budgets,
finance_recurring_expenses, finance_settings, devis, factures, depenses, revenus,
finance_accounts, creances, dettes, transaction, transactions, transshopzifek,
zifek_payments, credit_customers, credit_transactions, credit_import_batches,
credit_invitations, credit_reminders, parrainage_codes, parrainage_commissions,
codeparrainage, merchant_affiliations, creator_links, creator_link_events,
creator_collaborations`,
  },
  {
    domain: '8. Applications client, études et productivité',
    description: 'Apps du compte client (notes, flashcards, Study AI, tâches), espaces de travail et données.',
    tables: `app_pages, app_blocks, app_tables, app_table_fields, app_table_rows,
app_forms, app_form_fields, app_form_responses, app_settings, app_versions,
workspace_pages, workspace_blocks, workspace_wiki_pages, workspace_todos,
workspace_databases, workspace_database_rows, workspace_db_columns, workspace_db_cells,
workspace_db_relations, workspace_widgets, workspace_templates, workspace_aviator_inputs,
documents, moodboards, moodboard_chat, moodboard_comments, moodboard_items,
zifekbi_chat, bi_datasets, bi_dashboards, bi_saved_filters, powerbi_reports,
sample_data, dataset, datasetcolumn, zidata, search, searches, crawl`,
  },
  {
    domain: '9. Messages, support et communauté',
    description: 'Messagerie, tickets, notifications, communauté et présence en ligne.',
    tables: `messages, chat_live_config, chat_live_conversations, notifications,
notifications_legacy, push_subscriptions, push_devices, support_tickets,
support_ticket_messages, zifek_tickets, zifek_ticket_messages, contact_messages,
core_conversations, core_conversation_messages, community_servers, community_channels,
community_members, community_messages, publications, temoignage, testimonials -> merchant_testimonials`,
  },
  {
    domain: '10. Audio / vidéo / visioconférence',
    description: 'Studio de contenu, générations, appels ZCall et partages.',
    tables: `zstudio_projects, zstudio_creations, zstudio_generations, zstudio_campaigns,
content_projects, content_series, content_characters, content_scenes, content_media,
content_scene_versions, content_exports, content_broll, content_audio_tracks,
content_timeline_clips, content_project_versions, content_repurpose, content_calendar_events,
content_code_videos, content_subtitles, content_thumbnails, artstudio_generations,
zcall_files, zcall_notes, zcall_recordings, zcall_live_views, zcall_shares,
whisper_usage_events, rag_documents, zifek_prompts, ai_chat_product_events`,
  },
  {
    domain: '11. Associations et sport',
    description: 'Gestion associative et équipes sportives.',
    tables: `assoc_organs, assoc_members, assoc_meetings, assoc_resolutions, assoc_finances,
assoc_announcements, assoc_projects, assoc_archives, assoc_complaints, assoc_audit_log,
assoc_roles, assoc_settings, assoc_mandates, sport_team_sports, sport_team_teams, sport_team_positions, sport_team_lineups,
sport_team_actions, sport_team_players, sport_team_media`,
  },
  {
    domain: '12. Système, audit et observabilité',
    description: 'Migrations, événements, traçabilité, sauvegardes, performances et intégrité.',
    tables: `core_migrations, core_seed_registry, core_schema_registry, core_foundation_registry,
core_event_types, core_event_log, core_webhooks, core_api_keys, core_api_versions,
core_api_request_log, core_audit_log, core_activity_timeline, core_traces,
core_observability_metrics, core_performance_targets, core_backups, core_integrity_checks,
core_transaction_log, core_cache_entries, core_rate_limit_policies, core_rate_limit_events,
core_reviews, core_review_reports, core_favorites, core_consents, core_consent_log,
core_privacy_requests, core_data_access_log, core_search_index, core_search_history,
core_ai_tools, core_ai_tool_calls, core_ai_agent_tokens, core_ai_conversations,
core_ai_gateway_policies, core_ai_security_events, core_actions, core_idempotency_keys,
core_resource_locks, core_storage_providers, core_scenarios, core_workflows,
core_workflow_steps, core_workflow_runs, core_modules, core_extension_registry,
mcp_access_tokens, notion_connections, mcp_call_logs, gk_plans, gk_rounds, gk_analyses,
gk_subscriptions, wl3d_partnerships, wl3d_webhook_events, wl3d_api_logs,
chatbot, adexchange, banniere, bannierepublicitaire, accueil_bannieres,
visiteboutique, visitelandingpage, visitesiteweb, visiteservicesiteweb, blog_visits,
sauvegarde_produit, sample_data`,
  },
];

function tableList(group: { tables: string }): string[] {
  return group.tables
    .split(',')
    .map((t) => t.trim().split('->')[0].trim())
    .filter(Boolean);
}

function buildEdgeFunctionsSection(baseUrl: string): string {
  const categories = ['IA', 'Paiement', 'Notifications', 'Fichiers', 'Domaines', 'Système'] as const;
  return categories
    .map((category) => {
      const items = EDGE_FUNCTIONS.filter((fn) => fn.category === category);
      if (items.length === 0) return '';
      const rows = items.map((fn) => {
        const endpoint = `${baseUrl}/functions/v1/${fn.slug}`;
        return [
          `### ${fn.name} (\`${fn.slug}\`)`,
          '',
          `- **URL** : \`${endpoint}\``,
          `- **JWT requis** : ${fn.verifyJwt ? 'oui (verify_jwt = true)' : 'non (fonction publique)'}`,
          `- **Rôle** : ${fn.description}`,
          `- **Source** : \`supabase/functions/${fn.slug}/index.ts\``,
          '',
        ].join('\n');
      });
      return [`## Catégorie : ${category}`, '', ...rows].join('\n');
    })
    .join('\n');
}

export function buildZifekPlatformDoc(options?: { generatedAt?: string; baseUrl?: string }): string {
  const generatedAt = options?.generatedAt || new Date().toISOString();
  const baseUrl = options?.baseUrl || 'https://<project-ref>.supabase.co';
  const tableGroups = TABLE_GROUPS.map((group) => {
    const names = tableList(group);
    return [
      `### ${group.domain}`,
      '',
      group.description,
      '',
      `${names.length} table(s) :`,
      '',
      names.map((n) => `- \`${n}\``).join('\n'),
      '',
    ].join('\n');
  }).join('\n');

  return `# Zifek — Documentation complète de la plateforme

> Document généré le ${generatedAt}.
> Objectif : permettre à un développeur ou à un agent de code (Claude Code, Codex…)
> de **reproduire Zifek intégralement** : frontend, back-end, modèle de données,
> Edge Functions, sécurité et flux métier.
>
> Ce document décrit **le comportement** de chaque fonction serveur. Le code
> source complet se télécharge séparément en ZIP depuis l'écran
> SuperAdmin → Base de données, et le schéma SQL complet s'exporte en
> PostgreSQL / MySQL / JSON / CSV depuis le même écran.

---

## 1. Résumé exécutif

Zifek est une **plateforme SaaS multi-tenant** qui permet à des commerçants,
prestataires de services, hébergeurs, formateurs et associations de créer leur
boutique/ site vitrine en quelques minutes, de vendre en ligne, d'encaisser des
paiements Mobile Money, et de piloter leur activité (produits, commandes,
réservations, factures, portefeuille, IA).

Trois espaces coexistent :

| Espace | Public | Rôle |
|---|---|---|
| **Sites tenants** | \`votreboutique.zifek.fr\` ou domaine personnalisé | Site public du marchand (vitrine + boutique + réservation) |
| **Espace marchand** | \`/dashboard/*\` | Gestion du commerce, produits, commandes, finance, IA |
| **Espace client** | \`/mon-compte/*\` | Compte client : commandes, wallet, apps (notes, flashcards, Study AI) |
| **SuperAdmin** | \`/superadmin/*\` | Pilotage global de la plateforme |

---

## 2. Stack technique

### Frontend
- **React 19 + TypeScript + Vite**
- **TailwindCSS 3.4** avec un système de design tokens (StyleSystem) :
  \`background\`, \`primary\`, \`accent\`, \`secondary\`, \`foreground\` (échelles 50→950)
  déclarées en variables CSS **OKLCH** dans \`src/index.css\`, exposées dans
  \`tailwind.config.ts\` via \`oklch(var(--token) / <alpha-value>)\`.
- **react-router-dom** (BrowserRouter avec \`basename={__BASE_PATH__}\`)
- **i18next** (fr, en, ar, da) — fichiers dans \`src/i18n/local/<lang>/\`
- Icônes **Remix Icon** + **Font Awesome** via CDN dans \`index.html\`
- **JSZip** pour les exports, **bcryptjs** pour le hachage des mots de passe
- PWA : \`public/manifest.webmanifest\`, \`public/sw.js\`, provider \`PwaProvider\`
- Aucun rendu serveur : uniquement une SPA, les traitements sensibles passent
  par les Edge Functions.

### Back-end
- **Readdy Backend** (compatible Supabase) : PostgreSQL, Auth, Storage,
  Edge Functions (Deno).
- Client unique \`src/lib/supabase.ts\` (\`createClient(VITE_PUBLIC_SUPABASE_URL,
  VITE_PUBLIC_SUPABASE_ANON_KEY)\`), instance partagée dans toute l'app.
- Les Edge Functions utilisent le **service role** pour les opérations
  privilégiées, jamais exposé au navigateur.

### Arborescence du projet (frontend)
\`\`\`
src/
  components/base/        composants UI élémentaires (boutons, champs, cartes)
  components/feature/     composants transverses (layouts, docks, modales)
  hooks/                  hooks métier (auth, tenant, settings, wallet…)
  lib/                    logique métier réutilisable (une responsabilité par fichier)
  pages/                  une page par route, sous-dossier components/ pour ses blocs
  router/config.tsx       table des routes (RouteObject[])
  router/index.ts         AppRoutes + navigation impérative
  i18n/local/<lang>/      traductions
supabase/functions/<slug>/index.ts   Edge Functions
\`\`\`

---

## 3. Authentification et sessions

Zifek n'utilise pas l'auth e-mail native : les comptes vivent dans la table
\`users\` (username + mot de passe haché).

- **Inscription** : \`/register\` (commerçant) et \`/register-client\` (client).
  Un contrôle de disponibilité du \`user_name\` est fait en amont.
- **Connexion** : \`/login\` et \`/login-client\`. Le mot de passe est comparé à
  \`users.password\` : bcrypt (\`$2...\`) ou ancien MD5 (rétro-compatibilité).
- **Session** : stockée côté navigateur, restaurée par \`useAuth\`
  (\`src/hooks/useAuth.tsx\`), qui expose \`user\`, \`login\`, \`logout\`,
  \`updateUser\`, \`refresh\`.
- **Mot de passe oublié** : \`/forgot-password\` génère un jeton stocké dans
  \`users.reset_token\` puis appelle l'Edge Function \`send-password-reset\`.
  \`/reset-password\` valide le jeton et remplace le hash.
- **Types de compte** : \`users.typecompte\` (entier) + \`users.type\` (chaîne).
  Les routes protégées vérifient le type via \`usePermissions\` /
  \`PermissionGuard\`.

> ⚠️ Toute logique d'autorisation réelle (paiement, export, IA) doit rester
> côté serveur : les gardes front sont uniquement de l'ergonomie.

---

## 4. Multi-tenant, sous-domaines et domaines

- Chaque marchand possède un **sous-domaine** \`<user_name>.zifek.fr\`
  (voir \`src/lib/domain.ts\`, \`buildSubdomain\`).
- Un **domaine personnalisé** peut être rattaché : table \`websitedomain\`
  (\`domaine\`, \`verified\`, \`is_active\`). La configuration DNS se fait via
  l'Edge Function \`cloudflare-domain\`.
- \`useTenant\` résout le tenant courant à partir de \`window.location.hostname\`.
- **Règle importante** : si un sous-domaine est reconnu mais que la résolution
  échoue (réseau, délai), on affiche un écran « Site en cours de chargement… »
  (\`TenantSiteGate\`). **Il ne faut jamais retomber sur la page d'accueil
  zifek.fr** : cela donnerait l'impression au visiteur d'avoir changé de site.
- Le thème du tenant est stocké dans \`sitewebtheme\` / \`sitewebthemeactuelle\`
  et rendu par \`TemplateRenderer\`, \`ThemeBlockRenderer\`,
  \`ThemeExtraBlocksRenderer\`.

---

## 5. Modèle de données (PostgreSQL)

Toutes les tables sont dans le schéma \`public\`. Les noms historiques sont en
français ; les modules récents du socle (« core_ ») sont en anglais.

### Conventions
- Clés primaires : \`id\` (integer / bigserial).
- Dates : \`created_at\`, \`updated_at\`, parfois \`datecreation\`.
- Colonnes « métier » fréquentes sur \`users\` : \`user_name\`, \`password\`,
  \`name\`, \`email\`, \`telephone\`, \`Pays\`, \`Ville\`, \`Quartier\`, \`adresse\`,
  \`monaie\`, \`solde\`, \`image\`, \`nomcommerce\`, \`typecompte\`, \`datecreation\`,
  \`referral_code\`, \`parrain_id\`, \`code_parrainage\`, \`parrainage_mois_gratuits\`.
- \`users.solde\` est un entier : c'est le **portefeuille interne**.
  Toute variation est journalisée dans \`wallet_transactions\`.

### Groupes de tables
${tableGroups}

### Tables produit / commande imposées par la plateforme
- \`product_categories\`, \`product_items\`, \`product_variants\`, \`product_skus\`,
  \`product_custom_fields\`, \`product_custom_values\`
- \`order_headers\` (avec \`checkout_session_id\`, \`payment_provider\`, \`recipient\` JSONB)
  et \`order_items\`.

---

## 6. Edge Functions

Base d'appel : \`${baseUrl}/functions/v1/<slug>\`.

Règles générales :
- CORS ouvert (\`Access-Control-Allow-Origin: *\`) + gestion \`OPTIONS\`.
- Réponses JSON : \`{ ... } ;\` en cas d'erreur \`{ error: "..." }\`.
- \`verify_jwt = true\` : l'appel doit porter l'en-tête \`Authorization: Bearer <jwt>\`.
- Les fonctions sensibles créent un client **service role** côté serveur.

${buildEdgeFunctionsSection(baseUrl)}

---

## 7. Flux détaillés des fonctions critiques

### 7.1 \`zifek-study-ai\` — IA d'étude et génération de quiz
**Entrée**
\`\`\`json
{
  "message": "Explique les dérivées",
  "context": [{ "title": "Cours de maths", "text": "..." }],
  "system": "prompt optionnel",
  "mode": "study" | "general"
}
\`\`\`
**Traitement**
1. Lecture de \`zifek\` (une seule ligne) pour récupérer les clés :
   \`xai_api_key\`, \`openai_api_key\`, \`openrouter_api_key\`,
   \`ollama_cloud_api_key\`, \`ollama_cloud_model\`, \`ollama_endpoint\`,
   \`active_ai_provider\`.
2. Construction de la liste des fournisseurs réellement configurés.
3. Envoi au fournisseur **actif en premier**, puis bascule automatique sur les
   autres en cas d'échec.
4. ⚠️ **Le champ \`model\` est OBLIGATOIRE** dans le corps de la requête
   (\`grok-4.6\` pour xAI, \`gpt-4o-mini\` pour OpenAI,
   \`openai/gpt-4o-mini\` pour OpenRouter, modèle \`ollama_cloud_model\` pour
   Ollama Cloud). Sans lui, le fournisseur renvoie 400 et l'interface affiche
   « service IA injoignable » : c'était la cause historique du bug Study AI.
5. Délai maximal 24 s par fournisseur, extraction du texte
   (\`choices[0].message.content\` ou \`message.content\`).

**Sortie** : \`{ "reply": "...", "provider": "xAI" }\` ou
\`{ "reply": null, "error": "..." }\`.

### 7.2 \`zifek-client-chat\` — assistant IA du site marchand
- Reçoit \`message\`, \`userId\`, \`history[]\`, \`userCity\`, \`userCountry\`, \`audio\`.
- Comprend l'intention : \`services\`, \`bookings\`, \`products\`, \`annonces\`,
  \`boutiques\`, \`availability\`.
- Interroge le **catalogue réel** : \`services\`, \`nospartenairesservices\`,
  \`booking_services\` (+ \`booking_availabilities\`), \`product_items\`,
  \`annonce\` (+ \`annonces_images\`), \`hebergement_properties\` (+ \`hebergement_media\`).
- Score de pertinence, synonymes métier, tolérance aux fautes (Levenshtein),
  filtrage par ville (accent-insensible), cache d'intention en mémoire (5 min).
- Sortie : \`{ reply, results[], resultTypes[], intent, provider }\`.
- Action spéciale \`action: "notify_click"\` : notifie le marchand uniquement
  lorsque le client ouvre réellement une fiche.

### 7.3 \`db-export\` — exploration et export de la base (SuperAdmin)
Trois actions, toutes en **lecture seule** :
- \`overview\` → liste des tables, colonnes, clés primaires, nombre de lignes.
- \`preview\` → aperçu des N premières lignes d'une table.
- \`export\` → génère un fichier complet : \`sql\` (PostgreSQL), \`mysql\`,
  \`json\` (données + schéma) ou \`csv\` (un fichier par table, empaqueté en ZIP).

### 7.4 \`feexpay-webhook\` — réception des paiements Mobile Money
- \`GET\` → état de santé (alimente la carte « Endpoint » du SuperAdmin).
- \`POST\` → vérifie le jeton \`Bearer\`, journalise la livraison, puis relaie
  vers le traitement métier. \`verify_jwt = false\` (appel externe).

### 7.5 \`admin-data\` / \`mcp-admin\` — administration
- \`admin-data\` : agrégats et données de pilotage SuperAdmin.
- \`mcp-admin\` : gestion des jetons MCP (\`mcp_access_tokens\`) et journal
  (\`mcp_call_logs\`).

### 7.6 \`upload-file\`, \`upload-to-seaweedfs\`, \`setup-storage-bucket\`,
\`fix-storage-policies\`, \`list-seaweedfs-files\`
- Téléversement de médias, création des buckets et réparation des politiques
  de stockage. Le corps de fichier est envoyé directement
  (\`supabase.storage.from(bucket).upload(path, file)\`), **jamais** un
  \`FormData\` multipart.

---

## 8. Intelligence artificielle

### Configuration centralisée
Une **seule** configuration dans \`zifek\` :
| Colonne | Rôle |
|---|---|
| \`active_ai_provider\` | fournisseur actif : \`xai\`, \`openai\`, \`openrouter\`, \`ollama_cloud\`, \`ollama_local\` |
| \`xai_api_key\` / \`openai_api_key\` / \`openrouter_api_key\` | clés |
| \`ollama_cloud_api_key\` / \`ollama_cloud_model\` | Ollama Cloud |
| \`ollama_endpoint\` | instance Ollama locale |

**Règles de reproduction**
1. Un seul fournisseur est actif ; les autres servent de secours.
2. Toujours envoyer \`model\` + \`messages\` + \`temperature\`.
3. Toujours prévoir un délai maximal et une bascule.
4. Afficher le vrai motif d'erreur (clé absente, HTTP 401/400, délai).

### Apps IA du compte client
- **Zifek Notes** : notes structurées (stockage local IndexedDB + synchronisation).
- **Zifek Flashcards** : jeux de cartes générés depuis un carnet de notes.
  La matière et le nom du jeu proviennent du carnet choisi (pas de saisie
  libre). Les sources sont lues d'abord en local, puis sur le Backend.
- **Zifek Study AI** : conversation avec sources (notes + documents), appel de
  \`zifek-study-ai\`, références citées sous chaque réponse.

---

## 9. Paiements et portefeuille

- **Portefeuille** : \`users.solde\` (entier) + \`wallet_transactions\`
  (\`type\` = \`recharge\` | \`debit\` | \`refund\`, \`montant\`, \`methode\`,
  \`statut\`, \`reference\`, \`note\`).
- Fonctions clés dans \`src/lib/wallet.ts\` :
  \`getBalance\`, \`creditWallet\`, \`debitWallet\`, \`adminRecharge\`,
  \`listWalletTransactions\`.
- **FeexPay** (Mobile Money) : \`feexpay-checkout\` → \`feexpay-status\` →
  \`feexpay-callback\` / \`feexpay-webhook\`.
- **Abonnements** : \`package_subscriptions\` (\`user_id\`, \`plan\`, \`period\`,
  \`prix\`, \`monaie\`, \`start_date\`, \`next_billing_date\`, \`status\`,
  \`payment_method\`, \`last_payment_id\`, \`note\`). Le SuperAdmin peut enregistrer
  un paiement manuel (statut \`paid\`).
- **Retraits** : \`wallet_withdrawals\` + Edge Function \`zifek-withdrawal\`.

---

## 10. Parrainage

### Code personnel
- Chaque compte reçoit un code unique : **\`user_name\` + 1 à 3 chiffres**
  (ex. \`ahmed7\`). Stocké dans \`users.referral_code\`, dupliqué dans
  \`parrainage_codes\` (une ligne par code, avec \`owner_id\`).
- Génération et garantie : \`src/lib/referralCode.ts\`
  (\`generateUniqueReferralCode\`, \`ensurePersonalCode\`).
- Un nouvel inscrit saisit un code (\`/register-client?ref=...\`) :
  \`attachReferralCode\` renseigne \`users.code_parrainage\`, \`users.parrain_id\`
  et \`users.parrainage_mois_gratuits\`.

### Commission
- **Pourcentage global** : \`zifek.referral_commission_percent\` (par défaut 10),
  modifiable par le SuperAdmin. Il s'applique à tous les codes **personnels**.
- Les codes créés manuellement (revendeur, structure, commerce) conservent leur
  propre \`pourcentage\` dans \`parrainage_codes\`.
- Quand le SuperAdmin valide « Abonnement payé » :
  1. une ligne est créée dans \`parrainage_commissions\`
     (\`code\`, \`parrain_id\`, \`filleul_id\`, \`montant\`, \`pourcentage\`,
     \`commission\`, \`statut = 'creditee'\`) ;
  2. le portefeuille du parrain est crédité (\`creditWallet\`) ;
  3. le parrain reçoit une **notification interne** (+ push) du crédit.
- La page Paramètres du compte (client et pro) affiche : code, lien
  d'invitation, nombre de filleuls, gains cumulés, **liste des filleuls avec
  date d'inscription et statut d'abonnement**, et l'historique des commissions.

---

## 11. Notifications

- Table \`notifications\` : \`user_id\`, \`sender_id\`, \`publication_id\`,
  \`type\`, \`message\`, \`is_read\`, \`created_at\`.
- \`pushNotification\` (\`src/lib/notifications.ts\`) insère la ligne puis
  déclenche un Web Push vers le destinataire (jamais vers l'émetteur) via
  \`triggerPushForUser\`. Le lien de la notification pointe toujours vers le
  domaine/sous-domaine du **destinataire**.
- Types : \`order\`, \`message\`, \`contact\`, \`booking\`, \`payment\`, \`vendor\`,
  \`stock\`, \`form\`, \`system\`.

---

## 12. Stockage

- Buckets logiques : \`public\` (médias publics) et \`private\` (documents privés).
- Noms de buckets/fichiers : 1–63 caractères minuscules, début par lettre ou
  chiffre, puis \`a-z0-9._-\`.
- Les URL publiques directes ne fonctionnent pas sur un backend auto-hébergé
  (une clé API est exigée par la passerelle) : utiliser
  \`createSignedUrl\` / \`createSignedUrls\` à l'exécution.
- Téléversement : \`upload(path, File | Blob, options)\`.
  Propriété : chemin construit à partir de l'utilisateur authentifié vérifié.

---

## 13. Sécurité et RLS

- Activer **Row Level Security** sur toutes les tables du schéma \`public\`.
- Principe : lecture publique limitée aux contenus publiés
  (\`product_items.status = 'active'\`, \`annonce.publique = 1\`,
  \`hebergement_properties.published = true\`) ; écriture réservée au
  propriétaire (\`owner = auth.uid()\`) ou au service role.
- Les Edge Functions privilégiées valident l'appelant puis utilisent un client
  service role **séparé** du client d'authentification.
- Ne jamais exposer une clé privée dans le bundle frontend.
- Aucun secret n'est inclus dans les exports ZIP ni dans la documentation.

---

## 14. Variables d'environnement

\`\`\`
VITE_PUBLIC_SUPABASE_URL=...
VITE_PUBLIC_SUPABASE_ANON_KEY=...
\`\`\`

Secrets serveur (Edge Functions) : \`SUPABASE_URL\`,
\`SUPABASE_SERVICE_ROLE_KEY\`, clés des fournisseurs IA (stockées en base dans
\`zifek\`), \`ShopifyDomain\`, \`StorefrontAccessToken\`, \`STRIPE_SECRET_KEY\`,
\`RESEND_API_KEY\`, \`RESEND_FROM_DOMAIN\`, clés Cloudflare, OneSignal, SFU.

---

## 15. Reproduire Zifek — ordre recommandé

1. **Créer la base** : exécuter l'export PostgreSQL (ou MySQL) téléchargé depuis
   SuperAdmin → Base de données.
2. **Créer les buckets** \`public\` et \`private\`, puis appliquer les politiques
   de stockage.
3. **Configurer la ligne unique de \`zifek\`** : branding, fournisseur IA actif,
   clés API, PWA, paiements, \`referral_commission_percent\`.
4. **Déployer les Edge Functions** : le ZIP contient
   \`supabase/functions/<slug>/index.ts\` + un script de déploiement.
   Respecter \`verify_jwt\` (public vs protégé).
5. **Installer le frontend** : \`npm install\`, renseigner les variables
   d'environnement, \`npm run build\`.
6. **Vérifier les parcours** : inscription → abonnement → paiement manuel
   SuperAdmin → commission parrain → commande → réservation → IA.

---

## 16. Checklist de conformité fonctionnelle

- [ ] Inscription commerçant et client, contrôle du nom d'utilisateur.
- [ ] Connexion bcrypt + rétro-compatibilité MD5.
- [ ] Sous-domaine résolu ; écran « site en chargement » en cas d'échec.
- [ ] Catalogue produits + variantes + SKU + champs personnalisés.
- [ ] Commande (\`order_headers\` + \`order_items\`) avec destinataire JSONB.
- [ ] Portefeuille : crédit, débit, historique.
- [ ] Abonnements + enregistrement manuel d'un paiement.
- [ ] Code de parrainage personnel unique (username + 1–3 chiffres).
- [ ] Pourcentage global de commission modifiable par le SuperAdmin.
- [ ] Liste des filleuls avec date d'inscription et statut d'abonnement.
- [ ] Notification du parrain à chaque commission créditée.
- [ ] Study AI et quiz fonctionnels avec le fournisseur actif (champ \`model\`).
- [ ] Explorateur de base : structure, contenu, export SQL/MySQL/JSON/CSV.
- [ ] Consultation et téléchargement du code des Edge Functions.
- [ ] RLS active sur toutes les tables publiques.

---

*Fin du document. Généré automatiquement par la plateforme Zifek.*
`;
}

/** Aperçu court (début du document) pour l'affichage écran. */
export function buildZifekPlatformDocPreview(): string {
  const doc = buildZifekPlatformDoc();
  return doc.slice(0, 4000);
}