import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import { resolveStoreName } from '@/lib/display';
import type { Sport, SportTeam, TeamPlayer, TeamPosition } from '@/lib/sportTeam';
import {
  listPublicPlayers,
  listPublicPositions,
  listPublicSports,
  listPublicTeams,
  playerPublicPath,
  teamPublicPath,
} from '@/lib/sportTeamPublic';

// ─────────────────────────────────────────────────────────────
// SITE PUBLIC — /sportteam
// Toutes les équipes du commerce et leurs effectifs.
// Chaque joueur mène à sa fiche détaillée.
// ─────────────────────────────────────────────────────────────

export default function SportTeamPublicPage() {
  const { tenant, theme } = useTenant();
  const storeName = resolveStoreName(tenant, theme);
  const ownerId = Number(tenant?.id || 0);

  const [sports, setSports] = useState<Sport[]>([]);
  const [teams, setTeams] = useState<SportTeam[]>([]);
  const [players, setPlayers] = useState<TeamPlayer[]>([]);
  const [positions, setPositions] = useState<TeamPosition[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTeam, setActiveTeam] = useState<number | 'all'>('all');

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!ownerId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError('');
      try {
        const [sportList, teamList, playerList] = await Promise.all([
          listPublicSports(ownerId),
          listPublicTeams(ownerId),
          listPublicPlayers(ownerId),
        ]);
        const positionGroups = await Promise.all(teamList.map((team) => listPublicPositions(team.id)));
        if (cancelled) return;
        setSports(sportList);
        setTeams(teamList);
        setPlayers(playerList);
        setPositions(positionGroups.flat());
      } catch (err: unknown) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Chargement impossible.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [ownerId]);

  const positionName = (id: number | null | undefined) =>
    positions.find((p) => p.id === Number(id))?.name || 'Poste non défini';

  const visibleTeams = useMemo(
    () => (activeTeam === 'all' ? teams : teams.filter((t) => t.id === activeTeam)),
    [teams, activeTeam],
  );

  const playersByTeam = useMemo(() => {
    const map = new Map<number, TeamPlayer[]>();
    players.forEach((player) => {
      const list = map.get(Number(player.team_id)) || [];
      list.push(player);
      map.set(Number(player.team_id), list);
    });
    return map;
  }, [players]);

  const sportOfTeam = (team: SportTeam) => sports.find((s) => s.id === Number(team.sport_id)) || null;

  return (
    <div className="min-h-screen bg-background-50">
      <section className="relative py-14 md:py-20 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-background-100/60 to-transparent"></div>
        <div className="relative w-full px-4 md:px-6 max-w-6xl mx-auto">
          <p className="text-[11px] uppercase tracking-[0.2em] font-semibold text-primary-600 mb-3">
            {storeName || 'Sport Team'}
          </p>
          <h1 className="text-3xl md:text-4xl font-bold font-heading text-foreground-950 mb-3">
            Nos équipes
          </h1>
          <p className="text-sm md:text-base text-foreground-600 max-w-2xl">
            Découvrez les équipes, les effectifs, les postes de chaque joueur et leurs photos.
            Cliquez sur un joueur pour ouvrir sa fiche complète.
          </p>
          <div className="flex flex-wrap items-center gap-2 mt-5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-100 text-primary-700 text-xs font-semibold">
              <i className="ri-team-line"></i>{teams.length} équipe(s)
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent-100 text-accent-900 text-xs font-semibold">
              <i className="ri-user-3-line"></i>{players.length} joueur(s)
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-secondary-100 text-secondary-900 text-xs font-semibold">
              <i className="ri-basketball-line"></i>{sports.length} discipline(s)
            </span>
          </div>
        </div>
      </section>

      <section className="pb-14">
        <div className="w-full px-4 md:px-6 max-w-6xl mx-auto">
          {loading ? (
            <div className="flex items-center justify-center py-24">
              <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center py-20 text-center">
              <i className="ri-error-warning-line text-3xl text-red-400 mb-3"></i>
              <p className="text-sm text-foreground-600">{error}</p>
            </div>
          ) : teams.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-20 text-center bg-background-100/60 border border-background-200/70 rounded-lg">
              <span className="w-14 h-14 rounded-full bg-background-50 flex items-center justify-center mb-3">
                <i className="ri-basketball-line text-2xl text-foreground-400"></i>
              </span>
              <p className="text-sm font-semibold text-foreground-800">Aucune équipe publiée</p>
              <p className="text-xs text-foreground-500 mt-1 max-w-sm">
                Les équipes apparaîtront ici dès qu&apos;elles seront créées depuis l&apos;application SPORT TEAM.
              </p>
            </div>
          ) : (
            <>
              {teams.length > 1 && (
                <div className="flex flex-wrap gap-2 mb-6">
                  <button
                    type="button"
                    onClick={() => setActiveTeam('all')}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      activeTeam === 'all'
                        ? 'bg-primary-500 text-background-50'
                        : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                    }`}
                  >
                    Toutes les équipes
                  </button>
                  {teams.map((team) => (
                    <button
                      key={team.id}
                      type="button"
                      onClick={() => setActiveTeam(team.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                        activeTeam === team.id
                          ? 'bg-primary-500 text-background-50'
                          : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
                      }`}
                    >
                      {team.name}
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-8">
                {visibleTeams.map((team) => {
                  const sport = sportOfTeam(team);
                  const roster = playersByTeam.get(team.id) || [];
                  return (
                    <article key={team.id} className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
                      <div className="relative h-28 md:h-32 bg-background-100">
                        <img
                          src={
                            sport?.image_url ||
                            'https://readdy.ai/api/search-image?query=abstract%20sport%20stadium%20texture%20warm%20light%20minimal%20gradient&width=1200&height=320&seq=sportteam-public-team&orientation=landscape'
                          }
                          alt={team.name}
                          className="w-full h-full object-cover object-top"
                        />
                        <div className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/25 to-transparent"></div>
                        <div className="absolute inset-0 flex flex-col justify-end p-4 md:p-5">
                          <p className="text-[10px] uppercase tracking-widest text-background-50/80 font-semibold">
                            {[sport?.title, team.category, team.season].filter(Boolean).join(' · ') || 'Équipe'}
                          </p>
                          <h2 className="text-lg md:text-xl font-bold font-heading text-background-50 truncate">{team.name}</h2>
                          {team.coach && (
                            <p className="text-[11px] text-background-50/80 truncate">Entraîneur : {team.coach}</p>
                          )}
                        </div>
                        <Link
                          to={teamPublicPath(team.id)}
                          className="absolute top-3 right-3 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-background-50/90 text-foreground-800 text-[11px] font-semibold no-underline hover:bg-background-50 transition-colors whitespace-nowrap"
                        >
                          <i className="ri-team-line"></i>Voir l&apos;équipe
                        </Link>
                      </div>

                      <div className="p-4 md:p-5">
                        {team.description && (
                          <p className="text-xs text-foreground-600 mb-4 line-clamp-2">{team.description}</p>
                        )}

                        {roster.length === 0 ? (
                          <p className="text-xs text-foreground-500 py-6 text-center">
                            L&apos;effectif de cette équipe n&apos;est pas encore publié.
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                            {roster.map((player) => (
                              <Link
                                key={player.id}
                                to={playerPublicPath(player.id)}
                                className="group block rounded-lg border border-background-200/70 overflow-hidden bg-background-50 hover:border-primary-300 transition-colors no-underline"
                              >
                                <div className="relative aspect-[4/3] bg-background-100 overflow-hidden">
                                  {player.photo_url ? (
                                    <img
                                      src={player.photo_url}
                                      alt={player.full_name}
                                      className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
                                    />
                                  ) : (
                                    <div className="w-full h-full flex items-center justify-center bg-primary-100/60">
                                      <span className="text-xl font-bold text-primary-700">
                                        {player.full_name.charAt(0).toUpperCase()}
                                      </span>
                                    </div>
                                  )}
                                  {player.jersey_number != null && (
                                    <span className="absolute top-1.5 left-1.5 min-w-6 h-6 px-1.5 rounded-full bg-background-50/90 text-[10px] font-bold text-foreground-900 flex items-center justify-center">
                                      {player.jersey_number}
                                    </span>
                                  )}
                                  {player.is_captain && (
                                    <span className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-accent-500 text-background-50 flex items-center justify-center" title="Capitaine">
                                      <i className="ri-shield-star-line text-[11px]"></i>
                                    </span>
                                  )}
                                </div>
                                <div className="p-2.5">
                                  <p className="text-[11px] font-semibold text-foreground-900 truncate">{player.full_name}</p>
                                  <p className="text-[10px] text-primary-700 truncate">{positionName(player.position_id)}</p>
                                </div>
                              </Link>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}