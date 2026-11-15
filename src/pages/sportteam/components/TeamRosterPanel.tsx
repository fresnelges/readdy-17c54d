import { useMemo, useState } from 'react';
import { PLAYER_STATUSES, playerStatusMeta, type TeamPlayer, type TeamPosition } from '@/lib/sportTeam';

interface TeamRosterPanelProps {
  players: TeamPlayer[];
  positions: TeamPosition[];
  onUpdate: (playerId: number, patch: Partial<{ position_id: number | null; jersey_number: number | null; status: string; is_captain: boolean }>) => Promise<void>;
  onOpen: (player: TeamPlayer) => void;
  onRemove: (player: TeamPlayer) => void;
}

/** Effectif : poste, numéro, statut et capitaine modifiables dans la ligne. */
export default function TeamRosterPanel({ players, positions, onUpdate, onOpen, onRemove }: TeamRosterPanelProps) {
  const [search, setSearch] = useState('');
  const [filterPosition, setFilterPosition] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (filterPosition && String(p.position_id || '') !== filterPosition) return false;
      if (!q) return true;
      return `${p.full_name} ${p.email || ''} ${p.jersey_number ?? ''}`.toLowerCase().includes(q);
    });
  }, [players, search, filterPosition]);

  const positionName = (id: number | null) =>
    positions.find((p) => p.id === Number(id))?.name || 'Sans poste';

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
      <div className="px-4 py-3 border-b border-background-200/70 flex flex-wrap items-center gap-2 justify-between">
        <div>
          <h3 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
            <i className="ri-user-3-line text-primary-500"></i>
            Effectif
          </h3>
          <p className="text-[10px] text-foreground-500 mt-0.5">
            Cliquez sur un joueur pour voir sa fiche et ses actions.
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          <select
            value={filterPosition}
            onChange={(e) => setFilterPosition(e.target.value)}
            className="px-2 py-1.5 rounded-md bg-background-100 border border-background-200/70 text-[11px] text-foreground-700 focus:outline-none cursor-pointer max-w-[150px]"
          >
            <option value="">Tous les postes</option>
            {positions.map((p) => (
              <option key={p.id} value={String(p.id)}>{p.name}</option>
            ))}
          </select>
          <div className="relative">
            <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-foreground-400 text-xs pointer-events-none"></i>
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher…"
              className="w-36 pl-8 pr-2 py-1.5 box-border rounded-md text-[11px] bg-background-100 border border-background-200/70 text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
            />
          </div>
        </div>
      </div>

      {players.length === 0 ? (
        <p className="px-4 py-10 text-center text-[11px] text-foreground-500">
          Aucun joueur. Ajoutez des joueurs depuis la liste des membres à droite.
        </p>
      ) : filtered.length === 0 ? (
        <p className="px-4 py-10 text-center text-[11px] text-foreground-500">Aucun joueur ne correspond à ce filtre.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm min-w-[760px]">
            <thead>
              <tr className="bg-background-100/70 text-left">
                {['Joueur', 'Poste', 'N°', 'Statut', 'Capitaine', ''].map((label, index) => (
                  <th
                    key={label || `col-${index}`}
                    className="px-3 py-2 text-[10px] font-semibold uppercase tracking-wide text-foreground-500 whitespace-nowrap"
                  >
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-background-200/70">
              {filtered.map((player) => {
                const meta = playerStatusMeta(player.status);
                return (
                  <tr key={player.id} className="hover:bg-background-100/50 transition-colors">
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => onOpen(player)}
                        className="flex items-center gap-2 min-w-0 cursor-pointer text-left"
                      >
                        <span className="w-8 h-8 rounded-full bg-primary-100 text-primary-700 flex items-center justify-center text-[10px] font-bold flex-shrink-0 overflow-hidden">
                          {player.photo_url ? (
                            <img src={player.photo_url} alt={player.full_name} className="w-full h-full object-cover object-top" />
                          ) : (
                            player.full_name.charAt(0).toUpperCase()
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-semibold text-foreground-900 truncate max-w-[180px]">
                            {player.full_name}
                          </span>
                          <span className="block text-[10px] text-foreground-500 truncate max-w-[180px]">
                            {player.email || player.phone || positionName(player.position_id)}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={player.position_id ? String(player.position_id) : ''}
                        onChange={(e) => void onUpdate(player.id, { position_id: e.target.value ? Number(e.target.value) : null })}
                        className="max-w-[150px] px-2 py-1.5 rounded-md bg-background-100 border border-background-200/70 text-[11px] text-foreground-800 focus:outline-none cursor-pointer"
                      >
                        <option value="">Sans poste</option>
                        {positions.map((p) => (
                          <option key={p.id} value={String(p.id)}>{p.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <input
                        type="number"
                        min={0}
                        max={99}
                        value={player.jersey_number ?? ''}
                        onChange={(e) =>
                          void onUpdate(player.id, {
                            jersey_number: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        className="w-16 h-8 px-2 box-border rounded-md bg-background-100 border border-background-200/70 text-[11px] text-foreground-900 focus:outline-none focus:border-primary-300"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <select
                        value={player.status || 'actif'}
                        onChange={(e) => void onUpdate(player.id, { status: e.target.value })}
                        className={`px-2 py-1.5 rounded-full text-[10px] font-semibold border-0 focus:outline-none cursor-pointer ${meta.className}`}
                      >
                        {PLAYER_STATUSES.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2">
                      <button
                        type="button"
                        onClick={() => void onUpdate(player.id, { is_captain: !player.is_captain })}
                        className={`w-7 h-7 flex items-center justify-center rounded-md cursor-pointer transition-colors ${
                          player.is_captain
                            ? 'bg-accent-500 text-background-50'
                            : 'bg-background-100 text-foreground-400 hover:bg-background-200/70'
                        }`}
                        title="Désigner capitaine"
                      >
                        <i className="ri-shield-star-line text-xs"></i>
                      </button>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onOpen(player)}
                          className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-200/70 hover:text-foreground-900 cursor-pointer"
                          title="Fiche du joueur"
                        >
                          <i className="ri-eye-line text-xs"></i>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(player)}
                          className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          title="Retirer de l’équipe"
                        >
                          <i className="ri-delete-bin-line text-xs"></i>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}