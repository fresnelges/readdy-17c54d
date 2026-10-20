import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/hooks/useTenant';
import { getProductImage } from '@/lib/productMedia';
import { getStoreCapabilities } from '@/lib/accountType';
import { getMainSiteUrl } from '@/lib/domain';

// ─────────────────────────────────────────────────────────────
// /mylinks — page « lien en bio » de chaque commerce.
// Un seul lien à partager sur les réseaux sociaux : profil du
// commerçant, liens rapides, produits, services et annonces, plus
// un bouton direct vers le site de la boutique.
// ─────────────────────────────────────────────────────────────

interface ProductRow {
  id: number;
  name: string;
  description: string | null;
  price: number | null;
  currency: string | null;
  discount_enabled: boolean | null;
  discount_price: number | null;
  media: unknown;
}

interface ServiceRow {
  id: number;
  titre: string;
  description: string | null;
  prix: number | null;
  prix_promo: number | null;
  product_image: string | null;
  ville: string | null;
  typeservice: string | number | null;
}

interface AnnonceRow {
  id: number;
  titre: string;
  description: string | null;
  prix: number | null;
  image: string | null;
  ville: string | null;
  type: string | null;
  disponible: boolean | null;
}

function formatPrice(value: number | null | undefined, currency: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} ${currency}`;
}

function firstSentence(text: string | null | undefined, max = 110): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max).trimEnd()}…`;
}

type FeaturedKind = '' | 'product' | 'service' | 'annonce';

interface MyLinksButton {
  label: string;
  url: string;
  icon?: string;
}

interface MyLinksRow {
  cover_url: string | null;
  headline: string | null;
  featured_kind: string | null;
  featured_id: number | null;
  buttons: unknown;
}

interface Featured {
  kind: Exclude<FeaturedKind, ''>;
  id: number;
  title: string;
  description: string | null;
  price: number | null;
  currency: string;
  image: string | null;
  href: string;
}

export default function MyLinksPage() {
  const { tenant, theme } = useTenant();
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [services, setServices] = useState<ServiceRow[]>([]);
  const [annonces, setAnnonces] = useState<AnnonceRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [headline, setHeadline] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [buttons, setButtons] = useState<MyLinksButton[]>([]);
  const [featured, setFeatured] = useState<Featured | null>(null);

  const caps = getStoreCapabilities(tenant?.type);
  const currency = tenant?.monaie || 'MAD';

  useEffect(() => {
    if (!tenant) return;
    let active = true;

    (async () => {
      setLoading(true);
      try {
        // Personnalisation choisie par le commerçant (fond, accroche, offre, boutons).
        const cfgRes = await supabase
          .from('merchant_mylinks')
          .select('cover_url, headline, featured_kind, featured_id, buttons')
          .eq('merchant_id', tenant.id)
          .maybeSingle();
        const cfg = (cfgRes.data || null) as MyLinksRow | null;
        if (active && cfg) {
          setCoverUrl(String(cfg.cover_url || ''));
          setHeadline(String(cfg.headline || ''));
          setButtons(
            Array.isArray(cfg.buttons)
              ? (cfg.buttons as MyLinksButton[]).filter((b) => b && String(b.label || '').trim() && String(b.url || '').trim())
              : [],
          );
        }

        const [prodRes, servRes, annRes] = await Promise.all([
          supabase
            .from('product_items')
            .select('id, name, description, price, currency, discount_enabled, discount_price, media')
            .eq('idcommerce', tenant.id)
            .neq('status', 'draft')
            .order('created_at', { ascending: false })
            .limit(8),
          supabase
            .from('nospartenairesservices')
            .select('id, titre, description, prix, prix_promo, product_image, ville, typeservice')
            .or(`owner.eq.${tenant.id},idcommerce.eq.${tenant.id}`)
            .order('id', { ascending: false })
            .limit(8),
          supabase
            .from('annonce')
            .select('id, titre, description, prix, image, ville, type, disponible')
            .eq('idvendeur', tenant.id)
            .order('id', { ascending: false })
            .limit(8),
        ]);
        if (!active) return;
        setProducts((prodRes.data || []) as ProductRow[]);
        setServices((servRes.data || []) as ServiceRow[]);
        setAnnonces((annRes.data || []) as AnnonceRow[]);

        // Offre mise en avant (chargée séparément pour ne pas dépendre des listes).
        const kind = String(cfg?.featured_kind || '') as FeaturedKind;
        const fid = Number(cfg?.featured_id) || 0;
        if (kind && fid > 0) {
          if (kind === 'product') {
            const { data } = await supabase
              .from('product_items')
              .select('id, name, description, price, currency, discount_enabled, discount_price, media')
              .eq('id', fid)
              .maybeSingle();
            const p = data as ProductRow | null;
            if (active && p) {
              setFeatured({
                kind: 'product',
                id: p.id,
                title: p.name,
                description: p.description,
                price: p.discount_enabled && p.discount_price != null ? p.discount_price : p.price,
                currency: p.currency || currency,
                image: getProductImage(p.media),
                href: `/product/${p.id}`,
              });
            }
          } else if (kind === 'service') {
            const { data } = await supabase
              .from('nospartenairesservices')
              .select('id, titre, description, prix, prix_promo, product_image')
              .eq('id', fid)
              .maybeSingle();
            const s = data as ServiceRow | null;
            if (active && s) {
              setFeatured({
                kind: 'service',
                id: s.id,
                title: s.titre,
                description: s.description,
                price: s.prix_promo != null && Number(s.prix_promo) > 0 ? s.prix_promo : s.prix,
                currency,
                image: s.product_image,
                href: `/service/${s.id}`,
              });
            }
          } else if (kind === 'annonce') {
            const { data } = await supabase
              .from('annonce')
              .select('id, titre, description, prix, image')
              .eq('id', fid)
              .maybeSingle();
            const a = data as AnnonceRow | null;
            if (active && a) {
              setFeatured({
                kind: 'annonce',
                id: a.id,
                title: a.titre,
                description: a.description,
                price: a.prix,
                currency,
                image: a.image,
                href: `/annonce/${a.id}`,
              });
            }
          }
        }
      } catch {
        if (active) {
          setProducts([]);
          setServices([]);
          setAnnonces([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => { active = false; };
  }, [tenant]);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}`;
  }, []);

  const socials = useMemo(() => {
    if (!tenant) return [];
    return [
      { label: 'Facebook', icon: 'ri-facebook-circle-fill', url: tenant.lienfacebook },
      { label: 'Instagram', icon: 'ri-instagram-line', url: tenant.lieninstagram },
      { label: 'TikTok', icon: 'ri-tiktok-fill', url: tenant.lientiktok },
      { label: 'X', icon: 'ri-twitter-x-fill', url: tenant.lientwitter },
      { label: 'LinkedIn', icon: 'ri-linkedin-box-fill', url: tenant.lienlinkedin },
      { label: 'YouTube', icon: 'ri-youtube-fill', url: tenant.lienyoutube },
    ].filter((s) => String(s.url || '').trim() !== '');
  }, [tenant]);

  if (!tenant) return null;

  const displayName = tenant.nomcommerce || tenant.name || tenant.user_name;
  const initial = (displayName || 'Z').trim().charAt(0).toUpperCase();
  const cover = coverUrl || tenant.imageaboutus || '';
  const whatsappNumber = String(tenant.telephone || '').replace(/[^0-9]/g, '');
  const shareText = encodeURIComponent(`${displayName} sur Zifek`);
  const encodedShareUrl = encodeURIComponent(shareUrl);

  const copyLink = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: displayName, url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      /* partage annulé ou non supporté */
    }
  };

  return (
    <div className="w-full bg-background-50 min-h-[60vh]">
      <div className="w-full max-w-3xl mx-auto px-4 md:px-6 py-8 md:py-12">

        {/* ── Profil ── */}
        <div className="rounded-lg border border-background-200/70 overflow-hidden bg-background-50">
          <div className="relative h-36 md:h-44 w-full overflow-hidden">
            {cover ? (
              <img
                src={cover}
                alt={`Bannière ${displayName}`}
                title={`${displayName} — ${theme?.navTitle || displayName}`}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-primary-100 via-background-100 to-accent-100"></div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent"></div>
          </div>

          <div className="px-5 md:px-6 pb-5">
            <div className="-mt-10 flex items-end justify-between gap-3">
              <div className="w-20 h-20 md:w-24 md:h-24 rounded-full overflow-hidden border-4 border-background-50 bg-background-100 flex items-center justify-center flex-shrink-0">
                {tenant.image ? (
                  <img
                    src={tenant.image}
                    alt={`Logo ${displayName}`}
                    title={displayName}
                    className="w-full h-full object-contain p-1"
                  />
                ) : (
                  <span className="text-2xl md:text-3xl font-bold text-primary-600 font-heading">{initial}</span>
                )}
              </div>
              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodedShareUrl}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Partager sur Facebook"
                  aria-label="Partager sur Facebook"
                  className="w-9 h-9 rounded-full bg-background-50 border border-background-200/70 text-foreground-600 hover:bg-background-100 hover:text-primary-700 transition-colors flex items-center justify-center no-underline"
                >
                  <i className="ri-facebook-circle-fill text-base"></i>
                </a>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(`${displayName} — ${shareUrl}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Partager sur WhatsApp"
                  aria-label="Partager sur WhatsApp"
                  className="w-9 h-9 rounded-full bg-background-50 border border-background-200/70 text-foreground-600 hover:bg-background-100 hover:text-accent-700 transition-colors flex items-center justify-center no-underline"
                >
                  <i className="ri-whatsapp-line text-base"></i>
                </a>
                <button
                  type="button"
                  onClick={copyLink}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-background-50 border border-background-200/70 text-xs font-medium text-foreground-700 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <i className={copied ? 'ri-check-line text-primary-600' : 'ri-share-forward-line'}></i>
                  {copied ? 'Lien copié !' : 'Partager'}
                </button>
              </div>
            </div>

            <div className="mt-3">
              <h1 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">{displayName}</h1>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-foreground-500">
                {tenant.Ville && (
                  <span className="flex items-center gap-1">
                    <i className="ri-map-pin-line"></i>{tenant.Ville}
                  </span>
                )}
                {tenant.type && (
                  <span className="flex items-center gap-1">
                    <i className="ri-store-2-line"></i>{tenant.type}
                  </span>
                )}
                {tenant.user_name && (
                  <span className="flex items-center gap-1">
                    <i className="ri-at-line"></i>{tenant.user_name}
                  </span>
                )}
              </div>
              {headline && (
                <p className="text-sm font-medium text-primary-700 mt-2 leading-snug">{headline}</p>
              )}
              {tenant.description && (
                <p className="text-sm text-foreground-600 mt-2.5 leading-relaxed">{tenant.description}</p>
              )}
            </div>
          </div>
        </div>

        {/* ── Offre mise en avant ── */}
        {featured && (
          <div className="mt-4 rounded-lg border border-primary-200/70 overflow-hidden bg-background-50">
            <div className="px-4 pt-3 pb-1 flex items-center gap-1.5">
              <i className="ri-flashlight-line text-primary-600 text-sm"></i>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-700">Offre à la une</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 p-3 pt-2">
              <div className="w-full sm:w-32 h-32 rounded-md overflow-hidden bg-background-100 flex items-center justify-center flex-shrink-0">
                {featured.image ? (
                  <img
                    src={featured.image}
                    alt={featured.title}
                    title={`${featured.title} — ${displayName}`}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <i className="ri-image-line text-2xl text-foreground-300"></i>
                )}
              </div>
              <div className="min-w-0 flex-1 flex flex-col">
                <h2 className="text-base font-semibold text-foreground-950">{featured.title}</h2>
                <p className="text-xs text-foreground-500 mt-1 line-clamp-2">{firstSentence(featured.description, 120)}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-primary-700">{formatPrice(featured.price, featured.currency)}</span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900">
                    {featured.kind === 'product' ? 'Produit' : featured.kind === 'service' ? 'Service' : 'Annonce'}
                  </span>
                </div>
                <Link
                  to={featured.href}
                  className="mt-auto pt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-background-50 bg-primary-500 hover:bg-primary-600 transition-colors no-underline rounded-full px-3.5 py-2 w-fit whitespace-nowrap"
                >
                  Voir l&apos;offre
                  <i className="ri-arrow-right-line"></i>
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* ── Liens rapides ── */}
        <div className="mt-4 space-y-2.5">
          <Link
            to="/"
            className="flex items-center gap-3 px-4 py-3.5 rounded-lg bg-primary-500 text-background-50 hover:bg-primary-600 transition-colors no-underline"
          >
            <span className="w-9 h-9 rounded-full bg-background-50/20 flex items-center justify-center flex-shrink-0">
              <i className="ri-global-line text-lg"></i>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">Visiter le site de la boutique</span>
              <span className="block text-[11px] text-background-50/80">Le site complet, catalogue et réservation en ligne</span>
            </span>
            <i className="ri-arrow-right-up-line text-base flex-shrink-0"></i>
          </Link>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {caps.products && (
              <Link
                to="/produits"
                className="flex items-center gap-3 px-4 py-3 rounded-lg bg-background-50 border border-background-200/70 hover:border-primary-300 transition-colors no-underline"
              >
                <span className="w-9 h-9 rounded-full bg-secondary-100 text-secondary-700 flex items-center justify-center flex-shrink-0">
                  <i className="ri-shopping-bag-3-line"></i>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground-900">Nos produits</span>
                  <span className="block text-[11px] text-foreground-500">Parcourir le catalogue</span>
                </span>
                <i className="ri-arrow-right-s-line text-foreground-400"></i>
              </Link>
            )}
            {caps.services && (
              <Link
                to="/services"
                className="flex items-center gap-3 px-4 py-3 rounded-lg bg-background-50 border border-background-200/70 hover:border-primary-300 transition-colors no-underline"
              >
                <span className="w-9 h-9 rounded-full bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
                  <i className="ri-service-line"></i>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground-900">Nos services</span>
                  <span className="block text-[11px] text-foreground-500">Prestations et tarifs</span>
                </span>
                <i className="ri-arrow-right-s-line text-foreground-400"></i>
              </Link>
            )}
            <Link
              to="/annonces"
              className="flex items-center gap-3 px-4 py-3 rounded-lg bg-background-50 border border-background-200/70 hover:border-primary-300 transition-colors no-underline"
            >
              <span className="w-9 h-9 rounded-full bg-background-200/70 text-foreground-700 flex items-center justify-center flex-shrink-0">
                <i className="ri-megaphone-line"></i>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-foreground-900">Annonces</span>
                <span className="block text-[11px] text-foreground-500">Les dernières publications</span>
              </span>
              <i className="ri-arrow-right-s-line text-foreground-400"></i>
            </Link>
            {caps.services && (
              <Link
                to="/booking"
                className="flex items-center gap-3 px-4 py-3 rounded-lg bg-background-50 border border-background-200/70 hover:border-primary-300 transition-colors no-underline"
              >
                <span className="w-9 h-9 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
                  <i className="ri-calendar-check-line"></i>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground-900">Réserver un rendez-vous</span>
                  <span className="block text-[11px] text-foreground-500">Disponibilités en direct</span>
                </span>
                <i className="ri-arrow-right-s-line text-foreground-400"></i>
              </Link>
            )}
            {whatsappNumber && (
              <a
                href={`https://wa.me/${whatsappNumber}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 px-4 py-3 rounded-lg bg-background-50 border border-background-200/70 hover:border-primary-300 transition-colors no-underline"
              >
                <span className="w-9 h-9 rounded-full bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
                  <i className="ri-whatsapp-line"></i>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-foreground-900">WhatsApp</span>
                  <span className="block text-[11px] text-foreground-500">Écrire directement</span>
                </span>
                <i className="ri-arrow-right-up-line text-foreground-400"></i>
              </a>
            )}
          </div>
        </div>

        {/* ── Boutons libres du commerçant ── */}
        {buttons.length > 0 && (
          <div className="mt-2.5 space-y-2.5">
            {buttons.map((b, i) => (
              <a
                key={i}
                href={/^https?:\/\//i.test(b.url) ? b.url : `https://${b.url}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 px-4 py-3 rounded-lg bg-accent-50 border border-accent-100 hover:bg-accent-100 transition-colors no-underline"
              >
                <span className="w-9 h-9 rounded-full bg-accent-500 text-background-50 flex items-center justify-center flex-shrink-0">
                  <i className={`${b.icon || 'ri-link'} text-base`}></i>
                </span>
                <span className="min-w-0 flex-1 text-sm font-medium text-foreground-900 truncate">{b.label}</span>
                <i className="ri-arrow-right-up-line text-foreground-400 flex-shrink-0"></i>
              </a>
            ))}
          </div>
        )}

        {/* ── Réseaux sociaux ── */}
        {socials.length > 0 && (
          <div className="mt-5">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-foreground-400 mb-2">Suivez-nous</h2>
            <div className="flex flex-wrap items-center gap-2">
              {socials.map((s) => (
                <a
                  key={s.label}
                  href={s.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={s.label}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-50 border border-background-200/70 text-xs font-medium text-foreground-700 hover:border-primary-300 hover:text-primary-700 transition-colors no-underline"
                >
                  <i className={`${s.icon} text-sm`}></i>
                  {s.label}
                </a>
              ))}
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-12">
            <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
          </div>
        ) : (
          <>
            {/* ── Produits ── */}
            {products.length > 0 && (
              <section className="mt-7">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
                    <i className="ri-shopping-bag-3-line text-secondary-600"></i>
                    Produits
                  </h2>
                  <Link to="/produits" className="text-xs text-primary-700 hover:text-primary-600 no-underline whitespace-nowrap">
                    Tout voir
                  </Link>
                </div>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {products.map((p) => {
                    const image = getProductImage(p.media);
                    const price = p.discount_enabled && p.discount_price != null ? p.discount_price : p.price;
                    return (
                      <Link
                        key={p.id}
                        to={`/product/${p.id}`}
                        className="group rounded-lg border border-background-200/70 overflow-hidden bg-background-50 hover:border-primary-300 transition-colors no-underline"
                      >
                        <div className="w-full h-28 md:h-32 bg-background-100 overflow-hidden">
                          {image ? (
                            <img
                              src={image}
                              alt={p.name}
                              title={`${p.name} — ${displayName}`}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <i className="ri-image-line text-xl text-foreground-300"></i>
                            </div>
                          )}
                        </div>
                        <div className="p-2.5">
                          <div className="text-xs font-medium text-foreground-900 truncate">{p.name}</div>
                          <div className="text-[11px] font-semibold text-primary-700 mt-0.5">
                            {formatPrice(price, p.currency || currency)}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ── Services ── */}
            {services.length > 0 && (
              <section className="mt-7">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
                    <i className="ri-service-line text-accent-600"></i>
                    Services
                  </h2>
                  <Link to="/services" className="text-xs text-primary-700 hover:text-primary-600 no-underline whitespace-nowrap">
                    Tout voir
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {services.map((s) => (
                    <Link
                      key={s.id}
                      to={`/service/${s.id}`}
                      className="flex items-center gap-3 p-2.5 rounded-lg border border-background-200/70 bg-background-50 hover:border-primary-300 transition-colors no-underline"
                    >
                      <div className="w-14 h-14 rounded-md bg-background-100 overflow-hidden flex items-center justify-center flex-shrink-0">
                        {s.product_image ? (
                          <img
                            src={s.product_image}
                            alt={s.titre}
                            title={`${s.titre} — ${displayName}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <i className="ri-service-line text-lg text-foreground-300"></i>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-foreground-900 truncate">{s.titre}</div>
                        <div className="text-[11px] text-foreground-500 truncate">{firstSentence(s.description, 90)}</div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs font-semibold text-accent-700">
                            {formatPrice(s.prix_promo != null && Number(s.prix_promo) > 0 ? s.prix_promo : s.prix, currency)}
                          </span>
                          {s.ville && (
                            <span className="text-[10px] text-foreground-400 flex items-center gap-0.5">
                              <i className="ri-map-pin-line"></i>{s.ville}
                            </span>
                          )}
                        </div>
                      </div>
                      <i className="ri-arrow-right-s-line text-foreground-400 flex-shrink-0"></i>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* ── Annonces ── */}
            {annonces.length > 0 && (
              <section className="mt-7">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
                    <i className="ri-megaphone-line text-primary-600"></i>
                    Annonces
                  </h2>
                  <Link to="/annonces" className="text-xs text-primary-700 hover:text-primary-600 no-underline whitespace-nowrap">
                    Tout voir
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {annonces.map((a) => (
                    <Link
                      key={a.id}
                      to={`/annonce/${a.id}`}
                      className="flex items-center gap-3 p-2.5 rounded-lg border border-background-200/70 bg-background-50 hover:border-primary-300 transition-colors no-underline"
                    >
                      <div className="w-14 h-14 rounded-md bg-background-100 overflow-hidden flex items-center justify-center flex-shrink-0">
                        {a.image ? (
                          <img
                            src={a.image}
                            alt={a.titre}
                            title={`${a.titre} — ${displayName}`}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <i className="ri-megaphone-line text-lg text-foreground-300"></i>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium text-foreground-900 truncate">{a.titre}</div>
                        <div className="text-[11px] text-foreground-500 truncate">{firstSentence(a.description, 90)}</div>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs font-semibold text-primary-700">{formatPrice(a.prix, currency)}</span>
                          {a.ville && (
                            <span className="text-[10px] text-foreground-400 flex items-center gap-0.5">
                              <i className="ri-map-pin-line"></i>{a.ville}
                            </span>
                          )}
                          {a.disponible === false && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-background-200/70 text-foreground-500">
                              Indisponible
                            </span>
                          )}
                        </div>
                      </div>
                      <i className="ri-arrow-right-s-line text-foreground-400 flex-shrink-0"></i>
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {products.length === 0 && services.length === 0 && annonces.length === 0 && (
              <div className="mt-8 rounded-lg border border-background-200/70 bg-background-50 px-4 py-8 text-center">
                <div className="w-12 h-12 rounded-full bg-background-100 flex items-center justify-center mx-auto mb-2">
                  <i className="ri-store-2-line text-xl text-foreground-400"></i>
                </div>
                <p className="text-sm text-foreground-600">Aucune publication pour le moment.</p>
                <p className="text-xs text-foreground-400 mt-1">Visitez le site pour découvrir la boutique.</p>
              </div>
            )}
          </>
        )}

        {/* ── Pied ── */}
        <div className="mt-10 pt-5 border-t border-background-200/70 flex flex-col sm:flex-row items-center justify-between gap-2">
          <p className="text-[11px] text-foreground-400">
            {displayName} · {tenant.Ville || 'Zifek'}
          </p>
          <a
            href={getMainSiteUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] text-foreground-500 hover:text-primary-700 no-underline flex items-center gap-1"
          >
            Propulsé par <span className="font-semibold">Zifek</span>
            <i className="ri-arrow-right-up-line"></i>
          </a>
        </div>
      </div>
    </div>
  );
}