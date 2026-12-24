import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

interface TransferRow {
  id: number;
  sender_id: number;
  receiver_id: number;
  points: number;
  raison: string | null;
  created_at: string | null;
  idcommerce: number | null;
}

interface Props {
  /** users.id du commerce connecté : les points restent liés à ce commerce. */
  merchantId: number | null;
  /** users.id du client affiché. */
  clientUserId: number | null;
  /** Changez cette valeur pour forcer un rafraîchissement. */
  refreshKey?: number;
}

function formatDate(value: string | null): string {
  if (!value) return '-';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return '-';
  return parsed.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * LoyaltyTransferHistory — points de fidélité envoyés à un autre client
 * et reçus d'un autre client, uniquement pour CE commerce.
 * Lecture du journal `pointtransfers` (source : site + application).
 */
export default function LoyaltyTransferHistory({ merchantId, clientUserId, refreshKey = 0 }: Props) {
  const [rows, setRows] = useState<TransferRow[]>([]);
  const [names, setNames] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!merchantId || !clientUserId) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setFailed(false);
    try {
      const { data, error } = await supabase
        .from('pointtransfers')
        .select('id, sender_id, receiver_id, points, raison, created_at, idcommerce')
        .eq('idcommerce', merchantId)
        .or(`sender_id.eq.${clientUserId},receiver_id.eq.${clientUserId}`)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      const list = ((data || []) as TransferRow[]).filter(
        (row) => Number(row.points || 0) > 0,
      );
      setRows(list);

      const counterpartIds = [
        ...new Set(
          list
            .flatMap((row) => [Number(row.sender_id), Number(row.receiver_id)])
            .filter((id) => Number.isFinite(id) && id > 0 && id !== clientUserId),
        ),
      ];
      if (counterpartIds.length === 0) {
        setNames({});
        return;
      }
      const { data: users } = await supabase
        .from('users')
        .select('id, name, nomcommerce')
        .in('id', counterpartIds);
      const map: Record<number, string> = {};
      ((users || []) as { id: number; name?: string | null; nomcommerce?: string | null }[]).forEach((row) => {
        map[Number(row.id)] = row.nomcommerce || row.name || `Client #${row.id}`;
      });
      setNames(map);
    } catch {
      setRows([]);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [merchantId, clientUserId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const sent = rows
    .filter((row) => Number(row.sender_id) === clientUserId)
    .reduce((sum, row) => sum + Math.abs(Number(row.points || 0)), 0);
  const received = rows
    .filter((row) => Number(row.receiver_id) === clientUserId)
    .reduce((sum, row) => sum + Math.abs(Number(row.points || 0)), 0);

  return (
    <div className="rounded-lg border border-background-200/70 bg-background-50 overflow-hidden">
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-background-200/70">
        <span className="w-8 h-8 rounded-lg bg-secondary-100 text-secondary-700 flex items-center justify-center flex-shrink-0">
          <i className="ri-exchange-funds-line"></i>
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-bold text-foreground-950">Points transférés / reçus</h3>
          <p className="text-[11px] text-foreground-500">
            Envoyés : <span className="font-semibold text-secondary-700">{sent}</span>
            {' · '}Reçus : <span className="font-semibold text-accent-700">{received}</span>
            {' · '}uniquement chez ce commerce
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-background-100 border border-background-200/70 text-foreground-600 hover:bg-background-200/70 transition-colors cursor-pointer disabled:opacity-50 flex-shrink-0"
          title="Actualiser"
        >
          <i className={loading ? 'ri-loader-4-line animate-spin' : 'ri-refresh-line'}></i>
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <i className="ri-loader-4-line animate-spin text-xl text-foreground-400"></i>
        </div>
      ) : failed ? (
        <div className="flex flex-col items-center justify-center py-8 px-4 text-center gap-2">
          <p className="text-xs text-foreground-500">Impossible de charger les transferts de points.</p>
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-1.5 rounded-full bg-background-100 border border-background-200/70 text-[11px] font-medium text-foreground-700 hover:bg-background-200/70 transition-colors cursor-pointer"
          >
            Réessayer
          </button>
        </div>
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 px-4 text-center">
          <i className="ri-exchange-funds-line text-2xl text-foreground-300 mb-2"></i>
          <p className="text-xs text-foreground-500">
            Aucun point transféré ni reçu par ce client chez ce commerce.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-background-200/70">
          {rows.map((row) => {
            const isSent = Number(row.sender_id) === clientUserId;
            const counterpartId = isSent ? Number(row.receiver_id) : Number(row.sender_id);
            const counterpart = names[counterpartId] || `Client #${counterpartId}`;
            return (
              <li key={row.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 ${
                    isSent ? 'bg-secondary-100 text-secondary-700' : 'bg-accent-100 text-accent-700'
                  }`}
                >
                  <i className={isSent ? 'ri-arrow-right-up-line' : 'ri-arrow-left-down-line'}></i>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground-900 truncate">
                    {isSent ? `Envoyé à ${counterpart}` : `Reçu de ${counterpart}`}
                  </p>
                  <p className="text-[11px] text-foreground-400 truncate">
                    {formatDate(row.created_at)}
                    {row.raison ? ` · ${row.raison}` : ''}
                  </p>
                </div>
                <span
                  className={`text-sm font-bold flex-shrink-0 whitespace-nowrap ${
                    isSent ? 'text-secondary-700' : 'text-accent-600'
                  }`}
                >
                  {isSent ? '−' : '+'}
                  {Math.abs(Number(row.points || 0))} pts
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}