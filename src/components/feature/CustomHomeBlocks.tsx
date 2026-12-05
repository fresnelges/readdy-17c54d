import type { CSSProperties } from 'react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import { useHomeConfig } from '@/hooks/useHomeConfig';
import { supabase } from '@/lib/supabase';
import { parseManifestCustomBlocks } from '@/lib/customBlockSpec';
import {
  isCustomBlockRenderable,
  isCustomBlockKey,
  customBlockIdFromKey,
  orderedEnabledBlocks,
  type CustomHomeBlock,
  type CustomBlockTexture,
} from '@/lib/homeBlocks';

// ─────────────────────────────────────────────────────────────
// Blocs personnalisés de la page d'accueil.
// Chaque bloc possède : un titre, un texte, un bouton facultatif,
// une image et un arrière-plan (texture ou image).
// Rendus sur TOUTES les pages d'accueil (y compris les thèmes importés
// qui ne disposent pas de ces blocs en natif).
// ─────────────────────────────────────────────────────────────

/** Texture décorative construite uniquement avec les couleurs du thème. */
function textureStyle(texture: CustomBlockTexture): CSSProperties {
  const line = 'oklch(var(--foreground-950) / 0.07)';
  const soft = 'oklch(var(--foreground-950) / 0.035)';
  switch (texture) {
    case 'grid':
      return {
        backgroundImage: `linear-gradient(${line} 1px, transparent 1px), linear-gradient(90deg, ${line} 1px, transparent 1px)`,
        backgroundSize: '28px 28px, 28px 28px',
      };
    case 'diagonal':
      return {
        backgroundImage: `repeating-linear-gradient(45deg, ${line} 0, ${line} 1px, transparent 1px, transparent 12px)`,
      };
    case 'paper':
      return {
        backgroundImage: `radial-gradient(${soft} 1px, transparent 1px), radial-gradient(${soft} 1px, transparent 1px)`,
        backgroundSize: '18px 18px, 18px 18px',
        backgroundPosition: '0 0, 9px 9px',
      };
    case 'bands':
      return {
        backgroundImage: `repeating-linear-gradient(90deg, ${line} 0, ${line} 14px, transparent 14px, transparent 28px)`,
      };
    case 'dots':
    default:
      return {
        backgroundImage: `radial-gradient(${line} 1.5px, transparent 1.5px)`,
        backgroundSize: '16px 16px',
      };
  }
}

function isExternal(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

function BlockButton({ label, href, light }: { label: string; href: string; light?: boolean }) {
  const className = light
    ? 'inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-background-50 text-foreground-950 text-sm font-semibold whitespace-nowrap no-underline hover:bg-background-100 transition-colors cursor-pointer'
    : 'inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap no-underline hover:bg-primary-600 transition-colors cursor-pointer';

  if (isExternal(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
        {label}
        <i className="ri-arrow-right-up-line"></i>
      </a>
    );
  }
  return (
    <Link to={href} className={className}>
      {label}
      <i className="ri-arrow-right-line"></i>
    </Link>
  );
}

/** Rendu d'un bloc personnalisé unique. */
export function CustomHomeBlockView({ block }: { block: CustomHomeBlock }) {
  const hasTitle = block.title.trim() !== '';
  const hasDescription = block.description.trim() !== '';
  const hasButton = block.buttonLabel.trim() !== '';
  const hasImage = block.image.trim() !== '';
  if (!isCustomBlockRenderable(block)) return null;

  const isOverlay = block.layout === 'overlay' && hasImage;
  const isCenter = block.layout === 'center' || block.layout === 'overlay';
  const hasBackground = block.backgroundType === 'image' && block.backgroundImage.trim() !== '';

  const backgroundLayer = hasBackground ? (
    <>
      <div
        className="absolute inset-0 bg-cover bg-center"
        style={{ backgroundImage: `url(${block.backgroundImage})` }}
        aria-hidden="true"
      ></div>
      <div className="absolute inset-0 bg-background-50/88" aria-hidden="true"></div>
    </>
  ) : block.backgroundType === 'texture' ? (
    <div className="absolute inset-0" style={textureStyle(block.backgroundTexture)} aria-hidden="true"></div>
  ) : (
    <div className="absolute inset-0 bg-background-100/60" aria-hidden="true"></div>
  );

  const textBlock = (
    <div className={`min-w-0 ${isCenter ? 'text-center max-w-2xl mx-auto' : ''} ${isOverlay ? 'text-background-50' : ''}`}>
      {hasTitle && (
        <h2
          className={`text-xl md:text-3xl font-bold font-heading leading-tight ${
            isOverlay ? 'text-background-50 drop-shadow' : 'text-foreground-950'
          }`}
        >
          {block.title}
        </h2>
      )}
      {hasDescription && (
        <p
          className={`text-sm md:text-base leading-relaxed whitespace-pre-line ${hasTitle ? 'mt-3' : ''} ${
            isOverlay ? 'text-background-50/90' : 'text-foreground-600'
          }`}
        >
          {block.description}
        </p>
      )}
      {hasButton && (
        <div className={`${hasTitle || hasDescription ? 'mt-5' : ''} flex ${isCenter ? 'justify-center' : 'justify-start'}`}>
          <BlockButton label={block.buttonLabel} href={block.buttonUrl} light={isOverlay} />
        </div>
      )}
    </div>
  );

  if (isOverlay) {
    return (
      <section className="w-full px-4 md:px-6 py-9 md:py-12">
        <div className="max-w-7xl mx-auto">
          <div className="relative overflow-hidden rounded-2xl">
            <img
              src={block.image}
              alt={block.title || 'Illustration'}
              title={block.title || 'Illustration'}
              className="w-full h-56 md:h-80 object-cover object-top"
            />
            <div className="absolute inset-0 bg-foreground-950/60" aria-hidden="true"></div>
            <div className="absolute inset-0 flex items-center justify-center p-6 md:p-10">
              {textBlock}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="w-full px-4 md:px-6 py-9 md:py-12">
      <div className="max-w-7xl mx-auto">
        <div className="relative overflow-hidden rounded-2xl border border-background-200/70 bg-background-50">
          {backgroundLayer}
          <div className="relative p-5 md:p-8">
            {isCenter ? (
              <div className="flex flex-col gap-5">
                {textBlock}
                {hasImage && (
                  <div className="w-full h-48 md:h-72 rounded-xl overflow-hidden bg-background-100">
                    <img
                      src={block.image}
                      alt={block.title || 'Illustration'}
                      title={block.title || 'Illustration'}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div
                className={`flex flex-col gap-5 md:gap-8 md:items-center ${
                  block.layout === 'right' ? 'md:flex-row-reverse' : 'md:flex-row'
                }`}
              >
                {hasImage && (
                  <div className="w-full md:w-[46%] h-44 md:h-64 rounded-xl overflow-hidden bg-background-100 flex-shrink-0">
                    <img
                      src={block.image}
                      alt={block.title || 'Illustration'}
                      title={block.title || 'Illustration'}
                      className="w-full h-full object-cover object-top"
                    />
                  </div>
                )}
                <div className="flex-1 min-w-0">{textBlock}</div>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

/**
 * Affiche les blocs personnalisés activés. Utilisé sur les pages d'accueil
 * basées sur un thème (où les blocs natifs n'existent pas forcément).
 * `only` permet de ne rendre que certaines clés (ex. sur une page donnée).
 */
export default function CustomHomeBlocksRenderer({ only }: { only?: string[] }) {
  const { tenant, isTenant } = useTenant();
  const merchantId = isTenant && tenant ? Number(tenant.id) : null;
  const { config } = useHomeConfig(merchantId);

  // Un thème (généré ou importé) peut livrer ses propres blocs personnalisés.
  // Ils servent de repli tant que le marchand n'a configuré aucun bloc.
  const activeThemeId = isTenant && tenant?.theme ? Number(tenant.theme.idtheme) : 0;
  const [themeBlocks, setThemeBlocks] = useState<CustomHomeBlock[]>([]);

  useEffect(() => {
    if (!activeThemeId || config.customBlocks.length > 0) {
      setThemeBlocks([]);
      return undefined;
    }
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase
          .from('sitewebtheme')
          .select('custom_blocks')
          .eq('id', activeThemeId)
          .maybeSingle();
        if (!cancelled) {
          setThemeBlocks(parseManifestCustomBlocks((data as { custom_blocks?: unknown } | null)?.custom_blocks));
        }
      } catch {
        if (!cancelled) setThemeBlocks([]);
      }
    })();
    return () => { cancelled = true; };
  }, [activeThemeId, config.customBlocks.length]);

  const sourceBlocks = config.customBlocks.length > 0 ? config.customBlocks : themeBlocks;
  const blocks = sourceBlocks.filter((b) => b.enabled && isCustomBlockRenderable(b));
  const selected = only && only.length > 0
    ? blocks.filter((b) => only.includes(b.id))
    : config.blocks
        .filter((b) => isCustomBlockKey(b.key) && b.enabled)
        .map((b) => blocks.find((c) => c.id === customBlockIdFromKey(b.key)))
        .filter((b): b is CustomHomeBlock => Boolean(b))

  const finalList = selected.length > 0 ? selected : blocks;
  if (finalList.length === 0) return null;

  return (
    <div className="w-full">
      {finalList.map((block) => (
        <CustomHomeBlockView key={block.id} block={block} />
      ))}
    </div>
  );
}

/** Liste ordonnée des blocs personnalisés à rendre sur une page (hors thème). */
export function resolveCustomBlock(key: string, customBlocks: CustomHomeBlock[]): CustomHomeBlock | undefined {
  const id = customBlockIdFromKey(key);
  return customBlocks.find((b) => b.id === id);
}

export { orderedEnabledBlocks };