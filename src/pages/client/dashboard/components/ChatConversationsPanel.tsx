import { useEffect, useRef, useState } from 'react';
import type { ClientAiConversationSummary } from '@/lib/coreClientChat';

interface ChatConversationsPanelProps {
  open: boolean;
  loading: boolean;
  conversations: ClientAiConversationSummary[];
  /** Discussion ouverte (`null` = nouvelle discussion en cours de rédaction). */
  activeId: number | null;
  onClose: () => void;
  onSelect: (id: number) => void;
  onCreate: () => void;
  onRename: (id: number, title: string) => void;
  onDelete: (id: number) => void;
}

/** Date courte et lisible pour la liste des discussions. */
function formatConversationDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  const yesterday = new Date(now.getTime() - 86400000);
  if (sameDay) {
    return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  }
  if (date.toDateString() === yesterday.toDateString()) return 'Hier';
  return date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

/**
 * Panneau « Mes discussions » du chat IA.
 *
 * Un client peut mener plusieurs conversations indépendantes (une par sujet)
 * au lieu d'un seul fil interminable. Chaque entrée peut être renommée ou
 * supprimée ; le bouton « Nouvelle discussion » repart d'une page blanche.
 */
export default function ChatConversationsPanel({
  open,
  loading,
  conversations,
  activeId,
  onClose,
  onSelect,
  onCreate,
  onRename,
  onDelete,
}: ChatConversationsPanelProps) {
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) {
      setEditingId(null);
      setDraftTitle('');
    }
  }, [open]);

  useEffect(() => {
    if (editingId !== null) inputRef.current?.focus();
  }, [editingId]);

  if (!open) return null;

  const startRename = (conversation: ClientAiConversationSummary) => {
    setEditingId(conversation.id);
    setDraftTitle(conversation.title);
  };

  const commitRename = (id: number) => {
    const title = draftTitle.trim();
    setEditingId(null);
    setDraftTitle('');
    if (title) onRename(id, title);
  };

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} aria-hidden="true"></div>
      <div
        className="absolute left-0 top-full mt-1.5 w-[min(22rem,calc(100vw-2rem))] max-h-80 overflow-y-auto bg-background-50 border border-background-200/70 rounded-lg z-50"
        role="dialog"
        aria-label="Mes discussions"
      >
        <div className="sticky top-0 bg-background-50 border-b border-background-200/70 px-3 py-2 flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500">
            Mes discussions
          </span>
          <button
            type="button"
            onClick={() => { onCreate(); onClose(); }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-500 text-background-50 dark:text-foreground-950 text-[11px] font-semibold whitespace-nowrap hover:bg-accent-600 transition-colors cursor-pointer"
          >
            <i className="ri-add-line text-xs"></i>
            Nouvelle
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-foreground-500">
            <i className="ri-loader-4-line animate-spin"></i>
            Chargement des discussions…
          </div>
        ) : conversations.length === 0 ? (
          <div className="px-3 py-6 text-center">
            <p className="text-xs text-foreground-500">Aucune discussion enregistrée pour le moment.</p>
            <p className="text-[11px] text-foreground-400 mt-1">
              Posez votre première question : la discussion sera nommée automatiquement.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-background-200/50">
            {conversations.map((conversation) => {
              const isActive = conversation.id === activeId;
              return (
                <li key={conversation.id} className="group">
                  <div
                    className={`flex items-start gap-2 px-3 py-2 transition-colors ${
                      isActive ? 'bg-primary-50' : 'hover:bg-background-100'
                    }`}
                  >
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => { onSelect(conversation.id); onClose(); }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelect(conversation.id);
                          onClose();
                        }
                      }}
                      className="flex items-start gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      title={conversation.title}
                    >
                      <i className={`ri-chat-3-line text-sm mt-0.5 flex-shrink-0 ${isActive ? 'text-primary-600' : 'text-foreground-400'}`}></i>
                      <span className="min-w-0">
                        {editingId === conversation.id ? (
                          <input
                            ref={inputRef}
                            type="text"
                            value={draftTitle}
                            onChange={(e) => setDraftTitle(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            onKeyDown={(e) => {
                              e.stopPropagation();
                              if (e.key === 'Enter') commitRename(conversation.id);
                              if (e.key === 'Escape') { setEditingId(null); setDraftTitle(''); }
                            }}
                            onBlur={() => commitRename(conversation.id)}
                            maxLength={80}
                            className="w-full px-2 py-1 rounded-md border border-primary-300 bg-background-50 text-xs text-foreground-900 focus:outline-none focus:ring-1 focus:ring-primary-300"
                          />
                        ) : (
                          <>
                            <span className={`block text-xs font-medium truncate ${isActive ? 'text-primary-800' : 'text-foreground-800'}`}>
                              {conversation.title}
                            </span>
                            <span className="block text-[10px] text-foreground-400 mt-0.5">
                              {formatConversationDate(conversation.lastMessageAt) || 'Aucun message'}
                            </span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center gap-0.5 flex-shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                      <button
                        type="button"
                        onClick={() => startRename(conversation)}
                        className="w-6 h-6 flex items-center justify-center rounded-full text-foreground-400 hover:text-primary-600 hover:bg-background-100 transition-colors cursor-pointer"
                        title="Renommer la discussion"
                        aria-label="Renommer la discussion"
                      >
                        <i className="ri-pencil-line text-xs"></i>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(conversation.id)}
                        className="w-6 h-6 flex items-center justify-center rounded-full text-foreground-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
                        title="Supprimer la discussion"
                        aria-label="Supprimer la discussion"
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
    </>
  );
}