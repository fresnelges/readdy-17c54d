import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import {
  createConversationMessage,
  listConversationMessages,
  type CoreConversationMessage,
} from '@/lib/coreCommunication';
import { findClientAiConversationId } from '@/lib/coreClientChat';
import Modal from '@/pages/dashboard/core/components/Modal';

interface AiClientThreadModalProps {
  /** Organisation (Socle) à laquelle rattacher la réponse du marchand. */
  organizationId: number;
  /** Tenant Core de l'organisation. */
  tenantId: number | null;
  /** Id utilisateur du client dont on veut rouvrir le fil IA. */
  clientId: number;
  /** Rappel du contexte (ex : le message de la notification). */
  contextLabel?: string | null;
  onClose: () => void;
  /** Appelé après l'envoi d'une réponse (pour rafraîchir une liste). */
  onReplied?: () => void;
}

const INPUT = 'w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-300 transition-colors';

/**
 * Affiche le fil de discussion IA complet d'un client et permet au marchand
 * d'y répondre. Réutilisé depuis la notification « Recherche client IA » et
 * depuis l'onglet Communication du Socle central.
 */
export default function AiClientThreadModal({
  organizationId,
  tenantId,
  clientId,
  contextLabel,
  onClose,
  onReplied,
}: AiClientThreadModalProps) {
  const { user } = useAuth();
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<CoreConversationMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const convId = await findClientAiConversationId(clientId);
      setConversationId(convId);
      setMessages(convId ? await listConversationMessages(convId) : []);
    } catch {
      setConversationId(null);
      setMessages([]);
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => { load(); }, [load]);

  const send = async () => {
    if (!conversationId || !draft.trim()) return;
    setSending(true);
    try {
      await createConversationMessage({
        conversationId,
        tenantId,
        organizationId,
        channel: 'ai_chat',
        direction: 'outbound',
        authorType: 'agent',
        authorUserId: user?.id ?? null,
        authorName: user?.name || 'Vous',
        body: draft.trim(),
      });
      setMessages(await listConversationMessages(conversationId));
      setDraft('');
      onReplied?.();
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      title="Conversation IA du client"
      onClose={onClose}
      maxWidth="max-w-2xl"
      footer={
        conversationId ? (
          <div className="flex items-center gap-2 w-full">
            <input
              className={INPUT}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Répondre au client…"
            />
            <button onClick={send} disabled={sending || !draft.trim()} className="px-4 py-2 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2">
              <i className="ri-send-plane-line"></i> Envoyer
            </button>
          </div>
        ) : (
          <span className="text-xs text-foreground-400">Aucun fil enregistré pour ce client.</span>
        )
      }
    >
      {contextLabel && (
        <div className="space-y-2 mb-3 p-3 bg-accent-50 border border-accent-100 rounded-md">
          <p className="text-xs font-semibold text-accent-800 flex items-center gap-1.5"><i className="ri-robot-2-line"></i>Demande du client</p>
          <p className="text-xs text-foreground-700 whitespace-pre-wrap">{contextLabel}</p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10"><i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i></div>
      ) : messages.length === 0 ? (
        <p className="text-xs text-foreground-400 text-center py-6">Aucun message dans ce fil.</p>
      ) : (
        <div className="space-y-3">
          {messages.map((m) => {
            const mine = m.author_type === 'agent';
            const isAi = m.author_type === 'ai';
            return (
              <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[80%] rounded-lg px-3 py-2 ${mine ? 'bg-primary-500 text-background-50' : isAi ? 'bg-accent-50 text-foreground-800' : 'bg-background-100 text-foreground-800'}`}>
                  <p className="text-xs font-semibold opacity-80 mb-0.5 flex items-center gap-1">
                    {isAi && <i className="ri-robot-2-line"></i>}
                    {m.author_name || (mine ? 'Vous' : isAi ? 'Assistant IA' : 'Client')}
                  </p>
                  <p className="text-sm whitespace-pre-wrap">{m.body}</p>
                  <p className={`text-[10px] mt-1 ${mine ? 'text-background-100/80' : 'text-foreground-400'}`}>
                    {m.created_at ? new Date(m.created_at).toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Modal>
  );
}