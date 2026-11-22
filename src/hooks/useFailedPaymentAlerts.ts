import { useCallback, useEffect, useState } from 'react';

// ─────────────────────────────────────────────────────────────
// ⛔ HOOK DÉSACTIVÉ — 22/11
//
// Ce hook interrogeait `payment_attempt_logs` (dernières 24 h) en boucle
// depuis le back-office pour alimenter une pastille. Ces appels répétés
// faisaient partie des sources de réponses 429.
//
// Il est désormais INERTE : aucune requête réseau, aucun minuteur, aucun
// écouteur. Les journaux de paiement existants restent en base et les
// écritures effectuées pendant un vrai paiement ne sont pas touchées.
// ─────────────────────────────────────────────────────────────

export interface LastFailedPayment {
  id: number;
  provider: string;
  error_message: string | null;
  operator: string | null;
  created_at: string;
}

export default function useFailedPaymentAlerts(_pollMs = 60000, _enabled = true) {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    /* désactivé : aucune requête */
  }, []);

  return { count: 0, lastId: null as number | null, last: null as LastFailedPayment | null, loading, refresh };
}