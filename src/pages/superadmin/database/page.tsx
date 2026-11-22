import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { fetchDbOverview, type DbTable } from '@/lib/dbAdmin';
import { EDGE_FUNCTIONS } from '@/lib/edgeFunctions';
import BackendDiagnosticsPanel from '@/components/feature/BackendDiagnosticsPanel';
import { classifyQueryError, describeQueryError, queryStateLabel } from '@/lib/queryError';
import DocsPanel from './components/DocsPanel';
import ExportPanel from './components/ExportPanel';
import FunctionsPanel from './components/FunctionsPanel';
import MigrationPackagePanel from './components/MigrationPackagePanel';
import TableExplorer from './components/TableExplorer';

export default function SuperAdminDatabasePage() {
  const { user } = useAuth();
  const [tables, setTables] = useState<DbTable[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(async () => {
    if (!user) {
      // Sans profil chargé, on ne reste pas bloqué sur un chargement infini :
      // les panneaux locaux (documentation, fonctions) restent accessibles.
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDbOverview({ userId: user.id, email: user.email });
      setTables(res.tables || []);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalRows = tables.reduce((sum, t) => sum + (t.row_count || 0), 0);
  const identity = user ? { userId: user.id, email: user.email } : null;
  const hasOverview = !error && tables.length > 0;

  return (
    <div className="p-4 md:p-6">
      <div className="mb-6">
        <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">Base de données &amp; API</h2>
        <p className="text-sm text-foreground-500 mt-1">
          Consultation et export de l&apos;intégralité de la base et des Edge Functions du back-end.
        </p>
      </div>

      {/* Bandeau lecture seule */}
      <div className="mb-5 flex items-start gap-3 p-4 bg-secondary-50 border border-secondary-200/70 rounded-lg">
        <i className="ri-lock-2-line text-secondary-700 mt-0.5"></i>
        <div>
          <h4 className="text-sm font-semibold text-foreground-900">Mode lecture seule</h4>
          <p className="text-xs text-foreground-600 leading-relaxed mt-0.5">
            Vous pouvez consulter et télécharger la base et ses fonctions, mais aucune suppression ni modification
            n&apos;est possible depuis cet écran. Utile pour migrer ou sauvegarder l&apos;ensemble ailleurs.
          </p>
        </div>
      </div>

      <BackendDiagnosticsPanel />

      {loading && (
        <div className="flex items-center gap-2 text-xs text-foreground-500 mb-4">
          <i className="ri-loader-4-line animate-spin text-primary-500"></i>
          Lecture du catalogue des tables en cours…
        </div>
      )}

      {!loading && error && (
        <div className="mb-4 rounded-lg border border-secondary-300/70 bg-secondary-50 px-4 py-3.5">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
              <i className="ri-database-2-line text-lg"></i>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground-950">
                {queryStateLabel(classifyQueryError(error))}
              </p>
              <p className="text-xs text-foreground-600 mt-1 leading-relaxed break-words">
                {describeQueryError(error, 'Le catalogue des tables n’a pas pu être récupéré.')}
              </p>
              <p className="text-[11px] text-foreground-500 mt-1.5 leading-relaxed">
                La base n&apos;est pas vide : son catalogue n&apos;a pas pu être lu à cet instant. Le reste de la page
                (documentation, liste des fonctions) reste utilisable ci-dessous, et le test de connexion ci-dessus
                indique la cause exacte.
              </p>
              <button
                type="button"
                onClick={() => void load()}
                className="mt-2.5 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
              >
                <i className="ri-refresh-line"></i>
                Réessayer la lecture
              </button>
            </div>
          </div>
        </div>
      )}

      {hasOverview && (
        <>
          {/* Stats */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 md:gap-4 mb-6">
            <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
              <div className="w-9 h-9 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center mb-2">
                <i className="ri-table-line"></i>
              </div>
              <div className="text-2xl font-bold font-heading text-foreground-950">{tables.length}</div>
              <div className="text-xs text-foreground-500">Tables</div>
            </div>
            <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
              <div className="w-9 h-9 rounded-lg bg-accent-100 text-accent-700 flex items-center justify-center mb-2">
                <i className="ri-terminal-box-line"></i>
              </div>
              <div className="text-2xl font-bold font-heading text-foreground-950">{EDGE_FUNCTIONS.length}</div>
              <div className="text-xs text-foreground-500">Edge Functions</div>
            </div>
            <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
              <div className="w-9 h-9 rounded-lg bg-secondary-100 text-secondary-700 flex items-center justify-center mb-2">
                <i className="ri-list-check-3"></i>
              </div>
              <div className="text-2xl font-bold font-heading text-foreground-950">
                {totalRows.toLocaleString('fr-FR')}
              </div>
              <div className="text-xs text-foreground-500">Lignes (approx.)</div>
            </div>
          </div>

          {identity && (
            <div className="space-y-6 mb-6">
              <MigrationPackagePanel identity={identity} />
              <ExportPanel identity={identity} tables={tables} />
              <TableExplorer identity={identity} tables={tables} />
            </div>
          )}
        </>
      )}

      {/* Panneaux disponibles sans dépendre du catalogue des tables */}
      <div className="space-y-6">
        <DocsPanel />
        <FunctionsPanel />
      </div>
    </div>
  );
}