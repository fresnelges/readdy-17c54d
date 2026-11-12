import { useEffect, useRef, useState, type RefObject } from 'react';
import type { CodeVideoHandle } from '@/lib/codeVideoRuntime';
import { ExportCancelledError, exportCompositionAsMp4, type ExportProgress } from '@/lib/remotionExport';

interface ExportControlsProps {
  playerRef: RefObject<CodeVideoHandle | null>;
  captureRef: RefObject<HTMLDivElement | null>;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  background: string;
  name: string;
  audio?: Blob | null;
  disabled?: boolean;
}

function slugify(value: string): string {
  return (value || 'video')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'video';
}

const PHASE_LABEL: Record<ExportProgress['phase'], string> = {
  prepare: 'Préparation',
  capture: 'Rendu des images',
  encode: 'Encodage MP4',
  done: 'Terminé',
};

export default function ExportControls({
  playerRef,
  captureRef,
  width,
  height,
  fps,
  durationInFrames,
  background,
  name,
  audio,
  disabled,
}: ExportControlsProps) {
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [result, setResult] = useState<{ url: string; size: number; frames: number } | null>(null);
  const cancelRef = useRef(false);
  const urlRef = useRef<string | null>(null);

  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
  }, []);

  const totalFrames = Math.max(1, Math.round(durationInFrames));
  const seconds = totalFrames / Math.max(1, fps);
  const estimateSeconds = Math.round(totalFrames * 0.35 + (width * height * totalFrames) / 900000);
  const heavy = totalFrames > 450;

  const start = async () => {
    if (exporting || disabled) return;
    const node = captureRef.current;
    const player = playerRef.current;
    if (!node || !player) {
      setError('L’aperçu doit être chargé avant l’export.');
      return;
    }
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
    setResult(null);
    setError('');
    setNote('');
    setExporting(true);
    cancelRef.current = false;
    setProgress({ phase: 'prepare', ratio: 0, frame: 0, totalFrames });

    try {
      const blob = await exportCompositionAsMp4({
        node,
        player,
        fps: Math.max(1, Math.round(fps)),
        durationInFrames: totalFrames,
        width,
        height,
        background,
        audio: audio || null,
        onProgress: setProgress,
        shouldCancel: () => cancelRef.current,
      });
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      setResult({ url, size: blob.size, frames: totalFrames });
    } catch (e) {
      setProgress(null);
      if (e instanceof ExportCancelledError) {
        setNote('Export annulé — aucune vidéo n’a été créée.');
        setError('');
      } else {
        setError(e instanceof Error ? e.message : 'Export impossible.');
      }
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="bg-background-50 border border-background-200/70 rounded-xl p-4">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h4 className="text-sm font-semibold text-foreground-900 flex items-center gap-2">
            <i className="ri-download-2-line text-accent-500"></i>
            Exporter la vidéo
          </h4>
          <p className="text-xs text-foreground-500 mt-0.5">
            {seconds.toFixed(1)} s · {totalFrames} images · {width}×{height} · MP4 (H.264)
          </p>
        </div>
        <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-background-100 text-foreground-500 whitespace-nowrap">
          ≈ {estimateSeconds} s de rendu
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 mb-3">
        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-medium bg-background-100 text-foreground-600 whitespace-nowrap">
          <i className="ri-video-line"></i>
          Image
        </span>
        {audio ? (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-medium bg-secondary-100 text-secondary-800 whitespace-nowrap">
            <i className="ri-volume-up-line"></i>
            Voix off incluse
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-medium bg-background-100 text-foreground-400 whitespace-nowrap">
            <i className="ri-volume-mute-line"></i>
            Sans audio
          </span>
        )}
      </div>

      {heavy && !exporting && (
        <div className="mb-3 flex items-start gap-2 px-3 py-2 rounded-lg bg-accent-50 border border-accent-200/50">
          <i className="ri-alert-line text-accent-600 text-sm mt-0.5"></i>
          <p className="text-[11px] text-accent-800 leading-relaxed">
            Cette vidéo est longue ({totalFrames} images). Le rendu se fait dans votre navigateur : gardez cet onglet ouvert.
            Réduisez la durée ou la cadence si le rendu est trop lent.
          </p>
        </div>
      )}

      {!exporting ? (
        <button
          type="button"
          onClick={start}
          disabled={disabled}
          className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-full bg-primary-500 text-background-50 text-sm font-bold whitespace-nowrap hover:bg-primary-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <i className="ri-film-line"></i>
          Générer le MP4
        </button>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-foreground-600">
            <span className="inline-flex items-center gap-1.5">
              <i className="ri-loader-4-line animate-spin text-primary-500"></i>
              {progress ? PHASE_LABEL[progress.phase] : 'Préparation'}
            </span>
            <span className="font-mono">{Math.round((progress?.ratio || 0) * 100)}%</span>
          </div>
          <div className="h-2 rounded-full bg-background-200/70 overflow-hidden">
            <div
              className="h-full bg-primary-500 transition-[width] duration-200"
              style={{ width: `${Math.round((progress?.ratio || 0) * 100)}%` }}
            ></div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-foreground-400">
              Image {progress?.frame || 0} / {progress?.totalFrames || totalFrames}
            </span>
            <button
              type="button"
              onClick={() => { cancelRef.current = true; }}
              className="text-[11px] font-medium text-red-600 hover:text-red-700 cursor-pointer"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="mt-3 flex items-start gap-2 px-3 py-2 rounded-lg bg-red-50 border border-red-200/60">
          <i className="ri-error-warning-line text-red-500 text-sm mt-0.5"></i>
          <p className="text-[11px] text-red-700 leading-relaxed">{error}</p>
        </div>
      )}

      {note && !error && (
        <div className="mt-3 flex items-start gap-2 px-3 py-2 rounded-lg bg-background-100 border border-background-200/70">
          <i className="ri-information-line text-foreground-500 text-sm mt-0.5"></i>
          <p className="text-[11px] text-foreground-600 leading-relaxed">{note}</p>
        </div>
      )}

      {result && (
        <div className="mt-3 rounded-lg border border-background-200/70 bg-background-100/60 p-3">
          <div className="flex items-center gap-2 mb-2">
            <i className="ri-checkbox-circle-line text-accent-600"></i>
            <p className="text-xs font-semibold text-foreground-800">
              Vidéo prête — {(result.size / 1048576).toFixed(2)} Mo
            </p>
          </div>
          <video src={result.url} controls className="w-full rounded-md bg-black mb-2" style={{ maxHeight: 200 }} />
          <a
            href={result.url}
            download={`${slugify(name)}.mp4`}
            className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-foreground-950 text-background-50 text-xs font-semibold hover:bg-foreground-800 transition-colors cursor-pointer no-underline whitespace-nowrap"
          >
            <i className="ri-download-2-line"></i>
            Télécharger le MP4
          </a>
        </div>
      )}
    </div>
  );
}