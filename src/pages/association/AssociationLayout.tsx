import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { TYPE_COMPTE_ASSOCIATION } from '@/lib/accountType';
import { ASSOC_SECTIONS } from '@/pages/association/sections';
import { avatarOr } from '@/lib/defaultImages';

export default function AssociationLayout() {
  const { user, logout, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem('zifek-assoc-collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/login?redirect=/association', { replace: true });
      return;
    }
    if (Number(user.typecompte) !== TYPE_COMPTE_ASSOCIATION) {
      navigate('/dashboard', { replace: true });
    }
  }, [user, loading, navigate]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const toggle = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('zifek-assoc-collapsed', next ? '1' : '0');
      } catch {
        /* stockage indisponible */
      }
      return next;
    });
  };

  if (!user || Number(user.typecompte) !== TYPE_COMPTE_ASSOCIATION) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  const current =
    ASSOC_SECTIONS.find((s) => location.pathname.startsWith(`/association/${s.key}`)) ||
    ASSOC_SECTIONS.find((s) => s.key === 'gouvernance') ||
    ASSOC_SECTIONS[0];

  const isActive = (key: string) =>
    key === 'gouvernance' ? location.pathname === '/association' || location.pathname === '/association/gouvernance' : location.pathname.startsWith(`/association/${key}`);

  return (
    <div className="min-h-screen bg-background-100 flex">
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/30 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-background-50 border-r border-background-200/70 transition-transform duration-200 lg:w-64 lg:max-w-none ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'lg:-translate-x-full' : 'lg:translate-x-0'}`}
      >
        <div className="flex flex-col h-full">
          <div className="flex items-center justify-between gap-2 px-4 h-14 border-b border-background-200/70 flex-shrink-0">
            <Link to="/association" className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-primary-500 text-background-50 flex items-center justify-center flex-shrink-0">
                <i className="ri-community-line text-base"></i>
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold font-heading text-foreground-950 leading-tight truncate">
                  {user.nomcommerce || 'Mon association'}
                </span>
                <span className="block text-[10px] text-foreground-500 leading-tight">Espace association</span>
              </span>
            </Link>
            <button onClick={() => setMobileOpen(false)} className="lg:hidden w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-100 cursor-pointer" title="Fermer">
              <i className="ri-close-line"></i>
            </button>
          </div>

          <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
            {ASSOC_SECTIONS.map((section) => (
              <NavLink
                key={section.key}
                to={section.key === 'gouvernance' ? '/association' : `/association/${section.key}`}
                className={() =>
                  `flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors cursor-pointer ${
                    isActive(section.key)
                      ? 'bg-primary-50 text-primary-800 font-semibold'
                      : 'text-foreground-700 hover:bg-background-100 hover:text-foreground-950'
                  }`
                }
              >
                <i className={`${section.icon} text-base w-5 h-5 flex items-center justify-center flex-shrink-0`}></i>
                <span className="leading-snug truncate">{section.short}</span>
              </NavLink>
            ))}
          </nav>

          <div className="px-2 py-3 border-t border-background-200/70 flex-shrink-0">
            <button
              onClick={() => { logout(); navigate('/'); }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm text-foreground-500 hover:bg-background-100 hover:text-foreground-900 transition-colors cursor-pointer whitespace-nowrap"
            >
              <i className="ri-logout-box-r-line text-base w-5 h-5 flex items-center justify-center"></i>
              Déconnexion
            </button>
          </div>
        </div>
      </aside>

      <div className={`flex-1 min-w-0 transition-[margin] duration-200 ${collapsed ? 'lg:ml-0' : 'lg:ml-64'}`}>
        <header className="sticky top-0 z-30 bg-background-50/95 backdrop-blur border-b border-background-200/70">
          <div className="flex items-center justify-between gap-2 h-14 md:h-16 px-3 md:px-6">
            <div className="flex items-center gap-2 min-w-0">
              <button
                onClick={toggle}
                className="hidden lg:flex w-9 h-9 items-center justify-center rounded-md border border-background-200/70 text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer shrink-0"
                title={collapsed ? 'Afficher le menu' : 'Masquer le menu'}
              >
                <i className={collapsed ? 'ri-menu-unfold-line' : 'ri-menu-fold-line'}></i>
              </button>
              <button
                onClick={() => setMobileOpen(true)}
                className="lg:hidden w-9 h-9 flex items-center justify-center rounded-md border border-background-200/70 cursor-pointer shrink-0"
                title="Ouvrir le menu"
              >
                <i className="ri-menu-line"></i>
              </button>
              <div className="min-w-0">
                <p className="text-sm md:text-base font-bold font-heading text-foreground-950 truncate">{current.title}</p>
                <p className="hidden sm:block text-[11px] text-foreground-500 truncate">{current.description}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold whitespace-nowrap">
                <i className="ri-community-line"></i>Association
              </span>
              <span className="w-8 h-8 rounded-full overflow-hidden bg-secondary-100 flex items-center justify-center flex-shrink-0">
                <img src={avatarOr(user.image)} alt={user.name} className="w-full h-full object-cover" />
              </span>
            </div>
          </div>
        </header>

        <main className="min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}