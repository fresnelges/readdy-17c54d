import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import NavigationAccessPanel from '@/pages/superadmin/mobile-api/components/NavigationAccessPanel';

// ─────────────────────────────────────────────────────────────
// SUPERADMIN — API MOBILE ZIFEK
//
// Documente la passerelle `zifek-mobile-api` et permet de vérifier
// en un clic qu'elle répond. L'application mobile utilise les MÊMES
// comptes que le site : cette page sert de contrat d'intégration.
// ─────────────────────────────────────────────────────────────

const RAW_URL = (import.meta.env.VITE_PUBLIC_SUPABASE_URL as string) || '';
const BACKEND_URL = RAW_URL.replace(/\/+$/, '');
const API_BASE = `${BACKEND_URL}/functions/v1/zifek-mobile-api`;

interface Endpoint {
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  auth: boolean;
  desc: string;
  payload?: string;
}

const ENDPOINTS: Endpoint[] = [
  { method: 'GET', path: '/health', auth: false, desc: 'Vérifie que la passerelle répond et renvoie la liste des routes.' },
  {
    method: 'POST',
    path: '/auth/register',
    auth: false,
    desc: 'Crée un vrai compte Zifek (client ou commerce) puis ouvre une session.',
    payload: '{\n  "role": "client",\n  "user_name": "ahmed",\n  "email": "ahmed@exemple.com",\n  "password": "motdepasse",\n  "name": "Ahmed B.",\n  "telephone": "+212600000000",\n  "ville": "Fès",\n  "code_parrainage": "ahmed12"\n}',
  },
  {
    method: 'POST',
    path: '/auth/login',
    auth: false,
    desc: 'Connexion par e-mail ou nom d’utilisateur. Accepte aussi les anciens mots de passe du site.',
    payload: '{\n  "identifier": "ahmed",\n  "password": "motdepasse"\n}',
  },
  { method: 'POST', path: '/auth/logout', auth: true, desc: 'Révoque le jeton courant côté serveur.' },
  { method: 'GET', path: '/me', auth: true, desc: 'Profil complet du compte (solde, boutique, parrainage) sans le mot de passe.' },
  { method: 'PATCH', path: '/me', auth: true, desc: 'Met à jour les champs autorisés : nom, téléphone, adresse, réseaux, horaires.' },
  { method: 'GET', path: '/me/summary', auth: true, desc: 'Solde, nombre de commandes, réservations et rendez-vous.' },
  { method: 'GET', path: '/me/orders', auth: true, desc: 'Historique des commandes avec leurs lignes détaillées.' },
  { method: 'GET', path: '/me/reservations', auth: true, desc: 'Réservations d’hébergement et rendez-vous du compte.' },
  { method: 'GET', path: '/catalog/products', auth: false, desc: 'Produits publiés, avec recherche, ville et pagination.' },
  { method: 'GET', path: '/me/navigation', auth: true, desc: 'Type de compte, capacités et menus autorisés — calculés par le backend.' },
  { method: 'GET', path: '/me/apps', auth: true, desc: 'Applications accessibles : AppStore installées et applications personnelles.' },
  { method: 'GET', path: '/apps/{slug}', auth: true, desc: 'Définition et contenu publié d’une application (même rendu que sur le site).' },
  { method: 'POST', path: '/apps/{slug}/data', auth: true, desc: 'Enregistre une donnée d’application, rattachée au compte connecté.' },
  { method: 'GET', path: '/me/apps/store', auth: true, desc: 'Catalogue AppStore, avec l’état installé de chaque application.' },
  { method: 'POST', path: '/me/apps/{slug}/install', auth: true, desc: 'Installe une application sur le commerce, depuis le téléphone.' },
  { method: 'POST', path: '/me/apps/{slug}/uninstall', auth: true, desc: 'Désinstalle une application du commerce.' },
  { method: 'GET', path: '/me/products', auth: true, desc: 'Catalogue privé du commerce : ses produits, son stock, ses statuts.' },
  { method: 'POST', path: '/me/products', auth: true, desc: 'Crée un produit (nom, prix, stock, description, images, ville).' },
  { method: 'PATCH', path: '/me/products/{id}', auth: true, desc: 'Modifie un produit du commerce — stock tracé comme sur le site.' },
  { method: 'DELETE', path: '/me/products/{id}', auth: true, desc: 'Supprime un produit du commerce.' },
  { method: 'GET', path: '/me/services', auth: true, desc: 'Services et prestations du commerce.' },
  { method: 'POST', path: '/me/services', auth: true, desc: 'Crée un service / une prestation.' },
  { method: 'PATCH', path: '/me/services/{id}', auth: true, desc: 'Modifie un service du commerce.' },
  { method: 'DELETE', path: '/me/services/{id}', auth: true, desc: 'Supprime un service du commerce.' },
  { method: 'GET', path: '/me/appointments', auth: true, desc: 'Rendez-vous reçus par le commerce, via ses propres services.' },
  { method: 'PATCH', path: '/me/appointments/{id}', auth: true, desc: 'Change le statut d’un rendez-vous du commerce.' },
  { method: 'DELETE', path: '/me/appointments/{id}', auth: true, desc: 'Supprime un rendez-vous du commerce.' },
  { method: 'POST', path: '/me/orders/quote', auth: true, desc: 'Devis du panier : prix et stock revérifiés côté serveur, rien n’est créé.' },
  { method: 'POST', path: '/me/orders', auth: true, desc: 'Commande réelle : stock décrémenté, commande et lignes créées.' },
];

function methodClass(method: string): string {
  if (method === 'POST') return 'bg-primary-100 text-primary-900';
  if (method === 'PATCH') return 'bg-accent-100 text-accent-900';
  if (method === 'DELETE') return 'bg-foreground-100 text-foreground-700';
  return 'bg-secondary-100 text-secondary-900';
}

const STEPS = [
  {
    icon: 'ri-download-cloud-line',
    title: '1 · L’app appelle la passerelle',
    text: 'Connexion, inscription et lecture du profil passent par une seule adresse. Aucune clé secrète n’est installée dans l’application.',
  },
  {
    icon: 'ri-shield-keyhole-line',
    title: '2 · Le serveur vérifie le compte Zifek',
    text: 'La passerelle compare le mot de passe à celui du site (bcrypt, ou ancien format migré automatiquement) puis renvoie un jeton.',
  },
  {
    icon: 'ri-refresh-line',
    title: '3 · Le jeton remplace la session',
    text: 'L’app garde ce jeton et l’envoie en en-tête. Il est valable 30 jours, révocable, et donne accès au même historique que le site.',
  },
];

const SECURITY = [
  'Le mot de passe n’est jamais renvoyé : le profil est nettoyé à chaque réponse.',
  'Les jetons sont stockés hachés (SHA-256) dans une table inaccessible au navigateur.',
  'Un jeton volé peut être révoqué immédiatement par une déconnexion.',
  'Un compte désactivé sur le site est refusé côté mobile (403).',
  'Les routes /me n’acceptent que le jeton, jamais un identifiant envoyé par le client.',
];

const NEXT_STEPS = [
  'Brancher le paiement mobile (FeexPay) sur les commandes créées par l’application.',
  'Envoyer une notification push au marchand dès qu’une commande mobile arrive.',
  'Ajouter l’envoi de photos depuis le téléphone pour les fiches produits et services.',
  'Exposer les tableaux de bord (chiffre d’affaires, meilleures ventes) dans l’application.',
];

export default function MobileApiPage() {
  const { user } = useAuth();
  const [state, setState] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [version, setVersion] = useState<string | null>(null);
  const [routeCount, setRouteCount] = useState<number | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [activeExample, setActiveExample] = useState<'register' | 'login' | 'me'>('register');
  const [showSensitive, setShowSensitive] = useState(false);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
    } catch {
      setCopied(null);
    }
  };

  const testConnection = async () => {
    setState('loading');
    setMessage('Interrogation de la passerelle…');
    setVersion(null);
    setRouteCount(null);
    try {
      const response = await fetch(`${API_BASE}?route=health`, { method: 'GET' });
      const text = await response.text();
      let parsed: Record<string, unknown> | null = null;
      try {
        parsed = JSON.parse(text) as Record<string, unknown>;
      } catch {
        parsed = null;
      }
      if (!response.ok || !parsed || parsed.success !== true) {
        const err = (parsed?.error || {}) as Record<string, unknown>;
        setState('error');
        setMessage(String(err.message || `Réponse inattendue (statut ${response.status}).`));
        return;
      }
      const data = (parsed.data || {}) as Record<string, unknown>;
      const endpoints = Array.isArray(data.endpoints) ? data.endpoints : [];
      setVersion(String(data.version || '—'));
      setRouteCount(endpoints.length);
      setState('ok');
      setMessage('La passerelle répond. L’application mobile peut se connecter.');
    } catch (err) {
      setState('error');
      setMessage(
        err instanceof Error
          ? `Passerelle injoignable : ${err.message}`
          : 'Passerelle injoignable. Vérifiez la connexion réseau.',
      );
    }
  };

  const curlExample = {
    register: `curl -X POST "${API_BASE}?route=auth/register" \\\n  -H "Content-Type: application/json" \\\n  -H "x-zifek-app: android" \\\n  -d '{\n    "role": "client",\n    "user_name": "ahmed",\n    "email": "ahmed@exemple.com",\n    "password": "motdepasse",\n    "name": "Ahmed B.",\n    "telephone": "+212600000000",\n    "ville": "Fès"\n  }'`,
    login: `curl -X POST "${API_BASE}?route=auth/login" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "identifier": "ahmed",\n    "password": "motdepasse"\n  }'`,
    me: `curl "${API_BASE}?route=me" \\\n  -H "Authorization: Bearer zfm_votre_jeton"`,
  } as const;

  const maskedBase = showSensitive ? API_BASE : `${BACKEND_URL.replace(/^https?:\/\//, '')}/functions/v1/zifek-mobile-api`;

  return (
    <div className="min-h-[1024px] bg-background-100 px-4 md:px-6 py-8 md:py-10">
      <div className="mx-auto max-w-[1200px]">
        {/* En-tête */}
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6 md:mb-8">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-100 text-primary-900 text-xs font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-primary-500" />
                Passerelle prête
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background-200/70 text-foreground-700 text-xs">
                <i className="ri-smartphone-line"></i>
                Application mobile
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950">
              API mobile Zifek
            </h1>
            <p className="text-sm md:text-base text-foreground-600 mt-2 max-w-2xl">
              L’application mobile se connecte avec les <strong className="text-foreground-900">mêmes comptes</strong> que
              le site : une inscription depuis le téléphone crée un vrai client ou commerçant Zifek, avec son historique,
              son solde et son parrainage.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={testConnection}
              disabled={state === 'loading'}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-primary-500 text-background-50 text-sm font-semibold hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <i className={state === 'loading' ? 'ri-loader-4-line animate-spin' : 'ri-plug-line'}></i>
              {state === 'loading' ? 'Test en cours…' : 'Tester la passerelle'}
            </button>
          </div>
        </div>

        {/* État du test */}
        {state !== 'idle' && (
          <div
            className={`mb-6 rounded-lg border px-4 py-3.5 flex items-start gap-3 ${
              state === 'ok'
                ? 'bg-primary-50 border-primary-200'
                : state === 'error'
                  ? 'bg-accent-50 border-accent-200'
                  : 'bg-background-50 border-background-200'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-md flex items-center justify-center shrink-0 ${
                state === 'ok' ? 'bg-primary-100 text-primary-900' : state === 'error' ? 'bg-accent-100 text-accent-900' : 'bg-background-200/70 text-foreground-700'
              }`}
            >
              <i className={state === 'ok' ? 'ri-check-line' : state === 'error' ? 'ri-error-warning-line' : 'ri-loader-4-line animate-spin'}></i>
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-foreground-950">
                {state === 'ok' ? 'Connexion établie' : state === 'error' ? 'Connexion impossible' : 'Vérification'}
              </p>
              <p className="text-sm text-foreground-700 mt-0.5 break-words">{message}</p>
              {state === 'ok' && (
                <p className="text-xs text-foreground-500 mt-1.5">
                  Version {version || '—'} · {routeCount ?? 0} routes disponibles
                </p>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-5 mb-6">
          {/* Adresse de la passerelle */}
          <div className="lg:col-span-2 bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h2 className="text-base font-semibold font-heading text-foreground-950">Adresse à intégrer</h2>
                <p className="text-xs text-foreground-500 mt-1">Une seule URL, utilisée par l’application Android, iOS ou tout autre client distant.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowSensitive((v) => !v)}
                className="w-8 h-8 flex items-center justify-center rounded-md border border-background-200/70 text-foreground-500 hover:text-foreground-900 transition-colors cursor-pointer shrink-0"
                title={showSensitive ? 'Masquer' : 'Afficher en entier'}
              >
                <i className={showSensitive ? 'ri-eye-off-line' : 'ri-eye-line'}></i>
              </button>
            </div>
            <div className="flex flex-col sm:flex-row items-stretch gap-2">
              <code className="flex-1 min-w-0 px-3 py-2.5 rounded-md bg-background-100 border border-background-200/70 text-xs md:text-sm text-foreground-900 font-mono break-all">
                {maskedBase}
              </code>
              <button
                type="button"
                onClick={() => copy(API_BASE, 'base')}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-md border border-background-200/70 text-sm text-foreground-700 hover:bg-background-100 hover:text-foreground-950 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <i className={copied === 'base' ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                {copied === 'base' ? 'Copié' : 'Copier'}
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
              <div className="rounded-md bg-secondary-50 border border-secondary-100 px-3 py-2.5">
                <p className="text-[11px] uppercase tracking-wide text-secondary-900/70">Comptes</p>
                <p className="text-sm font-semibold text-foreground-950 mt-0.5">Table users</p>
              </div>
              <div className="rounded-md bg-accent-50 border border-accent-100 px-3 py-2.5">
                <p className="text-[11px] uppercase tracking-wide text-accent-900/70">Session</p>
                <p className="text-sm font-semibold text-foreground-950 mt-0.5">Jeton 30 jours</p>
              </div>
              <div className="rounded-md bg-background-100 border border-background-200/70 px-3 py-2.5">
                <p className="text-[11px] uppercase tracking-wide text-foreground-500">Authentification</p>
                <p className="text-sm font-semibold text-foreground-950 mt-0.5">Bearer</p>
              </div>
            </div>
          </div>

          {/* Compte courant */}
          <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6">
            <h2 className="text-base font-semibold font-heading text-foreground-950 mb-1">Compte administrateur</h2>
            <p className="text-xs text-foreground-500 mb-4">Vous consultez cette page en tant que</p>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-background-100 flex items-center justify-center overflow-hidden shrink-0">
                {user?.image ? (
                  <img src={user.image} alt={user.name} className="w-full h-full object-cover" />
                ) : (
                  <i className="ri-user-line text-foreground-400"></i>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground-950 truncate">{user?.name || 'Administrateur'}</p>
                <p className="text-xs text-foreground-500 truncate">{user?.email || '—'}</p>
              </div>
            </div>
            <div className="mt-4 pt-4 border-t border-background-200/70 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-foreground-500">Requêtes explorees</span>
                <span className="font-semibold text-foreground-900">aucune</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-foreground-500">Clé exposée dans l’app</span>
                <span className="font-semibold text-primary-700">non</span>
              </div>
            </div>
          </div>
        </div>

        {/* Étapes */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-5 mb-6">
          {STEPS.map((step) => (
            <div key={step.title} className="bg-background-50 border border-background-200/70 rounded-lg p-5">
              <div className="w-9 h-9 rounded-md bg-secondary-100 text-secondary-900 flex items-center justify-center mb-3">
                <i className={step.icon}></i>
              </div>
              <h3 className="text-sm font-semibold text-foreground-950">{step.title}</h3>
              <p className="text-xs text-foreground-600 mt-1.5 leading-relaxed">{step.text}</p>
            </div>
          ))}
        </div>

        {/* Menus par type de compte */}
        <NavigationAccessPanel />

        {/* Routes */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden mb-6">
          <div className="px-5 md:px-6 py-4 border-b border-background-200/70 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold font-heading text-foreground-950">Routes disponibles</h2>
            <span className="text-xs text-foreground-500">{ENDPOINTS.length} routes · jeton requis sur les routes verrouillées</span>
          </div>
          <div className="divide-y divide-background-200/60">
            {ENDPOINTS.map((endpoint) => (
              <div key={`${endpoint.method}-${endpoint.path}`} className="px-5 md:px-6 py-3.5 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`px-2 py-1 rounded-md text-[11px] font-bold tracking-wide ${methodClass(endpoint.method)}`}>
                    {endpoint.method}
                  </span>
                  <code className="text-xs md:text-sm font-mono text-foreground-900">{endpoint.path}</code>
                </div>
                <p className="text-xs text-foreground-600 flex-1 min-w-0">{endpoint.desc}</p>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] shrink-0 ${
                    endpoint.auth ? 'bg-accent-100 text-accent-900' : 'bg-background-100 text-foreground-600'
                  }`}
                >
                  <i className={endpoint.auth ? 'ri-lock-line' : 'ri-lock-unlock-line'}></i>
                  {endpoint.auth ? 'Jeton' : 'Public'}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Exemples */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Exemples d’appels</h2>
              <p className="text-xs text-foreground-500 mt-1">Prêts à être copiés dans l’équipe mobile (curl, React Native, Flutter…).</p>
            </div>
            <div className="inline-flex items-center gap-1 p-1 rounded-full bg-background-100 border border-background-200/70 self-start">
              {(['register', 'login', 'me'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveExample(key)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeExample === key
                      ? 'bg-background-50 text-foreground-950 border border-background-200/70'
                      : 'text-foreground-600 hover:text-foreground-900'
                  }`}
                >
                  {key === 'register' ? 'Inscription' : key === 'login' ? 'Connexion' : 'Profil'}
                </button>
              ))}
            </div>
          </div>
          <div className="relative rounded-md bg-foreground-950 overflow-hidden">
            <button
              type="button"
              onClick={() => copy(curlExample[activeExample], activeExample)}
              className="absolute top-2.5 right-2.5 px-2.5 py-1.5 rounded-md bg-background-50/10 text-background-50 text-[11px] hover:bg-background-50/20 transition-colors cursor-pointer flex items-center gap-1"
            >
              <i className={copied === activeExample ? 'ri-check-line' : 'ri-file-copy-line'}></i>
              {copied === activeExample ? 'Copié' : 'Copier'}
            </button>
            <pre className="p-4 md:p-5 text-[11px] md:text-xs leading-relaxed text-background-100 font-mono overflow-x-auto whitespace-pre">
{curlExample[activeExample]}
            </pre>
          </div>
          {activeExample === 'register' && (
            <p className="text-xs text-foreground-500 mt-3">
              Remplacez <code className="font-mono text-foreground-900">role</code> par{' '}
              <code className="font-mono text-foreground-900">commerce</code> et ajoutez{' '}
              <code className="font-mono text-foreground-900">nomcommerce</code> pour créer une boutique.
            </p>
          )}
          {activeExample === 'me' && (
            <p className="text-xs text-foreground-500 mt-3">
              Le jeton s’obtient uniquement par <code className="font-mono text-foreground-900">/auth/login</code> ou{' '}
              <code className="font-mono text-foreground-900">/auth/register</code> : il n’est jamais généré côté application.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-5">
          {/* Sécurité */}
          <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-md bg-primary-100 text-primary-900 flex items-center justify-center">
                <i className="ri-shield-check-line"></i>
              </div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Garanties de sécurité</h2>
            </div>
            <ul className="space-y-2.5">
              {SECURITY.map((item) => (
                <li key={item} className="flex items-start gap-2 text-xs text-foreground-700 leading-relaxed">
                  <i className="ri-check-line text-primary-600 mt-0.5 shrink-0"></i>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Suite */}
          <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6">
            <div className="flex items-center gap-2 mb-4">
              <div className="w-8 h-8 rounded-md bg-accent-100 text-accent-900 flex items-center justify-center">
                <i className="ri-road-map-line"></i>
              </div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Prochaines étapes</h2>
            </div>
            <ul className="space-y-2.5">
              {NEXT_STEPS.map((item) => (
                <li key={item} className="flex items-start gap-2 text-xs text-foreground-700 leading-relaxed">
                  <i className="ri-arrow-right-s-line text-foreground-400 mt-0.5 shrink-0"></i>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <p className="text-[11px] text-foreground-500 mt-4 pt-4 border-t border-background-200/70 leading-relaxed">
              Navigation, applications, installation, catalogue produits et services, rendez-vous, panier et
              commande sont opérationnels. Le paiement depuis le téléphone reste à brancher.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}