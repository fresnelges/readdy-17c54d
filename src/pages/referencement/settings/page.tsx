import { useState } from 'react';
import { useReferencementSite } from '@/pages/referencement/ReferencementLayout';
import ProfileTab from '@/pages/referencement/settings/components/ProfileTab';
import PartnershipTab from '@/pages/referencement/settings/components/PartnershipTab';
import VerificationTab from '@/pages/referencement/settings/components/VerificationTab';
import ConnectorTab from '@/pages/referencement/settings/components/ConnectorTab';
import TechnicalTab from '@/pages/referencement/settings/components/TechnicalTab';

const TABS = [
  { key: 'profil', label: 'Profil', icon: 'ri-store-3-line' },
  { key: 'partenariat', label: 'Partenariat', icon: 'ri-percent-line' },
  { key: 'verification', label: 'Vérification', icon: 'ri-shield-check-line' },
  { key: 'connexion', label: 'Connexion', icon: 'ri-plug-2-line' },
  { key: 'technique', label: 'Technique', icon: 'ri-code-s-slash-line' },
] as const;

type TabKey = (typeof TABS)[number]['key'];

export default function ReferencementSettingsPage() {
  const { site } = useReferencementSite();
  const [tab, setTab] = useState<TabKey>('profil');

  if (!site) return null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl md:text-2xl font-heading font-bold text-foreground-950">Paramètres</h1>
        <p className="text-sm text-foreground-600 mt-1">
          Votre identité de site, la vérification de propriété et le branchement technique.
        </p>
      </div>

      <div className="flex items-center gap-1 p-1 bg-background-100 rounded-full w-full overflow-x-auto">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
              tab === item.key
                ? 'bg-background-50 text-foreground-950'
                : 'text-foreground-600 hover:text-foreground-900'
            }`}
          >
            <i className={`${item.icon} text-sm`}></i>
            {item.label}
            {item.key === 'verification' && site.status === 'verified' && (
              <i className="ri-checkbox-circle-fill text-primary-500 text-xs"></i>
            )}
          </button>
        ))}
      </div>

      <div className="bg-background-50 border border-background-200/70 rounded-xl p-4 md:p-6">
        {tab === 'profil' && <ProfileTab />}
        {tab === 'partenariat' && <PartnershipTab />}
        {tab === 'verification' && <VerificationTab />}
        {tab === 'connexion' && <ConnectorTab />}
        {tab === 'technique' && <TechnicalTab />}
      </div>
    </div>
  );
}