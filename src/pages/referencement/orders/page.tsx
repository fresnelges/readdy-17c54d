import { useEffect, useMemo, useState } from 'react';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import { eventLabel, listEvents, type ReferencementEvent } from '@/lib/referencement';

type Filter = 'all' | 'orders' | 'reservations' | 'activity';

const FILTERS: { key: Filter; label: string; icon: string }[] = [
  { key: 'all', label: 'Tout', icon: 'ri-list-check' },
  { key: 'orders', label: 'Commandes', icon: 'ri-shopping-bag-3-line' },
  { key: 'reservations', label: 'Réservations', icon: 'ri-calendar-check-line' },
  { key: 'activity', label: 'Affichages & clics', icon: 'ri-eye-line' },
];

function text(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return '';
}

export default function ReferencementOrdersPage() {
  const { site } = useReferencementSite();
  const [events, setEvents] = useState<ReferencementEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!site) return;
    let alive = true;
    setLoading(true);
    setError('');
    listEvents(site.id, 200)
      .then((rows) => { if (alive) setEvents(rows); })
      .catch((err) => { if (alive) setError(err instanceof Error ? err.message : 'Chargement impossible.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [site]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((event) => {
      const isOrder = event.event_type.startsWith('order_');
      const isReservation = event.event_type.startsWith('reservation_');
      if (filter === 'orders' && !isOrder) return false;
      if (filter === 'reservations' && !isReservation) return false;
      if (filter === 'activity' && (isOrder || isReservation)) return false;
      if (!q) return true;
      return JSON.stringify(event.payload || {}).toLowerCase().includes(q);
    });
  }, [events, filter, query]);

  if (!site) return null;

  const verified = site.status === 'verified';

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl md:text-2xl font-heading font-bold text-foreground-950">Mes commandes</h1>
        <p className="text-sm text-foreground-600 mt-1">
          Tout ce que l’assistant IA Zifek transmet à votre site : commandes, réservations,
          changements de statut, visites et mots-clés de recherche.
        </p>
      </div>

      {!verified && (
        <div className="rounded-lg border border-accent-300 bg-accent-100/60 p-4 text-sm text-accent-900 flex items-start gap-2">
          <i className="ri-information-line mt-0.5"></i>
          <span>
            Votre site n’est pas encore vérifié : aucune commande ne peut vous être transmise.
            Terminez la vérification dans <strong>Paramètres → Vérification</strong>.
          </span>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 p-1 bg-background-100 rounded-full overflow-x-auto">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setFilter(item.key)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                filter === item.key
                  ? 'bg-background-50 text-foreground-950 shadow-none'
                  : 'text-foreground-600 hover:text-foreground-900'
              }`}
            >
              <i className={`${item.icon} text-sm`}></i>
              {item.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-64">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher un client, une référence…"
            className="w-full h-10 box-border pl-9 pr-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-950 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300"
          />
        </div>
      </div>

      {loading ? (
        <div className="py-20 flex items-center justify-center text-foreground-400">
          <i className="ri-loader-4-line animate-spin text-2xl"></i>
        </div>
      ) : error ? (
        <div className="rounded-lg border border-red-100 bg-red-50 p-4 text-sm text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-3 py-1.5 rounded-md bg-background-50 text-red-700 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Réessayer
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-background-50 border border-background-200/70 rounded-lg py-14 text-center">
          <span className="w-12 h-12 rounded-full bg-background-100 flex items-center justify-center mx-auto mb-3">
            <i className="ri-inbox-line text-xl text-foreground-400"></i>
          </span>
          <p className="text-sm text-foreground-700 font-medium">Aucun élément pour ce filtre</p>
          <p className="text-xs text-foreground-500 mt-1">
            Les événements arrivent automatiquement dès qu’une recherche IA concerne vos fiches.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((event) => {
            const payload = event.payload || {};
            const total = payload.total ?? payload.amount ?? payload.price;
            const currency = text(payload.currency) || 'MAD';
            const client = payload.customer_name || payload.client_name || payload.name;
            return (
              <div key={event.id} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium bg-secondary-100 text-secondary-900">
                        <i className="ri-price-tag-3-line text-[10px]"></i>
                        {eventLabel(event.event_type)}
                      </span>
                      <span className="text-[11px] text-foreground-400">
                        {new Date(event.created_at).toLocaleString('fr-FR', {
                          day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-foreground-950">
                      {text(payload.title) || text(payload.item_name) || text(payload.order_ref) || 'Événement'}
                    </p>
                    {client && (
                      <p className="text-xs text-foreground-600 mt-0.5">
                        <i className="ri-user-line mr-1"></i>
                        {text(client)}
                        {payload.customer_phone ? ` · ${text(payload.customer_phone)}` : ''}
                        {payload.customer_email ? ` · ${text(payload.customer_email)}` : ''}
                      </p>
                    )}
                    {text(payload.query) && (
                      <p className="text-[11px] text-foreground-500 mt-1">
                        <i className="ri-search-line mr-1"></i>
                        Mot-clé : « {text(payload.query)} »
                      </p>
                    )}
                    {text(payload.status) && (
                      <p className="text-[11px] text-foreground-500 mt-1">
                        <i className="ri-flag-line mr-1"></i>
                        Statut : {text(payload.status)}
                      </p>
                    )}
                  </div>
                  {total != null && (
                    <p className="text-sm font-bold text-foreground-950 whitespace-nowrap">
                      {Number(total).toLocaleString('fr-FR')} {currency}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}