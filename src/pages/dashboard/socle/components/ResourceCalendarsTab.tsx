import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { CoreOrganization } from '@/lib/zifekCore';
import {
  RESOURCE_TYPES,
  archiveResource,
  linkKey,
  listNetworkResources,
  listOwnedResources,
  listResourceBookingStats,
  listResourceLinks,
  resourceTypeMeta,
  type CoreResource,
  type ResourceBookingStat,
  type ResourceLink,
  type ResourceType,
} from '@/lib/coreResources';
import ResourceEditorModal from './ResourceEditorModal';

interface Props {
  commerceId: number;
  org: CoreOrganization;
}

export default function ResourceCalendarsTab({ commerceId, org }: Props) {
  const [searchParams] = useSearchParams();
  const focusKey = searchParams.get('resource') || '';

  const [resources, setResources] = useState<CoreResource[]>([]);
  const [links, setLinks] = useState<Record<string, ResourceLink>>({});
  const [stats, setStats] = useState<Record<string, ResourceBookingStat>>({});
  const [network, setNetwork] = useState<CoreResource[]>([]);
  const [showNetwork, setShowNetwork] = useState(false);
  const [filter, setFilter] = useState<ResourceType | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<CoreResource | null>(null);
  const [creating, setCreating] = useState<ResourceType | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [owned, allLinks] = await Promise.all([
        listOwnedResources(commerceId),
        listResourceLinks(commerceId),
      ]);
      setResources(owned);
      setLinks(allLinks);
      listResourceBookingStats(owned, allLinks)
        .then(setStats)
        .catch(() => setStats({}));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement des ressources impossible.');
    } finally {
      setLoading(false);
    }
  }, [commerceId]);

  useEffect(() => { load(); }, [load]);

  // Lien retour « Vient de Zifek Core » depuis ZCalendar : /dashboard/socle?tab=resources&resource=restaurant:12
  useEffect(() => {
    if (!focusKey || resources.length === 0) return;
    const target = resources.find((r) => linkKey(r.resource_type, r.id) === focusKey);
    if (target) setEditing(target);
  }, [focusKey, resources]);

  useEffect(() => {
    if (!showNetwork) return;
    let cancelled = false;
    listNetworkResources(commerceId, 6).then((rows) => {
      if (!cancelled) setNetwork(rows);
    });
    return () => { cancelled = true; };
  }, [showNetwork, commerceId]);

  const filtered = useMemo(
    () => (filter === 'all' ? resources : resources.filter((r) => r.resource_type === filter)),
    [resources, filter],
  );

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: resources.length };
    RESOURCE_TYPES.forEach((t) => { map[t.key] = resources.filter((r) => r.resource_type === t.key).length; });
    return map;
  }, [resources]);

  const syncedCount = Object.keys(links).length;

  const remove = async (resource: CoreResource) => {
    setBusyId(resource.id);
    try {
      const res = await archiveResource(resource.resource_type, resource.id);
      if (!res.ok) setError(res.error || 'Retrait impossible.');
      await load();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h3 className="text-base font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-calendar-schedule-line text-primary-600"></i>
            Ressources réservables
          </h3>
          <p className="text-xs text-foreground-500 mt-1">
            Restaurants, guides et transports : fiche, horaires, fermetures et calendrier de réservation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={load}
            disabled={loading}
            className="w-9 h-9 flex items-center justify-center rounded-full bg-background-100 text-foreground-600 hover:bg-background-200/70 transition-colors cursor-pointer disabled:opacity-50"
            title="Actualiser"
          >
            <i className={`ri-refresh-line ${loading ? 'animate-spin' : ''}`}></i>
          </button>
          <button
            onClick={() => setCreating('restaurant')}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <i className="ri-add-line"></i>
            Nouvelle ressource
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { icon: 'ri-store-2-line', value: resources.length, label: 'Ressources gérées', tone: 'bg-primary-100 text-primary-700' },
          { icon: 'ri-calendar-check-line', value: syncedCount, label: 'Reliées à ZCalendar', tone: 'bg-accent-100 text-accent-700' },
          { icon: 'ri-checkbox-circle-line', value: resources.filter((r) => r.published).length, label: 'Publiées', tone: 'bg-secondary-100 text-secondary-700' },
          { icon: 'ri-apps-2-line', value: RESOURCE_TYPES.filter((t) => (counts[t.key] || 0) > 0).length, label: 'Types couverts', tone: 'bg-background-100 text-foreground-700' },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border border-background-200/70 bg-background-50 p-3.5">
            <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${k.tone}`}>
              <i className={k.icon}></i>
            </span>
            <p className="text-xl font-bold text-foreground-950 mt-2">{k.value}</p>
            <p className="text-[11px] text-foreground-500">{k.label}</p>
          </div>
        ))}
      </div>

      <div className="p-3.5 rounded-lg bg-secondary-100/60 border border-secondary-200 flex items-start gap-2.5">
        <i className="ri-brain-line text-secondary-800 mt-0.5"></i>
        <p className="text-[11px] text-secondary-900 leading-relaxed">
          Les horaires saisis ici sont la seule source de disponibilité utilisée par le chat IA.
          Publiez une ressource dans ZCalendar pour que les clients puissent aussi réserver en ligne,
          avec les mêmes créneaux et les mêmes fermetures.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1 bg-background-100 rounded-full p-1 w-fit">
        <button
          onClick={() => setFilter('all')}
          className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${filter === 'all' ? 'bg-background-50 text-foreground-950 shadow-sm' : 'text-foreground-500 hover:text-foreground-700'}`}
        >
          Tout ({counts.all})
        </button>
        {RESOURCE_TYPES.map((t) => (
          <button
            key={t.key}
            onClick={() => setFilter(t.key)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${filter === t.key ? 'bg-background-50 text-foreground-950 shadow-sm' : 'text-foreground-500 hover:text-foreground-700'}`}
          >
            <i className={t.icon}></i>
            {t.plural} ({counts[t.key] || 0})
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2"><i className="ri-error-warning-line"></i>{error}</span>
          <button onClick={load} className="underline cursor-pointer whitespace-nowrap">Réessayer</button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 bg-background-50 border border-background-200/70 rounded-lg text-center px-6">
          <div className="w-14 h-14 rounded-full bg-background-100 flex items-center justify-center mb-3">
            <i className="ri-calendar-schedule-line text-2xl text-foreground-400"></i>
          </div>
          <p className="text-foreground-800 font-medium">Aucune ressource dans cette catégorie</p>
          <p className="text-xs text-foreground-500 mt-1 max-w-md">
            Créez votre premier calendrier de réservation pour que votre offre soit visible et réservable par l’agent IA.
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-4">
            {RESOURCE_TYPES.map((t) => (
              <button
                key={t.key}
                onClick={() => setCreating(t.key)}
                className="flex items-center gap-2 px-4 py-2 rounded-full bg-background-100 text-foreground-800 text-xs font-semibold hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
              >
                <i className={t.icon}></i>
                Créer un {t.label.toLowerCase()}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((r) => {
            const meta = resourceTypeMeta(r.resource_type);
            const link = links[linkKey(r.resource_type, r.id)];
            const stat = stats[linkKey(r.resource_type, r.id)];
            return (
              <div key={r.id} className="rounded-lg border border-background-200/70 bg-background-50 p-4 flex flex-col">
                <div className="flex items-start gap-2.5">
                  <span className="w-9 h-9 rounded-lg bg-background-100 text-foreground-600 flex items-center justify-center flex-shrink-0">
                    <i className={meta.icon}></i>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground-950 truncate">{r.name}</p>
                    <p className="text-[11px] text-foreground-400 truncate">
                      {meta.label}
                      {r.city ? ` · ${r.city}` : ''}
                    </p>
                  </div>
                  <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold whitespace-nowrap ${r.published ? 'bg-primary-100 text-primary-900' : 'bg-background-200/70 text-foreground-600'}`}>
                    {r.published ? 'Publié' : 'Brouillon'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 mt-3">
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 font-semibold">
                    {Number(r.price).toLocaleString('fr-FR')} {r.currency}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-background-100 text-foreground-600">
                    {r.capacity || 1} pers.
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded-full bg-background-100 text-foreground-600">
                    {r.slot_minutes || 60} min
                  </span>
                </div>

                <div className="mt-2">
                  {link ? (
                    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-accent-100 text-accent-900 font-semibold">
                      <i className="ri-calendar-check-line"></i>
                      ZCalendar #{link.serviceId}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-full bg-background-100 text-foreground-500">
                      <i className="ri-link-unlink"></i>
                      Non relié à ZCalendar
                    </span>
                  )}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-900 font-semibold whitespace-nowrap">
                    <i className="ri-calendar-check-line"></i>
                    {stat?.upcoming || 0} à venir
                  </span>
                  {(stat?.topSlots || []).slice(0, 2).map((slot) => (
                    <span
                      key={slot.time}
                      className="inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-full bg-background-100 text-foreground-600 whitespace-nowrap"
                      title={`${slot.count} demande(s) sur ce créneau`}
                    >
                      <i className="ri-time-line"></i>
                      {slot.time} · {slot.count}
                    </span>
                  ))}
                  {(!stat || (stat.upcoming === 0 && (stat.topSlots || []).length === 0)) && (
                    <span className="text-[10px] text-foreground-400">Aucune réservation enregistrée</span>
                  )}
                </div>

                {r.description && (
                  <p className="text-[11px] text-foreground-500 mt-2 line-clamp-2">{r.description}</p>
                )}

                <div className="mt-auto pt-3 flex items-center gap-2">
                  <button
                    onClick={() => setEditing(r)}
                    className="flex-1 px-3 py-1.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
                  >
                    <i className="ri-settings-3-line mr-1"></i>
                    Calendrier
                  </button>
                  <button
                    onClick={() => remove(r)}
                    disabled={busyId === r.id || !r.published}
                    className="w-8 h-8 flex items-center justify-center rounded-full text-foreground-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-40"
                    title="Retirer de la vitrine"
                  >
                    <i className={busyId === r.id ? 'ri-loader-4-line animate-spin' : 'ri-eye-off-line'}></i>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="rounded-lg border border-background-200/70 bg-background-50">
        <button
          onClick={() => setShowNetwork((v) => !v)}
          className="w-full flex items-center justify-between px-4 py-3 cursor-pointer"
        >
          <span className="text-xs font-semibold text-foreground-700 flex items-center gap-2">
            <i className="ri-earth-line text-foreground-400"></i>
            Catalogue public du réseau (lecture seule)
          </span>
          <i className={`text-foreground-400 ${showNetwork ? 'ri-subtract-line' : 'ri-add-line'}`}></i>
        </button>
        {showNetwork && (
          <div className="px-4 pb-4">
            {network.length === 0 ? (
              <p className="text-[11px] text-foreground-400">Aucune ressource publique pour le moment.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {network.map((r) => {
                  const meta = resourceTypeMeta(r.resource_type);
                  return (
                    <div key={`net-${r.id}`} className="rounded-md bg-background-100/60 px-3 py-2">
                      <p className="text-xs font-semibold text-foreground-800 truncate">{r.name}</p>
                      <p className="text-[11px] text-foreground-400 truncate">
                        {meta.label}{r.city ? ` · ${r.city}` : ''} · {Number(r.price).toLocaleString('fr-FR')} {r.currency}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {(editing || creating) && (
        <ResourceEditorModal
          resource={editing}
          defaultType={creating || 'restaurant'}
          commerceId={commerceId}
          organizationId={org.id}
          tenantId={org.tenant_id}
          onClose={() => { setEditing(null); setCreating(null); }}
          onSaved={load}
        />
      )}
    </div>
  );
}