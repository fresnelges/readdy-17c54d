import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { resetTtsConfigCache } from '@/lib/kokoroTts';

/**
 * Carte « Modèles audio » du Super Admin (Paramètres → API & IA).
 *
 * Deux parties, volontairement séparées de la dictée vocale principale :
 *   1. Un SECOND moteur de transcription (style Whisper) — utilisé en secours
 *      automatique quand le premier ne répond pas. L'utilisateur ne voit rien :
 *      sa dictée aboutit simplement.
 *   2. Le MODÈLE AUDIO DE SYNTHÈSE utilisé partout dans les chats (bouton
 *      « Écouter »). Un seul moteur actif à la fois, comme pour l'IA texte.
 *
 * Aucune clé n'est saisie ici : les secrets restent côté serveur
 * (WHISPER_API_KEY / WHISPER_ALT_API_KEY).
 */

interface AudioConfig {
  altEnabled: boolean;
  altLabel: string;
  altApiUrl: string;
  altModel: string;
  ttsEnabled: boolean;
  ttsProvider: string;
  ttsModel: string;
}

const EMPTY: AudioConfig = {
  altEnabled: false,
  altLabel: '',
  altApiUrl: '',
  altModel: '',
  ttsEnabled: true,
  ttsProvider: 'kokoro',
  ttsModel: '',
};

const TTS_PROVIDERS = [
  { id: 'kokoro', label: 'Kokoro (auto-hébergé)', hint: 'Serveur vocal de la plateforme — aucune facturation à la lettre.' },
  { id: 'whisper_tts', label: 'Whisper Voice (serveur local)', hint: 'Moteur vocal local de style Whisper, même infrastructure que la dictée.' },
  { id: 'openai_compatible', label: 'Compatible OpenAI (/v1/audio/speech)', hint: 'Tout serveur vocal exposant l’API OpenAI (Piper, XTTS, Faster-Whisper-TTS…).' },
];

export default function AudioModelsSettings() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [cfg, setCfg] = useState<AudioConfig>(EMPTY);
  const [savingAlt, setSavingAlt] = useState(false);
  const [savingTts, setSavingTts] = useState(false);
  const [altSaved, setAltSaved] = useState(false);
  const [ttsSaved, setTtsSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string; latencyMs?: number } | null>(null);

  const call = useCallback(async (payload: Record<string, unknown>) => {
    const base = import.meta.env.VITE_PUBLIC_SUPABASE_URL as string;
    const anon = import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY as string;
    const resp = await fetch(`${base}/functions/v1/transcribe-audio`, {
      method: 'POST',
      headers: { apikey: anon, Authorization: `Bearer ${anon}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    let data: Record<string, unknown> = {};
    try { data = (await resp.json()) as Record<string, unknown>; } catch { data = {}; }
    if (!resp.ok) {
      throw new Error(String(data?.message || data?.error || 'Erreur du serveur audio'));
    }
    return data;
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    setLoading(true);
    call({ action: 'admin_config', userId: user.id })
      .then((data) => {
        if (cancelled) return;
        setCfg({
          altEnabled: data?.altEnabled === true,
          altLabel: String(data?.altLabel || ''),
          altApiUrl: String(data?.altApiUrl || ''),
          altModel: String(data?.altModel || ''),
          ttsEnabled: data?.ttsEnabled !== false,
          ttsProvider: String(data?.ttsProvider || 'kokoro'),
          ttsModel: String(data?.ttsModel || ''),
        });
      })
      .catch(() => { /* valeurs par défaut conservées */ })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [user?.id, call]);

  const saveAlt = async () => {
    if (!user?.id) return;
    setSavingAlt(true);
    setError(null);
    setAltSaved(false);
    if (cfg.altEnabled && !cfg.altApiUrl.trim()) {
      setError("Une URL est nécessaire pour activer le second moteur audio.");
      setSavingAlt(false);
      return;
    }
    try {
      await call({
        action: 'save_alt_config',
        userId: user.id,
        enabled: cfg.altEnabled,
        label: cfg.altLabel.trim(),
        apiUrl: cfg.altApiUrl.trim(),
        model: cfg.altModel.trim(),
      });
      setAltSaved(true);
      setTimeout(() => setAltSaved(false), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally {
      setSavingAlt(false);
    }
  };

  const activateTts = async () => {
    if (!user?.id) return;
    setSavingTts(true);
    setError(null);
    setTtsSaved(false);
    try {
      await call({
        action: 'save_tts_engine',
        userId: user.id,
        provider: cfg.ttsProvider,
        model: cfg.ttsModel.trim(),
        enabled: true,
      });
      setCfg((prev) => ({ ...prev, ttsEnabled: true }));
      // Le site met la configuration vocale en cache : on la vide pour que la
      // nouvelle voix soit prise en compte sans recharger la page.
      resetTtsConfigCache();
      setTtsSaved(true);
      setTimeout(() => setTtsSaved(false), 3000);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Activation impossible.");
    } finally {
      setSavingTts(false);
    }
  };

  const testAlt = async () => {
    if (!user?.id) return;
    setTesting(true);
    setTestResult(null);
    try {
      const data = await call({ action: 'test_connection', userId: user.id, engine: 'alt' });
      setTestResult({
        ok: data?.ok === true,
        message: String(data?.message || 'Test terminé.'),
        latencyMs: typeof data?.latencyMs === 'number' ? data.latencyMs : undefined,
      });
    } catch (e) {
      setTestResult({ ok: false, message: e instanceof Error ? e.message : 'Test impossible.' });
    } finally {
      setTesting(false);
    }
  };

  const providerMeta = TTS_PROVIDERS.find((p) => p.id === cfg.ttsProvider) || TTS_PROVIDERS[0];

  return (
    <div className="space-y-4">
      {/* ── 1. Second moteur de transcription ── */}
      <section className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-lg bg-secondary-100 text-secondary-700 flex items-center justify-center flex-shrink-0">
            <i className="ri-record-circle-line text-lg"></i>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <h3 className="text-sm font-semibold text-foreground-900">Second moteur audio (dictée)</h3>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                cfg.altEnabled && cfg.altApiUrl ? 'bg-green-100 text-green-700' : 'bg-background-100 text-foreground-500'
              }`}>
                {loading ? '…' : cfg.altEnabled && cfg.altApiUrl ? 'En secours actif' : 'Non configuré'}
              </span>
            </div>
            <p className="text-xs text-foreground-500 mb-4">
              Un modèle de type Whisper supplémentaire (autre serveur, autre taille de modèle). Il ne remplace pas
              le premier : il prend le relais <strong className="font-semibold text-foreground-700">uniquement</strong> quand
              celui-ci ne répond pas, pour que la dictée aboutisse toujours.
            </p>

            <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-background-100 mb-4">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-foreground-800">Activer le moteur de secours</p>
                <p className="text-[11px] text-foreground-500">Bascule automatique en cas d&apos;indisponibilité.</p>
              </div>
              <button
                type="button"
                onClick={() => setCfg((prev) => ({ ...prev, altEnabled: !prev.altEnabled }))}
                aria-pressed={cfg.altEnabled}
                className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors cursor-pointer flex-shrink-0 ${
                  cfg.altEnabled ? 'bg-accent-500' : 'bg-background-200'
                }`}
                aria-label={cfg.altEnabled ? 'Désactiver' : 'Activer'}
              >
                <span className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${cfg.altEnabled ? 'translate-x-6' : 'translate-x-1'}`} />
              </button>
            </div>

            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Nom du moteur</label>
                  <input
                    type="text"
                    value={cfg.altLabel}
                    onChange={(e) => setCfg((prev) => ({ ...prev, altLabel: e.target.value }))}
                    placeholder="Whisper large-v3 (secours)"
                    className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Modèle</label>
                  <input
                    type="text"
                    value={cfg.altModel}
                    onChange={(e) => setCfg((prev) => ({ ...prev, altModel: e.target.value }))}
                    placeholder="Systran/faster-whisper-large-v3"
                    className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-foreground-600 mb-1">
                  URL de transcription du second moteur
                </label>
                <input
                  type="text"
                  value={cfg.altApiUrl}
                  onChange={(e) => setCfg((prev) => ({ ...prev, altApiUrl: e.target.value }))}
                  placeholder="https://whisper-secours.votre-domaine/v1/audio/transcriptions"
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 font-mono"
                />
                <p className="text-[10px] text-foreground-400 mt-1.5">
                  Sa clé se déclare en secret backend sous le nom <span className="font-mono">WHISPER_ALT_API_KEY</span>{' '}
                  (à défaut, la clé du premier moteur est réutilisée).
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-4">
              <button
                type="button"
                onClick={saveAlt}
                disabled={savingAlt || loading}
                className="flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer bg-foreground-950 text-background-50 hover:bg-foreground-800 transition-colors disabled:opacity-50"
              >
                {savingAlt ? (
                  <><i className="ri-loader-4-line animate-spin"></i>Enregistrement…</>
                ) : altSaved ? (
                  <><i className="ri-check-line"></i>Enregistré</>
                ) : (
                  <><i className="ri-save-line"></i>Enregistrer le second moteur</>
                )}
              </button>
              <button
                type="button"
                onClick={testAlt}
                disabled={testing || loading || !cfg.altApiUrl.trim()}
                className="flex items-center gap-2 px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer border border-primary-300 text-primary-700 bg-primary-50 hover:bg-primary-100 transition-colors disabled:opacity-50"
              >
                {testing ? <><i className="ri-loader-4-line animate-spin"></i>Test…</> : <><i className="ri-plug-line"></i>Tester le second moteur</>}
              </button>
            </div>

            {testResult && (
              <div className={`mt-3 flex items-start gap-2 px-3 py-2.5 rounded-lg text-xs ${testResult.ok ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'}`}>
                <i className={`${testResult.ok ? 'ri-checkbox-circle-line' : 'ri-error-warning-line'} mt-0.5 flex-shrink-0`}></i>
                <span>
                  {testResult.message}
                  {typeof testResult.latencyMs === 'number' && <span className="text-foreground-400"> · {testResult.latencyMs} ms</span>}
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── 2. Modèle audio de synthèse, utilisé partout dans les chats ── */}
      <section className="bg-background-50 border border-background-200/70 rounded-lg p-5">
        <div className="flex items-start gap-4">
          <div className="w-10 h-10 rounded-lg bg-accent-100 text-accent-700 flex items-center justify-center flex-shrink-0">
            <i className="ri-volume-up-line text-lg"></i>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap mb-1">
              <h3 className="text-sm font-semibold text-foreground-900">Modèle audio des chats (TTS)</h3>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                cfg.ttsEnabled ? 'bg-green-100 text-green-700' : 'bg-background-100 text-foreground-500'
              }`}>
                {cfg.ttsEnabled ? 'Lecture active partout' : 'Lecture coupée'}
              </span>
            </div>
            <p className="text-xs text-foreground-500 mb-4">
              Le moteur choisi ici est celui que tous les chats utilisent (assistant marchand, espace client,
              support) dès qu&apos;un utilisateur appuie sur « Écouter ». Un seul modèle actif à la fois.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Moteur vocal</label>
                <div className="relative">
                  <select
                    value={cfg.ttsProvider}
                    onChange={(e) => setCfg((prev) => ({ ...prev, ttsProvider: e.target.value }))}
                    className="w-full h-10 px-3 pr-8 rounded-lg border border-background-200/70 bg-background-50 text-xs text-foreground-900 focus:outline-none focus:border-primary-300 cursor-pointer appearance-none"
                  >
                    {TTS_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </select>
                  <i className="ri-arrow-down-s-line absolute right-2.5 top-1/2 -translate-y-1/2 text-foreground-400 pointer-events-none text-xs"></i>
                </div>
                <p className="text-[10px] text-foreground-400 mt-1.5 leading-relaxed">{providerMeta.hint}</p>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-foreground-600 mb-1">Modèle / voix par défaut</label>
                <input
                  type="text"
                  value={cfg.ttsModel}
                  onChange={(e) => setCfg((prev) => ({ ...prev, ttsModel: e.target.value }))}
                  placeholder={cfg.ttsProvider === 'kokoro' ? 'kokoro (ff_siwis)' : 'ex : tts-1 / xtts-v2 / fr_FR-siwis'}
                  className="w-full h-10 px-3 rounded-lg border border-background-200/70 bg-background-50 text-xs text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 font-mono"
                />
                <p className="text-[10px] text-foreground-400 mt-1.5">
                  Laissez vide pour garder le modèle par défaut du serveur vocal.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-4">
              <button
                type="button"
                onClick={activateTts}
                disabled={savingTts || loading}
                className="flex items-center gap-2 px-5 py-2.5 rounded-full text-xs font-semibold whitespace-nowrap cursor-pointer bg-accent-500 text-background-50 hover:bg-accent-600 transition-colors disabled:opacity-50"
              >
                {savingTts ? (
                  <><i className="ri-loader-4-line animate-spin"></i>Activation…</>
                ) : ttsSaved ? (
                  <><i className="ri-check-double-line"></i>Actif partout</>
                ) : (
                  <><i className="ri-flashlight-line"></i>Activer ce modèle partout</>
                )}
              </button>
              <span className="text-[10px] text-foreground-400 flex items-center gap-1.5">
                <i className="ri-shield-check-line text-accent-500"></i>
                Appliqué aux chats sans rechargement de page.
              </span>
            </div>

            {cfg.ttsProvider !== 'kokoro' && (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-100 rounded-md px-3 py-2 mt-3 flex items-start gap-1.5">
                <i className="ri-information-line mt-0.5 flex-shrink-0"></i>
                Ce moteur doit exposer une API compatible OpenAI (<span className="font-mono">/v1/audio/speech</span>).
                Vérifiez qu&apos;il répond avant de l&apos;activer partout.
              </p>
            )}
          </div>
        </div>
      </section>

      {error && (
        <p className="text-xs text-red-600 bg-red-50/70 px-3 py-2 rounded-md flex items-start gap-1.5 max-w-3xl">
          <i className="ri-error-warning-line mt-0.5 flex-shrink-0"></i>
          {error}
        </p>
      )}
    </div>
  );
}