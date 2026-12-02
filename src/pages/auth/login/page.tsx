import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth, type ZifekUser } from '@/hooks/useAuth';
import { useTenant } from '@/hooks/useTenant';
import { fetchVendorRelation } from '@/lib/marketplaceCatalog';
import { accountEntryPath, isVendorAccount } from '@/lib/accountEntry';
import Navbar from '@/pages/home/components/Navbar';
import Footer from '@/pages/home/components/Footer';

export default function LoginPage() {
  const { user, login, loading } = useAuth();
  const { tenant } = useTenant();
  const navigate = useNavigate();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Un compte VENDEUR (9) rattaché à ce site va vers son espace vendeur ;
  // tous les autres suivent la règle commune par type de compte.
  const goToEntry = useCallback(async (target: ZifekUser) => {
    if (isVendorAccount(target.typecompte)) {
      let vendorHere = false;
      if (tenant?.id) {
        try {
          vendorHere = !!(await fetchVendorRelation(Number(tenant.id), target.id));
        } catch {
          vendorHere = false;
        }
      }
      navigate(vendorHere ? '/vendor-dashboard' : '/dashboard', { replace: true });
      return;
    }
    navigate(accountEntryPath(target.typecompte), { replace: true });
  }, [navigate, tenant?.id]);

  // Redirect if already logged in
  useEffect(() => {
    if (!user) return;
    goToEntry(user).catch(() => navigate('/dashboard', { replace: true }));
  }, [user, goToEntry, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!identifier || !password) {
      setError('Veuillez remplir tous les champs.');
      return;
    }

    const result = await login(identifier, password);
    if (result.success && result.user) {
      await goToEntry(result.user);
    } else {
      setError(result.error || 'Erreur de connexion.');
    }
  };

  return (
    <div className="min-h-screen bg-background-50 flex flex-col">
      <Navbar forceScrolled={true} />

      <main className="flex-1 flex items-center justify-center px-4 pt-20 pb-10">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <h1 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950 mb-2">
              Bienvenue
            </h1>
            <p className="text-foreground-500 text-sm">
              Connectez-vous &agrave; votre espace ZIFEK
            </p>
          </div>

          <div className="bg-background-50 border border-background-200/70 rounded-lg p-6 md:p-8">
            {error && (
              <div className="mb-5 p-3 rounded-md bg-primary-50 border border-primary-200 text-primary-700 text-sm flex items-start gap-2">
                <i className="ri-error-warning-line flex-shrink-0 mt-0.5"></i>
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="identifier" className="block text-sm font-medium text-foreground-700 mb-1.5">
                  Email ou nom d&apos;utilisateur
                </label>
                <input
                  id="identifier"
                  type="text"
                  name="identifier"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="vous@exemple.com ou nomutilisateur"
                  required
                  className="w-full h-11 px-4 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 transition-colors"
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-medium text-foreground-700 mb-1.5">
                  Mot de passe
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Votre mot de passe"
                    required
                    className="w-full h-11 px-4 pr-10 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-foreground-400 hover:text-foreground-600 cursor-pointer"
                    aria-label={showPassword ? 'Cacher le mot de passe' : 'Afficher le mot de passe'}
                  >
                    <i className={`text-lg ${showPassword ? 'ri-eye-off-line' : 'ri-eye-line'}`}></i>
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 bg-foreground-950 text-background-50 rounded-full text-sm font-semibold whitespace-nowrap hover:bg-foreground-800 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <i className="ri-loader-4-line animate-spin"></i>
                    Connexion...
                  </>
                ) : (
                  'Se connecter'
                )}
              </button>

              <div className="text-right">
                <Link to="/mot-de-passe-oublie" className="text-xs text-foreground-500 hover:text-primary-600 font-medium transition-colors">
                  Mot de passe oublié ?
                </Link>
              </div>
            </form>

            <div className="mt-6 text-center">
              <p className="text-sm text-foreground-500">
                Pas encore de compte ?{' '}
                <Link to="/register" className="text-primary-600 font-medium hover:text-primary-700 transition-colors">
                  Cr&eacute;er un compte
                </Link>
              </p>
            </div>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}