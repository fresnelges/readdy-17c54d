import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '@/pages/home/components/Navbar';
import Footer from '@/pages/home/components/Footer';
import { fetchWorldLifeDemo, type Wl3dDemoStore } from '@/lib/worldLife';

const FALLBACK_STORE_IMAGE = 'https://readdy.ai/api/search-image?query=Minimalist%20illustration%20of%20a%20small%20shop%20facade%20in%20a%20soft%20warm%20cream%20palette%2C%20clean%20geometric%20shapes%2C%20flat%20editorial%20style%2C%20gentle%20terracotta%20accents%2C%20no%20text%2C%20calm%20neutral%20background%2C%20high%20quality%20design%20illustration&width=640&height=420&seq=wl3d-store-fallback&orientation=landscape';
const FALLBACK_PRODUCT_IMAGE = 'https://readdy.ai/api/search-image?query=Minimalist%20studio%20product%20photo%20on%20a%20plain%20warm%20beige%20background%20with%20soft%20natural%20lighting%2C%20simple%20elegant%20composition%2C%20neutral%20tones%2C%20clean%20editorial%20catalogue%20style%2C%20no%20text%2C%20balanced%20soft%20shadows&width=400&height=400&seq=wl3d-product-fallback&orientation=squarish';

const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  store: 'Boutique',
  service: 'Services',
  mixed: 'Boutique + services',
  restaurant: 'Restauration',
  marketplace: 'Marketplace',
  association: 'Association',
  vendor: 'Vendeur',
  other: 'Autre',
};

const STEPS = [
  {
    icon: 'ri-store-2-line',
    title: 'Le commerçant autorise',
    desc: 'Depuis ses paramètres, il choisit précisément ce qui peut être diffusé : logo, produits, services, adresse, téléphone.',
  },
  {
    icon: 'ri-server-line',
    title: 'Zifek expose l’API',
    desc: 'L’API partenaire renvoie uniquement les données publiques autorisées, boutique par boutique, sans jamais exposer les données privées.',
  },
  {
    icon: 'ri-roadster-line',
    title: 'Le jeu affiche',
    desc: 'WORLD LIFE 3D récupère les boutiques puis leurs catalogues, et ouvre les portes du centre commercial virtuel.',
  },
];

function StoreCard({ store }: { store: Wl3dDemoStore }) {
  return (
    <article className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden flex flex-col">
      <div className="w-full h-40 bg-background-100 overflow-hidden">
        <img
          src={store.logo_url || FALLBACK_STORE_IMAGE}
          alt={`${store.name} — vitrine dans WORLD LIFE 3D`}
          title={`${store.name} — boutique Zifek diffusée dans le jeu`}
          className="w-full h-full object-top object-cover"
        />
      </div>
      <div className="p-4 flex-1 flex flex-col">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-sm font-bold text-foreground-950 leading-snug">{store.name}</h3>
          <span className="px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[9px] font-semibold whitespace-nowrap">
            {ACCOUNT_TYPE_LABELS[store.account_type] || 'Boutique'}
          </span>
        </div>
        <p className="text-[11px] text-foreground-500 mt-1 flex items-center gap-1 flex-wrap">
          <i className="ri-map-pin-line"></i>
          {[store.city, store.country].filter(Boolean).join(', ') || 'Localisation non partagée'}
        </p>
        {store.description && (
          <p className="text-[11px] text-foreground-600 mt-2 leading-relaxed line-clamp-2">{store.description}</p>
        )}

        <div className="flex items-center gap-3 mt-3 text-[10px] text-foreground-600">
          <span className="inline-flex items-center gap-1">
            <i className="ri-shopping-bag-3-line text-primary-600"></i>{store.products_count} produits
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="ri-service-line text-accent-600"></i>{store.services_count} services
          </span>
        </div>

        {store.products.length > 0 && (
          <div className="mt-3 grid grid-cols-4 gap-1.5">
            {store.products.slice(0, 4).map((product) => (
              <div key={product.product_id} className="w-full aspect-square rounded-md overflow-hidden bg-background-100">
                <img
                  src={product.image || FALLBACK_PRODUCT_IMAGE}
                  alt={`${product.name} — produit de ${store.name}`}
                  title={`${product.name} — catalogue ${store.name}`}
                  className="w-full h-full object-top object-cover"
                />
              </div>
            ))}
          </div>
        )}

        {store.services.length > 0 && store.products.length === 0 && (
          <ul className="mt-3 space-y-1">
            {store.services.slice(0, 3).map((service) => (
              <li key={service.service_id} className="text-[10px] text-foreground-600 flex items-center gap-1.5">
                <i className="ri-checkbox-blank-circle-fill text-[5px] text-accent-500"></i>
                <span className="truncate">{service.name}</span>
                {service.price != null && (
                  <span className="ml-auto font-semibold text-foreground-900 whitespace-nowrap">
                    {service.price} {service.currency}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-auto pt-3 flex items-center justify-between gap-2">
          <code className="text-[9px] text-foreground-400">{store.store_id}</code>
          {store.website && (
            <a
              href={store.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary-700 hover:text-primary-800 no-underline whitespace-nowrap cursor-pointer"
            >
              Voir la boutique<i className="ri-arrow-right-up-line"></i>
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

export default function WorldLifeDemoPage() {
  const [stores, setStores] = useState<Wl3dDemoStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshedAt, setRefreshedAt] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchWorldLifeDemo();
      setStores(data.stores || []);
      setRefreshedAt(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'La vitrine est momentanément indisponible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="min-h-screen bg-background-50">
      <Navbar forceScrolled />

      <header className="pt-24 md:pt-32 pb-10 px-4 md:px-6 lg:px-10 bg-background-100">
        <div className="max-w-6xl mx-auto w-full">
          <div className="flex flex-col lg:flex-row lg:items-end gap-6">
            <div className="flex-1 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-100 text-accent-900 text-xs font-semibold">
                <i className="ri-earth-line"></i>WORLD LIFE 3D — vitrine officielle
              </span>
              <h1 className="mt-4 text-3xl md:text-5xl font-bold font-heading text-foreground-950 leading-tight">
                Les boutiques Zifek, déjà prêtes pour le monde virtuel
              </h1>
              <p className="mt-3 text-sm md:text-base text-foreground-600 max-w-2xl">
                Cette page liste les boutiques qui ont explicitement autorisé leur diffusion dans le jeu
                <strong className="text-foreground-900"> WORLD LIFE 3D</strong>, avec un extrait de leur catalogue.
                Les données proviennent directement de l’API partenaire Zifek : rien n’est saisi à la main.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to="/dashboard/settings?tab=monde3d"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold hover:bg-primary-600 transition-colors no-underline whitespace-nowrap cursor-pointer"
                >
                  <i className="ri-shield-check-line"></i>Autoriser ma boutique
                </Link>
                <Link
                  to="/api"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-background-50 border border-background-200/70 text-foreground-800 text-sm font-semibold hover:border-background-300/60 transition-colors no-underline whitespace-nowrap cursor-pointer"
                >
                  <i className="ri-code-s-slash-line"></i>Documentation API
                </Link>
              </div>
            </div>
            <div className="w-full lg:w-72 bg-background-50 border border-background-200/70 rounded-lg p-4">
              <p className="text-[10px] uppercase tracking-wide text-foreground-500">État de la vitrine</p>
              <p className="text-2xl font-bold font-heading text-foreground-950 mt-1">{stores.length}</p>
              <p className="text-[11px] text-foreground-500">boutique(s) éligible(s) affichée(s)</p>
              <div className="mt-3 pt-3 border-t border-background-200/70 flex items-center justify-between gap-2">
                <span className="text-[10px] text-foreground-400">
                  {refreshedAt ? `Actualisé à ${refreshedAt}` : 'Chargement…'}
                </span>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary-700 hover:text-primary-800 cursor-pointer whitespace-nowrap"
                >
                  <i className="ri-refresh-line"></i>Actualiser
                </button>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="px-4 md:px-6 lg:px-10 py-10 md:py-14">
        <div className="max-w-6xl mx-auto w-full space-y-10">
          <section className="grid grid-cols-1 md:grid-cols-3 gap-3 md:gap-5">
            {STEPS.map((step, index) => (
              <div key={step.title} className="bg-background-50 border border-background-200/70 rounded-lg p-5">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-md bg-primary-100 flex items-center justify-center flex-shrink-0">
                    <i className={`${step.icon} text-primary-700 text-sm`}></i>
                  </span>
                  <span className="text-[10px] font-bold text-foreground-400">ÉTAPE {index + 1}</span>
                </div>
                <h2 className="text-sm font-bold font-heading text-foreground-950 mt-3">{step.title}</h2>
                <p className="text-xs text-foreground-600 mt-1.5 leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </section>

          <section>
            <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
              <div>
                <h2 className="text-lg font-bold font-heading text-foreground-950">Boutiques éligibles</h2>
                <p className="text-xs text-foreground-500 mt-1">
                  Données publiques uniquement, filtrées par le consentement de chaque commerçant.
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold whitespace-nowrap">
                API v1 · lecture seule
              </span>
            </div>

            {loading && (
              <div className="py-14 flex flex-col items-center gap-2">
                <i className="ri-loader-4-line animate-spin text-xl text-primary-500"></i>
                <p className="text-xs text-foreground-500">Chargement des boutiques…</p>
              </div>
            )}

            {error && !loading && (
              <div className="rounded-lg bg-red-50 border border-red-100 p-5 text-center">
                <p className="text-sm text-red-700 font-medium">{error}</p>
                <button
                  type="button"
                  onClick={() => void load()}
                  className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-background-50 border border-red-200 text-red-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <i className="ri-refresh-line"></i>Réessayer
                </button>
              </div>
            )}

            {!loading && !error && stores.length === 0 && (
              <div className="rounded-lg bg-background-100/70 border border-background-200/70 p-8 text-center">
                <span className="w-12 h-12 rounded-full bg-background-50 flex items-center justify-center mx-auto">
                  <i className="ri-store-3-line text-xl text-foreground-400"></i>
                </span>
                <h3 className="text-sm font-bold text-foreground-950 mt-3">Aucune boutique n’a encore autorisé sa diffusion</h3>
                <p className="text-xs text-foreground-600 mt-1.5 max-w-md mx-auto leading-relaxed">
                  La vitrine est alimentée par les commerçants qui activent la diffusion dans leurs paramètres.
                  Dès la première autorisation, la boutique apparaît ici avec son catalogue.
                </p>
                <Link
                  to="/dashboard/settings?tab=monde3d"
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 transition-colors no-underline whitespace-nowrap cursor-pointer"
                >
                  <i className="ri-shield-check-line"></i>Autoriser ma boutique
                </Link>
              </div>
            )}

            {!loading && !error && stores.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 md:gap-5">
                {stores.map((store) => (
                  <StoreCard key={store.store_id} store={store} />
                ))}
              </div>
            )}
          </section>

          <section className="rounded-lg bg-secondary-100/60 border border-background-200/70 p-6 md:p-8">
            <div className="flex flex-col md:flex-row md:items-center gap-6">
              <div className="flex-1 min-w-0">
                <h2 className="text-base md:text-lg font-bold font-heading text-secondary-900">
                  Comment le jeu récupère ces données
                </h2>
                <p className="text-xs md:text-sm text-secondary-900/70 mt-2 leading-relaxed">
                  Le serveur d’intégration de WORLD LIFE 3D appelle l’API avec une clé serveur, puis demande
                  <code className="mx-1 px-1.5 py-0.5 rounded bg-background-50/80 text-[11px]">?route=/stores</code>
                  pour la liste, puis <code className="mx-1 px-1.5 py-0.5 rounded bg-background-50/80 text-[11px]">?route=/stores/{'{store_id}'}/products</code>
                  pour chaque catalogue. La clé ne transite jamais dans le navigateur du joueur.
                </p>
              </div>
              <div className="rounded-md bg-background-50/80 p-4 w-full md:w-80 flex-shrink-0">
                <p className="text-[10px] uppercase tracking-wide text-secondary-900/60">Exemple d’appel</p>
                <pre className="mt-2 text-[10px] text-foreground-800 whitespace-pre-wrap break-all leading-relaxed">
{`GET /functions/v1/world-life-api
    ?route=/stores&limit=20
x-api-key: ••••••••`}
                </pre>
              </div>
            </div>
          </section>
        </div>
      </main>

      <Footer />
    </div>
  );
}