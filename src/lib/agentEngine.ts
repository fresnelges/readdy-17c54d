// ─────────────────────────────────────────────────────────────
// ZIFEK — Moteur du chat (/mon-compte/chat)
//
// Le chat existant garde son interface. Seul le MOTEUR change :
//   • « agent »  → AnythingLLM (via la fonction backend zifek-agent-chat)
//   • « legacy » → ancien moteur (zifek-client-chat), choisi MANUELLEMENT
//
// Aucune bascule automatique : si AnythingLLM échoue, l'erreur réelle est
// remontée et affichée dans la conversation. Cela évite qu'un secours
// silencieux masque un problème de la compétence zifek-core.
//
// Aucune clé AnythingLLM ne transite ici : l'appel passe par le backend.
// ─────────────────────────────────────────────────────────────

import { supabase } from '@/lib/supabase';
import type { ChatSearchResult } from '@/lib/chatResult';

export type ChatEngineMode = 'agent' | 'legacy';

const ENGINE_KEY = 'zifek.chat.engine';

/** Moteur actif (par défaut : agent AnythingLLM). */
export function getChatEngine(): ChatEngineMode {
  try {
    const raw = localStorage.getItem(ENGINE_KEY);
    if (raw === 'legacy') return 'legacy';
  } catch {
    /* préférence non disponible : on garde le défaut */
  }
  return 'agent';
}

/** Change le moteur actif (préférence d'interface persistée). */
export function setChatEngine(mode: ChatEngineMode): void {
  try {
    localStorage.setItem(ENGINE_KEY, mode);
  } catch {
    /* best-effort */
  }
}

export interface ChatEngineInput {
  message: string;
  userId: number | string | null;
  history?: { role: string; content: string }[];
  userCity?: string;
  userCountry?: string;
  audio?: { url: string; duration: number; mime?: string | null };
  /** Demande de diagnostics (réservés aux administrateurs côté serveur). */
  debug?: boolean;
  /** Vide le contexte de la session AnythingLLM de cette conversation. */
  reset?: boolean;
  /**
   * Discussion ouverte :
   *   • un identifiant → on continue CETTE discussion ;
   *   • `null` → on crée une nouvelle discussion ;
   *   • absent → dernière discussion (compatibilité).
   */
  conversationId?: number | null;
}

export interface ChatEngineDiagnostics {
  request_id?: string;
  engine_requested?: string;
  engine_used?: string | null;
  fallback_used?: boolean;
  agent_invoked?: boolean;
  workspace?: string | null;
  http_status?: number;
  error_code?: string | null;
  elapsed_ms?: number;
  anythingllm_sources?: { title?: string | null; url?: string | null; type?: string | null }[];
  cited_resources?: { type?: string; id?: number; verified?: boolean; reason?: string | null }[];
}

export interface ChatEngineReply {
  reply: string;
  results: ChatSearchResult[];
  /** Moteur qui a réellement répondu. */
  engine: ChatEngineMode;
  /** Discussion réellement utilisée (créée ou reprise). */
  conversationId?: number | null;
  /** Titre de la discussion (nommée automatiquement à la première question). */
  conversationTitle?: string | null;
  /** Erreur du moteur agent, si une bascule manuelle a été demandée. */
  agentError?: string;
  /** Diagnostics (administrateurs uniquement). */
  diagnostics?: ChatEngineDiagnostics;
}

interface AgentResponse {
  ok?: boolean;
  message?: string;
  reply?: string;
  resources?: ChatSearchResult[];
  error?: { code?: string; message?: string } | null;
  diagnostics?: ChatEngineDiagnostics;
  conversation_id?: number | null;
  conversation_title?: string | null;
}

interface LegacyResponse {
  reply?: string;
  results?: ChatSearchResult[];
  error?: string;
}

/** Lecture du message d'erreur réel renvoyé par une fonction backend. */
async function extractError(fnError: unknown): Promise<string> {
  const err = fnError as { message?: string; context?: Response } | null;
  let message = err?.message || 'Le moteur IA est indisponible.';
  try {
    const ctx = err?.context;
    if (ctx && typeof ctx.clone === 'function') {
      const text = await ctx.clone().text();
      if (text) {
        try {
          const parsed = JSON.parse(text) as {
            error?: { message?: string } | string;
            message?: string;
          };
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

async function callLegacy(input: ChatEngineInput): Promise<ChatEngineReply> {
  const body: Record<string, unknown> = {
    message: input.message,
    userId: input.userId,
    history: input.history,
    userCity: input.userCity,
    userCountry: input.userCountry,
  };
  if (input.audio) {
    body.audio = { url: input.audio.url, duration: input.audio.duration, mime: input.audio.mime ?? null };
  }
  const { data, error } = await supabase.functions.invoke('zifek-client-chat', { body });
  if (error) throw new Error(await extractError(error));
  const payload = (data || {}) as LegacyResponse;
  return {
    reply: String(payload.reply || ''),
    results: (payload.results || []) as ChatSearchResult[],
    engine: 'legacy',
  };
}

async function callAgent(input: ChatEngineInput): Promise<ChatEngineReply> {
  // L'application n'ouvre aucune session Backend : l'identité Zifek est
  // transmise explicitement et revérifiée côté serveur (compte actif).
  const body: Record<string, unknown> = { message: input.message, userId: input.userId };
  if (input.debug) body.debug = true;
  if (input.reset) body.reset = true;
  // `null` = nouvelle discussion ; un identifiant = discussion existante.
  if (input.conversationId !== undefined) body.conversationId = input.conversationId;

  const { data, error } = await supabase.functions.invoke('zifek-agent-chat', { body });
  if (error) throw new Error(await extractError(error));

  const payload = (data || {}) as AgentResponse;
  if (payload.ok === false || !payload.message) {
    throw new Error(payload.error?.message || 'Réponse vide du moteur AnythingLLM.');
  }
  return {
    reply: String(payload.message),
    results: (payload.resources || []) as ChatSearchResult[],
    engine: 'agent',
    diagnostics: payload.diagnostics,
    conversationId: payload.conversation_id != null ? Number(payload.conversation_id) : null,
    conversationTitle: payload.conversation_title ?? null,
  };
}

/**
 * Envoie un message au moteur actif.
 *
 * Aucun repli automatique : en mode agent, une défaillance d'AnythingLLM
 * remonte telle quelle. Le moteur classique ne s'active que si l'utilisateur
 * le choisit explicitement (bouton de la barre du chat).
 */
export async function sendChatMessage(input: ChatEngineInput): Promise<ChatEngineReply> {
  const mode = getChatEngine();
  if (mode === 'legacy') return callLegacy(input);
  return callAgent(input);
}