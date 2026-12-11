import { supabase } from '@/lib/supabase';
import { AGENT_TOOLS, type AgentToolDef } from '@/lib/coreAgentCatalog';
import type { BookingActor } from '@/lib/coreBookings';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — PONT ANYTHINGLLM
// Le moteur IA (AnythingLLM auto-hébergé) ne reçoit JAMAIS de jeton
// administrateur ni d'identifiant utilisateur. Il reçoit un jeton d'agent :
//   · émis par Zifek Core pour UN utilisateur connecté,
//   · stocké haché en base (jamais relisible),
//   · limité dans le temps et révocable,
//   · lié à une conversation (isolation conversation ↔ utilisateur).
//
// Toute la logique métier reste dans Zifek Core. AnythingLLM ne fait que
// comprendre la demande et choisir un outil du catalogue.
// ─────────────────────────────────────────────────────────────

export const AGENT_CHANNELS = [
  { key: 'anythingllm', label: 'AnythingLLM', icon: 'ri-brain-line' },
  { key: 'zifek_ai', label: 'Zifek AI', icon: 'ri-robot-2-line' },
  { key: 'rest', label: 'Client REST', icon: 'ri-code-s-slash-line' },
  { key: 'mcp', label: 'Serveur MCP', icon: 'ri-plug-2-line' },
];

export interface AgentToken {
  id: number;
  tenant_id: number | null;
  organization_id: number | null;
  user_id: number | null;
  label: string | null;
  token_prefix: string | null;
  scopes: string[] | null;
  channel: string | null;
  conversation_key: string | null;
  status: string | null;
  expires_at: string | null;
  last_used_at: string | null;
  created_at: string | null;
}

export interface CreatedAgentToken {
  id: number;
  token: string;
  prefix: string;
  expiresAt: string | null;
}

/** Durée maximale d'un jeton : 1 an (525 600 minutes). */
export const AGENT_TOKEN_MAX_TTL_MINUTES = 60 * 24 * 365;

/**
 * Portée « plateforme » : un jeton émis par l'administrateur couvre TOUT
 * le système Zifek (produits, services, annonces, réservations) quel que
 * soit le vendeur. Sans cette portée, un jeton reste limité à une seule
 * organisation.
 */
export const AGENT_PLATFORM_SCOPE = 'platform';

/** Vrai si le jeton agit à l'échelle de toute la plateforme. */
export function isPlatformAgentToken(token: Pick<AgentToken, 'scopes'> | null | undefined): boolean {
  const scopes = Array.isArray(token?.scopes) ? token?.scopes : [];
  return scopes.includes(AGENT_PLATFORM_SCOPE) || scopes.includes('*');
}

/** Durées proposées dans l'interface d'émission. */
export const AGENT_TOKEN_TTL_PRESETS = [
  { value: 720, label: '12 heures' },
  { value: 10080, label: '7 jours' },
  { value: 43200, label: '30 jours' },
  { value: AGENT_TOKEN_MAX_TTL_MINUTES, label: '1 an' },
  { value: 0, label: 'Sans expiration' },
];

/**
 * Calcule la date d'expiration d'un jeton.
 * Une durée nulle ou négative produit un jeton sans expiration (agent autonome).
 */
export function agentTokenExpiry(ttlMinutes: number): string | null {
  if (!Number.isFinite(ttlMinutes) || ttlMinutes <= 0) return null;
  const ttl = Math.max(15, Math.min(Math.round(ttlMinutes), AGENT_TOKEN_MAX_TTL_MINUTES));
  return new Date(Date.now() + ttl * 60000).toISOString();
}

/** Statut réel d'un jeton : un jeton « actif » dont la date est passée est expiré. */
export function effectiveAgentTokenStatus(token: Pick<AgentToken, 'status' | 'expires_at'>): string {
  const status = token.status || 'unknown';
  if (status === 'active' && token.expires_at) {
    const ms = new Date(token.expires_at).getTime();
    if (Number.isFinite(ms) && ms <= Date.now()) return 'expired';
  }
  return status;
}

function randomToken(len = 40): string {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  const cryptoObj = typeof crypto !== 'undefined' ? crypto : null;
  if (cryptoObj?.getRandomValues) {
    const arr = new Uint8Array(len);
    cryptoObj.getRandomValues(arr);
    for (let i = 0; i < len; i += 1) out += chars[arr[i] % chars.length];
  } else {
    for (let i = 0; i < len; i += 1) out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

/** Hachage identique à celui de la passerelle serveur. */
function lightHash(value: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < value.length; i += 1) {
    const ch = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

export function gatewayUrl(): string {
  const base = String(import.meta.env.VITE_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
  return `${base}/functions/v1/core-ai-gateway`;
}

/**
 * Émet un jeton d'agent pour l'utilisateur authentifié.
 * Le jeton en clair n'est affiché qu'une seule fois.
 */
export async function createAgentToken(
  actor: BookingActor,
  opts: {
    label?: string;
    scopes?: string[];
    channel?: string;
    conversationKey?: string;
    ttlMinutes?: number;
    /** Jeton administrateur : accès à toutes les ressources, tous vendeurs. */
    platform?: boolean;
  },
): Promise<{ ok: boolean; data?: CreatedAgentToken; error?: string }> {
  if (!actor.userId) return { ok: false, error: 'Authentification requise pour émettre un jeton d’agent.' };
  if (!actor.organizationId) return { ok: false, error: 'Organisation introuvable : impossible d’isoler le jeton.' };

  const secret = randomToken(40);
  const token = `zfa_${secret}`;
  const prefix = token.slice(0, 12);
  const expiresAt = agentTokenExpiry(opts.ttlMinutes ?? 720);
  const base = opts.scopes && opts.scopes.length > 0 ? opts.scopes : ['read', 'write'];
  // Un jeton administrateur porte la portée plateforme : il n'est plus
  // limité à un seul vendeur pour les produits, services, annonces et
  // réservations. Les droits lecture/écriture restent explicites.
  const scopes = opts.platform && !base.includes(AGENT_PLATFORM_SCOPE)
    ? [...base, AGENT_PLATFORM_SCOPE]
    : base;

  const { data, error } = await supabase
    .from('core_ai_agent_tokens')
    .insert({
      tenant_id: actor.tenantId,
      organization_id: actor.organizationId,
      user_id: actor.userId,
      label: opts.label || 'Jeton agent Zifek',
      token_prefix: prefix,
      token_hash: lightHash(token),
      scopes,
      channel: opts.channel || 'anythingllm',
      conversation_key: opts.conversationKey || null,
      status: 'active',
      expires_at: expiresAt,
    })
    .select('id')
    .maybeSingle();
  if (error || !data) return { ok: false, error: error?.message || 'Émission impossible.' };
  return {
    ok: true,
    data: { id: Number((data as Record<string, unknown>).id), token, prefix, expiresAt },
  };
}

export async function listAgentTokens(organizationId: number): Promise<AgentToken[]> {
  const { data, error } = await supabase
    .from('core_ai_agent_tokens')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data || []) as AgentToken[];
}

/**
 * Vue plateforme : tous les jetons, toutes organisations confondues.
 * Réservée à l'administrateur, pour retrouver un jeton émis sur un autre
 * commerce sans avoir à changer d'organisation.
 */
export async function listAgentTokensAll(limit = 200): Promise<AgentToken[]> {
  const { data, error } = await supabase
    .from('core_ai_agent_tokens')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as AgentToken[];
}

export async function revokeAgentToken(id: number): Promise<void> {
  const { error } = await supabase
    .from('core_ai_agent_tokens')
    .update({ status: 'revoked' })
    .eq('id', id);
  if (error) throw error;
}

/**
 * Renouvelle un jeton existant : un nouveau jeton est émis avec les mêmes
 * droits (libellé, canal, scopes, conversation), puis l'ancien est révoqué.
 * Le nouveau jeton en clair n'est affiché qu'une seule fois.
 */
export async function renewAgentToken(
  token: AgentToken,
  actor: BookingActor,
  opts?: { ttlMinutes?: number },
): Promise<{ ok: boolean; data?: CreatedAgentToken; error?: string }> {
  const res = await createAgentToken(actor, {
    label: token.label || 'Jeton agent Zifek',
    scopes: Array.isArray(token.scopes) && token.scopes.length > 0 ? token.scopes : ['read', 'write'],
    channel: token.channel || 'anythingllm',
    conversationKey: token.conversation_key || undefined,
    // La portée plateforme d'un jeton administrateur est conservée.
    platform: isPlatformAgentToken(token),
    // Par défaut un agent autonome reçoit un jeton sans expiration :
    // il reste révocable à tout moment depuis cette même interface.
    ttlMinutes: opts?.ttlMinutes ?? 0,
  });
  if (!res.ok) return res;
  try {
    await revokeAgentToken(token.id);
  } catch {
    /* la rotation reste valide même si l ancien jeton est déjà inactif */
  }
  return res;
}

/** Lie explicitement une conversation à un utilisateur (anti-usurpation). */
export async function bindConversation(input: {
  actor: BookingActor;
  tokenId?: number | null;
  conversationKey: string;
  channel?: string;
  agent?: string;
  metadata?: Record<string, unknown>;
}): Promise<{ ok: boolean; error?: string }> {
  if (!input.actor.userId || !input.conversationKey) {
    return { ok: false, error: 'Utilisateur et conversation requis.' };
  }
  const { data: existing } = await supabase
    .from('core_ai_conversations')
    .select('id, user_id')
    .eq('conversation_key', input.conversationKey)
    .maybeSingle();
  const row = existing as Record<string, unknown> | null;
  if (row?.id != null) {
    if (Number(row.user_id) !== Number(input.actor.userId)) {
      return { ok: false, error: 'Cette conversation est déjà liée à un autre utilisateur.' };
    }
    await supabase
      .from('core_ai_conversations')
      .update({ updated_at: new Date().toISOString(), metadata: (input.metadata || {}) as Record<string, unknown> })
      .eq('id', row.id);
    return { ok: true };
  }
  const { error } = await supabase.from('core_ai_conversations').insert({
    tenant_id: input.actor.tenantId,
    organization_id: input.actor.organizationId,
    user_id: input.actor.userId,
    token_id: input.tokenId ?? null,
    conversation_key: input.conversationKey,
    channel: input.channel || 'anythingllm',
    agent: input.agent || null,
    metadata: (input.metadata || {}) as Record<string, unknown>,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function listConversations(organizationId: number, limit = 40) {
  const { data, error } = await supabase
    .from('core_ai_conversations')
    .select('id, user_id, conversation_key, channel, agent, updated_at')
    .eq('organization_id', organizationId)
    .order('updated_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as Record<string, unknown>[];
}

export interface AgentInvokeResult {
  ok: boolean;
  tool: string;
  count: number;
  data: unknown[];
  error?: string;
  code?: string;
  remediation?: string;
  confirmationRequired?: boolean;
}

/**
 * Appel de la passerelle serveur (même contrat que celui utilisé par
 * AnythingLLM). Utile pour tester un jeton depuis Zifek Core.
 */
export async function invokeAgentGateway(
  token: string,
  tool: string,
  params: Record<string, unknown> = {},
): Promise<AgentInvokeResult> {
  const base: AgentInvokeResult = { ok: false, tool, count: 0, data: [] };
  try {
    const { data, error } = await supabase.functions.invoke('core-ai-gateway', {
      body: { tool, params },
      headers: { 'x-zifek-agent-token': token },
    });
    if (error) {
      // La passerelle répond avec un code HTTP non-2xx : on relit le corps
      // pour restituer le code machine exact (token_expired, scope_required…).
      let detail: Record<string, unknown> | null = null;
      const ctx = (error as unknown as { context?: Response }).context;
      if (ctx && typeof ctx.json === 'function') {
        try {
          detail = (await ctx.json()) as Record<string, unknown>;
        } catch {
          detail = null;
        }
      }
      return {
        ...base,
        code: detail && typeof detail.code === 'string' ? detail.code : undefined,
        remediation: detail && typeof detail.remediation === 'string' ? detail.remediation : undefined,
        error: detail && typeof detail.error === 'string' ? detail.error : error.message,
      };
    }
    const payload = (data || {}) as Record<string, unknown>;
    return {
      ok: payload.ok !== false && !payload.error,
      tool,
      count: Number(payload.count || 0),
      data: Array.isArray(payload.data) ? (payload.data as unknown[]) : payload.data ? [payload.data] : [],
      error: payload.error ? String(payload.error) : undefined,
      code: typeof payload.code === 'string' ? payload.code : undefined,
      confirmationRequired: Boolean(payload.confirmation_required),
    };
  } catch (e) {
    return { ...base, error: e instanceof Error ? e.message : 'Appel impossible.' };
  }
}

export interface AgentManifest {
  name: string;
  description: string;
  version: string;
  endpoint: string;
  auth: { type: string; header: string; note: string };
  identity: { rule: string; user_id_source: string };
  safety: { stages: string[]; never_exposed: string[] };
  tools: { name: string; description: string; method: string; endpoint: string; permission: string; risk: string; requiresConfirmation: boolean; input: AgentToolDef['input']; output: AgentToolDef['output'] }[];
}

export function buildAgentManifest(): AgentManifest {
  return {
    name: 'Zifek Core Agent Gateway',
    description: 'Passerelle unique entre AnythingLLM et les fonctionnalités réelles de Zifek.',
    version: '1.0.0',
    endpoint: gatewayUrl(),
    auth: {
      type: 'apiKey',
      header: 'x-zifek-agent-token',
      note: 'Jeton émis par Zifek Core pour un utilisateur connecté, à durée limitée et révocable.',
    },
    identity: {
      rule: 'Le modèle IA ne choisit jamais le user_id. Le Core le résout depuis le jeton vérifié côté serveur.',
      user_id_source: 'core_ai_agent_tokens.user_id',
    },
    safety: {
      stages: ['authentication', 'tenant_isolation', 'authorization', 'validation', 'business_rules'],
      never_exposed: ['credentials base de données', 'SQL', 'tables complètes', 'données d’un autre tenant'],
    },
    tools: AGENT_TOOLS.map((t) => ({
      name: t.key,
      description: t.description,
      method: t.httpMethod,
      endpoint: `${gatewayUrl()}?tool=${t.key}`,
      permission: t.permission,
      risk: t.risk,
      requiresConfirmation: t.requiresConfirmation,
      input: t.input,
      output: t.output,
    })),
  };
}

export function manifestJson(): string {
  return JSON.stringify(buildAgentManifest(), null, 2);
}

export function agentTokenMeta(status: string | null | undefined): { label: string; className: string } {
  switch (status) {
    case 'active': return { label: 'Actif', className: 'bg-primary-100 text-primary-900' };
    case 'revoked': return { label: 'Révoqué', className: 'bg-red-100 text-red-800' };
    case 'expired': return { label: 'Expiré', className: 'bg-background-100 text-foreground-500' };
    default: return { label: status || '—', className: 'bg-background-100 text-foreground-500' };
  }
}