import { useEffect } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { TYPE_COMPTE_CREATEUR } from '@/lib/accountType';
import { avatarOr } from '@/lib/defaultImages';

const NAV = [
  { to: '/createur', label: 'Accueil', icon: 'ri-home-5-line', end: true },
  { to: '/createur/missions', label: 'Missions', icon: 'ri-megaphone-line', end: false },
  { to: '/createur/stats', label: 'Stats', icon: 'ri-line-chart-line', end: false },
  { to: '/createur/profil', label: 'Profil', icon: 'ri-user-3-line', end: false },
];

/**
 * Espace dédié au type de compte « Createur de contenu » (id 79).
 * Volontairement très simple : 4 entrées, aucune surcharge.
 */
export default function CreatorLayout() {
  const { user, logout, loading } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      navigate('/login?redirect=/createur', { replace: true });
      return;
    }
    if (Number(user.typecompte) !== TYPE_COMPTE_CREATEUR) {
      navigate('/dashboard', { replace: true });
    }
  }, [user, loading, navigate]);

  if (!user || Number(user.typecompte) !== TYPE_COMPTE_CREATEUR) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  return (
    <div className="min-h-screen bg-background-50 pb-16 md:pb-0">
      <header className="sticky top-0 z-40 bg-background-50/95 backdrop-blur border-b border-background-200/70">
        <div className="flex items-center justify-between gap-3 h-14 md:h-16 px-4 md:px-6">
          <Link to="/createur" className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-lg bg-primary-500 text-background-50 flex items-center justify-center flex-shrink-0">
              <i className="ri-sparkling-2-line text-base"></i>
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold font-heading text-foreground-950 leading-tight truncate">
                Zifek Creator
              </span>
              <span className="hidden sm:block text-[11px] text-foreground-500 leading-tight">Espace créateur de contenu</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-1 p-1 rounded-full bg-background-100">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    isActive ? 'bg-background-50 text-foreground-950' : 'text-foreground-600 hover:text-foreground-900'
                  }`
                }
              >
                <i className={item.icon}></i>
                {item.label}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 flex-shrink-0">
            <Link
              to="/createur/profil"
              className="flex items-center gap-2 rounded-full pl-1 pr-2 py-1 hover:bg-background-100 transition-colors cursor-pointer"
              title={user.name}
            >
              <span className="w-8 h-8 rounded-full overflow-hidden bg-secondary-100 flex items-center justify-center flex-shrink-0">
                <img src={avatarOr(user.image)} alt={user.name} className="w-full h-full object-cover" />
              </span>
              <span className="hidden lg:block text-xs font-semibold text-foreground-800 max-w-[120px] truncate">{user.name}</span>
            </Link>
            <button
              onClick={handleLogout}
              className="w-9 h-9 flex items-center justify-center rounded-full text-foreground-500 hover:bg-background-100 hover:text-foreground-900 transition-colors cursor-pointer"
              title="Déconnexion"
            >
              <i className="ri-logout-box-r-line"></i>
            </button>
          </div>
        </div>
      </header>

      <main className="w-full">
        <Outlet />
      </main>

      {/* Navigation mobile : les 4 mêmes entrées */}
      <nav className="fixed bottom-0 inset-x-0 z-40 md:hidden bg-background-50 border-t border-background-200/70">
        <div className="grid grid-cols-4">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  isActive ? 'text-primary-700' : 'text-foreground-500'
                }`
              }
            >
              <i className={`${item.icon} text-lg`}></i>
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}