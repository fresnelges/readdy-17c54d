import { useNavigate } from 'react-router-dom';
import { useMemberWording } from '@/hooks/useMemberWording';
import AffiliationPanel from '@/pages/dashboard/affiliation/components/AffiliationPanel';

export default function AffiliationPage() {
  const navigate = useNavigate();
  const wording = useMemberWording();

  return (
    <div className="p-4 md:p-6">
      <div className="flex items-center gap-3 mb-6 flex-wrap">
        <button
          onClick={() => navigate('/dashboard')}
          className="px-4 py-2.5 bg-background-50 border border-background-200/70 text-foreground-600 rounded-full text-sm font-medium whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer"
        >
          <i className="ri-arrow-left-line mr-1"></i> Tableau de bord
        </button>
        <div className="h-6 w-px bg-background-200/70 hidden sm:block"></div>
        <span className="text-sm font-bold text-foreground-950">Affiliation</span>
      </div>

      <div className="max-w-5xl">
        <div className="mb-5">
          <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">Affiliation</h2>
          <p className="text-sm text-foreground-500 mt-1 max-w-2xl leading-relaxed">
            Rejoignez le réseau d&apos;un commerce, ou validez les comptes qui souhaitent rejoindre le vôtre.
            Les affiliés validés apparaissent automatiquement dans votre liste de {wording.lowerPlural}.
          </p>
        </div>

        <AffiliationPanel />
      </div>
    </div>
  );
}