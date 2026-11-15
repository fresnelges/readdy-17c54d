import { useEffect, useMemo, useState } from 'react';
import {
  FORMATIONS,
  type Lineup,
  type LineupSlot,
  type TeamPlayer,
} from '@/lib/sportTeam';

interface TeamLineupsPanelProps {
  lineups: Lineup[];
  players: TeamPlayer[];
  saving: boolean;
  onCreate: (input: { name: string; formation: string; slots: LineupSlot[]; is_default: boolean }) => Promise<void>;
  onUpdate: (lineupId: number, input: { name: string; formation: string; slots: LineupSlot[]; is_default: boolean }) => Promise<void>;
  onDelete: (lineup: Lineup) => void;
}

const ZONE_LABELS = ['Défense', 'Milieu', 'Attaque'];

/** Construit les emplacements d'une formation (ex. 4-4-2 → 1+4+4+2). */
export function buildSlots(formation: string): LineupSlot[] {
  const parts = formation.split('-').map((n) => Number(n)).filter((n) => Number.isFinite(n) && n > 0);
  const slots: LineupSlot[] = [{ position: 'Gardien', playerId: null }];
  parts.forEach((count, zoneIndex) => {
    for (let i = 1; i <= count; i += 1) {
      slots.push({ position: `${ZONE_LABELS[zoneIndex] || 'Poste'} ${i}`, playerId: null });
    }
  });
  return slots;
}

/** Compositions : chacun voit son poste dans le schéma choisi. */
export default function TeamLineupsPanel({
  lineups,
  players,
  saving,
  onCreate,
  onUpdate,
  onDelete,
}: TeamLineupsPanelProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [formation, setFormation] = useState('4-4-2');
  const [slots, setSlots] = useState<LineupSlot[]>(buildSlots('4-4-2'));
  const [isDefault, setIsDefault] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!formOpen) return;
    setSlots((prev) => buildSlots(formation).map((slot, index) => ({ ...slot, playerId: prev[index]?.playerId ?? null })));
  }, [formation, formOpen]);

  const playerName = (id: number | null) =>
    players.find((p) => p.id === Number(id))?.full_name || 'Poste libre';

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setFormation('4-4-2');
    setSlots(buildSlots('4-4-2'));
    setIsDefault(false);
    setError('');
    setFormOpen(true);
  };

  const openEdit = (lineup: Lineup) => {
    setEditingId(lineup.id);
    setName(lineup.name);
    setFormation(lineup.formation || '4-4-2');
    setSlots(lineup.slots.length > 0 ? lineup.slots : buildSlots(lineup.formation || '4-4-2'));
    setIsDefault(!!lineup.is_default);
    setError('');
    setFormOpen(true);
  };

  const assign = (index: number, playerId: string) => {
    setSlots((prev) =>
      prev.map((slot, i) => (i === index ? { ...slot, playerId: playerId ? Number(playerId) : null } : slot)),
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setError('');
    const payload = { name, formation, slots, is_default: isDefault };
    try {
      if (editingId) await onUpdate(editingId, payload);
      else await onCreate(payload);
      setFormOpen(false);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "La composition n'a pas pu être enregistrée.");
    }
  };

  const zoneGroups = useMemo(() => {
    const groups: { label: string; slots: { slot: LineupSlot; index: number }[] }[] = [];
    slots.forEach((slot, index) => {
      const parts = slot.position.split(' ');
      const label = parts.length > 1 ? parts[0] : slot.position;
      const found = groups.find((g) => g.label === label);
      if (found) found.slots.push({ slot, index });
      else groups.push({ label, slots: [{ slot, index }] });
    });
    return groups;
  }, [slots]);

  const inputClass =
    'w-full px-3 py-2 box-border rounded-lg bg-background-100 border border-background-200/70 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300';

  return (
    <div className="space-y-3">
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
            <i className="ri-layout-masonry-line text-primary-500"></i>
            Compositions
          </h3>
          <p className="text-[10px] text-foreground-500 mt-0.5">
            Créez plusieurs schémas (4-4-2, 3-4-3…) et placez chaque joueur à son poste.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-primary-600 cursor-pointer"
        >
          <i className="ri-add-line"></i>Nouvelle composition
        </button>
      </div>

      {lineups.length === 0 ? (
        <div className="bg-background-50 border border-background-200/70 rounded-lg py-10 text-center px-4">
          <i className="ri-layout-masonry-line text-2xl text-foreground-300"></i>
          <p className="mt-2 text-[11px] text-foreground-500">Aucune composition créée pour cette équipe.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
          {lineups.map((lineup) => (
            <div key={lineup.id} className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
              <div className="px-4 py-2.5 border-b border-background-200/70 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold text-foreground-950 truncate flex items-center gap-1.5">
                    {lineup.name}
                    {lineup.is_default && (
                      <span className="px-1.5 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[9px] font-bold">Titulaire</span>
                    )}
                  </p>
                  <p className="text-[10px] text-foreground-500">{lineup.formation || '—'} · {lineup.slots.length} postes</p>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(lineup)}
                    className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-100 hover:text-foreground-900 cursor-pointer"
                    title="Modifier"
                  >
                    <i className="ri-edit-line text-xs"></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(lineup)}
                    className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    title="Supprimer"
                  >
                    <i className="ri-delete-bin-line text-xs"></i>
                  </button>
                </div>
              </div>
              <div className="p-3 bg-secondary-50/60 space-y-1.5">
                {lineup.slots.map((slot, index) => (
                  <div key={`${lineup.id}-${index}`} className="flex items-center gap-2">
                    <span className="w-24 text-[10px] font-semibold text-foreground-500 uppercase tracking-wide truncate">
                      {slot.position}
                    </span>
                    <span
                      className={`flex-1 min-w-0 px-2 py-1 rounded-md text-[11px] truncate ${
                        slot.playerId
                          ? 'bg-background-50 text-foreground-900 font-medium'
                          : 'bg-background-100/70 text-foreground-400 italic'
                      }`}
                    >
                      {playerName(slot.playerId)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {formOpen && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/40" onClick={() => (saving ? undefined : setFormOpen(false))}></div>
          <form
            onSubmit={submit}
            className="relative w-full sm:max-w-2xl bg-background-50 rounded-t-2xl sm:rounded-xl border border-background-200/70 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 sticky top-0 bg-background-50 z-10">
              <h3 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
                <i className="ri-layout-masonry-line text-primary-500"></i>
                {editingId ? 'Modifier la composition' : 'Nouvelle composition'}
              </h3>
              <button
                type="button"
                onClick={() => (saving ? undefined : setFormOpen(false))}
                className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 cursor-pointer"
                title="Fermer"
              >
                <i className="ri-close-line text-foreground-500"></i>
              </button>
            </div>

            <div className="p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Nom de la composition *</label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    placeholder="Ex : Onze de départ"
                    className={inputClass}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-xs font-semibold text-foreground-600 mb-1.5">Schéma</label>
                  <select
                    value={formation}
                    onChange={(e) => setFormation(e.target.value)}
                    className={`${inputClass} cursor-pointer`}
                  >
                    {FORMATIONS.map((f) => (
                      <option key={f} value={f}>{f}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="lineup-default"
                  type="checkbox"
                  checked={isDefault}
                  onChange={(e) => setIsDefault(e.target.checked)}
                  className="w-4 h-4 accent-[var(--primary-500)] cursor-pointer"
                />
                <label htmlFor="lineup-default" className="text-[11px] text-foreground-700 cursor-pointer">
                  Composition titulaire de l&apos;équipe
                </label>
              </div>

              <div className="rounded-lg border border-background-200/70 bg-secondary-50/50 p-3 space-y-3">
                {zoneGroups.map((group) => (
                  <div key={group.label}>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-500 mb-1.5">{group.label}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {group.slots.map(({ slot, index }) => (
                        <div key={index} className="flex items-center gap-2 min-w-0">
                          <span className="w-24 flex-shrink-0 text-[10px] text-foreground-600 truncate">{slot.position}</span>
                          <select
                            value={slot.playerId ? String(slot.playerId) : ''}
                            onChange={(e) => assign(index, e.target.value)}
                            className="flex-1 min-w-0 px-2 py-1.5 rounded-md bg-background-50 border border-background-200/70 text-[11px] text-foreground-900 focus:outline-none cursor-pointer"
                          >
                            <option value="">Poste libre</option>
                            {players.map((p) => (
                              <option key={p.id} value={String(p.id)}>{p.full_name}</option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {error && <p className="text-[11px] text-red-600">{error}</p>}
            </div>

            <div className="px-5 pb-5">
              <button
                type="submit"
                disabled={saving || !name.trim()}
                className="w-full h-11 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
                {editingId ? 'Enregistrer la composition' : 'Créer la composition'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}