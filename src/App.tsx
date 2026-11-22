import { useEffect } from "react";
import { BrowserRouter } from "react-router-dom";
import { AppRoutes } from "./router";
import { I18nextProvider } from "react-i18next";
import i18n from "./i18n";
import { AuthProvider } from "./hooks/useAuth";
import { TenantProvider, useTenant } from "./hooks/useTenant";
import { CartProvider } from "./hooks/useCart";
import { BrandProvider } from "./hooks/useBrand";
import { HomepageContentProvider } from "./hooks/useHomepageContent";
import { PlatformStatsProvider } from "./hooks/usePlatformStats";
import { useTranslationSync } from "./hooks/useTranslationSync";
import { CoreSettingsProvider } from "./hooks/useCoreSettings";
import { PwaProvider } from "./components/feature/PwaProvider";
import PwaEntryRedirect from "./components/feature/PwaEntryRedirect";
import PwaManifestSync from "./components/feature/PwaManifestSync";
import ErrorBoundary from "./components/feature/ErrorBoundary";
import PlatformErrorReporter from "./components/feature/PlatformErrorReporter";
// Suivi silencieux de la connexion au Backend : recharge les pages quand le
// serveur revient, sans jamais afficher de message technique à l'écran.
import "./lib/backendStatus";
import TenantSeoHead from "./components/feature/TenantSeoHead";
import GoogleAnalytics, { RouteChangeTracker } from "./components/feature/GoogleAnalytics";
import TenantStore from "./pages/tenant/TenantStore";
import TenantNotFound from "./pages/tenant/TenantNotFound";
import CreatorRefTracker from "./components/feature/CreatorRefTracker";
import { loadAccountCapabilities } from "@/lib/accountCapabilities";
import { isStoreSubdomain } from "@/lib/domain";

// Chemins qui doivent toujours ouvrir l'application (dashboard marchand /
// espace client), même lorsqu'on est sur le domaine personnalisé d'un marchand
// (ex: https://nomdedomaine.com/admin ou https://nomdedomaine.com/client).
// ⚠️ Les routes `/login-client` et `/register-client` sont VOLONTAIREMENT
// exclues : sur un sous-domaine / domaine de boutique, elles sont servies par
// le site public du tenant afin que le client reste SUR la marketplace.
const APP_PATH_RE = /^\/(admin|client|dashboard|superadmin|developpeur|mon-compte|mon-planning|abonnement|credit|createur|association|mot-de-passe-oublie|reinitialiser-mot-de-passe|zcall|call|partage)(\/|$)/;

function AppShell() {
  const { isTenant, loading, unknownDomain, error, refreshTenant } = useTenant();

  // Hôte de boutique : sous-domaine (ex. acomfes.zifek.fr) ou domaine externe.
  // Sur un tel hôte, on ne doit JAMAIS retomber sur le site principal zifek.fr :
  // tant que la boutique n'est pas résolue, on affiche un écran de chargement.
  const hostname = typeof window !== "undefined" ? window.location.hostname : "";
  const onStoreHost = isStoreSubdomain(hostname) || unknownDomain;

  // Loading screen while resolving tenant
  if (loading) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <i className="ri-loader-4-line animate-spin text-3xl text-primary-500"></i>
          <p className="text-sm text-foreground-500">Chargement du site en cours…</p>
        </div>
      </div>
    );
  }

  const onAppPath =
    typeof window !== "undefined" &&
    APP_PATH_RE.test(window.location.pathname.replace(/\/+$/, "/"));

  // Domaine externe non associé à une boutique active → jamais de boutique au hasard
  if (unknownDomain && !onAppPath) {
    return <TenantNotFound />;
  }

  // Sous-domaine de boutique non résolu (panne, réseau lent, erreur serveur) :
  // on reste sur un écran de chargement au lieu d'afficher la page d'accueil
  // principale du site Zifek.
  if (onStoreHost && !isTenant && !onAppPath) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center px-4">
        <div className="w-full max-w-md text-center">
          <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mx-auto mb-4">
            <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
          </div>
          <h1 className="text-lg font-bold font-heading text-foreground-950 mb-1.5">
            Site en cours de chargement…
          </h1>
          <p className="text-sm text-foreground-500 leading-relaxed mb-5">
            {error
              ? "La plateforme a rencontré un souci temporaire. Votre boutique reste accessible, patientez un instant ou réessayez."
              : "La boutique est en cours de préparation. Merci de patienter quelques instants."}
          </p>
          <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
            <button
              type="button"
              onClick={() => refreshTenant()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
            >
              <i className="ri-refresh-line"></i>
              Réessayer
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-background-100 border border-background-200/70 text-foreground-700 text-sm font-medium whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer"
            >
              <i className="ri-recycle-line"></i>
              Recharger la page
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Tenant store (subdomain or custom domain) — sauf si l'URL cible le dashboard
  if (isTenant && !onAppPath) {
    return <TenantStore />;
  }

  // Main Zifek site (zifek.fr) ou accès dashboard via domaine personnalisé
  return (
    <HomepageContentProvider>
      <PlatformStatsProvider>
        <BrandProvider>
          <CoreSettingsProvider>
            <BrowserRouter basename={__BASE_PATH__}>
              <RouteChangeTracker />
              {/* Liens & codes promo des créateurs : clic réel via ?ref=CODE */}
              <CreatorRefTracker />
              <PwaEntryRedirect />
              <AppRoutes />
            </BrowserRouter>
          </CoreSettingsProvider>
        </BrandProvider>
      </PlatformStatsProvider>
    </HomepageContentProvider>
  );
}

function App() {
  useTranslationSync();
  // Charge les capacités des types de compte (table `typecompte`) une fois.
  useEffect(() => {
    void loadAccountCapabilities();
  }, []);
  return (
    <I18nextProvider i18n={i18n}>
      {/* Filet de sécurité racine : si un fournisseur (auth, tenant, panier,
          PWA) échoue, on affiche un message de reprise au lieu d'un écran
          entièrement blanc. */}
      <ErrorBoundary scope="L'application">
        <PlatformErrorReporter />
        <GoogleAnalytics />
        <PwaManifestSync />
        <AuthProvider>
          <TenantProvider>
            <TenantSeoHead />
            <CartProvider>
              <PwaProvider>
                <ErrorBoundary>
                  <AppShell />
                </ErrorBoundary>
              </PwaProvider>
            </CartProvider>
          </TenantProvider>
        </AuthProvider>
      </ErrorBoundary>
    </I18nextProvider>
  );
}

export default App;