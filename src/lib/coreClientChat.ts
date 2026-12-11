import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — Historique du chat IA client (persistance)
// Le fil de discussion de l'assistant IA d'un client est stocké dans
// le Core (core_conversations / core_conversation_messages). Il survit
// donc au rafraîchissement de la page et reste consultable côté marchand
// (Timeline + Communication du Socle central).
//
// Un client peut désormais ouvrir PLUSIEURS discussions : chaque ligne
// core_conversations de type « ai_client » est une discussion distincte.
// ─────────────────────────────────────────────────────────────

const AI_ENTITY_TYPE = 'ai_client';
const DEFAULT_SUBJECT = 'Nouvelle discussion';

export interface ClientAiChatMessage {
  role: 'user' | 'assistant';
  content: string;
  results?: Record<string, unknown>[];
  /** Note vocale : référence durable de l'audio (réécoutable après refresh). */
  audio?: { url: string; duration: number };
}

export interface ClientAiConversation {
  conversationId: number | null;
  messages: ClientAiChatMessage[];
}

/** Résumé d'une discussion, pour la liste latérale du chat. */
export interface ClientAiConversationSummary {
  id: number;
  title: string;
  lastMessageAt: string | null;
  createdAt: string | null;
}

function mapMessages(rows: Record<string, unknown>[] | null): ClientAiChatMessage[] {
  return (rows || []).map((r) => {
    const row = r as {
      direction: string | null;
      author_type: string | null;
      body: string | null;
      attachments: unknown;
    };
    const isAssistant = row.author_type === 'ai' || row.direction === 'outbound';
    const atts = Array.isArray(row.attachments)
      ? (row.attachments as Record<string, unknown>[])
      : [];
    // Message assistant : les pièces jointes sont des résultats de recherche.
    // Message utilisateur : une note vocale éventuelle (`kind: 'voice_note'`).
    const voice = !isAssistant
      ? atts.find((a) => a && a.kind === 'voice_note' && typeof a.url === 'string')
      : undefined;
    const results = isAssistant ? atts : [];
    return {
      role: isAssistant ? 'assistant' : 'user',
      content: row.body || '',
      results: results.length > 0 ? results : undefined,
      audio: voice
        ? { url: String(voice.url), duration: Number(voice.duration) || 0 }
        : undefined,
    };
  });
}

/**
 * Charge les messages d'une discussion précise.
 * Sans identifiant, on ouvre la discussion la plus récente du client.
 */
export async function loadClientAiConversation(
  userId: number,
  conversationId?: number | null,
): Promise<ClientAiConversation> {
  try {
    if (!userId) return { conversationId: null, messages: [] };

    let convId: number | null = null;

    if (conversationId && Number.isFinite(conversationId)) {
      const { data: owned } = await supabase
        .from('core_conversations')
        .select('id')
        .eq('id', conversationId)
        .eq('entity_type', AI_ENTITY_TYPE)
        .eq('entity_id', String(userId))
        .is('deleted_at', null)
        .maybeSingle();
      convId = (owned?.id as number) ?? null;
    } else {
      const { data: conv } = await supabase
        .from('core_conversations')
        .select('id')
        .eq('entity_type', AI_ENTITY_TYPE)
        .eq('entity_id', String(userId))
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      convId = (conv?.id as number) ?? null;
    }

    if (!convId) return { conversationId: null, messages: [] };

    const { data: rows, error } = await supabase
      .from('core_conversation_messages')
      .select('direction, author_type, body, attachments')
      .eq('conversation_id', convId)
      .order('created_at', { ascending: true });
    if (error) return { conversationId: convId, messages: [] };

    return { conversationId: convId, messages: mapMessages(rows as Record<string, unknown>[]) };
  } catch {
    return { conversationId: null, messages: [] };
  }
}

/** Liste les discussions du client, la plus récente en premier. */
export async function listClientAiConversations(userId: number): Promise<ClientAiConversationSummary[]> {
  if (!userId) return [];
  try {
    const { data, error } = await supabase
      .from('core_conversations')
      .select('id, subject, last_message_at, created_at, metadata')
      .eq('entity_type', AI_ENTITY_TYPE)
      .eq('entity_id', String(userId))
      .is('deleted_at', null)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(60);
    if (error) throw error;

    const rows = (data || []) as Record<string, unknown>[];
    const summaries = rows.map((row) => {
      const meta = (row.metadata || {}) as Record<string, unknown>;
      const subject = String(row.subject || '').trim();
      const metaTitle = String(meta.title || '').trim();
      return {
        id: Number(row.id),
        title: subject || metaTitle || DEFAULT_SUBJECT,
        lastMessageAt: (row.last_message_at as string | null) ?? null,
        createdAt: (row.created_at as string | null) ?? null,
      } as ClientAiConversationSummary;
    });

    // On masque les discussions vides (créées puis abandonnées) sauf la plus récente.
    return summaries.filter((c, index) => index === 0 || c.lastMessageAt !== null);
  } catch {
    return [];
  }
}

/** Crée une nouvelle discussion et renvoie son identifiant. */
export async function createClientAiConversation(
  userId: number,
  title = DEFAULT_SUBJECT,
): Promise<number | null> {
  if (!userId) return null;
  try {
    const nowIso = new Date().toISOString();
    const { data, error } = await supabase
      .from('core_conversations')
      .insert({
        channel: 'ai_chat',
        subject: title,
        entity_type: AI_ENTITY_TYPE,
        entity_id: String(userId),
        status: 'open',
        unread_count: 0,
        last_message_at: nowIso,
        metadata: { client_user_id: userId, engine: 'anythingllm' },
      })
      .select('id')
      .maybeSingle();
    if (error || !data) return null;
    return Number((data as Record<string, unknown>).id);
  } catch {
    return null;
  }
}

/** Renomme une discussion appartenant au client. */
export async function renameClientAiConversation(
  userId: number,
  conversationId: number,
  title: string,
): Promise<boolean> {
  const clean = title.trim().slice(0, 80);
  if (!userId || !conversationId || !clean) return false;
  try {
    const { error } = await supabase
      .from('core_conversations')
      .update({ subject: clean, updated_at: new Date().toISOString() })
      .eq('id', conversationId)
      .eq('entity_type', AI_ENTITY_TYPE)
      .eq('entity_id', String(userId));
    return !error;
  } catch {
    return false;
  }
}

/** Supprime (masquage logique) une discussion appartenant au client. */
export async function deleteClientAiConversation(
  userId: number,
  conversationId: number,
): Promise<boolean> {
  if (!userId || !conversationId) return false;
  try {
    const { error } = await supabase
      .from('core_conversations')
      .update({ deleted_at: new Date().toISOString(), deleted_by: userId })
      .eq('id', conversationId)
      .eq('entity_type', AI_ENTITY_TYPE)
      .eq('entity_id', String(userId));
    return !error;
  } catch {
    return false;
  }
}

/** Efface le fil persistant du chat IA d'un client (masquage logique). */
export async function clearClientAiConversation(userId: number): Promise<void> {
  try {
    const { data: conv } = await supabase
      .from('core_conversations')
      .select('id')
      .eq('entity_type', AI_ENTITY_TYPE)
      .eq('entity_id', String(userId))
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();
    const conversationId = (conv?.id as number) ?? null;
    if (!conversationId) return;
    await supabase
      .from('core_conversations')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', conversationId);
  } catch {
    /* best-effort */
  }
}

/** Retrouve l'id de la conversation IA d'un client donné (pour la rouvrir côté marchand). */
export async function findClientAiConversationId(clientId: number): Promise<number | null> {
  try {
    if (!clientId) return null;
    const { data } = await supabase
      .from('core_conversations')
      .select('id')
      .eq('entity_type', AI_ENTITY_TYPE)
      .eq('entity_id', String(clientId))
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data?.id as number) ?? null;
  } catch {
    return null;
  }
}