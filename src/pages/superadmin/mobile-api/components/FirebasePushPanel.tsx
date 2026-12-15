import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// Panneau « Firebase Cloud Messaging » de la page API mobile.
//
// Il documente la configuration PUBLIQUE du projet Firebase de
// notifications, l'état réel de l'envoi serveur (clé présente ou non),
// les appareils enregistrés et la structure à mettre en place côté
// application (Android, iOS, Flutter Web).
//
// Aucune clé privée n'est affichée : le secret d'envoi vit uniquement
// dans les secrets du backend, et cet écran se contente de dire s'il
// est là.
// ─────────────────────────────────────────────────────────────

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDGgsUF0K6BTKFIKxXe9hzeGBdesTqPg1Y',
  authDomain: 'zifekpushnotif.firebaseapp.com',
  projectId: 'zifekpushnotif',
  storageBucket: 'zifekpushnotif.firebasestorage.app',
  messagingSenderId: '709682581966',
  appId: '1:709682581966:web:d2d8e2c471cd3a1dbedb9f',
  measurementId: 'G-VMS9TZSKJM',
};

interface FirebaseStatus {
  configured: boolean;
  transport: string;
  secret_name: string;
  legacy_secret_name: string;
  devices: { enabled: number; total: number; android: number; ios: number };
  outbox: { pending: number; sent: number; failed: number };
}

const TRANSPORT_LABELS: Record<string, { label: string; tone: string }> = {
  fcm_http_v1: { label: 'Clé de service (HTTP v1)', tone: 'bg-primary-100 text-primary-900' },
  fcm_legacy: { label: 'Ancienne clé serveur (héritée)', tone: 'bg-accent-100 text-accent-900' },
  not_configured: { label: 'Clé serveur absente', tone: 'bg-background-200/70 text-foreground-700' },
};

const CONFIG_ROWS: { key: keyof typeof FIREBASE_CONFIG; label: string; hint: string }[] = [
  { key: 'projectId', label: 'Project ID', hint: 'Identifiant du projet, utilisé aussi dans l’URL d’envoi serveur' },
  { key: 'messagingSenderId', label: 'Sender ID', hint: 'Numéro d’expéditeur des messages Firebase' },
  { key: 'appId', label: 'App ID (Web)', hint: 'Application Web — utile pour Flutter Web / navigateur' },
  { key: 'apiKey', label: 'API key (publique)', hint: 'Publique par conception : elle identifie le projet, elle n’autorise rien seule' },
  { key: 'authDomain', label: 'Auth domain', hint: 'Domaine d’authentification Firebase' },
  { key: 'storageBucket', label: 'Storage bucket', hint: 'Stockage Firebase (non utilisé par Zifek)' },
  { key: 'measurementId', label: 'Measurement ID', hint: 'Analytics Firebase (facultatif)' },
];

const ANDROID_STEPS = [
  'Console Firebase → Paramètres du projet → Vos applications → Ajouter une application Android.',
  'Télécharger google-services.json et le placer dans app/ (module application) du projet Flutter.',
  'Ajouter le plugin com.google.gms.google-services dans les fichiers Gradle (racine et app).',
  'Au premier lancement, lire le jeton FCM puis l’envoyer à POST ?route=me/push/devices.',
];

const IOS_STEPS = [
  'Console Firebase → Ajouter une application iOS avec le bundle id exact du projet.',
  'Télécharger GoogleService-Info.plist et l’ajouter à la cible Runner dans Xcode.',
  'Activer la capacité « Push Notifications » et « Background Modes → Remote notifications ».',
  'Téléverser la clé APNs (.p8) dans Firebase → Cloud Messaging.',
];

const FLUTTER_STEPS = [
  'Utiliser firebase_core + firebase_messaging avec la configuration Web ci-dessus.',
  'Demander la permission, puis envoyer le jeton à POST ?route=me/push/devices avec platform adaptée.',
  'Écouter les messages au premier plan, en arrière-plan et application fermée.',
];

export default function FirebasePushPanel() {
  const [status, setStatus] = useState<FirebaseStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!copied) return undefined;
    const timer = setTimeout(() => setCopied(null), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { data, error: invokeError } = await supabase.functions.invoke('send-push', {
          body: { action: 'firebase-status' },
        });
        if (!alive) return;
        if (invokeError || !data) {
          setError('État Firebase indisponible pour le moment.');
          return;
        }
        const payload = data as Record<string, unknown>;
        setStatus({
          configured: payload.configured === true,
          transport: String(payload.transport || 'not_configured'),
          secret_name: String(payload.secret_name || 'FCM_SERVICE_ACCOUNT_JSON'),
          legacy_secret_name: String(payload.legacy_secret_name || 'FCM_SERVER_KEY'),
          devices: {
            enabled: Number((payload.devices as Record<string, unknown>)?.enabled ?? 0),
            total: Number((payload.devices as Record<string, unknown>)?.total ?? 0),
            android: Number((payload.devices as Record<string, unknown>)?.android ?? 0),
            ios: Number((payload.devices as Record<string, unknown>)?.ios ?? 0),
          },
          outbox: {
            pending: Number((payload.outbox as Record<string, unknown>)?.pending ?? 0),
            sent: Number((payload.outbox as Record<string, unknown>)?.sent ?? 0),
            failed: Number((payload.outbox as Record<string, unknown>)?.failed ?? 0),
          },
        });
      } catch {
        if (alive) setError('État Firebase indisponible pour le moment.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const copy = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(key);
    } catch {
      setCopied(null);
    }
  };

  const transport = TRANSPORT_LABELS[status?.transport || 'not_configured'] || TRANSPORT_LABELS.not_configured;

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6 mb-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div>
          <h2 className="text-base font-semibold font-heading text-foreground-950">
            Firebase Cloud Messaging — notifications de l’application
          </h2>
          <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
            Le site et l’application partagent la <strong className="text-foreground-900">même cloche</strong>. Quand
            une commande, un message, une alerte de stock ou une réservation arrive, l’alerte part aussi vers le
            téléphone via Firebase, même application fermée. La clé d’envoi reste côté serveur.
          </p>
        </div>
        <div className="flex flex-col items-start gap-2 shrink-0">
          <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${transport.tone}`}>
            <i className={status?.configured ? 'ri-check-double-line' : 'ri-alert-line'}></i>
            {loading ? 'Vérification…' : transport.label}
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background-100 text-foreground-600 text-[11px]">
            <i className="ri-smartphone-line"></i>
            Projet {FIREBASE_CONFIG.projectId}
          </span>
        </div>
      </div>

      {error && (
        <div className="mb-4 rounded-md border border-accent-200 bg-accent-50 px-4 py-3 text-xs text-accent-900 leading-relaxed">
          {error} Les valeurs publiques ci-dessous restent exactes ; seul l’état en direct n’a pas pu être lu.
        </div>
      )}

      {/* État en direct */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 mb-5">
        <div className="rounded-md bg-background-100 border border-background-200/70 px-3 py-2.5">
          <p className="text-[11px] uppercase tracking-wide text-foreground-500">Envoi serveur</p>
          <p className="text-sm font-semibold text-foreground-950 mt-0.5">
            {loading ? '—' : status?.configured ? 'Actif' : 'À configurer'}
          </p>
        </div>
        <div className="rounded-md bg-background-100 border border-background-200/70 px-3 py-2.5">
          <p className="text-[11px] uppercase tracking-wide text-foreground-500">Appareils actifs</p>
          <p className="text-sm font-semibold text-foreground-950 mt-0.5">
            {loading ? '—' : `${status?.devices.enabled ?? 0} / ${status?.devices.total ?? 0}`}
          </p>
        </div>
        <div className="rounded-md bg-background-100 border border-background-200/70 px-3 py-2.5">
          <p className="text-[11px] uppercase tracking-wide text-foreground-500">Android / iOS</p>
          <p className="text-sm font-semibold text-foreground-950 mt-0.5">
            {loading ? '—' : `${status?.devices.android ?? 0} / ${status?.devices.ios ?? 0}`}
          </p>
        </div>
        <div className="rounded-md bg-background-100 border border-background-200/70 px-3 py-2.5">
          <p className="text-[11px] uppercase tracking-wide text-foreground-500">File d’envoi</p>
          <p className="text-sm font-semibold text-foreground-950 mt-0.5">
            {loading ? '—' : `${status?.outbox.pending ?? 0} en attente`}
          </p>
        </div>
      </div>

      {/* Clé serveur */}
      <div className="rounded-lg border border-background-200/70 bg-background-100 p-4 mb-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground-950">Clé d’envoi (secret serveur)</h3>
            <p className="text-xs text-foreground-600 mt-1 max-w-2xl leading-relaxed">
              Le téléphone ne contient jamais cette clé. Elle se place dans les secrets du backend, sous le nom
              affiché ci-dessous : c’est elle qui autorise l’envoi réel vers Firebase.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowSecret((v) => !v)}
            className="w-8 h-8 flex items-center justify-center rounded-md border border-background-200/70 text-foreground-500 hover:text-foreground-900 transition-colors cursor-pointer shrink-0"
            title={showSecret ? 'Masquer' : 'Afficher les noms de secrets'}
          >
            <i className={showSecret ? 'ri-eye-off-line' : 'ri-eye-line'}></i>
          </button>
        </div>
        <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div className="rounded-md bg-background-50 border border-background-200/70 px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-wide text-foreground-500">Secret recommandé</p>
            <code className="text-xs font-mono text-foreground-900 break-all">
              {showSecret ? 'FCM_SERVICE_ACCOUNT_JSON' : 'FCM_SERVICE_ACCOUNT_••••'}
            </code>
            <p className="text-[11px] text-foreground-500 mt-1 leading-relaxed">
              Contenu du fichier JSON de compte de service (Console Firebase → Paramètres → Comptes de service).
            </p>
          </div>
          <div className="rounded-md bg-background-50 border border-background-200/70 px-3 py-2.5">
            <p className="text-[11px] uppercase tracking-wide text-foreground-500">Ancienne clé (facultative)</p>
            <code className="text-xs font-mono text-foreground-900 break-all">
              {showSecret ? 'FCM_SERVER_KEY' : 'FCM_SERVER_••••'}
            </code>
            <p className="text-[11px] text-foreground-500 mt-1 leading-relaxed">
              Clé serveur historique. Si elle est absente, c’est le compte de service qui est utilisé.
            </p>
          </div>
        </div>
      </div>

      {/* Configuration publique */}
      <div className="rounded-lg border border-background-200/70 bg-background-100 p-4 mb-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-sm font-semibold text-foreground-950">Configuration publique (application)</h3>
          <button
            type="button"
            onClick={() => copy(JSON.stringify(FIREBASE_CONFIG, null, 2), 'cfg')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-background-200/70 text-xs text-foreground-700 hover:bg-background-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <i className={copied === 'cfg' ? 'ri-check-line' : 'ri-file-copy-line'}></i>
            {copied === 'cfg' ? 'Copié' : 'Copier le JSON'}
          </button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {CONFIG_ROWS.map((row) => (
            <div key={row.key} className="rounded-md bg-background-50 border border-background-200/70 px-3 py-2.5 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] uppercase tracking-wide text-foreground-500">{row.label}</p>
                <button
                  type="button"
                  onClick={() => copy(FIREBASE_CONFIG[row.key], row.key)}
                  className="text-foreground-400 hover:text-foreground-900 transition-colors cursor-pointer"
                  title="Copier"
                >
                  <i className={copied === row.key ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                </button>
              </div>
              <code className="text-xs font-mono text-foreground-900 break-all">{FIREBASE_CONFIG[row.key]}</code>
              <p className="text-[11px] text-foreground-500 mt-1 leading-relaxed">{row.hint}</p>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-foreground-500 mt-3 leading-relaxed">
          Cette configuration est <strong className="text-foreground-900">publique par conception</strong> : elle
          identifie le projet Firebase, elle n’autorise aucun envoi. L’application peut aussi la lire sur
          <code className="font-mono text-foreground-900"> GET ?route=reference/firebase</code>.
        </p>
      </div>

      {/* Côté application */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        {[
          { icon: 'ri-android-line', title: 'Android', steps: ANDROID_STEPS, tone: 'bg-primary-100 text-primary-900' },
          { icon: 'ri-apple-line', title: 'iOS', steps: IOS_STEPS, tone: 'bg-secondary-100 text-secondary-900' },
          { icon: 'ri-flutter-line', title: 'Flutter / Flutter Web', steps: FLUTTER_STEPS, tone: 'bg-accent-100 text-accent-900' },
        ].map((group) => (
          <div key={group.title} className="rounded-lg border border-background-200/70 bg-background-100 p-4">
            <div className="flex items-center gap-2 mb-2.5">
              <div className={`w-7 h-7 rounded-md flex items-center justify-center shrink-0 ${group.tone}`}>
                <i className={group.icon}></i>
              </div>
              <h3 className="text-sm font-semibold text-foreground-950">{group.title}</h3>
            </div>
            <ol className="space-y-1.5">
              {group.steps.map((step) => (
                <li key={step} className="flex items-start gap-1.5 text-[11px] text-foreground-700 leading-relaxed">
                  <i className="ri-arrow-right-s-line text-foreground-400 mt-0.5 shrink-0"></i>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>

      {/* Routes */}
      <div className="rounded-lg border border-background-200/70 bg-background-100 p-4">
        <h3 className="text-sm font-semibold text-foreground-950 mb-2">Routes utilisées</h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`POST ?route=me/push/devices
{
  "token": "fcm_…",
  "provider": "fcm",
  "platform": "android",
  "device_id": "pixel-8-2026"
}
→ device enregistré (jeton chiffré au repos)

DELETE ?route=me/push/devices/pixel-8-2026
→ liaison désactivée`}
          </pre>
          <pre className="rounded-md bg-foreground-950 text-background-100 p-3 text-[11px] leading-relaxed font-mono overflow-x-auto whitespace-pre">
{`GET  ?route=reference/firebase
→ configuration publique du projet

GET  ?route=admin/push/status
→ transport, appareils, file d’envoi

POST ?route=admin/push/test
{ "title": "Test", "message": "Bonjour" }
→ envoyé aux appareils du compte

POST ?route=push/outbox/run
→ worker : réessais, jetons invalides`}
          </pre>
        </div>
        <p className="text-[11px] text-foreground-500 mt-3 leading-relaxed">
          Quand un commerce valide une réservation, la cloche du client et l’envoi système sont créés dans la même
          opération, avec une clé stable (<code className="font-mono text-foreground-900">reservation_confirmed:appointment:&#123;id&#125;</code>) :
          un second clic ne produit ni doublon ni second envoi. Les erreurs transitoires sont réessayées, les jetons
          invalides sont désactivés automatiquement.
        </p>
      </div>
    </div>
  );
}