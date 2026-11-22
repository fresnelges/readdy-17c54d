// ─────────────────────────────────────────────────────────────
// backendStatus — état de connexion au Backend, en mode PASSIF.
//
// ⚠️ DÉCISION IMPORTANTE : cette brique ne lance plus AUCUNE requête.
//   Les versions précédentes entretenaient une sonde réseau (requête toutes
//   les 2 à 30 secondes, indéfiniment) pour « savoir » si le serveur
//   répondait. Sur un site servi depuis un autre domaine que le Backend,
//   chaque sonde déclenchait une vérification CORS supplémentaire : cette
//   boucle consommait des connexions et faisait échouer les vraies requêtes
//   des pages (`Failed to fetch` en rafale).
//
//   Désormais, l'état est déduit uniquement des événements réels du
//   navigateur (retour du réseau, retour sur l'onglet). Aucune requête
//   supplémentaire n'est générée : les pages chargent leurs données
//   normalement, et le client standard du Backend gère les nouvelles
//   tentatives utiles.
// ─────────────────────────────────────────────────────────────

export interface BackendStatus {
  online: boolean;
  checking: boolean;
  lastError: string;
  endpoint: string;
  lastCheckAt: number;
  attempts: number;
}

const INITIAL: BackendStatus = {
  online: true,
  checking: false,
  lastError: '',
  endpoint: '',
  lastCheckAt: 0,
  attempts: 0,
};

let state: BackendStatus = { ...INITIAL };
const listeners = new Set<(status: BackendStatus) => void>();

function publish(patch: Partial<BackendStatus>): void {
  state = { ...state, ...patch };
  listeners.forEach((listener) => {
    try {
      listener(state);
    } catch {
      /* un abonné défaillant ne doit pas bloquer les autres */
    }
  });
}

/**
 * Compatibilité : indique simplement que l'appareil est en ligne.
 * Aucune requête réseau n'est émise.
 */
export async function checkBackend(): Promise<boolean> {
  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  publish({ online, checking: false, lastCheckAt: Date.now() });
  return online;
}

/** Compatibilité : même comportement passif. */
export function retryBackendNow(): Promise<boolean> {
  return checkBackend();
}

export function subscribeBackendStatus(listener: (status: BackendStatus) => void): () => void {
  listeners.add(listener);
  listener(state);
  return () => {
    listeners.delete(listener);
  };
}

export function getBackendStatus(): BackendStatus {
  return state;
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    publish({ online: true, lastError: '', attempts: 0, lastCheckAt: Date.now() });
    // Les pages à l'écoute rechargent leurs données d'elles-mêmes.
    window.dispatchEvent(new Event('zifek:backend-back'));
  });

  window.addEventListener('offline', () => {
    publish({ online: false, lastError: 'Appareil hors ligne', lastCheckAt: Date.now() });
  });
}