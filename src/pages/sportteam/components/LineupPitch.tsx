import type { LineupSlot, TeamPlayer } from '@/lib/sportTeam';

interface LineupPitchProps {
  formation: string;
  slots: LineupSlot[];
  players: TeamPlayer[];
}

interface PitchToken {
  slot: LineupSlot;
  x: number;
  bottom: number;
  index: number;
}

/** Répartit les joueurs sur le terrain selon le schéma (ex. 4-4-2). */
export function buildPitchTokens(formation: string, slots: LineupSlot[]): PitchToken[] {
  if (slots.length === 0) return [];
  const parts = String(formation || '')
    .split('-')
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0);

  const tokens: PitchToken[] = [];
  // Gardien tout en bas.
  tokens.push({ slot: slots[0], x: 50, bottom: 88, index: 0 });

  const zones = parts.length > 0 ? parts : [slots.length - 1];
  const zoneCount = zones.length;
  let cursor = 1;

  zones.forEach((count, zoneIndex) => {
    const bottom = zoneCount === 1 ? 50 : 68 - zoneIndex * ((68 - 20) / (zoneCount - 1));
    for (let i = 0; i < count; i += 1) {
      const slot = slots[cursor];
      cursor += 1;
      if (!slot) break;
      const x = ((i + 1) / (count + 1)) * 100;
      tokens.push({ slot, x, bottom, index: cursor - 1 });
    }
  });

  return tokens;
}

/** Affiche un terrain de foot avec chaque joueur à son poste. */
export default function LineupPitch({ formation, slots, players }: LineupPitchProps) {
  const tokens = buildPitchTokens(formation, slots);
  const playerById = (id: number | null) => players.find((player) => player.id === Number(id)) || null;

  return (
    <div className="relative w-full overflow-hidden rounded-lg border border-accent-700/40 bg-[linear-gradient(180deg,#1f7a4d_0%,#176b43_50%,#125a38_100%)]">
      {/* Lignes du terrain */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-1/2 top-0 h-full w-px -translate-x-1/2 bg-white/20"></div>
        <div className="absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/20"></div>
        <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/40"></div>
        <div className="absolute inset-x-6 top-0 h-12 border-x border-b border-white/20 rounded-b-md"></div>
        <div className="absolute inset-x-6 bottom-0 h-12 border-x border-t border-white/20 rounded-t-md"></div>
        <div className="absolute inset-x-0 top-0 h-2 bg-white/10"></div>
        <div className="absolute inset-x-0 bottom-0 h-2 bg-white/10"></div>
      </div>

      <div className="relative aspect-[3/4] w-full">
        {tokens.map(({ slot, x, bottom, index }) => {
          const player = playerById(slot.playerId);
          const label = player ? player.full_name : 'Poste libre';
          const initials = label
            .split(' ')
            .filter(Boolean)
            .slice(0, 2)
            .map((part) => part.charAt(0).toUpperCase())
            .join('');
          return (
            <div
              key={`${index}-${slot.position}`}
              className="absolute flex w-16 -translate-x-1/2 flex-col items-center"
              style={{ left: `${x}%`, bottom: `${bottom}%`, transform: 'translate(-50%, 50%)' }}
            >
              <span
                className={`relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border-2 text-[11px] font-bold shadow-sm ${
                  player
                    ? 'border-background-50 bg-background-50 text-foreground-900'
                    : 'border-dashed border-white/50 bg-white/10 text-white/60'
                }`}
              >
                {player?.photo_url ? (
                  <img
                    src={player.photo_url}
                    alt={player.full_name}
                    className="h-full w-full object-cover object-top"
                  />
                ) : (
                  <span>{player ? initials : <i className="ri-add-line"></i>}</span>
                )}
                {player?.jersey_number != null && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent-500 px-1 text-[8px] font-bold text-background-50">
                    {player.jersey_number}
                  </span>
                )}
              </span>
              <span
                className={`mt-1 max-w-[64px] truncate rounded px-1 text-center text-[9px] font-semibold leading-tight ${
                  player ? 'bg-foreground-950/60 text-background-50' : 'text-white/60'
                }`}
                title={label}
              >
                {player ? label.split(' ')[0] : '—'}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}