import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MEMBERS,
  getCommunityById,
  joinCommunity,
  listChannels,
  listSearchableCommunities,
  removeMember,
  type Community,
  type CommunityChannel,
  type CommunityDirectoryItem,
} from '@/lib/community';
import { supabase } from '@/lib/supabase';
import type { ZifekUser } from '@/hooks/useAuth';

// ─────────────────────────────────────────────────────────────
// Communautés — recherche et demande d'adhésion depuis le compte.
// L'utilisateur cherche une communauté, envoie sa demande, puis suit
// son statut (en attente, approuvée) et peut la retirer.
// ─────────────────────────────────────────────────────────────

interface MembershipRow {
  id: number;
  community_id: number;
  status: string;
  role: string;
  created_at: string | null;
}

interface Props {
  user: ZifekUser;
}

export default function CommunitySearchTab({ user }: Props) {
  const [directory, setDirectory] = useState<CommunityDirectoryItem[]>([]);
  const [memberships, setMemberships] = useState<Record<number, MembershipRow>>({});
  const [myCommunities, setMyCommunities] = useState<Record<number, Community>>({});
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  // Fiche détaillée d'une communauté : elle s'ouvre ICI, dans l'espace
  // personnel, pour ne jamais renvoyer l'utilisateur vers le site public.
  const [detail, setDetail] = useState<{ community: Community; memberCount: number; channelCount: number } | null>(null);
  const [detailChannels, setDetailChannels] = useState<CommunityChannel[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [list, memberRows] = await Promise.all([
        listSearchableCommunities(60),
        supabase
          .from(MEMBERS)
          .select('id, community_id, status, role, created_at')
          .eq('user_id', user.id),
      ]);

      setDirectory(list);

      const rows = ((memberRows.data || []) as MembershipRow[]);
      const map: Record<number, MembershipRow> = {};
      rows.forEach((row) => {
        map[Number(row.community_id)] = row;
      });
      setMemberships(map);

      // Communautés déjà rejointes (y compris privées) pour l'affichage.
      const missing = rows
        .map((row) => Number(row.community_id))
        .filter((id) => !list.some((item) => item.community.id === id));
      if (missing.length > 0) {
        const loaded = await Promise.all(missing.slice(0, 20).map((id) => getCommunityById(id).catch(() => null)));
        const found: Record<number, Community> = {};
        loaded.forEach((community) => {
          if (community) found[community.id] = community;
        });
        setMyCommunities(found);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les communautés.');
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const toast = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 4500);
  };

  const join = async (community: Community) => {
    setBusyId(community.id);
    try {
      const result = await joinCommunity(community, {
        id: user.id,
        name: user.name,
        email: user.email,
        image: user.image,
      });
      toast(
        result === 'requested'
          ? `Demande envoyée à « ${community.name} ». Vous serez prévenu dès qu'elle est acceptée.`
          : `Vous avez rejoint « ${community.name} ».`,
      );
      await load();
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Demande impossible.');
    } finally {
      setBusyId(null);
    }
  };

  const leave = async (communityId: number, name: string) => {
    const membership = memberships[communityId];
    if (!membership) return;
    setBusyId(communityId);
    try {
      await removeMember(membership.id);
      toast(`Vous avez quitté « ${name} ».`);
      await load();
    } catch {
      toast('Action impossible pour le moment.');
    } finally {
      setBusyId(null);
    }
  };

  const openDetail = async (community: Community, memberCount = 0, channelCount = 0) => {
    setDetail({ community, memberCount, channelCount });
    setDetailChannels([]);
    setDetailLoading(true);
    try {
      setDetailChannels(await listChannels(community.id));
    } catch {
      setDetailChannels([]);
    } finally {
      setDetailLoading(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return directory;
    return directory.filter(({ community }) =>
      `${community.name} ${community.description || ''}`.toLowerCase().includes(q),
    );
  }, [directory, search]);

  const pendingCount = Object.values(memberships).filter((row) => row.status === 'pending').length;
  const joinedCount = Object.values(memberships).filter((row) => row.status === 'approved').length;

  const statusBadge = (communityId: number) => {
    const row = memberships[communityId];
    if (!row) return null;
    if (row.status === 'approved') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-accent-100 text-accent-800 text-[10px] font-bold whitespace-nowrap">
          Membre
        </span>
      );
    }
    if (row.status === 'pending') {
      return (
        <span className="px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-bold whitespace-nowrap">
          En attente
        </span>
      );
    }
    return null;
  };

  return (
    <div className="max-w-5xl mx-auto">
      <div className="mb-5">
        <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">Communautés</h2>
        <p className="text-xs text-foreground-500 mt-1">
          Rejoignez une communauté pour discuter, suivre les annonces et participer aux échanges.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2 mb-5">
        {[
          { label: 'Communautés', value: directory.length, icon: 'ri-group-line' },
          { label: 'Mes adhésions', value: joinedCount, icon: 'ri-checkbox-circle-line' },
          { label: 'En attente', value: pendingCount, icon: 'ri-time-line' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-background-200/60 bg-background-50 min-w-0"
          >
            <span className="w-7 h-7 rounded-md bg-secondary-100 text-secondary-900 flex items-center justify-center flex-shrink-0">
              <i className={`${stat.icon} text-xs`}></i>
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-foreground-900 leading-none">{stat.value}</span>
              <span className="block text-[10px] text-foreground-500 mt-0.5 truncate">{stat.label}</span>
            </span>
          </div>
        ))}
      </div>

      {notice && (
        <div className="mb-4 flex items-start gap-2 px-4 py-2.5 rounded-lg bg-secondary-100 text-secondary-900 text-xs">
          <i className="ri-information-line mt-0.5"></i>
          <span className="flex-1">{notice}</span>
          <button onClick={() => setNotice('')} className="cursor-pointer" aria-label="Fermer">
            <i className="ri-close-line"></i>
          </button>
        </div>
      )}

      <div className="relative max-w-md mb-5">
        <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Rechercher une communauté par nom…"
          className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 box-border"
        />
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => void load()} className="underline font-semibold cursor-pointer whitespace-nowrap">
            Réessayer
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <i className="ri-loader-4-line animate-spin text-xl text-foreground-400"></i>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center text-center py-14 bg-background-50 border border-dashed border-background-300/70 rounded-xl px-6">
          <div className="w-12 h-12 rounded-xl bg-background-100 flex items-center justify-center mb-3">
            <i className="ri-group-line text-lg text-foreground-400"></i>
          </div>
          <p className="text-sm font-semibold text-foreground-800">
            {search ? 'Aucune communauté trouvée' : 'Aucune communauté publique pour le moment'}
          </p>
          <p className="text-xs text-foreground-500 mt-1 max-w-sm">
            {search
              ? 'Essayez un autre nom, ou parcourez l’annuaire complet des communautés.'
              : 'Les communautés publiques apparaîtront ici dès leur création.'}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600"
          >
            <i className="ri-refresh-line"></i>Actualiser la liste
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {filtered.map(({ community, memberCount, channelCount }) => {
            const membership = memberships[community.id];
            return (
              <div
                key={community.id}
                className="flex flex-col rounded-xl border border-background-200/70 bg-background-50 overflow-hidden"
              >
                <div className="h-20 bg-background-100 overflow-hidden">
                  {community.cover ? (
                    <img src={community.cover} alt={community.name} className="w-full h-full object-cover object-top" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <i className="ri-group-line text-xl text-foreground-300"></i>
                    </div>
                  )}
                </div>
                <div className="p-3 flex flex-col flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground-900 line-clamp-1">
                      {community.name}
                      {community.visibility === 'private' && (
                        <i className="ri-lock-line text-[10px] text-foreground-400 ml-1" title="Communauté privée"></i>
                      )}
                    </h3>
                    {statusBadge(community.id)}
                  </div>
                  <p className="text-[11px] text-foreground-500 mt-1 line-clamp-2 flex-1">
                    {community.description || 'Communauté Zifek'}
                  </p>
                  <p className="text-[10px] text-foreground-400 mt-2">
                    <i className="ri-user-3-line mr-1"></i>
                    {memberCount} membre{memberCount > 1 ? 's' : ''}
                    <i className="ri-chat-3-line mx-1.5"></i>
                    {channelCount} salon{channelCount > 1 ? 's' : ''}
                    {community.access_type === 'paid' && (
                      <span className="ml-1.5 text-accent-700 font-semibold">
                        {Number(community.price || 0)} {community.currency || 'MAD'}
                      </span>
                    )}
                  </p>

                  <div className="mt-2.5 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void openDetail(community, memberCount, channelCount)}
                      className="flex-1 text-center py-2 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70"
                    >
                      <i className="ri-eye-line mr-1"></i>Voir
                    </button>
                    {membership ? (
                      <button
                        type="button"
                        onClick={() => void leave(community.id, community.name)}
                        disabled={busyId === community.id}
                        className="px-3 py-2 rounded-full bg-background-100 text-red-500 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-red-50 disabled:opacity-50"
                      >
                        {membership.status === 'pending' ? 'Annuler' : 'Quitter'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void join(community)}
                        disabled={busyId === community.id}
                        className="px-3 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-60"
                      >
                        {busyId === community.id ? (
                          <i className="ri-loader-4-line animate-spin"></i>
                        ) : (
                          <>
                            <i className="ri-user-add-line mr-1"></i>
                            {community.visibility === 'private' ? 'Demander' : 'Rejoindre'}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {Object.keys(myCommunities).length > 0 && (
        <div className="mt-6">
          <h3 className="text-sm font-bold font-heading text-foreground-950 mb-2">Mes communautés privées</h3>
          <div className="flex flex-wrap gap-2">
            {Object.values(myCommunities).map((community) => (
              <button
                key={community.id}
                type="button"
                onClick={() => void openDetail(community)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-background-50 border border-background-200/70 text-xs font-medium text-foreground-700 whitespace-nowrap cursor-pointer hover:bg-background-100"
              >
                <i className="ri-lock-line text-[11px]"></i>
                {community.name}
              </button>
            ))}
          </div>
        </div>
      )}
      {detail && (
        <div className="fixed inset-0 z-[75] flex items-end justify-center p-0 sm:items-center sm:p-4">
          <div className="absolute inset-0 bg-foreground-950/50" onClick={() => setDetail(null)} aria-hidden="true" />
          <div className="relative max-h-[90vh] w-full overflow-y-auto rounded-t-2xl bg-background-50 sm:max-w-2xl sm:rounded-2xl">
            <div className="relative h-32 bg-background-100 overflow-hidden">
              {detail.community.cover ? (
                <img src={detail.community.cover} alt={detail.community.name} className="h-full w-full object-cover object-top" />
              ) : (
                <div className="flex h-full w-full items-center justify-center">
                  <i className="ri-group-line text-2xl text-foreground-300"></i>
                </div>
              )}
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="absolute right-2.5 top-2.5 flex h-8 w-8 items-center justify-center rounded-full bg-background-50/90 text-foreground-700 cursor-pointer hover:text-foreground-950"
                title="Fermer"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>

            <div className="p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold font-heading text-foreground-950">{detail.community.name}</h3>
                {detail.community.visibility === 'private' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-secondary-100 px-2 py-0.5 text-[10px] font-semibold text-secondary-900">
                    <i className="ri-lock-line"></i>Privée
                  </span>
                )}
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-100 px-2 py-0.5 text-[10px] font-semibold text-accent-900">
                  <i className="ri-coin-line"></i>
                  {detail.community.access_type === 'paid'
                    ? `${Number(detail.community.price || 0).toLocaleString('fr-FR')} ${detail.community.currency || ''}`
                    : 'Gratuit'}
                </span>
                {statusBadge(detail.community.id)}
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-foreground-600 whitespace-pre-wrap">
                {detail.community.description || 'Un espace d’échange autour d’un centre d’intérêt commun.'}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-foreground-500">
                <span className="inline-flex items-center gap-1">
                  <i className="ri-user-3-line"></i>
                  {detail.memberCount} membre{detail.memberCount > 1 ? 's' : ''}
                </span>
                <span className="inline-flex items-center gap-1">
                  <i className="ri-chat-3-line"></i>
                  {detail.channelCount || detailChannels.length} salon{(detail.channelCount || detailChannels.length) > 1 ? 's' : ''}
                </span>
              </div>

              <h4 className="mt-4 mb-2 text-[10px] font-semibold uppercase tracking-wider text-foreground-400">
                Salons de la communauté
              </h4>
              <div className="rounded-lg border border-background-200/60 divide-y divide-background-200/50">
                {detailLoading ? (
                  <div className="flex items-center justify-center py-6">
                    <i className="ri-loader-4-line animate-spin text-lg text-foreground-400"></i>
                  </div>
                ) : detailChannels.length === 0 ? (
                  <p className="px-3 py-4 text-[11px] text-foreground-400">Aucun salon pour le moment.</p>
                ) : (
                  detailChannels.map((channel) => (
                    <div key={channel.id} className="flex items-center gap-2 px-3 py-2">
                      <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-background-100 text-foreground-600">
                        <i
                          className={
                            channel.kind === 'voice'
                              ? 'ri-mic-line'
                              : channel.kind === 'announcement'
                                ? 'ri-megaphone-line'
                                : 'ri-hashtag'
                          }
                        ></i>
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground-800">#{channel.name}</span>
                      <span className="rounded-full bg-background-100 px-2 py-0.5 text-[9px] font-semibold text-foreground-500 whitespace-nowrap">
                        {channel.kind === 'voice' ? 'Vocal' : channel.kind === 'announcement' ? 'Annonce' : 'Texte'}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div className="mt-4 flex items-center gap-2">
                {memberships[detail.community.id] ? (
                  <button
                    type="button"
                    onClick={() => {
                      void leave(detail.community.id, detail.community.name).then(() => setDetail(null));
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-background-100 px-4 py-2.5 text-xs font-semibold text-red-600 whitespace-nowrap cursor-pointer hover:bg-red-50"
                  >
                    <i className="ri-logout-box-line"></i>
                    {memberships[detail.community.id].status === 'pending' ? 'Annuler ma demande' : 'Quitter'}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void join(detail.community)}
                    disabled={busyId === detail.community.id}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary-500 px-4 py-2.5 text-xs font-semibold text-background-50 whitespace-nowrap cursor-pointer hover:bg-primary-600 disabled:opacity-60"
                  >
                    <i className="ri-user-add-line"></i>
                    {detail.community.visibility === 'private' ? 'Demander à intégrer' : 'Rejoindre'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDetail(null)}
                  className="ml-auto rounded-full px-4 py-2.5 text-xs font-medium text-foreground-600 whitespace-nowrap cursor-pointer hover:bg-background-100"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}