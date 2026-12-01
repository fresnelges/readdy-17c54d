import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { uploadMediaFile } from '@/hooks/useUpload';
import {
  EMPTY_TENANT_PWA,
  countTenantSubscribers,
  fetchTenantPwaSettings,
  formatBroadcastDate,
  listTenantBroadcasts,
  saveTenantPwaSettings,
  sendTenantBroadcast,
  type TenantBroadcast,
  type TenantPwaSettings,
} from '@/lib/tenantPwa';

/**
 * PWA du commerce — application installable avec le branding du site.
 * Le commerçant active l'application, définit son nom/logo/couleurs, puis
 * envoie des messages de diffusion aux visiteurs qui l'ont installée.
 */
export default function TenantPwaSettings() {
  const { user } = useAuth();
  const merchantId = Number(user?.id || 0);
  const storeName = String(user?.nomcommerce || user?.name || 'Ma boutique').trim();

  const [settings, setSettings] = useState<TenantPwaSettings>({ ...EMPTY_TENANT_PWA });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const [subscribers, setSubscribers] = useState(0);
  const [broadcasts, setBroadcasts] = useState<TenantBroadcast[]>([]);
  const [message, setMessage] = useState({ title: '', body: '', url: '' });
  const [sending, setSending] = useState(false);
  const [sendInfo, setSendInfo] = useState('');

  const load = useCallback(async () => {
    if (!merchantId) return;
    setLoading(true);
    try {
      const [cfg, count, history] = await Promise.all([
        fetchTenantPwaSettings(merchantId),
        countTenantSubscribers(merchantId),
        listTenantBroadcasts(merchantId),
      ]);
      setSettings({ ...cfg, appName: cfg.appName || storeName, shortName: cfg.shortName || storeName.slice(0, 12) });
      setSubscribers(count);
      setBroadcasts(history);
    } finally {
      setLoading(false);
    }
  }, [merchantId, storeName]);

  useEffect(() => {
    void load();
  }, [load]);

  const toast = (text: string) => {
    setNotice(text);
    window.setTimeout(() => setNotice(''), 4000);
  };

  const uploadLogo = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    setUploading(true);
    try {
      const url = await uploadMediaFile(file, 'pwa-logos');
      setSettings((prev) => ({ ...prev, logoUrl: url }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Le logo n'a pas pu être envoyé.");
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      await saveTenantPwaSettings(merchantId, {
        ...settings,
        appName: settings.appName.trim() || storeName,
        shortName: settings.shortName.trim() || storeName.slice(0, 12),
      });
      toast('Réglages de l’application enregistrés.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Enregistrement impossible.');
    } finally {
      setSaving(false);
    }
  };

  const send = async () => {
    setSending(true);
    setError('');
    setSendInfo('');
    try {
      const result = await sendTenantBroadcast(merchantId, {
        title: message.title,
        body: message.body,
        url: message.url.trim() || '/',
      });
      setSendInfo(
        result.total === 0
          ? 'Aucun appareil abonné pour le moment. Les visiteurs doivent installer l’application puis accepter les notifications.'
          : `Message envoyé à ${result.sent} appareil(s) sur ${result.total} abonné(s).`,
      );
      setMessage({ title: '', body: '', url: '' });
      setBroadcasts(await listTenantBroadcasts(merchantId));
    } catch (err) {
      setError(err instanceof Error ? err.message : "L'envoi a échoué.");
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-foreground-700 flex items-center gap-2">
              <i className="ri-smartphone-line text-primary-600"></i>
              Application du site (PWA)
            </h3>
            <p className="text-xs text-foreground-500 mt-1 max-w-xl leading-relaxed">
              Vos clients installent votre boutique comme une application mobile. Le nom, le logo et
              les couleurs sont ceux de votre site, et les notifications portent votre marque.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSettings((prev) => ({ ...prev, enabled: !prev.enabled }))}
            className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
              settings.enabled
                ? 'bg-accent-500 text-background-50'
                : 'bg-background-100 text-foreground-600 hover:bg-background-200/70'
            }`}
          >
            <i className={settings.enabled ? 'ri-toggle-fill' : 'ri-toggle-line'}></i>
            {settings.enabled ? 'Activée' : 'Désactivée'}
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 lg:grid-cols-[1fr_220px] gap-5">
          <div className="space-y-4 min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label className="block text-xs font-medium text-foreground-600 mb-1.5">Nom de l’application</label>
                <input
                  value={settings.appName}
                  onChange={(e) => setSettings((prev) => ({ ...prev, appName: e.target.value.slice(0, 60) }))}
                  placeholder={storeName}
                  className="w-full px-3 py-2.5 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 focus:outline-none focus:border-primary-300 box-border"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-foreground-600 mb-1.5">Nom court (icône)</label>
                <input
                  value={settings.shortName}
                  onChange={(e) => setSettings((prev) => ({ ...prev, shortName: e.target.value.slice(0, 12) }))}
                  placeholder={storeName.slice(0, 12)}
                  className="w-full px-3 py-2.5 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 focus:outline-none focus:border-primary-300 box-border"
                />
                <p className="text-[11px] text-foreground-400 mt-1">12 caractères maximum.</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground-600 mb-1.5">Description</label>
              <textarea
                value={settings.description}
                onChange={(e) => setSettings((prev) => ({ ...prev, description: e.target.value.slice(0, 200) }))}
                rows={2}
                placeholder={`Boutique en ligne de ${storeName}`}
                className="w-full px-3 py-2.5 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 focus:outline-none focus:border-primary-300 resize-none box-border"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="min-w-0 sm:col-span-1">
                <label className="block text-xs font-medium text-foreground-600 mb-1.5">Couleur principale</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={settings.themeColor}
                    onChange={(e) => setSettings((prev) => ({ ...prev, themeColor: e.target.value }))}
                    className="w-9 h-9 rounded-md border border-background-200/70 cursor-pointer bg-background-50 p-0.5"
                  />
                  <input
                    value={settings.themeColor}
                    onChange={(e) => setSettings((prev) => ({ ...prev, themeColor: e.target.value.slice(0, 7) }))}
                    className="flex-1 min-w-0 px-2.5 py-2 bg-background-100 border border-background-200/70 rounded-lg text-xs font-mono text-foreground-900 focus:outline-none"
                  />
                </div>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-foreground-600 mb-1.5">Couleur de fond</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={settings.backgroundColor}
                    onChange={(e) => setSettings((prev) => ({ ...prev, backgroundColor: e.target.value }))}
                    className="w-9 h-9 rounded-md border border-background-200/70 cursor-pointer bg-background-50 p-0.5"
                  />
                  <input
                    value={settings.backgroundColor}
                    onChange={(e) => setSettings((prev) => ({ ...prev, backgroundColor: e.target.value.slice(0, 7) }))}
                    className="flex-1 min-w-0 px-2.5 py-2 bg-background-100 border border-background-200/70 rounded-lg text-xs font-mono text-foreground-900 focus:outline-none"
                  />
                </div>
              </div>
              <div className="min-w-0">
                <label className="block text-xs font-medium text-foreground-600 mb-1.5">Affichage</label>
                <select
                  value={settings.displayMode}
                  onChange={(e) => setSettings((prev) => ({ ...prev, displayMode: e.target.value }))}
                  className="w-full px-3 py-2.5 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 cursor-pointer focus:outline-none"
                >
                  <option value="standalone">Application (plein écran)</option>
                  <option value="minimal-ui">Minimal (barre réduite)</option>
                  <option value="browser">Navigateur</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-foreground-600 mb-1.5">Logo de l’application</label>
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                <div className="w-16 h-16 rounded-lg bg-background-100 border border-background-200/70 overflow-hidden flex items-center justify-center flex-shrink-0">
                  {settings.logoUrl ? (
                    <img src={settings.logoUrl} alt="Logo de l'application" className="w-full h-full object-cover object-top" />
                  ) : uploading ? (
                    <i className="ri-loader-4-line animate-spin text-foreground-400"></i>
                  ) : (
                    <i className="ri-image-line text-xl text-foreground-300"></i>
                  )}
                </div>
                <div className="min-w-0">
                  <label className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-foreground-950 text-background-50 text-xs font-medium cursor-pointer hover:bg-foreground-800 transition-colors whitespace-nowrap">
                    <i className="ri-upload-cloud-line"></i>
                    {settings.logoUrl ? 'Remplacer le logo' : 'Choisir un logo'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => void uploadLogo(e.target.files?.[0])}
                    />
                  </label>
                  <p className="text-[11px] text-foreground-400 mt-2 leading-relaxed">
                    Image carrée recommandée (512 × 512). Sans logo, l’icône Zifek par défaut est utilisée.
                  </p>
                </div>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg bg-background-100 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.noticesEnabled}
                onChange={(e) => setSettings((prev) => ({ ...prev, noticesEnabled: e.target.checked }))}
                className="mt-0.5 w-4 h-4 accent-primary-500 cursor-pointer"
              />
              <span className="text-xs text-foreground-700 leading-relaxed">
                Autoriser les notifications de mon site (nouvelles offres, messages de diffusion).
              </span>
            </label>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void save()}
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-primary-500 text-background-50 rounded-full text-sm font-medium whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50"
              >
                {saving ? <><i className="ri-loader-4-line animate-spin"></i>Enregistrement…</> : <><i className="ri-check-line"></i>Enregistrer</>}
              </button>
              {notice && (
                <span className="text-xs text-accent-700 flex items-center gap-1">
                  <i className="ri-checkbox-circle-line"></i>{notice}
                </span>
              )}
            </div>

            {error && (
              <p className="text-xs text-red-600 flex items-start gap-1.5">
                <i className="ri-error-warning-line mt-0.5"></i>{error}
              </p>
            )}
          </div>

          {/* Aperçu de l'icône */}
          <div className="rounded-lg bg-background-100 p-4 flex flex-col items-center text-center">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-foreground-500 self-start mb-3">
              Aperçu
            </span>
            <div
              className="w-16 h-16 rounded-2xl overflow-hidden flex items-center justify-center"
              style={{ backgroundColor: settings.backgroundColor }}
            >
              {settings.logoUrl ? (
                <img src={settings.logoUrl} alt="Aperçu de l'icône" className="w-full h-full object-cover object-top" />
              ) : (
                <i className="ri-store-2-line text-2xl" style={{ color: settings.themeColor }}></i>
              )}
            </div>
            <p className="mt-2.5 text-xs font-semibold text-foreground-900 line-clamp-2 break-words">
              {settings.shortName || storeName.slice(0, 12)}
            </p>
            <span
              className="mt-2 px-2 py-0.5 rounded-full text-[10px] font-semibold"
              style={{ backgroundColor: settings.themeColor, color: settings.backgroundColor }}
            >
              {settings.enabled ? 'Application active' : 'Inactive'}
            </span>
            <p className="mt-3 text-[11px] text-foreground-500 leading-relaxed">
              {subscribers} appareil(s) abonné(s) aux notifications.
            </p>
          </div>
        </div>
      </div>

      {/* Diffusion */}
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-5 md:p-6">
        <h3 className="text-sm font-semibold text-foreground-700 flex items-center gap-2">
          <i className="ri-notification-3-line text-accent-600"></i>
          Message de diffusion
        </h3>
        <p className="text-xs text-foreground-500 mt-1 leading-relaxed">
          Envoyez une annonce à tous ceux qui ont installé votre application. Elle arrive même
          lorsque l’application est fermée.
        </p>

        <div className="mt-4 space-y-3">
          <div className="min-w-0">
            <label className="block text-xs font-medium text-foreground-600 mb-1.5">Titre</label>
            <input
              value={message.title}
              onChange={(e) => setMessage((prev) => ({ ...prev, title: e.target.value.slice(0, 80) }))}
              placeholder="Ex : Promo du week-end"
              className="w-full px-3 py-2.5 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 focus:outline-none focus:border-primary-300 box-border"
            />
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-medium text-foreground-600 mb-1.5">Message</label>
            <textarea
              value={message.body}
              onChange={(e) => setMessage((prev) => ({ ...prev, body: e.target.value.slice(0, 300) }))}
              rows={3}
              placeholder="Ex : −20 % sur toute la boutique jusqu’à dimanche."
              className="w-full px-3 py-2.5 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 focus:outline-none focus:border-primary-300 resize-none box-border"
            />
            <p className="text-[11px] text-foreground-400 mt-1">{message.body.length}/300 caractères</p>
          </div>
          <div className="min-w-0">
            <label className="block text-xs font-medium text-foreground-600 mb-1.5">Lien à ouvrir (optionnel)</label>
            <input
              value={message.url}
              onChange={(e) => setMessage((prev) => ({ ...prev, url: e.target.value.slice(0, 200) }))}
              placeholder="/products"
              className="w-full px-3 py-2.5 bg-background-100 border border-background-200/70 rounded-lg text-sm text-foreground-900 focus:outline-none focus:border-primary-300 box-border"
            />
            <p className="text-[11px] text-foreground-400 mt-1">
              Par défaut, le clic ouvre la page d’accueil de votre site.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void send()}
            disabled={sending || !message.title.trim() || !message.body.trim()}
            className="inline-flex items-center gap-2 px-6 py-2.5 bg-accent-500 text-background-50 rounded-full text-sm font-medium whitespace-nowrap hover:bg-accent-600 transition-colors cursor-pointer disabled:opacity-50"
          >
            {sending ? <><i className="ri-loader-4-line animate-spin"></i>Envoi…</> : <><i className="ri-send-plane-fill"></i>Envoyer la notification</>}
          </button>
          {sendInfo && (
            <p className="text-xs text-secondary-900 bg-secondary-100 rounded-lg px-3 py-2 flex items-start gap-1.5">
              <i className="ri-information-line mt-0.5"></i>{sendInfo}
            </p>
          )}
        </div>

        {broadcasts.length > 0 && (
          <div className="mt-5 pt-4 border-t border-background-200/70">
            <h4 className="text-xs font-semibold text-foreground-500 uppercase tracking-wider mb-2">
              Derniers envois
            </h4>
            <div className="space-y-2">
              {broadcasts.map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-3 rounded-lg bg-background-100 px-3 py-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground-900 truncate">{item.title}</p>
                    <p className="text-[11px] text-foreground-500 line-clamp-2">{item.body}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <span className="text-[11px] font-semibold text-accent-700">{item.recipients} envoi(s)</span>
                    <p className="text-[10px] text-foreground-400">
                      {formatBroadcastDate(item.created_at)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}