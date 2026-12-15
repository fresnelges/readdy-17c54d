import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import {
  agentPromptMarkdown,
  agentPromptStats,
  AGENT_MEDIA_TOOL_BY_TYPE,
  AGENT_PROMPT_VERSION,
} from '@/lib/coreAgentPrompt';

interface ApplyResponse {
  ok?: boolean;
  message?: string;
  error?: { code?: string; message?: string } | string;
  workspaceSlug?: string;
  characters?: number;
  promptVersion?: string | null;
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
 * Consignes de l'agent Zifek.
 *
 * Le texte affiché vient du module canonique partagé avec le pack agent :
 * il n'est donc jamais désynchronisé de la documentation livrée.
 * Le bouton d'application écrit réellement ce prompt dans le workspace
 * AnythingLLM (POST /api/v1/workspace/{slug}/update) et rapporte la réponse
 * du VPS telle quelle.
 */
export default function AgentPromptPanel({ workspaceSlug }: { workspaceSlug?: string }) {
  const { user } = useAuth();
  const prompt = useMemo(() => agentPromptMarkdown(), []);
  const stats = useMemo(() => agentPromptStats(), []);

  const [slug, setSlug] = useState(workspaceSlug || '');
  const [applying, setApplying] = useState(false);
  const [copied, setCopied] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (workspaceSlug) setSlug(workspaceSlug);
  }, [workspaceSlug]);

  const copyPrompt = async () => {
    setError(null);
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setError('Copie impossible depuis ce navigateur. Utilisez le téléchargement.');
    }
  };

  const downloadPrompt = () => {
    const blob = new Blob([prompt], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'zifek-agent-system-prompt-' + AGENT_PROMPT_VERSION + '.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const applyPrompt = async () => {
    setApplying(true);
    setError(null);
    setMessage(null);
    try {
      const { data, error: fnError } = await supabase.functions.invoke('anythingllm-admin', {
        body: {
          action: 'apply_prompt',
          userId: user?.id ?? null,
          workspaceSlug: slug.trim(),
          systemPrompt: prompt,
          promptVersion: AGENT_PROMPT_VERSION,
        },
      });
      if (fnError) throw new Error(await extractFunctionError(fnError));
      const payload = (data || {}) as ApplyResponse;
      if (payload.ok !== true) {
        setError(payload.message || 'Le VPS n’a pas confirmé la mise à jour du prompt.');
        return;
      }
      setMessage(
        (payload.message || 'Prompt appliqué au workspace.') +
          (payload.workspaceSlug ? ` (workspace : ${payload.workspaceSlug})` : ''),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Application impossible.');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
      <div className="flex items-start gap-4">
        <div className="w-10 h-10 rounded-lg bg-secondary-100 text-secondary-700 flex items-center justify-center flex-shrink-0">
          <i className="ri-file-text-line text-lg"></i>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <h3 className="text-sm font-semibold text-foreground-900">Consignes de l’agent</h3>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-primary-100 text-primary-700 font-medium">
              Version {stats.version}
            </span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-background-100 text-foreground-500 font-medium">
              {stats.sections} sections · {stats.words} mots
            </span>
          </div>
          <p className="text-xs text-foreground-500 mb-4 leading-relaxed">
            Recherche, classement, images obligatoires, cartes, liens vers le site du vendeur et
            interdiction d’inventer une disponibilité : toutes ces règles sont dans un seul texte,
            identique à celui du pack agent téléchargeable.
          </p>

          <div className="rounded-lg border border-background-200/70 bg-background-100/60 p-3 mb-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <p className="text-[11px] font-semibold text-foreground-700">Outil d’images par type de résultat</p>
              <span className="text-[10px] text-foreground-400">noms réels du catalogue</span>
            </div>
            <ul className="space-y-1">
              {AGENT_MEDIA_TOOL_BY_TYPE.map((row) => (
                <li key={row.type} className="flex items-center justify-between gap-3 text-[11px]">
                  <span className="text-foreground-600 min-w-0 truncate">{row.label}</span>
                  <span className="font-mono text-foreground-900 bg-background-50 border border-background-200/70 rounded px-1.5 py-0.5 whitespace-nowrap">
                    {row.tool}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="mb-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => { void copyPrompt(); }}
                className="h-9 px-3 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer border border-background-200/70 bg-background-50 text-foreground-700 hover:bg-background-100 transition-colors flex items-center gap-1.5"
              >
                <i className={copied ? 'ri-check-line text-green-600' : 'ri-file-copy-line'}></i>
                {copied ? 'Copié' : 'Copier le prompt'}
              </button>
              <button
                type="button"
                onClick={downloadPrompt}
                className="h-9 px-3 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer border border-background-200/70 bg-background-50 text-foreground-700 hover:bg-background-100 transition-colors flex items-center gap-1.5"
              >
                <i className="ri-download-line"></i>
                Télécharger .md
              </button>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                className="h-9 px-3 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer border border-background-200/70 bg-background-50 text-foreground-700 hover:bg-background-100 transition-colors flex items-center gap-1.5"
              >
                <i className={expanded ? 'ri-eye-off-line' : 'ri-eye-line'}></i>
                {expanded ? 'Masquer le texte' : 'Lire le texte'}
              </button>
            </div>
          </div>

          {expanded && (
            <pre className="mb-4 max-h-72 overflow-auto rounded-lg border border-background-200/70 bg-background-100/70 p-3 text-[11px] leading-relaxed text-foreground-800 whitespace-pre-wrap break-words">
              {prompt}
            </pre>
          )}

          <div className="rounded-lg border border-background-200/70 bg-background-100/60 p-3">
            <label
              className="block text-xs font-medium text-foreground-600 mb-1.5"
              htmlFor="agent-prompt-workspace"
            >
              Workspace AnythingLLM à mettre à jour
            </label>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <input
                id="agent-prompt-workspace"
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="zifek-chat-web"
                autoComplete="off"
                className="flex-1 min-w-0 h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 font-mono"
              />
              <button
                type="button"
                onClick={() => { void applyPrompt(); }}
                disabled={applying || !slug.trim()}
                className="h-10 px-4 rounded-md text-sm font-semibold whitespace-nowrap cursor-pointer bg-foreground-950 text-background-50 hover:bg-foreground-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {applying ? (
                  <><i className="ri-loader-4-line animate-spin text-xs"></i>Application…</>
                ) : (
                  <><i className="ri-upload-cloud-2-line text-xs"></i>Appliquer au workspace</>
                )}
              </button>
            </div>
            <p className="text-[10px] text-foreground-400 mt-1.5 leading-relaxed">
              Le texte remplace le prompt système actuel de ce workspace. Si le VPS refuse la clé ou
              le workspace, aucun succès n’est affiché : le message renvoyé par AnythingLLM apparaît
              tel quel ci-dessous.
            </p>
          </div>

          {message && (
            <p className="text-xs text-green-700 bg-green-50 border border-green-100 px-3 py-2 rounded-md mt-3 flex items-start gap-1.5">
              <i className="ri-checkbox-circle-line mt-0.5 flex-shrink-0"></i>
              {message}
            </p>
          )}
          {error && (
            <p className="text-xs text-red-600 bg-red-50 border border-red-100 px-3 py-2 rounded-md mt-3 flex items-start gap-1.5">
              <i className="ri-error-warning-line mt-0.5 flex-shrink-0"></i>
              {error}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}