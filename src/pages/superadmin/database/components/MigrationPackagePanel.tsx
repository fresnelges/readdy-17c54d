import { useState } from 'react';
import type { CallerIdentity } from '@/lib/dbAdmin';
import {
  MIGRATION_STEPS,
  buildMigrationPackage,
  type MigrationPackageResult,
  type MigrationStep,
} from '@/lib/migrationPackage';

// ─────────────────────────────────────────────────────────────
// Paquet complet de migration : un seul ZIP contenant la base,
// les Edge Functions et la documentation, prêt à être remis à un
// agent de code pour reconstruire Zifek.
// ─────────────────────────────────────────────────────────────

interface Props {
  identity: CallerIdentity;
}

const STATUS_ICON: Record<MigrationStep['status'], string> = {
  pending: 'ri-checkbox-blank-circle-line text-foreground-300',
  running: 'ri-loader-4-line animate-spin text-primary-500',
  done: 'ri-checkbox-circle-line text-accent-600',
  error: 'ri-error-warning-line text-red-500',
};

export default function MigrationPackagePanel({ identity }: Props) {
  const [steps, setSteps] = useState<MigrationStep[]>(
    MIGRATION_STEPS.map((s) => ({ ...s, status: 'pending' as const })),
  );
  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<MigrationPackageResult | null>(null);

  const start = async () => {
    setRunning(true);
    setError('');
    setResult(null);
    try {
      const res = await buildMigrationPackage(identity, setSteps);
      setResult(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de préparer le paquet de migration.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="bg-background-50 border border-primary-200/70 rounded-lg p-5">
      <div className="flex flex-col lg:flex-row lg:items-start gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-primary-500 text-background-50 flex items-center justify-center flex-shrink-0">
            <i className="ri-archive-2-line text-lg"></i>
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground-950">Paquet complet de migration</h3>
            <p className="text-xs text-foreground-500 mt-0.5 leading-relaxed max-w-2xl">
              Prépare <strong>une seule archive ZIP</strong> contenant l’export complet de la base
              (PostgreSQL + MySQL + JSON), le code source de toutes les Edge Functions et la
              documentation de la plateforme. C’est le dossier à remettre à Claude Code, Codex ou
              à un autre agent pour reconstruire Zifek à l’identique.
            </p>
          </div>
        </div>

        <button
          onClick={start}
          disabled={running}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 transition-colors cursor-pointer flex-shrink-0"
        >
          {running ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-download-2-line"></i>}
          {running ? 'Préparation…' : 'Préparer le paquet complet'}
        </button>
      </div>

      {/* Progression */}
      <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {steps.map((step) => (
          <div
            key={step.key}
            className={`flex items-center gap-2 px-3 py-2 rounded-md border text-xs ${
              step.status === 'done'
                ? 'border-accent-200 bg-accent-50'
                : step.status === 'error'
                  ? 'border-red-200 bg-red-50'
                  : 'border-background-200/70 bg-background-100/60'
            }`}
          >
            <i className={`${STATUS_ICON[step.status]} text-sm`}></i>
            <span className="min-w-0 flex-1 truncate text-foreground-700">{step.label}</span>
            {step.detail && (
              <span className="text-[10px] text-foreground-400 whitespace-nowrap">{step.detail}</span>
            )}
          </div>
        ))}
      </div>

      {result && (
        <div className="mt-4 p-3 rounded-lg bg-accent-50 border border-accent-200 text-xs text-accent-900 flex items-start gap-2">
          <i className="ri-checkbox-circle-line mt-0.5"></i>
          <div className="min-w-0">
            <p className="font-semibold break-words">
              Archive prête : {result.filename} ({Math.max(1, Math.round(result.sizeBytes / 1024)).toLocaleString('fr-FR')} Ko)
            </p>
            <p className="text-accent-900/80 mt-0.5">
              {result.tableCount || '—'} table(s) exportée(s), {result.functionCount} fonction(s) et la
              documentation ({result.docSizeKb} Ko). Le fichier a été placé dans le dossier
              « Téléchargements » de votre appareil.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
          <i className="ri-error-warning-line mt-0.5"></i>
          <div className="min-w-0">
            <p className="font-semibold break-words">La préparation a échoué.</p>
            <p className="mt-0.5 break-words">{error}</p>
            <button
              onClick={start}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-600 text-white text-[11px] font-semibold whitespace-nowrap hover:bg-red-700 transition-colors cursor-pointer"
            >
              <i className="ri-refresh-line"></i>
              Réessayer
            </button>
          </div>
        </div>
      )}

      <p className="text-[11px] text-foreground-400 mt-3 flex items-start gap-1.5">
        <i className="ri-information-line mt-0.5"></i>
        Les clés API et les fichiers du stockage ne sont pas inclus pour des raisons de sécurité ;
        la procédure de reconfiguration figure dans le README de l’archive.
      </p>
    </div>
  );
}