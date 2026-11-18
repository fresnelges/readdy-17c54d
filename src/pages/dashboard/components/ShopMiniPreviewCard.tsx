import { Link } from 'react-router-dom';
import StorePreview from '@/pages/dashboard/store/components/StorePreview';

interface ShopMiniPreviewCardProps {
  name: string;
  logo: string;
  description?: string;
  shopUrl: string;
  host: string;
  myLinksUrl: string;
  customDomain: string | null;
  domainActive: boolean;
  copied: string;
  onCopy: (value: string, key: string) => void;
}

/**
 * Aperçu miniature de la boutique publique, avec accès direct en un clic.
 * L'aperçu reprend la mise en page réelle du site marchand (en-tête, bannière,
 * produits) à échelle réduite : le commerçant voit immédiatement à quoi
 * ressemble sa vitrine, sans quitter son tableau de bord.
 */
export default function ShopMiniPreviewCard({
  name,
  logo,
  description,
  shopUrl,
  host,
  myLinksUrl,
  customDomain,
  domainActive,
  copied,
  onCopy,
}: ShopMiniPreviewCardProps) {
  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg p-3 mb-4">
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-6 h-6 rounded-md bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
            <i className="ri-window-line text-xs"></i>
          </span>
          <p className="text-xs font-semibold text-foreground-900 truncate">Aperçu de ma boutique</p>
        </div>
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-50 text-accent-700 text-[10px] font-semibold whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-accent-500"></span>
          En ligne
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-start">
        {/* Miniature */}
        <div className="sm:col-span-2 rounded-md overflow-hidden border border-background-200/70 bg-background-100 relative">
          <div className="h-[132px] overflow-hidden">
            <div className="w-[210%] scale-[0.476] origin-top-left pointer-events-none">
              <StorePreview
                name={name}
                logo={logo}
                banner=""
                color="#B36023"
                description={description || 'Bienvenue sur ma boutique en ligne'}
                subdomain={host}
                showProducts
                showServices
              />
            </div>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-foreground-950/25 to-transparent"></div>
        </div>

        {/* Actions */}
        <div className="sm:col-span-3 min-w-0">
          <p className="text-xs text-foreground-500 mb-1 truncate">{host}</p>
          <div className="flex flex-wrap items-center gap-1.5 mb-2">
            {customDomain && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap ${
                  domainActive ? 'bg-accent-100 text-accent-900' : 'bg-amber-100 text-amber-800'
                }`}
              >
                <i className={domainActive ? 'ri-shield-check-line' : 'ri-time-line'}></i>
                {customDomain}
              </span>
            )}
            {myLinksUrl && (
              <button
                type="button"
                onClick={() => onCopy(myLinksUrl, 'mylinks')}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-background-100 text-foreground-600 text-[10px] font-medium whitespace-nowrap hover:bg-background-200/70 cursor-pointer"
              >
                <i className={copied === 'mylinks' ? 'ri-check-line text-accent-600' : 'ri-links-line'}></i>
                MyLinks
              </button>
            )}
            <Link
              to="/dashboard/settings?tab=domain"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-background-100 text-foreground-600 text-[10px] font-medium whitespace-nowrap hover:bg-background-200/70"
            >
              <i className="ri-settings-3-line"></i>
              Domaine
            </Link>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <a
              href={shopUrl}
              target="_blank"
              rel="nofollow noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold whitespace-nowrap hover:bg-primary-600 transition-colors"
            >
              <i className="ri-external-link-line"></i>
              Voir ma boutique
            </a>
            <button
              type="button"
              onClick={() => onCopy(shopUrl, 'shop')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full border border-background-200/70 bg-background-50 text-foreground-600 text-[11px] font-medium whitespace-nowrap hover:border-primary-300/70 cursor-pointer"
            >
              <i className={copied === 'shop' ? 'ri-check-line text-accent-600' : 'ri-file-copy-line'}></i>
              {copied === 'shop' ? 'Lien copié' : 'Copier le lien'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}