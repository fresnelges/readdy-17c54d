import { useEffect, useState } from 'react';
import { useTenant } from '@/hooks/useTenant';
import { resolveStoreName } from '@/lib/display';
import { isMarketplaceTheme } from '@/lib/marketplace';
import MarketplaceCategoriesTag from '@/components/feature/template-tags/MarketplaceCategoriesTag';
import MarketplaceSearchTag from '@/components/feature/template-tags/MarketplaceSearchTag';
import MarketplaceProductsTag from '@/components/feature/template-tags/MarketplaceProductsTag';
import ProductsTag from '@/components/feature/template-tags/ProductsTag';
import ServicesTag from '@/components/feature/template-tags/ServicesTag';

type Tab = 'annonces' | 'produits' | 'services';

export default function CategoriesPage() {
  const { tenant, theme } = useTenant();
  const [activeTab, setActiveTab] = useState<Tab>('annonces');

  useEffect(() => {
    document.title = 'Catégories';
  }, []);

  const storeName = resolveStoreName(tenant, theme);
  const marketplace = isMarketplaceTheme(theme);

  const tabs: Array<{ key: Tab; label: string; icon: string }> = [
    { key: 'annonces', label: 'Annonces', icon: 'ri-megaphone-line' },
    { key: 'produits', label: 'Produits', icon: 'ri-shopping-bag-line' },
    { key: 'services', label: 'Services', icon: 'ri-service-line' },
  ];

  return (
    <div className="min-h-screen bg-background-50">
      {/* Hero */}
      <section className="relative py-12 md:py-16 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-background-100/60 to-transparent"></div>
        <div className="relative w-full px-4 md:px-6 max-w-7xl mx-auto">
          <div className="text-center mb-8">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-100 text-primary-700 text-[11px] font-semibold uppercase tracking-wider mb-3">
              <i className="ri-apps-2-line"></i>
              Explorer
            </span>
            <h1 className="text-2xl md:text-4xl font-bold font-heading text-foreground-950 mb-3">
              Catégories
            </h1>
            <p className="text-sm md:text-base text-foreground-500 max-w-xl mx-auto">
              Parcourez toutes les catégories de {storeName}.
            </p>
          </div>

          {marketplace && (
            <div className="max-w-3xl mx-auto">
              <MarketplaceSearchTag placeholder="Que recherchez-vous ?" />
            </div>
          )}
        </div>
      </section>

      {/* Catégories */}
      <section className="pb-8">
        <div className="w-full px-4 md:px-6 max-w-7xl mx-auto">
          <h2 className="text-sm font-bold uppercase tracking-wider text-foreground-600 mb-4">
            Toutes les catégories
          </h2>
          <MarketplaceCategoriesTag />
        </div>
      </section>

      {/* Navigation par type */}
      <section className="pb-16">
        <div className="w-full px-4 md:px-6 max-w-7xl mx-auto">
          <div className="flex items-center gap-1 bg-background-100 rounded-full p-1 w-fit mb-6">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  activeTab === t.key
                    ? 'bg-background-50 text-foreground-950 shadow-sm'
                    : 'text-foreground-500 hover:text-foreground-800'
                }`}
              >
                <i className={t.icon}></i>
                {t.label}
              </button>
            ))}
          </div>

          <div>
            {activeTab === 'annonces' && (marketplace ? <MarketplaceProductsTag /> : <ProductsTag />)}
            {activeTab === 'produits' && <ProductsTag />}
            {activeTab === 'services' && <ServicesTag />}
          </div>
        </div>
      </section>
    </div>
  );
}