// ─────────────────────────────────────────────────────────────
// backendFetch — régulateur réseau du client Backend.
//
// CONSTAT (traces navigateur réelles du 22/11) :
//   • le serveur répond « 429 Too Many Requests » ;
//   • une réponse 429 est renvoyée SANS les en-têtes CORS, donc le navigateur
//     l'affiche comme « blocked by CORS policy ». Le CORS n'est pas la cause :
//     c'est la conséquence de la limitation de débit.
//   • une vingtaine de requêtes partaient dans la même seconde au démarrage
//     (réglages, traductions, compteurs, badges, alertes…), et plusieurs
//     composants demandaient exactement la même chose en parallèle.
//
// CE MODULE NE CHANGE RIEN AUX DONNÉES, IL RÉGULE LE DÉBIT :
//   1. débit limité : un espacement minimal entre deux départs de requête,
//      en plus d'un plafond de requêtes simultanées ;
//   2. lectures identiques partagées : deux composants qui demandent la même
//      URL en même temps n'émettent qu'une seule requête ;
//   3. cache très court (quelques secondes) pour les lectures de référence,
//      vidé dès qu'une écriture a lieu — jamais de donnée périmée après une
//      modification ;
//   4. sur 429, tout le trafic est ralenti globalement (respect de
//      « Retry-After ») au lieu d'être rejoué en rafale ;
//   5. les écritures ne sont JAMAIS rejouées ni mises en cache.
// ─────────────────────────────────────────────────────────────

/** Requêtes simultanées autorisées vers le Backend. */
const MAX_CONCURRENT = 2;

/** Espacement minimal entre deux départs de requête (ms) ≈ 4 req/s. */
const MIN_GAP_MS = 240;

/**
 * Démarrage progressif : les toutes premières secondes après le chargement
 * concentrent les demandes de référence (réglages, traductions, langues,
 * types de compte, badges…). On élargit volontairement l'espacement pendant
 * cette fenêtre pour éviter la rafale qui déclenche « 429 ».
 */
const BOOT_AT = Date.now();
const BOOT_WINDOW_MS = 14000;
const BOOT_GAP_MS = 320;

/**
 * Budget de rafale : quel que soit le nombre de composants qui demandent des
 * données à l'ouverture, on ne laisse jamais partir plus d'un petit nombre de
 * requêtes sur une courte fenêtre. Au-delà, les suivantes attendent leur tour.
 * C'est ce qui transforme une rafale de 25 requêtes instantanées (refusée par
 * le serveur avec « 429 ») en un flux régulier que le serveur accepte.
 */
const BURST_WINDOW_MS = 5000;
const BURST_MAX = 12;
const BURST_MAX_BOOT = 9;

/** Espacement maximal après limitation de débit (ms). */
const MAX_GAP_MS = 900;

/** Attente maximale en file avant abandon (ms). */
const MAX_QUEUE_WAIT_MS = 20000;

/** Durée maximale d'une requête avant abandon (ms). */
const REQUEST_TIMEOUT_MS = 30000;

/** Durée de vie du cache de lectures identiques (ms). */
const GET_CACHE_TTL_MS = 4000;

/**
 * Cache long pour les tables de RÉFÉRENCE : elles changent très rarement
 * (réglages du site, traductions, langues, types de compte, contenu de la
 * page d'accueil). Les relire toutes les 4 secondes multipliait les requêtes
 * sans jamais apporter d'information neuve. Toute écriture vide ce cache.
 */
const REFERENCE_CACHE_TTL_MS = 60000;
const REFERENCE_TABLES = [
  '/rest/v1/zifek',
  '/rest/v1/translations',
  '/rest/v1/languages',
  '/rest/v1/typecompte',
  '/rest/v1/homepage_content',
  '/rest/v1/websitedomain',
  '/rest/v1/company_profile',
  '/rest/v1/platform_payment_settings',
];

/** Durée de mise en cache d'une lecture selon la table visée. */
function cacheTtlFor(key: string): number {
  return REFERENCE_TABLES.some((t) => key.includes(t)) ? REFERENCE_CACHE_TTL_MS : GET_CACHE_TTL_MS;
}

/** Pauses de reprise après une limitation de débit (429). */
const THROTTLE_DELAYS_MS = [900, 2200];

/**
 * Échecs consécutifs qui ouvrent le disjoncteur.
 * Volontairement bas (3) : quand l'origine du site n'est pas autorisée par la
 * passerelle, TOUTES les requêtes échouent de façon identique. Continuer à
 * émettre ne répare rien et sature le navigateur — on laisse respirer.
 */
const BREAKER_THRESHOLD = 3;

/** Durée d'ouverture du disjoncteur (ms). */
const BREAKER_COOLDOWN_MS = 15000;

let activeCount = 0;
const waiters: Array<() => void> = [];

/** Chaîne qui garantit l'espacement régulier des départs de requête. */
let gateChain: Promise<void> = Promise.resolve();
/** Instant à partir duquel une nouvelle requête peut partir. */
let nextSlotAt = 0;
/** Départs récents, utilisés pour faire respecter le budget de rafale. */
const dispatchTimes: number[] = [];
/** Espacement courant, élargi après une limitation de débit. */
let currentGapMs = MIN_GAP_MS;

let consecutiveFailures = 0;
let breakerOpenUntil = 0;
let backendDown = false;

/** Nature du dernier échec — exposée au diagnostic et à la surveillance. */
export type BackendFailureKind = 'none' | 'network' | 'throttle' | 'server' | 'auth';
let lastFailureKind: BackendFailureKind = 'none';
let lastFailureAt = 0;
let lastSuccessAt = 0;

/**
 * Échecs « sans aucune réponse HTTP » (statut 0). C'est la signature d'un
 * blocage CORS : la passerelle répond, mais sans les en-têtes qui autorisent
 * l'origine, donc le navigateur masque entièrement la réponse.
 * Au-delà de deux d'affilée, on cesse de réessayer : inutile de doubler le
 * trafic pendant une panne d'origine.
 */
let noResponseFailures = 0;

/** Lectures en cours, partagées entre composants (clé = méthode + URL). */
const inFlight = new Map<string, Promise<Response>>();
/** Cache très court des lectures, vidé à la moindre écriture. */
const readCache = new Map<string, { at: number; response: Response }>();

/** Prévient l'interface d'un changement d'état de la connexion au Backend. */
function announce(kind: 'down' | 'up', detail?: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(kind === 'down' ? 'zifek:backend-down' : 'zifek:backend-up', {
        detail: detail || '',
      }),
    );
  } catch {
    /* navigateur sans CustomEvent : sans conséquence */
  }
}

function breakerOpen(): boolean {
  return Date.now() < breakerOpenUntil;
}

function noteSuccess(): void {
  consecutiveFailures = 0;
  noResponseFailures = 0;
  breakerOpenUntil = 0;
  lastFailureKind = 'none';
  lastSuccessAt = Date.now();
  // Retour progressif à la cadence normale après un ralentissement.
  if (currentGapMs > MIN_GAP_MS) {
    currentGapMs = Math.max(MIN_GAP_MS, Math.round(currentGapMs * 0.94));
  }
  if (backendDown) {
    backendDown = false;
    announce('up');
  }
}

/** Un échec réel (coupure réseau, passerelle indisponible). */
function noteFailure(kind: Exclude<BackendFailureKind, 'none' | 'throttle' | 'auth'>): void {
  consecutiveFailures += 1;
  lastFailureKind = kind;
  lastFailureAt = Date.now();
  if (kind === 'network') noResponseFailures += 1;
  if (consecutiveFailures >= BREAKER_THRESHOLD) {
    breakerOpenUntil = Date.now() + BREAKER_COOLDOWN_MS;
    consecutiveFailures = 0;
    if (!backendDown) {
      backendDown = true;
      announce('down', kind);
    }
  }
}

/**
 * Limitation de débit : on ne compte PAS cela comme une panne (le serveur
 * répond, il demande seulement de ralentir). On élargit simplement l'espace
 * entre les requêtes, pour tout le monde, pendant la durée demandée.
 */
function noteThrottle(delayMs: number): void {
  consecutiveFailures = 0;
  lastFailureKind = 'throttle';
  lastFailureAt = Date.now();
  currentGapMs = Math.min(MAX_GAP_MS, Math.round(currentGapMs * 1.7));
  nextSlotAt = Math.max(nextSlotAt, Date.now() + delayMs);
}

function acquireConcurrency(): Promise<void> {
  if (activeCount < MAX_CONCURRENT) {
    activeCount += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    const waiter = (): void => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      const index = waiters.indexOf(waiter);
      if (index >= 0) waiters.splice(index, 1);
      const busy = new Error('NetworkError: trop de requêtes en attente');
      busy.name = 'NetworkError';
      reject(busy);
    }, MAX_QUEUE_WAIT_MS);
    waiters.push(waiter);
  });
}

function release(): void {
  activeCount = Math.max(0, activeCount - 1);
  const next = waiters.shift();
  if (next) {
    activeCount += 1;
    next();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/**
 * Attend son tour de départ : espacement régulier global, y compris après une
 * limitation de débit. C'est ce qui fait passer une rafale de 25 requêtes en
 * quelques secondes au lieu d'une fraction de seconde.
 */
function waitForSlot(): Promise<void> {
  const next = gateChain.then(async () => {
    const now = Date.now();
    const wait = Math.max(0, nextSlotAt - now);
    if (wait > 0) await sleep(wait);

    const booting = Date.now() - BOOT_AT < BOOT_WINDOW_MS;

    // Budget de rafale : on oublie les départs sortis de la fenêtre, puis on
    // patiente si le plafond est déjà atteint sur cette fenêtre.
    const cap = booting ? BURST_MAX_BOOT : BURST_MAX;
    while (dispatchTimes.length > 0 && Date.now() - dispatchTimes[0] >= BURST_WINDOW_MS) {
      dispatchTimes.shift();
    }
    if (dispatchTimes.length >= cap) {
      const waitUntil = dispatchTimes[0] + BURST_WINDOW_MS;
      const extra = Math.max(0, waitUntil - Date.now());
      if (extra > 0) await sleep(extra);
      while (dispatchTimes.length > 0 && Date.now() - dispatchTimes[0] >= BURST_WINDOW_MS) {
        dispatchTimes.shift();
      }
    }
    dispatchTimes.push(Date.now());

    // Pendant la fenêtre de démarrage, on garde un espacement plus large
    // même si le trafic s'est déjà apaisé.
    const gap = booting ? Math.max(currentGapMs, BOOT_GAP_MS) : currentGapMs;
    nextSlotAt = Date.now() + gap;
  });
  gateChain = next.catch(() => undefined);
  return next;
}

async function acquire(): Promise<void> {
  await acquireConcurrency();
  await waitForSlot();
}

/** Vrai si l'erreur traduit une coupure réseau (et non un refus du serveur). */
export function isNetworkError(error: unknown): boolean {
  if (!error) return false;
  const err = error as { name?: string; message?: string };
  const text = `${err.name || ''} ${err.message || String(error)}`.toLowerCase();
  return (
    text.includes('failed to fetch') ||
    text.includes('networkerror') ||
    text.includes('network request failed') ||
    text.includes('load failed') ||
    text.includes('fetch failed') ||
    text.includes('insufficient_resources') ||
    (err.name === 'TypeError' && text.includes('fetch'))
  );
}

function resolveMethod(input: unknown, init?: Record<string, unknown>): string {
  if (init && typeof init.method === 'string') return init.method.toUpperCase();
  if (input && typeof input === 'object' && 'method' in (input as Record<string, unknown>)) {
    const value = (input as Record<string, unknown>).method;
    if (typeof value === 'string') return value.toUpperCase();
  }
  return 'GET';
}

/**
 * La passerelle du Backend refuse le mode HEAD (503 constatés). On le
 * transforme en lecture normale : le total renvoyé reste identique
 * (en-tête `Content-Range`).
 */
function toGetRequest(
  input: unknown,
  init?: Record<string, unknown>,
): { request: unknown; options?: Record<string, unknown> } {
  const RequestCtor = (globalThis as unknown as {
    Request?: new (i: unknown, o: unknown) => unknown;
  }).Request;
  try {
    if (RequestCtor && input instanceof RequestCtor) {
      return { request: new RequestCtor(input, { ...(init || {}), method: 'GET' }) };
    }
  } catch {
    /* conversion impossible : on laisse la requête d'origine */
  }
  return { request: input, options: { ...(init || {}), method: 'GET' } };
}

function withTimeout(options?: Record<string, unknown>): Record<string, unknown> | undefined {
  const anyFn = (AbortSignal as unknown as { any?: (signals: AbortSignal[]) => AbortSignal }).any;
  const timeoutFn = (AbortSignal as unknown as { timeout?: (ms: number) => AbortSignal }).timeout;
  if (typeof timeoutFn !== 'function') return options;

  let deadline: AbortSignal;
  try {
    deadline = timeoutFn.call(AbortSignal, REQUEST_TIMEOUT_MS);
  } catch {
    return options;
  }

  const external = options?.signal as AbortSignal | undefined;
  if (!external) return { ...(options || {}), signal: deadline };
  if (typeof anyFn !== 'function') return options;
  try {
    return { ...(options || {}), signal: anyFn.call(AbortSignal, [external, deadline]) };
  } catch {
    return options;
  }
}

function shouldRetryStatus(status: number): boolean {
  return status === 502 || status === 503 || status === 504;
}

/** Adresse d'une requête, utilisée comme clé de partage des lectures. */
function requestUrl(input: unknown): string {
  if (typeof input === 'string') return input;
  const maybe = input as { url?: string };
  if (maybe && typeof maybe.url === 'string') return maybe.url;
  try {
    return String(input);
  } catch {
    return '';
  }
}

/**
 * Une lecture peut-elle être partagée ? Uniquement les tables de données
 * publiques, jamais l'authentification ni le stockage, et jamais quand
 * l'appelant a fourni son propre signal d'annulation (il pourrait annuler
 * la requête d'un autre composant).
 */
function shareable(key: string, hasSignal: boolean): boolean {
  if (hasSignal) return false;
  if (!key.includes('/rest/v1/')) return false;
  if (key.includes('/auth/v1/') || key.includes('/storage/v1/')) return false;
  return true;
}

function clearReadCache(): void {
  readCache.clear();
}

function readThrottleDelay(response: Response, attempt: number): number {
  const fallback = THROTTLE_DELAYS_MS[Math.min(attempt, THROTTLE_DELAYS_MS.length - 1)];
  const header = response.headers.get('retry-after');
  if (!header) return fallback;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) return Math.min(seconds * 1000, 6000);
  return fallback;
}

async function performFetch(
  request: unknown,
  options: Record<string, unknown> | undefined,
  retriable: boolean,
): Promise<Response> {
  const nativeFetch = globalThis.fetch as unknown as (a: unknown, b?: unknown) => Promise<Response>;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    // eslint-disable-next-line no-await-in-loop
    await acquire();
    let released = false;
    const done = (): void => {
      if (released) return;
      released = true;
      release();
    };

    try {
      // eslint-disable-next-line no-await-in-loop
      const response = await nativeFetch(request, options ? withTimeout(options) : undefined);

      // Limitation de débit : le serveur est vivant, il demande de ralentir.
      // On élargit la cadence globale ; pour une LECTURE, on retente après
      // l'attente imposée, ce qui rend la limitation invisible à l'écran.
      if (response.status === 429) {
        noteThrottle(readThrottleDelay(response, attempt));
        done();
        if (retriable && attempt < 2) {
          // eslint-disable-next-line no-continue
          continue;
        }
        return response;
      }

      if (retriable && attempt < 3 && !breakerOpen() && shouldRetryStatus(response.status)) {
        noteFailure('server');
        done();
        // eslint-disable-next-line no-await-in-loop
        await sleep(300 * (attempt + 1));
        continue;
      }

      // Le serveur a répondu : la liaison est établie. Un refus
      // d'autorisation n'est PAS une panne réseau, on ne réessaie jamais
      // et on n'ouvre pas le disjoncteur.
      noteSuccess();
      if (response.status === 401 || response.status === 403) {
        lastFailureKind = 'auth';
        lastFailureAt = Date.now();
      }
      return response;
    } catch (error) {
      lastError = error;
      done();
      const network = isNetworkError(error);
      noteFailure(network ? 'network' : 'server');
      // Aucune réponse HTTP : très souvent un blocage CORS ou un domaine
      // bloqué. Réessayer 350 ms plus tard ne répare rien et double le
      // trafic — on ne réessaie qu'une fois, et plus du tout si l'échec
      // sans réponse se répète.
      const canRetry = retriable && attempt < 1 && !breakerOpen() && network && noResponseFailures < 2;
      if (!canRetry) throw error;
      // eslint-disable-next-line no-await-in-loop
      await sleep(350);
    } finally {
      done();
    }
  }

  throw lastError || new Error('Requête impossible');
}

/**
 * Requête réseau régulée vers le Backend.
 * Lectures : partagées si identiques, mises en cache quelques secondes.
 * Écritures : une seule tentative, jamais rejouées, et elles vident le cache
 * de lecture pour qu'aucune donnée périmée ne subsiste.
 */
export async function scheduledFetch(
  input: unknown,
  init?: Record<string, unknown>,
): Promise<Response> {
  const method = resolveMethod(input, init);
  const retriable = method === 'GET';

  let request: unknown = input;
  let options: Record<string, unknown> | undefined = init;
  if (method === 'HEAD') {
    const converted = toGetRequest(input, init);
    request = converted.request;
    options = converted.options;
  }

  const key = `${method} ${requestUrl(request)}`;
  const hasSignal = Boolean(options && options.signal);
  const cacheable = method === 'GET' && shareable(key, hasSignal);

  if (cacheable) {
    const cached = readCache.get(key);
    if (cached && Date.now() - cached.at < cacheTtlFor(key)) {
      try {
        return cached.response.clone();
      } catch {
        readCache.delete(key);
      }
    }
    const pending = inFlight.get(key);
    if (pending) {
      try {
        return (await pending).clone();
      } catch {
        /* repli : on émet la requête normalement */
      }
    }
  }

  const run = performFetch(request, options, retriable);

  if (!cacheable) {
    const response = await run;
    if (method !== 'GET' && response.ok) clearReadCache();
    return response;
  }

  inFlight.set(key, run);
  try {
    const response = await run;
    if (response.ok && response.status !== 206) {
      try {
        readCache.set(key, { at: Date.now(), response: response.clone() });
      } catch {
        /* corps non clonable : on ne met pas en cache */
      }
    }
    try {
      return response.clone();
    } catch {
      return response;
    }
  } finally {
    inFlight.delete(key);
  }
}

/**
 * Le réseau est-il actuellement sous tension (panne ou limitation de débit) ?
 * Permet aux modules non essentiels (journalisation, sondes) de s'abstenir
 * d'émettre de nouvelles requêtes au lieu d'amplifier le problème.
 */
export function backendIsDegraded(): boolean {
  if (backendDown || breakerOpen()) return true;
  return nextSlotAt - Date.now() > 1200;
}

/** État courant de la file (diagnostic interne). */
export function backendQueueStats(): {
  active: number;
  waiting: number;
  limit: number;
  breakerOpen: boolean;
  backendDown: boolean;
  cachedReads: number;
  gapMs: number;
} {
  return {
    active: activeCount,
    waiting: waiters.length,
    limit: MAX_CONCURRENT,
    breakerOpen: breakerOpen(),
    backendDown,
    cachedReads: readCache.size,
    gapMs: currentGapMs,
  };
}

/**
 * Instantané de santé, SANS émettre la moindre requête.
 * Utilisé par le panneau de surveillance du back-office : il lit uniquement
 * l'état des dernières requêtes réelles de l'application.
 */
export interface BackendHealthSnapshot {
  reachable: boolean;
  failureKind: BackendFailureKind;
  lastFailureAt: number;
  lastSuccessAt: number;
  degraded: boolean;
  breakerOpen: boolean;
  active: number;
  waiting: number;
  cachedReads: number;
  gapMs: number;
}

export function getBackendHealth(): BackendHealthSnapshot {
  return {
    reachable: !backendDown && !breakerOpen(),
    failureKind: lastFailureKind,
    lastFailureAt,
    lastSuccessAt,
    degraded: backendIsDegraded(),
    breakerOpen: breakerOpen(),
    active: activeCount,
    waiting: waiters.length,
    cachedReads: readCache.size,
    gapMs: currentGapMs,
  };
}