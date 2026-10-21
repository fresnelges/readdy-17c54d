import { useState } from 'react';
import PlatformErrorsTab from './components/PlatformErrorsTab';
import PlatformHealthTab from './components/PlatformHealthTab';
import AiApiLogsTab from './components/AiApiLogsTab';

type Tab = 'errors' | 'health' | 'ai';

export default function SuperAdminLogsPage() {
  const [tab, setTab] = useState<Tab>('errors');

  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">Journal système</h2>
          <p className="text-sm text-foreground-500 mt-1">
            Toutes les erreurs de la plateforme, classées par page, avec le détail réel de ce qui s’est passé.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-accent-50 text-accent-700 text-[11px] font-medium whitespace-nowrap self-start md:self-auto">
          <i className="ri-record-circle-line animate-pulse"></i>
          Capture automatique active
        </span>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-full bg-background-100 border border-background-200/70 mb-6 w-fit">
        {[
          { key: 'errors' as Tab, label: 'Erreurs plateforme', icon: 'ri-bug-line' },
          { key: 'health' as Tab, label: 'Santé de la plateforme', icon: 'ri-heart-pulse-line' },
          { key: 'ai' as Tab, label: 'Appels API IA', icon: 'ri-robot-2-line' },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              tab === t.key ? 'bg-background-50 text-foreground-900 shadow-sm' : 'text-foreground-500 hover:text-foreground-800'
            }`}
          >
            <i className={`${t.icon} text-sm`}></i>
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'errors' && <PlatformErrorsTab />}
      {tab === 'health' && <PlatformHealthTab />}
      {tab === 'ai' && <AiApiLogsTab />}
    </div>
  );
}