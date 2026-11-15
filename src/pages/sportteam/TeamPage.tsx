import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { TYPE_COMPTE_ASSOCIATION } from '@/lib/accountType';
import {
  actionMeta,
  createAction,
  createLineup,
  createPlayer,
  createPosition,
  deleteAction,
  deleteLineup,
  deletePlayer,
  deletePosition,
  getTeam,
  listLineups,
  listMemberCandidates,
  listPlayers,
  listPositions,
  listTeamActions,
  updateLineup,
  updatePlayer,
  type Lineup,
  type MemberCandidate,
  type PlayerAction,
  type SportTeam,
  type TeamPlayer,
  type TeamPosition,
} from '@/lib/sportTeam';
import { sportBasePath } from './base';
import MembersSidePanel from './components/MembersSidePanel';
import TeamPositionsPanel from './components/TeamPositionsPanel';
import TeamRosterPanel from './components/TeamRosterPanel';
import TeamLineupsPanel from './components/TeamLineupsPanel';
import PlayerDetailModal from './components/PlayerDetailModal';

// ─────────────────────────────────────────────────────────────
// SPORT TEAM — gestion d'une équipe de A à Z
// Postes → effectif (joueurs issus des membres) → compositions → actions.
// ─────────────────────────────────────────────────────────────

type Tab = 'effectif' | 'postes' | 'compositions';

export default function SportTeamTeamPage() {
  const { user } = useAuth();
  const location = useLocation();
  const { sportId, teamId } = useParams();
  const base = sportBasePath(location.pathname);
  const ownerId = Number(user?.id || 0);
  const idSport = Number(sportId || 0);
  const idTeam = Number(teamId || 0);
  const isAssociation = Number(user?.typecompte) === TYPE_COMPTE_ASSOCIATION;

  const [team, setTeam] = useState<SportTeam | null>(null);
  const [positions, setPositions] = useState<TeamPosition[]>([]);
  const [players, setPlayers] = useState<TeamPlayer[]>([]);
  const [lineups, setLineups] = useState<Lineup[]>([]);
  const [actions, setActions] = useState<PlayerAction[]>([]);
  const [members, setMembers] = useState<MemberCandidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('effectif');
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [savingLineup, setSavingLineup] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<TeamPlayer | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TeamPlayer | null>(null);
  const [positionTarget, setPositionTarget] = useState<TeamPosition | null>(null);
  const [lineupTarget, setLineupTarget] = useState<Lineup | null>(null);

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 4000);
  };

  const load = useCallback(async () => {
    if (!ownerId || !idTeam) return;
    setLoading(true);
    setError('');
    try {
      const [teamRow, positionList, playerList, lineupList, actionList, memberList] = await Promise.all([
        getTeam(idTeam, ownerId),
        listPositions(idTeam, ownerId),
        listPlayers(idTeam, ownerId),
        listLineups(idTeam, ownerId),
        listTeamActions(idTeam, ownerId),
        listMemberCandidates(ownerId, isAssociation),
      ]);
      setTeam(teamRow);
      setPositions(positionList);
      setPlayers(playerList);
      setLineups(lineupList);
      setActions(actionList);
      setMembers(memberList);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Impossible de charger l'équipe.");
    } finally {
      setLoading(false);
    }
  }, [ownerId, idTeam, isAssociation]);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(
    () => ({
      players: players.length,
      active: players.filter((p) => (p.status || 'actif') === 'actif').length,
      positions: positions.length,
      lineups: lineups.length,
      actions: actions.length,
    }),
    [players, positions, lineups, actions],
  );

  const recentActions = useMemo(() => {
    const names = new Map(players.map((p) => [p.id, p.full_name]));
    return actions.slice(0, 8).map((a) => ({ ...a, playerName: names.get(Number(a.player_id)) || 'Joueur' }));
  }, [actions, players]);

  const addPlayerFromMember = async (member: MemberCandidate) => {
    try {
      await createPlayer(ownerId, idTeam, {
        full_name: member.name,
        email: member.email,
        phone: member.phone,
        member_id: member.id,
      });
      flash(`${member.name} a été ajouté à l'effectif.`);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Le joueur n'a pas pu être ajouté.");
    }
  };

  const patchPlayer = async (playerId: number, patch: Parameters<typeof updatePlayer>[2]) => {
    try {
      await updatePlayer(ownerId, playerId, patch);
      setPlayers((prev) => prev.map((p) => (p.id === playerId ? { ...p, ...patch } as TeamPlayer : p)));
      if (selectedPlayer?.id === playerId) {
        setSelectedPlayer((prev) => (prev ? ({ ...prev, ...patch } as TeamPlayer) : prev));
      }
    } catch {
      setError('Modification impossible.');
      await load();
    }
  };

  const confirmRemove = async () => {
    if (!removeTarget) return;
    try {
      await deletePlayer(ownerId, removeTarget.id);
      setRemoveTarget(null);
      setSelectedPlayer(null);
      flash('Joueur retiré de l’équipe.');
      await load();
    } catch {
      setError('Suppression impossible.');
      setRemoveTarget(null);
    }
  };

  const confirmDeletePosition = async () => {
    if (!positionTarget) return;
    try {
      await deletePosition(ownerId, positionTarget.id);
      setPositionTarget(null);
      flash('Poste supprimé.');
      await load();
    } catch {
      setError('Suppression impossible.');
      setPositionTarget(null);
    }
  };

  const confirmDeleteLineup = async () => {
    if (!lineupTarget) return;
    try {
      await deleteLineup(ownerId, lineupTarget.id);
      setLineupTarget(null);
      flash('Composition supprimée.');
      await load();
    } catch {
      setError('Suppression impossible.');
      setLineupTarget(null);
    }
  };

  const inputWrap = 'p-4 md:p-6 max-w-7xl mx-auto';

  if (loading) {
    return (
      <div className={inputWrap}>
        <div className="flex items-center justify-center py-24">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      </div>
    );
  }

  return (
    <div className={inputWrap}>
      <div className="flex items-center gap-2 text-[11px] text-foreground-500 mb-3 flex-wrap">
        <Link to={base} className="hover:text-foreground-900 no-underline inline-flex items-center gap-1">
          <i className="ri-arrow-left-line"></i>Sports
        </Link>
        <i className="ri-arrow-right-s-line text-foreground-300"></i>
        <Link to={`${base}/${idSport}`} className="hover:text-foreground-900 no-underline">Équipes</Link>
        <i className="ri-arrow-right-s-line text-foreground-300"></i>
        <span className="font-semibold text-foreground-800 truncate">{team?.name || 'Équipe'}</span>
      </div>

      <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5 mb-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-lg md:text-xl font-bold font-heading text-foreground-950 truncate">
              {team?.name || 'Équipe'}
            </h1>
            <p className="text-xs text-foreground-500 mt-0.5 truncate">
              {[team?.category, team?.season, team?.coach ? `Entraîneur : ${team.coach}` : ''].filter(Boolean).join(' · ') || 'Gestion complète de l’équipe'}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary-100 text-primary-700 text-[10px] font-semibold whitespace-nowrap">
              <i className="ri-user-3-line"></i>{stats.players} joueur(s)
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent-100 text-accent-900 text-[10px] font-semibold whitespace-nowrap">
              <i className="ri-price-tag-3-line"></i>{stats.positions} poste(s)
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold whitespace-nowrap">
              <i className="ri-layout-masonry-line"></i>{stats.lineups} composition(s)
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1 mt-4 bg-background-100 rounded-full p-1 w-fit">
          {([
            { key: 'effectif', label: 'Effectif', icon: 'ri-user-3-line' },
            { key: 'postes', label: 'Postes', icon: 'ri-price-tag-3-line' },
            { key: 'compositions', label: 'Compositions', icon: 'ri-layout-masonry-line' },
          ] as Array<{ key: Tab; label: string; icon: string }>).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                tab === item.key ? 'bg-background-50 text-foreground-950' : 'text-foreground-500 hover:text-foreground-800'
              }`}
            >
              <i className={item.icon}></i>
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {feedback && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-accent-50 text-accent-900 text-xs font-medium flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>{feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 text-red-700 text-xs font-medium flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError('')} className="cursor-pointer" title="Fermer"><i className="ri-close-line"></i></button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4 items-start">
        <div className="min-w-0 space-y-4">
          {tab === 'effectif' && (
            <>
              <TeamRosterPanel
                players={players}
                positions={positions}
                onUpdate={patchPlayer}
                onOpen={setSelectedPlayer}
                onRemove={setRemoveTarget}
              />
              <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
                <div className="px-4 py-3 border-b border-background-200/70 flex items-center justify-between">
                  <h3 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
                    <i className="ri-history-line text-primary-500"></i>Dernières actions
                  </h3>
                  <span className="text-[10px] text-foreground-500">{stats.actions} au total</span>
                </div>
                {recentActions.length === 0 ? (
                  <p className="px-4 py-8 text-center text-[11px] text-foreground-500">
                    Ouvrez la fiche d’un joueur pour enregistrer ses buts, passes, cartons…
                  </p>
                ) : (
                  <ul className="divide-y divide-background-200/70">
                    {recentActions.map((action) => {
                      const meta = actionMeta(action.action_type);
                      return (
                        <li key={action.id} className="flex items-center gap-2 px-4 py-2">
                          <i className={`${meta.icon} text-xs text-primary-600`}></i>
                          <span className="text-[11px] font-semibold text-foreground-900 truncate flex-1">
                            {action.playerName} · {meta.label}
                          </span>
                          <span className="text-[10px] text-foreground-500 whitespace-nowrap">
                            {[action.minute != null ? `${action.minute}'` : '', action.match_label].filter(Boolean).join(' · ') || '—'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </>
          )}

          {tab === 'postes' && (
            <TeamPositionsPanel
              positions={positions}
              players={players}
              onAdd={async (name, code) => {
                await createPosition(ownerId, idTeam, { name, code });
                flash(`Poste « ${name} » créé.`);
                await load();
              }}
              onDelete={setPositionTarget}
            />
          )}

          {tab === 'compositions' && (
            <TeamLineupsPanel
              lineups={lineups}
              players={players}
              saving={savingLineup}
              onCreate={async (input) => {
                setSavingLineup(true);
                try {
                  await createLineup(ownerId, idTeam, input);
                  flash('Composition créée.');
                  await load();
                } finally {
                  setSavingLineup(false);
                }
              }}
              onUpdate={async (lineupId, input) => {
                setSavingLineup(true);
                try {
                  await updateLineup(ownerId, lineupId, input);
                  flash('Composition mise à jour.');
                  await load();
                } finally {
                  setSavingLineup(false);
                }
              }}
              onDelete={setLineupTarget}
            />
          )}
        </div>

        <MembersSidePanel
          members={members}
          players={players}
          loading={loading}
          onAdd={(member) => void addPlayerFromMember(member)}
        />
      </div>

      {selectedPlayer && (
        <PlayerDetailModal
          player={selectedPlayer}
          positions={positions}
          actions={actions}
          onClose={() => setSelectedPlayer(null)}
          onUpdate={async (patch) => {
            await patchPlayer(selectedPlayer.id, patch);
            flash('Fiche du joueur enregistrée.');
          }}
          onAddAction={async (input) => {
            await createAction(ownerId, idTeam, selectedPlayer.id, input);
            const refreshed = await listTeamActions(idTeam, ownerId);
            setActions(refreshed);
            flash('Action enregistrée.');
          }}
          onDeleteAction={async (action) => {
            await deleteAction(ownerId, action.id);
            setActions((prev) => prev.filter((a) => a.id !== action.id));
          }}
          onDelete={() => setRemoveTarget(selectedPlayer)}
        />
      )}

      {removeTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setRemoveTarget(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-sm font-semibold text-foreground-950">Retirer ce joueur ?</h3>
            <p className="text-xs text-foreground-500 mt-1">
              « {removeTarget.full_name} » et ses actions seront retirés de l’équipe. Le membre n’est pas supprimé.
            </p>
            <div className="flex items-center justify-end gap-2 mt-4">
              <button onClick={() => setRemoveTarget(null)} className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer hover:bg-background-200/70 whitespace-nowrap">Annuler</button>
              <button onClick={() => void confirmRemove()} className="px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold cursor-pointer hover:bg-red-600 whitespace-nowrap">Retirer</button>
            </div>
          </div>
        </div>
      )}

      {positionTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setPositionTarget(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-sm font-semibold text-foreground-950">Supprimer ce poste ?</h3>
            <p className="text-xs text-foreground-500 mt-1">
              « {positionTarget.name} » sera supprimé. Les joueurs concernés passeront en « sans poste ».
            </p>
            <div className="flex items-center justify-end gap-2 mt-4">
              <button onClick={() => setPositionTarget(null)} className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer hover:bg-background-200/70 whitespace-nowrap">Annuler</button>
              <button onClick={() => void confirmDeletePosition()} className="px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold cursor-pointer hover:bg-red-600 whitespace-nowrap">Supprimer</button>
            </div>
          </div>
        </div>
      )}

      {lineupTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => setLineupTarget(null)}></div>
          <div className="relative w-full max-w-sm bg-background-50 rounded-xl border border-background-200/70 p-5">
            <h3 className="text-sm font-semibold text-foreground-950">Supprimer cette composition ?</h3>
            <p className="text-xs text-foreground-500 mt-1">« {lineupTarget.name} » sera supprimée définitivement.</p>
            <div className="flex items-center justify-end gap-2 mt-4">
              <button onClick={() => setLineupTarget(null)} className="px-4 py-2 rounded-full bg-background-100 text-foreground-600 text-xs font-semibold cursor-pointer hover:bg-background-200/70 whitespace-nowrap">Annuler</button>
              <button onClick={() => void confirmDeleteLineup()} className="px-4 py-2 rounded-full bg-red-500 text-white text-xs font-semibold cursor-pointer hover:bg-red-600 whitespace-nowrap">Supprimer</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}