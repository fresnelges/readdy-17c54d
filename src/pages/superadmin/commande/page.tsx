import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';

// ─────────────────────────────────────────────────────────────
// SuperAdmin — Commandes des commerçants
// Vue globale de toutes les commandes, avec mise à la corbeille
// (30 jours) puis restauration ou suppression définitive.
// ─────────────────────────────────────────────────────────────

interface OrderRow {
  id: number;
  titre: string | null;
  typecommande: string | null;
  idvendeur: number | null;
  nomclient: string | null;
  email: string | null;
  tel: string | null;
  ville: string | null;
  details: string | null;
  monaie: string | null;
  totalttc: string | null;
  date_time: string | null;
  statut_com_vendeur: string | null;
  methodepayment: string | null;
  deleted_at?: string | null;
  deleted_by?: number | null;
  days_left?: number;
}

interface MerchantInfo {
  id: number;
  name: string;
  commerce: string;
  email: string;
}

type TabKey = 'orders' | 'trash';

const TRASH_DAYS = 30;

function amount(value: string | null): number {
  const n = parseFloat(String(value ?? '0'));
  return Number.isNaN(n) ? 0 : n;
}

function formatDate(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

export default function SuperAdminCommandesPage() {
  const { user } = useAuth();
  const callerId = user?.id ?? 0;
  const [tab, setTab] = useState<TabKey>('orders');
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [trash, setTrash] = useState<OrderRow[]>([]);
  const [merchants, setMerchants] = useState<Record<string, MerchantInfo>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [merchantFilter, setMerchantFilter] = useState('all');
  const [pendingDelete, setPendingDelete] = useState<OrderRow | null>(null);
  const [pendingPurge, setPendingPurge] = useState<OrderRow | null>(null);

  const call = useCallback(
    async (action: string, extra: Record<string, unknown> = {}) => {
      const { data, error: fnError } = await supabase.functions.invoke('admin-data', {
        body: { action, callerId, ...extra },
      });
      if (fnError) throw new Error(fnError.message || 'Appel serveur impossible');
      if (data && typeof data === 'object' && 'error' in data) {
        throw new Error(String((data as { error: unknown }).error));
      }
      return (data || {}) as Record<string, unknown>;
    },
    [callerId],
  );

  const load = useCallback(async () => {
    if (!callerId) {
      setError("Vous devez être connecté pour consulter les commandes.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [ordersPayload, trashPayload] = await Promise.all([
        call('list-orders', { limit: 800 }),
        call('list-trash', { limit: 400 }),
      ]);
      setOrders((ordersPayload.orders as OrderRow[]) || []);
      setTrash((trashPayload.orders as OrderRow[]) || []);
      setMerchants({
        ...((trashPayload.merchants as Record<string, MerchantInfo>) || {}),
        ...((ordersPayload.merchants as Record<string, MerchantInfo>) || {}),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger les commandes.');
    } finally {
      setLoading(false);
    }
  }, [call, callerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const merchantOptions = useMemo(
    () => Object.values(merchants).sort((a, b) => (a.commerce || a.name).localeCompare(b.commerce || b.name)),
    [merchants],
  );

  const merchantLabel = (id: number | null): string => {
    if (!id) return '—';
    const m = merchants[String(id)];
    return m?.commerce || m?.name || `Commerce #${id}`;
  };

  const source = tab === 'orders' ? orders : trash;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return source.filter((o) => {
      if (merchantFilter !== 'all' && String(o.idvendeur) !== merchantFilter) return false;
      if (!q) return true;
      return `${o.id} ${o.nomclient || ''} ${o.email || ''} ${o.tel || ''} ${o.ville || ''} ${merchantLabel(o.idvendeur)}`
        .toLowerCase()
        .includes(q);
    });
  }, [source, search, merchantFilter, merchants]);

  const totals = useMemo(() => {
    const sum = filtered.reduce((acc, o) => acc + amount(o.totalttc), 0);
    return { count: filtered.length, sum };
  }, [filtered]);

  const flash = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 4500);
  };

  const moveToTrash = async () => {
    if (!pendingDelete) return;
    setBusy(true);
    setError('');
    try {
      await call('delete-order', { orderId: pendingDelete.id });
      setOrders((prev) => prev.filter((o) => o.id !== pendingDelete.id));
      setPendingDelete(null);
      await load();
      flash(`Commande #${pendingDelete.id} placée dans la corbeille (${TRASH_DAYS} jours).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  };

  const restore = async (order: OrderRow) => {
    setBusy(true);
    setError('');
    try {
      await call('restore-order', { orderId: order.id });
      setTrash((prev) => prev.filter((o) => o.id !== order.id));
      flash(`Commande #${order.id} restaurée.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restauration impossible.');
    } finally {
      setBusy(false);
    }
  };

  const purge = async () => {
    if (!pendingPurge) return;
    setBusy(true);
    setError('');
    try {
      await call('purge-order', { orderId: pendingPurge.id });
      setTrash((prev) => prev.filter((o) => o.id !== pendingPurge.id));
      setPendingPurge(null);
      flash(`Commande #${pendingPurge.id} supprimée définitivement.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusy(false);
    }
  };

  const purgeExpired = async () => {
    setBusy(true);
    setError('');
    try {
      const result = await call('purge-expired');
      flash(`${Number(result.purged) || 0} commande(s) expirée(s) supprimée(s) définitivement.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Purge impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-file-list-3-line text-primary-600"></i>
            Commandes des commerçants
          </h2>
          <p className="text-sm text-foreground-500 mt-1">
            Toutes les commandes de la plateforme. Les commandes supprimées restent {TRASH_DAYS} jours dans la corbeille.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70 self-start"
        >
          <i className="ri-refresh-line"></i>
          Actualiser
        </button>
      </div>

      {/* Onglets */}
      <div className="flex items-center gap-1 bg-background-100 rounded-full p-1 w-fit mb-4">
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            tab === 'orders' ? 'bg-background-50 text-foreground-950' : 'text-foreground-500 hover:text-foreground-800'
          }`}
        >
          <i className="ri-list-check-2"></i>
          Commandes
          <span className="px-1.5 rounded-full bg-background-200/70 text-[10px]">{orders.length}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('trash')}
          className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
            tab === 'trash' ? 'bg-background-50 text-foreground-950' : 'text-foreground-500 hover:text-foreground-800'
          }`}
        >
          <i className="ri-delete-bin-6-line"></i>
          Corbeille ({TRASH_DAYS} j)
          <span className="px-1.5 rounded-full bg-background-200/70 text-[10px]">{trash.length}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 mb-4">
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-3">
          <p className="text-[11px] text-foreground-500 mb-1">{tab === 'orders' ? 'Commandes affichées' : 'Éléments en corbeille'}</p>
          <p className="text-lg font-bold font-heading text-foreground-950 tabular-nums">{totals.count}</p>
        </div>
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-3">
          <p className="text-[11px] text-foreground-500 mb-1">Montant cumulé (toutes devises)</p>
          <p className="text-lg font-bold font-heading text-foreground-950 tabular-nums">
            {totals.sum.toLocaleString('fr-FR', { maximumFractionDigits: 2 })}
          </p>
        </div>
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-3 col-span-2 lg:col-span-1">
          <p className="text-[11px] text-foreground-500 mb-1">Commerçants concernés</p>
          <p className="text-lg font-bold font-heading text-foreground-950 tabular-nums">
            {new Set(filtered.map((o) => o.idvendeur)).size}
          </p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5 mb-4">
        <div className="relative flex-1 max-w-md">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un client, une commande, un commerce…"
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
          />
        </div>
        <select
          value={merchantFilter}
          onChange={(e) => setMerchantFilter(e.target.value)}
          className="h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-sm text-foreground-900 cursor-pointer focus:outline-none focus:border-primary-300 max-w-xs"
        >
          <option value="all">Tous les commerçants</option>
          {merchantOptions.map((m) => (
            <option key={m.id} value={String(m.id)}>
              {m.commerce || m.name || `Commerce #${m.id}`}
            </option>
          ))}
        </select>
        {tab === 'trash' && trash.length > 0 && (
          <button
            type="button"
            onClick={() => void purgeExpired()}
            disabled={busy}
            className="h-10 px-4 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-background-200/70 disabled:opacity-50 self-start"
            title={`Supprime définitivement les commandes en corbeille depuis plus de ${TRASH_DAYS} jours`}
          >
            <i className="ri-delete-bin-2-line mr-1"></i>
            Vider les expirées
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button onClick={() => setError('')} className="cursor-pointer" aria-label="Fermer">
            <i className="ri-close-line"></i>
          </button>
        </div>
      )}
      {notice && (
        <div className="mb-4 flex items-center gap-2 px-3 py-2.5 rounded-lg bg-accent-100 border border-accent-200 text-xs text-accent-900">
          <i className="ri-checkbox-circle-line"></i>
          {notice}
        </div>
      )}

      <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="w-14 h-14 rounded-full bg-background-100 flex items-center justify-center mb-3">
              <i className="ri-file-list-3-line text-xl text-foreground-400"></i>
            </div>
            <p className="text-sm text-foreground-600">
              {tab === 'trash' ? 'La corbeille est vide.' : 'Aucune commande ne correspond à ces filtres.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-foreground-400 border-b border-background-200/70">
                  <th className="py-2.5 px-4 font-semibold">#</th>
                  <th className="py-2.5 px-3 font-semibold">Commerçant</th>
                  <th className="py-2.5 px-3 font-semibold">Client</th>
                  <th className="py-2.5 px-3 font-semibold hidden md:table-cell">{tab === 'trash' ? 'Supprimée le' : 'Date'}</th>
                  <th className="py-2.5 px-3 font-semibold text-right">Montant</th>
                  <th className="py-2.5 px-3 font-semibold hidden lg:table-cell">Statut</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((o) => (
                  <tr key={o.id} className="border-b border-background-200/50 last:border-0 hover:bg-background-100/40">
                    <td className="py-2.5 px-4 text-xs text-foreground-400 whitespace-nowrap">#{o.id}</td>
                    <td className="py-2.5 px-3">
                      <div className="text-xs font-medium text-foreground-900 max-w-[180px] truncate">
                        {merchantLabel(o.idvendeur)}
                      </div>
                      {merchants[String(o.idvendeur)]?.email && (
                        <div className="text-[10px] text-foreground-400 max-w-[180px] truncate">
                          {merchants[String(o.idvendeur)].email}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-xs text-foreground-800 truncate max-w-[160px]">{o.nomclient || 'Client'}</div>
                      <div className="text-[10px] text-foreground-400 truncate max-w-[160px]">
                        {o.details || o.email || o.tel || '—'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-xs text-foreground-500 whitespace-nowrap hidden md:table-cell">
                      {tab === 'trash' ? formatDate(o.deleted_at || null) : formatDate(o.date_time)}
                      {tab === 'trash' && typeof o.days_left === 'number' && (
                        <span className="block text-[10px] text-foreground-400">{o.days_left} j restant(s)</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right text-xs font-semibold text-foreground-900 whitespace-nowrap">
                      {amount(o.totalttc).toLocaleString('fr-FR')} {o.monaie || 'MAD'}
                    </td>
                    <td className="py-2.5 px-3 hidden lg:table-cell">
                      <span className="inline-flex px-2 py-0.5 rounded-full bg-background-100 text-[10px] font-medium text-foreground-600 whitespace-nowrap">
                        {o.statut_com_vendeur || 'En attente'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      {tab === 'orders' ? (
                        <button
                          type="button"
                          onClick={() => setPendingDelete(o)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-red-50 text-red-600 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-red-100 transition-colors"
                          title="Mettre cette commande à la corbeille"
                        >
                          <i className="ri-delete-bin-line"></i>
                          Supprimer
                        </button>
                      ) : (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => void restore(o)}
                            disabled={busy}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-accent-100 text-accent-800 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-accent-200/70 disabled:opacity-50"
                          >
                            <i className="ri-arrow-go-back-line"></i>
                            Restaurer
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingPurge(o)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-red-50 text-red-600 text-[11px] font-semibold whitespace-nowrap cursor-pointer hover:bg-red-100"
                            title="Supprimer définitivement"
                          >
                            <i className="ri-close-circle-line"></i>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="mt-3 text-[11px] text-foreground-400 flex items-start gap-1.5">
        <i className="ri-information-line mt-0.5"></i>
        Supprimer une commande la retire immédiatement des statistiques et du compte du commerçant, mais elle reste
        récupérable {TRASH_DAYS} jours dans la corbeille avant suppression définitive.
      </p>

      {pendingDelete && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-foreground-950/50" onClick={() => setPendingDelete(null)} aria-hidden="true"></div>
          <div className="relative w-full max-w-md bg-background-50 rounded-xl border border-background-200/70 p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start gap-3 mb-3">
              <span className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center flex-shrink-0">
                <i className="ri-alert-line text-lg"></i>
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold font-heading text-foreground-950">Supprimer la commande #{pendingDelete.id} ?</h3>
                <p className="text-xs text-foreground-500 mt-0.5">
                  {merchantLabel(pendingDelete.idvendeur)} · {pendingDelete.nomclient || 'Client'}
                </p>
              </div>
            </div>
            <div className="rounded-lg bg-red-50/70 border border-red-200/60 px-3 py-2.5 text-[11px] text-red-700 mb-4">
              La commande sera retirée du compte du commerçant et ne sera plus comptabilisée. Elle restera
              récupérable <strong>{TRASH_DAYS} jours</strong> dans la corbeille.
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                disabled={busy}
                className="px-4 py-2.5 rounded-full bg-background-100 text-foreground-700 text-sm font-medium whitespace-nowrap cursor-pointer hover:bg-background-200/70 disabled:opacity-60"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void moveToTrash()}
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-red-600 text-white text-sm font-semibold whitespace-nowrap cursor-pointer hover:bg-red-700 disabled:opacity-60"
              >
                {busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-delete-bin-line"></i>}
                Mettre à la corbeille
              </button>
            </div>
          </div>
        </div>
      )}

      {pendingPurge && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-foreground-950/50" onClick={() => setPendingPurge(null)} aria-hidden="true"></div>
          <div className="relative w-full max-w-md bg-background-50 rounded-xl border border-background-200/70 p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start gap-3 mb-3">
              <span className="w-10 h-10 rounded-full bg-red-50 text-red-600 flex items-center justify-center flex-shrink-0">
                <i className="ri-alert-line text-lg"></i>
              </span>
              <div className="min-w-0">
                <h3 className="text-sm font-bold font-heading text-foreground-950">Supprimer définitivement #{pendingPurge.id} ?</h3>
                <p className="text-xs text-foreground-500 mt-0.5">Cette action est irréversible.</p>
              </div>
            </div>
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingPurge(null)}
                disabled={busy}
                className="px-4 py-2.5 rounded-full bg-background-100 text-foreground-700 text-sm font-medium whitespace-nowrap cursor-pointer hover:bg-background-200/70 disabled:opacity-60"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void purge()}
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-red-600 text-white text-sm font-semibold whitespace-nowrap cursor-pointer hover:bg-red-700 disabled:opacity-60"
              >
                {busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-close-circle-line"></i>}
                Supprimer définitivement
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}