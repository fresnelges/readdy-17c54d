import { useMemo, useState } from 'react';
import type { TeamPlayer, TeamPosition } from '@/lib/sportTeam';

interface TeamPositionsPanelProps {
  positions: TeamPosition[];
  players: TeamPlayer[];
  onAdd: (name: string, code: string) => Promise<void>;
  onDelete: (position: TeamPosition) => void;
}

const SUGGESTIONS = [
  'Gardien',
  'Défenseur central',
  'Latéral droit',
  'Latéral gauche',
  'Milieu défensif',
  'Milieu offensif',
  'Ailier droit',
  'Ailier gauche',
  'Attaquant',
  'Pivot',
  'Meneur',
  'Arrière',
];

/** Création et suppression des postes (gardien, attaquant…). */
export default function TeamPositionsPanel({ positions, players, onAdd, onDelete }: TeamPositionsPanelProps) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const byPosition = useMemo(() => {
    const map = new Map<number, number>();
    players.forEach((p) => {
      if (!p.position_id) return;
      map.set(Number(p.position_id), (map.get(Number(p.position_id)) || 0) + 1);
    });
    return map;
  }, [players]);

  const missing = useMemo(
    () => SUGGESTIONS.filter((s) => !positions.some((p) => p.name.toLowerCase() === s.toLowerCase())),
    [positions],
  );

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onAdd(name, code);
      setName('');
      setCode('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Le poste n'a pas pu être créé.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <form onSubmit={submit} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
        <h3 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5 mb-2.5">
          <i className="ri-price-tag-3-line text-primary-500"></i>
          Nouveau poste
        </h3>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nom du poste (ex : Gardien)"
            list="sportteam-position-suggestions"
            className="flex-1 min-w-0 px-3 py-2 box-border rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
          />
          <datalist id="sportteam-position-suggestions">
            {missing.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Code (GB)"
            maxLength={4}
            className="w-full sm:w-24 px-3 py-2 box-border rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
          />
          <button
            type="submit"
            disabled={busy || !name.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 disabled:opacity-60 cursor-pointer"
          >
            {busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-add-line"></i>}
            Ajouter
          </button>
        </div>
        {error && <p className="mt-2 text-[11px] text-red-600">{error}</p>}
        {missing.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mt-2.5">
            {missing.slice(0, 8).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setName(s)}
                className="px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[10px] font-semibold hover:bg-secondary-200 cursor-pointer whitespace-nowrap"
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </form>

      <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-background-200/70 flex items-center justify-between">
          <h3 className="text-xs font-bold text-foreground-950">Postes de l&apos;équipe</h3>
          <span className="text-[10px] text-foreground-500">{positions.length} poste(s)</span>
        </div>
        {positions.length === 0 ? (
          <p className="px-4 py-8 text-center text-[11px] text-foreground-500">
            Aucun poste défini. Ajoutez par exemple Gardien, Défenseur, Milieu, Attaquant.
          </p>
        ) : (
          <ul className="divide-y divide-background-200/70">
            {positions.map((position) => (
              <li key={position.id} className="flex items-center gap-2 px-4 py-2.5">
                <span className="w-8 h-8 rounded-md bg-accent-100 text-accent-900 flex items-center justify-center text-[10px] font-bold flex-shrink-0">
                  {position.code || position.name.slice(0, 2).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-foreground-900 truncate">{position.name}</p>
                  <p className="text-[10px] text-foreground-500">{byPosition.get(position.id) || 0} joueur(s)</p>
                </div>
                <button
                  type="button"
                  onClick={() => onDelete(position)}
                  className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 cursor-pointer flex-shrink-0"
                  title="Supprimer le poste"
                >
                  <i className="ri-delete-bin-line text-xs"></i>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}