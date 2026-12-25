import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { md5 } from '@/lib/md5';
import { isValidEmail } from '@/lib/passwordPolicy';
import {
  createReferencementAccount,
  listSiteTypeOptions,
  type SiteTypeOption,
} from '@/lib/referencement';

const INPUT = 'w-full h-11 px-4 box-border rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 transition-colors';
const LABEL = 'block text-sm font-medium text-foreground-700 mb-1.5';

function normalizeUrl(value: string): string {
  const raw = value.trim();
  if (!raw) return '';
  return raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`;
}

export default function ReferencementRegisterPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const [types, setTypes] = useState<SiteTypeOption[]>([]);
  const [form, setForm] = useState({
    owner_name: '',
    site_name: '',
    site_url: '',
    typecompte_id: '',
    email: '',
    phone: '',
    password: '',
    confirm: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    listSiteTypeOptions()
      .then(setTypes)
      .catch(() => setTypes([]));
  }, []);

  useEffect(() => {
    if (!user) return;
    navigate('/referencement/tableau-de-bord', { replace: true });
  }, [user, navigate]);

  const update = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setError('');
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');

    if (!form.owner_name.trim()) return setError('Indiquez le nom du propriétaire du site.');
    if (!form.site_name.trim()) return setError('Indiquez le nom de votre site.');
    if (!normalizeUrl(form.site_url)) return setError('Indiquez l’adresse internet de votre site.');
    if (!form.typecompte_id) return setError('Choisissez le type de votre site.');
    if (!isValidEmail(form.email)) return setError('Cette adresse e-mail n’est pas valide.');
    if (form.password.length < 8) return setError('Le mot de passe doit contenir au moins 8 caractères.');
    if (form.password !== form.confirm) return setError('Les deux mots de passe ne correspondent pas.');

    const selectedType = types.find((t) => String(t.id) === form.typecompte_id);

    setSubmitting(true);
    try {
      await createReferencementAccount({
        owner_name: form.owner_name.trim(),
        site_name: form.site_name.trim(),
        site_url: normalizeUrl(form.site_url),
        typecompte_id: selectedType ? selectedType.id : null,
        type_label: selectedType ? selectedType.nom : '',
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        password_hash: md5(form.password),
      });

      const result = await login(form.email.trim().toLowerCase(), form.password);
      if (!result.success) {
        navigate('/login', { replace: true });
        return;
      }
      navigate('/referencement/tableau-de-bord', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Inscription impossible pour le moment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-background-50">
      <header className="border-b border-background-200/70">
        <div className="max-w-6xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-lg bg-foreground-950 flex items-center justify-center">
              <i className="ri-store-2-line text-background-50 text-base"></i>
            </span>
            <span className="font-heading font-bold text-foreground-950 tracking-tight">ZIFEK</span>
          </Link>
          <div className="flex items-center gap-3">
            <Link
              to="/login"
              className="text-sm font-medium text-foreground-600 hover:text-foreground-900 transition-colors whitespace-nowrap"
            >
              Se connecter
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 md:px-6 py-10 md:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_460px] gap-8 lg:gap-14 items-start">
          {/* Présentation */}
          <section className="order-2 lg:order-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1 rounded-full bg-accent-100 text-accent-900">
              <i className="ri-sparkling-2-line"></i>
              Référencement IA
            </span>
            <h1 className="mt-4 text-2xl md:text-4xl font-heading font-bold text-foreground-950 leading-tight">
              Faites apparaître vos produits
              <br />
              dans l’assistant IA de Zifek
            </h1>
            <p className="mt-4 text-sm md:text-base text-foreground-600 leading-relaxed max-w-xl">
              Quand un utilisateur demande un produit, un service ou une réservation, l’assistant
              IA de Zifek interroge aussi le catalogue des sites partenaires vérifiés. Vos fiches
              apparaissent dans la réponse, avec leur titre, leur description, leur prix, leurs
              images et un lien vers votre site.
            </p>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { icon: 'ri-shield-check-line', title: 'Vérification du propriétaire', text: 'Un e-mail @votre-site et un code unique.' },
                { icon: 'ri-database-2-line', title: 'Catalogue synchronisé', text: 'Produits, services et réservations en temps réel.' },
                { icon: 'ri-line-chart-line', title: 'Statistiques réelles', text: 'Affichages, clics et mots-clés utilisés.' },
                { icon: 'ri-plug-line', title: 'API & MCP', text: 'Branchez votre site en quelques minutes.' },
              ].map((item) => (
                <div key={item.title} className="bg-background-100/70 border border-background-200/60 rounded-lg p-4">
                  <span className="w-9 h-9 rounded-md bg-background-50 flex items-center justify-center mb-3">
                    <i className={`${item.icon} text-primary-700 text-base`}></i>
                  </span>
                  <p className="text-sm font-semibold text-foreground-900">{item.title}</p>
                  <p className="text-xs text-foreground-500 mt-1 leading-relaxed">{item.text}</p>
                </div>
              ))}
            </div>

            <div className="mt-8 p-4 rounded-lg border border-background-200/70 bg-background-50">
              <p className="text-xs font-semibold text-foreground-800 mb-2 flex items-center gap-1.5">
                <i className="ri-information-line text-accent-600"></i>
                Comment se passe la vérification
              </p>
              <ol className="text-xs text-foreground-600 space-y-1.5">
                <li>1 · Vous créez votre compte et déclarez l’adresse de votre site.</li>
                <li>2 · Vous demandez la vérification avec une adresse e-mail @votre-domaine.</li>
                <li>3 · Zifek vous envoie un code unique à saisir dans vos paramètres.</li>
                <li>4 · L’équipe Zifek contrôle le site, puis valide le badge de vérification.</li>
              </ol>
              <Link
                to="/referencement-ia"
                className="inline-flex items-center gap-1.5 mt-4 text-xs font-semibold text-primary-700 hover:text-primary-800 transition-colors"
              >
                Comprendre le référencement en détail
                <i className="ri-arrow-right-line"></i>
              </Link>
            </div>
          </section>

          {/* Formulaire */}
          <section className="order-1 lg:order-2 w-full">
            <div className="bg-background-50 border border-background-200/70 rounded-xl p-5 md:p-7">
              <h2 className="text-lg font-heading font-bold text-foreground-950">Créer mon compte référenceur</h2>
              <p className="text-xs text-foreground-500 mt-1 mb-5">
                Aucun produit n’est référencé avant la validation de la vérification.
              </p>

              {error && (
                <div className="mb-4 p-3 rounded-md bg-red-50 border border-red-100 text-red-700 text-sm flex items-start gap-2">
                  <i className="ri-error-warning-line flex-shrink-0 mt-0.5"></i>
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label htmlFor="owner_name" className={LABEL}>Nom du propriétaire</label>
                  <input
                    id="owner_name"
                    name="owner_name"
                    value={form.owner_name}
                    onChange={(e) => update('owner_name', e.target.value)}
                    placeholder="Nom et prénom"
                    className={INPUT}
                    autoComplete="name"
                  />
                </div>

                <div>
                  <label htmlFor="site_name" className={LABEL}>Nom du site</label>
                  <input
                    id="site_name"
                    name="site_name"
                    value={form.site_name}
                    onChange={(e) => update('site_name', e.target.value)}
                    placeholder="Ma boutique"
                    className={INPUT}
                  />
                </div>

                <div>
                  <label htmlFor="site_url" className={LABEL}>Adresse internet du site</label>
                  <input
                    id="site_url"
                    name="site_url"
                    value={form.site_url}
                    onChange={(e) => update('site_url', e.target.value)}
                    placeholder="www.mon-site.com"
                    className={INPUT}
                    inputMode="url"
                  />
                  <p className="text-[11px] text-foreground-400 mt-1">
                    L’e-mail de vérification devra se terminer par @{form.site_url.replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0] || 'votre-domaine'}.
                  </p>
                </div>

                <div>
                  <label htmlFor="typecompte_id" className={LABEL}>Type de site</label>
                  <select
                    id="typecompte_id"
                    name="typecompte_id"
                    value={form.typecompte_id}
                    onChange={(e) => update('typecompte_id', e.target.value)}
                    className={`${INPUT} cursor-pointer`}
                  >
                    <option value="">Sélectionnez un type</option>
                    {types.map((type) => (
                      <option key={type.id} value={type.id}>{type.nom}</option>
                    ))}
                  </select>
                  {types.length === 0 && (
                    <p className="text-[11px] text-foreground-400 mt-1">
                      Aucun type n’est encore ouvert au référencement par Zifek.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="email" className={LABEL}>Email</label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    value={form.email}
                    onChange={(e) => update('email', e.target.value)}
                    placeholder="vous@votre-site.com"
                    className={INPUT}
                    autoComplete="email"
                  />
                </div>

                <div>
                  <label htmlFor="phone" className={LABEL}>Téléphone (WhatsApp)</label>
                  <input
                    id="phone"
                    name="phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => update('phone', e.target.value)}
                    placeholder="+212 6XX XXX XXX"
                    className={INPUT}
                    autoComplete="tel"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label htmlFor="password" className={LABEL}>Mot de passe</label>
                    <input
                      id="password"
                      name="password"
                      type="password"
                      value={form.password}
                      onChange={(e) => update('password', e.target.value)}
                      placeholder="8 caractères min."
                      className={INPUT}
                      autoComplete="new-password"
                    />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor="confirm" className={LABEL}>Confirmation</label>
                    <input
                      id="confirm"
                      name="confirm"
                      type="password"
                      value={form.confirm}
                      onChange={(e) => update('confirm', e.target.value)}
                      placeholder="Répétez"
                      className={INPUT}
                      autoComplete="new-password"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-11 box-border bg-primary-500 text-white rounded-full text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {submitting ? (
                    <>
                      <i className="ri-loader-4-line animate-spin"></i>
                      Création...
                    </>
                  ) : (
                    <>
                      Créer mon compte
                      <i className="ri-arrow-right-line text-sm"></i>
                    </>
                  )}
                </button>
              </form>

              <p className="text-xs text-foreground-500 mt-5 text-center">
                Déjà inscrit ?{' '}
                <Link to="/login" className="text-primary-700 font-semibold hover:text-primary-800">
                  Se connecter
                </Link>
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}