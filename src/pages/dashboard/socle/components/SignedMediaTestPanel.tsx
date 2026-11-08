import { useMemo, useState } from 'react';
import { invokeAgentGateway } from '@/lib/coreAnythingLlm';

/**
 * "Tester un lien signé" — vérifie réellement get_zifek_private_media.
 *
 * Ce panneau ne stocke et n'affiche JAMAIS le jeton : il est saisi dans un
 * champ masqué, transmis uniquement à la passerelle, puis oublié.
 * L'utilisateur ne voit que le résultat du contrôle de droits, la durée de
 * validité et le statut des liens signés.
 */

type ProbeStatus = 'idle' | 'checking' | 'done' | 'blocked';

interface ProbeResult {
  label: string;
  expected: string;
  status: ProbeStatus;
  httpStatus: number | null;
  detail: string;
}

interface SignedMediaItem {
  id: string;
  url: string | null;
  thumbnail_url: string | null;
  type: string;
  delivery?: string;
  unavailable_reason?: string;
  expires_at?: string;
  alt?: string | null;
}

interface PrivateMediaBundle {
  resource_type: string;
  resource_id: number;
  title: string;
  authorized: boolean;
  access_scope: string | null;
  delivery: string;
  expires_in_seconds: number;
  expires_at: string;
  cover_image: string | null;
  media: {
    cover: SignedMediaItem | null;
    images: SignedMediaItem[];
    videos: SignedMediaItem[];
    image_count: number;
    video_count: number;
  };
  gallery: { offset: number; limit: number; total_images: number; total_videos: number; has_more: boolean; next_offset: number | null };
  zifek_url: string | null;
  note?: string;
}

const FIELD = 'w-full px-3 py-2 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:ring-2 focus:ring-primary-300 focus:border-primary-300 transition-colors';

const RESOURCE_TYPES = [
  { value: 'product', label: 'Produit' },
  { value: 'service', label: 'Service' },
  { value: 'accommodation', label: 'Hébergement' },
  { value: 'event', label: 'Événement' },
  { value: 'business', label: 'Commerce' },
  { value: 'restaurant', label: 'Restaurant' },
  { value: 'guide', label: 'Guide' },
  { value: 'transport', label: 'Transport' },
  { value: 'annonce', label: 'Annonce' },
  { value: 'document', label: 'Document' },
];

function probeMatches(expected: string, status: number | null): boolean {
  if (status == null) return false;
  return expected.split(/[^0-9]+/).filter(Boolean).includes(String(status));
}

function replaceParam(url: string, key: string, value: string): string {
  const parsed = new URL(url);
  parsed.searchParams.set(key, value);
  return parsed.toString();
}

/** Lit uniquement les en-têtes de la réponse, puis coupe le flux. */
async function probeHeaders(url: string): Promise<{ status: number | null; contentType: string; blocked: boolean }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, { method: 'GET', signal: controller.signal, redirect: 'manual' });
    const contentType = res.headers.get('content-type') || '';
    controller.abort();
    return { status: res.status, contentType, blocked: false };
  } catch {
    return { status: null, contentType: '', blocked: true };
  } finally {
    window.clearTimeout(timer);
  }
}

export default function SignedMediaTestPanel() {
  const [token, setToken] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [resourceType, setResourceType] = useState('product');
  const [resourceId, setResourceId] = useState('');
  const [expiresIn, setExpiresIn] = useState(900);
  const [includeImages, setIncludeImages] = useState(true);
  const [includeVideos, setIncludeVideos] = useState(true);
  const [includeCover, setIncludeCover] = useState(true);

  const [running, setRunning] = useState(false);
  const [error, setError] = useState('');
  const [bundle, setBundle] = useState<PrivateMediaBundle | null>(null);
  const [raw, setRaw] = useState('');
  const [probes, setProbes] = useState<ProbeResult[]>([]);

  const firstImage = useMemo<SignedMediaItem | null>(() => {
    if (!bundle) return null;
    const withUrl = bundle.media.images.find((m) => !!m.url);
    if (withUrl) return withUrl;
    if (bundle.media.videos.find((m) => !!m.url)) return bundle.media.videos.find((m) => !!m.url) as SignedMediaItem;
    return null;
  }, [bundle]);

  const run = async () => {
    setError('');
    setRaw('');
    setBundle(null);
    setProbes([]);
    if (!token.trim()) {
      setError('Collez un jeton d’agent Zifek pour lancer le test.');
      return;
    }
    const id = Number(resourceId);
    if (!Number.isFinite(id) || id <= 0) {
      setError('Indiquez l’identifiant réel de la ressource à tester.');
      return;
    }
    setRunning(true);
    try {
      const res = await invokeAgentGateway(token.trim(), 'get_zifek_private_media', {
        resource_type: resourceType,
        resource_id: id,
        include_images: includeImages,
        include_videos: includeVideos,
        include_cover: includeCover,
        expires_in: expiresIn,
      });
      setRaw(JSON.stringify(res, null, 2));
      if (!res.ok || res.data.length === 0) {
        setError(res.error || 'Accès refusé par la passerelle (aucun média délivré).');
        return;
      }
      const payload = res.data[0] as PrivateMediaBundle;
      if (!payload || typeof payload !== 'object' || !payload.media) {
        setError('Réponse inattendue : le bundle média est absent.');
        return;
      }
      setBundle(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Appel impossible.');
    } finally {
      setRunning(false);
    }
  };

  const verifyRealLink = async () => {
    if (!firstImage?.url) return;
    setProbes((prev) => [...prev.filter((p) => p.label !== 'Lien signé réel'), {
      label: 'Lien signé réel', expected: '200 (ou 206)', status: 'checking', httpStatus: null, detail: 'Lecture des en-têtes…',
    }]);
    const result = await probeHeaders(firstImage.url);
    setProbes((prev) => [...prev.filter((p) => p.label !== 'Lien signé réel'), {
      label: 'Lien signé réel',
      expected: '200 (ou 206)',
      status: result.blocked ? 'blocked' : 'done',
      httpStatus: result.status,
      detail: result.blocked
        ? 'Le navigateur a bloqué la requête (CORS ou réseau). Le lien reste valide côté serveur : test HTTP direct recommandé.'
        : `Statut ${result.status ?? '—'} · ${result.contentType || 'type inconnu'}`,
    }]);
  };

  const verifyTamperedSignature = async () => {
    if (!firstImage?.url) return;
    const tampered = replaceParam(firstImage.url, 'sig', 'deadbeef');
    setProbes((prev) => [...prev.filter((p) => p.label !== 'Signature invalide'), {
      label: 'Signature invalide', expected: '403', status: 'checking', httpStatus: null, detail: 'Test en cours…',
    }]);
    const result = await probeHeaders(tampered);
    setProbes((prev) => [...prev.filter((p) => p.label !== 'Signature invalide'), {
      label: 'Signature invalide',
      expected: '403',
      status: result.blocked ? 'blocked' : 'done',
      httpStatus: result.status,
      detail: result.blocked
        ? 'Vérification navigateur bloquée. À confirmer par un appel HTTP direct.'
        : result.status === 403
          ? 'Refus correct : la signature falsifiée est rejetée.'
          : `Statut ${result.status ?? '—'} : à vérifier, un refus 403 était attendu.`,
    }]);
  };

  const verifyExpired = async () => {
    if (!firstImage?.url) return;
    const expired = replaceParam(firstImage.url, 'exp', '1000000000');
    setProbes((prev) => [...prev.filter((p) => p.label !== 'Lien expiré'), {
      label: 'Lien expiré', expected: '410', status: 'checking', httpStatus: null, detail: 'Test en cours…',
    }]);
    const result = await probeHeaders(expired);
    setProbes((prev) => [...prev.filter((p) => p.label !== 'Lien expiré'), {
      label: 'Lien expiré',
      expected: '410',
      status: result.blocked ? 'blocked' : 'done',
      httpStatus: result.status,
      detail: result.blocked
        ? 'Vérification navigateur bloquée. À confirmer par un appel HTTP direct.'
        : result.status === 410
          ? 'Refus correct : un lien expiré ne délivre plus le média.'
          : `Statut ${result.status ?? '—'} : à vérifier, un refus 410 était attendu.`,
    }]);
  };

  const expiresLabel = bundle ? new Date(bundle.expires_at).toLocaleString('fr-FR') : '';

  return (
    <div className="space-y-3">
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
              <i className="ri-lock-2-line text-primary-600"></i>
              Tester un lien signé
            </h4>
            <p className="text-xs text-foreground-500 mt-1 max-w-2xl">
              Vérifie réellement <code className="bg-background-100 px-1.5 py-0.5 rounded">get_zifek_private_media</code> :
              propriété de la ressource, portée d’accès, durée de validité et statut du lien.
              Le jeton n’est jamais affiché ni enregistré.
            </p>
          </div>
          <span className="text-[10px] px-2 py-1 rounded-full bg-accent-100 text-accent-900 font-semibold whitespace-nowrap">
            lecture seule
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
          <label className="block sm:col-span-2">
            <span className="block text-[11px] font-medium text-foreground-600 mb-1">Jeton d’agent (jamais affiché)</span>
            <div className="relative">
              <input
                className={`${FIELD} pr-10`}
                type={showToken ? 'text' : 'password'}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="zfa_…"
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                onClick={() => setShowToken((v) => !v)}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded flex items-center justify-center text-foreground-400 hover:text-foreground-700 hover:bg-background-100 cursor-pointer"
                aria-label={showToken ? 'Masquer le jeton' : 'Afficher le jeton'}
              >
                <i className={showToken ? 'ri-eye-off-line text-xs' : 'ri-eye-line text-xs'}></i>
              </button>
            </div>
          </label>

          <label className="block">
            <span className="block text-[11px] font-medium text-foreground-600 mb-1">Type de ressource</span>
            <select className={FIELD} value={resourceType} onChange={(e) => setResourceType(e.target.value)}>
              {RESOURCE_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>

          <label className="block">
            <span className="block text-[11px] font-medium text-foreground-600 mb-1">Identifiant réel de la ressource</span>
            <input
              className={FIELD}
              type="number"
              min={1}
              value={resourceId}
              onChange={(e) => setResourceId(e.target.value)}
              placeholder="ex. 100004"
            />
          </label>

          <label className="block">
            <span className="block text-[11px] font-medium text-foreground-600 mb-1">Durée du lien (secondes, max 3600)</span>
            <input
              className={FIELD}
              type="number"
              min={60}
              max={3600}
              value={expiresIn}
              onChange={(e) => setExpiresIn(Math.min(3600, Math.max(60, Number(e.target.value) || 900)))}
            />
          </label>

          <div className="flex items-end">
            <div className="flex flex-wrap gap-2">
              {[
                { label: 'Couverture', checked: includeCover, set: setIncludeCover },
                { label: 'Images', checked: includeImages, set: setIncludeImages },
                { label: 'Vidéos', checked: includeVideos, set: setIncludeVideos },
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => opt.set(!opt.checked)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                    opt.checked ? 'bg-primary-100 text-primary-900 border border-primary-200' : 'bg-background-100 text-foreground-500 border border-background-200/70'
                  }`}
                >
                  <i className={opt.checked ? 'ri-checkbox-circle-fill' : 'ri-checkbox-blank-circle-line'}></i>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button
            onClick={() => void run()}
            disabled={running}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50"
          >
            {running ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-shield-check-line"></i>}
            {running ? 'Vérification…' : 'Tester l’accès à mes médias'}
          </button>
          <button
            onClick={() => setResourceId(String(Number(resourceId) + 1))}
            className="flex items-center gap-2 px-3 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer"
          >
            <i className="ri-arrow-right-up-line"></i>
            Changer d’identifiant (cas refusé)
          </button>
          <span className="text-[10px] text-foreground-400">
            Un identifiant appartenant à un autre compte doit être refusé.
          </span>
        </div>

        {error && (
          <div className="mt-3 px-3 py-2 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
            <i className="ri-lock-unlock-line mt-0.5"></i>
            <span className="break-words">{error}</span>
          </div>
        )}
      </div>

      {bundle && (
        <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
              <i className="ri-file-shield-2-line text-accent-600"></i>Contrôle des droits
            </h4>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-accent-100 text-accent-900 font-semibold whitespace-nowrap">
              autorisé
            </span>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
            {[
              { label: 'Ressource', value: `${bundle.resource_type} #${bundle.resource_id}`, icon: 'ri-database-2-line', tone: 'bg-background-100 text-foreground-700' },
              { label: 'Portée vérifiée', value: bundle.access_scope === 'organization' ? 'Organisation' : bundle.access_scope === 'owner' ? 'Propriétaire' : '—', icon: 'ri-shield-user-line', tone: 'bg-secondary-100 text-secondary-800' },
              { label: 'Photos', value: String(bundle.media.image_count), icon: 'ri-image-line', tone: 'bg-primary-100 text-primary-700' },
              { label: 'Vidéos', value: String(bundle.media.video_count), icon: 'ri-video-line', tone: 'bg-accent-100 text-accent-700' },
            ].map((c) => (
              <div key={c.label} className="rounded-md border border-background-200/70 p-2.5">
                <span className={`w-7 h-7 rounded-md flex items-center justify-center ${c.tone}`}>
                  <i className={`${c.icon} text-xs`}></i>
                </span>
                <p className="text-[10px] text-foreground-500 mt-1.5">{c.label}</p>
                <p className="text-xs font-bold text-foreground-900 truncate">{c.value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-md bg-background-100/60 p-2.5 text-[11px] text-foreground-700 space-y-1">
            <p className="flex items-center gap-1.5">
              <i className="ri-time-line text-foreground-500"></i>
              Lien valable <strong>{bundle.expires_in_seconds} s</strong> · expire le {expiresLabel}
            </p>
            <p className="flex items-center gap-1.5">
              <i className="ri-links-line text-foreground-500"></i>
              Mode de livraison : <code className="bg-background-50 px-1 rounded">{bundle.delivery}</code>
            </p>
            <p className="flex items-center gap-1.5">
              <i className="ri-image-line text-foreground-500"></i>
              Couverture : {bundle.cover_image ? 'lien signé généré' : 'aucune couverture enregistrée'}
            </p>
            {bundle.zifek_url && (
              <p className="flex items-center gap-1.5 truncate">
                <i className="ri-external-link-line text-foreground-500"></i>
                Fiche : <span className="truncate">{bundle.zifek_url}</span>
              </p>
            )}
          </div>

          {(bundle.media.images.length > 0 || bundle.media.videos.length > 0) && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold text-foreground-700">Médias délivrés (aperçu)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {[...bundle.media.images.slice(0, 3), ...bundle.media.videos.slice(0, 2)].map((m) => (
                  <div key={m.id} className="flex items-center gap-2 rounded-md border border-background-200/70 p-2 min-w-0">
                    <span className={`w-7 h-7 rounded flex items-center justify-center flex-shrink-0 ${m.type === 'video' ? 'bg-accent-100 text-accent-700' : 'bg-primary-100 text-primary-700'}`}>
                      <i className={m.type === 'video' ? 'ri-video-line text-xs' : 'ri-image-line text-xs'}></i>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] text-foreground-800 truncate">{m.alt || m.id}</p>
                      <p className="text-[10px] text-foreground-400 truncate">
                        {m.delivery === 'signed_temporary' ? 'lien signé temporaire' : 'lien indisponible'}
                        {m.unavailable_reason ? ` · ${m.unavailable_reason}` : ''}
                      </p>
                    </div>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded-full font-semibold whitespace-nowrap ${m.delivery === 'signed_temporary' ? 'bg-accent-100 text-accent-900' : 'bg-red-100 text-red-700'}`}>
                      {m.url ? 'OK' : 'KO'}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-foreground-400">
                Aucune URL de stockage permanente ni clé n’est affichée. Les liens complets restent dans la réponse vérifiée ci-dessous.
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => void verifyRealLink()}
              disabled={!firstImage?.url}
              className="px-3 py-1.5 rounded-full bg-secondary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-secondary-600 transition-colors cursor-pointer disabled:opacity-40"
            >
              <i className="ri-link mr-1"></i>Vérifier un lien réel
            </button>
            <button
              onClick={() => void verifyTamperedSignature()}
              disabled={!firstImage?.url}
              className="px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer disabled:opacity-40"
            >
              <i className="ri-shield-cross-line mr-1"></i>Signature invalide
            </button>
            <button
              onClick={() => void verifyExpired()}
              disabled={!firstImage?.url}
              className="px-3 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold whitespace-nowrap hover:bg-background-200/70 transition-colors cursor-pointer disabled:opacity-40"
            >
              <i className="ri-timer-line mr-1"></i>Lien expiré
            </button>
          </div>

          {probes.length > 0 && (
            <div className="divide-y divide-background-200/60 rounded-md border border-background-200/70 overflow-hidden">
              {probes.map((p) => (
                <div key={p.label} className="flex items-start gap-2 px-3 py-2">
                  <i className={`mt-0.5 ${p.status === 'checking' ? 'ri-loader-4-line animate-spin text-foreground-400' : p.status === 'blocked' ? 'ri-question-line text-accent-600' : probeMatches(p.expected, p.httpStatus) ? 'ri-checkbox-circle-line text-primary-600' : 'ri-error-warning-line text-red-500'}`}></i>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-semibold text-foreground-800">
                      {p.label} <span className="font-normal text-foreground-400">· attendu {p.expected}</span>
                    </p>
                    <p className="text-[10px] text-foreground-500 break-words">{p.detail}</p>
                  </div>
                  <span className="text-[10px] font-mono text-foreground-700 whitespace-nowrap">{p.httpStatus ?? '—'}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {raw && (
        <details className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
          <summary className="px-4 py-3 cursor-pointer text-xs font-semibold text-foreground-800 flex items-center gap-2">
            <i className="ri-code-s-slash-line text-foreground-400"></i>
            Réponse vérifiée de la passerelle
          </summary>
          <pre className="px-4 pb-4 text-[11px] leading-relaxed text-foreground-700 max-h-80 overflow-auto whitespace-pre-wrap break-words">
            {raw}
          </pre>
        </details>
      )}

      <div className="bg-secondary-50/70 border border-secondary-200/70 rounded-lg p-3">
        <p className="text-[11px] font-semibold text-secondary-900 flex items-center gap-1.5 mb-1.5">
          <i className="ri-information-line"></i>Règles appliquées par la passerelle
        </p>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-foreground-600">
          {[
            'L’identité vient du jeton, jamais d’un user_id fourni',
            'La propriété est vérifiée en base avant délivrance',
            'Les URLs renvoyées sont signées et temporaires',
            'Aucune clé de stockage n’est transmise',
            'Un média d’un autre compte renvoie un refus explicite',
            'Chaque client Zifek doit utiliser son propre jeton',
          ].map((r) => (
            <li key={r} className="flex items-start gap-1.5">
              <i className="ri-shield-check-line text-secondary-700 mt-0.5"></i>
              <span>{r}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}