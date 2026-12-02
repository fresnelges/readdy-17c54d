import { useEffect, useRef, useState } from 'react';
import {
  articleMediaList,
  isDirectVideoUrl,
  isExternalVideoUrl,
  type BlogArticleMedia,
} from '@/lib/blog';

interface Props {
  media: BlogArticleMedia[] | null | undefined;
  title: string;
}

/**
 * Diaporama de la galerie d'un article (photos + vidéos).
 * Défilement horizontal au doigt / à la molette, flèches gauche-droite,
 * agrandissement des photos et lecture des vidéos.
 */
export default function BlogMediaCarousel({ media, title }: Props) {
  const items = articleMediaList(media);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [active, setActive] = useState(0);
  const [lightbox, setLightbox] = useState<number | null>(null);

  const photos = items.filter((item) => item.type === 'image');

  const scrollTo = (index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const clamped = Math.max(0, Math.min(items.length - 1, index));
    const child = track.children[clamped] as HTMLElement | null;
    if (child) {
      track.scrollTo({ left: child.offsetLeft - track.offsetLeft, behavior: 'smooth' });
    }
    setActive(clamped);
  };

  const onScroll = () => {
    const track = trackRef.current;
    if (!track) return;
    const children = Array.from(track.children) as HTMLElement[];
    let closest = 0;
    let min = Number.POSITIVE_INFINITY;
    children.forEach((child, index) => {
      const distance = Math.abs(child.offsetLeft - track.offsetLeft - track.scrollLeft);
      if (distance < min) {
        min = distance;
        closest = index;
      }
    });
    setActive(closest);
  };

  useEffect(() => {
    if (lightbox == null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLightbox(null);
      if (event.key === 'ArrowRight') setLightbox((i) => (i == null ? i : Math.min(photos.length - 1, i + 1)));
      if (event.key === 'ArrowLeft') setLightbox((i) => (i == null ? i : Math.max(0, i - 1)));
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [lightbox, photos.length]);

  if (items.length === 0) return null;

  return (
    <section className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-sm font-bold font-heading text-foreground-950 flex items-center gap-2">
          <i className="ri-gallery-line text-primary-600"></i>
          Photos et vidéos de l&apos;article
        </h2>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-foreground-500">
            {active + 1} / {items.length}
          </span>
          <button
            type="button"
            onClick={() => scrollTo(active - 1)}
            disabled={active === 0}
            className="w-8 h-8 rounded-full bg-background-100 text-foreground-700 flex items-center justify-center whitespace-nowrap cursor-pointer hover:bg-background-200/70 disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Média précédent"
          >
            <i className="ri-arrow-left-s-line"></i>
          </button>
          <button
            type="button"
            onClick={() => scrollTo(active + 1)}
            disabled={active === items.length - 1}
            className="w-8 h-8 rounded-full bg-background-100 text-foreground-700 flex items-center justify-center whitespace-nowrap cursor-pointer hover:bg-background-200/70 disabled:opacity-30 disabled:cursor-not-allowed"
            aria-label="Média suivant"
          >
            <i className="ri-arrow-right-s-line"></i>
          </button>
        </div>
      </div>

      <div
        ref={trackRef}
        onScroll={onScroll}
        className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-1 px-1 [scrollbar-width:thin]"
      >
        {items.map((item, index) => {
          const photoIndex = photos.findIndex((photo) => photo.url === item.url);
          return (
            <div
              key={`${item.url}-${index}`}
              className="snap-start shrink-0 w-[78%] sm:w-[46%] lg:w-[32%]"
            >
              <div className="relative rounded-lg overflow-hidden border border-background-200/70 bg-background-100">
                <div className="w-full h-40 sm:h-44 bg-background-950">
                  {item.type === 'video' ? (
                    isDirectVideoUrl(item.url) ? (
                      <video
                        src={item.url}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-contain bg-black"
                      >
                        Votre navigateur ne peut pas lire cette vidéo.
                      </video>
                    ) : (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-secondary-200 via-background-100 to-accent-100 no-underline"
                      >
                        <span className="w-12 h-12 rounded-full bg-background-50 text-primary-600 flex items-center justify-center">
                          <i className="ri-play-fill text-xl"></i>
                        </span>
                        <span className="text-[11px] font-semibold text-foreground-800 px-3 text-center">
                          {isExternalVideoUrl(item.url) ? 'Regarder la vidéo' : 'Ouvrir le média'}
                        </span>
                      </a>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => setLightbox(photoIndex >= 0 ? photoIndex : 0)}
                      className="group relative w-full h-full cursor-pointer"
                      aria-label={`Agrandir la photo ${photoIndex + 1}`}
                    >
                      <img
                        src={item.url}
                        alt={item.caption || `${title} — photo ${photoIndex + 1}`}
                        title={`${title} — galerie`}
                        className="w-full h-full object-contain bg-background-950"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-foreground-950/0 group-hover:bg-foreground-950/25 transition-colors">
                        <span className="w-9 h-9 rounded-full bg-background-50/95 text-foreground-900 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                          <i className="ri-expand-diagonal-line text-sm"></i>
                        </span>
                      </span>
                    </button>
                  )}
                </div>
                <div className="px-3 py-2 flex items-start gap-2">
                  <span className="mt-0.5 w-4 h-4 rounded-full bg-secondary-100 text-secondary-900 flex items-center justify-center shrink-0">
                    <i className={item.type === 'video' ? 'ri-video-line text-[9px]' : 'ri-image-line text-[9px]'}></i>
                  </span>
                  <p className="text-[11px] text-foreground-600 leading-snug line-clamp-2">
                    {item.caption || (item.type === 'video' ? 'Vidéo' : `Photo ${photoIndex + 1}`)}
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Visionneuse photo */}
      {lightbox != null && photos[lightbox] && (
        <div className="fixed inset-0 z-[95] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-foreground-950/90" onClick={() => setLightbox(null)}></div>
          <div className="relative w-full max-w-5xl">
            <div className="flex items-center justify-between gap-3 mb-2">
              <span className="text-xs text-background-100/80">
                {lightbox + 1} / {photos.length}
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
                src={photos[lightbox].url}
                alt={photos[lightbox].caption || `${title} — photo`}
                className="w-full max-h-[76vh] object-contain"
              />
              {photos.length > 1 && (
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
                    onClick={() => setLightbox((i) => (i == null ? i : Math.min(photos.length - 1, i + 1)))}
                    disabled={lightbox === photos.length - 1}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-background-50/90 text-foreground-900 flex items-center justify-center disabled:opacity-30 cursor-pointer"
                    aria-label="Photo suivante"
                  >
                    <i className="ri-arrow-right-s-line"></i>
                  </button>
                </>
              )}
            </div>
            {photos[lightbox].caption && (
              <p className="mt-2 text-center text-xs text-background-100/90">{photos[lightbox].caption}</p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}