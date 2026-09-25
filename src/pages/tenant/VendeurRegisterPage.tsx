import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import { useAuth } from '@/hooks/useAuth';
import { resolveStoreName } from '@/lib/display';
import AntiBotGuard from '@/components/feature/AntiBotGuard';

export default function VendeurRegisterPage() {
  const { tenant, theme } = useTenant();
  const { registerVendeur, user } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    nomcommerce: '',
    email: '',
    user_name: '',
    password: '',
    telephone: '',
    ville: '',
    pays: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [humanOk, setHumanOk] = useState(false);

  useEffect(() => {
    document.title = 'Devenir vendeur';
  }, []);

  const storeName = resolveStoreName(tenant, theme);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!form.name.trim() || !form.email.trim() || !form.user_name.trim() || !form.password) {
      setError('Merci de remplir au minimum votre nom, votre email, votre identifiant et votre mot de passe.');
      return;
    }
    if (form.password.length < 6) {
      setError('Le mot de passe doit contenir au moins 6 caractères.');
      return;
    }
    if (!humanOk) {
      setError('Veuillez compléter la vérification anti-robot.');
      return;
    }
    if (!tenant?.id) {
      setError('La marketplace est introuvable.');
      return;
    }

    setSubmitting(true);
    const result = await registerVendeur({
      user_name: form.user_name.trim(),
      email: form.email.trim(),
      password: form.password,
      name: form.name.trim(),
      nomcommerce: form.nomcommerce.trim() || form.name.trim(),
      telephone: form.telephone.trim(),
      Ville: form.ville.trim(),
      Pays: form.pays.trim(),
      marketplaceId: tenant.id,
    });
    setSubmitting(false);

    if (!result.success) {
      setError(result.error || 'Une erreur est survenue.');
      return;
    }
    setDone(true);
  };

  if (done) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-16">
        <div className="w-full max-w-md text-center">
          <div className="w-16 h-16 rounded-full bg-accent-100 flex items-center justify-center mx-auto mb-4">
            <i className="ri-store-2-line text-3xl text-accent-600"></i>
          </div>
          <h1 className="text-2xl font-bold font-heading text-foreground-950 mb-2">
            Votre compte vendeur est créé !
          </h1>
          <p className="text-sm text-foreground-500 mb-6">
            Bienvenue sur <strong>{storeName}</strong>. Vous pouvez désormais proposer vos produits sur cette marketplace.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              to="/"
              className="px-6 py-2.5 bg-primary-500 text-background-50 rounded-full text-sm font-medium no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
            >
              Retour à la boutique
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background-50">
      <section className="relative py-12 md:py-16 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-background-100/50 to-transparent"></div>
        <div className="relative w-full px-4 md:px-6 max-w-2xl mx-auto text-center">
          <div className="w-14 h-14 rounded-2xl bg-accent-50 flex items-center justify-center mx-auto mb-4">
            <i className="ri-store-2-line text-2xl text-accent-600"></i>
          </div>
          <h1 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950 mb-2">
            Devenir vendeur
          </h1>
          <p className="text-sm text-foreground-500">
            Créez votre compte vendeur pour proposer vos produits sur {storeName}.
          </p>
        </div>
      </section>

      <section className="pb-16">
        <div className="w-full px-4 md:px-6 max-w-xl mx-auto">
          {user && (
            <div className="mb-4 px-4 py-3 bg-accent-50 text-accent-700 rounded-lg text-sm flex items-center gap-2">
              <i className="ri-information-line"></i>
              Vous êtes déjà connecté(e) en tant que {user.name}. Vous pouvez créer un compte vendeur distinct ci-dessous.
            </div>
          )}

          <form onSubmit={handleSubmit} className="bg-background-50 border border-background-200/70 rounded-xl p-5 md:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="vd-name" className="block text-sm font-medium text-foreground-700 mb-1.5">
                  Nom complet <span className="text-red-500">*</span>
                </label>
                <input
                  id="vd-name"
                  name="name"
                  type="text"
                  value={form.name}
                  onChange={set('name')}
                  placeholder="Votre nom"
                  className="w-full px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                  required
                />
              </div>
              <div>
                <label htmlFor="vd-shop" className="block text-sm font-medium text-foreground-700 mb-1.5">
                  Nom de la boutique
                </label>
                <input
                  id="vd-shop"
                  name="nomcommerce"
                  type="text"
                  value={form.nomcommerce}
                  onChange={set('nomcommerce')}
                  placeholder="Nom de votre boutique"
                  className="w-full px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                />
              </div>
            </div>

            <div>
              <label htmlFor="vd-email" className="block text-sm font-medium text-foreground-700 mb-1.5">
                Email <span className="text-red-500">*</span>
              </label>
              <input
                id="vd-email"
                name="email"
                type="email"
                value={form.email}
                onChange={set('email')}
                placeholder="votre@email.com"
                className="w-full px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="vd-username" className="block text-sm font-medium text-foreground-700 mb-1.5">
                  Identifiant <span className="text-red-500">*</span>
                </label>
                <input
                  id="vd-username"
                  name="user_name"
                  type="text"
                  value={form.user_name}
                  onChange={set('user_name')}
                  placeholder="identifiant unique"
                  className="w-full px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                  required
                />
              </div>
              <div>
                <label htmlFor="vd-password" className="block text-sm font-medium text-foreground-700 mb-1.5">
                  Mot de passe <span className="text-red-500">*</span>
                </label>
                <input
                  id="vd-password"
                  name="password"
                  type="password"
                  value={form.password}
                  onChange={set('password')}
                  placeholder="6 caractères min."
                  className="w-full px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="vd-phone" className="block text-sm font-medium text-foreground-700 mb-1.5">
                  Téléphone
                </label>
                <input
                  id="vd-phone"
                  name="telephone"
                  type="tel"
                  value={form.telephone}
                  onChange={set('telephone')}
                  placeholder="+212..."
                  className="w-full px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                />
              </div>
              <div>
                <label htmlFor="vd-city" className="block text-sm font-medium text-foreground-700 mb-1.5">
                  Ville
                </label>
                <input
                  id="vd-city"
                  name="ville"
                  type="text"
                  value={form.ville}
                  onChange={set('ville')}
                  placeholder="Votre ville"
                  className="w-full px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                />
              </div>
            </div>

            <div>
              <label htmlFor="vd-country" className="block text-sm font-medium text-foreground-700 mb-1.5">
                Pays
              </label>
              <input
                id="vd-country"
                name="pays"
                type="text"
                value={form.pays}
                onChange={set('pays')}
                placeholder="Votre pays"
                className="w-full px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>

            {error && (
              <div className="px-4 py-3 bg-red-50 text-red-600 rounded-lg text-sm flex items-center gap-2">
                <i className="ri-error-warning-line"></i>
                {error}
              </div>
            )}

            <AntiBotGuard onValidityChange={setHumanOk} />

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 bg-primary-500 text-background-50 rounded-full text-sm font-bold hover:bg-primary-600 disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <i className="ri-loader-4-line animate-spin"></i>
                  Création du compte...
                </>
              ) : (
                <>
                  <i className="ri-store-2-line"></i>
                  Créer mon compte vendeur
                </>
              )}
            </button>

            <p className="text-xs text-foreground-400 text-center">
              Vous avez déjà un compte ? <Link to="/" className="text-primary-600 no-underline">Retour à la boutique</Link>
            </p>
          </form>
        </div>
      </section>
    </div>
  );
}