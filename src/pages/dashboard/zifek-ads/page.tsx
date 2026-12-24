import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { getCommerceId } from '@/lib/ownership';
import { buildSubdomain } from '@/lib/domain';
import {
  deleteAd,
  isAdLive,
  listMerchantAds,
  setAdStatus,
  type ZifekAd,
} from '@/lib/zifekAds';
import AdCampaignCard from './components/AdCampaignCard';
import AdCampaignModal from './components/AdCampaignModal';

type Filter = 'all' | 'live' | 'paused';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Toutes' },
  { key: 'live', label: 'En diffusion' },
  { key: 'paused', label: 'En pause' },
];

export default function ZifekAdsPage() {
  const { user } = useAuth();
  const commerceId = getCommerceId(user);
  const ownerId = Number(user?.id || 0);
  const storeBase = user?.user_name ? buildSubdomain(user.user_name) : '';

  const [ads, setAds] = useState<ZifekAd[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ZifekAd | null>(null);

  const load = useCallback(async () => {
    if (!ownerId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const rows = await listMerchantAds(ownerId);
      setAds(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de charger vos campagnes.');
    } finally {
      setLoading(false);
    }
  }, [ownerId]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  const openEdit = (ad: ZifekAd) => {
    setEditing(ad);
    setModalOpen(true);
  };

  const handleToggle = async (ad: ZifekAd) => {
    try {
      await setAdStatus(ad.id, ad.status === 'active' ? 'paused' : 'active');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Changement de statut impossible.');
    }
  };

  const handleDelete = async (ad: ZifekAd) => {
    if (!window.confirm(`Supprimer la campagne « ${ad.title} » ?`)) return;
    try {
      await deleteAd(ad.id);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    }
  };

  const stats = useMemo(() => {
    const live = ads.filter(isAdLive).length;
    const impressions = ads.reduce((sum, ad) => sum + ad.impressions, 0);
    const clicks = ads.reduce((sum, ad) => sum + ad.clicks, 0);
    return {
      total: ads.length,
      live,
      paused: ads.filter((ad) => ad.status !== 'active').length,
      impressions,
      clicks,
    };
  }, [ads]);

  const visible = useMemo(() => {
    if (filter === 'live') return ads.filter(isAdLive);
    if (filter === 'paused') return ads.filter((ad) => ad.status !== 'active');
    return ads;
  }, [ads, filter]);

  return (
    <div className="p-4 md:p-6">
      <Link
        to="/dashboard"
        className="inline-flex items-center gap-1.5 mb-4 text-sm font-medium text-foreground-500 hover:text-foreground-900 transition-colors no-underline cursor-pointer"
      >
        <i className="ri-arrow-left-line"></i>
        Retour au tableau de bord
      </Link>

      <div className="mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950 flex items-center gap-2">
            <i className="ri-advertisement-line text-primary-500"></i>
            Zifek Ads
          </h2>
          <p className="text-sm text-foreground-500 mt-1 max-w-2xl">
            Vos publicités s’affichent uniquement dans l’application Zifek&nbsp;: dans le chat de l’assistant, juste après
            une réponse liée à votre produit ou service. Jamais sur votre site web.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => window.dispatchEvent(new Event('zifek-toggle-sidebar'))}
            className="flex items-center gap-2 px-4 py-2 rounded-full border border-background-200/70 bg-background-50 text-foreground-700 text-sm font-medium whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer print:hidden"
            title="Replier ou déplier le menu"
          >
            <i className="ri-menu-fold-line"></i>
            <span className="hidden sm:inline">Menu</span>
          </button>
          <button
            onClick={openCreate}
            className="flex items-center gap-2 px-5 py-2 rounded-full bg-primary-500 text-background-50 text-sm font-medium whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <i className="ri-megaphone-line"></i>
            Lancer une campagne
          </button>
        </div>
      </div>

      {/* Indicateurs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <div className="rounded-lg border border-background-200/70 bg-background-50 p-3.5">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-7 h-7 rounded-md bg-primary-100 text-primary-700 flex items-center justify-center">
              <i className="ri-megaphone-line text-sm"></i>
            </span>
            <span className="text-[11px] font-medium text-foreground-500">Campagnes</span>
          </div>
          <p className="text-lg font-bold text-foreground-950 leading-none">{stats.total}</p>
        </div>
        <div className="rounded-lg border border-background-200/70 bg-background-50 p-3.5">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-7 h-7 rounded-md bg-accent-100 text-accent-800 flex items-center justify-center">
              <i className="ri-record-circle-line text-sm"></i>
            </span>
            <span className="text-[11px] font-medium text-foreground-500">En diffusion</span>
          </div>
          <p className="text-lg font-bold text-foreground-950 leading-none">{stats.live}</p>
        </div>
        <div className="rounded-lg border border-background-200/70 bg-background-50 p-3.5">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-7 h-7 rounded-md bg-secondary-100 text-secondary-900 flex items-center justify-center">
              <i className="ri-eye-line text-sm"></i>
            </span>
            <span className="text-[11px] font-medium text-foreground-500">Affichages</span>
          </div>
          <p className="text-lg font-bold text-foreground-950 leading-none">{stats.impressions}</p>
        </div>
        <div className="rounded-lg border border-background-200/70 bg-background-50 p-3.5">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-7 h-7 rounded-md bg-background-100 text-foreground-700 flex items-center justify-center">
              <i className="ri-cursor-line text-sm"></i>
            </span>
            <span className="text-[11px] font-medium text-foreground-500">Clics</span>
          </div>
          <p className="text-lg font-bold text-foreground-950 leading-none">{stats.clicks}</p>
        </div>
      </div>

      {error && (
        <div className="mb-4 px-3 py-2.5 rounded-md bg-red-50 border border-red-100 flex items-start gap-2">
          <i className="ri-error-warning-line text-red-500 text-sm flex-shrink-0 mt-0.5"></i>
          <span className="text-xs text-red-700">{error}</span>
        </div>
      )}

      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <div className="inline-flex items-center gap-1 p-1 rounded-full bg-background-100 border border-background-200/70">
          {FILTERS.map((item) => (
            <button
              key={item.key}
              onClick={() => setFilter(item.key)}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                filter === item.key
                  ? 'bg-background-50 text-foreground-950'
                  : 'text-foreground-500 hover:text-foreground-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-foreground-500 hover:text-foreground-800 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
        >
          <i className="ri-refresh-line"></i>
          Actualiser
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
        </div>
      ) : visible.length === 0 ? (
        <div className="bg-background-50 border border-dashed border-background-300/60 rounded-lg p-10 text-center">
          <div className="w-14 h-14 rounded-2xl bg-background-100 flex items-center justify-center mx-auto mb-3">
            <i className="ri-advertisement-line text-2xl text-foreground-400"></i>
          </div>
          <p className="text-sm font-medium text-foreground-700">
            {ads.length === 0 ? 'Aucune campagne pour l’instant' : 'Aucune campagne dans ce filtre'}
          </p>
          <p className="text-xs text-foreground-500 mt-1 mb-4 max-w-md mx-auto">
            {ads.length === 0
              ? 'Mettez en avant un produit, un service, ou créez une publicité libre. Elle apparaîtra dans le chat de l’application quand un client cherche quelque chose de proche.'
              : 'Changez de filtre pour voir vos autres campagnes.'}
          </p>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-primary-500 text-background-50 text-sm font-medium whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer"
          >
            <i className="ri-add-line"></i>
            Lancer une campagne
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
          {visible.map((ad) => (
            <AdCampaignCard
              key={ad.id}
              ad={ad}
              onEdit={openEdit}
              onToggle={(item) => void handleToggle(item)}
              onDelete={(item) => void handleDelete(item)}
            />
          ))}
        </div>
      )}

      <div className="mt-6 rounded-lg border border-background-200/70 bg-background-100/60 p-4">
        <h3 className="text-sm font-semibold text-foreground-800 flex items-center gap-2 mb-2">
          <i className="ri-information-line text-secondary-600"></i>
          Comment la publicité est choisie
        </h3>
        <ul className="space-y-1.5 text-xs text-foreground-600">
          <li className="flex items-start gap-2">
            <i className="ri-check-line text-accent-600 mt-0.5"></i>
            <span>Seules les campagnes <strong>en diffusion</strong>, dans leur période, sont proposées.</span>
          </li>
          <li className="flex items-start gap-2">
            <i className="ri-check-line text-accent-600 mt-0.5"></i>
            <span>La correspondance se fait sur la <strong>catégorie du produit</strong> et sur les <strong>mots-clés</strong> saisis.</span>
          </li>
          <li className="flex items-start gap-2">
            <i className="ri-check-line text-accent-600 mt-0.5"></i>
            <span>Une seule campagne est ajoutée, à la fin de la réponse de l’assistant, jamais au milieu. <strong>Aucune répétition</strong> dans le même fil.</span>
          </li>
          <li className="flex items-start gap-2">
            <i className="ri-check-line text-accent-600 mt-0.5"></i>
            <span>Les compteurs d’affichages et de clics ci-dessus sont ceux réellement enregistrés par l’application.</span>
          </li>
        </ul>
      </div>

      {modalOpen && user && (
        <AdCampaignModal
          ownerId={ownerId}
          commerceId={commerceId}
          storeBase={storeBase}
          editing={editing}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setModalOpen(false);
            void load();
          }}
        />
      )}
    </div>
  );
}