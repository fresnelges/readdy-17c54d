import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CoreOrganization } from '@/lib/zifekCore';
import { supabase } from '@/lib/supabase';
import { useAuth, isSuperAdmin } from '@/hooks/useAuth';
import {
  AGENT_DOMAINS,
  AGENT_TOOLS,
  countByDomain,
  domainMeta,
  riskMeta,
  syncAgentCatalogToDb,
  type AgentToolDomain,
} from '@/lib/coreAgentCatalog';
import { downloadOpenApiSpec, openApiJson, anythingLlmIntegrationGuide } from '@/lib/coreOpenApi';
import {
  agentPackFiles,
  downloadAgentPack,
  downloadTextDoc,
  downloadToolDocsBundle,
  downloadToolDocsMarkdown,
  toolDocsBundle,
  toolDocsMarkdown,
} from '@/lib/coreAgentDocs';
import {
  AGENT_CHANNELS,
  AGENT_TOKEN_TTL_PRESETS,
  agentTokenMeta,
  buildAgentManifest,
  createAgentToken,
  effectiveAgentTokenStatus,
  isPlatformAgentToken,
  gatewayUrl,
  invokeAgentGateway,
  listAgentTokens,
  listAgentTokensAll,
  renewAgentToken,
  revokeAgentToken,
  type AgentToken,
} from '@/lib/coreAnythingLlm';
import AgentGrantsPanel from './AgentGrantsPanel';
import SignedMediaTestPanel from './SignedMediaTestPanel';

interface Props {
  commerceId: number;
  org: CoreOrganization;
}

const INPUT = 'w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-300 transition-colors';

const METHOD_CLASS: Record<string, string> = {
  GET: 'bg-secondary-100 text-secondary-900',
  POST: 'bg-primary-100 text-primary-900',
  PATCH: 'bg-accent-100 text-accent-900',
  DELETE: 'bg-red-100 text-red-800',
};

type View = 'catalogue' | 'api' | 'docs' | 'anythingllm' | 'grants' | 'tokens' | 'signed' | 'test';

export default function AgentEcosystemTab({ org }: Props) {
  const { user } = useAuth();
  const [view, setView] = useState<View>('catalogue');
  const [domain, setDomain] = useState<AgentToolDomain | 'all'>('all');
  const [query, setQuery] = useState('');
  const [openTool, setOpenTool] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState('');
  const [copied, setCopied] = useState('');

  const [tokens, setTokens] = useState<AgentToken[]>([]);
  const [tokensLoading, setTokensLoading] = useState(false);
  const [tokenLoadError, setTokenLoadError] = useState('');
  const [allOrgs, setAllOrgs] = useState(false);
  const canManageTokens = isSuperAdmin(user?.typecompte);
  const [newToken, setNewToken] = useState<{ token: string; expiresAt: string | null } | null>(null);
  const [tokenLabel, setTokenLabel] = useState('AnythingLLM — agent Zifek');
  const [tokenChannel, setTokenChannel] = useState('anythingllm');
  const [tokenTtl, setTokenTtl] = useState(0);
  const [tokenError, setTokenError] = useState('');
  const [renewingId, setRenewingId] = useState<number | null>(null);

  const [testTool, setTestTool] = useState('search_all');
  const [testToken, setTestToken] = useState('');
  const [testParams, setTestParams] = useState('{"q":""}');
  const [testResult, setTestResult] = useState<string>('');
  const [testing, setTesting] = useState(false);

  const counts = useMemo(() => countByDomain(), []);

  // Génération lourde (plusieurs centaines de Ko) : uniquement à l'ouverture
  // de l'onglet Documentation, puis mémorisée.
  const packFiles = useMemo(() => (view === 'docs' ? agentPackFiles() : []), [view]);
  const docsPreview = useMemo(() => (view === 'docs' ? toolDocsMarkdown().slice(0, 6000) : ''), [view]);

  const loadTokens = useCallback(async () => {
    setTokensLoading(true);
    setTokenLoadError('');
    try {
      setTokens(allOrgs ? await listAgentTokensAll() : await listAgentTokens(org.id));
    } catch (e) {
      setTokens([]);
      setTokenLoadError(
        e instanceof Error ? e.message : 'Lecture des jetons impossible : vérifiez vos droits.',
      );
    } finally {
      setTokensLoading(false);
    }
  }, [org.id, allOrgs]);

  useEffect(() => { loadTokens(); }, [loadTokens]);

  // Aligne automatiquement le catalogue en base au premier chargement :
  // la passerelle serveur lit core_ai_tools, qui doit refléter le code.
  useEffect(() => {
    let cancelled = false;
    const ensureCatalog = async () => {
      try {
        const { count } = await supabase
          .from('core_ai_tools')
          .select('id', { count: 'exact', head: true });
        if (cancelled) return;
        if ((count ?? 0) < AGENT_TOOLS.length) {
          const res = await syncAgentCatalogToDb();
          if (!cancelled && !res.error) {
            setSyncMsg(`${res.total} outils disponibles · ${res.inserted} ajouté(s) à la base.`);
          }
        }
      } catch {
        /* la synchronisation est relancée manuellement si besoin */
      }
    };
    ensureCatalog();
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return AGENT_TOOLS.filter((t) => {
      if (domain !== 'all' && t.domain !== domain) return false;
      if (!q) return true;
      return `${t.key} ${t.label} ${t.description} ${t.path}`.toLowerCase().includes(q);
    });
  }, [domain, query]);

  const sync = async () => {
    setSyncing(true);
    setSyncMsg('');
    try {
      const res = await syncAgentCatalogToDb();
      setSyncMsg(res.error || `${res.total} outils alignés · ${res.inserted} ajouté(s) · ${res.updated} mis à jour.`);
    } finally {
      setSyncing(false);
    }
  };

  const copy = async (text: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(tag);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      setCopied('');
    }
  };

  const issueToken = async () => {
    setTokenError('');
    if (!canManageTokens) {
      setTokenError('Seul un administrateur peut créer un jeton d’agent.');
      return;
    }
    const res = await createAgentToken(
      { tenantId: org.tenant_id, organizationId: org.id, userId: user?.id ?? null },
      { label: tokenLabel, channel: tokenChannel, ttlMinutes: tokenTtl, platform: true },
    );
    if (!res.ok || !res.data) {
      setTokenError(res.error || 'Émission impossible.');
      return;
    }
    setNewToken({ token: res.data.token, expiresAt: res.data.expiresAt });
    loadTokens();
  };

  const revoke = async (id: number) => {
    await revokeAgentToken(id);
    loadTokens();
  };

  const renew = async (token: AgentToken) => {
    setTokenError('');
    if (!canManageTokens) {
      setTokenError('Seul un administrateur peut renouveler un jeton d’agent.');
      return;
    }
    setRenewingId(token.id);
    try {
      const res = await renewAgentToken(
        token,
        { tenantId: org.tenant_id, organizationId: org.id, userId: user?.id ?? null },
      );
      if (!res.ok || !res.data) {
        setTokenError(res.error || 'Renouvellement impossible.');
        return;
      }
      setNewToken({ token: res.data.token, expiresAt: res.data.expiresAt });
      await loadTokens();
    } finally {
      setRenewingId(null);
    }
  };

  const runTest = async () => {
    setTesting(true);
    setTestResult('');
    try {
      let params: Record<string, unknown> = {};
      try {
        params = JSON.parse(testParams || '') as Record<string, unknown>;
      } catch {
        setTestResult('Paramètres JSON invalides.');
        return;
      }
      const res = await invokeAgentGateway(testToken.trim(), testTool, params);
      setTestResult(JSON.stringify(res, null, 2));
    } finally {
      setTesting(false);
    }
  };

  const totalTools = AGENT_TOOLS.length;
  const confirmationTools = AGENT_TOOLS.filter((t) => t.requiresConfirmation).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-1 bg-background-100 rounded-full p-1 overflow-x-auto">
          {[
            { key: 'catalogue' as View, label: 'Catalogue', icon: 'ri-tools-line' },
            { key: 'api' as View, label: 'API & OpenAPI', icon: 'ri-code-s-slash-line' },
            { key: 'docs' as View, label: 'Documentation', icon: 'ri-file-text-line' },
            { key: 'grants' as View, label: 'Accès des outils', icon: 'ri-shield-keyhole-line' },
            { key: 'signed' as View, label: 'Lien signé', icon: 'ri-lock-2-line' },
            { key: 'anythingllm' as View, label: 'AnythingLLM', icon: 'ri-brain-line' },
            { key: 'tokens' as View, label: 'Jetons d’agent', icon: 'ri-key-2-line' },
            { key: 'test' as View, label: 'Tester', icon: 'ri-play-circle-line' },
          ].map((v) => (
            <button
              key={v.key}
              onClick={() => setView(v.key)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${view === v.key ? 'bg-background-50 text-foreground-950 shadow-sm' : 'text-foreground-500 hover:text-foreground-700'}`}
            >
              <i className={v.icon}></i>
              {v.label}
            </button>
          ))}
        </div>
        <button
          onClick={sync}
          disabled={syncing}
          className="flex items-center gap-2 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50"
        >
          <i className={syncing ? 'ri-loader-4-line animate-spin' : 'ri-refresh-line'}></i>
          Aligner le catalogue en base
        </button>
      </div>

      {syncMsg && (
        <div className="p-3 rounded-md bg-secondary-100/70 border border-secondary-200 text-xs text-secondary-900 flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>
          {syncMsg}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { icon: 'ri-tools-line', value: totalTools, label: 'Outils exposés', tone: 'bg-primary-100 text-primary-700' },
          { icon: 'ri-apps-2-line', value: AGENT_DOMAINS.length, label: 'Domaines couverts', tone: 'bg-secondary-100 text-secondary-700' },
          { icon: 'ri-shield-check-line', value: confirmationTools, label: 'Avec confirmation', tone: 'bg-accent-100 text-accent-700' },
          { icon: 'ri-key-2-line', value: tokens.filter((t) => t.status === 'active').length, label: 'Jetons actifs', tone: 'bg-background-100 text-foreground-700' },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border border-background-200/70 bg-background-50 p-3.5">
            <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${k.tone}`}>
              <i className={k.icon}></i>
            </span>
            <p className="text-xl font-bold text-foreground-950 mt-2">{k.value}</p>
            <p className="text-[11px] text-foreground-500">{k.label}</p>
          </div>
        ))}
      </div>

      {view === 'catalogue' && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400"></i>
              <input
                className={`${INPUT} pl-9`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher un outil, un endpoint, une permission…"
              />
            </div>
            <select className={`${INPUT} sm:w-64`} value={domain} onChange={(e) => setDomain(e.target.value as AgentToolDomain | 'all')}>
              <option value="all">Tous les domaines ({totalTools})</option>
              {AGENT_DOMAINS.map((d) => (
                <option key={d.key} value={d.key}>{d.label} ({counts[d.key] || 0})</option>
              ))}
            </select>
          </div>

          <div className="rounded-lg border border-background-200/70 bg-background-50 overflow-hidden">
            <div className="divide-y divide-background-200/60 max-h-[620px] overflow-y-auto">
              {filtered.map((t) => {
                const risk = riskMeta(t.risk);
                const dm = domainMeta(t.domain);
                const open = openTool === t.key;
                return (
                  <div key={t.key} className="px-4 py-3 hover:bg-background-100/40 transition-colors">
                    <button
                      onClick={() => setOpenTool(open ? null : t.key)}
                      className="w-full text-left cursor-pointer flex items-start gap-3"
                    >
                      <span className="w-8 h-8 rounded-lg bg-background-100 text-foreground-600 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <i className={dm.icon}></i>
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-1.5">
                          <code className="text-[11px] px-1.5 py-0.5 rounded bg-background-100 text-foreground-800">{t.key}</code>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${METHOD_CLASS[t.httpMethod] || METHOD_CLASS.GET}`}>{t.httpMethod}</span>
                          <span className={`text-[10px] px-1.5 py-0.5 rounded ${risk.className}`}>{risk.label}</span>
                          {t.requiresConfirmation && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-800">confirmation</span>
                          )}
                        </span>
                        <span className="block text-xs text-foreground-600 mt-1">{t.label} — {t.description}</span>
                        <span className="block text-[11px] text-foreground-400 mt-0.5">
                          {t.path} · permission : {t.permission}
                        </span>
                      </span>
                      <i className={`mt-1 text-foreground-400 flex-shrink-0 ${open ? 'ri-subtract-line' : 'ri-add-line'}`}></i>
                    </button>
                    {open && (
                      <div className="mt-3 grid grid-cols-1 lg:grid-cols-2 gap-2">
                        <pre className="bg-background-100/60 rounded-md p-2.5 text-[11px] text-foreground-700 overflow-auto max-h-52 whitespace-pre-wrap break-words">
{JSON.stringify(t.input, null, 2)}
                        </pre>
                        <pre className="bg-background-100/60 rounded-md p-2.5 text-[11px] text-foreground-700 overflow-auto max-h-52 whitespace-pre-wrap break-words">
{JSON.stringify(t.output, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                );
              })}
              {filtered.length === 0 && (
                <p className="px-4 py-8 text-xs text-foreground-400 text-center">Aucun outil ne correspond à cette recherche.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {view === 'api' && (
        <div className="space-y-3">
          <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
              <i className="ri-link-m text-primary-600"></i>
              API unifiée Zifek Core
            </h4>
            <p className="text-xs text-foreground-500 mt-1">
              Une seule adresse pour les agents : <code className="bg-background-100 px-1.5 py-0.5 rounded">{gatewayUrl()}</code>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
              <button onClick={downloadOpenApiSpec} className="flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap">
                <i className="ri-download-2-line"></i> Télécharger openapi.json
              </button>
              <button onClick={() => copy(openApiJson(true), 'spec')} className="flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-background-100 text-foreground-700 text-xs font-semibold hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap">
                <i className={copied === 'spec' ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                {copied === 'spec' ? 'Copié' : 'Copier le document OpenAPI'}
              </button>
            </div>
          </div>

          <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <h4 className="text-sm font-semibold text-foreground-900 mb-2">Contrat d’appel</h4>
            <pre className="bg-background-100/60 rounded-md p-3 text-[11px] text-foreground-700 overflow-auto whitespace-pre-wrap break-words">
{`POST ${gatewayUrl()}
Headers:
  Content-Type: application/json
  x-zifek-agent-token: <jeton émis par Zifek Core>
Body:
{
  "tool": "search_accommodations",
  "params": { "city": "Fès", "check_in": "2026-12-15", "check_out": "2026-12-18", "guests": 2 }
}

Réponse:
{ "ok": true, "tool": "...", "count": 3, "data": [ ... ] }`}
            </pre>
          </div>

          <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <h4 className="text-sm font-semibold text-foreground-900 mb-2">Endpoints de documentation</h4>
            <ul className="space-y-1.5 text-xs text-foreground-600">
              <li className="flex items-center gap-2"><i className="ri-arrow-right-s-line text-foreground-400"></i><code className="bg-background-100 px-1.5 py-0.5 rounded">GET {gatewayUrl()}/tools</code> — catalogue servi par le Core</li>
              <li className="flex items-center gap-2"><i className="ri-arrow-right-s-line text-foreground-400"></i><code className="bg-background-100 px-1.5 py-0.5 rounded">GET {gatewayUrl()}/openapi.json</code> — document OpenAPI 3.1</li>
              <li className="flex items-center gap-2"><i className="ri-arrow-right-s-line text-foreground-400"></i><code className="bg-background-100 px-1.5 py-0.5 rounded">POST {gatewayUrl()}</code> — exécution d’un outil</li>
            </ul>
          </div>
        </div>
      )}

      {view === 'docs' && (
        <div className="space-y-3">
          <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <div className="flex flex-wrap items-start gap-2 justify-between">
              <div className="min-w-0">
                <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
                  <i className="ri-file-text-line text-primary-600"></i>
                  Documentation de tous les outils
                </h4>
                <p className="text-xs text-foreground-500 mt-1 max-w-xl">
                  Générée depuis le catalogue réel : {AGENT_TOOLS.length} outils, {AGENT_DOMAINS.length} domaines.
                  Le pack ZIP contient le plugin, le handler, l’OpenAPI et les règles — prêt à déposer dans un autre agent.
                </p>
              </div>
              <span className="text-[10px] px-2 py-1 rounded-full bg-accent-100 text-accent-900 font-semibold whitespace-nowrap">
                catalogue vérifié
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
              <button
                onClick={downloadToolDocsMarkdown}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-md bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className="ri-markdown-line"></i> Documentation complète (.md)
              </button>
              <button
                onClick={downloadAgentPack}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-md bg-accent-500 text-background-50 text-xs font-semibold hover:bg-accent-600 transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className="ri-download-cloud-2-line"></i> Pack agent complet (.zip)
              </button>
              <button
                onClick={downloadToolDocsBundle}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-md bg-background-100 text-foreground-700 text-xs font-semibold hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className="ri-braces-line"></i> Catalogue + contrats (.json)
              </button>
              <button
                onClick={downloadOpenApiSpec}
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-md bg-background-100 text-foreground-700 text-xs font-semibold hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className="ri-code-s-slash-line"></i> OpenAPI 3.1 (.json)
              </button>
            </div>
          </div>

          <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <h4 className="text-sm font-semibold text-foreground-900 mb-2 flex items-center gap-2">
              <i className="ri-folder-zip-line text-foreground-500"></i>
              Contenu du pack agent
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {packFiles.map((f) => (
                <button
                  key={f.name}
                  onClick={() => downloadTextDoc(f.name, f.content, f.name.endsWith('.json') ? 'application/json' : 'text/plain;charset=utf-8')}
                  className="flex items-center gap-2 px-2.5 py-2 rounded-md border border-background-200/70 bg-background-100/50 text-[11px] text-foreground-700 hover:bg-background-200/60 transition-colors cursor-pointer text-left"
                >
                  <i className="ri-download-2-line text-foreground-400 flex-shrink-0"></i>
                  <span className="truncate">{f.name}</span>
                </button>
              ))}
            </div>
            <p className="text-[10px] text-foreground-400 mt-2">
              Chaque fichier est téléchargeable séparément si vous ne voulez que la documentation.
            </p>
          </div>

          <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <div className="flex flex-wrap items-center gap-2 justify-between mb-2">
              <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
                <i className="ri-shield-check-line text-primary-600"></i>
                Contrat de vérité et sécurité
              </h4>
              <div className="flex gap-2">
                <button
                  onClick={() => copy(JSON.stringify(toolDocsBundle().truth_contract, null, 2), 'truth')}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <i className={copied === 'truth' ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                  {copied === 'truth' ? 'Copié' : 'Copier'}
                </button>
                <button
                  onClick={() => copy(anythingLlmIntegrationGuide(), 'guide')}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <i className={copied === 'guide' ? 'ri-check-line' : 'ri-book-open-line'}></i>
                  {copied === 'guide' ? 'Guide copié' : 'Guide d’intégration'}
                </button>
              </div>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-foreground-600">
              {[
                'Une recherche ne confirme jamais une disponibilité',
                'Une disponibilité n’est pas une réservation',
                'Un devis non validé n’est pas un prix payable',
                'price_available = false interdit tout montant',
                'quotable = false interdit un devis finalisé',
                'preview_ready = false interdit une pré-réservation',
                'intent_ref = null interdit toute référence inventée',
                'Aucun user_id transmis par le modèle (résolu par le jeton)',
                'Médias privés : URL signée temporaire, jamais de clé exposée',
                'Isolation stricte entre organisations et commerces',
              ].map((r) => (
                <li key={r} className="flex items-start gap-1.5">
                  <i className="ri-checkbox-circle-line text-primary-600 mt-0.5"></i>
                  <span>{r}</span>
                </li>
              ))}
            </ul>
          </div>

          <details className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
            <summary className="px-4 py-3 cursor-pointer text-xs font-semibold text-foreground-800 flex items-center gap-2">
              <i className="ri-eye-line text-foreground-400"></i>
              Aperçu de la documentation générée
            </summary>
            <pre className="px-4 pb-4 text-[11px] leading-relaxed text-foreground-700 max-h-[420px] overflow-auto whitespace-pre-wrap break-words">
{docsPreview}
{'\n\n… document complet disponible au téléchargement.'}
            </pre>
          </details>
        </div>
      )}

      {view === 'grants' && <AgentGrantsPanel org={org} />}

      {view === 'signed' && <SignedMediaTestPanel />}

      {view === 'anythingllm' && (
        <div className="space-y-3">
          <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
              <i className="ri-flow-chart text-primary-600"></i>
              Chaîne d’exécution
            </h4>
            <div className="flex flex-wrap items-center gap-1.5 mt-3 text-[11px]">
              {['Utilisateur', 'Chat Zifek AI', 'Backend Zifek', 'AnythingLLM', 'Outils Core', 'Modules Zifek'].map((s, i, arr) => (
                <span key={s} className="flex items-center gap-1.5">
                  <span className={`px-2.5 py-1 rounded-full font-medium whitespace-nowrap ${i === 3 ? 'bg-accent-100 text-accent-900' : i === 4 ? 'bg-primary-100 text-primary-900' : 'bg-background-100 text-foreground-700'}`}>{s}</span>
                  {i < arr.length - 1 && <i className="ri-arrow-right-line text-foreground-300"></i>}
                </span>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-foreground-900 mb-2">Manifeste de l’agent</h4>
              <p className="text-xs text-foreground-500 mb-3">
                À importer dans AnythingLLM (Custom Agent Skills) : {AGENT_TOOLS.length} outils, identité imposée par jeton.
              </p>
              <div className="flex flex-wrap gap-2">
                <button onClick={downloadAgentPack} className="flex items-center gap-2 px-3 py-2 rounded-md bg-accent-500 text-background-50 text-xs font-semibold hover:bg-accent-600 transition-colors cursor-pointer whitespace-nowrap">
                  <i className="ri-download-cloud-2-line"></i>
                  Télécharger le pack (.zip)
                </button>
                <button onClick={() => copy(JSON.stringify(buildAgentManifest(), null, 2), 'manifest')} className="flex items-center gap-2 px-3 py-2 rounded-md bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap">
                  <i className={copied === 'manifest' ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                  {copied === 'manifest' ? 'Manifeste copié' : 'Copier le manifeste'}
                </button>
                <button onClick={() => copy(anythingLlmIntegrationGuide(), 'guide')} className="flex items-center gap-2 px-3 py-2 rounded-md bg-background-100 text-foreground-700 text-xs font-semibold hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap">
                  <i className={copied === 'guide' ? 'ri-check-line' : 'ri-book-open-line'}></i>
                  {copied === 'guide' ? 'Guide copié' : 'Guide d’intégration'}
                </button>
              </div>
            </div>

            <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
              <h4 className="text-sm font-semibold text-foreground-900 mb-2">Garde-fous appliqués</h4>
              <ul className="space-y-1.5 text-[11px] text-foreground-600">
                {[
                  'Jeton vérifié côté serveur, lié à un utilisateur et à une conversation',
                  'Isolation tenant : aucune donnée d’un autre compte',
                  'Permission contrôlée avant chaque outil',
                  'Validation des paramètres et refus explicite si indisponible',
                  'Idempotence sur les réservations et commandes sensibles',
                  'Journalisation de chaque appel et de chaque décision',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-1.5">
                    <i className="ri-shield-check-line text-primary-600 mt-0.5"></i>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {view === 'tokens' && (
        <div className="space-y-3">
          <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h4 className="text-sm font-semibold text-foreground-900">Émettre un jeton d’agent</h4>
              <span className="text-[10px] px-2 py-1 rounded-full bg-secondary-100 text-secondary-900 font-semibold whitespace-nowrap">
                Organisation : {org.commercial_name || org.legal_name || `#${org.id}`}
              </span>
            </div>
            {!canManageTokens ? (
              <div className="p-3 rounded-md bg-background-100 border border-background-200/70 text-xs text-foreground-600 flex items-start gap-2">
                <i className="ri-lock-2-line mt-0.5"></i>
                <span>
                  Seul un administrateur de la plateforme peut créer, renouveler ou révoquer un jeton d’agent.
                  Contactez l’administrateur pour obtenir un jeton actif.
                </span>
              </div>
            ) : (
              <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="block">
                <span className="block text-[11px] font-medium text-foreground-600 mb-1">Libellé</span>
                <input className={INPUT} value={tokenLabel} onChange={(e) => setTokenLabel(e.target.value)} />
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-foreground-600 mb-1">Canal</span>
                <select className={INPUT} value={tokenChannel} onChange={(e) => setTokenChannel(e.target.value)}>
                  {AGENT_CHANNELS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                </select>
              </label>
              <label className="block">
                <span className="block text-[11px] font-medium text-foreground-600 mb-1">Durée de validité</span>
                <select className={INPUT} value={tokenTtl} onChange={(e) => setTokenTtl(Number(e.target.value))}>
                  {AGENT_TOKEN_TTL_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>{p.label}</option>
                  ))}
                </select>
              </label>
            </div>
            <button onClick={issueToken} className="mt-3 px-4 py-2 rounded-md bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap flex items-center gap-2">
              <i className="ri-key-2-line"></i> Générer le jeton
            </button>
            {tokenError && <p className="mt-2 text-xs text-red-600">{tokenError}</p>}
            {newToken && (
              <div className="mt-3 p-3 rounded-md bg-accent-100/70 border border-accent-300">
                <p className="text-[11px] font-semibold text-accent-900 flex items-center gap-1.5">
                  <i className="ri-error-warning-line"></i> Ce jeton ne sera plus affiché.
                </p>
                <div className="flex items-center gap-2 mt-2">
                  <code className="flex-1 text-[11px] bg-background-50 rounded px-2 py-1.5 break-all">{newToken.token}</code>
                  <button onClick={() => copy(newToken.token, 'token')} className="w-8 h-8 rounded-md bg-background-50 text-foreground-700 flex items-center justify-center hover:bg-background-200/70 cursor-pointer flex-shrink-0">
                    <i className={copied === 'token' ? 'ri-check-line' : 'ri-file-copy-line'}></i>
                  </button>
                </div>
                <p className="text-[10px] text-accent-900 mt-1.5">
                  {newToken.expiresAt
                    ? `Expire le ${new Date(newToken.expiresAt).toLocaleString('fr-FR')}`
                    : 'Sans expiration — révocable à tout moment depuis cette liste.'}
                </p>
              </div>
            )}
              </>
            )}
          </div>

          {tokens.some((t) => effectiveAgentTokenStatus(t) === 'expired') && (
            <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <i className="ri-error-warning-line mt-0.5"></i>
              <span>
                Un jeton d’agent est expiré : la passerelle refuse alors toute action réelle (disponibilité,
                devis, pré-réservation, réservation) avec le code <code className="bg-background-50 px-1 rounded">token_expired</code>.
                Cliquez sur « Renouveler », puis remplacez le jeton dans la configuration AnythingLLM
                (en-tête <code className="bg-background-50 px-1 rounded">x-zifek-agent-token</code>).
              </span>
            </div>
          )}

          <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-background-200/60 flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-semibold text-foreground-900">Jetons émis</h4>
              {canManageTokens && (
                <button
                  onClick={() => setAllOrgs((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${allOrgs ? 'bg-primary-100 text-primary-900' : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'}`}
                >
                  <i className={allOrgs ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'}></i>
                  Toutes les organisations
                </button>
              )}
              <button
                onClick={loadTokens}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background-100 text-foreground-600 text-[10px] font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70 transition-colors"
              >
                <i className={tokensLoading ? 'ri-loader-4-line animate-spin' : 'ri-refresh-line'}></i>
                Actualiser
              </button>
              <span className="text-[11px] text-foreground-400 ml-auto">{tokens.length}</span>
            </div>
            {tokenLoadError && (
              <div className="mx-4 mt-3 p-2.5 rounded-md bg-red-50 border border-red-200 text-[11px] text-red-700 flex items-start gap-2">
                <i className="ri-error-warning-line mt-0.5"></i>
                <span>{tokenLoadError}</span>
              </div>
            )}
            {tokensLoading ? (
              <div className="flex items-center justify-center py-10"><i className="ri-loader-4-line animate-spin text-xl text-primary-500"></i></div>
            ) : tokens.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-xs text-foreground-500">
                  Aucun jeton pour {allOrgs ? 'aucune organisation' : (org.commercial_name || org.legal_name || `l’organisation #${org.id}`)}.
                </p>
                {canManageTokens && !allOrgs && (
                  <button
                    onClick={() => setAllOrgs(true)}
                    className="mt-2 text-[11px] font-semibold text-primary-700 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Voir les jetons de toutes les organisations
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-background-200/60 max-h-[380px] overflow-y-auto">
                {tokens.map((t) => {
                  const status = effectiveAgentTokenStatus(t);
                  const meta = agentTokenMeta(status);
                  return (
                    <div key={t.id} className="flex items-center gap-3 px-4 py-2.5">
                      <i className="ri-key-2-line text-foreground-400"></i>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-foreground-800 truncate">{t.label || `Jeton #${t.id}`}</p>
                        <p className="text-[11px] text-foreground-400 truncate">
                          {allOrgs ? `Organisation #${t.organization_id ?? '—'} · ` : ''}
                          {t.token_prefix || '—'}… · {t.channel || '—'}
                          {t.expires_at
                            ? ` · expire ${new Date(t.expires_at).toLocaleDateString('fr-FR')}`
                            : ' · sans expiration'}
                        </p>
                      </div>
                      <span className={`text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap ${meta.className}`}>{meta.label}</span>
                      {isPlatformAgentToken(t) && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap bg-accent-100 text-accent-900 font-semibold" title="Accès à tous les produits, services, annonces et réservations, quel que soit le vendeur">
                          Tous les vendeurs
                        </span>
                      )}
                      {status !== 'revoked' && canManageTokens && (
                        <button
                          onClick={() => renew(t)}
                          disabled={renewingId === t.id}
                          className="text-[11px] font-semibold text-primary-700 hover:underline cursor-pointer whitespace-nowrap disabled:opacity-50 flex items-center gap-1"
                        >
                          {renewingId === t.id && <i className="ri-loader-4-line animate-spin"></i>}
                          Renouveler
                        </button>
                      )}
                      {status === 'active' && canManageTokens && (
                        <button onClick={() => revoke(t.id)} className="text-[11px] text-red-600 hover:underline cursor-pointer whitespace-nowrap">Révoquer</button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {view === 'test' && (
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="block">
              <span className="block text-[11px] font-medium text-foreground-600 mb-1">Outil</span>
              <select className={INPUT} value={testTool} onChange={(e) => setTestTool(e.target.value)}>
                {AGENT_TOOLS.map((t) => <option key={t.key} value={t.key}>{t.key}</option>)}
              </select>
            </label>
            <label className="block">
              <span className="block text-[11px] font-medium text-foreground-600 mb-1">Jeton d’agent</span>
              <input className={INPUT} value={testToken} onChange={(e) => setTestToken(e.target.value)} placeholder="zfa_…" />
            </label>
          </div>
          <label className="block">
            <span className="block text-[11px] font-medium text-foreground-600 mb-1">Paramètres JSON</span>
            <textarea className={`${INPUT} resize-none font-mono text-xs`} rows={4} value={testParams} onChange={(e) => setTestParams(e.target.value)}></textarea>
          </label>
          <button onClick={runTest} disabled={testing || !testToken.trim()} className="px-4 py-2 rounded-md bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap flex items-center gap-2">
            {testing ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-flashlight-line"></i>}
            Exécuter via la passerelle
          </button>
          {testResult && (
            <pre className="bg-background-100/60 rounded-md p-3 text-[11px] text-foreground-700 overflow-auto max-h-72 whitespace-pre-wrap break-words">
{testResult}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}