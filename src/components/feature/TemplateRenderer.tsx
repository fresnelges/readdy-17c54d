import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useTenant } from '@/hooks/useTenant';
import { htmlToText, resolveStoreName } from '@/lib/display';
import ProductsTag from '@/components/feature/template-tags/ProductsTag';
import ServicesTag from '@/components/feature/template-tags/ServicesTag';
import BlogPostsTag from '@/components/feature/template-tags/BlogPostsTag';
import PartnersTag from '@/components/feature/template-tags/PartnersTag';
import TeamTag from '@/components/feature/template-tags/TeamTag';
import PortfolioTag from '@/components/feature/template-tags/PortfolioTag';
import ContactFormTag from '@/components/feature/template-tags/ContactFormTag';
import BookingFormTag from '@/components/feature/template-tags/BookingFormTag';
import TestimonialsTag from '@/components/feature/template-tags/TestimonialsTag';
import StatsTag from '@/components/feature/template-tags/StatsTag';
import MarketplaceProductsTag from '@/components/feature/template-tags/MarketplaceProductsTag';
import MarketplaceSellersTag from '@/components/feature/template-tags/MarketplaceSellersTag';
import MarketplaceSearchTag from '@/components/feature/template-tags/MarketplaceSearchTag';
import MarketplaceCategoriesTag from '@/components/feature/template-tags/MarketplaceCategoriesTag';
import FeaturedProductsTag from '@/components/feature/template-tags/FeaturedProductsTag';
import FaqTag from '@/components/feature/template-tags/FaqTag';
import GalleryTag from '@/components/feature/template-tags/GalleryTag';
import HebergementsTag from '@/components/feature/template-tags/HebergementsTag';
import HeroBannersTag from '@/components/feature/template-tags/HeroBannersTag';

// ── Moteur de rendu des pages de thème ──────────────────────────────
// Le HTML du thème est injecté d'un seul bloc (donc les sections, grilles
// et conteneurs restent CORRECTEMENT imbriqués), et chaque balise {{bloc}}
// est remplacée par un emplacement vide dans lequel on monte le vrai
// composant React correspondant (via un portail, pour préserver le contexte :
// routeur, panier, tenant…).

const TAG_REGEX = /\{\{\s*([\w-]+)((?:\s+[\w-]+="[^"]*")*)\s*\}\}/g;

interface BlockRef {
  name: string;
  attrs: Record<string, string>;
}

interface BuiltHtml {
  html: string;
  blocks: BlockRef[];
}

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([\w-]+)="([^"]*)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    attrs[m[1]] = m[2];
  }
  return attrs;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

interface TagContext {
  storeName: string;
  storeDesc: string;
  storeLogo: string;
  storePhone: string;
  storeEmail: string;
  storeAddress: string;
  storeAbout: string;
  storeUrl: string;
  currentYear: number;
}

/** Valeur HTML d'une balise simple (ou null si ce n'est pas une balise simple). */
function simpleTagValue(name: string, ctx: TagContext): string | null {
  switch (name) {
    case 'site_name': return escapeHtml(ctx.storeName);
    case 'site_description': return escapeHtml(ctx.storeDesc);
    case 'site_phone': return escapeHtml(ctx.storePhone);
    case 'site_email': return escapeHtml(ctx.storeEmail);
    case 'site_address': return escapeHtml(ctx.storeAddress);
    case 'site_about': return escapeHtml(ctx.storeAbout);
    case 'site_url': return escapeHtml(ctx.storeUrl);
    case 'year': return String(ctx.currentYear);
    case 'site_logo':
      return ctx.storeLogo
        ? `<img src="${escapeHtml(ctx.storeLogo)}" alt="${escapeHtml(ctx.storeName)}" />`
        : escapeHtml(ctx.storeName);
    default:
      return null;
  }
}

function buildHtml(content: string, ctx: TagContext): BuiltHtml {
  const blocks: BlockRef[] = [];
  const html = content.replace(TAG_REGEX, (_full, name: string, rawAttrs: string) => {
    const simple = simpleTagValue(name, ctx);
    if (simple !== null) return simple;
    const idx = blocks.length;
    blocks.push({ name, attrs: parseAttrs(rawAttrs || '') });
    return `<div class="zf-block" data-zf-block="${idx}"></div>`;
  });
  return { html, blocks };
}

function parseLimit(value: string | undefined, fallback?: number): number | undefined {
  if (value === undefined) return fallback;
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? fallback : n;
}

function renderBlock(block: BlockRef, key: string): ReactNode {
  const { name, attrs } = block;
  switch (name) {
    case 'products':
      return <ProductsTag key={key} limit={parseLimit(attrs.limit)} />;
    case 'services':
      return <ServicesTag key={key} />;
    case 'blog_posts':
      return <BlogPostsTag key={key} />;
    case 'partners':
      return <PartnersTag key={key} />;
    case 'team':
      return <TeamTag key={key} />;
    case 'portfolio':
      return <PortfolioTag key={key} />;
    case 'contact_form':
      return <ContactFormTag key={key} />;
    case 'booking_form':
      return <BookingFormTag key={key} />;
    case 'testimonials':
      return <TestimonialsTag key={key} />;
    case 'stats':
      return <StatsTag key={key} />;
    case 'marketplace_products':
      return <MarketplaceProductsTag key={key} limit={parseLimit(attrs.limit)} />;
    case 'marketplace_sellers':
      return <MarketplaceSellersTag key={key} limit={parseLimit(attrs.limit)} />;
    case 'marketplace_search':
      return <MarketplaceSearchTag key={key} placeholder={attrs.placeholder} />;
    case 'marketplace_categories':
      return <MarketplaceCategoriesTag key={key} />;
    case 'featured_products':
      return <FeaturedProductsTag key={key} limit={parseLimit(attrs.limit, 6) ?? 6} />;
    case 'faq':
      return <FaqTag key={key} />;
    case 'gallery':
      return <GalleryTag key={key} limit={parseLimit(attrs.limit)} />;
    case 'hebergements':
      return <HebergementsTag key={key} limit={parseLimit(attrs.limit)} />;
    case 'hero_banners':
      return (
        <HeroBannersTag
          key={key}
          limit={parseLimit(attrs.limit)}
          index={parseLimit(attrs.index)}
          banner={parseLimit(attrs.banner)}
        />
      );
    default:
      return null;
  }
}

interface TemplateRendererProps {
  content: string;
}

export default function TemplateRenderer({ content }: TemplateRendererProps) {
  const { tenant, theme } = useTenant();
  const containerRef = useRef<HTMLDivElement>(null);
  const [mounts, setMounts] = useState<{ idx: number; node: Element }[]>([]);

  const built = useMemo<BuiltHtml>(() => {
    const ctx: TagContext = {
      storeName: resolveStoreName(tenant, theme),
      storeDesc: htmlToText(tenant?.description || tenant?.aboutus),
      storeLogo: theme?.navImage || tenant?.image || '',
      storePhone: tenant?.telephone || '',
      storeEmail: tenant?.email || '',
      storeAddress: [tenant?.adresse, tenant?.Quartier, tenant?.Ville, tenant?.Pays].filter(Boolean).join(', '),
      storeAbout: htmlToText(tenant?.aboutus) || htmlToText(tenant?.description),
      storeUrl: typeof window !== 'undefined' ? window.location.origin : '',
      currentYear: new Date().getFullYear(),
    };
    return buildHtml(content || '', ctx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content, tenant, theme]);

  // Après injection du HTML, on repère les emplacements de blocs et on y
  // monte les composants React correspondants.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) {
      setMounts([]);
      return;
    }
    const nodes = Array.from(el.querySelectorAll('[data-zf-block]'));
    setMounts(
      nodes.map((node) => ({ idx: Number((node as HTMLElement).dataset.zfBlock), node })),
    );
  }, [built.html]);

  return (
    <>
      <div ref={containerRef} dangerouslySetInnerHTML={{ __html: built.html }} />
      {mounts.map(({ idx, node }) => {
        const block = built.blocks[idx];
        if (!block) return null;
        return createPortal(renderBlock(block, `zf-${built.html.length}-${idx}`), node, `${built.html.length}-${idx}`);
      })}
    </>
  );
}