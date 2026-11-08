import { useEffect, useMemo, useState } from 'react';
import {
  eventCoverImage,
  eventGalleryImages,
  eventGalleryVideos,
  type EventMediaSource,
  type EventVideo,
} from '@/lib/eventMedia';

interface Props {
  event: EventMediaSource;
  title?: string | null;
}

function isDirectVideo(video: EventVideo): boolean {
  const mime = String(video.mime_type || '').toLowerCase();
  const clean = video.url.split('?')[0].toLowerCase();
  if (mime.includes('mpegurl') || clean.endsWith('.m3u8')) return false;
  if (mime.startsWith('video/')) return true;
  return /\.(mp4|webm|ogv|mov|m4v)$/.test(clean);
}

/**
 * Galerie publique d'un événement : affiche, photos réelles et vidéos.
 * Toutes les URLs proviennent des colonnes `events.cover_image / images / videos`.
 * Aucune image n'est générée ni remplacée par une illustration.
 */
export default function EventMediaGallery({ event, title }: Props) {
  const cover = eventCoverImage(event);
  const images = useMemo(
    () => eventGalleryImages(event).filter((img) => img.url !== cover),
    [event, cover],
  );
  const videos = useMemo(() => eventGalleryVideos(event), [event]);
  const [lightbox, setLightbox] = useState<number | null>(null);
  const [playing, setPlaying] = useState<number | null>(null);

  useEffect(() => {
    if (lightbox == null && playing == null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setLightbox(null); setPlaying(null); }
      if (lightbox != null && e.key === 'ArrowRight') setLightbox((i) => (i == null ? i : Math.min(i + 1, images.length - 1)));
      if (lightbox != null && e.key === 'ArrowLeft') setLightbox((i) => (i == null ? i : Math.max(i - 1, 0)));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightbox, playing, images.length]);

  if (images.length === 0 && videos.length === 0) return null;

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-bold text-foreground-950 flex items-center gap-2">
          <i className="ri-gallery-line text-primary-600"></i>Galerie de l&apos;événement
        </h2>
        <div className="flex items-center gap-1.5 text-[11px]">
          {images.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-secondary-100 text-secondary-900 font-semibold">
              <i className="ri-image-line"></i>{images.length} photo{images.length > 1 ? 's' : ''}
            </span>
          )}
          {videos.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-accent-100 text-accent-900 font-semibold">
              <i className="ri-video-line"></i>{videos.length} vidéo{videos.length > 1 ? 's' : ''}
            </span>
          )}
        </div>
      </div>

      {images.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {images.map((img, index) => (
            <button
              key={`${img.url}-${index}`}
              type="button"
              onClick={() => setLightbox(index)}
              className="group relative rounded-lg overflow-hidden border border-background-200/70 bg-background-100 h-36 md:h-40 cursor-pointer"
            >
              <img
                src={img.url}
                alt={img.caption || `${title || 'Événement'} — photo ${index + 1}`}
                title={`${title || 'Événement'} — galerie`}
                className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-105"
              />
              {img.caption && (
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-foreground-950/80 to-transparent text-background-50 text-[10px] px-2 py-1.5 text-left line-clamp-2">
                  {img.caption}
                </span>
              )}
              <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-background-50/90 text-foreground-800 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <i className="ri-expand-diagonal-line text-[11px]"></i>
              </span>
            </button>
          ))}
        </div>
      )}

      {videos.length > 0 && (
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {videos.map((video, index) => (
            <div key={`${video.url}-${index}`} className="rounded-lg border border-background-200/70 bg-background-50 overflow-hidden">
              <button
                type="button"
                onClick={() => setPlaying(index)}
                className="relative w-full h-40 md:h-44 bg-background-950 cursor-pointer group"
              >
                {video.thumbnail_url ? (
                  <img src={video.thumbnail_url} alt={video.title || 'Vidéo de l’événement'} className="w-full h-full object-cover object-top opacity-90" />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-secondary-200 to-accent-100">
                    <i className="ri-video-line text-3xl text-secondary-600"></i>
                  </span>
                )}
                <span className="absolute inset-0 flex items-center justify-center">
                  <span className="w-12 h-12 rounded-full bg-background-50/95 text-primary-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                    <i className="ri-play-fill text-xl"></i>
                  </span>
                </span>
              </button>
              <div className="px-3 py-2">
                <p className="text-xs font-semibold text-foreground-900 line-clamp-1">{video.title || 'Vidéo de l’événement'}</p>
                <a
                  href={video.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[10px] text-primary-700 hover:text-primary-800 no-underline inline-flex items-center gap-1 mt-0.5"
                >
                  <i className="ri-external-link-line"></i>Ouvrir dans un nouvel onglet
                </a>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Visionneuse photo */}
      {lightbox != null && images[lightbox] && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-foreground-950/85" onClick={() => setLightbox(null)}></div>
          <div className="relative w-full max-w-5xl">
            <div className="flex items-center justify-between gap-3 mb-2">
              <span className="text-xs text-background-100/80">
                {lightbox + 1} / {images.length}
              </span>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="w-9 h-9 rounded-full bg-background-50/15 text-background-50 flex items-center justify-center hover:bg-background-50/25 cursor-pointer"
                aria-label="Fermer"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>
            <div className="relative rounded-xl overflow-hidden bg-background-950">
              <img
                src={images[lightbox].url}
                alt={images[lightbox].caption || 'Photo de l’événement'}
                className="w-full max-h-[76vh] object-contain"
              />
              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => setLightbox((i) => (i == null ? i : Math.max(0, i - 1)))}
                    disabled={lightbox === 0}
                    className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-background-50/90 text-foreground-900 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                    aria-label="Photo précédente"
                  >
                    <i className="ri-arrow-left-s-line"></i>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLightbox((i) => (i == null ? i : Math.min(images.length - 1, i + 1)))}
                    disabled={lightbox === images.length - 1}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-background-50/90 text-foreground-900 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                    aria-label="Photo suivante"
                  >
                    <i className="ri-arrow-right-s-line"></i>
                  </button>
                </>
              )}
            </div>
            {images[lightbox].caption && (
              <p className="text-xs text-background-100/90 mt-2 text-center">{images[lightbox].caption}</p>
            )}
          </div>
        </div>
      )}

      {/* Lecteur vidéo */}
      {playing != null && videos[playing] && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-foreground-950/90" onClick={() => setPlaying(null)}></div>
          <div className="relative w-full max-w-4xl">
            <div className="flex items-center justify-between gap-3 mb-2">
              <p className="text-sm font-semibold text-background-50 truncate">{videos[playing].title || 'Vidéo de l’événement'}</p>
              <button
                type="button"
                onClick={() => setPlaying(null)}
                className="w-9 h-9 rounded-full bg-background-50/15 text-background-50 flex items-center justify-center hover:bg-background-50/25 cursor-pointer"
                aria-label="Fermer"
              >
                <i className="ri-close-line"></i>
              </button>
            </div>
            {isDirectVideo(videos[playing]) ? (
              <video
                key={videos[playing].url}
                controls
                autoPlay
                playsInline
                poster={videos[playing].thumbnail_url || undefined}
                className="w-full max-h-[76vh] rounded-xl bg-black"
              >
                <source src={videos[playing].url} type={videos[playing].mime_type || 'video/mp4'} />
                Votre navigateur ne peut pas lire cette vidéo.
              </video>
            ) : (
              <div className="rounded-xl bg-background-50 p-6 text-center">
                <i className="ri-film-line text-3xl text-secondary-600"></i>
                <p className="text-sm text-foreground-800 mt-2">Cette vidéo est hébergée sur une plateforme externe.</p>
                <a
                  href={videos[playing].url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 mt-3 px-4 py-2 rounded-full bg-primary-500 text-background-50 text-xs font-semibold no-underline hover:bg-primary-600 transition-colors"
                >
                  <i className="ri-external-link-line"></i>Regarder la vidéo
                </a>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}