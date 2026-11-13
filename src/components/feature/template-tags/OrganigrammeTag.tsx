import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useTenant } from '@/hooks/useTenant';
import OrgChart, { type OrganNode } from '@/pages/association/components/OrgChart';

// ─────────────────────────────────────────────────────────────
// Balise {{organigramme}} — insère l'organigramme du commerce (ou de
// l'association) dans n'importe quelle page de thème.
// Les organes sont gérés depuis l'espace Organigramme du tableau de bord.
// ─────────────────────────────────────────────────────────────

export default function OrganigrammeTag() {
  const { tenant, isTenant } = useTenant();
  const [organs, setOrgans] = useState<OrganNode[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    const ownerId = isTenant && tenant ? tenant.id : null;
    if (!ownerId) {
      setOrgans([]);
      setLoading(false);
      return () => { alive = false; };
    }
    setLoading(true);
    supabase
      .from('assoc_organs')
      .select('id, name, kind, president, mandate_start, mandate_end, description, parent_id')
      .eq('owner_id', ownerId)
      .order('id', { ascending: true })
      .then(({ data }) => {
        if (alive) setOrgans((data || []) as OrganNode[]);
      })
      .catch(() => { if (alive) setOrgans([]); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [isTenant, tenant]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <i className="ri-loader-4-line animate-spin text-xl text-primary-500"></i>
      </div>
    );
  }

  if (organs.length === 0) return null;

  return (
    <section className="py-8 md:py-12">
      <div className="w-full px-4 md:px-6 max-w-4xl mx-auto">
        <div className="text-center mb-6">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-100 text-primary-800 text-[11px] font-semibold mb-3">
            <i className="ri-organization-chart"></i>
            Organisation
          </span>
          <h2 className="text-xl md:text-3xl font-bold font-heading text-foreground-950">Notre organigramme</h2>
        </div>
        <OrgChart organs={organs} />
      </div>
    </section>
  );
}