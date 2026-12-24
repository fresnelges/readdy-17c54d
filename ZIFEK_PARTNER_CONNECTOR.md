# ZIFEK — Connexion universelle des sites partenaires

Ce document décrit la couche qui permet à **n'importe quel site** de référencer ses
produits, services ou réservations dans l'assistant IA Zifek, **sans renommer ses
tables ni ses colonnes**.

Base : `…/functions/v1/referencement-api`
En-tête recommandé : `Content-Type: application/json`
Clé API : celle du site (`api_key`), disponible dans **Paramètres → Technique**.

---

## 1 · Le principe

Zifek ne lit jamais directement la base du partenaire. Le partenaire décrit une
**correspondance** :

```
champ Zifek  ->  chemin du champ chez le partenaire
```

Exemple, pour une table locale `annonces_vente` avec les colonnes `nom_annonce`,
`prix_dh`, `photo_couverture`, `ville_annonce` :

```json
{
  "external_id": "id_annonce",
  "title": "nom_annonce",
  "price": "prix_dh",
  "image": "photo_couverture",
  "city": "ville_annonce"
}
```

Tout le reste (prix au format « 249,00 MAD », galerie en texte, créneaux en objet…)
est normalisé par Zifek. Il n'y a donc **rien à convertir côté partenaire**.

---

## 2 · Modèle de catalogue Zifek (canonique)

| Champ | Type | Obligatoire | Notes |
|---|---|---|---|
| `external_id` | texte | oui | votre identifiant ; il rend les envois répétables (mise à jour, pas doublon) |
| `kind` | texte | non | `product` · `service` · `reservation` · `portfolio` (défaut : `product`) |
| `title` | texte | **oui** | sans titre, la ligne est ignorée |
| `description` | texte | non | HTML accepté, il sera nettoyé |
| `details` | objet | non | informations libres (tailles, options, durée…) |
| `price` | nombre | non | `"249,00 MAD"` est accepté |
| `currency` | texte | non | défaut : devise du site, sinon `MAD` |
| `stock` | entier | non | |
| `image` | texte | non | image principale |
| `images` | liste | non | chaîne, tableau, JSON, séparé par `,` ou `\|` |
| `video`, `file_url` | texte | non | |
| `category` | texte | non | |
| `keywords` | texte | non | construit automatiquement si absent |
| `url` | texte | non | lien de la fiche sur votre site |
| `city` | texte | **facultatif** | |
| `country` | texte | **facultatif** | |
| `region`, `address` | texte | facultatif | |
| `latitude`, `longitude` | nombre | facultatif | |
| `availability` | liste | non | créneaux de réservation |
| `rating` | nombre | non | |
| `active` | booléen | non | `false` retire la fiche de la recherche |

**Ville et pays ne sont jamais obligatoires.** Une fiche sans localisation reste
affichable et trouvable : la localisation sert seulement à mieux classer
(« coiffeur à Casablanca » remonte d'abord les fiches de Casablanca).

### Créneaux (`availability`)

```json
[
  { "start": "2026-12-20T09:00:00Z", "end": "2026-12-20T10:00:00Z", "capacity": 4 },
  { "start": "2026-12-20T10:00:00Z", "end": "2026-12-20T11:00:00Z", "capacity": 2 }
]
```

Formes acceptées : chaîne simple, liste de dates, objet `{ slots: [...] }`,
ou champs `from/to`, `debut/fin`, `date`, `places`.

---

## 3 · Chemins de champs acceptés

| Écriture | Signification |
|---|---|
| `nom` | colonne simple |
| `adresse.ville` | objet imbriqué |
| `photos[0].url` | premier élément d'une liste |
| `photos[*].url` | toutes les URL de la liste |

Les alias usuels sont reconnus automatiquement : `nom`, `name`, `titre`, `libelle`,
`prix`, `price`, `prix_ttc`, `montant`, `qte`, `quantite`, `stock`, `photo`,
`ville`, `pays`, `devise`, `categorie`, `statut`, `publie`…

---

## 4 · Routes

### Découvrir et préparer

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/schema` | liste des champs, alias acceptés, exemple de correspondance |
| POST | `/mapping/suggest` | `{ "sample": { …une ligne brute… } }` → correspondance proposée |
| POST | `/mapping/test` | `{ api_key, sample, mapping, constants, transforms, defaults }` → fiche normalisée, **sans publication** |

### Publier

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/ingest` | envoyer des **lignes brutes** + la correspondance |
| POST | `/catalog/sync` | publier des fiches déjà au format Zifek |
| GET | `/catalog?api_key=…` | relire ce que Zifek voit |
| POST | `/catalog/clear` | désactiver tout le catalogue |
| POST | `/catalog/publish` | publier les fiches restées en brouillon (site vérifié requis) |
| POST | `/catalog/drafts/clear` | supprimer les brouillons (imports de test) |

Corps de `/ingest` :

```json
{
  "api_key": "zref_…",
  "resource": "annonces",
  "mapping": { "external_id": "id", "title": "nom", "price": "prix", "city": "ville" },
  "constants": { "kind": "service" },
  "transforms": { "price_divisor": 100, "kind_map": { "annonce": "product" } },
  "defaults": { "currency": "MAD", "country": "Maroc" },
  "items": [ { …vos lignes telles quelles… } ]
}
```

- `constants` : valeur imposée, prioritaire sur la correspondance.
- `transforms.price_divisor` : `100` si vos prix sont en centimes.
- `transforms.kind_map` : traduit vos valeurs maison vers `product/service/reservation/portfolio`.
- `defaults` : utilisés seulement si le champ est absent.
- Maximum **5000 lignes** par appel ; au-delà, découper.
- `external_id` identique = mise à jour, jamais de doublon.

### Connexions enregistrées (Zifek vient lire)

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/connectors?api_key=…` | vos connexions + les 15 derniers imports |
| POST | `/connectors/preview` | lire un échantillon d'une adresse JSON |
| POST | `/connectors/save` | enregistrer une connexion (adresse, chemin, en-têtes, correspondance) |
| POST | `/connectors/sync` | lancer une lecture immédiate |
| POST | `/connectors/delete` | supprimer une connexion |

Corps de `/connectors/save` :

```json
{
  "api_key": "zref_…",
  "name": "Produits",
  "mode": "pull",
  "base_url": "https://votre-site.com/api/zifek/produits",
  "http_method": "GET",
  "items_path": "data.items",
  "headers": { "Authorization": "Bearer votre-jeton" },
  "pagination": { "page_param": "page", "size_param": "limit", "page_size": 100, "max_pages": 5 },
  "resource": "produits",
  "mapping": { "external_id": "id", "title": "nom" },
  "defaults": { "currency": "MAD" }
}
```

`items_path` vide = la réponse entière est la liste. Si la réponse est un objet,
Zifek tente aussi `items` puis `data`.

### Portfolio — projets déjà réalisés

Un site de type **service** peut exposer ses réalisations. Elles apparaissent dans
le chat IA comme des projets, et restent soumises à la vérification du site.

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/portfolio/sync` | publier vos projets (même correspondance de champs que le catalogue) |
| GET | `/portfolio?site_id=…&q=…` | lire vos projets (`api_key` accepté pour voir aussi les brouillons) |

```json
{
  "api_key": "zref_…",
  "resource": "realisations",
  "mapping": { "external_id": "id", "title": "nom_projet", "description": "resume", "images": "photos" },
  "items": [ … ]
}
```

`kind` est forcé à `portfolio` par cette route. Une ville et un pays restent
facultatifs, comme pour le catalogue.

### Calendrier de réservation

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/calendar/sync` | publier vos créneaux (date, heure, capacité) |
| GET | `/calendar?api_key=…&from=&to=` | votre calendrier, avec les places restantes |
| GET | `/calendar?site_id=…&from=&to=` | version publique (site vérifié) utilisée par le chat IA |
| POST | `/calendar/book` | réserver un créneau depuis Zifek |

```json
{
  "api_key": "zref_…",
  "slots": [
    { "date": "2026-12-20", "start_time": "09:00", "end_time": "09:30", "capacity": 3, "resource": "coupe-homme", "resource_title": "Coupe homme" }
  ]
}
```

Formes acceptées : `date` / `slot_date` / `jour`, `start_time` / `start` / `debut` / `heure`,
`capacity` / `places`, `booked` / `reservees`. Un même créneau (site + service +
date + heure) est **mis à jour**, jamais dupliqué. Maximum **2000 créneaux** par appel.

Réservation depuis Zifek :

```json
{
  "slot_id": 123,
  "client": { "name": "Sara", "email": "sara@mail.com", "phone": "+2126…" },
  "note": "Première visite",
  "user_id": 4521
}
```

Comportement :

- refuse un créneau `closed`, complet ou déjà pris (vérification atomique) ;
- enregistre un événement `reservation_created` pour votre site ;
- **prévient immédiatement le commerçant** : une notification arrive dans la
  cloche de son compte Zifek (titre « Nouvelle réservation ») ;
- renvoie `remaining` (places restantes) et `notified`.

Si vous gérez la réservation vous-même, envoyez simplement `POST /events` avec
`event_type: "reservation_created"` : la notification commerçant part aussi.

### Événements renvoyés au partenaire

`GET /events?api_key=…&ack=1` ou webhook (`webhook_url` dans Paramètres).
Types : `search_impression`, `keyword_search`, `visit`, `click`, `order_created`,
`order_status`, `reservation_created`, `reservation_status`.

### MCP

`POST /mcp` (JSON-RPC). Outils : `search_referenced_items`, `push_catalog`,
`ingest_partner_items`, `pull_events`, `describe_catalog_schema`,
`get_partner_portfolio`, `list_partner_availability`.

---

## 5 · Côté base du partenaire

Rien à renommer. Si le partenaire veut recevoir les commandes, réservations,
visites et mots-clés, il crée les tables `zifek_partner_*` fournies prêtes à
exécuter dans **Paramètres → Technique** (bouton « Copier le SQL » / « Télécharger .sql »).

Le script est disponible en **trois langages** (onglet « API » de l'espace
partenaire) : PostgreSQL, MySQL / MariaDB, SQLite. Même schéma, même colonnes.

### Mode brouillon

Un import peut être envoyé avec `"draft": true`. Les fiches sont alors
enregistrées mais stockées **inactives** : elles n'apparaissent jamais dans le
chat IA. Cela permet de tester le branchement avant la vérification du site.

```json
{ "api_key": "zref_…", "draft": true, "resource": "produits", "mapping": { … }, "items": [ … ] }
```

- `draft` fonctionne même si le site n'est pas encore vérifié.
- `POST /catalog/publish` rend visibles toutes les fiches en brouillon (site vérifié requis).
- `POST /catalog/drafts/clear` supprime les brouillons.
- Sur la lecture automatique, l'option se règle dans `constants.draft` de la connexion.

### Page API prête à installer

L'onglet **API** de l'espace partenaire génère un fichier complet, avec la clé du
site déjà intégrée, pour : **HTML** (sans base ni serveur), **React / Vite**,
**PHP**, **Laravel**, ainsi qu'un **prompt prêt à coller** dans une autre IA.
Chaque fichier assure les deux sens : servir le catalogue à Zifek, recevoir les
commandes, statuts, réservations, visites et mots-clés.

---

## 6 · Journal et diagnostic

Chaque envoi est journalisé : `reçues`, `enregistrées`, `ignorées`, `durée`.
L'onglet **Paramètres → Connexion** affiche ces compteurs et l'erreur exacte.
Une ligne sans titre est ignorée, pas rejetée en bloc : un import partiel reste utile.