// ─────────────────────────────────────────────────────────────
// ZIFEK — Compression vidéo dans le navigateur
//
// Objectif : réduire le poids d'une vidéo AVANT son envoi vers le stockage.
// Méthode 100 % côté appareil (aucun serveur, aucune dépendance externe) :
// la vidéo est lue, redessinée à une résolution raisonnable dans un canvas,
// puis ré-encodée en WebM par le MediaRecorder du navigateur. La piste audio
// d'origine est conservée quand le navigateur la fournit.
//
// Le procédé est volontairement « prudent » : toute erreur, toute vidéo trop
// longue ou tout résultat plus lourd que l'original renvoie le fichier initial.
// L'envoi n'est donc jamais bloqué par la compression.
// ─────────────────────────────────────────────────────────────

export interface VideoCompressionInfo {
  file: File;
  compressed: boolean;
  originalSize: number;
  newSize: number;
}

export interface VideoCompressionOptions {
  /** Plus grand côté visé (1280 = 720p environ). */
  maxDimension?: number;
  /** Au-delà de cette durée, on n'essaie pas de compresser (temps réel trop long). */
  maxDurationSeconds?: number;
  /** Images par seconde de la vidéo produite (24 suffit pour un tutoriel). */
  fps?: number;
  /** Débit vidéo imposé en bits/seconde (plus bas = fichier plus léger). */
  videoBitsPerSecond?: number;
  /** Débit audio en bits/seconde. */
  audioBitsPerSecond?: number;
  /** Progression de 0 à 1 pendant l'encodage. */
  onProgress?: (ratio: number) => void;
}

const PREFERRED_MIME_TYPES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
  'video/mp4',
];

function pickMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const type of PREFERRED_MIME_TYPES) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {
      /* type inconnu : on passe au suivant */
    }
  }
  return null;
}

export function isVideoCompressionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (typeof MediaRecorder === 'undefined') return false;
  if (typeof HTMLCanvasElement === 'undefined') return false;
  const proto = HTMLCanvasElement.prototype as unknown as { captureStream?: unknown };
  return typeof proto.captureStream === 'function';
}

function waitForMetadata(video: HTMLVideoElement, timeoutMs = 20000): Promise<void> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('error', onError);
      window.clearTimeout(timer);
      if (error) reject(error);
      else resolve();
    };
    const onLoaded = () => finish();
    const onError = () => finish(new Error('Vidéo illisible'));
    const timer = window.setTimeout(() => finish(new Error('Lecture vidéo trop lente')), timeoutMs);
    video.addEventListener('loadedmetadata', onLoaded, { once: true });
    video.addEventListener('error', onError, { once: true });
  });
}

/**
 * Compresse une vidéo. Renvoie toujours un fichier exploitable :
 * le fichier d'origine si la compression n'est pas possible ou pas rentable.
 */
export async function compressVideoFile(
  file: File,
  options: VideoCompressionOptions = {},
): Promise<VideoCompressionInfo> {
  const unchanged: VideoCompressionInfo = {
    file,
    compressed: false,
    originalSize: file.size,
    newSize: file.size,
  };

  if (!file.size || !isVideoCompressionSupported()) return unchanged;
  const mimeType = pickMimeType();
  if (!mimeType) return unchanged;

  const maxDimension = options.maxDimension ?? 1280;
  const maxDuration = options.maxDurationSeconds ?? 420;
  const objectUrl = URL.createObjectURL(file);

  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', 'true');
  video.src = objectUrl;

  try {
    await waitForMetadata(video);

    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    if (!duration || duration > maxDuration) return unchanged;
    const sourceWidth = video.videoWidth;
    const sourceHeight = video.videoHeight;
    if (!sourceWidth || !sourceHeight) return unchanged;

    const scale = Math.min(1, maxDimension / Math.max(sourceWidth, sourceHeight));
    const width = Math.max(2, Math.round((sourceWidth * scale) / 2) * 2);
    const height = Math.max(2, Math.round((sourceHeight * scale) / 2) * 2);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return unchanged;

    const fps = options.fps ?? 30;
    const canvasStream = canvas.captureStream(fps);

    // Récupère la piste audio d'origine quand le navigateur l'expose.
    try {
      const capture = (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream;
      if (typeof capture === 'function') {
        const rawStream = capture.call(video);
        rawStream.getAudioTracks().forEach((track) => canvasStream.addTrack(track));
      }
    } catch {
      /* compression sans son : mieux que rien */
    }

    const bitrate = options.videoBitsPerSecond
      ?? (height > 720 ? 2_600_000 : height > 480 ? 1_600_000 : 900_000);
    const recorder = new MediaRecorder(canvasStream, {
      mimeType,
      videoBitsPerSecond: bitrate,
      audioBitsPerSecond: options.audioBitsPerSecond ?? 96000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });

    recorder.start(1000);
    await video.play();

    let frame = 0;
    const draw = () => {
      if (video.ended || video.paused) return;
      ctx.drawImage(video, 0, 0, width, height);
      if (options.onProgress && duration > 0) {
        options.onProgress(Math.min(0.99, video.currentTime / duration));
      }
      frame = window.requestAnimationFrame(draw);
    };
    frame = window.requestAnimationFrame(draw);

    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      video.addEventListener('ended', finish, { once: true });
      window.setTimeout(finish, (duration + 20) * 1000);
    });

    window.cancelAnimationFrame(frame);
    try {
      ctx.drawImage(video, 0, 0, width, height);
    } catch {
      /* image finale facultative */
    }
    if (recorder.state !== 'inactive') recorder.stop();
    await stopped;
    canvasStream.getTracks().forEach((track) => track.stop());

    const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
    if (!blob.size || blob.size >= file.size) return unchanged;

    const extension = mimeType.includes('mp4') ? 'mp4' : 'webm';
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'video';
    const output = new File([blob], `${baseName}-compresse.${extension}`, { type: blob.type });
    options.onProgress?.(1);

    return {
      file: output,
      compressed: true,
      originalSize: file.size,
      newSize: output.size,
    };
  } catch {
    return unchanged;
  } finally {
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      /* nettoyage facultatif */
    }
    URL.revokeObjectURL(objectUrl);
  }
}