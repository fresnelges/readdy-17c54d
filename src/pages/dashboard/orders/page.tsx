import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { getCommerceId } from '@/lib/ownership';

interface CommandeRow {
  id: number;
  titre: string | null;
  typecommande: string | null;
  nomclient: string | null;
  email: string | null;
  tel: string | null;
  adresse: string | null;
  ville: string | null;
  details: string | null;
  noteclient: string | null;
  monaie: string | null;
  totalttc: string | null;
  quantite: number | null;
  methodepayment: string | null;
  statut_com_vendeur: string | null;
  statut_com_client: string | null;
  date_time: string | null;
}

const STATUS_CONFIG: Record<string, { label: string; className: string }> = {
  'En attente': { label: 'En attente', className: 'bg-amber-100 text-amber-700' },
  'Confirmée': { label: 'Confirmée', className: 'bg-primary-100 text-primary-700' },
  'Préparation': { label: 'Préparation', className: 'bg-secondary-100 text-secondary-700' },
  'Expédiée': { label: 'Expédiée', className: 'bg-secondary-100 text-secondary-700' },
  'Livrée': { label: 'Livrée', className: 'bg-accent-100 text-accent-700' },
  'Annulée': { label: 'Annulée', className: 'bg-red-100 text-red-700' },
};

const STATUS_KEYS = ['En attente', 'Confirmée', 'Préparation', 'Expédiée', 'Livrée', 'Annulée'];

function statusOf(value: string | null): { label: string; className: string } {
  return STATUS_CONFIG[value || ''] || STATUS_CONFIG['En attente'];
}

function toAmount(value: string | number | null): number {
  const n = typeof value === 'number' ? value : parseFloat(String(value ?? '0'));
  return Number.isNaN(n) ? 0 : n;
}

export default function OrdersPage() {
  const { user } = useAuth();
  const { t } = useTranslation();
  const [orders, setOrders] = useState<CommandeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [expandedOrder, setExpandedOrder] = useState<number | null>(null);
  const { equivalence } = useDisplayCurrency(user?.monaie || 'MAD');

  const commerceId = getCommerceId(user);

  const fetchOrders = useCallback(async () => {
    if (!commerceId) return;
    setLoading(true);
    setError(null);
    try {
      let query = supabase
        .from('commande')
        .select('*')
        .eq('idvendeur', commerceId)
        .order('date_time', { ascending: false });

      if (statusFilter !== 'all') {
        query = query.eq('statut_com_vendeur', statusFilter);
      }

      const { data, error: fetchError } = await query;
      if (fetchError) throw fetchError;
      setOrders((data as CommandeRow[]) || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Erreur lors du chargement des commandes');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, commerceId]);

  useEffect(() => {
    if (user) fetchOrders();
  }, [fetchOrders, user]);

  const updateStatus = async (orderId: number, newStatus: string) => {
    const { error: updateError } = await supabase
      .from('commande')
      .update({ statut_com_vendeur: newStatus })
      .eq('id', orderId);
    if (!updateError) fetchOrders();
  };

  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">{t('orders.title', { defaultValue: 'Commandes' })}</h2>
          <p className="text-sm text-foreground-500 mt-1">{t('orders.subtitle', { defaultValue: 'Suivez et gérez toutes les commandes de votre boutique' })}</p>
        </div>
      </div>

      {/* Status filters */}
      <div className="flex flex-wrap gap-2 mb-6">
        {[{ value: 'all', label: t('orders.filter_all', { defaultValue: 'Toutes' }) }, ...STATUS_KEYS.map((s) => ({ value: s, label: s }))].map((f) => (
          <button
            key={f.value}
            onClick={() => setStatusFilter(f.value)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
              statusFilter === f.value
                ? 'bg-primary-50 text-primary-700 border border-primary-200'
                : 'bg-background-50 border border-background-200/70 text-foreground-600 hover:bg-background-100'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : error ? (
        <div className="flex flex-col items-center justify-center py-20">
          <i className="ri-error-warning-line text-4xl text-red-400 mb-3"></i>
          <p className="text-foreground-600 mb-3">{error}</p>
          <button onClick={fetchOrders} className="px-4 py-2 bg-primary-500 text-background-50 rounded-full text-sm font-medium cursor-pointer hover:bg-primary-600 transition-colors">
            {t('common.retry', { defaultValue: 'Réessayer' })}
          </button>
        </div>
      ) : orders.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 bg-background-50 border border-background-200/70 rounded-lg">
          <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mb-4">
            <i className="ri-file-list-3-line text-2xl text-foreground-400"></i>
          </div>
          <h3 className="text-lg font-semibold text-foreground-800 mb-1">{t('orders.empty', { defaultValue: 'Aucune commande' })}</h3>
          <p className="text-sm text-foreground-500">{t('orders.empty_hint', { defaultValue: 'Les commandes apparaîtront ici quand vous en recevrez' })}</p>
        </div>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => {
            const statusCfg = statusOf(order.statut_com_vendeur);
            const isExpanded = expandedOrder === order.id;
            const clientName = order.nomclient || 'Client';
            const total = toAmount(order.totalttc);
            const cur = order.monaie || user?.monaie || 'MAD';

            return (
              <div key={order.id} className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
                <div
                  className="flex flex-wrap items-center gap-3 px-5 py-4 cursor-pointer hover:bg-background-50/80 transition-colors"
                  onClick={() => setExpandedOrder(isExpanded ? null : order.id)}
                >
                  <div className="min-w-[80px]">
                    <span className="text-xs text-foreground-400">#{order.id}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-foreground-900 truncate">{clientName}</div>
                    <div className="text-xs text-foreground-500">
                      {order.date_time
                        ? new Date(order.date_time).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                        : '—'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-foreground-900 whitespace-nowrap">
                      {total.toLocaleString()} {cur}
                    </div>
                    {equivalence(total, cur) && (
                      <div className="text-[10px] text-foreground-400 whitespace-nowrap">{equivalence(total, cur)}</div>
                    )}
                  </div>
                  {order.typecommande === 'digital' && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap bg-primary-50 text-primary-700">
                      <i className="ri-download-cloud-2-line"></i>Digital
                    </span>
                  )}
                  <span className={`px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${statusCfg.className}`}>
                    {statusCfg.label}
                  </span>
                  <i className={`${isExpanded ? 'ri-arrow-up-s-line' : 'ri-arrow-down-s-line'} text-foreground-400`}></i>
                </div>

                {isExpanded && (
                  <div className="px-5 py-4 border-t border-background-200/70 bg-background-50/50">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4 text-sm">
                      {order.email && (
                        <div>
                          <span className="text-xs text-foreground-400 block">{t('orders.email', { defaultValue: 'Email' })}</span>
                          <span className="text-foreground-900 break-all">{order.email}</span>
                        </div>
                      )}
                      {order.tel && (
                        <div>
                          <span className="text-xs text-foreground-400 block">{t('orders.phone', { defaultValue: 'Téléphone' })}</span>
                          <span className="text-foreground-900">{order.tel}</span>
                        </div>
                      )}
                      {(order.ville || order.adresse) && (
                        <div>
                          <span className="text-xs text-foreground-400 block">Livraison</span>
                          <span className="text-foreground-900">{[order.adresse, order.ville].filter(Boolean).join(', ')}</span>
                        </div>
                      )}
                      <div>
                        <span className="text-xs text-foreground-400 block">{t('orders.payment', { defaultValue: 'Paiement' })}</span>
                        <span className="text-foreground-900 capitalize">{order.methodepayment || 'À convenir'}</span>
                      </div>
                      <div>
                        <span className="text-xs text-foreground-400 block">{t('orders.status', { defaultValue: 'Statut' })}</span>
                        <select
                          value={order.statut_com_vendeur || 'En attente'}
                          onChange={(e) => updateStatus(order.id, e.target.value)}
                          onClick={(e) => e.stopPropagation()}
                          className="text-xs bg-background-50 border border-background-200/70 rounded px-2 py-1 text-foreground-900 cursor-pointer focus:outline-none"
                        >
                          {STATUS_KEYS.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {order.details && (
                      <div className="mb-4">
                        <h4 className="text-xs font-semibold text-foreground-500 uppercase tracking-wider mb-2">{t('orders.items', { defaultValue: 'Articles' })}</h4>
                        <p className="text-sm text-foreground-800">{order.details}</p>
                      </div>
                    )}

                    {order.noteclient && (
                      <div className="mb-4 px-3 py-2 bg-background-100 rounded-lg">
                        <span className="text-xs text-foreground-400 block mb-0.5">Note du client</span>
                        <p className="text-sm text-foreground-700">{order.noteclient}</p>
                      </div>
                    )}

                    <div className="pt-3 border-t border-background-200/70 space-y-1 text-sm">
                      <div className="flex justify-between text-foreground-500">
                        <span>{t('orders.items', { defaultValue: 'Articles' })}</span>
                        <span>{order.quantite ?? 1}</span>
                      </div>
                      <div className="flex justify-between font-bold text-foreground-950 pt-1 border-t border-background-200/70">
                        <span>{t('orders.total', { defaultValue: 'Total' })}</span>
                        <span>{total.toLocaleString()} {cur}</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {orders.length > 0 && (
        <div className="flex items-center justify-between mt-4 text-sm text-foreground-500">
          <span>{orders.length} commande{orders.length > 1 ? 's' : ''}</span>
        </div>
      )}
    </div>
  );
}