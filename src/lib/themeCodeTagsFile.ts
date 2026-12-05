import { THEME_TAGS, type ThemeTagDef } from '@/lib/themeTags';
import { PAGE_DEFS } from '@/lib/themePageDefs';
import { CUSTOM_BLOCKS_MANIFEST_EXAMPLE, buildCustomBlocksMarkdown } from '@/lib/customBlockSpec';

// ============================================================
// Fichier « CODE TAGS » : spécification complète et autonome à
// confier à un agent de développement pour produire un thème Zifek
// entier (structure du ZIP + catalogue exhaustif des balises).
//
// Source unique de vérité : THEME_TAGS + PAGE_DEFS. Aucun contenu
// n'est écrit à la main ici, tout est généré depuis les catalogues.
// ============================================================

export const CODE_TAGS_FILE_NAME = 'ZIFEK_THEME_CODE_TAGS.md';

const CATEGORY_TITLES: { category: ThemeTagDef['category']; title: string; intro: string }[] = [
  {
    category: 'simple',
    title: 'Balises simples (remplacement de texte ou d’image)',
    intro: 'Remplacées directement par une valeur du commerce. Utilisables partout : titres, paragraphes, attributs alt, balises meta.',
  },
  {
    category: 'block',
    title: 'Balises de blocs (composants complets)',
    intro: 'Remplacées par un composant entier rendu par le moteur : grille, liste, formulaire, galerie… Le bloc gère lui-même le chargement, l’état vide et les erreurs.',
  },
  {
    category: 'marketplace',
    title: 'Balises Marketplace',
    intro: 'Composants propres aux thèmes de place de marché : annonces multi-vendeurs, vendeurs, recherche.',
  },
];

const PAGE_TAG_HINTS: Record<string, string> = {
  home: '{{site_name}}, {{site_description}}, {{hero_banners}}, {{custom_blocks}}, {{products limit="6"}}, {{services}}, {{stats}}, {{testimonials}}, {{contact_form}}',
  head: '{{site_name}}, {{site_description}}, {{site_url}}',
  header: '{{site_logo}}, {{site_name}}, {{account_button}}, {{cart_button}}',
  navmenu: '{{account_button}}, {{cart_button}} + liens statiques',
  footer: '{{site_logo}}, {{site_name}}, {{site_description}}, {{site_phone}}, {{site_email}}, {{site_address}}, {{year}}',
  apropos: '{{site_about}}, {{stats}}, {{site_name}}',
  blog: '{{blog_posts}}',
  detailsblog: '{{blog_posts limit="1"}}',
  booking: '{{booking_form}}',
  bookingsuccess: 'Aucune (page de confirmation statique)',
  conditionsdutilisation: 'Aucune (rédaction statique)',
  connexion: 'Aucune (authentification gérée nativement)',
  login: 'Aucune (authentification gérée nativement)',
  creationcompte: 'Aucune (authentification gérée nativement)',
  contact: '{{contact_form}}, {{site_phone}}, {{site_email}}, {{site_address}}, {{site_name}}',
  detailsform: '{{default_form}}',
  detailsproduit: '{{products limit="1"}}, {{featured_products limit="4"}}',
  detailsproduits: '{{products}}, {{categories}}',
  detailsservice: '{{services}}',
  equipe: '{{team}}, {{organigramme}}',
  fichierai: 'Aucune (espace fichiers IA natif)',
  panier: 'Aucune (panier natif, {{cart_button}} dans l’en-tête)',
  politique: 'Aucune (rédaction statique)',
  service: '{{services}}, {{stat_services}}',
  produits: '{{products}}, {{categories}}, {{stat_products}}',
  hebergement: '{{hebergement_search}}, {{hebergements}}',
  evenement: '{{events}}',
  project: '{{portfolio}}, {{stat_portfolio}}, {{stat_projects}}',
  recuperation: 'Aucune (récupération de mot de passe native)',
  resetpassword: 'Aucune (réinitialisation native)',
  retours: 'Aucune (rédaction statique)',
  workspacepublic: '{{team}}, {{blog_posts}}',
  marketplace: '{{marketplace_search}}, {{marketplace_categories}}, {{featured_products}}, {{marketplace_products}}',
  'marketplace-seller': '{{marketplace_sellers limit="1"}}, {{marketplace_products}}',
  'marketplace-customer': 'Aucune (tableau de bord natif)',
  faq: '{{faq}}',
  gallery: '{{gallery}}, {{portfolio}}',
};

/** Table balise → attributs lisibles. */
function attributesOf(tag: ThemeTagDef): string {
  const attrs: string[] = [];
  if (tag.supportsLimit) attrs.push('limit="N"');
  (tag.extraAttrs || []).forEach((a) => {
    if (a === 'placeholder') attrs.push('placeholder="…"');
    else if (a === 'suffix') attrs.push('suffix="+"');
    else if (a === 'label') attrs.push('label="Produits"');
    else if (a === 'index') attrs.push('index="1"');
    else if (a === 'banner') attrs.push('banner="12"');
    else attrs.push(a);
  });
  return attrs.length > 0 ? attrs.join(', ') : '—';
}

/** Exemple d’appel avec attributs pour une balise. */
function usageWithAttrs(tag: ThemeTagDef): string {
  if (!tag.supportsLimit && !(tag.extraAttrs || []).length) return tag.usage;
  const inner = tag.usage.replace(/^\{\{/, '').replace(/\}\}$/, '').trim();
  const name = inner.split(/\s+/)[0];
  const attrs: string[] = [];
  if (tag.supportsLimit) attrs.push('limit="6"');
  (tag.extraAttrs || []).forEach((a) => {
    if (a === 'placeholder') attrs.push('placeholder="Rechercher…"');
    else if (a === 'suffix') attrs.push('suffix="+"');
    else if (a === 'label') attrs.push('label="Produits"');
    else if (a === 'index') attrs.push('index="1"');
    else if (a === 'banner') attrs.push('banner="12"');
  });
  return `{{${name}${attrs.length ? ` ${attrs.join(' ')}` : ''}}}`;
}

/** Contenu machine-readable pour les agents qui préfèrent le JSON. */
function buildTagCatalogJson(): string {
  const catalog = THEME_TAGS.map((t) => ({
    name: t.name,
    category: t.category,
    usage: t.usage,
    example: usageWithAttrs(t),
    description: t.description,
    attributes: {
      limit: !!t.supportsLimit,
      others: t.extraAttrs || [],
    },
  }));
  return JSON.stringify(catalog, null, 2);
}

/** Construit le fichier complet (markdown). */
export function buildThemeCodeTagsFile(): string {
  const lines: string[] = [];

  lines.push('# ZIFEK — FICHIER « CODE TAGS » D’UN THÈME');
  lines.push('');
  lines.push('Ce document est une **spécification autonome**. Donne-le tel quel à un agent de développement');
  lines.push('(humain ou IA) : il contient tout le contrat technique pour produire un thème Zifek complet,');
  lines.push('importable dans le Theme Builder sans modification.');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 1. Mission ────────────────────────────────────────────────
  lines.push('## 1. MISSION DE L’AGENT');
  lines.push('');
  lines.push('Produire un **thème Zifek** livrable sous forme d’une archive ZIP contenant :');
  lines.push('');
  lines.push('- une feuille de style `style.css` (design complet, responsive) ;');
  lines.push('- un dossier `pages/` avec **un fichier HTML par page** (`pages/home.html`, `pages/head.html`…) ;');
  lines.push('- un fichier `theme-manifest.json` (métadonnées du thème) ;');
  lines.push('- éventuellement un dossier `demo/` (pages de présentation statiques) et `README.md`.');
  lines.push('');
  lines.push('Le thème est ensuite importé via **Superadmin → Thèmes → Importer un thème** (fichier ZIP).');
  lines.push('Le ZIP peut être compressé à la racine ou dans un dossier unique, les deux sont acceptés.');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 2. Fonctionnement du moteur ───────────────────────────────
  lines.push('## 2. COMMENT FONCTIONNE LE MOTEUR');
  lines.push('');
  lines.push('Zifek est multi-boutiques : **un même thème est utilisé par des centaines de commerçants différents**.');
  lines.push('Le moteur (`TemplateRenderer`) prend le HTML d’une page et remplace chaque balise');
  lines.push('`{{...}}` par les données réelles du commerce consulté (nom, logo, produits, services…).');
  lines.push('');
  lines.push('Conséquences directes pour l’agent :');
  lines.push('');
  lines.push('1. **Aucun texte métier en dur.** Pas de « Nos services exceptionnels », pas de « Depuis 1990… ».');
  lines.push('   Tout contenu variable passe par une balise, sinon aucun commerçant ne pourra le personnaliser.');
  lines.push('2. **Aucun JavaScript, aucun `fetch`, aucun appel réseau** dans les pages : le moteur gère la dynamique.');
  lines.push('3. **Les balises sont les seuls points d’insertion de données.** Une balise inventée s’affiche vide.');
  lines.push('4. **Zifek n’utilise pas Liquid / Shopify / Twig.** Voir la section « Interdits ».');
  lines.push('5. Le HTML fourni est un **squelette sémantique** : ce sont les classes CSS qui font le design.');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 3. Structure du ZIP ───────────────────────────────────────
  lines.push('## 3. STRUCTURE EXACTE DU LIVRABLE');
  lines.push('');
  lines.push('```');
  lines.push('mon-theme.zip');
  lines.push('├── style.css                 ← design complet (obligatoire)');
  lines.push('├── pages/');
  lines.push('│   ├── head.html             ← <title>, <meta>, polices, <link rel="stylesheet" href="/style.css">');
  lines.push('│   ├── header.html           ← logo + navigation principale');
  lines.push('│   ├── navmenu.html          ← menu détaillé / mobile');
  lines.push('│   ├── home.html             ← page d’accueil');
  lines.push('│   ├── footer.html           ← pied de page');
  lines.push('│   └── … (une page par clé listée en section 4)');
  lines.push('├── theme-manifest.json       ← métadonnées (voir ci-dessous)');
  lines.push('└── demo/index.html           ← optionnel : vitrine statique');
  lines.push('```');
  lines.push('');
  lines.push('### 3.1 `theme-manifest.json`');
  lines.push('');
  lines.push('```json');
  lines.push(JSON.stringify({
    manifestVersion: '1.0.0',
    theme: {
      name: 'Nom du thème',
      description: 'Description commerciale du thème',
      version: '1.0',
      author: { name: '', email: '', url: '' },
      category: 'Boutique',
      price: '0',
      license: 'MIT',
      keywords: [],
      screenshot: 'assets/screenshot.png',
    },
    pages: PAGE_DEFS.map((p) => p.key),
    assets: { images: [], fonts: [] },
    compatibility: { zifekVersion: '>=3.0.0', templateEngine: '2.0' },
  }, null, 2));
  lines.push('```');
  lines.push('');
  lines.push('⚠️ Le nom du thème doit être **unique** : l’import refuse un nom déjà existant.');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 4. Pages ──────────────────────────────────────────────────
  lines.push('## 4. PAGES DU THÈME');
  lines.push('');
  lines.push('### 4.1 Les 4 pages de structure — OBLIGATOIRES');
  lines.push('');
  lines.push('| Page | Rôle | Sans elle… |');
  lines.push('|---|---|---|');
  lines.push('| `head` | `<title>`, `<meta>` SEO, polices Google, `<link rel="stylesheet" href="/style.css">` | pas de titre, pas de SEO, pas de polices |');
  lines.push('| `header` | en-tête : logo, navigation, bouton compte, bouton panier | le site est amputé en haut |');
  lines.push('| `navmenu` | menu détaillé (mobile, sous-menus) | navigation mobile impossible |');
  lines.push('| `footer` | pied de page : coordonnées, liens légaux, copyright | le site est amputé en bas |');
  lines.push('');
  lines.push('### 4.2 Liste complète des pages acceptées');
  lines.push('');
  lines.push('Le nom du fichier = la clé. Exemple : `pages/home.html`, `pages/detailsproduit.html`.');
  lines.push('');
  lines.push('| Clé (fichier) | Page | Balises recommandées |');
  lines.push('|---|---|---|');
  PAGE_DEFS.forEach((p) => {
    lines.push(`| \`${p.key}\` | ${p.label} | ${PAGE_TAG_HINTS[p.key] || '—'} |`);
  });
  lines.push('');
  lines.push('Une page absente du ZIP est créée vide à l’import : ce n’est pas bloquant, mais le');
  lines.push('thème paraîtra incomplet. **Toutes les pages de la liste ci-dessus doivent être livrées.**');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 5. Catalogue exhaustif ────────────────────────────────────
  lines.push('## 5. CATALOGUE EXHAUSTIF DES BALISES');
  lines.push('');
  lines.push(`Nombre total de balises disponibles : **${THEME_TAGS.length}**.`);
  lines.push('Toute balise absente de ce catalogue s’affiche **vide** sur le site public.');
  lines.push('');
  CATEGORY_TITLES.forEach((group, index) => {
    const tags = THEME_TAGS.filter((t) => t.category === group.category);
    lines.push(`### 5.${index + 1} ${group.title} (${tags.length})`);
    lines.push('');
    lines.push(group.intro);
    lines.push('');
    lines.push('| Balise | Exemple avec attributs | Ce qu’elle affiche | Attributs |');
    lines.push('|---|---|---|---|');
    tags.forEach((t) => {
      lines.push(`| \`${t.name}\` | \`${usageWithAttrs(t)}\` | ${t.description} | ${attributesOf(t)} |`);
    });
    lines.push('');
  });

  lines.push('### 5.4 Détail des attributs');
  lines.push('');
  lines.push('| Attribut | S’applique à | Effet |');
  lines.push('|---|---|---|');
  lines.push('| `limit="N"` | balises de blocs marquées `limit` | limite le nombre d’éléments affichés |');
  lines.push('| `suffix="+"` | `stat_products`, `stat_services`, `stat_projects`, `stat_portfolio` | ajoute un suffixe au chiffre |');
  lines.push('| `label="…"` | `stat_products`, `stat_services`, `stat_projects`, `stat_portfolio` | ajoute un libellé au chiffre |');
  lines.push('| `placeholder="…"` | `marketplace_search` | texte d’aide de la barre de recherche |');
  lines.push('| `index="N"` | `hero_banners` | cible la N-ième bannière |');
  lines.push('| `banner="ID"` | `hero_banners` | cible une bannière précise par son identifiant |');
  lines.push('');
  lines.push('Les balises simples (`{{site_name}}`, `{{site_phone}}`…) n’acceptent aucun attribut.');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 5.5 Blocs personnalisés ───────────────────────────────────
  lines.push('### 5.5 Blocs personnalisés — composition complète');
  lines.push('');
  lines.push('Les blocs personnalisés sont créés par le marchand, mais **un thème peut en livrer** :');
  lines.push('ils sont alors insérés en base à l’import du thème. L’agent doit donc prévoir leur');
  lines.push('emplacement dans la page `home` et leur style CSS.');
  lines.push('');
  lines.push(buildCustomBlocksMarkdown());
  lines.push('');
  lines.push('#### Déclaration machine-readable dans le manifeste');
  lines.push('');
  lines.push('Clé racine facultative `customBlocks` (tableau). Chaque entrée est normalisée à l’import :');
  lines.push('identifiant unique généré si absent, bloc vide ignoré, `enabled` vrai par défaut.');
  lines.push('');
  lines.push('```json');
  lines.push(JSON.stringify(CUSTOM_BLOCKS_MANIFEST_EXAMPLE, null, 2));
  lines.push('```');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 6. Squelettes de référence ────────────────────────────────
  lines.push('## 6. SQUELETTES DE RÉFÉRENCE');
  lines.push('');
  lines.push('### 6.1 `pages/head.html`');
  lines.push('');
  lines.push('```html');
  lines.push('<title>{{site_name}} — {{site_description}}</title>');
  lines.push('<meta charset="UTF-8">');
  lines.push('<meta name="viewport" content="width=device-width, initial-scale=1.0">');
  lines.push('<meta name="description" content="{{site_description}}">');
  lines.push('<meta property="og:title" content="{{site_name}}">');
  lines.push('<meta property="og:description" content="{{site_description}}">');
  lines.push('<meta property="og:type" content="website">');
  lines.push('<link rel="canonical" href="{{site_url}}">');
  lines.push('<link rel="preconnect" href="https://fonts.googleapis.com">');
  lines.push('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>');
  lines.push('<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">');
  lines.push('<link rel="stylesheet" href="/style.css">');
  lines.push('```');
  lines.push('');
  lines.push('Les polices déclarées ici doivent être **celles réellement utilisées** dans `style.css`.');
  lines.push('');
  lines.push('### 6.2 `pages/header.html`');
  lines.push('');
  lines.push('```html');
  lines.push('<header class="site-header">');
  lines.push('  <div class="container">');
  lines.push('    <a href="/" class="logo">{{site_logo}}</a>');
  lines.push('    <nav class="main-nav" aria-label="Navigation principale">');
  lines.push('      <ul class="nav-list">');
  lines.push('        <li><a class="nav-link" href="/">Accueil</a></li>');
  lines.push('        <li><a class="nav-link" href="/produits">Boutique</a></li>');
  lines.push('        <li><a class="nav-link" href="/service">Services</a></li>');
  lines.push('        <li><a class="nav-link" href="/apropos">À propos</a></li>');
  lines.push('        <li><a class="nav-link" href="/contact">Contact</a></li>');
  lines.push('      </ul>');
  lines.push('    </nav>');
  lines.push('    <div class="header-actions">');
  lines.push('      {{account_button}}');
  lines.push('      {{cart_button}}');
  lines.push('      <button class="hamburger" aria-label="Menu"><span></span><span></span><span></span></button>');
  lines.push('    </div>');
  lines.push('  </div>');
  lines.push('</header>');
  lines.push('```');
  lines.push('');
  lines.push('### 6.3 `pages/footer.html`');
  lines.push('');
  lines.push('```html');
  lines.push('<footer class="site-footer">');
  lines.push('  <div class="container">');
  lines.push('    <div class="footer-grid">');
  lines.push('      <div class="footer-col"><h4>{{site_name}}</h4><p>{{site_description}}</p></div>');
  lines.push('      <div class="footer-col"><h4>Liens</h4><ul class="footer-links">');
  lines.push('        <li><a href="/produits">Boutique</a></li>');
  lines.push('        <li><a href="/service">Services</a></li>');
  lines.push('        <li><a href="/contact">Contact</a></li>');
  lines.push('      </ul></div>');
  lines.push('      <div class="footer-col"><h4>Contact</h4><p>{{site_phone}}</p><p>{{site_email}}</p><p>{{site_address}}</p></div>');
  lines.push('      <div class="footer-col"><h4>Légal</h4><ul class="footer-links">');
  lines.push('        <li><a href="/conditionsdutilisation">Conditions</a></li>');
  lines.push('        <li><a href="/politique">Confidentialité</a></li>');
  lines.push('        <li><a href="/retours">Retours</a></li>');
  lines.push('      </ul></div>');
  lines.push('    </div>');
  lines.push('    <div class="footer-bottom"><p>&copy; {{year}} {{site_name}}</p></div>');
  lines.push('  </div>');
  lines.push('</footer>');
  lines.push('```');
  lines.push('');
  lines.push('### 6.4 `pages/home.html` — le contenu vient uniquement des balises');
  lines.push('');
  lines.push('```html');
  lines.push('<section class="hero"><div class="container">');
  lines.push('  <h1>{{site_name}}</h1>');
  lines.push('  <p>{{site_description}}</p>');
  lines.push('  <a class="btn btn-primary" href="/produits">Découvrir la boutique</a>');
  lines.push('</div></section>');
  lines.push('<section class="section"><div class="container">{{featured_products limit="6"}}</div></section>');
  lines.push('<section class="section section-alt"><div class="container">{{services}}</div></section>');
  lines.push('<section class="section"><div class="container">{{stats}}</div></section>');
  lines.push('<section class="section section-alt"><div class="container">{{testimonials}}</div></section>');
  lines.push('<section class="section"><div class="container">{{contact_form}}</div></section>');
  lines.push('```');
  lines.push('');
  lines.push('Seuls les libellés de navigation, de boutons et les titres de pages statiques');
  lines.push('peuvent être écrits en dur. **Jamais de paragraphe métier en dur.**');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 7. Interdits ──────────────────────────────────────────────
  lines.push('## 7. INTERDITS (le rendu serait cassé)');
  lines.push('');
  lines.push('| ❌ Interdit | Pourquoi | ✅ À la place |');
  lines.push('|---|---|---|');
  lines.push('| `{{merchant.name}}` | balise d’un autre moteur | `{{site_name}}` |');
  lines.push('| `{{product.price}}`, `{{cart.item_count}}` | balises pointées non supportées | `{{products}}`, `{{cart_button}}` |');
  lines.push('| `{{#products}}…{{/products}}` | boucles manuelles non supportées | `{{products}}` |');
  lines.push('| `{% if %}` / `{% for %}` / `{{else}}` | syntaxe Liquid non supportée | structure HTML pure |');
  lines.push('| `{{routes.products}}` | résolution de routes non supportée | chemin relatif `/produits` |');
  lines.push('| `<script>`, `fetch()`, `axios` | aucun JS n’est exécuté dans les pages | balises de blocs |');
  lines.push('| Texte métier en dur | non modifiable par le commerçant | balise simple ou bloc |');
  lines.push('| Balise inventée | s’affiche vide | uniquement le catalogue de la section 5 |');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 8. Design ─────────────────────────────────────────────────
  lines.push('## 8. EXIGENCES DE DESIGN (style.css)');
  lines.push('');
  lines.push('Le niveau attendu est celui d’un site premium contemporain, pas d’un template générique.');
  lines.push('');
  lines.push('- **Typographie** : 2 familles Google Fonts (une display pour les titres, une pour le texte).');
  lines.push('  Tailles : titre 40-64 px, corps 15-16 px, libellés 11-12 px, `line-height` 1.6 à 1.7.');
  lines.push('- **Couleurs** : palette affirmée et inhabituelle (terracotta, olive, bordeaux, ambre, vert forêt,');
  lines.push('  charcoal…). Interdiction du bleu et du violet génériques, des dégradés bleu-violet et des gris ternes.');
  lines.push('  Fond de page dans un ton chaud ou très sombre, jamais un blanc pur sur toute la page.');
  lines.push('- **Composants** : bordures fines et translucides plutôt que des ombres lourdes ;');
  lines.push('  rayons 16 px (cartes), 8-10 px (champs), 9999 px (boutons et pastilles).');
  lines.push('- **Boutons** : fond plein pour l’action principale, contour pour l’action secondaire,');
  lines.push('  padding horizontal généreux (12 px 28 px), `white-space: nowrap`.');
  lines.push('- **Espacement** : sections 80-120 px de padding vertical en desktop, 56-64 px en mobile ;');
  lines.push('  largeur de contenu 1200-1280 px ; alternance de fonds pour rythmer la page.');
  lines.push('- **Responsive** : mobile en premier, 3 points de rupture (640 / 1024 / 1280 px) ;');
  lines.push('  grilles 1 → 2 → 3/4 colonnes ; navigation desktop masquée sous 1024 px au profit du menu.');
  lines.push('- **Animations** : transitions 200-300 ms `ease-out` sur tous les éléments interactifs,');
  lines.push('  apparition douce au scroll. Jamais d’animation agressive.');
  lines.push('- **Accessibilité** : contraste 4,5:1 minimum, états de focus visibles, `aria-label` sur les');
  lines.push('  boutons icônes, cibles tactiles d’au moins 44 × 44 px.');
  lines.push('');
  lines.push('`style.css` fait au minimum **300 lignes** organisées par blocs commentés :');
  lines.push('reset, variables, typographie, conteneurs, boutons, en-tête, navigation, hero,');
  lines.push('grilles et cartes, formulaires, pied de page, pages internes, responsive.');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 9. Checklist ──────────────────────────────────────────────
  lines.push('## 9. CHECKLIST DE LIVRAISON');
  lines.push('');
  lines.push('- [ ] `style.css` présent, complet, responsive, sans variable CSS non définie.');
  lines.push('- [ ] Les 4 pages de structure (`head`, `header`, `navmenu`, `footer`) sont livrées et remplies.');
  lines.push('- [ ] Toutes les pages de la section 4.2 ont un fichier `.html`.');
  lines.push('- [ ] Chaque balise utilisée existe dans la section 5 (aucune balise inventée).');
  lines.push('- [ ] Aucun `{{merchant.*}}`, `{{#…}}`, `{% %}` ni balise pointée.');
  lines.push('- [ ] Aucun `<script>`, aucun appel réseau.');
  lines.push('- [ ] Aucun paragraphe métier écrit en dur.');
  lines.push('- [ ] `theme-manifest.json` valide, nom de thème unique.');
  lines.push('- [ ] Le ZIP contient `style.css`, `pages/` et `theme-manifest.json` à la racine du contenu.');
  lines.push('- [ ] La page `home` place `{{custom_blocks}}` entre deux sections natives, hors head/header/navmenu/footer.');
  lines.push('- [ ] Si le thème déclare `customBlocks`, chaque bloc respecte la composition de la section 5.5 (champs + identifiant unique).');
  lines.push('');
  lines.push('---');
  lines.push('');

  // ── 10. JSON ──────────────────────────────────────────────────
  lines.push('## 10. CATALOGUE MACHINE-READABLE (JSON)');
  lines.push('');
  lines.push('Bloc destiné aux agents qui préfèrent lire le catalogue de façon structurée.');
  lines.push('');
  lines.push('```json');
  lines.push(buildTagCatalogJson());
  lines.push('```');
  lines.push('');
  lines.push('---');
  lines.push('');
  lines.push('Document généré automatiquement par le Theme Builder Zifek à partir du catalogue');
  lines.push('officiel des balises. Toute balise non listée ci-dessus est indisponible.');
  lines.push('');

  return lines.join('\n');
}

/** Télécharge le fichier « code tags » complet (.md). */
export function downloadThemeCodeTagsFile(): void {
  const content = buildThemeCodeTagsFile();
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = CODE_TAGS_FILE_NAME;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}