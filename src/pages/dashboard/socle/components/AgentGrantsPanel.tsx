import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CoreOrganization } from '@/lib/zifekCore';
import { useAuth } from '@/hooks/useAuth';
import { AGENT_TOOLS, riskMeta } from '@/lib/coreAgentCatalog';
import {
  AGENT_ELEMENTS,
  deleteToolGrant,
  elementMeta,
  loadToolGrants,
  saveToolGrant,
  type ToolGrant,
} from '@/lib/coreAgentGrants';

interface Props {
  org: CoreOrganization;
}

const INPUT = 'w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-300 transition-colors';

const QUICK_TOOLS = [
  'create_payment_session',
  'request_refund',
  'create_booking',
  'confirm_order',
  'add_to_cart',
  'check_availability',
];

export default function AgentGrantsPanel({ org }: Props) {
  const { user } = useAuth();
  const [grants, setGrants] = useState<Record<string, ToolGrant>>({});
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const [dirty, setDirty] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [toolInput, setToolInput] = useState('');
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const toolIndex = useMemo(() => {
    const map = new Map<string, (typeof AGENT_TOOLS)[number]>();
    AGENT_TOOLS.forEach((t) => map.set(t.key, t));
    return map;
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rows = await loadToolGrants(org.id);
      setGrants(rows);
      const nextDrafts: Record<string, string[]> = {};
      Object.values(rows).forEach((g) => { nextDrafts[g.toolKey] = [...g.elements]; });
      setDrafts(nextDrafts);
      setDirty({});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger la matrice d’accès.');
    } finally {
      setLoading(false);
    }
  }, [org.id]);

  useEffect(() => { load(); }, [load]);

  const addTool = async (rawKey: string) => {
    const key = rawKey.trim();
    if (!key) return;
    setError('');
    setMessage('');
    const existing = grants[key];
    if (existing) {
      setMessage(`« ${key} » est déjà configuré.`);
      return;
    }
    // Par défaut, on autorise tous les éléments du domaine de l'outil
    // pour que la configuration ajoutée reste immédiatement cohérente.
    const tool = toolIndex.get(key);
    const suggested = elementKeysForTool(tool?.domain || '', key);
    setSavingKey(key);
    try {
      const res = await saveToolGrant(org.id, org.tenant_id, user?.id ?? null, key, suggested);
      if (!res.ok) { setError(res.error || 'Ajout impossible.'); return; }
      setToolInput('');
      setMessage(`Outil « ${key} » ajouté avec ${suggested.length} élément(s). Décochez ce que l’agent ne doit pas atteindre.`);
      await load();
    } finally {
      setSavingKey(null);
    }
  };

  const toggleElement = (toolKey: string, element: string) => {
    setDrafts((prev) => {
      const current = prev[toolKey] || [];
      const next = current.includes(element)
        ? current.filter((e) => e !== element)
        : [...current, element];
      return { ...prev, [toolKey]: next };
    });
    setDirty((prev) => ({ ...prev, [toolKey]: true }));
  };

  const saveTool = async (toolKey: string) => {
    setSavingKey(toolKey);
    setError('');
    setMessage('');
    try {
      const res = await saveToolGrant(
        org.id,
        org.tenant_id,
        user?.id ?? null,
        toolKey,
        drafts[toolKey] || [],
      );
      if (!res.ok) { setError(res.error || 'Enregistrement impossible.'); return; }
      setMessage(`Accès de « ${toolKey} » enregistrés.`);
      await load();
    } finally {
      setSavingKey(null);
    }
  };

  const removeTool = async (toolKey: string) => {
    setSavingKey(toolKey);
    setError('');
    setMessage('');
    try {
      const res = await deleteToolGrant(org.id, toolKey);
      if (!res.ok) { setError(res.error || 'Suppression impossible.'); return; }
      setMessage(`Configuration de « ${toolKey} » supprimée : l’outil repasse au comportement par défaut.`);
      await load();
    } finally {
      setSavingKey(null);
    }
  };

  const configured = Object.values(grants).sort((a, b) => a.toolKey.localeCompare(b.toolKey));
  const coveredElements = new Set<string>();
  configured.forEach((g) => g.elements.forEach((e) => coveredElements.add(e)));

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-bold font-heading text-foreground-950 flex items-center gap-2">
          <i className="ri-shield-keyhole-line text-primary-600"></i>
          Matrice d’accès de l’agent IA
        </h4>
        <p className="text-xs text-foreground-500 mt-1 max-w-3xl">
          Ajoutez un outil (par exemple <code className="bg-background-100 px-1 py-0.5 rounded">create_payment_session</code>)
          puis cochez les éléments que l’agent peut atteindre avec cet outil. Décocher un élément retire cet accès.
        </p>
      </div>

      <div className="rounded-lg border border-background-200/70 bg-background-50 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            className={INPUT}
            list="core-agent-tool-keys"
            value={toolInput}
            onChange={(e) => setToolInput(e.target.value)}
            placeholder="create_payment_session, request_refund, …"
          />
          <datalist id="core-agent-tool-keys">
            {AGENT_TOOLS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </datalist>
          <button
            onClick={() => addTool(toolInput)}
            disabled={!toolInput.trim() || savingKey === toolInput.trim()}
            className="px-4 py-2 rounded-md bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-40 flex items-center gap-2"
          >
            {savingKey === toolInput.trim() ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-add-line"></i>}
            Ajouter l’outil
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-foreground-400 mr-1">Accès sensibles fréquents :</span>
          {QUICK_TOOLS.map((key) => (
            <button
              key={key}
              onClick={() => addTool(key)}
              className="text-[11px] px-2 py-0.5 rounded-full bg-background-100 text-foreground-700 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2"><i className="ri-error-warning-line"></i>{error}</span>
          <button onClick={load} className="underline cursor-pointer whitespace-nowrap">Réessayer</button>
        </div>
      )}
      {message && (
        <div className="p-3 rounded-md bg-secondary-100/70 border border-secondary-200 text-xs text-secondary-900 flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>
          {message}
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { icon: 'ri-tools-line', value: configured.length, label: 'Outils configurés', tone: 'bg-primary-100 text-primary-700' },
          { icon: 'ri-checkbox-multiple-line', value: coveredElements.size, label: 'Éléments ouverts', tone: 'bg-accent-100 text-accent-700' },
          { icon: 'ri-forbid-2-line', value: configured.filter((g) => g.elements.length === 0).length, label: 'Outils bloqués', tone: 'bg-background-100 text-foreground-600' },
          { icon: 'ri-shield-check-line', value: AGENT_ELEMENTS.length, label: 'Éléments disponibles', tone: 'bg-secondary-100 text-secondary-700' },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border border-background-200/70 bg-background-50 p-3.5">
            <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${k.tone}`}><i className={k.icon}></i></span>
            <p className="text-xl font-bold text-foreground-950 mt-2">{k.value}</p>
            <p className="text-[11px] text-foreground-500">{k.label}</p>
          </div>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-14">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : configured.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-12 bg-background-50 border border-background-200/70 rounded-lg text-center px-6">
          <div className="w-14 h-14 rounded-full bg-background-100 flex items-center justify-center mb-3">
            <i className="ri-shield-keyhole-line text-2xl text-foreground-400"></i>
          </div>
          <p className="text-foreground-800 font-medium">Aucun outil restreint pour le moment</p>
          <p className="text-xs text-foreground-500 mt-1 max-w-md">
            Sans configuration, chaque outil conserve son comportement d’origine. Ajoutez un outil ci-dessus
            pour définir précisément ce que l’agent peut atteindre.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {configured.map((grant) => {
            const tool = toolIndex.get(grant.toolKey);
            const risk = tool ? riskMeta(tool.risk) : null;
            const selected = drafts[grant.toolKey] ?? grant.elements;
            const busy = savingKey === grant.toolKey;
            return (
              <div key={grant.toolKey} className="rounded-lg border border-background-200/70 bg-background-50">
                <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-background-200/60">
                  <code className="text-[11px] px-1.5 py-0.5 rounded bg-background-100 text-foreground-800">{grant.toolKey}</code>
                  {tool && <span className="text-xs text-foreground-600 truncate">{tool.label}</span>}
                  {risk && <span className={`text-[10px] px-1.5 py-0.5 rounded ${risk.className}`}>{risk.label}</span>}
                  {tool?.requiresConfirmation && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-800">confirmation</span>
                  )}
                  <span className={`ml-auto text-[10px] px-2 py-0.5 rounded-full font-semibold ${selected.length === 0 ? 'bg-red-100 text-red-800' : 'bg-primary-100 text-primary-900'}`}>
                    {selected.length === 0 ? 'Bloqué' : `${selected.length} élément(s)`}
                  </span>
                </div>

                <div className="px-4 py-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-1.5">
                    {AGENT_ELEMENTS.map((el) => {
                      const checked = selected.includes(el.key);
                      return (
                        <label
                          key={el.key}
                          className={`flex items-start gap-2 px-2.5 py-2 rounded-md border transition-colors cursor-pointer ${checked ? 'border-primary-200 bg-primary-50/50' : 'border-background-200/60 bg-background-50 hover:bg-background-100/50'}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleElement(grant.toolKey, el.key)}
                            className="mt-0.5 w-4 h-4 rounded border-background-300 accent-primary-500 cursor-pointer"
                          />
                          <span className="min-w-0">
                            <span className={`flex items-center gap-1 text-[11px] font-semibold ${checked ? 'text-foreground-900' : 'text-foreground-600'}`}>
                              <i className={el.icon}></i>
                              {el.label}
                            </span>
                            <span className="block text-[10px] text-foreground-400 truncate">{el.hint}</span>
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {selected.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1 mt-2.5">
                      <span className="text-[10px] text-foreground-400">Portée :</span>
                      {selected.map((key) => {
                        const el = elementMeta(key);
                        return (
                          <span key={key} className="text-[10px] px-1.5 py-0.5 rounded-full bg-secondary-100 text-secondary-900 whitespace-nowrap">
                            {el.label}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2 mt-3">
                    <button
                      onClick={() => removeTool(grant.toolKey)}
                      disabled={busy}
                      className="px-3 py-1.5 rounded-full text-xs font-medium text-foreground-500 hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                    >
                      <i className="ri-delete-bin-line mr-1"></i>
                      Retirer la configuration
                    </button>
                    <button
                      onClick={() => saveTool(grant.toolKey)}
                      disabled={busy || !dirty[grant.toolKey]}
                      className="px-4 py-1.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap flex items-center gap-1.5"
                    >
                      {busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                      Enregistrer
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Pré-sélection cohérente avec le domaine (ou la clé) de l'outil. */
function elementKeysForTool(domain: string, toolKey: string): string[] {
  const key = toolKey.toLowerCase();
  if (/payment|refund|invoice|checkout/.test(key)) return ['payments'];
  if (/cart/.test(key)) return ['cart'];
  if (/order/.test(key)) return ['orders'];
  if (/booking|availability|quote/.test(key)) return ['bookings'];

  const mapping: Record<string, string[]> = {
    search: ['catalog'],
    accommodation: ['accommodations', 'bookings'],
    restaurant: ['restaurants', 'bookings'],
    guide: ['guides', 'bookings'],
    service: ['services', 'bookings'],
    product: ['products', 'catalog'],
    cart: ['cart', 'products'],
    order: ['orders', 'cart'],
    event: ['events', 'bookings'],
    transport: ['transport', 'bookings'],
    booking: ['bookings'],
    trip: ['trips', 'bookings'],
    backoffice: ['business', 'products', 'orders', 'bookings'],
  };
  return mapping[domain] || ['catalog'];
}