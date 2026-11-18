import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';

interface McpToken {
  id: number;
  label: string | null;
  token_prefix: string | null;
  scopes: string[] | null;
  status: string | null;
  last_used_at: string | null;
  calls_count: number | null;
  created_at: string | null;
}

interface NotionStatus {
  workspace_name: string | null;
  database_id: string | null;
  status: string | null;
  last_check_at: string | null;
}

interface McpCall {
  id: number;
  tool: string;
  status: string | null;
  created_at: string | null;
}

const TOOL_LABELS: Record<string, string> = {
  account_overview: 'Vue du compte',
  list_orders: 'Consultation des commandes',
  list_products: 'Consultation des produits',
  create_product: 'Création d’un produit',
  create_product_category: 'Création d’une catégorie produit',
  create_service_category: 'Création d’une catégorie service',
  list_blog_articles: 'Consultation des articles',
  create_blog_article: 'Rédaction d’un article',
  list_themes: 'Consultation des thèmes',
  get_theme: 'Lecture d’un thème',
  create_theme: 'Création d’un thème',
  update_theme_code: 'Modification du code du thème',
  import_theme: 'Import d’un thème',
};

const SCOPE_LABELS: Record<string, string> = {
  'account.read': 'Compte',
  'orders.read': 'Commandes',
  'catalog.read': 'Catalogue (lecture)',
  'catalog.write': 'Catalogue (écriture)',
  'blog.read': 'Blog (lecture)',
  'blog.write': 'Blog (écriture)',
  'theme.read': 'Thèmes (lecture)',
  'theme.write': 'Thèmes (écriture)',
};

function formatDate(value: string | null): string {
  if (!value) return 'jamais';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/**
 * Mes intégrations — le commerce voit ses accès (jeton MCP, Notion)
 * et peut révoquer son jeton lui-même. Aucun secret complet n'est
 * jamais renvoyé au navigateur : seul le préfixe est affiché.
 */
export default function MyIntegrationsCard() {
  const { user } = useAuth();
  const [tokens, setTokens] = useState<McpToken[]>([]);
  const [notion, setNotion] = useState<NotionStatus | null>(null);
  const [calls, setCalls] = useState<McpCall[]>([]);
  const [mcpUrl, setMcpUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const { data, error: fnError } = await supabase.functions.invoke('my-integrations', {
        body: { action: 'list', callerId: user.id },
      });
      if (fnError) throw new Error(fnError.message || 'Chargement impossible');
      if (data && typeof data === 'object' && 'error' in data) {
        throw new Error(String((data as { error: unknown }).error));
      }
      const payload = (data || {}) as { tokens?: McpToken[]; notion?: NotionStatus | null; calls?: McpCall[]; url?: string };
      setTokens(payload.tokens || []);
      setNotion(payload.notion || null);
      setCalls(payload.calls || []);
      setMcpUrl(payload.url || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger vos intégrations.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const updateStatus = async (token: McpToken, revoke: boolean) => {
    if (revoke && !window.confirm(`Révoquer l’accès « ${token.label || 'Claude / Codex'} » ? L’agent connecté perdra immédiatement l’accès à votre compte.`)) {
      return;
    }
    setBusyId(token.id);
    setError('');
    try {
      const { data, error: fnError } = await supabase.functions.invoke('my-integrations', {
        body: { action: revoke ? 'revoke' : 'activate', id: token.id, callerId: user?.id ?? 0 },
      });
      if (fnError) throw new Error(fnError.message || 'Action impossible');
      if (data && typeof data === 'object' && 'error' in data) {
        throw new Error(String((data as { error: unknown }).error));
      }
      setNotice(revoke ? 'Jeton révoqué. L’accès est coupé.' : 'Jeton réactivé.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    } finally {
      setBusyId(null);
      window.setTimeout(() => setNotice(''), 4000);
    }
  };

  const copyUrl = () => {
    if (!mcpUrl) return;
    navigator.clipboard.writeText(mcpUrl).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  };

  const activeTokens = tokens.filter((t) => t.status === 'active');
  const revokedTokens = tokens.filter((t) => t.status !== 'active');

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-background-200/70 bg-background-50 p-4">
        <div className="flex items-start gap-2.5">
          <span className="w-8 h-8 rounded-md bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
            <i className="ri-plug-line"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground-900">Mes intégrations</h3>
            <p className="text-[11px] text-foreground-500 leading-relaxed mt-0.5">
              Vos accès accordés à des agents externes (Claude, Codex…) et à vos outils.
              Chaque accès ne voit que votre compte : rien d’autre n’est accessible.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-[11px] text-red-700">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => void load()} className="underline font-medium cursor-pointer whitespace-nowrap">Réessayer</button>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-accent-100 border border-accent-200 text-[11px] text-accent-900">
          <i className="ri-checkbox-circle-line"></i>
          <span className="flex-1">{notice}</span>
        </div>
      )}

      {/* Jeton MCP */}
      <div className="rounded-lg border border-background-200/70 bg-background-50 p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground-900 flex items-center gap-1.5">
              <i className="ri-robot-2-line text-primary-600"></i>Accès MCP (agents IA)
            </p>
            <p className="text-[10px] text-foreground-400 mt-0.5">Créez ou modifiez un accès depuis votre espace Zifek.</p>
          </div>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${
            activeTokens.length > 0 ? 'bg-accent-100 text-accent-900' : 'bg-background-100 text-foreground-500'
          }`}>
            {activeTokens.length} actif{activeTokens.length > 1 ? 's' : ''}
          </span>
        </div>

        {mcpUrl && (
          <div className="flex items-center gap-2 mb-3 px-2.5 py-1.5 rounded-md bg-background-100 border border-background-200/60">
            <span className="text-[10px] text-foreground-400 whitespace-nowrap">Adresse</span>
            <span className="text-[10px] font-mono text-foreground-700 truncate flex-1">{mcpUrl}</span>
            <button onClick={copyUrl} className="w-6 h-6 flex items-center justify-center rounded text-foreground-400 hover:text-foreground-700 cursor-pointer" title="Copier">
              <i className={`text-xs ${copied ? 'ri-check-line text-accent-600' : 'ri-file-copy-line'}`}></i>
            </button>
          </div>
        )}

        {loading ? (
          <div className="flex items-center gap-2 py-4 text-[11px] text-foreground-400">
            <i className="ri-loader-4-line animate-spin"></i>Chargement…
          </div>
        ) : tokens.length === 0 ? (
          <p className="text-[11px] text-foreground-500 leading-relaxed">
            Aucun accès pour le moment. Demandez à l’équipe Zifek de créer un jeton pour votre commerce,
            puis connectez Claude ou Codex avec l’adresse ci-dessus.
          </p>
        ) : (
          <div className="space-y-2">
            {[...activeTokens, ...revokedTokens].map((token) => {
              const isActive = token.status === 'active';
              const scopes = (token.scopes || []).filter(Boolean);
              return (
                <div
                  key={token.id}
                  className={`rounded-md border p-2.5 ${
                    isActive ? 'border-background-200/70 bg-background-50' : 'border-background-200/60 bg-background-100/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-foreground-900 truncate">
                        {token.label || 'Claude / Codex'}
                        <span className="ml-1.5 text-[10px] font-mono text-foreground-400">{token.token_prefix}…</span>
                      </p>
                      <p className="text-[10px] text-foreground-400 mt-0.5">
                        {isActive ? 'Actif' : 'Révoqué'} · {token.calls_count || 0} appel(s) · dernier {formatDate(token.last_used_at)}
                      </p>
                    </div>
                    <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold whitespace-nowrap ${
                      isActive ? 'bg-accent-100 text-accent-900' : 'bg-background-200/70 text-foreground-500'
                    }`}>
                      {isActive ? 'Actif' : 'Révoqué'}
                    </span>
                  </div>

                  {scopes.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {scopes.map((scope) => (
                        <span key={scope} className="px-1.5 py-0.5 rounded bg-secondary-100 text-secondary-900 text-[9px] font-medium">
                          {SCOPE_LABELS[scope] || scope}
                        </span>
                      ))}
                    </div>
                  )}

                  <button
                    onClick={() => void updateStatus(token, isActive)}
                    disabled={busyId === token.id}
                    className={`mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                      isActive
                        ? 'text-red-600 hover:bg-red-50'
                        : 'text-foreground-600 hover:bg-background-200/70'
                    }`}
                  >
                    {busyId === token.id ? (
                      <i className="ri-loader-4-line animate-spin"></i>
                    ) : (
                      <i className={isActive ? 'ri-shield-cross-line' : 'ri-play-circle-line'}></i>
                    )}
                    {isActive ? 'Révoquer' : 'Réactiver'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Derniers appels reçus par le jeton MCP */}
        <div className="mt-3 pt-3 border-t border-background-200/60">
          <p className="text-[11px] font-semibold text-foreground-800 flex items-center gap-1.5 mb-1.5">
            <i className="ri-history-line text-secondary-600"></i>Derniers appels reçus
          </p>
          {calls.length === 0 ? (
            <p className="text-[10px] text-foreground-400">
              Aucun appel pour le moment. Les actions de votre agent apparaîtront ici.
            </p>
          ) : (
            <ul className="space-y-1">
              {calls.slice(0, 8).map((call) => {
                const failed = (call.status || '').toLowerCase() !== 'ok';
                return (
                  <li key={call.id} className="flex items-center gap-2 text-[10px]">
                    <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${failed ? 'bg-red-400' : 'bg-accent-500'}`}></span>
                    <span className="flex-1 min-w-0 truncate text-foreground-700">
                      {TOOL_LABELS[call.tool] || call.tool}
                    </span>
                    <span className="text-foreground-400 whitespace-nowrap">{formatDate(call.created_at)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
      <div className="rounded-lg border border-background-200/70 bg-background-50 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground-900 flex items-center gap-1.5">
              <i className="ri-sticky-note-2-line text-secondary-600"></i>Notion
            </p>
            <p className="text-[10px] text-foreground-500 mt-0.5">
              {notion
                ? `${notion.workspace_name || 'Espace connecté'} · base ${notion.database_id || 'non renseignée'}`
                : 'Aucun espace Notion connecté.'}
            </p>
            {notion?.last_check_at && (
              <p className="text-[10px] text-foreground-400 mt-0.5">
                Vérifié le {formatDate(notion.last_check_at)}
              </p>
            )}
          </div>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${
            notion ? 'bg-accent-100 text-accent-900' : 'bg-background-100 text-foreground-500'
          }`}>
            {notion ? 'Connecté' : 'Non connecté'}
          </span>
        </div>
        <Link
          to="/dashboard/apps/notion"
          className="mt-2.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[10px] font-semibold whitespace-nowrap hover:bg-background-200/70"
        >
          <i className="ri-settings-3-line"></i>
          {notion ? 'Gérer la connexion' : 'Connecter Notion'}
        </Link>
      </div>
    </div>
  );
}