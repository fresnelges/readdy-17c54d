import { Link } from 'react-router-dom';

interface GkHeaderProps {
  base: string;
  active: string;
  spaceName: string;
  mode: string;
  aiEnabled: boolean;
}

const TABS = [
  { key: 'home', label: 'Accueil', icon: 'ri-home-5-line', suffix: '' },
  { key: 'aviator', label: 'Aviator', icon: 'ri-plane-line', suffix: '/aviator' },
  { key: 'crash', label: 'Crash', icon: 'ri-rocket-2-line', suffix: '/crash' },
  { key: 'history', label: 'Historique', icon: 'ri-history-line', suffix: '/historique' },
  { key: 'admin', label: 'Configuration', icon: 'ri-settings-3-line', suffix: '/configuration' },
];

/** En-tête sombre + navigation de l'application GK Simulator. */
export default function GkHeader({ base, active, spaceName, mode, aiEnabled }: GkHeaderProps) {
  return (
    <div className="bg-foreground-950 rounded-xl p-4 md:p-5 mb-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-8 h-8 rounded-lg bg-accent-500 text-foreground-950 flex items-center justify-center flex-shrink-0">
              <i className="ri-line-chart-line text-base"></i>
            </span>
            <h1 className="text-base md:text-lg font-bold font-heading text-background-50 truncate">
              GK Simulator
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-background-50/10 text-background-50 text-[10px] font-semibold whitespace-nowrap">
              Aviator & Crash
            </span>
          </div>
          <p className="text-[11px] text-background-50/60 truncate">
            {spaceName || 'Espace d’analyse'} ·{' '}
            {mode === 'ai' ? 'Moteur mathématique + IA' : 'Moteur mathématique'} ·{' '}
            {aiEnabled ? 'IA activée' : 'Sans IA'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {TABS.map((tab) => (
            <Link
              key={tab.key}
              to={`${base}${tab.suffix}`}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold no-underline whitespace-nowrap transition-colors ${
                active === tab.key
                  ? 'bg-background-50 text-foreground-950'
                  : 'bg-background-50/10 text-background-50/80 hover:bg-background-50/20'
              }`}
            >
              <i className={tab.icon}></i>
              {tab.label}
            </Link>
          ))}
        </div>
      </div>
      <p className="text-[10px] text-background-50/45 mt-3 flex items-start gap-1.5">
        <i className="ri-shield-check-line mt-0.5"></i>
        Outil d’analyse et de simulation. Aucun multiplicateur futur n’est garanti : chaque tour reste indépendant.
      </p>
    </div>
  );
}