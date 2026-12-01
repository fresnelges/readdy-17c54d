import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';

// ─────────────────────────────────────────────────────────────
// Galerie média des fiches détail (annonce, produit, service).
// • visuel principal compact, à gauche du détail
// • miniatures cliquables pour changer d'image instantanément
// • clic sur le visuel → plein écran (zoom) avec précédent/suivant
// ─────────────────────────────────────────────────────────────

interface ProductGalleryProps {
  images: string[];
  alt: string;
  /** Badges posés sur le visuel (type de contenu, « à la une »…). */
  overlay?: ReactNode;
  /** Hauteur maximale du visuel principal. */
  maxHeightClass?: string;
}

export default function ProductGallery({
  images,
  alt,
  overlay,
  maxHeightClass = 'max-h-[340px] md:max-h-[400px]',
}: ProductGalleryProps) {
  const list = useMemo(() => images.filter(Boolean), [images]);
  const [active, setActive] = useState(0);
  const [zoom, setZoom] = useState(false);

  // Nouveau contenu (autre fiche) → on revient au premier visuel.
  const signature = list.join('|');
  useEffect(() => {
    setActive(0);
  }, [signature]);

  const safeActive = Math.min(active, Math.max(0, list.length - 1));

  const step = useCallback(
    (dir: number) => {
      if (list.length < 2) return;
      setActive((current) => (current + dir + list.length) % list.length);
    },
    [list.length],
  );

  // Navigation clavier dans le zoom plein écran.
  useEffect(() => {
    if (!zoom) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoom(false);
      if (event.key === 'ArrowRight') step(1);
      if (event.key === 'ArrowLeft') step(-1);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [zoom, step]);

  if (list.length === 0) {
    return (
      <div className="aspect-[4/3] w-full bg-background-100 rounded-xl border border-background-200/70 flex items-center justify-center">
        <i className="ri-image-line text-4xl text-foreground-300"></i>
      </div>
    );
  }

  return (
    <>
      <div>
        {/* Visuel principal */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setZoom(true)}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setZoom(true); }}
          className={`group relative w-full aspect-[4/3] ${maxHeightClass} bg-background-100 rounded-xl overflow-hidden border border-background-200/70 cursor-zoom-in`}
          aria-label={`Agrandir : ${alt}`}
        >
          <img
            src={list[safeActive]}
            alt={`${alt} ${safeActive + 1}`}
            title={alt}
            className="w-full h-full object-cover object-top"
          />
          {overlay}
          <span className="absolute bottom-3 right-3 w-8 h-8 rounded-full bg-foreground-950/60 text-background-50 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <i className="ri-zoom-in-line text-sm"></i>
          </span>
          {list.length > 1 && (
            <span className="absolute bottom-3 left-3 px-2 py-0.5 rounded-full bg-foreground-950/60 text-background-50 text-[10px] font-semibold">
              {safeActive + 1} / {list.length}
            </span>
          )}
        </div>

        {/* Miniatures : le clic change immédiatement le visuel principal */}
        {list.length > 1 && (
          <div className="flex items-center gap-2 mt-3 overflow-x-auto no-scrollbar">
            {list.map((img, index) => (
              <button
                key={`${img}-${index}`}
                type="button"
                onClick={() => setActive(index)}
                aria-label={`Visuel ${index + 1}`}
                className={`w-14 h-14 md:w-16 md:h-16 rounded-lg overflow-hidden border-2 flex-shrink-0 cursor-pointer transition-colors ${
                  safeActive === index ? 'border-primary-500' : 'border-background-200/70 hover:border-background-300/60'
                }`}
              >
                <img src={img} alt={`${alt} ${index + 1}`} loading="lazy" decoding="async" className="w-full h-full object-cover object-top" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Plein écran */}
      {zoom && (
        <div className="fixed inset-0 z-[120] bg-black/90 flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <button
            type="button"
            onClick={() => setZoom(false)}
            aria-label="Fermer"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 cursor-pointer"
          >
            <i className="ri-close-line text-xl"></i>
          </button>
          {list.length > 1 && (
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Visuel précédent"
              className="absolute left-3 md:left-6 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 cursor-pointer"
            >
              <i className="ri-arrow-left-s-line text-xl"></i>
            </button>
          )}
          <img
            src={list[safeActive]}
            alt={alt}
            className="max-h-[88vh] max-w-full object-contain rounded-lg"
          />
          {list.length > 1 && (
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Visuel suivant"
              className="absolute right-3 md:right-6 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 cursor-pointer"
            >
              <i className="ri-arrow-right-s-line text-xl"></i>
            </button>
          )}
        </div>
      )}
    </>
  );
}