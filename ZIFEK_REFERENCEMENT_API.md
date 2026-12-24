# ZIFEK — Référencement des sites partenaires (API + MCP)

Contrat à transmettre tel quel à l'IA qui code l'application mobile et aux sites externes.

## 1. Compte « Référenceur »

- Type de compte dédié : `typecompte.page = 'referencement'`.
- Inscription séparée : `/referencement` (nom du propriétaire, nom du site, adresse du site,
  type de site, e-mail, téléphone/WhatsApp, mot de passe).
- Les types proposés dans « Type de site » sont ceux marqués `typecompte.referencement_allowed = true`
  (piloté par le SuperAdmin).
- Table du site : `referencement_sites` (`status`, `verification_step`, `api_key`, `domain`…).

### Statuts

| `status` | Signification |
|---|---|
| `pending` | Compte créé, aucune demande |
| `awaiting_verification` | Le propriétaire a demandé la vérification |
| `code_sent` | Code envoyé à l'adresse @domaine du site |
| `code_submitted` | Code saisi, en attente du contrôle Zifek |
| `verified` | Vérifié — badge bleu, fiches référençables |
| `rejected` | Refusé (motif dans `rejection_reason`) |

## 2. Pages de l'application

| Page | Route | Rôle |
|---|---|---|
| Inscription référenceur | `/referencement` | Création du compte + site |
| Tableau de bord | `/referencement/tableau-de-bord` | Statut, progression, KPI, activité |
| Mes commandes | `/referencement/commandes` | Commandes, réservations, visites, mots-clés |
| Paramètres → Profil | `/referencement/parametres` | Identité du site |
| Paramètres → Vérification | `/referencement/parametres` | E-mail @domaine, code, badge |
| Paramètres → Technique | `/referencement/parametres` | Clé API, endpoints, MCP, SQL partenaire |
| SuperAdmin | `/superadmin/referencement` | Demandes, envoi de code, validation, types autorisés |

## 3. Vérification (4 étapes)

1. `POST /verify/request` `{ site_id, email }` — l'e-mail doit se terminer par `@domaine-du-site`.
2. SuperAdmin : `POST /verify/send` `{ verification_id, actor_id }` → code 6 chiffres.
   Sans expéditeur e-mail configuré, la réponse contient `code` et `delivery: "manual"` :
   le SuperAdmin transmet le code manuellement.
3. Le propriétaire : `POST /verify/submit` `{ site_id, code }`.
4. SuperAdmin : `POST /verify/validate` `{ verification_id, actor_id }` (ou `/verify/reject`).

Aucun contenu n'est référencé avant `status = verified`.

## 4. API

Base : `…/functions/v1/referencement-api` — en-tête `Content-Type: application/json`
(+ `apikey` de la plateforme depuis le site web).

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/health` | Liste des routes |
| POST | `/account` | Créer le compte référenceur + site (usage interne) |
| POST | `/register` | Créer/lier le site à un compte existant |
| GET | `/site?site_id=` | Lire le site |
| POST | `/site/update` | Modifier le site (`regenerate_key: true` pour la clé) |
| POST | `/verify/request` | Demander la vérification |
| POST | `/verify/send` | SuperAdmin : générer/envoyer le code |
| POST | `/verify/submit` | Saisir le code reçu |
| POST | `/verify/validate` | SuperAdmin : valider |
| POST | `/verify/reject` | SuperAdmin : refuser |
| GET | `/catalog?api_key=` | Lire son catalogue |
| POST | `/catalog/sync` | Publier / mettre à jour les fiches |
| POST | `/catalog/clear` | Désactiver le catalogue |
| GET | `/search?q=&limit=&kind=` | Tester la recherche IA |
| POST | `/events` | Envoyer un événement (statut, annulation client…) |
| GET | `/events?api_key=&ack=1` | Récupérer les événements Zifek |
| POST | `/mcp` | Serveur MCP (JSON-RPC 2.0) |

### Fiche de catalogue

```json
{
  "external_id": "SKU-1",
  "kind": "product",
  "title": "Robe rouge",
  "description": "Coton bio",
  "details": { "tailles": ["S", "M"] },
  "price": 250,
  "currency": "MAD",
  "stock": 12,
  "image": "https://…/robe.jpg",
  "images": ["https://…/1.jpg"],
  "video": null,
  "file_url": null,
  "category": "Mode",
  "keywords": "robe rouge coton",
  "url": "https://votre-site.com/p/1",
  "city": "Casablanca"
}
```

`kind` ∈ `product` | `service` | `reservation`.

### Événements transmis au site

`search_impression`, `click`, `visit`, `keyword_search`, `order_created`,
`order_status`, `reservation_created`, `reservation_status`.

Exemple de commande :

```json
{
  "event_type": "order_created",
  "payload": {
    "order_ref": "ZF-1042",
    "customer_name": "Sara",
    "customer_phone": "+2126…",
    "customer_email": "sara@…",
    "items": [{ "external_id": "SKU-1", "quantity": 2 }],
    "total": 500,
    "currency": "MAD",
    "status": "pending"
  }
}
```

Une annulation initiée par le client arrive avec `status: "cancelled"` ou
`cancellation_requested: true` dans `payload` : le site met alors à jour SA commande.

## 5. MCP

- URL : `…/functions/v1/referencement-api/mcp`
- `GET` renvoie le manifeste ; `POST` accepte `initialize`, `tools/list`, `tools/call`.
- Outils : `search_referenced_items`, `push_catalog`, `pull_events`.

```json
{ "mcpServers": { "zifek": { "type": "http", "url": "…/mcp",
  "headers": { "x-zifek-api-key": "zref_…" } } } }
```

## 6. Chat IA Zifek

À chaque recherche (produits, services, réservations), l'assistant interroge :
1. le catalogue Zifek ;
2. le catalogue des **sites partenaires vérifiés** (`referencement_catalog`
   lié à `referencement_sites.status = 'verified'`).

Les fiches partenaires sont ajoutées **après** la réponse, avec `type: "reference_externe"`
(titre, description, prix, devise, stock, image, `href` = lien du site, `site_name`).
Un affichage est journalisé (`referencement_search_logs` + événement `search_impression`).

## 7. Tables à créer côté site partenaire

Voir « Paramètres → Technique → Tables à créer de votre côté » (copie ou téléchargement `.sql`) :
`zifek_partner_clients`, `zifek_partner_orders`, `zifek_partner_reservations`,
`zifek_partner_visits`, `zifek_partner_impressions`, `zifek_partner_search_keywords`,
`zifek_partner_events`.