import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTenant } from '@/hooks/useTenant';
import { useThemePageTracking } from '@/hooks/useThemePageTracking';
import {
  fetchMerchantEvent, fetchMerchantEvents, eventImage, eventDateLabel, eventEndLabel,
  eventTimeLabel, isEventPast, type PublicEvent,
} from '@/lib/publicEvents';

export default function DetailEventPage() {
  const { id } = useParams<{ id: string }>();
  const { tenant, isTenant, loading: tenantLoading } = useTenant();

  const [event, setEvent] = useState<PublicEvent | null>(null);
  const [others, setOthers] = useState<PublicEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useThemePageTracking('evenement', tenant?.id ?? null, isTenant && !!tenant && !!event);

  useEffect(() => {
    if (tenantLoading) return;
    if (!id) { setError('Événement introuvable'); setLoading(false); return; }
    if (!isTenant || !tenant) { setError('Événement introuvable'); setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const found = await fetchMerchantEvent(tenant.id, Number(id));
        if (cancelled) return;
        if (!found) { setError('Événement introuvable ou non publié'); setLoading(false); return; }
        setEvent(found);
        const all = await fetchMerchantEvents(tenant.id);
        if (!cancelled) setOthers(all.filter((e) => e.id !== found.id).slice(0, 3));
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Erreur de chargement');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [id, isTenant, tenant, tenantLoading]);

  useEffect(() => {
    if (event?.title) document.title = event.title;
  }, [event]);

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: event?.title || 'Événement', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* annulé par l'utilisateur */
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  if (error || !event) {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center px-4 text-center">
        <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mb-4">
          <i className="ri-calendar-event-line text-2xl text-foreground-400"></i>
        </div>
        <h1 className="text-xl font-bold font-heading text-foreground-950 mb-2">Événement introuvable</h1>
        <p className="text-sm text-foreground-500 mb-6">Cet événement n&apos;existe pas ou n&apos;est plus publié.</p>
        <Link
          to="/evenements"
          className="px-6 py-2.5 rounded-full bg-primary-500 text-background-50 text-sm font-semibold no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
        >
          Voir tous les événements
        </Link>
      </div>
    );
  }

  const cover = eventImage(event);
  const startLabel = eventDateLabel(event.start_datetime);
  const startTime = eventTimeLabel(event.start_datetime);
  const endTime = eventTimeLabel(event.end_datetime);
  const endDate = eventEndLabel(event.end_datetime);
  const past = isEventPast(event);

  return (
    <div className="min-h-screen bg-background-50">
      <div className="w-full px-4 md:px-6 max-w-7xl mx-auto py-6 md:py-10">
        <nav className="flex items-center gap-1.5 text-xs text-foreground-400 mb-6 flex-wrap">
          <Link to="/" className="hover:text-foreground-700 no-underline whitespace-nowrap">Accueil</Link>
          <i className="ri-arrow-right-s-line"></i>
          <Link to="/evenements" className="hover:text-foreground-700 no-underline whitespace-nowrap">Événements</Link>
          <i className="ri-arrow-right-s-line"></i>
          <span className="text-foreground-600 truncate max-w-[220px]">{event.title || 'Événement'}</span>
        </nav>

        {/* Bandeau */}
        <div className="relative rounded-xl overflow-hidden border border-background-200/70 bg-background-100">
          <div className="relative h-[240px] md:h-[340px] flex items-center justify-center">
            {cover ? (
              <img
                src={cover}
                alt={event.title || 'Événement'}
                title={`${event.title || 'Événement'} — agenda`}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-secondary-100 via-background-100 to-accent-50">
                <i className="ri-calendar-event-line text-6xl text-secondary-300"></i>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-foreground-950/70 via-foreground-950/10 to-transparent"></div>
            <div className="absolute bottom-0 left-0 right-0 p-5 md:p-7">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className="px-2.5 py-1 rounded-full bg-accent-500 text-background-50 text-[11px] font-semibold">
                  {past ? 'Événement terminé' : 'À venir'}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-background-50/90 text-foreground-800 text-[11px] font-semibold">
                  <i className="ri-calendar-line mr-1"></i>{startLabel}
                </span>
              </div>
              <h1 className="text-2xl md:text-4xl font-bold font-heading text-background-50 leading-tight">
                {event.title || 'Événement'}
              </h1>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mt-8">
          {/* Contenu */}
          <div className="lg:col-span-2">
            <h2 className="text-sm font-bold text-foreground-950 mb-3">À propos de cet événement</h2>
            {event.description ? (
              <p className="text-sm text-foreground-600 leading-relaxed whitespace-pre-line">{event.description}</p>
            ) : (
              <p className="text-sm text-foreground-500">Le marchand n&apos;a pas encore ajouté de description pour cet événement.</p>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={share}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-background-100 border border-background-200/70 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer"
              >
                <i className={copied ? 'ri-check-line text-accent-600' : 'ri-share-forward-line'}></i>
                {copied ? 'Lien copié' : 'Partager'}
              </button>
              <Link
                to="/contact"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-secondary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-secondary-600 transition-colors no-underline"
              >
                <i className="ri-mail-line"></i>
                Contacter l&apos;organisateur
              </Link>
            </div>
          </div>

          {/* Infos pratiques */}
          <div>
            <div className="lg:sticky lg:top-6 bg-background-50 border border-background-200/70 rounded-xl p-5">
              <h2 className="text-sm font-bold text-foreground-950 mb-4">Informations pratiques</h2>
              <ul className="space-y-3.5">
                <li className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-md bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
                    <i className="ri-calendar-line text-sm"></i>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] uppercase tracking-wide font-semibold text-foreground-400">Date</span>
                    <span className="block text-sm text-foreground-800">{startLabel}</span>
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-md bg-secondary-100 text-secondary-800 flex items-center justify-center flex-shrink-0">
                    <i className="ri-time-line text-sm"></i>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] uppercase tracking-wide font-semibold text-foreground-400">Horaire</span>
                    <span className="block text-sm text-foreground-800">
                      {startTime || 'Horaire à confirmer'}
                      {endTime ? ` — ${endTime}` : ''}
                    </span>
                  </span>
                </li>
                {endDate && (
                  <li className="flex items-start gap-2.5">
                    <span className="w-8 h-8 rounded-md bg-background-100 text-foreground-600 flex items-center justify-center flex-shrink-0">
                      <i className="ri-calendar-check-line text-sm"></i>
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[11px] uppercase tracking-wide font-semibold text-foreground-400">Fin</span>
                      <span className="block text-sm text-foreground-800">{endDate}</span>
                    </span>
                  </li>
                )}
                <li className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-md bg-background-100 text-foreground-600 flex items-center justify-center flex-shrink-0">
                    <i className="ri-store-2-line text-sm"></i>
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11px] uppercase tracking-wide font-semibold text-foreground-400">Organisé par</span>
                    <span className="block text-sm text-foreground-800">{tenant?.nomcommerce || tenant?.name || 'Le commerce'}</span>
                    {tenant?.Ville && <span className="block text-xs text-foreground-500">{tenant.Ville}</span>}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </div>

        {/* Autres événements */}
        {others.length > 0 && (
          <section className="mt-12">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-base font-bold font-heading text-foreground-950">Autres événements</h2>
              <Link to="/evenements" className="text-xs font-semibold text-primary-600 hover:text-primary-700 no-underline whitespace-nowrap inline-flex items-center gap-1">
                Tout voir <i className="ri-arrow-right-s-line"></i>
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {others.map((ev) => {
                const img = eventImage(ev);
                return (
                  <Link
                    key={ev.id}
                    to={`/evenement/${ev.id}`}
                    className="group flex items-center gap-3 p-3 bg-background-50 border border-background-200/70 rounded-lg hover:border-background-300/60 transition-colors no-underline"
                  >
                    <div className="w-16 h-16 rounded-md overflow-hidden bg-background-100 flex-shrink-0 flex items-center justify-center">
                      {img ? (
                        <img src={img} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <i className="ri-calendar-event-line text-xl text-foreground-300"></i>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground-900 truncate group-hover:text-primary-600 transition-colors">
                        {ev.title || 'Événement'}
                      </p>
                      <p className="text-[11px] text-foreground-500 truncate mt-0.5">
                        <i className="ri-calendar-line mr-1"></i>{eventDateLabel(ev.start_datetime)}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}