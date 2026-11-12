import type { CodeVideoHandle } from '@/lib/codeVideoRuntime';
import { loadFFmpeg } from '@/lib/videoAssembly';

// ============================================================
// Export d'une composition Remotion en MP4, dans le navigateur.
//
// 1. La Player est mise en pause puis positionnée image par image.
// 2. Chaque image est capturée en JPEG (html2canvas-pro).
// 3. FFmpeg.wasm assemble la séquence en MP4 H.264.
//
// Aucun serveur, aucun upload : le fichier est produit dans l'onglet.
// ============================================================

export interface ExportProgress {
  phase: 'prepare' | 'capture' | 'encode' | 'done';
  ratio: number;
  frame: number;
  totalFrames: number;
}

/** Erreur levée quand l'utilisateur interrompt volontairement l'export. */
export class ExportCancelledError extends Error {
  constructor() {
    super('Export annulé.');
    this.name = 'ExportCancelledError';
  }
}

export interface ExportCompositionOptions {
  node: HTMLElement;
  player: CodeVideoHandle;
  fps: number;
  durationInFrames: number;
  width: number;
  height: number;
  background?: string;
  /** Voix off (MP3/audio) optionnelle à ajouter au montage. */
  audio?: Blob | null;
  onProgress?: (progress: ExportProgress) => void;
  shouldCancel?: () => boolean;
}

const FRAME_PREFIX = 'zf';
const FRAME_PAD = 4;

function frameName(index: number): string {
  return `${FRAME_PREFIX}${String(index).padStart(FRAME_PAD, '0')}.jpg`;
}

function waitPaint(delayMs: number): Promise<void> {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.setTimeout(resolve, delayMs);
      });
    });
  });
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Impossible d’encoder une image de la vidéo.'));
      },
      'image/jpeg',
      quality,
    );
  });
}

function toBytes(data: Uint8Array | string): Uint8Array {
  return data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
}

/**
 * Rend la composition en vidéo MP4 et renvoie le fichier prêt à télécharger.
 */
export async function exportCompositionAsMp4(options: ExportCompositionOptions): Promise<Blob> {
  const { node, player, fps, durationInFrames, width, height, onProgress, shouldCancel } = options;
  const totalFrames = Math.max(1, Math.round(durationInFrames));
  const hasAudio = !!options.audio && options.audio.size > 0;

  const { default: html2canvas } = await import('html2canvas-pro');
  const ff = await loadFFmpeg();

  const report = (phase: ExportProgress['phase'], ratio: number, frame: number) => {
    if (onProgress) onProgress({ phase, ratio: Math.max(0, Math.min(1, ratio)), frame, totalFrames });
  };

  const written: string[] = [];
  report('prepare', 0, 0);

  try {
    player.pause();

    // ── 1. Capture image par image (0 → 88 %) ──
    for (let frame = 0; frame < totalFrames; frame += 1) {
      if (shouldCancel && shouldCancel()) throw new ExportCancelledError();

      player.seekTo(frame);
      // Laisse React peindre la frame, puis un court délai pour les polices/images.
      // eslint-disable-next-line no-await-in-loop
      await waitPaint(45);

      // eslint-disable-next-line no-await-in-loop
      const canvas = await html2canvas(node, {
        backgroundColor: options.background || '#000000',
        width,
        height,
        scale: 1,
        useCORS: true,
        allowTaint: false,
        logging: false,
        scrollX: 0,
        scrollY: 0,
      });

      // eslint-disable-next-line no-await-in-loop
      const blob = await canvasToJpeg(canvas, 0.92);
      // eslint-disable-next-line no-await-in-loop
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const name = frameName(frame);
      // eslint-disable-next-line no-await-in-loop
      await ff.writeFile(name, bytes);
      written.push(name);

      report('capture', ((frame + 1) / totalFrames) * 0.88, frame + 1);
    }

    // ── 2. Encodage MP4 (88 → 100 %) ──
    report('encode', 0.88, totalFrames);
    const progressHandler = ({ progress }: { progress: number }) => {
      const value = Number(progress) || 0;
      report('encode', 0.88 + Math.max(0, Math.min(1, value)) * 0.12, totalFrames);
    };
    ff.on('progress', progressHandler);

    try {
      const exitCode = await ff.exec([
        '-framerate', String(fps),
        '-i', `${FRAME_PREFIX}%0${FRAME_PAD}d.jpg`,
        // H.264 exige des dimensions paires : on ajuste d'un pixel si besoin.
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v', 'libx264',
        '-preset', 'veryfast',
        '-crf', '20',
        '-pix_fmt', 'yuv420p',
        '-movflags', '+faststart',
        'out.mp4',
      ]);
      if (typeof exitCode === 'number' && exitCode !== 0) {
        throw new Error(`Encodage FFmpeg échoué (code ${exitCode}).`);
      }

      // ── 3. Ajout de la voix off (facultatif) ──
      // On remuxe la vidéo sans la réencoder : rapide et sans perte d'image.
      if (hasAudio && options.audio) {
        const audioBytes = new Uint8Array(await options.audio.arrayBuffer());
        await ff.writeFile('voice.mp3', audioBytes);
        const muxed = await ff.exec([
          '-i', 'out.mp4',
          '-i', 'voice.mp3',
          '-c:v', 'copy',
          '-c:a', 'aac',
          '-b:a', '192k',
          '-shortest',
          '-movflags', '+faststart',
          'muxed.mp4',
        ]);
        if (typeof muxed === 'number' && muxed !== 0) {
          throw new Error(`Ajout de la voix off impossible (code ${muxed}).`);
        }
        await ff.deleteFile('voice.mp3');
        await ff.deleteFile('out.mp4');
      }
    } finally {
      ff.off('progress', progressHandler);
    }

    const outputName = hasAudio ? 'muxed.mp4' : 'out.mp4';
    const data = await ff.readFile(outputName);
    const bytes = toBytes(data);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    report('done', 1, totalFrames);
    return new Blob([buffer], { type: 'video/mp4' });
  } finally {
    for (const name of written) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await ff.deleteFile(name);
      } catch {
        // nettoyage best-effort
      }
    }
    for (const name of ['out.mp4', 'muxed.mp4', 'voice.mp3']) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await ff.deleteFile(name);
      } catch {
        // nettoyage best-effort
      }
    }
  }
}