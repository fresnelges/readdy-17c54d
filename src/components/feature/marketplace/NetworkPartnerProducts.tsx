import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import { getProductImage } from '@/lib/productMedia';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { normalizeCurrency } from '@/lib/currency';
import { fetchNetworkPartnerItems, type NetworkPartnerItem } from '@/lib/marketplaceCatalog';

/**
 * « Partenaires du réseau Zifek » — produits des commerces membres du même
 * réseau que la marketplace. Petites cartes alignées 3 par ligne (3 × 3).
 * Le clic ouvre la fiche produit ; la commande repart vers le commerce
 * partenaire concerné (mention « commandé chez … »).
 */
export default function NetworkPartnerProducts() {
  const { tenant, isTenant } = useTenant();
  const marketplaceId = isTenant && tenant ? Number(tenant.id) : 0;
  const monaie = normalizeCurrency(tenant?.monaie || 'MAD');
  const { display } = useDisplayCurrency(monaie);
  const [items, setItems] = useState<NetworkPartnerItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!marketplaceId) {
      setLoading(false);
      return;
    }
    let alive = true;
    fetchNetworkPartnerItems(marketplaceId, 9)
      .then((list) => { if (alive) setItems(list); })
      .catch(() => { if (alive) setItems([]); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [marketplaceId]);

  if (loading || items.length === 0) return null;

  return (
    <section className="py-10 md:py-14 bg-background-100/50">
      <div className="w-full px-4 md:px-6 max-w-7xl mx-auto">
        <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base md:text-lg font-bold font-heading text-foreground-950 flex items-center">
              <i className="ri-share-forward-line mr-2 text-accent-500"></i>
              Partenaires du réseau Zifek
            </h2>
            <p className="text-[11px] md:text-xs text-foreground-500 mt-1">
              Les produits des commerces du réseau, commandables directement depuis cette marketplace.
            </p>
          </div>
          <Link
            to="/vendeurs"
            className="text-sm font-medium text-primary-600 hover:text-primary-700 no-underline whitespace-nowrap"
          >
            Tous les partenaires <i className="ri-arrow-right-line ml-1"></i>
          </Link>
        </div>

        <div className="grid grid-cols-3 gap-2 md:gap-3">
          {items.slice(0, 9).map((item) => {
            const img = getProductImage(item.media);
            const promo = item.discount_enabled && item.discount_price != null;
            const price = promo && item.discount_price != null ? item.discount_price : item.price;
            const cur = normalizeCurrency(item.currency || monaie);
            return (
              <Link
                key={item.id}
                to={`/produit/${item.id}`}
                data-product-shop="true"
                className="group flex flex-col bg-background-50 border border-background-200/70 rounded-lg overflow-hidden no-underline hover:border-primary-200 transition-colors"
              >
                <div className="w-full aspect-[4/3] overflow-hidden bg-background-100">
                  {img ? (
                    <img
                      src={img}
                      alt={item.name}
                      title={`${item.name} — partenaire du réseau`}
                      className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-500"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <i className="ri-shopping-bag-line text-xl text-foreground-300"></i>
                    </div>
                  )}
                </div>
                <div className="p-2 md:p-2.5 flex-1 flex flex-col">
                  <h3 className="text-[11px] md:text-xs font-semibold text-foreground-950 leading-snug line-clamp-2 group-hover:text-primary-700 transition-colors">
                    {item.name}
                  </h3>
                  <span className="mt-1 inline-flex w-fit max-w-full items-center gap-1 px-1.5 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[9px] font-semibold truncate">
                    <i className="ri-store-2-line text-[9px]"></i>
                    {item.sellerName}
                  </span>
                  <span className="mt-auto pt-1.5 text-[11px] md:text-xs font-bold text-primary-700">
                    {price > 0 ? display(price, cur) : 'Gratuit'}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}