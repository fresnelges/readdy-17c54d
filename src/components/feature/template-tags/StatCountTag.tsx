import { useEffect, useState } from 'react';
import { useTenant } from '@/hooks/useTenant';
import {
  COMMERCE_STAT_META,
  getCommerceCounts,
  type CommerceStatKey,
} from '@/lib/commerceStats';

interface StatCountTagProps {
  kind?: CommerceStatKey;
  /** Texte ajouté après le chiffre, ex: "+" */
  suffix?: string;
  /** Libellé affiché sous le chiffre (facultatif). */
  label?: string;
}

/**
 * Compteur individuel : affiche UNIQUEMENT le nombre réel du commerce.
 *
 * Balises disponibles dans les thèmes :
 *   {{stat_products}} · {{stat_services}} · {{stat_projects}} · {{stat_portfolio}}
 * Attributs facultatifs : suffix="+" label="Produits"
 *
 * Exemple : <h3><strong>{{stat_products}}</strong> produits en ligne</h3>
 */
export default function StatCountTag({ kind = 'products', suffix = '', label = '' }: StatCountTagProps) {
  const { tenant, isTenant } = useTenant();
  const [value, setValue] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    setValue(null);
    getCommerceCounts(isTenant && tenant ? tenant.id : null)
      .then((counts) => { if (alive) setValue(counts[kind] ?? 0); })
      .catch(() => { if (alive) setValue(0); });
    return () => { alive = false; };
  }, [kind, isTenant, tenant]);

  if (value === null) {
    return <span className="inline-block align-baseline text-foreground-300" aria-label="Chargement">—</span>;
  }

  const meta = COMMERCE_STAT_META[kind];

  if (label) {
    return (
      <span className="inline-flex flex-col items-center gap-1 text-center align-middle">
        <span className="text-2xl font-bold font-heading text-foreground-950">
          {value.toLocaleString('fr-FR')}
          {suffix ? <span className="text-accent-500">{suffix}</span> : null}
        </span>
        <span className="text-xs text-foreground-500 inline-flex items-center gap-1">
          <i className={`${meta.icon} text-accent-500`}></i>
          {label}
        </span>
      </span>
    );
  }

  return (
    <span className="inline align-baseline font-semibold">
      {value.toLocaleString('fr-FR')}
      {suffix}
    </span>
  );
}