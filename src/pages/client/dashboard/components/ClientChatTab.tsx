import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { useBrand } from '@/hooks/useBrand';
import { loadClientAiConversation } from '@/lib/coreClientChat';
import QuickBookingModal from './QuickBookingModal';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  results?: SearchResult[];
}

interface SearchResult {
  type: string;
  id: number;
  name: string;
  description?: string;
  price?: number;
  discount_price?: number;
  discount_enabled?: boolean;
  duration?: number;
  location?: string;
  ville?: string;
  pays?: string;
  image?: string;
  media?: string;
  category?: string;
  boutique?: {
    id: number;
    name: string;
    user_name: string;
    telephone?: string;
    ville?: string;
    pays?: string;
    image?: string;
    url: string;
  } | null;
}

const SUGGESTIONS = [
  { icon: 'ri-scissors-line', text: 'Je veux me coiffer à Fès' },
  { icon: 'ri-hotel-line', text: 'Je veux aller à Marrakech visiter le désert' },
  { icon: 'ri-service-line', text: 'Je cherche un service de beauté' },
  { icon: 'ri-shopping-bag-3-line', text: 'Quels produits sont disponibles ?' },
  { icon: 'ri-store-2-line', text: 'Montre-moi les boutiques de la plateforme' },
];

/** Action primary label per result type. */
function actionLabel(type: string): string {
  if (type === 'service_réservation') return 'Réserver';
  if (type === 'produit') return 'Commander';
  if (type === 'service') return 'Voir le service';
  return 'Ouvrir la boutique';
}

function resultIcon(type: string): string {
  if (type === 'produit') return 'ri-shopping-bag-3-line';
  if (type === 'service_réservation') return 'ri-calendar-check-line';
  if (type === 'boutique') return 'ri-store-2-line';
  return 'ri-service-line';
}

export default function ClientChatTab() {
  const { user } = useAuth();
  const { brand } = useBrand();
  const navigate = useNavigate();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content: `Bonjour ! 👋 Je suis l'assistant IA ${brand.name}. Je connais toute la plateforme : services, réservations, boutiques, produits... Dites-moi ce que vous cherchez (par exemple « je veux me coiffer à Fès ») et je trouverai précisément ce qu'il vous faut, puis je peux vous aider à réserver.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<SearchResult | null>(null);
  const [booking, setBooking] = useState<{ id: number; name: string } | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);
  useEffect(() => { setSelected(null); }, []);

  // Recharge le fil persistant depuis le Core (le chat survit au rafraîchissement).
  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    loadClientAiConversation(user.id).then((conv) => {
      if (cancelled) return;
      if (conv.messages.length > 0) {
        setMessages(conv.messages as ChatMessage[]);
      }
    });
    return () => { cancelled = true; };
  }, [user?.id]);

  const handleSend = useCallback(async (raw?: string) => {
    const text = (raw ?? input).trim();
    if (!text || loading || !user) return;

    // Contexte conversationnel envoyé au backend (mémoire de la discussion).
    const historyPayload = messages.map((m) => ({ role: m.role, content: m.content }));

    const userMsg: ChatMessage = { role: 'user', content: text };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const { data, error } = await supabase.functions.invoke('zifek-client-chat', {
        body: { message: text, userId: user.id, history: historyPayload },
      });

      if (error) throw error;

      const reply = data?.reply || "Désolé, je n'ai pas pu analyser votre demande.";
      const results = data?.results || [];

      setMessages((prev) => [...prev, { role: 'assistant', content: reply, results }]);
    } catch {
      setMessages((prev) => [...prev, {
        role: 'assistant',
        content: '❌ Désolé, une erreur est survenue. Veuillez réessayer.',
      }]);
    }
    setLoading(false);
  }, [input, loading, user, messages]);

  const handleAction = (r: SearchResult) => {
    if (r.type === 'service_réservation') navigate(`/booking/${r.id}`);
    else if (r.type === 'produit') navigate(`/product/${r.id}`);
    else if (r.type === 'service') navigate(`/service/${r.id}`);
    else if (r.boutique?.url) window.open(r.boutique.url, '_blank');
  };

  return (
    <div className="max-w-3xl mx-auto">
      <div className="mb-6">
        <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">
          <i className="ri-robot-2-line mr-2 text-accent-500"></i>
          Assistant IA {brand.name}
        </h2>
        <p className="text-sm text-foreground-500 mt-1">
          Connecté à toute la base de données {brand.name} — services, réservations, boutiques, produits...
        </p>
      </div>

      {/* Chat container */}
      <div className="bg-background-50 border border-background-200/70 rounded-xl flex flex-col h-[550px] overflow-hidden">
        {/* Messages area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg, i) => (
            <div key={i}>
              <div className={`flex items-start gap-3 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
                <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                  msg.role === 'assistant' ? 'bg-accent-100 text-accent-600' : 'bg-background-200/60 text-foreground-500'
                }`}>
                  <i className={`ri-${msg.role === 'assistant' ? 'robot-2' : 'user'}-line text-sm`}></i>
                </div>
                <div className={`max-w-[80%] px-4 py-2.5 rounded-lg text-sm ${
                  msg.role === 'assistant'
                    ? 'bg-background-100 text-foreground-800'
                    : 'bg-accent-100/70 text-foreground-800'
                }`}>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{msg.content}</div>
                </div>
              </div>

              {/* Search results cards (cliquables → modal détail) */}
              {msg.results && msg.results.length > 0 && (
                <div className="mt-3 ml-11 space-y-2">
                  {msg.results.map((result, ri) => (
                    <button
                      key={`${result.type}-${result.id}-${ri}`}
                      type="button"
                      onClick={() => setSelected(result)}
                      className="w-full text-left bg-background-50 border border-background-200/70 rounded-lg p-3 hover:border-accent-300 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-14 h-14 rounded-lg bg-background-100 flex-shrink-0 overflow-hidden">
                          {(result.image || (result.media && typeof result.media === 'string')) ? (
                            <img
                              src={result.image || (typeof result.media === 'string' ? result.media : '')}
                              alt={result.name}
                              className="w-full h-full object-cover"
                              onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <i className={`${resultIcon(result.type)} text-foreground-300 text-lg`}></i>
                            </div>
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-foreground-800 truncate">{result.name}</p>
                              {result.description && (
                                <p className="text-xs text-foreground-500 mt-0.5 line-clamp-2">{result.description}</p>
                              )}
                            </div>
                            {result.price ? (
                              <span className="text-sm font-bold text-accent-600 whitespace-nowrap">
                                {result.discount_enabled && result.discount_price ? `${result.discount_price} MAD` : `${result.price} MAD`}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 mt-1.5">
                            {result.type === 'service_réservation' && (
                              <span className="inline-flex items-center gap-1 text-[10px] text-accent-600 bg-accent-50 px-1.5 py-0.5 rounded">
                                <i className="ri-calendar-check-line text-xs"></i>Réservation
                              </span>
                            )}
                            {result.duration ? <span className="text-[10px] text-foreground-500">{result.duration} min</span> : null}
                            {(result.ville || result.location) && (
                              <span className="text-[10px] text-foreground-500 flex items-center gap-0.5">
                                <i className="ri-map-pin-line text-xs"></i>{result.ville || result.location}
                              </span>
                            )}
                            {result.category && (
                              <span className="text-[10px] text-foreground-500 bg-background-100 px-1.5 py-0.5 rounded">{result.category}</span>
                            )}
                          </div>

                          {result.boutique && (
                            <div className="flex items-center gap-2 mt-2 pt-2 border-t border-background-200/50">
                              <div className="w-5 h-5 rounded-full bg-accent-100 flex items-center justify-center overflow-hidden flex-shrink-0">
                                {result.boutique.image ? (
                                  <img src={result.boutique.image} alt="" className="w-full h-full object-cover" />
                                ) : (
                                  <span className="text-[8px] text-accent-600 font-bold">{result.boutique.name?.charAt(0)?.toUpperCase() || '?'}</span>
                                )}
                              </div>
                              <span className="text-[10px] text-foreground-600 font-medium truncate">{result.boutique.name}</span>
                              <span className="ml-auto text-[10px] text-accent-600 font-semibold whitespace-nowrap">{actionLabel(result.type)} →</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-accent-100 flex items-center justify-center">
                <i className="ri-robot-2-line text-sm text-accent-600"></i>
              </div>
              <div className="flex gap-1 px-4 py-2.5">
                <span className="w-2 h-2 bg-foreground-300 rounded-full animate-bounce" style={{ animationDelay: '0ms' }}></span>
                <span className="w-2 h-2 bg-foreground-300 rounded-full animate-bounce" style={{ animationDelay: '150ms' }}></span>
                <span className="w-2 h-2 bg-foreground-300 rounded-full animate-bounce" style={{ animationDelay: '300ms' }}></span>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Suggestions */}
        {messages.length <= 1 && (
          <div className="px-4 py-2 flex gap-2 overflow-x-auto flex-shrink-0 border-t border-background-200/70">
            {SUGGESTIONS.map((s) => (
              <button
                key={s.text}
                onClick={() => handleSend(s.text)}
                className="flex items-center gap-1.5 px-3 py-2 bg-background-50 border border-background-200/70 rounded-full text-xs text-foreground-600 whitespace-nowrap cursor-pointer hover:bg-background-100 hover:border-accent-300 transition-colors flex-shrink-0"
              >
                <i className={`${s.icon} text-xs text-accent-500`}></i>
                {s.text}
              </button>
            ))}
          </div>
        )}

        {/* Input */}
        <div className="p-4 border-t border-background-200/70 flex-shrink-0">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSend(); }}
              placeholder="Ex: Je veux me coiffer à Fès..."
              className="flex-1 px-4 py-2.5 bg-background-50 border border-background-200/70 rounded-full text-sm focus:outline-none focus:border-accent-300"
            />
            <button
              onClick={() => handleSend()}
              disabled={!input.trim() || loading}
              className="w-10 h-10 rounded-full bg-accent-500 text-background-50 flex items-center justify-center cursor-pointer hover:bg-accent-600 disabled:opacity-50 transition-colors flex-shrink-0"
            >
              <i className="ri-send-plane-fill"></i>
            </button>
          </div>
        </div>
      </div>

      {/* Modal détail d'un résultat */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => setSelected(null)}></div>
          <div className="relative w-full max-w-md bg-background-50 rounded-xl overflow-hidden">
            <div className="relative h-48 bg-background-100">
              {(selected.image || (selected.media && typeof selected.media === 'string')) ? (
                <img
                  src={selected.image || (typeof selected.media === 'string' ? selected.media : '')}
                  alt={selected.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <i className={`${resultIcon(selected.type)} text-4xl text-foreground-300`}></i>
                </div>
              )}
              <button
                onClick={() => setSelected(null)}
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-background-50/90 flex items-center justify-center cursor-pointer hover:bg-background-50 transition-colors"
                aria-label="Fermer"
              >
                <i className="ri-close-line text-foreground-700"></i>
              </button>
            </div>

            <div className="p-5">
              <div className="flex items-start justify-between gap-3 mb-2">
                <h3 className="text-lg font-bold font-heading text-foreground-950">{selected.name}</h3>
                {selected.price ? (
                  <span className="text-lg font-bold text-accent-600 whitespace-nowrap">
                    {selected.discount_enabled && selected.discount_price ? `${selected.discount_price} MAD` : `${selected.price} MAD`}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 mb-3">
                {selected.type === 'service_réservation' && (
                  <span className="inline-flex items-center gap-1 text-xs text-accent-600 bg-accent-50 px-2 py-0.5 rounded-full">
                    <i className="ri-calendar-check-line"></i>Réservable
                  </span>
                )}
                {selected.duration ? <span className="text-xs text-foreground-500">{selected.duration} min</span> : null}
                {(selected.ville || selected.location) && (
                  <span className="text-xs text-foreground-500 flex items-center gap-1">
                    <i className="ri-map-pin-line"></i>{selected.ville || selected.location}
                  </span>
                )}
                {selected.category && (
                  <span className="text-xs text-foreground-500 bg-background-100 px-2 py-0.5 rounded-full">{selected.category}</span>
                )}
              </div>

              {selected.description && (
                <p className="text-sm text-foreground-600 leading-relaxed mb-4 whitespace-pre-line">{selected.description}</p>
              )}

              {selected.boutique && (
                <div className="flex items-center gap-3 p-3 bg-background-100 rounded-lg mb-4">
                  <div className="w-9 h-9 rounded-full bg-accent-100 flex items-center justify-center overflow-hidden flex-shrink-0">
                    {selected.boutique.image ? (
                      <img src={selected.boutique.image} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-xs text-accent-600 font-bold">{selected.boutique.name?.charAt(0)?.toUpperCase() || '?'}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground-800 truncate">{selected.boutique.name}</p>
                    {selected.boutique.telephone && (
                      <p className="text-xs text-foreground-500">{selected.boutique.telephone}</p>
                    )}
                  </div>
                </div>
              )}

              {selected.type === 'service_réservation' ? (
                <div className="space-y-2">
                  <button
                    onClick={() => { setBooking({ id: selected.id, name: selected.name }); setSelected(null); }}
                    className="w-full py-3 bg-primary-500 text-background-50 rounded-full text-sm font-bold hover:bg-primary-600 transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <i className="ri-calendar-check-line"></i>
                    Réserver maintenant
                  </button>
                  <button
                    onClick={() => { handleAction(selected); setSelected(null); }}
                    className="w-full py-3 bg-background-100 border border-background-200/70 text-foreground-700 rounded-full text-sm font-medium hover:bg-background-200/70 transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                  >
                    <i className="ri-external-link-line"></i>
                    Voir la page du service
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => { handleAction(selected); setSelected(null); }}
                  className="w-full py-3 bg-primary-500 text-background-50 rounded-full text-sm font-bold hover:bg-primary-600 transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <i className="ri-arrow-right-line"></i>
                  {actionLabel(selected.type)}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Réservation directe (date + service pré-remplis, RDV en un clic) */}
      {booking && (
        <QuickBookingModal
          serviceId={booking.id}
          serviceName={booking.name}
          onClose={() => { setBooking(null); }}
          onViewDetail={() => { navigate(`/booking/${booking.id}`); setBooking(null); }}
        />
      )}
    </div>
  );
}