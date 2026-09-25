import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import { getMainSiteUrl } from '@/lib/domain';
import { resolveStoreName } from '@/lib/display';
import { isMarketplaceTheme } from '@/lib/marketplace';
import TenantNavbar from './TenantNavbar';
import TenantFooter from './TenantFooter';
import TenantHome from './TenantHome';
import ProduitsPublic from '@/pages/public/ProduitsPage';
import DetailProduitPage from '@/pages/public/DetailProduitPage';
import DetailServicePage from '@/pages/public/DetailServicePage';
import RecherchePublic from '@/pages/public/RecherchePage';
import ServicesPublic from '@/pages/public/ServicesPage';
import PartenairesPublic from '@/pages/public/PartenairesPage';
import PortfolioPublic from '@/pages/public/PortfolioPage';
import EquipePublic from '@/pages/public/EquipePage';
import PanierPublic from '@/pages/public/PanierPage';
import CommandePublic from '@/pages/public/CommandePage';
import BookingPage from '@/pages/public/BookingPage';
import PublicFormPage from '@/pages/public/FormPage';
import ZCallRoomPage from '@/pages/public/ZCallRoomPage';
import NotFound from '@/pages/NotFound';
import TenantThemePage from './TenantThemePage';
import VendeurRegisterPage from './VendeurRegisterPage';
import VendeursPage from '@/pages/public/VendeursPage';
import CategoriesPage from '@/pages/public/CategoriesPage';
import VendeurEspacePage from './vendeur/page';
import FacebookPixel from '@/components/feature/FacebookPixel';
import TenantVisitTracker, { ProductViewTracker } from '@/components/feature/TenantVisitTracker';
import { getStoreCapabilities } from '@/lib/accountType';

export default function TenantStore() {
  const { tenant, theme, loading } = useTenant();

  if (loading) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <i className="ri-loader-4-line animate-spin text-3xl text-primary-500"></i>
          <p className="text-sm text-foreground-500">Chargement de la boutique...</p>
        </div>
      </div>
    );
  }

  if (!tenant) {
    return (
      <div className="min-h-screen bg-background-50 flex flex-col items-center justify-center px-4">
        <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mb-4">
          <i className="ri-store-2-line text-2xl text-foreground-400"></i>
        </div>
        <h2 className="text-xl font-bold font-heading text-foreground-950 mb-2">Boutique introuvable</h2>
        <p className="text-sm text-foreground-500 text-center max-w-md mb-6">
          Cette boutique n&apos;existe pas ou a &eacute;t&eacute; d&eacute;sactiv&eacute;e.
        </p>
        <a href={getMainSiteUrl()} className="px-6 py-2.5 bg-primary-500 text-background-50 rounded-full text-sm font-medium cursor-pointer no-underline whitespace-nowrap">
          Retour &agrave; Zifek
        </a>
      </div>
    );
  }

  const storeName = resolveStoreName(tenant, theme);

  // Le type de compte détermine les sections autorisées sur le site public.
  const caps = getStoreCapabilities(tenant.type);

  return (
    <BrowserRouter basename={__BASE_PATH__}>
      <div className="min-h-screen bg-background-50 flex flex-col">
        {/* Charte graphique du tenant (vient de users.couleurcharte) — injectée AVANT le stylesheet du thème */}
        {theme?.chartPaletteCss && (
          <style>{theme.chartPaletteCss}</style>
        )}

        {/* Dynamic tenant styles based on theme */}
        {theme?.stylesheet && (
          <style>{theme.stylesheet}</style>
        )}

        {/* SEO meta for tenant store */}
        <TenantMeta storeName={storeName} description={tenant.description || storeName} />

        {/* Facebook Pixel — suivi des visiteurs (si configuré par le marchand) */}
        <FacebookPixel />

        {/* Comptage des visites du site public (alimente les statistiques du marchand) */}
        <TenantVisitTracker />

        <TenantNavbar />

        <main className="flex-1">
          <Routes>
            <Route path="/" element={<TenantHome />} />
            <Route path="/search" element={<RecherchePublic />} />
            {caps.products && <Route path="/products" element={<ProduitsPublic />} />}
            {caps.products && <Route path="/product/:id" element={<><ProductViewTracker /><DetailProduitPage /></>} />}
            {caps.products && <Route path="/cart" element={<PanierPublic />} />}
            {caps.products && <Route path="/checkout" element={<CommandePublic />} />}
            {caps.services && <Route path="/services" element={<ServicesPublic />} />}
            {caps.services && <Route path="/service/:id" element={<DetailServicePage />} />}
            <Route path="/partners" element={<PartenairesPublic />} />
            <Route path="/portfolio" element={<PortfolioPublic />} />
            <Route path="/team" element={<EquipePublic />} />
            {caps.services && <Route path="/booking" element={<BookingPage />} />}
            {caps.services && <Route path="/booking/:serviceId" element={<BookingPage />} />}
            {caps.services && <Route path="/reservation" element={<BookingPage />} />}
            <Route path="/forms/:id" element={<PublicFormPage />} />
            <Route path="/call/:roomId" element={<ZCallRoomPage />} />
            <Route path="/zcall/:slug" element={<ZCallRoomPage />} />
            <Route path="/page/:pageKey" element={<TenantThemePage />} />
            <Route path="/vendeur/inscription" element={<VendeurRegisterPage />} />
            <Route path="/vendeur/espace" element={<VendeurEspacePage />} />
            {isMarketplaceTheme(theme) && <Route path="/vendeurs" element={<VendeursPage />} />}
            {isMarketplaceTheme(theme) && <Route path="/categories" element={<CategoriesPage />} />}
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>

        <TenantFooter />
      </div>
    </BrowserRouter>
  );
}

function TenantMeta({ storeName, description }: { storeName: string; description: string }) {
  // Update document title for the tenant store
  if (typeof document !== 'undefined') {
    document.title = storeName;
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute('content', description.slice(0, 160));
    }
  }
  return null;
}