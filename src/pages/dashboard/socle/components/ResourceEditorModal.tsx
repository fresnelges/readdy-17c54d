import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import {
  CURRENCIES,
  RESOURCE_TYPES,
  closuresToDrafts,
  createResource,
  draftFromResource,
  emptyDraft,
  linkKey,
  listClosures,
  listResourceLinks,
  listSlots,
  resourceTypeMeta,
  saveClosures,
  saveSlots,
  slotsToDrafts,
  syncResourceToZCalendar,
  updateResource,
  type ClosureDraft,
  type CoreResource,
  type ResourceDraft,
  type ResourceLink,
  type ResourceType,
  type SlotDraft,
} from '@/lib/coreResources';
import { ScheduleEditor, ClosuresEditor } from './ResourceScheduleEditors';

const INPUT = 'w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-300 transition-colors';

type Tab = 'infos' | 'horaires' | 'fermetures' | 'zcalendar';

function defaultSlots(): SlotDraft[] {
  return [1, 2, 3, 4, 5].map((dow) => ({ dow, start_time: '09:00', end_time: '18:00', capacity: 8 }));
}

interface Props {
  resource: CoreResource | null;
  defaultType?: ResourceType;
  commerceId: number;
  organizationId: number | null;
  tenantId: number | null;
  onClose: () => void;
  onSaved: () => void;
}

export default function ResourceEditorModal({
  resource,
  defaultType = 'restaurant',
  commerceId,
  organizationId,
  tenantId,
  onClose,
  onSaved,
}: Props) {
  const [tab, setTab] = useState<Tab>('infos');
  const [draft, setDraft] = useState<ResourceDraft>(
    resource ? draftFromResource(resource) : emptyDraft(defaultType),
  );
  const [slots, setSlots] = useState<SlotDraft[]>(resource ? [] : defaultSlots());
  const [closures, setClosures] = useState<ClosureDraft[]>([]);
  const [link, setLink] = useState<ResourceLink | null>(null);
  const [savedId, setSavedId] = useState<number>(resource?.id ?? 0);
  const [loading, setLoading] = useState(Boolean(resource));
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const meta = resourceTypeMeta(draft.resource_type);

  const loadExtras = useCallback(async (res: CoreResource) => {
    setLoading(true);
    setError('');
    try {
      const [slotRows, closureRows, links] = await Promise.all([
        listSlots(res.resource_type, res.id),
        listClosures(res.resource_type, res.id),
        listResourceLinks(commerceId),
      ]);
      setSlots(slotsToDrafts(slotRows));
      setClosures(closuresToDrafts(closureRows));
      setLink(links[linkKey(res.resource_type, res.id)] || null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement du calendrier impossible.');
    } finally {
      setLoading(false);
    }
  }, [commerceId]);

  useEffect(() => {
    if (resource) loadExtras(resource);
  }, [resource, loadExtras]);

  const fetchProfile = async (id: number): Promise<CoreResource | null> => {
    const { data } = await supabase.from('core_resource_profiles').select('*').eq('id', id).maybeSingle();
    return (data as unknown as CoreResource) || null;
  };

  const persist = async (): Promise<number | null> => {
    let id = savedId;
    if (id > 0) {
      const res = await updateResource(id, commerceId, organizationId, tenantId, draft);
      if (!res.ok) { setError(res.error || 'Enregistrement impossible.'); return null; }
    } else {
      const res = await createResource(commerceId, organizationId, tenantId, draft);
      if (!res.ok || !res.id) { setError(res.error || 'Création impossible.'); return null; }
      id = res.id;
      setSavedId(id);
    }
    const slotRes = await saveSlots(draft.resource_type, id, slots);
    if (!slotRes.ok) { setError(slotRes.error || 'Horaires non enregistrés.'); return null; }
    const closureRes = await saveClosures(draft.resource_type, id, closures);
    if (!closureRes.ok) { setError(closureRes.error || 'Fermetures non enregistrées.'); return null; }
    return id;
  };

  const save = async () => {
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const id = await persist();
      if (!id) return;
      setMessage('Ressource enregistrée. Elle est immédiatement réservable par le chat IA.');
      const fresh = await fetchProfile(id);
      if (fresh) {
        setLink((await listResourceLinks(commerceId))[linkKey(fresh.resource_type, fresh.id)] || null);
      }
      onSaved();
    } finally {
      setSaving(false);
    }
  };

  const publishToCalendar = async () => {
    setSyncing(true);
    setError('');
    setMessage('');
    try {
      const id = await persist();
      if (!id) return;
      const fresh = await fetchProfile(id);
      if (!fresh) { setError('Ressource introuvable après enregistrement.'); return; }
      const res = await syncResourceToZCalendar({
        commerceId,
        organizationId,
        resource: fresh,
        slots,
        closures,
      });
      if (!res.ok) { setError(res.error || 'Synchronisation impossible.'); return; }
      setLink({ serviceId: Number(res.serviceId), serviceName: fresh.name, active: true });
      setMessage(
        res.created
          ? `Service ZCalendar créé (#${res.serviceId}) avec ${slots.length} plage(s) et ${closures.length} fermeture(s).`
          : `Service ZCalendar #${res.serviceId} mis à jour avec les nouveaux horaires.`,
      );
      onSaved();
    } finally {
      setSyncing(false);
    }
  };

  const set = (patch: Partial<ResourceDraft>) => setDraft((prev) => ({ ...prev, ...patch }));

  const TABS: { key: Tab; label: string; icon: string }[] = [
    { key: 'infos', label: 'Fiche', icon: 'ri-file-text-line' },
    { key: 'horaires', label: 'Horaires', icon: 'ri-time-line' },
    { key: 'fermetures', label: 'Fermetures', icon: 'ri-calendar-close-line' },
    { key: 'zcalendar', label: 'ZCalendar', icon: 'ri-calendar-schedule-line' },
  ];

  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-[60]" onClick={onClose} />
      <div className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-[60] w-full max-w-3xl bg-background-50 rounded-2xl border border-background-200/70 max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 h-14 border-b border-background-200/70 flex-shrink-0">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-foreground-950 truncate">
              {resource ? resource.name : `Nouvelle ressource — ${meta.label}`}
            </h3>
            <p className="text-[11px] text-foreground-400 truncate">
              {resource ? `${meta.label} · #${resource.id}` : 'Calendrier réservable par le chat IA'}
            </p>
          </div>
          <button onClick={onClose} className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-background-100 transition-colors cursor-pointer flex-shrink-0">
            <i className="ri-close-line text-foreground-500"></i>
          </button>
        </div>

        <div className="px-5 pt-3 flex-shrink-0">
          <div className="flex items-center gap-1 bg-background-100 rounded-full p-1 overflow-x-auto">
            {TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => setTab(t.key)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${tab === t.key ? 'bg-background-50 text-foreground-950 shadow-sm' : 'text-foreground-500 hover:text-foreground-700'}`}
              >
                <i className={t.icon}></i>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-5 py-4 overflow-y-auto flex-1 min-h-[300px]">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
            </div>
          ) : tab === 'infos' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block sm:col-span-2">
                  <span className="block text-[11px] font-medium text-foreground-600 mb-1">Nom *</span>
                  <input className={INPUT} value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex : Riad Dar Tajine" />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-foreground-600 mb-1">Type</span>
                  <select
                    className={INPUT}
                    value={draft.resource_type}
                    onChange={(e) => set({ resource_type: e.target.value as ResourceType })}
                  >
                    {RESOURCE_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-foreground-600 mb-1">Ville</span>
                  <input className={INPUT} value={draft.city} onChange={(e) => set({ city: e.target.value })} placeholder="Fès" />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-foreground-600 mb-1">Adresse</span>
                  <input className={INPUT} value={draft.address} onChange={(e) => set({ address: e.target.value })} placeholder="Rue, quartier" />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-foreground-600 mb-1">Téléphone</span>
                  <input className={INPUT} value={draft.phone} onChange={(e) => set({ phone: e.target.value })} placeholder="+212 6 …" />
                </label>
                {draft.resource_type === 'restaurant' && (
                  <label className="block">
                    <span className="block text-[11px] font-medium text-foreground-600 mb-1">Type de cuisine</span>
                    <input className={INPUT} value={draft.cuisine} onChange={(e) => set({ cuisine: e.target.value })} placeholder="Marocaine, italienne…" />
                  </label>
                )}
                {draft.resource_type === 'guide' && (
                  <label className="block">
                    <span className="block text-[11px] font-medium text-foreground-600 mb-1">Langues (séparées par des virgules)</span>
                    <input className={INPUT} value={draft.languages} onChange={(e) => set({ languages: e.target.value })} placeholder="Français, Arabe, Anglais" />
                  </label>
                )}
                {draft.resource_type === 'transport' && (
                  <label className="block">
                    <span className="block text-[11px] font-medium text-foreground-600 mb-1">Type de véhicule</span>
                    <input className={INPUT} value={draft.vehicle_type} onChange={(e) => set({ vehicle_type: e.target.value })} placeholder="Berline, van 7 places…" />
                  </label>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="block">
                  <span className="block text-[11px] font-medium text-foreground-600 mb-1">Prix</span>
                  <input type="number" min={0} className={INPUT} value={draft.price} onChange={(e) => set({ price: Number(e.target.value) || 0 })} />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-foreground-600 mb-1">Devise</span>
                  <select className={INPUT} value={draft.currency} onChange={(e) => set({ currency: e.target.value })}>
                    {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-foreground-600 mb-1">{meta.capacityLabel}</span>
                  <input type="number" min={1} className={INPUT} value={draft.capacity} onChange={(e) => set({ capacity: Number(e.target.value) || 1 })} />
                </label>
                <label className="block">
                  <span className="block text-[11px] font-medium text-foreground-600 mb-1">Créneau (min)</span>
                  <select className={INPUT} value={draft.slot_minutes} onChange={(e) => set({ slot_minutes: Number(e.target.value) })}>
                    {[30, 45, 60, 90, 120, 180, 240, 480].map((m) => <option key={m} value={m}>{m} min</option>)}
                  </select>
                </label>
              </div>

              <label className="block">
                <span className="block text-[11px] font-medium text-foreground-600 mb-1">Description</span>
                <textarea className={`${INPUT} min-h-[76px] resize-none`} value={draft.description} onChange={(e) => set({ description: e.target.value })} placeholder="Présentation reprise par le chat IA." />
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={draft.published} onChange={(e) => set({ published: e.target.checked })} className="w-4 h-4 rounded border-background-300 accent-primary-500 cursor-pointer" />
                <span className="text-xs text-foreground-700">Visible et réservable par les clients et l’agent IA</span>
              </label>
              <p className="text-[11px] text-foreground-400">{meta.priceHint} · prix de référence utilisé par les devis.</p>
            </div>
          ) : tab === 'horaires' ? (
            <ScheduleEditor
              windows={slots}
              onChange={setSlots}
              defaultCapacity={draft.capacity}
              capacityLabel={meta.capacityLabel}
            />
          ) : tab === 'fermetures' ? (
            <ClosuresEditor closures={closures} onChange={setClosures} />
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-lg bg-background-100/60 border border-background-200/60 flex items-start gap-3">
                <i className="ri-information-line text-primary-600 mt-0.5"></i>
                <p className="text-xs text-foreground-600 leading-relaxed">
                  Le module ZCalendar gère les rendez-vous et les réservations payantes. En publiant cette
                  ressource, un service ZCalendar est créé (ou mis à jour) avec les mêmes horaires et les
                  mêmes fermetures : les deux calendriers restent alignés.
                </p>
              </div>

              {link ? (
                <div className="p-4 rounded-lg border border-primary-200 bg-primary-50/50">
                  <div className="flex items-center gap-2">
                    <i className="ri-checkbox-circle-line text-primary-700"></i>
                    <p className="text-sm font-semibold text-foreground-900">Relié à ZCalendar</p>
                    <span className={`ml-auto text-[10px] px-2 py-0.5 rounded-full font-semibold ${link.active ? 'bg-primary-100 text-primary-900' : 'bg-background-200/70 text-foreground-600'}`}>
                      {link.active ? 'Actif' : 'Inactif'}
                    </span>
                  </div>
                  <p className="text-xs text-foreground-600 mt-1.5">
                    Service #{link.serviceId} — {link.serviceName}
                  </p>
                  <Link
                    to="/dashboard/zcalendar"
                    className="inline-flex items-center gap-1.5 mt-2.5 text-xs font-semibold text-primary-700 hover:underline"
                  >
                    <i className="ri-external-link-line"></i>
                    Ouvrir ZCalendar
                  </Link>
                </div>
              ) : (
                <div className="p-4 rounded-lg border border-dashed border-background-300">
                  <p className="text-sm font-semibold text-foreground-800">Pas encore relié à ZCalendar</p>
                  <p className="text-xs text-foreground-500 mt-1">
                    Les horaires sont utilisés par le chat IA. Publiez pour générer le service de réservation en ligne.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div className="rounded-md bg-background-100/60 p-2.5">
                  <p className="text-foreground-400">Plages d’ouverture</p>
                  <p className="text-base font-bold text-foreground-900">{slots.length}</p>
                </div>
                <div className="rounded-md bg-background-100/60 p-2.5">
                  <p className="text-foreground-400">Fermetures</p>
                  <p className="text-base font-bold text-foreground-900">{closures.length}</p>
                </div>
              </div>
            </div>
          )}

          {error && (
            <div className="mt-3 p-3 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <i className="ri-error-warning-line mt-0.5"></i>
              <span>{error}</span>
            </div>
          )}
          {message && (
            <div className="mt-3 p-3 rounded-md bg-secondary-100/70 border border-secondary-200 text-xs text-secondary-900 flex items-start gap-2">
              <i className="ri-checkbox-circle-line mt-0.5"></i>
              <span>{message}</span>
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-background-200/70 flex flex-wrap justify-end gap-2 flex-shrink-0">
          <button onClick={onClose} className="px-4 py-2 rounded-full text-sm font-medium text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap">
            Fermer
          </button>
          <button
            onClick={save}
            disabled={saving || syncing || !draft.name.trim()}
            className="px-4 py-2 rounded-full bg-background-100 text-foreground-800 text-sm font-semibold whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
          >
            {saving ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-save-line"></i>}
            Enregistrer
          </button>
          <button
            onClick={publishToCalendar}
            disabled={saving || syncing || !draft.name.trim()}
            className="px-4 py-2 rounded-full bg-primary-500 text-background-50 text-sm font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 flex items-center gap-2"
          >
            {syncing ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-calendar-check-line"></i>}
            Publier dans ZCalendar
          </button>
        </div>
      </div>
    </>
  );
}