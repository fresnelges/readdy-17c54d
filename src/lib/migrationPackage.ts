import JSZip from 'jszip';
import { runDatabaseExport, triggerBlobDownload, type CallerIdentity } from '@/lib/dbAdmin';
import { listEdgeFunctionSources } from '@/lib/edgeFunctionSources';
import { buildZifekPlatformDoc, ZIFEK_PLATFORM_DOC_FILENAME } from '@/lib/zifekPlatformDoc';

// ─────────────────────────────────────────────────────────────
// Paquet complet de migration Zifek.
//
// Assemble en un seul téléchargement :
//   1. la documentation complète de la plateforme (.md) ;
//   2. l'export PostgreSQL de la base (structure + données) ;
//   3. l'export MySQL de la base ;
//   4. le schéma seul en JSON (lisible par un agent de code) ;
//   5. le code source de TOUTES les Edge Functions ;
//   6. un README + un manifeste qui expliquent l'ordre de reconstruction.
//
// Le ZIP obtenu est autonome : il suffit de le remettre à un agent de code
// (Claude Code, Codex…) pour reconstruire Zifek ailleurs.
// ─────────────────────────────────────────────────────────────

export type MigrationStepKey = 'doc' | 'sql' | 'mysql' | 'json' | 'functions' | 'bundle';

export type MigrationStepStatus = 'pending' | 'running' | 'done' | 'error';

export interface MigrationStep {
  key: MigrationStepKey;
  label: string;
  status: MigrationStepStatus;
  detail?: string;
}

export const MIGRATION_STEPS: { key: MigrationStepKey; label: string }[] = [
  { key: 'doc', label: 'Documentation complète de la plateforme' },
  { key: 'sql', label: 'Export PostgreSQL (structure + données)' },
  { key: 'mysql', label: 'Export MySQL de secours' },
  { key: 'json', label: 'Schéma et données en JSON' },
  { key: 'functions', label: 'Code source des Edge Functions' },
  { key: 'bundle', label: 'Assemblage de l’archive ZIP' },
];

export interface MigrationPackageResult {
  filename: string;
  sizeBytes: number;
  tableCount: number;
  functionCount: number;
  docSizeKb: number;
}

const README = [
  '# Zifek — Paquet complet de migration',
  '',
  'Ce dossier contient tout ce qu’il faut pour reconstruire la plateforme Zifek',
  'ailleurs (ou pour la confier à un agent de code : Claude Code, Codex, etc.).',
  '',
  '## Contenu',
  '',
  '| Fichier | Rôle |',
  '| --- | --- |',
  `| \`${ZIFEK_PLATFORM_DOC_FILENAME}\` | Documentation fonctionnelle et technique complète |`,
  '| `database/zifek-postgresql.sql` | Export PostgreSQL (schéma + données) |',
  '| `database/zifek-mysql.sql` | Export MySQL (compatibilité) |',
  '| `database/zifek-schema-donnees.json` | Schéma et données lisibles par un agent |',
  '| `supabase/functions/<slug>/index.ts` | Code source de chaque Edge Function |',
  '| `MANIFESTE.json` | Inventaire machine (tables, fonctions, horodatage) |',
  '',
  '## Ordre de reconstruction recommandé',
  '',
  '1. Créer un projet Backend (Readdy Backend ou Supabase).',
  '2. Importer `database/zifek-postgresql.sql` : il crée les tables puis insère les données.',
  '3. Recréer les secrets (clés IA, FeexPay, SMTP, stockage) — ils ne sont JAMAIS exportés.',
  '4. Redéployer les Edge Functions :',
  '',
  '```bash',
  'supabase functions deploy <slug>',
  '# fonction publique (sans JWT) :',
  'supabase functions deploy <slug> --no-verify-jwt',
  '```',
  '',
  '5. Configurer les variables d’environnement du frontend',
  '   (`VITE_PUBLIC_SUPABASE_URL`, `VITE_PUBLIC_SUPABASE_ANON_KEY`).',
  '6. Lire `' + ZIFEK_PLATFORM_DOC_FILENAME + '` pour les flux métier (paiements, IA, parrainage, notifications).',
  '',
  '## Avertissements',
  '',
  '- Les mots de passe sont exportés **hachés** (bcrypt/MD5) : ils restent utilisables tels quels.',
  '- Les secrets d’API ne figurent dans aucun fichier : ils doivent être reconfigurés.',
  '- Les fichiers du stockage (images, documents) ne sont pas inclus : seule la structure est exportée.',
  '',
].join('\n');

/** Construit et télécharge le paquet complet de migration. */
export async function buildMigrationPackage(
  identity: CallerIdentity,
  onStep?: (steps: MigrationStep[]) => void,
): Promise<MigrationPackageResult> {
  const steps: MigrationStep[] = MIGRATION_STEPS.map((s) => ({ ...s, status: 'pending' }));
  const report = () => onStep?.(steps.map((s) => ({ ...s })));
  const setStep = (key: MigrationStepKey, status: MigrationStepStatus, detail?: string) => {
    const target = steps.find((s) => s.key === key);
    if (target) {
      target.status = status;
      target.detail = detail;
    }
    report();
  };

  report();
  const zip = new JSZip();
  const now = new Date();
  const stamp = now.toISOString().slice(0, 10);

  // 1. Documentation
  setStep('doc', 'running');
  const doc = buildZifekPlatformDoc();
  const docKb = Math.max(1, Math.round(new Blob([doc]).size / 1024));
  zip.file(ZIFEK_PLATFORM_DOC_FILENAME, doc);
  setStep('doc', 'done', `${docKb} Ko`);

  // 2. Export PostgreSQL
  setStep('sql', 'running');
  const pg = await runDatabaseExport(identity, 'sql');
  if (!pg.content) throw new Error('L’export PostgreSQL est vide.');
  zip.file('database/zifek-postgresql.sql', pg.content);
  setStep('sql', 'done', `${Math.max(1, Math.round(new Blob([pg.content]).size / 1024))} Ko`);

  // 3. Export MySQL (secours)
  setStep('mysql', 'running');
  try {
    const mysql = await runDatabaseExport(identity, 'mysql');
    if (mysql.content) {
      zip.file('database/zifek-mysql.sql', mysql.content);
      setStep('mysql', 'done', `${Math.max(1, Math.round(new Blob([mysql.content]).size / 1024))} Ko`);
    } else {
      setStep('mysql', 'error', 'Export MySQL indisponible');
    }
  } catch {
    setStep('mysql', 'error', 'Export MySQL indisponible');
  }

  // 4. JSON (schéma + données)
  setStep('json', 'running');
  let tableCount = 0;
  try {
    const json = await runDatabaseExport(identity, 'json');
    if (json.content) {
      zip.file('database/zifek-schema-donnees.json', json.content);
      try {
        const parsed = JSON.parse(json.content) as { tables?: unknown[] };
        tableCount = Array.isArray(parsed.tables) ? parsed.tables.length : 0;
      } catch {
        tableCount = 0;
      }
      setStep('json', 'done', tableCount ? `${tableCount} tables` : undefined);
    } else {
      setStep('json', 'error', 'Export JSON vide');
    }
  } catch {
    setStep('json', 'error', 'Export JSON indisponible');
  }

  // 5. Edge Functions
  setStep('functions', 'running');
  const functions = listEdgeFunctionSources();
  functions.forEach((fn) => {
    zip.file(`supabase/functions/${fn.slug}/index.ts`, fn.source);
  });
  setStep('functions', 'done', `${functions.length} fonctions`);

  // 6. Assemblage
  setStep('bundle', 'running');
  zip.file('README.md', README);
  zip.file(
    'MANIFESTE.json',
    JSON.stringify(
      {
        export: 'zifek-migration-package',
        generated_at: now.toISOString(),
        database: {
          postgresql: 'database/zifek-postgresql.sql',
          mysql: 'database/zifek-mysql.sql',
          json: 'database/zifek-schema-donnees.json',
          tables: tableCount,
        },
        edge_functions: functions.map((fn) => ({
          slug: fn.slug,
          source_path: `supabase/functions/${fn.slug}/index.ts`,
          bytes: new Blob([fn.source]).size,
        })),
        documentation: ZIFEK_PLATFORM_DOC_FILENAME,
        secrets_included: false,
        storage_files_included: false,
      },
      null,
      2,
    ),
  );

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  const filename = `zifek-paquet-migration-${stamp}.zip`;
  triggerBlobDownload(filename, blob);
  setStep('bundle', 'done', `${Math.max(1, Math.round(blob.size / 1024))} Ko`);

  return {
    filename,
    sizeBytes: blob.size,
    tableCount,
    functionCount: functions.length,
    docSizeKb: docKb,
  };
}