import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/hooks/useTenant';
import { useThemePageTracking } from '@/hooks/useThemePageTracking';
import { normalizeCurrency } from '@/lib/currency';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { parseMediaList } from '@/lib/marketplaceCatalog';

interface PortfolioItem {
  id: number;
  titre: string;
  description: string | null;
  detailssup: string | null;
  product_image: string | null;
  images: string | null;
  video: string | null;
  prix: number | null;
  tags: string | null;
  pays: string | null;
  ville: string | null;
  categorie_id: number | null;
  created_at: string;
  idcommerce: number | null;
}

interface PortfolioCategory {
  id: number;
  nom: string;
}

const FALLBACK_IMG =
  'https://readdy.ai/api/search-image?query=Minimalist%20neutral%20gradient%20placeholder%20surface%20with%20soft%20light%20professional%20editorial%20style%2C%20clean%20and%20calm%20composition&width=1200&height=800&seq=portfolio-detail-fallback&orientation=landscape';

export default function DetailPortfolioPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { tenant, isTenant } = useTenant();
  const [item, setItem] = useState<PortfolioItem | null>(null);
  const [others, setOthers] = useState<PortfolioItem[]>([]);
  const [categories, setCategories] = useState<PortfolioCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fullscreen, setFullscreen] = useState<string | null>(null);

  const numericId = Number(id);
  useThemePageTracking('portfolio', tenant?.id ?? null, isTenant && !!tenant);

  const monaie = normalizeCurrency(tenant?.monaie || 'MAD');
  const { display } = useDisplayCurrency(monaie);

  useEffect(() => {
    if (!Number.isFinite(numericId) || numericId <= 0) {
      setError('Projet introuvable.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const { data, error: fetchError } = await supabase
          .from('portfolio')
          .select('*')
          .eq('id', numericId)
          .maybeSingle();
        if (fetchError) throw fetchError;
        if (!data) {
          if (!cancelled) setError('Ce projet n’existe plus ou a été retiré.');
          return;
        }
        const row = data as PortfolioItem;
        if (isTenant && tenant && row.idcommerce && row.idcommerce !== tenant.id) {
          if (!cancelled) setError('Ce projet n’appartient pas à cette boutique.');
          return;
        }
        if (cancelled) return;
        setItem(row);

        // Autres réalisations du même commerce (hors projet courant).
        let q = supabase
          .from('portfolio')
          .select('*')
          .neq('id', numericId)
          .order('created_at', { ascending: false })
          .limit(3);
        if (row.idcommerce) q = q.eq('idcommerce', row.idcommerce);
        const { data: more } = await q;
        if (!cancelled) setOthers((more || []) as PortfolioItem[]);

        if (row.idcommerce) {
          const { data: cats } = await supabase
            .from('categorieservices')
            .select('id, nom')
            .eq('idcommerce', row.idcommerce);
          if (!cancelled) setCategories((cats || []) as PortfolioCategory[]);
        }
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Erreur de chargement du projet.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [numericId, isTenant, tenant]);

  const gallery = useMemo(() => parseMediaList(item?.images), [item]);
  const tagList = useMemo(
    () => (item?.tags || '').split(',').map((t) => t.trim()).filter(Boolean),
    [item],
  );
  const categoryName = useMemo(() => {
    if (!item?.categorie_id) return '';
    return categories.find((c) => c.id === item.categorie_id)?.nom || '';
  }, [item, categories]);

  const contactHref = tenant?.telephone
    ? `https://wa.me/${tenant.telephone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(`Bonjour, je vous contacte au sujet de votre réalisation « ${item?.titre || ''} ».`)}`
    : '/booking';

  if (loading) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="min-h-screen bg-background-50 flex flex-col items-center justify-center px-4 text-center">
        <span className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mb-4">
          <i className="ri-briefcase-line text-2xl text-foreground-400"></i>
        </span>
        <h1 className="text-lg font-bold font-heading text-foreground-950 mb-2">Projet indisponible</h1>
        <p className="text-sm text-foreground-500 max-w-md mb-5">{error || 'Ce projet n’existe plus.'}</p>
        <Link
          to="/portfolio"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-medium whitespace-nowrap hover:bg-primary-600 transition-colors"
        >
          <i className="ri-arrow-left-line"></i>
          Voir toutes les réalisations
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background-50">
      {/* Fil d'Ariane */}
      <div className="w-full px-4 md:px-6 pt-6">
        <nav className="max-w-6xl mx-auto flex items-center gap-2 text-xs text-foreground-500 flex-wrap">
          <Link to="/" className="hover:text-foreground-800 transition-colors">Accueil</Link>
          <i className="ri-arrow-right-s-line"></i>
          <Link to="/portfolio" className="hover:text-foreground-800 transition-colors">Réalisations</Link>
          <i className="ri-arrow-right-s-line"></i>
          <span className="text-foreground-800 font-medium truncate max-w-[60vw]">{item.titre}</span>
        </nav>
      </div>

      {/* En-tête du projet */}
      <section className="w-full px-4 md:px-6 pt-6 pb-8">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[1.6fr_1fr] gap-6 lg:gap-8 items-start">
          {/* Visuel principal */}
          <div className="min-w-0">
            <div className="relative w-full aspect-[16/10] rounded-xl overflow-hidden bg-background-100 border border-background-200/70">
              <img
                src={item.product_image || FALLBACK_IMG}
                alt={`${item.titre} — réalisation`}
                title={`${item.titre} — réalisation`}
                className="w-full h-full object-cover cursor-zoom-in"
                onClick={() => setFullscreen(item.product_image || FALLBACK_IMG)}
                onError={(e) => { (e.target as HTMLImageElement).src = FALLBACK_IMG; }}
              />
              {item.video && (
                <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-500 text-background-50 text-[11px] font-semibold">
                  <i className="ri-play-circle-fill"></i> Vidéo
                </span>
              )}
            </div>

            {gallery.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 mt-3">
                {gallery.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => setFullscreen(url)}
                    className="aspect-square rounded-lg overflow-hidden bg-background-100 border border-background-200/70 hover:border-primary-300 transition-colors cursor-pointer"
                  >
                    <img src={url} alt={`${item.titre} — galerie`} title={item.titre} className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            {item.video && (
              <div className="mt-4">
                <h2 className="text-xs font-semibold text-foreground-400 uppercase tracking-wide mb-2">Vidéo du projet</h2>
                <video src={item.video} controls className="w-full rounded-xl bg-black aspect-video" />
              </div>
            )}
          </div>

          {/* Informations */}
          <aside className="min-w-0 bg-background-50 border border-background-200/70 rounded-xl p-5">
            {categoryName && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold mb-3">
                <i className="ri-price-tag-3-line text-[10px]"></i>
                {categoryName}
              </span>
            )}
            <h1 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 leading-snug">{item.titre}</h1>
            {item.description && (
              <p className="text-sm text-foreground-600 leading-relaxed mt-2">{item.description}</p>
            )}

            {item.prix != null && Number(item.prix) > 0 && (
              <div className="mt-4 pt-4 border-t border-background-200/70">
                <p className="text-[11px] text-foreground-400 uppercase tracking-wide">Budget du projet</p>
                <p className="text-lg font-bold text-primary-600 mt-0.5">{display(Number(item.prix), monaie)}</p>
              </div>
            )}

            <dl className="mt-4 pt-4 border-t border-background-200/70 space-y-2.5 text-sm">
              {(item.ville || item.pays) && (
                <div className="flex items-start gap-2">
                  <dt className="w-5 h-5 flex items-center justify-center text-foreground-400 flex-shrink-0">
                    <i className="ri-map-pin-line text-sm"></i>
                  </dt>
                  <dd className="text-foreground-700">{[item.ville, item.pays].filter(Boolean).join(', ')}</dd>
                </div>
              )}
              <div className="flex items-start gap-2">
                <dt className="w-5 h-5 flex items-center justify-center text-foreground-400 flex-shrink-0">
                  <i className="ri-calendar-line text-sm"></i>
                </dt>
                <dd className="text-foreground-700">
                  Réalisé en {new Date(item.created_at).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })}
                </dd>
              </div>
              {gallery.length > 0 && (
                <div className="flex items-start gap-2">
                  <dt className="w-5 h-5 flex items-center justify-center text-foreground-400 flex-shrink-0">
                    <i className="ri-image-2-line text-sm"></i>
                  </dt>
                  <dd className="text-foreground-700">{gallery.length} photo{gallery.length > 1 ? 's' : ''} dans la galerie</dd>
                </div>
              )}
            </dl>

            {tagList.length > 0 && (
              <div className="mt-4 pt-4 border-t border-background-200/70 flex flex-wrap gap-1.5">
                {tagList.map((tag) => (
                  <span key={tag} className="px-2 py-0.5 rounded-full bg-background-100 text-foreground-600 text-[11px]">
                    #{tag}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-5 space-y-2">
              <a
                href={contactHref}
                target={tenant?.telephone ? '_blank' : undefined}
                rel={tenant?.telephone ? 'noopener noreferrer' : undefined}
                className="w-full flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors"
              >
                <i className={tenant?.telephone ? 'ri-whatsapp-line' : 'ri-calendar-check-line'}></i>
                Parler de ce projet
              </a>
              <button
                type="button"
                onClick={() => navigate('/portfolio')}
                className="w-full flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-background-100 text-foreground-700 text-sm font-medium whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer"
              >
                <i className="ri-arrow-left-line"></i>
                Toutes les réalisations
              </button>
            </div>
          </aside>
        </div>
      </section>

      {/* Détails complémentaires */}
      {item.detailssup && (
        <section className="w-full px-4 md:px-6 pb-10">
          <div className="max-w-6xl mx-auto bg-background-100/70 border border-background-200/70 rounded-xl p-5 md:p-7">
            <h2 className="text-base md:text-lg font-bold font-heading text-foreground-950 mb-3 flex items-center gap-2">
              <i className="ri-article-line text-primary-600"></i>
              Détails du projet
            </h2>
            <div className="text-sm text-foreground-700 leading-relaxed whitespace-pre-wrap">
              {item.detailssup}
            </div>
          </div>
        </section>
      )}

      {/* Autres réalisations */}
      {others.length > 0 && (
        <section className="w-full px-4 md:px-6 pb-14">
          <div className="max-w-6xl mx-auto">
            <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
              <h2 className="text-base md:text-lg font-bold font-heading text-foreground-950">Autres réalisations</h2>
              <Link to="/portfolio" className="text-xs font-semibold text-primary-600 hover:text-primary-700 whitespace-nowrap">
                Tout voir <i className="ri-arrow-right-line"></i>
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {others.map((other) => (
                <Link
                  key={other.id}
                  to={`/portfolio/${other.id}`}
                  className="group bg-background-50 border border-background-200/70 rounded-lg overflow-hidden hover:border-background-300/60 transition-colors"
                >
                  <div className="h-40 bg-background-100 overflow-hidden">
                    <img
                      src={other.product_image || FALLBACK_IMG}
                      alt={other.titre}
                      title={other.titre}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      onError={(e) => { (e.target as HTMLImageElement).src = FALLBACK_IMG; }}
                    />
                  </div>
                  <div className="p-4">
                    <h3 className="text-sm font-semibold text-foreground-900 line-clamp-2">{other.titre}</h3>
                    {other.prix != null && Number(other.prix) > 0 && (
                      <p className="text-xs font-bold text-primary-600 mt-1">{display(Number(other.prix), monaie)}</p>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Plein écran */}
      {fullscreen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/85"
          onClick={() => setFullscreen(null)}
        >
          <button
            onClick={() => setFullscreen(null)}
            className="absolute top-4 right-4 w-10 h-10 flex items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/30 transition-colors cursor-pointer"
          >
            <i className="ri-close-line text-lg"></i>
          </button>
          <img
            src={fullscreen}
            alt={item.titre}
            className="max-w-[92vw] max-h-[86vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}