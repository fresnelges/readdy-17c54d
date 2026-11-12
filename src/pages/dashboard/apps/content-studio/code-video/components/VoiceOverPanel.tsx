import { useEffect, useState } from 'react';
import {
  KOKORO_LANGUAGES,
  loadTtsConfig,
  synthesizeSpeech,
  voicesForLanguage,
} from '@/lib/kokoroTts';

export interface VoiceOverTrack {
  blob: Blob;
  url: string;
  seconds: number;
}

interface VoiceOverPanelProps {
  script: string;
  onScriptChange: (value: string) => void;
  track: VoiceOverTrack | null;
  onTrackChange: (track: VoiceOverTrack | null) => void;
  videoSeconds: number;
}

/**
 * Voix off du studio vidéo.
 *
 * La synthèse est assurée par Kokoro TTS (Paramètres → API & IA).
 * Whisper, lui, sert à transcrire la parole en texte : il ne peut pas
 * produire de voix. La piste générée est réutilisée telle quelle à l'export.
 */
export default function VoiceOverPanel({
  script,
  onScriptChange,
  track,
  onTrackChange,
  videoSeconds,
}: VoiceOverPanelProps) {
  const [lang, setLang] = useState('fr');
  const [voice, setVoice] = useState('ff_siwis');
  const [speed, setSpeed] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Bascule globale réglée par le Super Admin (Paramètres → API & IA).
  const [adminEnabled, setAdminEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    loadTtsConfig()
      .then((cfg) => { if (alive) setAdminEnabled(cfg.enabled); })
      .catch(() => { if (alive) setAdminEnabled(true); });
    return () => { alive = false; };
  }, []);

  const voices = voicesForLanguage(lang);

  const changeLanguage = (code: string) => {
    setLang(code);
    const first = voicesForLanguage(code)[0];
    if (first) setVoice(first.id);
  };

  const releaseTrack = (current: VoiceOverTrack | null) => {
    if (current?.url?.startsWith('blob:')) URL.revokeObjectURL(current.url);
  };

  const generate = async () => {
    if (busy || !script.trim() || adminEnabled === false) return;
    setBusy(true);
    setError('');
    try {
      const { blob, url } = await synthesizeSpeech({ text: script, voice, speed });
      const seconds = await new Promise<number>((resolve) => {
        const audio = new Audio();
        const done = (value: number) => resolve(Number.isFinite(value) && value > 0 ? value : 0);
        audio.addEventListener('loadedmetadata', () => done(audio.duration));
        audio.addEventListener('error', () => done(0));
        window.setTimeout(() => done(0), 4000);
        audio.src = url;
      });
      // Libère la piste précédente : évite d'accumuler des fichiers en mémoire.
      releaseTrack(track);
      onTrackChange({ blob, url, seconds });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Génération de la voix impossible.');
    } finally {
      setBusy(false);
    }
  };

  const tooLong = !!track && track.seconds > 0 && track.seconds > videoSeconds + 0.4;

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-xl p-4">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
            <i className="ri-mic-2-line text-secondary-600"></i>
            Voix off
          </h4>
          <p className="text-[11px] text-foreground-500 mt-0.5">
            Synthèse vocale Kokoro · la piste est ajoutée au MP4 exporté.
          </p>
        </div>
        {track && (
          <button
            type="button"
            onClick={() => { releaseTrack(track); onTrackChange(null); }}
            className="px-2.5 py-1 rounded-full text-[11px] font-medium text-foreground-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
          >
            <i className="ri-delete-bin-line mr-1"></i>
            Retirer
          </button>
        )}
      </div>

      <label className="block text-[11px] font-semibold text-foreground-600 mb-1">
        Texte à dire
      </label>
      <textarea
        value={script}
        onChange={(e) => onScriptChange(e.target.value.slice(0, 900))}
        rows={3}
        placeholder="Écrivez la phrase que la voix off doit prononcer…"
        className="w-full px-3 py-2 rounded-lg border border-background-200/70 bg-background-50 text-xs leading-relaxed text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300 resize-none"
      />
      <p className="text-[10px] text-foreground-400 mt-1 mb-3">
        {script.length}/900 caractères
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-500 mb-1">Langue</label>
          <div className="relative">
            <select
              value={lang}
              onChange={(e) => changeLanguage(e.target.value)}
              className="w-full h-9 px-2.5 pr-7 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-900 appearance-none focus:outline-none focus:border-primary-300 cursor-pointer"
            >
              {KOKORO_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.flag} {l.label}</option>
              ))}
            </select>
            <i className="ri-arrow-down-s-line absolute right-2 top-1/2 -translate-y-1/2 text-foreground-400 pointer-events-none text-xs"></i>
          </div>
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-500 mb-1">Voix</label>
          <div className="relative">
            <select
              value={voice}
              onChange={(e) => setVoice(e.target.value)}
              className="w-full h-9 px-2.5 pr-7 rounded-md border border-background-200/70 bg-background-50 text-xs text-foreground-900 appearance-none focus:outline-none focus:border-primary-300 cursor-pointer"
            >
              {voices.map((v) => (
                <option key={v.id} value={v.id}>{v.label} · {v.gender === 'F' ? 'F' : 'M'}</option>
              ))}
            </select>
            <i className="ri-arrow-down-s-line absolute right-2 top-1/2 -translate-y-1/2 text-foreground-400 pointer-events-none text-xs"></i>
          </div>
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase tracking-wider text-foreground-500 mb-1">
            Vitesse {speed.toFixed(2)}×
          </label>
          <input
            type="range"
            min={0.6}
            max={1.6}
            step={0.05}
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="w-full mt-3 accent-primary-500 cursor-pointer"
          />
        </div>
      </div>

      <button
        type="button"
        onClick={generate}
        disabled={busy || !script.trim() || adminEnabled === false}
        className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-secondary-500 text-background-50 text-xs font-bold whitespace-nowrap hover:bg-secondary-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy
          ? <><i className="ri-loader-4-line animate-spin"></i>Génération de la voix…</>
          : <><i className="ri-play-circle-line"></i>{track ? 'Regénérer la voix off' : 'Générer la voix off'}</>}
      </button>

      {adminEnabled === false && (
        <div className="mt-3 flex items-start gap-2 px-3 py-2 rounded-lg bg-accent-50 border border-accent-200/60">
          <i className="ri-volume-mute-line text-accent-600 text-sm mt-0.5"></i>
          <p className="text-[11px] text-accent-800 leading-relaxed">
            La lecture audio (Kokoro TTS) est désactivée par l&apos;administrateur dans
            Paramètres → API &amp; IA. Rallumez la bascule « Lecture audio » pour générer une voix off.
          </p>
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-start gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200/60">
          <i className="ri-error-warning-line text-red-500 text-sm mt-0.5"></i>
          <p className="text-[11px] text-red-700 leading-relaxed">{error}</p>
        </div>
      )}

      {track && (
        <div className="mt-3 rounded-lg border border-background-200/70 bg-background-100/60 p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-semibold text-foreground-700 inline-flex items-center gap-1.5">
              <i className="ri-volume-up-line text-secondary-600"></i>
              Piste prête
            </span>
            <span className="text-[10px] text-foreground-400 font-mono">
              {track.seconds > 0 ? `${track.seconds.toFixed(1)} s` : 'durée inconnue'}
            </span>
          </div>
          <audio src={track.url} controls className="w-full h-9" />
          <a
            href={track.url}
            download={`voix-off-${new Date().toISOString().slice(0, 10)}.mp3`}
            className="mt-2 flex items-center justify-center gap-2 px-3 py-2 rounded-full bg-foreground-950 text-background-50 text-[11px] font-semibold hover:bg-foreground-800 transition-colors cursor-pointer no-underline whitespace-nowrap"
          >
            <i className="ri-download-2-line"></i>
            Télécharger la voix off en MP3
          </a>
          {tooLong && (
            <p className="mt-2 text-[11px] text-accent-800 bg-accent-50 border border-accent-200/50 rounded-md px-2.5 py-1.5 leading-relaxed">
              La voix off est plus longue que la vidéo ({videoSeconds.toFixed(1)} s) : elle sera coupée à la fin du montage.
              Allongez la durée ou raccourcissez le texte.
            </p>
          )}
        </div>
      )}

      <p className="mt-3 text-[10px] text-foreground-400 leading-relaxed flex items-start gap-1.5">
        <i className="ri-information-line mt-0.5 flex-shrink-0"></i>
        <span>
          Whisper (Paramètres → API &amp; IA) transcrit la parole en texte ; il ne génère pas de voix.
          La voix off utilise le moteur Kokoro TTS configuré par l&apos;administrateur de la plateforme.
        </span>
      </p>
    </div>
  );
}