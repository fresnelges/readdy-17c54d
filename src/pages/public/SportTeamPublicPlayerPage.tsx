import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useTenant } from '@/hooks/useTenant';
import { ACTION_TYPES, actionMeta, playerStatusMeta, updatePlayer, type PlayerAction, type Sport, type SportTeam, type TeamPlayer, type TeamPosition } from '@/lib/sportTeam';
import {
  getPublicPlayer,
  getPublicSport,
  getPublicTeam,
  listPlayerActionsPublic,
  listPlayerMedia,
  listPublicPositions,
  teamPublicPath,
  type PlayerMedia,
} from '@/lib/sportTeamPublic';
import PlayerMediaManager from '@/pages/sportteam/components/PlayerMediaManager';

// ─────────────────────────────────────────────────────────────
// SITE PUBLIC — /sportteam/joueur/:playerId
// Fiche complète : poste, numéro, statistiques, photos et vidéos.
// Le joueur connecté avec l'e-mail de sa fiche (ou le commerce) peut
// ajouter ses propres photos et vidéos.
// ─────────────────────────────────────────────────────────────

export default function SportTeamPublicPlayerPage() {
  const { playerId } = useParams();
  const idPlayer = Number(playerId || 0);
  const { user } = useAuth();
  const { tenant } = useTenant();

  const [player, setPlayer] = useState<TeamPlayer | null>(null);
  const [team, setTeam] = useState<SportTeam | null>(null);
  const [sport, setSport] = useState<Sport | null>(null);
  const [positions, setPositions] = useState<TeamPosition[]>([]);
  const [actions, setActions] = useState<PlayerAction[]>([]);
  const [media, setMedia] = useState<PlayerMedia[]>([]);
  const [loading, setLoading] = useState(true);

  const loadMedia = useCallback(async () => {
    if (!idPlayer) return;
    setMedia(await listPlayerMedia(idPlayer));
  }, [idPlayer]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (!idPlayer) {
        setLoading(false);
        return;
      }
      setLoading(true);
      const playerRow = await getPublicPlayer(idPlayer);
      if (cancelled) return;
      setPlayer(playerRow);
      if (playerRow) {
        const [teamRow, actionList, mediaList, positionList] = await Promise.all([
          getPublicTeam(Number(playerRow.team_id)),
          listPlayerActionsPublic(idPlayer),
          listPlayerMedia(idPlayer),
          listPublicPositions(Number(playerRow.team_id)),
        ]);
        if (cancelled) return;
        setTeam(teamRow);
        setActions(actionList);
        setMedia(mediaList);
        setPositions(positionList);
        if (teamRow) setSport(await getPublicSport(Number(teamRow.sport_id)));
      }
      setLoading(false);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [idPlayer]);

  const isOwner = !!user && !!tenant && Number(user.id) === Number(tenant.id);
  const isSelf =
    !!user?.email && !!player?.email && user.email.toLowerCase().trim() === player.email.toLowerCase().trim();
  const canEdit = isOwner || isSelf;

  const positionName = positions.find((p) => p.id === Number(player?.position_id))?.name || 'Poste non défini';
  const statusMeta = playerStatusMeta(player?.status);

  const summary = useMemo(() => {
    return ACTION_TYPES.map((type) => ({
      ...type,
      count: actions.filter((a) => a.action_type === type.value).length,
    })).filter((item) => item.count > 0);
  }, [actions]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background-50 flex items-center justify-center">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  if (!player) {
    return (
      <div className="min-h-screen bg-background-50 flex flex-col items-center justify-center px-6 text-center">
        <i className="ri-user-unfollow-line text-3xl text-foreground-300 mb-3"></i>
        <p className="text-sm text-foreground-600">Ce joueur n&apos;existe pas ou sa fiche n&apos;est plus publiée.</p>
        <Link to="/sportteam" className="inline-flex items-center gap-1 mt-4 text-xs font-semibold text-primary-700 no-underline">
          <i className="ri-arrow-left-line"></i>Retour aux équipes
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background-50">
      <section className="bg-background-100/60 border-b border-background-200/70">
        <div className="w-full px-4 md:px-6 max-w-5xl mx-auto py-6 md:py-8">
          <Link to="/sportteam" className="inline-flex items-center gap-1 text-[11px] text-foreground-500 hover:text-foreground-900 no-underline mb-4">
            <i className="ri-arrow-left-line"></i>Toutes les équipes
          </Link>

          <div className="flex flex-col sm:flex-row gap-5">
            <div className="w-28 h-28 md:w-36 md:h-36 rounded-lg overflow-hidden bg-background-50 border border-background-200/70 flex-shrink-0">
              {player.photo_url ? (
                <img src={player.photo_url} alt={player.full_name} className="w-full h-full object-cover object-top" />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-primary-100 text-primary-700 text-3xl font-bold">
                  {player.full_name.charAt(0).toUpperCase()}
                </div>
              )}
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <h1 className="text-2xl md:text-3xl font-bold font-heading text-foreground-950">{player.full_name}</h1>
                {player.jersey_number != null && (
                  <span className="px-2.5 py-1 rounded-full bg-foreground-950 text-background-50 text-[11px] font-bold">
                    N° {player.jersey_number}
                  </span>
                )}
                {player.is_captain && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-500 text-background-50 text-[10px] font-bold">
                    <i className="ri-shield-star-line"></i>Capitaine
                  </span>
                )}
                <span className={`px-2.5 py-1 rounded-full text-[10px] font-semibold ${statusMeta.className}`}>
                  {statusMeta.label}
                </span>
              </div>

              <p className="text-sm text-foreground-600">
                {[positionName, team?.name, sport?.title].filter(Boolean).join(' · ')}
              </p>

              {team && (
                <Link
                  to={teamPublicPath(team.id)}
                  className="inline-flex items-center gap-1 mt-2 text-[11px] font-semibold text-primary-700 hover:text-primary-800 no-underline"
                >
                  <i className="ri-team-line"></i>Voir l&apos;équipe {team.name}
                </Link>
              )}

              {player.bio && (
                <p className="text-xs text-foreground-600 mt-3 max-w-2xl whitespace-pre-line">{player.bio}</p>
              )}

              {summary.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-4">
                  {summary.map((item) => (
                    <span key={item.value} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold">
                      <i className={item.icon}></i>{item.label} · {item.count}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {isSelf && !isOwner && (
            <div className="mt-4 px-3 py-2 rounded-md bg-accent-100 text-accent-900 text-[11px] flex items-center gap-2">
              <i className="ri-user-star-line"></i>
              Vous consultez votre fiche joueur : vous pouvez y ajouter vos photos et vidéos.
            </div>
          )}
        </div>
      </section>

      <section className="py-8">
        <div className="w-full px-4 md:px-6 max-w-5xl mx-auto space-y-5">
          <PlayerMediaManager
            ownerId={Number(player.owner_id)}
            teamId={Number(player.team_id)}
            playerId={player.id}
            media={media}
            canEdit={canEdit}
            onChanged={() => void loadMedia()}
            onSetPhoto={
              canEdit
                ? (url) => {
                    void updatePlayer(Number(player.owner_id), player.id, { photo_url: url })
                      .then(() => setPlayer((prev) => (prev ? { ...prev, photo_url: url } : prev)))
                      .catch(() => undefined);
                  }
                : undefined
            }
          />

          <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-background-200/70 flex items-center justify-between">
              <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-history-line text-primary-500"></i>Parcours & actions
              </h2>
              <span className="text-[10px] text-foreground-500">{actions.length} entrée(s)</span>
            </div>
            {actions.length === 0 ? (
              <p className="px-4 py-10 text-center text-[11px] text-foreground-500">
                Aucune action enregistrée pour ce joueur.
              </p>
            ) : (
              <ul className="divide-y divide-background-200/70">
                {actions.map((action) => {
                  const meta = actionMeta(action.action_type);
                  return (
                    <li key={action.id} className="flex items-start gap-2.5 px-4 py-2.5">
                      <span className="w-7 h-7 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center flex-shrink-0">
                        <i className={`${meta.icon} text-xs`}></i>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-semibold text-foreground-900">
                          {meta.label}
                          {action.minute != null ? ` · ${action.minute}'` : ''}
                        </p>
                        <p className="text-[10px] text-foreground-500 truncate">
                          {[action.match_label, action.match_date, action.notes].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}