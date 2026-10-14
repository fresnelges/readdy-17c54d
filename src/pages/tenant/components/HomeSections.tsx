import { Link } from 'react-router-dom';
import { servicesGridClass } from '@/lib/homeBlocks';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';

// ─────────────────────────────────────────────────────────────
// Sections réutilisables de la page d'accueil publique (type Services).
// Chaque section est purement présentationnelle : les données sont
// fournies par la page d'accueil, qui décide aussi de l'ordre des blocs.
// ─────────────────────────────────────────────────────────────

export interface ServiceRow {
  id: number;
  titre: string;
  description: string | null;
  product_image: string | null;
  prix: number | null;
  prix_promo: number | null;
  tags: string | null;
}

export interface ProjectRow {
  id: number;
  titre: string;
  description: string | null;
  product_image: string | null;
  prix: number | null;
  tags: string | null;
  ville: string | null;
  pays: string | null;
}

export interface PersonRow {
  id: number;
  titre: string;
  description: string | null;
  detailssup: string | null;
  product_image: string | null;
  tags: string | null;
  ville?: string | null;
  pays?: string | null;
}

export function coverImage(productImage: string | null | undefined): string {
  if (!productImage) return '';
  return (
    productImage
      .split('|')
      .filter(Boolean)
      .filter((url) => {
        const lower = url.toLowerCase();
        return !(lower.endsWith('.mp4') || lower.endsWith('.webm') || lower.endsWith('.mov'));
      })[0] || ''
  );
}

const PLACEHOLDER =
  'https://readdy.ai/api/search-image?query=Clean%20minimal%20warm%20neutral%20gradient%20background%20with%20soft%20lighting%20and%20subtle%20geometric%20shapes%2C%20editorial%20style%2C%20calm%20elegant%20composition&width=800&height=600&seq=home-section-placeholder&orientation=landscape';

// ── En-tête de section avec lien « Voir plus » ──────────────────
export function SectionHeading({
  icon,
  title,
  linkTo,
  linkLabel = 'Voir plus',
}: {
  icon: string;
  title: string;
  linkTo?: string;
  linkLabel?: string;
}) {
  return (
    <div className="flex items-center justify-between mb-6">
      <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 flex items-center">
        <i className={`${icon} mr-2 text-primary-500`}></i>
        {title}
      </h2>
      {linkTo && (
        <Link
          to={linkTo}
          className="text-sm text-primary-600 hover:text-primary-700 font-medium cursor-pointer no-underline whitespace-nowrap"
        >
          {linkLabel} <i className="ri-arrow-right-line ml-1"></i>
        </Link>
      )}
    </div>
  );
}

// ── Carte service ───────────────────────────────────────────────
function ServiceCard({ service, monaie }: { service: ServiceRow; monaie: string }) {
  const img = coverImage(service.product_image);
  const { display, original } = useDisplayCurrency(monaie);
  const price = Number(service.prix || 0);
  const promo = service.prix_promo != null ? Number(service.prix_promo) : null;
  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden hover:border-background-300/60 transition-all duration-200 flex flex-col">
      <Link to={`/service/${service.id}`} className="block h-44 bg-background-100 overflow-hidden no-underline">
        <img
          src={img || PLACEHOLDER}
          alt={service.titre}
          className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
          onError={(e) => { (e.target as HTMLImageElement).src = PLACEHOLDER; }}
        />
      </Link>
      <div className="p-4 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-2 mb-1.5">
          <Link to={`/service/${service.id}`} className="no-underline">
            <h3 className="text-sm font-semibold text-foreground-900 line-clamp-2 hover:text-primary-600 transition-colors">
              {service.titre}
            </h3>
          </Link>
          <div className="text-right flex-shrink-0">
            {promo != null ? (
              <>
                <span className="text-sm font-bold text-primary-600 block">{display(promo)}</span>
                <span className="text-xs text-foreground-400 line-through">{display(price)}</span>
              </>
            ) : (
              <>
                <span className="text-sm font-bold text-primary-600">{display(price)}</span>
                {original(price) && (
                  <span className="block text-[10px] text-foreground-400">{original(price)}</span>
                )}
              </>
            )}
          </div>
        </div>
        <p className="text-xs text-foreground-500 mb-2 line-clamp-2">{service.description}</p>
        {service.tags && (
          <div className="flex items-center gap-1 flex-wrap mb-2">
            {service.tags.split(',').slice(0, 3).map((tag) => (
              <span key={tag} className="px-2 py-0.5 bg-secondary-50 text-secondary-700 rounded-full text-xs">
                {tag.trim()}
              </span>
            ))}
          </div>
        )}
        <Link
          to={`/service/${service.id}`}
          className="mt-auto flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-medium bg-background-100 text-foreground-700 hover:bg-background-200/70 transition-colors no-underline whitespace-nowrap"
        >
          <i className="ri-eye-line"></i>
          Voir le service
        </Link>
      </div>
    </div>
  );
}

export function ServicesGrid({
  services,
  monaie,
  badge,
  columns = 3,
}: {
  services: ServiceRow[];
  monaie: string;
  badge?: string;
  columns?: number;
}) {
  return (
    <div className={servicesGridClass(columns)}>
      {services.map((s) => (
        <div key={s.id} className="relative">
          {badge && (
            <span className="absolute top-2 left-2 z-10 px-2 py-0.5 bg-accent-500 text-background-50 rounded-full text-xs font-semibold flex items-center gap-1">
              <i className="ri-star-fill text-[10px]"></i>
              {badge}
            </span>
          )}
          <ServiceCard service={s} monaie={monaie} />
        </div>
      ))}
    </div>
  );
}

// ── Portfolio ───────────────────────────────────────────────────
export function PortfolioGrid({ items, monaie }: { items: ProjectRow[]; monaie: string }) {
  const { display } = useDisplayCurrency(monaie);
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      {items.map((item) => (
        <Link
          key={item.id}
          to={`/portfolio?item=${item.id}`}
          className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden hover:border-background-300/60 transition-all duration-200 cursor-pointer no-underline block"
        >
          <div className="h-44 bg-background-100 overflow-hidden">
            <img
              src={coverImage(item.product_image) || PLACEHOLDER}
              alt={item.titre}
              className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
              onError={(e) => { (e.target as HTMLImageElement).src = PLACEHOLDER; }}
            />
          </div>
          <div className="p-4">
            <div className="flex items-start justify-between gap-2 mb-2">
              <h3 className="text-sm font-semibold text-foreground-900">{item.titre}</h3>
              {Number(item.prix || 0) > 0 && (
                <span className="text-sm font-bold text-primary-600 whitespace-nowrap flex-shrink-0">
                  {display(Number(item.prix))}
                </span>
              )}
            </div>
            <p className="text-xs text-foreground-500 mb-2 line-clamp-2">{item.description}</p>
            {item.tags && (
              <div className="flex items-center gap-1 flex-wrap mb-2">
                {item.tags.split(',').slice(0, 3).map((tag) => (
                  <span key={tag} className="px-2 py-0.5 bg-secondary-50 text-secondary-700 rounded-full text-xs">
                    {tag.trim()}
                  </span>
                ))}
              </div>
            )}
            <div className="pt-2 border-t border-background-200/70 flex items-center justify-between gap-2">
              <span className="text-xs text-foreground-400">
                <i className="ri-map-pin-line mr-1"></i>
                {item.ville && item.pays ? `${item.ville}, ${item.pays}` : item.ville || item.pays || 'Non spécifié'}
              </span>
              <span className="text-xs font-medium text-primary-600 whitespace-nowrap">
                Voir <i className="ri-arrow-right-line"></i>
              </span>
            </div>
          </div>
        </Link>
      ))}
    </div>
  );
}

// ── Témoignages ─────────────────────────────────────────────────
export function TestimonialsGrid({ items }: { items: PersonRow[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      {items.map((t) => (
        <div
          key={t.id}
          className="bg-background-50 border border-background-200/70 rounded-lg p-5 hover:border-background-300/60 transition-all duration-200"
        >
          <div className="flex items-center gap-3 mb-4">
            <div className="w-11 h-11 rounded-full bg-background-100 overflow-hidden flex-shrink-0">
              <img
                src={coverImage(t.product_image) || PLACEHOLDER}
                alt={t.titre}
                className="w-full h-full object-cover"
                onError={(e) => { (e.target as HTMLImageElement).src = PLACEHOLDER; }}
              />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-semibold text-foreground-900 truncate">{t.titre}</h4>
              {t.tags && <p className="text-xs text-foreground-500 truncate">{t.tags}</p>}
            </div>
          </div>
          <div className="relative">
            <i className="ri-double-quotes-l text-2xl text-accent-200 absolute -top-1 -left-0.5 leading-none"></i>
            <p className="text-sm text-foreground-600 leading-relaxed pl-6 line-clamp-4">{t.description}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── À propos / présentation ──────────────────────────────
export function AboutSection({ title, content }: { title?: string; content: string }) {
  return (
    <section className="py-10 md:py-16">
      <div className="w-full px-4 md:px-6 max-w-3xl mx-auto">
        <div className="bg-background-50 border border-background-200/70 rounded-2xl p-8 md:p-10 text-center">
          <div className="w-12 h-12 rounded-full bg-accent-50 flex items-center justify-center mx-auto mb-4">
            <i className="ri-file-text-line text-xl text-accent-600"></i>
          </div>
          {title && (
            <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 mb-4">{title}</h2>
          )}
          <p className="text-sm md:text-base text-foreground-600 leading-relaxed whitespace-pre-line">{content}</p>
        </div>
      </div>
    </section>
  );
}

// ── Équipe ──────────────────────────────────────────────────────
export function TeamGrid({ members }: { members: PersonRow[] }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
      {members.map((m) => (
        <div
          key={m.id}
          className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden hover:border-background-300/60 transition-all duration-200 text-center"
        >
          <div className="h-44 bg-background-100 overflow-hidden">
            <img
              src={coverImage(m.product_image) || PLACEHOLDER}
              alt={m.titre}
              className="w-full h-full object-cover"
              onError={(e) => { (e.target as HTMLImageElement).src = PLACEHOLDER; }}
            />
          </div>
          <div className="p-4">
            <h3 className="text-sm font-semibold text-foreground-900 mb-1">{m.titre}</h3>
            {m.description && <p className="text-xs font-medium text-primary-600 mb-2">{m.description}</p>}
            {m.tags && (
              <div className="flex items-center justify-center gap-1 flex-wrap">
                {m.tags.split(',').slice(0, 3).map((tag) => (
                  <span key={tag} className="px-2 py-0.5 bg-secondary-50 text-secondary-700 rounded-full text-xs">
                    {tag.trim()}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Partenaires ─────────────────────────────────────────────────
export function PartnersGrid({ partners }: { partners: PersonRow[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      {partners.map((p) => (
        <div
          key={p.id}
          className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden hover:border-background-300/60 transition-all duration-200 flex items-center gap-4 p-4"
        >
          <div className="w-16 h-16 rounded-lg bg-background-100 overflow-hidden flex-shrink-0">
            <img
              src={coverImage(p.product_image) || PLACEHOLDER}
              alt={p.titre}
              className="w-full h-full object-cover"
              onError={(e) => { (e.target as HTMLImageElement).src = PLACEHOLDER; }}
            />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground-900 mb-0.5 truncate">{p.titre}</h3>
            <p className="text-xs text-foreground-500 line-clamp-2">{p.description}</p>
          </div>
        </div>
      ))}
    </div>
  );
}