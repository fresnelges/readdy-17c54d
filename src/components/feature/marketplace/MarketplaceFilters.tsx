import type { MarketplaceCategory } from '@/lib/marketplaceCatalog';

// ─────────────────────────────────────────────────────────────
// Barre de filtres des pages de listes marketplace.
// Format compact (champs courts, hauteur réduite) pour rester
// lisible et responsive tout en laissant la place aux grilles
// de 4 cartes par ligne.
// ─────────────────────────────────────────────────────────────

interface MarketplaceFiltersProps {
  query: string;
  onQueryChange: (value: string) => void;
  city: string;
  onCityChange: (value: string) => void;
  cities: string[];
  category: string;
  onCategoryChange: (value: string) => void;
  categories: MarketplaceCategory[];
  subCategory?: string;
  onSubCategoryChange?: (value: string) => void;
  subCategories?: MarketplaceCategory[];
  placeholder?: string;
}

const fieldClass =
  'w-full h-9 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-950 focus:outline-none focus:border-primary-300 focus:ring-1 focus:ring-primary-300 box-border';

export default function MarketplaceFilters({
  query,
  onQueryChange,
  city,
  onCityChange,
  cities,
  category,
  onCategoryChange,
  categories,
  subCategory = '',
  onSubCategoryChange,
  subCategories = [],
  placeholder = 'Rechercher…',
}: MarketplaceFiltersProps) {
  return (
    <div className="bg-background-50 border border-background-200/70 rounded-lg p-2 md:p-2.5">
      <div className="grid grid-cols-2 md:grid-cols-[minmax(0,1fr)_132px_152px] gap-2">
        <div className="relative col-span-2 md:col-span-1 min-w-0">
          <i className="ri-search-line absolute left-2.5 top-1/2 -translate-y-1/2 text-foreground-400 text-xs"></i>
          <input
            type="text"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder={placeholder}
            className={`${fieldClass} pl-8 pr-2`}
          />
        </div>

        <div className="relative min-w-0">
          <i className="ri-map-pin-line absolute left-2.5 top-1/2 -translate-y-1/2 text-foreground-400 text-xs pointer-events-none"></i>
          <select
            value={city}
            onChange={(e) => onCityChange(e.target.value)}
            className={`${fieldClass} pl-8 pr-6 cursor-pointer appearance-none truncate`}
          >
            <option value="">Toutes les villes</option>
            {cities.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <i className="ri-arrow-down-s-line absolute right-1.5 top-1/2 -translate-y-1/2 text-foreground-400 text-xs pointer-events-none"></i>
        </div>

        <div className="relative min-w-0">
          <i className="ri-apps-2-line absolute left-2.5 top-1/2 -translate-y-1/2 text-foreground-400 text-xs pointer-events-none"></i>
          <select
            value={category}
            onChange={(e) => onCategoryChange(e.target.value)}
            className={`${fieldClass} pl-8 pr-6 cursor-pointer appearance-none truncate`}
          >
            <option value="">Toutes les catégories</option>
            {categories.map((c) => (
              <option key={c.id} value={String(c.id)}>{c.nom}</option>
            ))}
          </select>
          <i className="ri-arrow-down-s-line absolute right-1.5 top-1/2 -translate-y-1/2 text-foreground-400 text-xs pointer-events-none"></i>
        </div>
      </div>

      {/* Sous-catégories de la catégorie sélectionnée */}
      {subCategories.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap mt-2 pt-2 border-t border-background-200/70">
          <span className="text-[10px] text-foreground-400 flex items-center gap-1">
            <i className="ri-corner-down-right-line"></i>
            Sous-catégories :
          </span>
          <button
            type="button"
            onClick={() => onSubCategoryChange?.('')}
            className={`px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
              subCategory === ''
                ? 'bg-accent-500 text-background-50'
                : 'bg-accent-50 text-accent-700 hover:bg-accent-100'
            }`}
          >
            Tout afficher
          </button>
          {subCategories.map((sub) => (
            <button
              key={sub.id}
              type="button"
              onClick={() => onSubCategoryChange?.(String(sub.id))}
              className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                subCategory === String(sub.id)
                  ? 'bg-accent-500 text-background-50'
                  : 'bg-accent-50 text-accent-700 hover:bg-accent-100'
              }`}
            >
              {sub.icon ? (
                <i className={`${sub.icon} text-[11px]`}></i>
              ) : sub.image_couverture ? (
                <span className={`w-4 h-4 rounded-full overflow-hidden flex-shrink-0 border ${subCategory === String(sub.id) ? 'border-white/40' : 'border-background-200/70'}`}>
                  <img src={sub.image_couverture} alt="" className="w-full h-full object-cover" />
                </span>
              ) : null}
              {sub.nom}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}