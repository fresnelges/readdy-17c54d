import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';

interface McpToken {
  id: number;
  user_id: number;
  label: string;
  token_prefix: string;
  scopes: string[];
  status: string;
  last_used_at: string | null;
  calls_count: number;
  created_at: string;
}

interface Merchant {
  id: number;
  name: string | null;
  nomcommerce: string | null;
  user_name: string | null;
  image: string | null;
}

const SCOPE_META: { key: string; label: string; icon: string; hint: string }[] = [
  { key: 'account.read', label: 'Vue du compte', icon: 'ri-dashboard-line', hint: 'Lire les compteurs du commerce' },
  { key: 'orders.read', label: 'Commandes', icon: 'ri-shopping-bag-3-line', hint: 'Consulter les commandes reçues' },
  { key: 'catalog.read', label: 'Catalogue (lecture)', icon: 'ri-list-check', hint: 'Lister les produits' },
  { key: 'catalog.write', label: 'Catalogue (écriture)', icon: 'ri-add-box-line', hint: 'Créer produits et catégories' },
  { key: 'blog.read', label: 'Blog (lecture)', icon: 'ri-article-line', hint: 'Lister les articles' },
  { key: 'blog.write', label: 'Blog (écriture)', icon: 'ri-quill-pen-line', hint: 'Rédiger des articles' },
  { key: 'theme.read', label: 'Thèmes (lecture)', icon: 'ri-palette-line', hint: 'Lister les thèmes du commerce' },
  { key: 'theme.write', label: 'Thèmes (création / code)', icon: 'ri-code-s-slash-line', hint: 'Créer, importer et modifier le thème' },
];

function formatDate(value: string | null): string {
  if (!value) return '—';
  try {
    return new Date(value).toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return value;
  }
}

/**
 * Console MCP : le Super Admin crée un jeton par commerce. Chaque jeton est
 * cloisonné (cluster) sur un seul commerce — l'agent Claude / Codex ne peut
 * lire ni écrire les données d'un autre commerce.
 */
interface McpCommerceStat {
  user_id: number;
  merchant: string;
  total: number;
  ok: number;
  errors: number;
  forbidden: number;
  tools: Record<string, number>;
  last_call_at: string | null;
  active_tokens: number;
}

interface McpCallRow {
  id: number;
  user_id: number;
  tool: string;
  status: string;
  created_at: string | null;
  merchant: string;
}

interface McpJournal {
  days: number;
  totals: { calls: number; errors: number; merchants: number; active_tokens: number };
  byCommerce: McpCommerceStat[];
  tools: { tool: string; total: number; errors: number }[];
  recent: McpCallRow[];
}

/** Télécharge le journal des appels MCP au format CSV (séparateur « ; »). */
function exportJournalCsv(rows: McpCallRow[], days: number, merchantLabel: string): void {
  const esc = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const header = ['Date', 'Commerce', 'Outil', 'Statut'];
  const lines = [
    header.map(esc).join(';'),
    ...rows.map((row) => [
      row.created_at ? new Date(row.created_at).toLocaleString('fr-FR') : '',
      row.merchant,
      row.tool,
      row.status,
    ].map(esc).join(';')),
  ];
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `journal-mcp_${merchantLabel}_${days}j.csv`.replace(/[^a-zA-Z0-9._-]/g, '-');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function SuperAdminMcpPage() {
  const { user } = useAuth();
  const [journal, setJournal] = useState<McpJournal | null>(null);
  const [journalLoading, setJournalLoading] = useState(false);
  // Filtre du journal par commerce (« all » = tous les commerces).
  const [journalMerchant, setJournalMerchant] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [tokens, setTokens] = useState<McpToken[]>([]);
  const [merchants, setMerchants] = useState<Record<number, Merchant>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [directory, setDirectory] = useState<Merchant[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [label, setLabel] = useState('Claude Desktop');
  const [scopes, setScopes] = useState<string[]>(SCOPE_META.map((s) => s.key));
  const [creating, setCreating] = useState(false);
  const [secret, setSecret] = useState<{ token: string; url: string; merchant: string } | null>(null);

  const mcpUrl = `${String(import.meta.env.VITE_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '')}/functions/v1/zifek-mcp`;

  const call = useCallback(async (body: Record<string, unknown>) => {
    const { data, error: fnError } = await supabase.functions.invoke('mcp-admin', {
      body: { ...body, callerId: user?.id ?? 0 },
    });
    if (fnError) throw new Error(fnError.message || 'Appel impossible');
    if (data && typeof data === 'object' && 'error' in data) {
      throw new Error(String((data as { error: unknown }).error));
    }
    return data as Record<string, unknown>;
  }, [user?.id]);

  /** Charge le journal des appels MCP (volume, outils, erreurs) sur 30 jours. */
  const loadJournal = useCallback(async (days = 30) => {
    setJournalLoading(true);
    try {
      const data = await call({ action: 'calls', days, limit: 150 });
      setJournal(data as unknown as McpJournal);
    } catch {
      setJournal(null);
    } finally {
      setJournalLoading(false);
    }
  }, [call]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await call({ action: 'list' });
      setTokens((data.tokens as McpToken[]) || []);
      setMerchants((data.merchants as Record<number, Merchant>) || {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les jetons MCP.');
    } finally {
      setLoading(false);
    }
  }, [call]);

  const loadDirectory = useCallback(async () => {
    try {
      const data = await call({ action: 'merchants', search });
      setDirectory((data.merchants as Merchant[]) || []);
    } catch {
      /* silencieux */
    }
  }, [call, search]);

  useEffect(() => {
    void load();
    void loadJournal();
  }, [load, loadJournal]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDirectory();
    }, 250);
    return () => window.clearTimeout(timer);
  }, [loadDirectory]);

  const selectedMerchant = useMemo(
    () => directory.find((m) => m.id === selectedId) || null,
    [directory, selectedId],
  );

  // Journal filtré par le commerce sélectionné (volume, outils et appels).
  const journalCommerceRows = useMemo(() => {
    if (!journal) return [];
    return journalMerchant === 'all'
      ? journal.byCommerce
      : journal.byCommerce.filter((row) => row.user_id === journalMerchant);
  }, [journal, journalMerchant]);

  const journalRecentRows = useMemo(() => {
    if (!journal) return [];
    return journalMerchant === 'all'
      ? journal.recent
      : journal.recent.filter((row) => row.user_id === journalMerchant);
  }, [journal, journalMerchant]);

  const journalFilterLabel = journalMerchant === 'all'
    ? 'tous-commerces'
    : (journal?.byCommerce.find((row) => row.user_id === journalMerchant)?.merchant || `commerce-${journalMerchant}`);

  const toggleScope = (key: string) => {
    setScopes((prev) => (prev.includes(key) ? prev.filter((s) => s !== key) : [...prev, key]));
  };

  const copy = async (value: string, message: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(message);
    } catch {
      setError('Copie impossible : sélectionnez le texte manuellement.');
    }
    window.setTimeout(() => setNotice(null), 4000);
  };

  const createToken = async () => {
    if (!selectedId) {
      setError('Choisissez d’abord le commerce à connecter.');
      return;
    }
    if (scopes.length === 0) {
      setError('Sélectionnez au moins une autorisation.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      const data = await call({ action: 'create', userId: selectedId, label, scopes });
      setSecret({
        token: String(data.secret || ''),
        url: String(data.url || mcpUrl),
        merchant: selectedMerchant?.nomcommerce || selectedMerchant?.name || 'Commerce',
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Création impossible.');
    } finally {
      setCreating(false);
    }
  };

  const changeStatus = async (token: McpToken) => {
    setError(null);
    try {
      await call({ action: token.status === 'active' ? 'revoke' : 'activate', id: token.id });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    }
  };

  const removeToken = async (token: McpToken) => {
    if (!window.confirm(`Supprimer définitivement le jeton de ${merchants[token.user_id]?.nomcommerce || 'ce commerce'} ?`)) return;
    setError(null);
    try {
      await call({ action: 'delete', id: token.id });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-plug-line text-primary-500"></i>
            MCP & agents IA
          </h2>
          <p className="text-sm text-foreground-500 mt-1 max-w-2xl">
            Connectez la boutique d’un commerçant à Claude, Codex ou tout autre agent compatible MCP. Chaque jeton
            donne accès à <strong>un seul commerce</strong> : les données des autres commerces restent invisibles, et
            l’agent peut aussi créer son site dans son propre Theme Builder.
          </p>
        </div>
        <button
          onClick={() => void load()}
          className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
        >
          <i className="ri-refresh-line"></i>
          Rafraîchir
        </button>
      </div>

      {/* Adresse du serveur */}
      <div className="rounded-xl border border-background-200/70 bg-background-50 p-4 md:p-5 mb-6">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-1">
              Adresse du serveur MCP (transport HTTP)
            </p>
            <code className="block text-xs md:text-sm text-foreground-900 break-all bg-background-100/70 rounded-md px-3 py-2">
              {mcpUrl}
            </code>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => void copy(mcpUrl, 'Adresse copiée.')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-foreground-800"
            >
              <i className="ri-file-copy-line"></i>
              Copier l’adresse
            </button>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-4">
          {[
            { icon: 'ri-lock-2-line', title: 'Cloisonné', text: 'Un jeton = un commerce, aucune fuite entre comptes.' },
            { icon: 'ri-user-settings-line', title: 'Portées précises', text: 'Vous choisissez les actions autorisées.' },
            { icon: 'ri-shield-check-line', title: 'Révocable', text: 'Un jeton se révoque immédiatement.' },
          ].map((item) => (
            <div key={item.title} className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-secondary-50 border border-secondary-200/60">
              <span className="w-7 h-7 rounded-md bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
                <i className={`${item.icon} text-xs`}></i>
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-foreground-900">{item.title}</p>
                <p className="text-[10px] text-foreground-500 leading-snug">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs mb-4">          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)} className="cursor-pointer" title="Fermer">
            <i className="ri-close-line"></i>
          </button>
        </div>
      )}

      {notice && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-accent-100 border border-accent-200 text-accent-900 text-xs mb-4">
          <i className="ri-checkbox-circle-line"></i>
          <span className="flex-1">{notice}</span>
        </div>
      )}

      {/* Site & thème : l'agent peut construire le site du commerce */}
      <div className="rounded-xl border border-background-200/70 bg-background-50 p-4 md:p-5 mb-6">
        <div className="flex items-start gap-2.5 mb-3">
          <span className="w-8 h-8 rounded-md bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
            <i className="ri-window-line"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-bold font-heading text-foreground-950">Site & thème du commerce (Theme Builder)</h3>
            <p className="text-[11px] text-foreground-500 leading-relaxed mt-0.5">
              Avec la portée <strong>Thèmes (création / code)</strong>, l’agent peut créer un thème propre au
              commerce, l’importer ou modifier son code CSS et ses pages. Le thème est toujours créé en brouillon :
              le commerçant le vérifie puis l’active depuis sa boutique.
            </p>
            <Link
              to="/superadmin/themes"
              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-600 hover:text-primary-700 whitespace-nowrap"
            >
              <i className="ri-external-link-line"></i>
              Ouvrir le Theme Builder
            </Link>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {[
            { icon: 'ri-code-s-slash-line', title: 'Outils disponibles', text: 'get_theme_guide · list_themes · get_theme · create_theme · update_theme_code · import_theme' },
            { icon: 'ri-shield-keyhole-line', title: 'Filtre anti-code malveillant', text: 'Scripts, iframes, handlers onclick, eval et imports distants sont refusés.' },
            { icon: 'ri-lock-2-line', title: 'Cloisonnement strict', text: 'Un agent ne lit et ne modifie que les thèmes du commerce de son jeton.' },
          ].map((item) => (
            <div key={item.title} className="flex items-start gap-2 px-3 py-2.5 rounded-lg bg-secondary-50 border border-secondary-200/60">
              <span className="w-7 h-7 rounded-md bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
                <i className={`${item.icon} text-xs`}></i>
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-foreground-900">{item.title}</p>
                <p className="text-[10px] text-foreground-500 leading-snug">{item.text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Création */}
        <div className="lg:col-span-1 rounded-xl border border-background-200/70 bg-background-50 p-4">
          <h3 className="text-sm font-bold font-heading text-foreground-950 mb-3">Nouveau jeton</h3>

          <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-1.5">
            Commerce
          </label>
          <div className="relative mb-2">
            <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-xs"></i>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher un commerce…"
              className="w-full pl-8 pr-3 py-2 bg-background-50 border border-background-200/70 rounded-md text-xs text-foreground-900 focus:outline-none focus:border-primary-300"
            />
          </div>
          <select
            value={selectedId ?? ''}
            onChange={(e) => setSelectedId(e.target.value ? Number(e.target.value) : null)}
            className="w-full px-3 py-2 bg-background-50 border border-background-200/70 rounded-md text-xs text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer mb-3"
          >
            <option value="">— Choisir un commerce —</option>
            {directory.map((m) => (
              <option key={m.id} value={m.id}>
                {m.nomcommerce || m.name || `Commerce #${m.id}`}
              </option>
            ))}
          </select>

          <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-1.5">
            Nom du jeton
          </label>
          <input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Claude Desktop"
            className="w-full px-3 py-2 bg-background-50 border border-background-200/70 rounded-md text-xs text-foreground-900 focus:outline-none focus:border-primary-300 mb-3"
          />

          <p className="text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-1.5">
            Autorisations
          </p>
          <div className="space-y-1.5 mb-4">
            {SCOPE_META.map((scope) => {
              const active = scopes.includes(scope.key);
              return (
                <button
                  key={scope.key}
                  onClick={() => toggleScope(scope.key)}
                  className={`w-full flex items-start gap-2 px-2.5 py-2 rounded-md border text-left cursor-pointer transition-colors ${
                    active
                      ? 'border-primary-300 bg-primary-50'
                      : 'border-background-200/70 bg-background-50 hover:bg-background-100'
                  }`}
                >
                  <i className={`${scope.icon} text-xs mt-0.5 ${active ? 'text-primary-700' : 'text-foreground-400'}`}></i>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[11px] font-semibold text-foreground-900">{scope.label}</span>
                    <span className="block text-[10px] text-foreground-500">{scope.hint}</span>
                  </span>
                  <i className={`${active ? 'ri-checkbox-circle-fill text-primary-600' : 'ri-checkbox-blank-circle-line text-foreground-300'} text-xs mt-0.5`}></i>
                </button>
              );
            })}
          </div>

          <button
            onClick={() => void createToken()}
            disabled={creating || !selectedId}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-50"
          >
            {creating ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-key-2-line"></i>}
            Générer le jeton
          </button>
          <p className="text-[10px] text-foreground-400 mt-2 leading-relaxed">
            Le jeton n’est affiché qu’une seule fois. Copiez-le immédiatement dans votre client MCP.
          </p>
        </div>

        {/* Liste */}
        <div className="lg:col-span-2 rounded-xl border border-background-200/70 bg-background-50 overflow-hidden">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-background-200/60">
            <h3 className="text-sm font-bold font-heading text-foreground-950">Jetons MCP</h3>
            <span className="px-2 py-0.5 rounded-full bg-background-100 text-[10px] font-semibold text-foreground-600">
              {tokens.length} jeton(s)
            </span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16">
              <i className="ri-loader-4-line animate-spin text-xl text-foreground-400"></i>
            </div>
          ) : tokens.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
              <div className="w-12 h-12 rounded-xl bg-background-100 flex items-center justify-center mb-3">
                <i className="ri-plug-line text-lg text-foreground-400"></i>
              </div>
              <p className="text-sm text-foreground-700 font-medium">Aucun jeton MCP</p>
              <p className="text-xs text-foreground-500 mt-1 max-w-sm">
                Créez le premier jeton pour permettre à un commerçant de connecter sa boutique à Claude ou Codex.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-background-200/60">
              {tokens.map((token) => {
                const merchant = merchants[token.user_id];
                const active = token.status === 'active';
                return (
                  <li key={token.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-xs font-semibold text-foreground-900">
                            {merchant?.nomcommerce || merchant?.name || `Commerce #${token.user_id}`}
                          </p>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wide whitespace-nowrap ${
                              active ? 'bg-accent-100 text-accent-900' : 'bg-background-200/70 text-foreground-500'
                            }`}
                          >
                            {active ? 'Actif' : 'Révoqué'}
                          </span>
                        </div>
                        <p className="text-[10px] text-foreground-500 mt-0.5">
                          {token.label} · <code>{token.token_prefix}…</code> · créé le {formatDate(token.created_at)}
                        </p>
                        <div className="flex flex-wrap gap-1 mt-1.5">
                          {(token.scopes || []).map((scope) => (
                            <span key={scope} className="px-1.5 py-0.5 rounded bg-background-100 text-[9px] font-medium text-foreground-600">
                              {SCOPE_META.find((s) => s.key === scope)?.label || scope}
                            </span>
                          ))}
                        </div>
                        <p className="text-[10px] text-foreground-400 mt-1">
                          Dernier appel : {formatDate(token.last_used_at)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() => void changeStatus(token)}
                          className="px-2.5 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[10px] font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                        >
                          {active ? 'Révoquer' : 'Réactiver'}
                        </button>
                        <button
                          onClick={() => void removeToken(token)}
                          className="w-7 h-7 rounded-md flex items-center justify-center text-foreground-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Supprimer"
                        >
                          <i className="ri-delete-bin-line text-xs"></i>
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* ── Journal des appels MCP par commerce ── */}
      <div className="mt-6 rounded-xl border border-background-200/70 bg-background-50 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-background-200/60">
          <div className="min-w-0">
            <h3 className="text-sm font-bold font-heading text-foreground-950 flex items-center gap-1.5">
              <i className="ri-history-line text-secondary-600"></i>
              Journal des appels MCP
            </h3>
            <p className="text-[11px] text-foreground-500 mt-0.5">
              Volume, outils utilisés et erreurs — {journal?.days ?? 30} derniers jours.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {[7, 30, 90].map((d) => (
              <button
                key={d}
                onClick={() => void loadJournal(d)}
                className={`px-2.5 py-1.5 rounded-full text-[10px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                  (journal?.days ?? 30) === d
                    ? 'bg-foreground-950 text-background-50'
                    : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                }`}
              >
                {d} j
              </button>
            ))}
            <button
              onClick={() => void loadJournal(journal?.days ?? 30)}
              className="w-7 h-7 rounded-full bg-background-100 text-foreground-600 flex items-center justify-center cursor-pointer hover:bg-background-200/70"
              title="Actualiser le journal"
            >
              <i className="ri-refresh-line text-xs"></i>
            </button>
          </div>
        </div>

        {journal && journal.totals.calls > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-2.5 border-b border-background-200/60 bg-background-100/40">
            <label className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
              <i className="ri-filter-3-line"></i>
              Commerce
            </label>
            <select
              value={journalMerchant === 'all' ? 'all' : String(journalMerchant)}
              onChange={(e) => setJournalMerchant(e.target.value === 'all' ? 'all' : Number(e.target.value))}
              className="h-8 px-2.5 rounded-md border border-background-200/70 bg-background-50 text-[11px] text-foreground-900 cursor-pointer focus:outline-none focus:border-primary-300 max-w-full sm:max-w-xs"
            >
              <option value="all">Tous les commerces</option>
              {journal.byCommerce.map((row) => (
                <option key={row.user_id} value={row.user_id}>
                  {row.merchant} ({row.total})
                </option>
              ))}
            </select>
            <span className="text-[10px] text-foreground-400">
              {journalCommerceRows.reduce((sum, row) => sum + row.total, 0)} appel(s) sur {journal.days} j
            </span>
            <button
              type="button"
              onClick={() => exportJournalCsv(journalRecentRows, journal.days, journalFilterLabel)}
              disabled={journalRecentRows.length === 0}
              className="sm:ml-auto inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-full bg-background-50 border border-background-200/70 text-[11px] font-semibold text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-100 disabled:opacity-50"
              title="Exporter les appels affichés au format CSV"
            >
              <i className="ri-file-excel-2-line"></i>
              Exporter CSV
            </button>
          </div>
        )}

        {journalLoading ? (
          <div className="flex items-center justify-center py-12">
            <i className="ri-loader-4-line animate-spin text-xl text-foreground-400"></i>
          </div>
        ) : !journal || journal.totals.calls === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
            <div className="w-11 h-11 rounded-xl bg-background-100 flex items-center justify-center mb-2.5">
              <i className="ri-history-line text-lg text-foreground-400"></i>
            </div>
            <p className="text-xs text-foreground-600">Aucun appel enregistré sur cette période.</p>
            <p className="text-[11px] text-foreground-400 mt-1">Dès qu’un agent utilisera son jeton, ses actions apparaîtront ici.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 p-4 border-b border-background-200/60">
              {[
                { icon: 'ri-pulse-line', label: 'Appels', value: journal.totals.calls, tone: 'bg-primary-100 text-primary-700' },
                { icon: 'ri-error-warning-line', label: 'Erreurs', value: journal.totals.errors, tone: 'bg-red-50 text-red-600' },
                { icon: 'ri-store-2-line', label: 'Commerces actifs', value: journal.totals.merchants, tone: 'bg-secondary-100 text-secondary-700' },
                { icon: 'ri-key-2-line', label: 'Jetons actifs', value: journal.totals.active_tokens, tone: 'bg-accent-100 text-accent-700' },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-lg border border-background-200/70 bg-background-50 p-2.5">
                  <div className={`w-6 h-6 rounded-md flex items-center justify-center mb-1 ${kpi.tone}`}>
                    <i className={`${kpi.icon} text-[11px]`}></i>
                  </div>
                  <p className="text-base font-bold font-heading text-foreground-950 tabular-nums">{kpi.value}</p>
                  <p className="text-[10px] text-foreground-500">{kpi.label}</p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-0">
              {/* Par commerce */}
              <div className="lg:col-span-2 border-b lg:border-b-0 lg:border-r border-background-200/60">
                <p className="px-4 pt-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                  Volume par commerce
                </p>
                <ul className="divide-y divide-background-200/50">
                  {journalCommerceRows.map((row) => (
                    <li key={row.user_id} className="px-4 py-2.5 flex items-center gap-2 flex-wrap">
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-foreground-900 truncate">{row.merchant}</p>
                        <p className="text-[10px] text-foreground-400 truncate">
                          {Object.entries(row.tools).slice(0, 3).map(([t, n]) => `${t} (${n})`).join(' · ') || '—'}
                        </p>
                      </div>
                      <span className="px-1.5 py-0.5 rounded-full bg-background-100 text-[9px] font-semibold text-foreground-600 whitespace-nowrap">
                        {row.total} appel(s)
                      </span>
                      {row.errors > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-red-50 text-[9px] font-semibold text-red-600 whitespace-nowrap">
                          {row.errors} err.
                        </span>
                      )}
                      <span className="text-[9px] text-foreground-400 whitespace-nowrap w-full sm:w-auto sm:text-right">
                        {formatDate(row.last_call_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Outils + derniers appels */}
              <div>
                <p className="px-4 pt-3 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                  Outils les plus utilisés
                </p>
                <ul className="px-4 pb-3 space-y-1">
                  {journal.tools.slice(0, 6).map((tool) => (
                    <li key={tool.tool} className="flex items-center gap-2 text-[10px]">
                      <span className="min-w-0 flex-1 truncate text-foreground-700">{tool.tool}</span>
                      <span className="text-foreground-900 font-semibold tabular-nums">{tool.total}</span>
                      {tool.errors > 0 && <span className="text-red-500 tabular-nums">{tool.errors} err.</span>}
                    </li>
                  ))}
                </ul>
                <p className="px-4 pt-2 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-foreground-400 border-t border-background-200/60">
                  Derniers appels
                </p>
                <ul className="px-4 pb-3 space-y-1 max-h-48 overflow-y-auto">
                  {journalRecentRows.slice(0, 20).map((callRow) => {
                    const failed = (callRow.status || '').toLowerCase() !== 'ok';
                    return (
                      <li key={callRow.id} className="flex items-center gap-2 text-[10px]">
                        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${failed ? 'bg-red-400' : 'bg-accent-500'}`}></span>
                        <span className="min-w-0 flex-1 truncate text-foreground-700">
                          {callRow.merchant} · {callRow.tool}
                        </span>
                        <span className="text-foreground-400 whitespace-nowrap">{formatDate(callRow.created_at)}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Secret affiché une seule fois */}
      {secret && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-foreground-950/50" onClick={() => setSecret(null)} aria-hidden="true" />
          <div className="relative w-full max-w-xl bg-background-50 rounded-xl border border-background-200/70 p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div>
                <h3 className="text-sm font-bold font-heading text-foreground-950">Jeton créé pour {secret.merchant}</h3>
                <p className="text-[11px] text-foreground-500 mt-0.5">
                  Copiez-le maintenant : il ne sera plus jamais affiché.
                </p>
              </div>
              <button
                onClick={() => setSecret(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-500 hover:bg-background-100 cursor-pointer flex-shrink-0"
                title="Fermer"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>

            <p className="text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-1">Jeton</p>
            <div className="flex items-center gap-2 mb-4">
              <code className="flex-1 min-w-0 text-[11px] break-all bg-background-100/70 rounded-md px-3 py-2 text-foreground-900">
                {secret.token}
              </code>
              <button
                onClick={() => void copy(secret.token, 'Jeton copié.')}
                className="w-9 h-9 rounded-md bg-foreground-950 text-background-50 flex items-center justify-center cursor-pointer flex-shrink-0"
                title="Copier le jeton"
              >
                <i className="ri-file-copy-line text-sm"></i>
              </button>
            </div>

            <p className="text-[10px] font-semibold uppercase tracking-wider text-foreground-400 mb-1">
              Configuration (Claude Desktop / Codex)
            </p>
            <pre className="text-[10px] leading-relaxed bg-foreground-950 text-background-50 rounded-md p-3 overflow-x-auto whitespace-pre">
{`{
  "mcpServers": {
    "zifek": {
      "type": "http",
      "url": "${secret.url}",
      "headers": {
        "Authorization": "Bearer ${secret.token}"
      }
    }
  }
}`}
            </pre>

            <div className="flex items-center justify-end gap-2 mt-4">
              <button
                onClick={() => void copy(`{"mcpServers":{"zifek":{"type":"http","url":"${secret.url}","headers":{"Authorization":"Bearer ${secret.token}"}}}}`, 'Configuration copiée.')}
                className="px-4 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
              >
                Copier la configuration
              </button>
              <button
                onClick={() => setSecret(null)}
                className="px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600"
              >
                J’ai terminé
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}