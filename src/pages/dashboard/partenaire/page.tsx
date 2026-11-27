import ZifekPartnerSpace from '@/pages/partenaire/ZifekPartnerSpace';

/** Page ZIFEK PARTENAIRE de l'espace marchand (/dashboard/partenaire). */
export default function DashboardPartnerPage() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6">
      <ZifekPartnerSpace embedded />
    </div>
  );
}