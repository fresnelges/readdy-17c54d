import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import type { Sport, SportTeam, TeamPlayer, TeamPosition } from '@/lib/sportTeam';
import {
  listPublicPlayers,
  listPublicPositions,
  listPublicSports,
  listPublicTeams,
  playerPublicPath,
  teamPublicPath,
} from '@/lib/sportTeamPublic';

interface SportTeamsTagProps {
  mode?: 'teams' | 'players';
  limit?: number;
}

/**
 * Balise de thème {{sport_teams}} / {{sport_team_players}}.
 * Affiche les équipes du commerce (ou directement tous les joueurs) avec
 * un lien vers la fiche publique de chaque joueur.
 */
export default function SportTeamsTag({ mode = 'teams', limit }: SportTeamsTagProps) {
  const { tenant } = useTenant();
  const ownerId = Number(tenant?.id || 0);

  const [sports, setSports] = useState<Sport[]>([]);
  const [teams, setTeams] = useState<SportTeam[]>([]);
  const [players, setPlayers] = useState<TeamPlayer[]>([]);
  const [positions, setPositions] = useState<TeamPosition[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!ownerId) {
        setLoading(false);
        return;
      }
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
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [ownerId]);

  const max = limit && limit > 0 ? limit : undefined;

  const positionName = (id: number | null | undefined) =>
    positions.find((p) => p.id === Number(id))?.name || 'Joueur';

  const shownPlayers = useMemo(() => (max ? players.slice(0, max) : players), [players, max]);
  const shownTeams = useMemo(() => (max ? teams.slice(0, max) : teams), [teams, max]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <i className="ri-loader-4-line animate-spin text-xl text-primary-500"></i>
      </div>
    );
  }

  if (teams.length === 0 && players.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-10">
        <div className="w-12 h-12 rounded-full bg-background-100 flex items-center justify-center mb-3">
          <i className="ri-basketball-line text-xl text-foreground-400"></i>
        </div>
        <p className="text-sm text-foreground-500">Aucune équipe publiée pour le moment</p>
      </div>
    );
  }

  if (mode === 'players') {
    return (
      <div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {shownPlayers.map((player) => (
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
                    <span className="text-xl font-bold text-primary-700">{player.full_name.charAt(0).toUpperCase()}</span>
                  </div>
                )}
                {player.jersey_number != null && (
                  <span className="absolute top-1.5 left-1.5 min-w-6 h-6 px-1.5 rounded-full bg-background-50/90 text-[10px] font-bold text-foreground-900 flex items-center justify-center">
                    {player.jersey_number}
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
        <div className="mt-4">
          <Link
            to="/sportteam"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700 hover:text-primary-800 no-underline"
          >
            Voir toutes les équipes <i className="ri-arrow-right-line"></i>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {shownTeams.map((team) => {
        const sport = sports.find((s) => s.id === Number(team.sport_id));
        const roster = players.filter((p) => Number(p.team_id) === team.id);
        return (
          <article key={team.id} className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-background-200/70">
              <div className="min-w-0">
                <h3 className="text-sm font-bold font-heading text-foreground-950 truncate">{team.name}</h3>
                <p className="text-[11px] text-foreground-500 truncate">
                  {[sport?.title, team.category, team.season].filter(Boolean).join(' · ') || 'Équipe'}
                </p>
              </div>
              <Link
                to={teamPublicPath(team.id)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-primary-100 text-primary-700 text-[11px] font-semibold no-underline hover:bg-primary-200/70 transition-colors whitespace-nowrap"
              >
                <i className="ri-team-line"></i>L&apos;équipe
              </Link>
            </div>
            <div className="p-4">
              {roster.length === 0 ? (
                <p className="text-xs text-foreground-500 py-4 text-center">Effectif non publié.</p>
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
                            <span className="text-xl font-bold text-primary-700">{player.full_name.charAt(0).toUpperCase()}</span>
                          </div>
                        )}
                        {player.jersey_number != null && (
                          <span className="absolute top-1.5 left-1.5 min-w-6 h-6 px-1.5 rounded-full bg-background-50/90 text-[10px] font-bold text-foreground-900 flex items-center justify-center">
                            {player.jersey_number}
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
      <Link
        to="/sportteam"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary-700 hover:text-primary-800 no-underline"
      >
        Voir toutes les équipes <i className="ri-arrow-right-line"></i>
      </Link>
    </div>
  );
}