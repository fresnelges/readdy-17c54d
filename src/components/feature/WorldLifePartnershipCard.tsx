import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import {
  WL3D_TERMS_VERSION,
  activatePartnership,
  getPartnership,
  getWorldLifeStats,
  partnershipStatusMeta,
  revokePartnership,
  updatePartnership,
  type PartnershipPermissions,
  type WorldLifePartnership,
  type WorldLifeStats,
} from '@/lib/worldLife';

const DEFAULT_PERMISSIONS: PartnershipPermissions = {
  share_logo: true,
  share_products: true,
  share_services: true,
  share_address: false,
  share_phone: false,
};

const FIELDS: { key: keyof PartnershipPermissions; label: string; desc: string; icon: string }[] = [
  { key: 'share_logo', label: 'Logo et image de couverture', desc: 'Afficher l’enseigne de la boutique dans le jeu.', icon: 'ri-image-line' },
  { key: 'share_products', label: 'Produits publiés', desc: 'Transmettre les produits actifs du catalogue.', icon: 'ri-shopping-bag-3-line' },
  { key: 'share_services', label: 'Services publiés', desc: 'Transmettre les prestations de services.', icon: 'ri-service-line' },
  { key: 'share_address', label: 'Adresse publique', desc: 'Situer la boutique dans la ville virtuelle.', icon: 'ri-map-pin-line' },
  { key: 'share_phone', label: 'Téléphone public', desc: 'Afficher le numéro de contact dans le jeu.', icon: 'ri-phone-line' },
];

export default function WorldLifePartnershipCard({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const ownerId = Number(user?.id || 0);

  const [partnership, setPartnership] = useState<WorldLifePartnership | null>(null);
  const [stats, setStats] = useState<WorldLifeStats | null>(null);
  const [permissions, setPermissions] = useState<PartnershipPermissions>(DEFAULT_PERMISSIONS);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const load = useCallback(async () => {
    if (!ownerId) {
      setLoading(false);
      return;
    }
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
          : DEFAULT_PERMISSIONS,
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
      flash('Participation activée : la boutique et ses données autorisées sont transmises à l’API du jeu.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Activation impossible.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (key: keyof PartnershipPermissions) => {
    const next = { ...permissions, [key]: !permissions[key] };
    setPermissions(next);
    if (!partnership) return;
    try {
      await updatePartnership(ownerId, { [key]: next[key] });
      setPartnership({ ...partnership, [key]: next[key] });
    } catch {
      setError('La mise à jour de cette autorisation a échoué.');
      setPermissions(permissions);
    }
  };

  const revoke = async () => {
    setBusy(true);
    setError('');
    try {
      await revokePartnership(ownerId);
      await load();
      flash('Participation retirée. La boutique n’est plus transmise au jeu.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Retrait impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg">
      <div className="px-5 pt-5 pb-3 border-b border-background-200/70">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span className="w-9 h-9 rounded-md bg-secondary-100 flex items-center justify-center flex-shrink-0">
              <i className="ri-earth-line text-secondary-900 text-base"></i>
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-foreground-950">Diffusion dans WORLD LIFE 3D</h3>
              <p className="text-xs text-foreground-500 mt-1 leading-relaxed">
                Autorisez la transmission de votre boutique, de vos produits et de vos services à l’API du jeu.
                Vous choisissez précisément ce qui est partagé, et vous pouvez tout retirer à tout moment.
              </p>
            </div>
          </div>
          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold whitespace-nowrap ${meta.className}`}>
            <i className={meta.icon}></i>{meta.label}
          </span>
        </div>
      </div>

      {loading ? (
        <div className="px-5 py-8 flex items-center justify-center">
          <i className="ri-loader-4-line animate-spin text-lg text-primary-500"></i>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 divide-x divide-background-200/70 border-b border-background-200/70">
            {[
              { label: 'Produits transmis', value: stats?.products ?? 0 },
              { label: 'Services transmis', value: stats?.services ?? 0 },
              { label: 'Vendeurs rattachés', value: stats?.vendors ?? 0 },
            ].map((item) => (
              <div key={item.label} className="px-4 py-3">
                <p className="text-[10px] text-foreground-500">{item.label}</p>
                <p className="text-sm font-bold text-foreground-950 mt-0.5">{item.value}</p>
              </div>
            ))}
          </div>

          <ul className="divide-y divide-background-200/70">
            {FIELDS.map((field) => (
              <li key={field.key} className="flex items-center gap-3 px-5 py-3">
                <span className="w-7 h-7 rounded-md bg-background-100 flex items-center justify-center flex-shrink-0">
                  <i className={`${field.icon} text-foreground-600 text-xs`}></i>
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground-900">{field.label}</p>
                  {!compact && <p className="text-[11px] text-foreground-500 mt-0.5">{field.desc}</p>}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={permissions[field.key]}
                  aria-label={field.label}
                  onClick={() => void toggle(field.key)}
                  className={`relative w-10 h-6 rounded-full transition-colors cursor-pointer flex-shrink-0 ${
                    permissions[field.key] ? 'bg-primary-500' : 'bg-background-300'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 w-5 h-5 rounded-full bg-background-50 transition-all ${
                      permissions[field.key] ? 'left-[18px]' : 'left-0.5'
                    }`}
                  ></span>
                </button>
              </li>
            ))}
          </ul>

          {error && (
            <p className="mx-5 mt-3 text-[11px] text-red-600 flex items-start gap-1">
              <i className="ri-error-warning-line mt-0.5"></i><span>{error}</span>
            </p>
          )}
          {feedback && (
            <p className="mx-5 mt-3 text-[11px] text-accent-700 flex items-start gap-1">
              <i className="ri-checkbox-circle-line mt-0.5"></i><span>{feedback}</span>
            </p>
          )}

          <div className="px-5 py-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void activate()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold hover:bg-primary-600 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {busy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-shield-check-line"></i>}
              {isActive ? 'Enregistrer mes autorisations' : 'J’autorise la diffusion dans le jeu'}
            </button>
            {isActive && (
              <button
                type="button"
                onClick={() => void revoke()}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-background-200/70 text-foreground-600 text-xs font-medium hover:border-red-200 hover:text-red-600 transition-colors disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                <i className="ri-forbid-line"></i>Retirer
              </button>
            )}
            <Link
              to="/dashboard/world-life-3d"
              className="inline-flex items-center gap-1 text-xs font-medium text-primary-700 hover:text-primary-800 no-underline cursor-pointer ml-auto whitespace-nowrap"
            >
              Détails de l’intégration<i className="ri-arrow-right-line"></i>
            </Link>
          </div>

          <p className="px-5 pb-4 text-[10px] text-foreground-400 leading-relaxed">
            Conditions acceptées : version {WL3D_TERMS_VERSION}.
            {partnership?.consent_at ? ` Consentement du ${new Date(partnership.consent_at).toLocaleDateString('fr-FR')}.` : ''}
          </p>
        </>
      )}
    </div>
  );
}