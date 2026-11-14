import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Navbar from '@/pages/home/components/Navbar';
import Footer from '@/pages/home/components/Footer';
import {
  getCommunityBySlug,
  listChannels,
  listMembers,
  type Community,
  type CommunityChannel,
  type CommunityMember,
} from '@/lib/community';
import { avatarOr } from '@/lib/defaultImages';

// ─────────────────────────────────────────────────────────────
// Fiche publique d'une communauté.
// On peut voir la présentation ET la liste des salons avant d'entrer,
// puis rejoindre le serveur (demande d'adhésion si la communauté est privée).
// ─────────────────────────────────────────────────────────────

const FALLBACK_COVER =
  'https://readdy.ai/api/search-image?query=Warm%20abstract%20circle%20of%20people%20gathering%20in%20soft%20beige%20and%20sand%20tones%2C%20minimal%20editorial%20illustration%20with%20generous%20light%20and%20gentle%20shadow&width=1200&height=520&seq=community-detail-cover-2026&orientation=landscape';

const CHANNEL_META: Record<string, { icon: string; label: string }> = {
  text: { icon: 'ri-hashtag', label: 'Discussion' },
  announcement: { icon: 'ri-megaphone-line', label: 'Annonces' },
  voice: { icon: 'ri-mic-line', label: 'Vocal & visio' },
};

function channelMeta(kind: string | null | undefined) {
  return CHANNEL_META[kind || 'text'] || CHANNEL_META.text;
}

export default function CommunityDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [community, setCommunity] = useState<Community | null>(null);
  const [channels, setChannels] = useState<CommunityChannel[]>([]);
  const [members, setMembers] = useState<CommunityMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!slug) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      try {
        const found = await getCommunityBySlug(slug);
        if (!found) {
          if (alive) setNotFound(true);
          return;
        }
        const [chs, mem] = await Promise.all([listChannels(found.id), listMembers(found.id)]);
        if (!alive) return;
        setCommunity(found);
        setChannels(chs);
        setMembers(mem.filter((m) => m.status === 'approved'));
      } catch {
        if (alive) setNotFound(true);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [slug]);

  const body = (() => {
    if (loading) {
      return (
        <div className="flex items-center justify-center py-24">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      );
    }
    if (notFound || !community) {
      return (
        <div className="max-w-md mx-auto text-center py-24 px-4">
          <div className="w-16 h-16 mx-auto rounded-full bg-background-100 flex items-center justify-center">
            <i className="ri-discuss-line text-2xl text-foreground-400"></i>
          </div>
          <h1 className="mt-4 text-xl font-bold font-heading text-foreground-950">Communauté introuvable</h1>
          <p className="mt-2 text-sm text-foreground-500">Ce serveur n’existe pas ou n’est plus actif.</p>
          <Link
            to="/communautes"
            className="mt-6 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600 whitespace-nowrap"
          >
            <i className="ri-compass-3-line"></i>
            Voir toutes les communautés
          </Link>
        </div>
      );
    }

    const isPrivate = community.visibility === 'private';
    const isPaid = community.access_type === 'paid';
    const textChannels = channels.filter((c) => (c.kind || 'text') !== 'voice');
    const voiceChannels = channels.filter((c) => c.kind === 'voice');

    return (
      <div className="max-w-5xl mx-auto px-4 md:px-6 pb-16">
        {/* Couverture */}
        <div className="relative w-full h-44 md:h-60 rounded-xl overflow-hidden bg-background-200 mt-4">
          <img
            src={community.cover || FALLBACK_COVER}
            alt={community.name}
            title={`${community.name} — communauté Zifek`}
            className="w-full h-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent"></div>
          <div className="absolute bottom-3 left-4 right-4 flex items-end gap-3">
            <div className="w-14 h-14 rounded-xl bg-background-50/95 flex items-center justify-center text-xl font-bold font-heading text-foreground-900 flex-shrink-0 overflow-hidden">
              {community.icon ? (
                <img src={community.icon} alt="" className="w-full h-full object-cover" />
              ) : (
                community.name.charAt(0).toUpperCase()
              )}
            </div>
            <div className="min-w-0 pb-1">
              <h1 className="text-lg md:text-2xl font-bold font-heading text-white leading-tight truncate">
                {community.name}
              </h1>
              <p className="text-[11px] md:text-xs text-white/85 flex items-center gap-1.5 mt-0.5">
                <i className={isPrivate ? 'ri-lock-line' : 'ri-global-line'}></i>
                {isPrivate ? 'Communauté privée' : 'Communauté publique'}
                <span className="opacity-60">·</span>
                <i className="ri-group-line"></i>
                {members.length} membre{members.length > 1 ? 's' : ''}
                <span className="opacity-60">·</span>
                <i className="ri-hashtag"></i>
                {channels.length} salon{channels.length > 1 ? 's' : ''}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-5 items-start">
          {/* Présentation + salons */}
          <div className="space-y-4">
            <section className="bg-background-50 border border-background-200/70 rounded-lg p-5">
              <h2 className="text-sm font-bold font-heading text-foreground-950 mb-2 flex items-center gap-2">
                <i className="ri-information-line text-primary-600"></i>
                À propos
              </h2>
              <p className="text-sm text-foreground-600 leading-relaxed whitespace-pre-wrap">
                {community.description || 'Un espace d’échange autour d’un centre d’intérêt commun.'}
              </p>
            </section>

            <section className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
              <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-background-200/70 bg-background-100">
                <h2 className="text-sm font-bold font-heading text-foreground-950 flex items-center gap-2">
                  <i className="ri-layout-grid-line text-accent-600"></i>
                  Salons de la communauté
                </h2>
                <span className="text-[11px] text-foreground-500">Visibles avant d’entrer</span>
              </div>

              {channels.length === 0 ? (
                <p className="px-5 py-8 text-center text-sm text-foreground-400">Aucun salon pour le moment.</p>
              ) : (
                <div className="divide-y divide-background-200/70">
                  {[...textChannels, ...voiceChannels].map((channel) => {
                    const meta = channelMeta(channel.kind);
                    return (
                      <div key={channel.id} className="flex items-center gap-3 px-5 py-3">
                        <span
                          className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                            channel.kind === 'voice'
                              ? 'bg-secondary-100 text-secondary-800'
                              : channel.kind === 'announcement'
                                ? 'bg-accent-100 text-accent-800'
                                : 'bg-primary-100 text-primary-700'
                          }`}
                        >
                          <i className={`${meta.icon} text-sm`}></i>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-foreground-900 truncate">#{channel.name}</p>
                          <p className="text-[11px] text-foreground-500">{meta.label}</p>
                        </div>
                        <i className="ri-lock-2-line text-foreground-300 text-sm" title="Accessible aux membres"></i>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Carte d'adhésion */}
          <aside className="space-y-4 lg:sticky lg:top-24">
            <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                  isPaid ? 'bg-accent-100 text-accent-900' : 'bg-accent-500 text-background-50'
                }`}
              >
                <i className={isPaid ? 'ri-coin-line' : 'ri-check-line'}></i>
                {isPaid
                  ? `${Number(community.price || 0).toLocaleString('fr-FR')} ${community.currency || ''}`
                  : 'Accès gratuit'}
              </span>

              <p className="mt-3 text-xs text-foreground-500 leading-relaxed">
                {isPrivate
                  ? 'Communauté privée : votre demande d’adhésion sera examinée par le propriétaire avant de rejoindre les salons.'
                  : 'Communauté publique : vous pouvez entrer immédiatement et participer aux salons.'}
              </p>

              <Link
                to={`/community/${community.slug || community.id}`}
                className="mt-4 w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-primary-500 text-background-50 text-sm font-bold no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
              >
                <i className={isPrivate ? 'ri-mail-send-line' : 'ri-login-circle-line'}></i>
                {isPrivate ? 'Demander à intégrer' : 'Rejoindre la communauté'}
              </Link>

              <Link
                to="/communautes"
                className="mt-2 w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold no-underline hover:bg-background-200/70 transition-colors whitespace-nowrap"
              >
                <i className="ri-arrow-left-line"></i>
                Annuaire des communautés
              </Link>
            </div>

            <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-foreground-500 mb-3">
                Membres ({members.length})
              </h2>
              {members.length === 0 ? (
                <p className="text-xs text-foreground-400">Soyez le premier à rejoindre.</p>
              ) : (
                <ul className="space-y-2">
                  {members.slice(0, 8).map((member) => (
                    <li key={member.id} className="flex items-center gap-2">
                      <span className="w-7 h-7 rounded-full overflow-hidden bg-background-200 flex-shrink-0">
                        <img src={avatarOr(member.user_image)} alt="" className="w-full h-full object-cover" />
                      </span>
                      <span className="text-xs text-foreground-700 truncate flex-1">
                        {member.user_name || 'Membre'}
                      </span>
                      {member.role === 'owner' && (
                        <i className="ri-vip-crown-line text-[11px] text-accent-500" title="Propriétaire"></i>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      </div>
    );
  })();

  return (
    <div className="min-h-screen bg-background-50">
      <Navbar forceScrolled />
      <div className="pt-16 md:pt-20">{body}</div>
      <Footer />
    </div>
  );
}