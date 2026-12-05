import {
  CUSTOM_BLOCK_LAYOUTS,
  CUSTOM_BLOCK_TEXTURES,
  isCustomBlockRenderable,
  normalizeCustomBlock,
  type CustomHomeBlock,
  type HomeBlockConfig,
  customBlockKey,
} from '@/lib/homeBlocks';

// ============================================================
// COMPOSITION OFFICIELLE DES BLOCS PERSONNALISÉS (« custom blocks »)
//
// Source unique de vérité, utilisée par :
//   • la documentation des balises (ThemeTagsDoc + fichier .md) ;
//   • le fichier « code tags » remis aux agents / IA de génération ;
//   • le prompt de génération et de conversion de thème ;
//   • l'import de thème (lecture du manifeste + stockage en base).
//
// Un bloc personnalisé est une SECTION indépendante, pleine largeur,
// composée d'un titre, d'un texte, d'un bouton facultatif, d'une image
// et d'un arrière-plan (texture ou image). Il est rendu par le moteur,
// quel que soit le thème — y compris un thème importé qui ne possède
// pas ces blocs en natif.
// ============================================================

export interface CustomBlockFieldSpec {
  key: string;
  label: string;
  type: string;
  required: boolean;
  allowed?: string[];
  default: string | boolean;
  description: string;
}

/** Champs exacts d'un bloc personnalisé (structure stockée en base). */
export const CUSTOM_BLOCK_FIELDS: CustomBlockFieldSpec[] = [
  {
    key: 'id',
    label: 'Identifiant',
    type: 'string',
    required: true,
    default: 'bloc-<unique>',
    description:
      'Identifiant unique et stable du bloc. Format conseillé : « bloc-slug-court » (lettres minuscules, chiffres et tirets). Sert à cibler le bloc avec {{custom_block id="…"}}.',
  },
  {
    key: 'title',
    label: 'Titre',
    type: 'string',
    required: false,
    default: '',
    description: 'Titre affiché du bloc (h2). 80 caractères maximum recommandés.',
  },
  {
    key: 'description',
    label: 'Description',
    type: 'string',
    required: false,
    default: '',
    description: 'Texte du bloc (600 caractères maximum). Les retours à la ligne sont conservés.',
  },
  {
    key: 'buttonLabel',
    label: 'Libellé du bouton',
    type: 'string',
    required: false,
    default: '',
    description: 'Texte du bouton facultatif. Vide = aucun bouton affiché.',
  },
  {
    key: 'buttonUrl',
    label: 'Destination du bouton',
    type: 'string',
    required: false,
    default: '',
    description:
      'Chemin interne commençant par / (ex. /produits, /contact) ou URL absolue https://… (ouverte dans un nouvel onglet).',
  },
  {
    key: 'image',
    label: 'Image',
    type: 'string (URL)',
    required: false,
    default: '',
    description:
      'URL absolue de l’image d’illustration. Recommandé : 1600×900 px (paysage), formats jpg/webp/png.',
  },
  {
    key: 'backgroundType',
    label: 'Type d’arrière-plan',
    type: 'enum',
    required: true,
    allowed: ['none', 'texture', 'image'],
    default: 'none',
    description: 'none = fond du thème, texture = motif dessiné avec les couleurs du thème, image = photo de fond voilée.',
  },
  {
    key: 'backgroundTexture',
    label: 'Texture',
    type: 'enum',
    required: false,
    allowed: CUSTOM_BLOCK_TEXTURES.map((t) => t.value),
    default: 'dots',
    description: 'Utilisée uniquement si backgroundType = "texture".',
  },
  {
    key: 'backgroundImage',
    label: 'Image d’arrière-plan',
    type: 'string (URL)',
    required: false,
    default: '',
    description: 'Utilisée uniquement si backgroundType = "image". Un voile clair de lisibilité est appliqué automatiquement.',
  },
  {
    key: 'layout',
    label: 'Disposition',
    type: 'enum',
    required: true,
    allowed: CUSTOM_BLOCK_LAYOUTS.map((l) => l.value),
    default: 'left',
    description:
      'left = image à gauche, right = image à droite, center = texte centré puis image pleine largeur, overlay = image en fond avec le texte par-dessus.',
  },
  {
    key: 'enabled',
    label: 'Activé',
    type: 'boolean',
    required: false,
    default: true,
    description: 'false = le bloc n’est pas rendu du tout (aucun espace vide).',
  },
];

/** Composition HTML d’un bloc, telle que produite par le moteur. */
export const CUSTOM_BLOCK_COMPOSITION: { layout: string; label: string; skeleton: string; notes: string }[] = [
  {
    layout: 'left',
    label: 'Image à gauche',
    skeleton: `<section class="custom-block custom-block--split">            <!-- section pleine largeur, padding vertical -->
  <div class="container custom-block__inner">                     <!-- centré, max 1280px -->
    <div class="custom-block__card">                              <!-- fond + bordure + radius 16px -->
      <div class="custom-block__media">                           <!-- 46% de largeur en desktop -->
        <img src="…" alt="TITRE" class="custom-block__image" />
      </div>
      <div class="custom-block__content">                         <!-- min-w-0, flex-1 -->
        <h2 class="custom-block__title">TITRE</h2>
        <p class="custom-block__text">DESCRIPTION</p>
        <a class="custom-block__button" href="URL">LIBELLÉ</a>
      </div>
    </div>
  </div>
</section>`,
    notes: 'Desktop : image à gauche puis texte. Mobile : image au-dessus du texte.',
  },
  {
    layout: 'right',
    label: 'Image à droite',
    skeleton: `<section class="custom-block custom-block--split">
  <div class="container custom-block__inner">
    <div class="custom-block__card custom-block__card--reverse">   <!-- flex-direction: row-reverse -->
      <div class="custom-block__media"><img src="…" alt="TITRE" /></div>
      <div class="custom-block__content">
        <h2 class="custom-block__title">TITRE</h2>
        <p class="custom-block__text">DESCRIPTION</p>
        <a class="custom-block__button" href="URL">LIBELLÉ</a>
      </div>
    </div>
  </div>
</section>`,
    notes: 'Desktop : texte à gauche, image à droite. Mobile : image au-dessus du texte.',
  },
  {
    layout: 'center',
    label: 'Centré',
    skeleton: `<section class="custom-block custom-block--center">
  <div class="container custom-block__inner">
    <div class="custom-block__card custom-block__card--stacked">    <!-- colonne, texte centré -->
      <h2 class="custom-block__title">TITRE</h2>
      <p class="custom-block__text">DESCRIPTION</p>
      <a class="custom-block__button" href="URL">LIBELLÉ</a>
      <div class="custom-block__media custom-block__media--full">   <!-- image pleine largeur sous le texte -->
        <img src="…" alt="TITRE" />
      </div>
    </div>
  </div>
</section>`,
    notes: 'Texte centré (max 2xl), image pleine largeur en dessous. Idéal pour un bandeau d’annonce.',
  },
  {
    layout: 'overlay',
    label: 'Image en fond',
    skeleton: `<section class="custom-block custom-block--overlay">
  <div class="container custom-block__inner">
    <div class="custom-block__hero">                               <!-- radius 16px, overflow hidden -->
      <img src="…" alt="TITRE" class="custom-block__hero-image" /> <!-- object-fit: cover -->
      <div class="custom-block__scrim"></div>                      <!-- voile sombre 60% -->
      <div class="custom-block__hero-content">                     <!-- centré, texte clair -->
        <h2 class="custom-block__title">TITRE</h2>
        <p class="custom-block__text">DESCRIPTION</p>
        <a class="custom-block__button custom-block__button--light" href="URL">LIBELLÉ</a>
      </div>
    </div>
  </div>
</section>`,
    notes:
      'Sans image, la disposition retombe automatiquement sur « centré ». Le texte passe en clair sur le voile sombre.',
  },
];

/** Exemple complet d’un bloc personnalisé (structure en base). */
export const CUSTOM_BLOCK_EXAMPLE: CustomHomeBlock = {
  id: 'bloc-ouverture-atelier',
  title: 'Notre atelier vous ouvre ses portes',
  description:
    'Venez découvrir nos matières, rencontrer l’équipe et repartir avec une pièce unique façonnée sur place.',
  buttonLabel: 'Prendre rendez-vous',
  buttonUrl: '/contact',
  image:
    'https://readdy.ai/api/search-image?query=warm%20artisan%20workshop%20interior%20with%20natural%20light%20and%20neutral%20tones%2C%20editorial%20photography&width=1600&height=900&seq=custom-block-example&orientation=landscape',
  backgroundType: 'texture',
  backgroundTexture: 'paper',
  backgroundImage: '',
  layout: 'left',
  enabled: true,
};

/** Déclaration d’exemple dans theme-manifest.json. */
export const CUSTOM_BLOCKS_MANIFEST_EXAMPLE = {
  manifestVersion: '1.0.0',
  theme: {
    name: 'Atelier',
    description: 'Thème artisanal chaleureux',
    version: '1.0',
  },
  customBlocks: [CUSTOM_BLOCK_EXAMPLE],
};

/**
 * Lecture tolérante des blocs personnalisés déclarés par un thème
 * (manifeste `customBlocks` ou fichier `custom-blocks.json`).
 * Les blocs vides (ni titre, ni texte, ni image) sont ignorés.
 */
export function parseManifestCustomBlocks(raw: unknown): CustomHomeBlock[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: CustomHomeBlock[] = [];
  raw.forEach((item, index) => {
    const block = normalizeCustomBlock(item, index);
    let id = block.id.trim() || `bloc-theme-${index + 1}`;
    // Garantit l'unicité des identifiants dans un même manifeste.
    if (seen.has(id)) id = `${id}-${index + 1}`;
    seen.add(id);
    const candidate: CustomHomeBlock = {
      ...block,
      id,
      title: block.title.slice(0, 120),
      description: block.description.slice(0, 600),
      enabled: block.enabled !== false,
    };
    if (!isCustomBlockRenderable(candidate)) return;
    result.push(candidate);
  });
  return result;
}

/**
 * Ajoute les clés `custom:<id>` des blocs importés à la fin de la liste
 * des blocs d'accueil, sans toucher aux blocs déjà présents.
 */
export function appendCustomBlockKeys(
  blocks: HomeBlockConfig[],
  customBlocks: CustomHomeBlock[],
): HomeBlockConfig[] {
  const existing = new Set(blocks.map((b) => b.key));
  const appended = customBlocks
    .filter((b) => b.enabled)
    .map((b) => b.id)
    .filter((id) => !existing.has(customBlockKey(id)))
    .map((id) => ({ key: customBlockKey(id), enabled: true }));
  return [...blocks, ...appended];
}

/** Fusionne deux listes de blocs personnalisés (déduplication par identifiant). */
export function mergeCustomBlocks(
  current: CustomHomeBlock[],
  incoming: CustomHomeBlock[],
): CustomHomeBlock[] {
  const map = new Map(current.map((b) => [b.id, b]));
  incoming.forEach((block) => {
    if (!map.has(block.id)) map.set(block.id, block);
  });
  return Array.from(map.values());
}

/** Markdown de composition, injecté dans la documentation des balises. */
export function buildCustomBlocksMarkdown(): string {
  const lines: string[] = [];
  lines.push('### Composition exacte d’un bloc personnalisé');
  lines.push('');
  lines.push('Un bloc personnalisé est une **section autonome et pleine largeur**. Il contient obligatoirement');
  lines.push('un identifiant, puis facultativement : un titre, une description, un bouton, une image et un');
  lines.push('arrière-plan (texture ou image). Le tout est enveloppé dans sa propre section : il ne faut donc');
  lines.push('**jamais** l’entourer d’une autre `<section>` avec padding.');
  lines.push('');
  lines.push('| Champ | Type | Obligatoire | Valeurs / défaut | Rôle |');
  lines.push('|---|---|---|---|---|');
  CUSTOM_BLOCK_FIELDS.forEach((f) => {
    const values = f.allowed ? f.allowed.map((v) => `\`${v}\``).join(' · ') : String(f.default);
    lines.push(`| \`${f.key}\` | ${f.type} | ${f.required ? 'oui' : 'non'} | ${values} | ${f.description} |`);
  });
  lines.push('');
  lines.push('#### Structure HTML produite par le moteur');
  lines.push('');
  CUSTOM_BLOCK_COMPOSITION.forEach((c) => {
    lines.push(`**${c.label}** (\`layout: "${c.layout}"\`)`);
    lines.push('');
    lines.push('```html');
    lines.push(c.skeleton);
    lines.push('```');
    lines.push('');
    lines.push(`_${c.notes}_`);
    lines.push('');
  });
  lines.push('#### Exemple de bloc complet (JSON)');
  lines.push('');
  lines.push('```json');
  lines.push(JSON.stringify(CUSTOM_BLOCK_EXAMPLE, null, 2));
  lines.push('```');
  lines.push('');
  lines.push('#### Déclaration dans `theme-manifest.json`');
  lines.push('');
  lines.push('Un thème peut livrer ses propres blocs personnalisés : ils sont insérés en base à l’import');
  lines.push('et deviennent modifiables par le marchand dans **Dashboard → Blocs de la page d’accueil**.');
  lines.push('');
  lines.push('```json');
  lines.push(JSON.stringify(CUSTOM_BLOCKS_MANIFEST_EXAMPLE, null, 2));
  lines.push('```');
  lines.push('');
  lines.push('#### Règles de composition pour la génération de thème');
  lines.push('');
  lines.push('1. La page `home` **doit** contenir `{{custom_blocks}}` (tous les blocs) ou plusieurs `{{custom_block id="…"}}` placés entre deux sections natives.');
  lines.push('2. Ne jamais placer ces balises dans `head`, `header`, `navmenu` ou `footer`.');
  lines.push('3. Prévoir dans le CSS le style de la section : plein largeur, padding vertical généreux, carte interne arrondie (16 px), alternance de fonds avec les sections voisines.');
  lines.push('4. Le CSS doit rester lisible avec n’importe quelle combinaison : sans image, sans bouton, avec texture, avec image de fond.');
  lines.push('5. Les couleurs du bloc proviennent des jetons du thème (`background`, `foreground`, `primary`, `accent`) — aucune couleur figée.');
  lines.push('6. Sur mobile, la disposition image/texte passe systématiquement en colonne.');
  lines.push('');
  return lines.join('\n');
}