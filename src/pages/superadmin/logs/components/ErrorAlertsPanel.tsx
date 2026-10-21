import { useState } from 'react';
import {
  acknowledgeAllErrorAlerts,
  acknowledgeErrorAlert,
  saveErrorAlertConfig,
  type ErrorAlertConfig,
  type PlatformErrorAlert,
} from '@/lib/platformLogs';
import { openErrorPage, prettyPage } from './logUtils';

interface ErrorAlertsPanelProps {
  alerts: PlatformErrorAlert[];
  config: ErrorAlertConfig;
  onConfigSaved: (config: ErrorAlertConfig) => void;
  onRefresh: () => void;
  onFocusPage: (page: string) => void;
}

function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const hours = Math.round(min / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
}

export default function ErrorAlertsPanel({ alerts, config, onConfigSaved, onRefresh, onFocusPage }: ErrorAlertsPanelProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [draft, setDraft] = useState<ErrorAlertConfig>(config);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [working, setWorking] = useState<number | null>(null);

  const openSettings = () => {
    setDraft(config);
    setMessage(null);
    setSettingsOpen(true);
  };

  const handleSave = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await saveErrorAlertConfig(draft);
      onConfigSaved(draft);
      setMessage('Seuil enregistré');
      setTimeout(() => setSettingsOpen(false), 700);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Impossible d'enregistrer le seuil");
    } finally {
      setSaving(false);
    }
  };

  const handleAck = async (id: number) => {
    setWorking(id);
    try {
      await acknowledgeErrorAlert(id);
      onRefresh();
    } catch {
      /* best-effort */
    } finally {
      setWorking(null);
    }
  };

  const handleAckAll = async () => {
    try {
      await acknowledgeAllErrorAlerts();
      onRefresh();
    } catch {
      /* best-effort */
    }
  };

  return (
    <div className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h3 className="text-xs font-semibold text-foreground-700 flex items-center gap-2">
          <i className={`ri-alarm-warning-line ${alerts.length > 0 ? 'text-red-500' : 'text-accent-500'}`}></i>
          Alertes automatiques
          <span className="text-[10px] font-normal text-foreground-400">
            seuil : {config.threshold} erreur(s) / {config.windowMinutes} min sur une même page
          </span>
        </h3>
        <div className="flex items-center gap-2">
          {alerts.length > 0 && (
            <button
              onClick={handleAckAll}
              className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-background-50 border border-background-200/70 text-foreground-600 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
            >
              <i className="ri-check-double-line"></i>Tout acquitter
            </button>
          )}
          <button
            onClick={openSettings}
            className="flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-secondary-100 text-secondary-900 hover:bg-secondary-200/70 transition-colors cursor-pointer whitespace-nowrap"
          >
            <i className="ri-equalizer-line"></i>Régler le seuil
          </button>
        </div>
      </div>

      {alerts.length === 0 ? (
        <div className="rounded-lg border border-background-200/70 bg-background-50 px-4 py-3 flex items-center gap-2">
          <i className="ri-shield-check-line text-accent-500"></i>
          <p className="text-[11px] text-foreground-500">
            Aucune page ne dépasse le seuil d’erreurs pour l’instant. Une alerte apparaîtra ici dès qu’une page dépassera
            {' '}
            {config.threshold} erreur(s) en {config.windowMinutes} minutes.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {alerts.map((alert) => (
            <div key={alert.id} className="rounded-lg border border-red-200/70 bg-red-50/60 p-3 md:p-4">
              <div className="flex flex-col md:flex-row md:items-start gap-3">
                <span className="w-8 h-8 rounded-lg bg-red-100 text-red-600 flex items-center justify-center flex-shrink-0">
                  <i className="ri-error-warning-line text-sm"></i>
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-xs font-semibold text-foreground-950">{prettyPage(alert.page)}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 font-semibold whitespace-nowrap">
                      {alert.occurrences} erreurs / {alert.window_minutes} min
                    </span>
                    <span className="text-[10px] text-foreground-500 whitespace-nowrap">seuil {alert.threshold}</span>
                    <span className="text-[10px] text-foreground-400 whitespace-nowrap">{relativeTime(alert.last_seen_at)}</span>
                  </div>
                  <p className="text-[11px] text-foreground-700 break-words line-clamp-2">{alert.sample_message || 'Erreur sans message'}</p>
                  <p className="text-[10px] text-foreground-400 font-mono mt-0.5 break-all">{alert.page}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => openErrorPage({ page: alert.page })}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium bg-primary-500 text-background-50 hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <i className="ri-external-link-line"></i>Ouvrir la page
                  </button>
                  <button
                    onClick={() => onFocusPage(alert.page)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium bg-background-50 border border-background-200/70 text-foreground-700 hover:bg-background-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <i className="ri-list-check-2"></i>Voir les incidents
                  </button>
                  <button
                    onClick={() => handleAck(alert.id)}
                    disabled={working === alert.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium bg-accent-500 text-background-50 hover:bg-accent-600 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                  >
                    <i className="ri-check-line"></i>Acquitter
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {settingsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
          <div className="w-full max-w-md rounded-lg bg-background-50 border border-background-200/70 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-background-200/70">
              <h4 className="text-sm font-semibold text-foreground-950 flex items-center gap-2">
                <i className="ri-equalizer-line text-primary-500"></i>
                Seuil d’alerte des erreurs
              </h4>
              <button
                onClick={() => setSettingsOpen(false)}
                className="w-7 h-7 flex items-center justify-center rounded-md text-foreground-500 hover:bg-background-100 transition-colors cursor-pointer"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>
            <div className="p-4 space-y-3">
              <label className="block">
                <span className="text-[11px] font-medium text-foreground-600">Nombre d’erreurs déclenchant l’alerte</span>
                <input
                  type="number"
                  min={1}
                  value={draft.threshold}
                  onChange={(e) => setDraft({ ...draft, threshold: Math.max(1, Number(e.target.value) || 1) })}
                  className="mt-1 w-full h-9 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-foreground-600">Sur une fenêtre de (minutes)</span>
                <input
                  type="number"
                  min={1}
                  value={draft.windowMinutes}
                  onChange={(e) => setDraft({ ...draft, windowMinutes: Math.max(1, Number(e.target.value) || 1) })}
                  className="mt-1 w-full h-9 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-medium text-foreground-600">Ne pas répéter l’alerte pendant (minutes)</span>
                <input
                  type="number"
                  min={0}
                  value={draft.cooldownMinutes}
                  onChange={(e) => setDraft({ ...draft, cooldownMinutes: Math.max(0, Number(e.target.value) || 0) })}
                  className="mt-1 w-full h-9 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 focus:outline-none focus:border-primary-300"
                />
              </label>
              <p className="text-[10px] text-foreground-400 leading-relaxed">
                Exemple : 5 erreurs en 10 minutes sur la même page → une alerte apparaît ici et sur « Logs Système » dans le menu.
              </p>
              {message && (
                <p className={`text-[11px] ${message === 'Seuil enregistré' ? 'text-accent-700' : 'text-red-600'}`}>{message}</p>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-background-200/70">
              <button
                onClick={() => setSettingsOpen(false)}
                className="px-3 py-1.5 rounded-full text-[11px] font-medium bg-background-100 text-foreground-600 hover:bg-background-200/70 transition-colors cursor-pointer whitespace-nowrap"
              >
                Annuler
              </button>
              <button
                onClick={handleSave}
                disabled={saving}
                className="px-4 py-1.5 rounded-full text-[11px] font-medium bg-primary-500 text-background-50 hover:bg-primary-600 transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                {saving ? 'Enregistrement…' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}