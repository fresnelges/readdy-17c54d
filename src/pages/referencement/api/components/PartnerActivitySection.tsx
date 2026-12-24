import { useCallback, useEffect, useState } from 'react';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import {
  listPartnerReservations,
  listPartnerSlots,
  type PartnerCalendarSlot,
  type PartnerReservation,
} from '@/lib/referencement';

const STATUS_LABELS: Record<string, { label: string; tone: string }> = {
  open: { label: 'Ouvert', tone: 'bg-primary-100 text-primary-800' },
  full: { label: 'Complet', tone: 'bg-accent-100 text-accent-900' },
  closed: { label: 'Fermé', tone: 'bg-background-200 text-foreground-600' },
};

function dateLabel(value: string | null): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function timeLabel(value: string | null): string {
  return value ? String(value).slice(0, 5) : '—';
}

export default function PartnerActivitySection() {
  const { site } = useReferencementSite();
  const [slots, setSlots] = useState<PartnerCalendarSlot[]>([]);
  const [openCount, setOpenCount] = useState(0);
  const [reservations, setReservations] = useState<PartnerReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!site?.api_key) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [calendar, resa] = await Promise.all([
        listPartnerSlots(site.api_key),
        listPartnerReservations(site.api_key, 30),
      ]);
      setSlots(calendar.slots);
      setOpenCount(calendar.open);
      setReservations(resa);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Activité indisponible.');
    } finally {
      setLoading(false);
    }
  }, [site?.api_key]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!site) return null;

  return (
    <section className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <span className="w-9 h-9 rounded-md bg-accent-100 flex items-center justify-center flex-shrink-0">
            <i className="ri-calendar-check-line text-accent-800 text-base"></i>
          </span>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground-950">Créneaux et réservations reçus</h3>
            <p className="text-xs text-foreground-600 mt-1">
              Ce que Zifek vous a réellement envoyé : votre calendrier synchronisé et les réservations
              prises par les clients, avec la notification reçue chez vous.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 h-9 px-3 box-border rounded-full border border-background-200/70 text-foreground-700 text-[11px] font-semibold whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed flex-shrink-0"
        >
          <i className={loading ? 'ri-loader-4-line animate-spin' : 'ri-refresh-line'}></i>
          Actualiser
        </button>
      </div>

      {error && <p className="mt-3 text-[11px] text-red-700">{error}</p>}

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-background-200/70 p-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-foreground-900">
              <i className="ri-time-line mr-1 text-primary-600"></i>
              Mon calendrier
            </p>
            <span className="px-2 py-0.5 rounded-full bg-primary-100 text-primary-800 text-[10px] font-semibold whitespace-nowrap">
              {openCount} ouvert(s)
            </span>
          </div>

          {loading ? (
            <div className="py-6 flex items-center justify-center text-foreground-400">
              <i className="ri-loader-4-line animate-spin"></i>
            </div>
          ) : slots.length === 0 ? (
            <p className="mt-2 text-[11px] text-foreground-500">
              Aucun créneau reçu. Envoyez vos disponibilités avec <code className="font-mono">POST /calendar/sync</code>.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5 max-h-64 overflow-auto pr-1">
              {slots.slice(0, 40).map((slot) => {
                const status = STATUS_LABELS[String(slot.status || 'open')] || STATUS_LABELS.open;
                const remaining =
                  slot.capacity == null ? null : Math.max(Number(slot.capacity) - Number(slot.booked || 0), 0);
                return (
                  <div
                    key={slot.id}
                    className="flex items-center justify-between gap-2 rounded-md bg-background-100 px-2.5 py-2 min-w-0"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-foreground-900 truncate">
                        {slot.resource_title || 'Créneau'}
                      </p>
                      <p className="text-[10px] text-foreground-600">
                        {dateLabel(slot.slot_date)} · {timeLabel(slot.start_time)}
                        {slot.end_time ? `–${timeLabel(slot.end_time)}` : ''}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-0.5 flex-shrink-0">
                      <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-medium ${status.tone}`}>
                        {status.label}
                      </span>
                      {remaining != null && (
                        <span className="text-[10px] text-foreground-500">{remaining} place(s)</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-lg border border-background-200/70 p-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-foreground-900">
              <i className="ri-user-received-2-line mr-1 text-accent-700"></i>
              Réservations reçues
            </p>
            <span className="px-2 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[10px] font-semibold whitespace-nowrap">
              {reservations.length}
            </span>
          </div>

          {loading ? (
            <div className="py-6 flex items-center justify-center text-foreground-400">
              <i className="ri-loader-4-line animate-spin"></i>
            </div>
          ) : reservations.length === 0 ? (
            <p className="mt-2 text-[11px] text-foreground-500">
              Aucune réservation reçue. Chaque réservation prise dans le chat IA apparaît ici et déclenche
              une notification chez vous.
            </p>
          ) : (
            <div className="mt-2 space-y-1.5 max-h-64 overflow-auto pr-1">
              {reservations.map((resa) => (
                <div key={resa.event_id} className="rounded-md bg-background-100 px-2.5 py-2 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold text-foreground-900 truncate">
                      {resa.resource_title}
                    </p>
                    <span className="text-[10px] text-foreground-500 whitespace-nowrap">
                      {resa.date ? dateLabel(resa.date) : '—'} {resa.time ? `· ${timeLabel(resa.time)}` : ''}
                    </span>
                  </div>
                  <p className="text-[10px] text-foreground-600 mt-0.5 truncate">
                    <i className="ri-user-line mr-1"></i>
                    {resa.client_name || 'Client'}
                    {resa.client_phone ? ` · ${resa.client_phone}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}