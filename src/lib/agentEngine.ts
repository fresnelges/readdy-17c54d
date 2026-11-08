// ─────────────────────────────────────────────────────────────
// ZIFEK — Moteur du chat (/mon-compte/chat)
//
// Le chat existant garde son interface. Seul le MOTEUR change :
//   • « agent »  → AnythingLLM (via la fonction backend zifek-agent-chat)
//   • « legacy » → ancien moteur (zifek-client-chat)
//
// Le mode de secours est mémorisé localement (préférence d'interface
// uniquement) : il permet de revenir instantanément à l'ancien moteur
// sans supprimer aucune conversation.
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
}

export interface ChatEngineReply {
  reply: string;
  results: ChatSearchResult[];
  /** Moteur qui a réellement répondu. */
  engine: ChatEngineMode;
  /** Message d'erreur du moteur agent, si bascule effectuée. */
  agentError?: string;
}

interface AgentResponse {
  ok?: boolean;
  message?: string;
  reply?: string;
  resources?: ChatSearchResult[];
  error?: { code?: string; message?: string };
}

interface LegacyResponse {
  reply?: string;
  results?: ChatSearchResult[];
  error?: string;
}

/** Lecture de l'erreur renvoyée par une fonction backend (message réel si présent). */
async function extractError(fnError: unknown): Promise<string> {
  const err = fnError as { message?: string; context?: Response } | null;
  let message = err?.message || 'Le moteur IA est indisponible.';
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
  const { data, error } = await supabase.functions.invoke('zifek-agent-chat', {
    body: { message: input.message },
  });
  if (error) throw new Error(await extractError(error));
  const payload = (data || {}) as AgentResponse;
  if (payload.ok === false || !payload.message) {
    throw new Error(payload.error?.message || 'Réponse vide du moteur agent.');
  }
  return {
    reply: String(payload.message),
    results: (payload.resources || []) as ChatSearchResult[],
    engine: 'agent',
  };
}

/**
 * Envoie un message au moteur actif.
 * En mode agent, toute défaillance (réseau, secret absent, délai) bascule
 * automatiquement sur l'ancien moteur : le client ne reste jamais bloqué.
 */
export async function sendChatMessage(input: ChatEngineInput): Promise<ChatEngineReply> {
  const mode = getChatEngine();

  if (mode === 'legacy') {
    return callLegacy(input);
  }

  try {
    return await callAgent(input);
  } catch (e) {
    const agentError = e instanceof Error ? e.message : 'Moteur agent indisponible.';
    const legacy = await callLegacy(input);
    return { ...legacy, agentError };
  }
}