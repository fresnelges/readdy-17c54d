# ZIFEK — Contrat de routes de l’application mobile

Document à transmettre **tel quel** à l’IA qui code l’application.
Source de vérité : passerelle `zifek-mobile-api` version **3.1.0**.

- Base : `…/functions/v1/zifek-mobile-api`
- En-tête obligatoire pour les routes privées : `Authorization: Bearer zfm_…`
- Les opérations privées déduisent le compte du jeton : aucun `user_id` n’est jamais envoyé par le téléphone.
- `GET /health` renvoie la liste complète et à jour des routes.

Règles non négociables pour l’application :

1. **Aucun prix, aucun stock, aucun solde de points n’est calculé par le téléphone.** Le serveur renvoie les montants définitifs.
2. Un écran désactivé vient du serveur avec `enabled: false` et `reason` : l’application l’affiche grisé, jamais inventé.
3. Les cartes (résultats, publicités, produits) utilisent les liens et images **réellement fournis**.
4. Les URL d’images sont rendues telles quelles (HTTPS). Aucune n’est reconstruite côté téléphone.

---

## 0. Enveloppe et erreurs (toujours les mêmes)

Succès :

```json
{
  "success": true,
  "data": { },
  "meta": { "version": "3.1.0", "source": "commande + details_commande" }
}
```

Erreur :

```json
{
  "success": false,
  "error": {
    "code": "invalid_cart",
    "message": "Stock insuffisant pour Théière (reste 2).",
    "status": 422
  }
}
```

| Statut | Codes réellement renvoyés |
|---|---|
| 401 | `missing_token`, `invalid_token`, `token_revoked`, `token_expired`, `invalid_credentials` |
| 403 | `account_unavailable`, `not_a_store`, `capability_missing`, `product_not_owned`, `service_not_owned`, `order_not_owned`, `app_not_published` |
| 404 | `order_not_found`, `product_not_found`, `service_not_found`, `appointment_not_found`, `app_not_found`, `app_not_installed` |
| 409 | `stock_conflict`, `email_taken`, `username_taken` |
| 413 | `photo_rejected`, `file_rejected` |
| 422 | `invalid_cart`, `invalid_points`, `insufficient_points`, `self_transfer`, `invalid_receiver`, `missing_commerce`, `invalid_promo_code`, `loyalty_unavailable`, `invalid_pays`, `invalid_ville`, `invalid_username`, `invalid_email`, `invalid_password`, `missing_idempotency`… |
| 500 | `order_failed`, `transfer_failed`, `applications_unavailable`, `products_unavailable`… |

L’application affiche `error.message` tel quel. Elle ne traduit jamais un 422 en « réessayez plus tard ».

---

## 1. Compte et récupération du mot de passe

| Méthode | Route | Corps / Paramètres |
|---|---|---|
| POST | `/auth/register` | `{role:"client"\|"commerce", user_name, email, password, name?, telephone?, typecompte?, pays?, ville?}` |
| POST | `/auth/login` | `{identifier, password}` → `data.token` |
| POST | `/auth/logout` | — |
| GET | `/reference/signup` | formulaire complet d’inscription |
| POST | `/auth/forgot-password` | `{email}` → `data.delivery` = `email` ou `manual`, `data.code` si envoi non confirmé |
| POST | `/auth/reset-password` | `{token, password}` → ferme toutes les sessions |
| POST | `/me/password` | `{old_password, new_password}` |

---

## 2. Écrans et menu officiel

`GET /me/screens` renvoie :

- `data.screens[]` : **tous** les écrans, avec `key`, `label`, `icon`, `route`, `enabled`, `reason`, `endpoints`, `screen_hint` éventuel ;
- `data.dashboard_menu[]` : les **17 entrées du menu, dans cet ordre**.

| # | Menu | key | Route principale |
|---|---|---|---|
| 1 | Tableau de bord | `dashboard` | `GET /me/dashboard` |
| 2 | Messages | `messages` | `GET /me/messages` |
| 3 | Commerces & prestataires | `merchants` | `GET /merchants` |
| 4 | Mes contacts | `contacts` | `GET /me/contacts` |
| 5 | Espace d’étude | `study` | `GET /me/study` |
| 6 | AppStore | `appstore` | `GET /me/apps/store` |
| 7 | Mes applications | `my_apps` | `GET /me/apps` |
| 8 | Solde magasin | `store_balance` | `GET /me/store-balance` |
| 9 | Besoins | `besoins` | `GET /me/besoins` |
| 10 | Mes packs | `packs` | `GET /me/packs` |
| 11 | Mon dressing | `closet` | `GET /me/closet` |
| 12 | Armoire | `wardrobe` | `GET /me/wardrobe` |
| 13 | Zifek Note | `notes` | `GET /apps/{slug}/data` |
| 14 | Zifek Documents | `documents` | `GET /me/documents` |
| 15 | Zifek Tasks & Planner | `tasks` | `GET /apps/{slug}/data` |
| 16 | Flashcards & Quiz | `flashcards` | `GET /apps/{slug}/data` |
| 17 | Zifek Study AI | `study_ai` | `POST /me/study-ai` |

Écrans **hors menu** (ouverts par notification, bouton ou parcours) :

| key | Écran | Route principale |
|---|---|---|
| `my_applications` | **Mes candidatures** (missions) | `GET /me/missions/applications` |
| `merchant_detail` | Fiche commerce / prestataire | `GET /merchants/{id}` |
| `my_qr` | Mon QR Zifek | `GET /me/qr` |
| `loyalty` | Points de fidélité | `GET /me/loyalty` |
| `loyalty_transfer` | Transférer mes points | `GET /me/loyalty/merchants` |
| `my_code` | Mon code | `GET /me/my-code` |
| `chat` | Assistant IA | `GET /chat/threads` |

Exemple de forme (`data.screens[]`) :

```json
{
  "key": "my_applications",
  "label": "Mes candidatures",
  "icon": "ri-file-list-3-line",
  "route": "me/missions/applications",
  "enabled": true,
  "in_menu": false,
  "screen_hint": "Ouvert par la notification de type mission_candidature (target.screen = my_applications).",
  "endpoints": {
    "main": "me/missions/applications",
    "notifications": "me/notifications",
    "activity": "me/activity"
  }
}
```

---

## 3. Points de fidélité

### 3.1 Règles appliquées par le serveur

- **Gain** : `floor(montant payé × points_per_currency)`. Défaut : **1 point par unité de devise**.
- **Valeur** : 1 point = **0,01** de la devise du compte. 100 points = 1,00.
- **Utilisation** : remise sur commande, **minimum 100 points**, **plafond 50 % du panier**.
- **Périmètre** : les points restent liés au **commerce où ils ont été gagnés**. Ils ne s’utilisent et ne se transfèrent que là.
- Le solde affiché est la **somme réelle** du registre `pointtransactions`.

### 3.2 Routes

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/me/loyalty` | `points.total`, `earned`, `redeemed`, `value`, `rules`, `by_commerce[]`, `how_to_use` |
| GET | `/me/loyalty/history?limit=50&offset=0` | `type` (`earn`/`redeem`/`transfer`), `direction` (`in`/`out`), `points`, `merchant`, `label`, `date`, `balance` |
| GET | `/me/loyalty/merchants` | Commerces où le solde est disponible |
| POST | `/me/loyalty/transfer` | Transfert dans le **même** commerce |
| GET | `/me/my-code` | Code personnel, remise, état, utilisations |
| POST | `/me/orders/quote` | Devis avec points utilisables |
| POST | `/me/orders` | Commande réelle |

Exemple `GET /me/loyalty/merchants` :

```json
{
  "success": true,
  "data": {
    "merchants": [
      { "commerce_id": 68, "name": "Café Atlas", "image": "https://…/logo.jpg", "city": "Casablanca", "points": 320 }
    ],
    "total_points": 320,
    "total_merchants": 1,
    "endpoints": { "transfer": "POST me/loyalty/transfer", "history": "me/loyalty/history", "loyalty": "me/loyalty" }
  }
}
```

Exemple `POST /me/loyalty/transfer` (`{points, commerce_id, receiver|receiver_email|receiver_code, note?}`) :

```json
{
  "success": true,
  "data": {
    "transferred": 100,
    "commerce_id": 68,
    "receiver": { "id": 331, "name": "Épicerie Nour" },
    "balance": 220,
    "scope": "commerce"
  }
}
```

Erreurs à afficher telles quelles : `insufficient_points`, `self_transfer`, `invalid_receiver`, `invalid_points`, `missing_commerce`.

Exemple `POST /me/orders/quote` :

```json
"data": {
  "sellers": [{ "seller_id": 42, "total": 250, "count": 2 }],
  "total": 250,
  "count": 2,
  "loyalty": {
    "enabled": true,
    "available_points": 320,
    "usable_points": 320,
    "min_redeem_points": 100,
    "max_redeem_percent": 50,
    "redeem_rate": 0.01,
    "requested_points": 100,
    "discount": 1,
    "discount_label": "1,00 MAD",
    "total_after": 249
  },
  "loyalty_error": null
}
```

---

## 3 bis. Codes de parrainage et de réduction

Même registre que le site (`parrainage_codes`) : un code fonctionne sur le site **et** dans l’application.

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/promo/validate` | Vérifie un code et renvoie la remise exacte, sans rien créer |
| POST | `/me/orders/quote` | Remise du code + points revérifiés |
| POST | `/me/orders` | Code appliqué et enregistré sur la commande |

```json
POST /promo/validate
{ "code": "AHMED7", "amount": 250, "currency": "MAD" }

// 200
{
  "success": true,
  "data": {
    "code": "AHMED7", "valid": true, "kind": "referral",
    "percent": 10, "discount": 25,
    "discount_label": "25,00 MAD", "amount_after": 225,
    "message": "Code appliqué : 10 % de remise."
  }
}
```

- Un code de **parrainage** rémunère le parrain : `percent: 0` côté acheteur, la commande continue.
- Un code de **réduction** invalide **bloque** la commande (`422 invalid_promo_code`).

---

## 4. Commerces, prestataires et calendrier de réservation

L’application affiche le commerce **tel qu’il est enregistré** : mêmes `users`, `referencement_sites`, `services`, `hebergement_properties`, `booking_services` que le site.

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/merchants?q=&city=&kind=&limit=` | Annuaire |
| GET | `/merchants/{id}` | Fiche complète |
| GET | `/merchants/{id}/calendar?service_id=&from=&to=` | Calendrier ZCalendar |
| POST | `/reservations/quote` | Devis, sans rien créer |
| POST | `/reservations` | Réservation réelle (`Idempotency-Key` acceptée) |

```json
GET /merchants?kind=service

"data": {
  "merchants": [
    {
      "id": 68,
      "name": "Café Atlas",
      "logo": "https://…/logo.jpg",
      "banner": "https://…/banner.jpg",
      "kind": "service",
      "badge": "Prestataire de services",
      "city": "Casablanca",
      "typecompte": 3,
      "site_url": "https://cafe-atlas.zifek.fr"
    }
  ],
  "total": 1
}
```

```json
GET /merchants/68

"data": {
  "id": 68,
  "name": "Café Atlas",
  "logo": "https://…/logo.jpg",
  "banner": "https://…/banner.jpg",
  "kind": "service",
  "badge": "Prestataire de services",
  "city": "Casablanca",
  "phone": "+2126…",
  "hours": null,
  "social": { "facebook": null, "instagram": null },
  "products": [],
  "services": [
    { "id": 67, "titre": "Coupe homme", "prix": 80, "product_image": "https://…/coupe.jpg" }
  ],
  "properties": [],
  "booking_services": [
    { "id": 67, "titre": "Coupe homme", "prix": 80, "duree": 30 }
  ]
}
```

```json
GET /merchants/68/calendar?service_id=67

"data": {
  "timezone": "Africa/Casablanca",
  "services": [
    {
      "service_id": 67,
      "availability": [{ "weekday": 1, "start": "09:00", "end": "18:00" }],
      "taken": [{ "date": "2026-10-14", "time": "18:00", "status": "confirmed" }]
    }
  ],
  "slots": []
}
```

- `taken[]` ne contient **aucune donnée personnelle** : date, heure, statut.
- Si le commerçant n’a rien configuré : listes vides, **pas d’erreur**. L’écran affiche « horaires non configurés », il n’invente aucun créneau.
- Réservation : `POST /reservations/quote` avec `{service_id|id, merchant_id, slot_id|start_at|end_at, from, to, people}`, puis `POST /reservations` avec le **même** corps. Prix et disponibilité revérifiés côté serveur. La confirmation reste explicite dans Flutter.
- Le compte est de type services → la fiche montre `services[]`. Hébergement → `properties[]`. Les deux gardent l’accès au calendrier.

---

## 5. Commandes

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/me/orders?limit=20&offset=0` | Historique, avec lignes |
| GET | `/me/orders/{id}` | Détail privé (refus si la commande appartient à un autre compte) |
| POST | `/me/orders/quote` | Devis |
| POST | `/me/orders` | Commande réelle |
| POST | `/me/orders/{id}/deliver` | Le commerçant confirme la livraison (crédite les points) |

Exemple de forme `GET /me/orders` :

```json
{
  "success": true,
  "data": {
    "orders": [
      {
        "id": 399,
        "titre": "Commande Café Atlas",
        "typecommande": "produit",
        "vendeur_id": 68,
        "vendeur": "Café Atlas",
        "client": "Yassine B.",
        "date": "2026-12-20T10:12:00.000Z",
        "monaie": "MAD",
        "paye": "240.00",
        "restant": "0.00",
        "methode_paiement": "A convenir",
        "statut_client": "En attente",
        "statut_vendeur": "En attente",
        "statut_livreur": null,
        "details": "Théière ×2",
        "items": [
          {
            "id_commande": 399,
            "id_produit": 100123,
            "product_quantity": 2,
            "prix": "120.00",
            "note_client": "Commande passée depuis l’application mobile Zifek"
          }
        ]
      }
    ]
  },
  "meta": { "returned": 1, "limit": 20, "offset": 0, "version": "3.1.0" }
}
```

Exemple de forme `GET /me/orders/{id}` :

```json
"data": {
  "title": "Commande Café Atlas",
  "status": { "client": "En attente", "vendeur": "En attente", "livreur": null },
  "seller": { "id": 68, "name": "Café Atlas" },
  "buyer": "Yassine B.",
  "date": "2026-12-20T10:12:00.000Z",
  "currency": "MAD",
  "total": 240,
  "paid": 240,
  "remaining": 0,
  "payment_method": "A convenir",
  "delivery": { "address": null, "city": "Casablanca", "phone": "+2126…" },
  "notes": { "client": "code AHMED7 appliqué (−24,00 MAD)", "vendor": null },
  "items": [
    { "product_id": 100123, "name": "Théière", "quantity": 2, "unit_price": 120, "image": "https://…/theiere.jpg" }
  ],
  "items_json": [ { "id": 100123, "name": "Théière", "quantity": 2, "price": 120 } ]
}
```

- Alias anciens normalisés par le serveur : `statut_com_*` (`commande`) et `status` (`details_commande`).
- Produit supprimé du catalogue : la ligne reste, avec `name: null` et `image: null`.
- Commandes créées dans l’app : `user_id` renseigné, donc visibles uniquement par leur acheteur.

---

## 6. Notifications et destinations

`GET /me/notifications`, `GET /me/notifications/{id}`, `PATCH /me/notifications`.

Chaque entrée porte `target` : l’écran à ouvrir, la route à charger, la page web équivalente et le lien profond.

```json
{
  "id": 364,
  "type": "mission",
  "message": "Nouvelle mission : creation teste. 5 MAD / 1000 vues",
  "is_read": false,
  "publication_id": 1,
  "target": {
    "screen": "merchant_activity",
    "api_route": "me/activity",
    "web_path": "/dashboard",
    "params": {},
    "deep_link": "zifek://merchant_activity/1"
  }
}
```

```json
{
  "id": 412,
  "type": "mission_candidature",
  "message": "Vous êtes retenu pour « creation teste ». Publiez le contenu puis ajoutez le lien de votre publication.",
  "is_read": false,
  "publication_id": 1,
  "target": {
    "screen": "my_applications",
    "api_route": "me/missions/applications?mission_id=1",
    "web_path": "/mon-compte/missions/1",
    "params": { "mission_id": 1 },
    "deep_link": "zifek://my_applications/1"
  }
}
```

### Type dédié `mission_candidature`

Le type `mission` reste réservé au **commerçant** (nouvelle mission, nouvelle candidature, publication à vérifier) et mène à son activité. Le type **`mission_candidature`** concerne le **candidat** et mène à l’écran distinct **Mes candidatures** :

| Événement côté candidat | Type | Destination |
|---|---|---|
| Candidature retenue | `mission_candidature` | `my_applications` |
| Candidature refusée | `mission_candidature` | `my_applications` |
| Publication validée / payée | `mission_candidature` | `my_applications` |
| Publication rejetée | `mission_candidature` | `my_applications` |

L’application n’a aucune règle à coder : elle lit `target.screen` et ouvre l’écran correspondant.

### `GET /me/missions/applications?mission_id=&limit=`

Alimente l’écran **Mes candidatures**.

```json
{
  "success": true,
  "data": {
    "applications": [
      {
        "candidature_id": 57,
        "mission_id": 1,
        "mission_titre": "creation teste",
        "mission_statut": "fermee",
        "monaie": "MAD",
        "tarif_1000_vues": 5,
        "date_limite": null,
        "statut": "acceptee",
        "statut_label": "Retenu — à publier",
        "retained": true,
        "needs_publication": true,
        "lien_publication": null,
        "vues_declarees": null,
        "vues_validees": null,
        "montant_du": null,
        "created_at": "2026-12-18T09:00:00.000Z"
      }
    ],
    "counts": { "total": 1, "pending": 0, "retained": 1, "pending_review": 0, "validated": 0 },
    "total_due": 0,
    "notification_type": "mission_candidature",
    "screen": {
      "key": "my_applications",
      "route": "me/missions/applications",
      "web_path": "/mon-compte/missions/{mission_id}"
    }
  },
  "meta": { "version": "3.1.0", "source": "mission_candidatures + missions" }
}
```

Seules les candidatures déposées par le compte connecté sont renvoyées. Aucun statut, aucun montant n’est calculé par le téléphone.

---

## 7. QR, contacts, messagerie et points envoyés

| Méthode | Route | Rôle |
|---|---|---|
| GET | `/me/qr` | `qr_payload` (`zifek://user/{id}?code=…`), `share_url`, `vcard`, `code`, `contacts_count` |
| GET | `/me/contacts?q=` | Carnet |
| GET | `/me/contacts/lookup?code=…` | Lit un QR **avant** ajout |
| POST | `/me/contacts` | `{ qr \| user_id \| email, alias?, note? }` |
| PATCH / DELETE | `/me/contacts/{id}` | Renommer / retirer |
| POST | `/me/points/send` | `{contact_id\|receiver\|qr, commerce_id, points, message?}` |
| GET | `/me/conversations` | Liste des conversations privées |
| POST | `/me/conversations` | Ouvre / retrouve un fil `{contact_id\|user_id\|email\|qr}` → `conversation_id` |
| GET | `/me/conversations/{id}/messages` | Messages (marque les reçus comme lus) |
| POST | `/me/conversations/{id}/messages` | `{message, base64, filename}` — pièce jointe **40 Mo maximum** |

- `conversation_id` = identifiant du compte interlocuteur.
- Chaque contact renvoie `message_url: "/mon-compte/messages?user={id}"` pour le navigateur intégré.
- Le QR ne contient aucun secret. L’image est dessinée par le téléphone à partir de `qr_payload`.
- Après envoi de points, `data.balance` est la valeur serveur : aucun décrément local.
- Si le parcours n’existe que sur le site, l’application ouvre `message_url`.

```json
POST /me/points/send
{ "contact_id": 12, "commerce_id": 68, "points": 50, "message": "Pour ton café" }

"data": {
  "transferred": 50,
  "commerce_id": 68,
  "receiver": { "id": 331, "name": "Épicerie Nour" },
  "message": { "sent": true, "conversation_id": 331 },
  "balance": 170
}
```

---

## 8. Divers utiles

```
GET   /me                         profil complet
PATCH /me                         mise à jour du profil
POST  /me/avatar                  photo de profil
GET   /me/sessions · DELETE /me/sessions/{id}
POST  /me/push/devices            jeton FCM
POST  /analytics/events           mesure d’usage consentie
GET   /catalog/search             recherche unifiée
GET   /catalog/item?type=…&id=…   fiche détaillée
GET   /ads/serve · POST /ads/events
```

Plats de restaurant : `GET /catalog/products/{id}/options` (groupes de suppléments + spécificités), puis `items: [{ product_id, quantity, supplements: [12, 15] }]` dans le devis et la commande. Un supplément non proposé pour ce plat est refusé par le serveur.

---

## 9. Prompt prêt à coller pour compléter les écrans manquants

> Tu développes l’application mobile Zifek. La passerelle est `…/functions/v1/zifek-mobile-api` (version **3.1.0**), toujours avec `Authorization: Bearer zfm_…` sauf routes publiques. N’invente aucune donnée, aucun prix, aucun solde : tout vient du serveur.
>
> À créer ou compléter :
> 1. **Écran « Commerces »** — `GET /merchants` : logo, bannière, badge de type, ville ; filtres `q`, `city`, `kind`. Au clic → fiche.
> 2. **Écran « Fiche commerce »** — `GET /merchants/{id}` : bannière, logo, nom, badge, ville, téléphone, horaires, réseaux. `kind = "service"` → `services[]` avec « Réserver ». `kind = "stay"` → `properties[]` puis calendrier du logement. Toujours proposer `GET /merchants/{id}/calendar`.
> 3. **Écran « Calendrier / Réservation »** — `GET /merchants/{id}/calendar` : `services[].availability[]`, griser `services[].taken[]`, afficher `slots[]` s’ils existent, afficher le `timezone` renvoyé. Si tout est vide : « horaires non configurés ». Valider par `POST /reservations/quote` puis `POST /reservations`, avec confirmation explicite avant l’envoi.
> 4. **Écran « Mes candidatures »** (`my_applications`) — `GET /me/missions/applications` : liste avec `mission_titre`, `statut_label`, `montant_du`, `total_due`. Si `needs_publication: true`, afficher « Publier le contenu puis ajouter le lien ». Cet écran est la cible de la notification `mission_candidature` (`target.screen = my_applications`, `target.api_route = me/missions/applications?mission_id=…`).
> 5. **Écran « Mon QR »** — `GET /me/qr` : dessiner le QR depuis `qr_payload`, boutons « Partager » (`share_url`) et « Ajouter aux contacts » (`vcard`).
> 6. **Écran « Mes contacts »** — `GET /me/contacts` ; « Scanner un QR » → `GET /me/contacts/lookup?code=…` → confirmation → `POST /me/contacts`. Menu d’un contact : renommer, retirer, « Envoyer des points », « Ouvrir la discussion » (`message_url` ou `POST /me/conversations`).
> 7. **Compositeur « Joindre des points »** — trombone dans la messagerie → « Solde de points de fidélité » : `GET /me/loyalty/merchants` (commerces + solde), contact (`GET /me/contacts`), points, texte → `POST /me/points/send`. Afficher `data.balance`.
> 8. **Notification** — au clic, lire `target.screen` + `target.params` et ouvrir l’écran correspondant, puis charger `target.api_route`. Ne jamais ouvrir un écran fixe pour tous les types.
> 9. **Menu** — utiliser `data.dashboard_menu` de `GET /me/screens` (17 entrées dans l’ordre) ; ne pas coder le menu en dur.
>
> Gestion d’erreurs : afficher `error.message` tel quel (422 = saisie, 404 = introuvable, 409 = stock modifié, 401 = session expirée → reconnexion). Aucun montant ni solde n’est recalculé côté téléphone.