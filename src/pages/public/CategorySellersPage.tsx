import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import { resolveStoreName } from '@/lib/display';
import { resolveMediaUrl } from '@/lib/mediaUrl';
import {
  fetchMarketplaceSellerIds,
  fetchMarketplaceCategories,
  fetchMarketplaceAnnonces,
  fetchSellersByIds,
  distinctCities,
  type MarketplaceAnnonce,
  type MarketplaceCategory,
  type MarketplaceSeller,
} from '@/lib/marketplaceCatalog';
import { fetchVendorRatings, type VendorRating } from '@/lib/vendorReviews';
import VendorRatingBadge from '@/components/feature/marketplace/VendorRatingBadge';

// ─────────────────────────────────────────────────────────────
// Page publique « Vendeurs de la catégorie » (marketplace mixte).
// Affiche tous les vendeurs présents dans une catégorie, avec un
// filtre par ville.
// ─────────────────────────────────────────────────────────────

export default function CategorySellersPage() {
  const { id } = useParams<{ id: string }>();
  const { tenant, theme, isTenant } = useTenant();
  const merchantId = isTenant && tenant ? Number(tenant.id) : null;
  const storeName = resolveStoreName(tenant, theme);
  const categoryId = Number(id);

  const [annonsInCat, setAnnoncesInCat] = useState<MarketplaceAnnonce[]>([]);
  const [sellers, setSellers] = useState<MarketplaceSeller[]>([]);
  const [ratings, setRatings] = useState<Record<number, VendorRating>>({});
  const [categories, setCategories] = useState<MarketplaceCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [city, setCity] = useState('');

  const categoryName = categories.find((c) => c.id === categoryId)?.nom || 'Cette catégorie';

  useEffect(() => {
    document.title = `Vendeurs — ${storeName}`;
  }, [storeName]);

  useEffect(() => {
    if (!merchantId || !Number.isFinite(categoryId)) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const sellerIds = await fetchMarketplaceSellerIds(merchantId);
        const [allAnnonces, cats] = await Promise.all([
          fetchMarketplaceAnnonces(merchantId, { sellerIds }),
          fetchMarketplaceCategories(merchantId),
        ]);
        const inCat = allAnnonces.filter((a) => Number(a.idcategorie) === categoryId);
        const sellerUserIds = [...new Set(inCat.map((a) => Number(a.idvendeur)).filter((n) => n > 0))];
        const sellerList = await fetchSellersByIds(sellerUserIds);
        if (cancelled) return;
        setAnnoncesInCat(inCat);
        setSellers(sellerList);
        setCategories(cats);
        const rated = await fetchVendorRatings(sellerList.map((s) => s.userId));
        if (!cancelled) setRatings(rated);
      } catch {
        // silencieux
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [merchantId, categoryId]);

  const cities = useMemo(() => distinctCities(annonsInCat), [annonsInCat]);

  const ageBySeller = useMemo(() => {
    const map = new Map<number, number>();
    annonsInCat.forEach((a) => {
      const key = Number(a.idvendeur);
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [annonsInCat]);

  const visibleSellers = useMemo(
    () => sellers.filter((s) => !city || (s.ville || '').trim() === city),
    [sellers, city],
  );

  return (
    <div className="min-h-screen bg-background-50">
      <section className="relative py-12 md:py-16 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-background-100/60 to-transparent"></div>
        <div className="relative w-full px-4 md:px-6 max-w-7xl mx-auto">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs text-foreground-500 hover:text-foreground-800 no-underline mb-4"
          >
            <i className="ri-arrow-left-line"></i>
            Retour à l&apos;accueil
          </Link>
          <div className="text-center">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-100 text-primary-700 text-[11px] font-semibold uppercase tracking-wider mb-3">
              <i className="ri-store-2-line"></i>
              Vendeurs
            </span>
            <h1 className="text-2xl md:text-4xl font-bold font-heading text-foreground-950 mb-3 capitalize">
              {categoryName}
            </h1>
            <p className="text-sm md:text-base text-foreground-500 max-w-xl mx-auto">
              Tous les vendeurs présents dans cette catégorie sur {storeName}.
            </p>
          </div>

          {cities.length > 0 && (
            <div className="max-w-xs mx-auto mt-6">
              <div className="relative">
                <i className="ri-map-pin-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm pointer-events-none"></i>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full h-11 pl-9 pr-9 rounded-full border border-background-200/70 bg-background-50 text-sm text-foreground-950 focus:outline-none focus:border-primary-300 cursor-pointer appearance-none"
                >
                  <option value="">Toutes les villes</option>
                  {cities.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <i className="ri-arrow-down-s-line absolute right-3 top-1/2 -translate-y-1/2 text-foreground-400 pointer-events-none"></i>
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="pb-16">
        <div className="w-full px-4 md:px-6 max-w-7xl mx-auto">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
            </div>
          ) : visibleSellers.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mb-4">
                <i className="ri-store-2-line text-2xl text-foreground-400"></i>
              </div>
              <p className="text-foreground-500">Aucun vendeur dans cette catégorie pour le moment</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
              {visibleSellers.map((s) => {
                const img = resolveMediaUrl(s.image);
                const count = ageBySeller.get(s.userId) || 0;
                return (
                  <div
                    key={s.userId}
                    className="bg-background-50 border border-background-200/70 rounded-lg p-5 hover:border-background-300/60 transition-colors"
                  >
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-12 h-12 rounded-full bg-background-100 overflow-hidden flex items-center justify-center flex-shrink-0">
                        {img ? (
                          <img src={img} alt={s.nomcommerce} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-lg font-bold text-foreground-400">
                            {s.nomcommerce.charAt(0).toUpperCase()}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-foreground-900 truncate">{s.nomcommerce}</h3>
                        {s.ville && (
                          <span className="text-[11px] text-foreground-400 flex items-center gap-1">
                            <i className="ri-map-pin-line"></i>
                            {s.ville}{s.pays ? `, ${s.pays}` : ''}
                          </span>
                        )}
                        <div className="mt-0.5">
                          <VendorRatingBadge
                            average={ratings[s.userId]?.average ?? 0}
                            count={ratings[s.userId]?.count ?? 0}
                          />
                        </div>
                      </div>
                    </div>
                    {s.description && (
                      <p className="text-xs text-foreground-500 line-clamp-2 mb-3">{s.description}</p>
                    )}
                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-background-200/70">
                      <span className="text-[11px] text-foreground-400">
                        {count} annonce{count > 1 ? 's' : ''} dans cette catégorie
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Link
                          to={`/boutique/${s.userId}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-medium bg-background-100 text-foreground-700 hover:bg-background-200/70 transition-colors no-underline whitespace-nowrap"
                        >
                          <i className="ri-store-2-line"></i>
                          Boutique
                        </Link>
                        {s.telephone && (
                          <a
                            href={`tel:${s.telephone}`}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-medium bg-primary-500 text-background-50 hover:bg-primary-600 transition-colors no-underline whitespace-nowrap"
                          >
                            <i className="ri-phone-line"></i>
                            Contacter
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}