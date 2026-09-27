# Référence des balises de thème (Template Tags)

> Fichier de référence permanent. Le moteur de thème de Zifek remplace chaque
> balise `{{...}}` d'une page de thème par les **données réelles du marchand**.
> Toute balise écrite ici doit exister dans le catalogue officiel
> (`src/lib/themeTags.ts`) — sinon elle s'affiche **vide** sur le site public.
>
> Un contrôle automatique dans l'éditeur de thème signale les balises
> inconnues ou mal orthographiées (avec une suggestion de correction).

## Correspondances fréquentes (noms canoniques)

| Souvent saisi | Vrai nom à utiliser |
|---|---|
| `{{annee}}` | `{{year}}` |
| `{{adresse}}` | `{{site_address}}` |
| `{{telephone}}` | `{{site_phone}}` |
| `{{email}}` | `{{site_email}}` |
| `{{product}}` | `{{products}}` |

---

## 1. Balises simples (remplacement texte / image)

Utilisables sur **toutes** les pages.

| Balise | Affiche |
|---|---|
| `{{site_name}}` | Nom du commerce / de la boutique |
| `{{site_description}}` | Description courte du site |
| `{{site_logo}}` | Logo du commerce (image, sinon le nom) |
| `{{site_phone}}` | Téléphone de contact |
| `{{site_email}}` | Email de contact |
| `{{site_address}}` | Adresse complète du commerce |
| `{{site_about}}` | Texte « À propos » de la boutique |
| `{{year}}` | Année courante (copyright) |
| `{{site_url}}` | URL publique du site (canonical / SEO) |

---

## 2. Balises de blocs (composants complets avec données live)

Chacune accepte l'attribut optionnel `limit="N"` (sauf indication contraire).

| Balise | Affiche |
|---|---|
| `{{products}}` / `{{products limit="N"}}` | Grille des produits de la boutique (avec panier) |
| `{{featured_products}}` / `limit="N"` | Sélection de produits mis en avant (défaut 6) |
| `{{services}}` / `limit="N"` | Liste des services proposés |
| `{{blog_posts}}` / `limit="N"` | Derniers articles de blog |
| `{{partners}}` / `limit="N"` | Partenaires du commerce |
| `{{team}}` / `limit="N"` | Membres de l'équipe |
| `{{portfolio}}` / `limit="N"` | Projets / réalisations |
| `{{testimonials}}` / `limit="N"` | Témoignages clients |
| `{{stats}}` / `limit="N"` | Chiffres clés (produits, services…) |
| `{{faq}}` / `limit="N"` | Foire aux questions dépliable |
| `{{gallery}}` / `{{gallery limit="N"}}` | Galerie d'images avec visionneuse |
| `{{hebergements}}` / `{{hebergements limit="N"}}` | Hébergements **publiés** du marchand (villas, riads, chambres…) avec lien vers la fiche de réservation |
| `{{hero_banners}}` | Bannières d'accueil du marchand (slider automatique si plusieurs, image simple sinon) |
| `{{contact_form}}` | Formulaire de contact relié aux emails |
| `{{booking_form}}` | Formulaire de réservation de rendez-vous |

> `{{hebergements}}` : n'affiche rien tant qu'aucun bien n'est **publié et actif**.
> La disponibilité en temps réel est gérée sur la fiche détaillée.

> `{{hero_banners}}` : affiche les bannières hero du marchand.
> Pour cibler **une bannière précise** sur une page donnée :
> - `{{hero_banners limit="1"}}` → la **première** bannière uniquement (affichage statique)
> - `{{hero_banners index="2"}}` → la **2e** bannière (position, 1-based)
> - `{{hero_banners banner="12"}}` → la bannière dont l'**id** est `12` (ids visibles dans Bannières d'accueil)

---

## 3. Balises Marketplace (thèmes marketplace)

| Balise | Affiche |
|---|---|
| `{{marketplace_products}}` / `limit="N"` | Toutes les annonces de la marketplace |
| `{{marketplace_sellers}}` / `limit="N"` | Vitrine des vendeurs |
| `{{marketplace_categories}}` | Catégories de la marketplace |
| `{{marketplace_search placeholder="..."}}` | Barre de recherche (seul attribut : `placeholder`) |

---

## 4. Usage recommandé par page (gabarit par défaut)

### Layout (présent sur tout le site)

| Page | Balises |
|---|---|
| `head` | `site_name`, `site_description`, `site_url`, `site_phone`, `site_email`, `site_address` |
| `header` | `site_logo`, `site_name` |
| `navmenu` | `marketplace_categories`, `featured_products limit="4"` |
| `footer` | `contact_form`, `site_logo`, `site_name`, `site_description`, `services`, `site_phone`, `site_email`, `site_address`, `year` |

### Pages principales

| Page | Balises clés |
|---|---|
| Accueil (`home`) | `site_name`, `site_description`, `featured_products`, `services`, `site_about`, `site_logo`, `testimonials`, `partners`, `stats`, `contact_form`, `site_phone`, `site_email`, `site_address` |
| Produits (`produits`) | `site_name`, `marketplace_categories`, `products`, `featured_products` |
| Services (`service`) | `site_name`, `services`, `stats`, `testimonials`, `site_phone` |
| À propos (`apropos`) | `site_name`, `site_about`, `site_logo`, `team`, `stats` |
| Blog (`blog`) | `site_name`, `blog_posts` |
| Contact (`contact`) | `contact_form`, `site_phone`, `site_email`, `site_address` |
| Réservation (`booking`) | `booking_form`, `site_phone`, `site_email` |
| FAQ (`faq`) | `faq`, `site_phone` |
| Galerie (`gallery`) | `gallery` |
| Équipe (`equipe`) | `team`, `stats` |
| Partenaires (`partenaires`) | `partners`, `testimonials`, `site_name` |
| Projets (`project`) | `portfolio`, `stats`, `testimonials` |

### Pages de détail

| Page | Balises |
|---|---|
| Détail produit | `products limit="1"`, `featured_products limit="4"` |
| Détail service | `services limit="1"`, `services` |
| Détail article | `blog_posts limit="1"`, `blog_posts limit="3"` |

### Auth & compte

| Page | Balises |
|---|---|
| Connexion / Créer compte / Mot de passe / Reset | `site_logo`, `site_name` |
| Compte client marketplace | *(aucune balise — cartes statiques)* |

### Pages légales

| Page | Balises |
|---|---|
| CGU / Confidentialité / Retours | `year`, `site_name`, `site_url`, `site_email`, `site_phone`, `site_address` |

### Marketplace & divers

| Page | Balises |
|---|---|
| Marketplace | `marketplace_search`, `marketplace_categories`, `featured_products limit="8"`, `marketplace_products` |
| Profil vendeur | `marketplace_sellers limit="1"`, `marketplace_products` |
| Panier | *(aucune balise — contenu dynamique du panier)* |
| Page par défaut | `site_name`, `site_about`, `services`, `contact_form` |

---

## Notes

- **`limit="N"`** fonctionne sur : `products`, `featured_products`, `services`,
  `blog_posts`, `partners`, `team`, `portfolio`, `testimonials`, `stats`, `faq`,
  `gallery`, `hebergements`, `marketplace_products`, `marketplace_sellers`.
- **Attribut spécial** : seul `marketplace_search` accepte `placeholder="..."`.
- **4 pages obligatoires** pour que le site tienne debout :
  `head`, `header`, `navmenu`, `footer`.
- Le convertisseur PHP (WordPress/WooCommerce) génère des jetons **intermédiaires**
  (`{{currency}}`, `{{price}}`, `{{name}}`, `{{description}}`, `{{image}}`, `{{url}}`,
  `{{category}}`, `{{rating}}`, `{{role}}`, `{{quote}}`, `{{date}}`, `{{stock}}`,
  `{{product_url}}`) qui sont **remappés** vers les balises finales ci-dessus.
  Ne les utilisez pas à la main dans un thème.