import { useState, useEffect } from 'react';
import { useTenant } from '@/hooks/useTenant';
import {
  COMMERCE_STAT_META,
  getCommerceCounts,
  type CommerceCounts,
  type CommerceStatKey,
} from '@/lib/commerceStats';

interface StatItem {
  key: CommerceStatKey;
  label: string;
  value: number;
  suffix: string;
  icon: string;
}

/** Ordre d'affichage : les compteurs demandés d'abord. */
const ORDER: CommerceStatKey[] = [
  'products',
  'services',
  'projects',
  'portfolio',
  'partners',
  'team',
  'testimonials',
  'clients',
];

/** Compteurs toujours affichés, même à zéro (ce sont les vrais chiffres du commerce). */
const ALWAYS: CommerceStatKey[] = ['products', 'services', 'projects', 'portfolio'];

const SUFFIX: Partial<Record<CommerceStatKey, string>> = {
  products: '+',
  testimonials: '+',
  clients: '+',
};

/**
 * Chiffres clés du commerce (balise {{stats}}).
 * Tous les nombres sont comptés en direct depuis les données réelles :
 * produits, services, projets GestionPro et réalisations du portfolio.
 */
export default function StatsTag() {
  const [counts, setCounts] = useState<CommerceCounts | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { tenant, isTenant } = useTenant();

  useEffect(() => {
    let alive = true;
    setError(null);
    getCommerceCounts(isTenant && tenant ? tenant.id : null)
      .then((value) => { if (alive) setCounts(value); })
      .catch(() => { if (alive) setError('Erreur de chargement'); });
    return () => { alive = false; };
  }, [isTenant, tenant]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center py-10">
        <i className="ri-error-warning-line text-3xl text-red-400 mb-2"></i>
        <p className="text-sm text-foreground-500">{error}</p>
      </div>
    );
  }

  if (!counts) {
    return (
      <div className="flex items-center justify-center py-10">
        <i className="ri-loader-4-line animate-spin text-xl text-primary-500"></i>
      </div>
    );
  }

  const stats: StatItem[] = ORDER
    .map((key) => ({
      key,
      label: COMMERCE_STAT_META[key].label,
      value: counts[key] ?? 0,
      suffix: SUFFIX[key] || '',
      icon: COMMERCE_STAT_META[key].icon,
    }))
    .filter((item) => ALWAYS.includes(item.key) || item.value > 0);

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5">
      {stats.map((stat) => (
        <div
          key={stat.key}
          className="bg-background-50 border border-background-200/70 rounded-lg p-5 text-center hover:border-background-300/60 transition-all duration-200"
        >
          <div className="w-10 h-10 mx-auto mb-3 rounded-full bg-accent-100 flex items-center justify-center">
            <i className={`${stat.icon} text-lg text-accent-600`}></i>
          </div>
          <div className="text-2xl font-bold text-foreground-950 font-heading">
            {stat.value.toLocaleString('fr-FR')}
            <span className="text-accent-500">{stat.suffix}</span>
          </div>
          <p className="text-xs text-foreground-500 mt-1">{stat.label}</p>
        </div>
      ))}
    </div>
  );
}