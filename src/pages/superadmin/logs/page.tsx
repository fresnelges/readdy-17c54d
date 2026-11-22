import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PlatformHealthTab from './components/PlatformHealthTab';
import SystemLogsTab from './components/SystemLogsTab';
import AiApiLogsTab from './components/AiApiLogsTab';
import PlatformErrorsTab from './components/PlatformErrorsTab';
import PaymentAttemptsTab from './components/PaymentAttemptsTab';
import { MONITOR_META, useMonitorSwitch, type MonitorKey } from '@/lib/monitorSwitches';

type Tab = 'errors' | 'health' | 'payments' | 'system' | 'ai';

/**
 * Écran volontairement suspendu.
 * Il ne déclenche AUCUNE requête et propose de rallumer la source sans
 * repasser par le code : l'interrupteur est mémorisé dans le navigateur.
 */
function DisabledTab({
  title,
  table,
  onEnable,
}: {
  title: string;
  table: string;
  onEnable: () => void;
}) {
  return (
    <div className="rounded-lg border border-background-200/70 bg-background-50 p-6 md:p-8">
      <div className="flex items-start gap-3">
        <span className="w-9 h-9 rounded-lg bg-background-100 text-foreground-500 flex items-center justify-center flex-shrink-0">
          <i className="ri-pause-circle-line text-lg"></i>
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-foreground-950">{title} — suspendu</h3>
          <p className="text-xs text-foreground-600 mt-1 leading-relaxed">
            Cet écran est volontairement hors service. Il interrogeait la table
            {' '}
            <code className="px-1 py-0.5 rounded bg-background-100 text-[11px] font-mono text-foreground-700">{table}</code>
            {' '}
            de façon répétée, ce qui contribuait à saturer le backend (erreurs 429).
          </p>
          <p className="text-xs text-foreground-500 mt-2 leading-relaxed">
            Aucune donnée n’est supprimée : les entrées déjà enregistrées restent en base et
            réapparaîtront dès que l’écran sera réactivé. Aucune requête n’est émise tant qu’il est suspendu.
          </p>
          <button
            onClick={onEnable}
            className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-[11px] font-semibold hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap"
          >
            <i className="ri-play-line"></i>
            Réactiver cet écran
          </button>
        </div>
      </div>
    </div>
  );
}

function MonitorSwitchRow({
  monitorKey,
  enabled,
  onToggle,
}: {
  monitorKey: MonitorKey;
  enabled: boolean;
  onToggle: (value: boolean) => void;
}) {
  const meta = MONITOR_META.find((m) => m.key === monitorKey);
  if (!meta) return null;
  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3 border-t border-background-200/60 first:border-t-0">
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-foreground-900">{meta.label}</span>
          <code className="text-[10px] px-1.5 py-0.5 rounded bg-background-100 text-foreground-600 font-mono">{meta.table}</code>
          <span
            className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold whitespace-nowrap ${
              enabled ? 'bg-accent-100 text-accent-700' : 'bg-background-200/70 text-foreground-600'
            }`}
          >
            {enabled ? 'actif' : 'en pause'}
          </span>
        </div>
        <p className="text-[11px] text-foreground-500 mt-0.5 leading-relaxed">{meta.description}</p>
      </div>
      <button
        onClick={() => onToggle(!enabled)}
        role="switch"
        aria-checked={enabled}
        className={`inline-flex items-center gap-2 h-8 px-3 rounded-full text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap flex-shrink-0 ${
          enabled
            ? 'bg-background-100 border border-background-200/70 text-foreground-700 hover:bg-background-200/60'
            : 'bg-primary-500 text-background-50 hover:bg-primary-600'
        }`}
        title={enabled ? 'Suspendre cette source' : 'Réactiver cette source'}
      >
        <i className={enabled ? 'ri-pause-line' : 'ri-play-line'}></i>
        {enabled ? 'Suspendre' : 'Réactiver'}
      </button>
    </div>
  );
}

export default function SuperAdminLogsPage() {
  const [searchParams] = useSearchParams();
  const requested = searchParams.get('tab');
  const initialTab: Tab = requested === 'payments' || requested === 'system' || requested === 'health' || requested === 'ai'
    ? requested
    : 'system';
  const [tab, setTab] = useState<Tab>(initialTab);

  const errorsSwitch = useMonitorSwitch('platform_error_logs');
  const paymentsSwitch = useMonitorSwitch('payment_attempt_logs');
  const domainSwitch = useMonitorSwitch('domain_monitor');
  const activeCount = [errorsSwitch.enabled, paymentsSwitch.enabled, domainSwitch.enabled].filter(Boolean).length;

  return (
    <div className="p-4 md:p-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-5">
        <div>
          <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950">Journal système</h2>
          <p className="text-sm text-foreground-500 mt-1">
            Erreurs de la plateforme, paiements échoués et logs système : le détail réel de ce qui s’est passé.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium whitespace-nowrap self-start md:self-auto ${
            activeCount === 0 ? 'bg-background-100 text-foreground-600' : 'bg-accent-100 text-accent-700'
          }`}
        >
          <i className={activeCount === 0 ? 'ri-pause-circle-line' : 'ri-radar-line'}></i>
          {activeCount === 0 ? 'Toutes les surveillances en pause' : `${activeCount} surveillance(s) active(s)`}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 rounded-full bg-background-100 border border-background-200/70 mb-5 w-fit max-w-full">
        {[
          { key: 'system' as Tab, label: 'Logs système', icon: 'ri-terminal-line', off: false },
          { key: 'health' as Tab, label: 'Santé de la plateforme', icon: 'ri-heart-pulse-line', off: !errorsSwitch.enabled },
          { key: 'ai' as Tab, label: 'Appels API IA', icon: 'ri-robot-2-line', off: false },
          { key: 'errors' as Tab, label: 'Erreurs plateforme', icon: 'ri-bug-line', off: !errorsSwitch.enabled },
          { key: 'payments' as Tab, label: 'Paiements échoués', icon: 'ri-secure-payment-line', off: !paymentsSwitch.enabled },
        ].map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            title={t.off ? 'Source suspendue temporairement' : undefined}
            className={`flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
              tab === t.key
                ? 'bg-background-50 text-foreground-900 shadow-sm'
                : t.off
                  ? 'text-foreground-400 hover:text-foreground-500'
                  : 'text-foreground-500 hover:text-foreground-800'
            }`}
          >
            <i className={`${t.icon} text-sm`}></i>
            {t.label}
            {t.off && (
              <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-background-200/70 text-foreground-500 font-semibold">
                off
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Interrupteurs : un seul endroit pour suspendre / rallumer */}
      <div className="rounded-lg border border-background-200/70 bg-background-50 mb-6 overflow-hidden">
        <div className="flex items-center gap-2 px-4 py-3 bg-background-100/40">
          <i className="ri-toggle-line text-primary-600"></i>
          <h3 className="text-xs font-semibold text-foreground-900">Surveillances et journal</h3>
          <span className="text-[10px] text-foreground-400 ml-auto hidden sm:inline">
            Choix mémorisé sur cet appareil · aucune republication nécessaire
          </span>
        </div>
        <MonitorSwitchRow monitorKey="platform_error_logs" enabled={errorsSwitch.enabled} onToggle={errorsSwitch.toggle} />
        <MonitorSwitchRow monitorKey="payment_attempt_logs" enabled={paymentsSwitch.enabled} onToggle={paymentsSwitch.toggle} />
        <MonitorSwitchRow monitorKey="domain_monitor" enabled={domainSwitch.enabled} onToggle={domainSwitch.toggle} />
      </div>

      {tab === 'errors' && (
        errorsSwitch.enabled ? (
          <PlatformErrorsTab />
        ) : (
          <DisabledTab title="Erreurs plateforme" table="platform_error_logs" onEnable={() => errorsSwitch.toggle(true)} />
        )
      )}
      {tab === 'payments' && (
        paymentsSwitch.enabled ? (
          <PaymentAttemptsTab />
        ) : (
          <DisabledTab title="Paiements échoués" table="payment_attempt_logs" onEnable={() => paymentsSwitch.toggle(true)} />
        )
      )}
      {tab === 'system' && <SystemLogsTab />}
      {tab === 'health' && <PlatformHealthTab />}
      {tab === 'ai' && <AiApiLogsTab />}
    </div>
  );
}