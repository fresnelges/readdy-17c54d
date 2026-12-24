import { useCallback, useEffect, useState } from 'react';
import {
  deleteConnector,
  listConnectors,
  previewRemoteSource,
  saveConnector,
  syncConnectorNow,
  type ConnectorRecord,
  type IngestLog,
  type MappingSuggestion,
} from '@/lib/referencement';

interface ConnectorSettings {
  resource: string;
  mapping: Record<string, string>;
  constants: Record<string, unknown>;
  transforms: Record<string, unknown>;
  defaults: Record<string, unknown>;
}

interface PullConnectorCardProps {
  apiKey: string;
  settings: ConnectorSettings;
  nameSuggestion: string;
  onUseSample: (sample: Record<string, unknown>, suggestion: MappingSuggestion) => void;
}

export default function PullConnectorCard({
  apiKey,
  settings,
  nameSuggestion,
  onUseSample,
}: PullConnectorCardProps) {
  const [connectors, setConnectors] = useState<ConnectorRecord[]>([]);
  const [logs, setLogs] = useState<IngestLog[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [itemsPath, setItemsPath] = useState('');
  const [method, setMethod] = useState('GET');
  const [headerName, setHeaderName] = useState('');
  const [headerValue, setHeaderValue] = useState('');
  const [remoteSample, setRemoteSample] = useState('');

  const reload = useCallback(async () => {
    if (!apiKey) return;
    setLoading(true);
    try {
      const result = await listConnectors(apiKey);
      setConnectors(result.connectors);
      setLogs(result.logs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lecture des connexions impossible.');
    } finally {
      setLoading(false);
    }
  }, [apiKey]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const headers = () => {
    const map: Record<string, string> = {};
    if (headerName.trim() && headerValue.trim()) map[headerName.trim()] = headerValue.trim();
    return map;
  };

  const preview = async () => {
    setError('');
    setNotice('');
    setRemoteSample('');
    if (!baseUrl.trim()) {
      setError('Indiquez l’adresse de votre API.');
      return;
    }
    setBusy('preview');
    try {
      const result = await previewRemoteSource(apiKey, {
        base_url: baseUrl.trim(),
        items_path: itemsPath.trim(),
        http_method: method,
        headers: headers(),
      });
      const first = result.sample[0];
      if (!first) {
        setError('Le site a répondu, mais aucune ligne n’a été trouvée à ce chemin.');
        return;
      }
      setRemoteSample(JSON.stringify(result.sample, null, 2));
      onUseSample(first, result.suggestion);
      setNotice(`${result.count} ligne(s) lue(s). Correspondance proposée : ${result.suggestion.confidence}% de fiabilité.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Lecture impossible.');
    } finally {
      setBusy('');
    }
  };

  const save = async () => {
    setError('');
    setNotice('');
    if (!apiKey) {
      setError('Vérifiez d’abord votre site pour obtenir une clé API.');
      return;
    }
    setBusy('save');
    try {
      await saveConnector(apiKey, {
        id: editingId ?? undefined,
        name: name.trim() || nameSuggestion || 'Connexion',
        mode: 'pull',
        base_url: baseUrl.trim(),
        items_path: itemsPath.trim(),
        http_method: method,
        headers: headers(),
        resource: settings.resource || 'produits',
        mapping: settings.mapping,
        constants: settings.constants,
        transforms: settings.transforms,
        defaults: settings.defaults,
        active: true,
      });
      setNotice(editingId ? 'Connexion mise à jour.' : 'Connexion enregistrée.');
      setEditingId(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setBusy('');
    }
  };

  const sync = async (id: number) => {
    setError('');
    setNotice('');
    setBusy(`sync-${id}`);
    try {
      const result = await syncConnectorNow(apiKey, id);
      setNotice(`${result.saved} fiche(s) publiée(s) sur ${result.received} lue(s).`);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Synchronisation impossible.');
      await reload();
    } finally {
      setBusy('');
    }
  };

  const remove = async (id: number) => {
    setError('');
    setBusy(`del-${id}`);
    try {
      await deleteConnector(apiKey, id);
      if (editingId === id) setEditingId(null);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy('');
    }
  };

  const startEdit = (connector: ConnectorRecord) => {
    setEditingId(connector.id);
    setName(connector.name);
    setBaseUrl(connector.base_url || '');
    setItemsPath(connector.items_path || '');
    setMethod(connector.http_method || 'GET');
    setRemoteSample('');
  };

  return (
    <div className="rounded-lg border border-background-200/70 overflow-hidden">
      <div className="px-4 py-3 bg-background-100 flex items-center gap-2 flex-wrap">
        <i className="ri-download-cloud-2-line text-secondary-700"></i>
        <span className="text-xs font-semibold text-foreground-900">B · Zifek vient lire votre API</span>
        <span className="ml-auto text-[10px] text-foreground-500">planifié</span>
      </div>

      <div className="p-4 space-y-3">
        <p className="text-xs text-foreground-600">
          Vous exposez une adresse JSON (lecture seule) et Zifek y récupère vos lignes à intervalle régulier.
          La correspondance de l’étape 2 est appliquée à chaque passage.
        </p>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <label className="block min-w-0">
            <span className="block text-[11px] text-foreground-500 mb-1">Nom de la connexion</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={nameSuggestion || 'produits'}
              className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
            />
          </label>
          <label className="block min-w-0">
            <span className="block text-[11px] text-foreground-500 mb-1">Chemin des lignes dans la réponse</span>
            <input
              value={itemsPath}
              onChange={(event) => setItemsPath(event.target.value)}
              placeholder="data.items"
              className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 font-mono text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
            />
          </label>
          <label className="block min-w-0 lg:col-span-2">
            <span className="block text-[11px] text-foreground-500 mb-1">Adresse JSON de votre catalogue</span>
            <input
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://votre-site.com/api/zifek/produits"
              className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
            />
          </label>
          <div className="grid grid-cols-2 gap-2 min-w-0">
            <label className="block min-w-0">
              <span className="block text-[11px] text-foreground-500 mb-1">Méthode</span>
              <select
                value={method}
                onChange={(event) => setMethod(event.target.value)}
                className="w-full min-w-0 h-10 box-border px-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer"
              >
                <option value="GET">GET</option>
                <option value="POST">POST</option>
              </select>
            </label>
            <label className="block min-w-0">
              <span className="block text-[11px] text-foreground-500 mb-1">En-tête</span>
              <input
                value={headerName}
                onChange={(event) => setHeaderName(event.target.value)}
                placeholder="Authorization"
                className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
              />
            </label>
          </div>
          <label className="block min-w-0">
            <span className="block text-[11px] text-foreground-500 mb-1">Valeur de l’en-tête</span>
            <input
              value={headerValue}
              onChange={(event) => setHeaderValue(event.target.value)}
              placeholder="Bearer votre-jeton"
              className="w-full min-w-0 h-10 box-border px-3 rounded-md border border-background-200/70 bg-background-50 font-mono text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
            />
          </label>
        </div>

        {error && <p className="text-xs text-red-700">{error}</p>}
        {notice && <p className="text-xs text-primary-800">{notice}</p>}

        <div className="flex flex-col sm:flex-row gap-2">
          <button
            type="button"
            onClick={preview}
            disabled={busy !== ''}
            className="h-10 px-4 box-border rounded-full border border-background-200/70 text-foreground-700 text-sm font-semibold whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            {busy === 'preview' ? 'Lecture…' : 'Lire un échantillon'}
          </button>
          <button
            type="button"
            onClick={save}
            disabled={busy !== ''}
            className="h-10 px-4 box-border rounded-full bg-foreground-950 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-foreground-800 transition-colors cursor-pointer disabled:opacity-50"
          >
            {busy === 'save' ? 'Enregistrement…' : editingId ? 'Mettre à jour' : 'Enregistrer la connexion'}
          </button>
        </div>

        {remoteSample && (
          <pre className="p-3 rounded-md bg-background-100 border border-background-200/70 text-[10px] leading-relaxed text-foreground-700 overflow-x-auto max-h-52">
{remoteSample}
          </pre>
        )}

        <div className="pt-2">
          <div className="flex items-center justify-between gap-2 mb-2">
            <p className="text-[11px] uppercase tracking-wide text-foreground-400">Connexions enregistrées</p>
            {loading && <i className="ri-loader-4-line animate-spin text-foreground-400 text-xs"></i>}
          </div>

          {connectors.length === 0 ? (
            <p className="text-xs text-foreground-500">Aucune connexion pour l’instant.</p>
          ) : (
            <div className="space-y-2">
              {connectors.map((connector) => (
                <div
                  key={connector.id}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-md border border-background-200/70 bg-background-50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-medium text-foreground-900 truncate">{connector.name}</span>
                      <span className="px-1.5 py-0.5 rounded bg-secondary-100 text-secondary-900 text-[10px]">
                        {connector.resource || 'produits'}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] ${
                          connector.last_sync_status === 'ok'
                            ? 'bg-primary-100 text-primary-800'
                            : connector.last_sync_status === 'error'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-background-100 text-foreground-500'
                        }`}
                      >
                        {connector.last_sync_status === 'ok'
                          ? 'À jour'
                          : connector.last_sync_status === 'error'
                            ? 'Erreur'
                            : 'Jamais synchronisé'}
                      </span>
                    </div>
                    <p className="text-[10px] text-foreground-500 mt-0.5 truncate">
                      {connector.base_url}
                      {connector.last_item_count ? ` · ${connector.last_item_count} fiches` : ''}
                      {connector.last_sync_message ? ` · ${connector.last_sync_message}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => startEdit(connector)}
                      className="h-8 w-8 rounded-md border border-background-200/70 text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer flex items-center justify-center"
                      aria-label="Modifier"
                    >
                      <i className="ri-pencil-line text-xs"></i>
                    </button>
                    <button
                      type="button"
                      onClick={() => sync(connector.id)}
                      disabled={busy !== ''}
                      className="h-8 px-3 rounded-md bg-primary-500 text-white text-[11px] font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {busy === `sync-${connector.id}` ? '…' : 'Synchroniser'}
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(connector.id)}
                      disabled={busy !== ''}
                      className="h-8 w-8 rounded-md border border-background-200/70 text-foreground-500 hover:text-red-700 hover:bg-background-100 transition-colors cursor-pointer flex items-center justify-center"
                      aria-label="Supprimer"
                    >
                      <i className="ri-delete-bin-line text-xs"></i>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {logs.length > 0 && (
          <details className="pt-2">
            <summary className="text-[11px] text-foreground-500 cursor-pointer">Derniers imports</summary>
            <div className="mt-2 space-y-1">
              {logs.slice(0, 8).map((log) => (
                <div key={log.id} className="flex items-center justify-between gap-2 text-[10px] text-foreground-600">
                  <span className="truncate">
                    {log.mode === 'pull' ? 'Lecture' : 'Envoi'} · {log.resource || '—'} · {log.saved}/{log.received} enregistrées
                  </span>
                  <span className={log.status === 'ok' ? 'text-primary-700' : 'text-red-700'}>
                    {log.status === 'ok' ? 'OK' : log.message || 'Erreur'}
                  </span>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  );
}