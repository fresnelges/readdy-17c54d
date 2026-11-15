import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Sport, SportTeam, TeamPlayer, TeamPosition } from '@/lib/sportTeam';
import {
  getPublicSport,
  getPublicTeam,
  listPublicPositions,
  listTeamPlayersPublic,
  playerPublicPath,
} from '@/lib/sportTeamPublic';

// ─────────────────────────────────────────────────────────────
// SITE PUBLIC — /sportteam/equipe/:teamId
// Effectif complet d'une équipe, groupé par poste.
// ─────────────────────────────────────────────────────────────

export default function SportTeamPublicTeamPage() {
  const { teamId } = useParams();
  const idTeam = Number(teamId || 0);

  const [team, setTeam] = useState<SportTeam | null>(null);
  const [sport, setSport] = useState<Sport | null>(null);
  const [players, setPlayers] = useState<TeamPlayer[]>([]);
  const [positions, setPositions] = useState<TeamPosition[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!idTeam) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const teamRow = await getPublicTeam(idTeam);
      if (cancelled) return;
      setTeam(teamRow);
      if (teamRow) {
        const [sportRow, playerList, positionList] = await Promise.all([
          getPublicSport(Number(teamRow.sport_id)),
          listTeamPlayersPublic(idTeam),
          listPublicPositions(idTeam),
        ]);
        if (cancelled) return;
        setSport(sportRow);
        setPlayers(playerList);
        setPositions(positionList);
      }
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [idTeam]);

  const groups = positions.map((position) => ({
    position,
    players: players.filter((p) => Number(p.position_id) === position.id),
  }));
  const withoutPosition = players.filter((p) => !p.position_id);

  return (
    <div className="min-h-screen bg-background-50">
      <section className="relative h-48 md:h-64 bg-background-100 overflow-hidden">
        <img
          src={
            sport?.image_url ||
            'https://readdy.ai/api/search-image?query=abstract%20sport%20field%20texture%20with%20warm%20light%20and%20soft%20shadow&width=1600&height=600&seq=sportteam-public-team-hero&orientation=landscape'
          }
          alt={team?.name || 'Équipe'}
          className="w-full h-full object-cover object-top"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/25 to-black/10"></div>
        <div className="absolute inset-0 flex items-end">
          <div className="w-full px-4 md:px-6 max-w-6xl mx-auto pb-6">
            <Link to="/sportteam" className="inline-flex items-center gap-1 text-[11px] text-background-50/85 hover:text-background-50 no-underline mb-2">
              <i className="ri-arrow-left-line"></i>Toutes les équipes
            </Link>
            <h1 className="text-2xl md:text-3xl font-bold font-heading text-background-50">
              {team?.name || 'Équipe'}
            </h1>
            <p className="text-xs md:text-sm text-background-50/85 mt-1">
              {[sport?.title, team?.category, team?.season, team?.coach ? `Entraîneur : ${team.coach}` : '']
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
        </div>
      </section>

      <section className="py-10">
        <div className="w-full px-4 md:px-6 max-w-6xl mx-auto">
          {loading ? (
            <div className="flex items-center justify-center py-20">
              <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
            </div>
          ) : !team ? (
            <div className="text-center py-20">
              <i className="ri-error-warning-line text-3xl text-foreground-300 mb-3"></i>
              <p className="text-sm text-foreground-600">Cette équipe n&apos;existe pas ou n&apos;est plus publiée.</p>
              <Link to="/sportteam" className="inline-flex items-center gap-1 mt-4 text-xs font-semibold text-primary-700 no-underline">
                <i className="ri-arrow-left-line"></i>Retour aux équipes
              </Link>
            </div>
          ) : (
            <div className="space-y-8">
              {team.description && (
                <p className="text-sm text-foreground-600 max-w-3xl">{team.description}</p>
              )}

              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-100 text-primary-700 text-xs font-semibold">
                  <i className="ri-user-3-line"></i>{players.length} joueur(s)
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-secondary-100 text-secondary-900 text-xs font-semibold">
                  <i className="ri-price-tag-3-line"></i>{positions.length} poste(s)
                </span>
              </div>

              {groups.map((group) => (
                <div key={group.position.id}>
                  <h2 className="text-sm font-bold font-heading text-foreground-950 mb-3 flex items-center gap-2">
                    <span className="w-1.5 h-4 rounded-full bg-primary-500 inline-block"></span>
                    {group.position.name}
                    <span className="text-[10px] font-medium text-foreground-500">{group.players.length}</span>
                  </h2>
                  {group.players.length === 0 ? (
                    <p className="text-xs text-foreground-400 mb-2">Aucun joueur à ce poste.</p>
                  ) : (
                    <PlayerGrid players={group.players} />
                  )}
                </div>
              ))}

              {withoutPosition.length > 0 && (
                <div>
                  <h2 className="text-sm font-bold font-heading text-foreground-950 mb-3 flex items-center gap-2">
                    <span className="w-1.5 h-4 rounded-full bg-secondary-500 inline-block"></span>
                    Sans poste défini
                  </h2>
                  <PlayerGrid players={withoutPosition} />
                </div>
              )}

              {positions.length === 0 && players.length === 0 && (
                <p className="text-sm text-foreground-500 text-center py-14">
                  L&apos;effectif de cette équipe n&apos;est pas encore publié.
                </p>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function PlayerGrid({ players }: { players: TeamPlayer[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {players.map((player) => (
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
            <p className="text-[10px] text-foreground-500 truncate">
              {player.status === 'blesse' ? 'Blessé' : player.status === 'suspendu' ? 'Suspendu' : player.is_captain ? 'Capitaine' : 'Actif'}
            </p>
          </div>
        </Link>
      ))}
    </div>
  );
}