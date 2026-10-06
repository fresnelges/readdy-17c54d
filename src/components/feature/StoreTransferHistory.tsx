import { useCallback, useEffect, useState } from 'react';
import { formatDateTime, formatMoney } from '@/lib/credit';
import {
  getStoreTransferHistory,
  resolveCreditCustomerId,
  type StoreTransferMovement,
} from '@/lib/storeBalance';

interface Props {
  merchantId: number | null;
  /** Id du carnet de crédit si connu (évite une résolution). */
  creditCustomerId?: number | null;
  /** users.id du client — permet de résoudre le carnet si besoin. */
  clientUserId?: number | null;
  currency?: string;
  /** Changez cette valeur pour forcer un rafraîchissement. */
  refreshKey?: number;
  title?: string;
  className?: string;
}

/**
 * StoreTransferHistory — historique dédié des transferts de solde magasin
 * d'un client : mouvements sortants (envoyés) et entrants (reçus).
 */
export default function StoreTransferHistory({
  merchantId,
  creditCustomerId = null,
  clientUserId = null,
  currency = 'MAD',
  refreshKey = 0,
  title = 'Historique des transferts de solde magasin',
  className = '',
}: Props) {
  const [movements, setMovements] = useState<StoreTransferMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (merchantId == null) {
      setMovements([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    try {
      let creditId = creditCustomerId;
      if (creditId == null && clientUserId != null) {
        creditId = await resolveCreditCustomerId(merchantId, clientUserId);
      }
      if (creditId == null) {
        setMovements([]);
        return;
      }
      const rows = await getStoreTransferHistory(merchantId, creditId);
      setMovements(rows);
    } catch {
      setFailed(true);
      setMovements([]);
    } finally {
      setLoading(false);
    }
  }, [merchantId, creditCustomerId, clientUserId]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const sent = movements
    .filter((m) => m.type === 'transfer_out')
    .reduce((s, m) => s + Number(m.amount || 0), 0);
  const received = movements
    .filter((m) => m.type === 'transfer_in')
    .reduce((s, m) => s + Number(m.amount || 0), 0);

  return (
    <div className={`bg-background-50 border border-background-200/70 rounded-lg overflow-hidden ${className}`}>
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-background-200/70">
        <span className="w-8 h-8 rounded-lg bg-secondary-100 text-secondary-700 flex items-center justify-center flex-shrink-0">
          <i className="ri-exchange-funds-line"></i>
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-foreground-950 truncate">{title}</h3>
          <p className="text-[11px] text-foreground-500">
            Envoyé : <span className="font-medium text-secondary-700">{formatMoney(sent, currency)}</span>
            {' · '}Reçu : <span className="font-medium text-accent-700">{formatMoney(received, currency)}</span>
          </p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10">
          <i className="ri-loader-4-line animate-spin text-xl text-foreground-400"></i>
        </div>
      ) : failed ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <p className="text-sm text-foreground-500 mb-3">Impossible de charger l&apos;historique.</p>
          <button
            onClick={load}
            className="px-4 py-2 rounded-full bg-background-100 border border-background-200/70 text-xs font-medium text-foreground-700 hover:bg-background-200/70 transition-colors cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      ) : movements.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center px-4">
          <i className="ri-exchange-funds-line text-2xl text-foreground-300 mb-2"></i>
          <p className="text-sm text-foreground-500">Aucun transfert de solde magasin pour le moment.</p>
        </div>
      ) : (
        <div className="divide-y divide-background-200/70">
          {movements.map((m) => {
            const isOut = m.type === 'transfer_out';
            return (
              <div key={m.id} className="flex items-center gap-3 px-4 py-3">
                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                    isOut ? 'bg-secondary-100 text-secondary-700' : 'bg-accent-100 text-accent-700'
                  }`}
                >
                  <i className={isOut ? 'ri-arrow-right-up-line' : 'ri-arrow-left-down-line'}></i>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium text-foreground-900 truncate">
                    {isOut ? 'Solde envoyé' : 'Solde reçu'}
                    {m.description ? ` · ${m.description}` : ''}
                  </div>
                  <div className="text-[11px] text-foreground-400">{formatDateTime(m.created_at)}</div>
                </div>
                <div className={`text-sm font-bold flex-shrink-0 ${isOut ? 'text-secondary-700' : 'text-accent-600'}`}>
                  {isOut ? '−' : '+'}
                  {formatMoney(Math.abs(Number(m.amount || 0)), currency)}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}