import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';

// ─────────────────────────────────────────────────────────────
// SUPERADMIN — Menus de l'application mobile
//
// Le catalogue `zifek_navigation_items` et les autorisations
// `zifek_navigation_access` décident de ce que l'application
// affiche. Cette carte les rend modifiables en un clic :
//   • activer / couper un lien pour un type de compte ;
//   • couper un lien pour tout le monde ;
//   • renommer, changer la route, l'icône, la section, l'ordre.
// Toute modification est enregistrée côté serveur (fonction
// `zifek-nav-admin`) : l'application la reçoit à son prochain
// rafraîchissement, sans mise à jour à installer.
// ─────────────────────────────────────────────────────────────

interface AccountType {
  id: number;
  nom: string | null;
  capacites: string | null;
}

interface NavItem {
  item_key: string;
  label: string;
  description: string | null;
  icon: string | null;
  route: string | null;
  group_key: string;
  group_label: string;
  kind: string;
  app_slug: string | null;
  app_source: string | null;
  sort_order: number;
  active: boolean;
  updated_at: string | null;
}

interface AccessRow {
  typecompte_id: number;
  item_key: string;
  allowed: boolean;
}

interface ItemDraft {
  item_key: string;
  label: string;
  route: string;
  icon: string;
  group_label: string;
  description: string;
  sort_order: string;
}

const EMPTY_DRAFT: ItemDraft = {
  item_key: '',
  label: '',
  route: '',
  icon: 'ri-link',
  group_label: 'Principal',
  description: '',
  sort_order: '500',
};

function Toggle({
  checked,
  busy,
  onChange,
  label,
}: {
  checked: boolean;
  busy?: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      disabled={busy}
      aria-pressed={checked}
      aria-label={label}
      title={label}
      className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
        checked ? 'bg-primary-500' : 'bg-background-300/70'
      }`}
    >
      <span
        className={`absolute top-0.5 w-4 h-4 rounded-full bg-background-50 transition-all ${
          checked ? 'left-[22px]' : 'left-0.5'
        }`}
      />
      {busy && (
        <i className="ri-loader-4-line animate-spin absolute -right-5 top-0 text-xs text-foreground-400"></i>
      )}
    </button>
  );
}

export default function NavigationAccessPanel() {
  const { user } = useAuth();
  const [types, setTypes] = useState<AccountType[]>([]);
  const [items, setItems] = useState<NavItem[]>([]);
  const [access, setAccess] = useState<Record<string, boolean>>({});
  const [revision, setRevision] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [mode, setMode] = useState<'access' | 'catalog'>('access');
  const [search, setSearch] = useState('');
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<ItemDraft | null>(null);
  const [draftMode, setDraftMode] = useState<'edit' | 'create'>('edit');
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const load = useCallback(async () => {
    setState('loading');
    setError('');
    try {
      const { data, error: invokeError } = await supabase.functions.invoke('zifek-nav-admin', {
        body: { action: 'list', user_id: user?.id ?? 0, email: user?.email ?? '' },
      });
      if (invokeError) throw new Error(invokeError.message || 'Accès refusé.');
      const payload = (data || {}) as {
        success?: boolean;
        error?: string;
        types?: AccountType[];
        items?: NavItem[];
        access?: AccessRow[];
        revision?: string;
      };
      if (payload.error) throw new Error(payload.error);

      const nextTypes = payload.types || [];
      setTypes(nextTypes);
      setItems((payload.items || []).slice().sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0)));
      const map: Record<string, boolean> = {};
      (payload.access || []).forEach((row) => {
        map[`${row.typecompte_id}|${row.item_key}`] = row.allowed !== false;
      });
      setAccess(map);
      setRevision(payload.revision || null);
      setSelected((current) => current ?? (nextTypes.find((t) => t.id === 6)?.id ?? nextTypes[0]?.id ?? null));
      setState('ready');
    } catch (err) {
      setState('error');
      setError(err instanceof Error ? err.message : 'Lecture du catalogue impossible.');
    }
  }, [user?.id, user?.email]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const call = useCallback(
    async (body: Record<string, unknown>) => {
      const { data, error: invokeError } = await supabase.functions.invoke('zifek-nav-admin', {
        body: { ...body, user_id: user?.id ?? 0, email: user?.email ?? '' },
      });
      if (invokeError) throw new Error(invokeError.message || 'Action refusée.');
      const payload = (data || {}) as { error?: string };
      if (payload.error) throw new Error(payload.error);
      return payload;
    },
    [user?.id, user?.email],
  );

  const isAllowed = (typecompteId: number, itemKey: string): boolean => {
    const value = access[`${typecompteId}|${itemKey}`];
    return value === true;
  };

  const toggleAccess = async (item: NavItem, typecompteId: number) => {
    const key = `${typecompteId}|${item.item_key}`;
    const next = !isAllowed(typecompteId, item.item_key);
    setBusyKey(key);
    setAccess((prev) => ({ ...prev, [key]: next }));
    try {
      await call({ action: 'toggle_access', typecompte_id: typecompteId, item_key: item.item_key, allowed: next });
      setNotice({
        type: 'ok',
        text: next ? `« ${item.label} » est maintenant visible.` : `« ${item.label} » est retiré du menu.`,
      });
    } catch (err) {
      setAccess((prev) => ({ ...prev, [key]: !next }));
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Modification impossible.' });
    } finally {
      setBusyKey(null);
    }
  };

  const toggleGroup = async (groupItems: NavItem[], typecompteId: number) => {
    const allOn = groupItems.every((item) => isAllowed(typecompteId, item.item_key));
    const target = !allOn;
    for (const item of groupItems) {
      // eslint-disable-next-line no-await-in-loop
      await call({ action: 'toggle_access', typecompte_id: typecompteId, item_key: item.item_key, allowed: target })
        .then(() => {
          setAccess((prev) => ({ ...prev, [`${typecompteId}|${item.item_key}`]: target }));
        })
        .catch(() => {});
    }
    setNotice({ type: 'ok', text: target ? 'Section accordée.' : 'Section retirée.' });
  };

  const toggleItemActive = async (item: NavItem) => {
    const next = !item.active;
    setBusyKey(`active|${item.item_key}`);
    setItems((prev) => prev.map((row) => (row.item_key === item.item_key ? { ...row, active: next } : row)));
    try {
      await call({ action: 'toggle_item', item_key: item.item_key, active: next });
      setNotice({ type: 'ok', text: next ? `« ${item.label} » réactivé partout.` : `« ${item.label} » masqué partout.` });
    } catch (err) {
      setItems((prev) => prev.map((row) => (row.item_key === item.item_key ? { ...row, active: !next } : row)));
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Modification impossible.' });
    } finally {
      setBusyKey(null);
    }
  };

  const openEdit = (item: NavItem) => {
    setDraftMode('edit');
    setDraft({
      item_key: item.item_key,
      label: item.label,
      route: item.route || '',
      icon: item.icon || 'ri-link',
      group_label: item.group_label,
      description: item.description || '',
      sort_order: String(item.sort_order ?? 0),
    });
  };

  const openCreate = () => {
    setDraftMode('create');
    setDraft({ ...EMPTY_DRAFT });
  };

  const saveDraft = async () => {
    if (!draft || !draft.label.trim()) return;
    setBusyKey('draft');
    try {
      if (draftMode === 'create') {
        await call({
          action: 'create_item',
          label: draft.label.trim(),
          route: draft.route.trim(),
          icon: draft.icon.trim(),
          description: draft.description.trim(),
          group_label: draft.group_label.trim() || 'Principal',
          group_key: (draft.group_label.trim() || 'Principal').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          sort_order: Number(draft.sort_order) || 500,
          kind: 'page',
          typecompte_ids: selected ? [selected] : [],
        });
        setNotice({ type: 'ok', text: 'Lien créé et accordé au type de compte sélectionné.' });
      } else {
        await call({
          action: 'update_item',
          item_key: draft.item_key,
          label: draft.label.trim(),
          route: draft.route.trim(),
          icon: draft.icon.trim(),
          description: draft.description.trim(),
          group_label: draft.group_label.trim() || 'Principal',
          sort_order: Number(draft.sort_order) || 0,
        });
        setNotice({ type: 'ok', text: 'Lien mis à jour.' });
      }
      setDraft(null);
      await load();
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Enregistrement impossible.' });
    } finally {
      setBusyKey(null);
    }
  };

  const removeItem = async (itemKey: string) => {
    setBusyKey(`delete|${itemKey}`);
    try {
      await call({ action: 'delete_item', item_key: itemKey });
      setItems((prev) => prev.filter((row) => row.item_key !== itemKey));
      setDeleteTarget(null);
      setNotice({ type: 'ok', text: 'Lien supprimé du catalogue.' });
    } catch (err) {
      setNotice({ type: 'error', text: err instanceof Error ? err.message : 'Suppression impossible.' });
    } finally {
      setBusyKey(null);
    }
  };

  const countsByType = useMemo(() => {
    const map = new Map<number, number>();
    Object.entries(access).forEach(([key, allowed]) => {
      if (!allowed) return;
      const id = Number(key.split('|')[0]);
      map.set(id, (map.get(id) || 0) + 1);
    });
    return map;
  }, [access]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(term) ||
        (item.route || '').toLowerCase().includes(term) ||
        (item.app_slug || '').toLowerCase().includes(term),
    );
  }, [items, search]);

  const grouped = useMemo(() => {
    const groups: { key: string; label: string; items: NavItem[] }[] = [];
    const index = new Map<string, { key: string; label: string; items: NavItem[] }>();
    filtered.forEach((item) => {
      if (!index.has(item.group_key)) {
        const group = { key: item.group_key, label: item.group_label, items: [] as NavItem[] };
        index.set(item.group_key, group);
        groups.push(group);
      }
      index.get(item.group_key)?.items.push(item);
    });
    return groups;
  }, [filtered]);

  const selectedType = types.find((type) => type.id === selected) || null;
  const grantedCount = selected != null ? countsByType.get(selected) || 0 : 0;

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden mb-6">
      {/* En-tête */}
      <div className="px-5 md:px-6 py-4 border-b border-background-200/70 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold font-heading text-foreground-950">
            Menus de l’application mobile
          </h2>
          <p className="text-xs text-foreground-500 mt-1">
            Un clic suffit : chaque lien s’active ou se coupe pour un type de compte. L’application applique
            immédiatement ce réglage, sans nouvelle version à installer.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1 p-1 rounded-full bg-background-100 border border-background-200/70">
            {(['access', 'catalog'] as const).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setMode(key)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  mode === key
                    ? 'bg-background-50 text-foreground-950 border border-background-200/70'
                    : 'text-foreground-600 hover:text-foreground-900'
                }`}
              >
                {key === 'access' ? 'Accès par type' : 'Catalogue'}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={load}
            className="w-9 h-9 flex items-center justify-center rounded-md border border-background-200/70 text-foreground-500 hover:text-foreground-900 transition-colors cursor-pointer"
            title="Recharger"
          >
            <i className="ri-refresh-line"></i>
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`px-5 md:px-6 py-2.5 text-xs font-medium border-b ${
            notice.type === 'ok'
              ? 'bg-primary-50 text-primary-900 border-primary-100'
              : 'bg-accent-50 text-accent-900 border-accent-100'
          }`}
        >
          <i className={`${notice.type === 'ok' ? 'ri-check-line' : 'ri-error-warning-line'} mr-1`}></i>
          {notice.text}
        </div>
      )}

      {state === 'loading' && (
        <div className="px-5 md:px-6 py-8 flex items-center gap-3 text-sm text-foreground-600">
          <i className="ri-loader-4-line animate-spin"></i>
          Lecture du catalogue de menus…
        </div>
      )}

      {state === 'error' && (
        <div className="px-5 md:px-6 py-6">
          <div className="flex items-start gap-3 rounded-md border border-accent-200 bg-accent-50 px-4 py-3">
            <i className="ri-error-warning-line text-accent-900 mt-0.5"></i>
            <div className="min-w-0">
              <p className="text-sm text-foreground-800 break-words">{error}</p>
              <button
                type="button"
                onClick={load}
                className="mt-2 text-xs font-semibold text-accent-900 hover:underline cursor-pointer"
              >
                Réessayer
              </button>
            </div>
          </div>
        </div>
      )}

      {state === 'ready' && (
        <>
          {/* Barre de contrôle */}
          <div className="px-5 md:px-6 py-3.5 border-b border-background-200/60 flex flex-col lg:flex-row lg:items-center gap-3">
            {mode === 'access' ? (
              <div className="flex flex-wrap gap-2 flex-1 min-w-0">
                {types.map((type) => {
                  const active = type.id === selected;
                  return (
                    <button
                      key={type.id}
                      type="button"
                      onClick={() => setSelected(type.id)}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-foreground-950 text-background-50 border-foreground-950'
                          : 'bg-background-50 text-foreground-700 border-background-200/70 hover:bg-background-100'
                      }`}
                    >
                      {type.nom || `Type ${type.id}`}
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                          active ? 'bg-background-50/20 text-background-50' : 'bg-background-100 text-foreground-600'
                        }`}
                      >
                        {countsByType.get(type.id) || 0}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-secondary-100 text-secondary-900 text-[11px] font-semibold">
                  <i className="ri-list-settings-line"></i>
                  {items.length} liens au catalogue
                </span>
                <button
                  type="button"
                  onClick={openCreate}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <i className="ri-add-line"></i>
                  Nouveau lien
                </button>
              </div>
            )}

            <div className="relative w-full lg:w-64 shrink-0">
              <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher un lien…"
                className="w-full pl-9 pr-3 py-2 bg-background-50 border border-background-200/70 rounded-md text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 transition-colors"
              />
            </div>
          </div>

          {mode === 'access' && (
            <div className="px-5 md:px-6 py-2.5 border-b border-background-200/60 bg-background-100/60 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="text-[11px] text-foreground-600">
                <strong className="text-foreground-900">{grantedCount}</strong> lien
                {grantedCount > 1 ? 's' : ''} accordé{grantedCount > 1 ? 's' : ''} à{' '}
                <strong className="text-foreground-900">{selectedType?.nom || 'ce type de compte'}</strong>
              </span>
              {revision && (
                <span className="text-[11px] text-foreground-400">
                  · révision du {new Date(revision).toLocaleDateString('fr-FR')}
                </span>
              )}
            </div>
          )}

          <div className="px-5 md:px-6 py-4">
            {grouped.length === 0 ? (
              <div className="rounded-md border border-background-200/70 bg-background-100 px-4 py-5">
                <p className="text-sm text-foreground-700">Aucun lien ne correspond à cette recherche.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {grouped.map((group) => {
                  const groupItems = group.items;
                  const allOn = selected != null && groupItems.every((item) => isAllowed(selected, item.item_key));
                  return (
                    <div key={group.key} className="rounded-md border border-background-200/70 bg-background-50 overflow-hidden">
                      <div className="px-3.5 py-2.5 border-b border-background-200/60 flex items-center justify-between gap-2 bg-background-100/50">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-foreground-600 truncate">
                          {group.label}
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] text-foreground-400">{groupItems.length}</span>
                          {mode === 'access' && selected != null && (
                            <button
                              type="button"
                              onClick={() => toggleGroup(groupItems, selected)}
                              className="text-[11px] font-semibold text-primary-700 hover:text-primary-800 cursor-pointer whitespace-nowrap"
                            >
                              {allOn ? 'Tout couper' : 'Tout activer'}
                            </button>
                          )}
                        </div>
                      </div>
                      <ul className="divide-y divide-background-200/50">
                        {groupItems.map((item) => {
                          const allowed = selected != null && isAllowed(selected, item.item_key);
                          const rowKey = `${selected}|${item.item_key}`;
                          return (
                            <li
                              key={item.item_key}
                              className={`px-3.5 py-2 flex items-center gap-2.5 transition-colors ${
                                item.active ? '' : 'opacity-60'
                              }`}
                            >
                              <i className={`${item.icon || 'ri-link'} text-sm text-foreground-500 shrink-0`}></i>
                              <div className="flex-1 min-w-0">
                                <p className="text-xs font-medium text-foreground-900 truncate">{item.label}</p>
                                <p className="text-[10px] text-foreground-400 font-mono truncate">
                                  {item.route || (item.app_slug ? `app:${item.app_slug}` : '—')}
                                </p>
                              </div>

                              {mode === 'access' && selected != null ? (
                                <>
                                  {!item.active && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-background-200/70 text-foreground-600 text-[10px] font-semibold shrink-0">
                                      masqué
                                    </span>
                                  )}
                                  {item.kind === 'app' && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-accent-100 text-accent-900 text-[10px] font-semibold shrink-0">
                                      app
                                    </span>
                                  )}
                                  <Toggle
                                    checked={allowed}
                                    busy={busyKey === rowKey}
                                    onChange={() => toggleAccess(item, selected)}
                                    label={`${allowed ? 'Retirer' : 'Accorder'} « ${item.label} »`}
                                  />
                                </>
                              ) : (
                                <div className="flex items-center gap-1 shrink-0">
                                  <Toggle
                                    checked={item.active}
                                    busy={busyKey === `active|${item.item_key}`}
                                    onChange={() => toggleItemActive(item)}
                                    label={`${item.active ? 'Masquer' : 'Réactiver'} « ${item.label} » partout`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => openEdit(item)}
                                    className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:text-primary-700 hover:bg-primary-50 transition-colors cursor-pointer"
                                    title="Modifier le lien"
                                  >
                                    <i className="ri-edit-line text-sm"></i>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(item.item_key)}
                                    className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-400 hover:text-accent-700 hover:bg-accent-50 transition-colors cursor-pointer"
                                    title="Supprimer le lien"
                                  >
                                    <i className="ri-delete-bin-line text-sm"></i>
                                  </button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="px-5 md:px-6 py-3 border-t border-background-200/60 bg-background-100/50">
            <p className="text-[11px] text-foreground-500 leading-relaxed">
              <i className="ri-information-line mr-1"></i>
              Le catalogue est stocké côté serveur. Vous pouvez aussi le modifier directement dans la base :
              l’application lit ce catalogue à chaque ouverture et n’affiche jamais un lien qui n’est pas accordé.
            </p>
          </div>
        </>
      )}

      {/* Modale d'édition / création */}
      {draft && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/30" onClick={() => setDraft(null)}></div>
          <div className="relative bg-background-50 rounded-xl p-5 md:p-6 w-full max-w-md mx-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold font-heading text-foreground-950">
                {draftMode === 'create' ? 'Nouveau lien de menu' : 'Modifier le lien'}
              </h3>
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="w-8 h-8 flex items-center justify-center rounded-md bg-background-100 text-foreground-500 hover:text-foreground-900 transition-colors cursor-pointer"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-foreground-700 mb-1">Libellé *</label>
                <input
                  value={draft.label}
                  onChange={(e) => setDraft({ ...draft, label: e.target.value })}
                  className="w-full px-3 py-2 bg-background-50 border border-background-200/70 rounded-md text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                  placeholder="Ex : Mes rendez-vous"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-700 mb-1">Route</label>
                <input
                  value={draft.route}
                  onChange={(e) => setDraft({ ...draft, route: e.target.value })}
                  className="w-full px-3 py-2 bg-background-50 border border-background-200/70 rounded-md text-sm font-mono text-foreground-900 focus:outline-none focus:border-primary-300"
                  placeholder="/me/appointments"
                />
                <p className="text-[11px] text-foreground-400 mt-1">
                  Une route inconnue de l’application est ignorée sans bloquer le menu.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-foreground-700 mb-1">Icône</label>
                  <input
                    value={draft.icon}
                    onChange={(e) => setDraft({ ...draft, icon: e.target.value })}
                    className="w-full px-3 py-2 bg-background-50 border border-background-200/70 rounded-md text-sm font-mono text-foreground-900 focus:outline-none focus:border-primary-300"
                    placeholder="ri-link"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-foreground-700 mb-1">Ordre</label>
                  <input
                    type="number"
                    value={draft.sort_order}
                    onChange={(e) => setDraft({ ...draft, sort_order: e.target.value })}
                    className="w-full px-3 py-2 bg-background-50 border border-background-200/70 rounded-md text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-700 mb-1">Section</label>
                <input
                  value={draft.group_label}
                  onChange={(e) => setDraft({ ...draft, group_label: e.target.value })}
                  className="w-full px-3 py-2 bg-background-50 border border-background-200/70 rounded-md text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                  placeholder="Principal"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-foreground-700 mb-1">Description</label>
                <textarea
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  rows={2}
                  maxLength={200}
                  className="w-full px-3 py-2 bg-background-50 border border-background-200/70 rounded-md text-sm text-foreground-900 focus:outline-none focus:border-primary-300 resize-none"
                  placeholder="Courte description affichée dans l’application"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setDraft(null)}
                className="px-4 py-2 bg-background-100 text-foreground-700 rounded-full text-sm font-medium hover:bg-background-200/70 transition-colors cursor-pointer"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={saveDraft}
                disabled={busyKey === 'draft' || !draft.label.trim()}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary-500 text-background-50 rounded-full text-sm font-semibold hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {busyKey === 'draft' ? (
                  <i className="ri-loader-4-line animate-spin"></i>
                ) : (
                  <i className="ri-check-line"></i>
                )}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation de suppression */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center">
          <div className="absolute inset-0 bg-black/30" onClick={() => setDeleteTarget(null)}></div>
          <div className="relative bg-background-50 rounded-xl p-5 md:p-6 w-full max-w-sm mx-4">
            <h3 className="text-base font-bold font-heading text-foreground-950 mb-2">Supprimer ce lien ?</h3>
            <p className="text-sm text-foreground-600 mb-5">
              Il disparaîtra du catalogue et de tous les types de compte. Cette action est irréversible.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 bg-background-100 text-foreground-700 rounded-full text-sm font-medium cursor-pointer hover:bg-background-200/70 transition-colors"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => removeItem(deleteTarget)}
                disabled={busyKey === `delete|${deleteTarget}`}
                className="px-4 py-2 bg-accent-500 text-background-50 rounded-full text-sm font-semibold cursor-pointer hover:bg-accent-600 transition-colors disabled:opacity-60"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}