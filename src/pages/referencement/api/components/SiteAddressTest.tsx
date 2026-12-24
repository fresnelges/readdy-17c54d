import { useMemo, useState } from 'react';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import {
  previewRemoteSource,
  saveConnector,
  syncConnectorNow,
} from '@/lib/referencement';

function hostOf(value: string): string {
  const raw = (value || '').trim();
  if (!raw) return '';
  try {
    return new URL(raw.startsWith('http') ? raw : `https://${raw}`).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

interface TestResult {
  count: number;
  sample: Record<string, unknown>[];
  mapping: Record<string, string>;
}

export default function SiteAddressTest() {
  const { site } = useReferencementSite();
  const [url, setUrl] = useState(site?.site_url || '');
  const [itemsPath, setItemsPath] = useState('');
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState<TestResult | null>(null);
  const [connectorId, setConnectorId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const apiKey = site?.api_key || '';
  const siteHost = hostOf(site?.site_url || '');
  const typedHost = hostOf(url);
  const mismatch = Boolean(siteHost && typedHost && siteHost !== typedHost);
  const sampleFields = useMemo(
    () => Object.keys(result?.sample?.[0] || {}).slice(0, 10),
    [result],
  );
  const mappingEntries = useMemo(
    () => Object.entries(result?.mapping || {}).slice(0, 10),
    [result],
  );

  const test = async () => {
    if (!apiKey) {
      setError("Votre clé API n'est pas disponible : rechargez la page.");
      return;
    }
    if (!typedHost) {
      setError('Entrez l’adresse complète de votre page (ex. https://mon-site.com/api/produits).');
      return;
    }
    setTesting(true);
    setError('');
    setMessage('');
    setResult(null);
    setConnectorId(null);
    try {
      const response = await previewRemoteSource(apiKey, {
        base_url: url.trim(),
        items_path: itemsPath.trim(),
      });
      setResult({
        count: response.count,
        sample: response.sample || [],
        mapping: response.suggestion?.mapping || {},
      });
      if (response.count === 0) {
        setError(
          "L’adresse répond, mais aucune ligne n’a été trouvée. Indiquez le chemin des lignes (ex. items, data, produits).",
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test impossible sur cette adresse.');
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    if (!result || !apiKey) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const connector = await saveConnector(apiKey, {
        name: `Catalogue ${typedHost || 'du site'}`,
        mode: 'pull',
        base_url: url.trim(),
        http_method: 'GET',
        items_path: itemsPath.trim(),
        mapping: result.mapping,
        active: true,
      });
      setConnectorId(connector.id);
      setMessage('Connexion enregistrée. Vous pouvez maintenant importer votre catalogue.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const syncNow = async () => {
    if (!connectorId || !apiKey) return;
    setSyncing(true);
    setError('');
    setMessage('');
    try {
      const outcome = await syncConnectorNow(apiKey, connectorId);
      setMessage(
        `${outcome.saved} fiche(s) importée(s) sur ${outcome.received} trouvée(s)${
          outcome.skipped > 0 ? `, ${outcome.skipped} sans titre ignorée(s)` : ''
        }.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Import impossible.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-6">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-md bg-secondary-100 flex items-center justify-center flex-shrink-0">
          <i className="ri-radar-line text-secondary-900 text-base"></i>
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground-950">Tester directement l’adresse de mon site</h3>
          <p className="text-xs text-foreground-600 mt-1">
            Collez l’adresse de votre page qui contient vos articles, services ou projets, puis testez
            ici. Vous voyez immédiatement combien de lignes Zifek trouve et comment il lit vos champs —
            sans passer par la page Connexion.
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-3 gap-3">
        <div className="lg:col-span-2 min-w-0">
          <label htmlFor="site-test-url" className="block text-[11px] font-semibold text-foreground-800 mb-1">
            Adresse de votre page catalogue
          </label>
          <div className="flex flex-col sm:flex-row gap-2 min-w-0">
            <div className="relative flex-1 min-w-0">
              <i className="ri-links-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
              <input
                id="site-test-url"
                type="url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://mon-site.com/api/produits"
                className="w-full box-border h-10 pl-9 pr-3 rounded-md bg-background-50 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </div>
            <button
              type="button"
              onClick={test}
              disabled={testing}
              className="inline-flex items-center justify-center gap-1.5 h-10 px-4 box-border rounded-full bg-primary-500 text-white text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <i className={testing ? 'ri-loader-4-line animate-spin' : 'ri-play-circle-line'}></i>
              {testing ? 'Test en cours…' : 'Tester'}
            </button>
          </div>
        </div>

        <div className="min-w-0">
          <label htmlFor="site-test-path" className="block text-[11px] font-semibold text-foreground-800 mb-1">
            Chemin des lignes (optionnel)
          </label>
          <input
            id="site-test-path"
            type="text"
            value={itemsPath}
            onChange={(event) => setItemsPath(event.target.value)}
            placeholder="items, data, produits…"
            className="w-full box-border h-10 px-3 rounded-md bg-background-50 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
          />
        </div>
      </div>

      {mismatch && (
        <p className="mt-2 text-[11px] text-accent-800 bg-accent-50 rounded-lg px-3 py-2">
          <i className="ri-information-line mr-1"></i>
          Cette adresse n’est pas sur le domaine déclaré ({siteHost}). Le test fonctionne quand même,
          mais un autre domaine devra être justifié lors de la vérification.
        </p>
      )}

      {result && (
        <div className="mt-3 rounded-lg bg-background-100 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary-100 text-primary-800 text-[11px] font-semibold">
              <i className="ri-checkbox-circle-line text-xs"></i>
              {result.count} ligne{result.count > 1 ? 's' : ''} trouvée{result.count > 1 ? 's' : ''}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-background-50 text-foreground-600 text-[11px]">
              <i className="ri-price-tag-3-line text-xs"></i>
              {mappingEntries.length} champ{mappingEntries.length > 1 ? 's' : ''} reconnu{mappingEntries.length > 1 ? 's' : ''}
            </span>
          </div>

          {sampleFields.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {sampleFields.map((field) => (
                <span key={field} className="px-2 py-0.5 rounded-full bg-background-50 text-[10px] font-mono text-foreground-600">
                  {field}
                </span>
              ))}
            </div>
          )}

          {mappingEntries.length > 0 && (
            <div className="mt-3 space-y-1">
              <p className="text-[11px] font-semibold text-foreground-900">Lecture proposée de vos champs</p>
              {mappingEntries.map(([field, path]) => (
                <div key={field} className="flex items-center gap-1.5 text-[11px] text-foreground-600 min-w-0">
                  <span className="text-foreground-900 font-medium whitespace-nowrap">{field}</span>
                  <i className="ri-arrow-right-line text-foreground-400 text-xs"></i>
                  <code className="font-mono text-[10px] bg-background-50 px-1.5 py-0.5 rounded truncate">{path}</code>
                </div>
              ))}
            </div>
          )}

          {result.count > 0 && (
            <div className="mt-3 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={save}
                disabled={saving || connectorId !== null}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-4 box-border rounded-full border border-background-200/70 bg-background-50 text-foreground-800 text-xs font-semibold whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <i className={saving ? 'ri-loader-4-line animate-spin' : 'ri-save-3-line'}></i>
                {connectorId ? 'Connexion enregistrée' : 'Enregistrer cette connexion'}
              </button>
              {connectorId !== null && (
                <button
                  type="button"
                  onClick={syncNow}
                  disabled={syncing}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-4 box-border rounded-full bg-accent-500 text-white text-xs font-semibold whitespace-nowrap hover:bg-accent-600 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <i className={syncing ? 'ri-loader-4-line animate-spin' : 'ri-download-cloud-2-line'}></i>
                  Importer maintenant
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {message && <p className="mt-3 text-[11px] text-primary-800">{message}</p>}
      {error && <p className="mt-3 text-[11px] text-red-700">{error}</p>}

      {site && site.status !== 'verified' && (
        <p className="mt-3 text-[11px] text-foreground-600">
          <i className="ri-information-line mr-1"></i>
          L’import est possible en brouillon avant la vérification ; les fiches ne seront visibles dans
          le chat IA qu’après validation de votre site.
        </p>
      )}
    </section>
  );
}