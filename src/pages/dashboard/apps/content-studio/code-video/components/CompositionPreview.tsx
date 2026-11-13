import { useEffect, useRef, useState, type ComponentType, type ReactNode, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { Component as ReactComponent } from 'react';
import { formatFrameTime } from '@/lib/codeVideoProjects';
import { VideoFrameProvider, type CodeVideoHandle } from '@/lib/codeVideoRuntime';

export type { CodeVideoHandle };

interface CompositionPreviewProps {
  Component: ComponentType<Record<string, unknown>> | null;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  background: string;
  playerRef: RefObject<CodeVideoHandle | null>;
  captureRef: RefObject<HTMLDivElement | null>;
  voiceOverUrl?: string | null;
}

const MAX_PREVIEW_HEIGHT = 380;

/**
 * Garde d'erreur local : si la composition écrite par l'utilisateur lève une
 * exception pendant le rendu d'une image, seule la zone d'aperçu affiche un
 * message. La page « Vidéo codée » reste utilisable (code, réglages, export).
 */
class CompositionBoundary extends ReactComponent<{ children: ReactNode; onError: (message: string) => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    this.props.onError(error?.message || 'Erreur de rendu de la composition.');
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 bg-background-100">
          <i className="ri-error-warning-line text-2xl text-accent-500 mb-2"></i>
          <p className="text-xs font-semibold text-foreground-800">La composition a rencontré une erreur</p>
          <p className="text-[11px] text-foreground-500 mt-1">Corrigez le code puis relancez la compilation.</p>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Aperçu d'une composition Remotion, image par image.
 *
 * Deux scènes sont rendues avec la même image courante :
 *  • la scène visible, réduite pour tenir dans le panneau ;
 *  • une scène hors écran, à la taille réelle de la vidéo, utilisée
 *    uniquement pour la capture à l'export.
 *
 * Pourquoi deux scènes ? Parce que la capture (html2canvas) d'un élément
 * placé sous un parent `transform: scale()` produisait une vidéo réduite
 * et décalée dans le coin. En capturant une scène à taille réelle, sans
 * transformation, le MP4 retrouve exactement le rendu de l'aperçu.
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
  const [renderError, setRenderError] = useState('');

  const frameRef = useRef(0);
  const total = Math.max(1, Math.round(durationInFrames));
  const safeFps = Math.max(1, Math.round(fps));

  useEffect(() => { frameRef.current = frame; }, [frame]);

  // Nouvelle composition ou nouvelle durée : on repart du début.
  useEffect(() => {
    setPlaying(false);
    setFrame(0);
    frameRef.current = 0;
  }, [Component, total, safeFps]);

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

  // Boucle de lecture (requestAnimationFrame → image courante).
  useEffect(() => {
    if (!playing) return undefined;
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const delta = Math.min(0.25, (now - last) / 1000);
      last = now;
      let next = frameRef.current + delta * safeFps;
      if (next >= total) {
        next %= total;
        // La vidéo repart du début : la voix off aussi, pour rester synchrone.
        const audio = audioRef.current;
        if (audio) audio.currentTime = 0;
      }
      frameRef.current = next;
      setFrame(next);
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, safeFps, total]);

  // Synchronisation de la voix off avec la lecture.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      const target = frameRef.current / safeFps;
      if (Number.isFinite(target)) audio.currentTime = target;
      void audio.play().catch(() => {});
    } else {
      audio.pause();
    }
  }, [playing, safeFps]);

  // Contrôleur exposé au panneau d'export.
  useEffect(() => {
    playerRef.current = {
      play: () => setPlaying(true),
      pause: () => setPlaying(false),
      seekTo: (value: number) => {
        const clamped = Math.max(0, Math.min(total - 1, Math.round(value)));
        frameRef.current = clamped;
        flushSync(() => {
          setPlaying(false);
          setFrame(clamped);
        });
      },
      isPlaying: () => playing,
    };
    return () => { playerRef.current = null; };
  }, [playerRef, total, playing]);

  const scale = Math.max(0.12, Math.min(1, available / Math.max(1, width), MAX_PREVIEW_HEIGHT / Math.max(1, height)));
  const displayWidth = Math.round(width * scale);
  const displayHeight = Math.round(height * scale);
  const shownFrame = Math.floor(frame);

  const togglePlay = () => setPlaying((value) => !value);

  const handleSeek = (value: number) => {
    setPlaying(false);
    frameRef.current = value;
    setFrame(value);
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = value / safeFps;
    }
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
            <div style={{ width, height, overflow: 'hidden', background, position: 'relative' }}>
              <VideoFrameProvider frame={frame} config={{ fps: safeFps, width, height, durationInFrames: total }}>
                <CompositionBoundary onError={setRenderError}>
                  <Component />
                </CompositionBoundary>
              </VideoFrameProvider>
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
          {formatFrameTime(shownFrame, safeFps)}
        </span>
        <input
          type="range"
          min={0}
          max={total - 1}
          value={Math.min(shownFrame, total - 1)}
          onChange={(e) => handleSeek(Number(e.target.value))}
          className="flex-1 h-1.5 rounded-full appearance-none bg-background-200 accent-primary-500 cursor-pointer"
          aria-label="Position de lecture"
        />
        <span className="text-[11px] font-mono text-foreground-400 flex-shrink-0 w-16 text-right">
          {formatFrameTime(total, safeFps)}
        </span>
      </div>

      <div className="flex items-center flex-wrap gap-x-4 gap-y-1 text-[11px] text-foreground-400 px-1">
        {renderError ? (
          <span className="inline-flex items-center gap-1 text-accent-700"><i className="ri-error-warning-line"></i>{renderError}</span>
        ) : (
          <span className="inline-flex items-center gap-1"><i className="ri-movie-line"></i>{shownFrame} / {total} frames</span>
        )}
        <span className="inline-flex items-center gap-1"><i className="ri-speed-line"></i>{safeFps} i/s</span>
        <span className="inline-flex items-center gap-1"><i className="ri-crop-line"></i>{width}×{height}</span>
        {voiceOverUrl && (
          <span className="inline-flex items-center gap-1 text-secondary-700">
            <i className="ri-volume-up-line"></i>
            Voix off
          </span>
        )}
      </div>

      <audio ref={audioRef} src={voiceOverUrl || undefined} preload="auto" style={{ display: 'none' }} />

      {/*
        Scène de capture : taille réelle, aucune transformation parente.
        Hors écran (et hors de portée du pointeur) pour ne jamais être vue,
        mais rendue dans le document afin que la capture soit fidèle.
      */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: 0,
          left: -20000,
          width,
          height,
          overflow: 'hidden',
          pointerEvents: 'none',
        }}
      >
        <div
          ref={captureRef}
          style={{ width, height, overflow: 'hidden', background, position: 'relative' }}
        >
          <VideoFrameProvider frame={frame} config={{ fps: safeFps, width, height, durationInFrames: total }}>
            <Component />
          </VideoFrameProvider>
        </div>
      </div>
    </div>
  );
}