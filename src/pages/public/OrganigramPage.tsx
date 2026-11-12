import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/hooks/useTenant';
import OrgChart, { type OrganNode } from '@/pages/association/components/OrgChart';

export default function OrganigramPage() {
  const { tenant, isTenant } = useTenant();
  const [organs, setOrgans] = useState<OrganNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    const ownerId = isTenant && tenant ? tenant.id : null;
    if (!ownerId) {
      setOrgans([]);
      setLoading(false);
      return () => { cancelled = true; };
    }

    supabase
      .from('assoc_organs')
      .select('id, name, kind, president, mandate_start, mandate_end, description, parent_id')
      .eq('owner_id', ownerId)
      .order('id', { ascending: true })
      .then(({ data, error: fetchError }) => {
        if (cancelled) return;
        if (fetchError) setError(fetchError.message);
        else setOrgans((data || []) as OrganNode[]);
      })
      .catch(() => { if (!cancelled) setError('Erreur de chargement de l’organigramme.'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [isTenant, tenant]);

  return (
    <div className="min-h-screen bg-background-50">
      {/* En-tête */}
      <section className="relative py-14 md:py-20 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-background-100/60 to-transparent"></div>
        <div className="relative w-full px-4 md:px-6 max-w-5xl mx-auto text-center">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-100 text-primary-800 text-[11px] font-semibold mb-4">
            <i className="ri-organization-chart"></i>
            Organisation
          </span>
          <h1 className="text-2xl md:text-4xl font-bold font-heading text-foreground-950 mb-3">
            {tenant?.nomcommerce || tenant?.name || 'Organigramme'}
          </h1>
          <p className="text-sm md:text-base text-foreground-500 max-w-xl mx-auto leading-relaxed">
            Assemblée, bureau, conseil et commissions : la structure et les responsables de l&apos;organisation.
          </p>
        </div>
      </section>

      <section className="pb-14 md:pb-20">
        <div className="w-full px-4 md:px-6 max-w-4xl mx-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center py-16 bg-background-50 border border-background-200/70 rounded-lg">
              <i className="ri-error-warning-line text-3xl text-foreground-400 mb-3"></i>
              <p className="text-sm text-foreground-600 text-center px-4">{error}</p>
            </div>
          ) : (
            <OrgChart organs={organs} />
          )}
        </div>
      </section>
    </div>
  );
}