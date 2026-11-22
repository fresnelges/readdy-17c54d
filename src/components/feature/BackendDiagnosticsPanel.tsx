import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  runConnectionDiagnostics,
  backendHost,
  currentOrigin,
  type ConnectionVerdict,
  type DiagnosticReport,
} from '@/lib/connectionDiagnostics';
import { getBackendHealth } from '@/lib/backendFetch';

// ─────────────────────────────────────────────────────────────
// BackendDiagnosticsPanel — surveillance de la liaison au Backend.
//
// Deux niveaux, volontairement séparés :
//   • un état PASSIF, lu en mémoire : il ne génère AUCUNE requête et reflète
//     les vraies requêtes de l'application (dernier succès, dernier échec,
//     limitation de débit, disjoncteur ouvert) ;
//   • un test ACTIF, déclenché par un clic : trois requêtes en lecture seule
//     qui disent si le blocage vient du CORS, du débit, de l'authentification
//     ou du réseau. Jamais de boucle, jamais d'écriture.
// ─────────────────────────────────────────────────────────────

interface Tone {
  bg: string;
  text: string;
  border: string;
  icon: string;
}

const TONES: Record<'ok' | 'warn' | 'bad' | 'idle', Tone> = {
  ok: { bg: 'bg-accent-100', text: 'text-accent-800', border: 'border-accent-300/70', icon: 'text-accent-700' },
  warn: { bg: 'bg-secondary-100', text: 'text-secondary-900', border: 'border-secondary-300/70', icon: 'text-secondary-700' },
  bad: { bg: 'bg-red-50', text: 'text-red-700', border: 'border-red-200', icon: 'text-red-600' },
  idle: { bg: 'bg-background-100', text: 'text-foreground-700', border: 'border-background-200/70', icon: 'text-foreground-500' },
};

function toneFor(verdict: ConnectionVerdict): keyof typeof TONES {
  if (verdict === 'ok') return 'ok';
  if (verdict === 'throttle') return 'warn';
  if (verdict === 'unknown') return 'idle';
  return 'bad';
}

function iconFor(verdict: ConnectionVerdict): string {
  switch (verdict) {
    case 'ok':
      return 'ri-checkbox-circle-line';
    case 'cors':
      return 'ri-shield-keyhole-line';
    case 'unreachable':
      return 'ri-wifi-off-line';
    case 'throttle':
      return 'ri-timer-line';
    case 'auth':
      return 'ri-lock-line';
    case 'offline':
      return 'ri-plug-line';
    case 'server':
      return 'ri-error-warning-line';
    default:
      return 'ri-question-line';
  }
}

function formatTime(ms: number): string {
  if (!ms) return '—';
  const date = new Date(ms);
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

const FAILURE_LABELS: Record<string, string> = {
  none: 'Aucun échec enregistré',
  network: 'Aucune réponse du serveur (réseau / origine)',
  throttle: 'Limitation de débit (HTTP 429)',
  server: 'Réponse serveur en erreur',
  auth: 'Identifiants refusés',
};

export default function BackendDiagnosticsPanel() {
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState(false);
  const [health, setHealth] = useState(() => getBackendHealth());
  const [tick, setTick] = useState(0);

  // Lecture passive : on ne fait que relire l'état en mémoire.
  useEffect(() => {
    const timer = window.setInterval(() => {
      setHealth(getBackendHealth());
      setTick((n) => n + 1);
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);

  const origin = useMemo(() => currentOrigin(), [tick]);
  const host = useMemo(() => backendHost(), []);

  const run = useCallback(async () => {
    setRunning(true);
    try {
      const result = await runConnectionDiagnostics();
      setReport(result);
    } finally {
      setRunning(false);
      setHealth(getBackendHealth());
    }
  }, []);

  const copyOrigin = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(origin);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, [origin]);

  const verdict = report?.verdict ?? 'unknown';
  const tone = TONES[toneFor(verdict)];

  return (
    <div className="rounded-lg border border-background-200/70 bg-background-50 p-4 md:p-5 mb-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
            <i className="ri-links-line text-lg"></i>
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground-950">Connexion au backend</h3>
            <p className="text-[11px] text-foreground-500 mt-0.5 break-all">
              Site&nbsp;: <span className="font-medium text-foreground-800">{origin || '—'}</span>
              {' · '}
              Serveur&nbsp;: <span className="font-medium text-foreground-800">{host || '—'}</span>
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={run}
          disabled={running}
          className="h-9 px-4 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-default inline-flex items-center gap-1.5"
        >
          <i className={running ? 'ri-loader-4-line animate-spin' : 'ri-radar-line'}></i>
          {running ? 'Test en cours…' : 'Tester la connexion'}
        </button>
      </div>

      {/* État passif : reflète les vraies requêtes, sans en émettre */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
        <div className="rounded-lg border border-background-200/70 bg-background-100/40 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wide text-foreground-500">Dernière lecture réussie</p>
          <p className="text-xs font-semibold text-foreground-900 mt-0.5">{formatTime(health.lastSuccessAt)}</p>
        </div>
        <div className="rounded-lg border border-background-200/70 bg-background-100/40 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wide text-foreground-500">Dernier échec</p>
          <p className="text-xs font-semibold text-foreground-900 mt-0.5 break-words">
            {FAILURE_LABELS[health.failureKind] || health.failureKind}
          </p>
        </div>
        <div className="rounded-lg border border-background-200/70 bg-background-100/40 px-3 py-2.5">
          <p className="text-[10px] uppercase tracking-wide text-foreground-500">File réseau</p>
          <p className="text-xs font-semibold text-foreground-900 mt-0.5">
            {health.active} en cours · {health.waiting} en attente
            {health.breakerOpen && <span className="text-red-600"> · pause</span>}
          </p>
        </div>
      </div>

      {!report && (
        <p className="text-[11px] text-foreground-500 mt-3 leading-relaxed">
          Le test envoie trois requêtes en lecture seule, sans jamais modifier de donnée. Il indique si le blocage
          vient de l’autorisation du domaine, du débit, des identifiants ou du réseau.
        </p>
      )}

      {report && (
        <div className="mt-4">
          <div className={`rounded-lg border ${tone.border} ${tone.bg} px-4 py-3.5`}>
            <div className="flex items-start gap-3">
              <i className={`${iconFor(verdict)} text-xl ${tone.icon} mt-0.5`}></i>
              <div className="min-w-0">
                <p className={`text-sm font-semibold ${tone.text}`}>{report.headline}</p>
                <p className={`text-xs ${tone.text} opacity-90 mt-1 leading-relaxed`}>{report.explanation}</p>
                <p className={`text-xs ${tone.text} mt-2 leading-relaxed font-medium`}>{report.advice}</p>
              </div>
            </div>

            {verdict === 'cors' && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <code className="text-[11px] px-2.5 py-1.5 rounded-md bg-background-50 border border-background-200/70 text-foreground-900 break-all">
                  {report.origin}
                </code>
                <button
                  type="button"
                  onClick={copyOrigin}
                  className="h-8 px-3 rounded-full border border-background-300/70 bg-background-50 text-[11px] font-medium text-foreground-800 whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                >
                  <i className={copied ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                  {copied ? 'Copié' : 'Copier l’origine'}
                </button>
              </div>
            )}
          </div>

          <div className="mt-3 space-y-2">
            {report.steps.map((step) => (
              <div
                key={step.id}
                className="flex items-start gap-3 rounded-lg border border-background-200/70 bg-background-50 px-3 py-2.5"
              >
                <i
                  className={`${step.ok ? 'ri-checkbox-circle-fill text-accent-600' : 'ri-close-circle-fill text-red-500'} text-base mt-0.5`}
                ></i>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground-900">{step.label}</p>
                  <p className="text-[11px] text-foreground-500 break-words">{step.detail}</p>
                </div>
                <span className="text-[11px] text-foreground-400 whitespace-nowrap tabular-nums">{step.ms} ms</span>
              </div>
            ))}
          </div>

          <p className="text-[10px] text-foreground-400 mt-3">
            Contrôle effectué à {formatTime(report.finishedAt)} · en-tête d’autorisation renvoyé :{' '}
            {report.allowOrigin || 'absent'} · joignable sans CORS :{' '}
            {report.reachableWithoutCors == null ? 'non testé' : report.reachableWithoutCors ? 'oui' : 'non'}
          </p>
        </div>
      )}
    </div>
  );
}