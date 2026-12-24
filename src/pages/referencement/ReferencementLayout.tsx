import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import PlatformVersionBadge from '@/components/feature/PlatformVersionBadge';
import {
  fetchSiteByUser,
  STATUS_LABELS,
  type ReferencementSite,
} from '@/lib/referencement';

interface ReferencementContextValue {
  site: ReferencementSite | null;
  loading: boolean;
  reload: () => Promise<void>;
  userId: number;
}

const ReferencementContext = createContext<ReferencementContextValue | null>(null);

export function useReferencementSite(): ReferencementContextValue {
  const ctx = useContext(ReferencementContext);
  if (!ctx) throw new Error('Contexte de référencement indisponible.');
  return ctx;
}

const NAV = [
  { to: '/referencement/tableau-de-bord', label: 'Tableau de bord', icon: 'ri-dashboard-line', end: true },
  { to: '/referencement/commandes', label: 'Mes commandes', icon: 'ri-shopping-bag-3-line', end: false },
  { to: '/referencement/api', label: 'API', icon: 'ri-code-s-slash-line', end: false },
  { to: '/referencement/parametres', label: 'Paramètres', icon: 'ri-settings-3-line', end: false },
];

export default function ReferencementLayout() {
  const { user, loading: authLoading, logout } = useAuth();
  const navigate = useNavigate();
  const [site, setSite] = useState<ReferencementSite | null>(null);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);

  const userId = Number(user?.id) || 0;

  const reload = useCallback(async () => {
    if (!userId) {
      setSite(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const found = await fetchSiteByUser(userId);
      setSite(found);
    } catch {
      setSite(null);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }
    void reload();
  }, [authLoading, user, navigate, reload]);

  const status = site ? STATUS_LABELS[site.status] : null;

  return (
    <div className="min-h-screen bg-background-50 text-foreground-950">
      <header className="bg-background-50 border-b border-background-200/70 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/referencement/tableau-de-bord" className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-lg bg-foreground-950 flex items-center justify-center flex-shrink-0">
              <i className="ri-radar-line text-background-50 text-base"></i>
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-heading font-bold text-foreground-950 truncate">
                {site?.site_name || 'Référencement'}
              </span>
              <span className="block text-[11px] text-foreground-500 truncate">
                {site?.domain || 'Zifek · espace référenceur'}
              </span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-background-100 text-foreground-950'
                      : 'text-foreground-600 hover:text-foreground-900 hover:bg-background-100'
                  }`
                }
              >
                <i className={`${item.icon} text-base`}></i>
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            {status && (
              <span className={`hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium ${status.tone}`}>
                <i className={`${status.icon} text-xs`}></i>
                {status.label}
              </span>
            )}
            <button
              type="button"
              onClick={() => setMenuOpen((v) => !v)}
              className="md:hidden w-9 h-9 flex items-center justify-center rounded-md border border-background-200/70 text-foreground-700 cursor-pointer"
              aria-label="Menu"
            >
              <i className={menuOpen ? 'ri-close-line' : 'ri-menu-line'}></i>
            </button>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login', { replace: true });
              }}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-sm text-foreground-600 hover:text-foreground-900 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <i className="ri-logout-box-r-line"></i>
              Déconnexion
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="md:hidden border-t border-background-200/70 bg-background-50 px-4 py-3">
            <div className="space-y-1">
              {NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium ${
                      isActive ? 'bg-background-100 text-foreground-950' : 'text-foreground-600'
                    }`
                  }
                >
                  <i className={`${item.icon} text-base`}></i>
                  {item.label}
                </NavLink>
              ))}
              <button
                type="button"
                onClick={() => {
                  logout();
                  navigate('/login', { replace: true });
                }}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm text-foreground-600 cursor-pointer"
              >
                <i className="ri-logout-box-r-line"></i>
                Déconnexion
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="max-w-6xl mx-auto px-4 md:px-6 py-8">
        {loading ? (
          <div className="py-20 flex items-center justify-center text-foreground-400">
            <i className="ri-loader-4-line animate-spin text-2xl"></i>
          </div>
        ) : !site ? (
          <div className="max-w-lg mx-auto text-center py-16">
            <span className="w-12 h-12 rounded-full bg-background-100 flex items-center justify-center mx-auto mb-4">
              <i className="ri-shield-keyhole-line text-xl text-foreground-500"></i>
            </span>
            <h2 className="text-lg font-heading font-bold text-foreground-950">Espace réservé aux sites partenaires</h2>
            <p className="text-sm text-foreground-600 mt-2">
              Ce compte n’est pas encore relié à un site référencé. Créez votre espace référenceur
              pour proposer vos produits dans l’assistant IA de Zifek.
            </p>
            <Link
              to="/referencement"
              className="inline-flex items-center gap-2 mt-6 h-10 px-5 rounded-full bg-primary-500 text-white text-sm font-semibold hover:bg-primary-600 transition-colors whitespace-nowrap"
            >
              Créer mon espace référenceur
              <i className="ri-arrow-right-line"></i>
            </Link>
          </div>
        ) : (
          <ReferencementContext.Provider value={{ site, loading, reload, userId }}>
            <Outlet />
          </ReferencementContext.Provider>
        )}
      </main>

      <footer className="max-w-6xl mx-auto px-4 md:px-6 py-6 flex items-center justify-between gap-3 border-t border-background-200/70">
        <p className="text-[11px] text-foreground-400">Zifek · Référencement des sites partenaires</p>
        <PlatformVersionBadge />
      </footer>
    </div>
  );
}