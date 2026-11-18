import { useState } from 'react';
import { testWorldLifeApi, type Wl3dHealth } from '@/lib/worldLife';

const VERDICTS: Record<string, { label: string; tone: string; icon: string; hint: string }> = {
  ready: {
    label: 'Connexion opérationnelle',
    tone: 'bg-primary-100 text-primary-900',
    icon: 'ri-checkbox-circle-line',
    hint: 'Le jeu peut lire vos boutiques et vos catalogues dès maintenant.',
  },
  empty: {
    label: 'Connexion opérationnelle — aucune boutique active',
    tone: 'bg-secondary-100 text-secondary-900',
    icon: 'ri-information-line',
    hint: 'L’API répond correctement, mais aucune boutique n’a encore autorisé sa diffusion.',
  },
  key_missing: {
    label: 'Clé serveur manquante',
    tone: 'bg-accent-100 text-accent-900',
    icon: 'ri-key-2-line',
    hint: 'Enregistrez la clé WL3D_API_KEY dans les secrets du Backend, puis relancez le test.',
  },
  key_rejected: {
    label: 'Clé refusée',
    tone: 'bg-accent-100 text-accent-900',
    icon: 'ri-lock-unlock-line',
    hint: 'La clé envoyée par le jeu ne correspond pas à celle du Backend. Elles doivent être identiques.',
  },
  unreachable: {
    label: 'API injoignable',
    tone: 'bg-red-50 text-red-700',
    icon: 'ri-close-circle-line',
    hint: 'La fonction serveur ne répond pas. Vérifiez qu’elle est bien déployée.',
  },
};

function statusTone(status: number): string {
  if (status >= 200 && status < 300) return 'bg-primary-100 text-primary-900';
  if (status === 0) return 'bg-red-50 text-red-700';
  return 'bg-accent-100 text-accent-900';
}

export default function WorldLifeApiHealthCard() {
  const [loading, setLoading] = useState(false);
  const [health, setHealth] = useState<Wl3dHealth | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const run = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await testWorldLifeApi();
      setHealth(result);
    } catch (err: unknown) {
      setHealth(null);
      setError(err instanceof Error ? err.message : 'Le test a échoué.');
    } finally {
      setLoading(false);
    }
  };

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      window.setTimeout(() => setCopied(''), 2000);
    } catch {
      setError('La copie automatique a échoué.');
    }
  };

  const verdict = health ? VERDICTS[health.verdict] || VERDICTS.unreachable : null;
  const config = health?.recommended_config;

  return (
    <section className="bg-background-50 border border-background-200/70 rounded-lg">
      <div className="px-5 pt-5 pb-4 border-b border-background-200/70 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-9 h-9 rounded-md bg-primary-100 flex items-center justify-center flex-shrink-0">
            <i className="ri-plug-line text-primary-700 text-base"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground-950">Connexion à l’API du jeu</h3>
            <p className="text-xs text-foreground-500 mt-1 leading-relaxed">
              Lancez un test réel : le serveur interroge l’API comme le fera le jeu, puis affiche le statut en direct.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void run()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
        >
          {loading ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-flashlight-line"></i>}
          {loading ? 'Test en cours…' : 'Tester la connexion API'}
        </button>
      </div>

      <div className="p-5">
        {error && (
          <p className="mb-3 text-[11px] text-red-600 flex items-start gap-1">
            <i className="ri-error-warning-line mt-0.5"></i><span>{error}</span>
          </p>
        )}

        {!health && !error && !loading && (
          <div className="rounded-md bg-background-100/70 p-3">
            <p className="text-[11px] text-foreground-600 leading-relaxed">
              Le test vérifie trois points : le service répond, la clé serveur est présente, et la liste des boutiques
              consentantes est bien accessible. Aucune clé n’est affichée ni transmise au navigateur.
            </p>
          </div>
        )}

        {health && verdict && (
          <div className="space-y-3">
            <div className={`rounded-md px-3 py-2.5 flex items-start gap-2`}>
              <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold whitespace-nowrap ${verdict.tone}`}>
                <i className={verdict.icon}></i>{verdict.label}
              </span>
            </div>
            <p className="text-[11px] text-foreground-600 leading-relaxed">{verdict.hint}</p>

            <div className="grid grid-cols-3 gap-2">
              {[
                { label: 'Clé serveur', value: health.key_configured ? 'Présente' : 'Absente', icon: 'ri-key-2-line' },
                { label: 'Boutiques actives', value: String(health.active_partnerships), icon: 'ri-store-3-line' },
                { label: 'Cible du test', value: health.checks[1]?.status ? `HTTP ${health.checks[1].status}` : '—', icon: 'ri-route-line' },
              ].map((item) => (
                <div key={item.label} className="rounded-md bg-background-100/70 p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[10px] text-foreground-500">{item.label}</p>
                    <i className={`${item.icon} text-[11px] text-primary-500`}></i>
                  </div>
                  <p className="text-xs font-bold text-foreground-950 mt-1 truncate">{item.value}</p>
                </div>
              ))}
            </div>

            <ul className="divide-y divide-background-200/70 border border-background-200/70 rounded-md overflow-hidden">
              {health.checks.map((check) => (
                <li key={check.url} className="px-3 py-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-foreground-900">{check.label}</p>
                      <p className="text-[10px] text-foreground-500 break-all mt-0.5">{check.url}</p>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <span className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-bold ${statusTone(check.status)}`}>
                        {check.status === 0 ? 'échec' : `HTTP ${check.status}`}
                      </span>
                      <p className="text-[9px] text-foreground-400 mt-0.5">{check.duration_ms} ms</p>
                    </div>
                  </div>
                  {check.error && <p className="text-[10px] text-red-600 mt-1">{check.error}</p>}
                </li>
              ))}
            </ul>

            {config && (
              <div className="rounded-md bg-secondary-100/60 p-3 space-y-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-secondary-900">
                  À saisir dans la configuration du jeu
                </p>
                {[
                  { label: 'URL de l’API', value: config.api_url },
                  { label: 'Chemin des boutiques', value: config.stores_path },
                  { label: 'Chemin des produits', value: config.products_path },
                  { label: 'En-tête d’authentification', value: config.auth_header },
                  { label: 'Nom du secret backend', value: config.secret_name },
                ].map((row) => (
                  <div key={row.label} className="flex items-center gap-2">
                    <span className="text-[10px] text-secondary-900/70 w-[42%] flex-shrink-0">{row.label}</span>
                    <button
                      type="button"
                      onClick={() => void copy(row.value, row.label)}
                      className="flex-1 min-w-0 text-left px-2 py-1 rounded bg-background-50/80 text-[10px] text-foreground-800 break-all hover:bg-background-100 transition-colors cursor-pointer"
                    >
                      {copied === row.label ? 'Copié' : row.value}
                    </button>
                  </div>
                ))}
                <p className="text-[10px] text-secondary-900/70 leading-relaxed pt-1">
                  La « clé publique (repli) » doit rester vide : la clé ne vit que dans les secrets du Backend.
                </p>
              </div>
            )}

            <p className="text-[10px] text-foreground-400 leading-relaxed">{health.note}</p>
          </div>
        )}
      </div>
    </section>
  );
}