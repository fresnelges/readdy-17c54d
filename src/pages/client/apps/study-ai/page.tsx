import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import AppShell from '@/pages/client/apps/components/AppShell';
import { useAppData, localGet, localId, formatDateTime } from '@/lib/appStorage';
import { fetchDocuments } from '@/lib/documents';
import { supabase } from '@/lib/supabase';
import { splitSentences, type NotesState } from '@/pages/client/apps/notes/notesUtils';

interface Source {
  id: string;
  kind: 'note' | 'document';
  title: string;
  text: string;
}

interface Reference {
  title: string;
  excerpt: string;
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  references?: Reference[];
  at: string;
}

interface Conversation {
  id: string;
  title: string;
  sourceIds: string[];
  messages: Message[];
  createdAt: string;
}

interface StudyState {
  conversations: Conversation[];
}

const EMPTY: StudyState = { conversations: [] };

const STOP_WORDS = new Set([
  'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du', 'et', 'en', 'à', 'au', 'aux', 'pour', 'par',
  'est', 'sont', 'que', 'qui', 'dans', 'sur', 'avec', 'plus', 'ce', 'cette', 'il', 'elle', 'on',
  'je', 'tu', 'nous', 'vous', 'mon', 'ma', 'mes', 'quel', 'quelle', 'quoi', 'comment', 'pourquoi',
]);

function keywords(text: string): string[] {
  return (text.toLowerCase().match(/[a-zà-ÿ]{4,}/g) || []).filter((word) => !STOP_WORDS.has(word));
}

function rankSentences(sources: Source[], question: string) {
  const words = keywords(question);
  const scored: { source: Source; sentence: string; score: number }[] = [];
  sources.forEach((source) => {
    splitSentences(source.text).forEach((sentence) => {
      const lower = sentence.toLowerCase();
      let score = 0;
      words.forEach((word) => {
        if (lower.includes(word)) score += 2;
      });
      if (score > 0) scored.push({ source, sentence, score });
    });
  });
  return scored.sort((a, b) => b.score - a.score);
}

function buildLocalAnswer(sources: Source[], question: string): { content: string; references: Reference[] } {
  if (sources.length === 0) {
    return {
      content:
        "Sélectionnez au moins une note ou un document dans le panneau de gauche, puis reposez votre question. Je ne réponds qu'à partir des sources que vous autorisez.",
      references: [],
    };
  }
  const ranked = rankSentences(sources, question);
  const lower = question.toLowerCase();

  if (/plan de r[ée]vision|planning|organiser/.test(lower)) {
    const titles = Array.from(new Set(sources.map((source) => source.title))).slice(0, 5);
    const content = [
      'Voici un plan de révision construit à partir de vos sources :',
      ...titles.map((title, index) => `${index + 1}. Relire « ${title} » puis réciter les points clés sans support.`),
      `${titles.length + 1}. Faire un quiz de 10 questions sur les notions les plus fragiles.`,
      `${titles.length + 2}. Refaire les exercices marqués comme difficiles, puis une révision espacée à J+3 et J+7.`,
    ].join('\n');
    return {
      content,
      references: sources.slice(0, 3).map((source) => ({
        title: source.title,
        excerpt: splitSentences(source.text)[0] || source.text.slice(0, 140),
      })),
    };
  }

  if (/question|quiz|interrog|test|entra[iî]nement/.test(lower)) {
    const top = ranked.slice(0, 5);
    const base = top.length > 0 ? top : sources.flatMap((source) => splitSentences(source.text).slice(0, 2).map((sentence) => ({ source, sentence, score: 1 })));
    const content = [
      'Voici des questions d’entraînement tirées de vos sources :',
      ...base.slice(0, 5).map((item, index) => `${index + 1}. ${item.sentence.replace(/\.$/, '')} — expliquez cette notion avec vos mots.`),
      'Corrigez-vous avec le texte source avant de valider vos réponses.',
    ].join('\n');
    return {
      content,
      references: base.slice(0, 3).map((item) => ({ title: item.source.title, excerpt: item.sentence })),
    };
  }

  if (ranked.length === 0) {
    return {
      content:
        "Je n'ai pas trouvé d'élément dans les sources sélectionnées qui permette de répondre. Essayez de reformuler, ou sélectionnez une note ou un document supplémentaire. Je préfère le dire plutôt que d'inventer une réponse.",
      references: [],
    };
  }

  const top = ranked.slice(0, 5);
  const content = [
    `D’après ${Array.from(new Set(top.map((item) => item.source.title))).join(', ')} :`,
    ...top.map((item) => `• ${item.sentence}`),
    '',
    'Reformulez ces points à voix haute puis vérifiez avec la source citée ci-dessous.',
  ].join('\n');

  return {
    content,
    references: top.slice(0, 3).map((item) => ({ title: item.source.title, excerpt: item.sentence })),
  };
}

export default function ZifekStudyAiPage() {
  const { user } = useAuth();
  const storage = useAppData<StudyState>('client_study_ai', EMPTY, { scope: 'user', userId: user?.id });
  const { data, setData, ready } = storage;

  const [sources, setSources] = useState<Source[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(true);
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [question, setQuestion] = useState('');
  const [thinking, setThinking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const loadSources = useCallback(async () => {
    if (!user) return;
    setSourcesLoading(true);
    const collected: Source[] = [];
    try {
      const notes = await localGet<NotesState>(`user::${user.id}:client_notes`);
      (notes?.notes || []).forEach((note) => {
        collected.push({ id: `note:${note.id}`, kind: 'note', title: note.title, text: note.content });
      });
    } catch {
      /* ignore */
    }
    try {
      const docs = await fetchDocuments(user.id);
      docs.slice(0, 25).forEach((doc) => {
        const raw = doc.content as unknown;
        const text = typeof raw === 'string' ? raw : JSON.stringify(raw || {}).slice(0, 4000);
        collected.push({ id: `doc:${doc.id}`, kind: 'document', title: doc.name, text });
      });
    } catch {
      /* les documents sont optionnels */
    }
    setSources(collected);
    setSelectedSourceIds(collected.slice(0, 3).map((source) => source.id));
    setSourcesLoading(false);
  }, [user]);

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  const activeConversation = useMemo(
    () => data.conversations.find((conversation) => conversation.id === activeConversationId) || null,
    [data.conversations, activeConversationId],
  );

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeConversation?.messages.length, thinking]);

  const selectedSources = useMemo(
    () => sources.filter((source) => selectedSourceIds.includes(source.id)),
    [sources, selectedSourceIds],
  );

  const startConversation = () => {
    const conversation: Conversation = {
      id: localId('conv'),
      title: 'Nouvelle conversation',
      sourceIds: selectedSourceIds,
      messages: [],
      createdAt: new Date().toISOString(),
    };
    setData((prev) => ({ conversations: [conversation, ...prev.conversations] }));
    setActiveConversationId(conversation.id);
  };

  const deleteConversation = (id: string) => {
    if (!window.confirm('Supprimer cette conversation ?')) return;
    setData((prev) => ({ conversations: prev.conversations.filter((conversation) => conversation.id !== id) }));
    if (activeConversationId === id) setActiveConversationId(null);
  };

  const ask = async () => {
    if (!question.trim()) return;
    if (!activeConversation) {
      startConversation();
      return;
    }
    const asked = question.trim();
    setQuestion('');
    const userMessage: Message = { id: localId('msg'), role: 'user', content: asked, at: new Date().toISOString() };
    setData((prev) => ({
      conversations: prev.conversations.map((conversation) =>
        conversation.id === activeConversation.id
          ? {
              ...conversation,
              title: conversation.messages.length === 0 ? asked.slice(0, 48) : conversation.title,
              sourceIds: selectedSourceIds,
              messages: [...conversation.messages, userMessage],
            }
          : conversation,
      ),
    }));

    setThinking(true);
    setError(null);

    let answer = buildLocalAnswer(selectedSources, asked);
    try {
      const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 12000));
      const call = supabase.functions
        .invoke('zifek-client-chat', {
          body: {
            message: asked,
            context: selectedSources.map((source) => ({ title: source.title, text: source.text.slice(0, 3000) })),
            mode: 'study',
          },
        })
        .then(({ data: response, error: fnError }) => {
          if (fnError) return null;
          const text = (response as { reply?: string; answer?: string; message?: string } | null)?.reply
            || (response as { answer?: string } | null)?.answer
            || (response as { message?: string } | null)?.message;
          return typeof text === 'string' && text.trim().length > 0 ? text.trim() : null;
        })
        .catch(() => null);
      const remote = await Promise.race([call, timeout]);
      if (remote) answer = { content: remote, references: answer.references };
    } catch {
      /* on conserve la réponse locale */
    }

    const assistantMessage: Message = {
      id: localId('msg'),
      role: 'assistant',
      content: answer.content,
      references: answer.references,
      at: new Date().toISOString(),
    };
    setData((prev) => ({
      conversations: prev.conversations.map((conversation) =>
        conversation.id === activeConversation.id
          ? { ...conversation, messages: [...conversation.messages, assistantMessage] }
          : conversation,
      ),
    }));
    setThinking(false);
  };

  const toggleSource = (id: string) => {
    setSelectedSourceIds((prev) => (prev.includes(id) ? prev.filter((sourceId) => sourceId !== id) : [...prev, id]));
  };

  return (
    <AppShell
      slug="zifek-study-ai"
      sync={{
        offline: storage.offline,
        syncing: storage.syncing,
        pending: storage.pending,
        syncError: storage.syncError,
        onSync: storage.forceSync,
      }}
      headerExtra={
        <button
          onClick={startConversation}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-600 text-[11px] font-medium whitespace-nowrap cursor-pointer hover:bg-background-200/70"
        >
          <i className="ri-add-line"></i>
          Nouvelle conversation
        </button>
      }
    >
      {!ready || sourcesLoading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-foreground-400"></i>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[300px_1fr] gap-4 items-start">
          {/* Sources + historique */}
          <aside className="space-y-3">
            <div className="bg-background-50 border border-background-200/50 rounded-xl overflow-hidden">
              <div className="px-3.5 py-3 border-b border-background-200/50 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Sources autorisées</span>
                <span className="text-[11px] text-foreground-400">{selectedSourceIds.length}/{sources.length}</span>
              </div>
              <div className="max-h-72 overflow-y-auto p-2 space-y-1">
                {sources.length === 0 && (
                  <p className="text-[11px] text-foreground-400 px-2 py-3 leading-relaxed">
                    Aucune source disponible. Créez des notes ou des documents pour pouvoir interroger l’IA.
                  </p>
                )}
                {sources.map((source) => (
                  <label
                    key={source.id}
                    className={`flex items-start gap-2 px-2.5 py-2 rounded-lg cursor-pointer transition-colors ${
                      selectedSourceIds.includes(source.id) ? 'bg-secondary-100/70' : 'hover:bg-background-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selectedSourceIds.includes(source.id)}
                      onChange={() => toggleSource(source.id)}
                      className="mt-0.5 w-3.5 h-3.5 accent-primary-600 cursor-pointer"
                    />
                    <span className="min-w-0">
                      <span className="block text-[11px] font-medium text-foreground-800 truncate">{source.title}</span>
                      <span className="block text-[10px] text-foreground-400">
                        {source.kind === 'note' ? 'Note' : 'Document'} · {source.text.length} car.
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              <div className="px-3 py-2 border-t border-background-200/50">
                <button
                  onClick={() => setSelectedSourceIds([])}
                  className="text-[10px] text-foreground-400 hover:text-red-600 cursor-pointer"
                >
                  Révoquer l’accès à toutes les sources
                </button>
              </div>
            </div>

            <div className="bg-background-50 border border-background-200/50 rounded-xl overflow-hidden">
              <div className="px-3.5 py-3 border-b border-background-200/50">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Historique</span>
              </div>
              <div className="max-h-64 overflow-y-auto p-2 space-y-1">
                {data.conversations.length === 0 && (
                  <p className="text-[11px] text-foreground-400 px-2 py-3">Aucune conversation enregistrée.</p>
                )}
                {data.conversations.map((conversation) => (
                  <div
                    key={conversation.id}
                    onClick={() => setActiveConversationId(conversation.id)}
                    className={`group flex items-start gap-2 px-2.5 py-2 rounded-lg cursor-pointer transition-colors ${
                      activeConversationId === conversation.id ? 'bg-background-100' : 'hover:bg-background-100/60'
                    }`}
                  >
                    <i className="ri-chat-3-line text-foreground-400 text-xs mt-0.5"></i>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium text-foreground-800 truncate">{conversation.title}</p>
                      <p className="text-[10px] text-foreground-400">{formatDateTime(conversation.createdAt)}</p>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteConversation(conversation.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 w-6 h-6 rounded flex items-center justify-center text-foreground-400 hover:text-red-600 cursor-pointer"
                      title="Supprimer"
                    >
                      <i className="ri-delete-bin-line text-[11px]"></i>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </aside>

          {/* Conversation */}
          <section className="bg-background-50 border border-background-200/50 rounded-xl flex flex-col min-h-[560px]">
            <div className="flex-1 overflow-y-auto p-4 space-y-4 max-h-[520px]">
              {!activeConversation || activeConversation.messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full py-10 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-accent-100 text-accent-800 flex items-center justify-center mb-3">
                    <i className="ri-sparkling-line text-xl"></i>
                  </div>
                  <h3 className="text-sm font-semibold text-foreground-900">Interrogez vos propres cours</h3>
                  <p className="text-xs text-foreground-500 mt-1 max-w-sm">
                    Sélectionnez vos sources, puis demandez un résumé, une explication, un plan de révision ou des questions d’entraînement.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 mt-4">
                    {['Résume cette leçon', 'Explique les notions importantes', 'Crée 5 questions de révision', 'Propose un plan de révision'].map((suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => setQuestion(suggestion)}
                        className="px-3 py-1.5 rounded-full bg-background-100 text-foreground-600 text-[11px] font-medium cursor-pointer hover:bg-background-200/70"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                activeConversation.messages.map((message) => (
                  <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] rounded-xl px-3.5 py-2.5 ${
                        message.role === 'user'
                          ? 'bg-foreground-950 text-background-50'
                          : 'bg-background-100/70 text-foreground-800'
                      }`}
                    >
                      <p className="text-sm whitespace-pre-line leading-relaxed">{message.content}</p>
                      {message.references && message.references.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-background-300/40 space-y-1.5">
                          <p className="text-[10px] font-semibold uppercase tracking-wider opacity-70">Références</p>
                          {message.references.map((reference, index) => (
                            <div key={index} className="text-[10px] opacity-80">
                              <span className="font-semibold">{reference.title}</span> — {reference.excerpt.slice(0, 130)}…
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
              {thinking && (
                <div className="flex justify-start">
                  <div className="rounded-xl px-3.5 py-2.5 bg-background-100/70 text-foreground-500 text-sm flex items-center gap-2">
                    <i className="ri-loader-4-line animate-spin"></i>
                    Analyse de vos sources…
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            {error && (
              <div className="mx-4 mb-2 px-3 py-2 rounded-lg bg-red-50 text-red-700 text-xs">{error}</div>
            )}

            <div className="border-t border-background-200/50 p-3">
              <div className="flex items-end gap-2">
                <textarea
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void ask();
                    }
                  }}
                  rows={2}
                  placeholder={selectedSourceIds.length === 0 ? 'Sélectionnez d’abord une source…' : 'Posez votre question…'}
                  className="flex-1 px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-foreground-300 resize-none"
                />
                <button
                  onClick={ask}
                  disabled={!question.trim() || thinking}
                  className="w-10 h-10 rounded-full bg-primary-500 text-background-50 flex items-center justify-center cursor-pointer hover:bg-primary-600 disabled:opacity-40 flex-shrink-0"
                  title="Envoyer"
                >
                  <i className={thinking ? 'ri-loader-4-line animate-spin' : 'ri-send-plane-fill'}></i>
                </button>
              </div>
              <p className="text-[10px] text-foreground-400 mt-1.5">
                Study AI répond uniquement à partir des sources cochées. Il indique quand la réponse ne peut pas être établie.
              </p>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}