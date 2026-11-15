import { useMemo, useState } from 'react';
import type { MemberCandidate, TeamPlayer } from '@/lib/sportTeam';

interface MembersSidePanelProps {
  members: MemberCandidate[];
  players: TeamPlayer[];
  loading: boolean;
  onAdd: (member: MemberCandidate) => void;
}

/**
 * Panneau latéral : liste des membres du compte à ajouter à l'effectif.
 * Un membre déjà présent dans l'équipe est signalé et ne peut pas être ajouté
 * deux fois.
 */
export default function MembersSidePanel({ members, players, loading, onAdd }: MembersSidePanelProps) {
  const [search, setSearch] = useState('');

  const addedIds = useMemo(
    () => new Set(players.map((p) => Number(p.member_id)).filter((id) => !!id)),
    [players],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => `${m.name} ${m.email || ''} ${m.phone || ''} ${m.role || ''}`.toLowerCase().includes(q));
  }, [members, search]);

  return (
    <aside className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden lg:sticky lg:top-20">
      <div className="px-4 py-3 border-b border-background-200/70">
        <h3 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
          <i className="ri-group-line text-primary-500"></i>
          Membres disponibles
        </h3>
        <p className="text-[10px] text-foreground-500 mt-0.5">
          Cliquez sur un membre pour l&apos;ajouter à l&apos;effectif.
        </p>
        <div className="relative mt-2">
          <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-foreground-400 text-xs pointer-events-none"></i>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher…"
            className="w-full pl-8 pr-2 py-1.5 box-border rounded-md text-xs bg-background-100 border border-background-200/70 text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
          />
        </div>
      </div>

      <div className="max-h-[420px] overflow-y-auto divide-y divide-background-200/70">
        {loading ? (
          <div className="flex items-center justify-center py-10">
            <i className="ri-loader-4-line animate-spin text-primary-500"></i>
          </div>
        ) : filtered.length === 0 ? (
          <p className="px-4 py-8 text-center text-[11px] text-foreground-500">
            Aucun membre trouvé. Ajoutez des membres dans la gestion des membres.
          </p>
        ) : (
          filtered.map((member) => {
            const added = addedIds.has(member.id);
            return (
              <div key={member.id} className="flex items-center gap-2 px-3 py-2">
                <span className="w-7 h-7 rounded-full bg-secondary-100 text-secondary-900 flex items-center justify-center text-[10px] font-bold flex-shrink-0">
                  {member.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-foreground-900 truncate">{member.name}</p>
                  <p className="text-[10px] text-foreground-500 truncate">{member.role || member.email || member.phone || '—'}</p>
                </div>
                {added ? (
                  <span className="text-[10px] font-semibold text-accent-700 bg-accent-100 px-2 py-0.5 rounded-full whitespace-nowrap">
                    Ajouté
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => onAdd(member)}
                    className="w-6 h-6 flex items-center justify-center rounded-md bg-primary-500 text-background-50 hover:bg-primary-600 cursor-pointer flex-shrink-0"
                    title="Ajouter à l’effectif"
                  >
                    <i className="ri-add-line text-xs"></i>
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
      <div className="px-3 py-2 border-t border-background-200/70 text-[10px] text-foreground-400">
        {members.length} membre(s) · {players.length} joueur(s) dans l&apos;équipe
      </div>
    </aside>
  );
}