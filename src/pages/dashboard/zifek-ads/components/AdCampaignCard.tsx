import { AD_ORIENTATIONS, AD_STATUS_LABEL, clickRate, isAdLive, type ZifekAd } from '@/lib/zifekAds';

interface Props {
  ad: ZifekAd;
  onEdit: (ad: ZifekAd) => void;
  onToggle: (ad: ZifekAd) => void;
  onDelete: (ad: ZifekAd) => void;
}

const STATUS_CLASS: Record<string, string> = {
  active: 'bg-accent-100 text-accent-800',
  paused: 'bg-secondary-100 text-secondary-900',
  draft: 'bg-background-200/70 text-foreground-600',
};

export default function AdCampaignCard({ ad, onEdit, onToggle, onDelete }: Props) {
  const orientation = AD_ORIENTATIONS.find((o) => o.value === ad.orientation) || AD_ORIENTATIONS[0];
  const live = isAdLive(ad);

  return (
    <div className="rounded-lg border border-background-200/70 bg-background-50 overflow-hidden flex flex-col">
      <div className={`relative w-full ${orientation.ratio} bg-background-200/50`}>
        {ad.image ? (
          <img src={ad.image} alt={ad.title} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            <i className="ri-image-line text-2xl text-foreground-300"></i>
          </div>
        )}
        <span
          className={`absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${
            STATUS_CLASS[ad.status] || STATUS_CLASS.draft
          }`}
        >
          <i className={live ? 'ri-record-circle-line' : 'ri-pause-circle-line'}></i>
          {AD_STATUS_LABEL[ad.status] || ad.status}
        </span>
        <span className="absolute top-2 right-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/55 text-white text-[10px] font-medium whitespace-nowrap">
          {orientation.label}
        </span>
      </div>

      <div className="p-3 flex-1 flex flex-col">
        <div className="flex items-start gap-2">
          <h3 className="text-sm font-semibold text-foreground-950 line-clamp-2 flex-1">{ad.title}</h3>
          {ad.source_type !== 'canvas' && (
            <span className="flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded-full bg-primary-100 text-primary-700 whitespace-nowrap">
              {ad.source_type === 'service' ? 'Service' : 'Produit'}
            </span>
          )}
        </div>
        {ad.description && (
          <p className="text-xs text-foreground-500 mt-1 line-clamp-2">{ad.description}</p>
        )}

        <div className="mt-2 flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-background-100 text-[10px] text-foreground-600 whitespace-nowrap">
            <i className="ri-eye-line"></i>
            {ad.impressions} vue{ad.impressions > 1 ? 's' : ''}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-background-100 text-[10px] text-foreground-600 whitespace-nowrap">
            <i className="ri-cursor-line"></i>
            {ad.clicks} clic{ad.clicks > 1 ? 's' : ''}
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-50 text-[10px] text-accent-800 whitespace-nowrap">
            <i className="ri-percent-line"></i>
            {clickRate(ad)} %
          </span>
        </div>

        {ad.link_url && (
          <p className="mt-2 text-[11px] text-foreground-400 truncate flex items-center gap-1">
            <i className="ri-link"></i>
            {ad.link_url.replace(/^https?:\/\//, '')}
          </p>
        )}

        <div className="mt-3 pt-2.5 border-t border-background-200/70 flex items-center gap-1">
          <button
            onClick={() => onEdit(ad)}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-background-100 text-xs font-medium text-foreground-700 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
            title="Modifier la campagne"
          >
            <i className="ri-edit-line"></i>
            Modifier
          </button>
          <button
            onClick={() => onToggle(ad)}
            className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-md bg-background-100 text-xs font-medium text-foreground-700 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
            title={ad.status === 'active' ? 'Mettre en pause' : 'Diffuser'}
          >
            <i className={ad.status === 'active' ? 'ri-pause-line' : 'ri-play-line'}></i>
            {ad.status === 'active' ? 'Pause' : 'Diffuser'}
          </button>
          <button
            onClick={() => onDelete(ad)}
            className="w-8 h-8 flex items-center justify-center rounded-md text-foreground-400 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
            title="Supprimer la campagne"
          >
            <i className="ri-delete-bin-line"></i>
          </button>
        </div>
      </div>
    </div>
  );
}