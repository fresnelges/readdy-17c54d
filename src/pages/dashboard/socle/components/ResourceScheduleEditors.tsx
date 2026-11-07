import { useState } from 'react';
import {
  DAY_OPTIONS,
  type ClosureDraft,
  type SlotDraft,
} from '@/lib/coreResources';

const INPUT = 'w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-300 transition-colors';
const TIME = 'px-2 py-1.5 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-800 tabular-nums focus:outline-none focus:ring-2 focus:ring-primary-300';

export function ScheduleEditor({
  windows,
  onChange,
  defaultCapacity,
  capacityLabel,
}: {
  windows: SlotDraft[];
  onChange: (next: SlotDraft[]) => void;
  defaultCapacity: number;
  capacityLabel: string;
}) {
  const addWindow = (dow: number) => {
    onChange([...windows, { dow, start_time: '09:00', end_time: '18:00', capacity: defaultCapacity }]);
  };

  const update = (index: number, patch: Partial<SlotDraft>) => {
    onChange(windows.map((w, i) => (i === index ? { ...w, ...patch } : w)));
  };

  const remove = (index: number) => {
    onChange(windows.filter((_, i) => i !== index));
  };

  const copyMonday = () => {
    const monday = windows.filter((w) => w.dow === 1);
    if (monday.length === 0) return;
    const clones: SlotDraft[] = [];
    [2, 3, 4, 5, 6, 0].forEach((dow) => {
      monday.forEach((w) => clones.push({ ...w, dow }));
    });
    onChange([...monday, ...clones]);
  };

  const disableWeekend = () => {
    onChange(windows.filter((w) => w.dow !== 0 && w.dow !== 6));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
            <i className="ri-time-line text-primary-600"></i>
            Horaires d’ouverture
          </h4>
          <p className="text-xs text-foreground-500 mt-1">
            Ces plages alimentent la disponibilité réelle des outils IA et le calendrier ZCalendar.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={copyMonday}
            className="px-3 py-1.5 rounded-full bg-background-100 text-foreground-600 text-xs font-medium whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer"
          >
            <i className="ri-file-copy-line mr-1"></i>Lundi → tous
          </button>
          <button
            onClick={disableWeekend}
            className="px-3 py-1.5 rounded-full bg-background-100 text-foreground-600 text-xs font-medium whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer"
          >
            <i className="ri-moon-line mr-1"></i>Week-end off
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-background-200/70 overflow-hidden">
        {DAY_OPTIONS.map((day) => {
          const dayWindows = windows
            .map((w, index) => ({ ...w, index }))
            .filter((w) => w.dow === day.dow);
          return (
            <div key={day.key} className="flex flex-col sm:flex-row sm:items-start gap-2 px-3 py-2.5 border-b border-background-200/60 last:border-b-0">
              <div className="flex items-center gap-2 sm:w-40 flex-shrink-0">
                <span className={`w-1.5 h-1.5 rounded-full ${dayWindows.length ? 'bg-primary-500' : 'bg-background-300'}`}></span>
                <span className={`text-xs font-semibold ${dayWindows.length ? 'text-foreground-800' : 'text-foreground-400'}`}>
                  {day.label}
                </span>
              </div>
              <div className="flex-1 space-y-1.5 min-w-0">
                {dayWindows.length === 0 && (
                  <p className="text-[11px] text-foreground-400 italic py-1.5">Fermé ce jour</p>
                )}
                {dayWindows.map((w) => (
                  <div key={w.index} className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="time"
                      value={w.start_time}
                      onChange={(e) => update(w.index, { start_time: e.target.value })}
                      className={TIME}
                    />
                    <span className="text-[11px] text-foreground-400">à</span>
                    <input
                      type="time"
                      value={w.end_time}
                      onChange={(e) => update(w.index, { end_time: e.target.value })}
                      className={TIME}
                    />
                    <input
                      type="number"
                      min={1}
                      value={w.capacity || ''}
                      onChange={(e) => update(w.index, { capacity: Number(e.target.value) || 1 })}
                      title={capacityLabel}
                      className={`${TIME} w-20`}
                    />
                    <button
                      onClick={() => remove(w.index)}
                      className="w-7 h-7 flex items-center justify-center rounded-full text-foreground-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      title="Retirer cette plage"
                    >
                      <i className="ri-close-line text-xs"></i>
                    </button>
                  </div>
                ))}
                <button
                  onClick={() => addWindow(day.dow)}
                  className="text-[11px] font-medium text-primary-700 hover:underline cursor-pointer whitespace-nowrap"
                >
                  <i className="ri-add-line mr-0.5"></i>Ajouter une plage
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-foreground-400">
        Le dernier champ correspond à la {capacityLabel.toLowerCase()} pour ce créneau.
      </p>
    </div>
  );
}

export function ClosuresEditor({
  closures,
  onChange,
}: {
  closures: ClosureDraft[];
  onChange: (next: ClosureDraft[]) => void;
}) {
  const [draft, setDraft] = useState<ClosureDraft>({ date_from: '', date_to: '', reason: '' });

  const add = () => {
    if (!draft.date_from) return;
    onChange([...closures, { ...draft, date_to: draft.date_to || draft.date_from }]);
    setDraft({ date_from: '', date_to: '', reason: '' });
  };

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
          <i className="ri-calendar-close-line text-accent-600"></i>
          Fermetures exceptionnelles
        </h4>
        <p className="text-xs text-foreground-500 mt-1">
          Congés, jours fériés, travaux : aucune réservation ne sera acceptée sur ces périodes.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-end gap-2 p-3 rounded-lg bg-background-100/60">
        <label className="block flex-1 min-w-0">
          <span className="block text-[11px] font-medium text-foreground-600 mb-1">Du</span>
          <input type="date" className={INPUT} value={draft.date_from} onChange={(e) => setDraft({ ...draft, date_from: e.target.value })} />
        </label>
        <label className="block flex-1 min-w-0">
          <span className="block text-[11px] font-medium text-foreground-600 mb-1">Au</span>
          <input type="date" className={INPUT} value={draft.date_to} onChange={(e) => setDraft({ ...draft, date_to: e.target.value })} />
        </label>
        <label className="block flex-1 min-w-0">
          <span className="block text-[11px] font-medium text-foreground-600 mb-1">Motif</span>
          <input className={INPUT} value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} placeholder="Ex : fermeture annuelle" />
        </label>
        <button
          onClick={add}
          disabled={!draft.date_from}
          className="px-4 py-2 rounded-md bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-40"
        >
          Ajouter
        </button>
      </div>

      {closures.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 rounded-lg border border-dashed border-background-300 text-center">
          <i className="ri-calendar-check-line text-2xl text-foreground-300"></i>
          <p className="text-xs text-foreground-400 mt-2">Aucune fermeture planifiée.</p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {closures.map((c, i) => (
            <div key={`${c.date_from}-${i}`} className="flex items-center gap-3 px-3 py-2 rounded-md bg-accent-100/60">
              <i className="ri-calendar-close-line text-accent-700"></i>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-accent-900">
                  {c.date_from} → {c.date_to || c.date_from}
                </p>
                {c.reason && <p className="text-[11px] text-accent-800/80 truncate">{c.reason}</p>}
              </div>
              <button
                onClick={() => onChange(closures.filter((_, index) => index !== i))}
                className="w-7 h-7 flex items-center justify-center rounded-full text-accent-700 hover:bg-accent-200/60 transition-colors cursor-pointer"
                title="Retirer"
              >
                <i className="ri-delete-bin-line text-xs"></i>
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}