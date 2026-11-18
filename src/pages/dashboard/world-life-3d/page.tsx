import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import WorldLifeApiHealthCard from '@/components/feature/WorldLifeApiHealthCard';
import WorldLifeApiStatsCard from '@/components/feature/WorldLifeApiStatsCard';
import { useAuth } from '@/hooks/useAuth';
import {
  ACCOUNT_TYPE_MAPPING,
  WL3D_API_BASE,
  WL3D_EVENTS,
  WL3D_PATHS,
  WL3D_ROUTES,
  WL3D_TERMS_VERSION,
  activatePartnership,
  getPartnership,
  getWorldLifeStats,
  partnershipStatusMeta,
  revokePartnership,
  updatePartnership,
  wl3dUrl,
  type PartnershipPermissions,
  type WorldLifePartnership,
  type WorldLifeStats,
} from '@/lib/worldLife';

const EMPTY_PERMISSIONS: PartnershipPermissions = {
  share_logo: true,
  share_products: true,
  share_services: true,
  share_address: false,
  share_phone: false,
};

const PERMISSION_FIELDS: { key: keyof PartnershipPermissions; label: string; desc: string; icon: string }[] = [
  { key: 'share_logo', label: 'Logo et image de couverture', desc: 'Le jeu peut afficher l’enseigne de votre boutique.', icon: 'ri-image-line' },
  { key: 'share_products', label: 'Produits publiés', desc: 'Les produits actifs de votre catalogue sont transmis.', icon: 'ri-shopping-bag-3-line' },
  { key: 'share_services', label: 'Services publiés', desc: 'Vos prestations de services sont transmises.', icon: 'ri-service-line' },
  { key: 'share_address', label: 'Adresse publique', desc: 'Nécessaire pour situer votre boutique dans la ville virtuelle.', icon: 'ri-map-pin-line' },
  { key: 'share_phone', label: 'Téléphone public', desc: 'Afficher votre numéro de contact dans le jeu.', icon: 'ri-phone-line' },
];

function formatDate(value: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

export default function WorldLife3DPage() {
  const { user } = useAuth();
  const ownerId = Number(user?.id || 0);

  const [partnership, setPartnership] = useState<WorldLifePartnership | null>(null);
  const [stats, setStats] = useState<WorldLifeStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [permissions, setPermissions] = useState<PartnershipPermissions>(EMPTY_PERMISSIONS);

  const load = useCallback(async () => {
    if (!ownerId) return;
    setLoading(true);
    setError('');
    try {
      const [row, counters] = await Promise.all([getPartnership(ownerId), getWorldLifeStats(ownerId)]);
      setPartnership(row);
      setStats(counters);
      setPermissions(
        row
          ? {
              share_logo: row.share_logo !== false,
              share_products: row.share_products !== false,
              share_services: row.share_services !== false,
              share_address: row.share_address === true,
              share_phone: row.share_phone === true,
            }
          : EMPTY_PERMISSIONS,
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Chargement impossible.');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const status = partnership?.status || 'not_registered';
  const meta = useMemo(() => partnershipStatusMeta(status), [status]);
  const isActive = status === 'active' || status === 'accepted';

  const flash = (text: string) => {
    setFeedback(text);
    window.setTimeout(() => setFeedback(''), 4000);
  };

  const activate = async () => {
    if (!ownerId) return;
    setBusy(true);
    setError('');
    try {
      await activatePartnership(ownerId, permissions);
      await load();
      flash('Participation activée : votre boutique est désormais éligible dans WORLD LIFE 3D.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Activation impossible.');
    } finally {
      setBusy(false);
    }
  };

  const togglePermission = async (key: keyof PartnershipPermissions) => {
    const next = { ...permissions, [key]: !permissions[key] };
    setPermissions(next);
    if (!partnership) return;
    try {
      await updatePartnership(ownerId, { [key]: next[key] });
      setPartnership({ ...partnership, [key]: next[key] });
    } catch {
      setError('La mise à jour de cette autorisation a échoué.');
    }
  };

  const revoke = async () => {
    setBusy(true);
    setError('');
    try {
      await revokePartnership(ownerId);
      setConfirmRevoke(false);
      await load();
      flash('Participation retirée. Votre boutique n’est plus transmise au jeu.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Retrait impossible.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(`${label} copié.`);
    } catch {
      setError('La copie automatique a échoué.');
    }
  };

  const card = 'bg-background-50 border border-background-200/70 rounded-lg';
  const openApiUrl = wl3dUrl('/openapi.json');

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto">
      <header className="mb-5">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="w-10 h-10 rounded-lg bg-primary-100 flex items-center justify-center">
            <i className="ri-earth-line text-primary-700 text-lg"></i>
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold font-heading text-foreground-950">WORLD LIFE 3D — Ma boutique dans le monde virtuel</h1>
            <p className="text-xs text-foreground-600 mt-0.5">
              Rendez votre boutique visible dans le jeu WORLD LIFE 3D. Zifek reste la source officielle : le jeu lit vos données publiques, il ne les modifie jamais.
            </p>
            <Link
              to="/monde-virtuel"
              className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:text-primary-800 no-underline whitespace-nowrap cursor-pointer"
            >
              <i className="ri-eye-line"></i>Voir la vitrine publique de démonstration
            </Link>
          </div>
        </div>
      </header>

      {feedback && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-accent-100 text-accent-900 text-xs font-medium flex items-center gap-2">
          <i className="ri-checkbox-circle-line"></i>{feedback}
        </div>
      )}
      {error && (
        <div className="mb-4 px-4 py-2.5 rounded-lg bg-red-50 text-red-700 text-xs font-medium flex items-center gap-2">
          <i className="ri-error-warning-line"></i>
          <span className="flex-1">{error}</span>
          <button type="button" onClick={() => setError('')} className="cursor-pointer" aria-label="Fermer">
            <i className="ri-close-line"></i>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <section className={card}>
            <div className="px-4 py-3 border-b border-background-200/70 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-shield-check-line text-primary-600"></i>Statut de mon intégration
              </h2>
              <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold ${meta.className}`}>
                <i className={meta.icon}></i>{meta.label}
              </span>
            </div>
            <div className="p-4 grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { label: 'Produits publiés', value: stats?.products ?? 0, icon: 'ri-shopping-bag-3-line' },
                { label: 'Services publiés', value: stats?.services ?? 0, icon: 'ri-service-line' },
                { label: 'Événements envoyés', value: stats?.events ?? 0, icon: 'ri-send-plane-line' },
                { label: 'Consentement', value: formatDate(partnership?.consent_at || null), icon: 'ri-calendar-check-line' },
              ].map((item) => (
                <div key={item.label} className="rounded-md bg-background-100/70 p-3">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-[10px] text-foreground-500">{item.label}</p>
                    <i className={`${item.icon} text-[11px] text-primary-500`}></i>
                  </div>
                  <p className="text-sm font-bold text-foreground-950 mt-1">{item.value}</p>
                </div>
              ))}
            </div>
            {partnership?.terms_version && (
              <p className="px-4 pb-3 text-[10px] text-foreground-500">
                Conditions acceptées : version {partnership.terms_version} · mise à jour le {formatDate(partnership.updated_at)}
                {partnership.revoked_at ? ` · retrait le ${formatDate(partnership.revoked_at)}` : ''}
              </p>
            )}
          </section>

          <section className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-lock-2-line text-primary-600"></i>Ce que je partage
              </h2>
              <p className="text-[11px] text-foreground-500 mt-0.5">
                Vous choisissez précisément les informations visibles dans le jeu. Rien n’est transmis sans votre accord.
              </p>
            </div>
            <ul className="divide-y divide-background-200/70">
              {PERMISSION_FIELDS.map((field) => (
                <li key={field.key} className="flex items-start gap-3 px-4 py-3">
                  <span className="w-8 h-8 rounded-md bg-secondary-100 flex items-center justify-center flex-shrink-0">
                    <i className={`${field.icon} text-secondary-900 text-sm`}></i>
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-foreground-900">{field.label}</p>
                    <p className="text-[11px] text-foreground-500 mt-0.5">{field.desc}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={permissions[field.key]}
                    aria-label={field.label}
                    onClick={() => void togglePermission(field.key)}
                    className={`relative w-11 h-6 rounded-full transition-colors cursor-pointer flex-shrink-0 ${
                      permissions[field.key] ? 'bg-primary-500' : 'bg-background-300'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-all ${
                        permissions[field.key] ? 'left-[22px]' : 'left-0.5'
                      }`}
                    ></span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="px-4 py-3 border-t border-background-200/70 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void activate()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-bold hover:bg-primary-600 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-check-double-line"></i>}
                {isActive ? 'Enregistrer mes autorisations' : `J’accepte et j’active ma participation (v${WL3D_TERMS_VERSION})`}
              </button>
              {isActive && !confirmRevoke && (
                <button
                  type="button"
                  onClick={() => setConfirmRevoke(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-background-100 text-foreground-700 text-xs font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
                >
                  <i className="ri-forbid-line"></i>Retirer ma participation
                </button>
              )}
            </div>
            {confirmRevoke && (
              <div className="mx-4 mb-4 rounded-lg border border-accent-300/60 bg-accent-50 p-3">
                <p className="text-xs font-semibold text-foreground-900">Retirer ma boutique du jeu ?</p>
                <p className="text-[11px] text-foreground-600 mt-1">
                  Votre boutique et ses produits ne seront plus transmis à WORLD LIFE 3D. Vous pourrez réactiver votre participation à tout moment ; aucune donnée n’est supprimée de Zifek.
                </p>
                <div className="flex flex-wrap gap-2 mt-2.5">
                  <button
                    type="button"
                    onClick={() => void revoke()}
                    disabled={busy}
                    className="px-3.5 py-1.5 rounded-full bg-accent-500 text-foreground-950 text-[11px] font-bold hover:bg-accent-600 cursor-pointer whitespace-nowrap"
                  >
                    Confirmer le retrait
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRevoke(false)}
                    className="px-3.5 py-1.5 rounded-full bg-background-100 text-foreground-700 text-[11px] font-semibold hover:bg-background-200/70 cursor-pointer whitespace-nowrap"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </section>

          <WorldLifeApiHealthCard />

          <WorldLifeApiStatsCard storeId={ownerId} />

          <section className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-node-tree text-primary-600"></i>Correspondance des types de compte
              </h2>
              <p className="text-[11px] text-foreground-500 mt-0.5">
                Les types réellement utilisés dans Zifek sont transmis au jeu avec une correspondance documentée. Une marketplace est un centre commercial virtuel, pas une boutique individuelle.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="text-[10px] uppercase tracking-wide text-foreground-500 border-b border-background-200/70">
                    <th className="px-4 py-2 font-semibold">Type Zifek</th>
                    <th className="px-4 py-2 font-semibold">Valeur transmise</th>
                    <th className="px-4 py-2 font-semibold">Précision</th>
                  </tr>
                </thead>
                <tbody>
                  {ACCOUNT_TYPE_MAPPING.map((row) => (
                    <tr key={row.worldLife} className="border-b border-background-200/50 last:border-0">
                      <td className="px-4 py-2 text-[11px] font-semibold text-foreground-900 whitespace-nowrap">{row.zifek}</td>
                      <td className="px-4 py-2">
                        <code className="text-[10px] px-1.5 py-0.5 rounded bg-background-100 text-foreground-700">{row.worldLife}</code>
                      </td>
                      <td className="px-4 py-2 text-[11px] text-foreground-600">{row.note}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        <aside className="space-y-4">
          <section className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-code-s-slash-line text-primary-600"></i>API partenaire
              </h2>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wide text-foreground-500 mb-1">Base</p>
                <button
                  type="button"
                  onClick={() => void copy(WL3D_API_BASE, 'Adresse de l’API')}
                  className="w-full text-left px-2.5 py-2 rounded-md bg-background-100 text-[10px] text-foreground-700 break-all hover:bg-background-200/70 cursor-pointer"
                >
                  {WL3D_API_BASE || 'Non configuré'}
                </button>
              </div>
              <p className="text-[11px] text-foreground-600">
                Authentification serveur à serveur par en-tête <code className="text-[10px] px-1 rounded bg-background-100">x-api-key</code>.
                La clé reste dans le serveur d’intégration du jeu, jamais dans un navigateur.
              </p>
              <div className="rounded-md bg-background-100/70 p-2.5 space-y-1">
                <p className="text-[10px] font-semibold text-foreground-700">Chemins à saisir dans le jeu</p>
                <p className="text-[10px] text-foreground-600 break-all">Boutiques : <code>{WL3D_PATHS.stores}</code></p>
                <p className="text-[10px] text-foreground-600 break-all">Produits : <code>{WL3D_PATHS.products}</code></p>
                <p className="text-[10px] text-foreground-600 break-all">Services : <code>{WL3D_PATHS.services}</code></p>
                <p className="text-[10px] text-foreground-500 leading-relaxed pt-1">
                  L’adresse d’une fonction serveur n’accepte pas de sous-chemin : la route voyage donc dans le paramètre <code>route</code>.
                </p>
              </div>
              {openApiUrl && (
                <a
                  href={openApiUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-secondary-500 text-background-50 text-[11px] font-bold hover:bg-secondary-600 no-underline whitespace-nowrap"
                >
                  <i className="ri-file-list-3-line"></i>Document OpenAPI
                </a>
              )}
              <div className="rounded-md bg-background-100/70 p-2.5 space-y-1">
                <p className="text-[10px] font-semibold text-foreground-700">Secrets attendus côté backend</p>
                <p className="text-[10px] text-foreground-600"><code>WL3D_API_KEY</code> · clé d’accès de l’API</p>
                <p className="text-[10px] text-foreground-600"><code>WL3D_WEBHOOK_URL</code> · endpoint du jeu (optionnel)</p>
                <p className="text-[10px] text-foreground-600"><code>WL3D_WEBHOOK_SECRET</code> · signature des webhooks</p>
              </div>
            </div>
          </section>

          <section className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-route-line text-primary-600"></i>Routes disponibles
              </h2>
            </div>
            <ul className="divide-y divide-background-200/70">
              {WL3D_ROUTES.map((route) => (
                <li key={route.path} className="px-4 py-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-primary-100 text-primary-900">{route.method}</span>
                    <code className="text-[10px] text-foreground-800 break-all">{route.path}</code>
                  </div>
                  <p className="text-[10px] text-foreground-500 mt-0.5">{route.desc}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className={card}>
            <div className="px-4 py-3 border-b border-background-200/70">
              <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-1.5">
                <i className="ri-notification-3-line text-primary-600"></i>Événements webhook
              </h2>
            </div>
            <div className="p-4">
              <div className="flex flex-wrap gap-1.5">
                {WL3D_EVENTS.map((event) => (
                  <span key={event} className="px-1.5 py-0.5 rounded bg-background-100 text-[9px] font-medium text-foreground-700">{event}</span>
                ))}
              </div>
              <p className="text-[10px] text-foreground-500 mt-2.5">
                Livraison signée (SHA-256), réessayée jusqu’à 5 fois, avec identifiant d’événement pour éviter tout double traitement. Si aucun webhook n’est configuré, la synchronisation périodique reste disponible.
              </p>
            </div>
          </section>
        </aside>
      </div>

      <section className="mt-4 rounded-lg bg-background-100/70 border border-background-200/70 p-4">
        <h2 className="text-xs font-bold text-foreground-950 flex items-center gap-1.5">
          <i className="ri-information-line text-primary-600"></i>Transparence et limites
        </h2>
        <p className="text-[11px] text-foreground-600 mt-1.5 leading-relaxed">
          Le jeu reçoit uniquement vos informations publiques et seulement celles que vous autorisez : jamais vos clients, vos commandes, vos factures ni vos données privées.
          Zifek reste la source officielle : le jeu ne peut pas modifier votre boutique. Le retrait de votre participation prend effet immédiatement.
        </p>
      </section>

      {loading && (
        <div className="flex items-center justify-center py-6">
          <i className="ri-loader-4-line animate-spin text-lg text-primary-500"></i>
        </div>
      )}
    </div>
  );
}