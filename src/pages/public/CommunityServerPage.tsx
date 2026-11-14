import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { useBrand } from '@/hooks/useBrand';
import { avatarOr } from '@/lib/defaultImages';
import {
  ensureVoiceRoom,
  getCommunityBySlug,
  getMembership,
  joinCommunity,
  listChannels,
  listMembers,
  listMessages,
  sendMessage,
  type Community,
  type CommunityChannel,
  type CommunityMember,
  type CommunityMessage,
} from '@/lib/community';

// ─────────────────────────────────────────────────────────────
// Communauté publique — présentation type Discord.
// Salon à gauche, discussion au centre, membres à droite.
// Privée → demande d'adhésion ; publique → entrée immédiate.
// ─────────────────────────────────────────────────────────────

const CHANNEL_ICONS: Record<string, string> = {
  text: 'ri-hashtag',
  announcement: 'ri-megaphone-line',
  voice: 'ri-mic-line',
};

function channelIcon(kind: string | null | undefined): string {
  return CHANNEL_ICONS[kind || 'text'] || 'ri-hashtag';
}

function timeOf(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

function dayLabel(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  if (sameDay) return "Aujourd'hui";
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function CommunityServerPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const requestedChannel = Number(searchParams.get('channel') || 0);
  const { user } = useAuth();
  const { brand } = useBrand();

  const [community, setCommunity] = useState<Community | null>(null);
  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [membership, setMembership] = useState<CommunityMember | null>(null);
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [activeChannel, setActiveChannel] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState('');
  const [joining, setJoining] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [joiningVoice, setJoiningVoice] = useState(false);
  const [copied, setCopied] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const isOwner = !!user && !!community && Number(user.id) === Number(community.owner_id);
  const isApproved = !!membership && membership.status === 'approved';
  const isPending = !!membership && membership.status === 'pending';
  const canChat = isOwner || isApproved;

  const load = useCallback(async () => {
    if (!slug) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setNotFound(false);
    try {
      const found = await getCommunityBySlug(slug);
      if (!found) {
        setNotFound(true);
        return;
      }
      setCommunity(found);
      const [chs, mem] = await Promise.all([listChannels(found.id), listMembers(found.id)]);
      setChannels(chs);
      setMembers(mem.filter((m) => m.status === 'approved'));
      if (user) {
        const mine = await getMembership(found.id, Number(user.id));
        setMembership(mine);
      }
      setActiveChannel((prev) => {
        if (requestedChannel && chs.some((c) => c.id === requestedChannel)) return requestedChannel;
        return prev ?? (chs.find((c) => c.kind !== 'announcement')?.id ?? chs[0]?.id ?? null);
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger la communauté.');
    } finally {
      setLoading(false);
    }
  }, [slug, user, requestedChannel]);

  useEffect(() => { void load(); }, [load]);

  const loadMessages = useCallback(async (channelId: number) => {
    try {
      setMessages(await listMessages(channelId, 100));
    } catch {
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    if (activeChannel) void loadMessages(activeChannel);
  }, [activeChannel, loadMessages]);

  // Temps réel : nouveaux messages du salon ouvert.
  useEffect(() => {
    if (!activeChannel) return undefined;
    const channel = supabase
      .channel(`community-${activeChannel}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'community_messages', filter: `channel_id=eq.${activeChannel}` },
        (payload) => {
          setMessages((prev) => [...prev, payload.new as CommunityMessage]);
        },
      )
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [activeChannel]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const join = async () => {
    if (!community) return;
    if (!user) {
      navigate(`/login-client?redirect=${encodeURIComponent(`/community/${community.slug}`)}`);
      return;
    }
    setJoining(true);
    setError('');
    try {
      const result = await joinCommunity(community, {
        id: Number(user.id),
        name: user.name,
        email: user.email,
        image: user.image,
      });
      await load();
      if (result === 'requested') {
        setError('');
        setMembership((prev) => prev);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de rejoindre la communauté.');
    } finally {
      setJoining(false);
    }
  };

  const openVoiceRoom = async () => {
    if (!community || !currentChannel) return;
    setJoiningVoice(true);
    try {
      const room = await ensureVoiceRoom(community, currentChannel);
      navigate(`/call/${encodeURIComponent(room)}`);
    } catch {
      setError('La salle vocale ne peut pas être ouverte pour le moment.');
    } finally {
      setJoiningVoice(false);
    }
  };

  const send = async () => {
    if (!community || !activeChannel || !user || !draft.trim() || sending) return;
    setSending(true);
    const body = draft;
    setDraft('');
    try {
      await sendMessage(community, activeChannel, {
        id: Number(user.id),
        name: user.name,
        image: user.image,
      }, body);
      await loadMessages(activeChannel);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Le message n'a pas pu être envoyé.");
      setDraft(body);
    } finally {
      setSending(false);
    }
  };

  /** Copie le lien direct du salon ouvert (ex. …/community/mon-lien?channel=12). */
  const shareChannel = async () => {
    if (!community || !currentChannel) return;
    const url = `${window.location.origin}/community/${community.slug}?channel=${currentChannel.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      setError('La copie du lien n’est pas autorisée par ce navigateur.');
    }
  };

  const currentChannel = useMemo(
    () => channels.find((c) => c.id === activeChannel) || null,
    [channels, activeChannel],
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center">
        <i className="ri-loader-4-line animate-spin text-3xl text-primary-500"></i>
      </div>
    );
  }

  if (notFound || !community) {
    return (
      <div className="min-h-screen bg-background-50 flex flex-col items-center justify-center px-4 text-center">
        <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mb-4">
          <i className="ri-discuss-line text-2xl text-foreground-400"></i>
        </div>
        <h1 className="text-xl font-bold font-heading text-foreground-950 mb-2">Communauté introuvable</h1>
        <p className="text-sm text-foreground-500 mb-6">Ce serveur n’existe pas ou n’est plus actif.</p>
        <Link to="/" className="px-6 py-2.5 bg-primary-500 text-background-50 rounded-full text-sm font-medium no-underline hover:bg-primary-600 whitespace-nowrap">
          Retour à l’accueil
        </Link>
      </div>
    );
  }

  const isPrivate = community.visibility === 'private';
  const isPaid = community.access_type === 'paid';

  return (
    <div className="min-h-screen bg-background-50 flex flex-col">
      {/* En-tête */}
      <header className="h-12 flex items-center gap-3 px-3 md:px-4 border-b border-background-200/70 bg-background-50 flex-shrink-0">
        <button
          type="button"
          onClick={() => setSidebarOpen((v) => !v)}
          className="md:hidden w-8 h-8 flex items-center justify-center rounded-md text-foreground-600 hover:bg-background-100 cursor-pointer"
        >
          <i className="ri-menu-line"></i>
        </button>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-primary-100 text-primary-700 flex items-center justify-center text-xs font-bold font-heading flex-shrink-0">
            {community.name.charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold font-heading text-foreground-950 truncate">{community.name}</p>
            <p className="text-[10px] text-foreground-400 flex items-center gap-1">
              <i className={isPrivate ? 'ri-lock-line' : 'ri-global-line'}></i>
              {isPrivate ? 'Privée' : 'Publique'} · {isPaid ? `${Number(community.price || 0).toLocaleString('fr-FR')} ${community.currency}` : 'Gratuit'}
            </p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          {isOwner && (
            <Link
              to="/dashboard/community"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 no-underline whitespace-nowrap"
            >
              <i className="ri-settings-3-line"></i>Gérer
            </Link>
          )}
          <Link to="/" className="text-[11px] text-foreground-500 hover:text-foreground-800 no-underline whitespace-nowrap hidden sm:inline">
            {brand.name}
          </Link>
        </div>
      </header>

      <div className="flex flex-1 min-h-0">
        {/* Salons */}
        <aside className={`${sidebarOpen ? 'block' : 'hidden'} md:block w-60 flex-shrink-0 bg-background-100/70 border-r border-background-200/70 flex-col`}>
          <div className="p-3 border-b border-background-200/60">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-400 mb-2">Salons</p>
            <ul className="space-y-0.5">
              {channels.map((ch) => (
                <li key={ch.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveChannel(ch.id);
                      setSidebarOpen(false);
                      navigate(`/community/${community.slug}?channel=${ch.id}`, { replace: true });
                    }}
                    className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                      activeChannel === ch.id
                        ? 'bg-background-50 text-foreground-950'
                        : 'text-foreground-600 hover:bg-background-50/70 hover:text-foreground-900'
                    }`}
                  >
                    <i className={`${channelIcon(ch.kind)} text-foreground-400`}></i>
                    <span className="truncate">{ch.name}</span>
                  </button>
                </li>
              ))}
              {channels.length === 0 && <li className="text-[11px] text-foreground-400 px-2">Aucun salon.</li>}
            </ul>
          </div>

          <div className="p-3">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-foreground-400 mb-2">
              Membres — {members.length}
            </p>
            <ul className="space-y-1 max-h-[45vh] overflow-y-auto">
              {members.map((m) => (
                <li key={m.id} className="flex items-center gap-2 px-1.5 py-1">
                  <div className="w-6 h-6 rounded-full overflow-hidden bg-background-200 flex-shrink-0">
                    <img src={avatarOr(m.user_image)} alt="" className="w-full h-full object-cover" />
                  </div>
                  <span className="text-[11px] text-foreground-700 truncate flex-1">{m.user_name || 'Membre'}</span>
                  {m.role === 'owner' && <i className="ri-vip-crown-line text-[10px] text-accent-500" title="Propriétaire"></i>}
                </li>
              ))}
            </ul>
          </div>
        </aside>

        {/* Discussion */}
        <main className="flex-1 min-w-0 flex flex-col">
          <div className="h-11 flex items-center gap-2 px-3 md:px-4 border-b border-background-200/70 flex-shrink-0">
            <i className={`${channelIcon(currentChannel?.kind)} text-foreground-400`}></i>
            <span className="text-sm font-semibold text-foreground-900 truncate">{currentChannel?.name || 'salon'}</span>
            <button
              type="button"
              onClick={() => { void shareChannel(); }}
              className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-background-100 text-foreground-600 text-[11px] font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
              title="Copier le lien de ce salon"
            >
              <i className="ri-link"></i>
              <span className="hidden sm:inline">Copier le lien</span>
            </button>
            <span className="text-[11px] text-foreground-400 whitespace-nowrap hidden md:inline">
              {isPaid && !canChat ? 'Accès payant' : ''}
            </span>
          </div>

          {error && (
            <div className="mx-3 mt-3 flex items-start gap-2 px-3 py-2 rounded-md bg-red-50 border border-red-200/60">
              <i className="ri-error-warning-line text-red-500 text-sm mt-0.5"></i>
              <p className="text-xs text-red-700 flex-1">{error}</p>
              <button onClick={() => setError('')} className="text-red-500 cursor-pointer"><i className="ri-close-line"></i></button>
            </div>
          )}

          {!canChat ? (
            /* Porte d'entrée */
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="w-full max-w-md bg-background-50 border border-background-200/70 rounded-xl p-6 text-center">
                <div className="w-14 h-14 rounded-2xl bg-primary-100 text-primary-700 flex items-center justify-center mx-auto mb-4">
                  <i className={`${isPrivate ? 'ri-lock-line' : 'ri-global-line'} text-2xl`}></i>
                </div>
                <h2 className="text-lg font-bold font-heading text-foreground-950 mb-1.5">
                  {isPending ? 'Demande envoyée' : 'Rejoindre la communauté'}
                </h2>
                <p className="text-sm text-foreground-500 leading-relaxed mb-5">
                  {isPending
                    ? 'Votre demande est en attente. Le propriétaire de la communauté va la valider.'
                    : `${community.description || 'Un espace d’échange autour d’un centre d’intérêt commun.'}`}
                </p>

                {isPaid && !isPending && (
                  <div className="mb-4 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-accent-100 text-accent-900 text-sm font-semibold">
                    <i className="ri-coin-line"></i>
                    {Number(community.price || 0).toLocaleString('fr-FR')} {community.currency}
                  </div>
                )}

                {!isPending && (
                  <button
                    type="button"
                    onClick={join}
                    disabled={joining}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 cursor-pointer"
                  >
                    {joining ? <i className="ri-loader-4-line animate-spin"></i> : <i className={isPrivate ? 'ri-mail-send-line' : 'ri-login-circle-line'}></i>}
                    {isPrivate ? 'Demander à intégrer' : 'Rejoindre la communauté'}
                  </button>
                )}

                {!user && (
                  <p className="mt-3 text-[11px] text-foreground-400">
                    Connectez-vous pour rejoindre. <Link to="/login-client" className="text-primary-600 no-underline">Se connecter</Link>
                  </p>
                )}
              </div>
            </div>
          ) : currentChannel?.kind === 'voice' ? (
            /* Salon vocal / visio — salle ZCall */
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="w-full max-w-md bg-background-50 border border-background-200/70 rounded-xl p-6 text-center">
                <div className="w-14 h-14 rounded-2xl bg-secondary-100 text-secondary-900 flex items-center justify-center mx-auto mb-4">
                  <i className="ri-mic-line text-2xl"></i>
                </div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-foreground-400 mb-1">
                  Salon vocal & visio
                </p>
                <h2 className="text-lg font-bold font-heading text-foreground-950 mb-1.5">#{currentChannel.name}</h2>
                <p className="text-sm text-foreground-500 leading-relaxed mb-5">
                  Entrez dans la salle pour parler, activer votre caméra ou partager votre écran avec les autres membres.
                </p>
                <button
                  type="button"
                  onClick={() => { void openVoiceRoom(); }}
                  disabled={joiningVoice}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-full bg-secondary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-secondary-600 disabled:opacity-60 cursor-pointer"
                >
                  {joiningVoice ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-vidicon-line"></i>}
                  Rejoindre la salle
                </button>
                <p className="mt-3 text-[11px] text-foreground-400 flex items-center justify-center gap-1.5">
                  <i className="ri-shield-check-line"></i>
                  Salle ZCall sécurisée, réservée aux membres de la communauté.
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex-1 min-h-0 overflow-y-auto px-3 md:px-5 py-4 space-y-4">
                <div className="text-center py-6">
                  <div className="w-14 h-14 rounded-2xl bg-primary-100 text-primary-700 flex items-center justify-center mx-auto mb-3 text-xl font-bold font-heading">
                    {community.name.charAt(0).toUpperCase()}
                  </div>
                  <h3 className="text-base font-bold font-heading text-foreground-950">{community.name}</h3>
                  <p className="text-xs text-foreground-500 mt-1 max-w-md mx-auto">{community.description}</p>
                </div>

                {messages.map((m, i) => {
                  const prev = i > 0 ? messages[i - 1] : null;
                  const newDay = !prev || new Date(prev.created_at).toDateString() !== new Date(m.created_at).toDateString();
                  return (
                    <div key={m.id}>
                      {newDay && (
                        <div className="flex items-center gap-3 my-4">
                          <span className="flex-1 h-px bg-background-200/70"></span>
                          <span className="text-[10px] font-semibold text-foreground-400 whitespace-nowrap">{dayLabel(m.created_at)}</span>
                          <span className="flex-1 h-px bg-background-200/70"></span>
                        </div>
                      )}
                      <div className="flex items-start gap-2.5">
                        <div className="w-8 h-8 rounded-full overflow-hidden bg-background-200 flex-shrink-0 mt-0.5">
                          <img src={avatarOr(m.author_image)} alt="" className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2">
                            <span className="text-xs font-semibold text-foreground-950 truncate">{m.author_name || 'Membre'}</span>
                            <span className="text-[10px] text-foreground-400 flex-shrink-0">{timeOf(m.created_at)}</span>
                          </div>
                          <p className="text-sm text-foreground-700 leading-relaxed whitespace-pre-wrap break-words">{m.body}</p>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {messages.length === 0 && (
                  <div className="text-center py-10">
                    <i className="ri-chat-3-line text-2xl text-foreground-300"></i>
                    <p className="text-xs text-foreground-400 mt-2">Aucun message. Lancez la conversation !</p>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>

              <div className="p-3 border-t border-background-200/70 flex-shrink-0">
                <form
                  onSubmit={(e) => { e.preventDefault(); void send(); }}
                  className="flex items-end gap-2"
                >
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value.slice(0, 2000))}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                    rows={1}
                    placeholder={`Écrire dans #${currentChannel?.name || 'salon'}…`}
                    className="flex-1 min-w-0 px-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 resize-none max-h-28"
                  />
                  <button
                    type="submit"
                    disabled={!draft.trim() || sending}
                    className="w-10 h-10 rounded-full bg-primary-500 text-background-50 flex items-center justify-center hover:bg-primary-600 disabled:opacity-50 cursor-pointer flex-shrink-0"
                    title="Envoyer"
                  >
                    {sending ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-send-plane-2-line"></i>}
                  </button>
                </form>
              </div>
            </>
          )}
        </main>
      </div>

      {copied && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-full bg-foreground-900 text-background-50 text-xs font-medium whitespace-nowrap">
          <i className="ri-checkbox-circle-line mr-1.5"></i>Lien du salon copié.
        </div>
      )}
    </div>
  );
}