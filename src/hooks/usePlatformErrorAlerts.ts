import { useCallback, useEffect, useState } from 'react';
import type { PlatformErrorAlert } from '@/lib/platformLogs';

// ─────────────────────────────────────────────────────────────
// ⛔ HOOK DÉSACTIVÉ — 22/11
//
// Ce hook interrogeait `platform_error_alerts` en boucle depuis toutes les
// pages du back-office (rafraîchissement automatique + événements). Ces
// appels répétés saturaient le backend et provoquaient des réponses 429.
//
// Il est désormais INERTE : aucune requête réseau, aucun minuteur, aucun
// écouteur d'événement. La signature de retour est conservée pour ne rien
// casser côté composants. Aucune donnée n'a été supprimée en base.
// ─────────────────────────────────────────────────────────────

const NO_ALERTS: PlatformErrorAlert[] = [];

export default function usePlatformErrorAlerts(_pollMs = 60000, _enabled = true) {
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(false);
  }, []);

  const refresh = useCallback(async () => {
    /* désactivé : aucune requête */
  }, []);

  const dismiss = useCallback((_id: number) => {
    /* désactivé */
  }, []);

  return { alerts: NO_ALERTS, count: 0, loading, error: null, refresh, dismiss };
}