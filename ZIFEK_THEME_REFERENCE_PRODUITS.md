# ZIFEK THEME BUILDER — THÈME « VENTE DE PRODUITS PHYSIQUES »

> **Fichier de référence pour le générateur de thèmes Zifek.**
> Toutes les clés ont été converties vers les **balises Zifek officielles**.
> À copier/coller dans : **Theme Builder → Fichiers de référence → Nouveau fichier de référence**
> (titre : « Vente de produits physiques », catégorie d'activité : *Produits seuls*).

---

## 1. OBJECTIF DU THÈME

Créer des thèmes Zifek destinés exclusivement aux commerçants qui vendent des produits physiques.

Le Theme Builder doit pouvoir générer des designs très différents les uns des autres tout en respectant une structure fonctionnelle commune.

**IMPORTANT :**

Le design peut être entièrement différent d'un thème à l'autre, mais les données, les fonctionnalités, les routes et les clés fonctionnelles doivent rester compatibles avec Zifek.

L'IA **peut** modifier :

* couleurs
* typographies
* tailles
* espacements
* formes
* grilles
* disposition des sections
* position des images
* style des boutons
* style des cartes
* navigation visuelle
* densité du contenu
* composition du hero
* disposition desktop
* disposition mobile
* style du footer

L'IA **ne doit pas** modifier :

* les données dynamiques
* les identifiants fonctionnels
* les routes fonctionnelles
* les actions
* la logique du panier
* la logique des comptes
* la logique des commandes
* les informations du commerçant
* les données des produits
* les données des catégories
* les données clients
* les règles d'authentification

Chaque thème doit avoir une identité graphique propre.

Ne pas produire systématiquement :

* hero centré
* trois cartes identiques
* cartes excessivement arrondies
* dégradés violet/bleu
* glassmorphism
* interfaces ressemblant à des dashboards SaaS
* énormes boutons en forme de pilule
* ombres excessives
* mêmes sections dans le même ordre
* même grille pour tous les thèmes

Les thèmes doivent pouvoir être :

* minimalistes, éditoriaux, luxueux, modernes, traditionnels, marocains, colorés, commerciaux, artistiques, architecturaux, très visuels, denses, sobres

Le design doit sembler avoir été conçu par un véritable designer ou directeur artistique et non généré automatiquement par une IA.

> ⛔ **RÈGLE SUPRÊME DES BALISES ZIFEK**
> Le moteur Zifek ne comprend **que** les balises officielles listées ici.
> N'utilise **jamais** de syntaxe d'un autre moteur (Liquid/Shopify) : pas de balise pointée (`merchant.name`, `product.price`, `cart.item_count`…), pas de marqueur de section (`{{#products}}…{{/products}}`, `{{else}}`), pas de contrôle (`{% if %}`). Les balises pointées et les boucles manuelles **s'affichent vides** sur le site public.
> Les **boucles et les listes sont déjà gérées** par les balises de blocs : une seule balise `{{products}}` remplace toute la boucle produits.

---

## 2. DONNÉES GLOBALES DU COMMERÇANT

Les informations suivantes peuvent être utilisées sur toutes les pages.

### COMMERÇANT

| Balise Zifek | Affiche |
|---|---|
| `{{site_name}}` | Nom du commerçant / de la boutique |
| `{{site_logo}}` | Logo du commerçant |
| `{{site_description}}` | Description de la boutique |
| `{{site_phone}}` | Téléphone |
| `{{site_email}}` | Email |
| `{{site_address}}` | Adresse complète (inclut ville + pays) |
| `{{site_about}}` | Texte « À propos » de la boutique |
| `{{site_url}}` | URL publique du site (canonical / SEO) |
| `{{year}}` | Année courante (copyright) |

> Les informations comme WhatsApp, réseaux sociaux, ville et pays séparés, couleurs de thème et polices sont **gérées automatiquement par Zifek** (composants natifs du site). Elles n'ont pas de balise à utiliser dans le HTML : laisse le moteur les rendre.

---

## 3. ROUTES

Ne jamais hard-coder de données dynamiques dans les thèmes.

Zifek gère les routes nativement. Dans le HTML des pages, utilise des **chemins relatifs simples** :

| Destination | Chemin |
|---|---|
| Accueil | `/` |
| Boutique / Produits | `/produits` |
| Panier | `/panier` |
| Connexion | `/connexion` |
| Création de compte | `/creationcompte` |
| Mon compte | `/mon-compte` |
| Contact | `/contact` |
| À propos | `/apropos` |
| Équipe | `/equipe` |
| Blog | `/blog` |
| Confidentialité | `/politique` |
| Conditions | `/conditionsdutilisation` |
| Retours | `/retours` |
| FAQ | `/faq` |
| Galerie | `/galerie` |
| Services | `/service` |
| Réservation | `/booking` |
| Commande | `/commande` |

> Les balises pointées de routes (`{{routes.products}}`…) et les liens `{{product.url}}` **ne sont pas** des balises Zifek. Utilise les chemins ci-dessus ; le moteur route automatiquement chaque page.

---

## 4. NAVBAR

**PAGE/SECTION KEY :** `global.navbar` (rendu par les pages `header` + `navmenu`)

La navbar doit afficher selon le design du thème :

* Logo → `{{site_logo}}`
* Nom du commerçant → `{{site_name}}`
* Accueil → lien `/`
* Produits → lien `/produits`
* Panier → lien `/panier`
* Compte → lien `/connexion` (ou `/mon-compte`)

**DONNÉES :** `{{site_logo}}` · `{{site_name}}`

Le compteur du panier et le menu sont **gérés nativement par Zifek** (pas de balise). La présentation visuelle peut être totalement différente selon le thème.

---

## 5. FOOTER

**PAGE/SECTION KEY :** `global.footer` (page `footer`)

Afficher selon les besoins : logo, nom, description, adresse, téléphone, email, liens principaux, confidentialité, conditions générales, contact, à propos, blog, compte, panier, copyright.

**DONNÉES :**

| Balise Zifek | Affiche |
|---|---|
| `{{site_logo}}` | Logo |
| `{{site_name}}` | Nom |
| `{{site_description}}` | Description |
| `{{site_address}}` | Adresse |
| `{{site_phone}}` | Téléphone |
| `{{site_email}}` | Email |
| `{{year}}` | Année (copyright) |
| `{{contact_form}}` | Formulaire de contact (optionnel) |

**LIENS :** `/apropos` · `/contact` · `/blog` · `/politique` · `/conditionsdutilisation` · `/mon-compte` · `/panier`

> Réseaux sociaux : rendus nativement par Zifek, pas de balise.

---

## 6. PAGE ACCUEIL

**PAGE KEY :** `home` — **ROUTE :** `/`

La page d'accueil peut être organisée différemment selon le design du thème.

Sections disponibles : `home.hero` · `home.categories` · `home.featured_product` · `home.products` · `home.promotion` · `home.about_preview` · `home.testimonials`

---

### 6.1 HERO — SECTION KEY : `home.hero`

**BALISE ZIFEK :** `{{hero_banners}}`

Affiche les bannières d'accueil définies par le commerçant (slider automatique si plusieurs, image simple sinon). Complète avec `{{site_name}}` et `{{site_description}}` pour le titre/sous-titre.

Le hero peut être : pleine largeur, éditorial, image + texte, texte + image, image avec texte superposé, vidéo, asymétrique, minimaliste.

Variantes utiles :

* `{{hero_banners}}` → toutes les bannières (slider)
* `{{hero_banners limit="1"}}` → la première bannière uniquement
* `{{hero_banners index="2"}}` → la 2e bannière (position)
* `{{hero_banners banner="12"}}` → la bannière dont l'id est 12

---

### 6.2 CATÉGORIES — SECTION KEY : `home.categories`

Les catégories de produits sont **rendues nativement par la grille produits** `{{products}}`. Utilise `{{products limit="N"}}` pour une sélection, ou `{{marketplace_categories}}` uniquement pour un thème marketplace.

---

### 6.3 PRODUIT PHARE — SECTION KEY : `home.featured_product`

**BALISE ZIFEK :** `{{featured_products limit="1"}}`

Sélection de produits mis en avant (défaut 6). Pour un produit phare unique, utilise `limit="1"`.

---

### 6.4 NOS PRODUITS — SECTION KEY : `home.products`

**BALISE ZIFEK :** `{{products}}` ou `{{products limit="8"}}`

Affiche la grille des produits de la boutique **avec panier** (tout le rendu dynamique — nom, image, prix, prix barré, stock, catégorie, lien, bouton d'ajout au panier — est géré automatiquement par le moteur).

La section peut être présentée selon le thème (grille, liste, carousel, mosaïque…), mais la balise reste `{{products}}`.

---

### 6.5 PROMOTION — SECTION KEY : `home.promotion`

**BALISE ZIFEK :** `{{hero_banners index="2"}}` (ou `{{hero_banners}}` si une seule bannière promotion)

Réutilise les bannières d'accueil pour le bloc promotion. Complète avec `{{site_description}}`.

---

### 6.6 PRÉSENTATION DE LA BOUTIQUE — SECTION KEY : `home.about_preview`

**BALISES ZIFEK :** `{{site_name}}` · `{{site_about}}`

**ROUTE :** `/apropos`

---

### 6.7 TÉMOIGNAGES — SECTION KEY : `home.testimonials`

**BALISE ZIFEK :** `{{testimonials}}`

Affiche les témoignages clients (nom, avatar, note, texte, date — gérés nativement). Si aucun témoignage n'existe, **le moteur masque automatiquement la section** : ne mets pas de bloc vide.

---

## 7. PAGE PRODUITS

**PAGE KEY :** `produits` — **ROUTE :** `/produits`

Sections : `products.header` · `products.categories` · `products.filters` · `products.grid`

---

### 7.1 HEADER

**BALISES ZIFEK :** `{{site_name}}` (titre) · `{{site_description}}` (description)

---

### 7.2 CATÉGORIES & SOUS-CATÉGORIES

Rendues **nativement** par la grille `{{products}}`. Les filtres par catégorie, sous-catégorie, prix, stock et le tri sont **gérés par le moteur** (pas de balise).

### 7.4 FILTRES

Les filtres (catégorie, sous-catégorie, prix min/max, stock, tri, recherche) sont **intégrés automatiquement** au composant `{{products}}`. Ils doivent réellement fonctionner avec les données produits — le moteur s'en charge.

---

### 7.5 GRILLE PRODUITS — SECTION KEY : `products.grid`

**BALISE ZIFEK :** `{{products}}`

---

## 8. PAGE DÉTAIL PRODUIT

**PAGE KEY :** `detailsproduit` — **ROUTE :** `/produit/{id}`

Sections : `product.gallery` · `product.information` · `product.variants` · `product.quantity` · `product.actions` · `product.related`

**BALISE ZIFEK :** `{{products limit="1"}}`

Le moteur affiche automatiquement : galerie d'images + vidéo, nom, description, prix, prix barré, remise, stock, SKU, catégorie, variantes (nom, options, prix, stock, image), sélecteur de quantité, et le bouton **« Ajouter au panier »** (réellement connecté au panier Zifek).

> Si le produit n'a pas de variantes, le moteur **n'affiche pas** la section variantes.

**BOUTON WHATSAPP :** affiché **uniquement** si le commerçant a activé WhatsApp dans son dashboard (géré nativement par Zifek — pas de balise, pas de condition à écrire).

---

### 8.7 PRODUITS SIMILAIRES — SECTION KEY : `product.related`

**BALISE ZIFEK :** `{{featured_products limit="4"}}`

---

## 9. PAGE PANIER

**PAGE KEY :** `panier` — **ROUTE :** `/panier`

La page panier (liste des articles, quantités +/- , suppression, sous-total, remise, livraison, taxe, total) et le bouton **Commander** sont **entièrement gérés nativement par Zifek**. Ne crée pas de nouvelle logique de commande : le moteur connecte le checkout Zifek existant.

---

## 10. PAGE INSCRIPTION

**PAGE KEY :** `creationcompte` — **ROUTE :** `/creationcompte`

Permet au visiteur de créer un **compte client Zifek GLOBAL** (utilisable sur tous les sites Zifek, pas seulement le commerçant actuel). Les champs (prénom, nom, email, téléphone, mot de passe, confirmation) et l'action d'inscription sont **gérés nativement**. Écris uniquement le HTML de présentation du formulaire.

---

## 11. PAGE CONNEXION

**PAGE KEY :** `connexion` — **ROUTE :** `/connexion`

Champs (email, mot de passe), actions (connexion, mot de passe oublié, inscription) : **gérés nativement** par le système d'authentification Zifek.

---

## 12. PAGE MON COMPTE

**PAGE KEY :** `mon-compte` — **ROUTE :** `/mon-compte`

Le compte client est **GLOBAL à Zifek**, mais l'affichage est **contextualisé** par le site du commerçant depuis lequel l'utilisateur s'est connecté (ex. `festore.zifek.fr/mon-compte`). Le tableau de bord (commandes du commerçant actuel prioritaire, puis activité globale Zifek, commandes, favoris, messages) et le retour vers la boutique sont **rendus nativement par le moteur**. Écris la structure visuelle uniquement ; le moteur remplit les données.

> Ne renvoie jamais automatiquement l'utilisateur vers zifek.fr s'il vient d'un site commerçant : géré nativement.

---

## 13. PAGE CONFIDENTIALITÉ

**PAGE KEY :** `politique` — **ROUTE :** `/politique`

Le contenu provient du commerçant (**géré nativement**). Ne pas inventer de contenu. Gère l'état vide proprement.

---

## 14. PAGE CONDITIONS GÉNÉRALES

**PAGE KEY :** `conditionsdutilisation` — **ROUTE :** `/conditionsdutilisation`

Contenu **géré nativement** à partir des paramètres du commerçant. Ne pas inventer de conditions.

---

## 15. PAGE CONTACT

**PAGE KEY :** `contact` — **ROUTE :** `/contact`

Sections : `contact.information` · `contact.form` · `contact.social`

**INFORMATIONS :** `{{site_name}}` · `{{site_logo}}` · `{{site_address}}` · `{{site_phone}}` · `{{site_email}}`

**FORMULAIRE :** `{{contact_form}}` — relié au système de messages Zifek (envoie réellement vers les emails du commerçant).

**RÉSEAUX SOCIAUX :** rendus nativement par Zifek.

---

## 16. PAGE BLOG

**PAGE KEY :** `blog` — **ROUTE :** `/blog`

**BALISE ZIFEK :** `{{blog_posts}}`

Les articles doivent provenir du contenu créé par le commerçant dans son dashboard. **Ne jamais inventer d'articles** : si aucune donnée n'existe, le moteur masque la section.

---

## 17. PAGE ARTICLE BLOG

**PAGE KEY :** `detailsblog` — **ROUTE :** `/blog/{slug}`

**BALISE ZIFEK :** `{{blog_posts limit="1"}}`

Le contenu doit provenir de l'article enregistré dans Zifek (géré nativement).

---

## 18. PAGE À PROPOS

**PAGE KEY :** `apropos` — **ROUTE :** `/apropos`

**BALISES ZIFEK :** `{{site_about}}` · `{{site_name}}` · `{{stats}}` (optionnel)

Uniquement les informations réellement renseignées par le commerçant (le moteur gère l'état vide).

---

## 19. PAGE ÉQUIPE

**PAGE KEY :** `equipe` — **ROUTE :** `/equipe`

**BALISE ZIFEK :** `{{team}}`

Les membres viennent du dashboard du commerçant (nom, photo, rôle, description, contact — gérés nativement). Si aucune équipe n'est configurée, **le moteur ne génère pas de grille vide**.

---

## 20. PRINCIPES POUR LE THEME BUILDER IA

Le Theme Builder doit considérer les éléments suivants comme des **CONTRATS FONCTIONNELS**.

Les balises suivantes ne doivent **jamais** être renommées ni remplacées par une syntaxe d'un autre moteur :

**Balises simples :**
`{{site_name}}` `{{site_description}}` `{{site_logo}}` `{{site_phone}}` `{{site_email}}` `{{site_address}}` `{{site_about}}` `{{site_url}}` `{{year}}`

**Balises de blocs :**
`{{products}}` `{{featured_products}}` `{{services}}` `{{blog_posts}}` `{{partners}}` `{{team}}` `{{portfolio}}` `{{testimonials}}` `{{stats}}` `{{contact_form}}` `{{booking_form}}` `{{faq}}` `{{gallery}}` `{{hebergements}}` `{{hero_banners}}`

**Balises Marketplace (uniquement pour les thèmes marketplace) :**
`{{marketplace_products}}` `{{marketplace_sellers}}` `{{marketplace_search}}` `{{marketplace_categories}}`

L'IA peut changer la présentation, mais pas le contrat de données.

Exemple : un produit peut être présenté en grand titre, petit titre, texte vertical, texte superposé… mais c'est toujours `{{products}}` (ou `{{featured_products}}`) qui rend les produits.

---

## 21. ACTIONS FONCTIONNELLES

Les actions suivantes sont **connectées nativement** aux fonctions Zifek (pas de balise, pas de simulation) :

`add_to_cart` · `update_cart` · `remove_item` · `checkout` · `login` · `register` · `forgot_password` · `whatsapp` · `send_contact_message` · `back_to_store`

Ces actions sont portées par les balises de blocs et les pages natives (`{{products}}`, `{{contact_form}}`, pages panier/connexion/compte). **Ne jamais les simuler uniquement avec du design.**

---

## 22. RESPONSIVE

Tous les thèmes doivent fonctionner correctement sur : smartphone, tablette, ordinateur, grands écrans.

Le Theme Builder doit générer une **composition mobile spécifique** (et non simplement réduire la version desktop). La navbar mobile peut devenir menu hamburger, bottom navigation ou navigation compacte. Les fonctions doivent rester accessibles.

---

## 23. DONNÉES VIDES

Le moteur Zifek gère automatiquement les données absentes :

* Pas de produit phare → la balise ne rend rien.
* Pas de témoignages → section masquée.
* Pas de blog → pas de bloc vide.
* Pas d'équipe → pas de grille vide.
* Pas de WhatsApp → bouton masqué.
* Pas d'image → comportement prévu par Zifek.

> Ne code jamais d'état vide manuellement : les balises de blocs gèrent chargement / vide / erreur.

---

## 24. MULTI-TENANT

Le thème doit toujours afficher les données du commerçant correspondant au **domaine actuellement consulté**. Exemple : `festore.zifek.fr` charge automatiquement le nom, le logo, les produits, les catégories, le blog et l'équipe de ce commerçant.

Le moteur Zifek s'en charge via les balises — **aucune logique de domaine à écrire dans le thème**.

---

## 25. RÉCAPITULATIF DES PAGES OBLIGATOIRES

Ces 4 pages de structure **doivent** exister, sinon le site est cassé :

| Page | Rôle |
|---|---|
| `head` | `<title>`, `<meta>`, SEO, Google Fonts, `<link rel="stylesheet" href="/style.css">` |
| `header` | En-tête : logo `{{site_logo}}` + navigation |
| `navmenu` | Menu de navigation détaillé |
| `footer` | Pied de page : `{{site_name}}` `{{site_description}}` `{{site_phone}}` `{{site_email}}` `{{site_address}}` `{{year}}` |

---

## 26. LISTE DES PAGES À GÉNÉRER

- home : Page d'accueil
- head : Head
- header : Header
- navmenu : Nav Menu
- footer : Footer
- produits : Boutique / Produits
- detailsproduit : Détail Produit
- panier : Page Panier
- connexion : Page Connexion
- creationcompte : Création Compte
- mon-compte : Mon Compte
- contact : Page Contact
- apropos : Page À propos
- blog : Page Blog
- detailsblog : Détail Blog
- equipe : Page Équipe
- faq : Page FAQ
- gallery : Page Galerie
- politique : Politique de confidentialité
- conditionsdutilisation : Conditions générales
- retours : Page Retours