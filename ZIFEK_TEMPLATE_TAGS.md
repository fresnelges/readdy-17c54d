# ZIFEK — DOCUMENTATION COMPLÈTE DES BALISES DE THÈME (Template Tags)

> **Fichier de référence permanent.** Le moteur de thème Zifek (`TemplateRenderer`) remplace
> chaque balise `{{...}}` d'une page de thème par les **données réelles du commerçant** du
> sous-domaine consulté.
>
> ⚠️ **Toute balise absente de cette liste s'affiche vide sur le site public.**
> ⚠️ Zifek n'utilise **pas** de syntaxe « Liquid/Shopify » : les balises pointées
> (`{{merchant.name}}`), les boucles manuelles (`{{#products}}…{{/products}}`) et les
> blocs `{% %}` sont **incompris** et retirés au rendu. Le contrôle automatique de l'éditeur
> les signale en rouge (voir §5).

---

## 1. BALISES SIMPLES (remplacement texte / image)

Utilisables sur **toutes** les pages.

| Balise | Affiche |
|---|---|
| `{{site_name}}` | Nom du commerce / de la boutique |
| `{{site_description}}` | Description courte du site |
| `{{site_logo}}` | Logo du commerce (image, sinon le nom) |
| `{{site_phone}}` | Téléphone de contact |
| `{{site_email}}` | Email de contact |
| `{{site_address}}` | Adresse complète (rue, ville, pays) |
| `{{site_about}}` | Texte « À propos » de la boutique |
| `{{site_url}}` | URL publique du site (canonical / SEO) |
| `{{year}}` | Année courante (copyright) |

---

## 2. BALISES DE BLOCS (composants complets, données live)

Chaque bloc gère lui-même : chargement, état vide, erreur, et le rendu dynamique complet.

| Balise | Affiche | Attributs |
|---|---|---|
| `{{products}}` | Grille des produits de la boutique (avec panier, filtres, tri) | `limit="N"` |
| `{{featured_products}}` | Sélection de produits mis en avant (défaut 6) | `limit="N"` |
| `{{services}}` | Liste des services proposés | `limit="N"` |
| `{{blog_posts}}` | Derniers articles de blog | `limit="N"` |
| `{{partners}}` | Partenaires du commerce | `limit="N"` |
| `{{team}}` | Membres de l'équipe | `limit="N"` |
| `{{portfolio}}` | Projets / réalisations | `limit="N"` |
| `{{testimonials}}` | Témoignages clients | `limit="N"` |
| `{{stats}}` | Chiffres clés (produits, services…) | `limit="N"` |
| `{{faq}}` | Foire aux questions dépliable | `limit="N"` |
| `{{gallery}}` | Galerie d'images avec visionneuse | `limit="N"` |
| `{{hebergements}}` | Hébergements publiés du marchand (villas, riads…) | `limit="N"` |
| `{{hero_banners}}` | Bannières d'accueil du marchand (slider auto si plusieurs) | `limit`, `index`, `banner` |
| `{{contact_form}}` | Formulaire de contact relié aux emails | — |
| `{{booking_form}}` | Formulaire de réservation de rendez-vous | — |

### Attributs détaillés

* **`limit="N"`** — limite le nombre d'éléments rendus.
  Ex. `{{products limit="6"}}`, `{{featured_products limit="4"}}`, `{{gallery limit="12"}}`.
* **`{{hero_banners}}`** cible une bannière précise :
  * `{{hero_banners}}` → toutes les bannières (slider si plusieurs)
  * `{{hero_banners limit="1"}}` → la première uniquement (affichage statique)
  * `{{hero_banners index="2"}}` → la 2e bannière (position, 1-based)
  * `{{hero_banners banner="12"}}` → la bannière dont l'**id** est `12`

> `{{hebergements}}` n'affiche rien tant qu'aucun bien n'est **publié et actif**.

---

## 3. BALISES MARKETPLACE

À utiliser uniquement pour les thèmes de type marketplace.

| Balise | Affiche | Attributs |
|---|---|---|
| `{{marketplace_products}}` | Toutes les annonces de la marketplace | `limit="N"` |
| `{{marketplace_sellers}}` | Vitrine des vendeurs | `limit="N"` |
| `{{marketplace_categories}}` | Catégories de la marketplace | — |
| `{{marketplace_search}}` | Barre de recherche marketplace | `placeholder="..."` |

---

## 3bis. BLOCS PERSONNALISÉS

Le marchand crée ses propres sections dans **Dashboard → Blocs de la page d'accueil → Blocs personnalisés**.
Chaque bloc contient : un **titre**, une **description**, un **bouton** (facultatif), une **image** et un
**arrière-plan** (texture ou image), avec une disposition : image à gauche, image à droite, centré, ou image en fond.

| Balise | Affiche | Attributs |
|---|---|---|
| `{{custom_blocks}}` | **Tous** les blocs personnalisés activés, dans l'ordre du dashboard | — |
| `{{custom_block id="bloc-123"}}` | **Un seul** bloc personnalisé, ciblé par son identifiant | `id="…"` (obligatoire) |

### Comment les disposer

1. `{{custom_blocks}}` se place comme une **section pleine largeur** de la page d'accueil, entre deux blocs natifs.
2. Ne **jamais** l'imbriquer dans `<head>`, `<header>`, `<nav>` ou `<footer>`.
3. Pour un placement précis (ex. un bandeau juste après le hero), utiliser `{{custom_block id="…"}}` autant de fois que nécessaire.
4. Chaque balise est **déjà contenue dans sa propre section** : ne pas l'entourer d'un `<section>` avec padding (double espacement).
5. Les blocs masqués dans le dashboard ne sont jamais rendus (aucun espace vide).

```html
<main>
  {{hero_banners}}
  {{custom_blocks}}
  {{featured_products limit="6"}}
  {{services}}
  {{testimonials}}
</main>
```

### Composition exacte d'un bloc personnalisé

Un bloc est une **section autonome pleine largeur** : ne jamais l'entourer d'une autre `<section>` avec padding.

| Champ | Type | Obligatoire | Valeurs / défaut | Rôle |
|---|---|---|---|---|
| `id` | chaîne | oui | `bloc-<slug-unique>` | Identifiant stable, ciblé par `{{custom_block id="…"}}` |
| `title` | chaîne | non | — | Titre du bloc (h2) |
| `description` | chaîne | non | 600 car. max | Texte du bloc (retours à la ligne conservés) |
| `buttonLabel` | chaîne | non | — | Libellé du bouton (vide = pas de bouton) |
| `buttonUrl` | chaîne | non | `/contact` ou `https://…` | Destination du bouton (externe = nouvel onglet) |
| `image` | URL | non | — | Image d'illustration (paysage 16:9 conseillé) |
| `backgroundType` | énum | oui | `none` · `texture` · `image` | Type d'arrière-plan |
| `backgroundTexture` | énum | non | `dots` · `grid` · `diagonal` · `paper` · `bands` | Motif (si `texture`) |
| `backgroundImage` | URL | non | — | Photo de fond (si `image`, voile clair automatique) |
| `layout` | énum | oui | `left` · `right` · `center` · `overlay` | Disposition |
| `enabled` | booléen | non | `true` | `false` = bloc non rendu (aucun espace vide) |

#### Structure HTML produite

```html
<section class="custom-block custom-block--{layout}">
  <div class="container custom-block__inner">
    <div class="custom-block__card">                <!-- fond + bordure fine + radius 16px -->
      <div class="custom-block__media"><img /></div>  <!-- 46 % desktop, pleine largeur mobile -->
      <div class="custom-block__content">
        <h2 class="custom-block__title">Titre</h2>
        <p class="custom-block__text">Description</p>
        <a class="custom-block__button" href="…">Libellé</a>
      </div>
    </div>
  </div>
</section>
```

| `layout` | Composition |
|---|---|
| `left` | Image à gauche (46 %), texte à droite. Mobile : image au-dessus. |
| `right` | Texte à gauche, image à droite (`row-reverse`). Mobile : image au-dessus. |
| `center` | Texte centré (max 2xl) puis image pleine largeur en dessous. |
| `overlay` | Image en fond (`object-fit: cover`), voile sombre 60 %, texte clair centré par-dessus. Sans image → retombe sur `center`. |

Le CSS doit rester lisible sans image, sans bouton, ou avec seulement un titre. Les couleurs proviennent des jetons du thème, jamais de valeurs figées.

### Déclaration d'un thème qui livre ses blocs (`theme-manifest.json`)

```json
{
  "manifestVersion": "1.0.0",
  "theme": { "name": "Atelier", "version": "1.0" },
  "customBlocks": [
    {
      "id": "bloc-ouverture-atelier",
      "title": "Notre atelier vous ouvre ses portes",
      "description": "Venez découvrir nos matières et rencontrer l'équipe.",
      "buttonLabel": "Prendre rendez-vous",
      "buttonUrl": "/contact",
      "image": "https://…/atelier.jpg",
      "backgroundType": "texture",
      "backgroundTexture": "paper",
      "backgroundImage": "",
      "layout": "left",
      "enabled": true
    }
  ]
}
```

À l'import, ces blocs sont enregistrés sur le thème puis fusionnés dans la configuration
d'accueil du commerce (les blocs existants ne sont jamais écrasés) et deviennent modifiables
dans **Dashboard → Blocs de la page d'accueil**. Un fichier `custom-blocks.json` à la racine du
ZIP est également accepté (tableau, ou objet avec la clé `customBlocks`).

---

## 4. LES 4 PAGES DE STRUCTURE OBLIGATOIRES

Pour qu'un site tienne debout, ces 4 pages **doivent** exister :

| Page (`page_key`) | Rôle | Balises typiques |
|---|---|---|
| `head` | `<title>`, `<meta>`, SEO, Google Fonts, `<link rel="stylesheet" href="/style.css">` | `site_name`, `site_description`, `site_url` |
| `header` | En-tête : logo + navigation | `site_logo`, `site_name` |
| `navmenu` | Menu de navigation détaillé | (liens) |
| `footer` | Pied de page : coordonnées, liens, copyright | `site_logo`, `site_name`, `site_description`, `site_phone`, `site_email`, `site_address`, `year` |

---

## 5. DÉTECTION DES BALISES NON-ZIFEK (éditeur)

L'éditeur de thème signale, **avant l'enregistrement**, toute balise non-Zifek :

| Syntaxe détectée | Exemple | Comportement au rendu |
|---|---|---|
| Balise pointée | `{{merchant.name}}`, `{{product.price}}`, `{{cart.item_count}}` | Résolue si connue, sinon retirée (affichage vide) |
| Marqueur de section | `{{#products}}`, `{{/products}}`, `{{^foo}}`, `{{else}}` | Retirés |
| Contrôle Liquid | `{% if %}`, `{% for %}`, `{% endfor %}` | Retirés |
| Balise simple inconnue | `{{annee}}`, `{{telephone}}` | Remplacée par rien |

→ Utilise le bouton **« Réparer par IA »** sur la carte du thème pour reconvertir
automatiquement ces balises vers les vraies balises Zifek.

---

## 6. TABLE DE CONVERSION (autre moteur → Zifek)

Mapping des balises les plus fréquemment rencontrées (style Liquid/Shopify) :

| Balise d'un autre moteur | Balise Zifek à utiliser |
|---|---|
| `{{merchant.name}}` / `{{shop.name}}` | `{{site_name}}` |
| `{{merchant.description}}` | `{{site_description}}` |
| `{{merchant.logo}}` | `{{site_logo}}` |
| `{{merchant.phone}}` | `{{site_phone}}` |
| `{{merchant.email}}` | `{{site_email}}` |
| `{{merchant.address}}` / `{{merchant.city}}` / `{{merchant.country}}` | `{{site_address}}` |
| `{{merchant.about}}` / `{{merchant.about_title}}` | `{{site_about}}` |
| `{{merchant.website}}` | `{{site_url}}` |
| `{{site.copyright}}` / `{{copyright}}` | `{{year}}` |
| `{{featured_product.*}}` | `{{featured_products limit="1"}}` |
| `{{#products}}…{{product.name}}…{{/products}}` | `{{products}}` |
| `{{product.*}}` (page détail) | `{{products limit="1"}}` |
| `{{related_products}}` | `{{featured_products limit="4"}}` |
| `{{#categories}}…{{category.name}}…{{/categories}}` | `{{products}}` (grille native) |
| `{{#testimonials}}…{{testimonial.*}}…{{/testimonials}}` | `{{testimonials}}` |
| `{{blog.posts}}` / `{{post.*}}` | `{{blog_posts}}` (liste) ou `{{blog_posts limit="1"}}` (article) |
| `{{#team.members}}…{{member.*}}…{{/team.members}}` | `{{team}}` |
| `{{contact.*}}` + `{{actions.send_contact_message}}` | `{{contact_form}}` |
| `{{homepage.hero.*}}` | `{{hero_banners}}` |
| `{{cart.*}}` / `{{cart_item.*}}` / `{{actions.checkout}}` | *(géré nativement par la page panier)* |
| `{{customer.*}}` / `{{context.current_merchant.*}}` | *(géré nativement par la page compte)* |
| `{{routes.*}}` / `{{product.url}}` / `{{post.url}}` | *(chemin relatif simple : `/produits`, `/panier`…)* |
| `{{actions.*}}` | *(connecté nativement par les blocs et pages Zifek)* |

---

## 7. USAGE RECOMMANDÉ PAR PAGE

### Pages principales

| Page | Balises clés |
|---|---|
| Accueil (`home`) | `hero_banners`, `products limit="8"`, `featured_products`, `testimonials`, `stats`, `contact_form`, `site_name`, `site_description` |
| Produits (`produits`) | `products`, `site_name`, `site_description` |
| Détail produit (`detailsproduit`) | `products limit="1"`, `featured_products limit="4"` |
| Services (`service`) | `services`, `stats`, `testimonials` |
| À propos (`apropos`) | `site_about`, `site_name`, `stats` |
| Blog (`blog`) | `blog_posts` |
| Article blog (`detailsblog`) | `blog_posts limit="1"` |
| Contact (`contact`) | `contact_form`, `site_phone`, `site_email`, `site_address` |
| Réservation (`booking`) | `booking_form`, `site_phone`, `site_email` |
| FAQ (`faq`) | `faq` |
| Galerie (`gallery`) | `gallery` |
| Équipe (`equipe`) | `team`, `stats` |
| Partenaires (`partenaires`) | `partners`, `testimonials` |
| Projets (`project`) | `portfolio`, `stats` |

### Pages natives (aucune balise)

Panier (`panier`), Connexion (`connexion`), Création de compte (`creationcompte`),
Mon compte (`mon-compte`), Politique (`politique`), Conditions (`conditionsdutilisation`),
Retours (`retours`). Écris uniquement la structure HTML de présentation — le moteur remplit tout.

### Pages légales

`year`, `site_name`, `site_url`, `site_email`, `site_phone`, `site_address`.

---

## 8. BONNES PRATIQUES

* **Aucun texte descriptif en dur** : toute donnée dynamique passe par une balise.
* **`head`, `header`, `navmenu`, `footer` sont obligatoires.**
* **Pas de JavaScript, pas de `fetch`, pas d'appel réseau** dans les pages : le moteur gère le rendu.
* Les états vides sont **gérés par les blocs** : ne code jamais d'état vide manuellement.
* Pour un thème marketplace, utilise les balises `marketplace_*`.
* Chemins de routes : chemins relatifs simples (`/produits`, `/panier`…).

---

## 9. RAPPEL ANTI-LIQUID

❌ Interdit : `{{merchant.name}}` · `{{product.price}}` · `{{cart.item_count}}` ·
`{{#products}}…{{/products}}` · `{{else}}` · `{% if %}` · `{{routes.products}}`

✅ Autorisé : uniquement les balises listées dans les §1, §2 et §3 de ce document.