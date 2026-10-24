import { useEffect } from 'react';
import { useTenant } from '@/hooks/useTenant';

// ─────────────────────────────────────────────────────────────
// Partages sociaux du site d'un commerce.
//
// Le site d'un marchand est servi par la même application que Zifek : sans
// cette synchronisation, un lien partagé (WhatsApp, Facebook, X…) affichait
// le titre et la description de la PLATEFORME au lieu de ceux du commerce.
//
// Ce composant réécrit, dès que le commerce est résolu :
//   • <title> et la meta description ;
//   • les balises Open Graph (titre, description, image, URL, type) ;
//   • les balises Twitter.
// Sur le site principal Zifek, tout est restauré à l'identique.
// ─────────────────────────────────────────────────────────────

type MetaAttr = 'name' | 'property';

interface SavedMeta {
  attr: MetaAttr;
  key: string;
  content: string | null;
}

const savedRef: { current: SavedMeta[] | null } = { current: null };

function saveOriginalMeta(): void {
  if (savedRef.current || typeof document === 'undefined') return;
  const list: SavedMeta[] = [];
  document.head.querySelectorAll('meta[name], meta[property]').forEach((el) => {
    const attr: MetaAttr = el.hasAttribute('name') ? 'name' : 'property';
    const key = el.getAttribute(attr) || '';
    if (!key) return;
    list.push({ attr, key, content: el.getAttribute('content') });
  });
  savedRef.current = list;
}

function setMeta(attr: MetaAttr, key: string, content: string): void {
  if (!content) return;
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMeta(attr: MetaAttr, key: string): void {
  document.head.querySelectorAll(`meta[${attr}="${key}"]`).forEach((el) => el.remove());
}

function setCanonical(href: string): void {
  let link = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', href);
}

/** Adresse absolue de l'image du commerce (les chemins relatifs sont ignorés). */
function absoluteImage(url: string): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  return '';
}

export default function TenantSeoHead() {
  const { isTenant, tenant, customDomain, loading } = useTenant();

  useEffect(() => {
    if (loading || typeof document === 'undefined') return;
    saveOriginalMeta();

    if (!isTenant || !tenant) {
      // Retour sur le site principal : on restaure les métadonnées d'origine.
      const saved = savedRef.current || [];
      saved.forEach((m) => {
        if (m.content) setMeta(m.attr, m.key, m.content);
        else removeMeta(m.attr, m.key);
      });
      const originalTitle = document.head.querySelector('title')?.getAttribute('data-original') || '';
      if (originalTitle) document.title = originalTitle;
      return;
    }

    const shopName = tenant.nomcommerce || tenant.name || 'Boutique';
    const place = [tenant.Ville, tenant.Pays].filter(Boolean).join(', ');
    const about = (tenant.aboutus || tenant.description || '').trim();
    const description = (about || `${shopName}${place ? ` — ${place}` : ''}. Découvrez nos produits, services et réservations en ligne.`)
      .replace(/\s+/g, ' ')
      .slice(0, 300);

    const title = `${shopName}${place ? ` — ${place}` : ''}`;
    const canonicalHost = (customDomain || window.location.hostname).replace(/^https?:\/\//, '').replace(/\/+$/, '');
    const url = `https://${canonicalHost}${window.location.pathname}`;
    const image = absoluteImage(tenant.imageaboutus || tenant.image);

    if (!document.head.querySelector('title')?.getAttribute('data-original')) {
      const titleEl = document.head.querySelector('title');
      if (titleEl) titleEl.setAttribute('data-original', titleEl.textContent || '');
    }
    document.title = title;

    setMeta('name', 'description', description);
    setMeta('property', 'og:site_name', shopName);
    setMeta('property', 'og:title', title);
    setMeta('property', 'og:description', description);
    setMeta('property', 'og:type', 'website');
    setMeta('property', 'og:url', url);
    if (image) setMeta('property', 'og:image', image);
    setMeta('name', 'twitter:card', image ? 'summary_large_image' : 'summary');
    setMeta('name', 'twitter:title', title);
    setMeta('name', 'twitter:description', description);
    if (image) setMeta('name', 'twitter:image', image);
    setCanonical(url);

    // Nettoyage : ces balises n'ont aucun sens sur le site d'un commerce.
    removeMeta('name', 'keywords');
    removeMeta('name', 'geo.region');
    removeMeta('name', 'geo.placename');

    // Données structurées : on décrit LE commerce, pas la plateforme.
    const ldId = 'zifek-tenant-ldjson';
    let script = document.getElementById(ldId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = ldId;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: shopName,
      description,
      url,
      ...(image ? { image } : {}),
      ...(tenant.telephone ? { telephone: tenant.telephone } : {}),
      address: {
        '@type': 'PostalAddress',
        ...(tenant.adresse ? { streetAddress: tenant.adresse } : {}),
        ...(tenant.Ville ? { addressLocality: tenant.Ville } : {}),
        ...(tenant.Pays ? { addressCountry: tenant.Pays } : {}),
      },
    });
  }, [isTenant, tenant, customDomain, loading]);

  return null;
}