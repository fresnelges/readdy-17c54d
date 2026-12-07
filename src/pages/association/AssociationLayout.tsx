import { useEffect, useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { TYPE_COMPTE_ASSOCIATION } from '@/lib/accountType';
import {
  ASSOC_NAV_GROUPS,
  ASSOC_PRIMARY_NAV,
  ASSOC_SECTIONS,
  findAssocNavLabel,
} from '@/pages/association/sections';
import { supabase } from '@/lib/supabase';
import { avatarOr } from '@/lib/defaultImages';
import { appMeta, type InstallableApp } from '@/lib/installableApps';

// ─────────────────────────────────────────────────────────────
// Espace association (typecompte = 80).
// Même logique de navigation que le dashboard commerçant : un tableau de
// bord, puis des groupes dépliables (communication, site, entreprise,
// réglages, croissance) et les applications installées depuis l'AppStore.
// ─────────────────────────────────────────────────────────────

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
  const [search, setSearch] = useState('');
  const [installedApps, setInstalledApps] = useState<InstallableApp[]>([]);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('zifek-assoc-groups');
      if (raw) return JSON.parse(raw) as Record<string, boolean>;
    } catch {
      /* stockage indisponible */
    }
    return { communication: false };
  });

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

  // Applications installées et épinglées dans le menu (même source que le
  // dashboard commerçant : appvendeur, statut actif + affichage au menu).
  useEffect(() => {
    if (!user) return undefined;
    let alive = true;
    const fetchApps = () => {
      supabase
        .from('appvendeur')
        .select('nompage, menu_order, id')
        .eq('idcommerce', user.id)
        .eq('status', 1)
        .eq('afficher_menu', 1)
        .then(({ data }) => {
          if (!alive) return;
          const rows = (data || []) as { nompage: string; menu_order: number | null; id: number }[];
          const orderOf = (r: { menu_order: number | null; id: number }) =>
            r.menu_order && r.menu_order > 0 ? r.menu_order : r.id;
          const sorted = [...rows].sort((a, b) => orderOf(a) - orderOf(b));
          setInstalledApps(sorted.map((r) => appMeta(r.nompage)));
        })
        .catch(() => {});
    };
    fetchApps();
    const handler = () => fetchApps();
    window.addEventListener('app-status-changed', handler);
    return () => {
      alive = false;
      window.removeEventListener('app-status-changed', handler);
    };
  }, [user, location.pathname]);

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

  const toggleGroup = (key: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem('zifek-assoc-groups', JSON.stringify(next));
      } catch {
        /* stockage indisponible */
      }
      return next;
    });
  };

  // Toutes les applications installées s'ouvrent DANS l'espace association
  // (jamais /dashboard) pour que l'utilisateur ne change pas d'univers.
  const installedAppPath = (nompage: string) =>
    nompage === 'sportteam' ? '/association/sportteam'
      : nompage === 'gksimulator' ? '/association/gksimulator'
        : `/association/${nompage}`;

  const isActive = (to: string) =>
    to === '/association'
      ? location.pathname === '/association' || location.pathname === '/association/gouvernance'
      : location.pathname === to || location.pathname.startsWith(`${to}/`);

  const current = useMemo(() => {
    const found = findAssocNavLabel(location.pathname);
    if (found) return found;
    const section =
      ASSOC_SECTIONS.find((s) => location.pathname.startsWith(`/association/${s.key}`)) ||
      ASSOC_SECTIONS.find((s) => s.key === 'gouvernance') ||
      ASSOC_SECTIONS[0];
    return { title: section.title, description: section.description };
  }, [location.pathname]);

  const query = search.trim().toLowerCase();

  const filteredPrimary = query
    ? ASSOC_PRIMARY_NAV.filter((item) => item.label.toLowerCase().includes(query))
    : ASSOC_PRIMARY_NAV;

  const filteredGroups = query
    ? ASSOC_NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => item.label.toLowerCase().includes(query)),
      })).filter((group) => group.items.length > 0)
    : ASSOC_NAV_GROUPS;

  const filteredApps = query
    ? installedApps.filter((app) => app.label.toLowerCase().includes(query))
    : installedApps;

  const searchEmpty =
    !!query && filteredPrimary.length === 0 && filteredGroups.length === 0 && filteredApps.length === 0;

  if (!user || Number(user.typecompte) !== TYPE_COMPTE_ASSOCIATION) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  const renderLink = (item: { label: string; icon: string; to: string }) => {
    const active = isActive(item.to);
    const external = item.to.startsWith('/dashboard');
    return (
      <Link
        key={`${item.to}-${item.label}`}
        to={item.to}
        onClick={() => setMobileOpen(false)}
        className={`relative flex items-center gap-2.5 px-3 py-2 rounded-md text-sm transition-colors cursor-pointer ${
          active
            ? 'bg-primary-50 text-primary-800 font-semibold'
            : 'text-foreground-700 hover:bg-background-100 hover:text-foreground-950'
        }`}
      >
        <i className={`${item.icon} text-base w-5 h-5 flex items-center justify-center flex-shrink-0`}></i>
        <span className="leading-snug flex-1 truncate">{item.label}</span>
        {external && <i className="ri-arrow-right-up-line text-[11px] text-foreground-300 flex-shrink-0"></i>}
      </Link>
    );
  };

  return (
    <div className="min-h-screen bg-background-100 flex">
      {mobileOpen && (
        <div className="fixed inset-0 bg-black/30 z-40 lg:hidden" onClick={() => setMobileOpen(false)} />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] bg-background-50 border-r border-background-200/70 transition-transform duration-200 lg:w-64 lg:max-w-none flex flex-col ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'lg:-translate-x-full' : 'lg:translate-x-0'}`}
      >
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
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden w-8 h-8 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-100 cursor-pointer"
            title="Fermer"
          >
            <i className="ri-close-line"></i>
          </button>
        </div>

        {/* Recherche de page */}
        <div className="flex-shrink-0 px-3 py-2 border-b border-background-200/60">
          <div className="relative">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm pointer-events-none"></i>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une page..."
              className="w-full pl-9 pr-8 py-2 box-border rounded-md text-sm bg-background-100 border border-background-200/70 text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 flex items-center justify-center rounded text-foreground-400 hover:text-foreground-700 cursor-pointer"
                title="Effacer"
              >
                <i className="ri-close-circle-fill text-sm"></i>
              </button>
            )}
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3 space-y-0.5">
          {searchEmpty ? (
            <div className="px-3 py-10 text-center">
              <i className="ri-search-eye-line text-2xl text-foreground-300"></i>
              <p className="mt-2 text-sm text-foreground-500">Aucune page trouvée</p>
            </div>
          ) : (
            <>
              {filteredPrimary.map((item) => renderLink(item))}

              {filteredGroups.map((group) => {
                const open = query ? true : !!openGroups[group.key];
                const active = group.items.some((item) => isActive(item.to));
                return (
                  <div key={group.key} className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.key)}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'text-primary-700 font-semibold'
                          : 'text-foreground-700 hover:bg-background-100 hover:text-foreground-950'
                      }`}
                      aria-expanded={open}
                    >
                      <i className={`${group.icon} text-base w-5 h-5 flex items-center justify-center flex-shrink-0`}></i>
                      <span className="leading-snug flex-1 text-left truncate">{group.label}</span>
                      {active && <span className="w-1.5 h-1.5 rounded-full bg-primary-500 flex-shrink-0"></span>}
                      <i className={`ri-arrow-down-s-line text-base text-foreground-400 transition-transform flex-shrink-0 ${open ? 'rotate-180' : ''}`}></i>
                    </button>
                    {open && (
                      <div className="mt-0.5 ml-4 pl-2 border-l border-background-200/70 space-y-0.5">
                        {group.items.map((item) => renderLink(item))}
                      </div>
                    )}
                  </div>
                );
              })}

              {filteredApps.length > 0 && (
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => toggleGroup('apps')}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                      filteredApps.some((app) => isActive(installedAppPath(app.nompage)))
                        ? 'text-primary-700 font-semibold'
                        : 'text-foreground-700 hover:bg-background-100 hover:text-foreground-950'
                    }`}
                    aria-expanded={query ? true : !!openGroups.apps}
                  >
                    <i className="ri-pushpin-2-line text-base w-5 h-5 flex items-center justify-center flex-shrink-0"></i>
                    <span className="leading-snug flex-1 text-left truncate">Mes applications</span>
                    <span className="text-[10px] font-semibold text-foreground-400 flex-shrink-0">
                      {filteredApps.length}
                    </span>
                    <i
                      className={`ri-arrow-down-s-line text-base text-foreground-400 transition-transform flex-shrink-0 ${
                        query || openGroups.apps ? 'rotate-180' : ''
                      }`}
                    ></i>
                  </button>
                  {(query || openGroups.apps) && (
                    <div className="mt-0.5 ml-4 pl-2 border-l border-background-200/70 space-y-0.5">
                      {filteredApps.map((app) =>
                        renderLink({ label: app.label, icon: app.icon, to: installedAppPath(app.nompage) }),
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </nav>

        <div className="px-2 py-3 border-t border-background-200/70 flex-shrink-0 space-y-0.5">
          <Link
            to="/association/appstore"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 px-3 py-2 rounded-md text-sm text-primary-700 hover:bg-primary-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <i className="ri-add-circle-line text-base w-5 h-5 flex items-center justify-center"></i>
            Installer une application
          </Link>
          <button
            onClick={() => { logout(); navigate('/'); }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-md text-sm text-foreground-500 hover:bg-background-100 hover:text-foreground-900 transition-colors cursor-pointer whitespace-nowrap"
          >
            <i className="ri-logout-box-r-line text-base w-5 h-5 flex items-center justify-center"></i>
            Déconnexion
          </button>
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
              <Link
                to="/association/appstore"
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 transition-colors no-underline whitespace-nowrap"
              >
                <i className="ri-apps-2-line"></i>
                AppStore
              </Link>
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