// ─────────────────────────────────────────────────────────────
// connectionDiagnostics — test RÉEL de la liaison navigateur ↔ Backend.
//
// Pourquoi ce module : quand un écran est vide, on ne peut pas savoir si
// « il n'y a pas de données », si « le serveur ne répond pas », si
// « l'origine du site n'est pas autorisée » ou si « on est limité en débit ».
// Ces quatre situations produisent pourtant des messages navigateur presque
// identiques (« Failed to fetch »).
//
// Ce module envoie donc, à la demande uniquement (jamais en boucle), trois
// requêtes LECTURE SEULE et en tire un verdict :
//
//   1. un précontrôle OPTIONS, comme le fait le navigateur avant un appel
//      portant des en-têtes d'authentification ;
//   2. une lecture réelle sur une table publique (aucune donnée privée) ;
//   3. une sonde « no-cors » : elle ne lit rien, mais elle dit si le domaine
//      répond du tout. C'est ce qui distingue
//        • « origine non autorisée » (le domaine répond, mais sans les
//          en-têtes CORS → le navigateur masque la réponse), de
//        • « domaine injoignable » (aucune réponse, réseau/DNS/blocage).
//
// Aucune écriture, aucune modification de données, aucun secret exposé.
// ─────────────────────────────────────────────────────────────

export type ConnectionVerdict =
  | 'ok'
  | 'cors'
  | 'unreachable'
  | 'throttle'
  | 'auth'
  | 'server'
  | 'offline'
  | 'unknown';

export interface DiagnosticStep {
  id: string;
  label: string;
  ok: boolean;
  status: number | null;
  ms: number;
  detail: string;
}

export interface DiagnosticReport {
  verdict: ConnectionVerdict;
  headline: string;
  explanation: string;
  advice: string;
  origin: string;
  backendHost: string;
  allowOrigin: string | null;
  reachableWithoutCors: boolean | null;
  steps: DiagnosticStep[];
  finishedAt: number;
}

const RAW_URL = (import.meta.env.VITE_PUBLIC_SUPABASE_URL as string) || '';
const BACKEND = RAW_URL.replace(/\/+$/, '');
const ANON_KEY = (import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY as string) || '';

/** Table publique interrogée : une seule colonne, une seule ligne. */
const PROBE_PATH = '/rest/v1/zifek?select=title&limit=1';

const TIMEOUT_MS = 12000;

export function backendHost(): string {
  try {
    return new URL(BACKEND).host;
  } catch {
    return BACKEND;
  }
}

export function currentOrigin(): string {
  if (typeof window === 'undefined') return '';
  return window.location.origin;
}

function timeoutSignal(): AbortSignal | undefined {
  try {
    const make = (AbortSignal as unknown as { timeout?: (ms: number) => AbortSignal }).timeout;
    if (typeof make === 'function') return make.call(AbortSignal, TIMEOUT_MS);
  } catch {
    /* navigateur sans AbortSignal.timeout */
  }
  return undefined;
}

interface TimedResult {
  response: Response | null;
  error: unknown;
  ms: number;
}

async function timed(run: (signal?: AbortSignal) => Promise<Response>): Promise<TimedResult> {
  const started = Date.now();
  try {
    const response = await run(timeoutSignal());
    return { response, error: null, ms: Date.now() - started };
  } catch (error) {
    return { response: null, error, ms: Date.now() - started };
  }
}

function corsHeader(response: Response | null): string | null {
  if (!response) return null;
  try {
    return response.headers.get('access-control-allow-origin');
  } catch {
    return null;
  }
}

/** Messages associés à chaque verdict — formulés pour être compris sans jargon. */
function narrative(
  verdict: ConnectionVerdict,
  origin: string,
  host: string,
  allowOrigin: string | null,
): { headline: string; explanation: string; advice: string } {
  switch (verdict) {
    case 'ok':
      return {
        headline: 'Liaison établie',
        explanation: 'Le serveur répond et autorise votre domaine. Les données doivent se charger normalement.',
        advice: 'Si un écran reste vide alors que ce test passe, le problème est propre à cet écran, pas à la connexion.',
      };
    case 'cors':
      return {
        headline: `Le domaine « ${origin} » n’est pas autorisé par le serveur`,
        explanation:
          `Le serveur répond bien, mais il ne renvoie pas l’en-tête qui autorise l’origine « ${origin} ». `
          + 'Le navigateur masque alors la réponse et affiche « blocked by CORS policy » ou « Failed to fetch ». '
          + 'Aucune modification du code du site ne peut corriger cela : l’autorisation se règle côté serveur.',
        advice:
          `Faites autoriser l’origine exacte « ${origin} » pour le backend ${host} `
          + '(réglages de domaine du projet et, si besoin, support Readdy). '
          + 'Une seule origine doit être listée, sans le « / » final.',
      };
    case 'unreachable':
      return {
        headline: 'Le serveur est injoignable depuis votre navigateur',
        explanation:
          'Aucune réponse n’est revenue, même sur la sonde qui ne demande aucune autorisation. '
          + 'Le domaine est donc bloqué avant d’atteindre le backend (DNS, antivirus, bloqueur de publicité, proxy d’entreprise).',
        advice:
          `Testez la même adresse depuis un autre réseau ou un partage de connexion mobile. `
          + 'Si elle fonctionne ailleurs, le blocage vient de votre réseau local, pas du site.',
      };
    case 'throttle':
      return {
        headline: 'Le serveur limite le débit (HTTP 429)',
        explanation:
          'Le serveur est en ligne et autorise votre domaine, mais il refuse temporairement la quantité de requêtes. '
          + 'Une réponse 429 sans en-têtes CORS apparaît dans la console comme une erreur CORS : c’est un symptôme, pas la cause.',
        advice:
          'Patientez quelques secondes. L’application ralentit d’elle-même puis reprend. '
          + 'Si cela se répète à chaque visite, ce test est à transmettre au support avec l’heure exacte.',
      };
    case 'auth':
      return {
        headline: 'Le serveur refuse les identifiants',
        explanation:
          'Le serveur répond et autorise votre domaine, mais rejette la clé publique utilisée par le site. '
          + 'C’est une question d’identifiants, pas de réseau.',
        advice: 'Vérifiez que le site publié utilise bien la clé publique du même projet backend.',
      };
    case 'server':
      return {
        headline: 'Le serveur répond mais en erreur',
        explanation:
          'La liaison passe, mais le serveur renvoie une erreur. Il est joignable : ce n’est ni un problème de CORS ni de débit.',
        advice: 'Consultez le journal système du back-office pour identifier la fonction ou la requête en cause.',
      };
    case 'offline':
      return {
        headline: 'Votre appareil est hors ligne',
        explanation: 'Le navigateur signale l’absence de connexion internet. Aucune requête ne peut aboutir.',
        advice: 'Reconnectez l’appareil, puis relancez le test.',
      };
    default:
      return {
        headline: 'Résultat indéterminé',
        explanation: allowOrigin
          ? `Le serveur a répondu, mais aucune lecture exploitable n’a pu être faite pour l’origine « ${origin} ».`
          : `Aucune conclusion nette pour l’origine « ${origin} ».`,
        advice: 'Relancez le test. Si le résultat reste identique, transmettez-le au support avec l’horodatage.',
      };
  }
}

/**
 * Exécute le diagnostic complet. À appeler sur action de l'administrateur
 * uniquement : trois requêtes, aucune écriture, aucune répétition.
 */
export async function runConnectionDiagnostics(): Promise<DiagnosticReport> {
  const origin = currentOrigin();
  const host = backendHost();
  const sampleUrl = `${BACKEND}${PROBE_PATH}`;
  const steps: DiagnosticStep[] = [];

  const baseHeaders: Record<string, string> = {
    apikey: ANON_KEY,
    authorization: `Bearer ${ANON_KEY}`,
  };

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const text = narrative('offline', origin, host, null);
    return {
      verdict: 'offline',
      ...text,
      origin,
      backendHost: host,
      allowOrigin: null,
      reachableWithoutCors: null,
      steps,
      finishedAt: Date.now(),
    };
  }

  // 1 ── Précontrôle OPTIONS (celui que le navigateur exécute avant un
  //      appel authentifié).
  const preflight = await timed((signal) => fetch(sampleUrl, {
    method: 'OPTIONS',
    cache: 'no-store',
    headers: {
      ...baseHeaders,
      'access-control-request-method': 'GET',
      'access-control-request-headers': 'apikey,authorization,content-type',
    },
    signal,
  }));

  const preAllow = corsHeader(preflight.response);
  steps.push({
    id: 'preflight',
    label: 'Précontrôle OPTIONS',
    ok: Boolean(preflight.response && preflight.response.status < 400 && preAllow),
    status: preflight.response ? preflight.response.status : null,
    ms: preflight.ms,
    detail: preflight.response
      ? `HTTP ${preflight.response.status}${preAllow ? ` · origine autorisée (${preAllow})` : ' · en-tête CORS absent'}`
      : 'Aucune réponse',
  });

  // 2 ── Lecture réelle d'une ligne publique.
  const read = await timed((signal) => fetch(sampleUrl, {
    cache: 'no-store',
    headers: { ...baseHeaders, accept: 'application/json' },
    signal,
  }));

  const allowOrigin = corsHeader(read.response);
  let rowsRead: number | null = null;
  if (read.response && read.response.ok) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const body = await read.response.clone().json();
      rowsRead = Array.isArray(body) ? body.length : null;
    } catch {
      rowsRead = null;
    }
  }

  steps.push({
    id: 'read',
    label: 'Lecture de test (table zifek, 1 ligne)',
    ok: Boolean(read.response && read.response.ok),
    status: read.response ? read.response.status : null,
    ms: read.ms,
    detail: read.response
      ? `HTTP ${read.response.status}${rowsRead != null ? ` · ${rowsRead} ligne(s) reçue(s)` : ''}${allowOrigin ? '' : ' · en-tête CORS absent'}`
      : 'Aucune réponse — le navigateur a masqué la réponse',
  });

  // 3 ── Sonde « no-cors » : le domaine répond-il seulement ?
  //      La clé passe en paramètre d'URL car un en-tête personnalisé
  //      déclencherait justement le contrôle CORS que l'on veut contourner.
  const probeUrl = `${sampleUrl}&apikey=${encodeURIComponent(ANON_KEY)}`;
  const reach = await timed((signal) => fetch(probeUrl, { mode: 'no-cors', cache: 'no-store', signal }));
  const reachableWithoutCors = Boolean(reach.response);
  steps.push({
    id: 'reachability',
    label: 'Joignabilité du domaine (sans CORS)',
    ok: reachableWithoutCors,
    status: reach.response ? reach.response.status : null,
    ms: reach.ms,
    detail: reachableWithoutCors
      ? 'Le domaine répond : le serveur est en ligne.'
      : 'Le domaine ne répond pas du tout depuis ce navigateur.',
  });

  const status = read.response ? read.response.status : null;
  let verdict: ConnectionVerdict = 'unknown';
  if (read.response && read.response.ok) {
    verdict = 'ok';
  } else if (status === 429) {
    verdict = 'throttle';
  } else if (status === 401 || status === 403) {
    verdict = 'auth';
  } else if (status !== null) {
    verdict = 'server';
  } else if (reachableWithoutCors) {
    // Le serveur répond, mais la lecture authentifiée est masquée par le
    // navigateur : c'est la signature exacte d'une origine non autorisée.
    verdict = 'cors';
  } else if (reach.error) {
    verdict = 'unreachable';
  }

  const text = narrative(verdict, origin, host, allowOrigin);

  return {
    verdict,
    ...text,
    origin,
    backendHost: host,
    allowOrigin,
    reachableWithoutCors,
    steps,
    finishedAt: Date.now(),
  };
}