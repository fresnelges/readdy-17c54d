import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';

interface EngineConfig {
  baseUrl: string;
  workspaceSlug: string;
  hasApiKey: boolean;
  apiKeyHint: string | null;
  apiKeySource: string | null;
  updatedAt: string | null;
}

interface WorkspaceItem {
  slug: string;
  name: string;
  chatProvider: string | null;
  chatModel: string | null;
}

interface AdminResponse {
  ok?: boolean;
  message?: string;
  error?: { code?: string; message?: string } | string;
  config?: EngineConfig;
  workspaces?: WorkspaceItem[];
  workspaceFound?: boolean | null;
  httpStatus?: number;
}

/** Message d'erreur réel renvoyé par la fonction backend. */
async function extractFunctionError(fnError: unknown): Promise<string> {
  const err = fnError as { message?: string; context?: Response } | null;
  let message = err?.message || 'Opération impossible.';
  try {
    const ctx = err?.context;
    if (ctx && typeof ctx.clone === 'function') {
      const text = await ctx.clone().text();
      if (text) {
        try {
          const parsed = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
          const nested = typeof parsed.error === 'object' ? parsed.error?.message : parsed.error;
          if (nested || parsed.message) message = String(nested || parsed.message);
        } catch {
          if (text.length < 240 && !text.includes('<')) message = text;
        }
      }
    }
  } catch {
    /* message générique conservé */
  }
  return message;
}

/**
 * Carte « AnythingLLM (VPS) » du Super Admin → Paramètres.
 *
 * Elle permet de renseigner l'URL du VPS, la clé API et le workspace, puis de
 * TESTER RÉELLEMENT la connexion : le bouton interroge l'API du VPS
 * (GET /api/v1/workspaces) pour valider la clé et lister les workspaces
 * disponibles, à sélectionner en un clic.
 *
 * 🔒 La clé API est transmise au backend sécurisé et n'est jamais relue par
 *    le navigateur (seul un aperçu masqué est affiché).
 */
export default function AnythingLlmSettings() {
  const { user } = useAuth();
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [workspaceSlug, setWorkspaceSlug] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [config, setConfig] = useState<EngineConfig | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [workspaceFound, setWorkspaceFound] = useState<boolean | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const callAdmin = useCallback(
    async (body: Record<string, unknown>): Promise<AdminResponse> => {
      const { data, error: fnError } = await supabase.functions.invoke('anythingllm-admin', {
        body: { ...body, userId: user?.id ?? null },
      });
      if (fnError) throw new Error(await extractFunctionError(fnError));
      return (data || {}) as AdminResponse;
    },
    [user?.id],
  );

  const loadConfig = useCallback(async () => {
    if (!user?.id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const payload = await callAdmin({ action: 'get' });
      const next = payload.config || null;
      setConfig(next);
      if (next) {
        setBaseUrl(next.baseUrl || '');
        setWorkspaceSlug(next.workspaceSlug || '');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de lire la configuration du moteur.');
    } finally {
      setLoading(false);
    }
  }, [user?.id, callAdmin]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const save = async () => {
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const payload = await callAdmin({
        action: 'save',
        baseUrl: baseUrl.trim(),
        workspaceSlug: workspaceSlug.trim(),
        // Une clé vide conserve la clé déjà enregistrée.
        apiKey: apiKey.trim(),
      });
      const next = payload.config || null;
      setConfig(next);
      if (next) {
        setBaseUrl(next.baseUrl || '');
        setWorkspaceSlug(next.workspaceSlug || '');
      }
      setApiKey('');
      setMessage(payload.message || 'Configuration enregistrée.');
      window.setTimeout(() => setMessage(null), 5000);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const testConnection = async () => {
    setTesting(true);
    setError(null);
    setMessage(null);
    setWorkspaces([]);
    setWorkspaceFound(null);
    try {
      const payload = await callAdmin({
        action: 'test',
        baseUrl: baseUrl.trim(),
        // Vide : le serveur utilise la clé déjà enregistrée.
        apiKey: apiKey.trim(),
        workspaceSlug: workspaceSlug.trim(),
      });
      setWorkspaces(payload.workspaces || []);
      setWorkspaceFound(payload.workspaceFound ?? null);
      if (payload.ok) {
        setMessage(payload.message || 'Connexion au VPS réussie.');
      } else {
        setError(payload.message || 'La connexion au VPS a échoué.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Test de connexion impossible.');
    } finally {
      setTesting(false);
    }
  };

  const configured = Boolean(config?.hasApiKey);
  const selectedWorkspace = workspaceSlug.trim();
  const updatedLabel = config?.updatedAt
    ? new Date(config.updatedAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
    : null;

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
      <div className="flex items-start gap-4">
        <div className="w-10 h-10 rounded-lg bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
          <i className="ri-brain-line text-lg"></i>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <h3 className="text-sm font-semibold text-foreground-900">AnythingLLM (VPS)</h3>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
              configured ? 'bg-green-100 text-green-700' : 'bg-background-100 text-foreground-500'
            }`}>
              {configured ? 'Clé enregistrée' : 'Non configuré'}
            </span>
            {config?.apiKeySource === 'secret' && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-800 font-medium">
                Clé du coffre de secrets
              </span>
            )}
            {selectedWorkspace && (
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 font-medium">
                Workspace : {selectedWorkspace}
              </span>
            )}
          </div>
          <p className="text-xs text-foreground-500 mb-4 leading-relaxed">
            Moteur du chat <span className="font-mono text-[11px]">/mon-compte/chat</span>. Renseignez l&apos;URL de votre
            instance AnythingLLM auto-hébergée et une clé API, puis utilisez « Tester la connexion » pour valider la clé
            et récupérer la liste réelle des workspaces.
          </p>

          {loading ? (
            <div className="flex items-center gap-2 py-4 text-xs text-foreground-500">
              <i className="ri-loader-4-line animate-spin"></i>
              Lecture de la configuration…
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-foreground-600 mb-1.5" htmlFor="anythingllm-base-url">
                  URL du VPS
                </label>
                <input
                  id="anythingllm-base-url"
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="https://llm.mondomaine.com"
                  autoComplete="off"
                  className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 font-mono"
                />
                <p className="text-[10px] text-foreground-400 mt-1">
                  Adresse complète, sans slash final. L&apos;API interrogée est <span className="font-mono">/api/v1/workspaces</span>.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground-600 mb-1.5" htmlFor="anythingllm-api-key">
                  Clé API AnythingLLM
                </label>
                <div className="relative">
                  <input
                    id="anythingllm-api-key"
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={configured ? `Clé enregistrée ${config?.apiKeyHint || ''} — laissez vide pour la conserver` : 'Collez la clé créée dans AnythingLLM → Settings → API Keys'}
                    autoComplete="off"
                    className="w-full h-10 px-3 pr-10 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-foreground-400 hover:text-foreground-600 cursor-pointer"
                    title={showKey ? 'Cacher la clé' : 'Afficher la clé'}
                  >
                    <i className={`text-sm ${showKey ? 'ri-eye-off-line' : 'ri-eye-line'}`}></i>
                  </button>
                </div>
                <p className="text-[10px] text-foreground-400 mt-1">
                  La clé est stockée côté serveur uniquement : elle n&apos;est jamais renvoyée au navigateur.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-foreground-600 mb-1.5" htmlFor="anythingllm-workspace">
                  Workspace
                </label>
                <input
                  id="anythingllm-workspace"
                  type="text"
                  value={workspaceSlug}
                  onChange={(e) => setWorkspaceSlug(e.target.value)}
                  placeholder="zifek-chat-web"
                  autoComplete="off"
                  className="w-full h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 font-mono"
                />
                <p className="text-[10px] text-foreground-400 mt-1">
                  Slug exact du workspace qui contient la compétence <span className="font-mono">zifek-core</span>.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => { void testConnection(); }}
                  disabled={testing}
                  className="h-10 px-4 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer border border-primary-300 text-primary-700 bg-primary-50 hover:bg-primary-100 transition-colors disabled:opacity-50 flex items-center gap-2"
                >
                  {testing ? (
                    <><i className="ri-loader-4-line animate-spin"></i>Test en cours…</>
                  ) : (
                    <><i className="ri-plug-line"></i>Tester la connexion</>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => { void save(); }}
                  disabled={saving}
                  className="h-10 px-4 rounded-md text-sm font-medium whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50 bg-foreground-950 text-background-50 hover:bg-foreground-800 flex items-center gap-1.5"
                >
                  {saving ? <><i className="ri-loader-4-line animate-spin text-xs"></i>Enregistrement…</> : 'Enregistrer'}
                </button>
                {updatedLabel && (
                  <span className="text-[10px] text-foreground-400">Dernière modification : {updatedLabel}</span>
                )}
              </div>

              {message && (
                <p className="text-xs text-green-700 bg-green-50 border border-green-100 px-3 py-2 rounded-md flex items-start gap-1.5">
                  <i className="ri-checkbox-circle-line mt-0.5 flex-shrink-0"></i>
                  {message}
                </p>
              )}
              {error && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-100 px-3 py-2 rounded-md flex items-start gap-1.5">
                  <i className="ri-error-warning-line mt-0.5 flex-shrink-0"></i>
                  {error}
                </p>
              )}

              {workspaces.length > 0 && (
                <div className="rounded-lg border border-background-200/70 bg-background-100/60 p-3">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <p className="text-[11px] font-semibold text-foreground-700">
                      Workspaces disponibles sur le VPS ({workspaces.length})
                    </p>
                    {workspaceFound === false && (
                      <span className="text-[10px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full font-medium whitespace-nowrap">
                        Workspace configuré introuvable
                      </span>
                    )}
                  </div>
                  <ul className="space-y-1.5">
                    {workspaces.map((ws) => {
                      const isSelected = selectedWorkspace.toLowerCase() === ws.slug.toLowerCase();
                      return (
                        <li key={ws.slug}>
                          <button
                            type="button"
                            onClick={() => setWorkspaceSlug(ws.slug)}
                            className={`w-full flex items-center gap-2 px-3 py-2 rounded-md border text-left transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-primary-300 bg-primary-50'
                                : 'border-background-200/70 bg-background-50 hover:bg-background-100'
                            }`}
                          >
                            <i className={`ri-layout-left-2-line text-sm ${isSelected ? 'text-primary-600' : 'text-foreground-400'}`}></i>
                            <span className="min-w-0 flex-1">
                              <span className="block text-xs font-medium text-foreground-900 truncate">{ws.name}</span>
                              <span className="block text-[10px] text-foreground-400 font-mono truncate">
                                {ws.slug}
                                {ws.chatModel ? ` · ${ws.chatModel}` : ''}
                              </span>
                            </span>
                            {isSelected && <i className="ri-check-line text-primary-600 text-sm"></i>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="text-[10px] text-foreground-400 mt-2">
                    Cliquez sur un workspace pour l&apos;utiliser, puis enregistrez la configuration.
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-2 mt-3">
            <a
              href="https://docs.anythingllm.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-foreground-400 hover:text-primary-500 transition-colors flex items-center gap-1"
            >
              <i className="ri-external-link-line"></i>
              Documentation AnythingLLM
            </a>
            <span className="text-[10px] text-foreground-300">|</span>
            <span className="text-[10px] text-foreground-400">
              {configured ? 'Clé configurée' : 'Aucune clé API enregistrée'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}