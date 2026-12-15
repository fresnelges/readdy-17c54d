import { useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import NavigationAccessPanel from '@/pages/superadmin/mobile-api/components/NavigationAccessPanel';
import FirebasePushPanel from '@/pages/superadmin/mobile-api/components/FirebasePushPanel';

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
    payload: '{\n  "role": "commerce",\n  "typecompte": 3,\n  "user_name": "ahmed",\n  "email": "ahmed@exemple.com",\n  "password": "motdepasse",\n  "name": "Ahmed B.",\n  "nomcommerce": "Ahmed Store",\n  "telephone": "+212600000000",\n  "pays": "Maroc",\n  "ville": "Fès",\n  "code_parrainage": "ahmed12"\n}',
  },
  { method: 'GET', path: '/reference/signup', auth: false, desc: 'Tout le formulaire d’inscription : types de compte, pays et villes du pays par défaut.' },
  { method: 'GET', path: '/reference/typecomptes', auth: false, desc: 'Types de compte réellement proposés à l’inscription (table typecompte).' },
  { method: 'GET', path: '/reference/pays', auth: false, desc: 'Pays ouverts à l’inscription, avec indicatif et devise (table pays).' },
  { method: 'GET', path: '/reference/villes', auth: false, desc: 'Villes d’un pays : ?pays=Maroc, ?pays_id=1 ou ?codepays=212 (table ville).' },
  { method: 'GET', path: '/reference/locations', auth: false, desc: 'Pays AVEC leurs villes liées + types de compte : un seul appel pour l’écran d’inscription. ?with_cities=0 pour ne pas charger les villes.' },
  { method: 'GET', path: '/reference/categories', auth: false, desc: 'Catégories produits du backend, à plat et en arbre (table product_categories).' },
  { method: 'GET', path: '/reference/products', auth: false, desc: 'Formulaire de fiche produit : catégories, types, statuts et devise par défaut.' },
  {
    method: 'POST',
    path: '/auth/login',
    auth: false,
    desc: 'Connexion par e-mail ou nom d’utilisateur. Accepte aussi les anciens mots de passe du site.',
    payload: '{\n  "identifier": "ahmed",\n  "password": "motdepasse"\n}',
  },
  { method: 'POST', path: '/auth/logout', auth: true, desc: 'Révoque le jeton courant côté serveur.' },
  { method: 'GET', path: '/me', auth: true, desc: 'Profil complet du compte (solde, boutique, parrainage) sans le mot de passe.' },
  { method: 'PATCH', path: '/me', auth: true, desc: 'Met à jour l’identité : nom complet, e-mail, nom d’utilisateur, téléphone, adresse, ville, pays, réseaux, horaires.' },
  { method: 'GET', path: '/me/summary', auth: true, desc: 'Solde, nombre de commandes, réservations et rendez-vous.' },
  { method: 'GET', path: '/me/dashboard', auth: true, desc: 'Tableau de bord complet du compte : identité éditable, capacités selon typecompte, compteurs, raccourcis, menus et applications.' },
  { method: 'GET', path: '/me/activity', auth: true, desc: 'Activité fusionnée du compte (commandes, réservations, rendez-vous, discussions) : ?type=all|order|reservation|appointment|chat&limit=30.' },
  { method: 'POST', path: '/me/files', auth: true, desc: 'Envoi d’un fichier du compte (PDF, image, tableur, archive…) : {base64, filename, folder?} → {data:{url}}.' },
  { method: 'POST', path: '/me/password', auth: true, desc: 'Change le mot de passe : {current_password, new_password}. Vérifie l’ancien, enregistre le nouveau et révoque toutes les autres sessions.' },
  { method: 'GET', path: '/me/notifications', auth: true, desc: 'Notifications du compte (cloche) : liste, non-lues et compteur. Chaque entrée porte target (écran à ouvrir au clic) et deep_link. ?unread=1, ?limit=, ?offset=.' },
  { method: 'GET', path: '/me/notifications/{id}', auth: true, desc: 'Une notification du compte, déjà résolue en écran cible : commande, discussion ou réservation. Un compte ne peut pas lire celle d’un autre.' },
  { method: 'PATCH', path: '/me/notifications', auth: true, desc: 'Marque des notifications comme lues : {ids:[…]}, {id} ou {all:true}. POST /me/notifications/read équivalent.' },
  { method: 'GET', path: '/me/sessions', auth: true, desc: 'Appareils connectés au compte, la session courante signalée par current:true.' },
  { method: 'DELETE', path: '/me/sessions/{id}', auth: true, desc: 'Révoque une session du compte. POST /me/sessions/revoke-others ferme toutes les autres.' },
  { method: 'GET', path: '/me/orders', auth: true, desc: 'Historique des commandes avec leurs lignes détaillées.' },
  { method: 'GET', path: '/me/reservations', auth: true, desc: 'Réservations d’hébergement et rendez-vous du compte.' },
  { method: 'GET', path: '/catalog/products', auth: false, desc: 'Produits publiés, avec recherche, ville et pagination.' },
  { method: 'GET', path: '/catalog/products/{id}', auth: false, desc: 'Détail complet d’un produit : galerie, catégorie, vendeur, variantes.' },
  { method: 'GET', path: '/catalog/search', auth: false, desc: 'Recherche unifiée produits / services / annonces : cartes pour l’agent.' },
  { method: 'GET', path: '/catalog/item', auth: false, desc: 'Fiche de la modal : ?type=produit|service|annonce|logement|offre|evenement&id=…' },
  { method: 'GET', path: '/chat/threads', auth: true, desc: 'Historique des discussions du compte avec l’assistant IA (titre, aperçu, nombre de messages).' },
  { method: 'POST', path: '/chat/threads', auth: true, desc: 'Ouvre une nouvelle discussion vide et renvoie son identifiant.' },
  { method: 'GET', path: '/chat/threads/{id}', auth: true, desc: 'Messages d’une discussion : rôle user / assistant, texte et fiches jointes.' },
  { method: 'GET', path: '/chat/threads/{id}/messages', auth: true, desc: 'Même lecture, chemin explicite après ouverture d’un fil.' },
  { method: 'POST', path: '/chat/threads/{id}/messages', auth: true, desc: 'Envoie un message : l’assistant répond (JSON complet) et les deux messages sont enregistrés.' },
  { method: 'POST', path: '/chat/threads/{id}/messages?stream=1', auth: true, desc: 'Même envoi en flux SSE : start, delta (texte progressif), card, done, error.' },
  { method: 'PATCH', path: '/chat/threads/{id}', auth: true, desc: 'Renomme une discussion (title) ou la marque comme lue (read=true).' },
  { method: 'DELETE', path: '/chat/threads/{id}', auth: true, desc: 'Retire une discussion de l’historique du compte (suppression logique).' },
  { method: 'POST', path: '/chat/messages', auth: true, desc: 'Envoi direct avec thread_id, ou sans identifiant pour démarrer une discussion. Accepte ?stream=1.' },
  { method: 'POST', path: '/chat/tts', auth: true, desc: 'Lecture audio d’un message de l’assistant : {message_id} → URL HTTPS du fichier audio.' },
  { method: 'POST', path: '/chat/feedback', auth: true, desc: 'Vote sur une réponse de l’assistant : {message_id, rating: up|down}. Un vote modifiable par compte.' },
  { method: 'POST', path: '/chat/transcribe', auth: true, desc: 'Dictée vocale du chat : fichier M4A dans le champ multipart « audio » → {data:{text}}. Même moteur que la dictée du site.' },
  { method: 'POST', path: '/me/avatar', auth: true, desc: 'Photo de profil du compte (client ou professionnel) : {base64, filename} → {data:{url}}. Enregistrée aussi sur le site.' },
  { method: 'GET', path: '/catalog/seller', auth: false, desc: 'Page publique d’un vendeur : identité, contacts, catégories réellement utilisées. ?id=…' },
  { method: 'GET', path: '/catalog/seller/items', auth: false, desc: 'Offres publiées d’un vendeur, filtrables par type et catégorie, avec pagination par cursor.' },
  { method: 'GET', path: '/catalog/availability', auth: false, desc: 'Disponibilités d’un logement ou d’une offre réservable : ?type=…&id=…&from=…&to=…' },
  { method: 'POST', path: '/reservations/quote', auth: false, desc: 'Devis d’une réservation (nuits, personnes, total) sans rien créer.' },
  { method: 'POST', path: '/reservations', auth: true, desc: 'Confirme une réservation de logement ou de créneau ; prix et disponibilité revérifiés.' },
  { method: 'GET', path: '/cart', auth: true, desc: 'Panier du compte : lignes, quantités, prix, totaux, blocages et compteur.' },
  { method: 'POST', path: '/cart/items', auth: true, desc: 'Ajoute une offre achetable au panier : {type, id, quantity, variant_id?}.' },
  { method: 'PATCH', path: '/cart/items/{line_id}', auth: true, desc: 'Modifie la quantité d’une ligne (0 la retire).' },
  { method: 'DELETE', path: '/cart/items/{line_id}', auth: true, desc: 'Retire une ligne du panier.' },
  { method: 'POST', path: '/cart/checkout', auth: true, desc: 'Valide le panier : stock revérifié, commandes créées, étape de paiement renvoyée.' },
  { method: 'GET', path: '/me/orders/{id}', auth: true, desc: 'Détail privé d’une commande : statuts, lignes, livraison, paiement.' },
  { method: 'GET', path: '/me/reservations/{id}', auth: true, desc: 'Détail privé d’une réservation (logement ou rendez-vous).' },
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
  { method: 'POST', path: '/analytics/events', auth: true, desc: 'Mesure d’usage consentie : {event_id, session_id, event, screen, duration_seconds, platform, app_version, host}. Compte déduit du jeton, insertion idempotente.' },
  { method: 'GET', path: '/admin/analytics', auth: true, desc: 'Statistiques agrégées réservées aux administrateurs : ouvertures, comptes et sessions actifs, durée par session, écrans, pays/villes, domaines navigateur. ?days=30&min_group=5.' },
  { method: 'POST', path: '/admin/analytics/purge', auth: true, desc: 'Purge les événements plus anciens que la rétention (180 jours par défaut).' },
  { method: 'POST', path: '/me/push/devices', auth: true, desc: 'Associe l’installation FCM au compte : {token, provider:"fcm", platform, device_id}. Jeton chiffré au repos, réassignation atomique.' },
  { method: 'DELETE', path: '/me/push/devices/{device_id}', auth: true, desc: 'Désactive la liaison de l’appareil du compte connecté.' },
  { method: 'POST', path: '/push/outbox/run', auth: true, desc: 'Worker d’envoi des notifications système, route de diagnostic : le worker tourne désormais automatiquement (aucune action manuelle requise).' },
  { method: 'GET', path: '/reference/firebase', auth: false, desc: 'Configuration Firebase PUBLIQUE du projet de notifications (projectId, senderId, appId web…). Aucun secret serveur.' },
  { method: 'GET', path: '/admin/push/status', auth: true, desc: 'État réel de Firebase Cloud Messaging : transport, appareils actifs par plateforme, file d’envoi. Réservé aux administrateurs.' },
  { method: 'POST', path: '/admin/push/test', auth: true, desc: 'Envoie une notification de test FCM aux appareils d’un compte : {account_id?, title?, message?}. Réservé aux administrateurs.' },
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
  'Exposer le suivi des réservations avec un rappel avant la date d’arrivée.',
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
    register: `curl -X POST "${API_BASE}?route=auth/register" \\\n  -H "Content-Type: application/json" \\\n  -H "x-zifek-app: android" \\\n  -d '{\n    "role": "commerce",\n    "typecompte": 3,\n    "user_name": "ahmed",\n    "email": "ahmed@exemple.com",\n    "password": "motdepasse",\n    "name": "Ahmed B.",\n    "nomcommerce": "Ahmed Store",\n    "telephone": "+212600000000",\n    "pays": "Maroc",\n    "ville": "Fès"\n  }'`,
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

        {/* Firebase Cloud Messaging : configuration et état */}
        <FirebasePushPanel />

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

        {/* Agent : carte → modal */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Agent mobile : carte puis modal</h2>
              <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
                L’agent ne fabrique aucune fiche : il propose des cartes (type + identifiant). Au clic, la modal
                recharge la fiche réelle du backend — le prix, le stock et le vendeur restent donc toujours à jour.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold self-start whitespace-nowrap">
              <i className="ri-layout-masonry-line"></i>
              zifek.discovery.detail.v1
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-primary-100 text-primary-900 flex items-center justify-center shrink-0">
                  <i className="ri-search-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">1 · L’agent propose</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Une recherche renvoie des cartes légères, mélangeant produits, services et annonces.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=catalog/search
     &q=caftan&type=all&limit=8`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-accent-100 text-accent-900 flex items-center justify-center shrink-0">
                  <i className="ri-window-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">2 · La modal recharge</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Chaque carte porte son <code className="font-mono text-foreground-900">detail_endpoint</code>. La fiche
                complète est demandée à l’ouverture.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=catalog/item
     &type=product&id=100042`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-secondary-100 text-secondary-900 flex items-center justify-center shrink-0">
                  <i className="ri-list-check-2"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">3 · L’app dessine</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                La fiche contient déjà les lignes à afficher : l’application n’invente aucun libellé.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`title, subtitle, image,
price_label, badge, location,
sections[], seller, actions[]`}
              </pre>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">sections · {`{ label, value }`}</p>
              <p className="text-xs text-foreground-700 leading-relaxed">
                Catégorie, type, disponibilité, référence, ville, période de l’annonce… Les lignes vides sont retirées
                côté serveur, donc l’écran reste propre sans filtre à écrire.
              </p>
            </div>
            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">actions · cart / tel / link / route / share</p>
              <p className="text-xs text-foreground-700 leading-relaxed">
                Un produit en rupture ne propose pas « Ajouter au panier » : le bouton vient du serveur, pas d’une
                condition recopiée dans l’application.
              </p>
            </div>
          </div>
        </div>

        {/* Assistant IA : discussions */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Assistant IA : discussions du compte</h2>
              <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
                L’écran « Nouvelle discussion / Historique des chats » de l’application s’appuie sur ces routes. Les
                fils sont les mêmes que le chat du site web : un fil n’est visible que par le compte qui l’a ouvert.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-100 text-primary-900 text-[11px] font-semibold self-start whitespace-nowrap">
              <i className="ri-chat-3-line"></i>
              10 routes · jeton requis
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-secondary-100 text-secondary-900 flex items-center justify-center shrink-0">
                  <i className="ri-history-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">1 · Historique</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Liste des fils, du plus récent au plus ancien, avec aperçu et nombre de messages.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=chat/threads
Authorization: Bearer zfm_…

→ data.threads[] : id, title,
  preview, message_count,
  last_message_at`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-accent-100 text-accent-900 flex items-center justify-center shrink-0">
                  <i className="ri-add-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">2 · Nouvelle discussion</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Le fil est créé côté serveur. Envoyer un message sans identifiant en crée un automatiquement.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`POST ?route=chat/threads
{ "title": "Nouvelle discussion" }

POST ?route=chat/messages
{ "message": "qui es-tu ?" }`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-primary-100 text-primary-900 flex items-center justify-center shrink-0">
                  <i className="ri-send-plane-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">3 · Conversation</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Un message envoyé déclenche la réponse de l’assistant ; les deux sont enregistrés et renvoyés ensemble.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`POST ?route=chat/threads/12/messages
{ "message": "qui es-tu ?" }

→ data.reply.content
  data.messages[] : role, content`}
              </pre>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">role · user / assistant</p>
              <p className="text-xs text-foreground-700 leading-relaxed">
                Le texte est dans <code className="font-mono text-foreground-900">content</code> (et{' '}
                <code className="font-mono text-foreground-900">body</code> pour compatibilité). Les fiches citées par
                l’assistant arrivent dans <code className="font-mono text-foreground-900">cards</code>.
              </p>
            </div>
            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Moteur côté serveur</p>
              <p className="text-xs text-foreground-700 leading-relaxed">
                L’application n’envoie qu’un texte : aucune clé de moteur IA n’est installée sur le téléphone. Si
                l’assistant est indisponible, la route renvoie 502 et le fil reste ouvert pour réessayer.
              </p>
            </div>
          </div>

          {/* Flux en direct */}
          <div className="mt-4 rounded-lg border border-background-200/70 bg-background-100 p-4 md:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-md bg-primary-100 text-primary-900 flex items-center justify-center shrink-0">
                  <i className="ri-flow-chart"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">Flux en direct (SSE)</h3>
              </div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold self-start whitespace-nowrap">
                text/event-stream
              </span>
            </div>
            <p className="text-xs text-foreground-600 leading-relaxed mb-3">
              La même route d’envoi renvoie un flux quand on ajoute{' '}
              <code className="font-mono text-foreground-900">?stream=1</code> (ou l’en-tête{' '}
              <code className="font-mono text-foreground-900">Accept: text/event-stream</code>). Sans cela, elle
              continue de renvoyer le JSON complet, donc rien ne casse dans l’application existante.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`POST ?route=chat/threads/12/messages?stream=1
Authorization: Bearer zfm_…
{ "message": "qui es-tu ?" }

event: start
data: {"thread_id":12}

event: delta
data: {"text":"Je suis "}`}
              </pre>
              <div className="rounded-md bg-background-50 border border-background-200/70 px-4 py-3">
                <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Événements</p>
                <ul className="space-y-1.5 text-xs text-foreground-700 leading-relaxed">
                  <li><code className="font-mono text-foreground-900">start</code> · identifiant du fil</li>
                  <li><code className="font-mono text-foreground-900">delta</code> · fragment de texte à ajouter</li>
                  <li><code className="font-mono text-foreground-900">card</code> · fiche produit / service</li>
                  <li><code className="font-mono text-foreground-900">done</code> · message complet et fiches</li>
                  <li><code className="font-mono text-foreground-900">error</code> · code et message d’erreur</li>
                </ul>
              </div>
            </div>
            <p className="text-[11px] text-foreground-500 mt-3 leading-relaxed">
              Les deux messages (client et assistant) sont enregistrés pendant le flux : un client qui recharge
              l’historique retrouve la conversation, même s’il a fermé l’écran en cours de réponse.
            </p>
          </div>
        </div>

        {/* Contrat v2 : cartes, vendeur, panier, réservations */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Cartes, vendeur, panier et réservations</h2>
              <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
                Une seule forme de carte pour tous les types d’offres, un identifiant vendeur stable, et des actions
                d’achat ou de réservation déclenchées par l’application — sans passer par une phrase adressée à l’agent.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold self-start whitespace-nowrap">
              <i className="ri-price-tag-3-line"></i>
              passerelle 2.6.0
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 mb-4">
            {[
              { key: 'produit', label: 'Produit', from: 'product_items' },
              { key: 'service', label: 'Service', from: 'services' },
              { key: 'annonce', label: 'Annonce', from: 'annonce' },
              { key: 'logement', label: 'Logement', from: 'hebergement_properties' },
              { key: 'offre', label: 'Offre réservable', from: 'booking_services' },
              { key: 'evenement', label: 'Événement', from: 'events' },
            ].map((item) => (
              <div key={item.key} className="rounded-md border border-background-200/70 bg-background-100 px-3 py-2.5">
                <code className="text-[11px] font-mono text-foreground-950">{item.key}</code>
                <p className="text-[11px] text-foreground-500 mt-1">{item.label}</p>
                <p className="text-[10px] text-foreground-400 font-mono mt-0.5 truncate">{item.from}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <h3 className="text-sm font-semibold text-foreground-950 mb-2">Événement SSE « card »</h3>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`{
  "type": "logement",
  "id": 1,
  "title": "appartement mont fleuri",
  "thumbnail_url": "https://…",
  "image_count": 5,
  "price_label": "—",
  "seller": { "id": 265, "name": "fes store" },
  "detail_endpoint": {
    "route": "catalog/item",
    "type": "logement",
    "id": 1
  }
}`}
              </pre>
              <p className="text-[11px] text-foreground-500 mt-2 leading-relaxed">
                Le titre de la carte ouvre la modal. Le nom du vendeur ouvre sa page publique. Aucun lien Markdown
                « Voir la fiche » n’est ajouté quand une carte existe déjà.
              </p>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <h3 className="text-sm font-semibold text-foreground-950 mb-2">Fiche unifiée</h3>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=catalog/item&type=logement&id=1

→ data.type, resource_type, id, title,
  subtitle, description, badge,
  image, gallery[], photos[{url, alt}],
  price, currency, price_label,
  seller{id, name}, location{},
  sections[{label, value}],
  variants[], capacity, availability,
  actions[{key, label, kind, …}]`}
              </pre>
              <p className="text-[11px] text-foreground-500 mt-2 leading-relaxed">
                <code className="font-mono text-foreground-900">gallery</code> contient toutes les photos publiques ;
                <code className="font-mono text-foreground-900">photos</code> ajoute le texte alternatif. Les URL sont
                des HTTPS directs servis par le stockage média (pas d’expiration, donc pas de lien mort).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Page vendeur</p>
              <pre className="text-[11px] font-mono text-foreground-900 leading-relaxed overflow-x-auto whitespace-pre">
{`GET ?route=catalog/seller&id=265
GET ?route=catalog/seller/items
    ?seller_id=265&type=produit
    &category_id=7&cursor=20`}
              </pre>
              <p className="text-[11px] text-foreground-600 mt-2 leading-relaxed">
                Identité, contacts, catégories réellement exploitées et nombre d’offres publiées par type.
              </p>
            </div>
            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Panier et commande</p>
              <pre className="text-[11px] font-mono text-foreground-900 leading-relaxed overflow-x-auto whitespace-pre">
{`POST ?route=cart/items
{ "type": "produit", "id": 100042,
  "quantity": 2 }

PATCH ?route=cart/items/{line_id}
{ "quantity": 3 }

POST ?route=cart/checkout
Idempotency-Key: cmd-2026-0001`}
              </pre>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
            <div className="rounded-md bg-accent-50 border border-accent-100 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-accent-900/70 mb-1.5">Réservation manuelle</p>
              <pre className="text-[11px] font-mono text-foreground-900 leading-relaxed overflow-x-auto whitespace-pre">
{`GET ?route=catalog/availability
    &type=logement&id=1
    &from=2026-12-20&to=2026-12-23

POST ?route=reservations/quote
{ "type": "logement", "id": 1,
  "from": "2026-12-20", "to": "2026-12-23",
  "guests": 2 }

POST ?route=reservations
Idempotency-Key: resa-2026-0001`}
              </pre>
            </div>
            <div className="rounded-md bg-secondary-50 border border-secondary-100 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-secondary-900/70 mb-1.5">Audio et votes</p>
              <pre className="text-[11px] font-mono text-foreground-900 leading-relaxed overflow-x-auto whitespace-pre">
{`POST ?route=chat/tts
{ "message_id": 123 }
→ audio_url, mime_type, expires_in

POST ?route=chat/feedback
{ "message_id": 123, "rating": "up" }
→ message_id, rating, updated_at`}
              </pre>
              <p className="text-[11px] text-foreground-600 mt-2 leading-relaxed">
                Le vote courant est renvoyé dans chaque message de l’historique
                (<code className="font-mono text-foreground-900">feedback.rating</code>), donc les boutons reprennent
                leur état à la réouverture.
              </p>
            </div>
          </div>

          <div className="mt-4 rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Offre réservable ou dossier de réservation ?</p>
            <p className="text-xs text-foreground-700 leading-relaxed">
              Une <strong className="text-foreground-950">offre</strong> (type <code className="font-mono">offre</code>{' '}
              ou <code className="font-mono">logement</code>) est ce que le vendeur propose : elle se consulte et se
              réserve. Le <strong className="text-foreground-950">dossier de réservation</strong> est créé après
              confirmation, il est privé et se lit sur{' '}
              <code className="font-mono text-foreground-900">GET ?route=me/reservations/&#123;id&#125;</code>. Le prix, le
              stock et le créneau sont revérifiés au moment de confirmer, et une clé d’idempotence empêche un double
              dossier en cas de nouvel essai réseau.
            </p>
          </div>

          <div className="mt-3 rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">CORS et précontrôle</p>
            <p className="text-xs text-foreground-700 leading-relaxed">
              <code className="font-mono text-foreground-900">OPTIONS</code> est accepté sur toutes les routes et
              autorise <code className="font-mono text-foreground-900">Authorization</code>,{' '}
              <code className="font-mono text-foreground-900">Content-Type</code>,{' '}
              <code className="font-mono text-foreground-900">x-zifek-app</code>,{' '}
              <code className="font-mono text-foreground-900">x-zifek-version</code> et{' '}
              <code className="font-mono text-foreground-900">Idempotency-Key</code> — nécessaire pour FlutLab Web.
              Le flux SSE est protégé du buffering (<code className="font-mono text-foreground-900">no-transform</code>,{' '}
              <code className="font-mono text-foreground-900">X-Accel-Buffering: no</code>).
            </p>
          </div>
        </div>

        {/* Dictée vocale et photo de profil */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Dictée vocale et photo de profil</h2>
              <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
                Deux routes ouvertes à <strong className="text-foreground-900">tous les comptes</strong>, clients comme
                professionnels. Elles écrivent dans le même stockage média et le même moteur vocal que le site : rien
                n’est dupliqué dans l’application.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold self-start whitespace-nowrap">
              <i className="ri-mic-line"></i>
              passerelle 2.6.0
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-primary-100 text-primary-900 flex items-center justify-center shrink-0">
                  <i className="ri-mic-2-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">POST ?route=chat/transcribe</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Le fichier part dans le champ multipart <code className="font-mono text-foreground-900">audio</code>.
                Formats acceptés : M4A, MP4, MP3, WAV, WebM, OGG, AAC, AMR, 3GP (8 Mo maximum). Un corps JSON avec un
                base64 est également accepté en secours.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`curl -X POST "${API_BASE}?route=chat/transcribe" \\
  -H "Authorization: Bearer zfm_…" \\
  -F "audio=@note.m4a" \\
  -F "language=fr"

→ { "success": true,
    "data": { "text": "je cherche un logement" } }`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-accent-100 text-accent-900 flex items-center justify-center shrink-0">
                  <i className="ri-account-circle-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">POST ?route=me/avatar</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                L’image arrive en base64 (data URL acceptée) avec son nom de fichier. L’URL renvoyée est aussi
                enregistrée sur le compte, donc la photo apparaît immédiatement sur le site web.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`POST ?route=me/avatar
{
  "base64": "data:image/jpeg;base64,/9j/4AAQ…",
  "filename": "avatar.jpg"
}

→ { "data": { "url": "https://…/avatars/…jpg",
                "saved": true } }`}
              </pre>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Erreurs utiles</p>
              <ul className="space-y-1.5 text-xs text-foreground-700 leading-relaxed">
                <li><code className="font-mono text-foreground-900">503 transcribe_unavailable</code> · dictée désactivée côté plateforme</li>
                <li><code className="font-mono text-foreground-900">413 audio_too_large</code> · enregistrement au-delà de 8 Mo</li>
                <li><code className="font-mono text-foreground-900">422 missing_audio</code> · aucun fichier dans « audio »</li>
                <li><code className="font-mono text-foreground-900">413 avatar_rejected</code> · format ou poids d’image refusé</li>
              </ul>
            </div>
            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Règles</p>
              <p className="text-xs text-foreground-700 leading-relaxed">
                Les deux routes exigent le jeton <code className="font-mono text-foreground-900">zfm_…</code> et
                n’utilisent que le compte du jeton : un client ne peut ni dicter pour un autre compte, ni changer la
                photo d’un autre compte. Aucune clé vocale ni clé de stockage n’est installée dans l’application.
              </p>
            </div>
          </div>
        </div>

        {/* Tableau de bord du compte */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Tableau de bord du compte dans l’application</h2>
              <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
                Le bouton « Dashboard » de l’application ouvre un seul écran, alimenté par un seul appel.
                L’identité, les capacités du <code className="font-mono text-foreground-900">typecompte</code>, les
                compteurs, les raccourcis, les menus et les applications arrivent déjà calculés par le serveur.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-100 text-primary-900 text-[11px] font-semibold self-start whitespace-nowrap">
              <i className="ri-dashboard-line"></i>
              passerelle 2.6.0
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-primary-100 text-primary-900 flex items-center justify-center shrink-0">
                  <i className="ri-dashboard-2-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">1 · Accueil</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Un appel unique renvoie l’écran d’accueil complet : aucune donnée n’est recalculée dans l’application.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=me/dashboard
Authorization: Bearer zfm_…

→ data.account.kind
  data.account.capabilities
  data.identity{…}
  data.counters{…}
  data.shortcuts[]
  data.navigation.groups[]
  data.apps.installed[]`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-accent-100 text-accent-900 flex items-center justify-center shrink-0">
                  <i className="ri-time-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">2 · Activité</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Commandes, réservations, rendez-vous et discussions sont fusionnés puis triés du plus récent au plus ancien.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=me/activity
    &type=all&limit=30

→ data.items[] : type, id, title,
  subtitle, date, amount_label,
  status, icon, route,
  detail_endpoint{route, id}`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-secondary-100 text-secondary-900 flex items-center justify-center shrink-0">
                  <i className="ri-user-settings-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">3 · Identité et fichiers</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Le compte modifie lui-même son nom, son e-mail, son téléphone et son adresse, puis sa photo et ses documents.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`PATCH ?route=me
{ "name": "Ahmed B.",
  "email": "ahmed@exemple.com",
  "telephone": "+212600000000",
  "adresse": "12 rue…" }

POST ?route=me/avatar
POST ?route=me/files`}
              </pre>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <h3 className="text-sm font-semibold text-foreground-950 mb-2">Réponse réelle (extrait)</h3>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`{
  "success": true,
  "data": {
    "user_id": 265,
    "account": {
      "typecompte": 6,
      "name": "Client",
      "kind": "client",
      "capabilities": {
        "products": false,
        "services": false,
        "marketplace": false
      }
    },
    "identity": {
      "full_name": "Ahmed B.",
      "email": "ahmed@exemple.com",
      "avatar_url": "https://…",
      "editable_fields": ["name", "email", "telephone"]
    },
    "counters": {
      "orders": 3, "hebergement_reservations": 1,
      "appointments": 0, "conversations": 7,
      "cart_items": 2, "apps_installed": 0
    },
    "cart": { "count": 2, "total_label": "480 MAD" },
    "shortcuts": [ … ],
    "navigation": { "groups": [ … ] },
    "apps": { "installed": [ … ], "store_available": false }
  }
}`}
              </pre>
            </div>

            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Ce que le serveur décide</p>
              <ul className="space-y-1.5 text-xs text-foreground-700 leading-relaxed">
                <li>
                  <code className="font-mono text-foreground-900">kind</code> vaut <code className="font-mono text-foreground-900">client</code> pour{' '}
                  <code className="font-mono text-foreground-900">typecompte = 6</code>, sinon{' '}
                  <code className="font-mono text-foreground-900">commerce</code> : les raccourcis produits, services,
                  AppStore et rendez-vous reçus n’apparaissent que dans le second cas.
                </li>
                <li>
                  <code className="font-mono text-foreground-900">navigation.groups</code> est déjà filtré par{' '}
                  <code className="font-mono text-foreground-900">zifek_navigation_access</code> selon le type de compte.
                </li>
                <li>
                  <code className="font-mono text-foreground-900">alerts</code> signale un panier bloqué (produit retiré,
                  masqué ou stock insuffisant) : l’application n’a pas à comparer les stocks.
                </li>
                <li>
                  L’identifiant du compte vient du jeton <code className="font-mono text-foreground-900">zfm_…</code> :
                  aucun <code className="font-mono text-foreground-900">user_id</code> n’est accepté en paramètre.
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-3 rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Envoi de fichiers et erreurs</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <pre className="text-[11px] font-mono text-foreground-900 leading-relaxed overflow-x-auto whitespace-pre">
{`POST ?route=me/files
{
  "base64": "data:application/pdf;base64,JVBERi0…",
  "filename": "facture.pdf",
  "folder": "documents"
}

→ { "data": { "url": "https://…/facture.pdf",
              "content_type": "application/pdf",
              "size": 48213 } }`}
              </pre>
              <ul className="space-y-1.5 text-xs text-foreground-700 leading-relaxed">
                <li><code className="font-mono text-foreground-900">422 missing_file</code> · aucun contenu base64</li>
                <li><code className="font-mono text-foreground-900">422 missing_filename</code> · nom de fichier absent</li>
                <li><code className="font-mono text-foreground-900">413 file_rejected</code> · extension inconnue ou fichier au-dessus de 15 Mo</li>
                <li><code className="font-mono text-foreground-900">409 email_taken</code> · e-mail déjà utilisé par un autre compte</li>
                <li><code className="font-mono text-foreground-900">409 username_taken</code> · nom d’utilisateur déjà pris</li>
              </ul>
            </div>
          </div>
        </div>

        {/* Sécurité du compte et inscription */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Mot de passe, notifications et appareils</h2>
              <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
                Trois gestes du compte qui existaient uniquement sur le site : changer son mot de passe, lire la
                cloche de notifications et voir les appareils connectés. Ils sont désormais disponibles dans
                l’application, sur le même compte.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold self-start whitespace-nowrap">
              <i className="ri-shield-keyhole-line"></i>
              passerelle 2.6.0
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-primary-100 text-primary-900 flex items-center justify-center shrink-0">
                  <i className="ri-lock-password-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">1 · Mot de passe</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                L’ancien mot de passe est vérifié (bcrypt, ou MD5 historique migré). Le nouveau doit contenir au
                moins 6 caractères et être différent de l’ancien.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`POST ?route=me/password
{
  "current_password": "ancien",
  "new_password": "nouveau-secret",
  "new_password_confirmation": "nouveau-secret"
}

→ { "data": {
      "changed": true,
      "revoked_sessions": 2,
      "current_session_kept": true } }`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-accent-100 text-accent-900 flex items-center justify-center shrink-0">
                  <i className="ri-notification-3-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">2 · Cloche</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                La liste et le compteur des non-lues arrivent ensemble : la pastille de la cloche ne clignote jamais
                toute seule.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=me/notifications&unread=1

→ { "data": {
      "notifications": [ … ],
      "unread_count": 3,
      "total": 12 } }

PATCH ?route=me/notifications
{ "ids": [41, 42] }
{ "all": true }`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-secondary-100 text-secondary-900 flex items-center justify-center shrink-0">
                  <i className="ri-device-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">3 · Appareils</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Chaque connexion crée une session révocable. Un appareil perdu se ferme en un appel, sans toucher
                aux autres.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=me/sessions

→ sessions[{ id, device_name,
    platform, last_used_at,
    current }]

DELETE ?route=me/sessions/18
POST ?route=me/sessions/revoke-others`}
              </pre>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <h3 className="text-sm font-semibold text-foreground-950 mb-2">Inscription : pays, villes et types de compte</h3>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                La page de création de compte n’a qu’un seul appel à faire : les pays portent déjà leurs villes, et
                les types de compte proposés viennent de la table <code className="font-mono text-foreground-900">typecompte</code>.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=reference/locations

→ {
  "pays": [
    {
      "id": 1, "nom": "Maroc", "codepays": 212,
      "monnaie": "MAD", "villes_count": 75,
      "villes": [
        { "id": 1, "nom": "Fes", "codepays": 212 }
      ]
    }
  ],
  "types": [ { "id": 6, "nom": "Client" } ],
  "default_pays": { … }
}`}
              </pre>
            </div>

            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Routes unitaires conservées</p>
              <ul className="space-y-1.5 text-xs text-foreground-700 leading-relaxed">
                <li>
                  <code className="font-mono text-foreground-900">GET ?route=reference/pays</code> · pays ouverts à
                  l’inscription
                </li>
                <li>
                  <code className="font-mono text-foreground-900">GET ?route=reference/villes&amp;codepays=212</code> ·
                  villes d’un pays précis
                </li>
                <li>
                  <code className="font-mono text-foreground-900">GET ?route=reference/typecomptes</code> · types de
                  compte proposés
                </li>
                <li>
                  <code className="font-mono text-foreground-900">GET ?route=reference/signup</code> · tout le
                  formulaire en un appel
                </li>
              </ul>
              <p className="text-[11px] text-foreground-500 mt-3 leading-relaxed">
                Une ville d’un autre pays est refusée (<code className="font-mono text-foreground-900">invalid_ville</code>),
                comme un type de compte absent de la table (<code className="font-mono text-foreground-900">invalid_typecompte</code>).
                Les comptes créés depuis l’application sont tracés dans le journal d’audit du backend
                (<code className="font-mono text-foreground-900">mobile_register</code>).
              </p>
            </div>
          </div>

          <div className="mt-3 rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Parcours complet à tester avec un jeton réel</p>
            <pre className="text-[11px] font-mono text-foreground-900 leading-relaxed overflow-x-auto whitespace-pre">
{`# 1. Inscription (client)  → jeton zfm_…
curl -X POST "${API_BASE}?route=auth/register" \
  -H "Content-Type: application/json" \
  -H "x-zifek-app: android" \
  -d '{ "role": "client", "user_name": "testclient", \
        "email": "test@exemple.com", "password": "motdepasse", \
        "name": "Test Client", "pays_id": 1, "ville_id": 1 }'

# 2. Tableau de bord
curl "${API_BASE}?route=me/dashboard" \
  -H "Authorization: Bearer zfm_…"

# 3. Panier → commande
curl -X POST "${API_BASE}?route=cart/items" \
  -H "Authorization: Bearer zfm_…" -H "Content-Type: application/json" \
  -d '{ "type": "produit", "id": 100042, "quantity": 2 }'

curl -X POST "${API_BASE}?route=cart/checkout" \
  -H "Authorization: Bearer zfm_…" \
  -H "Idempotency-Key: cmd-2026-0001"

# 4. Historique et détail
curl "${API_BASE}?route=me/orders" -H "Authorization: Bearer zfm_…"`}
            </pre>
            <p className="text-[11px] text-foreground-500 mt-2 leading-relaxed">
              La <strong className="text-foreground-900">dictée vocale est active</strong> côté plateforme
              (<code className="font-mono text-foreground-900">whisper_enabled = true</code>), avec le modèle
              <code className="font-mono text-foreground-900"> Systran/faster-whisper-small</code> : la route
              <code className="font-mono text-foreground-900"> POST ?route=chat/transcribe</code> répond donc
              immédiatement pour tout compte connecté.
            </p>
          </div>
        </div>

        {/* Statistiques consenties et notifications de réservation */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Statistiques consenties et notifications de réservation</h2>
              <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
                La mesure d’usage n’est envoyée <strong className="text-foreground-900">qu’après activation volontaire</strong> dans les réglages de l’application.
                Elle se limite à des noms d’écrans et à des domaines : aucune URL complète, aucun contenu de page, aucun cookie.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary-100 text-primary-900 text-[11px] font-semibold self-start whitespace-nowrap">
              <i className="ri-bar-chart-box-line"></i>
              passerelle 2.6.0
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-primary-100 text-primary-900 flex items-center justify-center shrink-0">
                  <i className="ri-line-chart-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">1 · Événement mesuré</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Quatre événements seulement : <code className="font-mono text-foreground-900">app_open</code>,
                <code className="font-mono text-foreground-900"> screen_view</code>,
                <code className="font-mono text-foreground-900"> screen_time</code> et
                <code className="font-mono text-foreground-900"> browser_page</code>.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`POST ?route=analytics/events
Authorization: Bearer zfm_…
{
  "event_id": "e023014a-f126-4eb7-bb98-4085c9051754",
  "session_id": "1d467bd1-57c2-4d3a-bc20-fe3d41a0be5a",
  "event": "screen_time",
  "screen": "dashboard",
  "duration_seconds": 42,
  "platform": "android",
  "app_version": "1.0.0"
}

→ { "data": { "recorded": true,
              "event_id": "e023014a-…" } }`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-accent-100 text-accent-900 flex items-center justify-center shrink-0">
                  <i className="ri-global-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">2 · Domaine navigateur</h3>
              </div>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Seul un nom DNS en minuscules est accepté : ni port, ni chemin, ni paramètres, ni adresse privée.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`POST ?route=analytics/events
{
  "event_id": "…", "session_id": "…",
  "event": "browser_page",
  "host": "example.com"
}

REFUSÉ (422) :
  https://example.com/a?b=1
  example.com:8080
  localhost / 192.168.1.10`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-md bg-secondary-100 text-secondary-900 flex items-center justify-center shrink-0">
                  <i className="ri-shield-user-line"></i>
                </div>
                <h3 className="text-sm font-semibold text-foreground-950">3 · Règles serveur</h3>
              </div>
              <ul className="space-y-1.5 text-xs text-foreground-700 leading-relaxed">
                <li>Compte et date viennent du serveur ; un <code className="font-mono text-foreground-900">user_id</code> envoyé est ignoré.</li>
                <li>Durée limitée à 3600 s, UUID v4 obligatoires, propriétés inconnues refusées (422).</li>
                <li>Limite de 600 événements par heure et par compte.</li>
                <li>Insertion idempotente : renvoyer le même <code className="font-mono text-foreground-900">event_id</code> ne crée pas de doublon.</li>
                <li>Pays et ville lus dans les champs déclarés du compte — jamais l’IP, jamais le GPS.</li>
              </ul>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <h3 className="text-sm font-semibold text-foreground-950 mb-2">Affichage administrateur</h3>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Réservé aux comptes <code className="font-mono text-foreground-900">typecompte</code> 0 ou 1. Les groupes de moins de 5 comptes sont masqués pour empêcher toute réidentification.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=admin/analytics?days=30&min_group=5

→ totals: app_open, screen_view,
   screen_time_seconds, browser_page,
   distinct_accounts, distinct_sessions
   sessions: average_active_seconds,
   median_active_seconds, top[]
   screens[]: screen, views, active_seconds
   countries[] / cities[]
   browser: visits, screen_time_seconds,
   hosts[]
   privacy: masked_groups, retention_days,
   excluded[]`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <h3 className="text-sm font-semibold text-foreground-950 mb-2">Appareils et envoi système</h3>
              <p className="text-xs text-foreground-600 leading-relaxed mb-3">
                Le jeton FCM est chiffré au repos (AES-GCM) et seul son empreinte SHA-256 est indexée. Un appareil qui change de compte est réassigné atomiquement.
              </p>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`POST ?route=me/push/devices
{ "token": "fcm_…", "provider": "fcm",
  "platform": "android",
  "device_id": "pixel-8-…" }

DELETE ?route=me/push/devices/pixel-8-…

POST ?route=push/outbox/run
→ processed, sent, retried, failed,
  disabled_devices`}
              </pre>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Confirmation d’une réservation</p>
              <p className="text-xs text-foreground-700 leading-relaxed">
                Quand un commerce valide un rendez-vous (<code className="font-mono text-foreground-900">PATCH ?route=me/appointments/&#123;id&#125;</code>),
                la transition métier est contrôlée : une entrée est créée dans la cloche du client <em>et</em> un événement dans
                <code className="font-mono text-foreground-900"> zifek_mobile_push_outbox</code>. La clé est stable
                (<code className="font-mono text-foreground-900">reservation_confirmed:appointment:&#123;id&#125;</code>) : un second clic ne crée ni doublon ni second envoi.
              </p>
            </div>
            <div className="rounded-md bg-background-100 border border-background-200/70 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-foreground-500 mb-1.5">Contenu de la notification système</p>
              <p className="text-xs text-foreground-700 leading-relaxed">
                Mode <code className="font-mono text-foreground-900">notification</code> avec des données minimales :
                <code className="font-mono text-foreground-900"> type = reservation_confirmed</code> et l’identifiant de notification.
                Aucune adresse, aucun numéro, aucun détail de réservation dans l’aperçu. Les erreurs transitoires sont réessayées avec temporisation,
                et les jetons invalides sont désactivés automatiquement.
              </p>
            </div>
          </div>

          <div className="mt-3 rounded-md bg-secondary-50 border border-secondary-100 px-4 py-3">
            <p className="text-[11px] uppercase tracking-wide text-secondary-900/70 mb-1.5">Confidentialité, conservation et suppression</p>
            <p className="text-xs text-foreground-700 leading-relaxed">
              <strong className="text-foreground-950">Finalité :</strong> comprendre l’usage de l’application et du navigateur intégré pour l’améliorer.
              <strong className="text-foreground-950"> Conservation :</strong> 180 jours par défaut, purge manuelle via
              <code className="font-mono text-foreground-900"> POST ?route=admin/analytics/purge</code>.
              <strong className="text-foreground-950"> Suppression :</strong> en désactivant la mesure, l’application cesse d’envoyer ; les événements existants sont purgés à l’échéance de rétention.
              Les tables sont privées : <code className="font-mono text-foreground-900">anon</code> et <code className="font-mono text-foreground-900">authenticated</code> n’y ont aucun privilège.
            </p>
          </div>
        </div>

        {/* Ouverture au clic + worker automatique */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Ouverture au clic sur une notification</h2>
              <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
                Le serveur décide de l’écran à ouvrir : une commande mène à sa fiche, un message aux discussions, une
                réservation confirmée à son dossier. L’application n’a aucune règle de navigation à coder — elle lit{' '}
                <code className="font-mono text-foreground-900">target</code> et ouvre l’écran correspondant.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-accent-100 text-accent-900 text-[11px] font-semibold self-start whitespace-nowrap">
              <i className="ri-notification-3-line"></i>
              passerelle 2.6.0
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <h3 className="text-sm font-semibold text-foreground-950 mb-2">Réponse de la cloche</h3>
              <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET ?route=me/notifications&unread=1
Authorization: Bearer zfm_…

→ { "data": {
  "notifications": [
    {
      "id": 41,
      "type": "order",
      "message": "Nouvelle commande…",
      "is_read": false,
      "publication_id": 903,
      "created_at": "2026-12-14T09:12:00Z",
      "target": {
        "screen": "order_detail",
        "api_route": "me/orders/903",
        "web_path": "/mon-compte/orders?order=903",
        "params": { "order_id": 903 },
        "deep_link": "zifek://order_detail/903"
      }
    }
  ],
  "unread_count": 3
} }`}
              </pre>
            </div>

            <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
              <h3 className="text-sm font-semibold text-foreground-950 mb-2">Écrans disponibles</h3>
              <div className="space-y-2 text-xs text-foreground-700 leading-relaxed">
                <div className="rounded-md bg-background-50 border border-background-200/70 px-3 py-2">
                  <code className="font-mono text-foreground-900">order_detail</code> · commande et paiement →{' '}
                  <code className="font-mono text-foreground-900">me/orders/&#123;id&#125;</code>
                </div>
                <div className="rounded-md bg-background-50 border border-background-200/70 px-3 py-2">
                  <code className="font-mono text-foreground-900">reservation_detail</code> · réservation confirmée, rendez-vous →{' '}
                  <code className="font-mono text-foreground-900">me/reservations/&#123;id&#125;</code>
                </div>
                <div className="rounded-md bg-background-50 border border-background-200/70 px-3 py-2">
                  <code className="font-mono text-foreground-900">chat_threads</code> · message, contact →{' '}
                  <code className="font-mono text-foreground-900">chat/threads</code>
                </div>
                <div className="rounded-md bg-background-50 border border-background-200/70 px-3 py-2">
                  <code className="font-mono text-foreground-900">merchant_products</code> · alerte stock →{' '}
                  <code className="font-mono text-foreground-900">me/products</code>
                </div>
                <div className="rounded-md bg-background-50 border border-background-200/70 px-3 py-2">
                  <code className="font-mono text-foreground-900">notification_center</code> · tout le reste →{' '}
                  <code className="font-mono text-foreground-900">me/notifications</code>
                </div>
              </div>
              <p className="text-[11px] text-foreground-500 mt-3 leading-relaxed">
                Les données FCM transportent aussi <code className="font-mono text-foreground-900">screen</code>,{' '}
                <code className="font-mono text-foreground-900">entity_id</code> et{' '}
                <code className="font-mono text-foreground-900">deep_link</code> : un appui sur la notification système
                ouvre donc directement le bon écran, application au premier plan, en arrière-plan ou fermée.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
            <div className="rounded-md bg-primary-50 border border-primary-100 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-primary-900/70 mb-1.5">Worker automatique</p>
              <p className="text-xs text-foreground-700 leading-relaxed">
                La file <code className="font-mono text-foreground-900">zifek_mobile_push_outbox</code> est vidée
                immédiatement après chaque événement métier, puis à chaque requête reçue (au plus une fois toutes les
                20 secondes). Les rappels de réservation partent donc sans action manuelle, même sans tâche planifiée
                côté hébergement. <code className="font-mono text-foreground-900">POST ?route=push/outbox/run</code>{' '}
                ne sert plus qu’au diagnostic.
              </p>
            </div>
            <div className="rounded-md bg-secondary-50 border border-secondary-100 px-4 py-3">
              <p className="text-[11px] uppercase tracking-wide text-secondary-900/70 mb-1.5">Réessais</p>
              <p className="text-xs text-foreground-700 leading-relaxed">
                Une erreur transitoire repasse en attente avec temporisation exponentielle (5 à 360 minutes, abandon
                après 5 tentatives). Un jeton invalide est désactivé sans intervention, et un second clic de validation
                ne crée ni doublon de cloche ni second envoi (clé{' '}
                <code className="font-mono text-foreground-900">reservation_confirmed:appointment:&#123;id&#125;</code>).
              </p>
            </div>
          </div>
        </div>

        {/* Flux SSE complet */}
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-semibold font-heading text-foreground-950">Exemple SSE brut complet</h2>
              <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
                start → delta → card → done. Les cartes arrivent aussi dans{' '}
                <code className="font-mono text-foreground-900">done.resources</code> et dans le message enregistré,
                donc l’historique reste cliquable.
              </p>
            </div>
            <button
              type="button"
              onClick={() => copy(`event: start\ndata: {"thread_id":12,"conversation_id":12}\n\nevent: delta\ndata: {"text":"Voici "}\n\nevent: delta\ndata: {"text":"un logement. "}\n\nevent: card\ndata: {"type":"logement","id":1,"title":"appartement mont fleuri","thumbnail_url":"https://…","seller":{"id":265,"name":"fes store"},"detail_endpoint":{"route":"catalog/item","type":"logement","id":1}}\n\nevent: done\ndata: {"thread_id":12,"message":"Voici un logement.","cards":[ … ],"resources":[ … ]}\n\n`, 'sse')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-background-200/70 text-xs text-foreground-700 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap self-start"
            >
              <i className={copied === 'sse' ? 'ri-check-line' : 'ri-file-copy-line'}></i>
              {copied === 'sse' ? 'Copié' : 'Copier'}
            </button>
          </div>
          <pre className="rounded-md bg-foreground-950 text-background-100 p-4 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`POST ${API_BASE}?route=chat/threads/12/messages?stream=1
Authorization: Bearer zfm_…
Content-Type: application/json

{ "message": "je cherche un logement à Fès" }

── réponse ─────────────────────────────

event: start
data: {"thread_id":12,"conversation_id":12}

event: delta
data: {"text":"Voici "}

event: delta
data: {"text":"un logement. "}

event: card
data: {
  "type": "logement",
  "id": 1,
  "title": "appartement mont fleuri",
  "subtitle": "appartement",
  "thumbnail_url": "https://…",
  "image_count": 5,
  "price": null,
  "price_label": null,
  "currency": "MAD",
  "badge": "Logement",
  "seller": { "id": 265, "name": "fes store" },
  "detail_endpoint": { "route": "catalog/item", "type": "logement", "id": 1 },
  "endpoint": "/catalog/item?type=logement&id=1"
}

event: done
data: {
  "thread_id": 12,
  "conversation_id": 12,
  "conversation_title": "je cherche un logement à Fès",
  "message": "Voici un logement.",
  "cards": [ … ],
  "resources": [ … ]
}`}
          </pre>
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
            <p className="text-xs text-foreground-500 mt-3 leading-relaxed">
              Les listes du formulaire (pays, villes, types de compte) sont servies par{' '}
              <code className="font-mono text-foreground-900">GET /reference/signup</code> : l’application n’en code aucune en dur.
              Le serveur refuse ensuite un pays, une ville ou un{' '}
              <code className="font-mono text-foreground-900">typecompte</code> qui ne vient pas de ces tables
              (<code className="font-mono text-foreground-900">invalid_pays</code>,{' '}
              <code className="font-mono text-foreground-900">invalid_ville</code>,{' '}
              <code className="font-mono text-foreground-900">invalid_typecompte</code>).
              Remplacez <code className="font-mono text-foreground-900">role</code> par{' '}
              <code className="font-mono text-foreground-900">client</code> pour un compte client : seul{' '}
              <code className="font-mono text-foreground-900">nomcommerce</code> et{' '}
              <code className="font-mono text-foreground-900">typecompte</code> deviennent alors inutiles.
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