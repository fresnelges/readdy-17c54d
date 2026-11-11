import { useEffect, useRef, useState, type ComponentType, type RefObject } from 'react';
import { Player, type PlayerRef } from '@remotion/player';
import { formatFrameTime } from '@/lib/codeVideoProjects';

interface CompositionPreviewProps {
  Component: ComponentType<Record<string, unknown>> | null;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  background: string;
  playerRef: RefObject<PlayerRef | null>;
  captureRef: RefObject<HTMLDivElement | null>;
  voiceOverUrl?: string | null;
}

const MAX_PREVIEW_HEIGHT = 380;

/**
 * Aperçu d'une composition Remotion.
 * Le lecteur n'affiche pas ses contrôles natifs : ils seraient capturés
 * lors de l'export. On pilote donc la lecture depuis une barre maison.
 */
export default function CompositionPreview({
  Component,
  width,
  height,
  fps,
  durationInFrames,
  background,
  playerRef,
  captureRef,
  voiceOverUrl,
}: CompositionPreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [available, setAvailable] = useState(640);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);

  // La voix off repart du début à chaque changement de piste.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
  }, [voiceOverUrl]);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return undefined;
    const update = () => setAvailable(element.clientWidth || 640);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Synchronise l'affichage avec la frame réellement rendue par Remotion.
  useEffect(() => {
    const player = playerRef.current;
    if (!player) return undefined;
    const target = player as unknown as {
      addEventListener: (type: string, cb: (event: { detail: { frame: number } }) => void) => void;
      removeEventListener: (type: string, cb: (event: { detail: { frame: number } }) => void) => void;
    };
    const onFrame = (event: { detail: { frame: number } }) => setFrame(event.detail.frame);
    target.addEventListener('frameupdate', onFrame);
    return () => target.removeEventListener('frameupdate', onFrame);
  }, [playerRef, Component, durationInFrames, fps]);

  const scale = Math.max(0.12, Math.min(1, available / Math.max(1, width), MAX_PREVIEW_HEIGHT / Math.max(1, height)));
  const displayWidth = Math.round(width * scale);
  const displayHeight = Math.round(height * scale);

  const togglePlay = () => {
    const player = playerRef.current;
    if (!player) return;
    const audio = audioRef.current;
    if (playing) {
      player.pause();
      if (audio) audio.pause();
    } else {
      player.play();
      if (audio) {
        const target = Math.min(frame / Math.max(1, fps), audio.duration || 0);
        audio.currentTime = Number.isFinite(target) ? target : 0;
        void audio.play().catch(() => {});
      }
    }
    setPlaying(!playing);
  };

  const handleSeek = (value: number) => {
    const player = playerRef.current;
    if (!player) return;
    player.pause();
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = value / Math.max(1, fps);
    }
    setPlaying(false);
    player.seekTo(value);
    setFrame(value);
  };

  if (!Component) {
    return (
      <div className="rounded-xl border border-background-200/70 bg-background-100/60 flex flex-col items-center justify-center text-center py-16 px-6">
        <i className="ri-movie-2-line text-3xl text-foreground-300 mb-3"></i>
        <p className="text-sm font-medium text-foreground-700">Aucun aperçu disponible</p>
        <p className="text-xs text-foreground-500 mt-1 max-w-xs">
          Corrigez le code puis relancez la compilation pour voir votre vidéo.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div ref={containerRef} className="rounded-xl border border-background-200/70 bg-foreground-950/95 p-3 overflow-hidden">
        <div style={{ width: displayWidth, height: displayHeight }} className="mx-auto overflow-hidden rounded-lg">
          <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width, height }}>
            {/* Zone capturée à l'export : taille réelle de la composition */}
            <div ref={captureRef} style={{ width, height, overflow: 'hidden', background }}>
              <Player
                ref={playerRef}
                component={Component}
                durationInFrames={Math.max(1, Math.round(durationInFrames))}
                fps={Math.max(1, Math.round(fps))}
                compositionWidth={width}
                compositionHeight={height}
                style={{ width, height }}
                controls={false}
                loop
                clickToPlay={false}
                doubleClickToFullscreen={false}
                acknowledgeRemotionLicense
              />
            </div>
          </div>
        </div>
      </div>

      {/* Barre de lecture */}
      <div className="flex items-center gap-3 px-1">
        <button
          type="button"
          onClick={togglePlay}
          className="w-9 h-9 rounded-full flex items-center justify-center bg-foreground-950 text-background-50 hover:bg-foreground-800 transition-colors cursor-pointer flex-shrink-0"
          title={playing ? 'Pause' : 'Lecture'}
        >
          <i className={playing ? 'ri-pause-line' : 'ri-play-line'}></i>
        </button>
        <span className="text-[11px] font-mono text-foreground-500 flex-shrink-0 w-14">
          {formatFrameTime(frame, fps)}
        </span>
        <input
          type="range"
          min={0}
          max={Math.max(1, Math.round(durationInFrames) - 1)}
          value={Math.min(frame, Math.max(1, Math.round(durationInFrames) - 1))}
          onChange={(e) => handleSeek(Number(e.target.value))}
          className="flex-1 h-1.5 rounded-full appearance-none bg-background-200 accent-primary-500 cursor-pointer"
          aria-label="Position de lecture"
        />
        <span className="text-[11px] font-mono text-foreground-400 flex-shrink-0 w-16 text-right">
          {formatFrameTime(Math.max(0, durationInFrames), fps)}
        </span>
      </div>

      <div className="flex items-center flex-wrap gap-x-4 gap-y-1 text-[11px] text-foreground-400 px-1">
        <span className="inline-flex items-center gap-1"><i className="ri-movie-line"></i>{frame} / {Math.round(durationInFrames)} frames</span>
        <span className="inline-flex items-center gap-1"><i className="ri-speed-line"></i>{fps} i/s</span>
        <span className="inline-flex items-center gap-1"><i className="ri-crop-line"></i>{width}×{height}</span>
        {voiceOverUrl && (
          <span className="inline-flex items-center gap-1 text-secondary-700">
            <i className="ri-volume-up-line"></i>
            Voix off
          </span>
        )}
      </div>

      <audio ref={audioRef} src={voiceOverUrl || undefined} preload="auto" style={{ display: 'none' }} />
    </div>
  );
}