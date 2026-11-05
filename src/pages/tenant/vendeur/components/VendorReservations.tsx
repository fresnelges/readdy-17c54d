import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

// ─────────────────────────────────────────────────────────────
// Réservations du vendeur.
// Affiche les réservations prises sur les services de réservation
// (ZCalendar) rattachés au vendeur.
// ─────────────────────────────────────────────────────────────

interface BookingService {
  id: number;
  service_name: string | null;
}

interface Appointment {
  id: number;
  service_id: number | null;
  fullname: string | null;
  email: string | null;
  phone: string | null;
  message: string | null;
  date: string | null;
  time: string | null;
  status: string | null;
  created_at: string | null;
}

const STATUS_STYLES: Record<string, string> = {
  confirmed: 'bg-accent-100 text-accent-700',
  pending: 'bg-secondary-100 text-secondary-900',
  cancelled: 'bg-red-50 text-red-600',
};

function statusStyle(status: string | null): string {
  const key = (status || 'pending').toLowerCase();
  return STATUS_STYLES[key] || 'bg-background-100 text-foreground-600';
}

export default function VendorReservations({ vendorId }: { vendorId: number }) {
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [serviceNames, setServiceNames] = useState<Map<number, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<Appointment | null>(null);

  const load = useCallback(async () => {
    if (!vendorId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      // Services de réservation du vendeur.
      const { data: services } = await supabase
        .from('booking_services')
        .select('id, service_name')
        .eq('owner', vendorId);
      const svcRows = (services as BookingService[] | null) || [];
      const names = new Map<number, string>();
      svcRows.forEach((s) => names.set(Number(s.id), s.service_name || 'Service'));
      setServiceNames(names);

      const ids = svcRows.map((s) => Number(s.id)).filter((n) => Number.isFinite(n));
      if (ids.length === 0) {
        setAppointments([]);
        return;
      }

      const { data: appts, error: apptErr } = await supabase
        .from('booking_appointments')
        .select('id, service_id, fullname, email, phone, message, date, time, status, created_at')
        .in('service_id', ids)
        .order('date', { ascending: false });
      if (apptErr) throw apptErr;
      setAppointments((appts as Appointment[] | null) || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  if (error) {
    return (
      <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-100 text-xs text-red-700 flex items-center gap-2">
        <i className="ri-error-warning-line"></i>
        {error}
        <button onClick={load} className="ml-auto underline cursor-pointer">Réessayer</button>
      </div>
    );
  }

  if (appointments.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mb-4">
          <i className="ri-calendar-check-line text-2xl text-foreground-400"></i>
        </div>
        <h3 className="text-base font-semibold text-foreground-900 mb-1">Aucune réservation</h3>
        <p className="text-sm text-foreground-500 max-w-xs">
          Les réservations prises sur vos services de réservation apparaîtront ici.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-foreground-500">
          {appointments.length} réservation{appointments.length > 1 ? 's' : ''}
        </p>
        <button
          onClick={load}
          className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-background-100 text-foreground-700 text-xs font-medium hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
        >
          <i className="ri-refresh-line"></i>
          Actualiser
        </button>
      </div>

      <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px]">
            <thead>
              <tr className="bg-background-100/60 text-left">
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Service</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Client</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Date</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500">Statut</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-foreground-500 text-right">Détails</th>
              </tr>
            </thead>
            <tbody>
              {appointments.map((a) => (
                <tr key={a.id} className="border-t border-background-200/70">
                  <td className="px-4 py-3 text-sm text-foreground-900">
                    {a.service_id && serviceNames.get(Number(a.service_id)) ? serviceNames.get(Number(a.service_id)) : 'Service'}
                  </td>
                  <td className="px-4 py-3 text-sm text-foreground-600">
                    <div className="font-medium text-foreground-800">{a.fullname || '—'}</div>
                    <div className="text-[11px] text-foreground-400">
                      {[a.phone, a.email].filter(Boolean).join(' · ') || ''}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-foreground-500">
                    {a.date ? new Date(a.date).toLocaleDateString('fr-FR') : '—'}
                    {a.time ? ` · ${String(a.time).slice(0, 5)}` : ''}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${statusStyle(a.status)}`}>
                      {a.status || 'En attente'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelected(a)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-medium hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
                      title="Voir les détails de la réservation"
                    >
                      <i className="ri-eye-line"></i>
                      Détails
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setSelected(null)} />
          <div className="relative w-full sm:max-w-md bg-background-50 rounded-t-2xl sm:rounded-2xl border border-background-200/70 p-5 max-h-[88vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-foreground-400">Réservation</p>
                <h3 className="text-base font-bold font-heading text-foreground-950 truncate">
                  {selected.service_id && serviceNames.get(Number(selected.service_id))
                    ? serviceNames.get(Number(selected.service_id))
                    : 'Service'}
                </h3>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-500 hover:bg-background-100 cursor-pointer flex-shrink-0"
                title="Fermer"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>

            <span className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-semibold mb-4 ${statusStyle(selected.status)}`}>
              {selected.status || 'En attente'}
            </span>

            <dl className="space-y-3 text-sm">
              <div className="flex items-start gap-3">
                <i className="ri-user-line text-foreground-400 mt-0.5"></i>
                <div className="min-w-0">
                  <dt className="text-[11px] text-foreground-400">Client</dt>
                  <dd className="text-foreground-900 break-words">{selected.fullname || '—'}</dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <i className="ri-phone-line text-foreground-400 mt-0.5"></i>
                <div className="min-w-0">
                  <dt className="text-[11px] text-foreground-400">Téléphone</dt>
                  <dd className="text-foreground-900 break-words">
                    {selected.phone ? (
                      <a href={`tel:${selected.phone}`} className="text-primary-600 no-underline hover:underline">{selected.phone}</a>
                    ) : '—'}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <i className="ri-mail-line text-foreground-400 mt-0.5"></i>
                <div className="min-w-0">
                  <dt className="text-[11px] text-foreground-400">E-mail</dt>
                  <dd className="text-foreground-900 break-words">
                    {selected.email ? (
                      <a href={`mailto:${selected.email}`} className="text-primary-600 no-underline hover:underline">{selected.email}</a>
                    ) : '—'}
                  </dd>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <i className="ri-calendar-event-line text-foreground-400 mt-0.5"></i>
                <div className="min-w-0">
                  <dt className="text-[11px] text-foreground-400">Date et heure</dt>
                  <dd className="text-foreground-900">
                    {selected.date ? new Date(selected.date).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '—'}
                    {selected.time ? ` · ${String(selected.time).slice(0, 5)}` : ''}
                  </dd>
                </div>
              </div>
              {selected.message && (
                <div className="flex items-start gap-3">
                  <i className="ri-message-3-line text-foreground-400 mt-0.5"></i>
                  <div className="min-w-0">
                    <dt className="text-[11px] text-foreground-400">Message du client</dt>
                    <dd className="text-foreground-700 whitespace-pre-wrap break-words">{selected.message}</dd>
                  </div>
                </div>
              )}
              <div className="flex items-start gap-3">
                <i className="ri-time-line text-foreground-400 mt-0.5"></i>
                <div className="min-w-0">
                  <dt className="text-[11px] text-foreground-400">Demande reçue</dt>
                  <dd className="text-foreground-700">
                    {selected.created_at ? new Date(selected.created_at).toLocaleString('fr-FR') : '—'}
                  </dd>
                </div>
              </div>
            </dl>

            <div className="flex items-center gap-2 mt-5">
              {selected.phone && (
                <a
                  href={`tel:${selected.phone}`}
                  className="flex-1 h-10 rounded-full bg-primary-500 text-background-50 text-sm font-semibold flex items-center justify-center gap-1.5 no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
                >
                  <i className="ri-phone-line"></i>
                  Appeler
                </a>
              )}
              <button
                onClick={() => setSelected(null)}
                className="flex-1 h-10 rounded-full bg-background-100 text-foreground-700 text-sm font-semibold hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}